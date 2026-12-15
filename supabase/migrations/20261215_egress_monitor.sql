-- Supabase Egress Monitor (Admin-only, server-side RLS enforced)
-- Re-runnable, additive migration.

CREATE TABLE IF NOT EXISTS public.egress_monitor (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_limit_gb numeric(10,3) NOT NULL DEFAULT 5,
  used_gb numeric(10,3) NOT NULL DEFAULT 0,
  cycle_start date NOT NULL DEFAULT date_trunc('month', current_date)::date,
  cycle_end date NOT NULL DEFAULT (date_trunc('month', current_date) + interval '1 month' - interval '1 day')::date,
  usage_url text NULL,
  est_used_mb numeric(12,3) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_egress_monitor_user_id ON public.egress_monitor (user_id);

ALTER TABLE public.egress_monitor ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin only select egress_monitor" ON public.egress_monitor;
CREATE POLICY "Admin only select egress_monitor"
  ON public.egress_monitor
  FOR SELECT
  TO authenticated
  USING (
    lower(coalesce(auth.jwt()->>'email', '')) = 'rberube54@gmail.com'
    AND auth.uid() = user_id
  );

DROP POLICY IF EXISTS "Admin only insert egress_monitor" ON public.egress_monitor;
CREATE POLICY "Admin only insert egress_monitor"
  ON public.egress_monitor
  FOR INSERT
  TO authenticated
  WITH CHECK (
    lower(coalesce(auth.jwt()->>'email', '')) = 'rberube54@gmail.com'
    AND auth.uid() = user_id
  );

DROP POLICY IF EXISTS "Admin only update egress_monitor" ON public.egress_monitor;
CREATE POLICY "Admin only update egress_monitor"
  ON public.egress_monitor
  FOR UPDATE
  TO authenticated
  USING (
    lower(coalesce(auth.jwt()->>'email', '')) = 'rberube54@gmail.com'
    AND auth.uid() = user_id
  )
  WITH CHECK (
    lower(coalesce(auth.jwt()->>'email', '')) = 'rberube54@gmail.com'
    AND auth.uid() = user_id
  );

NOTIFY pgrst, 'reload schema';
