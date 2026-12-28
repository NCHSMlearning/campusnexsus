-- Backfill self-registered employer accounts and existing farm owners that were
-- missing a JOSDOR profile. Do not infer JOSDOR profiles for unrelated Auth users.
INSERT INTO public.josdor_user_profiles (user_id, account_type, full_name, is_active)
SELECT
  u.id,
  CASE WHEN u.raw_app_meta_data->>'josdor_role' = 'super_admin' THEN 'super_admin' ELSE 'employer' END,
  COALESCE(
    NULLIF(BTRIM(u.raw_user_meta_data->>'full_name'), ''),
    NULLIF(SPLIT_PART(COALESCE(u.email, ''), '@', 1), ''),
    'Farm owner'
  ),
  true
FROM auth.users u
WHERE (
  u.raw_user_meta_data->>'account_type' = 'employer'
  OR u.raw_user_meta_data->>'josdor_account_type' = 'employer'
  OR u.raw_app_meta_data->>'josdor_role' = 'super_admin'
  OR EXISTS (SELECT 1 FROM public.josdor_farms f WHERE f.owner_user_id = u.id)
)
AND NOT EXISTS (
  SELECT 1 FROM public.josdor_user_profiles p WHERE p.user_id = u.id
)
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.josdor_create_farm(p_name text, p_location text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_farm_id uuid;
  v_branch_id uuid;
  v_account_type text;
  v_is_active boolean;
  v_full_name text;
  v_profile_exists boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_name IS NULL OR LENGTH(TRIM(p_name)) < 2 THEN
    RAISE EXCEPTION 'Enter a farm name';
  END IF;

  SELECT account_type, is_active, full_name
  INTO v_account_type, v_is_active, v_full_name
  FROM public.josdor_user_profiles
  WHERE user_id = auth.uid()
  FOR UPDATE;
  v_profile_exists := FOUND;

  IF v_profile_exists THEN
    IF v_is_active IS FALSE THEN
      RAISE EXCEPTION 'Your JOSDOR account is inactive. Contact the platform administrator.';
    END IF;

    IF v_account_type NOT IN ('employer', 'super_admin') THEN
      IF EXISTS (SELECT 1 FROM public.josdor_farms WHERE owner_user_id = auth.uid()) THEN
        UPDATE public.josdor_user_profiles
        SET account_type = 'employer'
        WHERE user_id = auth.uid();
      ELSE
        RAISE EXCEPTION 'Only employer accounts can create farm workspaces';
      END IF;
    END IF;
  ELSE
    IF auth.jwt()->'app_metadata'->>'josdor_role' = 'super_admin' THEN
      v_account_type := 'super_admin';
    ELSIF auth.jwt()->'user_metadata'->>'account_type' = 'employer'
       OR auth.jwt()->'user_metadata'->>'josdor_account_type' = 'employer'
       OR EXISTS (SELECT 1 FROM public.josdor_farms WHERE owner_user_id = auth.uid()) THEN
      v_account_type := 'employer';
    ELSE
      RAISE EXCEPTION 'Only employer accounts can create farm workspaces';
    END IF;

    v_full_name := COALESCE(
      NULLIF(BTRIM(auth.jwt()->'user_metadata'->>'full_name'), ''),
      NULLIF(SPLIT_PART(COALESCE(auth.jwt()->>'email', ''), '@', 1), ''),
      'Farm owner'
    );
    INSERT INTO public.josdor_user_profiles(user_id, account_type, full_name, is_active)
    VALUES (auth.uid(), v_account_type, v_full_name, true);
  END IF;

  INSERT INTO public.josdor_farms(name, owner_user_id)
  VALUES (TRIM(p_name), auth.uid())
  RETURNING id INTO v_farm_id;

  INSERT INTO public.josdor_farm_members(farm_id, user_id, role)
  VALUES (v_farm_id, auth.uid(), 'owner');

  INSERT INTO public.josdor_branches(farm_id, name, location, is_primary)
  VALUES (v_farm_id, 'Main Farm', NULLIF(TRIM(COALESCE(p_location, '')), ''), true)
  RETURNING id INTO v_branch_id;

  RETURN v_farm_id;
END;
$function$;
