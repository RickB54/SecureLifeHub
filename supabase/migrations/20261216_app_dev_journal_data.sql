-- Re-runnable, idempotent migration for App Dev Journal cross-device cloud sync.
-- Creates public.app_dev_journal_data queried by components/app-dev-journal/sync/journalSync.ts.
-- Strict per-user RLS (auth.uid() = user_id) and incremental sync index on (user_id, updated_at).

CREATE TABLE IF NOT EXISTS public.app_dev_journal_data (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key TEXT NOT NULL CHECK (char_length(trim(key)) > 0 AND char_length(key) <= 120),
  value TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT app_dev_journal_data_user_key_unique UNIQUE (user_id, key)
);

ALTER TABLE public.app_dev_journal_data ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_app_dev_journal_data_user_id
  ON public.app_dev_journal_data(user_id);

CREATE INDEX IF NOT EXISTS idx_app_dev_journal_data_user_updated
  ON public.app_dev_journal_data(user_id, updated_at);

DROP POLICY IF EXISTS "Users can view own dev journal data" ON public.app_dev_journal_data;
CREATE POLICY "Users can view own dev journal data"
  ON public.app_dev_journal_data
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own dev journal data" ON public.app_dev_journal_data;
CREATE POLICY "Users can insert own dev journal data"
  ON public.app_dev_journal_data
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own dev journal data" ON public.app_dev_journal_data;
CREATE POLICY "Users can update own dev journal data"
  ON public.app_dev_journal_data
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own dev journal data" ON public.app_dev_journal_data;
CREATE POLICY "Users can delete own dev journal data"
  ON public.app_dev_journal_data
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
