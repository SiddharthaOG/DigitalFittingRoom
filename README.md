<!-- Screenshot/GIF placeholder: capture the production experience after the Stage 2 consent and catalogue UI is merged. The mock result preview is not a real try-on image. -->
# Digital Fitting Room

**Cinematic 3D virtual fitting room — garment-to-human particle morph, consent-gated try-on orchestration, honest fit confidence.**

[Live Demo](https://digital-fitting-room.vercel.app) · [Demo Video](VIDEO_URL_PLACEHOLDER) · [Architecture](docs/backend-architecture.md) · [API Contract](docs/api-contract.md)

> **Current release truth:** The production API exposes the B1 job-oriented contract and a one-tap mock demo endpoint. The production web UI is still on its pre-Stage-2 compatibility flow; the catalogue, consent and B1 UI migration are being completed separately. Clothsy rendering is not live. The sample result is an explicitly labelled demo preview, not a generated garment rendering.

## The problem

A product page shows a garment on a model, but it cannot reliably answer how that item may look on the shopper. In Rithum's 2025 survey of more than 6,000 consumers across the US, Canada, UK, France and Germany, **61% said wrong size or fit was the top reason they returned clothing or shoes**. The same report found 39% said better size and fit recommendations would significantly reduce returns. [Rithum, 2025 Global Returns & Profit Impact Report](https://www.rithum.com/wp-content/uploads/2025/05/Rithum-2025-Global-Returns-Profit-Impact-Report.pdf).

Separately, Radial's 2025 survey found that 56% of apparel and footwear brands reported return rates at or above 30%—a brand-survey finding, not a universal online apparel return-rate estimate. [Radial, State of Retail Returns 2025](https://www.radial.com/wp-content/uploads/2025/10/State-of-Returns_Report_2025_Final.pdf).

DigitalFittingRoom treats this as a visualization and confidence problem: make the garment-to-human transformation the centre of the experience, while keeping the backend's fit claims honest.

## Try the demo in 30 seconds

1. Open the [live experience](https://digital-fitting-room.vercel.app).
2. Scroll through the garment study and watch the **50,000-point garment-to-human particle transition**.
3. Exercise the deployed mock try-on endpoint once using the PowerShell snippet below, then poll the returned job ID.

**Important UI distinction:** The production web UI has not yet merged the Stage 2 B1 catalogue/consent integration, so the in-page **RUN DEMO TRY-ON** button is not available on production main yet. The backend one-tap endpoint is live now. Do not repeatedly POST it: each call creates a new demo session and job.

~~~powershell
$api = "https://digital-fitting-room-api.onrender.com"
$demo = Invoke-RestMethod -Method Post -Uri "$api/demo/tryon"

do {
  Start-Sleep -Seconds 2
  $job = Invoke-RestMethod -Uri "$api/tryons/$($demo.tryon_id)"
} while ($job.status -in @("queued", "processing"))

$job | ConvertTo-Json -Depth 8
~~~

Expected behaviour: the mock job reaches **done**, returns the public demo-preview asset, and reports fit confidence as **insufficient_data** with a null score and no recommended size. The endpoint creates a synthetic demo session with consent recorded as true; it is not a real user-photo upload.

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

The size chart is **garment reference data only**. It is not a body measurement, calculated fit score or size recommendation.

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

## How Clothsy fits into the architecture

Clothsy is the intended virtual try-on provider. The backend is designed to own provider credentials and mediate session/job creation, status polling, retries and idempotency. The browser must never receive the Clothsy API key.

**What is live today:** the production B1 session and job contract, Neon persistence, the seeded garment catalogue, consent validation on the B1 endpoints, idempotency enforcement and the mock demo route.

**What is not live today:** production calls to Clothsy for image upload or try-on rendering. Production remains in mock-provider mode. The real-provider implementation is being reviewed separately in PR #23 and still requires the provider credential and sandbox contract verification. See the [Clothsy flip runbook](docs/clothsy-flip-runbook.md). Do not change the production mock flag until every runbook gate is satisfied.

## Architecture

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

See [backend architecture](docs/backend-architecture.md), [architecture overview](docs/architecture/overview.md) and [API contract](docs/api-contract.md).

## What's real vs mocked

| Capability | Status | Notes |
|---|---|---|
| Garment-to-human particle experience | **Real** | Source defines 50,000 points in the particle systems. |
| Editorial interface and scroll choreography | **Real** | React, R3F, Three.js, GLSL, GSAP and Lenis. |
| Production B1 API | **Real** | Sessions, catalogue, independent try-on job IDs and status polling are deployed. |
| Neon persistence | **Real** | Production readiness endpoint confirms a database connection; sessions and jobs are stored. |
| Consent enforcement | **Real on B1 API** | New B1 session and try-on requests require literal true. The current production web UI still awaits Stage 2 migration. |
| Idempotency | **Real on B1 API** | Stable key replays the same request; changed payload with the same key conflicts. Frontend retry integration is part of Stage 2. |
| Garment size chart | **Real reference data** | Measurements are catalogue data, not body measurements or a fit prediction. |
| Fit confidence | **Honest insufficient_data** | Score and recommended size remain null when verified measurements are unavailable. |
| One-tap demo endpoint | **Real endpoint, mocked result** | POST /demo/tryon creates a consented synthetic demo session and one mock job. |
| Result rendering | **Mock** | Result URL serves mock-tryon-result.webp, a labelled preview asset. |
| Clothsy image upload and try-on | **Not live** | Provider credential/sandbox verification and B2 release gates remain outstanding. |
| Catalogue/consent B1 web UI | **In progress** | Stage 2 branch has not yet been merged to production main. |

## Field notes

**User testing has not yet been recorded in this repository.** Add findings only after two people have completed the task on a real device. Do not write placeholder quotes as if they were observed feedback.

Use the [field-note template](docs/field-note-template.md) to capture the task, points of confusion, exact participant comments, changes made and any consented photo reference.

## Limits we know about

- Clothsy processing is mocked in production; the returned preview image is not a real try-on.
- Fit scoring is not validated. The API returns insufficient_data, overall_score: null and recommended_size: null when evidence is missing.
- The garment size chart is reference metadata and must not be presented as a recommendation.
- The production web UI still uses the deprecated compatibility endpoints until the Stage 2 migration is merged and verified.
- The B1 backend keeps deprecated legacy aliases temporarily for compatibility; remove them only after the frontend migration and end-to-end verification.
- Historical mock jobs created before the configurable result asset was introduced may still contain the old https://mock.com/img.jpg URL. New mock completions use the deployed preview asset; historical rows have not been backfilled.
- There is no persistent user wardrobe or account system in the current release.
- The current repository has backend tests but no committed frontend Playwright end-to-end suite.

## Tests and quality gates

- **Backend:** 19 pytest tests across the API and health suites.
- **Frontend:** ESLint and TypeScript/Vite production build.
- **CI:** GitHub Actions runs backend Ruff + pytest and frontend lint + build on pull requests to main/develop and pushes to main/develop. A backend-specific PR workflow also runs Ruff + pytest for backend changes targeting main.
- **Not currently covered:** Playwright browser flows, automated accessibility scans, mobile visual regression, true Neon migration integration, and real Clothsy sandbox contract tests on production main.

Run locally:

~~~powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Set DATABASE_URL for a local/test database; keep USE_MOCK_CLOTHSY=true.
ruff check app tests
pytest -q
~~~

In a second terminal:

~~~powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
npm run lint
npm run build
~~~

The frontend template uses VITE_API_BASE_URL=http://localhost:8000. The backend template contains blank DATABASE_URL and CLOTHSY_API_KEY placeholders and defaults mock mode to true. Never commit local .env files or credentials.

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

**DigitalFittingRoom — visualize the garment-to-human journey before checkout.**
