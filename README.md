<!-- Hero screenshot/GIF placeholder: capture the current production experience after the Stage 2 B1 UI release. The mock result preview is not a real try-on image. -->

<p align="center">
  <img src="frontend/public/editorial/tshirt-hanger.webp" alt="Digital Fitting Room — garment study and 50,000-point morph" width="100%" />
</p>

<h1 align="center">Digital Fitting Room</h1>

<p align="center"><strong>Cinematic 3D virtual fitting room — garment-to-human particle morph, consent-gated try-on orchestration, honest fit confidence.</strong></p>

<p align="center">
  <a href="https://digital-fitting-room.vercel.app"><strong>Live Demo</strong></a> ·
  Demo video: pending recording ·
  <a href="docs/backend-architecture.md">Architecture</a> ·
  <a href="docs/api-contract.md">API Contract</a>
</p>

> **Current release truth (2026-12-18):** Production includes the Stage 2 B1 catalogue, size selection, explicit-consent manual try-on flow, and a one-tap mock demo button. Both paths use the B1 job-oriented API; the demo button uses a bundled synthetic person with server-side pre-granted consent. Clothsy rendering is not live. The displayed result asset is an explicitly labelled mock preview, not a generated garment rendering.

---

## The problem

A product page shows a garment on a model, but it cannot reliably answer how that item may look on the shopper. In Rithum's 2025 survey of more than 6,000 consumers across the US, Canada, UK, France and Germany, **61% said wrong size or fit was the top reason they returned clothing or shoes**. The same report found 39% said better size and fit recommendations would significantly reduce returns. [Rithum, 2025 Global Returns & Profit Impact Report](https://www.rithum.com/wp-content/uploads/2025/05/Rithum-2025-Global-Returns-Profit-Impact-Report.pdf).

Separately, Radial's 2025 survey found that 56% of apparel and footwear brands reported return rates at or above 30%—a brand-survey finding, not a universal online apparel return-rate estimate. [Radial, State of Retail Returns 2025](https://www.radial.com/wp-content/uploads/2025/10/State-of-Returns_Report_2025_Final.pdf).

DigitalFittingRoom treats this as a visualization and confidence problem: make the garment-to-human transformation the centre of the experience, while keeping the backend's fit claims honest.

---

## Try the demo in 30 seconds

