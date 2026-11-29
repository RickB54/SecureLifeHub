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
