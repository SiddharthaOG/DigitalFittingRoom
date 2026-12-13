<div align="center">

# ✦ DigitalFittingRoom

**A cinematic, scroll-driven virtual fitting experience for Hack the Fashion 2026.**

*Turn the fitting room into a story — from garment to human, from uncertainty to visualization.*

[![React](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-black?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/Neon-PostgreSQL-00E599?style=for-the-badge&logo=postgresql&logoColor=white)](https://neon.tech/)
[![Vercel](https://img.shields.io/badge/Frontend-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)
[![Render](https://img.shields.io/badge/Backend-Render-46E3B7?style=for-the-badge&logo=render&logoColor=white)](https://render.com/)

**Project:** Hack the Fashion 2026 · Try-On Commerce

</div>

---

## ✨ Project Overview

Online shopping makes customers judge fit and appearance from product imagery that may not reflect their own body or proportions. DigitalFittingRoom explores a different approach: instead of treating virtual try-on as a form submission and a result image, it makes the fitting process an immersive visual experience.

The product is built around three connected layers:

1. **The 3D narrative** — a four-act, scroll-driven experience built with React Three Fiber, Drei and custom shader effects.
2. **Backend orchestration** — a FastAPI service that creates sessions, coordinates try-on requests and exposes processing status.
3. **Persistence** — Neon PostgreSQL stores session and try-on records.

The central interaction is a particle-based garment-to-human transformation. It is designed to make the waiting interval feel like part of the experience rather than an interruption.

> **Current scope:** The immersive frontend and mocked backend flow are the current demonstrated build. The deployed backend runs with a mocked provider. Live Clothsy compatibility and fit-prediction accuracy have not yet been validated.

## 🚦 Current Status

| Area | Status |
|---|---|
| Four-act 3D fitting-room experience | Implemented |
| React Three Fiber scene and shader-driven visual effects | Implemented |
| FastAPI session and try-on orchestration | Implemented on `develop` |
| Neon PostgreSQL session and result persistence | Implemented |
| Render backend deployment | Live; mock-provider mode |
| Frontend deployment | Vercel deployment target |
| Real Clothsy API contract and credentials | Validation pending |
| End-to-end live garment upload and try-on | Not yet verified |
| Validated anthropometric fit prediction | Not implemented |
| Visual fit heatmaps and digital wardrobe | Roadmap |
| Runway-style video export | Roadmap |

Milestone status describes the current integration baseline, not every open feature branch. Check the pull requests before treating work in progress as merged.

---

## 🎬 The Experience

The frontend is structured as a sequence of visual acts rather than a conventional dashboard.

| Act | Intent |
|---|---|
| **01 — Arrival** | Establish the editorial fitting-room environment and introduce the user journey. |
| **02 — Preparation** | Prepare the garment and create a visual interval for asynchronous work. |
| **03 — Transformation** | Use the particle morph as the centrepiece of the garment-to-human narrative. |
| **04 — Outcome** | Bring the experience toward the try-on result and next interaction. |

### The latency-hiding idea

The backend performs asynchronous work while the frontend maintains a continuous visual narrative. The particle transition is intended to provide a deliberate interval for image preparation and try-on processing.

In the current mock-provider build, this demonstrates the orchestration and experience design. Timing will be calibrated against real provider latency only after the Clothsy integration has been validated.

---

## 🧱 Architecture

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React, Vite, TypeScript | Application and interaction |
| 3D rendering | Three.js, React Three Fiber, Drei | Scene, camera and 3D composition |
| Motion and effects | GLSL shaders, GSAP, Lenis | Particle transformation and scroll choreography |
| Backend API | Python, FastAPI, Pydantic | Session lifecycle, try-on orchestration and status |
| Database | Neon PostgreSQL, asyncpg | Session and try-on persistence |
| Provider | Clothsy API (planned live integration) | Virtual try-on processing |
| Frontend hosting | Vercel | Web application delivery |
| Backend hosting | Render | API service |
| Quality gates | GitHub Actions, Ruff, pytest, ESLint, TypeScript | Automated checks |

### Request flow

```text
User
 |
 v
React + React Three Fiber experience
 |
 |  person image / garment selection
 v
FastAPI
 |
 +--> Create session
 |      |
 |      +--> Mock image-upload adapter (current baseline)
 |      |
 |      +--> Persist session in Neon
 |
 +--> Create try-on request
 |      |
 |      +--> Mock try-on adapter (current baseline)
 |      |
 |      +--> Persist processing record
 |
 +--> Poll try-on status
        |
        +--> Return processing / demo completion
 |
 v
Frontend continues the visual narrative
```

The current baseline uses mocked provider functions. A separate feature branch explores a feature-flagged Clothsy HTTP client; it is not part of the merged `develop` baseline until reviewed and merged.

---

## 🔌 Backend API

The deployed backend exposes the following endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness check; does not query the database |
| `GET` | `/ready` | Database readiness check |
| `POST` | `/session` | Create a session from a base64 person image |
| `POST` | `/tryon` | Create a try-on request for an existing session |
| `GET` | `/tryon/{session_id}/status` | Retrieve the latest try-on status for a session |

### Example payloads

Create a session:

```json
{
  "person_image_base64": "<base64-encoded-image>"
}
```

Response:

```json
{
  "session_id": "00000000-0000-0000-0000-000000000000"
}
```

Create a try-on:

```json
{
  "session_id": "00000000-0000-0000-0000-000000000000",
  "garment_id": "garment-provider-id"
}
```

Response:

```json
{
  "status": "processing"
}
```

Poll status:

```json
{
  "status": "processing"
}
```

The mock flow can later return a demo completion response with a mock result URL. That URL and score are placeholders, not a real generated try-on or validated fit result. Status polling currently returns the latest try-on associated with the session.

Interactive API documentation is available at `/docs` when the backend is running.

---

## 🛠️ Local Development

### Prerequisites

- Node.js and npm
- Python 3.12+
- Git
- A Neon PostgreSQL database (or another compatible PostgreSQL instance)

### 1. Clone the repository

```bash
git clone https://github.com/SiddharthaOG/DigitalFittingRoom.git
cd DigitalFittingRoom
```

### 2. Frontend

```powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
```

The frontend environment template sets:

```env
VITE_API_BASE_URL=http://localhost:8000
```

The Vite development server prints the local URL when it starts.

### 3. Backend

Open a second terminal from the repository root:

**Windows PowerShell**

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

**Linux / macOS**

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
cp .env.example .env
```

Configure the local environment values in `backend/.env`:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `CLOTHSY_API_KEY` | Provider credential; leave unset while using the mock |
| `CLOTHSY_MOCK` | Mock-provider switch in the current backend baseline |
| `SEGMENT_PERSON` | Optional person-segmentation setting |
| `POLL_INTERVAL_MS` | Frontend polling interval |
| `TRYON_TIMEOUT_MS` | Try-on timeout setting |

The backend defaults to mocked Clothsy behaviour. Do not switch to a live provider mode until the provider contract, credential and database requirements have been verified against the actual account.

Start the API:

```bash
uvicorn app.main:app --reload
```

By default, the API is available at `http://localhost:8000`.

> **Configuration note:** The checked-in `backend/.env.example` documents the local template. Deployment-only settings may also be configured in the hosting environment. Never commit `.env` files, database URLs or provider credentials.

---

## 🧪 Tests and Quality Checks

### Backend

Run from `backend/` with the virtual environment active:

```bash
ruff check app tests
pytest -q
```

### Frontend

Run from `frontend/`:

```bash
npm run lint
npm run build
```

GitHub Actions runs the configured checks for pull requests. A passing CI run validates the checks included in that workflow; it does not replace manual browser testing, real provider validation or a production deployment smoke test.

---

## ☁️ Deployment

| Component | Platform | Current endpoint |
|---|---|---|
| Backend API | Render | [digital-fitting-room-backend.onrender.com](https://digital-fitting-room-backend.onrender.com) |
| Backend health | Render | [Health check](https://digital-fitting-room-backend.onrender.com/health) |
| Backend readiness | Render | [Readiness check](https://digital-fitting-room-backend.onrender.com/ready) |
| Frontend | Vercel | Configure the project deployment URL here |

The currently verified Render backend is deployed from `develop` and runs with the mocked provider. Configure the frontend's `VITE_API_BASE_URL` to point to the intended backend environment.

Before a public production rollout, replace permissive development CORS settings with the exact approved frontend origins. Keep provider secrets exclusively in the backend environment.

---

## 🗺️ Roadmap

### Phase 1 — Immersive fitting-room experience

- Four-act, scroll-driven 3D narrative.
- Particle-based garment-to-human transformation.
- Mocked try-on flow and backend orchestration foundation.
- Initial cloud deployment and CI quality gates.

### Phase 2 — Real fitting intelligence

- Validate and integrate the real Clothsy API contract, credentials and image-upload lifecycle.
- Build a verified garment-upload/catalogue handoff.
- Explore visual fit heatmaps using appropriate body/garment measurements and validated outputs.
- Introduce persistent digital wardrobes with clear privacy and consent boundaries.

### Phase 3 — Cinematic fashion export

- Develop a runway-style video export experience.
- Turn the interactive transformation into a shareable fashion presentation.

The roadmap is intentional: establish the experience first, validate real fitting workflows second, and expand into cinematic fashion creation third.

---

## ⚠️ Scope, Privacy and Limitations

- The current provider flow is mocked; live Clothsy processing has not been verified end to end.
- Mock result URLs and mock completion values are demonstration data.
- A heuristic or image-framing score must not be described as a reliable prediction of garment fit.
- Fit heatmaps, persistent wardrobes and runway export are roadmap items, not current capabilities.
- User images are sensitive input. Any production image-processing workflow must use explicit consent, secure transport, appropriate retention limits and clear deletion behaviour.
- The prototype is not a substitute for trying on a garment or a guarantee of fit.

---

## 📁 Repository Structure

```text
DigitalFittingRoom/
├── .github/
│   └── workflows/        # CI workflows
├── backend/
│   ├── app/              # FastAPI application, routes, models and config
│   ├── tests/            # Backend tests
│   ├── schema.sql        # PostgreSQL schema
│   ├── Dockerfile
│   ├── render.yaml
│   └── requirements.txt
├── frontend/             # React + Vite + TypeScript + R3F
├── docs/                 # Product and architecture documentation
├── DEVPOST_SUBMISSION.md # Hackathon submission draft
└── README.md
```

This is a high-level map of the repository; individual modules and supporting files may evolve during development.

---

## 🌿 Engineering Workflow

- `main` is the production/release branch.
- `develop` is the integration branch.
- Feature and fix branches are isolated and submitted through pull requests.
- Feature branches merge into `develop); accepted release candidates are promoted from `develop` to `main`.
- **Use merge commits. Do not squash or rebase-merge.**
- Run relevant tests and quality checks before requesting review.
- Keep unrelated work in separate branches and commits.
- Never commit secrets, local environment files or user-uploaded images.

---

<div align="center">

**A fitting room should help people imagine the possibilities.**

*DigitalFittingRoom — from garment to human, from interaction to experience.* ✦

</div>
