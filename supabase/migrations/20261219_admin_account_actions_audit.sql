-- Admin Users Panel: Account Management, Audit Log & Private Admin Notes
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- 1. Admin audit log table (RLS: admin only, no secrets ever stored in detail)
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at timestamptz NOT NULL DEFAULT now(),
  action text NOT NULL,
  target_user_id uuid,
  target_email text,
  detail text,
  ok boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_log_at ON public.admin_audit_log(at DESC);

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS aal_select_admin ON public.admin_audit_log;
CREATE POLICY aal_select_admin ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

DROP POLICY IF EXISTS aal_insert_admin ON public.admin_audit_log;
CREATE POLICY aal_insert_admin ON public.admin_audit_log
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_panel_owner());

-- 2. Private admin notes column on admin_user_flags (admin only via existing RLS)
ALTER TABLE public.admin_user_flags
  ADD COLUMN IF NOT EXISTS admin_notes text CHECK (admin_notes IS NULL OR char_length(admin_notes) <= 300);

-- 3. Update admin_user_summary to also return provider, disabled, invited, must_change_password, admin_notes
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

-- 4. Admin-only audit log reader (LIMIT 50, newest first)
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
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT l.id, l.at, l.action, l.target_user_id, l.target_email, l.detail, l.ok
  FROM public.admin_audit_log l
  ORDER BY l.at DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 50), 1), 50);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_audit_log(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_audit_log(integer) TO authenticated;

-- 5. Admin-only helper to save private admin notes (max 300 chars)
CREATE OR REPLACE FUNCTION public.admin_save_user_notes(p_user_id uuid, p_notes text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  INSERT INTO public.admin_user_flags (user_id, is_test, admin_notes, updated_at)
  VALUES (p_user_id, false, left(coalesce(p_notes, ''), 300), now())
  ON CONFLICT (user_id) DO UPDATE
    SET admin_notes = left(coalesce(p_notes, ''), 300),
        updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_user_notes(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_user_notes(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
