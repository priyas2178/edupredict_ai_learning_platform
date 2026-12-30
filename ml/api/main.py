"""FastAPI ML prediction service for SPPRS (SRS §6.7, NFR-SEC-08).

Exposes internal endpoints protected by X-Internal-Key:
- GET  /health
- POST /predict
- POST /predict/batch
- POST /train
- GET  /models
- POST /models/{version}/activate
"""
from __future__ import annotations

import hmac
import os
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field

from training.train import NUMERIC_FEATURES, load_registry, save_registry, train_and_register


def _load_env_file() -> None:
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        os.environ.setdefault(key.strip(), val.strip())


_load_env_file()

BASE_DIR = Path(__file__).resolve().parent.parent


def _resolve_dir(env_key: str, default_rel: str) -> Path:
    val = os.getenv(env_key, default_rel)
    p = Path(val)
    return p if p.is_absolute() else (BASE_DIR / p).resolve()


MODELS_DIR = _resolve_dir("ML_MODELS_DIR", "./models")
DATA_DIR = _resolve_dir("ML_DATA_DIR", "./data")
INTERNAL_API_KEY = os.getenv("ML_INTERNAL_API_KEY", "spprs-dev-internal-ml-key-2026")

FEATURE_LABELS = {
    "previous_semester_marks": "Previous semester marks",
    "previous_overall_performance": "Previous overall performance",
    "internal_marks": "Internal marks",
    "assignment_score": "Assignment score",
    "attendance_percentage": "Attendance",
    "study_hours_per_day": "Study hours/day",
}

app = FastAPI(title="SPPRS ML Prediction Service", version="1.0.0")

_MODEL_CACHE: dict[str, dict[str, Any]] = {}


def verify_internal_key(
    x_internal_key: str | None = Header(default=None, alias="X-Internal-Key"),
    x_internal_api_key: str | None = Header(default=None, alias="X-Internal-API-Key"),
) -> None:
    expected = os.getenv("ML_INTERNAL_API_KEY", INTERNAL_API_KEY)
    provided = x_internal_key or x_internal_api_key or ""
    if not expected or not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing internal ML service key.")


class PredictionInput(BaseModel):
    previous_semester_marks: float = Field(..., ge=0.0, le=100.0)
    previous_overall_performance: float = Field(..., ge=0.0, le=100.0)
    internal_marks: float = Field(..., ge=0.0, le=100.0)
    assignment_score: float = Field(..., ge=0.0, le=100.0)
    attendance_percentage: float = Field(..., ge=0.0, le=100.0)
    study_hours_per_day: float = Field(..., ge=0.0, le=16.0)
    subject_code: str = Field(..., min_length=1, max_length=32)


class BatchPredictionRequest(BaseModel):
    records: list[PredictionInput] = Field(..., min_length=1, max_length=500)


class TrainRequest(BaseModel):
    seed: int = Field(default=42, ge=0, le=999999)
    data_source: str = Field(default="synthetic", pattern="^(synthetic|institutional)$")
    activate: bool = Field(default=False)


def _get_models_dir() -> Path:
    return _resolve_dir("ML_MODELS_DIR", "./models")


def _get_data_dir() -> Path:
    return _resolve_dir("ML_DATA_DIR", "./data")


def _load_active_artifact() -> dict[str, Any]:
    models_dir = _get_models_dir()
    registry = load_registry(models_dir)
    active_version = registry.get("active_version")
    if not active_version:
        raise HTTPException(status_code=503, detail="No active ML model is registered.")

    entry = next((m for m in registry.get("models", []) if m.get("version") == active_version), None)
    if entry is None:
        raise HTTPException(status_code=503, detail=f"Active model '{active_version}' missing from registry.")

    artifact_path = models_dir / str(entry["artifact"])
    cache_key = str(artifact_path)
    if not artifact_path.exists():
        raise HTTPException(status_code=503, detail=f"Model artifact '{entry['artifact']}' not found.")

    mtime = artifact_path.stat().st_mtime
    cached = _MODEL_CACHE.get(cache_key)
    if cached and cached.get("_mtime") == mtime:
        return cached

    loaded = joblib.load(artifact_path)
    loaded["_mtime"] = mtime
    _MODEL_CACHE[cache_key] = loaded
    return loaded


def _classify(predicted: float) -> str:
    if predicted >= 85.0:
        return "Excellent"
    if predicted >= 70.0:
        return "Good"
    if predicted >= 50.0:
        return "Average"
    return "At Risk"


def _compute_factors(item: PredictionInput, artifact: dict[str, Any]) -> tuple[list[str], list[dict[str, Any]]]:
    medians: dict[str, float] = artifact.get("feature_medians", {})
    stds: dict[str, float] = artifact.get("feature_stds", {})
    sensitivities: dict[str, float] = artifact.get("feature_sensitivities", {})

    data = item.model_dump()
    contributions: list[dict[str, Any]] = []
    for col in NUMERIC_FEATURES:
        val = float(data[col])
        med = float(medians.get(col, val))
        sd = max(float(stds.get(col, 1.0)), 1e-6)
        sens = float(sensitivities.get(col, 0.0))
        impact = round(((val - med) / sd) * sens, 1)
        label = FEATURE_LABELS[col]
        if col == "attendance_percentage":
            detail = f"{label} ({val:.0f}%)" if val >= 75 else f"{label} ({val:.0f}%, below 75%)"
        elif col == "study_hours_per_day":
            detail = f"{label} ({val:.1f} hrs)"
        else:
            detail = f"{label} ({val:.0f}/100)"
        contributions.append(
            {
                "feature": col,
                "label": detail,
                "value": val,
                "impact": impact,
                "direction": "positive" if impact >= 0 else "negative",
            }
        )

    contributions.sort(key=lambda c: abs(c["impact"]), reverse=True)
    top_factors = contributions[:4]
    text_factors: list[str] = []
    for f in top_factors:
        if f["feature"] == "attendance_percentage" and f["value"] < 75:
            text_factors.append("Attendance below 75%")
        elif f["direction"] == "negative":
            text_factors.append(f"Low {FEATURE_LABELS[f['feature']].lower()}")
        else:
            text_factors.append(f"Strong {FEATURE_LABELS[f['feature']].lower()}")

    return text_factors, top_factors


