-- Memories & Paintings Showcase Metadata Tables (zero media proxy, metadata only)
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- Helper so authenticated family/friends with View-only access can view owner's Paintings gallery
CREATE OR REPLACE FUNCTION public.is_showcase_gallery_owner(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_user_id
      AND lower(coalesce(u.email, '')) = 'rberube54@gmail.com'
  );
$$;

REVOKE ALL ON FUNCTION public.is_showcase_gallery_owner(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_showcase_gallery_owner(uuid) TO authenticated;

-- 1. showcase_items (metadata only — thumbnails and video playback load directly from Google/YouTube)
CREATE TABLE IF NOT EXISTS public.showcase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  page text NOT NULL CHECK (page IN ('memories', 'paintings')),
  source text NOT NULL CHECK (source IN ('youtube', 'drive', 'photos', 'link')),
  source_id text,
  url text NOT NULL,
  title text NOT NULL,
  collection text,
  tags text[] NOT NULL DEFAULT '{}'::text[],
  taken_at date,
  sort integer NOT NULL DEFAULT 0,
  notes text,
  cover_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_showcase_items_user_page_sort
  ON public.showcase_items(user_id, page, sort);

-- 2. showcase_collections
CREATE TABLE IF NOT EXISTS public.showcase_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  page text NOT NULL CHECK (page IN ('memories', 'paintings')),
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'album' CHECK (kind IN ('playlist', 'album', 'slideshow')),
  youtube_playlist_id text,
  sort integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_showcase_collections_user_page_sort
  ON public.showcase_collections(user_id, page, sort);

-- 3. RLS Policies
ALTER TABLE public.showcase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS si_select_own_or_paintings ON public.showcase_items;
CREATE POLICY si_select_own_or_paintings ON public.showcase_items
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR (page = 'paintings' AND public.is_showcase_gallery_owner(user_id))
  );

DROP POLICY IF EXISTS si_insert_own ON public.showcase_items;
CREATE POLICY si_insert_own ON public.showcase_items
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS si_update_own ON public.showcase_items;
CREATE POLICY si_update_own ON public.showcase_items
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS si_delete_own ON public.showcase_items;
CREATE POLICY si_delete_own ON public.showcase_items
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS sc_select_own_or_paintings ON public.showcase_collections;
CREATE POLICY sc_select_own_or_paintings ON public.showcase_collections
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR (page = 'paintings' AND public.is_showcase_gallery_owner(user_id))
  );

DROP POLICY IF EXISTS sc_insert_own ON public.showcase_collections;
CREATE POLICY sc_insert_own ON public.showcase_collections
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS sc_update_own ON public.showcase_collections;
CREATE POLICY sc_update_own ON public.showcase_collections
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS sc_delete_own ON public.showcase_collections;
CREATE POLICY sc_delete_own ON public.showcase_collections
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
