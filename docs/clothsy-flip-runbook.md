# Clothsy real-mode flip runbook

**Current status: NOT READY TO FLIP.** Keep `USE_MOCK_CLOTHSY=true` on both Render services. The provider key has not been received or verified, and the current adapter is not production-ready.

## 1. Pre-flip checks

Do not change the production environment until all checks pass:

- [ ] B1 job contract and migration are deployed to production.
- [ ] B2 client is merged to `main`, including connect/read/write/pool timeouts, bounded retries, Retry-After handling, idempotency-safe POST behavior and 24-hour image reuse.
- [ ] Verify the provider's exact API origin, auth header, image upload request/response, try-on request/response and terminal status/result URL using the Clothsy sandbox documentation/account.
- [ ] Configure a sandbox-only verification test gated by `CLOTHSY_SANDBOX_TESTS=1` and `CLOTHSY_API_KEY`. It must perform exactly one `POST /images`, one idempotent `POST /tryons`, and poll that returned ID. Never run it against production user images.
- [ ] Verify the test output redacts the key, Authorization header and image body.
- [ ] Verify the Neon production migration has been applied and the new schema is present.
- [ ] Confirm the production service still has the five-origin CORS allow-list.

Suggested gated invocation once B2 provides the sandbox test:

```powershell
$env:CLOTHSY_SANDBOX_TESTS = "1"
$env:CLOTHSY_API_KEY = "<sandbox-key>"
python -m pytest -m clothsy_sandbox -q
Remove-Item Env:CLOTHSY_API_KEY
Remove-Item Env:CLOTHSY_SANDBOX_TESTS
```

Do not create a substitute test that reports success without reaching Clothsy. If the sandbox contract cannot be verified, do not flip.

## 2. Flip production only

In Render Dashboard, open **digital-fitting-room-api** (the service tracking `main`):

1. Set `CLOTHSY_API_KEY` to the verified production/sandbox-approved key.
2. Set `USE_MOCK_CLOTHSY=false`.
3. Save and wait for the resulting deploy to become live.
4. Do not change `digital-fitting-room-backend` (develop/staging) as part of the production flip.

Never paste the key into Git, this runbook, logs, PR comments, frontend variables or chat messages.

## 3. Smoke test

Use a dedicated test image and catalogue garment approved for sandbox testing:

1. `POST /sessions` with `consent: true`.
2. `GET /garments`; select an active garment with a verified Clothsy provider image ID.
3. `POST /tryons` with a fresh idempotency key and `consent: true`.
4. Poll `GET /tryons/{tryon_id}` until a terminal state.
5. Confirm provider ID was persisted, result URL is the provider result, timing values are measured, and errors are surfaced rather than replaced with mock output.
6. Recheck `/health`, `/ready` and production CORS preflight.

Never log request bodies, base64 images, API keys or Authorization headers.

## 4. Rollback

If any smoke test fails:

1. In **digital-fitting-room-api**, set `USE_MOCK_CLOTHSY=true`.
2. Keep the key server-side; do not copy it elsewhere.
3. Save and wait for Render's deploy to finish.
4. Verify `/health`, `/ready`, CORS and one mock-only test flow.
5. Record the failure without including secrets or image data.

Do not modify the develop service during production rollback.

## 5. Flip authorization checklist

The flip is authorized only after the B1 migration is deployed, B2 sandbox contract tests pass, the exact key is installed server-side, and a reviewed release PR with green CI is merged to `main`. The mere arrival of a key is not sufficient.
