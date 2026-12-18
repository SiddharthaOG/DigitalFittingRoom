# DigitalFittingRoom

An immersive, scroll-driven virtual fitting experience for HackWithFashion 2026 - Try-On Commerce.

## Product direction

The experience wraps a virtual try-on provider in three product layers:

1. **3D narrative shell** - scroll-driven fitting-room scenes built with React Three Fiber and Drei.
2. **Backend orchestration** - FastAPI provides expiring sessions, independently pollable try-on jobs, idempotent creation, provider isolation, and structured timing.
3. **Persistence** - PostgreSQL stores session metadata, image-reference hashes, catalogue entries, fit profiles, provider job IDs, and job lifecycle state.

The scene must never block on an API request. Narrative animation acts as the loading experience, with accessible reduced-motion and failure fallbacks.

## Technology

| Layer | Stack |
|---|---|
| Frontend | React, Vite, TypeScript, React Three Fiber, Drei |
| Backend | Python 3.12+, FastAPI, Uvicorn, httpx, Pydantic v2, asyncpg |
| Database | PostgreSQL / Neon |
| Try-on provider | Clothsy API, server-side only |
| Hosting | Vercel (frontend), Render (backend) |
| CI | GitHub Actions, Ruff, pytest, mypy, PostgreSQL migration tests |

## Repository layout

- .github/workflows/ - CI workflows
- docs/ - product, architecture, decisions
- frontend/ - React + R3F application
- backend/ - FastAPI application, migrations, and tests
- .env.example - variable names only; no secrets
- .gitignore
- README.md

## Branching and merge policy

- main: production-ready release branch.
- develop: integration branch for completed phase work.
- feat/phase-name: phase implementation branches.
- fix/name: focused bug fixes.

Feature branches merge into develop through reviewed pull requests. **Use merge commits; do not squash or rebase-merge.** Release candidates are tested and audited before merging develop into main, also using a merge commit.

## Local setup

Prerequisites: Node.js LTS and npm, Python 3.12+, Git, and PostgreSQL 16+ for integration tests.

Frontend:
- Change directory to frontend.
- Run npm ci.
- Run npm run dev.

Backend:
- Change directory to backend.
- Create and activate a Python virtual environment.
- Run pip install -r requirements.txt.
- Copy .env.example to .env and configure DATABASE_URL.
- Run python -m app.migrate to apply versioned migrations.
- Run uvicorn app.main:app --reload.

Never commit credentials. Use Neon's pooled connection string in hosted deployments and keep the API key exclusively server-side.

## API contracts

- POST /sessions - accepts a person image and explicit consent: true; returns session_id and expires_at.
- POST /tryons - accepts a session, catalogue garment, title, explicit consent, and idempotency key; returns an application tryon_id and job status URL.
- GET /tryons/{tryon_id} - polls one job independently.
- GET /garments - returns active catalogue entries with image URL and size-chart metadata.
- GET /debug/tryons/{tryon_id} - returns sanitized job/timing evidence without images or provider credentials.

All API errors use { "error": "...", "code": "..." }.

## Honest provider and fit behavior

The default is CLOTHSY_MOCK=true. Mock mode generates mock identifiers and simulated lifecycle status only. It does not generate a try-on image, a measured provider latency, or a fit score. Responses identify mock timing with timing.mocked=true.

Real mode uses a server-only ClothsyClient and fails readiness when the API key is absent. Provider job IDs are persisted and polled independently. Provider POST creation is never automatically retried after an ambiguous timeout; the same idempotency key is sent to the provider to avoid duplicate billing where its contract supports that behavior.

The Clothsy account's official API request/response contract, accepted upload format, idempotency semantics, error codes, and retention/deletion terms must be confirmed against the provider's current documentation/account before real traffic is enabled. Community implementation examples are not authoritative API documentation. Do not set CLOTHSY_MOCK=false until that contract is verified with the issued key.

Fit scoring is a transparent size-chart/ease heuristic only when user-provided body measurements and at least two comparable garment zones exist. It does not infer body measurements from an image, and it is not validated against real-world garment fit. Otherwise the API returns insufficient_data with null score and confidence.

Uploaded image bytes are validated in memory and are not stored in this application's PostgreSQL tables. Only a SHA-256 reference hash, provider image ID, and expiry metadata are stored. This application cannot delete provider-side copies; confirm provider retention and deletion controls before handling production photos.

## Current status

**Phase 0 - Foundation:** complete.

**Phase 1 - 3D Shell:** frontend implementation is in review; its uncommitted work is isolated from backend orchestration.

**Backend orchestration:** job-oriented contract, persistence, provider adapter, fit heuristic, and verification are being implemented on feat/backend-real-orchestration. Real Clothsy operation remains gated on verification of the provider's actual account contract and credentials.
