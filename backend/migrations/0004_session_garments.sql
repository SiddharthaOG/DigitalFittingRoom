-- B3: session-scoped custom garment uploads (isolated from the public catalogue).
BEGIN;

CREATE TABLE IF NOT EXISTS session_garments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL,
    brand VARCHAR(120),
    category VARCHAR(80),
    style_tag VARCHAR(120),
    sizes TEXT[] NOT NULL,
    size_chart JSONB NOT NULL DEFAULT '{}'::jsonb,
    image_hash VARCHAR(64) NOT NULL,
    provider_image_id TEXT NOT NULL,
    provider_image_uploaded_at TIMESTAMPTZ NOT NULL,
    provider_image_expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT session_garments_title_nonempty CHECK (length(trim(title)) > 0),
    CONSTRAINT session_garments_sizes_nonempty CHECK (cardinality(sizes) > 0),
    CONSTRAINT session_garments_expiry_check CHECK (provider_image_expires_at > provider_image_uploaded_at)
);

CREATE INDEX IF NOT EXISTS idx_session_garments_session_id
    ON session_garments (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_session_garments_expiry
    ON session_garments (provider_image_expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_session_garments_session_hash_title
    ON session_garments (session_id, image_hash, title);

-- Allow tryon_results to reference either a catalogue garment OR a session-scoped garment,
-- never both and never neither.
ALTER TABLE tryon_results
    ALTER COLUMN garment_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS session_garment_id UUID REFERENCES session_garments(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS selected_size VARCHAR(24);

ALTER TABLE tryon_results
    DROP CONSTRAINT IF EXISTS tryon_results_selected_size_check;

ALTER TABLE tryon_results
    ADD CONSTRAINT tryon_results_selected_size_check
    CHECK (
        selected_size IS NULL
        OR length(trim(selected_size)) BETWEEN 1 AND 24
    );

CREATE INDEX IF NOT EXISTS idx_tryon_results_session_garment_id
    ON tryon_results (session_garment_id)
    WHERE session_garment_id IS NOT NULL;

ALTER TABLE tryon_results
    DROP CONSTRAINT IF EXISTS tryon_results_single_garment_source_check;

ALTER TABLE tryon_results
    ADD CONSTRAINT tryon_results_single_garment_source_check
    CHECK (
        (garment_id IS NOT NULL AND session_garment_id IS NULL)
        OR (garment_id IS NULL AND session_garment_id IS NOT NULL)
    );

COMMIT;
