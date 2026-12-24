CREATE OR REPLACE FUNCTION public.save_online_submission_grade(
    p_submission_id uuid,
    p_assignment_id uuid,
    p_marking_key_id uuid,
    p_marks_awarded numeric,
    p_max_marks numeric,
    p_percentage numeric,
    p_confidence numeric,
    p_report jsonb,
    p_model text DEFAULT NULL::text,
    p_grader_version text DEFAULT 'SUPABASE_DETERMINISTIC_RUBRIC_ENGINE_V1'::text,
    p_release boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'auth', 'extensions', 'vault'
AS $function$
DECLARE
    v_assignment record;
    v_key record;
    v_result_id uuid;
    v_now timestamptz := now();
    v_profile_institution_id uuid;
    v_role text;
BEGIN
    SELECT p.institution_id, lower(coalesce(p.role, ''))
      INTO v_profile_institution_id, v_role
      FROM public.consolidated_user_profiles_table p
     WHERE p.user_id = auth.uid()
       AND lower(coalesce(p.status, '')) IN ('active', 'approved')
       AND coalesce(p.login_enabled, true) = true;

    IF auth.uid() IS NULL OR v_role IS NULL
       OR v_role NOT IN ('lecturer','superadmin','super_admin','director','institutional_director','college_director') THEN
      RAISE EXCEPTION 'Authorized lecturer or administrator access required' USING errcode = '42501';
    END IF;

    SELECT *
      INTO v_assignment
      FROM public.online_assignments
     WHERE id = p_assignment_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Assignment not found';
    END IF;

    IF v_assignment.institution_id IS NULL
       OR v_assignment.institution_id IS DISTINCT FROM v_profile_institution_id THEN
      RAISE EXCEPTION 'Assignment does not belong to your active institution' USING errcode = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
        FROM public.consolidated_user_profiles_table p
       WHERE p.user_id = auth.uid()
         AND lower(coalesce(p.status, '')) IN ('active', 'approved')
         AND coalesce(p.login_enabled, true) = true
         AND (
           (lower(coalesce(p.role, '')) = 'lecturer' AND v_assignment.created_by = auth.uid())
           OR lower(coalesce(p.role, '')) IN ('superadmin','super_admin','director','institutional_director','college_director')
         )
    ) THEN
      RAISE EXCEPTION 'Only the assignment lecturer or institutional authority may grade this submission' USING errcode = '42501';
    END IF;

    IF v_assignment.marking_key_id IS DISTINCT FROM p_marking_key_id THEN
      RAISE EXCEPTION 'Marking key does not match assignment';
    END IF;

    IF p_marking_key_id IS NOT NULL THEN
      SELECT *
        INTO v_key
        FROM public.online_marking_keys
       WHERE id = p_marking_key_id
         AND institution_id = v_assignment.institution_id
         AND is_active = true
         AND validation_status = 'verified';

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Verified active institutional marking key not found';
      END IF;
    ELSIF lower(coalesce(v_assignment.grading_mode, 'manual')) NOT IN ('manual','manual_marking') THEN
      RAISE EXCEPTION 'A verified marking key is required for this grading mode';
    END IF;

    IF NOT EXISTS (
      SELECT 1
        FROM public.online_submissions
       WHERE id = p_submission_id
         AND assignment_id = p_assignment_id
         AND (institution_id = v_assignment.institution_id OR institution_id IS NULL)
    ) THEN
      RAISE EXCEPTION 'Submission not found for assignment and institution';
    END IF;

    IF p_max_marks IS NULL OR p_max_marks <= 0 THEN
      RAISE EXCEPTION 'Maximum marks must be greater than zero';
    END IF;

    IF p_marks_awarded IS NULL OR p_marks_awarded < 0 OR p_marks_awarded > p_max_marks THEN
      RAISE EXCEPTION 'Marks awarded must be between 0 and maximum marks';
    END IF;

    IF abs(coalesce(p_percentage,0) - round((p_marks_awarded / p_max_marks) * 100, 2)) > 0.05 THEN
      RAISE EXCEPTION 'Percentage does not match marks awarded';
    END IF;

    -- A grading-result row requires a marking key. Manual marking is stored
    -- directly on the submission and deliberately does not fabricate a key.
    IF p_marking_key_id IS NOT NULL THEN
      INSERT INTO public.online_submission_grading_results(
        submission_id, assignment_id, marking_key_id, grader_version, model,
        marks_awarded, max_marks, percentage, confidence, report, created_by, institution_id
      )
      VALUES(
        p_submission_id, p_assignment_id, p_marking_key_id, p_grader_version, NULL,
        p_marks_awarded, p_max_marks, p_percentage, p_confidence,
        coalesce(p_report,'{}'::jsonb), auth.uid(), v_assignment.institution_id
      )
      RETURNING id INTO v_result_id;
    END IF;

    UPDATE public.online_submissions
       SET marks_obtained = p_marks_awarded,
           max_marks = p_max_marks,
           percentage = p_percentage,
           status = 'graded',
           graded_by = auth.uid(),
           graded_at = v_now,
           review_required = false,
           institution_id = v_assignment.institution_id,
           result_released = CASE WHEN p_release THEN true ELSE coalesce(result_released,false) END,
           released_at = CASE WHEN p_release THEN v_now ELSE released_at END
     WHERE id = p_submission_id
       AND assignment_id = p_assignment_id;

    RETURN jsonb_build_object(
      'success', true,
      'grading_result_id', v_result_id,
      'marks_awarded', p_marks_awarded,
      'max_marks', p_max_marks,
      'percentage', p_percentage,
      'released', p_release,
      'engine', p_grader_version
    );
END;
$function$;
