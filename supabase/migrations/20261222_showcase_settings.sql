-- Admin-managed defaults for Memories & Paintings (1 tiny row per page, zero playback egress)
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

CREATE TABLE IF NOT EXISTS public.showcase_settings (
  page text PRIMARY KEY CHECK (page IN ('memories', 'paintings')),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.showcase_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ss_select_authenticated ON public.showcase_settings;
CREATE POLICY ss_select_authenticated ON public.showcase_settings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS ss_insert_admin ON public.showcase_settings;
CREATE POLICY ss_insert_admin ON public.showcase_settings
  FOR INSERT TO authenticated
  WITH CHECK (public.is_showcase_admin());

DROP POLICY IF EXISTS ss_update_admin ON public.showcase_settings;
CREATE POLICY ss_update_admin ON public.showcase_settings
  FOR UPDATE TO authenticated
  USING (public.is_showcase_admin())
  WITH CHECK (public.is_showcase_admin());

NOTIFY pgrst, 'reload schema';
