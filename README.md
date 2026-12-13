# DigitalFittingRoom

An immersive, scroll-driven virtual fitting experience for HackWithFashion 2026 — Try-On Commerce track.

## Product direction

The experience wraps the Clothsy virtual try-on engine in three product layers:

1. **3D narrative shell** — four scroll-driven acts built with React Three Fiber and Drei.
2. **Backend orchestration** — FastAPI handles image preparation, try-on requests, polling, retries, and fit-confidence computation.
3. **Persistence** — Neon PostgreSQL stores sessions, try-on results, and fit profiles.

The scene must never block on an API request. Narrative animation acts as the loading experience, with accessible reduced-motion and failure fallbacks.

## Technology

| Layer | Stack |
|---|---|
| Frontend | React, Vite, TypeScript, React Three Fiber, Drei, Tailwind CSS |
| Backend | Python 3.12+, FastAPI, Uvicorn, httpx, Pydantic v2, asyncpg |
| Database | Neon PostgreSQL |
| Try-on provider | Clothsy API |
| Hosting | Vercel (frontend), Render (backend) |
| CI | GitHub Actions |

## Repository layout

```text
DigitalFittingRoom/
├── .github/workflows/       # CI workflows
├── docs/                    # Product, architecture, decisions
├── frontend/                # React + R3F application
├── backend/                 # FastAPI application
├── scripts/                 # Developer and maintenance scripts
├── .env.example             # Variable names only; no secrets
├── .gitignore
└── README.md
```

## Branching model

- `main`: production-ready, protected release branch.
- `develop`: integration branch for completed phase work.
- `feat/<phase>-<name>`: phase implementation branches.
- `fix/<name>`: focused bug fixes.

Feature branches merge into `develop` through reviewed pull requests. Release candidates are tested and audited before merging `develop` into `main`.

## Local setup

### Prerequisites

- Node.js LTS and npm
- Python 3.12+
- Git

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

### Backend

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
uvicorn app.main:app --reload
```

Copy `.env.example` to `.env` and fill in local values. Never commit credentials.

## Engineering rules

- Keep provider credentials exclusively on the backend.
- Validate uploads, MIME types, payload sizes, and session ownership.
- Treat fit scores as estimates, not guarantees of garment fit.
- Make try-on creation idempotent; handle provider throttling and timeouts.
- Keep the API contract documented and versioned.
- Include tests and update docs with every phase.
- Do not store user photos longer than necessary; obtain explicit consent.

## Project status

**Phase 0 — Foundation:** repository scaffold in progress.
