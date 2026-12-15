# Release Engineering Skill
- Production work branches from `main`; integration/staging work branches from `develop`. Inspect diff, target, conflicts and CI before merging.
- Preserve atomic commits and merge commits; no squash. Keep branches after merge unless explicitly requested.
- Never delete branches without comparing history and diff against both main and develop. Never modify another agent's worktree.
- Vercel project `digital-fitting-room`: set `VITE_API_BASE_URL` to intended Render service for all required targets.
- Render `digital-fitting-room-api` → `main` production; `digital-fitting-room-backend` → `develop` staging.
- Keep `USE_MOCK_CLOTHSY=true` until Clothsy key and sandbox contract verified. CORS allow-list only; no wildcard.
- Frontend gates: lint, tsc, build, Playwright. Backend: Ruff, pytest, migration review. Verify health, readiness, CORS and deployed branch/SHA. Report only checks actually run.
