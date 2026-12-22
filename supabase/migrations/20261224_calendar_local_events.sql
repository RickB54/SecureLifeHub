-- Additive migration: Per-user Local Calendar events (never synced to Google Calendar)
-- Safe to re-run (IF NOT EXISTS / DROP POLICY IF EXISTS).

CREATE TABLE IF NOT EXISTS public.calendar_local_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  start_at TEXT NOT NULL,
  end_at TEXT,
  all_day BOOLEAN NOT NULL DEFAULT false,
  location TEXT,
  description TEXT,
  reminder_minutes INTEGER,
  color TEXT DEFAULT '#14b8a6',
  recurrence TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_calendar_local_events_user_start
  ON public.calendar_local_events (user_id, start_at);

ALTER TABLE public.calendar_local_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "calendar_local_events_select_own" ON public.calendar_local_events;
CREATE POLICY "calendar_local_events_select_own"
  ON public.calendar_local_events
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "calendar_local_events_insert_own" ON public.calendar_local_events;
CREATE POLICY "calendar_local_events_insert_own"
  ON public.calendar_local_events
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "calendar_local_events_update_own" ON public.calendar_local_events;
CREATE POLICY "calendar_local_events_update_own"
  ON public.calendar_local_events
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "calendar_local_events_delete_own" ON public.calendar_local_events;
CREATE POLICY "calendar_local_events_delete_own"
  ON public.calendar_local_events
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
