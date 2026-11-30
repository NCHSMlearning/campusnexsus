-- Ensure progress heartbeats carry the same tenant scope as their parent exam.
-- Older clients may omit institution_id; derive it from the verified student/exam
-- relationship in the existing BEFORE INSERT/UPDATE trigger.
CREATE OR REPLACE FUNCTION private.enforce_exam_student_institution_scope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $function$
DECLARE
  v_row jsonb;
  v_student_id uuid;
  v_exam_id integer;
  v_student_institution uuid;
  v_exam_institution uuid;
  v_row_institution uuid;
BEGIN
  v_row := to_jsonb(NEW);
  v_student_id := nullif(v_row->>'student_id', '')::uuid;
  v_exam_id := nullif(v_row->>'exam_id', '')::integer;

  IF v_student_id IS NULL OR v_exam_id IS NULL THEN
    RAISE EXCEPTION 'A valid student and examination are required for exam records.'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.institution_id
    INTO v_student_institution
    FROM public.consolidated_user_profiles_table p
   WHERE p.user_id = v_student_id
   LIMIT 1;

  SELECT e.institution_id
    INTO v_exam_institution
    FROM public.exams e
   WHERE e.id = v_exam_id
   LIMIT 1;

  IF v_student_institution IS NULL OR v_exam_institution IS NULL
     OR v_student_institution IS DISTINCT FROM v_exam_institution THEN
    RAISE EXCEPTION 'This student and examination do not belong to the same institution. Exam record rejected.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_TABLE_NAME IN ('exam_attempts', 'exam_proctoring_logs', 'exam_heartbeats') THEN
    v_row_institution := nullif(v_row->>'institution_id', '')::uuid;
    IF v_row_institution IS NOT NULL
       AND v_row_institution IS DISTINCT FROM v_exam_institution THEN
      RAISE EXCEPTION 'The exam record institution does not match the examination institution.'
        USING ERRCODE = '42501';
    END IF;

    NEW := jsonb_populate_record(NEW, jsonb_build_object('institution_id', v_exam_institution));
  END IF;

  RETURN NEW;
END;
$function$;
