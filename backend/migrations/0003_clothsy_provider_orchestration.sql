-- B2: durable provider image metadata and recoverable try-on submission state.
BEGIN;

ALTER TABLE sessions
    ADD COLUMN IF NOT EXISTS person_image_hash VARCHAR(64),
    ADD COLUMN IF NOT EXISTS person_image_uploaded_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS person_image_expires_at TIMESTAMPTZ;

ALTER TABLE garments
    ADD COLUMN IF NOT EXISTS provider_image_hash VARCHAR(64),
    ADD COLUMN IF NOT EXISTS provider_image_uploaded_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS provider_image_expires_at TIMESTAMPTZ;

-- Clothsy image IDs may be up to 600 characters; keep opaque provider IDs intact.
ALTER TABLE sessions ALTER COLUMN person_image_id TYPE TEXT;
ALTER TABLE garments ALTER COLUMN provider_image_id TYPE TEXT;
ALTER TABLE tryon_results ALTER COLUMN provider_tryon_id TYPE TEXT;

CREATE TABLE IF NOT EXISTS provider_image_cache (
    image_kind VARCHAR(16) NOT NULL CHECK (image_kind IN ('person', 'garment')),
    image_hash VARCHAR(64) NOT NULL,
    provider_image_id TEXT NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (image_kind, image_hash),
    CONSTRAINT provider_image_cache_expiry_check CHECK (expires_at > uploaded_at)
);

CREATE INDEX IF NOT EXISTS idx_provider_image_cache_expiry
    ON provider_image_cache (expires_at);

ALTER TABLE tryon_results
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS provider_status VARCHAR(32) NOT NULL DEFAULT 'queued',
    ADD COLUMN IF NOT EXISTS provider_submission_state VARCHAR(20) NOT NULL DEFAULT 'submitted',
    ADD COLUMN IF NOT EXISTS provider_submission_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS provider_submitted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_error_code VARCHAR(64);

UPDATE tryon_results
SET provider_status = CASE status
    WHEN 'queued' THEN 'queued'
    WHEN 'processing' THEN 'processing'
    WHEN 'done' THEN 'completed'
    WHEN 'failed' THEN 'failed'
    WHEN 'expired' THEN 'timed_out'
    ELSE 'queued'
END,
provider_submission_state = CASE
    WHEN provider_tryon_id IS NOT NULL THEN 'submitted'
    ELSE 'unknown'
END,
provider_submitted_at = CASE
    WHEN provider_tryon_id IS NOT NULL THEN COALESCE(completed_at, created_at)
    ELSE NULL
END;

ALTER TABLE tryon_results
    ADD CONSTRAINT tryon_results_provider_status_check
        CHECK (provider_status IN ('queued', 'processing', 'completed', 'failed', 'timed_out')),
    ADD CONSTRAINT tryon_results_provider_submission_state_check
        CHECK (provider_submission_state IN ('pending', 'submitting', 'submitted', 'unknown', 'failed')),
    ADD CONSTRAINT tryon_results_provider_attempts_nonnegative_check
        CHECK (provider_submission_attempts >= 0);

CREATE INDEX IF NOT EXISTS idx_tryon_results_provider_submission
    ON tryon_results (provider_submission_state, updated_at);

COMMIT;
