# Clothsy real-mode release runbook

**Current status: PROVIDER CONTRACT VERIFIED; PRODUCTION RELEASE STILL IN MOCK MODE.** The configured local key has a production/live prefix. The published API documentation specifies only the production API origin and does not document a separate sandbox hostname or sandbox-key format. Do not run the sandbox verification script with this production key.

## Verified provider contract

- API origin: `https://api.clothsyai.fabricvton.com/api/v1`
- Authentication: `Authorization: Bearer <key>`; the key is server-side only and must never enter the browser, mobile bundle, logs, or repository.
- Upload: `POST /images`, multipart field `file`, JPEG or PNG up to 4 MB. The response contains `id` and authoritative `expiresAt`; uploaded IDs work for 24 hours and may be up to 600 characters.
- Try-on: `POST /tryons`, JSON fields `personImageId`, `garmentImageId`, optional `title` (max 120 chars), and required `consent: true`; include an `Idempotency-Key` of 8–128 allowed characters. Reuse the exact same key when retrying the same request.
- Poll: `GET /tryons/{id}`; terminal statuses are `success` and `failed`, with `resultUrl` on success.
- Billing: image uploads are free; a completed try-on costs one credit and failed try-ons are refunded automatically.
- Official references: [API overview](https://clothsyai.fabricvton.com/docs/api/), [upload endpoint](https://clothsyai.fabricvton.com/docs/api/endpoints/upload-image), [create try-on](https://clothsyai.fabricvton.com/docs/api/endpoints/create-try-on), [get try-on](https://clothsyai.fabricvton.com/docs/api/endpoints/get-try-on).

## Required release sequence

Keep `USE_MOCK_CLOTHSY=true` until every gate below is complete. The live key alone does not authorize the mode flip.

1. **Merge and deploy backend B2.** Confirm PR #23 has a clean merge base, all required CI and code-quality checks pass, and merge with a merge commit (not squash). Keep `feat/backend-b2-real-clothsy` after merge. Let the production Render service `digital-fitting-room-api` deploy from `main`; do not touch preview/develop services. Confirm `/health` and `/ready` while mock mode is still enabled.

2. **Back up and test migration 0003 on an isolated production clone.** Create a named snapshot branch from Neon production. Prepare an isolated clone from the current production branch, apply `backend/migrations/0003_clothsy_provider_orchestration.sql` there, and verify all new columns, widened provider-ID text columns, `provider_image_cache`, its expiry index, submission-state constraints/indexes, and existing B1 rows. Do not proceed if the test migration or data checks fail.

3. **Apply migration 0003 to production.** Only after the isolated clone passes, apply the same migration transactionally to the production branch. Verify the production schema and confirm legacy rows were preserved. Keep the backup branch until the release and rollback window are complete.

4. **Dry-run garment provisioning.** From the deployed B2 backend environment, run `python scripts/provision_garment_images.py --dry-run` with production `DATABASE_URL`. This must perform no Clothsy request and no database write. It downloads and validates only the two approved catalogue assets, normalizes supported WebP assets to PNG, hashes the exact bytes to be uploaded, and checks cache state. Review both `garment-001` and `garment-002` before the real run.

5. **Provision the two catalogue images.** Run `python scripts/provision_garment_images.py` using the production key and production API origin. This operation uploads only the two approved catalogue garment images; it does not create a try-on or consume a try-on credit. Persist the provider's exact `expiresAt` response. Verify both garment rows have non-null provider IDs, 64-character hashes, upload timestamps, and unexpired provider expiry timestamps, plus matching cache entries. Stop if either row is incomplete or has less than five minutes of validity.

6. **Configure production Render while still in mock mode.** On the production `digital-fitting-room-api` service only, set `CLOTHSY_BASE_URL=https://api.clothsyai.fabricvton.com/api/v1`, the verified production `CLOTHSY_API_KEY` as a secret, and optionally `PROVIDER_MAX_SUBMISSION_ATTEMPTS=3` (default `3`, capping durable `POST /tryons` submission attempts per idempotency key). Confirm `USE_MOCK_CLOTHSY=true`, deploy, and verify `/health` and `/ready` again. Do not set `VITE_CONCIERGE_LIVE`, enable Groq, or change any frontend feature flags.

7. **Flip the production service to real mode.** After steps 1–6 pass, set `USE_MOCK_CLOTHSY=false` on the production main-tracking Render service only and deploy. Verify health and readiness before sending a try-on request. Do not modify develop, preview, or Kimi's isolated worktrees.

8. **Run exactly one B1 production smoke test.** Use the B1 production UI and one approved test image of an adult who has explicitly consented to Clothsy processing. Confirm the `POST /sessions`, `POST /tryons`, and `GET /tryons/{tryon_id}` flow; capture HTTP statuses, provider timings, terminal success, HTTPS `resultUrl`, fit/timing payload, browser rendering, and absence of console errors. Do not use the bundled placeholder or tiny test fixture as a person photo. Do not create additional live jobs during the smoke.

9. **Rollback immediately if the live smoke fails.** Set `USE_MOCK_CLOTHSY=true` on the production service and redeploy. Verify `/health`, `/ready`, and one mock flow. Preserve redacted diagnostics; never retain Authorization headers, API keys, or personal image data in logs.

10. **Post-success cleanup only.** After a successful live smoke and rollback window, remove the legacy `CLOTHSY_MOCK` variable from the production service if the deployed code no longer reads it. Update the backend architecture and release notes with the deployed commit, activation date, migration number, provider image provisioning, and smoke-test evidence. Do not describe real mode as active before the successful production smoke.

## Submission-unknown recovery and diagnostics

- `submission_unknown` (`provider_submission_state='unknown'`, `provider_job_confirmed=false`) means Clothsy may have accepted `POST /tryons`, so the backend refuses to report a false `failed` status. Error codes include:
  - `PROVIDER_OUTCOME_UNKNOWN` — timeout or transient network/5xx error during submission.
  - `PROVIDER_BAD_RESPONSE` — malformed JSON, HTML error page, or missing `tryon_id` on submission response.
  - `PROVIDER_PERSISTENCE_FAILED` — Clothsy returned a job ID (or unknown outcome occurred), but saving state to PostgreSQL failed.
  - `PROVIDER_SUBMISSION_ATTEMPTS_EXHAUSTED` — durable attempts reached `PROVIDER_MAX_SUBMISSION_ATTEMPTS` without confirmation.
- **Never create a new try-on with a fresh `Idempotency-Key` for an unconfirmed attempt.** Doing so risks duplicate job creation and double billing.
- **Recovery sequence:**
  1. Call `GET /tryons/{tryon_id}` (**Check status** in the UI) first. Polling skips Clothsy while `provider_submission_state='unknown'` and no `provider_tryon_id` exists, and resumes normally once a provider job ID is persisted.
  2. If still `submission_unknown` and attempts remain below `PROVIDER_MAX_SUBMISSION_ATTEMPTS`, replay `POST /tryons` with the **exact same `session_id` and `Idempotency-Key`** (**Retry same key** in the UI). Clothsy guarantees same-key replay returns the original job.
  3. On `PROVIDER_PERSISTENCE_FAILED` or `PROVIDER_SUBMISSION_ATTEMPTS_EXHAUSTED`, reconcile in the Clothsy dashboard using redacted backend log fields before issuing any new key.
- **Safe structured log fields:** `ClothsyClient` and routes emit redacted diagnostics (`provider_operation`, `provider_status_code`, `provider_code`, `provider_message`, `provider_request_id`, `retry_after_seconds`, `retry_after_raw`, `provider_attempt`, `correlation_id`, `provider_content_type`, `provider_response_kind`, `idempotency_key_supplied`, `tryon_id`). Authorization headers, API keys, bearer tokens, emails, base64 image URIs, long opaque tokens, and raw upstream HTML bodies are scrubbed before logging.

## Safety gates

- There is no documented sandbox host in the published API reference. Do not guess one and do not run `backend/scripts/verify_clothsy_sandbox.py` with this live key. If Clothsy later supplies a distinct sandbox key and exact sandbox origin, verify that separate environment before use.
- The provisioning dry-run makes no provider calls and no database writes. The real provisioning run uploads only the two approved catalogue images; image upload is documented as free.
- Provider image IDs are opaque and may be up to 600 characters. Store them without truncation. Trust the provider's `expiresAt`; do not manufacture an expiry time from a local 24-hour assumption.
- Never upload a shopper/person image before consent. The real smoke must use an adult participant who has agreed to the photo being used for virtual try-on.
- The single completed real try-on consumes one credit. Clothsy documents that failed try-ons are refunded automatically.
- Do not remove the production migration snapshot or change legacy environment flags until the release and rollback window is complete.