def _predict_one(item: PredictionInput, artifact: dict[str, Any]) -> dict[str, Any]:
    pipeline = artifact["pipeline"]
    row_df = pd.DataFrame([item.model_dump()])
    raw_pred = float(pipeline.predict(row_df)[0])
    predicted = round(max(0.0, min(100.0, raw_pred)), 1)

    half_width = float(artifact.get("interval_half_width", 6.0))
    lower = round(max(0.0, predicted - half_width), 1)
    upper = round(min(100.0, predicted + half_width), 1)

    category = _classify(predicted)
    needs_support = category == "At Risk" or item.attendance_percentage < 75.0
    factors, factor_details = _compute_factors(item, artifact)

    return {
        "predicted_marks": predicted,
        "lower_bound": lower,
        "upper_bound": upper,
        "category": category,
        "needs_support": needs_support,
        "factors": factors,
        "factor_details": factor_details,
        "model_version": str(artifact.get("version", "unknown")),
        "data_source": str(artifact.get("data_source", "synthetic")),
        "estimate_disclaimer": (
            "Estimate generated by a model trained on synthetic data."
            if artifact.get("data_source") == "synthetic"
            else "Statistical estimate; do not use as the sole basis for academic decisions."
        ),
    }


@app.get("/health")
def health() -> dict[str, Any]:
    registry = load_registry(_get_models_dir())
    active_version = registry.get("active_version")
    active_entry = next((m for m in registry.get("models", []) if m.get("version") == active_version), None)
    return {
        "status": "ok",
        "model_loaded": active_entry is not None,
        "active_version": active_version,
        "data_source": active_entry.get("data_source") if active_entry else None,
        "model_count": len(registry.get("models", [])),
    }


@app.post("/predict", dependencies=[Depends(verify_internal_key)])
def predict(payload: PredictionInput) -> dict[str, Any]:
    artifact = _load_active_artifact()
    return _predict_one(payload, artifact)


@app.post("/predict/batch", dependencies=[Depends(verify_internal_key)])
def predict_batch(payload: BatchPredictionRequest) -> dict[str, Any]:
    artifact = _load_active_artifact()
    results = [_predict_one(item, artifact) for item in payload.records]
    return {"predictions": results, "model_version": str(artifact.get("version", "unknown"))}


@app.get("/models", dependencies=[Depends(verify_internal_key)])
def list_models() -> dict[str, Any]:
    return load_registry(_get_models_dir())


@app.post("/train", dependencies=[Depends(verify_internal_key)])
async def train_model(
    file: UploadFile | None = File(default=None),
    seed: int = Form(default=42),
    data_source: str = Form(default="synthetic"),
    activate: bool = Form(default=False),
) -> dict[str, Any]:
    models_dir = _get_models_dir()
    data_dir = _get_data_dir()
    uploads_dir = data_dir / "uploads"

    if data_source not in {"synthetic", "institutional"}:
        raise HTTPException(status_code=400, detail="data_source must be 'synthetic' or 'institutional'.")

    temp_path: Path | None = None
    try:
        if file is not None:
            if not (file.filename or "").lower().endswith(".csv"):
                raise HTTPException(status_code=400, detail="Training dataset must be a CSV file.")
            content = await file.read()
            if len(content) > 5 * 1024 * 1024:
                raise HTTPException(status_code=413, detail="Training CSV exceeds 5 MB limit.")
            uploads_dir.mkdir(parents=True, exist_ok=True)
            temp_path = uploads_dir / "latest_upload.csv"
            temp_path.write_bytes(content)
            data_path = temp_path
        else:
            data_path = data_dir / "synthetic_students.csv"
            if not data_path.exists():
                raise HTTPException(status_code=404, detail="Default synthetic training dataset not found.")

        entry = train_and_register(
            data_path=data_path,
            models_dir=models_dir,
            seed=seed,
            data_source=data_source,
            activate=activate,
        )
        return {"model": entry, "registry": load_registry(models_dir)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to train model: {exc}") from exc
    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink(missing_ok=True)


@app.post("/models/{version}/activate", dependencies=[Depends(verify_internal_key)])
def activate_model(version: str) -> dict[str, Any]:
    models_dir = _get_models_dir()
    registry = load_registry(models_dir)
    target = next((m for m in registry.get("models", []) if m.get("version") == version), None)
    if target is None:
        raise HTTPException(status_code=404, detail=f"Model version '{version}' not found.")

    for entry in registry.get("models", []):
        if entry.get("version") == version:
            entry["status"] = "active"
        elif entry.get("status") == "active":
            entry["status"] = "retired"

    registry["active_version"] = version
    save_registry(models_dir, registry)
    _MODEL_CACHE.clear()
    return {"active_version": version, "model": target, "registry": registry}
