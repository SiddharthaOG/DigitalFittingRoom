# DigitalFittingRoom — HackWithFashion 2026

**Cinematic 3D virtual fitting room — garment-to-human particle morph, consent-gated try-on orchestration, honest fit confidence.**

## Inspiration

A product photograph can show a garment on a model, but it cannot reliably show how that item may look on the person considering it. We wanted to make the moment before checkout feel more visual and considered.

The issue is not just whether a shopper knows their usual size. It is the gap between the product presentation and the shopper's own expectations. In Rithum's 2025 survey of more than 6,000 consumers across the US, Canada, UK, France and Germany, 61% said wrong size or fit was the top reason they returned clothing or shoes. 39% said better size and fit recommendations would significantly reduce returns. These are survey findings, not a claim that every market has the same return rate.

Source: [Rithum, 2025 Global Returns & Profit Impact Report](https://www.rithum.com/wp-content/uploads/2025/05/Rithum-2025-Global-Returns-Profit-Impact-Report.pdf).

## What it does

DigitalFittingRoom turns the virtual fitting-room journey into a cinematic visual experience. The central interaction is a garment-to-human particle transformation built with React Three Fiber, Three.js and custom shader work. The current source defines 50,000 points for the particle systems.

The experience is paired with a FastAPI backend and Neon PostgreSQL persistence. The backend provides a job-oriented API for consented sessions, garment catalogue lookup, idempotent try-on requests and status polling. The production provider path is currently mocked, and the fit response deliberately avoids inventing a score when verified measurements are unavailable.

## Current deployed build

The production release demonstrates:

- A scroll-driven 3D garment and human visual experience.
- A 50,000-point particle transition between garment and human surfaces.
- A live B1 backend contract: catalogue, consent-gated session creation, independent try-on jobs and status polling.
- Neon persistence for sessions and try-on jobs.
- A one-tap mock demo API endpoint that creates a synthetic consented session and a mock job.
- A labelled demo-preview image and an honest insufficient-data fit response.

The production API's core flow is:

1. POST /sessions with person_image_base64 and consent: true.
2. GET /garments to select a catalogue garment and available size.
3. POST /tryons with session_id, garment_id, garment_title, consent: true and a stable idempotency_key.
4. GET /tryons/{tryon_id} to poll the independent job and read its status, result URL, fit payload and timing fields.

POST /demo/tryon wraps the synthetic mock path and returns a session_id and tryon_id for a one-request demo start.

**Current integration status:** The Stage 2 frontend migration is merged and production-visible. The UI includes catalogue and size selection, explicit-consent manual fitting, B1 job polling and the one-tap **RUN DEMO TRY-ON** button. The canvas pointer-interception hotfix (PR #33), Playwright/demo-button release (PR #34), and loader watchdog, inline demo result and retry-wiring release (PR #38) are merged. Production Clothsy rendering remains mocked.

## How we built it

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React, Vite, TypeScript | Application and UI |
| 3D rendering | React Three Fiber, Drei, Three.js | Scene composition and particle experience |
| Motion | GLSL, GSAP, Lenis | Particle movement and scroll choreography |
| Backend | Python, FastAPI, Pydantic | Session, job and status contracts |
| Persistence | Neon PostgreSQL, asyncpg | Session, catalogue and job records |
| Deployment | Vercel, Render | Frontend and backend hosting |
| Quality gates | GitHub Actions, Ruff, pytest, ESLint, TypeScript build, Playwright | Automated checks |

The visual experience and API orchestration are separated. The frontend can continue its motion narrative while the backend job progresses. The current deployed path demonstrates this architecture in mock mode; real provider latency has not yet been measured or tuned.

## The Clothsy integration

Clothsy is the intended virtual try-on provider. The backend owns the provider boundary so credentials remain server-side and the browser deals with application-level session and job IDs.

The B1 contract is live, but **production does not currently make real Clothsy image-upload or try-on calls**. The production provider flag remains in mock mode. The real-provider implementation is being reviewed separately in PR #23 and still depends on receiving and validating the provider credential and exact sandbox request/response contract.

The release runbook documents the required gates: verify provider authentication and endpoints, run the sandbox test with a dedicated test image, verify redaction and idempotency, and only then consider an explicitly approved environment flip. The arrival of a key alone is not enough.

## What's real vs mocked

| Feature | Current status | Explanation |
|---|---|---|
| 3D garment-to-human particle experience | Real | Source defines 50,000 points in the particle systems. |
| B1 API contract | Real and deployed | Sessions, catalogue, try-on job creation and status lookup are live. |
| Consent validation | Real on B1 API | B1 session and job requests require literal true. |
| Idempotency | Real on B1 API | The same key and request replay the original job; changed payloads conflict. |
| Neon persistence | Real | Session and job records are persisted. |
| Garment size chart | Illustrative reference data | Shoulder, waist and hem measurements are seeded demo metadata, not verified manufacturer specifications or a fit score. |
| Fit assessment | Honest insufficient_data | overall_score and recommended_size remain null without verified measurement evidence. |
| Mock result asset | Mock | The returned preview is a labelled demo image, not a generated try-on. |
| Clothsy processing | Not live in production | Provider credential and sandbox verification are pending. |
| Stage 2 frontend migration | Real and deployed | Catalogue, size selection, explicit consent, B1 manual fitting and the one-tap demo are production-visible. |

## Challenges and engineering decisions

**Making a technical transition feel like a product moment.** We wanted the particle morph to carry the story rather than interrupt it with a conventional spinner. The current visual build provides that experience; real provider timings will be needed to tune the orchestration window.

**Separating application IDs from provider IDs.** The API exposes its own tryon_id so the client polls a stable application job, not an internal provider identifier.

**Keeping retries safe.** The B1 backend enforces a stable idempotency key and rejects reuse with a different request fingerprint.

**Avoiding fabricated fit intelligence.** A size chart alone is not enough to calculate how a garment will fit a particular body. The backend returns insufficient_data, a null score and no recommended size instead of manufacturing precision.

**Keeping provider credentials off the client.** Provider integration belongs behind the FastAPI service, not in Vite-exposed variables or browser code.

## Accomplishments and verification

- Production API health and readiness endpoints return successfully; readiness verifies the Neon connection.
- The production B1 endpoints and one-tap mock demo endpoint are deployed.
- The garment catalogue returns two seeded items and reference size charts.
- The backend test suite contains **26 pytest tests**, including API, health and CORS coverage.
- GitHub Actions runs backend Ruff + pytest and frontend ESLint + TypeScript/Vite build checks.
- The committed browser suite contains **21 Playwright tests** across desktop and mobile Chromium, including consent/B1 routes, loader lifecycle and stalled-model recovery, menu, reduced motion, mobile layout, demo and manual retry flows, inline demo results and real-mouse pointer-interception regression coverage.
- The canvas pointer-interception hotfix and the Playwright/demo-button release are merged; the one-tap demo is live on production.
- The frontend production build was independently verified from the current main source.
- The production result asset is served from the frontend deployment and is clearly labelled as a demo preview.

Real Clothsy sandbox evidence and a two-person field-test report are still pending and are not claimed as completed.

## What's next

1. Complete the remaining accessibility review and keep the production CI story green.
2. Complete the real Clothsy sandbox contract verification and review PR #23 before any production provider flip.
3. Expand browser coverage for idempotency conflicts, concierge, keyboard-only completion and additional network failure paths.
4. Conduct and document the two-person usability test.
5. Record the final three-minute demo video against the hardened production build.
6. Explore validated fit intelligence, persistent wardrobes and richer fit visualizations only when the necessary measurements and evidence exist.

DigitalFittingRoom is a visualization-first fitting-room experience with an honest backend foundation. The current release proves the 3D narrative and mock orchestration; it does not claim production-validated virtual fit prediction or live Clothsy rendering.
