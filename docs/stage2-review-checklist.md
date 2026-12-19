# Stage 2 frontend / B1 production acceptance checklist

**Status: RELEASED — verified on production main, 2026-12-18.**

This checklist records the Stage 2 B1 frontend release and its acceptance evidence. It is also the regression checklist for subsequent frontend/API changes.

Release references:
- PR #30 — B1 catalogue, consent-gated manual try-on flow and size-chart display.
- PR #33 — canvas pointer-interception hotfix.
- PR #34 — Playwright E2E suite and one-tap demo try-on button.
- Production main merge commit: `7a1c3308eba84954b4eb10cf7d19267af00c33f3`.

## API contract and network behavior

- [x] Manual fitting uses `GET /garments`, `POST /sessions`, `POST /tryons`, and `GET /tryons/{tryon_id}`.
- [x] The active manual fitting path makes zero legacy calls to `POST /session`, `POST /tryon`, or `GET /tryon/{session_id}/status`.
- [x] Picker options come from each garment's `sizes` array; selected garment IDs and titles come from the catalogue response.
- [x] The selected garment's `size_chart.unit` and `size_chart.sizes[selectedSize]` are displayed as reference measurements, not as a fit score.
- [x] The demo path calls `POST /demo/tryon` and polls the returned `tryon_id` through `GET /tryons/{tryon_id}`.

## Consent, session and idempotency

- [x] The manual Act III path requires a photo, garment, size and explicit session-only consent before submission.
- [x] Manual `POST /sessions` and `POST /tryons` requests include literal `consent: true`.
- [x] Manual job creation uses a stable idempotency key; polling uses the application `tryon_id`, not `session_id`.
- [x] The demo button clearly labels its bundled synthetic person as using pre-granted consent; the backend creates the demo session/job with consent recorded server-side.
- [x] The demo path does not accept a user photo and does not bypass manual consent for the manual upload flow.

## Result and fit presentation

- [x] A completed mock job shows the labelled mock-result asset.
- [x] When verified fit evidence is unavailable, the UI reports `insufficient_data`; it does not fabricate a score or recommended size.
- [x] Garment chart measurements are labelled as reference data, not body measurements or fit recommendations.
- [x] The demo's 404 fallback says: **“Demo unavailable — use manual upload.”**

## Mouse, mobile and accessibility behavior

- [x] Consent, size selection, photo picker and submit controls accept real mouse clicks.
- [x] The pointer-interception regression spec has no keyboard fallback, forced click, retry loop, skipped or fixme test.
- [x] The canvas wrapper ignores pointer input while the tracked Act I/II viewports retain pointer interaction.
- [x] The desktop browser flow was exercised at 1440px; the mobile project checks the 390px viewport, no horizontal overflow and 44px tap targets.
- [x] Loader lifecycle, menu overlay/scroll lock, Escape close and reduced-motion behavior are covered by Playwright.

## Quality gates and production evidence

- [x] Frontend lint, TypeScript project build and Vite production build pass.
- [x] Backend Ruff and pytest CI jobs pass.
- [x] GitHub Actions Frontend E2E run #5 passed **17/17 tests** with one worker.
- [x] Vercel preview for PR #34 reached READY before merge.
- [x] Production Vercel deployment for main commit `7a1c330` reached READY.
- [x] Live desktop manual try-on completed using B1 routes only; real mouse interaction, size-chart updates and pointer tracking passed.
- [x] Live desktop and 390px touch-emulated demo flows completed using `POST /demo/tryon` then `GET /tryons/{tryon_id}`.
- [x] Live manual and demo results remained `insufficient_data` with no fabricated fit score.
- [x] Production `/health`, `/ready`, and `/garments` returned HTTP 200; production and PR-preview CORS preflights returned HTTP 200.
- [x] Browser verification reported zero console errors, zero uncaught page errors and zero legacy endpoint calls.

## Current limitations and follow-up gates

- Clothsy image upload and try-on rendering are **not live**. Production remains in mock-provider mode; PR #23 is still open and must not be merged or enabled as part of this checklist.
- The account-specific Clothsy origin, authentication, request/response contract, idempotency semantics and retention/deletion behavior still require sandbox verification with the issued key.
- Do not apply migration 0003 or change `USE_MOCK_CLOTHSY` / `CLOTHSY_MOCK` settings as part of the Stage 2 release.
- Fit scoring is not validated against real garment outcomes. Without verified body and garment measurements, the API must continue to return `insufficient_data`, a null score and no recommended size.
- Fit Concierge's live backend contract remains separate; do not enable `VITE_CONCIERGE_LIVE` until its endpoint and schema are implemented and verified.
- Automated accessibility scans and mobile visual-snapshot comparisons are not currently part of CI.
