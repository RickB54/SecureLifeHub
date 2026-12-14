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
