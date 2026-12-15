-- Canonical schema for new databases. Existing deployments use ordered files in migrations/.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    person_image_id VARCHAR(255) NOT NULL,
    consent BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(50) NOT NULL DEFAULT 'preparing',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);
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
    title VARCHAR(255) NOT NULL CHECK (length(trim(title)) > 0),
    image_url TEXT,
    provider_image_id VARCHAR(255),
    style_tag TEXT,
    size_chart JSONB NOT NULL DEFAULT '{}'::jsonb,
    sizes TEXT[] NOT NULL DEFAULT '{}',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tryon_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    garment_id VARCHAR(255) NOT NULL REFERENCES garments(garment_id),
    garment_title VARCHAR(255) NOT NULL,
    provider_tryon_id VARCHAR(255),
    idempotency_key VARCHAR(255) NOT NULL UNIQUE,
    request_fingerprint VARCHAR(64) NOT NULL,
    fit_profile_id UUID REFERENCES fit_profiles(id),
    fit_payload JSONB NOT NULL DEFAULT
        '{"status":"insufficient_data","overall_score":null,"confidence":"insufficient_data","recommended_size":null,"reason":"No verified measurements supplied.","zones":[]}'::jsonb,
    result_url TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'processing', 'done', 'failed', 'expired')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    upload_ms INTEGER,
    tryon_ms INTEGER,
    poll_total_ms INTEGER,
    end_to_end_ms INTEGER,
    CONSTRAINT tryon_results_timings_nonnegative_check CHECK (
        (upload_ms IS NULL OR upload_ms >= 0)
        AND (tryon_ms IS NULL OR tryon_ms >= 0)
        AND (poll_total_ms IS NULL OR poll_total_ms >= 0)
        AND (end_to_end_ms IS NULL OR end_to_end_ms >= 0)
    )
);
CREATE INDEX IF NOT EXISTS idx_tryon_results_session_created
    ON tryon_results (session_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_tryon_results_provider_tryon_id
    ON tryon_results (provider_tryon_id) WHERE provider_tryon_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tryon_results_status_created
    ON tryon_results (status, created_at);
