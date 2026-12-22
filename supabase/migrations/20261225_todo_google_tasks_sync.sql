-- Additive migration: Per-user Google Tasks sync columns on todo_items + dedicated Tasks token table
-- Safe to re-run (IF NOT EXISTS / DROP POLICY IF EXISTS).

ALTER TABLE public.todo_items
  ADD COLUMN IF NOT EXISTS google_task_id TEXT,
  ADD COLUMN IF NOT EXISTS google_task_list_id TEXT,
  ADD COLUMN IF NOT EXISTS google_synced_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_todo_items_user_google_task
  ON public.todo_items (user_id, google_task_id)
  WHERE google_task_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.user_google_tasks_tokens (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  expires_at BIGINT NOT NULL,
  scope TEXT,
  token_type TEXT DEFAULT 'Bearer',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_google_tasks_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_google_tasks_tokens_select_own" ON public.user_google_tasks_tokens;
CREATE POLICY "user_google_tasks_tokens_select_own"
  ON public.user_google_tasks_tokens
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_google_tasks_tokens_insert_own" ON public.user_google_tasks_tokens;
CREATE POLICY "user_google_tasks_tokens_insert_own"
  ON public.user_google_tasks_tokens
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_google_tasks_tokens_update_own" ON public.user_google_tasks_tokens;
CREATE POLICY "user_google_tasks_tokens_update_own"
  ON public.user_google_tasks_tokens
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_google_tasks_tokens_delete_own" ON public.user_google_tasks_tokens;
CREATE POLICY "user_google_tasks_tokens_delete_own"
  ON public.user_google_tasks_tokens
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
