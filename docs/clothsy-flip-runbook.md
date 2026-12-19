# Clothsy real-mode flip runbook

**Current status: CONTRACT VERIFIED; RELEASE NOT READY TO FLIP.** Keep `USE_MOCK_CLOTHSY=true` on the production `digital-fitting-room-api` service. The published Clothsy API docs specify `https://api.clothsyai.fabricvton.com/api/v1`, Bearer authentication, multipart `POST /images` with one `file` field (JPEG/PNG, 4 MB max), JSON `POST /tryons` with `personImageId` / `garmentImageId` / `title` / `consent` plus an `Idempotency-Key`, then `GET /tryons/{id}` returning `status` and `resultUrl`. The published docs show a `clothsy_live_?` key example and do not document a separate sandbox hostname. Confirm the received key type before any real-provider call.

## Required release sequence

Complete these steps in order. Receipt of a key alone does not authorize a mode flip.

1. **Confirm key environment.** The published provider docs show the production API origin `https://api.clothsyai.fabricvton.com/api/v1` and Bearer auth; examples use `clothsy_live_?`. No separate sandbox origin or test-key prefix is described in the published API reference. Confirm whether the issued key is live or sandbox with Clothsy/account details. If it is live, use the published production URL; if a sandbox key was specifically issued, obtain its exact supported API origin from Clothsy instead of guessing. Keep the key in a secret store or secure shell environment; never commit, log, or print it.

2. **Apply migration 0003 to production Neon.** First confirm B2 PR is reviewed, merged to `main`, deployed, and the production schema backup/snapshot is current. Then apply the migration once, transactionally:

   ```powershell
   psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/0003_clothsy_provider_orchestration.sql
   ```

   Verify the new garment hash/upload/expiry columns, `provider_image_cache`, cache expiry index, and provider submission-state columns/indexes. Never apply this migration to production before explicit release approval.

3. **Run garment provisioning against production; dry-run first.** From the `backend` directory, with production `DATABASE_URL` and the verified sandbox key/base URL in the secure shell environment:

   ```powershell
   python scripts/provision_garment_images.py --dry-run
   python scripts/provision_garment_images.py
   ```

   The dry-run downloads and hashes the two approved catalogue assets, checks the provider-image cache, and performs no provider call or database write. Review its output before the second command. The real run uploads only when no valid cached reference exists; image uploads are not automatically retried.

4. **Verify provider image IDs and expiry for both garments.** Query the production catalogue and confirm `garment-001` and `garment-002` each have non-null `provider_image_id`, a 64-character SHA-256 `provider_image_hash`, `provider_image_uploaded_at`, and `provider_image_expires_at` more than five minutes in the future. Confirm matching `provider_image_cache` entries. Stop if either row is incomplete or expired.

5. **Run provider verification only against a confirmed test environment.** Run the sandbox script only if Clothsy has confirmed a sandbox key and sandbox origin. The fixture must be an approved synthetic adult JPEG/PNG, under 4 MB; the bundled 1x1 pixel fixture is only for MockTransport tests. From `backend`:

   ```powershell
   python scripts/verify_clothsy_sandbox.py --sandbox --fixture C:\path\to\approved-synthetic-adult.png
   ```

   This intentionally performs exactly one person POST /images, one POST /tryons, and polls the returned provider ID for up to 60 seconds. Confirm all request status codes, timings, terminal completed status, and a valid HTTPS result URL. Never run it without --sandbox; never use a real person's image without their explicit consent. Do not run this script against the production origin.

6. **If all previous checks pass, flip `USE_MOCK_CLOTHSY=false` on `digital-fitting-room-api` (main service only).** Confirm the service is the production main-tracking API, that the verified production key/base URL are configured server-side, and that the migration and both garment references are ready. Do not change preview/staging services as part of this step.

7. **Smoke-test one real try-on through the production frontend.** Use a consenting test participant and an approved test image. Confirm B1 `POST /sessions`, `POST /tryons`, and `GET /tryons/{tryon_id}` requests; capture status codes, provider timings, final result URL, and error/fit payload. Limit the release smoke test to one real job.

8. **Rollback immediately if the real smoke test fails: flip `USE_MOCK_CLOTHSY=true` and redeploy.** Verify `/health`, `/ready`, and a single mock flow after rollback. Preserve logs and the failing provider response (with credentials and personal image data redacted).

9. **Remove the legacy `CLOTHSY_MOCK` environment variable on the main service.** Do this only after the successful real-mode smoke test and rollback window. `USE_MOCK_CLOTHSY` is the canonical setting. Do not remove the variable before confirming the deployed application no longer depends on it.

10. **Update `docs/backend-architecture.md` to note real mode active.** Record deployment commit, activation date, verified Clothsy contract version, migration number, provider image provisioning, and smoke-test evidence. Do not mark real mode active before successful production verification.

## Safety and idempotency notes

- `backend/scripts/provision_garment_images.py --dry-run` is safe for checking image hashes/cache state; it does not call Clothsy or write to Neon.
- `backend/scripts/verify_clothsy_sandbox.py` requires `--sandbox`; its normal execution is a real external sandbox test. Its tests use `httpx.MockTransport` and never contact Clothsy.
- Never use `garment_id` as a provider image ID or a client-supplied title as the authoritative garment title.
- The seeded garment rows intentionally start with `provider_image_id = NULL`. A real-mode try-on must not proceed until both approved catalogue rows have verified, unexpired provider references.
- Keep user images out of catalogue provisioning and sandbox fixtures. Never log API keys, Authorization headers, or image bodies.
- Migration 0003 must be exercised on a fresh isolated Neon clone of production before it is applied to the production branch. Record the schema and seeded-row checks in the release report.
