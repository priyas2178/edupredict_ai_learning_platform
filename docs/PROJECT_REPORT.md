# Lumina SPPRS — Complete Project Documentation & Technical Report

**Full Title:** AI-Based Student Performance Prediction and Personalized Learning Recommendation System  
**Short Name:** SPPRS (`Lumina SPPRS`)  
**Version:** 1.0  
**Architecture:** React + Vite → Node.js / Express REST API → MongoDB + Python FastAPI ML Service

---

## 1. Abstract
Lumina SPPRS is a full-stack academic intelligence platform that helps institutions predict final examination performance before exams occur, identify students needing early support, and generate explainable, personalized weekly learning plans. Instead of publicly ranking students, it provides encouraging, role-scoped insights for **Students**, **Faculty**, and **Administrators** with transparent estimates, contributing factors, attendance alerts, downloadable PDF reports with charts, and an immutable mark-change audit log.

## 2. Problem Statement & Objectives
Traditional academic systems only reveal weak performance *after* final exam results are declared, leaving no time for proactive intervention.

| ID | Objective | Implementation Proof |
| :--- | :--- | :--- |
| OBJ-1 | Predict final marks early per subject (0–100) | Live FastAPI ML pipeline returning predicted mark, 80% range, category, and contributing factors |
| OBJ-2 | Identify students needing support early | Automatic flags for predicted `< 50`, attendance `< 75%`, or mark drop `≥ 15` pts (admin-configurable) |
| OBJ-3 | Guide personalized improvement | Rule-based engine (`RE-01`..`RE-09`) matching resources by subject, score, and level + weekly planner |
| OBJ-4 | Track semester progress | Multi-semester trend charts, comparison bars, radar chart, badges, and server-generated PDF reports |
| OBJ-5 | Protect student privacy & data | JWT + httpOnly refresh cookie, server-side RBAC, ownership checks, input sanitization, and audit log |

## 3. System Architecture

```mermaid
flowchart LR
    B["React + Vite Client (:5173)"] -->|"JSON + Bearer JWT + httpOnly Cookie (via /api/v1 proxy)"| E["Express REST API (:5000)"]
    E -->|"Mongoose ODM"| M["MongoDB (:27017 / spprs)"]
    E -->|"X-Internal-Key Header"| F["FastAPI ML Service (:8000)"]
    F -->|"joblib Pipeline"| P["model_v1.0.joblib + registry.json"]
    E -->|"PDFKit"| R["PDF Performance Reports"]
```

- **Key Isolation Rule:** The browser **never** calls MongoDB or the Python ML service directly. Only the Express API accesses both, authenticating ML requests via the shared `X-Internal-Key` header.

## 4. Tech Stack
- **Frontend (`client/`):** React 18, Vite 6, React Router, Tailwind CSS v4, TanStack Query, React Hook Form + Zod, Recharts, Framer Motion, Lucide Icons, Vitest + React Testing Library.
- **Backend (`server/`):** Node.js LTS, Express 4, MongoDB + Mongoose 8, Zod validation, bcryptjs (cost 10), JWT (15-min access + 7-day rotated httpOnly refresh cookie), Helmet, CORS, express-rate-limit, multer (size/type limits), csv-parse, PDFKit, Swagger UI (`/api/docs`), Jest + Supertest.
- **ML Service (`ml/`):** Python 3.13, FastAPI, Uvicorn, Pandas, NumPy, scikit-learn, Joblib, Pydantic, pytest.

