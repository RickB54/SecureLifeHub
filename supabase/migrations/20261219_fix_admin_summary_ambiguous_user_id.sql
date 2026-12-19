-- Fix: column reference "user_id" is ambiguous in admin_user_summary()
-- Root cause: PL/pgSQL RETURNS TABLE declares OUT variable "user_id", which collides with
--   ON CONFLICT (user_id) DO NOTHING
-- Fix: add #variable_conflict use_column to all admin PL/pgSQL RPCs, use explicit constraint
--   name on ON CONFLICT, and fully qualify every column reference with its table alias.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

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
  label text,
  last_warning_at timestamptz,
  last_warning_read_at timestamptz,
  disabled_app_ids text[],
  provider text,
  disabled boolean,
  invited boolean,
  must_change_password boolean,
  admin_notes text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
#variable_conflict use_column
DECLARE
  v_settings public.admin_panel_settings%ROWTYPE;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT s.* INTO v_settings FROM public.admin_panel_settings s WHERE s.id = 1 FOR UPDATE;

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

  UPDATE public.admin_panel_settings s
  SET checks_today = v_settings.checks_today + 1,
      checks_day = CURRENT_DATE,
      last_check_at = now(),
      last_summary_at = now(),
      updated_at = now()
  WHERE s.id = 1;

  INSERT INTO public.admin_user_flags AS f (user_id, is_test, label, email)
  SELECT u.id, true, 'Auto-flagged test', u.email::text
  FROM auth.users u
  WHERE public.is_likely_test_email(u.email)
    AND NOT EXISTS (SELECT 1 FROM public.admin_user_flags ef WHERE ef.user_id = u.id)
  ON CONFLICT ON CONSTRAINT admin_user_flags_pkey DO NOTHING;

  RETURN QUERY
  SELECT
    u.id AS user_id,
    u.email::text AS email,
    u.created_at AS created_at,
    u.last_sign_in_at AS last_sign_in_at,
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
    f.label AS label,
    (
      SELECT n.created_at
      FROM public.admin_user_notes n
      WHERE n.created_by = 'admin'
        AND n.to_user_id = u.id
        AND (n.kind = 'warning' OR n.severity = 'warning')
      ORDER BY n.created_at DESC
      LIMIT 1
    ) AS last_warning_at,
    (
      SELECT n.read_at
      FROM public.admin_user_notes n
      WHERE n.created_by = 'admin'
        AND n.to_user_id = u.id
        AND (n.kind = 'warning' OR n.severity = 'warning')
      ORDER BY n.created_at DESC
      LIMIT 1
    ) AS last_warning_read_at,
    COALESCE((
      SELECT array_agg(a.app_id ORDER BY a.app_id)
      FROM public.user_app_access a
      WHERE a.user_id = u.id AND a.enabled = false
    ), ARRAY[]::text[]) AS disabled_app_ids,
    coalesce(u.raw_app_meta_data->>'provider', 'email') AS provider,
    (u.banned_until IS NOT NULL AND u.banned_until > now()) AS disabled,
    (u.invited_at IS NOT NULL AND u.last_sign_in_at IS NULL) AS invited,
    coalesce((u.raw_app_meta_data->>'must_change_password')::boolean, false) AS must_change_password,
    f.admin_notes AS admin_notes
  FROM auth.users u
  LEFT JOIN public.admin_user_size_cache sc ON sc.user_id = u.id
  LEFT JOIN public.admin_user_flags f ON f.user_id = u.id
  ORDER BY u.last_sign_in_at DESC NULLS LAST, u.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_summary(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_user_summary(boolean) TO authenticated;

-- Also harden recompute_admin_user_size_cache, admin_recent_activity, admin_sent_notes, admin_get_audit_log
CREATE OR REPLACE FUNCTION public.recompute_admin_user_size_cache(p_max_age_hours integer DEFAULT 24)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, information_schema
AS $$
#variable_conflict use_column
DECLARE
  v_latest timestamptz;
  v_tbl record;
  v_sql text;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT max(sc.computed_at) INTO v_latest FROM public.admin_user_size_cache sc;
  IF v_latest IS NOT NULL AND v_latest > now() - make_interval(hours => GREATEST(1, p_max_age_hours)) THEN
    RETURN;
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS _tmp_user_sizes (
    user_id uuid,
    app_id text,
    cnt integer,
    bytes bigint
  ) ON COMMIT DROP;
  TRUNCATE TABLE _tmp_user_sizes;

  FOR v_tbl IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'user_id'
      AND c.data_type = 'uuid'
      AND t.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('user_activity_daily', 'user_sessions', 'admin_user_notes', 'admin_user_size_cache', 'admin_panel_settings', 'admin_user_flags', 'user_app_access', 'admin_audit_log')
  LOOP
    v_sql := format(
      'INSERT INTO _tmp_user_sizes (user_id, app_id, cnt, bytes)
       SELECT t.user_id, %L, count(*)::int, coalesce(sum(pg_column_size(t.*)), 0)::bigint
       FROM public.%I t
       WHERE t.user_id IS NOT NULL
       GROUP BY t.user_id',
      v_tbl.table_name,
      v_tbl.table_name
    );
    BEGIN
      EXECUTE v_sql;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;

  INSERT INTO public.admin_user_size_cache AS sc (user_id, total_kb, app_counts, app_sizes_kb, computed_at)
  SELECT
    u.id,
    COALESCE((SELECT round(sum(s.bytes) / 1024.0)::int FROM _tmp_user_sizes s WHERE s.user_id = u.id), 0),
    COALESCE((SELECT jsonb_object_agg(s.app_id, s.cnt) FROM _tmp_user_sizes s WHERE s.user_id = u.id), '{}'::jsonb),
    COALESCE((SELECT jsonb_object_agg(s.app_id, round(s.bytes / 1024.0)::int) FROM _tmp_user_sizes s WHERE s.user_id = u.id), '{}'::jsonb),
    now()
  FROM auth.users u
  LIMIT 50
  ON CONFLICT ON CONSTRAINT admin_user_size_cache_pkey DO UPDATE
    SET total_kb = EXCLUDED.total_kb,
        app_counts = EXCLUDED.app_counts,
        app_sizes_kb = EXCLUDED.app_sizes_kb,
        computed_at = EXCLUDED.computed_at;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_admin_user_size_cache(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recompute_admin_user_size_cache(integer) TO authenticated;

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
#variable_conflict use_column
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

CREATE OR REPLACE FUNCTION public.admin_sent_notes(p_limit integer DEFAULT 25)
RETURNS TABLE (
  id uuid,
  to_user_id uuid,
  to_email text,
  message text,
  severity text,
  kind text,
  trigger_reason text,
  created_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  dismissed_at timestamptz,
  notify_admin_on_read boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    n.id,
    n.to_user_id,
    coalesce(u.email::text, n.email, n.to_user_id::text) AS to_email,
    n.message,
    n.severity,
    coalesce(n.kind, n.severity) AS kind,
    n.trigger_reason,
    n.created_at,
    coalesce(n.delivered_at, n.created_at) AS delivered_at,
    n.read_at,
    n.dismissed_at,
    coalesce(n.notify_admin_on_read, false) AS notify_admin_on_read
  FROM public.admin_user_notes n
  LEFT JOIN auth.users u ON u.id = n.to_user_id
  WHERE n.created_by = 'admin'
  ORDER BY n.created_at DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 25), 1), 25);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_sent_notes(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_sent_notes(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_audit_log(p_limit integer DEFAULT 50)
RETURNS TABLE (
  id uuid,
  at timestamptz,
  action text,
  target_user_id uuid,
  target_email text,
  detail text,
  ok boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT l.id, l.at, l.action, l.target_user_id, coalesce(l.target_email, l.email) AS target_email, l.detail, l.ok
  FROM public.admin_audit_log l
  ORDER BY l.at DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 50), 1), 50);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_audit_log(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_audit_log(integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
