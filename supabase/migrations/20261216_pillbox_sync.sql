-- Re-runnable, additive migration for Weekly Pill Box cross-device sync
-- Adds optional view-preference sync columns to pillbox_settings,
-- updated_at to pillbox_layouts, weekly_taken_map to pillbox_other_people,
-- and (user_id, updated_at) indexes for low-egress incremental fetches.
-- All tables already have RLS restricted to auth.uid() = user_id.

-- 1) Optional view-preference sync columns on pillbox_settings
ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS sync_view_prefs BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS last_subview TEXT
    CHECK (last_subview IS NULL OR last_subview IN ('organizer', 'grid'));

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS recent_med_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2) updated_at on pillbox_layouts for last-write-wins & incremental sync
ALTER TABLE public.pillbox_layouts
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- 3) Cross-device weekly check-off map for isolated Another Person boxes
ALTER TABLE public.pillbox_other_people
  ADD COLUMN IF NOT EXISTS weekly_taken_map JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 4) Incremental sync indexes (updated_at > last_synced)
CREATE INDEX IF NOT EXISTS idx_pillbox_slots_user_updated
  ON public.pillbox_slots(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_pillbox_layouts_user_updated
  ON public.pillbox_layouts(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_pillbox_other_people_user_updated
  ON public.pillbox_other_people(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_pillbox_other_pills_user_updated
  ON public.pillbox_other_pills(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_pillbox_other_slots_user_updated
  ON public.pillbox_other_slots(user_id, updated_at);

NOTIFY pgrst, 'reload schema';
