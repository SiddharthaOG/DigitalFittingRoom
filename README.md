# Digital Fitting Room

**A cinematic 3D virtual fitting room built around a garment-to-human particle transition.**

[Live experience](https://digital-fitting-room.vercel.app) · [Backend architecture](docs/backend-architecture.md) · [API contract](docs/api-contract.md) · [Clothsy integration](docs/clothsy-flip-runbook.md)

Digital Fitting Room combines an editorial 3D garment presentation with a fitting workflow. Explore the garment, try the demo flow, or submit a photo-based fitting session.

## The experience

- **3D garment study:** a 50,000-point particle transition with scroll-driven choreography.
- **Garment catalogue:** browse available garments, sizes and reference measurements.
- **Demo try-on:** start a sample session using the bundled synthetic demo person and view the mock result.
- **Manual fitting:** select a garment and size, upload a photo, give session consent and submit a try-on job.
- **Job status:** follow a fitting session through the B1 API.

The demo uses a mock provider result. The live application is not currently rendering try-ons through Clothsy, and fit scoring returns insufficient_data until verified measurement data is available.

## How it works

The React application handles the 3D experience and fitting interface. A FastAPI service manages the B1 API, consent, sessions and try-on jobs, with Neon PostgreSQL persistence. The Clothsy adapter is integrated behind the backend.

\`\`\`text
React + Three.js
      |
      | B1 API
      v
FastAPI backend
      |
      +---- Neon PostgreSQL
      |
      +---- Clothsy provider adapter
             (mock provider is active)
\`\`\`

## Tech stack

| Area | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| 3D and motion | Three.js, React Three Fiber, GLSL, GSAP, Lenis |
| Backend | Python, FastAPI, Pydantic |
| Database | Neon PostgreSQL |
| Hosting | Vercel and Render |

## Run locally

### Backend

\`\`\`powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
\`\`\`

Set DATABASE_URL and the required provider settings in backend/.env, then start the API:

\`\`\`powershell
uvicorn app.main:app --reload
\`\`\`

For a fresh database, apply the schema and seed catalogue:

\`\`\`powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f schema.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f seed/garments.sql
\`\`\`

### Frontend

In a second terminal:

\`\`\`powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
\`\`\`

Open http://localhost:5173. Configure the API URL with VITE_API_BASE_URL.

## Checks

Backend, from backend/:

\`\`\`powershell
ruff check app tests
pytest -q
\`\`\`

Frontend, from frontend/:

\`\`\`powershell
npm run lint
npm run build
npm run test:e2e
\`\`\`

## Project structure

| Path | Purpose |
|---|---|
| frontend/src/ | React interface, 3D scene and fitting flow |
| frontend/public/models/ | 3D model assets |
| frontend/public/editorial/ | Editorial images and demo result asset |
| backend/app/ | FastAPI routes, provider integration and application services |
| backend/migrations/ | Database migrations |
| backend/tests/ | Backend tests |
| docs/ | Architecture, API contract and provider runbook |

---

**Digital Fitting Room — visualize the garment-to-human journey.**
