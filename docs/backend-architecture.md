# Backend architecture and deployment

## Service-to-branch mapping

| Render service | Branch | Purpose | Public host |
|---|---|---|---|
| digital-fitting-room-api | main | Production API | https://digital-fitting-room-api.onrender.com |
| digital-fitting-room-backend | develop | Staging API | https://digital-fitting-room-backend.onrender.com |

The Vercel project `digital-fitting-room` uses `VITE_API_BASE_URL=https://digital-fitting-room-api.onrender.com` for Production, Preview and Development. The production host must continue to track `main`; do not point the production frontend at the staging service.

Verified on 2026-12-18 against the production deployment from main commit `7a1c330`:
- Production `/health`, `/ready`, and `/garments`: HTTP 200; `/ready` reports the database connected.
- OPTIONS preflight from `https://digital-fitting-room.vercel.app`: HTTP 200 with the exact origin reflected in `Access-Control-Allow-Origin`.
- OPTIONS preflight from the PR preview origin `https://digital-fitting-room-git-feat-e2e-playwrigh-77a4ae-siddharthaog.vercel.app`: HTTP 200 with that exact origin reflected.
- Production CORS uses the configured production-origin allow-list and the branch-qualified Vercel preview-origin rule in the deployed API configuration.

## Backend boundaries

- FastAPI owns app-level session and try-on identifiers. Provider IDs are internal integration references and must never be used as frontend job identifiers.
- Neon persists sessions and independent try-on jobs and supplies catalogue entries. The schema defines `fit_profiles`, but the current application code does not read or write fit profiles.
- Clothsy credentials stay server-side. Never expose provider credentials in API responses, frontend environment variables, logs or demo output.
- Mock mode is the current production/demo adapter. Real mode must fail closed if credentials or provider configuration are missing; it must not silently fall back to a mock result.
- User images are represented in the database by provider image references; do not persist raw image bytes in application tables.

## Release reality

Production `main` includes the Stage 2 B1 catalogue/consent UI, job-oriented API, manual mock try-on flow, and one-tap mock demo route. Real Clothsy image upload and rendering remain disabled; the provider orchestration work is in open PR #23 and its account-specific API contract still requires sandbox verification. Do not apply migration 0003 or change the mock-mode environment flag as part of this release.

The develop Render Blueprint currently contains wildcard CORS. Do not promote its backend configuration as-is; reconcile it with the five-origin production allow-list first.
