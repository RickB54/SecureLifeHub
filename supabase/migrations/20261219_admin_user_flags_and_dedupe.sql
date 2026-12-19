-- Admin Users Panel Update: Test Account Flags, Hourly Feed Deduplication, Test Data Cleanup
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- 1. admin_user_flags (admin-only RLS)
CREATE TABLE IF NOT EXISTS public.admin_user_flags (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_test boolean NOT NULL DEFAULT false,
  label text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_user_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS auf_select_admin ON public.admin_user_flags;
CREATE POLICY auf_select_admin ON public.admin_user_flags
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

DROP POLICY IF EXISTS auf_insert_admin ON public.admin_user_flags;
CREATE POLICY auf_insert_admin ON public.admin_user_flags
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_panel_owner());

DROP POLICY IF EXISTS auf_update_admin ON public.admin_user_flags;
CREATE POLICY auf_update_admin ON public.admin_user_flags
  FOR UPDATE TO authenticated
  USING (public.is_admin_panel_owner())
  WITH CHECK (public.is_admin_panel_owner());

DROP POLICY IF EXISTS auf_delete_admin ON public.admin_user_flags;
CREATE POLICY auf_delete_admin ON public.admin_user_flags
  FOR DELETE TO authenticated
  USING (public.is_admin_panel_owner());

-- 2. Helper to detect obvious synthetic/test emails
CREATE OR REPLACE FUNCTION public.is_likely_test_email(p_email text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    lower(coalesce(p_email, '')) ~ '@(example\.com|test\.com|invalid)$'
    OR lower(coalesce(p_email, '')) LIKE '%test%'
    OR lower(coalesce(p_email, '')) LIKE '%synthetic%'
    OR lower(coalesce(p_email, '')) LIKE '%demo%';
$$;

-- 3. Replace admin_user_summary to also return is_test & label in the SAME single RPC call
DROP FUNCTION IF EXISTS public.admin_user_summary(boolean);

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
  unread_replies integer,
  is_test boolean,
  label text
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

  IF v_settings.checks_day < CURRENT_DATE THEN
    v_settings.checks_today := 0;
    v_settings.checks_day := CURRENT_DATE;
  END IF;

  IF v_settings.checks_today >= v_settings.daily_check_cap THEN
    RAISE EXCEPTION 'Daily check limit reached';
  END IF;

  IF v_settings.last_check_at IS NOT NULL AND v_settings.last_check_at > now() - interval '60 seconds' THEN
    RAISE EXCEPTION 'Please wait 60 seconds between checks';
  END IF;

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

  -- Auto-flag obvious test accounts on first check if no explicit flag exists yet
  INSERT INTO public.admin_user_flags (user_id, is_test, label)
  SELECT u.id, true, 'Auto-flagged test'
  FROM auth.users u
  WHERE public.is_likely_test_email(u.email)
    AND NOT EXISTS (SELECT 1 FROM public.admin_user_flags f WHERE f.user_id = u.id)
  ON CONFLICT (user_id) DO NOTHING;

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
    ), 0) AS unread_replies,
    COALESCE(f.is_test, public.is_likely_test_email(u.email)) AS is_test,
    f.label AS label
  FROM auth.users u
  LEFT JOIN public.admin_user_size_cache sc ON sc.user_id = u.id
  LEFT JOIN public.admin_user_flags f ON f.user_id = u.id
  ORDER BY u.last_sign_in_at DESC NULLS LAST, u.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_summary(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_user_summary(boolean) TO authenticated;

-- 4. Update admin_recent_activity to MERGE repeats per (user_id, app_id, hour) in SQL BEFORE LIMIT 25
DROP FUNCTION IF EXISTS public.admin_recent_activity(uuid, date, integer);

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
  SELECT
    d.user_id,
    d.day,
    d.app_id,
    sum(d.opens)::int AS opens,
    sum(d.est_egress_kb)::int AS est_egress_kb,
    sum(d.writes)::int AS writes,
    max(d.updated_at) AS updated_at
  FROM public.user_activity_daily d
  WHERE (p_user_id IS NULL OR d.user_id = p_user_id)
    AND (p_day IS NULL OR d.day = p_day)
  GROUP BY d.user_id, d.day, d.app_id, date_trunc('hour', d.updated_at)
  ORDER BY max(d.updated_at) DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 25), 1), 25);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_recent_activity(uuid, date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_recent_activity(uuid, date, integer) TO authenticated;

-- 5. Count test usage rows before cleanup (admin only)
CREATE OR REPLACE FUNCTION public.admin_test_data_counts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN jsonb_build_object(
    'test_users', (SELECT count(*)::int FROM public.admin_user_flags WHERE is_test = true),
    'daily_rows', (SELECT count(*)::int FROM public.user_activity_daily WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true)),
    'session_rows', (SELECT count(*)::int FROM public.user_sessions WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true)),
    'note_rows', (SELECT count(*)::int FROM public.admin_user_notes WHERE to_user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true) OR from_user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true)),
    'size_cache_rows', (SELECT count(*)::int FROM public.admin_user_size_cache WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_test_data_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_test_data_counts() TO authenticated;

-- 6. Clean up ONLY test account usage rows (never deletes auth users or app content)
CREATE OR REPLACE FUNCTION public.admin_cleanup_test_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_daily int := 0;
  v_sessions int := 0;
  v_notes int := 0;
  v_cache int := 0;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  DELETE FROM public.user_activity_daily
  WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true);
  GET DIAGNOSTICS v_daily = ROW_COUNT;

  DELETE FROM public.user_sessions
  WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true);
  GET DIAGNOSTICS v_sessions = ROW_COUNT;

  DELETE FROM public.admin_user_notes
  WHERE to_user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true)
     OR from_user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true);
  GET DIAGNOSTICS v_notes = ROW_COUNT;

  DELETE FROM public.admin_user_size_cache
  WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true);
  GET DIAGNOSTICS v_cache = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_daily', v_daily,
    'deleted_sessions', v_sessions,
    'deleted_notes', v_notes,
    'deleted_cache', v_cache
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_cleanup_test_data() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_cleanup_test_data() TO authenticated;

NOTIFY pgrst, 'reload schema';
