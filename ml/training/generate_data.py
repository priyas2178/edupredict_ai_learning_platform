"""Generate reproducible synthetic student performance data (SRS ML-13, ML-15).

Produces >= 5,000 rows with realistic correlations, noise, and outliers.
Sensitive attributes (name, gender, religion, caste, address) are never generated.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
import pandas as pd

SUBJECTS = [
    "MATH204",
    "CS301",
    "CS302",
    "CS304",
    "CS305",
    "CS401",
    "CS402",
    "AI301",
    "EC201",
    "ENG201",
]

SUBJECT_OFFSETS = {
    "MATH204": -3.2,
    "CS301": 2.4,
    "CS302": 1.1,
    "CS304": -1.5,
    "CS305": 0.4,
    "CS401": -0.8,
    "CS402": 1.6,
    "AI301": -2.1,
    "EC201": -1.2,
    "ENG201": 3.0,
}


def generate_synthetic_dataset(
    n_students: int = 600,
    seed: int = 42,
    output_path: Path | None = None,
) -> pd.DataFrame:
    """Create a synthetic dataset with 10 subject rows per student."""
    rng = np.random.default_rng(seed)
    rows: list[dict[str, object]] = []

    for idx in range(1, n_students + 1):
        student_id = f"SYN-{idx:04d}"
        # Base latent ability across a wide spectrum including at-risk learners.
        base_ability = float(np.clip(rng.normal(66.0, 15.5), 22.0, 96.0))
        prev_overall = float(np.clip(base_ability + rng.normal(0.0, 4.0), 18.0, 98.0))
        base_attendance = float(np.clip(rng.normal(79.5 + (base_ability - 65.0) * 0.35, 11.5), 35.0, 100.0))
        base_study_hours = float(np.clip(rng.normal(2.9 + (base_ability - 65.0) * 0.04, 1.35), 0.1, 8.5))

        for subject_code in SUBJECTS:
            offset = SUBJECT_OFFSETS.get(subject_code, 0.0)
            prev_sem = float(np.clip(prev_overall + offset * 0.7 + rng.normal(0.0, 6.2), 12.0, 100.0))
            internal = float(np.clip(base_ability + offset + rng.normal(0.0, 5.5), 10.0, 100.0))
            assignment = float(np.clip(0.6 * internal + 0.4 * prev_overall + rng.normal(0.0, 6.5), 10.0, 100.0))
            attendance = float(np.clip(base_attendance + rng.normal(0.0, 5.8), 30.0, 100.0))
            study_hours = float(np.clip(base_study_hours + rng.normal(0.0, 0.65), 0.0, 12.0))

            # Pre-exam causal structure + realistic noise
            final_raw = (
                0.38 * internal
                + 0.22 * prev_sem
                + 0.12 * prev_overall
                + 0.11 * assignment
                + 0.21 * attendance
                + 1.75 * study_hours
                + offset * 0.45
                + rng.normal(0.0, 4.6)
                - 11.2
            )

            # Inject ~3% realistic outliers (illness, surprise recovery, etc.)
            roll = rng.random()
            if roll < 0.015:
                final_raw -= float(rng.uniform(12.0, 24.0))
            elif roll < 0.03:
                final_raw += float(rng.uniform(8.0, 16.0))

            final_marks = float(np.clip(round(final_raw, 1), 0.0, 100.0))

            rows.append(
                {
                    "student_id": student_id,
                    "subject_code": subject_code,
                    "previous_semester_marks": round(prev_sem, 1),
                    "previous_overall_performance": round(prev_overall, 1),
                    "internal_marks": round(internal, 1),
                    "assignment_score": round(assignment, 1),
                    "attendance_percentage": round(attendance, 1),
                    "study_hours_per_day": round(study_hours, 2),
                    "final_marks": final_marks,
                }
            )

    df = pd.DataFrame(rows)
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        df.to_csv(output_path, index=False)
    return df


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate synthetic SPPRS dataset")
    parser.add_argument("--students", type=int, default=600, help="Number of synthetic students (10 rows each)")
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument(
        "--out",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "data" / "synthetic_students.csv",
        help="Output CSV path",
    )
    args = parser.parse_args()
    df = generate_synthetic_dataset(n_students=args.students, seed=args.seed, output_path=args.out)
    print(f"Generated {len(df)} rows for {df['student_id'].nunique()} students -> {args.out}")


if __name__ == "__main__":
    main()
