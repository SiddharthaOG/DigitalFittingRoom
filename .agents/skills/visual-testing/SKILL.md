# Visual Testing Skill
- From `frontend/`: `npm ci`; `npx playwright install --with-deps chromium`; `npm run test:e2e`; headed: `npm run test:e2e:headed`.
- Target viewports: desktop 1440×900; mobile 390×844.
- Screenshots go to `frontend/test-results/screenshots/`; generated artifacts are not committed by default.
- Capture loader, Act I garment, Act II burgundy frame, Act III fitting space and footer. Fail on uncaught page errors and console errors.
- Assert loader exit/scroll unlock, swatch parity (solid + particle uniform via stable hook), menu/Escape/scroll lock if a menu exists, cursor transform, fixed navbar, reversible morph, reduced-motion motion suppression and no horizontal overflow. The current app still mounts Canvas under reduced motion; do not claim a static-poster fallback until one exists.
- Screenshot presence alone is not interaction verification. Do not claim browser verification unless Playwright actually ran.
