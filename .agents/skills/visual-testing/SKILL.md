# Visual and Interaction Testing Skill

- Run from `frontend/`: `npm ci`, install Chromium as required, then `npm run test:e2e`; use `npm run test:e2e:headed` for interactive diagnosis when available.
- Current Playwright projects cover desktop Chromium (1440×900) and mobile Chromium (390×844).
- Existing E2E coverage includes consent-gated manual try-on, one-tap mock demo and retry, loader completion/recovery, menu overlay and Escape behavior, 390px overflow and 44px touch targets, pointer interception, reduced-motion behavior, and persistence of the selected garment swatch across Act II.
- `visual.spec.ts` adds an end-to-end story pass across the loader, Act I, Act II, Act III and closing section; it captures screenshots and fails on uncaught page errors or console errors.
- Screenshot artifacts are written under `frontend/test-results/screenshots/{desktop,mobile}/`; keep generated artifacts out of commits.
- A passing screenshot-presence check is not proof of WebGL rendering or visual quality. Verify interactions and actual scene behavior separately; headless CI may not expose a usable WebGL context.
- Never weaken the 44px touch-target assertion. Fix the rendered control dimensions and verify desktop layout remains intact.
- Report the exact number of tests and pass/fail result from the run actually performed. Never claim browser verification when only lint/build ran.
