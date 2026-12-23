# SecureLifeHub — All SQL Migrations In Order (Idempotent Reference)

> **Notice:** This document concatenates all 41 SQL files in `supabase/migrations/` in chronological order (no database changes were executed by the generator).
> On a fresh Supabase project, run each block top-to-bottom. Most migrations use `IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `DROP POLICY IF EXISTS`, and `CREATE OR REPLACE FUNCTION`.
> On an existing project, run only the migrations not yet applied, and finish with `NOTIFY pgrst, 'reload schema';`.

## Ordered Index

1. `20261122_doctor_visit_hub.sql`
2. `20261122_google_calendar_tokens.sql`
3. `20261122_health_attachments_storage.sql`
4. `20261122_health_hub_audit_complete.sql`
5. `20261122_medical_facilities.sql`
6. `20261122_visit_hub_updates.sql`
7. `20261126_health_hub_flexible_dropdowns_and_dates.sql`
8. `20261127_lab_results.sql`
9. `20261129_app_settings.sql`
10. `20261129_snapshot_profile_customization.sql`
11. `20261130_health_issues.sql`
12. `20261208_ss_paperwork_and_storage.sql`
13. `20261209_user_isolation_admin_and_app_access.sql`
14. `20261211_contacts_app.sql`
15. `20261211_sticky_notes_source_tracking.sql`
16. `20261211_todo_app.sql`
17. `20261214_ag_tracker_sync.sql`
18. `20261214_med_day_notes.sql`
19. `20261214_pillbox.sql`
20. `20261214_pillbox_v2.sql`
21. `20261215_egress_monitor.sql`
22. `20261216_app_dev_journal_data.sql`
23. `20261216_pillbox_sync.sql`
24. `20261217_slh_app_map.sql`
25. `20261218_home_automation_items.sql`
26. `20261218_home_info_text_only.sql`
27. `20261218_my_notes_health_issues_templates.sql`
28. `20261219_admin_account_actions_audit.sql`
29. `20261219_admin_notes_receipts.sql`
30. `20261219_admin_user_activity_panel.sql`
31. `20261219_admin_user_flags_and_dedupe.sql`
32. `20261219_fix_admin_summary_ambiguous_user_id.sql`
33. `20261219_readable_emails_directory.sql`
34. `20261219_user_app_access.sql`
35. `20261220_showcase_memories_paintings.sql`
36. `20261221_showcase_admin_only_rls.sql`
37. `20261222_showcase_settings.sql`
38. `20261223_lab_aliases_index.sql`
39. `20261224_calendar_local_events.sql`
40. `20261225_todo_google_tasks_sync.sql`
41. `ADD_EGRESS_SNAPSHOT.sql`

---

## 1. 20261122_doctor_visit_hub.sql

```sql
-- ==============================================================================
-- Doctor Visit Hub - Supabase Database Migration
-- Creates tables for Health Notes, Letters, Referrals, Questions, Profile, and Prep Items
-- ==============================================================================

-- 1. HEALTH PROFILE (Single editable profile block per user)
CREATE TABLE IF NOT EXISTS public.health_profile (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    allergies TEXT DEFAULT '',
    conditions TEXT DEFAULT '',
    insurance_provider TEXT DEFAULT '',
    insurance_id TEXT DEFAULT '',
    emergency_contact_name TEXT DEFAULT '',
    emergency_contact_phone TEXT DEFAULT '',
    emergency_contact_relation TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.health_profile ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own health profile" 
    ON public.health_profile FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health profile" 
    ON public.health_profile FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health profile" 
    ON public.health_profile FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health profile" 
    ON public.health_profile FOR DELETE USING (auth.uid() = user_id);

-- 2. HEALTH PREP ITEMS (Checklist items per visit/appointment or general)
CREATE TABLE IF NOT EXISTS public.health_prep_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    completed BOOLEAN DEFAULT false NOT NULL,
    sort_order INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.health_prep_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own health prep items" 
    ON public.health_prep_items FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health prep items" 
    ON public.health_prep_items FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health prep items" 
    ON public.health_prep_items FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health prep items" 
    ON public.health_prep_items FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS health_prep_items_user_id_idx ON public.health_prep_items(user_id);
CREATE INDEX IF NOT EXISTS health_prep_items_visit_id_idx ON public.health_prep_items(visit_id);

-- 3. HEALTH QUESTIONS (Questions for doctor, unanswered carry forward)
CREATE TABLE IF NOT EXISTS public.health_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answered BOOLEAN DEFAULT false NOT NULL,
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    doctor_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    answer_notes TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.health_questions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own health questions" 
    ON public.health_questions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health questions" 
    ON public.health_questions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health questions" 
    ON public.health_questions FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health questions" 
    ON public.health_questions FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS health_questions_user_id_idx ON public.health_questions(user_id);
CREATE INDEX IF NOT EXISTS health_questions_doctor_id_idx ON public.health_questions(doctor_id);
CREATE INDEX IF NOT EXISTS health_questions_visit_id_idx ON public.health_questions(visit_id);

-- 4. HEALTH NOTES (Dedicated health notes, filterable by doctor)
CREATE TABLE IF NOT EXISTS public.health_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    date DATE DEFAULT CURRENT_DATE NOT NULL,
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    doctor_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.health_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own health notes" 
    ON public.health_notes FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health notes" 
    ON public.health_notes FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health notes" 
    ON public.health_notes FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health notes" 
    ON public.health_notes FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS health_notes_user_id_idx ON public.health_notes(user_id);
CREATE INDEX IF NOT EXISTS health_notes_doctor_id_idx ON public.health_notes(doctor_id);
CREATE INDEX IF NOT EXISTS health_notes_visit_id_idx ON public.health_notes(visit_id);

-- 5. HEALTH LETTERS (Doctor letters with optional attachment)
CREATE TABLE IF NOT EXISTS public.health_letters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    doctor_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    date DATE DEFAULT CURRENT_DATE NOT NULL,
    direction TEXT NOT NULL DEFAULT 'received' CHECK (direction IN ('sent', 'received')),
    status TEXT NOT NULL DEFAULT 'needed' CHECK (status IN ('needed', 'requested', 'received', 'sent')),
    notes TEXT DEFAULT '',
    attachment_url TEXT,
    attachment_name TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.health_letters ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own health letters" 
    ON public.health_letters FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health letters" 
    ON public.health_letters FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health letters" 
    ON public.health_letters FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health letters" 
    ON public.health_letters FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS health_letters_user_id_idx ON public.health_letters(user_id);
CREATE INDEX IF NOT EXISTS health_letters_doctor_id_idx ON public.health_letters(doctor_id);
CREATE INDEX IF NOT EXISTS health_letters_visit_id_idx ON public.health_letters(visit_id);

-- 6. HEALTH REFERRALS (Specialist referrals, linked to existing doctor records if desired)
CREATE TABLE IF NOT EXISTS public.health_referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    specialist_name TEXT NOT NULL,
    specialty TEXT DEFAULT '',
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    referred_by_doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    referred_by_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    reason TEXT DEFAULT '',
    date DATE DEFAULT CURRENT_DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'needed' CHECK (status IN ('needed', 'requested', 'scheduled', 'seen')),
    phone TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.health_referrals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own health referrals" 
    ON public.health_referrals FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health referrals" 
    ON public.health_referrals FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health referrals" 
    ON public.health_referrals FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health referrals" 
    ON public.health_referrals FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS health_referrals_user_id_idx ON public.health_referrals(user_id);
CREATE INDEX IF NOT EXISTS health_referrals_doctor_id_idx ON public.health_referrals(doctor_id);
CREATE INDEX IF NOT EXISTS health_referrals_visit_id_idx ON public.health_referrals(visit_id);
```

## 2. 20261122_google_calendar_tokens.sql

```sql
-- ==============================================================================
-- Google Calendar Integration Tokens - Supabase Database Migration
-- Stores server-side OAuth tokens with Row Level Security (RLS)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.user_google_tokens (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    expires_at BIGINT NOT NULL, -- Unix timestamp in milliseconds
    scope TEXT,
    token_type TEXT DEFAULT 'Bearer',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.user_google_tokens ENABLE ROW LEVEL SECURITY;

-- RLS policies: users can only manage their own tokens
CREATE POLICY "Users can select their own google tokens"
    ON public.user_google_tokens FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own google tokens"
    ON public.user_google_tokens FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own google tokens"
    ON public.user_google_tokens FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own google tokens"
    ON public.user_google_tokens FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS user_google_tokens_user_id_idx ON public.user_google_tokens(user_id);
```

## 3. 20261122_health_attachments_storage.sql

```sql
-- ==============================================================================
-- Health Attachments Private Storage Bucket & Per-User RLS Policies
-- Safe to re-run: ON CONFLICT DO UPDATE + DROP POLICY IF EXISTS
-- Files are stored at: <user_id>/<filename>
-- ==============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'health-attachments',
    'health-attachments',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/webp', 'image/png', 'image/gif', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/webp', 'image/png', 'image/gif', 'application/pdf'];

DROP POLICY IF EXISTS "Users can view own health attachments" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload own health attachments" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own health attachments" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own health attachments" ON storage.objects;

CREATE POLICY "Users can view own health attachments"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'health-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can upload own health attachments"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'health-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can update own health attachments"
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'health-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can delete own health attachments"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'health-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
);
```

## 4. 20261122_health_hub_audit_complete.sql

```sql
-- ==============================================================================
-- Health Hub & Doctor Visit Hub - Combined Re-Runnable Audit Migration
-- Safe to re-run: uses IF NOT EXISTS and DROP POLICY IF EXISTS before CREATE POLICY
-- ==============================================================================

-- 1. HEALTH PROFILE
CREATE TABLE IF NOT EXISTS public.health_profile (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    allergies TEXT DEFAULT '',
    conditions TEXT DEFAULT '',
    insurance_provider TEXT DEFAULT '',
    insurance_id TEXT DEFAULT '',
    emergency_contact_name TEXT DEFAULT '',
    emergency_contact_phone TEXT DEFAULT '',
    emergency_contact_relation TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);
ALTER TABLE public.health_profile ADD COLUMN IF NOT EXISTS allergies TEXT DEFAULT '';
ALTER TABLE public.health_profile ADD COLUMN IF NOT EXISTS conditions TEXT DEFAULT '';
ALTER TABLE public.health_profile ADD COLUMN IF NOT EXISTS insurance_provider TEXT DEFAULT '';
ALTER TABLE public.health_profile ADD COLUMN IF NOT EXISTS insurance_id TEXT DEFAULT '';
ALTER TABLE public.health_profile ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT DEFAULT '';
ALTER TABLE public.health_profile ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT DEFAULT '';
ALTER TABLE public.health_profile ADD COLUMN IF NOT EXISTS emergency_contact_relation TEXT DEFAULT '';
ALTER TABLE public.health_profile ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own health profile" ON public.health_profile;
DROP POLICY IF EXISTS "Users can insert their own health profile" ON public.health_profile;
DROP POLICY IF EXISTS "Users can update their own health profile" ON public.health_profile;
DROP POLICY IF EXISTS "Users can delete their own health profile" ON public.health_profile;
CREATE POLICY "Users can view their own health profile" ON public.health_profile FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health profile" ON public.health_profile FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health profile" ON public.health_profile FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health profile" ON public.health_profile FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS health_profile_user_id_idx ON public.health_profile(user_id);

-- 2. HEALTH PREP ITEMS
CREATE TABLE IF NOT EXISTS public.health_prep_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    completed BOOLEAN DEFAULT false NOT NULL,
    sort_order INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);
ALTER TABLE public.health_prep_items ADD COLUMN IF NOT EXISTS visit_id UUID REFERENCES public.vault_items(id) ON DELETE CASCADE;
ALTER TABLE public.health_prep_items ADD COLUMN IF NOT EXISTS sort_order INT DEFAULT 0 NOT NULL;
ALTER TABLE public.health_prep_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own health prep items" ON public.health_prep_items;
DROP POLICY IF EXISTS "Users can insert their own health prep items" ON public.health_prep_items;
DROP POLICY IF EXISTS "Users can update their own health prep items" ON public.health_prep_items;
DROP POLICY IF EXISTS "Users can delete their own health prep items" ON public.health_prep_items;
CREATE POLICY "Users can view their own health prep items" ON public.health_prep_items FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health prep items" ON public.health_prep_items FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health prep items" ON public.health_prep_items FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health prep items" ON public.health_prep_items FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS health_prep_items_user_id_idx ON public.health_prep_items(user_id);
CREATE INDEX IF NOT EXISTS health_prep_items_visit_id_idx ON public.health_prep_items(visit_id);

-- 3. HEALTH QUESTIONS
CREATE TABLE IF NOT EXISTS public.health_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answered BOOLEAN DEFAULT false NOT NULL,
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    doctor_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    answer_notes TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);
ALTER TABLE public.health_questions ADD COLUMN IF NOT EXISTS doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_questions ADD COLUMN IF NOT EXISTS doctor_name TEXT DEFAULT '';
ALTER TABLE public.health_questions ADD COLUMN IF NOT EXISTS visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_questions ADD COLUMN IF NOT EXISTS answer_notes TEXT DEFAULT '';
ALTER TABLE public.health_questions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own health questions" ON public.health_questions;
DROP POLICY IF EXISTS "Users can insert their own health questions" ON public.health_questions;
DROP POLICY IF EXISTS "Users can update their own health questions" ON public.health_questions;
DROP POLICY IF EXISTS "Users can delete their own health questions" ON public.health_questions;
CREATE POLICY "Users can view their own health questions" ON public.health_questions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health questions" ON public.health_questions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health questions" ON public.health_questions FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health questions" ON public.health_questions FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS health_questions_user_id_idx ON public.health_questions(user_id);
CREATE INDEX IF NOT EXISTS health_questions_doctor_id_idx ON public.health_questions(doctor_id);
CREATE INDEX IF NOT EXISTS health_questions_visit_id_idx ON public.health_questions(visit_id);

