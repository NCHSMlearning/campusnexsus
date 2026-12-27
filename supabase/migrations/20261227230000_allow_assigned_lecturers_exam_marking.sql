-- Keep the official subjective marking RPC aligned with lecturer unit assignments.
-- A lecturer may mark an exam they created OR an exam matching their active
-- institution, unit, block, academic year and programme assignment.
CREATE OR REPLACE FUNCTION public.grade_subjective_exam_attempt(p_student_id uuid, p_exam_id integer, p_attempt_id uuid, p_marks jsonb, p_feedback jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_exam public.exams%rowtype;
  v_profile record;
  v_q record;
  v_awarded numeric;
  v_feedback text;
  v_total numeric := 0;
  v_possible numeric := 0;
  v_pending integer := 0;
  v_percentage numeric := 0;
  v_status text;
  v_updated integer := 0;
  v_exam_type_norm text;
  v_subject_name text;
  v_academic_year text;
  v_block text;
BEGIN
  IF v_actor IS NULL OR p_student_id IS NULL OR p_exam_id IS NULL OR p_attempt_id IS NULL
     OR jsonb_typeof(coalesce(p_marks,'{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'Invalid marking request' USING errcode='22023';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id=p_exam_id;
  IF v_exam.id IS NULL THEN RAISE EXCEPTION 'Examination not found'; END IF;

  SELECT role, institution_id, status, coalesce(login_enabled,true) AS login_enabled,
         admission_number, student_id, full_name, program, program_type
    INTO v_profile
  FROM public.consolidated_user_profiles_table
  WHERE user_id=v_actor
  LIMIT 1;

  IF v_profile.role IS NULL
     OR lower(v_profile.role) NOT IN ('lecturer','instructor','teacher','admin','administrator','institution_admin','institution admin','super_admin','superadmin','platform_admin')
     OR lower(coalesce(v_profile.status,'')) NOT IN ('active','approved')
     OR v_profile.login_enabled IS NOT TRUE THEN
    RAISE EXCEPTION 'You are not authorized to mark examinations' USING errcode='42501';
  END IF;

  IF lower(v_profile.role) NOT IN ('super_admin','superadmin','platform_admin')
     AND v_profile.institution_id IS DISTINCT FROM v_exam.institution_id THEN
    RAISE EXCEPTION 'This examination belongs to another institution' USING errcode='42501';
  END IF;

  -- Enforce creator OR active assigned-unit access on the server.
  -- A lecturer must match institution, unit name/code, block, academic year and programme.
  IF lower(v_profile.role) IN ('lecturer','instructor','teacher')
     AND v_exam.created_by IS DISTINCT FROM v_actor
     AND v_exam.created_by_actor IS DISTINCT FROM v_actor
     AND NOT (
       private.current_lecturer_can_manage_mark(
         v_exam.institution_id,
         CASE WHEN lower(trim(coalesce(v_exam.course_name,''))) IN ('select course / unit','select course/unit','select course') THEN coalesce(nullif(trim(v_exam.exam_name),''),nullif(trim(v_exam.title),''),'Online Examination') ELSE coalesce(nullif(trim(v_exam.course_name),''),nullif(trim(v_exam.exam_name),''),nullif(trim(v_exam.title),''),'Online Examination') END,
         coalesce(nullif(trim(v_exam.block_term),''),nullif(trim(v_exam.block),''),'Unassigned'),
         coalesce(extract(year from v_exam.exam_date)::integer,extract(year from now())::integer)::text,
         coalesce(nullif(trim(v_exam.target_program),''),nullif(trim(v_exam.program_type),''),'')
       )
       OR private.current_lecturer_can_manage_mark(
         v_exam.institution_id,
         nullif(trim(v_exam.course_code),''),
         coalesce(nullif(trim(v_exam.block_term),''),nullif(trim(v_exam.block),''),'Unassigned'),
         coalesce(extract(year from v_exam.exam_date)::integer,extract(year from now())::integer)::text,
         coalesce(nullif(trim(v_exam.target_program),''),nullif(trim(v_exam.program_type),''),'')
       )
     ) THEN
    RAISE EXCEPTION 'You can only mark examinations assigned to your lecturer account or assigned unit' USING errcode='42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.exam_attempts a
    WHERE a.id=p_attempt_id AND a.exam_id=p_exam_id
      AND a.student_id=p_student_id
      AND upper(coalesce(a.status,'')) IN ('PENDING_REVIEW','SUBMITTED','COMPLETED')
  ) THEN
    RAISE EXCEPTION 'Submitted attempt not found or not ready for marking';
  END IF;

  FOR v_q IN
    SELECT q.id, q.marks, q.question_type
    FROM public.exam_questions q
    WHERE q.exam_id=p_exam_id
      AND lower(coalesce(q.question_type,'')) IN
        ('essay','text','short_answer','long_answer','written','fill_blank',
         'saq','laq','short_answer_question','long_answer_question')
  LOOP
    IF p_marks ? v_q.id::text THEN
      BEGIN
        v_awarded := (p_marks ->> v_q.id::text)::numeric;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Invalid marks for question %', v_q.id USING errcode='22023';
      END;

      IF v_awarded < 0 OR v_awarded > greatest(coalesce(v_q.marks,1),1)
         OR v_awarded <> trunc(v_awarded) THEN
        RAISE EXCEPTION 'Marks for question % must be a whole number between 0 and %',
          v_q.id, greatest(coalesce(v_q.marks,1),1) USING errcode='22023';
      END IF;

      v_feedback := left(coalesce(p_feedback ->> v_q.id::text,''),4000);

      UPDATE public.exam_grades g
      SET marks=round(v_awarded)::integer,
          remarks=v_feedback,
          graded_by=v_actor,
          graded_at=now(),
          is_subjective_graded=true,
          updated_at=now()
      WHERE g.student_id=p_student_id AND g.exam_id=p_exam_id
        AND g.attempt_id=p_attempt_id AND g.question_id=v_q.id;

      IF NOT FOUND THEN
        INSERT INTO public.exam_grades
          (student_id,exam_id,attempt_id,question_id,selected_answer,marks,remarks,
           graded_by,graded_at,is_subjective_graded,updated_at)
        SELECT p_student_id,p_exam_id,p_attempt_id,v_q.id,'',round(v_awarded)::integer,
               v_feedback,v_actor,now(),true,now()
        WHERE EXISTS (
          SELECT 1 FROM public.exam_attempts a
          WHERE a.id=p_attempt_id AND a.student_id=p_student_id AND a.exam_id=p_exam_id
        );
      END IF;
      v_updated := v_updated + 1;
    END IF;
  END LOOP;

  IF v_updated=0 THEN RAISE EXCEPTION 'No subjective question marks were supplied'; END IF;

  SELECT
    coalesce(sum(coalesce(g.marks,0)),0),
    coalesce(sum(greatest(coalesce(q.marks,1),1)),0),
    count(*) FILTER (
      WHERE lower(coalesce(q.question_type,'')) IN
        ('essay','text','short_answer','long_answer','written','fill_blank',
         'saq','laq','short_answer_question','long_answer_question')
        AND NOT coalesce(g.is_subjective_graded,false)
    )
  INTO v_total,v_possible,v_pending
  FROM public.exam_questions q
  LEFT JOIN public.exam_grades g
    ON g.question_id=q.id AND g.exam_id=p_exam_id
   AND g.student_id=p_student_id AND g.attempt_id=p_attempt_id
  WHERE q.exam_id=p_exam_id;

  IF v_possible>0 THEN v_percentage:=round(v_total/v_possible*100,2); END IF;
  v_status:=CASE WHEN v_pending>0 THEN 'PENDING_REVIEW' ELSE 'SUBMITTED' END;

  -- Keep every summary field populated; student-facing result readers use total_marks.
  UPDATE public.exam_grades
  SET score=v_total,
      marks=v_total::integer,
      total_score=v_total,
      total_marks=v_possible,
      percentage=v_percentage,
      result_status=v_status,
      completed=true,
      graded_at=now(),
      updated_at=now()
  WHERE student_id=p_student_id AND exam_id=p_exam_id
    AND attempt_id=p_attempt_id
    AND question_id='00000000-0000-0000-0000-000000000000'::uuid;

  UPDATE public.exam_attempts
  SET score=v_total,percentage=v_percentage,total_marks=v_possible,
      status=v_status,updated_at=now()
  WHERE id=p_attempt_id AND student_id=p_student_id AND exam_id=p_exam_id;

  -- Synchronize into the student results table, creating the unpublished row when absent.
  v_exam_type_norm := regexp_replace(upper(trim(coalesce(v_exam.exam_type,''))), '[^A-Z0-9]+', ' ', 'g');
  v_subject_name := CASE
    WHEN nullif(trim(coalesce(v_exam.course_name,'')),'') IS NULL
      OR lower(trim(coalesce(v_exam.course_name,''))) IN ('select course / unit','select course/unit','select course')
    THEN coalesce(nullif(trim(v_exam.exam_name),''),nullif(trim(v_exam.title),''),'Online Examination')
    ELSE trim(v_exam.course_name)
  END;
  v_academic_year := coalesce(extract(year from v_exam.exam_date)::integer,extract(year from now())::integer)::text;
  v_block := coalesce(nullif(trim(v_exam.block_term),''),nullif(trim(v_exam.block),''),'Unassigned');

  IF v_exam_type_norm IN
    ('EXAM','END TERM EXAM','END OF TERM EXAM','END TERM','END OF TERM',
     'END BLOCK','END OF BLOCK','EOB','FINAL','FINAL EXAM','MAIN EXAM')
     AND nullif(trim(coalesce(v_profile.admission_number,'')),'') IS NOT NULL THEN
    INSERT INTO public.student_marks
      (admission_number,student_name,block,subject_name,assessment_type,
       cat1_score,cat2_score,exam_score,academic_year,approval_status,published,
       submitted_at,submitted_by,graded_by,updated_at,student_id,program,
       institution_id,max_score,submitted_by_name)
    VALUES
      (v_profile.admission_number,coalesce(v_profile.full_name,'Student'),v_block,v_subject_name,
       coalesce(nullif(trim(v_exam.exam_type),''),'full'),
       CASE WHEN v_exam_type_norm NOT IN
         ('EXAM','END TERM EXAM','END OF TERM EXAM','END TERM','END OF TERM',
          'END BLOCK','END OF BLOCK','EOB','FINAL','FINAL EXAM','MAIN EXAM')
         AND v_exam_type_norm NOT IN ('CAT 2','CAT2','CONTINUOUS ASSESSMENT 2')
         THEN v_total ELSE NULL END,
       CASE WHEN v_exam_type_norm IN ('CAT 2','CAT2','CONTINUOUS ASSESSMENT 2')
         THEN v_total ELSE NULL END,
       CASE WHEN v_exam_type_norm IN
         ('EXAM','END TERM EXAM','END OF TERM EXAM','END TERM','END OF TERM',
          'END BLOCK','END OF BLOCK','EOB','FINAL','FINAL EXAM','MAIN EXAM')
         THEN v_total ELSE NULL END,
       v_academic_year,'pending',false,now(),v_actor,
       'Online Examination + Lecturer Marking',now(),p_student_id,
       coalesce(nullif(v_profile.program,''),nullif(v_profile.program_type,''),'KRCHN'),
       v_exam.institution_id,v_possible,coalesce(v_profile.full_name,'Online Examination'))
    ON CONFLICT (admission_number,subject_name,block,academic_year)
    DO UPDATE SET
      assessment_type=EXCLUDED.assessment_type,
      cat1_score=CASE WHEN EXCLUDED.cat1_score IS NOT NULL THEN EXCLUDED.cat1_score ELSE public.student_marks.cat1_score END,
      cat2_score=CASE WHEN EXCLUDED.cat2_score IS NOT NULL THEN EXCLUDED.cat2_score ELSE public.student_marks.cat2_score END,
      exam_score=CASE WHEN EXCLUDED.exam_score IS NOT NULL THEN EXCLUDED.exam_score ELSE public.student_marks.exam_score END,
      max_score=EXCLUDED.max_score,
      student_id=EXCLUDED.student_id,
      program=EXCLUDED.program,
      institution_id=EXCLUDED.institution_id,
      approval_status='pending',
      published=false,
      published_at=NULL,
      submitted_at=now(),
      submitted_by=v_actor,
      submitted_by_name=EXCLUDED.submitted_by_name,
      graded_by='Online Examination + Lecturer Marking',
      updated_at=now()
    WHERE coalesce(public.student_marks.published,false)=false
      AND lower(coalesce(public.student_marks.approval_status,'pending')) IN ('draft','pending');
  END IF;

  RETURN jsonb_build_object(
    'updatedQuestions',v_updated,
    'totalScore',v_total,
    'totalMarks',v_possible,
    'percentage',v_percentage,
    'pendingQuestions',v_pending,
    'resultStatus',v_status
  );
END;
$function$

