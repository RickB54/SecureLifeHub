-- Re-runnable, additive migration for Weekly Pill Box v2
-- Adds row_order, show_interaction_warnings, med_snapshot to pillbox_settings
-- and creates pillbox_layouts for named layout snapshots.

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS row_order TEXT NOT NULL DEFAULT 'morning_first'
    CHECK (row_order IN ('morning_first', 'night_first'));

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS show_interaction_warnings BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS med_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.pillbox_layouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0 AND char_length(name) <= 80),
  saved_date DATE NOT NULL DEFAULT CURRENT_DATE,
  include_afternoon BOOLEAN NOT NULL DEFAULT false,
  row_order TEXT NOT NULL DEFAULT 'morning_first' CHECK (row_order IN ('morning_first', 'night_first')),
  slots_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.pillbox_layouts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_pillbox_layouts_user_id ON public.pillbox_layouts(user_id);

DROP POLICY IF EXISTS "Users can view own pillbox layouts" ON public.pillbox_layouts;
CREATE POLICY "Users can view own pillbox layouts"
  ON public.pillbox_layouts
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own pillbox layouts" ON public.pillbox_layouts;
CREATE POLICY "Users can insert own pillbox layouts"
  ON public.pillbox_layouts
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own pillbox layouts" ON public.pillbox_layouts;
CREATE POLICY "Users can update own pillbox layouts"
  ON public.pillbox_layouts
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own pillbox layouts" ON public.pillbox_layouts;
CREATE POLICY "Users can delete own pillbox layouts"
  ON public.pillbox_layouts
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
