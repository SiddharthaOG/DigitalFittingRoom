# Digital Fitting Room — Agent Engineering Contract

## Project and stack
Digital Fitting Room is an immersive fitting-room prototype. Preserve the repository's current architecture; do not duplicate subsystems or replace the stack.
- Frontend: Vite, React, TypeScript, React Three Fiber, Three.js, Drei, GSAP and Lenis.
- Backend: FastAPI, Pydantic, asyncpg and Neon PostgreSQL.
- Hosting: Vercel frontend; Render services `digital-fitting-room-api` (production, `main`) and `digital-fitting-room-backend` (staging, `develop`).

## Current B1 + B2 architecture
- The active frontend uses only the current API contract: `GET /garments`, `POST /sessions`, `POST /tryons`, `GET /tryons/{tryon_id}` and `POST /demo/tryon`. Do not introduce calls to deprecated `/session`, `/tryon` or `/tryon/{session_id}/status` routes.
- FastAPI owns app-level session and try-on IDs. The browser polls by app `tryon_id`; provider IDs remain internal.
- B1 owns consent-gated sessions, independent try-on jobs, idempotency and the catalogue. Missing verified fit evidence must remain `insufficient_data` with a null score.
- B2 adds the real Clothsy client/provider adapter in `backend/app/clothsy.py`, configuration and provider orchestration. Provider credentials and image payloads are server-side only.
- Migration `0003_clothsy_provider_orchestration.sql` has already been applied to the production schema. Do not re-run it or create a duplicate migration without an explicit schema review.
- **Production remains in mock mode:** `USE_MOCK_CLOTHSY=true`. The real integration path exists, but the current Clothsy credential/authentication check is still returning HTTP 401. Do not flip the flag, change Render environment values, or claim live provider rendering until Clothsy resolves authentication and the sandbox contract is verified.
- Legacy routes may remain as deprecated backend compatibility aliases, but they are not part of the active frontend contract.

## Frontend invariants
- Keep one persistent R3F `Canvas` behind DOM content. Use the existing Drei `View` composition and one `View.Port`; accessible controls and text remain DOM.
- Native document scrolling is authoritative. Lenis is the only smooth-scroll owner; GSAP ScrollTrigger synchronizes through the existing motion hook.
- Preserve the bone, rust/burgundy, dark olive and charcoal palette. Default garment color is Dark Olive (`#3A3631`); swatches must update the solid garment and particle shader colors through shared App-owned state.
- Preserve the custom cursor, reduced-motion behavior, loader lifecycle and existing model-loading fallbacks. Do not add another Canvas, scroll owner, animation system or particle system without profiling and review.

## Agent and Git workflow
- Read this file and the relevant `.agents/skills/*/SKILL.md` before editing.
- Never run `git add -A`; stage explicit paths only. Never stage `.worktrees/`.
- Never modify another agent's worktree or branch. In particular, leave Kimi's `fix/p0-loader-demo-ux` worktree untouched unless explicitly authorized.
- Use atomic commits and merge commits; no squash. Keep feature branches after merge unless explicitly asked to retire them.
- Before deleting any branch, compare its commits and file diff against both `main` and `develop`. Do not force-push.
- Do not change production/staging environment variables, provider mode, or applied migrations as part of ordinary code cleanup.

## Verification gates
- Frontend: from `frontend/`, run `npm run lint`, `npx tsc -b`, `npm run build` and `npm run test:e2e` when relevant.
- Backend: from `backend/`, run `ruff check .` and `pytest -q`; include database/migration tests when schema behavior changes.
- Inspect GitHub Actions and Vercel status on the exact PR head before merging. A local build is not browser verification; report only checks actually run.
- Never weaken accessibility assertions to get CI green. Fix the actual control/layout behavior.

## Documentation map
- Architecture overview: `docs/architecture/overview.md`
- Backend architecture and deployment: `docs/backend-architecture.md`
- API contract: `docs/api-contract.md`
- Frontend architecture: `docs/frontend-architecture.md`
- Palette: `docs/palette.md`
- Focused implementation guidance: `.agents/skills/*/SKILL.md`
