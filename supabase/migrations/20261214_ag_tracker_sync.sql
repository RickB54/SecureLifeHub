-- Re-runnable, additive migration for AG Account Tracker cloud sync
-- Stores per-user tracker account rows, status notes, and agent enablement.
-- Never store passwords, recovery codes, or secrets in these tables.

CREATE TABLE IF NOT EXISTS public.ag_accounts (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  tracker_id TEXT NOT NULL DEFAULT '',
  tracker_title TEXT NOT NULL DEFAULT '',
  tracker_day TEXT NOT NULL DEFAULT '',
  app_name TEXT NOT NULL DEFAULT '',
  tracker_notes TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  google_email TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  status_reason TEXT NOT NULL DEFAULT '',
  status_note TEXT NOT NULL DEFAULT '' CHECK (char_length(status_note) <= 500),
  status_note_updated_at TIMESTAMPTZ,
  status_changed_without_note BOOLEAN NOT NULL DEFAULT false,
  locked BOOLEAN NOT NULL DEFAULT false,
  disabled BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  lines_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  options_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

ALTER TABLE public.ag_accounts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_ag_accounts_user_day ON public.ag_accounts(user_id, tracker_day);
CREATE INDEX IF NOT EXISTS idx_ag_accounts_user_sort ON public.ag_accounts(user_id, sort_order);

DROP POLICY IF EXISTS "Users can view own ag accounts" ON public.ag_accounts;
CREATE POLICY "Users can view own ag accounts"
  ON public.ag_accounts
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own ag accounts" ON public.ag_accounts;
CREATE POLICY "Users can insert own ag accounts"
  ON public.ag_accounts
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own ag accounts" ON public.ag_accounts;
CREATE POLICY "Users can update own ag accounts"
  ON public.ag_accounts
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own ag accounts" ON public.ag_accounts;
CREATE POLICY "Users can delete own ag accounts"
  ON public.ag_accounts
  FOR DELETE
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.ag_account_agents (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  agent TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, account_id, agent),
  FOREIGN KEY (user_id, account_id) REFERENCES public.ag_accounts(user_id, id) ON DELETE CASCADE
);

ALTER TABLE public.ag_account_agents ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_ag_account_agents_user_account ON public.ag_account_agents(user_id, account_id);

DROP POLICY IF EXISTS "Users can view own ag account agents" ON public.ag_account_agents;
CREATE POLICY "Users can view own ag account agents"
  ON public.ag_account_agents
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own ag account agents" ON public.ag_account_agents;
CREATE POLICY "Users can insert own ag account agents"
  ON public.ag_account_agents
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own ag account agents" ON public.ag_account_agents;
CREATE POLICY "Users can update own ag account agents"
  ON public.ag_account_agents
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own ag account agents" ON public.ag_account_agents;
CREATE POLICY "Users can delete own ag account agents"
  ON public.ag_account_agents
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
