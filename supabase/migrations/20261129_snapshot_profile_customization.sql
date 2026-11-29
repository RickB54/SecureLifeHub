-- Re-runnable migration: add customizable Snapshot & Profile layout and custom sections to health_profile
-- No new tables; reuses existing health_profile row (one row per user, existing RLS applies).

ALTER TABLE public.health_profile
  ADD COLUMN IF NOT EXISTS snapshot_layout JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS custom_sections JSONB NOT NULL DEFAULT '[]'::jsonb;
