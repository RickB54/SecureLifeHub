-- Additive migration: one free-text note per Google account in ag_accounts (up to 1,000 chars)
-- Existing RLS policies on public.ag_accounts apply automatically.
-- Re-runnable and safe.

ALTER TABLE public.ag_accounts
  ADD COLUMN IF NOT EXISTS note TEXT,
  ADD COLUMN IF NOT EXISTS note_updated_at TIMESTAMPTZ;

NOTIFY pgrst, 'reload schema';
