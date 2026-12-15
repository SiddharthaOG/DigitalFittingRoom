# API contract

This document describes the B1 job-oriented API on `feat/backend-b1-job-contract`; it is not deployed until the migration and PR are reviewed and released.

## New contract

- `POST /sessions`: requires `person_image_base64` and literal `consent: true`; returns `session_id`, `expires_at`. Sessions expire after 24 hours. Strict decoded-size/MIME validation remains B6 work.
- `GET /garments`: returns active Neon catalogue records: `garment_id`, `title`, `image_url`, `sizes`, `style_tag`. Provider IDs remain private. Seeded demo garments have NULL provider IDs and are mock-only.
- `POST /tryons`: requires `session_id`, `garment_id`, `garment_title`, `consent: true`, and stable `idempotency_key`; returns app `tryon_id`, `provider_status`, `status_url`. Same-key/same-request replay returns the original job; changed payload returns 409.
- `GET /tryons/{tryon_id}`: independent job state, optional result URL, structured fit and timing. Missing fit evidence is `insufficient_data`, with null score.
- Errors use `{"error":"...","code":"..."}`.

## Deprecated legacy aliases

All aliases are marked deprecated in OpenAPI and their docstrings direct callers to `/sessions`, `/tryons`, and `/tryons/{tryon_id}`.

- `POST /session` accepts the old base64 payload and returns only `{"session_id":"..."}`.
- `POST /tryon` accepts old `session_id` and `garment_id`, returns `{"status":"processing"}`.
- `GET /tryon/{session_id}/status` returns the latest session job in the old shape: `status`, `result_url`, `fit_score`. The score is always null; no synthetic precision is generated.

For compatibility, missing consent on legacy `POST /session` is warning-logged and stored as false. Missing consent on legacy `POST /tryon` is tolerated only while `USE_MOCK_CLOTHSY=true`, to preserve the old mock-only frontend. Explicit false is rejected. Missing consent is rejected in real mode. New routes always require literal true. Remove aliases only after frontend migration and end-to-end verification.

## Frontend migration

After Kimi's frontend branch is merged: create sessions with consent true; fetch catalogue IDs from `GET /garments`; create jobs with consent true and stable idempotency keys; poll by app `tryon_id`; render structured fit and timing only when available.

## Mock versus real

B1 creates mock provider references only. Seeded garments have no verified Clothsy provider IDs. B2 safe provider orchestration and sandbox contract tests are required before real mode.
