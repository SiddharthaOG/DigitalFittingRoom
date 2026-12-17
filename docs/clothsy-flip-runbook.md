# Clothsy real-mode flip runbook

**Current status: NOT READY TO FLIP.** Keep `USE_MOCK_CLOTHSY=true` on both Render services. The provider key and exact sandbox contract have not been received or verified. B2 client code is not production-approved until that contract is tested.

## 1. Pre-flip checks

Do not change the production environment until all checks pass:

- [ ] B1 job contract and migration are deployed to production.
- [ ] B2 client and additive migration 0003 are reviewed, merged to `main`, and deployed; confirm connect/read/write/pool timeouts, bounded retries/elapsed cap, Retry-After handling, stable idempotency keys, recoverable submission state, and 24-hour image reference expiry.
- [ ] Verify the provider's exact API origin, auth header, image upload request/response, try-on request/response and terminal status/result URL using the Clothsy sandbox documentation/account.
- [ ] Configure a sandbox-only verification test gated by `CLOTHSY_SANDBOX_TESTS=1` and `CLOTHSY_API_KEY`. It must perform exactly one `POST /images`, one idempotent `POST /tryons`, and poll that returned ID. Never run it against production user images.
- [ ] Verify the test output redacts the key, Authorization header and image body.
- [ ] Verify Neon production has both B1 migration 0002 and B2 migration 0003, including provider image cache, per-session/garment upload timestamps and expiries, provider status, and recoverable submission-state fields.
- [ ] Confirm both seeded garments have verified, unexpired `provider_image_id`, upload timestamp, SHA-256 hash, and expiry recorded in Neon (Section 2). `NULL` provider IDs are not eligible for real mode.
- [ ] Confirm the production service still has the five-origin CORS allow-list and has both `CLOTHSY_API_KEY` and the verified `CLOTHSY_BASE_URL` configured server-side before switching mode.

Suggested gated invocation once B2 provides the sandbox test:

```powershell
$env:CLOTHSY_SANDBOX_TESTS = "1"
$env:CLOTHSY_API_KEY = "<sandbox-key>"
python -m pytest -m clothsy_sandbox -q
Remove-Item Env:CLOTHSY_API_KEY
Remove-Item Env:CLOTHSY_SANDBOX_TESTS
```

Do not create a substitute test that reports success without reaching Clothsy. If the sandbox contract cannot be verified, do not flip.

## 2. Seeded garment image provisioning

The two seeded demo garments intentionally have NULL provider_image_id values:

- garment-001 — The Everyday Tee
- garment-002 — The Oversized Tee

B2 real mode rejects a try-on unless the selected active catalogue row has a provider image ID, upload timestamp, and expiry more than five minutes in the future. It never substitutes garment_id for the provider image ID or sends a client-supplied title to Clothsy.

### 2.1 Upload through Clothsy

Proceed only after the exact sandbox origin, authentication header, request body, and response schema are verified with Clothsy. The example below reflects the adapter's current assumed shape; it is not proof of the live provider contract. Use an approved catalogue asset, never a user image.

```powershell
# Keep the key in the shell environment. Do not paste it into source or logs.
$clothsyBaseUrl = "<verified Clothsy API origin>"
$imagePath = "C:\path\to\approved-catalogue-garment.webp"
$imageBytes = [System.IO.File]::ReadAllBytes($imagePath)
$imageBase64 = [Convert]::ToBase64String($imageBytes)
$imageHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $imagePath).Hash.ToLowerInvariant()
$headers = @{ Authorization = "Bearer $env:CLOTHSY_API_KEY" }
$body = @{ image = $imageBase64; kind = "garment" } | ConvertTo-Json -Compress

# Verify this route/body against Clothsy sandbox documentation before executing.
$response = Invoke-RestMethod -Method Post -Uri "$clothsyBaseUrl/images" `
    -Headers $headers -ContentType "application/json" -Body $body

