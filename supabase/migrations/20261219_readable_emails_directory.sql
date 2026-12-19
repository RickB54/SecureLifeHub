-- Admin: Readable Email Columns, Trigger Backfill & admin_user_directory View
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- 1. Add nullable email column to admin & tracking tables
ALTER TABLE public.admin_user_notes ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.admin_user_flags ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.user_app_access ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.user_activity_daily ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.user_sessions ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.admin_audit_log ADD COLUMN IF NOT EXISTS email text;

-- 2. Trigger function to auto-fill email from auth.users
CREATE OR REPLACE FUNCTION public.fill_email_from_user_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid;
BEGIN
  IF TG_TABLE_NAME = 'admin_user_notes' THEN
    v_uid := NEW.to_user_id;
  ELSIF TG_TABLE_NAME = 'admin_audit_log' THEN
    v_uid := NEW.target_user_id;
  ELSE
    v_uid := NEW.user_id;
  END IF;

  IF (NEW.email IS NULL OR btrim(NEW.email) = '') AND v_uid IS NOT NULL THEN
    SELECT u.email::text INTO NEW.email FROM auth.users u WHERE u.id = v_uid;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fill_email_admin_user_notes ON public.admin_user_notes;
CREATE TRIGGER trg_fill_email_admin_user_notes
  BEFORE INSERT OR UPDATE ON public.admin_user_notes
  FOR EACH ROW EXECUTE FUNCTION public.fill_email_from_user_id();

DROP TRIGGER IF EXISTS trg_fill_email_admin_user_flags ON public.admin_user_flags;
CREATE TRIGGER trg_fill_email_admin_user_flags
  BEFORE INSERT OR UPDATE ON public.admin_user_flags
  FOR EACH ROW EXECUTE FUNCTION public.fill_email_from_user_id();

DROP TRIGGER IF EXISTS trg_fill_email_user_app_access ON public.user_app_access;
CREATE TRIGGER trg_fill_email_user_app_access
  BEFORE INSERT OR UPDATE ON public.user_app_access
  FOR EACH ROW EXECUTE FUNCTION public.fill_email_from_user_id();

DROP TRIGGER IF EXISTS trg_fill_email_user_activity_daily ON public.user_activity_daily;
CREATE TRIGGER trg_fill_email_user_activity_daily
  BEFORE INSERT OR UPDATE ON public.user_activity_daily
  FOR EACH ROW EXECUTE FUNCTION public.fill_email_from_user_id();

DROP TRIGGER IF EXISTS trg_fill_email_user_sessions ON public.user_sessions;
CREATE TRIGGER trg_fill_email_user_sessions
  BEFORE INSERT OR UPDATE ON public.user_sessions
  FOR EACH ROW EXECUTE FUNCTION public.fill_email_from_user_id();

DROP TRIGGER IF EXISTS trg_fill_email_admin_audit_log ON public.admin_audit_log;
CREATE TRIGGER trg_fill_email_admin_audit_log
  BEFORE INSERT OR UPDATE ON public.admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.fill_email_from_user_id();

-- 3. One-time backfill for existing rows
UPDATE public.admin_user_notes n
SET email = u.email::text
FROM auth.users u
WHERE u.id = n.to_user_id AND (n.email IS NULL OR btrim(n.email) = '');

UPDATE public.admin_user_flags f
SET email = u.email::text
FROM auth.users u
WHERE u.id = f.user_id AND (f.email IS NULL OR btrim(f.email) = '');

UPDATE public.user_app_access a
SET email = u.email::text
FROM auth.users u
WHERE u.id = a.user_id AND (a.email IS NULL OR btrim(a.email) = '');

UPDATE public.user_activity_daily d
SET email = u.email::text
FROM auth.users u
WHERE u.id = d.user_id AND (d.email IS NULL OR btrim(d.email) = '');

UPDATE public.user_sessions s
SET email = u.email::text
FROM auth.users u
WHERE u.id = s.user_id AND (s.email IS NULL OR btrim(s.email) = '');

UPDATE public.admin_audit_log l
SET email = coalesce(l.target_email, u.email::text)
FROM auth.users u
WHERE u.id = l.target_user_id AND (l.email IS NULL OR btrim(l.email) = '');

-- 4. Directory view with SELECT revoked from anon and authenticated (service_role / SQL Editor only)
CREATE OR REPLACE VIEW public.admin_user_directory AS
SELECT
  u.id AS user_id,
  u.email::text AS email,
  u.created_at,
  u.last_sign_in_at
FROM auth.users u;

REVOKE ALL ON public.admin_user_directory FROM PUBLIC;
REVOKE ALL ON public.admin_user_directory FROM anon;
REVOKE ALL ON public.admin_user_directory FROM authenticated;

NOTIFY pgrst, 'reload schema';
