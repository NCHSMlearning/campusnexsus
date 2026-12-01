-- Lecturer-scoped attempt visibility, server-side stale-attempt closure, and
-- parity between lecturer Retake and Reset controls.
CREATE OR REPLACE FUNCTION private.current_user_can_access_exam_attempt(
  p_exam_id integer, p_institution_id uuid
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, private, auth
SET row_security = off
AS $fn$
DECLARE
  v_exam public.exams%ROWTYPE;
  v_staff_id text;
  v_email text := lower(coalesce(auth.jwt() ->> 'email',''));
BEGIN
  IF auth.uid() IS NULL OR p_exam_id IS NULL OR p_institution_id IS NULL THEN RETURN false; END IF;
  SELECT * INTO v_exam FROM public.exams e
   WHERE e.id=p_exam_id AND e.institution_id=p_institution_id;
  IF v_exam.id IS NULL THEN RETURN false; END IF;

  SELECT p.staff_id INTO v_staff_id
  FROM public.consolidated_user_profiles_table p
  JOIN public.institution_users iu ON iu.user_id=p.user_id
    AND iu.institution_id=p.institution_id
    AND lower(trim(coalesce(iu.status,'')))='active'
  WHERE p.user_id=auth.uid() AND p.institution_id=p_institution_id
    AND lower(trim(coalesce(p.role,'')))='lecturer'
    AND lower(trim(coalesce(p.status,''))) IN ('active','approved')
    AND coalesce(p.login_enabled,true)=true LIMIT 1;
  IF NOT FOUND OR NOT private.module_entitlement_allows(p_institution_id,'examinations') THEN RETURN false; END IF;
  IF v_exam.created_by=auth.uid() OR v_exam.created_by_actor=auth.uid() THEN RETURN true; END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.lecturers l
    JOIN public.lecturer_subject_assignments a
      ON lower(trim(a.lecturer_id)) IN (lower(l.id::text),lower(coalesce(l.staff_id,'')),lower(coalesce(l.user_id::text,'')))
    WHERE (l.user_id=auth.uid() OR lower(trim(coalesce(l.email,'')))=v_email)
      AND l.institution_id=p_institution_id
      AND lower(coalesce(l.role,'lecturer')) IN ('lecturer','teacher','instructor')
      AND lower(coalesce(l.status,'active')) NOT IN ('inactive','suspended','rejected')
      AND coalesce(l.approved,true)=true
      AND (a.institution_id=p_institution_id OR a.institution_id IS NULL)
      AND lower(coalesce(a.program,'')) IN (lower(coalesce(v_exam.program_type,v_exam.target_program,'')),lower(coalesce(v_exam.target_program,'')))
      AND lower(trim(coalesce(a.block,'')))=lower(trim(coalesce(v_exam.block_term,v_exam.block,'')))
      AND (
        lower(trim(coalesce(a.subject_name,''))) IN (lower(trim(coalesce(v_exam.course_name,''))),lower(trim(coalesce(v_exam.exam_name,''))),lower(trim(coalesce(v_exam.title,''))))
        OR (nullif(trim(coalesce(a.subject_code,'')),'') IS NOT NULL AND lower(trim(a.subject_code))=lower(trim(coalesce(v_exam.course_code,''))))
      )
  );
END;
$fn$;
REVOKE ALL ON FUNCTION private.current_user_can_access_exam_attempt(integer,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.current_user_can_access_exam_attempt(integer,uuid) TO authenticated;

DROP POLICY IF EXISTS lecturer_read_assigned_exam_attempts ON public.exam_attempts;
CREATE POLICY lecturer_read_assigned_exam_attempts ON public.exam_attempts
FOR SELECT TO authenticated
USING (private.current_user_can_access_exam_attempt(exam_id,institution_id));

CREATE OR REPLACE FUNCTION private.auto_finalize_stale_exam_attempts()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, private, auth
SET row_security = off
AS $fn$
DECLARE
  v_attempt record; v_count integer:=0; v_last_activity timestamptz; v_saved_answers integer;
BEGIN
  FOR v_attempt IN
    SELECT a.id,a.student_id,a.exam_id,a.attempt_number,a.institution_id,a.updated_at,a.started_at
    FROM public.exam_attempts a
    WHERE upper(coalesce(a.status,''))='IN_PROGRESS' AND a.submitted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.live_exam_sessions s
        WHERE s.attempt_id=a.id AND s.last_heartbeat>now()-interval '5 minutes')
    ORDER BY a.updated_at FOR UPDATE SKIP LOCKED
  LOOP
    SELECT greatest(
      coalesce(v_attempt.updated_at,v_attempt.started_at,'epoch'::timestamptz),
      coalesce((SELECT max(d.updated_at) FROM public.exam_attempt_answer_drafts d WHERE d.attempt_id=v_attempt.id),'epoch'::timestamptz),
      coalesce((SELECT max(h.timestamp)::timestamptz FROM public.exam_heartbeats h
        WHERE h.student_id=v_attempt.student_id::text AND h.exam_id=v_attempt.exam_id),'epoch'::timestamptz)
    ) INTO v_last_activity;
    IF v_last_activity>=now()-interval '5 minutes' THEN CONTINUE; END IF;
    SELECT count(*)::integer INTO v_saved_answers FROM public.exam_attempt_answer_drafts d
      WHERE d.attempt_id=v_attempt.id AND nullif(trim(coalesce(d.answer,'')),'') IS NOT NULL;
    UPDATE public.exam_attempts SET status='SUBMITTED',submitted_at=coalesce(submitted_at,now()),updated_at=now()
      WHERE id=v_attempt.id AND upper(coalesce(status,''))='IN_PROGRESS' AND submitted_at IS NULL;
    IF FOUND THEN
      DELETE FROM public.live_exam_sessions WHERE attempt_id=v_attempt.id;
      INSERT INTO public.exam_proctoring_logs(student_id,exam_id,event_type,details,severity,timestamp)
      VALUES(v_attempt.student_id::text,v_attempt.exam_id,'exam_auto_submitted_stale_session',
        'Automatically closed an interrupted examination after 5 minutes without a valid session heartbeat or saved-answer activity. Attempt #'||
        v_attempt.attempt_number||'; saved draft answers: '||v_saved_answers||
        '. Saved answers were preserved for lecturer review, retake or reset.','warning',now());
      v_count:=v_count+1;
    END IF;
  END LOOP;
  RETURN v_count;
END;
$fn$;
REVOKE ALL ON FUNCTION private.auto_finalize_stale_exam_attempts() FROM PUBLIC, anon, authenticated;

DO $patch$
DECLARE v_def text; v_old text:='  GET DIAGNOSTICS v_deleted_answers = ROW_COUNT;';
v_new text:='  GET DIAGNOSTICS v_deleted_answers = ROW_COUNT;'||E'\n\n  DELETE FROM public.exam_attempt_answer_drafts\n  WHERE attempt_id = v_attempt.id AND student_id = p_student_id AND exam_id = p_exam_id;';
BEGIN
  SELECT pg_get_functiondef('public.admin_clear_exam_choices(uuid,integer)'::regprocedure) INTO v_def;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'Could not safely patch admin_clear_exam_choices.'; END IF;
  EXECUTE replace(v_def,v_old,v_new);
END;
$patch$;

SELECT cron.schedule('auto-finalize-stale-exam-attempts','* * * * *','SELECT private.auto_finalize_stale_exam_attempts();');
