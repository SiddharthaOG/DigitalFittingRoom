# Stage 2 frontend PR review checklist

Review against the B1 backend contract and the deployed mock-mode API. Do not merge until every required item is verified in the PR diff, CI, and browser network panel.

## API contract and network behavior

- [ ] Network panel shows only B1 routes for the fitting flow: `GET /garments`, `POST /sessions`, `POST /tryons`, and `GET /tryons/{tryon_id}`.
- [ ] Zero legacy calls: `POST /session`, `POST /tryon`, or `GET /tryon/{session_id}/status`.
- [ ] `GET /garments` is fetched once on app load and cached; picker options come from each garment's `sizes` array.
- [ ] No hardcoded `garment-001` remains in frontend selection/request logic; selected IDs and titles come from the catalogue response.
- [ ] If backend PR #24 is merged, selected garment reference measurements are read from `size_chart.unit` and `size_chart.sizes[selectedSize]`. Do not infer fit scores from chart values.

## Consent, session and idempotency

- [ ] Act III has a consent checkbox that is required before submission.
- [ ] `POST /sessions` payload contains `{ person_image_base64, consent: true }`.
- [ ] `POST /tryons` payload contains `{ session_id, garment_id, garment_title, consent: true, idempotency_key }`.
- [ ] Idempotency key is a UUID generated once per logical try-on.
- [ ] Retry path reuses the exact same key; it does not generate a new key for a retry of the same logical operation.
- [ ] Polling uses the app `tryon_id` returned by `POST /tryons`, never `session_id`.

## Result and fit presentation

- [ ] `fit.recommended_size` is rendered when present.
- [ ] When `fit` is null or `fit.status` is `insufficient_data`, the UI clearly says that there is not enough verified measurement data; no invented score or size recommendation.
- [ ] `overall_score`, `confidence`, `reason`, and `zones` are rendered only when the API supplies them.
- [ ] Optional `timing`/timing fields are rendered subtly when present and omitted cleanly when absent.
- [ ] If PR #24 is deployed, the selected size's `size_chart` measurements are displayed as garment reference data, clearly distinguished from a fit recommendation.

## Errors and Concierge

- [ ] Validation errors have a distinct friendly message.
- [ ] `provider_busy` / HTTP 429 has a distinct retry-later message.
- [ ] Timeout errors have a distinct message that does not falsely imply the job failed if its outcome may be unknown.
- [ ] General API/provider errors have a friendly fallback; raw JSON is never shown to users.
- [ ] Fit Concierge sends `{ question, garment_id, selected_size, fit, session_id? }` to `POST /concierge/ask` when that endpoint is available.
- [ ] A 404 from `/concierge/ask` produces a graceful placeholder state, not a broken panel or repeated request loop.

## Design, quality and live verification

- [ ] `src/config/social.ts` LinkedIn placeholder remains clearly marked for user replacement; do not invent a profile URL.
- [ ] Palette lock is respected: bone, rust/burgundy, dark ink only; no Monument orange/coral or Yogi vivid red.
- [ ] `npm run lint` passes.
- [ ] `tsc -b` passes.
- [ ] `npm run build` passes.
- [ ] No browser console errors on desktop or mobile; check reduced-motion behavior too.
- [ ] One mock try-on completes end-to-end against the production B1 backend using the new routes; capture the network sequence and response bodies. Do not create repeated smoke-test jobs.

## Review evidence required in the PR

- [ ] Link CI run and report all three frontend checks above.
- [ ] Attach or describe desktop/mobile preview verification.
- [ ] Include a redacted network trace showing the B1 sequence and no legacy calls.
- [ ] Include the `GET /garments` response shape used by the picker, including `sizes` and (if PR #24 is merged) `size_chart`.
- [ ] Explain retry/idempotency behavior and how uncertain POST outcomes are handled.

## Open contract questions

1. `GET /concierge/ask` is not part of the currently verified B1 API contract; confirm endpoint availability and request/response schema before implementing a live call. A 404 placeholder is the expected safe fallback.
2. The current B1 backend returns `insufficient_data` fit results; size-chart metadata is not a scoring algorithm. Do not imply that a recommended size is calculated until a separately reviewed fit-scoring implementation exists.
3. `size_chart` is proposed in backend PR #24 and is not available in production until that PR is merged and deployed.
