-- Allow the Platform Super Admin to change an institution's public three-digit
-- login/registration code without changing its immutable tenant UUID.
-- The existing BEFORE trigger and unique index remain the final integrity guard.

CREATE OR REPLACE FUNCTION public.platform_set_institution_school_code(
  p_institution_id uuid,
  p_school_code text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $function$
DECLARE
  v_code text := regexp_replace(upper(trim(coalesce(p_school_code,''))), '[[:space:]-]+', '', 'g');
  v_old_code text;
  v_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_user_superadmin() THEN
    RAISE EXCEPTION 'Only the Campus Nexus Platform Super Admin can change institution school codes'
      USING ERRCODE='42501';
  END IF;

  IF p_institution_id IS NULL OR v_code !~ '^[0-9]{3}

  SELECT school_code,name INTO v_old_code,v_name
    FROM public.institutions
   WHERE id=p_institution_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Institution not found' USING ERRCODE='P0002';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.institutions
     WHERE school_code=v_code AND id<>p_institution_id
  ) THEN
    RAISE EXCEPTION 'That school code is already assigned to another institution'
      USING ERRCODE='23505';
  END IF;

  IF v_old_code IS DISTINCT FROM v_code THEN
    UPDATE public.institutions
       SET school_code=v_code,updated_at=now()
     WHERE id=p_institution_id;

    INSERT INTO public.platform_audit_logs(
      actor_user_id,institution_id,action,entity_type,entity_id,details
    ) VALUES (
      auth.uid(),p_institution_id,'institution_school_code_changed',
      'institution',p_institution_id,
      jsonb_build_object(
        'institution_name',v_name,
        'previous_school_code',v_old_code,
        'new_school_code',v_code
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'success',true,
    'institution_id',p_institution_id,
    'school_code',v_code,
    'previous_school_code',v_old_code
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.platform_set_institution_school_code(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.platform_set_institution_school_code(uuid,text) TO authenticated;
 THEN
    RAISE EXCEPTION 'School code must be a three-digit number from 101 to 999'
      USING ERRCODE='22023';
  END IF;
  IF v_code::integer < 101 OR v_code::integer > 999 THEN
    RAISE EXCEPTION 'School code must be a three-digit number from 101 to 999'
      USING ERRCODE='22023';
  END IF;

  SELECT school_code,name INTO v_old_code,v_name
    FROM public.institutions
   WHERE id=p_institution_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Institution not found' USING ERRCODE='P0002';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.institutions
     WHERE school_code=v_code AND id<>p_institution_id
  ) THEN
    RAISE EXCEPTION 'That school code is already assigned to another institution'
      USING ERRCODE='23505';
  END IF;

  IF v_old_code IS DISTINCT FROM v_code THEN
    UPDATE public.institutions
       SET school_code=v_code,updated_at=now()
     WHERE id=p_institution_id;

    INSERT INTO public.platform_audit_logs(
      actor_user_id,institution_id,action,entity_type,entity_id,details
    ) VALUES (
      auth.uid(),p_institution_id,'institution_school_code_changed',
      'institution',p_institution_id,
      jsonb_build_object(
        'institution_name',v_name,
        'previous_school_code',v_old_code,
        'new_school_code',v_code
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'success',true,
    'institution_id',p_institution_id,
    'school_code',v_code,
    'previous_school_code',v_old_code
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.platform_set_institution_school_code(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.platform_set_institution_school_code(uuid,text) TO authenticated;