-- 4. HEALTH NOTES
CREATE TABLE IF NOT EXISTS public.health_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    date DATE DEFAULT CURRENT_DATE NOT NULL,
    date_type TEXT DEFAULT 'Other',
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    doctor_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    given_to_doctor BOOLEAN DEFAULT false NOT NULL,
    given_method TEXT,
    given_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS date_type TEXT DEFAULT 'Other';
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS doctor_name TEXT DEFAULT '';
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS given_to_doctor BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS given_method TEXT;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS given_date DATE;
ALTER TABLE public.health_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own health notes" ON public.health_notes;
DROP POLICY IF EXISTS "Users can insert their own health notes" ON public.health_notes;
DROP POLICY IF EXISTS "Users can update their own health notes" ON public.health_notes;
DROP POLICY IF EXISTS "Users can delete their own health notes" ON public.health_notes;
CREATE POLICY "Users can view their own health notes" ON public.health_notes FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health notes" ON public.health_notes FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health notes" ON public.health_notes FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health notes" ON public.health_notes FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS health_notes_user_id_idx ON public.health_notes(user_id);
CREATE INDEX IF NOT EXISTS health_notes_doctor_id_idx ON public.health_notes(doctor_id);
CREATE INDEX IF NOT EXISTS health_notes_visit_id_idx ON public.health_notes(visit_id);

-- 5. HEALTH LETTERS
CREATE TABLE IF NOT EXISTS public.health_letters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    doctor_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    date DATE DEFAULT CURRENT_DATE NOT NULL,
    date_type TEXT DEFAULT 'Other',
    direction TEXT NOT NULL DEFAULT 'received' CHECK (direction IN ('sent', 'received')),
    status TEXT NOT NULL DEFAULT 'needed' CHECK (status IN ('needed', 'requested', 'received', 'sent')),
    notes TEXT DEFAULT '',
    attachment_url TEXT,
    attachment_name TEXT,
    given_to_doctor BOOLEAN DEFAULT false NOT NULL,
    given_method TEXT,
    given_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS date_type TEXT DEFAULT 'Other';
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS doctor_name TEXT DEFAULT '';
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS attachment_url TEXT;
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS attachment_name TEXT;
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS given_to_doctor BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS given_method TEXT;
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS given_date DATE;
ALTER TABLE public.health_letters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own health letters" ON public.health_letters;
DROP POLICY IF EXISTS "Users can insert their own health letters" ON public.health_letters;
DROP POLICY IF EXISTS "Users can update their own health letters" ON public.health_letters;
DROP POLICY IF EXISTS "Users can delete their own health letters" ON public.health_letters;
CREATE POLICY "Users can view their own health letters" ON public.health_letters FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health letters" ON public.health_letters FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health letters" ON public.health_letters FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health letters" ON public.health_letters FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS health_letters_user_id_idx ON public.health_letters(user_id);
CREATE INDEX IF NOT EXISTS health_letters_doctor_id_idx ON public.health_letters(doctor_id);
CREATE INDEX IF NOT EXISTS health_letters_visit_id_idx ON public.health_letters(visit_id);

-- 6. HEALTH REFERRALS
CREATE TABLE IF NOT EXISTS public.health_referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    specialist_name TEXT NOT NULL,
    specialty TEXT DEFAULT '',
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    referred_by_doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    referred_by_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    reason TEXT DEFAULT '',
    date DATE DEFAULT CURRENT_DATE NOT NULL,
    date_type TEXT DEFAULT 'Other',
    status TEXT NOT NULL DEFAULT 'needed' CHECK (status IN ('needed', 'requested', 'scheduled', 'seen')),
    phone TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    given_to_doctor BOOLEAN DEFAULT false NOT NULL,
    given_method TEXT,
    given_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS date_type TEXT DEFAULT 'Other';
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS referred_by_doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS referred_by_name TEXT DEFAULT '';
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS given_to_doctor BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS given_method TEXT;
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS given_date DATE;
ALTER TABLE public.health_referrals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own health referrals" ON public.health_referrals;
DROP POLICY IF EXISTS "Users can insert their own health referrals" ON public.health_referrals;
DROP POLICY IF EXISTS "Users can update their own health referrals" ON public.health_referrals;
DROP POLICY IF EXISTS "Users can delete their own health referrals" ON public.health_referrals;
CREATE POLICY "Users can view their own health referrals" ON public.health_referrals FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health referrals" ON public.health_referrals FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health referrals" ON public.health_referrals FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health referrals" ON public.health_referrals FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS health_referrals_user_id_idx ON public.health_referrals(user_id);
CREATE INDEX IF NOT EXISTS health_referrals_doctor_id_idx ON public.health_referrals(doctor_id);
CREATE INDEX IF NOT EXISTS health_referrals_referred_by_doctor_id_idx ON public.health_referrals(referred_by_doctor_id);
CREATE INDEX IF NOT EXISTS health_referrals_visit_id_idx ON public.health_referrals(visit_id);

-- 7. HEALTH VISIT SUMMARIES
CREATE TABLE IF NOT EXISTS public.health_visit_summaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    summary_text TEXT NOT NULL,
    date DATE DEFAULT CURRENT_DATE NOT NULL,
    date_type TEXT DEFAULT 'Other',
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    doctor_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    given_to_doctor BOOLEAN DEFAULT false NOT NULL,
    given_method TEXT,
    given_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);
ALTER TABLE public.health_visit_summaries ADD COLUMN IF NOT EXISTS date_type TEXT DEFAULT 'Other';
ALTER TABLE public.health_visit_summaries ADD COLUMN IF NOT EXISTS doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_visit_summaries ADD COLUMN IF NOT EXISTS doctor_name TEXT DEFAULT '';
ALTER TABLE public.health_visit_summaries ADD COLUMN IF NOT EXISTS visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_visit_summaries ADD COLUMN IF NOT EXISTS given_to_doctor BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE public.health_visit_summaries ADD COLUMN IF NOT EXISTS given_method TEXT;
ALTER TABLE public.health_visit_summaries ADD COLUMN IF NOT EXISTS given_date DATE;
ALTER TABLE public.health_visit_summaries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own health visit summaries" ON public.health_visit_summaries;
DROP POLICY IF EXISTS "Users can insert their own health visit summaries" ON public.health_visit_summaries;
DROP POLICY IF EXISTS "Users can update their own health visit summaries" ON public.health_visit_summaries;
DROP POLICY IF EXISTS "Users can delete their own health visit summaries" ON public.health_visit_summaries;
CREATE POLICY "Users can view their own health visit summaries" ON public.health_visit_summaries FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own health visit summaries" ON public.health_visit_summaries FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own health visit summaries" ON public.health_visit_summaries FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own health visit summaries" ON public.health_visit_summaries FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS health_visit_summaries_user_id_idx ON public.health_visit_summaries(user_id);
CREATE INDEX IF NOT EXISTS health_visit_summaries_doctor_id_idx ON public.health_visit_summaries(doctor_id);
CREATE INDEX IF NOT EXISTS health_visit_summaries_visit_id_idx ON public.health_visit_summaries(visit_id);
CREATE INDEX IF NOT EXISTS health_visit_summaries_date_idx ON public.health_visit_summaries(date);

-- 8. VAULT_ITEMS INDEX FOR FAST HEALTH HUB QUERIES
CREATE INDEX IF NOT EXISTS vault_items_category_idx ON public.vault_items(category);
CREATE INDEX IF NOT EXISTS vault_items_user_category_idx ON public.vault_items(user_id, category);
```

## 5. 20261122_medical_facilities.sql

```sql
-- ==============================================================================
-- Medical Facilities & facility_id Links Across Health Hub Tables
-- Safe to re-run: IF NOT EXISTS + DROP POLICY IF EXISTS before CREATE POLICY
-- Note: Medical Facilities themselves are stored in public.vault_items
-- (category = 'Medical Facilities', item_metadata.is_facility = true),
-- which already has per-user RLS enabled.
-- ==============================================================================

-- 1. Add nullable facility_id and facility_name to all Doctor Visit Hub tables
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS facility_name TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS health_notes_facility_id_idx ON public.health_notes(facility_id);

ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS facility_name TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS health_letters_facility_id_idx ON public.health_letters(facility_id);

ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS facility_name TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS health_referrals_facility_id_idx ON public.health_referrals(facility_id);

ALTER TABLE public.health_questions ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_questions ADD COLUMN IF NOT EXISTS facility_name TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS health_questions_facility_id_idx ON public.health_questions(facility_id);

ALTER TABLE public.health_visit_summaries ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL;
ALTER TABLE public.health_visit_summaries ADD COLUMN IF NOT EXISTS facility_name TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS health_visit_summaries_facility_id_idx ON public.health_visit_summaries(facility_id);

-- 2. Ensure per-user RLS on vault_items (stores Medical Facilities, Doctors, Visits, Meds, Vitals)
ALTER TABLE public.vault_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own vault items" ON public.vault_items;
DROP POLICY IF EXISTS "Users can insert their own vault items" ON public.vault_items;
DROP POLICY IF EXISTS "Users can update their own vault items" ON public.vault_items;
DROP POLICY IF EXISTS "Users can delete their own vault items" ON public.vault_items;
CREATE POLICY "Users can view their own vault items" ON public.vault_items FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own vault items" ON public.vault_items FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own vault items" ON public.vault_items FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own vault items" ON public.vault_items FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS vault_items_user_category_idx ON public.vault_items(user_id, category);
```

## 6. 20261122_visit_hub_updates.sql

```sql
-- ==============================================================================
-- Doctor Visit Hub Updates
-- Adds date_type and given_to_doctor tracking to notes, letters, referrals
-- Creates health_visit_summaries table with RLS and user_id index
-- ==============================================================================

-- 1. Update health_notes
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS date_type TEXT DEFAULT 'Other';
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS given_to_doctor BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS given_method TEXT;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS given_date DATE;

-- 2. Update health_letters
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS date_type TEXT DEFAULT 'Other';
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS given_to_doctor BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS given_method TEXT;
ALTER TABLE public.health_letters ADD COLUMN IF NOT EXISTS given_date DATE;

-- 3. Update health_referrals
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS date_type TEXT DEFAULT 'Other';
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS given_to_doctor BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS given_method TEXT;
ALTER TABLE public.health_referrals ADD COLUMN IF NOT EXISTS given_date DATE;

-- 4. Create health_visit_summaries table
CREATE TABLE IF NOT EXISTS public.health_visit_summaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    summary_text TEXT NOT NULL,
    date DATE DEFAULT CURRENT_DATE NOT NULL,
    date_type TEXT DEFAULT 'Other',
    doctor_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    doctor_name TEXT DEFAULT '',
    visit_id UUID REFERENCES public.vault_items(id) ON DELETE SET NULL,
    given_to_doctor BOOLEAN DEFAULT false NOT NULL,
    given_method TEXT,
    given_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.health_visit_summaries ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'health_visit_summaries' AND policyname = 'Users can view their own health visit summaries'
    ) THEN
        CREATE POLICY "Users can view their own health visit summaries" 
            ON public.health_visit_summaries FOR SELECT USING (auth.uid() = user_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'health_visit_summaries' AND policyname = 'Users can insert their own health visit summaries'
    ) THEN
        CREATE POLICY "Users can insert their own health visit summaries" 
            ON public.health_visit_summaries FOR INSERT WITH CHECK (auth.uid() = user_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'health_visit_summaries' AND policyname = 'Users can update their own health visit summaries'
    ) THEN
        CREATE POLICY "Users can update their own health visit summaries" 
            ON public.health_visit_summaries FOR UPDATE USING (auth.uid() = user_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'health_visit_summaries' AND policyname = 'Users can delete their own health visit summaries'
    ) THEN
        CREATE POLICY "Users can delete their own health visit summaries" 
            ON public.health_visit_summaries FOR DELETE USING (auth.uid() = user_id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS health_visit_summaries_user_id_idx ON public.health_visit_summaries(user_id);
CREATE INDEX IF NOT EXISTS health_visit_summaries_doctor_id_idx ON public.health_visit_summaries(doctor_id);
CREATE INDEX IF NOT EXISTS health_visit_summaries_visit_id_idx ON public.health_visit_summaries(visit_id);
CREATE INDEX IF NOT EXISTS health_visit_summaries_date_idx ON public.health_visit_summaries(date);
```

## 7. 20261126_health_hub_flexible_dropdowns_and_dates.sql

```sql
-- ==============================================================================
-- Health Hub: Flexible Dropdowns & Optional Empty Dates (Re-runnable)
-- 1. Allow NULL (empty) dates on health_notes, health_letters, health_referrals, health_visit_summaries
-- 2. Remove CHECK constraints on health_letters.direction, health_letters.status, health_referrals.status
--    so custom dropdown values save cleanly without database rejection.
-- ==============================================================================

-- 1. Allow empty (NULL) dates
ALTER TABLE public.health_notes ALTER COLUMN date DROP NOT NULL, ALTER COLUMN date DROP DEFAULT;
ALTER TABLE public.health_letters ALTER COLUMN date DROP NOT NULL, ALTER COLUMN date DROP DEFAULT;
ALTER TABLE public.health_referrals ALTER COLUMN date DROP NOT NULL, ALTER COLUMN date DROP DEFAULT;
ALTER TABLE public.health_visit_summaries ALTER COLUMN date DROP NOT NULL, ALTER COLUMN date DROP DEFAULT;

-- 2. Remove CHECK constraints that block custom values
ALTER TABLE public.health_letters DROP CONSTRAINT IF EXISTS health_letters_direction_check;
ALTER TABLE public.health_letters DROP CONSTRAINT IF EXISTS health_letters_status_check;
ALTER TABLE public.health_referrals DROP CONSTRAINT IF EXISTS health_referrals_status_check;
```

## 8. 20261127_lab_results.sql

```sql
-- ==============================================================================
-- Lab Results Feature: Tables, Indexes, RLS Policies & Private Storage Bucket
-- Safe to re-run: IF NOT EXISTS + DROP POLICY IF EXISTS + ON CONFLICT DO UPDATE
-- ==============================================================================

-- 1. lab_reports
CREATE TABLE IF NOT EXISTS public.lab_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    lab_name TEXT NOT NULL DEFAULT 'Unknown Lab',
    patient_name TEXT,
    dob TEXT,
    specimen_id TEXT,
    ordering_physician TEXT,
    date_collected DATE,
    date_received DATE,
    date_reported DATE,
    fasting BOOLEAN,
    report_type TEXT,
    source_file_path TEXT,
    source_file_mime TEXT,
    extraction_confidence TEXT NOT NULL DEFAULT 'medium',
    summary_text TEXT,
    big_picture_json JSONB,
    panel_overviews_json JSONB,
    flagged_count INTEGER NOT NULL DEFAULT 0,
    critical_count INTEGER NOT NULL DEFAULT 0,
    total_results_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Unique (user_id, specimen_id) when specimen_id is provided
CREATE UNIQUE INDEX IF NOT EXISTS idx_lab_reports_user_specimen_unique
    ON public.lab_reports (user_id, specimen_id)
    WHERE specimen_id IS NOT NULL AND BTRIM(specimen_id) <> '';

CREATE INDEX IF NOT EXISTS idx_lab_reports_user_date
    ON public.lab_reports (user_id, date_collected DESC NULLS LAST, created_at DESC);

-- 2. lab_results
CREATE TABLE IF NOT EXISTS public.lab_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    report_id UUID NOT NULL REFERENCES public.lab_reports(id) ON DELETE CASCADE,
    test_name TEXT NOT NULL,
    normalized_test_key TEXT NOT NULL,
    panel_name TEXT NOT NULL DEFAULT 'General',
    value_numeric DOUBLE PRECISION,
    value_text TEXT NOT NULL DEFAULT '',
    comparator TEXT,
    unit TEXT NOT NULL DEFAULT '',
    reference_low DOUBLE PRECISION,
    reference_high DOUBLE PRECISION,
    reference_text TEXT NOT NULL DEFAULT '',
    lab_flag TEXT,
    flag_status TEXT NOT NULL DEFAULT 'normal',
    is_borderline BOOLEAN NOT NULL DEFAULT FALSE,
    previous_value TEXT,
    previous_date DATE,
    notes TEXT,
    is_narrative BOOLEAN NOT NULL DEFAULT FALSE,
    source_kind TEXT NOT NULL DEFAULT 'report',
    calculation_group TEXT,
    date_collected DATE,
    personalized_line TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Required composite indexes for lightweight trends and per-report fetches
CREATE INDEX IF NOT EXISTS idx_lab_results_user_test_date
    ON public.lab_results (user_id, normalized_test_key, date_collected);

CREATE INDEX IF NOT EXISTS idx_lab_results_user_report
    ON public.lab_results (user_id, report_id);

-- 3. lab_test_aliases (editable user test-name normalization map)
CREATE TABLE IF NOT EXISTS public.lab_test_aliases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    alias_name TEXT NOT NULL,
    normalized_test_key TEXT NOT NULL,
    display_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, alias_name)
);

