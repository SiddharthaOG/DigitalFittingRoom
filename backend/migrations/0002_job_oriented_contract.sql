-- B1: job-oriented contract. Apply once after the Phase 2 mock schema.
BEGIN;

ALTER TABLE sessions
    ADD COLUMN IF NOT EXISTS consent BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

UPDATE sessions
SET expires_at = COALESCE(expires_at, created_at + INTERVAL '24 hours');

ALTER TABLE sessions
    ALTER COLUMN expires_at SET NOT NULL,
    ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '24 hours');

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS fit_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_key VARCHAR(255) NOT NULL UNIQUE,
    measurements JSONB NOT NULL,
    source VARCHAR(40) NOT NULL DEFAULT 'user_supplied',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS garments (
    garment_id VARCHAR(255) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    image_url TEXT,
    provider_image_id VARCHAR(255),
    style_tag TEXT,
    size_chart JSONB NOT NULL DEFAULT '{}'::jsonb,
    sizes TEXT[] NOT NULL DEFAULT '{}',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT garments_title_nonempty CHECK (length(trim(title)) > 0)
);

ALTER TABLE garments ADD COLUMN IF NOT EXISTS style_tag TEXT;

ALTER TABLE tryon_results
    ADD COLUMN IF NOT EXISTS garment_title VARCHAR(255),
    ADD COLUMN IF NOT EXISTS provider_tryon_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(255),
    ADD COLUMN IF NOT EXISTS request_fingerprint VARCHAR(64),
    ADD COLUMN IF NOT EXISTS fit_profile_id UUID REFERENCES fit_profiles(id),
    ADD COLUMN IF NOT EXISTS fit_payload JSONB,
    ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS upload_ms INTEGER,
    ADD COLUMN IF NOT EXISTS tryon_ms INTEGER,
    ADD COLUMN IF NOT EXISTS poll_total_ms INTEGER,
    ADD COLUMN IF NOT EXISTS end_to_end_ms INTEGER;

-- Preserve legacy rows without pretending they came from the provider.
UPDATE tryon_results SET garment_title = garment_id WHERE garment_title IS NULL;
UPDATE tryon_results
SET idempotency_key = 'legacy-' || id::text
WHERE idempotency_key IS NULL;
UPDATE tryon_results
SET request_fingerprint = 'legacy'
WHERE request_fingerprint IS NULL;
UPDATE tryon_results
SET fit_payload = '{"status":"insufficient_data","overall_score":null,"confidence":"insufficient_data","recommended_size":null,"reason":"Legacy job has no verified measurements.","zones":[]}'::jsonb
WHERE fit_payload IS NULL;

-- Historical garments are retained as inactive placeholders until catalogue data is loaded.
INSERT INTO garments (garment_id, title, active)
SELECT DISTINCT garment_id, garment_id, FALSE
FROM tryon_results
ON CONFLICT (garment_id) DO NOTHING;

ALTER TABLE tryon_results
    ALTER COLUMN session_id SET NOT NULL,
    ALTER COLUMN garment_title SET NOT NULL,
    ALTER COLUMN idempotency_key SET NOT NULL,
    ALTER COLUMN request_fingerprint SET NOT NULL,
    ALTER COLUMN fit_payload SET DEFAULT
        '{"status":"insufficient_data","overall_score":null,"confidence":"insufficient_data","recommended_size":null,"reason":"No verified measurements supplied.","zones":[]}'::jsonb,
    ALTER COLUMN fit_payload SET NOT NULL;

ALTER TABLE tryon_results
    ADD CONSTRAINT tryon_results_garment_id_fkey
    FOREIGN KEY (garment_id) REFERENCES garments(garment_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tryon_results_idempotency_key
    ON tryon_results (idempotency_key);
CREATE INDEX IF NOT EXISTS idx_tryon_results_provider_tryon_id
    ON tryon_results (provider_tryon_id)
    WHERE provider_tryon_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tryon_results_status_created
    ON tryon_results (status, created_at);

ALTER TABLE tryon_results
    ADD CONSTRAINT tryon_results_status_check
    CHECK (status IN ('queued', 'processing', 'done', 'failed', 'expired'));
ALTER TABLE tryon_results
    ADD CONSTRAINT tryon_results_timings_nonnegative_check
    CHECK (
        (upload_ms IS NULL OR upload_ms >= 0)
        AND (tryon_ms IS NULL OR tryon_ms >= 0)
        AND (poll_total_ms IS NULL OR poll_total_ms >= 0)
        AND (end_to_end_ms IS NULL OR end_to_end_ms >= 0)
    );

COMMIT;
