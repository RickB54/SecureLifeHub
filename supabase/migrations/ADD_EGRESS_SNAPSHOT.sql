-- Add compact six-metric snapshot JSONB column to egress_monitor
-- Run in SLH's Supabase SQL Editor (existing RLS policies already cover this row).

ALTER TABLE public.egress_monitor ADD COLUMN IF NOT EXISTS snapshot jsonb;

NOTIFY pgrst, 'reload schema';
