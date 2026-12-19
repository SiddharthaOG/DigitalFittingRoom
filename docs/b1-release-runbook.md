# B1 production release runbook

**Status: completed 2026-12-15. Historical record only - do not re-execute.**

**Release status: COMPLETED — 2026-12-15 (UTC).** Production migration and catalogue seed were applied after an explicit user authorization. This document records the actual release; the commands below are retained for audit/reference and must not be blindly rerun.

## Pre-flight schema inspection

From the repository root in PowerShell, set the production Neon URL locally (do not paste it into chat or commit it):

```powershell
$env:DATABASE_URL = Read-Host "Production Neon connection string"
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -c "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('sessions','tryon_results','garments','fit_profiles') ORDER BY table_name;"
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -c "SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('sessions','tryon_results') ORDER BY table_name,ordinal_position;"
```

Pre-flight on 2026-12-15 confirmed exactly two public tables: `sessions` and `tryon_results`. Existing row counts were 1 session and 1 try-on; both were preserved.

## Apply record and procedure

```powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f backend/migrations/0002_job_oriented_contract.sql
```

Migration is transactional. If it fails before COMMIT, PostgreSQL rolls back the transaction. Inspect before retrying; do not blindly rerun.

## Seed record and procedure

```powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f backend/seed/garments.sql
```

The seed is idempotent and adds The Everyday Tee (`garment-001`) and The Oversized Tee (`garment-002`). Images point to existing Vercel static assets. Size chart values are illustrative demo metadata, not verified manufacturer measurements. Provider IDs remain NULL, so these records are mock-only and must not be sent to Clothsy.

## Post-checks

```powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -c "SELECT garment_id,title,style_tag,sizes,provider_image_id,active FROM garments ORDER BY display_order;"
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -c "SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename IN ('sessions','tryon_results') ORDER BY indexname;"
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -c "SELECT conname,conrelid::regclass FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY conrelid::regclass::text,conname;"
```

Check session consent/expiry; try-on provider ID, idempotency, fit, completion and timing columns; unique idempotency index; status/timing constraints; garment FK; and both active seed rows. After deployment, verify `GET /garments` returns both.

## Rollback

Do not roll back the database while B1 application code is serving writes. First roll Render production back to the pre-B1 deployment (or stop B1 writes), verify legacy API health, take a fresh backup, and review whether B1 records exist. If migration fails before COMMIT, transaction rollback is automatic.

For a committed migration, this destructive rollback removes B1 metadata and the catalogue/profile tables. It loses B1 job metadata and seeded catalogue rows. Prefer forward-fix if any B1 jobs have been created. Run only with approved backup and data-loss authorization:

```sql
BEGIN;
ALTER TABLE tryon_results DROP CONSTRAINT IF EXISTS tryon_results_garment_id_fkey;
ALTER TABLE tryon_results DROP CONSTRAINT IF EXISTS tryon_results_status_check;
ALTER TABLE tryon_results DROP CONSTRAINT IF EXISTS tryon_results_timings_nonnegative_check;
DROP INDEX IF EXISTS uq_tryon_results_idempotency_key;
DROP INDEX IF EXISTS idx_tryon_results_provider_tryon_id;
DROP INDEX IF EXISTS idx_tryon_results_status_created;
DROP INDEX IF EXISTS idx_sessions_expires_at;
ALTER TABLE tryon_results
 DROP COLUMN IF EXISTS garment_title, DROP COLUMN IF EXISTS provider_tryon_id,
 DROP COLUMN IF EXISTS idempotency_key, DROP COLUMN IF EXISTS request_fingerprint,
 DROP COLUMN IF EXISTS fit_profile_id, DROP COLUMN IF EXISTS fit_payload,
 DROP COLUMN IF EXISTS completed_at, DROP COLUMN IF EXISTS upload_ms,
 DROP COLUMN IF EXISTS tryon_ms, DROP COLUMN IF EXISTS poll_total_ms,
 DROP COLUMN IF EXISTS end_to_end_ms;
ALTER TABLE sessions DROP COLUMN IF EXISTS consent, DROP COLUMN IF EXISTS expires_at;
DROP TABLE IF EXISTS garments;
DROP TABLE IF EXISTS fit_profiles;
COMMIT;
```

