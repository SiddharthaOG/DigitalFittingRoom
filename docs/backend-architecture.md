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
- Local configuration defaults to mock mode. Production provider mode is controlled by Render environment; the API's real mode fails closed if credentials or provider configuration are missing and never silently falls back to mock output. A provider-confirmed production job was observed completed on 2027-01-01 and returned a Clothsy-hosted JPEG. Its 16.9-hour `end_to_end_ms` is time from job creation to the first status request that observed completion, not confirmed provider render time. The first Clothsy status GET returned 200, but the API's PostgreSQL update failed with an ambiguous parameter type and returned 500. The deployed frontend treated the failed status GET as terminal and stopped polling; a later manual check observed completion. Provider submission and the successful final status request each took about 1.2 seconds; actual provider completion time is unknown. The review branch adds bounded transient GET retries, not yet deployed.
- Fit Concierge is a stateless, deterministic `/concierge/ask` API. It reads catalogue facts server-side and treats custom garment details as user-entered context; it does not persist conversations, invoke an LLM, calculate fit, or recommend sizes.
- User images are represented in the database by provider image references; do not persist raw image bytes in application tables.

## Release reality

Production `main` includes the catalogue/consent UI, job-oriented API, provider adapter, and synthetic one-tap mock demo route. On 2027-01-01, production returned a provider-confirmed completed try-on job with a reachable Clothsy-hosted JPEG. Its recorded status-observation interval was about 16.9 hours because the first status GET failed at the API database-update step and the deployed frontend stopped polling on that error. A later manual check observed completion. Provider submission and the successful final status request each took about 1.2 seconds; actual provider render time is unknown. This single observation does not establish reliable provider turnaround or current environment configuration. No validated fit-scoring engine, persistent user accounts/wardrobes, or LLM-backed Concierge is present.

The develop Render Blueprint currently contains wildcard CORS. Do not promote its backend configuration as-is; reconcile it with the five-origin production allow-list first.
