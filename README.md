# DigitalFittingRoom

An immersive, scroll-driven virtual fitting experience for HackWithFashion 2026 - Try-On Commerce.

## Product direction

The experience wraps the Clothsy virtual try-on engine in three product layers:

1. **3D narrative shell** - four scroll-driven acts built with React Three Fiber and Drei.
2. **Backend orchestration** - FastAPI handles image preparation, try-on requests, polling, retries, and fit-confidence computation.
3. **Persistence** - Neon PostgreSQL stores sessions, try-on results, and fit profiles.

The scene must never block on an API request. Narrative animation acts as the loading experience, with accessible reduced-motion and failure fallbacks.

## Technology

| Layer | Stack |
|---|---|
| Frontend | React, Vite, TypeScript, React Three Fiber, Drei |
| Backend | Python 3.12+, FastAPI, Uvicorn, httpx, Pydantic v2, asyncpg |
| Database | Neon PostgreSQL |
| Try-on provider | Clothsy API |
| Hosting | Vercel (frontend), Render (backend) |
| CI | GitHub Actions |

## Repository layout

DigitalFittingRoom/
- .github/workflows/ - CI workflows
- docs/ - product, architecture, decisions
- frontend/ - React + R3F application
- backend/ - FastAPI application
- .env.example - variable names only; no secrets
- .gitignore
- README.md

## Branching and merge policy

- main: production-ready release branch.
- develop: integration branch for completed phase work.
- feat/phase-name: phase implementation branches.
- fix/name: focused bug fixes.

Feature branches merge into develop through reviewed pull requests. **Use merge commits; do not squash or rebase-merge.** Release candidates are tested and audited before merging develop into main, also using a merge commit.

Each phase is delivered through multiple focused commits: implementation slices, integration/fixes, and documentation/verification. Avoid bundling unrelated work into one commit.

## Local setup

Prerequisites: Node.js LTS and npm, Python 3.12+, and Git.

Frontend:
- Change directory to frontend.
- Run npm ci.
- Run npm run dev.

Backend:
- Change directory to backend.
- Create a Python 3.12 virtual environment.
- Activate the environment.
- Run pip install -e ".[dev]".
- Run uvicorn app.main:app --reload.

Copy .env.example to .env and fill in local values. Never commit credentials.

## Engineering rules

- Keep provider credentials exclusively on the backend.
- Validate uploads, MIME types, payload sizes, and session ownership.
- Treat fit scores as estimates, not guarantees of garment fit.
- Make try-on creation idempotent; handle provider throttling and timeouts.
- Keep the API contract documented and versioned.
- Include tests and update docs with every phase.
- Do not store user photos longer than necessary; obtain explicit consent.

## Current status

**Phase 0 - Foundation:** complete. Monorepo, CI, health endpoint, and environment templates are established.

**Phase 1 - 3D Shell:** implementation complete on feat/phase-1-3d-shell. The branch contains the four-act scroll scene, responsive composition, reduced-motion fallback, and guarded placeholder API events. No live image upload, Clothsy calls, backend orchestration, or fit scoring is implemented in this phase.


## Deployment environment map

- **Production:** Render `digital-fitting-room-api` — deploys from `main` — https://digital-fitting-room-api.onrender.com
- **Staging:** Render `digital-fitting-room-backend` — deploys from `develop` — https://digital-fitting-room-backend.onrender.com
- **Frontend:** Vercel project `digital-fitting-room`; `VITE_API_BASE_URL` must match the intended environment. Production points to the production Render service above.

Do not swap these Render URLs: the staging service is not the production API. See [backend architecture](docs/backend-architecture.md).
