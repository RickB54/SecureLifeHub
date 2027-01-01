-- Additive update: return every app opened in the last 30 days (LIMIT 100),
-- sorted most recent first (last_day DESC, opens DESC).
-- Keeps admin-only enforcement (rberube54@gmail.com) and existing data size / egress / session fields.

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
      SELECT jsonb_agg(jsonb_build_object('app_id', t.app_id, 'opens', t.opens, 'egress_kb', t.egress_kb, 'last_day', t.last_day) ORDER BY t.last_day DESC, t.opens DESC)
      FROM (
        SELECT d.app_id, sum(d.opens)::int AS opens, sum(d.est_egress_kb)::int AS egress_kb, max(d.day) AS last_day
        FROM public.user_activity_daily d
        WHERE d.user_id = p_user_id AND d.day >= CURRENT_DATE - 30
        GROUP BY d.app_id
        ORDER BY max(d.day) DESC, sum(d.opens) DESC
        LIMIT 100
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

NOTIFY pgrst, 'reload schema';
