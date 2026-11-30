-- Health Issues Case Tracker Schema (Re-runnable, Per-User RLS, No Alter to Existing Tables)

CREATE TABLE IF NOT EXISTS public.health_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  issue_type TEXT NOT NULL DEFAULT 'Condition',
  status TEXT NOT NULL DEFAULT 'Undiagnosed',
  started_on DATE NULL,
  started_approx BOOLEAN NOT NULL DEFAULT FALSE,
  started_text TEXT NULL,
  body_areas JSONB NOT NULL DEFAULT '[]'::jsonb,
  severity INTEGER NOT NULL DEFAULT 5,
  summary TEXT NULL,
  private BOOLEAN NOT NULL DEFAULT FALSE,
  next_step TEXT NULL,
  follow_up_on DATE NULL,
  follow_up_google_event_id TEXT NULL,
  color TEXT NOT NULL DEFAULT 'rose',
  icon TEXT NOT NULL DEFAULT 'activity',
  sort_order INTEGER NOT NULL DEFAULT 0,
  medical_history_item_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_issues_user_id ON public.health_issues(user_id);
CREATE INDEX IF NOT EXISTS idx_health_issues_status ON public.health_issues(user_id, status);

ALTER TABLE public.health_issues ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_issues_select_own" ON public.health_issues;
CREATE POLICY "health_issues_select_own" ON public.health_issues
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issues_insert_own" ON public.health_issues;
CREATE POLICY "health_issues_insert_own" ON public.health_issues
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issues_update_own" ON public.health_issues;
CREATE POLICY "health_issues_update_own" ON public.health_issues
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issues_delete_own" ON public.health_issues;
CREATE POLICY "health_issues_delete_own" ON public.health_issues
  FOR DELETE USING (auth.uid() = user_id);

-- Entries (symptom, diary, treatment, test, past_event, family_history, photo, document, specialist_note, etc. - NO CHECK on entry_type)
CREATE TABLE IF NOT EXISTS public.health_issue_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  issue_id UUID NULL REFERENCES public.health_issues(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL,
  entry_date DATE NULL,
  date_text TEXT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_issue_entries_user_id ON public.health_issue_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_health_issue_entries_issue_id ON public.health_issue_entries(issue_id);
CREATE INDEX IF NOT EXISTS idx_health_issue_entries_type ON public.health_issue_entries(user_id, entry_type);

ALTER TABLE public.health_issue_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_issue_entries_select_own" ON public.health_issue_entries;
CREATE POLICY "health_issue_entries_select_own" ON public.health_issue_entries
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_entries_insert_own" ON public.health_issue_entries;
CREATE POLICY "health_issue_entries_insert_own" ON public.health_issue_entries
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_entries_update_own" ON public.health_issue_entries;
CREATE POLICY "health_issue_entries_update_own" ON public.health_issue_entries
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_entries_delete_own" ON public.health_issue_entries;
CREATE POLICY "health_issue_entries_delete_own" ON public.health_issue_entries
  FOR DELETE USING (auth.uid() = user_id);

-- Polymorphic linking table (no foreign keys to linked items)
CREATE TABLE IF NOT EXISTS public.health_issue_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  issue_id UUID NOT NULL REFERENCES public.health_issues(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(issue_id, item_type, item_id)
);

CREATE INDEX IF NOT EXISTS idx_health_issue_links_user_id ON public.health_issue_links(user_id);
CREATE INDEX IF NOT EXISTS idx_health_issue_links_issue_id ON public.health_issue_links(issue_id);
CREATE INDEX IF NOT EXISTS idx_health_issue_links_item ON public.health_issue_links(user_id, item_type, item_id);

ALTER TABLE public.health_issue_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_issue_links_select_own" ON public.health_issue_links;
CREATE POLICY "health_issue_links_select_own" ON public.health_issue_links
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_links_insert_own" ON public.health_issue_links;
CREATE POLICY "health_issue_links_insert_own" ON public.health_issue_links
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_links_update_own" ON public.health_issue_links;
CREATE POLICY "health_issue_links_update_own" ON public.health_issue_links
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_links_delete_own" ON public.health_issue_links;
CREATE POLICY "health_issue_links_delete_own" ON public.health_issue_links
  FOR DELETE USING (auth.uid() = user_id);

-- Conditions under consideration
CREATE TABLE IF NOT EXISTS public.health_condition_watch (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  condition_name TEXT NOT NULL,
  mondo_id TEXT NULL,
  medlineplus_url TEXT NULL,
  status TEXT NOT NULL DEFAULT 'I am curious',
  issue_id UUID NULL REFERENCES public.health_issues(id) ON DELETE CASCADE,
  doctor_id TEXT NULL,
  notes TEXT NULL,
  show_in_visit_mode BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_condition_watch_user_id ON public.health_condition_watch(user_id);
CREATE INDEX IF NOT EXISTS idx_health_condition_watch_issue_id ON public.health_condition_watch(issue_id);

ALTER TABLE public.health_condition_watch ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_condition_watch_select_own" ON public.health_condition_watch;
CREATE POLICY "health_condition_watch_select_own" ON public.health_condition_watch
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_condition_watch_insert_own" ON public.health_condition_watch;
CREATE POLICY "health_condition_watch_insert_own" ON public.health_condition_watch
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_condition_watch_update_own" ON public.health_condition_watch;
CREATE POLICY "health_condition_watch_update_own" ON public.health_condition_watch
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_condition_watch_delete_own" ON public.health_condition_watch;
CREATE POLICY "health_condition_watch_delete_own" ON public.health_condition_watch
  FOR DELETE USING (auth.uid() = user_id);
