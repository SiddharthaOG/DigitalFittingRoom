# Backend operations and release notes

## Local setup

~~~powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python -m app.migrate
uvicorn app.main:app --reload
~~~

Use PostgreSQL 16+ for local API and migration integration tests. Set TEST_DATABASE_URL to a disposable test database before running the full suite. Tests create and drop an isolated schema; never point that variable at a production database.

## API

| Method | Path | Purpose |
|---|---|---|
| POST | /sessions | Validate and upload a person image after explicit consent; returns an expiring session. |
| POST | /tryons | Reserve an application job by idempotency key, then submit one provider job. |
| GET | /tryons/{tryon_id} | Poll one application job and persist provider status/timings. |
| GET | /garments | Read the active product catalogue. |
| GET | /debug/tryons/{tryon_id} | Sanitized status and timing evidence only. |
| GET | /health | Liveness; does not require PostgreSQL. |
| GET | /ready | Readiness; checks PostgreSQL migrations and provider configuration. |

All API errors are returned as { "error": "...", "code": "..." }. Consent is enforced by request models and again in route logic.

## Migrations

Migrations are immutable, numbered SQL files under migrations/. Apply them with:

~~~powershell
python -m app.migrate
~~~

The runner tracks each filename and SHA-256 checksum in schema_migrations; it refuses to run if an already-applied migration has been edited. CI applies the migration to a fresh PostgreSQL schema and exercises the API against a disposable PostgreSQL database.

## Mock mode

CLOTHSY_MOCK=true is the safe development default. It creates mock image/job references and simulates job completion after MOCK_TRYON_DURATION_SECONDS. It does not return an image URL, fit score, or provider latency. Every job has timing.mocked=true.

## Real-provider mode (not enabled by default)

The adapter currently targets the account host https://api.clothsyai.fabricvton.com and the paths POST /images, POST /tryons, and GET /tryons/{id}. The payload and response-field mapping is isolated in app/clothsy.py. These details are an integration adapter contract, not a substitute for the official API specification. Confirm with Clothsy that the account accepts:
- bearer-token authorization;
- JSON image upload with image and kind;
- try-on fields person_image_id, garment_image_id, garment_title, consent;
- Idempotency-Key on try-on creation;
- response IDs/status fields and result URL formats.

The client uses explicit connect/read/write/pool timeouts. GET polling is retried with bounded exponential backoff and jitter, honours Retry-After, and enforces a hard elapsed-time budget. Upload and try-on POST requests are not blindly retried. A timeout after try-on creation is treated as an unknown provider outcome; keep the same application idempotency key and reconcile before starting another paid job.

When real mode is enabled without CLOTHSY_API_KEY, readiness and provider use fail safely. The key is read only by the server-side settings/client and is never returned or logged.

## Image caching and retention

Person uploads are keyed by SHA-256 of validated image bytes. Catalogue garment images are fetched only from public HTTPS URLs, validated, and uploaded server-side. Provider image IDs are cached with a 24-hour expiry and reused while valid. Refreshing an expired garment image requires the catalogue image URL to remain reachable.

Application sessions/jobs default to a 24-hour expiry. Run python -m app.cleanup on a scheduled job to delete expired application rows and image-cache metadata. Session deletion cascades to fit profiles and jobs. This does not delete a copy held by Clothsy or its subprocessors.

Clothsy's public widget privacy notice describes its own processing and shared-look retention, but that notice does not establish the API account's exact retention or deletion guarantees. Confirm those terms with Clothsy before production use. Local deletion must never be described as provider-side deletion.

## Fit score limitations

app/fit_scoring.py compares user-supplied body measurements with a garment's supplied size chart and explicit ease assumptions. It does not derive measurements or pose from a photo. If fewer than two matching measurement zones exist, the result is insufficient_data. Scores and confidence are heuristic indicators, not calibrated probabilities or measured accuracy.

## Render environment checklist

Keep CLOTHSY_MOCK=true until the provider account's request/response contract and key are verified.

- DATABASE_URL: Neon pooled connection string.
- DATABASE_SSL=true.
- DB_POOL_MIN_SIZE=0, DB_POOL_MAX_SIZE=3 (adjust only after checking Neon limits and Render instance count).
- CLOTHSY_BASE_URL=https://api.clothsyai.fabricvton.com.
- CLOTHSY_API_KEY: add as a Render secret; never put it in frontend variables.
- CLOTHSY_MOCK=true until sandbox verification is complete.
- CORS_ORIGINS: JSON array with the exact deployed frontend origin; do not use * in production.
- Apply python -m app.migrate before deploying the new backend.
- Configure a scheduled invocation of python -m app.cleanup.
- Verify /ready is HTTP 200 with provider configured before routing production traffic.

After the key arrives: verify auth, upload person and garment images, verify 24-hour ID reuse and expiry, create a try-on with a stable idempotency key, poll its provider ID through all terminal states, confirm 429/5xx behavior and result URL validity, inspect privacy/retention terms, then set CLOTHSY_MOCK=false and redeploy. Do not treat receipt of the key alone as proof of API compatibility.
