# Architecture Overview

## System boundaries

- Frontend: narrative, accessible interaction, local image preview, API client.
- Backend: validation, session lifecycle, Clothsy adapter, retry/poll orchestration, fit estimate, persistence.
- Database: durable sessions, try-on jobs/results, optional fit profile.
- External provider: Clothsy image upload and virtual try-on processing.

## Narrative acts

| Scroll progress | Act | Behaviour |
|---|---|---|
| 0–20% | The Problem | Garment fractures; no API work |
| 20–50% | The Search | Scene reassembles; prepare session at 25% |
| 50–80% | The Solution | Start try-on at 55%; poll from 58% |
| 80–100% | The User | Reveal result, comparison, and fit estimate |

Scroll progress drives presentation only. Backend work must be guarded against duplicate triggers and survive reverse scrolling, refreshes, and repeated requests.

## Initial API surface

- POST /api/v1/sessions — create session and prepare person image.
- POST /api/v1/try-ons — enqueue a try-on; return promptly.
- GET /api/v1/try-ons/{id} — read status and completed result.
- GET /health — liveness endpoint.
- GET /api/v1/garments — available garment catalogue.

The exact contract will be finalized in Phase 2 after validating Clothsy's current API documentation.

## Reliability and privacy

- Provider API keys never enter frontend bundles.
- Enforce upload size/type limits and explicit photo consent.
- Retry transient 429/5xx responses with bounded backoff and Retry-After.
- Use idempotency keys for create operations.
- Do not expose raw provider errors or internal identifiers.
- Store the minimum personal data needed; define deletion and expiry behaviour.
- A fit-confidence estimate must communicate uncertainty and must not claim a guaranteed fit.
