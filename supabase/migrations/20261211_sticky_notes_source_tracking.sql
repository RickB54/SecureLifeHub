-- ==============================================================================
-- Additive, Reversible Source-Tracking Columns for public.sticky_notes
-- Safe to re-run (IF NOT EXISTS). Does NOT modify any existing notes.
-- Existing notes keep source_app = NULL and display as "Unassigned".
--
-- BEFORE RUNNING THIS MIGRATION, back up your 3 sticky tables in Supabase:
--   Dashboard -> Table Editor -> sticky_notebooks -> Export -> Export to CSV
--   Dashboard -> Table Editor -> sticky_sections  -> Export -> Export to CSV
--   Dashboard -> Table Editor -> sticky_notes     -> Export -> Export to CSV
--
-- Verify note count BEFORE and AFTER running:
--   SELECT count(*) AS total_notes FROM public.sticky_notes;
--
-- Rollback (if ever needed):
--   ALTER TABLE public.sticky_notes
--     DROP COLUMN IF EXISTS source_app,
--     DROP COLUMN IF EXISTS source_screen,
--     DROP COLUMN IF EXISTS source_route,
--     DROP COLUMN IF EXISTS source_record_id;
-- ==============================================================================

ALTER TABLE public.sticky_notes
  ADD COLUMN IF NOT EXISTS source_app TEXT NULL,
  ADD COLUMN IF NOT EXISTS source_screen TEXT NULL,
  ADD COLUMN IF NOT EXISTS source_route TEXT NULL,
  ADD COLUMN IF NOT EXISTS source_record_id TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_sticky_notes_user_source_app
  ON public.sticky_notes (user_id, source_app);
