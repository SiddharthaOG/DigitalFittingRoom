# B1 production release runbook

**Authorization: NOT AUTHORIZED — DO NOT APPLY.** This is a prepared procedure only. No production Neon migration or seed has been executed.

## Pre-flight schema inspection

From the repository root in PowerShell, set the production Neon URL locally (do not paste it into chat or commit it):

```powershell
$env:DATABASE_URL = Read-Host "Production Neon connection string"
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -c "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('sessions','tryon_results','garments','fit_profiles') ORDER BY table_name;"
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -c "SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('sessions','tryon_results') ORDER BY table_name,ordinal_position;"
```

Previously inspected baseline: `sessions` and `tryon_results` exist; `garments` and `fit_profiles` do not. Confirm live state. Stop if it differs.

## Apply (only after explicit authorization)

```powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f backend/migrations/0002_job_oriented_contract.sql
```

Migration is transactional. If it fails before COMMIT, PostgreSQL rolls back the transaction. Inspect before retrying; do not blindly rerun.

## Seed (only after migration succeeds)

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

Do not apply migration, seed, or merge before explicit authorization.
