-- ==============================================================================
-- ToDo App — Additive, Re-Runnable Migration (Stages 1–3)
-- 3 new tables with strict per-user RLS (auth.uid() = user_id).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.todo_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NULL DEFAULT 'cyan',
  icon TEXT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_todo_lists_user
  ON public.todo_lists (user_id, sort_order, name);

CREATE TABLE IF NOT EXISTS public.todo_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NULL DEFAULT 'indigo',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_todo_tags_user
  ON public.todo_tags (user_id, name);

CREATE TABLE IF NOT EXISTS public.todo_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  list_id UUID NULL REFERENCES public.todo_lists(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  notes TEXT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed')),
  priority TEXT NOT NULL DEFAULT 'none' CHECK (priority IN ('none', 'low', 'medium', 'high')),
  is_starred BOOLEAN NOT NULL DEFAULT false,
  due_date DATE NULL,
  due_time TEXT NULL, -- HH:MM (24h, optional)
  reminder_at TIMESTAMPTZ NULL,
  reminded_at TIMESTAMPTZ NULL,
  recurrence JSONB NULL, -- { freq: 'daily'|'weekly'|'monthly'|'yearly', interval: 1 }
  tag_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  subtasks JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ id, title, done }]
  sort_order INT NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ NULL,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_todo_items_user_active
  ON public.todo_items (user_id, deleted_at, status, due_date);
CREATE INDEX IF NOT EXISTS idx_todo_items_user_list
  ON public.todo_items (user_id, list_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_todo_items_user_due
  ON public.todo_items (user_id, due_date) WHERE deleted_at IS NULL;

-- Strict per-user RLS
ALTER TABLE public.todo_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.todo_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.todo_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "slh_todo_lists_select" ON public.todo_lists;
DROP POLICY IF EXISTS "slh_todo_lists_insert" ON public.todo_lists;
DROP POLICY IF EXISTS "slh_todo_lists_update" ON public.todo_lists;
DROP POLICY IF EXISTS "slh_todo_lists_delete" ON public.todo_lists;
CREATE POLICY "slh_todo_lists_select" ON public.todo_lists FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "slh_todo_lists_insert" ON public.todo_lists FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_lists_update" ON public.todo_lists FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_lists_delete" ON public.todo_lists FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "slh_todo_tags_select" ON public.todo_tags;
DROP POLICY IF EXISTS "slh_todo_tags_insert" ON public.todo_tags;
DROP POLICY IF EXISTS "slh_todo_tags_update" ON public.todo_tags;
DROP POLICY IF EXISTS "slh_todo_tags_delete" ON public.todo_tags;
CREATE POLICY "slh_todo_tags_select" ON public.todo_tags FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "slh_todo_tags_insert" ON public.todo_tags FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_tags_update" ON public.todo_tags FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_tags_delete" ON public.todo_tags FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "slh_todo_items_select" ON public.todo_items;
DROP POLICY IF EXISTS "slh_todo_items_insert" ON public.todo_items;
DROP POLICY IF EXISTS "slh_todo_items_update" ON public.todo_items;
DROP POLICY IF EXISTS "slh_todo_items_delete" ON public.todo_items;
CREATE POLICY "slh_todo_items_select" ON public.todo_items FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "slh_todo_items_insert" ON public.todo_items FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_items_update" ON public.todo_items FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_items_delete" ON public.todo_items FOR DELETE TO authenticated USING (auth.uid() = user_id);
