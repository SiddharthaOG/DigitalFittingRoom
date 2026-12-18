# API contract

This document describes the B1 job-oriented API deployed on production `main`. The current production web app uses the B1 catalogue, consent-gated manual try-on flow, and mock demo endpoint. Clothsy provider rendering remains disabled.

## New contract

- `POST /sessions`: requires `person_image_base64` and literal `consent: true`; returns `session_id`, `expires_at`. Sessions expire after 24 hours. Strict decoded-size/MIME validation remains B6 work.
- `GET /garments`: returns active Neon catalogue records: `garment_id`, `title`, `image_url`, `sizes`, `size_chart`, `style_tag`. `sizes` is the authoritative picker list. `size_chart` is a presentation-only measurement reference, shaped as `{ "unit": "cm", "sizes": { "M": { "shoulder": 44, "waist": 102, "hem": 104 } } }`; do not treat it as a fit recommendation or claim that the current backend calculates fit from it. Provider IDs remain private. Seeded demo garments have NULL provider IDs and are mock-only.
- `POST /tryons`: requires `session_id`, `garment_id`, `garment_title`, `consent: true`, and stable `idempotency_key`; returns app `tryon_id`, `provider_status`, `status_url`. Same-key/same-request replay returns the original job; changed payload returns 409.
- `GET /tryons/{tryon_id}`: independent job state, optional result URL, structured fit and timing. Missing fit evidence is `insufficient_data`, with null score.
- `POST /demo/tryon`: creates a synthetic demo session with server-side `consent: true`, creates one mock try-on job, and returns `session_id` plus `tryon_id`. It does not accept or upload a user photo; the frontend polls the returned `tryon_id` through `GET /tryons/{tryon_id}`.
- `GET /health`: liveness probe; returns HTTP 200 while the API process is serving.
- `GET /ready`: readiness probe; returns HTTP 200 when the database is connected and required schema is present, otherwise a non-200 degraded response.
- Errors use `{"error":"...","code":"..."}`.

## Deprecated legacy aliases

All aliases are marked deprecated in OpenAPI and their docstrings direct callers to `/sessions`, `/tryons`, and `/tryons/{tryon_id}`.

- `POST /session` accepts the old base64 payload and returns only `{"session_id":"..."}`.
- `POST /tryon` accepts old `session_id` and `garment_id`, returns `{"status":"processing"}`.
- `GET /tryon/{session_id}/status` returns the latest session job in the old shape: `status`, `result_url`, `fit_score`. The score is always null; no synthetic precision is generated.

For compatibility, missing consent on legacy `POST /session` is warning-logged and stored as false. Missing consent on legacy `POST /tryon` is tolerated only while mock mode is enabled, to preserve older mock-only clients. Explicit false is rejected. New routes always require literal true. The production frontend migration and browser verification are complete; the deprecated aliases remain only for backward compatibility and should be removed in a separate reviewed change after confirming that no external clients still depend on them.

## Frontend migration — completed on production main

The Stage 2 UI migration is merged and deployed. The manual fitting flow fetches catalogue IDs from `GET /garments`, requires a photo plus explicit session-only consent, creates a session with `consent: true`, creates a job with a stable UUID idempotency key, and polls by app `tryon_id`. The one-tap demo flow calls `POST /demo/tryon` and polls the same job endpoint using the server-created synthetic consented session. The UI renders the honest `insufficient_data` state when verified fit evidence is unavailable. Playwright coverage is in `frontend/tests/e2e/` and runs in GitHub Actions.

## Mock versus real

B1 creates mock provider references only. Seeded garments have no verified Clothsy provider IDs. B2 safe provider orchestration and sandbox contract tests are required before real mode.


### Garment size-chart contract (added for Stage 2)

Each garment includes `sizes: string[]` and `size_chart: { unit: string, sizes: Record<string, Record<string, number>> }`. The picker must use `sizes`; the selected size can be used to display the corresponding `size_chart.sizes[selectedSize]` measurements. This is catalogue metadata only. B1 does not contain a `fit_scoring.py` implementation: its persisted fit result remains `insufficient_data` with `overall_score: null` and `recommended_size: null` until verified body measurements and a validated scoring implementation exist. The frontend must display the chart as garment reference data, not as a calculated recommendation.