## Coordinated release order

1. Review PR #19 aliases, migration and seed.
2. Apply production Neon migration.
3. Run production catalogue seed.
4. Merge PR #19 using merge commit (no squash; keep branch).
5. Verify Render `/health`, `/ready`, CORS, `GET /garments`, legacy `POST /session` (201), and new `POST /sessions` (201).
6. Verify Vercel mock try-on end-to-end through legacy routes.
7. Coordinate frontend migration after Kimi's branch merges.
8. Remove aliases only in a later reviewed PR after end-to-end verification.

## Completed production release record (2026-12-15 UTC)

- Neon project: `wild-shadow-51757092`; production branch: `br-bold-math-bi9o7p9m` (`production`).
- Production PostgreSQL host: `ep-empty-pond-bib3qpwk.c-5.ap-southeast-1.aws.neon.tech`; database: `neondb`.
- Rollback snapshot: `pre-b1-release-snapshot-20261215` (`br-young-credit-bi8tiqn4`), created from production before migration and verified `ready` with a successful SQL probe. Snapshot creation: `2026-12-15T13:42:21Z`.
- Migration `backend/migrations/0002_job_oriented_contract.sql`: applied transactionally to production at approximately `2026-12-15 13:45 UTC`. Post-check confirmed consent/expiry, provider/idempotency/fit/timing columns, unique idempotency index, expiry/provider/status indexes, garment and fit-profile tables, FK and check constraints. Existing session and try-on rows remained present.
- Seed `backend/seed/garments.sql`: applied at `2026-12-15T13:45:47Z` (seed row timestamps). Two active rows verified: `garment-001` / The Everyday Tee and `garment-002` / The Oversized Tee. Both `provider_image_id` values remain NULL.
- Static assets verified from Vercel: both `/editorial/tshirt-front.webp` and `/editorial/tshirt-hanger.webp` returned HTTP 200 `image/webp`.
- PR #19 merged with merge commit `a19a0b9ca38fe638b96e12ccc4deb79728e1f749`; feature branch `feat/backend-b1-job-contract` preserved.
- Render production service `digital-fitting-room-api` deployed that commit; deploy `dep-dcgk94rtqb8s73avodgg` became `live` at `2026-12-15T13:46:41Z`. Startup logs show DB pool initialized and application startup complete.
- Live API verification: `/health` 200; `/ready` 200 with `db=connected`, `probe=1`; CORS preflight 200 with exact Vercel origin; `/garments` 200 with the two active rows; `/docs` 200; all three legacy OpenAPI operations report `deprecated=true`.
- Legacy mock smoke test: `POST /session` 201 with `{session_id}`, omitted-consent warning logged; `POST /tryon` 202 with `{status:"processing"}`; `GET /tryon/{session_id}/status` 200 with `fit_score:null`.
- New contract smoke test: `POST /sessions` 201 with `session_id` and `expires_at`; `POST /tryons` 202 with app `tryon_id`, provider status and status URL; `GET /tryons/{tryon_id}` 200 with mock `done`, `fit.status=insufficient_data`, and `overall_score=null`.
- Live Vercel Act III browser test: page loaded 200; selected synthetic fixture `tshirt-front.webp`; the UI reached `YOUR FITTING PREVIEW IS READY`. Browser network capture confirmed legacy `/session` 201, `/tryon` 202 and status polling 200. No personal image was used.
- Effective mock mode was verified by successful legacy writes; the Render environment listing exposes key names only, not values. `USE_MOCK_CLOTHSY` exists. A stale `CLOTHSY_MOCK` key also remains on the production Render service; it was not changed because the release instructions prohibited environment changes. The application reads `USE_MOCK_CLOTHSY`, not the legacy key.
- No changes were made to `develop`, `digital-fitting-room-backend`, or Kimi's `feat/axial-polish-pass`. `USE_MOCK_CLOTHSY` was not flipped; no provider image IDs were populated.

The destructive rollback section above remains a contingency only. Prefer restoring the pre-release Render deployment plus a forward database fix; do not restore the database snapshot over live production without explicit incident approval because that would discard post-snapshot writes.
