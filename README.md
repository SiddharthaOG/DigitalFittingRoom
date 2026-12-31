# Digital Fitting Room

**A cinematic virtual fitting room built around a 3D garment-to-human transition.**

[Live experience](https://digital-fitting-room.vercel.app) · [Architecture](docs/backend-architecture.md) · [API contract](docs/api-contract.md) · [Clothsy integration](docs/clothsy-flip-runbook.md)

DigitalFittingRoom pairs an immersive 3D garment study with a fitting workflow. The interface moves from garment exploration into a sample try-on journey or a manual photo-based fitting session.

## Explore the experience

- **3D garment study:** a 50,000-point particle transition, scroll choreography and an editorial product presentation.
- **Sample try-on:** choose a fictional male or female model and explore a three-step sequence showing the model, garment and sample result.
- **Manual fitting:** select a garment and size, upload a photo, give consent and submit a try-on job.
- **Job status:** follow a fitting session through the B1 API.

The sample models and sample results are AI-generated visual assets. They are illustrative examples; opening the sample showcase does not upload a photo or call the Clothsy service. Live provider rendering is currently unavailable.

## How it works

The React application presents the 3D experience and fitting controls. The FastAPI backend manages sessions, consent, the garment catalogue and try-on jobs, with PostgreSQL persistence. The Clothsy integration sits behind the backend so provider credentials remain server-side.

\`\`\`text
React + Three.js
      |
      | B1 API
      v
FastAPI backend
      |
      +---- PostgreSQL
      |
      +---- Clothsy provider adapter
             (provider rendering currently unavailable)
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

Set \`DATABASE_URL\` and the relevant provider settings in \`backend/.env\`, then start the API:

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

Open \`http://localhost:5173\`. The frontend API URL is configured through \`VITE_API_BASE_URL\`.

## Checks

Backend, from \`backend/\`:

\`\`\`powershell
ruff check app tests
pytest -q
\`\`\`

Frontend, from \`frontend/\`:

\`\`\`powershell
npm run lint
npm run build
npm run test:e2e
\`\`\`

## Project structure

| Path | Purpose |
|---|---|
| \`frontend/src/\` | React interface, 3D scene, fitting flow and sample showcase |
| \`frontend/public/demo/\` | Generated sample model, garment and result images |
| \`frontend/public/models/\` | 3D model assets |
| \`backend/app/\` | FastAPI routes, provider integration and application services |
| \`backend/migrations/\` | Database migrations |
| \`backend/tests/\` | Backend tests |
| \`docs/\` | Architecture, API contract and provider runbook |

---

**DigitalFittingRoom — visualize the garment-to-human journey.**
