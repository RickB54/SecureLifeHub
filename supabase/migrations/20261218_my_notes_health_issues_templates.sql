-- Additive, re-runnable migration for:
--   1. My Notes standalone fields (note_type, tags, issue_id) on health_notes
--   2. Health Issues long write-up, custom fields, and visible sections on health_issues
--   3. Health Issue Starter Templates table (health_issue_templates) with per-user RLS
--
-- Safe to re-run multiple times in Supabase SQL Editor.

-- 1. health_notes additive columns
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS note_type text;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS tags jsonb DEFAULT '[]'::jsonb;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS issue_id uuid;
CREATE INDEX IF NOT EXISTS idx_health_notes_user_id ON public.health_notes (user_id);
CREATE INDEX IF NOT EXISTS idx_health_notes_issue_id ON public.health_notes (issue_id);

-- 2. health_issues additive columns
ALTER TABLE public.health_issues ADD COLUMN IF NOT EXISTS full_writeup text;
ALTER TABLE public.health_issues ADD COLUMN IF NOT EXISTS custom_fields jsonb DEFAULT '[]'::jsonb;
ALTER TABLE public.health_issues ADD COLUMN IF NOT EXISTS visible_sections jsonb;

-- 3. health_issue_templates table (per-user starter templates)
CREATE TABLE IF NOT EXISTS public.health_issue_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  issue_type text DEFAULT 'Condition',
  status text DEFAULT 'Under investigation',
  started_text text,
  body_areas jsonb DEFAULT '[]'::jsonb,
  default_symptoms jsonb DEFAULT '[]'::jsonb,
  default_questions jsonb DEFAULT '[]'::jsonb,
  default_treatments jsonb DEFAULT '[]'::jsonb,
  default_tests jsonb DEFAULT '[]'::jsonb,
  custom_fields jsonb DEFAULT '[]'::jsonb,
  visible_sections jsonb,
  summary_skeleton text,
  color text DEFAULT 'blue',
  icon text DEFAULT 'activity',
  sort_order integer DEFAULT 0,
  is_hidden boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_health_issue_templates_user_id
  ON public.health_issue_templates (user_id);

ALTER TABLE public.health_issue_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own issue templates" ON public.health_issue_templates;
CREATE POLICY "Users can view own issue templates"
  ON public.health_issue_templates FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own issue templates" ON public.health_issue_templates;
CREATE POLICY "Users can insert own issue templates"
  ON public.health_issue_templates FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own issue templates" ON public.health_issue_templates;
CREATE POLICY "Users can update own issue templates"
  ON public.health_issue_templates FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own issue templates" ON public.health_issue_templates;
CREATE POLICY "Users can delete own issue templates"
  ON public.health_issue_templates FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
