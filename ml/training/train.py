"""Training pipeline comparing 4 candidate models with grouped CV (SRS §6.4–6.6).

Compares Mean Baseline, Linear Regression, Decision Tree, and Random Forest using:
- Student-grouped train/test split (no student leaks across splits)
- 5-fold GroupKFold cross-validation on the training set
- MAE, RMSE, R², and At-Risk recall (< 50 marks by default)
- Sensitive column stripping (name, gender, religion, caste, address, email, etc.)
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeRegressor

NUMERIC_FEATURES = [
    "previous_semester_marks",
    "previous_overall_performance",
    "internal_marks",
    "assignment_score",
    "attendance_percentage",
    "study_hours_per_day",
]
CATEGORICAL_FEATURES = ["subject_code"]
ALL_FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES
TARGET_COLUMN = "final_marks"
GROUP_COLUMN = "student_id"

SENSITIVE_COLUMNS = {
    "name",
    "student_name",
    "email",
    "phone",
    "gender",
    "sex",
    "religion",
    "caste",
    "community",
    "address",
    "dob",
    "date_of_birth",
    "register_no",
    "registerno",
}

AT_RISK_THRESHOLD = 50.0


def build_preprocessor() -> ColumnTransformer:
    numeric_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    categorical_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]
    )
    return ColumnTransformer(
        transformers=[
            ("num", numeric_transformer, NUMERIC_FEATURES),
            ("cat", categorical_transformer, CATEGORICAL_FEATURES),
        ]
    )


def build_candidates(seed: int) -> list[tuple[str, str, Any]]:
    return [
        ("mean_baseline", "Mean Baseline", DummyRegressor(strategy="mean")),
        ("linear_regression", "Linear Regression", LinearRegression()),
        (
            "decision_tree",
            "Decision Tree",
            DecisionTreeRegressor(max_depth=8, min_samples_leaf=12, random_state=seed),
        ),
        (
            "random_forest",
            "Random Forest",
            RandomForestRegressor(
                n_estimators=120,
                max_depth=12,
                min_samples_leaf=5,
                random_state=seed,
                n_jobs=1,
            ),
        ),
    ]


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    clipped = np.clip(y_pred, 0.0, 100.0)
    mae = float(mean_absolute_error(y_true, clipped))
    rmse = float(root_mean_squared_error(y_true, clipped))
    r2 = float(r2_score(y_true, clipped))

    actual_risk = y_true < AT_RISK_THRESHOLD
    if actual_risk.sum() > 0:
        recall = float(((clipped < AT_RISK_THRESHOLD) & actual_risk).sum() / actual_risk.sum())
    else:
        recall = 0.0

    return {
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "r2": round(r2, 4),
        "at_risk_recall": round(recall, 4),
    }


def validate_and_clean_df(df: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    if df.empty:
        raise ValueError("Training dataset is empty.")

    dropped_sensitive = [col for col in df.columns if col.strip().lower() in SENSITIVE_COLUMNS]
    clean = df.drop(columns=dropped_sensitive, errors="ignore").copy()

    required = set(ALL_FEATURES + [TARGET_COLUMN])
    missing = sorted(required - set(clean.columns))
    if missing:
        raise ValueError(f"Missing required training columns: {', '.join(missing)}")

    # Validate numeric ranges where values are present (NaNs are allowed and imputed per ML-02).
    for col in NUMERIC_FEATURES + [TARGET_COLUMN]:
        clean[col] = pd.to_numeric(clean[col], errors="coerce")
        upper = 16.0 if col == "study_hours_per_day" else 100.0
        invalid_mask = clean[col].notna() & ((clean[col] < 0.0) | (clean[col] > upper))
        if invalid_mask.any():
            raise ValueError(f"Column '{col}' contains values outside allowed range [0, {upper}].")

    clean = clean.dropna(subset=[TARGET_COLUMN])
    if len(clean) < 25:
        raise ValueError("Training dataset must contain at least 25 valid rows with target final_marks.")

    if GROUP_COLUMN not in clean.columns:
        clean[GROUP_COLUMN] = [f"ROW-{i}" for i in range(len(clean))]
    else:
        clean[GROUP_COLUMN] = clean[GROUP_COLUMN].astype(str)

    if clean[GROUP_COLUMN].nunique() < 5:
        raise ValueError("At least 5 distinct students are required for 5-fold grouped cross-validation.")

    return clean, dropped_sensitive


def _next_version(registry: dict[str, Any]) -> str:
    max_major = 0
    max_minor = -1
    for entry in registry.get("models", []):
        m = re.match(r"^v(\d+)(?:\.(\d+))?$", str(entry.get("version", "")))
        if m:
            major = int(m.group(1))
            minor = int(m.group(2) or 0)
            if (major, minor) > (max_major, max_minor):
                max_major, max_minor = major, minor
    if max_minor < 0:
        return "v1.0"
    return f"v{max_major}.{max_minor + 1}"


def load_registry(models_dir: Path) -> dict[str, Any]:
    reg_path = models_dir / "registry.json"
    if reg_path.exists():
        return json.loads(reg_path.read_text(encoding="utf-8"))
    return {"active_version": None, "models": []}


def save_registry(models_dir: Path, registry: dict[str, Any]) -> None:
    models_dir.mkdir(parents=True, exist_ok=True)
    (models_dir / "registry.json").write_text(json.dumps(registry, indent=2), encoding="utf-8")


def _compute_feature_sensitivities(pipeline: Pipeline, X_train: pd.DataFrame) -> tuple[dict[str, float], dict[str, float], dict[str, float]]:
    medians: dict[str, float] = {}
    stds: dict[str, float] = {}
    sensitivities: dict[str, float] = {}

    for col in NUMERIC_FEATURES:
        series = X_train[col].dropna()
        med = float(series.median()) if len(series) else 0.0
        sd = float(series.std()) if len(series) and float(series.std()) > 1e-6 else 1.0
        medians[col] = round(med, 2)
        stds[col] = round(sd, 2)

    # Estimate global +1 std sensitivity for factor explanations.
    base_row = pd.DataFrame([{**medians, "subject_code": str(X_train["subject_code"].mode().iloc[0])}])
    base_pred = float(pipeline.predict(base_row)[0])

    for col in NUMERIC_FEATURES:
        perturbed = base_row.copy()
        upper = 16.0 if col == "study_hours_per_day" else 100.0
        perturbed[col] = min(upper, medians[col] + stds[col])
        delta_x = float(perturbed[col].iloc[0]) - medians[col]
        if abs(delta_x) < 1e-6:
            sensitivities[col] = 0.0
        else:
            delta_y = float(pipeline.predict(perturbed)[0]) - base_pred
            sensitivities[col] = round(delta_y * (stds[col] / delta_x), 4)

    return medians, stds, sensitivities


def train_and_register(
    data_path: Path,
    models_dir: Path,
    seed: int = 42,
    data_source: str = "synthetic",
    activate: bool = False,
    version: str | None = None,
) -> dict[str, Any]:
    df_raw = pd.read_csv(data_path)
    df, dropped_sensitive = validate_and_clean_df(df_raw)

    X = df[ALL_FEATURES]
    y = df[TARGET_COLUMN].to_numpy(dtype=float)
    groups = df[GROUP_COLUMN].to_numpy()

    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=seed)
    train_idx, test_idx = next(splitter.split(X, y, groups))

    X_train, y_train, groups_train = X.iloc[train_idx], y[train_idx], groups[train_idx]
    X_test, y_test = X.iloc[test_idx], y[test_idx]

    n_splits = min(5, int(len(np.unique(groups_train))))
    gkf = GroupKFold(n_splits=n_splits)

    cv_results: list[dict[str, Any]] = []
    candidates = build_candidates(seed)
    best_tuple: tuple[str, str, Any, float] | None = None

    for key, name, estimator in candidates:
        maes, rmses, r2s, recalls = [], [], [], []
        for tr_i, val_i in gkf.split(X_train, y_train, groups_train):
            pipe = Pipeline([("preprocessor", build_preprocessor()), ("model", estimator)])
            pipe.fit(X_train.iloc[tr_i], y_train[tr_i])
            preds = pipe.predict(X_train.iloc[val_i])
            m = compute_metrics(y_train[val_i], preds)
            maes.append(m["mae"])
            rmses.append(m["rmse"])
            r2s.append(m["r2"])
            recalls.append(m["at_risk_recall"])

        cv_rmse = round(float(np.mean(rmses)), 3)
        cv_results.append(
            {
                "key": key,
                "name": name,
                "cv_mae": round(float(np.mean(maes)), 3),
                "cv_rmse": cv_rmse,
                "cv_r2": round(float(np.mean(r2s)), 4),
                "cv_at_risk_recall": round(float(np.mean(recalls)), 4),
            }
        )
        if best_tuple is None or cv_rmse < best_tuple[3]:
            best_tuple = (key, name, estimator, cv_rmse)

    cv_results.sort(key=lambda item: item["cv_rmse"])
    assert best_tuple is not None
    best_key, best_name, best_estimator, _ = best_tuple

    # Fit winning pipeline on full training set and evaluate ONCE on held-out test set (ML-09).
    final_pipeline = Pipeline([("preprocessor", build_preprocessor()), ("model", best_estimator)])
    final_pipeline.fit(X_train, y_train)
    test_preds = final_pipeline.predict(X_test)
    test_metrics = compute_metrics(y_test, test_preds)

    # Prediction range derived from residuals on held-out validation errors (80% interval).
    abs_errors = np.abs(y_test - np.clip(test_preds, 0.0, 100.0))
    interval_half_width = round(float(np.percentile(abs_errors, 80)), 1)

    feature_medians, feature_stds, feature_sensitivities = _compute_feature_sensitivities(final_pipeline, X_train)

    registry = load_registry(models_dir)
    chosen_version = version or _next_version(registry)
    artifact_name = f"model_{chosen_version}.joblib"
    trained_at = datetime.now(timezone.utc).isoformat()

    models_dir.mkdir(parents=True, exist_ok=True)
    artifact_payload = {
        "pipeline": final_pipeline,
        "version": chosen_version,
        "algorithm": best_name,
        "algorithm_key": best_key,
        "data_source": data_source,
        "seed": seed,
        "interval_half_width": interval_half_width,
        "feature_medians": feature_medians,
        "feature_stds": feature_stds,
        "feature_sensitivities": feature_sensitivities,
        "trained_at": trained_at,
    }
    joblib.dump(artifact_payload, models_dir / artifact_name)

    disclaimer = (
        "Metrics reflect synthetic development data and do not demonstrate real-world accuracy."
        if data_source == "synthetic"
        else "Predictions are statistical estimates and must not be the sole basis for academic decisions."
    )

    make_active = activate or registry.get("active_version") is None
    if make_active:
        for entry in registry.get("models", []):
            if entry.get("status") == "active":
                entry["status"] = "retired"

    entry = {
        "version": chosen_version,
        "algorithm": best_name,
        "algorithm_key": best_key,
        "artifact": artifact_name,
        "data_source": data_source,
        "n_rows": int(len(df)),
        "n_students": int(df[GROUP_COLUMN].nunique()),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "seed": int(seed),
        "cv_results": cv_results,
        "test_metrics": test_metrics,
        "interval_half_width": interval_half_width,
        "trained_at": trained_at,
        "status": "active" if make_active else "candidate",
        "dropped_sensitive_columns": dropped_sensitive,
        "disclaimer": disclaimer,
    }

    registry.setdefault("models", []).append(entry)
    if make_active:
        registry["active_version"] = chosen_version
    save_registry(models_dir, registry)
    return entry


def main() -> None:
    parser = argparse.ArgumentParser(description="Train SPPRS prediction models")
    base = Path(__file__).resolve().parent.parent
    parser.add_argument("--data", type=Path, default=base / "data" / "synthetic_students.csv")
    parser.add_argument("--models-dir", type=Path, default=base / "models")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--data-source", choices=["synthetic", "institutional"], default="synthetic")
    parser.add_argument("--activate", action="store_true", help="Activate trained model immediately")
    parser.add_argument("--version", type=str, default=None, help="Explicit version tag")
    args = parser.parse_args()

    result = train_and_register(
        data_path=args.data,
        models_dir=args.models_dir,
        seed=args.seed,
        data_source=args.data_source,
        activate=args.activate,
        version=args.version,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
