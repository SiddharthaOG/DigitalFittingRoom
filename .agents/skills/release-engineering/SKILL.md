# Release Engineering Skill

- Production branches from `main`; staging/integration branches from `develop`. Confirm the target branch and deployed service before release work.
- Preserve atomic commits and merge commits; no squash. Keep feature branches after merge unless explicitly requested.
- Never delete a branch without comparing its commits and file diff against both main and develop. Never modify another agent's worktree.
- Render `digital-fitting-room-api` tracks `main` for production; `digital-fitting-room-backend` tracks `develop` for staging. Vercel project `digital-fitting-room` is the frontend.
- Production database migration 0003 for B2 provider orchestration is already applied. Do not re-run migrations or make production schema/environment changes during ordinary PR cleanup.
- Keep production `USE_MOCK_CLOTHSY=true` until Clothsy authentication (currently HTTP 401) is resolved and the provider sandbox contract is verified. Never print or commit secret values.
- Frontend gates: lint, TypeScript build, Vite build and Playwright. Backend gates: Ruff, pytest and migration review. Confirm GitHub Actions and Vercel checks on the exact head SHA.
- Merge only when required checks are green and GitHub reports mergeable. Use GitHub merge commits, not squash/rebase. Report actual results, deployment status and blockers.
- Do not delete or consolidate workflows without explicit approval.