-- 4. lab_explanations (cached generic plain-language explanations per test key)
CREATE TABLE IF NOT EXISTS public.lab_explanations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    normalized_test_key TEXT NOT NULL,
    what_it_is TEXT NOT NULL,
    what_abnormal_means TEXT NOT NULL DEFAULT '',
    factors_discussed TEXT NOT NULL DEFAULT '',
    doctor_questions JSONB NOT NULL DEFAULT '[]'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, normalized_test_key)
);

-- 5. lab_drafts (pending-review JSON drafts — never stores file bytes or base64)
CREATE TABLE IF NOT EXISTS public.lab_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL DEFAULT 'Pasted text',
    input_type TEXT NOT NULL DEFAULT 'image',
    status TEXT NOT NULL DEFAULT 'ready',
    extraction_confidence TEXT,
    needs_review_count INTEGER NOT NULL DEFAULT 0,
    date_collected DATE,
    draft_json JSONB NOT NULL DEFAULT '{}'::JSONB,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lab_drafts_user_created
    ON public.lab_drafts (user_id, date_collected ASC NULLS LAST, created_at ASC);

-- ==============================================================================
-- Row Level Security (RLS) on every table
-- ==============================================================================

ALTER TABLE public.lab_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_test_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_explanations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_drafts ENABLE ROW LEVEL SECURITY;

-- lab_reports policies
DROP POLICY IF EXISTS "Users can manage own lab_reports" ON public.lab_reports;
CREATE POLICY "Users can manage own lab_reports"
    ON public.lab_reports FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- lab_results policies
DROP POLICY IF EXISTS "Users can manage own lab_results" ON public.lab_results;
CREATE POLICY "Users can manage own lab_results"
    ON public.lab_results FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- lab_test_aliases policies
DROP POLICY IF EXISTS "Users can manage own lab_test_aliases" ON public.lab_test_aliases;
CREATE POLICY "Users can manage own lab_test_aliases"
    ON public.lab_test_aliases FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- lab_explanations policies
DROP POLICY IF EXISTS "Users can manage own lab_explanations" ON public.lab_explanations;
CREATE POLICY "Users can manage own lab_explanations"
    ON public.lab_explanations FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- lab_drafts policies
DROP POLICY IF EXISTS "Users can manage own lab_drafts" ON public.lab_drafts;
CREATE POLICY "Users can manage own lab_drafts"
    ON public.lab_drafts FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- ==============================================================================
-- Private Storage Bucket: lab-reports (10 MB max, per-user folder RLS)
-- Path format: <user_id>/<report_id>.<ext>
-- ==============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'lab-reports',
    'lab-reports',
    FALSE,
    10485760,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
    public = FALSE,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

DROP POLICY IF EXISTS "Users can view own lab reports" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload own lab reports" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own lab reports" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own lab reports" ON storage.objects;

CREATE POLICY "Users can view own lab reports"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'lab-reports'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
);

CREATE POLICY "Users can upload own lab reports"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'lab-reports'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
);

CREATE POLICY "Users can update own lab reports"
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'lab-reports'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
);

