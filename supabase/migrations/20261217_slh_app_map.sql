-- Re-runnable, idempotent migration for Admin-only "SLH App Map" inside App Dev Journal.
-- Creates public.app_admins, public.is_slh_app_admin(), public.slh_app_map, and public.slh_app_map_log.
-- Strict RLS on every table: NO user_metadata or email-claim checks; admin membership is server-enforced via app_admins.

-- 1. Admin membership table (only writable via SQL Editor / service role; authenticated users have SELECT own row only)
CREATE TABLE IF NOT EXISTS public.app_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own admin row" ON public.app_admins;
CREATE POLICY "Users can view own admin row"
  ON public.app_admins
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Explicitly ensure no insert/update/delete policies exist for authenticated users
DROP POLICY IF EXISTS "Admins insert" ON public.app_admins;
DROP POLICY IF EXISTS "Admins update" ON public.app_admins;
DROP POLICY IF EXISTS "Admins delete" ON public.app_admins;

-- 2. SECURITY DEFINER helper function checking app_admins membership with safe search_path
CREATE OR REPLACE FUNCTION public.is_slh_app_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.app_admins
    WHERE user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_slh_app_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_slh_app_admin() TO authenticated;

-- 3. SLH App Map records table (isolated from App Dev Journal projects and Vault items)
CREATE TABLE IF NOT EXISTS public.slh_app_map (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  registry_id TEXT,
  parent_id UUID NULL REFERENCES public.slh_app_map(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'app' CHECK (kind IN ('app', 'sub-app', 'dashboard-card')),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  route TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  help_section TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Stable',
  summary TEXT NOT NULL DEFAULT '',
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  files JSONB NOT NULL DEFAULT '[]'::jsonb,
  tables JSONB NOT NULL DEFAULT '[]'::jsonb,
  settings_help JSONB NOT NULL DEFAULT '[]'::jsonb,
  known_issues TEXT NOT NULL DEFAULT '',
  todo TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '',
  last_commit TEXT NULL,
  retired BOOLEAN NOT NULL DEFAULT false,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT slh_app_map_user_registry_unique UNIQUE (user_id, registry_id)
);

ALTER TABLE public.slh_app_map ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_slh_app_map_user_id ON public.slh_app_map(user_id);
CREATE INDEX IF NOT EXISTS idx_slh_app_map_parent_id ON public.slh_app_map(parent_id);
CREATE INDEX IF NOT EXISTS idx_slh_app_map_registry_id ON public.slh_app_map(registry_id);

DROP POLICY IF EXISTS "Admin select own slh_app_map" ON public.slh_app_map;
CREATE POLICY "Admin select own slh_app_map"
  ON public.slh_app_map
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin insert own slh_app_map" ON public.slh_app_map;
CREATE POLICY "Admin insert own slh_app_map"
  ON public.slh_app_map
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin update own slh_app_map" ON public.slh_app_map;
CREATE POLICY "Admin update own slh_app_map"
  ON public.slh_app_map
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin())
  WITH CHECK (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin delete own slh_app_map" ON public.slh_app_map;
CREATE POLICY "Admin delete own slh_app_map"
  ON public.slh_app_map
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin());

-- 4. SLH App Map changelog table
CREATE TABLE IF NOT EXISTS public.slh_app_map_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  record_id UUID NOT NULL REFERENCES public.slh_app_map(id) ON DELETE CASCADE,
  entry_date DATE NOT NULL DEFAULT current_date,
  text TEXT NOT NULL CHECK (char_length(trim(text)) > 0),
  commit TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.slh_app_map_log ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_slh_app_map_log_user_id ON public.slh_app_map_log(user_id);
CREATE INDEX IF NOT EXISTS idx_slh_app_map_log_record_id ON public.slh_app_map_log(record_id);

DROP POLICY IF EXISTS "Admin select own slh_app_map_log" ON public.slh_app_map_log;
CREATE POLICY "Admin select own slh_app_map_log"
  ON public.slh_app_map_log
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin insert own slh_app_map_log" ON public.slh_app_map_log;
CREATE POLICY "Admin insert own slh_app_map_log"
  ON public.slh_app_map_log
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin update own slh_app_map_log" ON public.slh_app_map_log;
CREATE POLICY "Admin update own slh_app_map_log"
  ON public.slh_app_map_log
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin())
  WITH CHECK (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin delete own slh_app_map_log" ON public.slh_app_map_log;
CREATE POLICY "Admin delete own slh_app_map_log"
  ON public.slh_app_map_log
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin());

NOTIFY pgrst, 'reload schema';
