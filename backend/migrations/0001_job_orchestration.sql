CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    person_image_id VARCHAR(255) NOT NULL,
    person_image_hash CHAR(64),
    upload_ms INTEGER,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    consent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS person_image_hash CHAR(64);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS upload_ms INTEGER;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
UPDATE sessions SET expires_at = created_at + INTERVAL '24 hours' WHERE expires_at IS NULL;
UPDATE sessions SET consent_at = created_at WHERE consent_at IS NULL;
ALTER TABLE sessions ALTER COLUMN expires_at SET NOT NULL;

CREATE TABLE IF NOT EXISTS provider_images (
    id BIGSERIAL PRIMARY KEY,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('person', 'garment')),
    image_hash CHAR(64) NOT NULL,
    provider_image_id VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (kind, image_hash)
);
CREATE INDEX IF NOT EXISTS idx_provider_images_expiry ON provider_images (expires_at);

CREATE TABLE IF NOT EXISTS fit_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    body_measurements_cm JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fit_profiles_session ON fit_profiles (session_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS garments (
    id VARCHAR(255) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    image_url TEXT NOT NULL,
    category VARCHAR(80),
    size_chart JSONB NOT NULL DEFAULT '{}'::jsonb,
    available_sizes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    clothsy_image_id VARCHAR(255),
    provider_image_expires_at TIMESTAMPTZ,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_garments_active_title ON garments (active, title);

CREATE TABLE IF NOT EXISTS tryon_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    garment_id VARCHAR(255) NOT NULL,
    garment_title VARCHAR(255) NOT NULL DEFAULT '',
    provider_tryon_id VARCHAR(255),
    idempotency_key VARCHAR(255) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'queued',
    provider_status VARCHAR(40),
    result_url TEXT,
    fit_payload JSONB NOT NULL DEFAULT '{"status":"insufficient_data","overall_score":null,"confidence":null,"recommended_size":null,"reason":"Measurements are unavailable.","zones":{}}'::jsonb,
    selected_size VARCHAR(32),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
    completed_at TIMESTAMPTZ,
    upload_ms INTEGER,
    tryon_ms INTEGER,
    poll_total_ms INTEGER NOT NULL DEFAULT 0,
    end_to_end_ms INTEGER,
    mocked BOOLEAN NOT NULL DEFAULT FALSE,
    correlation_id VARCHAR(64),
    last_error_code VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tryon_idempotency UNIQUE (idempotency_key),
    CONSTRAINT ck_tryon_status CHECK (status IN ('queued', 'processing', 'completed', 'failed', 'timed_out'))
);

-- Upgrade compatibility for the earlier phase-2 schema.
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS garment_title VARCHAR(255) NOT NULL DEFAULT '';
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS provider_tryon_id VARCHAR(255);
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(255);
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS provider_status VARCHAR(40);
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS fit_payload JSONB NOT NULL DEFAULT '{"status":"insufficient_data","overall_score":null,"confidence":null,"recommended_size":null,"reason":"Measurements are unavailable.","zones":{}}'::jsonb;
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS selected_size VARCHAR(32);
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS upload_ms INTEGER;
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS tryon_ms INTEGER;
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS poll_total_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS end_to_end_ms INTEGER;
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS mocked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS correlation_id VARCHAR(64);
ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS last_error_code VARCHAR(64);
UPDATE tryon_results SET expires_at = created_at + INTERVAL '24 hours' WHERE expires_at IS NULL;
UPDATE tryon_results SET status = 'completed' WHERE status = 'done';
UPDATE tryon_results SET status = 'queued' WHERE status NOT IN ('queued', 'processing', 'completed', 'failed', 'timed_out');
UPDATE tryon_results SET idempotency_key = 'legacy-' || id::text WHERE idempotency_key IS NULL;
ALTER TABLE tryon_results ALTER COLUMN expires_at SET NOT NULL;
ALTER TABLE tryon_results ALTER COLUMN idempotency_key SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tryon_provider_id
    ON tryon_results (provider_tryon_id) WHERE provider_tryon_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tryon_idempotency_key
    ON tryon_results (idempotency_key);
CREATE INDEX IF NOT EXISTS idx_tryon_session_created
    ON tryon_results (session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tryon_expiry ON tryon_results (expires_at);
CREATE INDEX IF NOT EXISTS idx_tryon_status_updated ON tryon_results (status, updated_at);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_tryon_status_legacy') THEN
        ALTER TABLE tryon_results
            ADD CONSTRAINT ck_tryon_status_legacy
            CHECK (status IN ('queued', 'processing', 'completed', 'failed', 'timed_out'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tryon_garment') THEN
        ALTER TABLE tryon_results
            ADD CONSTRAINT fk_tryon_garment FOREIGN KEY (garment_id)
            REFERENCES garments(id) NOT VALID;
    END IF;
END $$;
