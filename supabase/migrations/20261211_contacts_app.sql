-- ==============================================================================
-- Contacts App (Quick Tools) — Additive, Re-Runnable Migration
-- 3 new tables with strict per-user RLS (auth.uid() = user_id).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.contact_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_categories_user
  ON public.contact_categories (user_id, name);

CREATE TABLE IF NOT EXISTS public.contact_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_format TEXT NOT NULL, -- 'google_csv' | 'outlook_csv' | 'vcard' | 'json'
  file_name TEXT NULL,
  added_count INT NOT NULL DEFAULT 0,
  merged_count INT NOT NULL DEFAULT 0,
  skipped_count INT NOT NULL DEFAULT 0,
  merged_snapshots JSONB NOT NULL DEFAULT '[]'::jsonb,
  undone_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_import_batches_user
  ON public.contact_import_batches (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_type TEXT NOT NULL DEFAULT 'personal' CHECK (contact_type IN ('personal', 'business')),

  -- Display & Name fields (all optional individually; app requires person or business name)
  display_name TEXT NOT NULL,
  prefix TEXT NULL,
  first_name TEXT NULL,
  middle_name TEXT NULL,
  last_name TEXT NULL,
  suffix TEXT NULL,
  phonetic_first TEXT NULL,
  phonetic_middle TEXT NULL,
  phonetic_last TEXT NULL,
  nickname TEXT NULL,
  file_as TEXT NULL,

  -- Organization
  company TEXT NULL,
  job_title TEXT NULL,
  department TEXT NULL,

  -- Compressed photo thumbnail (~5 KB JPEG data URL)
  photo_thumb TEXT NULL,

  -- Light preview fields for paginated list (low egress)
  primary_phone TEXT NULL,
  primary_email TEXT NULL,

  -- Rich structured fields (loaded on demand when opened)
  phones JSONB NOT NULL DEFAULT '[]'::jsonb,        -- [{ label, value }]
  emails JSONB NOT NULL DEFAULT '[]'::jsonb,        -- [{ label, value }]
  addresses JSONB NOT NULL DEFAULT '[]'::jsonb,     -- [{ label, street, street2, city, state, postalCode, country }]
  websites JSONB NOT NULL DEFAULT '[]'::jsonb,      -- [{ label, value }]
  birthday DATE NULL,
  other_dates JSONB NOT NULL DEFAULT '[]'::jsonb,   -- [{ label, value }] (also holds __birthday_no_year__='--MM-DD' when year is omitted)
  relationships JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ label, value }]
  custom_fields JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ label, value }]
  notes TEXT NULL,

  -- Organization, Favorites, Trash & Import Undo
  category_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  is_favorite BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMPTZ NULL,
  import_batch_id UUID NULL REFERENCES public.contact_import_batches(id) ON DELETE SET NULL,

  -- Server-side full-field search index (lowercase concatenation of all fields)
  search_text TEXT NOT NULL DEFAULT '',

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contacts_user_active
  ON public.contacts (user_id, deleted_at, display_name);
CREATE INDEX IF NOT EXISTS idx_contacts_user_updated
  ON public.contacts (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_contacts_user_company
  ON public.contacts (user_id, company);
CREATE INDEX IF NOT EXISTS idx_contacts_user_batch
  ON public.contacts (user_id, import_batch_id);

-- Strict per-user RLS on all 3 tables
ALTER TABLE public.contact_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "slh_contacts_cat_select" ON public.contact_categories;
DROP POLICY IF EXISTS "slh_contacts_cat_insert" ON public.contact_categories;
DROP POLICY IF EXISTS "slh_contacts_cat_update" ON public.contact_categories;
DROP POLICY IF EXISTS "slh_contacts_cat_delete" ON public.contact_categories;
CREATE POLICY "slh_contacts_cat_select" ON public.contact_categories FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "slh_contacts_cat_insert" ON public.contact_categories FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_contacts_cat_update" ON public.contact_categories FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_contacts_cat_delete" ON public.contact_categories FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "slh_contacts_batch_select" ON public.contact_import_batches;
DROP POLICY IF EXISTS "slh_contacts_batch_insert" ON public.contact_import_batches;
DROP POLICY IF EXISTS "slh_contacts_batch_update" ON public.contact_import_batches;
DROP POLICY IF EXISTS "slh_contacts_batch_delete" ON public.contact_import_batches;
CREATE POLICY "slh_contacts_batch_select" ON public.contact_import_batches FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "slh_contacts_batch_insert" ON public.contact_import_batches FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_contacts_batch_update" ON public.contact_import_batches FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_contacts_batch_delete" ON public.contact_import_batches FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "slh_contacts_select" ON public.contacts;
DROP POLICY IF EXISTS "slh_contacts_insert" ON public.contacts;
DROP POLICY IF EXISTS "slh_contacts_update" ON public.contacts;
DROP POLICY IF EXISTS "slh_contacts_delete" ON public.contacts;
CREATE POLICY "slh_contacts_select" ON public.contacts FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "slh_contacts_insert" ON public.contacts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_contacts_update" ON public.contacts FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_contacts_delete" ON public.contacts FOR DELETE TO authenticated USING (auth.uid() = user_id);