CREATE POLICY "Users can delete own lab reports"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'lab-reports'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
);
```

## 9. 20261129_app_settings.sql

```sql
-- ==============================================================================
-- App Settings Table (Calendar settings & section mapping synced per user)
-- Safe to re-run: IF NOT EXISTS + DROP POLICY IF EXISTS
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.app_settings (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    calendar_settings JSONB NOT NULL DEFAULT '{}'::JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own app_settings" ON public.app_settings;
DROP POLICY IF EXISTS "Users can insert own app_settings" ON public.app_settings;
DROP POLICY IF EXISTS "Users can update own app_settings" ON public.app_settings;
DROP POLICY IF EXISTS "Users can delete own app_settings" ON public.app_settings;

CREATE POLICY "Users can view own app_settings"
    ON public.app_settings FOR SELECT TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own app_settings"
    ON public.app_settings FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own app_settings"
    ON public.app_settings FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own app_settings"
    ON public.app_settings FOR DELETE TO authenticated
    USING (auth.uid() = user_id);
```

## 10. 20261129_snapshot_profile_customization.sql

```sql
-- Re-runnable migration: add customizable Snapshot & Profile layout and custom sections to health_profile
-- No new tables; reuses existing health_profile row (one row per user, existing RLS applies).

ALTER TABLE public.health_profile
  ADD COLUMN IF NOT EXISTS snapshot_layout JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS custom_sections JSONB NOT NULL DEFAULT '[]'::jsonb;
```

## 11. 20261130_health_issues.sql

```sql
-- Health Issues Case Tracker Schema (Re-runnable, Per-User RLS, No Alter to Existing Tables)

CREATE TABLE IF NOT EXISTS public.health_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  issue_type TEXT NOT NULL DEFAULT 'Condition',
  status TEXT NOT NULL DEFAULT 'Undiagnosed',
  started_on DATE NULL,
  started_approx BOOLEAN NOT NULL DEFAULT FALSE,
  started_text TEXT NULL,
  body_areas JSONB NOT NULL DEFAULT '[]'::jsonb,
  severity INTEGER NOT NULL DEFAULT 5,
  summary TEXT NULL,
  private BOOLEAN NOT NULL DEFAULT FALSE,
  next_step TEXT NULL,
  follow_up_on DATE NULL,
  follow_up_google_event_id TEXT NULL,
  color TEXT NOT NULL DEFAULT 'rose',
  icon TEXT NOT NULL DEFAULT 'activity',
  sort_order INTEGER NOT NULL DEFAULT 0,
  medical_history_item_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_issues_user_id ON public.health_issues(user_id);
CREATE INDEX IF NOT EXISTS idx_health_issues_status ON public.health_issues(user_id, status);

ALTER TABLE public.health_issues ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_issues_select_own" ON public.health_issues;
CREATE POLICY "health_issues_select_own" ON public.health_issues
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issues_insert_own" ON public.health_issues;
CREATE POLICY "health_issues_insert_own" ON public.health_issues
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issues_update_own" ON public.health_issues;
CREATE POLICY "health_issues_update_own" ON public.health_issues
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issues_delete_own" ON public.health_issues;
CREATE POLICY "health_issues_delete_own" ON public.health_issues
  FOR DELETE USING (auth.uid() = user_id);

-- Entries (symptom, diary, treatment, test, past_event, family_history, photo, document, specialist_note, etc. - NO CHECK on entry_type)
CREATE TABLE IF NOT EXISTS public.health_issue_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  issue_id UUID NULL REFERENCES public.health_issues(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL,
  entry_date DATE NULL,
  date_text TEXT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_issue_entries_user_id ON public.health_issue_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_health_issue_entries_issue_id ON public.health_issue_entries(issue_id);
CREATE INDEX IF NOT EXISTS idx_health_issue_entries_type ON public.health_issue_entries(user_id, entry_type);

ALTER TABLE public.health_issue_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_issue_entries_select_own" ON public.health_issue_entries;
CREATE POLICY "health_issue_entries_select_own" ON public.health_issue_entries
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_entries_insert_own" ON public.health_issue_entries;
CREATE POLICY "health_issue_entries_insert_own" ON public.health_issue_entries
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_entries_update_own" ON public.health_issue_entries;
CREATE POLICY "health_issue_entries_update_own" ON public.health_issue_entries
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_entries_delete_own" ON public.health_issue_entries;
CREATE POLICY "health_issue_entries_delete_own" ON public.health_issue_entries
  FOR DELETE USING (auth.uid() = user_id);

-- Polymorphic linking table (no foreign keys to linked items)
CREATE TABLE IF NOT EXISTS public.health_issue_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  issue_id UUID NOT NULL REFERENCES public.health_issues(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(issue_id, item_type, item_id)
);

CREATE INDEX IF NOT EXISTS idx_health_issue_links_user_id ON public.health_issue_links(user_id);
CREATE INDEX IF NOT EXISTS idx_health_issue_links_issue_id ON public.health_issue_links(issue_id);
CREATE INDEX IF NOT EXISTS idx_health_issue_links_item ON public.health_issue_links(user_id, item_type, item_id);

ALTER TABLE public.health_issue_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_issue_links_select_own" ON public.health_issue_links;
CREATE POLICY "health_issue_links_select_own" ON public.health_issue_links
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_links_insert_own" ON public.health_issue_links;
CREATE POLICY "health_issue_links_insert_own" ON public.health_issue_links
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_links_update_own" ON public.health_issue_links;
CREATE POLICY "health_issue_links_update_own" ON public.health_issue_links
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_issue_links_delete_own" ON public.health_issue_links;
CREATE POLICY "health_issue_links_delete_own" ON public.health_issue_links
  FOR DELETE USING (auth.uid() = user_id);

-- Conditions under consideration
CREATE TABLE IF NOT EXISTS public.health_condition_watch (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  condition_name TEXT NOT NULL,
  mondo_id TEXT NULL,
  medlineplus_url TEXT NULL,
  status TEXT NOT NULL DEFAULT 'I am curious',
  issue_id UUID NULL REFERENCES public.health_issues(id) ON DELETE CASCADE,
  doctor_id TEXT NULL,
  notes TEXT NULL,
  show_in_visit_mode BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_condition_watch_user_id ON public.health_condition_watch(user_id);
CREATE INDEX IF NOT EXISTS idx_health_condition_watch_issue_id ON public.health_condition_watch(issue_id);

ALTER TABLE public.health_condition_watch ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_condition_watch_select_own" ON public.health_condition_watch;
CREATE POLICY "health_condition_watch_select_own" ON public.health_condition_watch
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_condition_watch_insert_own" ON public.health_condition_watch;
CREATE POLICY "health_condition_watch_insert_own" ON public.health_condition_watch
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_condition_watch_update_own" ON public.health_condition_watch;
CREATE POLICY "health_condition_watch_update_own" ON public.health_condition_watch
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "health_condition_watch_delete_own" ON public.health_condition_watch;
CREATE POLICY "health_condition_watch_delete_own" ON public.health_condition_watch
  FOR DELETE USING (auth.uid() = user_id);
```

## 12. 20261208_ss_paperwork_and_storage.sql

```sql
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
```

## 13. 20261209_user_isolation_admin_and_app_access.sql

```sql
-- ==============================================================================
-- SLH Per-User Data Isolation, Admin Role (rberube54@gmail.com) & App Access Control
-- Safe to re-run: IF NOT EXISTS, ON CONFLICT, DROP POLICY IF EXISTS before CREATE POLICY.
-- Non-destructive: Backfills any NULL user_id rows to rberube54@gmail.com BEFORE tightening RLS.
-- Password Vault (vault_items, folders) stays strictly private per user even from admin.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. BACKFILL ANY NULL user_id ROWS TO OWNER (rberube54@gmail.com) BEFORE RLS
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_owner_id uuid;
    tbl text;
    tables_to_backfill text[] := ARRAY[
        'vault_items',
        'folders',
        'exercises',
        'gyms',
        'scheduled_workouts',
        'workouts',
        'saved_workout_templates',
        'custom_plans',
        'body_measurements',
        'health_metrics'
    ];
BEGIN
    SELECT id INTO v_owner_id
    FROM auth.users
    WHERE lower(email) = 'rberube54@gmail.com'
    LIMIT 1;

    IF v_owner_id IS NOT NULL THEN
        FOREACH tbl IN ARRAY tables_to_backfill LOOP
            IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'user_id'
            ) THEN
                EXECUTE format('UPDATE public.%I SET user_id = $1 WHERE user_id IS NULL', tbl) USING v_owner_id;
            END IF;
        END LOOP;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. PROFILES TABLE + AUTO-SYNC TRIGGER FOR NEW USERS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email text,
    username text,
    avatar_url text,
    updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Backfill profiles from auth.users (non-destructive)
INSERT INTO public.profiles (id, email, updated_at)
SELECT id, email, now()
FROM auth.users
ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    updated_at = now();

CREATE OR REPLACE FUNCTION public.handle_slh_new_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, updated_at)
    VALUES (NEW.id, NEW.email, now())
    ON CONFLICT (id) DO UPDATE SET
        email = COALESCE(EXCLUDED.email, public.profiles.email),
        updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_slh_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_slh_profile
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_slh_new_user_profile();

-- ------------------------------------------------------------------------------
-- 3. ADMIN ROLE TABLE (public.user_roles) — SERVER-SIDE ENFORCED
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_roles (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed rberube54@gmail.com as Admin
INSERT INTO public.user_roles (user_id, role, updated_at)
SELECT id, 'admin', now()
FROM auth.users
WHERE lower(email) = 'rberube54@gmail.com'
ON CONFLICT (user_id) DO UPDATE SET role = 'admin', updated_at = now();

-- Server-side helper: returns true iff the given user (default auth.uid()) is admin
CREATE OR REPLACE FUNCTION public.is_slh_admin(p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id = p_uid AND role = 'admin'
    );
$$;

-- Protect primary owner admin role from ever being removed or downgraded
CREATE OR REPLACE FUNCTION public.protect_primary_slh_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_owner_id uuid;
BEGIN
    SELECT id INTO v_owner_id FROM auth.users WHERE lower(email) = 'rberube54@gmail.com' LIMIT 1;
    IF v_owner_id IS NOT NULL THEN
        IF TG_OP = 'DELETE' AND OLD.user_id = v_owner_id THEN
            RAISE EXCEPTION 'Primary admin role cannot be removed.';
        END IF;
        IF TG_OP = 'UPDATE' AND OLD.user_id = v_owner_id AND NEW.role <> 'admin' THEN
            RAISE EXCEPTION 'Primary admin role cannot be downgraded.';
        END IF;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_primary_slh_admin ON public.user_roles;
CREATE TRIGGER trg_protect_primary_slh_admin
BEFORE UPDATE OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.protect_primary_slh_admin();

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can read own role or admin reads all" ON public.user_roles;
DROP POLICY IF EXISTS "Only admin can insert roles" ON public.user_roles;
DROP POLICY IF EXISTS "Only admin can update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Only admin can delete roles" ON public.user_roles;

CREATE POLICY "Users can read own role or admin reads all"
ON public.user_roles FOR SELECT TO authenticated
USING (auth.uid() = user_id OR public.is_slh_admin());

CREATE POLICY "Only admin can insert roles"
ON public.user_roles FOR INSERT TO authenticated
WITH CHECK (public.is_slh_admin());

CREATE POLICY "Only admin can update roles"
ON public.user_roles FOR UPDATE TO authenticated
USING (public.is_slh_admin())
WITH CHECK (public.is_slh_admin());

CREATE POLICY "Only admin can delete roles"
ON public.user_roles FOR DELETE TO authenticated
USING (public.is_slh_admin());

-- Server-side Admin User List RPC (reads only id, email, role, must_change_password, disabled)
DROP FUNCTION IF EXISTS public.get_admin_user_list(integer);
CREATE OR REPLACE FUNCTION public.get_admin_user_list(p_limit integer DEFAULT 50)
RETURNS TABLE (id uuid, email text, role text, must_change_password boolean, disabled boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    IF NOT public.is_slh_admin(auth.uid()) THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    RETURN QUERY
    SELECT
        u.id,
        COALESCE(u.email, '')::text AS email,
        COALESCE(r.role, 'user')::text AS role,
        COALESCE((u.raw_app_meta_data->>'must_change_password')::boolean, false) AS must_change_password,
        (u.banned_until IS NOT NULL AND u.banned_until > now()) AS disabled
    FROM auth.users u
    LEFT JOIN public.user_roles r ON r.user_id = u.id
    ORDER BY u.email ASC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_user_list(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_user_list(integer) TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. APP ACCESS CONTROL TABLE (public.user_app_permissions)
-- Default for any non-admin user is 'none' until explicitly granted by admin.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_app_permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    app_id text NOT NULL,
    access_level text NOT NULL DEFAULT 'none' CHECK (access_level IN ('none', 'view', 'full')),
    granted_by uuid REFERENCES auth.users(id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, app_id)
);

CREATE INDEX IF NOT EXISTS idx_user_app_permissions_user_id ON public.user_app_permissions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_app_permissions_user_app ON public.user_app_permissions(user_id, app_id);

CREATE OR REPLACE FUNCTION public.get_user_app_access(p_app_id text, p_uid uuid DEFAULT auth.uid())
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT CASE
        -- Forced password change blocks ALL apps on the server until cleared
        WHEN EXISTS (
            SELECT 1 FROM auth.users
            WHERE id = p_uid AND COALESCE((raw_app_meta_data->>'must_change_password')::boolean, false) = true
        ) THEN 'none'
        WHEN public.is_slh_admin(p_uid) THEN 'full'
        ELSE COALESCE(
            (SELECT access_level FROM public.user_app_permissions WHERE user_id = p_uid AND app_id = p_app_id),
            CASE
                WHEN p_app_id = ANY (ARRAY[
                    'passwords', 'financial-cards', 'type-subscriptions', 'type-vehicles',
                    'type-business', 'type-clients', 'type-digital-life', 'type-diary',
                    'type-goals', 'type-habits', 'type-tasks', 'type-travel',
                    'type-secure-notes', 'type-budget', 'type-bills', 'type-assets',
                    'security-audit', 'type-health-records', 'calendar', 'secure-database',
                    'type-gdft', 'type-sticky-notes'
                ]) THEN 'full'
                ELSE 'none'
            END
        )
    END;
$$;

ALTER TABLE public.user_app_permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own app permissions or admin views all" ON public.user_app_permissions;
DROP POLICY IF EXISTS "Only admin can insert app permissions" ON public.user_app_permissions;
DROP POLICY IF EXISTS "Only admin can update app permissions" ON public.user_app_permissions;
DROP POLICY IF EXISTS "Only admin can delete app permissions" ON public.user_app_permissions;

CREATE POLICY "Users can view own app permissions or admin views all"
ON public.user_app_permissions FOR SELECT TO authenticated
USING (auth.uid() = user_id OR public.is_slh_admin());

CREATE POLICY "Only admin can insert app permissions"
ON public.user_app_permissions FOR INSERT TO authenticated
WITH CHECK (public.is_slh_admin());

CREATE POLICY "Only admin can update app permissions"
ON public.user_app_permissions FOR UPDATE TO authenticated
USING (public.is_slh_admin())
WITH CHECK (public.is_slh_admin());

CREATE POLICY "Only admin can delete app permissions"
ON public.user_app_permissions FOR DELETE TO authenticated
USING (public.is_slh_admin());

-- ------------------------------------------------------------------------------
-- 5. TIGHTEN PROFILES RLS (no longer public to everyone; user sees own, admin sees all)
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public profiles are viewable by everyone." ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile or admin views all" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert their own profile." ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile." ON public.profiles;

CREATE POLICY "Users can view own profile or admin views all"
ON public.profiles FOR SELECT TO authenticated
USING (auth.uid() = id OR public.is_slh_admin());

CREATE POLICY "Users can insert their own profile."
ON public.profiles FOR INSERT TO authenticated
WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile."
ON public.profiles FOR UPDATE TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- ------------------------------------------------------------------------------
-- 6. STRICT PER-USER RLS ON PASSWORD VAULT & ALL GDFT / SLH TABLES
-- Note: vault_items & folders are strictly auth.uid() = user_id (private even from admin).
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    tbl text;
    strict_user_tables text[] := ARRAY[
        'vault_items',
        'folders',
        'exercises',
        'gyms',
        'scheduled_workouts',
        'workouts',
        'saved_workout_templates',
        'custom_plans',
        'body_measurements',
        'health_metrics'
    ];
BEGIN
    FOREACH tbl IN ARRAY strict_user_tables LOOP
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'user_id'
        ) THEN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
            EXECUTE format('DROP POLICY IF EXISTS "slh_strict_select_%s" ON public.%I', tbl, tbl);
            EXECUTE format('DROP POLICY IF EXISTS "slh_strict_insert_%s" ON public.%I', tbl, tbl);
            EXECUTE format('DROP POLICY IF EXISTS "slh_strict_update_%s" ON public.%I', tbl, tbl);
            EXECUTE format('DROP POLICY IF EXISTS "slh_strict_delete_%s" ON public.%I', tbl, tbl);

            -- Drop legacy overly-broad policies if present
            IF tbl = 'exercises' THEN
                EXECUTE 'DROP POLICY IF EXISTS "Exercises are viewable by everyone if system, or by owner." ON public.exercises';
                EXECUTE 'DROP POLICY IF EXISTS "Users can insert their own exercises." ON public.exercises';
                EXECUTE 'DROP POLICY IF EXISTS "Users can update their own exercises." ON public.exercises';
                EXECUTE 'DROP POLICY IF EXISTS "Users can delete their own exercises." ON public.exercises';
            END IF;

            EXECUTE format('CREATE POLICY "slh_strict_select_%s" ON public.%I FOR SELECT TO authenticated USING (auth.uid() = user_id)', tbl, tbl);
            EXECUTE format('CREATE POLICY "slh_strict_insert_%s" ON public.%I FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id)', tbl, tbl);
            EXECUTE format('CREATE POLICY "slh_strict_update_%s" ON public.%I FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)', tbl, tbl);
            EXECUTE format('CREATE POLICY "slh_strict_delete_%s" ON public.%I FOR DELETE TO authenticated USING (auth.uid() = user_id)', tbl, tbl);
        END IF;
    END LOOP;
END $$;
```

## 14. 20261211_contacts_app.sql

```sql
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
```

## 15. 20261211_sticky_notes_source_tracking.sql

```sql
-- ==============================================================================
-- Additive, Reversible Source-Tracking Columns for public.sticky_notes
-- Safe to re-run (IF NOT EXISTS). Does NOT modify any existing notes.
-- Existing notes keep source_app = NULL and display as "Unassigned".
--
-- BEFORE RUNNING THIS MIGRATION, back up your 3 sticky tables in Supabase:
--   Dashboard -> Table Editor -> sticky_notebooks -> Export -> Export to CSV
--   Dashboard -> Table Editor -> sticky_sections  -> Export -> Export to CSV
--   Dashboard -> Table Editor -> sticky_notes     -> Export -> Export to CSV
--
-- Verify note count BEFORE and AFTER running:
--   SELECT count(*) AS total_notes FROM public.sticky_notes;
--
-- Rollback (if ever needed):
--   ALTER TABLE public.sticky_notes
--     DROP COLUMN IF EXISTS source_app,
--     DROP COLUMN IF EXISTS source_screen,
--     DROP COLUMN IF EXISTS source_route,
--     DROP COLUMN IF EXISTS source_record_id;
-- ==============================================================================

ALTER TABLE public.sticky_notes
  ADD COLUMN IF NOT EXISTS source_app TEXT NULL,
  ADD COLUMN IF NOT EXISTS source_screen TEXT NULL,
  ADD COLUMN IF NOT EXISTS source_route TEXT NULL,
  ADD COLUMN IF NOT EXISTS source_record_id TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_sticky_notes_user_source_app
  ON public.sticky_notes (user_id, source_app);
```

## 16. 20261211_todo_app.sql

```sql
-- ==============================================================================
-- ToDo App — Additive, Re-Runnable Migration (Stages 1–3)
-- 3 new tables with strict per-user RLS (auth.uid() = user_id).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.todo_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NULL DEFAULT 'cyan',
  icon TEXT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_todo_lists_user
  ON public.todo_lists (user_id, sort_order, name);

CREATE TABLE IF NOT EXISTS public.todo_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NULL DEFAULT 'indigo',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_todo_tags_user
  ON public.todo_tags (user_id, name);

CREATE TABLE IF NOT EXISTS public.todo_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  list_id UUID NULL REFERENCES public.todo_lists(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  notes TEXT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed')),
  priority TEXT NOT NULL DEFAULT 'none' CHECK (priority IN ('none', 'low', 'medium', 'high')),
  is_starred BOOLEAN NOT NULL DEFAULT false,
  due_date DATE NULL,
  due_time TEXT NULL, -- HH:MM (24h, optional)
  reminder_at TIMESTAMPTZ NULL,
  reminded_at TIMESTAMPTZ NULL,
  recurrence JSONB NULL, -- { freq: 'daily'|'weekly'|'monthly'|'yearly', interval: 1 }
  tag_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  subtasks JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ id, title, done }]
  sort_order INT NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ NULL,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_todo_items_user_active
  ON public.todo_items (user_id, deleted_at, status, due_date);
CREATE INDEX IF NOT EXISTS idx_todo_items_user_list
  ON public.todo_items (user_id, list_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_todo_items_user_due
  ON public.todo_items (user_id, due_date) WHERE deleted_at IS NULL;

-- Strict per-user RLS
ALTER TABLE public.todo_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.todo_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.todo_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "slh_todo_lists_select" ON public.todo_lists;
DROP POLICY IF EXISTS "slh_todo_lists_insert" ON public.todo_lists;
DROP POLICY IF EXISTS "slh_todo_lists_update" ON public.todo_lists;
DROP POLICY IF EXISTS "slh_todo_lists_delete" ON public.todo_lists;
CREATE POLICY "slh_todo_lists_select" ON public.todo_lists FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "slh_todo_lists_insert" ON public.todo_lists FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_lists_update" ON public.todo_lists FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_lists_delete" ON public.todo_lists FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "slh_todo_tags_select" ON public.todo_tags;
DROP POLICY IF EXISTS "slh_todo_tags_insert" ON public.todo_tags;
DROP POLICY IF EXISTS "slh_todo_tags_update" ON public.todo_tags;
DROP POLICY IF EXISTS "slh_todo_tags_delete" ON public.todo_tags;
CREATE POLICY "slh_todo_tags_select" ON public.todo_tags FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "slh_todo_tags_insert" ON public.todo_tags FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_tags_update" ON public.todo_tags FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_tags_delete" ON public.todo_tags FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "slh_todo_items_select" ON public.todo_items;
DROP POLICY IF EXISTS "slh_todo_items_insert" ON public.todo_items;
DROP POLICY IF EXISTS "slh_todo_items_update" ON public.todo_items;
DROP POLICY IF EXISTS "slh_todo_items_delete" ON public.todo_items;
CREATE POLICY "slh_todo_items_select" ON public.todo_items FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "slh_todo_items_insert" ON public.todo_items FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_items_update" ON public.todo_items FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "slh_todo_items_delete" ON public.todo_items FOR DELETE TO authenticated USING (auth.uid() = user_id);
```

## 17. 20261214_ag_tracker_sync.sql

```sql
-- Re-runnable, additive migration for AG Account Tracker cloud sync
-- Stores per-user tracker account rows, status notes, and agent enablement.
-- Never store passwords, recovery codes, or secrets in these tables.

CREATE TABLE IF NOT EXISTS public.ag_accounts (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  tracker_id TEXT NOT NULL DEFAULT '',
  tracker_title TEXT NOT NULL DEFAULT '',
  tracker_day TEXT NOT NULL DEFAULT '',
  app_name TEXT NOT NULL DEFAULT '',
  tracker_notes TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  google_email TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  status_reason TEXT NOT NULL DEFAULT '',
  status_note TEXT NOT NULL DEFAULT '' CHECK (char_length(status_note) <= 500),
  status_note_updated_at TIMESTAMPTZ,
  status_changed_without_note BOOLEAN NOT NULL DEFAULT false,
  locked BOOLEAN NOT NULL DEFAULT false,
  disabled BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  lines_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  options_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

ALTER TABLE public.ag_accounts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_ag_accounts_user_day ON public.ag_accounts(user_id, tracker_day);
CREATE INDEX IF NOT EXISTS idx_ag_accounts_user_sort ON public.ag_accounts(user_id, sort_order);

DROP POLICY IF EXISTS "Users can view own ag accounts" ON public.ag_accounts;
CREATE POLICY "Users can view own ag accounts"
  ON public.ag_accounts
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own ag accounts" ON public.ag_accounts;
CREATE POLICY "Users can insert own ag accounts"
  ON public.ag_accounts
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own ag accounts" ON public.ag_accounts;
CREATE POLICY "Users can update own ag accounts"
  ON public.ag_accounts
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own ag accounts" ON public.ag_accounts;
CREATE POLICY "Users can delete own ag accounts"
  ON public.ag_accounts
  FOR DELETE
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.ag_account_agents (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  agent TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, account_id, agent),
  FOREIGN KEY (user_id, account_id) REFERENCES public.ag_accounts(user_id, id) ON DELETE CASCADE
);

ALTER TABLE public.ag_account_agents ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_ag_account_agents_user_account ON public.ag_account_agents(user_id, account_id);

DROP POLICY IF EXISTS "Users can view own ag account agents" ON public.ag_account_agents;
CREATE POLICY "Users can view own ag account agents"
  ON public.ag_account_agents
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own ag account agents" ON public.ag_account_agents;
CREATE POLICY "Users can insert own ag account agents"
  ON public.ag_account_agents
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own ag account agents" ON public.ag_account_agents;
CREATE POLICY "Users can update own ag account agents"
  ON public.ag_account_agents
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own ag account agents" ON public.ag_account_agents;
CREATE POLICY "Users can delete own ag account agents"
  ON public.ag_account_agents
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
```

## 18. 20261214_med_day_notes.sql

```sql
-- Re-runnable migration for Medications calendar day notes
CREATE TABLE IF NOT EXISTS public.med_day_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_date DATE NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  medication_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  private BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.med_day_notes ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_med_day_notes_user_id ON public.med_day_notes(user_id);
CREATE INDEX IF NOT EXISTS idx_med_day_notes_note_date ON public.med_day_notes(user_id, note_date);

DROP POLICY IF EXISTS "Users can view own med day notes" ON public.med_day_notes;
CREATE POLICY "Users can view own med day notes"
  ON public.med_day_notes
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own med day notes" ON public.med_day_notes;
CREATE POLICY "Users can insert own med day notes"
  ON public.med_day_notes
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own med day notes" ON public.med_day_notes;
CREATE POLICY "Users can update own med day notes"
  ON public.med_day_notes
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own med day notes" ON public.med_day_notes;
CREATE POLICY "Users can delete own med day notes"
  ON public.med_day_notes
  FOR DELETE
  USING (auth.uid() = user_id);
```

## 19. 20261214_pillbox.sql

```sql
-- Re-runnable, additive migration for Health Hub > Meds Pill Box View
-- and the fully isolated "Another Person" Pill Box.
-- No existing medication rows or tables are altered.

-- 1) User Pill Box preferences (e.g. Include Afternoon row)
CREATE TABLE IF NOT EXISTS public.pillbox_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  include_afternoon BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.pillbox_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own pillbox settings" ON public.pillbox_settings;
CREATE POLICY "Users can view own pillbox settings"
  ON public.pillbox_settings
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own pillbox settings" ON public.pillbox_settings;
CREATE POLICY "Users can insert own pillbox settings"
  ON public.pillbox_settings
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own pillbox settings" ON public.pillbox_settings;
CREATE POLICY "Users can update own pillbox settings"
  ON public.pillbox_settings
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own pillbox settings" ON public.pillbox_settings;
CREATE POLICY "Users can delete own pillbox settings"
  ON public.pillbox_settings
  FOR DELETE
  USING (auth.uid() = user_id);

-- 2) User's own Pill Box slots (links to public.vault_items with ON DELETE CASCADE; no duplicated med data)
CREATE TABLE IF NOT EXISTS public.pillbox_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  medication_id UUID NOT NULL REFERENCES public.vault_items(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  time_slot TEXT NOT NULL CHECK (time_slot IN ('morning', 'afternoon', 'night')),
  quantity TEXT NOT NULL DEFAULT '1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pillbox_slots_unique_med_day_slot UNIQUE (user_id, medication_id, day_of_week, time_slot)
);

