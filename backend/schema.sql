CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    person_image_id VARCHAR(255) NOT NULL,
    status VARCHAR(50) DEFAULT 'preparing',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tryon_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES sessions(id),
    garment_id VARCHAR(255) NOT NULL,
    result_url TEXT,
    fit_score NUMERIC(5,2),
    status VARCHAR(50) DEFAULT 'processing',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tryon_results_session_created
    ON tryon_results (session_id, created_at DESC, id DESC);

ALTER TABLE tryon_results ADD COLUMN IF NOT EXISTS clothsy_tryon_id VARCHAR(255);

CREATE TABLE IF NOT EXISTS wardrobe (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    result_url TEXT NOT NULL,
    fit_score NUMERIC(5,2) NOT NULL CHECK (fit_score >= 0 AND fit_score <= 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wardrobe_user_created
    ON wardrobe (user_id, created_at DESC, id DESC);
