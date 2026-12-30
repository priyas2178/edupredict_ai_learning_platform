# SPPRS Architecture & Traceability Notes

## 1. System Architecture
```
React Client (Vite :5173)
   │  HTTPS / JSON + Bearer JWT + httpOnly refresh cookie
   ▼
Express REST API (:5000 /api/v1)
   ├── MongoDB via Mongoose (or mongodb-memory-server dev fallback)
   ├── Rule-based Recommendation Engine (RE-01..RE-09 + §7.4 weekly planner)
   ├── PDF Report Generator (pdfkit)
   └── FastAPI ML Service (:8000, protected by X-Internal-Key)
          └── Saved scikit-learn Pipeline (model_v1.0.joblib + registry.json)
```

## 2. Requirements Traceability Highlights
| SRS Group | Implementation |
| :--- | :--- |
| `FR-AUTH-01..12` | `server/src/controllers/authController.js`, `server/src/middleware/auth.js`, `client/src/pages/AuthPage.jsx` |
| `FR-PRO-01..05` | `server/src/controllers/authController.js` (`/users/me`, `/users/me/photo`), `client/src/pages/ProfilePage.jsx` |
| `FR-ADM-01..11` | `server/src/controllers/adminController.js`, `client/src/pages/admin/AdminManage.jsx`, `AdminAuditLog.jsx` |
| `FR-ACA-01..12` | `server/src/controllers/academicController.js` (Appendix B CSV preview/commit), `FacultyDataEntry.jsx`, `StudentAcademics.jsx` |
| `FR-PRE-01..09` | `server/src/services/predictionService.js`, `server/src/services/mlClient.js`, `StudentPrediction.jsx` |
| `FR-REC-01..08` / `RE-01..09` | `server/src/services/recommendationService.js`, `StudentLearningPlan.jsx`, `FacultyResources.jsx` |
| `ML-01..17` | `ml/training/generate_data.py`, `ml/training/train.py`, `ml/api/main.py`, `AdminModels.jsx` |
| `FR-NOT-01..06` | `emitNotificationOnce` deduplication + `evaluateAchievements`, `StudentAchievements.jsx` |
| `FR-RPT-01..05` | `server/src/services/pdfService.js`, `downloadStudentReport`, `exportSummaryCsv` |
| `UI-01..08` | `client/src/index.css`, `ThemeContext.jsx`, `AppShell.jsx`, `Primitives.jsx` |
