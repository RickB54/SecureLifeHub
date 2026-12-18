-- Additive, re-runnable migration for Home Automation (devices, scenes, maintenance reminders).
-- Run once in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.home_automation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('device', 'scene', 'maintenance')),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_home_automation_items_user_kind
  ON public.home_automation_items (user_id, kind);

ALTER TABLE public.home_automation_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own home automation items" ON public.home_automation_items;
CREATE POLICY "Users can view own home automation items"
  ON public.home_automation_items FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own home automation items" ON public.home_automation_items;
CREATE POLICY "Users can insert own home automation items"
  ON public.home_automation_items FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own home automation items" ON public.home_automation_items;
CREATE POLICY "Users can update own home automation items"
  ON public.home_automation_items FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own home automation items" ON public.home_automation_items;
CREATE POLICY "Users can delete own home automation items"
  ON public.home_automation_items FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
