# Digital Fitting Room

A 3D virtual fitting room web application and job-oriented try-on API designed for apparel shoppers and teams validating online garment fit. It pairs an interactive Three.js garment-to-human particle experience with consent-gated session orchestration, idempotent try-on jobs, and structured fit payloads that stay `insufficient_data` when verified body or garment measurements are absent.

[Live Demo](https://digital-fitting-room.vercel.app) · [Repository](https://github.com/SiddharthaOG/DigitalFittingRoom) · [Backend Architecture](docs/backend-architecture.md) · [API Contract](docs/api-contract.md) · [Clothsy Flip Runbook](docs/clothsy-flip-runbook.md)

## Architecture & Engineering Decisions

### 1. Consent-gated, idempotent B1 job lifecycle
Try-on requests are decoupled into four explicit steps (`POST /sessions`, `GET /garments`, `POST /tryons`, `GET /tryons/{tryon_id}`). Creating a session or submitting a job requires literal `consent: true` validated server-side. Each manual submission carries a client-generated `idempotency_key`: automatic transport retries reuse the same key and session, while user-initiated retries allocate a new key and session. Reusing a key with a modified payload is rejected as a conflict.

### 2. Server-side provider boundary and explicit error taxonomy
The browser never receives `CLOTHSY_API_KEY` or talks to the external provider directly. `backend/app/clothsy.py` encapsulates provider calls with configurable connect, read, write, and pool timeouts (`4s / 22s / 18s / 4s`), bounded retries (`PROVIDER_MAX_ATTEMPTS=3`, `PROVIDER_MAX_ELAPSED_SECONDS=35`), and typed exceptions (`ProviderRateLimited`, `ProviderTimeout`, `ProviderUnavailable`, `ProviderRejected`, `ProviderMalformedResponse`) mapped cleanly to HTTP status codes (`429`, `504`, `503`, etc.) in `routes.py`. When `USE_MOCK_CLOTHSY=false` without credentials configured, the API returns `503 PROVIDER_NOT_CONFIGURED` rather than silently falling back to mock output.

### 3. Honest fit assessment over fabricated scores
The database stores reference garment measurements (`backend/seed/garments.sql`) as illustrative catalog metadata. When verified body measurements are unavailable, `GET /tryons/{tryon_id}` returns `fit.status = "insufficient_data"`, `overall_score = null`, and `recommended_size = null` rather than inventing a confidence score or size recommendation.

### 4. Session-scoped garments and PostgreSQL persistence
Shoppers can upload temporary custom garments (`JPEG`/`PNG`, capped at `4 MB` in `config.py`) tied to a session via `backend/migrations/0004_session_garments.sql`, reusing the backend image upload path without polluting the public catalog. PostgreSQL connection pooling is managed via `asyncpg`.

### 5. Backend-backed Fit Concierge
`POST /concierge/ask` provides stateless, context-aware answers for catalogue garments and user-entered custom garment details. Catalogue facts and reference measurements are read server-side; custom garment sizes are treated as shopper-provided information. This first version is deterministic and rule-based, not an LLM integration. It does not persist chat history, calculate fit scores, infer fabric composition, or recommend a size.

### 6. Scroll-choreographed 3D + editorial WebGL shell
The frontend renders two 50,000-point particle systems (`MorphSystem.tsx`) via React Three Fiber, Three.js, and custom GLSL shaders, synchronized with GSAP and Lenis. A secondary shader canvas (`EditorialContourCanvas.tsx`) renders smooth SDF contour ribbons across editorial sections alongside interactive dossier cards (`AtelierDeck.tsx`) and a tearable fitting receipt (`FittingReceipt.tsx`), with reduced-motion guards via `useReducedMotion.ts`.

## Tech Stack

| Layer | Technology | Version | Responsibility |
| --- | --- | --- | --- |
| Frontend | React / React DOM | `^19.0.0` | Component tree, state, and try-on UI |
| Language / Build | TypeScript / Vite | `~5.9.0` / `^7.0.0` | Type checking and production bundling |
| 3D / WebGL | Three.js / R3F / Drei | `^0.180.0` / `^9.0.0` / `^10.0.0` | Particle morph, shaders, and editorial contour canvas |
| Motion | GSAP / Lenis | `^3.15.1` / `^1.3.30` | Scroll-driven transitions and smooth scrolling |
| Backend | FastAPI / Uvicorn | `>=0.115` / `>=0.30` | B1 API routes, validation, and async serving |
| Data / HTTP | asyncpg / httpx / Pillow | `>=0.29` / `>=0.27` / `>=10.4` | PostgreSQL pool, provider HTTP client, image checks |
| Validation / Config | pydantic-settings / python-multipart | `>=2.4` / `>=0.0.12` | Typed env config and multipart uploads |
| Testing / Lint | pytest / Ruff / ESLint / Playwright | `>=8.0` / `>=0.6` / `^9.0.0` / `^1.66.1` | API unit tests, linting, and browser E2E |
| Hosting | Vercel / Render / Neon | — | Frontend, API service, and PostgreSQL |

## Local Development

### Prerequisites

- Python `>=3.12`
- Node.js and npm
- A local or test PostgreSQL database

Keep `USE_MOCK_CLOTHSY=true` during local development unless running an approved sandbox contract check.

### 1. Backend setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Set DATABASE_URL in backend/.env to your local/test PostgreSQL instance.
```

Required backend variables from `backend/.env.example`: `DATABASE_URL`, `USE_MOCK_CLOTHSY` (default `true`), `CORS_ORIGINS`, and `MOCK_RESULT_URL`. Provider variables (`CLOTHSY_API_KEY`, `CLOTHSY_BASE_URL`) and timeout/retry knobs (`PROVIDER_CONNECT_TIMEOUT_SECONDS`, `PROVIDER_READ_TIMEOUT_SECONDS`, `PROVIDER_WRITE_TIMEOUT_SECONDS`, `PROVIDER_POOL_TIMEOUT_SECONDS`, `PROVIDER_MAX_ATTEMPTS`, `PROVIDER_MAX_ELAPSED_SECONDS`) are only needed for real-provider integration.

### 2. Database setup

From the repository root, initialize a fresh database with the canonical schema and seed:

```powershell
$env:DATABASE_URL = Read-Host "Local/test PostgreSQL connection string"
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f backend/schema.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f backend/seed/garments.sql
```

For an existing pre-B1 database, apply `backend/migrations/0002_job_oriented_contract.sql` before seeding (do not run `0002` right after `schema.sql`, which already contains the B1 tables). Additional incremental migrations live in `backend/migrations/` (`0003_clothsy_provider_orchestration.sql`, `0004_session_garments.sql`, `0004_session_upload_timing.sql`).

### 3. Start backend and frontend

```powershell
# Terminal 1 (from backend/)
uvicorn app.main:app --reload

# Terminal 2 (from frontend/)
npm ci
Copy-Item .env.example .env   # sets VITE_API_BASE_URL=http://localhost:8000
npm run dev
```

## Testing

```powershell
# Backend (from backend/)
ruff check app tests
pytest -q

# Frontend (from frontend/)
npm run lint
npm run build
npm run test:e2e
```

- **Backend unit & integration tests (`backend/tests/`):** `test_api.py`, `test_clothsy.py`, `test_cors.py`, `test_health.py`, `test_readiness_scripts.py`, `test_session_garments.py`.
- **Frontend browser E2E (`frontend/tests/e2e/`):** Chromium desktop (`1440×900`) and mobile (`390×844`) specs covering consent/try-on flow, custom garment upload, demo button, loader recovery, menu overlay, reduced motion, pointer interception, swatches, and visual checks.
- **CI workflows (`.github/workflows/`):** `backend-ci.yml`, `ci.yml`, and `frontend-e2e.yml`. The January 1, 2027 local audit passed 103 backend tests and Ruff. Frontend ESLint and the TypeScript/Vite production build pass. Focused browser checks passed: 12/12 loader, menu, and mobile Act I tests across desktop/mobile Chromium; 3/3 consent and try-on tests including transient status-poll retry; 1/1 mobile anchor/back-forward navigation test; and the Fit Concierge API contract test on desktop and mobile. The entire Playwright suite has not yet been re-baselined during this change.

## Performance, Latency & SEO

### January 1, 2027 baseline

Measurements were taken against the production Vercel site in Microsoft Edge on an Intel Graphics (Direct3D 11) renderer. Mobile is a 390 ? 844 viewport emulation on the same desktop GPU, not a physical phone. These are single-run observations, not p50/p95 service-level measurements.

| Measurement | Desktop | Mobile viewport emulation | Notes |
| --- | ---: | ---: | --- |
| DOMContentLoaded | 822 ms | 835 ms | Production, single run |
| `load` event | 822 ms | 837 ms | Production, single run |
| RAF cadence, idle | 60 FPS | 60 FPS | 6-second sample |
| RAF cadence, scripted scroll | 56.6 FPS | 60 FPS | About 6 seconds; not GPU frame-time profiling |
| Browser page errors | 0 | 0 | During the benchmark window |
| WebGL canvases | 2 | 2 | Three.js scene and editorial contour layer |
| Total transferred resources | ~1.36 MB | ~1.36 MB | Production resource transfer total |
| Largest 3D asset | 823 KB | 823 KB | Garment GLB |

The local review-branch preview measured DOMContentLoaded at 684 ms desktop / 428 ms mobile viewport emulation, 56.5 / 60 FPS idle, and 60 / 60 FPS during scripted scroll. Localhost timings are not directly comparable to production network timings.

### API and provider latency checks

| Check | Observed result | Interpretation |
| --- | --- | --- |
| Clothsy try-on submission | 1,197 ms | Provider accepted the request (HTTP 202) |
| Successful provider status GET | 1,081 ms | Provider status read (HTTP 200) |
| Result image retrieval | HTTP 200 | Result JPEG was accessible |
| Job creation to first successful completed-status observation | 60,784,961 ms (16.9 h) | Includes an earlier API persistence failure and stopped browser polling; **not** Clothsy render time |
| API latency percentiles | Not measured | No repeated `n ? 30` sample set; no p50/p95 claim |
| Render CPU / request telemetry | Not available in queried window | No reliable backend CPU or request-latency percentile conclusions |

The first provider status GET returned HTTP 200, but the API's database update failed with an asyncpg ambiguous-parameter error and returned HTTP 500. The browser stopped polling on that transient failure. A later manual status check observed completion and persisted it. The current branch retries transient status GET failures with bounded backoff and never re-submits the try-on. Provider completion time for that historical job is unknown. A custom garment upload validation rejected several files with HTTP 415 before a later upload succeeded; logs do not retain the rejected file bytes, so their exact formats cannot be established.

The January 1 review also recorded one mock-demo response at 6,231 ms. It is a single observation, not a baseline distribution and must not be compared with live provider timing. Keep mock responses, bundled sample imagery, and live Clothsy results clearly separated in all future measurements.

Detailed request chronology, asset sizes, benchmark method, and telemetry limitations: [performance/provider baseline](docs/performance-provider-baseline-2027-01-01.md).

### Loading and optimisation

- Both GLB models are already preloaded through Drei's `useGLTF.preload`; HTML preload hints now start both fetches earlier, before the React application has mounted.
- The loader remains tied to asset progress and retains its watchdog, but its deliberate minimum dwell and exit animation have been shortened. This reduces avoidable waiting; it cannot eliminate network transfer, WebGL context creation, shader compilation, or GPU warm-up.
- The garment GLB is the largest known resource (~823 KB). Further wins should come from GLB compression (Meshopt or Draco, after confirming decoder support), eliminating duplicate model files if still served, and profiling shader compilation / first-frame stalls on physical mobile devices.
- Avoid preloading every route or large image. Prioritise only assets required for the first viewport; lazy-load below-the-fold media and non-critical visual effects where practical.

### Search engine basics

The frontend now publishes a canonical URL, descriptive title and metadata, Open Graph/Twitter summary metadata, `robots.txt`, and a sitemap. The application is still a client-rendered Vite/React SPA: metadata is available in the initial HTML, but most page copy is created after JavaScript runs. For stronger indexing across non-Google crawlers and richer social previews, the next meaningful step is static prerendering or SSR with crawlable semantic content and a dedicated 1200 ? 630 social image. Do not claim server-rendered SEO until that work is implemented and verified.

## Project Structure

| Path | Purpose |
| --- | --- |
| `frontend/src/components/` | UI acts, `MorphSystem.tsx`, `EditorialContourCanvas.tsx`, `AtelierDeck.tsx`, `FittingReceipt.tsx` |
| `frontend/src/hooks/` | `useTryon.ts`, `useEditorialMotion.ts`, `useReducedMotion.ts` |
| `frontend/src/lib/` | API client, concierge helper, palette, scroll store/lock |
| `frontend/public/models/` | Licensed GLB model assets and notice |
| `frontend/public/editorial/` | Editorial imagery and labelled mock preview asset |
| `frontend/tests/e2e/` | Playwright desktop and mobile test specs |
| `backend/app/` | FastAPI app, config, DB pool, Clothsy client, Pydantic models, routes |
| `backend/migrations/` | Incremental SQL migrations |
| `backend/seed/garments.sql` | Illustrative catalog seed and reference size charts |
| `backend/tests/` | Pytest API, Clothsy, CORS, health, and session-garment tests |
| `docs/` | API contract, backend architecture, and Clothsy flip runbook |
| `.github/workflows/` | CI and Playwright E2E workflows |

## Expansion roadmap

The next product increments are specified in [M7 - Expansion specifications](docs/m7-expansion-specifications.md): persistent wardrobe, evidence-backed fit heatmaps, and editorial runway collections.
