# M4 - Production Clothsy rendering verification

M4 verifies that the production site serves and visibly renders the saved output from a completed Clothsy sandbox try-on. It does not create another provider job or submit a shopper photo.

## Production targets

- Frontend: `https://digital-fitting-room.vercel.app/`
- API: `https://digital-fitting-room-api.onrender.com/`
- Saved provider result: `/demo/live-olive-tryon.png`

## Production verification - 1 January 2027

- Frontend document: HTTP 200.
- API liveness (`/health`): HTTP 200.
- API readiness (`/ready`): HTTP 200; PostgreSQL probe returned `1`.
- Garment catalogue (`/garments`): HTTP 200; two active garments returned.
- Saved Clothsy result asset: HTTP 200, `image/png`, 84,280 bytes.
- Production GLB assets: `garment.glb` HTTP 200 (`model/gltf-binary`, 878,796 bytes) and `body.glb` HTTP 200 (`model/gltf-binary`, 83,088 bytes).
- Production Chromium opened `TRY DEMO`, selected the male profile, decoded the third journey image, and confirmed the rendered image is the saved Clothsy result (260 x 420 source pixels; 144 x 250 CSS pixels at a 1440 x 1000 viewport).
- At a 390 x 844 mobile viewport, the saved result decoded at 260 x 420 source pixels, rendered at 105 x 154 CSS pixels, stayed within the viewport, and the document had no horizontal overflow.
- The production page mounted two WebGL canvases with valid WebGL contexts at the desktop viewport.
- Browser observation recorded zero page exceptions, console errors, or failed HTTP responses during the check.
- No provider POST was made; the verification reused the saved result and did not upload a photo.

The sample's disclosure identifies the male image as a saved result returned by a completed Clothsy sandbox request, not a mock render. The female image remains an illustrative sample and is not represented as a live provider result.

## Rendering and provenance guard

The sample journey now labels the male asset `SAVED CLOTHSY RESULT / NO NEW PROVIDER REQUEST` and the female asset `ILLUSTRATIVE SAMPLE / NO PROVIDER REQUEST`. This separates the provenance of the image from the fact that opening the sample is a static, read-only action.

The Playwright demo test decodes the actual male result image and all female sample images, asserts non-zero intrinsic dimensions, checks both provenance labels, and verifies that viewing the samples does not issue a POST request.

## Local checks

- ESLint passed.
- TypeScript and Vite production build passed (630 modules transformed).
- All four checked-in GLB asset checks passed, including Meshopt validation and size budgets.
- Focused Playwright demo coverage passed 2/2 across desktop and mobile Chromium projects.

## Verification boundary

This confirms production delivery and browser rendering of an already-completed Clothsy result. It does **not** establish that Clothsy's upstream API is currently accepting new jobs, nor does it constitute a fresh end-to-end provider transaction. The public readiness endpoint checks PostgreSQL only and does not disclose production provider configuration or credentials. No new provider submission was made during M4.
