-- Lecturer attempt visibility follows the same institution/programme scope
-- as the Lecturer Results workspace, not only the exam creator.
DROP POLICY IF EXISTS lecturer_read_assigned_exam_attempts ON public.exam_attempts;
DROP FUNCTION IF EXISTS private.current_user_can_access_exam_attempt(integer,uuid);

CREATE OR REPLACE FUNCTION private.current_user_can_access_exam_attempt(
  p_student_id uuid, p_exam_id integer, p_institution_id uuid
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, private, auth
SET row_security = off
AS $fn$
DECLARE
  v_exam public.exams%ROWTYPE;
  v_student_program text;
  v_exam_program text;
BEGIN
  IF auth.uid() IS NULL OR p_student_id IS NULL OR p_exam_id IS NULL OR p_institution_id IS NULL THEN RETURN false; END IF;
  IF NOT private.current_user_can_access_lecturer_institution(p_institution_id)
     OR NOT private.module_entitlement_allows(p_institution_id,'examinations') THEN RETURN false; END IF;
  SELECT * INTO v_exam FROM public.exams e WHERE e.id=p_exam_id AND e.institution_id=p_institution_id;
  IF v_exam.id IS NULL THEN RETURN false; END IF;
  SELECT lower(trim(coalesce(p.program,p.program_type,''))) INTO v_student_program
  FROM public.consolidated_user_profiles_table p
  WHERE p.user_id=p_student_id AND p.institution_id=p_institution_id
    AND lower(trim(coalesce(p.role,'')))='student' LIMIT 1;
  IF NOT FOUND THEN RETURN false; END IF;
  v_exam_program := lower(trim(coalesce(v_exam.target_program,v_exam.program_type,'')));
  IF v_exam_program IS NULL OR v_exam_program='' THEN
    RETURN v_exam.created_by=auth.uid()
      OR v_exam.created_by_actor=auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.lecturers l
        JOIN public.lecturer_subject_assignments a
          ON lower(trim(a.lecturer_id)) IN (lower(l.id::text),lower(coalesce(l.staff_id,'')),lower(coalesce(l.user_id::text,'')))
        WHERE (l.user_id=auth.uid() OR lower(trim(coalesce(l.email,'')))=lower(coalesce(auth.jwt()->>'email','')))
          AND l.institution_id=p_institution_id
          AND (a.institution_id=p_institution_id OR a.institution_id IS NULL)
          AND lower(coalesce(a.program,''))=lower(coalesce(v_exam.program_type,v_exam.target_program,''))
      );
  END IF;
  RETURN v_student_program=v_exam_program;
END;
$fn$;
REVOKE ALL ON FUNCTION private.current_user_can_access_exam_attempt(uuid,integer,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.current_user_can_access_exam_attempt(uuid,integer,uuid) TO authenticated;
CREATE POLICY lecturer_read_assigned_exam_attempts ON public.exam_attempts
FOR SELECT TO authenticated
USING (private.current_user_can_access_exam_attempt(student_id,exam_id,institution_id));