## 5. Folder Structure
```text
├── client/                  # React + Vite frontend
│   └── src/
│       ├── components/      # AppShell layout, glassmorphic UI primitives & PredictionGauge
│       ├── data/            # Canonical 14 departments & 4 years catalog
│       ├── hooks/           # AuthContext (JWT refresh + role routing)
│       ├── pages/           # Landing, Auth, Profile, student/, faculty/, admin/
│       ├── services/        # Axios instance with auto-refresh & friendly errors
│       ├── theme/           # Light/dark ThemeContext persisted to localStorage
│       └── test/            # Vitest + React Testing Library suite
├── server/                  # Express REST API
│   ├── scripts/             # verify-registration.js (tests all 14×4 dept/year combos)
│   ├── src/
│   │   ├── config/          # env, db, departments, OpenAPI 3.0.3 spec (46 paths)
│   │   ├── controllers/     # auth, admin, academic (CSV), feature (ML/plans/PDF)
│   │   ├── middleware/      # requireAuth, requireRole, validate, sanitizeRequest, errorHandler
│   │   ├── models/          # 24 Mongoose schemas with indexes & constraints
│   │   ├── routes/          # /api/v1 router + multer + rate limiting
│   │   ├── seed/            # seed.js (base demo) & enrich.js (full rich dataset)
│   │   ├── services/        # mlClient, prediction, recommendation, pdf, audit, settings
│   │   ├── utils/           # errors, JWT/token hashing helpers
│   │   └── validators/      # Zod request schemas
│   └── tests/               # api.test.js (21 tests) & e2e.test.js (live ML E2E)
├── ml/                      # Python FastAPI ML service
│   ├── api/main.py          # /health, /predict, /predict/batch, /train, /models, /activate
│   ├── data/                # synthetic_students.csv (6,000 rows, 600 students)
│   ├── models/              # model_v1.0.joblib + registry.json
│   ├── training/            # generate_data.py & train.py (5-fold grouped CV)
│   └── tests/test_ml.py     # 7 pytest checks
├── docs/                    # ARCHITECTURE.md, DATABASE_SCHEMA.md, PROJECT_REPORT.md
├── docker-compose.yml       # Optional Mongo + ML + Server + Client stack
└── start-spprs.bat          # 1-click Windows launcher for all 4 local services
```

## 6. Machine Learning Pipeline & Exact Metrics

### Features (Pre-Exam Only — Zero Leakage)
1. `previous_semester_marks` (0–100)
2. `previous_overall_performance` (0–100)
3. `internal_marks` (0–100)
4. `assignment_score` (0–100)
5. `attendance_percentage` (0–100)
6. `study_hours_per_day` (0–16)
7. `subject_code` (categorical, one-hot encoded inside the saved scikit-learn `Pipeline`)

- **Target:** `final_marks` (0–100).
- **Sensitive attributes excluded & stripped during training:** `name`, `student_name`, `email`, `phone`, `gender`, `sex`, `religion`, `caste`, `community`, `address`, `dob`, `date_of_birth`, `register_no`, `registerno`.
- **Leakage prevention:** `GroupShuffleSplit` by `student_id` (80% train / 20% test — zero student overlap) and **5-fold `GroupKFold`** CV on training set only. Test set evaluated **once**.

### 4-Model Cross-Validation Comparison (`model_v1.0`, from `ml/models/registry.json`)
Dataset: **6,000 synthetic rows** (600 students × 10 subjects, seed `42`, 4,800 train / 1,200 test).

| Candidate Model | CV MAE | CV RMSE | CV R² | CV At-Risk Recall |
| :--- | ---: | ---: | ---: | ---: |
| **Linear Regression (Active)** | **3.943** | **5.291** | **0.8755** | **0.7046** |
| Random Forest | 4.088 | 5.421 | 0.8694 | 0.6815 |
| Decision Tree | 4.762 | 6.192 | 0.8297 | 0.6412 |
| Mean Baseline | 12.179 | 15.072 | -0.0045 | 0.0000 |

- **Held-Out Test Set Metrics (`v1.0`):** MAE **`4.015`**, RMSE **`5.28`**, R² **`0.8709`**, At-Risk Recall **`0.7069`**, 80% prediction interval half-width **`±6.1` marks**.
- **Important Disclosure (ML-14, ML-16):** Because `v1.0` was trained on **synthetic data**, these metrics **do not prove real-world accuracy**. Predictions are statistical estimates to guide proactive support and must never be used as the sole basis for any academic penalty. Admins can upload a de-identified institutional CSV via `/admin/models` to retrain candidate models and explicitly confirm activation.

