# Digital Fitting Room — Agent Engineering Contract

## Project
Digital Fitting Room by Axial Technologies is a Hack the Fashion 2026, Try-On Commerce track project. It is an immersive, narrative-driven fitting-room prototype. Treat the repository's existing architecture as the source of truth; do not replace it with a new stack or duplicate subsystems.

## Stack
- Frontend: Vite, React, TypeScript, React Three Fiber, Three.js, Drei, GSAP, Lenis.
- Backend: FastAPI, Pydantic, asyncpg, Neon PostgreSQL.
- Hosting: Vercel frontend; Render backend. `digital-fitting-room-api` tracks `main` (production); `digital-fitting-room-backend` tracks `develop` (staging).

## Non-negotiable architecture
- One persistent R3F `Canvas` behind DOM content. Use Drei `<View>` and a single `<View.Port />` to contain scene rendering in DOM viewports. Do not create per-section canvases.
- Native document scrolling remains authoritative. Lenis may smooth native scroll; GSAP ScrollTrigger must synchronize with Lenis. Never hijack scroll or trap wheel/touch input.
- Palette is locked to bone, rust/burgundy, dark olive and dark charcoal tokens. No Monument orange/coral palette, no Yogi vivid-red/night-black theme, and no copying reference hex values. See `docs/palette.md`.
- Preserve the custom cursor: 24px rust ring and 4px dot, `pointer-events: none`, `mix-blend-mode: difference`. Do not redesign it without explicit approval.
- Default garment color is `#3A3631` (Dark Olive). A swatch change must update both the solid garment material and the particle shader uniform through the same color state.
- Backend mock mode is controlled by `USE_MOCK_CLOTHSY`; never use `CLOTHSY_MOCK`. Do not enable real Clothsy mode until the key is verified and the sandbox API contract is confirmed.
- `CLOTHSY_API_KEY` is server-side only. Never log it, return it in API payloads, expose it in frontend environment variables, or include it in diagnostics.

## Agent workflow
- Read this file and the relevant `.agents/skills/*/SKILL.md` before editing.
- Never run `git add -A`. Stage explicit paths only. `.worktrees/` is ignored and must never be staged.
- Never delete a branch until its commits and file diff have been compared with both `main` and `develop`.
- Use atomic commits and preserve history. No squash merges. Keep feature branches after merge unless explicitly asked to retire them.
- Do not modify another agent's branch/worktree. In particular, do not touch `feat/axial-polish-pass` while Kimi owns it.
- Frontend before commit: `npm run lint`, `npx tsc -b`, `npm run build`. Run Playwright visual/interaction tests before claiming visual changes complete.
- Backend before commit: `ruff check .` and `pytest -q` from `backend/`.
- Never claim browser verification unless Playwright or an actual browser session ran. A successful build is not visual verification.
- Keep API contracts, docs and tests in sync. Avoid adding dependencies or parallel animation/state systems without a demonstrated need.

## Documentation map
- System boundaries/data flow: `docs/architecture.md`
- Frontend composition/state/motion: `docs/frontend-architecture.md`
- API, persistence and provider boundary: `docs/backend-architecture.md`
- Request/response contracts: `docs/api-contract.md`
- Palette and reference mapping: `docs/palette.md`
- Focused implementation guidance: `.agents/skills/*/SKILL.md`
