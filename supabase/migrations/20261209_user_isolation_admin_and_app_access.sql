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
