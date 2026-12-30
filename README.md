# SPPRS — AI-Based Student Performance Prediction & Personalized Learning Recommendation System

Full-stack implementation following **SPPRS SRS v1.0** and the **Lumina SPPRS** glassmorphic design system (WCAG 2.1 AA, light & dark modes, responsive down to 360px).

## Prerequisites
- **Node.js** LTS (v20+ / v22+ / v24+ tested) and **npm**
- **Python** 3.11+ (3.13 tested) and **pip**
- **MongoDB** 7+ (optional in development — `server` supports automatic `mongodb-memory-server` fallback when `ALLOW_IN_MEMORY_FALLBACK=true` and binaries are cached/downloadable)
- **Docker** & **Docker Compose** (optional, for containerized deployment)

## Architecture
- **`client/`** — React 18, Vite 6, Tailwind CSS v4, React Router, TanStack Query, React Hook Form + Zod, Recharts, Framer Motion, Lucide Icons
- **`server/`** — Node.js + Express 4 REST API (`/api/v1`), MongoDB / Mongoose, JWT 15m access + 7d httpOnly refresh cookie, RBAC + ownership checks, input sanitization, Helmet, CORS, rate limiting, `pdfkit`, `csv-parse`, Swagger UI (`/api/docs`)
- **`ml/`** — Python, FastAPI, scikit-learn, Pandas, NumPy, Joblib (internal key `X-Internal-Key` required; browser never calls ML directly)
- **`docs/`** — [ARCHITECTURE.md](docs/ARCHITECTURE.md) and [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)

## Environment Variables

Copy `.env.example` to `.env` in each service folder and replace dev secrets before production deployment.

| Service | Variable | Default / Description |
| :--- | :--- | :--- |
| `client/.env` | `VITE_API_BASE_URL` | `http://localhost:5000/api/v1` |
| `server/.env` | `PORT` | `5000` |
| `server/.env` | `MONGODB_URI` | `mongodb://127.0.0.1:27017/spprs` |
| `server/.env` | `ALLOW_IN_MEMORY_FALLBACK` | `true` (dev/test only; set `false` in production) |
| `server/.env` | `JWT_ACCESS_SECRET` | Strong random secret (min 32 chars) |
| `server/.env` | `JWT_REFRESH_SECRET` | Strong random secret (min 32 chars) |
| `server/.env` | `JWT_ACCESS_EXPIRES` / `JWT_REFRESH_EXPIRES` | `15m` / `7d` |
| `server/.env` | `CLIENT_ORIGIN` | `http://localhost:5173` (comma-separated allowed origins) |
| `server/.env` | `ML_SERVICE_URL` | `http://127.0.0.1:8000` |
| `server/.env` | `ML_INTERNAL_API_KEY` | Must match `ml/.env` |
| `server/.env` | `BCRYPT_ROUNDS` | `10` (minimum 10) |
| `server/.env` | `COOKIE_SECURE` | `false` locally, `true` behind HTTPS |
| `server/.env` | `MAX_UPLOAD_MB` | `5` |
| `ml/.env` | `ML_INTERNAL_API_KEY` | Shared secret verified via `X-Internal-Key` header |
| `ml/.env` | `ML_MODELS_DIR` | `./models` |
| `ml/.env` | `ML_DATA_DIR` | `./data` |

## Quick Start (Local)

### 1. Start the Python ML Service
```bash
cd ml
pip install -r requirements.txt
cp .env.example .env
# Generate 6,000 synthetic rows (600 students × 10 subjects) & train:
python -m training.generate_data --students 600 --seed 42
python -m training.train --seed 42 --activate
# Or train on a de-identified institutional CSV with the same columns:
# python -m training.train --data path/to/real.csv --data-source institutional --seed 42
uvicorn api.main:app --host 127.0.0.1 --port 8000
```

### 2. Start the Express REST API
```bash
cd server
npm install
cp .env.example .env
npm run seed   # optional; dev startup auto-seeds an empty database
npm run dev
```
- API Base URL: `http://localhost:5000/api/v1`
- OpenAPI / Swagger Docs: `http://localhost:5000/api/docs`

### 3. Start the React Client
```bash
cd client
npm install
cp .env.example .env
npm run dev
```
- Open `http://localhost:5173`

## Quick Start (Docker Compose)
```bash
docker compose up --build
```
- Client: `http://localhost:5173`
- API: `http://localhost:5000/api/v1` (Docs: `http://localhost:5000/api/docs`)
- ML Service: `http://localhost:8000/health`

## Demo Accounts (Seeded Development Database Only)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Student** | `aanya.sharma@spprs.edu` | `Student@123` |
| **Student** | `rohan.kulkarni@spprs.edu` | `Student@123` |
| **Student** | `meera.nair@spprs.edu` | `Student@123` |
| **Faculty** | `faculty@spprs.edu` | `Faculty@123` |
| **Admin** | `admin@spprs.edu` | `Admin@123` |

## Testing
```bash
# 1. Python ML pipeline & FastAPI tests
cd ml && python -m pytest -v

# 2. Express API integration & RBAC tests (requires MongoDB or cached mongodb-memory-server binary)
cd server && npm test

# 3. React Testing Library tests & production build
cd client && npm test && npm run build
```

## Important Disclosures (SRS ML-14, ML-16)
- The default model (`v1.0`) was trained on **6,000 synthetic rows** (600 students × 10 subjects) and **does not demonstrate real-world accuracy**.
- Predictions are statistical estimates designed to guide proactive support and must **never** be used as the sole basis for any academic penalty.
- Sensitive attributes (`name`, `gender`, `religion`, `caste`, `address`, `email`, `phone`, `dob`, `register_no`) are explicitly excluded and stripped from training pipelines.

## CSV Import Template (SRS Appendix B)
```csv
registerNo,subjectCode,semester,internal,assignment,classesHeld,classesAttended
REG2024CS042,MATH204,4,44,55,40,28
REG2024CS057,CS301,4,91,95,40,39
```

## Troubleshooting
- **`mongodb-memory-server` download error**: Ensure internet access on first run so the binary downloads to `~/.cache/mongodb-binaries`, or install local MongoDB 7+ and set `MONGODB_URI=mongodb://127.0.0.1:27017/spprs` with `ALLOW_IN_MEMORY_FALLBACK=false`.
- **ML service shows "Offline Fallback"**: Start FastAPI on port `8000` and confirm `ML_INTERNAL_API_KEY` matches in both `server/.env` and `ml/.env`. Saved predictions remain visible with their original timestamps.
- **CORS / cookie errors**: Verify `CLIENT_ORIGIN` in `server/.env` matches your browser origin exactly (e.g., `http://localhost:5173`).
- **Port already in use**: Override `PORT` in `server/.env` or pass `--port` to `uvicorn` and update `ML_SERVICE_URL`.
