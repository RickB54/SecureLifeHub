-- Additive migration: optional associated app tags per AG Tracker record
-- Existing RLS policies on public.ag_accounts apply automatically.
-- Re-runnable and safe.

ALTER TABLE public.ag_accounts
  ADD COLUMN IF NOT EXISTS app_tags TEXT[];

NOTIFY pgrst, 'reload schema';
