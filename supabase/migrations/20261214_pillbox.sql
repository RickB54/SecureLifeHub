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
