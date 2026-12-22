-- Ensure user_id index exists on lab_test_aliases (table & RLS already created in 20261127_lab_results.sql)
-- Re-runnable and idempotent.
CREATE TABLE IF NOT EXISTS public.lab_test_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  alias_name TEXT NOT NULL,
  normalized_test_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, alias_name)
);

CREATE INDEX IF NOT EXISTS idx_lab_test_aliases_user_id
  ON public.lab_test_aliases (user_id);

ALTER TABLE public.lab_test_aliases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lab_test_aliases_own_all ON public.lab_test_aliases;
CREATE POLICY lab_test_aliases_own_all ON public.lab_test_aliases
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
