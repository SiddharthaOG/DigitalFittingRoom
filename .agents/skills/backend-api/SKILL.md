# Backend API Skill
- FastAPI routes + Pydantic models are the contract. Keep OpenAPI, docs, frontend types and tests aligned.
- Current flow: `POST /session`, `POST /tryon`, `GET /tryon/{session_id}/status`; preserve job lifecycle and promptly return after enqueue/persist.
- Keep provider calls behind a dedicated adapter; routes must not own Clothsy auth/URL details.
- Mock remains default via `USE_MOCK_CLOTHSY`. Real mode only after key and sandbox contract verification.
- `CLOTHSY_API_KEY` server-only: never log or return it. Never log image payloads.
- Retry only transient network failures/429/selected 5xx with bounded backoff, jitter and Retry-After. Use timeouts and idempotency keys; never blindly retry non-idempotent POSTs.
- Normalize errors to target envelope `{ "error": "...", "code": "..." }`; current FastAPI `detail` errors are not yet normalized.
- asyncpg SQL must be parameterized; group related writes in transactions. Missing landmarks/measurements means null or insufficient_data, never fabricated fit certainty.
