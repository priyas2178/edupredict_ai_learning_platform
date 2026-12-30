"""Pytest suite covering SRS ML-01..ML-17 and TC-17, TC-18, TC-30, TC-31."""
from __future__ import annotations

import os
from pathlib import Path
import pandas as pd
from fastapi.testclient import TestClient

from api.main import app
from training.generate_data import generate_synthetic_dataset
from training.train import train_and_register

API_KEY = "spprs-test-key"


def _headers() -> dict[str, str]:
    return {"X-Internal-Key": API_KEY}


def test_synthetic_data_volume_and_ranges(tmp_path: Path) -> None:
    csv_path = tmp_path / "syn.csv"
    df = generate_synthetic_dataset(n_students=500, seed=7, output_path=csv_path)
    assert len(df) >= 5000
    assert df["student_id"].nunique() == 500
    forbidden = {"name", "gender", "religion", "caste", "address"}
    assert forbidden.isdisjoint(set(c.lower() for c in df.columns))
    for col in [
        "previous_semester_marks",
        "previous_overall_performance",
        "internal_marks",
        "assignment_score",
        "attendance_percentage",
        "final_marks",
    ]:
        assert df[col].between(0, 100).all()
    assert df["study_hours_per_day"].between(0, 16).all()


def test_reproducibility_with_same_seed(tmp_path: Path) -> None:
    data_path = tmp_path / "data.csv"
    generate_synthetic_dataset(n_students=60, seed=42, output_path=data_path)

    run1 = train_and_register(data_path=data_path, models_dir=tmp_path / "m1", seed=123, version="v1.0")
    run2 = train_and_register(data_path=data_path, models_dir=tmp_path / "m2", seed=123, version="v1.0")

    assert run1["algorithm_key"] == run2["algorithm_key"]
    assert run1["test_metrics"] == run2["test_metrics"]
    assert run1["cv_results"] == run2["cv_results"]
    assert len(run1["cv_results"]) == 4


def test_api_key_required_and_predict_flow(monkeypatch) -> None:
    monkeypatch.setenv("ML_INTERNAL_API_KEY", API_KEY)
    client = TestClient(app)

    # /health works without key
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["model_loaded"] is True

    valid_payload = {
        "previous_semester_marks": 58,
        "previous_overall_performance": 61,
        "internal_marks": 38,
        "assignment_score": 55,
        "attendance_percentage": 70,
        "study_hours_per_day": 1.5,
        "subject_code": "MATH204",
    }

    # Missing key rejected (NFR-SEC-08)
    assert client.post("/predict", json=valid_payload).status_code == 401

    # Valid predict returns full structured response (TC-17)
    resp = client.post("/predict", json=valid_payload, headers=_headers())
    assert resp.status_code == 200
    body = resp.json()
    assert 0 <= body["predicted_marks"] <= 100
    assert body["lower_bound"] <= body["predicted_marks"] <= body["upper_bound"]
    assert body["category"] in {"Excellent", "Good", "Average", "At Risk"}
    assert body["needs_support"] is True
    assert len(body["factors"]) >= 1
    assert body["model_version"]

    # Missing required field rejected (TC-18)
    missing_payload = dict(valid_payload)
    missing_payload.pop("internal_marks")
    assert client.post("/predict", json=missing_payload, headers=_headers()).status_code == 422

    # Out-of-range field rejected (ML-01)
    bad_payload = dict(valid_payload, internal_marks=105)
    assert client.post("/predict", json=bad_payload, headers=_headers()).status_code == 422


def test_invalid_training_file_rejected(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("ML_INTERNAL_API_KEY", API_KEY)
    monkeypatch.setenv("ML_MODELS_DIR", str(tmp_path / "models"))
    monkeypatch.setenv("ML_DATA_DIR", str(tmp_path / "data"))
    client = TestClient(app)

    bad_csv = b"wrong_col_a,wrong_col_b\n1,2\n"
    resp = client.post(
        "/train",
        files={"file": ("bad.csv", bad_csv, "text/csv")},
        data={"seed": "42", "data_source": "institutional", "activate": "false"},
        headers=_headers(),
    )
    assert resp.status_code == 400
    assert "Missing required training columns" in resp.json()["detail"]

    bad_ext = client.post(
        "/train",
        files={"file": ("notes.txt", b"hello", "text/plain")},
        headers=_headers(),
    )
    assert bad_ext.status_code == 400


def test_candidate_does_not_overwrite_active_without_activation(tmp_path: Path) -> None:
    data_path = tmp_path / "data.csv"
    df = generate_synthetic_dataset(n_students=40, seed=11, output_path=data_path)
    # Include a sensitive column to verify ML-15/ML-17 stripping
    df["gender"] = "F"
    df["name"] = "Anon"
    df.to_csv(data_path, index=False)

    models_dir = tmp_path / "models"
    first = train_and_register(data_path=data_path, models_dir=models_dir, seed=42, activate=True)
    second = train_and_register(data_path=data_path, models_dir=models_dir, seed=99, activate=False)

    assert first["status"] == "active"
    assert second["status"] == "candidate"
    assert set(second["dropped_sensitive_columns"]) == {"gender", "name"}
    assert pd.read_csv(data_path)["gender"].iloc[0] == "F"


def test_batch_predict_and_missing_field_name(monkeypatch) -> None:
    monkeypatch.setenv("ML_INTERNAL_API_KEY", API_KEY)
    client = TestClient(app)

    rec1 = {
        "previous_semester_marks": 80,
        "previous_overall_performance": 82,
        "internal_marks": 85,
        "assignment_score": 88,
        "attendance_percentage": 92,
        "study_hours_per_day": 3.5,
        "subject_code": "CS301",
    }
    rec2 = {
        "previous_semester_marks": 45,
        "previous_overall_performance": 48,
        "internal_marks": 35,
        "assignment_score": 40,
        "attendance_percentage": 68,
        "study_hours_per_day": 1.0,
        "subject_code": "MATH204",
    }

    batch = client.post("/predict/batch", json={"records": [rec1, rec2]}, headers=_headers())
    assert batch.status_code == 200
    preds = batch.json()["predictions"]
    assert len(preds) == 2
    assert preds[0]["predicted_marks"] > preds[1]["predicted_marks"]

    # Missing field specifically names the missing field (TC-18)
    incomplete = dict(rec1)
    incomplete.pop("internal_marks")
    err = client.post("/predict", json=incomplete, headers=_headers())
    assert err.status_code == 422
    assert any("internal_marks" in str(item.get("loc", [])) for item in err.json()["detail"])


def test_models_list_and_activate(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("ML_INTERNAL_API_KEY", API_KEY)
    monkeypatch.setenv("ML_MODELS_DIR", str(tmp_path / "models"))
    data_path = tmp_path / "data.csv"
    generate_synthetic_dataset(n_students=35, seed=5, output_path=data_path)
    train_and_register(data_path=data_path, models_dir=tmp_path / "models", seed=5, activate=True)
    second = train_and_register(data_path=data_path, models_dir=tmp_path / "models", seed=6, activate=False)

    client = TestClient(app)
    listing = client.get("/models", headers=_headers())
    assert listing.status_code == 200
    assert listing.json()["active_version"] == "v1.0"

    act = client.post(f"/models/{second['version']}/activate", headers=_headers())
    assert act.status_code == 200
    assert act.json()["active_version"] == second["version"]
    assert client.post("/models/v99.9/activate", headers=_headers()).status_code == 404