ALTER TABLE public.pillbox_slots ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_pillbox_slots_user_id ON public.pillbox_slots(user_id);
CREATE INDEX IF NOT EXISTS idx_pillbox_slots_user_day_slot ON public.pillbox_slots(user_id, day_of_week, time_slot);
CREATE INDEX IF NOT EXISTS idx_pillbox_slots_medication_id ON public.pillbox_slots(medication_id);

DROP POLICY IF EXISTS "Users can view own pillbox slots" ON public.pillbox_slots;
CREATE POLICY "Users can view own pillbox slots"
  ON public.pillbox_slots
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own pillbox slots" ON public.pillbox_slots;
CREATE POLICY "Users can insert own pillbox slots"
  ON public.pillbox_slots
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own pillbox slots" ON public.pillbox_slots;
CREATE POLICY "Users can update own pillbox slots"
  ON public.pillbox_slots
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own pillbox slots" ON public.pillbox_slots;
CREATE POLICY "Users can delete own pillbox slots"
  ON public.pillbox_slots
  FOR DELETE
  USING (auth.uid() = user_id);

-- 3) Isolated "Another Person" Pill Box tables
-- HARD ISOLATION: zero foreign keys to vault_items, health_profile, health_notes, or any user health table.
CREATE TABLE IF NOT EXISTS public.pillbox_other_people (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL CHECK (char_length(trim(nickname)) > 0 AND char_length(nickname) <= 40),
  include_afternoon BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.pillbox_other_people ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_pillbox_other_people_user_id ON public.pillbox_other_people(user_id);

DROP POLICY IF EXISTS "Users can view own pillbox other people" ON public.pillbox_other_people;
CREATE POLICY "Users can view own pillbox other people"
  ON public.pillbox_other_people
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own pillbox other people" ON public.pillbox_other_people;
CREATE POLICY "Users can insert own pillbox other people"
  ON public.pillbox_other_people
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own pillbox other people" ON public.pillbox_other_people;
CREATE POLICY "Users can update own pillbox other people"
  ON public.pillbox_other_people
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own pillbox other people" ON public.pillbox_other_people;
CREATE POLICY "Users can delete own pillbox other people"
  ON public.pillbox_other_people
  FOR DELETE
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.pillbox_other_pills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.pillbox_other_people(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0 AND char_length(name) <= 120),
  strength TEXT NOT NULL DEFAULT '',
  shape TEXT NOT NULL DEFAULT 'round',
  primary_color TEXT NOT NULL DEFAULT '#FFFFFF',
  secondary_color TEXT,
  imprint TEXT,
  default_quantity TEXT NOT NULL DEFAULT '1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.pillbox_other_pills ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_pillbox_other_pills_user_id ON public.pillbox_other_pills(user_id);
CREATE INDEX IF NOT EXISTS idx_pillbox_other_pills_person_id ON public.pillbox_other_pills(person_id);

DROP POLICY IF EXISTS "Users can view own pillbox other pills" ON public.pillbox_other_pills;
CREATE POLICY "Users can view own pillbox other pills"
  ON public.pillbox_other_pills
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own pillbox other pills" ON public.pillbox_other_pills;
CREATE POLICY "Users can insert own pillbox other pills"
  ON public.pillbox_other_pills
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.pillbox_other_people p
      WHERE p.id = person_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own pillbox other pills" ON public.pillbox_other_pills;
CREATE POLICY "Users can update own pillbox other pills"
  ON public.pillbox_other_pills
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.pillbox_other_people p
      WHERE p.id = person_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own pillbox other pills" ON public.pillbox_other_pills;
CREATE POLICY "Users can delete own pillbox other pills"
  ON public.pillbox_other_pills
  FOR DELETE
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.pillbox_other_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.pillbox_other_people(id) ON DELETE CASCADE,
  other_pill_id UUID NOT NULL REFERENCES public.pillbox_other_pills(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  time_slot TEXT NOT NULL CHECK (time_slot IN ('morning', 'afternoon', 'night')),
  quantity TEXT NOT NULL DEFAULT '1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pillbox_other_slots_unique_pill_day_slot UNIQUE (person_id, other_pill_id, day_of_week, time_slot)
);

ALTER TABLE public.pillbox_other_slots ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_pillbox_other_slots_user_id ON public.pillbox_other_slots(user_id);
CREATE INDEX IF NOT EXISTS idx_pillbox_other_slots_person_id ON public.pillbox_other_slots(person_id);
CREATE INDEX IF NOT EXISTS idx_pillbox_other_slots_pill_id ON public.pillbox_other_slots(other_pill_id);

DROP POLICY IF EXISTS "Users can view own pillbox other slots" ON public.pillbox_other_slots;
CREATE POLICY "Users can view own pillbox other slots"
  ON public.pillbox_other_slots
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own pillbox other slots" ON public.pillbox_other_slots;
CREATE POLICY "Users can insert own pillbox other slots"
  ON public.pillbox_other_slots
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.pillbox_other_people p
      WHERE p.id = person_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own pillbox other slots" ON public.pillbox_other_slots;
CREATE POLICY "Users can update own pillbox other slots"
  ON public.pillbox_other_slots
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.pillbox_other_people p
      WHERE p.id = person_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own pillbox other slots" ON public.pillbox_other_slots;
CREATE POLICY "Users can delete own pillbox other slots"
  ON public.pillbox_other_slots
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
```

## 20. 20261214_pillbox_v2.sql

```sql
-- Re-runnable, additive migration for Weekly Pill Box v2
-- Adds row_order, show_interaction_warnings, med_snapshot to pillbox_settings
-- and creates pillbox_layouts for named layout snapshots.

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS row_order TEXT NOT NULL DEFAULT 'morning_first'
    CHECK (row_order IN ('morning_first', 'night_first'));

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS show_interaction_warnings BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS med_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.pillbox_layouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0 AND char_length(name) <= 80),
  saved_date DATE NOT NULL DEFAULT CURRENT_DATE,
  include_afternoon BOOLEAN NOT NULL DEFAULT false,
  row_order TEXT NOT NULL DEFAULT 'morning_first' CHECK (row_order IN ('morning_first', 'night_first')),
  slots_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.pillbox_layouts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_pillbox_layouts_user_id ON public.pillbox_layouts(user_id);

DROP POLICY IF EXISTS "Users can view own pillbox layouts" ON public.pillbox_layouts;
CREATE POLICY "Users can view own pillbox layouts"
  ON public.pillbox_layouts
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own pillbox layouts" ON public.pillbox_layouts;
CREATE POLICY "Users can insert own pillbox layouts"
  ON public.pillbox_layouts
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own pillbox layouts" ON public.pillbox_layouts;
CREATE POLICY "Users can update own pillbox layouts"
  ON public.pillbox_layouts
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own pillbox layouts" ON public.pillbox_layouts;
CREATE POLICY "Users can delete own pillbox layouts"
  ON public.pillbox_layouts
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
```

## 21. 20261215_egress_monitor.sql

```sql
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
```

## 22. 20261216_app_dev_journal_data.sql

```sql
-- Re-runnable, idempotent migration for App Dev Journal cross-device cloud sync.
-- Creates public.app_dev_journal_data queried by components/app-dev-journal/sync/journalSync.ts.
-- Strict per-user RLS (auth.uid() = user_id) and incremental sync index on (user_id, updated_at).

CREATE TABLE IF NOT EXISTS public.app_dev_journal_data (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key TEXT NOT NULL CHECK (char_length(trim(key)) > 0 AND char_length(key) <= 120),
  value TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT app_dev_journal_data_user_key_unique UNIQUE (user_id, key)
);

ALTER TABLE public.app_dev_journal_data ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_app_dev_journal_data_user_id
  ON public.app_dev_journal_data(user_id);

CREATE INDEX IF NOT EXISTS idx_app_dev_journal_data_user_updated
  ON public.app_dev_journal_data(user_id, updated_at);

DROP POLICY IF EXISTS "Users can view own dev journal data" ON public.app_dev_journal_data;
CREATE POLICY "Users can view own dev journal data"
  ON public.app_dev_journal_data
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own dev journal data" ON public.app_dev_journal_data;
CREATE POLICY "Users can insert own dev journal data"
  ON public.app_dev_journal_data
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own dev journal data" ON public.app_dev_journal_data;
CREATE POLICY "Users can update own dev journal data"
  ON public.app_dev_journal_data
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own dev journal data" ON public.app_dev_journal_data;
CREATE POLICY "Users can delete own dev journal data"
  ON public.app_dev_journal_data
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
```

## 23. 20261216_pillbox_sync.sql

```sql
-- Re-runnable, additive migration for Weekly Pill Box cross-device sync
-- Adds optional view-preference sync columns to pillbox_settings,
-- updated_at to pillbox_layouts, weekly_taken_map to pillbox_other_people,
-- and (user_id, updated_at) indexes for low-egress incremental fetches.
-- All tables already have RLS restricted to auth.uid() = user_id.

-- 1) Optional view-preference sync columns on pillbox_settings
ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS sync_view_prefs BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS last_subview TEXT
    CHECK (last_subview IS NULL OR last_subview IN ('organizer', 'grid'));

ALTER TABLE public.pillbox_settings
  ADD COLUMN IF NOT EXISTS recent_med_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2) updated_at on pillbox_layouts for last-write-wins & incremental sync
ALTER TABLE public.pillbox_layouts
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- 3) Cross-device weekly check-off map for isolated Another Person boxes
ALTER TABLE public.pillbox_other_people
  ADD COLUMN IF NOT EXISTS weekly_taken_map JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 4) Incremental sync indexes (updated_at > last_synced)
