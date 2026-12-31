# Digital Fitting Room

**An interactive virtual fitting room built around a garment-to-human particle transition.**

[Live experience](https://digital-fitting-room.vercel.app) · [Backend architecture](docs/backend-architecture.md) · [API contract](docs/api-contract.md) · [Clothsy integration](docs/clothsy-flip-runbook.md)

Digital Fitting Room pairs an editorial 3D garment presentation with a consent-gated fitting workflow. Visitors can explore the garment, run a sample session, or submit a photo-based fitting request.

## The experience

- **3D garment study:** a 50,000-point particle transition with scroll-driven choreography.
- **Garment catalogue:** browse available garments, sizes and reference measurements.
- **Sample try-on:** start a session with a bundled synthetic demo person and view the sample result.
- **Manual fitting:** choose a garment and size, upload a photo, grant session consent and submit a fitting job.
- **Job tracking:** follow each request through the B1 API.

**Provider note:** Production currently uses the mock Clothsy adapter while upstream provider access is unavailable. The sample image is a preview, not a generated try-on; fit assessment remains `insufficient_data` until verified measurement data is available.

## Architecture

The frontend owns the 3D presentation and fitting interface. FastAPI manages consent, sessions, idempotent job submission and status polling. Neon PostgreSQL stores the catalogue and job state. Provider credentials and rendering requests stay behind the backend adapter.

~~~text
React + Three.js
      |
      | B1 API
      v
FastAPI backend
      |
      +---- Neon PostgreSQL
      |
      +---- Clothsy adapter
             (mock mode active)
~~~

Key implementation decisions:

- Manual photo sessions require explicit consent before a request is created.
- Idempotency keys make retries safe without creating duplicate jobs.
- The sample flow uses a synthetic person; it does not upload a visitor's photo.
- The API does not invent a fit score or size recommendation when measurement evidence is missing.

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

~~~powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
~~~

Set DATABASE_URL and keep the mock provider enabled in backend/.env, then start the API:

~~~powershell
uvicorn app.main:app --reload
~~~

For a fresh database, apply the schema and seed catalogue from backend/:

~~~powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f schema.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f seed/garments.sql
~~~

### Frontend

In a second terminal:

~~~powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
~~~

Open http://localhost:5173 and set VITE_API_BASE_URL to the local API.

## Checks

Backend, from backend/:

~~~powershell
ruff check app tests
pytest -q
~~~

Frontend, from frontend/:

~~~powershell
npm run lint
npm run build
npm run test:e2e
~~~

## Project structure

| Path | Purpose |
|---|---|
| frontend/src/ | React interface, 3D scene and fitting flow |
| frontend/public/models/ | 3D model assets |
| frontend/public/editorial/ | Editorial images and sample result asset |
| backend/app/ | FastAPI routes, provider adapter and application services |
| backend/migrations/ | Database migrations |
| backend/tests/ | Backend tests |
| docs/ | Architecture, API contract and provider runbook |
| docs/archive/ | Archived demo and submission materials |

---

**Digital Fitting Room — visualize the garment-to-human journey.**
