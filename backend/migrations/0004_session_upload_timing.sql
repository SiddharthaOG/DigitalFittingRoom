-- Persist person-image upload duration on the session record.
-- B1/B2 already records upload_ms on tryon_results; this adds the matching
-- session-level field consumed by POST /tryons.
BEGIN;

ALTER TABLE sessions
    ADD COLUMN IF NOT EXISTS upload_ms INTEGER;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'sessions_upload_ms_nonnegative_check'
          AND conrelid = 'sessions'::regclass
    ) THEN
        ALTER TABLE sessions
            ADD CONSTRAINT sessions_upload_ms_nonnegative_check
            CHECK (upload_ms IS NULL OR upload_ms >= 0);
    END IF;
END
$$;

COMMIT;