CREATE INDEX IF NOT EXISTS idx_pillbox_slots_user_updated
  ON public.pillbox_slots(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_pillbox_layouts_user_updated
  ON public.pillbox_layouts(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_pillbox_other_people_user_updated
  ON public.pillbox_other_people(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_pillbox_other_pills_user_updated
  ON public.pillbox_other_pills(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_pillbox_other_slots_user_updated
  ON public.pillbox_other_slots(user_id, updated_at);

NOTIFY pgrst, 'reload schema';
```

## 24. 20261217_slh_app_map.sql

```sql
-- Re-runnable, idempotent migration for Admin-only "SLH App Map" inside App Dev Journal.
-- Creates public.app_admins, public.is_slh_app_admin(), public.slh_app_map, and public.slh_app_map_log.
-- Strict RLS on every table: NO user_metadata or email-claim checks; admin membership is server-enforced via app_admins.

-- 1. Admin membership table (only writable via SQL Editor / service role; authenticated users have SELECT own row only)
CREATE TABLE IF NOT EXISTS public.app_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own admin row" ON public.app_admins;
CREATE POLICY "Users can view own admin row"
  ON public.app_admins
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Explicitly ensure no insert/update/delete policies exist for authenticated users
DROP POLICY IF EXISTS "Admins insert" ON public.app_admins;
DROP POLICY IF EXISTS "Admins update" ON public.app_admins;
DROP POLICY IF EXISTS "Admins delete" ON public.app_admins;

-- 2. SECURITY DEFINER helper function checking app_admins membership with safe search_path
CREATE OR REPLACE FUNCTION public.is_slh_app_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.app_admins
    WHERE user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_slh_app_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_slh_app_admin() TO authenticated;

-- 3. SLH App Map records table (isolated from App Dev Journal projects and Vault items)
CREATE TABLE IF NOT EXISTS public.slh_app_map (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  registry_id TEXT,
  parent_id UUID NULL REFERENCES public.slh_app_map(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'app' CHECK (kind IN ('app', 'sub-app', 'dashboard-card')),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  route TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  help_section TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Stable',
  summary TEXT NOT NULL DEFAULT '',
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  files JSONB NOT NULL DEFAULT '[]'::jsonb,
  tables JSONB NOT NULL DEFAULT '[]'::jsonb,
  settings_help JSONB NOT NULL DEFAULT '[]'::jsonb,
  known_issues TEXT NOT NULL DEFAULT '',
  todo TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '',
  last_commit TEXT NULL,
  retired BOOLEAN NOT NULL DEFAULT false,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT slh_app_map_user_registry_unique UNIQUE (user_id, registry_id)
);

ALTER TABLE public.slh_app_map ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_slh_app_map_user_id ON public.slh_app_map(user_id);
CREATE INDEX IF NOT EXISTS idx_slh_app_map_parent_id ON public.slh_app_map(parent_id);
CREATE INDEX IF NOT EXISTS idx_slh_app_map_registry_id ON public.slh_app_map(registry_id);

DROP POLICY IF EXISTS "Admin select own slh_app_map" ON public.slh_app_map;
CREATE POLICY "Admin select own slh_app_map"
  ON public.slh_app_map
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin insert own slh_app_map" ON public.slh_app_map;
CREATE POLICY "Admin insert own slh_app_map"
  ON public.slh_app_map
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin update own slh_app_map" ON public.slh_app_map;
CREATE POLICY "Admin update own slh_app_map"
  ON public.slh_app_map
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin())
  WITH CHECK (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin delete own slh_app_map" ON public.slh_app_map;
CREATE POLICY "Admin delete own slh_app_map"
  ON public.slh_app_map
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin());

-- 4. SLH App Map changelog table
CREATE TABLE IF NOT EXISTS public.slh_app_map_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  record_id UUID NOT NULL REFERENCES public.slh_app_map(id) ON DELETE CASCADE,
  entry_date DATE NOT NULL DEFAULT current_date,
  text TEXT NOT NULL CHECK (char_length(trim(text)) > 0),
  commit TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.slh_app_map_log ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_slh_app_map_log_user_id ON public.slh_app_map_log(user_id);
CREATE INDEX IF NOT EXISTS idx_slh_app_map_log_record_id ON public.slh_app_map_log(record_id);

DROP POLICY IF EXISTS "Admin select own slh_app_map_log" ON public.slh_app_map_log;
CREATE POLICY "Admin select own slh_app_map_log"
  ON public.slh_app_map_log
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin insert own slh_app_map_log" ON public.slh_app_map_log;
CREATE POLICY "Admin insert own slh_app_map_log"
  ON public.slh_app_map_log
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin update own slh_app_map_log" ON public.slh_app_map_log;
CREATE POLICY "Admin update own slh_app_map_log"
  ON public.slh_app_map_log
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin())
  WITH CHECK (auth.uid() = user_id AND public.is_slh_app_admin());

DROP POLICY IF EXISTS "Admin delete own slh_app_map_log" ON public.slh_app_map_log;
CREATE POLICY "Admin delete own slh_app_map_log"
  ON public.slh_app_map_log
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_slh_app_admin());

NOTIFY pgrst, 'reload schema';
```

## 25. 20261218_home_automation_items.sql

```sql
-- Additive, re-runnable migration for Home Automation (devices, scenes, maintenance reminders).
-- Run once in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.home_automation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('device', 'scene', 'maintenance')),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_home_automation_items_user_kind
  ON public.home_automation_items (user_id, kind);

ALTER TABLE public.home_automation_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own home automation items" ON public.home_automation_items;
CREATE POLICY "Users can view own home automation items"
  ON public.home_automation_items FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own home automation items" ON public.home_automation_items;
CREATE POLICY "Users can insert own home automation items"
  ON public.home_automation_items FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own home automation items" ON public.home_automation_items;
CREATE POLICY "Users can update own home automation items"
  ON public.home_automation_items FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own home automation items" ON public.home_automation_items;
CREATE POLICY "Users can delete own home automation items"
  ON public.home_automation_items FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
```

## 26. 20261218_home_info_text_only.sql

```sql
-- Additive, re-runnable migration extending home_automation_items for Home Info (text-only).
-- Safe to run after 20261218_home_automation_items.sql.

ALTER TABLE public.home_automation_items
  DROP CONSTRAINT IF EXISTS home_automation_items_kind_check;

ALTER TABLE public.home_automation_items
  ADD CONSTRAINT home_automation_items_kind_check
  CHECK (kind IN ('device', 'scene', 'maintenance', 'info'));

NOTIFY pgrst, 'reload schema';
```

## 27. 20261218_my_notes_health_issues_templates.sql

```sql
-- Additive, re-runnable migration for:
--   1. My Notes standalone fields (note_type, tags, issue_id) on health_notes
--   2. Health Issues long write-up, custom fields, and visible sections on health_issues
--   3. Health Issue Starter Templates table (health_issue_templates) with per-user RLS
--
-- Safe to re-run multiple times in Supabase SQL Editor.

-- 1. health_notes additive columns
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS note_type text;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS tags jsonb DEFAULT '[]'::jsonb;
ALTER TABLE public.health_notes ADD COLUMN IF NOT EXISTS issue_id uuid;
CREATE INDEX IF NOT EXISTS idx_health_notes_user_id ON public.health_notes (user_id);
CREATE INDEX IF NOT EXISTS idx_health_notes_issue_id ON public.health_notes (issue_id);

-- 2. health_issues additive columns
ALTER TABLE public.health_issues ADD COLUMN IF NOT EXISTS full_writeup text;
ALTER TABLE public.health_issues ADD COLUMN IF NOT EXISTS custom_fields jsonb DEFAULT '[]'::jsonb;
ALTER TABLE public.health_issues ADD COLUMN IF NOT EXISTS visible_sections jsonb;

-- 3. health_issue_templates table (per-user starter templates)
CREATE TABLE IF NOT EXISTS public.health_issue_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  issue_type text DEFAULT 'Condition',
  status text DEFAULT 'Under investigation',
  started_text text,
  body_areas jsonb DEFAULT '[]'::jsonb,
  default_symptoms jsonb DEFAULT '[]'::jsonb,
  default_questions jsonb DEFAULT '[]'::jsonb,
  default_treatments jsonb DEFAULT '[]'::jsonb,
  default_tests jsonb DEFAULT '[]'::jsonb,
  custom_fields jsonb DEFAULT '[]'::jsonb,
  visible_sections jsonb,
  summary_skeleton text,
  color text DEFAULT 'blue',
  icon text DEFAULT 'activity',
  sort_order integer DEFAULT 0,
  is_hidden boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_health_issue_templates_user_id
  ON public.health_issue_templates (user_id);

ALTER TABLE public.health_issue_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own issue templates" ON public.health_issue_templates;
CREATE POLICY "Users can view own issue templates"
  ON public.health_issue_templates FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own issue templates" ON public.health_issue_templates;
CREATE POLICY "Users can insert own issue templates"
  ON public.health_issue_templates FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own issue templates" ON public.health_issue_templates;
CREATE POLICY "Users can update own issue templates"
  ON public.health_issue_templates FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own issue templates" ON public.health_issue_templates;
CREATE POLICY "Users can delete own issue templates"
  ON public.health_issue_templates FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
```

## 28. 20261219_admin_account_actions_audit.sql

```sql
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
```

## 29. 20261219_admin_notes_receipts.sql

```sql
-- Admin Panel: Friendly Warning Messages, Note Receipts & Sent Notes List
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- 1. Additive nullable columns on admin_user_notes
ALTER TABLE public.admin_user_notes
  ADD COLUMN IF NOT EXISTS kind text CHECK (kind IN ('warning', 'info', 'welcome')),
  ADD COLUMN IF NOT EXISTS trigger_reason text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS notify_admin_on_read boolean DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_admin_user_notes_created_by_date
  ON public.admin_user_notes(created_by, created_at DESC);

-- 2. Replace admin_user_summary to also return last_warning_at & last_warning_read_at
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
  last_warning_read_at timestamptz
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
    ) AS last_warning_read_at
  FROM auth.users u
  LEFT JOIN public.admin_user_size_cache sc ON sc.user_id = u.id
  LEFT JOIN public.admin_user_flags f ON f.user_id = u.id
  ORDER BY u.last_sign_in_at DESC NULLS LAST, u.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_summary(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_user_summary(boolean) TO authenticated;

-- 3. Admin-only Sent notes list (LIMIT 25, newest first)
CREATE OR REPLACE FUNCTION public.admin_sent_notes(p_limit integer DEFAULT 25)
RETURNS TABLE (
  id uuid,
  to_user_id uuid,
  to_email text,
  message text,
  severity text,
  kind text,
  trigger_reason text,
  created_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  dismissed_at timestamptz,
  notify_admin_on_read boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    n.id,
    n.to_user_id,
    coalesce(u.email::text, n.to_user_id::text) AS to_email,
    n.message,
    n.severity,
    coalesce(n.kind, n.severity) AS kind,
    n.trigger_reason,
    n.created_at,
    coalesce(n.delivered_at, n.created_at) AS delivered_at,
    n.read_at,
    n.dismissed_at,
    coalesce(n.notify_admin_on_read, false) AS notify_admin_on_read
  FROM public.admin_user_notes n
  LEFT JOIN auth.users u ON u.id = n.to_user_id
  WHERE n.created_by = 'admin'
  ORDER BY n.created_at DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 25), 1), 25);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_sent_notes(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_sent_notes(integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
```

## 30. 20261219_admin_user_activity_panel.sql

```sql
-- Admin User Activity, Usage & Notes Panel (strict egress, metadata only)
-- Idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- 1. Strict admin check: exact email match AND confirmed email in auth.users
CREATE OR REPLACE FUNCTION public.is_admin_panel_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND lower(coalesce(auth.jwt()->>'email', '')) = 'rberube54@gmail.com'
      AND lower(coalesce(u.email, '')) = 'rberube54@gmail.com'
      AND u.email_confirmed_at IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin_panel_owner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin_panel_owner() TO authenticated;

-- 2. Metadata-only tables (NO content fields: no titles, text, vault, health or finance values)

CREATE TABLE IF NOT EXISTS public.user_activity_daily (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT CURRENT_DATE,
  app_id text NOT NULL,
  opens integer NOT NULL DEFAULT 0 CHECK (opens >= 0),
  est_egress_kb integer NOT NULL DEFAULT 0 CHECK (est_egress_kb >= 0),
  writes integer NOT NULL DEFAULT 0 CHECK (writes >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day, app_id)
);

CREATE INDEX IF NOT EXISTS idx_user_activity_daily_day ON public.user_activity_daily(day DESC);
CREATE INDEX IF NOT EXISTS idx_user_activity_daily_user_day ON public.user_activity_daily(user_id, day DESC);

CREATE TABLE IF NOT EXISTS public.user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  device_type text NOT NULL CHECK (device_type IN ('phone', 'tablet', 'desktop')),
  app_build text NOT NULL DEFAULT 'unknown'
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_started ON public.user_sessions(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_user_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  to_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  message text NOT NULL CHECK (char_length(message) > 0 AND char_length(message) <= 500),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'important')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  dismissed_at timestamptz,
  created_by text NOT NULL DEFAULT 'admin' CHECK (created_by IN ('admin', 'user'))
);

CREATE INDEX IF NOT EXISTS idx_admin_user_notes_to_user ON public.admin_user_notes(to_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_user_notes_unread ON public.admin_user_notes(to_user_id) WHERE read_at IS NULL AND dismissed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.admin_panel_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  monitoring_enabled boolean NOT NULL DEFAULT true,
  mode text NOT NULL DEFAULT 'on_demand' CHECK (mode IN ('on_demand', 'live')),
  collect_usage boolean NOT NULL DEFAULT true,
  notes_enabled boolean NOT NULL DEFAULT true,
  daily_check_cap integer NOT NULL DEFAULT 2 CHECK (daily_check_cap BETWEEN 1 AND 10),
  checks_today integer NOT NULL DEFAULT 0 CHECK (checks_today >= 0),
  checks_day date NOT NULL DEFAULT CURRENT_DATE,
  last_check_at timestamptz,
  last_summary_at timestamptz,
  soft_limit_data_mb integer NOT NULL DEFAULT 50 CHECK (soft_limit_data_mb BETWEEN 5 AND 500),
  soft_limit_egress_mb integer NOT NULL DEFAULT 500 CHECK (soft_limit_egress_mb BETWEEN 10 AND 50000),
  plan_egress_gb numeric(6,2) NOT NULL DEFAULT 5.00 CHECK (plan_egress_gb > 0),
  inactive_days integer NOT NULL DEFAULT 30 CHECK (inactive_days BETWEEN 7 AND 365),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.admin_panel_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_user_size_cache (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  total_kb integer NOT NULL DEFAULT 0,
  app_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  app_sizes_kb jsonb NOT NULL DEFAULT '{}'::jsonb,
  computed_at timestamptz NOT NULL DEFAULT now()
);

-- 3. RLS Policies
ALTER TABLE public.user_activity_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_user_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_panel_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_user_size_cache ENABLE ROW LEVEL SECURITY;

-- user_activity_daily
DROP POLICY IF EXISTS uad_insert_own ON public.user_activity_daily;
CREATE POLICY uad_insert_own ON public.user_activity_daily
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS uad_update_own ON public.user_activity_daily;
CREATE POLICY uad_update_own ON public.user_activity_daily
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS uad_select_admin ON public.user_activity_daily;
CREATE POLICY uad_select_admin ON public.user_activity_daily
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

-- user_sessions
DROP POLICY IF EXISTS us_insert_own ON public.user_sessions;
CREATE POLICY us_insert_own ON public.user_sessions
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS us_select_admin ON public.user_sessions;
CREATE POLICY us_select_admin ON public.user_sessions
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

-- admin_user_notes
DROP POLICY IF EXISTS aun_select_own_or_admin ON public.admin_user_notes;
CREATE POLICY aun_select_own_or_admin ON public.admin_user_notes
  FOR SELECT TO authenticated
  USING (to_user_id = auth.uid() OR from_user_id = auth.uid() OR public.is_admin_panel_owner());

DROP POLICY IF EXISTS aun_insert_admin ON public.admin_user_notes;
CREATE POLICY aun_insert_admin ON public.admin_user_notes
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_panel_owner());

DROP POLICY IF EXISTS aun_update_admin ON public.admin_user_notes;
CREATE POLICY aun_update_admin ON public.admin_user_notes
  FOR UPDATE TO authenticated
  USING (public.is_admin_panel_owner())
  WITH CHECK (public.is_admin_panel_owner());

-- admin_panel_settings: full row read/update ONLY for admin
DROP POLICY IF EXISTS aps_select_admin ON public.admin_panel_settings;
CREATE POLICY aps_select_admin ON public.admin_panel_settings
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

DROP POLICY IF EXISTS aps_update_admin ON public.admin_panel_settings;
CREATE POLICY aps_update_admin ON public.admin_panel_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin_panel_owner())
  WITH CHECK (public.is_admin_panel_owner());