### Performance Categories (Admin-Configurable)
- **Excellent:** `85+`
- **Good:** `70–84`
- **Average:** `50–69`
- **At Risk:** `< 50`
- **Support Flags:** Also flagged if attendance `< 75%` or marks drop `≥ 15` points from previous semester.
- **Graceful Degradation:** If required inputs are missing, the API names them explicitly (never invents values). If the ML service is offline, the last saved prediction is shown with its timestamp.

## 7. Explainable Recommendation Engine (SRS §7)
- **Subject Score Formula:** `0.50 × internal + 0.20 × assignment + 0.30 × previous` (missing components rescale remaining weights to sum to `1`).
- **Worked Example (SRS §7.5):** Internal `38`, Assignment `55`, Previous `45` → `19 + 11 + 13.5 = 43.5` (**Weak / Beginner**).
- **Rules:**
  - `RE-01` Weak (`< 50`) → Beginner tutorial, practice questions & daily exercise (High)
  - `RE-02` Predicted At Risk → Extra support session & core recap (High)
  - `RE-03` Developing (`50–69`) → Targeted practice & weekly revision (Medium)
  - `RE-04` Strong (`70+`) → Advanced challenge & periodic revision (Low)
  - `RE-05` Attendance `< threshold` → Attendance recovery plan & exact consecutive classes needed (High)
  - `RE-06` Avg study `< 2 hrs/day` → Suggest +30 min daily block (Medium)
  - `RE-07` Assignment `< 50` → Assignment review & earlier start (Medium)
  - `RE-08` Marks drop `≥ 15` pts → Topic review & faculty consultation (High)
  - `RE-09` Repeatedly skipped task → Shorter 25-min micro-sprint (Low)
- **Weekly Planner (§7.4):** Orders weakest subjects first (~50% weak / ~33% developing / ~17% strong), builds 25–50 min sessions strictly within each student's configured daily hours, automatically schedules **1d / 3d / 7d spaced revisions** upon task completion, and preserves completed task history when marks change.

## 8. Departments & Year Coverage (Student Registration)
All **14 departments** with **4 year options (`1st Year`–`4th Year`) = 56 combinations**:
1. Computer Science and Engineering (`CSE`)
2. Information Technology (`IT`)
3. Artificial Intelligence and Data Science (`AI & DS`)
4. Artificial Intelligence and Machine Learning (`AI & ML`)
5. Electronics and Communication Engineering (`ECE`)
6. Electrical and Electronics Engineering (`EEE`)
7. Mechanical Engineering (`MECH`)
8. Civil Engineering (`CIVIL`)
9. Computer Science and Business Systems (`CSBS`)
10. Cyber Security (`CYBER`)
11. Computer Science and Design (`CSD`)
12. Biotechnology (`BIOTECH`)
13. Chemical Engineering (`CHEM`)
14. Automobile Engineering (`AUTO`)

## 9. Live Populated Database Snapshot (After `npm run enrich`)
| Collection | Count | Contents |
| :--- | ---: | :--- |
| Departments | 14 | All 14 engineering & technology departments |
| Class Groups | 58 | 56 dept × year classes + `CSE-A` & `CSE-B` |
| Subjects | 10 | All 10 ML-trained subject codes |
| Faculty | 4 | Realistic faculty advisors with assignments |
| Students | 27 | 25 diverse demo students across all 14 depts + user-created accounts |
| Academic Records | 384 | Sem 1–3 historical finals + Sem 4 active assessments |
| Attendance | 150 | Held/attended counts across core subjects |
| Study Logs | 145 | Multi-day sessions powering 7-day streaks & badges |
| Predictions | 186 | Live ML estimates (`v1.0`) + multi-date history snapshots |
| Resources | 33 | Beginner / Intermediate / Advanced (verified stable URLs or empty for faculty) |
| Recommendations | 209 | Active + Completed rule-based items |
| Tasks | 657 | Pending, Started, Completed & 1d/3d/7d spaced revision tasks |
| Notifications | 51 | Deduplicated per active risk/attendance/drop condition |
| Support Notes | 6 | Private advisor notes (visible to staff only) |
| Audit Logs | 68 | Immutable mark, attendance, auth & model change trail |

