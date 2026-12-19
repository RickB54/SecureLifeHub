-- Admin User Activity, Usage & Notes Panel (strict egress, metadata only)
-- Idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- 1. Strict admin check: exact email match AND confirmed email in auth.users
CREATE OR REPLACE FUNCTION public.is_admin_panel_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND lower(coalesce(auth.jwt()->>'email', '')) = 'rberube54@gmail.com'
      AND lower(coalesce(u.email, '')) = 'rberube54@gmail.com'
      AND u.email_confirmed_at IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin_panel_owner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin_panel_owner() TO authenticated;

-- 2. Metadata-only tables (NO content fields: no titles, text, vault, health or finance values)

CREATE TABLE IF NOT EXISTS public.user_activity_daily (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT CURRENT_DATE,
  app_id text NOT NULL,
  opens integer NOT NULL DEFAULT 0 CHECK (opens >= 0),
  est_egress_kb integer NOT NULL DEFAULT 0 CHECK (est_egress_kb >= 0),
  writes integer NOT NULL DEFAULT 0 CHECK (writes >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day, app_id)
);

CREATE INDEX IF NOT EXISTS idx_user_activity_daily_day ON public.user_activity_daily(day DESC);
CREATE INDEX IF NOT EXISTS idx_user_activity_daily_user_day ON public.user_activity_daily(user_id, day DESC);

CREATE TABLE IF NOT EXISTS public.user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  device_type text NOT NULL CHECK (device_type IN ('phone', 'tablet', 'desktop')),
  app_build text NOT NULL DEFAULT 'unknown'
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_started ON public.user_sessions(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_user_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  to_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  message text NOT NULL CHECK (char_length(message) > 0 AND char_length(message) <= 500),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'important')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  dismissed_at timestamptz,
  created_by text NOT NULL DEFAULT 'admin' CHECK (created_by IN ('admin', 'user'))
);

CREATE INDEX IF NOT EXISTS idx_admin_user_notes_to_user ON public.admin_user_notes(to_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_user_notes_unread ON public.admin_user_notes(to_user_id) WHERE read_at IS NULL AND dismissed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.admin_panel_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  monitoring_enabled boolean NOT NULL DEFAULT true,
  mode text NOT NULL DEFAULT 'on_demand' CHECK (mode IN ('on_demand', 'live')),
  collect_usage boolean NOT NULL DEFAULT true,
  notes_enabled boolean NOT NULL DEFAULT true,
  daily_check_cap integer NOT NULL DEFAULT 2 CHECK (daily_check_cap BETWEEN 1 AND 10),
  checks_today integer NOT NULL DEFAULT 0 CHECK (checks_today >= 0),
  checks_day date NOT NULL DEFAULT CURRENT_DATE,
  last_check_at timestamptz,
  last_summary_at timestamptz,
  soft_limit_data_mb integer NOT NULL DEFAULT 50 CHECK (soft_limit_data_mb BETWEEN 5 AND 500),
  soft_limit_egress_mb integer NOT NULL DEFAULT 500 CHECK (soft_limit_egress_mb BETWEEN 10 AND 50000),
  plan_egress_gb numeric(6,2) NOT NULL DEFAULT 5.00 CHECK (plan_egress_gb > 0),
  inactive_days integer NOT NULL DEFAULT 30 CHECK (inactive_days BETWEEN 7 AND 365),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.admin_panel_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_user_size_cache (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  total_kb integer NOT NULL DEFAULT 0,
  app_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  app_sizes_kb jsonb NOT NULL DEFAULT '{}'::jsonb,
  computed_at timestamptz NOT NULL DEFAULT now()
);

-- 3. RLS Policies
ALTER TABLE public.user_activity_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_user_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_panel_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_user_size_cache ENABLE ROW LEVEL SECURITY;

-- user_activity_daily
DROP POLICY IF EXISTS uad_insert_own ON public.user_activity_daily;
CREATE POLICY uad_insert_own ON public.user_activity_daily
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS uad_update_own ON public.user_activity_daily;
CREATE POLICY uad_update_own ON public.user_activity_daily
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS uad_select_admin ON public.user_activity_daily;
CREATE POLICY uad_select_admin ON public.user_activity_daily
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

-- user_sessions
DROP POLICY IF EXISTS us_insert_own ON public.user_sessions;
CREATE POLICY us_insert_own ON public.user_sessions
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS us_select_admin ON public.user_sessions;
CREATE POLICY us_select_admin ON public.user_sessions
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

-- admin_user_notes
DROP POLICY IF EXISTS aun_select_own_or_admin ON public.admin_user_notes;
CREATE POLICY aun_select_own_or_admin ON public.admin_user_notes
  FOR SELECT TO authenticated
  USING (to_user_id = auth.uid() OR from_user_id = auth.uid() OR public.is_admin_panel_owner());

DROP POLICY IF EXISTS aun_insert_admin ON public.admin_user_notes;
CREATE POLICY aun_insert_admin ON public.admin_user_notes
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_panel_owner());