1. Open the [live experience](https://digital-fitting-room.vercel.app).
2. Scroll through the garment study and watch the **50,000-point garment-to-human particle transition**.
3. In Act III, choose **RUN DEMO TRY-ON**. It uses the bundled synthetic demo person and the server-side pre-granted-consent route; no personal photo is uploaded. The completed mock preview renders inline in the fitting space, with a supplemental result link in the status area.
4. For the manual path, choose a garment and size, upload your own image, explicitly check the session-only consent box, then choose **CREATE MY FITTING**.

The demo button calls `POST /demo/tryon` and polls `GET /tryons/{tryon_id}`. Do not repeatedly invoke the endpoint: each call creates a new demo session and job. The manual path uses `POST /sessions`, `POST /tryons`, and job polling.

<p align="center">
  <img src="docs/screenshots/fitting-space-demo.webp" alt="Act III fitting space with demo preview, reference chart, and consent state" width="90%" />
</p>

### Optional API-level smoke test

The UI is the recommended demo path. For a direct API smoke test, exercise the endpoint once and poll the returned job ID:

~~~powershell
$api = "https://digital-fitting-room-api.onrender.com"
$demo = Invoke-RestMethod -Method Post -Uri "$api/demo/tryon"
$deadline = (Get-Date).AddMinutes(3)

do {
  Start-Sleep -Seconds 2
  $job = Invoke-RestMethod -Uri "$api/tryons/$($demo.tryon_id)"
} while ($job.status -in @("queued", "processing") -and (Get-Date) -lt $deadline)

if ($job.status -in @("queued", "processing")) {
  throw "Try-on polling timed out after 3 minutes."
}

$job | ConvertTo-Json -Depth 8
~~~

Expected behaviour: the mock job reaches **done**, returns the public demo-preview asset, and reports fit confidence as **insufficient_data** with a null score and no recommended size. The endpoint creates a synthetic demo session with consent recorded as true; it is not a real user-photo upload.

---

## The demo case

The live catalogue currently contains two seeded garments. The primary demo item is:

| Field | Value |
|---|---|
| Garment | **garment-001 — The Everyday Tee** |
| Selected reference size | M |
| Shoulder | 44 cm |
| Waist | 102 cm |
| Hem | 104 cm |
| Source | Live GET /garments response |
| Result asset | /editorial/mock-tryon-result.webp — clearly labelled demo preview |

The size chart is **illustrative garment reference data only**. These seeded measurements are demo values, not verified manufacturer specifications, body measurements, a calculated fit score or a size recommendation.

### B1 job lifecycle

The production API's B1 contract is:

1. **POST /sessions** — requires person_image_base64 and literal consent: true; returns session_id and expires_at.
2. **GET /garments** — returns active catalogue entries, garment_id, available sizes and the reference size_chart.
3. **POST /tryons** — requires session_id, garment_id, garment_title, consent: true and a stable idempotency_key; returns an application tryon_id.
4. **GET /tryons/{tryon_id}** — polls that specific job and returns its status, result URL, structured fit payload and timing fields.

A separate **POST /demo/tryon** endpoint wraps the mock demo path and returns session_id plus tryon_id.

Example observed production response for a completed mock demo:

~~~json
{
  "status": "done",
  "result_url": "https://digital-fitting-room.vercel.app/editorial/mock-tryon-result.webp",
  "fit": {
    "status": "insufficient_data",
    "overall_score": null,
    "confidence": "insufficient_data",
    "recommended_size": null,
    "reason": "Measured body and garment data are not available."
  },
  "upload_ms": null,
  "tryon_ms": null,
  "poll_total_ms": null,
  "end_to_end_ms": 6231
}
~~~

Those timing values are a captured example, not a performance guarantee. The B1 response exposes timing as top-level fields; the mock sample had no measured upload, provider try-on or poll subtotals. Its 6,231 ms end-to-end value describes that single observed mock job.

---

## How Clothsy fits into the architecture

Clothsy is the intended virtual try-on provider. The backend is designed to own provider credentials and mediate session/job creation, status polling, retries and idempotency. The browser must never receive the Clothsy API key.

**What is live today:** the production B1 session and job contract, Neon persistence, the seeded garment catalogue, the Stage 2 catalogue/size/consent UI, idempotent manual try-on orchestration, and the one-tap mock demo route.

**What is not live today:** production calls to Clothsy for image upload or try-on rendering. Production remains in mock-provider mode. The real-provider implementation remains in open PR #23 and still requires the provider credential and sandbox contract verification. See the [Clothsy flip runbook](docs/clothsy-flip-runbook.md). Do not change the production mock flag until every runbook gate is satisfied.

---

## Architecture

<p align="center">
  <img src="docs/screenshots/architecture-diagram.png" alt="Architecture: React/R3F frontend, FastAPI B1 API on Render, Neon PostgreSQL, mock provider boundary" width="90%" />
</p>

~~~text
Browser
  React + Vite + TypeScript
  React Three Fiber + Three.js + GLSL
  GSAP + Lenis
       |
       | B1 application API
       v
FastAPI on Render
  consent validation
  sessions and idempotent try-on jobs
  status polling and honest fit payload
       |
       +---------------------+
       |                     |
       v                     v
Neon PostgreSQL        Mock provider boundary
sessions, catalogue,   deterministic demo completion
try-on jobs             + demo-preview image asset

Future provider boundary: verified Clothsy API, server-side only
~~~

The visual shell uses two 50,000-point particle systems in the current source. The visual transformation is the narrative centrepiece; it is not evidence that a real provider request or image upload is running during the production page's current interaction.

See [backend architecture](docs/backend-architecture.md), the [aspirational architecture overview](docs/architecture/overview.md) and the current [API contract](docs/api-contract.md).

---

## What's real vs mocked

| Capability | Status | Notes |
|---|---|---|
| Garment-to-human particle experience | **Real** | Source defines 50,000 points in the particle systems. |
| Editorial interface and scroll choreography | **Real** | React, R3F, Three.js, GLSL, GSAP and Lenis. |
| Production B1 API | **Real** | Sessions, catalogue, independent try-on job IDs and status polling are deployed. |
| Neon persistence | **Real** | Production readiness endpoint confirms a database connection; sessions and jobs are stored. |
| Consent enforcement | **Real on B1 API and deployed UI** | Manual fitting requires explicit consent before session creation and submission; demo consent is created server-side for the disclosed synthetic person. |
| Idempotency | **Real on B1 API and deployed UI** | Each manual attempt sends a stable key; an automatic transport retry reuses that attempt's key and session, while a user-initiated retry creates a fresh key and session. Changed payload with the same key conflicts. |
| Garment size chart | **Illustrative reference data** | Seeded demo measurements, not verified manufacturer specifications, body measurements or a fit prediction. |
| Fit confidence | **Honest insufficient_data** | Score and recommended size remain null when verified measurements are unavailable. |
| One-tap demo endpoint | **Real endpoint, mocked result** | POST /demo/tryon creates a consented synthetic demo session and one mock job. |
| Result rendering | **Mock** | Result URL serves mock-tryon-result.webp, a labelled preview asset. |
| Clothsy image upload and try-on | **Not live** | Provider credential/sandbox verification and B2 release gates remain outstanding. |
| Catalogue/consent B1 web UI | **Real and deployed** | Stage 2 UI is on production main; manual fitting requires photo, garment, size and explicit consent. |

---

## Field notes

**User testing has not yet been recorded in this repository.** Add findings only after two people have completed the task on a real device. Do not write placeholder quotes as if they were observed feedback.

Use the [field-note template](docs/field-note-template.md) to capture the task, points of confusion, exact participant comments, changes made and any consented photo reference.

---

## Limits we know about

- Clothsy processing is mocked in production; the returned preview image is not a real try-on.
- Fit scoring is not validated. The API returns insufficient_data, overall_score: null and recommended_size: null when evidence is missing.
- The garment size chart is reference metadata and must not be presented as a recommendation.
- Deprecated legacy API aliases remain server-side for backward compatibility, but the active production fitting flow uses B1 routes only.
- Historical mock jobs created before the configurable result asset was introduced may still contain the old https://mock.com/img.jpg URL. New mock completions use the deployed preview asset; historical rows have not been backfilled.
- There is no persistent user wardrobe or account system in the current release.
- The `fit_profiles` table exists in the database schema, but the current application code does not read or write fit profiles.
- The production Playwright suite covers the current manual and demo paths, pointer-interception regression, loader/menu/reduced-motion behavior, and 390px mobile layout; it does not constitute a real Clothsy sandbox test.

---

## Tests and quality gates

> **Latest main CI — 2026-12-18:** [Backend + frontend CI run #95 — PASS (26 backend tests; frontend lint/build)](https://github.com/SiddharthaOG/DigitalFittingRoom/actions/runs/50353338998) · [Frontend E2E run #16 — PASS (21/21 Playwright)](https://github.com/SiddharthaOG/DigitalFittingRoom/actions/runs/50353338989).

- **Backend:** GitHub Actions runs Ruff and **26 pytest tests** across API, health and CORS suites.
- **Frontend:** ESLint, TypeScript project build, and Vite production build.
- **Browser E2E:** 21 Playwright tests run in Chromium at 1440×900 desktop and 390×844 mobile viewports. Coverage includes loader lifecycle and stalled-model recovery, menu overlay, reduced motion, manual consent/B1 flow, fresh-attempt manual retry, the one-tap demo path and demo retry, inline demo results, real mouse clicks for the pointer-interception regression, and mobile overflow/tap targets.
- **CI:** The existing backend/frontend workflow runs on pull requests and pushes to `main` and `develop`; the backend-specific workflow runs for backend changes in pull requests to `main`; the Playwright E2E workflow runs on pull requests and pushes to `main`.
- **Not covered:** automated accessibility scans, mobile visual snapshot comparison, a live Clothsy sandbox contract run, and end-to-end tests using real user imagery. Production remains on the mock provider.

### Local setup

Use only a local/test PostgreSQL database and keep `USE_MOCK_CLOTHSY=true`. Install the backend dependencies from `backend/`:

~~~powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Set DATABASE_URL in .env to the local/test database.
cd ..
$env:DATABASE_URL = Read-Host "Local/test PostgreSQL connection string"
~~~

For a **fresh database**, run the canonical schema and seed from the repository root:

~~~powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f backend/schema.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f backend/seed/garments.sql
~~~

For an **existing pre-B1 database instead**, apply migration 0002 and then seed. Do not run this migration immediately after `backend/schema.sql`: the canonical schema already includes the B1 tables and constraints.

~~~powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f backend/migrations/0002_job_oriented_contract.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f backend/seed/garments.sql
~~~

Start the API from `backend/`:

~~~powershell
cd backend
uvicorn app.main:app --reload
~~~

Run backend checks separately after activating the same virtual environment:

~~~powershell
ruff check app tests
pytest -q
~~~

In a second terminal, start the frontend from the repository root:

~~~powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
npm run lint
npm run build
~~~

The frontend template uses `VITE_API_BASE_URL=http://localhost:8000`. The backend template contains blank `DATABASE_URL` and `CLOTHSY_API_KEY` placeholders and defaults mock mode to true. Never commit local `.env` files or credentials.

---

## Repository map

| Path | Purpose |
|---|---|
| frontend/src/ | React application, 3D scene, components and hooks |
| frontend/public/models/ | Licensed GLB model assets and license notice |
| frontend/public/editorial/ | Editorial images and labelled mock-result preview |
| backend/app/ | FastAPI configuration, database, models and routes |
| backend/migrations/ | SQL migrations |
| backend/seed/garments.sql | Seed garment catalogue and size charts |
| backend/tests/ | API and health tests |
| .github/workflows/ | CI workflows |
| docs/ | API contract, architecture and provider flip runbook |

---

<p align="center"><strong>DigitalFittingRoom — visualize the garment-to-human journey before checkout.</strong></p>
