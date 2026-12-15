# Backend architecture and deployment

## Service-to-branch mapping

| Render service | Branch | Purpose | Public host |
|---|---|---|---|
| digital-fitting-room-api | main | Production API | https://digital-fitting-room-api.onrender.com |
| digital-fitting-room-backend | develop | Staging API | https://digital-fitting-room-backend.onrender.com |

The Vercel project `digital-fitting-room` uses `VITE_API_BASE_URL=https://digital-fitting-room-api.onrender.com` for Production, Preview and Development. The production host must continue to track `main`; do not point the production frontend at the staging service.

Verified on 2026-12-15:
- Production `/health`: HTTP 200.
- Production `/ready`: HTTP 200; Neon connection probe succeeded.
- OPTIONS preflight from `https://digital-fitting-room.vercel.app`: HTTP 200 and exact origin reflected in `Access-Control-Allow-Origin`.
- Production CORS is restricted to five explicit origins in `backend/app/config.py` and `backend/render.yaml`.

## Backend boundaries

- FastAPI owns app-level session and try-on identifiers. Provider IDs are internal integration references and must never be used as frontend job identifiers.
- Neon stores sessions, catalogue entries, fit profiles and independent try-on jobs.
- Clothsy credentials stay server-side. Never expose provider credentials in API responses, frontend environment variables, logs or demo output.
- Mock mode is a development/demo adapter only. Real mode must fail closed if credentials or provider configuration are missing.
- User images are represented in the database by provider image references; do not persist raw image bytes in application tables.

## Release reality

Production `main` is the mock foundation plus B1 job-contract work under review. The real Clothsy adapter and fit-scoring prototype are present on `develop`, not yet promoted to production. The adapter's provider contract has not been verified against a real sandbox credential.

The develop Render Blueprint currently contains wildcard CORS. Do not promote its backend configuration as-is; reconcile it with the five-origin production allow-list first.
