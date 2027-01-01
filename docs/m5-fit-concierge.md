# M5 - Fit Concierge operational verification

M5 verifies that the Fit Concierge works through the production storefront and API, uses the selected garment's actual catalogue context, handles service failures, and does not present unsupported fit conclusions as facts.

## Production checks - 1 January 2027

Frontend: `https://digital-fitting-room.vercel.app/`
API: `https://digital-fitting-room-api.onrender.com/`

The production storefront was exercised in Chromium at desktop (1440 x 1000) and mobile (390 x 844, touch emulation). Both sessions loaded the live catalogue and opened the concierge panel.

Verified production interactions:

- The size quick reply sent a POST to `/concierge/ask` with the selected catalogue garment ID, title, style tag, available sizes, and selected size. The API returned the actual size-chart values for that selected size.
- The fit-score question explained that verified fit data is insufficient and did not invent a score or recommended size.
- The fabric question correctly stated that fabric composition is not verified by the available catalogue information.
- The style question returned the garment's catalogue style tag.
- The persistent disclaimer remained visible on every response.
- A custom-garment API request returned the user-supplied sizes while clearly stating that no manufacturer size chart was supplied.
- An unknown catalogue garment ID returned HTTP 404 rather than answering from client-supplied metadata.
- The mobile concierge occupied the 390 px viewport without horizontal document overflow.
- The browser recorded no page exceptions, console errors, or failed HTTP requests during the production UI runs.

## Defect found and fixed

The production style response exposed replacement characters around the style tag because the response string contained corrupted quote characters. The backend now uses plain ASCII quotation marks. A regression test asserts the exact label and rejects the Unicode replacement character.

## Reliability coverage added

- Backend regression tests cover style-tag output and ensure a size not present in the catalogue is not treated as selected or used to expose another size's measurements.
- Frontend Playwright coverage now simulates a concierge HTTP 503, verifies that the backend error message is surfaced to the shopper, then retries and verifies that a subsequent successful response clears the error. The client now reads both FastAPI detail errors and the API's structured error field instead of discarding the latter.
- Existing backend coverage continues to exercise catalogue size-chart responses, insufficient-data fit explanations, custom garment provenance, unknown garment handling, and request validation.

## Local verification

- Backend pytest: 105 passed.
- Backend Ruff: passed.
- Frontend ESLint: passed.
- TypeScript and Vite production build: passed (630 modules transformed).
- Focused Fit Concierge Playwright suite: 4 tests across desktop and mobile Chromium projects.

## Verification boundary

This verifies reference-information assistance and its production integration. It does not establish a personalized fit recommendation, calculate a body-to-garment fit score, or guarantee measurements. The Concierge route is deterministic and catalogue-backed; it is not an LLM-based stylist. The production browser checks used the public catalogue and did not upload a shopper photo or submit a Clothsy try-on job.

The quote-rendering fix is implemented in this milestone branch. It is not live in production until this branch is merged and its backend deployment completes; post-deployment API verification is required to close M5 fully.