-- admin_user_size_cache: admin read only
DROP POLICY IF EXISTS ausc_select_admin ON public.admin_user_size_cache;
CREATE POLICY ausc_select_admin ON public.admin_user_size_cache
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

-- 4. Minimal public flags RPC (returns ONLY 3 booleans, < 200 bytes)
CREATE OR REPLACE FUNCTION public.get_admin_panel_flags()
RETURNS TABLE (
  monitoring_enabled boolean,
  collect_usage boolean,
  notes_enabled boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT monitoring_enabled, collect_usage, notes_enabled
  FROM public.admin_panel_settings
  WHERE id = 1;
$$;

REVOKE ALL ON FUNCTION public.get_admin_panel_flags() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_panel_flags() TO authenticated;

-- 5. User note read/dismiss/reply RPCs (strictly scoped to caller's own notes)
CREATE OR REPLACE FUNCTION public.mark_user_note_read(
  p_note_id uuid,
  p_dismiss boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  UPDATE public.admin_user_notes
  SET read_at = COALESCE(read_at, now()),
      dismissed_at = CASE WHEN p_dismiss THEN COALESCE(dismissed_at, now()) ELSE dismissed_at END
  WHERE id = p_note_id
    AND to_user_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.mark_user_note_read(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_user_note_read(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.reply_to_admin_note(
  p_message text,
  p_severity text DEFAULT 'info'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_admin_id uuid;
  v_sev text;
  v_msg text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  v_msg := btrim(coalesce(p_message, ''));
  IF char_length(v_msg) = 0 OR char_length(v_msg) > 500 THEN
    RAISE EXCEPTION 'Message must be 1-500 characters';
  END IF;
  v_sev := CASE WHEN p_severity IN ('info', 'warning', 'important') THEN p_severity ELSE 'info' END;

  SELECT id INTO v_admin_id
  FROM auth.users
  WHERE lower(email) = 'rberube54@gmail.com'
    AND email_confirmed_at IS NOT NULL
  LIMIT 1;

  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'Admin recipient unavailable';
  END IF;

  INSERT INTO public.admin_user_notes (to_user_id, from_user_id, message, severity, created_by)
  VALUES (v_admin_id, auth.uid(), v_msg, v_sev, 'user');
END;
$$;

REVOKE ALL ON FUNCTION public.reply_to_admin_note(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reply_to_admin_note(text, text) TO authenticated;

-- 6. Internal helper: byte-count per user across public tables with user_id (never reads/returns content)
CREATE OR REPLACE FUNCTION public.recompute_admin_user_size_cache(p_max_age_hours integer DEFAULT 24)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, information_schema
AS $$
DECLARE
  v_latest timestamptz;
  v_tbl record;
  v_sql text;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT max(computed_at) INTO v_latest FROM public.admin_user_size_cache;
  IF v_latest IS NOT NULL AND v_latest > now() - make_interval(hours => GREATEST(1, p_max_age_hours)) THEN
    RETURN;
  END IF;

  CREATE TEMP TABLE _tmp_user_sizes (
    user_id uuid,
    app_id text,
    cnt integer,
    bytes bigint
  ) ON COMMIT DROP;

  FOR v_tbl IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'user_id'
      AND c.data_type = 'uuid'
      AND t.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('user_activity_daily', 'user_sessions', 'admin_user_notes', 'admin_user_size_cache', 'admin_panel_settings')
  LOOP
    v_sql := format(
      'INSERT INTO _tmp_user_sizes (user_id, app_id, cnt, bytes)
       SELECT user_id, %L, count(*)::int, coalesce(sum(pg_column_size(t.*)), 0)::bigint
       FROM public.%I t
       WHERE user_id IS NOT NULL
       GROUP BY user_id',
      v_tbl.table_name,
      v_tbl.table_name
    );
    BEGIN
      EXECUTE v_sql;
    EXCEPTION WHEN OTHERS THEN
      -- Skip tables with incompatible columns safely
      NULL;
    END;
  END LOOP;

  INSERT INTO public.admin_user_size_cache (user_id, total_kb, app_counts, app_sizes_kb, computed_at)
  SELECT
    u.id,
    COALESCE((SELECT round(sum(s.bytes) / 1024.0)::int FROM _tmp_user_sizes s WHERE s.user_id = u.id), 0),
    COALESCE((SELECT jsonb_object_agg(s.app_id, s.cnt) FROM _tmp_user_sizes s WHERE s.user_id = u.id), '{}'::jsonb),
    COALESCE((SELECT jsonb_object_agg(s.app_id, round(s.bytes / 1024.0)::int) FROM _tmp_user_sizes s WHERE s.user_id = u.id), '{}'::jsonb),
    now()
  FROM auth.users u
  LIMIT 50
  ON CONFLICT (user_id) DO UPDATE
    SET total_kb = EXCLUDED.total_kb,
        app_counts = EXCLUDED.app_counts,
        app_sizes_kb = EXCLUDED.app_sizes_kb,
        computed_at = EXCLUDED.computed_at;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_admin_user_size_cache(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recompute_admin_user_size_cache(integer) TO authenticated;

-- 7. Admin-only summary RPC (capped at 50 users, throttled & capped per day)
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
  unread_replies integer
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

  -- Reset counter on new UTC/server date
  IF v_settings.checks_day < CURRENT_DATE THEN
    v_settings.checks_today := 0;
    v_settings.checks_day := CURRENT_DATE;
  END IF;

  IF v_settings.checks_today >= v_settings.daily_check_cap THEN
    RAISE EXCEPTION 'Daily check limit reached';
  END IF;

  -- Throttle 60 seconds between checks
  IF v_settings.last_check_at IS NOT NULL AND v_settings.last_check_at > now() - interval '60 seconds' THEN
    RAISE EXCEPTION 'Please wait 60 seconds between checks';
  END IF;

  -- Recompute size cache at most once per day (or forced)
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
    ), 0) AS unread_replies
  FROM auth.users u
  LEFT JOIN public.admin_user_size_cache sc ON sc.user_id = u.id
  ORDER BY u.last_sign_in_at DESC NULLS LAST, u.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_summary(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_user_summary(boolean) TO authenticated;

-- 8. Admin-only per-user deep analytics (pre-aggregated JSON, target < 15 KB)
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
      SELECT jsonb_agg(jsonb_build_object('app_id', t.app_id, 'opens', t.opens, 'egress_kb', t.egress_kb, 'last_day', t.last_day) ORDER BY t.opens DESC)
      FROM (
        SELECT d.app_id, sum(d.opens)::int AS opens, sum(d.est_egress_kb)::int AS egress_kb, max(d.day) AS last_day
        FROM public.user_activity_daily d
        WHERE d.user_id = p_user_id AND d.day >= CURRENT_DATE - 30
        GROUP BY d.app_id
        LIMIT 25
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

-- 9. Admin-only recent activity feed (LIMIT 25, server-side filters)
CREATE OR REPLACE FUNCTION public.admin_recent_activity(
  p_user_id uuid DEFAULT NULL,
  p_day date DEFAULT NULL,
  p_limit integer DEFAULT 25
)
RETURNS TABLE (
  user_id uuid,
  day date,
  app_id text,
  opens integer,
  est_egress_kb integer,
  writes integer,
  updated_at timestamptz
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
  SELECT d.user_id, d.day, d.app_id, d.opens, d.est_egress_kb, d.writes, d.updated_at
  FROM public.user_activity_daily d
  WHERE (p_user_id IS NULL OR d.user_id = p_user_id)
    AND (p_day IS NULL OR d.day = p_day)
  ORDER BY d.day DESC, d.updated_at DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 25), 1), 25);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_recent_activity(uuid, date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_recent_activity(uuid, date, integer) TO authenticated;

-- 10. Admin-only 90-day prune RPC
CREATE OR REPLACE FUNCTION public.admin_prune_old_activity()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_del_daily integer := 0;
  v_del_sessions integer := 0;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  DELETE FROM public.user_activity_daily WHERE day < CURRENT_DATE - 90;
  GET DIAGNOSTICS v_del_daily = ROW_COUNT;

  DELETE FROM public.user_sessions WHERE started_at < now() - interval '90 days';
  GET DIAGNOSTICS v_del_sessions = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_daily', v_del_daily,
    'deleted_sessions', v_del_sessions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_prune_old_activity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_prune_old_activity() TO authenticated;

NOTIFY pgrst, 'reload schema';
```

## 31. 20261219_admin_user_flags_and_dedupe.sql

```sql
-- Admin Users Panel Update: Test Account Flags, Hourly Feed Deduplication, Test Data Cleanup
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- 1. admin_user_flags (admin-only RLS)
CREATE TABLE IF NOT EXISTS public.admin_user_flags (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_test boolean NOT NULL DEFAULT false,
  label text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_user_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS auf_select_admin ON public.admin_user_flags;
CREATE POLICY auf_select_admin ON public.admin_user_flags
  FOR SELECT TO authenticated
  USING (public.is_admin_panel_owner());

DROP POLICY IF EXISTS auf_insert_admin ON public.admin_user_flags;
CREATE POLICY auf_insert_admin ON public.admin_user_flags
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_panel_owner());

DROP POLICY IF EXISTS auf_update_admin ON public.admin_user_flags;
CREATE POLICY auf_update_admin ON public.admin_user_flags
  FOR UPDATE TO authenticated
  USING (public.is_admin_panel_owner())
  WITH CHECK (public.is_admin_panel_owner());

DROP POLICY IF EXISTS auf_delete_admin ON public.admin_user_flags;
CREATE POLICY auf_delete_admin ON public.admin_user_flags
  FOR DELETE TO authenticated
  USING (public.is_admin_panel_owner());

-- 2. Helper to detect obvious synthetic/test emails
CREATE OR REPLACE FUNCTION public.is_likely_test_email(p_email text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    lower(coalesce(p_email, '')) ~ '@(example\.com|test\.com|invalid)$'
    OR lower(coalesce(p_email, '')) LIKE '%test%'
    OR lower(coalesce(p_email, '')) LIKE '%synthetic%'
    OR lower(coalesce(p_email, '')) LIKE '%demo%';
$$;

-- 3. Replace admin_user_summary to also return is_test & label in the SAME single RPC call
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
  label text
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

  -- Auto-flag obvious test accounts on first check if no explicit flag exists yet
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
    f.label AS label
  FROM auth.users u
  LEFT JOIN public.admin_user_size_cache sc ON sc.user_id = u.id
  LEFT JOIN public.admin_user_flags f ON f.user_id = u.id
  ORDER BY u.last_sign_in_at DESC NULLS LAST, u.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_summary(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_user_summary(boolean) TO authenticated;

-- 4. Update admin_recent_activity to MERGE repeats per (user_id, app_id, hour) in SQL BEFORE LIMIT 25
DROP FUNCTION IF EXISTS public.admin_recent_activity(uuid, date, integer);

CREATE OR REPLACE FUNCTION public.admin_recent_activity(
  p_user_id uuid DEFAULT NULL,
  p_day date DEFAULT NULL,
  p_limit integer DEFAULT 25
)
RETURNS TABLE (
  user_id uuid,
  day date,
  app_id text,
  opens integer,
  est_egress_kb integer,
  writes integer,
  updated_at timestamptz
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
  SELECT
    d.user_id,
    d.day,
    d.app_id,
    sum(d.opens)::int AS opens,
    sum(d.est_egress_kb)::int AS est_egress_kb,
    sum(d.writes)::int AS writes,
    max(d.updated_at) AS updated_at
  FROM public.user_activity_daily d
  WHERE (p_user_id IS NULL OR d.user_id = p_user_id)
    AND (p_day IS NULL OR d.day = p_day)
  GROUP BY d.user_id, d.day, d.app_id, date_trunc('hour', d.updated_at)
  ORDER BY max(d.updated_at) DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 25), 1), 25);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_recent_activity(uuid, date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_recent_activity(uuid, date, integer) TO authenticated;

-- 5. Count test usage rows before cleanup (admin only)
CREATE OR REPLACE FUNCTION public.admin_test_data_counts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN jsonb_build_object(
    'test_users', (SELECT count(*)::int FROM public.admin_user_flags WHERE is_test = true),
    'daily_rows', (SELECT count(*)::int FROM public.user_activity_daily WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true)),
    'session_rows', (SELECT count(*)::int FROM public.user_sessions WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true)),
    'note_rows', (SELECT count(*)::int FROM public.admin_user_notes WHERE to_user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true) OR from_user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true)),
    'size_cache_rows', (SELECT count(*)::int FROM public.admin_user_size_cache WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_test_data_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_test_data_counts() TO authenticated;

-- 6. Clean up ONLY test account usage rows (never deletes auth users or app content)
CREATE OR REPLACE FUNCTION public.admin_cleanup_test_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_daily int := 0;
  v_sessions int := 0;
  v_notes int := 0;
  v_cache int := 0;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  DELETE FROM public.user_activity_daily
  WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true);
  GET DIAGNOSTICS v_daily = ROW_COUNT;

  DELETE FROM public.user_sessions
  WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true);
  GET DIAGNOSTICS v_sessions = ROW_COUNT;

  DELETE FROM public.admin_user_notes
  WHERE to_user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true)
     OR from_user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true);
  GET DIAGNOSTICS v_notes = ROW_COUNT;

  DELETE FROM public.admin_user_size_cache
  WHERE user_id IN (SELECT user_id FROM public.admin_user_flags WHERE is_test = true);
  GET DIAGNOSTICS v_cache = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_daily', v_daily,
    'deleted_sessions', v_sessions,
    'deleted_notes', v_notes,
    'deleted_cache', v_cache
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_cleanup_test_data() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_cleanup_test_data() TO authenticated;

NOTIFY pgrst, 'reload schema';
```

## 32. 20261219_fix_admin_summary_ambiguous_user_id.sql

```sql
-- Fix: column reference "user_id" is ambiguous in admin_user_summary()
-- Root cause: PL/pgSQL RETURNS TABLE declares OUT variable "user_id", which collides with
--   ON CONFLICT (user_id) DO NOTHING
-- Fix: add #variable_conflict use_column to all admin PL/pgSQL RPCs, use explicit constraint
--   name on ON CONFLICT, and fully qualify every column reference with its table alias.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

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
#variable_conflict use_column
DECLARE
  v_settings public.admin_panel_settings%ROWTYPE;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT s.* INTO v_settings FROM public.admin_panel_settings s WHERE s.id = 1 FOR UPDATE;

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

  UPDATE public.admin_panel_settings s
  SET checks_today = v_settings.checks_today + 1,
      checks_day = CURRENT_DATE,
      last_check_at = now(),
      last_summary_at = now(),
      updated_at = now()
  WHERE s.id = 1;

  INSERT INTO public.admin_user_flags AS f (user_id, is_test, label, email)
  SELECT u.id, true, 'Auto-flagged test', u.email::text
  FROM auth.users u
  WHERE public.is_likely_test_email(u.email)
    AND NOT EXISTS (SELECT 1 FROM public.admin_user_flags ef WHERE ef.user_id = u.id)
  ON CONFLICT ON CONSTRAINT admin_user_flags_pkey DO NOTHING;

  RETURN QUERY
  SELECT
    u.id AS user_id,
    u.email::text AS email,
    u.created_at AS created_at,
    u.last_sign_in_at AS last_sign_in_at,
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

-- Also harden recompute_admin_user_size_cache, admin_recent_activity, admin_sent_notes, admin_get_audit_log
CREATE OR REPLACE FUNCTION public.recompute_admin_user_size_cache(p_max_age_hours integer DEFAULT 24)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, information_schema
AS $$
#variable_conflict use_column
DECLARE
  v_latest timestamptz;
  v_tbl record;
  v_sql text;
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT max(sc.computed_at) INTO v_latest FROM public.admin_user_size_cache sc;
  IF v_latest IS NOT NULL AND v_latest > now() - make_interval(hours => GREATEST(1, p_max_age_hours)) THEN
    RETURN;
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS _tmp_user_sizes (
    user_id uuid,
    app_id text,
    cnt integer,
    bytes bigint
  ) ON COMMIT DROP;
  TRUNCATE TABLE _tmp_user_sizes;

  FOR v_tbl IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'user_id'
      AND c.data_type = 'uuid'
      AND t.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('user_activity_daily', 'user_sessions', 'admin_user_notes', 'admin_user_size_cache', 'admin_panel_settings', 'admin_user_flags', 'user_app_access', 'admin_audit_log')
  LOOP
    v_sql := format(
      'INSERT INTO _tmp_user_sizes (user_id, app_id, cnt, bytes)
       SELECT t.user_id, %L, count(*)::int, coalesce(sum(pg_column_size(t.*)), 0)::bigint
       FROM public.%I t
       WHERE t.user_id IS NOT NULL
       GROUP BY t.user_id',
      v_tbl.table_name,
      v_tbl.table_name
    );
    BEGIN
      EXECUTE v_sql;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;

  INSERT INTO public.admin_user_size_cache AS sc (user_id, total_kb, app_counts, app_sizes_kb, computed_at)
  SELECT
    u.id,
    COALESCE((SELECT round(sum(s.bytes) / 1024.0)::int FROM _tmp_user_sizes s WHERE s.user_id = u.id), 0),
    COALESCE((SELECT jsonb_object_agg(s.app_id, s.cnt) FROM _tmp_user_sizes s WHERE s.user_id = u.id), '{}'::jsonb),
    COALESCE((SELECT jsonb_object_agg(s.app_id, round(s.bytes / 1024.0)::int) FROM _tmp_user_sizes s WHERE s.user_id = u.id), '{}'::jsonb),
    now()
  FROM auth.users u
  LIMIT 50
  ON CONFLICT ON CONSTRAINT admin_user_size_cache_pkey DO UPDATE
    SET total_kb = EXCLUDED.total_kb,
        app_counts = EXCLUDED.app_counts,
        app_sizes_kb = EXCLUDED.app_sizes_kb,
        computed_at = EXCLUDED.computed_at;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_admin_user_size_cache(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recompute_admin_user_size_cache(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_recent_activity(
  p_user_id uuid DEFAULT NULL,
  p_day date DEFAULT NULL,
  p_limit integer DEFAULT 25
)
RETURNS TABLE (
  user_id uuid,
  day date,
  app_id text,
  opens integer,
  est_egress_kb integer,
  writes integer,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    d.user_id,
    d.day,
    d.app_id,
    sum(d.opens)::int AS opens,
    sum(d.est_egress_kb)::int AS est_egress_kb,
    sum(d.writes)::int AS writes,
    max(d.updated_at) AS updated_at
  FROM public.user_activity_daily d
  WHERE (p_user_id IS NULL OR d.user_id = p_user_id)
    AND (p_day IS NULL OR d.day = p_day)
  GROUP BY d.user_id, d.day, d.app_id, date_trunc('hour', d.updated_at)
  ORDER BY max(d.updated_at) DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 25), 1), 25);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_recent_activity(uuid, date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_recent_activity(uuid, date, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_sent_notes(p_limit integer DEFAULT 25)
RETURNS TABLE (
  id uuid,
  to_user_id uuid,
  to_email text,
  message text,
  severity text,
  kind text,
  trigger_reason text,
  created_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  dismissed_at timestamptz,
  notify_admin_on_read boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    n.id,
    n.to_user_id,
    coalesce(u.email::text, n.email, n.to_user_id::text) AS to_email,
    n.message,
    n.severity,
    coalesce(n.kind, n.severity) AS kind,
    n.trigger_reason,
    n.created_at,
    coalesce(n.delivered_at, n.created_at) AS delivered_at,
    n.read_at,
    n.dismissed_at,
    coalesce(n.notify_admin_on_read, false) AS notify_admin_on_read
  FROM public.admin_user_notes n
  LEFT JOIN auth.users u ON u.id = n.to_user_id
  WHERE n.created_by = 'admin'
  ORDER BY n.created_at DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 25), 1), 25);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_sent_notes(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_sent_notes(integer) TO authenticated;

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
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin_panel_owner() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT l.id, l.at, l.action, l.target_user_id, coalesce(l.target_email, l.email) AS target_email, l.detail, l.ok
  FROM public.admin_audit_log l
  ORDER BY l.at DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 50), 1), 50);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_audit_log(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_audit_log(integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
```

## 33. 20261219_readable_emails_directory.sql

```sql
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
```

## 34. 20261219_user_app_access.sql

```sql
-- Admin: Per-User App Access
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

-- 1. Table user_app_access (apps with no row use the default)
CREATE TABLE IF NOT EXISTS public.user_app_access (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  app_id text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, app_id)
);

CREATE INDEX IF NOT EXISTS idx_user_app_access_user ON public.user_app_access(user_id);

ALTER TABLE public.user_app_access ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS uaa_select_own_or_admin ON public.user_app_access;
CREATE POLICY uaa_select_own_or_admin ON public.user_app_access
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin_panel_owner());

