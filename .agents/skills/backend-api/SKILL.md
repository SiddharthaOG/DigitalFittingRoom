# Backend API and Provider Integration Skill

- Treat FastAPI routes, Pydantic models, OpenAPI, frontend types and tests as one API contract.
- Current frontend contract: `GET /garments`, `POST /sessions`, `POST /tryons`, `GET /tryons/{tryon_id}` and `POST /demo/tryon`. The active frontend must not call deprecated legacy aliases.
- FastAPI owns session/try-on IDs and job lifecycle. Provider job IDs are internal only; never expose them as app IDs.
- B1 requires literal consent for new sessions and try-on submissions, stable idempotency keys, and independent job polling. Replay semantics must remain deterministic.
- B2 provider integration is isolated behind `backend/app/clothsy.py`; keep auth, URLs, timeouts, retry policy and response normalization out of route handlers.
- Production is deliberately running `USE_MOCK_CLOTHSY=true`. The real client path is implemented, but the current provider credential/authentication probe returned HTTP 401. Do not change the flag or claim live rendering until provider support confirms valid auth and the sandbox contract is verified.
- Migration `0003_clothsy_provider_orchestration.sql` is already applied in production. Inspect migration state before any schema work; never blindly reapply it.
- Keep `CLOTHSY_API_KEY` server-only. Never log credentials, raw image payloads, authorization headers or sensitive provider responses.
- Retry only transient failures with bounded attempts/backoff and `Retry-After` where appropriate. Use request timeouts and idempotency; never blindly retry a non-idempotent submission.
- Use parameterized asyncpg SQL and transactions for related writes. Keep session expiry, provider status and timing/debug events consistent.
- Fit output must remain honest: absent verified measurements/landmarks means `insufficient_data`, null score and no invented size recommendation.
- Deprecated `/session`, `/tryon` and `/tryon/{session_id}/status` routes may remain for external backward compatibility only. Do not add new frontend dependencies on them.
- Before changes, inspect current tests and run Ruff + pytest. Use HTTPX `MockTransport` for provider-client tests; do not call the live provider from routine CI.
