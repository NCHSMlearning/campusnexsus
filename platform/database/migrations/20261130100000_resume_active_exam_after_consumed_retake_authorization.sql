CREATE OR REPLACE FUNCTION public.prepare_exam_attempt(p_student_id uuid,p_exam_id integer,p_is_retake boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','private','auth','extensions','vault'
SET row_security TO 'off'
AS $function$
DECLARE
 v_latest public.exam_attempts%ROWTYPE;
 v_attempt public.exam_attempts%ROWTYPE;
 v_authorization public.exam_grades%ROWTYPE;
 v_exam_exists boolean;
 v_continuation boolean := false;
BEGIN
 IF auth.uid() IS NULL OR p_student_id IS DISTINCT FROM auth.uid() THEN
  RAISE EXCEPTION 'Student identity could not be verified' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.consolidated_user_profiles_table p
  WHERE p.user_id=auth.uid() AND lower(coalesce(p.role,''))='student'
  AND lower(coalesce(p.status,'')) IN ('active','approved') AND coalesce(p.login_enabled,true)=true) THEN
  RAISE EXCEPTION 'An active student account is required to start an examination' USING ERRCODE='42501';
 END IF;
 IF p_student_id IS NULL OR p_exam_id IS NULL THEN RAISE EXCEPTION 'Student and exam are required.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.exams e WHERE e.id=p_exam_id
  AND lower(coalesce(e.status,''))='published' AND lower(coalesce(e.approval_status,''))='approved') THEN
  RAISE EXCEPTION 'This exam is not published and approved for student access.' USING ERRCODE='42501';
 END IF;
 SELECT EXISTS(SELECT 1 FROM public.exams WHERE id=p_exam_id) INTO v_exam_exists;
 IF NOT v_exam_exists THEN RAISE EXCEPTION 'Exam % does not exist.',p_exam_id; END IF;
 SELECT * INTO v_latest FROM public.exam_attempts
 WHERE student_id=p_student_id AND exam_id=p_exam_id
 ORDER BY attempt_number DESC LIMIT 1 FOR UPDATE;

 IF p_is_retake THEN
  IF v_latest.id IS NULL THEN RAISE EXCEPTION 'No existing examination attempt is available for continuation.'; END IF;
  SELECT * INTO v_authorization FROM public.exam_grades
  WHERE student_id=p_student_id AND exam_id=p_exam_id
   AND question_id='00000000-0000-0000-0000-000000000000'::uuid
   AND result_status='RESET_FOR_RETAKE' AND allow_retake=true AND retake_unlocked=true
  ORDER BY updated_at DESC NULLS LAST,created_at DESC NULLS LAST LIMIT 1 FOR UPDATE;

  IF v_authorization.id IS NULL THEN
   -- The single-use reset token may already have been consumed. Resume only
   -- the same IN_PROGRESS attempt and never restart its timer on refresh.
   IF upper(coalesce(v_latest.status,''))='IN_PROGRESS' THEN
    v_attempt:=v_latest;
   ELSE
    RAISE EXCEPTION 'No active Admin reset authorization was found for this examination.';
   END IF;
  ELSE
   IF v_authorization.attempt_id IS DISTINCT FROM v_latest.id THEN
    UPDATE public.exam_grades SET attempt_id=v_latest.id,updated_at=now()
    WHERE id=v_authorization.id RETURNING * INTO v_authorization;
   END IF;
   UPDATE public.exam_attempts SET status='IN_PROGRESS',started_at=now(),submitted_at=NULL,
    score=NULL,percentage=NULL,updated_at=now()
   WHERE id=v_latest.id RETURNING * INTO v_attempt;
   UPDATE public.exam_grades SET result_status='IN_PROGRESS',allow_retake=false,
    retake_unlocked=false,completed=false,timer_reset_at=now(),updated_at=now()
   WHERE id=v_authorization.id;
   v_continuation:=true;
  END IF;
 ELSE
  IF v_latest.id IS NOT NULL AND upper(coalesce(v_latest.status,''))='IN_PROGRESS' THEN
   v_attempt:=v_latest;
  ELSIF v_latest.id IS NOT NULL THEN
   RAISE EXCEPTION 'This examination attempt has already been submitted. An administrator must authorize continuation before it can be reopened.';
  ELSE
   INSERT INTO public.exam_attempts(student_id,exam_id,attempt_number,status,is_retake,started_at,updated_at)
   VALUES(p_student_id,p_exam_id,1,'IN_PROGRESS',false,now(),now()) RETURNING * INTO v_attempt;
  END IF;
 END IF;
 RETURN jsonb_build_object('id',v_attempt.id,'student_id',v_attempt.student_id,
  'exam_id',v_attempt.exam_id,'attempt_number',v_attempt.attempt_number,
  'status',v_attempt.status,'is_retake',v_attempt.is_retake,
  'started_at',v_attempt.started_at,'updated_at',v_attempt.updated_at,
  'continuation',v_continuation);
END;
$function$;
REVOKE ALL ON FUNCTION public.prepare_exam_attempt(uuid,integer,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.prepare_exam_attempt(uuid,integer,boolean) TO authenticated;