DROP POLICY IF EXISTS uaa_insert_admin ON public.user_app_access;
CREATE POLICY uaa_insert_admin ON public.user_app_access
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_panel_owner());

DROP POLICY IF EXISTS uaa_update_admin ON public.user_app_access;
CREATE POLICY uaa_update_admin ON public.user_app_access
  FOR UPDATE TO authenticated
  USING (public.is_admin_panel_owner())
  WITH CHECK (public.is_admin_panel_owner());

DROP POLICY IF EXISTS uaa_delete_admin ON public.user_app_access;
CREATE POLICY uaa_delete_admin ON public.user_app_access
  FOR DELETE TO authenticated
  USING (public.is_admin_panel_owner());

-- 2. Replace admin_user_summary to also return each user's disabled_app_ids in the SAME single call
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
  disabled_app_ids text[]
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
    ), ARRAY[]::text[]) AS disabled_app_ids
  FROM auth.users u
  LEFT JOIN public.admin_user_size_cache sc ON sc.user_id = u.id
  LEFT JOIN public.admin_user_flags f ON f.user_id = u.id
  ORDER BY u.last_sign_in_at DESC NULLS LAST, u.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_summary(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_user_summary(boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
```

## 35. 20261220_showcase_memories_paintings.sql

```sql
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
```

## 36. 20261221_showcase_admin_only_rls.sql

```sql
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
```

## 37. 20261222_showcase_settings.sql

```sql
-- Admin-managed defaults for Memories & Paintings (1 tiny row per page, zero playback egress)
-- Additive, idempotent & re-runnable.
-- Run in Supabase SQL Editor, then run: NOTIFY pgrst, 'reload schema';

CREATE TABLE IF NOT EXISTS public.showcase_settings (
  page text PRIMARY KEY CHECK (page IN ('memories', 'paintings')),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.showcase_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ss_select_authenticated ON public.showcase_settings;
CREATE POLICY ss_select_authenticated ON public.showcase_settings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS ss_insert_admin ON public.showcase_settings;
CREATE POLICY ss_insert_admin ON public.showcase_settings
  FOR INSERT TO authenticated
  WITH CHECK (public.is_showcase_admin());

DROP POLICY IF EXISTS ss_update_admin ON public.showcase_settings;
CREATE POLICY ss_update_admin ON public.showcase_settings
  FOR UPDATE TO authenticated
  USING (public.is_showcase_admin())
  WITH CHECK (public.is_showcase_admin());

NOTIFY pgrst, 'reload schema';
```

## 38. 20261223_lab_aliases_index.sql

```sql
-- Ensure user_id index exists on lab_test_aliases (table & RLS already created in 20261127_lab_results.sql)
-- Re-runnable and idempotent.
CREATE TABLE IF NOT EXISTS public.lab_test_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  alias_name TEXT NOT NULL,
  normalized_test_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, alias_name)
);

CREATE INDEX IF NOT EXISTS idx_lab_test_aliases_user_id
  ON public.lab_test_aliases (user_id);

ALTER TABLE public.lab_test_aliases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lab_test_aliases_own_all ON public.lab_test_aliases;
CREATE POLICY lab_test_aliases_own_all ON public.lab_test_aliases
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
```

## 39. 20261224_calendar_local_events.sql

```sql
-- Additive migration: Per-user Local Calendar events (never synced to Google Calendar)
-- Safe to re-run (IF NOT EXISTS / DROP POLICY IF EXISTS).

CREATE TABLE IF NOT EXISTS public.calendar_local_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  start_at TEXT NOT NULL,
  end_at TEXT,
  all_day BOOLEAN NOT NULL DEFAULT false,
  location TEXT,
  description TEXT,
  reminder_minutes INTEGER,
  color TEXT DEFAULT '#14b8a6',
  recurrence TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_calendar_local_events_user_start
  ON public.calendar_local_events (user_id, start_at);

ALTER TABLE public.calendar_local_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "calendar_local_events_select_own" ON public.calendar_local_events;
CREATE POLICY "calendar_local_events_select_own"
  ON public.calendar_local_events
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "calendar_local_events_insert_own" ON public.calendar_local_events;
CREATE POLICY "calendar_local_events_insert_own"
  ON public.calendar_local_events
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "calendar_local_events_update_own" ON public.calendar_local_events;
CREATE POLICY "calendar_local_events_update_own"
  ON public.calendar_local_events
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "calendar_local_events_delete_own" ON public.calendar_local_events;
CREATE POLICY "calendar_local_events_delete_own"
  ON public.calendar_local_events
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
```

## 40. 20261225_todo_google_tasks_sync.sql

```sql
-- Additive migration: Per-user Google Tasks sync columns on todo_items + dedicated Tasks token table
-- Safe to re-run (IF NOT EXISTS / DROP POLICY IF EXISTS).

ALTER TABLE public.todo_items
  ADD COLUMN IF NOT EXISTS google_task_id TEXT,
  ADD COLUMN IF NOT EXISTS google_task_list_id TEXT,
  ADD COLUMN IF NOT EXISTS google_synced_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_todo_items_user_google_task
  ON public.todo_items (user_id, google_task_id)
  WHERE google_task_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.user_google_tasks_tokens (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  expires_at BIGINT NOT NULL,
  scope TEXT,
  token_type TEXT DEFAULT 'Bearer',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_google_tasks_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_google_tasks_tokens_select_own" ON public.user_google_tasks_tokens;
CREATE POLICY "user_google_tasks_tokens_select_own"
  ON public.user_google_tasks_tokens
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_google_tasks_tokens_insert_own" ON public.user_google_tasks_tokens;
CREATE POLICY "user_google_tasks_tokens_insert_own"
  ON public.user_google_tasks_tokens
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_google_tasks_tokens_update_own" ON public.user_google_tasks_tokens;
CREATE POLICY "user_google_tasks_tokens_update_own"
  ON public.user_google_tasks_tokens
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_google_tasks_tokens_delete_own" ON public.user_google_tasks_tokens;
CREATE POLICY "user_google_tasks_tokens_delete_own"
  ON public.user_google_tasks_tokens
  FOR DELETE
  USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
```

## 41. ADD_EGRESS_SNAPSHOT.sql

```sql
-- Add compact six-metric snapshot JSONB column to egress_monitor
-- Run in SLH's Supabase SQL Editor (existing RLS policies already cover this row).

ALTER TABLE public.egress_monitor ADD COLUMN IF NOT EXISTS snapshot jsonb;

NOTIFY pgrst, 'reload schema';
```

---

```sql
NOTIFY pgrst, 'reload schema';
```