DROP POLICY IF EXISTS aun_update_admin ON public.admin_user_notes;
CREATE POLICY aun_update_admin ON public.admin_user_notes
  FOR UPDATE TO authenticated
  USING (public.is_admin_panel_owner())
  WITH CHECK (public.is_admin_panel_owner());

-- admin_panel_settings: full row read/update ONLY for admin
DROP POLICY IF EXISTS aps_select_admin ON public.admin_panel_settings;
CREATE POLICY aps_select_admin ON public.admin_panel_settings
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

DROP POLICY IF EXISTS aps_update_admin ON public.admin_panel_settings;
CREATE POLICY aps_update_admin ON public.admin_panel_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin_panel_owner())
  WITH CHECK (public.is_admin_panel_owner());

-- admin_user_size_cache: admin read only
DROP POLICY IF EXISTS ausc_select_admin ON public.admin_user_size_cache;
CREATE POLICY ausc_select_admin ON public.admin_user_size_cache
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

-- 4. Minimal public flags RPC (returns ONLY 3 booleans, < 200 bytes)
CREATE OR REPLACE FUNCTION public.get_admin_panel_flags()
RETURNS TABLE (
  monitoring_enabled boolean,
  collect_usage boolean,
  notes_enabled boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT monitoring_enabled, collect_usage, notes_enabled
  FROM public.admin_panel_settings
  WHERE id = 1;
$$;

REVOKE ALL ON FUNCTION public.get_admin_panel_flags() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_panel_flags() TO authenticated;

-- 5. User note read/dismiss/reply RPCs (strictly scoped to caller's own notes)
CREATE OR REPLACE FUNCTION public.mark_user_note_read(
  p_note_id uuid,
  p_dismiss boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  UPDATE public.admin_user_notes
  SET read_at = COALESCE(read_at, now()),
      dismissed_at = CASE WHEN p_dismiss THEN COALESCE(dismissed_at, now()) ELSE dismissed_at END
  WHERE id = p_note_id
    AND to_user_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.mark_user_note_read(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_user_note_read(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.reply_to_admin_note(
  p_message text,
  p_severity text DEFAULT 'info'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_admin_id uuid;
  v_sev text;
  v_msg text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  v_msg := btrim(coalesce(p_message, ''));
  IF char_length(v_msg) = 0 OR char_length(v_msg) > 500 THEN
    RAISE EXCEPTION 'Message must be 1-500 characters';
  END IF;
  v_sev := CASE WHEN p_severity IN ('info', 'warning', 'important') THEN p_severity ELSE 'info' END;

  SELECT id INTO v_admin_id
  FROM auth.users
  WHERE lower(email) = 'rberube54@gmail.com'
    AND email_confirmed_at IS NOT NULL
  LIMIT 1;

  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'Admin recipient unavailable';
  END IF;

  INSERT INTO public.admin_user_notes (to_user_id, from_user_id, message, severity, created_by)
  VALUES (v_admin_id, auth.uid(), v_msg, v_sev, 'user');
END;
$$;

REVOKE ALL ON FUNCTION public.reply_to_admin_note(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reply_to_admin_note(text, text) TO authenticated;

-- 6. Internal helper: byte-count per user across public tables with user_id (never reads/returns content)
CREATE OR REPLACE FUNCTION public.recompute_admin_user_size_cache(p_max_age_hours integer DEFAULT 24)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, information_schema
AS $$
DECLARE
  v_latest timestamptz;
  v_tbl record;
  v_sql text;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT max(computed_at) INTO v_latest FROM public.admin_user_size_cache;
  IF v_latest IS NOT NULL AND v_latest > now() - make_interval(hours => GREATEST(1, p_max_age_hours)) THEN
    RETURN;
  END IF;

  CREATE TEMP TABLE _tmp_user_sizes (
    user_id uuid,
    app_id text,
    cnt integer,
    bytes bigint
  ) ON COMMIT DROP;

  FOR v_tbl IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'user_id'
      AND c.data_type = 'uuid'
      AND t.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('user_activity_daily', 'user_sessions', 'admin_user_notes', 'admin_user_size_cache', 'admin_panel_settings')
  LOOP
    v_sql := format(
      'INSERT INTO _tmp_user_sizes (user_id, app_id, cnt, bytes)
       SELECT user_id, %L, count(*)::int, coalesce(sum(pg_column_size(t.*)), 0)::bigint
       FROM public.%I t
       WHERE user_id IS NOT NULL
       GROUP BY user_id',
      v_tbl.table_name,
      v_tbl.table_name
    );
    BEGIN
      EXECUTE v_sql;
    EXCEPTION WHEN OTHERS THEN
      -- Skip tables with incompatible columns safely
      NULL;
    END;
  END LOOP;

  INSERT INTO public.admin_user_size_cache (user_id, total_kb, app_counts, app_sizes_kb, computed_at)
  SELECT
    u.id,
    COALESCE((SELECT round(sum(s.bytes) / 1024.0)::int FROM _tmp_user_sizes s WHERE s.user_id = u.id), 0),
    COALESCE((SELECT jsonb_object_agg(s.app_id, s.cnt) FROM _tmp_user_sizes s WHERE s.user_id = u.id), '{}'::jsonb),
    COALESCE((SELECT jsonb_object_agg(s.app_id, round(s.bytes / 1024.0)::int) FROM _tmp_user_sizes s WHERE s.user_id = u.id), '{}'::jsonb),
    now()
  FROM auth.users u
  LIMIT 50
  ON CONFLICT (user_id) DO UPDATE
    SET total_kb = EXCLUDED.total_kb,
        app_counts = EXCLUDED.app_counts,
        app_sizes_kb = EXCLUDED.app_sizes_kb,
        computed_at = EXCLUDED.computed_at;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_admin_user_size_cache(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recompute_admin_user_size_cache(integer) TO authenticated;

-- 7. Admin-only summary RPC (capped at 50 users, throttled & capped per day)
CREATE OR REPLACE FUNCTION public.admin_user_summary(p_force_size_refresh boolean DEFAULT false)
RETURNS TABLE (
  user_id uuid,
  email text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  confirmed boolean,
  total_size_kb integer,
  app_counts jsonb,
  est_egress_7d_kb integer,
  est_egress_30d_kb integer,
  device_types text[],
  top_apps text[],
  unread_replies integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_settings public.admin_panel_settings%ROWTYPE;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO v_settings FROM public.admin_panel_settings WHERE id = 1 FOR UPDATE;

  IF NOT v_settings.monitoring_enabled THEN
    RAISE EXCEPTION 'Monitoring is OFF';
  END IF;

  -- Reset counter on new UTC/server date
  IF v_settings.checks_day < CURRENT_DATE THEN
    v_settings.checks_today := 0;
    v_settings.checks_day := CURRENT_DATE;
  END IF;

  IF v_settings.checks_today >= v_settings.daily_check_cap THEN
    RAISE EXCEPTION 'Daily check limit reached';
  END IF;

  -- Throttle 60 seconds between checks
  IF v_settings.last_check_at IS NOT NULL AND v_settings.last_check_at > now() - interval '60 seconds' THEN
    RAISE EXCEPTION 'Please wait 60 seconds between checks';
  END IF;

  -- Recompute size cache at most once per day (or forced)
  IF p_force_size_refresh THEN
    PERFORM public.recompute_admin_user_size_cache(1);
  ELSE
    PERFORM public.recompute_admin_user_size_cache(24);
  END IF;

  UPDATE public.admin_panel_settings
  SET checks_today = v_settings.checks_today + 1,
      checks_day = CURRENT_DATE,
      last_check_at = now(),
      last_summary_at = now(),
      updated_at = now()
  WHERE id = 1;

  RETURN QUERY
  SELECT
    u.id AS user_id,
    u.email::text,
    u.created_at,
    u.last_sign_in_at,
    (u.email_confirmed_at IS NOT NULL) AS confirmed,
    COALESCE(sc.total_kb, 0) AS total_size_kb,
    COALESCE(sc.app_counts, '{}'::jsonb) AS app_counts,
    COALESCE((
      SELECT sum(d.est_egress_kb)::int
      FROM public.user_activity_daily d
      WHERE d.user_id = u.id AND d.day >= CURRENT_DATE - 7
    ), 0) AS est_egress_7d_kb,
    COALESCE((
      SELECT sum(d.est_egress_kb)::int
      FROM public.user_activity_daily d
      WHERE d.user_id = u.id AND d.day >= CURRENT_DATE - 30
    ), 0) AS est_egress_30d_kb,
    COALESCE((
      SELECT array_agg(DISTINCT s.device_type)
      FROM public.user_sessions s
      WHERE s.user_id = u.id AND s.started_at >= now() - interval '30 days'
    ), ARRAY[]::text[]) AS device_types,
    COALESCE((
      SELECT array_agg(t.app_id)
      FROM (
        SELECT d.app_id
        FROM public.user_activity_daily d
        WHERE d.user_id = u.id AND d.day >= CURRENT_DATE - 30
        GROUP BY d.app_id
        ORDER BY sum(d.opens) DESC
        LIMIT 3
      ) t
    ), ARRAY[]::text[]) AS top_apps,
    COALESCE((
      SELECT count(*)::int
      FROM public.admin_user_notes n
      WHERE n.created_by = 'user'
        AND n.from_user_id = u.id
        AND n.read_at IS NULL
    ), 0) AS unread_replies
  FROM auth.users u
  LEFT JOIN public.admin_user_size_cache sc ON sc.user_id = u.id
  ORDER BY u.last_sign_in_at DESC NULLS LAST, u.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_summary(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_user_summary(boolean) TO authenticated;

-- 8. Admin-only per-user deep analytics (pre-aggregated JSON, target < 15 KB)
CREATE OR REPLACE FUNCTION public.admin_user_detail(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT jsonb_build_object(
    'egress_by_day', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('day', t.day, 'egress_kb', t.egress_kb) ORDER BY t.day)
      FROM (
        SELECT d.day, sum(d.est_egress_kb)::int AS egress_kb
        FROM public.user_activity_daily d
        WHERE d.user_id = p_user_id AND d.day >= CURRENT_DATE - 30
        GROUP BY d.day
      ) t
    ), '[]'::jsonb),
    'opens_by_app', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('app_id', t.app_id, 'opens', t.opens, 'egress_kb', t.egress_kb, 'last_day', t.last_day) ORDER BY t.opens DESC)
      FROM (
        SELECT d.app_id, sum(d.opens)::int AS opens, sum(d.est_egress_kb)::int AS egress_kb, max(d.day) AS last_day
        FROM public.user_activity_daily d
        WHERE d.user_id = p_user_id AND d.day >= CURRENT_DATE - 30
        GROUP BY d.app_id
        LIMIT 25
      ) t
    ), '[]'::jsonb),
    'size_by_app_kb', COALESCE((
      SELECT sc.app_sizes_kb
      FROM public.admin_user_size_cache sc
      WHERE sc.user_id = p_user_id
    ), '{}'::jsonb),
    'recent_sessions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('started_at', s.started_at, 'device_type', s.device_type, 'app_build', s.app_build) ORDER BY s.started_at DESC)
      FROM (
        SELECT started_at, device_type, app_build
        FROM public.user_sessions
        WHERE user_id = p_user_id
        ORDER BY started_at DESC
        LIMIT 20
      ) s
    ), '[]'::jsonb),
    'prev_7d_egress_kb', COALESCE((
      SELECT sum(d.est_egress_kb)::int
      FROM public.user_activity_daily d
      WHERE d.user_id = p_user_id AND d.day >= CURRENT_DATE - 14 AND d.day < CURRENT_DATE - 7
    ), 0),
    'last_7d_egress_kb', COALESCE((
      SELECT sum(d.est_egress_kb)::int
      FROM public.user_activity_daily d
      WHERE d.user_id = p_user_id AND d.day >= CURRENT_DATE - 7
    ), 0)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_detail(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_user_detail(uuid) TO authenticated;

-- 9. Admin-only recent activity feed (LIMIT 25, server-side filters)
CREATE OR REPLACE FUNCTION public.admin_recent_activity(
  p_user_id uuid DEFAULT NULL,
  p_day date DEFAULT NULL,
  p_limit integer DEFAULT 25
)
RETURNS TABLE (
  user_id uuid,
  day date,
  app_id text,
  opens integer,
  est_egress_kb integer,
  writes integer,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT d.user_id, d.day, d.app_id, d.opens, d.est_egress_kb, d.writes, d.updated_at
  FROM public.user_activity_daily d
  WHERE (p_user_id IS NULL OR d.user_id = p_user_id)
    AND (p_day IS NULL OR d.day = p_day)
  ORDER BY d.day DESC, d.updated_at DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 25), 1), 25);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_recent_activity(uuid, date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_recent_activity(uuid, date, integer) TO authenticated;

-- 10. Admin-only 90-day prune RPC
CREATE OR REPLACE FUNCTION public.admin_prune_old_activity()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_del_daily integer := 0;
  v_del_sessions integer := 0;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  DELETE FROM public.user_activity_daily WHERE day < CURRENT_DATE - 90;
  GET DIAGNOSTICS v_del_daily = ROW_COUNT;

  DELETE FROM public.user_sessions WHERE started_at < now() - interval '90 days';
  GET DIAGNOSTICS v_del_sessions = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_daily', v_del_daily,
    'deleted_sessions', v_del_sessions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_prune_old_activity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_prune_old_activity() TO authenticated;

NOTIFY pgrst, 'reload schema';
