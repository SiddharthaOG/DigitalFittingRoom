# API contract

This document describes the B1 job-oriented API implemented on `feat/backend-b1-job-contract`. It is not deployed to production until its migration and PR have been reviewed and merged.

## Create a session

`POST /sessions`

Request:

```json
{
  "person_image_base64": "<base64 image>",
  "consent": true
}
```

The server requires literal `consent: true`. It stores a provider image reference, not raw image bytes, and returns:

```json
{
  "session_id": "uuid",
  "expires_at": "2026-12-16T13:00:00Z"
}
```

Sessions expire after 24 hours. B6 will add strict decoded-size and MIME validation; the current request-size bound is not a substitute for that validation.

## List garments

`GET /garments`

Returns active catalogue records from Neon. Frontend code must use the returned `garment_id` rather than hardcoding `garment-001`. The endpoint returns an empty list until catalogue rows are loaded. Provider image IDs remain server-side and are never returned to the browser. The real Clothsy integration must only submit catalogue entries whose provider image has been uploaded and verified.

## Create a try-on job

`POST /tryons`

Request:

```json
{
  "session_id": "uuid",
  "garment_id": "catalogue-garment-id",
  "garment_title": "Blue shirt",
  "consent": true,
  "idempotency_key": "client-generated-unique-key"
}
```

The server validates consent, session existence/expiry, and active catalogue membership. The idempotency key is unique; replaying the same key and same request returns the original app job ID. Reusing a key for a different request returns HTTP 409.

Response (202):

```json
{
  "tryon_id": "uuid",
  "provider_status": "processing",
  "status_url": "/tryons/uuid"
}
```

The returned `tryon_id` is the application's stable job identifier. Never poll by session ID or by provider ID.

## Poll a job

`GET /tryons/{tryon_id}`

Returns the independent job state, result URL when complete, structured fit assessment, and timing fields:

```json
{
  "tryon_id": "uuid",
  "status": "processing",
  "result_url": null,
  "fit": {
    "status": "insufficient_data",
    "overall_score": null,
    "confidence": "insufficient_data",
    "recommended_size": null,
    "reason": "No verified body measurements and garment size chart supplied.",
    "zones": []
  },
  "created_at": "2026-12-15T13:00:00Z",
  "completed_at": null,
  "upload_ms": null,
  "tryon_ms": null,
  "poll_total_ms": null,
  "end_to_end_ms": null
}
```

Mock completion is deterministic and scoped to the requested app job ID. The mock image URL is not a real try-on result. Timing fields remain null unless actually measured.

## Errors

Errors use the envelope `{ "error": "...", "code": "..." }`. Validation errors use HTTP 422; missing/expired sessions or unknown garments use 404; idempotency conflicts use 409.

## Frontend integration follow-up

After the frontend polish branch is merged, wire the UI to:
1. Create a session with `consent: true`.
2. Fetch `GET /garments` and use the returned `garment_id` and `title`.
3. Create a job with `POST /tryons`, including `consent: true` and a stable idempotency key.
4. Poll `status_url` / `GET /tryons/{tryon_id}`, not a session-scoped latest-job endpoint.
5. Render the structured `fit` object and timings only when provided; show `insufficient_data` honestly rather than inventing a score.

## Mock versus real

B1's route currently creates mock provider references only. B2 must connect the real Clothsy adapter with safe retries, image reuse, provider contract tests and fail-closed credential handling before `USE_MOCK_CLOTHSY=false` is considered.
