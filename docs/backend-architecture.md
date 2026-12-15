# Backend Architecture

## Runtime and services
FastAPI entry: `backend/app/main.py`; routes/models: `routes.py` / `models.py`; settings: `config.py`; pool: `db.py`; Neon PostgreSQL access via asyncpg.

- Render `digital-fitting-room-api` → `main` production: https://digital-fitting-room-api.onrender.com
- Render `digital-fitting-room-backend` → `develop` staging: https://digital-fitting-room-backend.onrender.com

## Endpoints
- `GET /health`: liveness only, no DB call.
- `GET /ready`: PostgreSQL `SELECT 1`.
- `POST /session`: validate person image payload, upload/mock provider image and persist session.
- `POST /tryon`: validate session/garment, submit/mock provider job and persist processing result.
- `GET /tryon/{session_id}/status`: read latest result and query provider status when real mode is enabled.

## Database schema
- `sessions`: UUID primary key, provider `person_image_id`, lifecycle status and creation timestamp.
- `tryon_results`: UUID primary key, session FK, garment ID, nullable result URL, nullable numeric fit score, status and creation timestamp. The develop integration adds nullable `clothsy_tryon_id` through `migration_clothsy_tryon_id.sql`; review/apply that migration before promoting the provider integration.
- `wardrobe` is not in current main schema. A separate unmerged branch proposes it; see its promotion audit before applying.

## Clothsy adapter
Production mock mode uses `USE_MOCK_CLOTHSY=true`. `CLOTHSY_API_KEY` is server-side only. Real mode requires a verified key and sandbox contract. Client must use timeouts, bounded retries, idempotency and safe error normalization. Never log keys or image payloads.

## Fit scoring
Fit score is nullable. The develop implementation accepts optional measured chest/waist/hip garment-ease values. It returns insufficient-data when calibrated inputs are absent. This provisional heuristic is not a validated fit prediction; missing landmarks/measurements means null, not a fabricated score.

## Latency and operations
Measure API latency, provider submission/completion latency, polling count, retries/timeouts and failure rate. Avoid logging credentials or image payloads.
