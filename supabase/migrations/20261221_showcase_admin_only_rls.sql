-- Strict Admin-Only Write RLS for Memories & Paintings + Playlist cover_video_id
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

ALTER TABLE public.showcase_collections
  ADD COLUMN IF NOT EXISTS cover_video_id text;

-- Helper: true ONLY when the signed-in caller is the SLH admin account (rberube54@gmail.com)
CREATE OR REPLACE FUNCTION public.is_showcase_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT lower(coalesce(auth.jwt() ->> 'email', '')) = 'rberube54@gmail.com';
$$;

REVOKE ALL ON FUNCTION public.is_showcase_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_showcase_admin() TO authenticated;

-- showcase_items: Admin has full read/write; other authenticated users have READ-ONLY access to owner's paintings
DROP POLICY IF EXISTS si_select_own_or_paintings ON public.showcase_items;
CREATE POLICY si_select_own_or_paintings ON public.showcase_items
  FOR SELECT TO authenticated
  USING (
    (public.is_showcase_admin() AND auth.uid() = user_id)
    OR (page = 'paintings' AND public.is_showcase_gallery_owner(user_id))
  );

DROP POLICY IF EXISTS si_insert_own ON public.showcase_items;
CREATE POLICY si_insert_own ON public.showcase_items
  FOR INSERT TO authenticated
  WITH CHECK (public.is_showcase_admin() AND auth.uid() = user_id);

DROP POLICY IF EXISTS si_update_own ON public.showcase_items;
CREATE POLICY si_update_own ON public.showcase_items
  FOR UPDATE TO authenticated
  USING (public.is_showcase_admin() AND auth.uid() = user_id)
  WITH CHECK (public.is_showcase_admin() AND auth.uid() = user_id);

DROP POLICY IF EXISTS si_delete_own ON public.showcase_items;
CREATE POLICY si_delete_own ON public.showcase_items
  FOR DELETE TO authenticated
  USING (public.is_showcase_admin() AND auth.uid() = user_id);

-- showcase_collections: Admin has full read/write; other authenticated users have READ-ONLY access to owner's paintings
DROP POLICY IF EXISTS sc_select_own_or_paintings ON public.showcase_collections;
CREATE POLICY sc_select_own_or_paintings ON public.showcase_collections
  FOR SELECT TO authenticated
  USING (
    (public.is_showcase_admin() AND auth.uid() = user_id)
    OR (page = 'paintings' AND public.is_showcase_gallery_owner(user_id))
  );

DROP POLICY IF EXISTS sc_insert_own ON public.showcase_collections;
CREATE POLICY sc_insert_own ON public.showcase_collections
  FOR INSERT TO authenticated
  WITH CHECK (public.is_showcase_admin() AND auth.uid() = user_id);

DROP POLICY IF EXISTS sc_update_own ON public.showcase_collections;
CREATE POLICY sc_update_own ON public.showcase_collections
  FOR UPDATE TO authenticated
  USING (public.is_showcase_admin() AND auth.uid() = user_id)
  WITH CHECK (public.is_showcase_admin() AND auth.uid() = user_id);

DROP POLICY IF EXISTS sc_delete_own ON public.showcase_collections;
CREATE POLICY sc_delete_own ON public.showcase_collections
  FOR DELETE TO authenticated
  USING (public.is_showcase_admin() AND auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