## 10. Key Security Controls
- Server-enforced **RBAC** (`student`, `faculty`, `admin`) and **ownership checks** on every endpoint (including what-if, recommendations, tasks, study plans, achievements, attendance, resources, and PDF reports).
- Registration **always** assigns `role: 'student'`, ignoring any injected role field.
- Passwords hashed with **bcrypt (cost 10)**; 15-min JWT access token + 7-day rotated httpOnly refresh cookie (SHA-256 hashed in DB).
- **Helmet** security headers, restricted **CORS** (`http://localhost:5173,http://127.0.0.1:5173`), **rate limiting** on login/reset, recursive **NoSQL input sanitization**, and upload type/size limits (CSV 5 MB, photo 2 MB).
- Soft delete enforced: students with academic history return `409 HAS_ACADEMIC_HISTORY` on permanent delete.
- Append-only **AuditLog** recording actor, timestamp, old value, and new value for every mark/attendance/threshold/model change.

## 11. Verification & Test Results
| Suite | Command | Result |
| :--- | :--- | :--- |
| Python ML (`pytest`) | `cd ml && python -m pytest -v` | **7/7 passed** |
| Server API & RBAC (`Jest`) | `cd server && npm test` (with `TEST_MONGODB_URI`) | **21/21 passed** |
| Live E2E (`Jest` + live FastAPI ML) | `cd server && npx jest tests/e2e.test.js --runInBand` | **1/1 passed** (`349 ms`) |
| Registration Matrix Script | `cd server && node scripts/verify-registration.js` | **56/56 passed** |
| React UI (`Vitest`) + Build | `cd client && npm test && npm run build` | **6/6 passed**, build OK |

## 12. Demo Accounts & 1-Click Run
- **Web App:** `http://127.0.0.1:5173`
- **API Docs (Swagger/OpenAPI):** `http://127.0.0.1:5000/api/docs`
- **ML Health:** `http://127.0.0.1:8000/health`
- **1-Click Windows Launcher:** Double-click [`start-spprs.bat`](../start-spprs.bat) in the project root.

| Role | Email | Password |
| :--- | :--- | :--- |
| Student (Rich Dashboard) | `aanya.sharma@spprs.edu` | `Student@123` |
| Student (At-Risk Profile) | `rohan.kulkarni@spprs.edu` | `Student@123` |
| Student (Excellent Profile) | `meera.nair@spprs.edu` | `Student@123` |
| Faculty (Lead Advisor) | `faculty@spprs.edu` | `Faculty@123` |
| Faculty (AI & DS) | `priya.venkat@spprs.edu` | `Faculty@123` |
| Admin | `admin@spprs.edu` | `Admin@123` |

## 13. Viva / Presentation Talking Points
1. **Why grouped train/test split & CV?** Prevents *student-level data leakage* — one student never appears in both train and test sets.
2. **Why compare 4 models including a Mean Baseline?** Proves the selected model genuinely beats a naïve predictor and lets CV RMSE pick fairly (Linear Regression beat Random Forest on this dataset: CV RMSE `5.291` vs `5.421`).
3. **Why rule-based recommendations instead of a black box?** Every recommendation is 100% explainable, auditable, and states the exact rule trigger, priority, and estimated minutes.
4. **How do you handle ML service downtime?** Marks still save and audit cleanly; prediction endpoints fall back to the last saved estimate with its original timestamp (`FR-PRE-09`).
5. **Why MongoDB?** Document model naturally stores snapshots (`Prediction.inputs`, `factorDetails`), nested weekly availability (`mon`–`sun`), flexible audit diffs (`oldValue`/`newValue`), and role-scoped records cleanly.
6. **Ethical safeguards?** No sensitive demographic attributes in ML features, predictions always carry an estimate disclaimer and likely range, and students are never publicly ranked against peers.
