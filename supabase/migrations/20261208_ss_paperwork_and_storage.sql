-- ==============================================================================
-- Social Security Paperwork: Private Storage Bucket (ss-paperwork) + ss_documents
-- Safe to re-run: IF NOT EXISTS, ON CONFLICT DO UPDATE, DROP POLICY IF EXISTS
-- Storage path convention: <userId>/<docId>/<filename>
-- ==============================================================================

-- 1. Private Storage Bucket: ss-paperwork (10 MB max, PDF + JPG/PNG/WebP/HEIC)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'ss-paperwork',
    'ss-paperwork',
    false,
    10485760,
    ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

-- 2. Per-user Storage Policies for ss-paperwork
DROP POLICY IF EXISTS "Users can select own ss-paperwork" ON storage.objects;
DROP POLICY IF EXISTS "Users can insert own ss-paperwork" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own ss-paperwork" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own ss-paperwork" ON storage.objects;

CREATE POLICY "Users can select own ss-paperwork"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'ss-paperwork'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can insert own ss-paperwork"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'ss-paperwork'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can update own ss-paperwork"
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'ss-paperwork'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can delete own ss-paperwork"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'ss-paperwork'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

-- 3. Table: public.ss_documents (all dates optional, per-user RLS)
CREATE TABLE IF NOT EXISTS public.ss_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title text NOT NULL,
    doc_type text,
    related_to text,
    issuer text,
    doc_date date NULL,
    received_date date NULL,
    reference_number text,
    status text DEFAULT 'To do',
    action_due date NULL,
    tags jsonb DEFAULT '[]'::jsonb,
    notes text,
    file_path text,
    file_name text,
    file_type text,
    file_size bigint,
    page_count integer DEFAULT 1,
    linked_correspondence_ids jsonb DEFAULT '[]'::jsonb,
    linked_medicare_item_ids jsonb DEFAULT '[]'::jsonb,
    linked_task_ids jsonb DEFAULT '[]'::jsonb,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);

-- Ensure optional link columns exist if table was created earlier
ALTER TABLE public.ss_documents ADD COLUMN IF NOT EXISTS linked_correspondence_ids jsonb DEFAULT '[]'::jsonb;
ALTER TABLE public.ss_documents ADD COLUMN IF NOT EXISTS linked_medicare_item_ids jsonb DEFAULT '[]'::jsonb;
ALTER TABLE public.ss_documents ADD COLUMN IF NOT EXISTS linked_task_ids jsonb DEFAULT '[]'::jsonb;

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_ss_documents_user_id ON public.ss_documents(user_id);
CREATE INDEX IF NOT EXISTS idx_ss_documents_doc_type ON public.ss_documents(doc_type);

-- 5. Row Level Security on public.ss_documents
ALTER TABLE public.ss_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own ss_documents" ON public.ss_documents;
DROP POLICY IF EXISTS "Users can insert own ss_documents" ON public.ss_documents;
DROP POLICY IF EXISTS "Users can update own ss_documents" ON public.ss_documents;
DROP POLICY IF EXISTS "Users can delete own ss_documents" ON public.ss_documents;

CREATE POLICY "Users can select own ss_documents"
ON public.ss_documents FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own ss_documents"
ON public.ss_documents FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own ss_documents"
ON public.ss_documents FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own ss_documents"
ON public.ss_documents FOR DELETE TO authenticated
USING (auth.uid() = user_id);
