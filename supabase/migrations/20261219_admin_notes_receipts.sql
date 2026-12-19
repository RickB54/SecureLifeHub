-- Admin Panel: Friendly Warning Messages, Note Receipts & Sent Notes List
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- 1. Additive nullable columns on admin_user_notes
ALTER TABLE public.admin_user_notes
  ADD COLUMN IF NOT EXISTS kind text CHECK (kind IN ('warning', 'info', 'welcome')),
  ADD COLUMN IF NOT EXISTS trigger_reason text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS notify_admin_on_read boolean DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_admin_user_notes_created_by_date
  ON public.admin_user_notes(created_by, created_at DESC);

-- 2. Replace admin_user_summary to also return last_warning_at & last_warning_read_at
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
  label text,
  last_warning_at timestamptz,
  last_warning_read_at timestamptz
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
    ) AS last_warning_read_at
  FROM auth.users u
  LEFT JOIN public.admin_user_size_cache sc ON sc.user_id = u.id
  LEFT JOIN public.admin_user_flags f ON f.user_id = u.id
  ORDER BY u.last_sign_in_at DESC NULLS LAST, u.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_summary(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_user_summary(boolean) TO authenticated;

-- 3. Admin-only Sent notes list (LIMIT 25, newest first)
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
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    n.id,
    n.to_user_id,
    coalesce(u.email::text, n.to_user_id::text) AS to_email,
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

NOTIFY pgrst, 'reload schema';
