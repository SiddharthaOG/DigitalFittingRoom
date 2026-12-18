# Architecture Overview

> **Historical / aspirational design note:** This is an early concept document, not the deployed API or interaction contract. The `/api/v1/*` routes and scroll-triggered session/try-on timings below are not deployed. The current application starts fitting work from the Act III controls and uses the unprefixed B1 endpoints documented in the [current API contract](../api-contract.md).

## System boundaries

- Frontend: narrative, accessible interaction, local image preview, API client.
- Backend: validation, session lifecycle, Clothsy adapter, retry/poll orchestration, fit estimate, persistence.
- Database: durable sessions, try-on jobs/results, optional fit profile.
- External provider: Clothsy image upload and virtual try-on processing.

## Aspirational narrative acts — not current trigger behavior

| Scroll progress | Act | Behaviour |
|---|---|---|
| 0–20% | The Problem | Garment fractures; no API work |
| 20–50% | The Search | Scene reassembles; prepare session at 25% |
| 50–80% | The Solution | Start try-on at 55%; poll from 58% |
| 80–100% | The User | Reveal result, comparison, and fit estimate |

Scroll progress drives presentation only. Backend work must be guarded against duplicate triggers and survive reverse scrolling, refreshes, and repeated requests.

## Historical proposed API surface

- POST /api/v1/sessions — create session and prepare person image.
- POST /api/v1/try-ons — enqueue a try-on; return promptly.
- GET /api/v1/try-ons/{id} — read status and completed result.
- GET /health — liveness endpoint.
- GET /api/v1/garments — available garment catalogue.

Do not infer route availability from this historical list. Use the [current API contract](../api-contract.md) for the implemented B1 routes and response shapes.

## Reliability and privacy

- Provider API keys never enter frontend bundles.
- Enforce upload size/type limits and explicit photo consent.
- Retry transient 429/5xx responses with bounded backoff and Retry-After.
- Use idempotency keys for create operations.
- Do not expose raw provider errors or internal identifiers.
- Store the minimum personal data needed; define deletion and expiry behaviour.
- A fit-confidence estimate must communicate uncertainty and must not claim a guaranteed fit.
