-- Additive, re-runnable migration extending home_automation_items for Home Info (text-only).
-- Safe to run after 20261218_home_automation_items.sql.

ALTER TABLE public.home_automation_items
  DROP CONSTRAINT IF EXISTS home_automation_items_kind_check;

ALTER TABLE public.home_automation_items
  ADD CONSTRAINT home_automation_items_kind_check
  CHECK (kind IN ('device', 'scene', 'maintenance', 'info'));

NOTIFY pgrst, 'reload schema';
