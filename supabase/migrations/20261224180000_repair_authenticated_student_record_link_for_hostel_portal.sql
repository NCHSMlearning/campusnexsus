-- Repair missing canonical students rows for the currently authenticated student only.
-- The portal can call this safely; it never accepts a user or institution ID from the client.
CREATE OR REPLACE FUNCTION public.ensure_my_student_record_for_portal()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.consolidated_user_profiles_table%ROWTYPE;
  v_student_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;

  SELECT * INTO v_profile
  FROM public.consolidated_user_profiles_table
  WHERE user_id = v_uid
    AND lower(coalesce(role, '')) = 'student'
    AND institution_id IS NOT NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'An institution-linked student profile was not found for this account';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  SELECT id INTO v_student_id
  FROM public.students
  WHERE user_id = v_uid
    AND institution_id = v_profile.institution_id
  ORDER BY created_at NULLS LAST, id
  LIMIT 1;

  IF v_student_id IS NOT NULL THEN
    RETURN v_student_id;
  END IF;

  -- Reuse a legacy UUID only when it points to a row in the same institution
  -- and that row is not assigned to another auth user.
  IF v_profile.student_uuid IS NOT NULL THEN
    SELECT id INTO v_student_id
    FROM public.students
    WHERE id = v_profile.student_uuid
      AND institution_id = v_profile.institution_id
      AND (user_id IS NULL OR user_id = v_uid)
    LIMIT 1;

    IF v_student_id IS NOT NULL THEN
      UPDATE public.students
      SET user_id = v_uid
      WHERE id = v_student_id
        AND (user_id IS NULL OR user_id = v_uid);
      RETURN v_student_id;
    END IF;
  END IF;

  INSERT INTO public.students (
    user_id, full_name, email, phone, course, status, admission_number,
    block, intake_year, current_block, institution_id, intake_month
  ) VALUES (
    v_uid,
    v_profile.full_name,
    v_profile.email,
    v_profile.phone,
    coalesce(nullif(v_profile.program, ''), v_profile.program_type),
    coalesce(nullif(v_profile.status, ''), 'pending'),
    coalesce(nullif(v_profile.admission_number, ''), nullif(v_profile.student_id, '')),
    v_profile.block,
    v_profile.intake_year,
    v_profile.current_block,
    v_profile.institution_id,
    v_profile.intake_month
  )
  RETURNING id INTO v_student_id;

  RETURN v_student_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.ensure_my_student_record_for_portal() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_my_student_record_for_portal() TO authenticated;
