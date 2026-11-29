-- Preserve submitted registration fields when institution admins approve accounts.
-- The canonical profile is copied to the legacy child row before its sync trigger
-- fires, then verified/restored as the final source of truth.
CREATE OR REPLACE FUNCTION private.review_institution_registration(
  p_user_id uuid, p_decision text, p_reason text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'auth'
AS $function$
DECLARE
  v_profile public.consolidated_user_profiles_table%ROWTYPE;
  v_decision text := lower(trim(coalesce(p_decision, '')));
  v_reason text := left(trim(coalesce(p_reason, '')), 1000);
  v_status text;
  v_membership_status text;
  v_verified public.consolidated_user_profiles_table%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_user_id IS NULL OR v_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'A valid user and decision are required' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_profile FROM public.consolidated_user_profiles_table WHERE user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Registration application not found' USING ERRCODE='P0002'; END IF;
  IF lower(coalesce(v_profile.role,'')) NOT IN ('student','lecturer') THEN RAISE EXCEPTION 'Only student and lecturer applications can be reviewed' USING ERRCODE='22023'; END IF;
  IF v_profile.institution_id IS NULL THEN RAISE EXCEPTION 'Application is not assigned to an institution' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.institutions WHERE id=v_profile.institution_id AND lower(coalesce(status,''))='active') THEN RAISE EXCEPTION 'The assigned institution is not active' USING ERRCODE='23514'; END IF;
  IF NOT private.is_active_institution_admin(v_profile.institution_id) AND NOT private.is_primary_superadmin() THEN RAISE EXCEPTION 'You are not an active administrator of this institution' USING ERRCODE='42501'; END IF;
  IF lower(coalesce(v_profile.status,'')) NOT IN ('pending','pending_application','submitted','awaiting_approval') THEN RAISE EXCEPTION 'This application has already been reviewed' USING ERRCODE='23514'; END IF;

  v_status := CASE WHEN v_decision='approve' THEN 'approved' ELSE 'rejected' END;
  v_membership_status := CASE WHEN v_decision='approve' THEN 'active' ELSE 'suspended' END;

  IF lower(v_profile.role)='student' THEN
    UPDATE public.students SET full_name=v_profile.full_name,email=v_profile.email,phone=v_profile.phone,
      course=v_profile.program,status=v_status,
      admission_number=coalesce(nullif(v_profile.admission_number,''),nullif(v_profile.student_id,'')),
      block=v_profile.block,intake_year=v_profile.intake_year,current_block=v_profile.current_block,
      intake_month=v_profile.intake_month,institution_id=v_profile.institution_id
    WHERE user_id=p_user_id AND institution_id=v_profile.institution_id;
  ELSE
    UPDATE public.lecturers SET full_name=v_profile.full_name,email=v_profile.email,phone=v_profile.phone,
      department=v_profile.department,staff_id=v_profile.staff_id,role=v_profile.role,
      status=v_status,approved=(v_decision='approve'),institution_id=v_profile.institution_id
    WHERE user_id=p_user_id AND institution_id=v_profile.institution_id;
  END IF;

  UPDATE public.consolidated_user_profiles_table SET
    full_name=v_profile.full_name,email=v_profile.email,phone=v_profile.phone,
    program=v_profile.program,program_type=v_profile.program_type,department=v_profile.department,
    student_id=v_profile.student_id,admission_number=v_profile.admission_number,staff_id=v_profile.staff_id,
    intake_year=v_profile.intake_year,intake_month=v_profile.intake_month,block=v_profile.block,
    current_block=v_profile.current_block,current_semester=v_profile.current_semester,semester=v_profile.semester,
    current_term=v_profile.current_term,term=v_profile.term,year_of_study=v_profile.year_of_study,
    admission_year=v_profile.admission_year,admission_date=v_profile.admission_date,employment_date=v_profile.employment_date,
    gender=v_profile.gender,date_of_birth=v_profile.date_of_birth,national_id=v_profile.national_id,
    address=v_profile.address,guardian_name=v_profile.guardian_name,guardian_phone=v_profile.guardian_phone,
    parent_email=v_profile.parent_email,parent_address=v_profile.parent_address,alt_phone=v_profile.alt_phone,
    profile_photo_url=v_profile.profile_photo_url,passport_url=v_profile.passport_url,
    doc_kcse=v_profile.doc_kcse,doc_id=v_profile.doc_id,doc_lecturer_id=v_profile.doc_lecturer_id,
    doc_kra_pin=v_profile.doc_kra_pin,doc_university_cert=v_profile.doc_university_cert,doc_cv=v_profile.doc_cv,
    qualifications=v_profile.qualifications,specialization=v_profile.specialization,professional_bio=v_profile.professional_bio,
    role=v_profile.role,status=v_status,login_enabled=(v_decision='approve'),updated_at=now()
  WHERE user_id=p_user_id AND institution_id=v_profile.institution_id;

  SELECT * INTO v_verified FROM public.consolidated_user_profiles_table WHERE user_id=p_user_id;
  IF NOT FOUND OR lower(coalesce(v_verified.status,''))<>v_status
    OR coalesce(v_verified.login_enabled,false)<>(v_decision='approve')
    OR v_verified.full_name IS DISTINCT FROM v_profile.full_name
    OR v_verified.email IS DISTINCT FROM v_profile.email
    OR v_verified.phone IS DISTINCT FROM v_profile.phone
    OR v_verified.program IS DISTINCT FROM v_profile.program
    OR v_verified.student_id IS DISTINCT FROM v_profile.student_id
    OR v_verified.admission_number IS DISTINCT FROM v_profile.admission_number
    OR v_verified.intake_year IS DISTINCT FROM v_profile.intake_year
    OR v_verified.intake_month IS DISTINCT FROM v_profile.intake_month
    OR v_verified.profile_photo_url IS DISTINCT FROM v_profile.profile_photo_url
    OR v_verified.passport_url IS DISTINCT FROM v_profile.passport_url THEN
    RAISE EXCEPTION 'Registration details or approval state did not persist exactly' USING ERRCODE='40001';
  END IF;

  INSERT INTO public.institution_users(institution_id,user_id,role,status)
  VALUES(v_profile.institution_id,p_user_id,lower(v_profile.role),v_membership_status)
  ON CONFLICT(institution_id,user_id) DO UPDATE SET role=EXCLUDED.role,status=EXCLUDED.status;
  IF NOT EXISTS(SELECT 1 FROM public.institution_users WHERE institution_id=v_profile.institution_id
    AND user_id=p_user_id AND lower(coalesce(status,''))=v_membership_status) THEN
    RAISE EXCEPTION 'Institution membership status did not persist' USING ERRCODE='40001';
  END IF;

  INSERT INTO public.platform_audit_logs(actor_user_id,institution_id,action,entity_type,entity_id,details)
  VALUES(auth.uid(),v_profile.institution_id,
    CASE WHEN v_decision='approve' THEN 'registration_approved' ELSE 'registration_rejected' END,
    'registration_application',p_user_id,
    jsonb_build_object('email',v_profile.email,'role',v_profile.role,'decision',v_decision,
      'reason',v_reason,'membership_status',v_membership_status,'login_enabled',(v_decision='approve'),
      'registration_fields_preserved',true));

  RETURN jsonb_build_object('success',true,'user_id',p_user_id,'institution_id',v_profile.institution_id,
    'role',v_profile.role,'status',v_status,'login_enabled',(v_decision='approve'),
    'membership_status',v_membership_status,'registration_fields_preserved',true);
END;
$function$;