# Confirm the actual response field name from the verified sandbox contract.
$providerImageId = $response.data.image_id
if (-not $providerImageId) { throw "No provider image ID returned; do not update the catalogue." }
$uploadedAtUtc = [DateTime]::UtcNow
$expiresAtUtc = $uploadedAtUtc.AddHours(24)
[pscustomobject]@{
    ProviderImageId = $providerImageId
    ImageHash = $imageHash
    UploadedAtUtc = $uploadedAtUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    ExpiresAtUtc = $expiresAtUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
}
```

The current adapter assumes POST /images accepts JSON with an image base64 field and kind=garment, and returns image_id directly or under data. The provider origin, auth scheme, request fields, upload limits, and response envelope must be checked against the actual Clothsy sandbox before executing this assumed contract.

### 2.2 Persist the provider reference in Neon

After a successful verified upload, update the matching catalogue row in the Neon SQL Editor. Substitute verified values; do not store the API key in SQL or the repository.

```sql
UPDATE public.garments
SET provider_image_id = '<verified-provider-image-id>',
    provider_image_hash = '<lowercase-sha256-of-uploaded-file>',
    provider_image_uploaded_at = '<UTC-upload-timestamp>'::timestamptz,
    provider_image_expires_at = '<UTC-expiry-timestamp>'::timestamptz,
    updated_at = NOW()
WHERE garment_id = 'garment-001';
```

Repeat for garment-002 using its approved asset and its own provider image ID, hash, and timestamps. Verify both rows:

```sql
SELECT garment_id, title, provider_image_id,
       provider_image_uploaded_at, provider_image_expires_at,
       provider_image_expires_at > NOW() + INTERVAL '5 minutes' AS usable_now
FROM public.garments
WHERE garment_id IN ('garment-001', 'garment-002')
ORDER BY garment_id;
```

A garment is eligible only when the ID is present and both timestamps are populated with expiry beyond the five-minute safety margin. Refresh references before expiry by repeating the verified upload and updating the row. Person-image IDs are cached by SHA-256 in provider_image_cache and reused only while their 24-hour expiry is valid; raw image bytes are not stored in that cache.

## 3. Flip production only

In Render Dashboard, open **digital-fitting-room-api** (the service tracking `main`):

1. Set `CLOTHSY_API_KEY` to the verified production/sandbox-approved key.
2. Set `USE_MOCK_CLOTHSY=false`.
3. Save and wait for the resulting deploy to become live.
4. Do not change `digital-fitting-room-backend` (develop/staging) as part of the production flip.

Never paste the key into Git, this runbook, logs, PR comments, frontend variables or chat messages.

## 4. Smoke test

Use a dedicated test image and catalogue garment approved for sandbox testing:

1. `POST /sessions` with `consent: true`.
2. `GET /garments`; select an active garment with a verified Clothsy provider image ID.
3. `POST /tryons` with a fresh idempotency key and `consent: true`.
4. Poll `GET /tryons/{tryon_id}` until a terminal state.
5. Confirm provider ID was persisted, result URL is the provider result, timing values are measured, and errors are surfaced rather than replaced with mock output.
6. Recheck `/health`, `/ready` and production CORS preflight.

Never log request bodies, base64 images, API keys or Authorization headers.

## 5. Rollback

If any smoke test fails:

1. In **digital-fitting-room-api**, set `USE_MOCK_CLOTHSY=true`.
2. Keep the key server-side; do not copy it elsewhere.
3. Save and wait for Render's deploy to finish.
4. Verify `/health`, `/ready`, CORS and one mock-only test flow.
5. Record the failure without including secrets or image data.

Do not modify the develop service during production rollback.

## 6. Flip authorization checklist

The flip is authorized only after B1 migration 0002 and B2 migration 0003 are deployed, the exact provider origin/auth/payload contract is verified, B2 sandbox tests pass, the exact key and verified base URL are installed server-side, every enabled catalogue garment has a valid provider image ID with unexpired metadata, and a reviewed release PR with green CI is merged to `main`. The mere arrival of a key is not sufficient.
