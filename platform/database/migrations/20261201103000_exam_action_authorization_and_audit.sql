-- Exam action integrity: Global Admin/Super Admin or exam creator only.
-- Includes a protected audit feed for Retake, Reset and automatic stale submission.

CREATE TABLE IF NOT EXISTS public.exam_action_audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid, actor_name text, actor_email text, actor_role text,
  institution_id uuid, exam_id integer NOT NULL, exam_name text,
  student_id uuid NOT NULL, student_name text, attempt_id uuid, attempt_number integer,
  action_type text NOT NULL CHECK (action_type IN ('RETAKE','RESET','AUTO_SUBMIT')),
  previous_status text, new_status text,
  deleted_answer_rows integer NOT NULL DEFAULT 0,
  deleted_grade_rows integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exam_action_audit_logs_created_idx ON public.exam_action_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS exam_action_audit_logs_exam_idx ON public.exam_action_audit_logs(exam_id,created_at DESC);
CREATE INDEX IF NOT EXISTS exam_action_audit_logs_student_idx ON public.exam_action_audit_logs(student_id,created_at DESC);
ALTER TABLE public.exam_action_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS exam_action_audit_global_admin_read ON public.exam_action_audit_logs;
CREATE POLICY exam_action_audit_global_admin_read ON public.exam_action_audit_logs
FOR SELECT TO authenticated USING (public.is_admin_or_superadmin());
REVOKE ALL ON public.exam_action_audit_logs FROM anon,authenticated;
GRANT SELECT ON public.exam_action_audit_logs TO authenticated;
GRANT USAGE,SELECT ON SEQUENCE public.exam_action_audit_logs_id_seq TO authenticated;

CREATE OR REPLACE FUNCTION private.can_manage_exam_attempt_action(p_exam_id integer)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,private,auth SET row_security=off
AS $fn$
DECLARE v_exam public.exams%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR p_exam_id IS NULL THEN RETURN false; END IF;
 IF public.is_admin_or_superadmin() THEN RETURN true; END IF;
 SELECT * INTO v_exam FROM public.exams e WHERE e.id=p_exam_id;
 IF v_exam.id IS NULL THEN RETURN false; END IF;
 RETURN EXISTS(
  SELECT 1 FROM public.consolidated_user_profiles_table p
  WHERE p.user_id=auth.uid() AND p.institution_id=v_exam.institution_id
    AND lower(trim(coalesce(p.role,'')))='lecturer'
    AND lower(trim(coalesce(p.status,''))) IN ('active','approved')
    AND coalesce(p.login_enabled,true)=true
    AND (v_exam.created_by=auth.uid() OR v_exam.created_by_actor=auth.uid())
 );
END;
$fn$;
REVOKE ALL ON FUNCTION private.can_manage_exam_attempt_action(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.can_manage_exam_attempt_action(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_authorize_exam_retake(p_student_id uuid,p_exam_id integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,private,auth,extensions,vault SET row_security=off
AS $fn$
DECLARE v_exam public.exams%ROWTYPE; v_student public.consolidated_user_profiles_table%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please sign in before authorizing an exam retake.' USING ERRCODE='42501'; END IF;
 IF p_student_id IS NULL OR p_exam_id IS NULL THEN RAISE EXCEPTION 'Student and exam are required.' USING ERRCODE='22004'; END IF;
 SELECT * INTO v_exam FROM public.exams WHERE id=p_exam_id;
 IF v_exam.id IS NULL THEN RAISE EXCEPTION 'Exam not found.' USING ERRCODE='P0002'; END IF;
 IF NOT private.can_manage_exam_attempt_action(p_exam_id) THEN
  RAISE EXCEPTION 'Only a Global Admin/Super Admin or the lecturer who created this exam may authorize a retake.' USING ERRCODE='42501';
 END IF;
 IF NOT public.is_admin_or_superadmin() THEN
  SELECT * INTO v_student FROM public.consolidated_user_profiles_table p
  WHERE (p.user_id=p_student_id OR p.student_uuid=p_student_id)
    AND lower(trim(coalesce(p.role,'')))='student'
    AND lower(trim(coalesce(p.status,''))) IN ('active','approved')
    AND p.institution_id=v_exam.institution_id
    AND (nullif(trim(coalesce(v_exam.target_program,v_exam.program_type,'')),'') IS NULL
      OR lower(trim(coalesce(p.program,p.program_type,'')))=lower(trim(coalesce(v_exam.target_program,v_exam.program_type,''))))
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'The student is not in the creator lecturer''s institution and exam programme.' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN public.admin_authorize_exam_retake_internal(p_student_id,p_exam_id);
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_authorize_exam_retake(uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_authorize_exam_retake(uuid,integer) TO authenticated;

DO $patch$
DECLARE v_def text; v_start integer; v_end integer; v_new text;
BEGIN
 SELECT pg_get_functiondef('public.admin_clear_exam_choices(uuid,integer)'::regprocedure) INTO v_def;
 v_start:=position('-- Global admins/superadmins keep their existing authority.' in v_def);
 v_end:=position('  IF private.is_nchsm_superadmin()' in v_def);
 IF v_start=0 OR v_end=0 OR v_end<=v_start THEN RAISE EXCEPTION 'Could not safely locate Reset authorization block.'; END IF;
 v_new:=$auth$
  -- Global administrator/superadministrator or the lecturer who created this exam.
  v_is_admin:=public.is_admin_or_superadmin();
  IF NOT v_is_admin THEN
   SELECT p.staff_id INTO v_lecturer_staff_id
   FROM public.consolidated_user_profiles_table p
   WHERE p.user_id=auth.uid() AND p.institution_id=v_exam.institution_id
     AND lower(trim(coalesce(p.role,'')))='lecturer'
     AND lower(trim(coalesce(p.status,''))) IN ('active','approved')
     AND coalesce(p.login_enabled,true)=true
   LIMIT 1;
   IF NOT FOUND THEN RAISE EXCEPTION 'Only a Global Admin/Super Admin or the lecturer who created this exam may reset it.' USING ERRCODE='42501'; END IF;
   v_is_assigned_lecturer:=v_exam.created_by=auth.uid() OR v_exam.created_by_actor=auth.uid();
   IF NOT v_is_assigned_lecturer THEN RAISE EXCEPTION 'You may reset only an examination that you created.' USING ERRCODE='42501'; END IF;
   IF NOT EXISTS(
    SELECT 1 FROM public.consolidated_user_profiles_table s
    WHERE (s.user_id=p_student_id OR s.student_uuid=p_student_id)
      AND lower(trim(coalesce(s.role,'')))='student'
      AND lower(trim(coalesce(s.status,''))) IN ('active','approved')
      AND s.institution_id=v_exam.institution_id
      AND (nullif(trim(coalesce(v_exam.target_program,v_exam.program_type,'')),'') IS NULL
       OR lower(trim(coalesce(s.program,s.program_type,'')))=lower(trim(coalesce(v_exam.target_program,v_exam.program_type,''))))
   ) THEN RAISE EXCEPTION 'This student does not belong to the exam''s institution and programme.' USING ERRCODE='42501'; END IF;
  END IF;

$auth$;
 v_def:=overlay(v_def placing v_new from v_start for v_end-v_start);
 EXECUTE v_def;
END;
$patch$;

DO $patch$
DECLARE v_def text; v_anchor text;
BEGIN
 SELECT pg_get_functiondef('public.admin_authorize_exam_retake_internal(uuid,integer)'::regprocedure) INTO v_def;
 v_anchor:='    v_exam_exists boolean;';
 IF position('v_previous_status text;' in v_def)=0 THEN
  IF position(v_anchor in v_def)=0 THEN RAISE EXCEPTION 'Retake audit declaration anchor missing.'; END IF;
  v_def:=replace(v_def,v_anchor,v_anchor||E'\n    v_previous_status text;');
 END IF;
 v_anchor:='    LIMIT 1'||chr(13)||chr(10)||'    FOR UPDATE;';
 IF position('v_previous_status := v_attempt.status;' in v_def)=0 THEN
  IF position(v_anchor in v_def)=0 THEN v_anchor:='    LIMIT 1'||chr(10)||'    FOR UPDATE;'; END IF;
  IF position(v_anchor in v_def)=0 THEN RAISE EXCEPTION 'Retake attempt lock anchor missing.'; END IF;
  v_def:=replace(v_def,v_anchor,v_anchor||E'\n    v_previous_status := v_attempt.status;');
 END IF;
 v_anchor:='    RETURN jsonb_build_object(';
 IF position('INSERT INTO public.exam_action_audit_logs' in v_def)=0 THEN
  IF position(v_anchor in v_def)=0 THEN RAISE EXCEPTION 'Retake return anchor missing.'; END IF;
  v_def:=replace(v_def,v_anchor,$audit$
    INSERT INTO public.exam_action_audit_logs(
      actor_id,actor_name,actor_email,actor_role,institution_id,exam_id,exam_name,
      student_id,student_name,attempt_id,attempt_number,action_type,previous_status,new_status,metadata
    )
    SELECT auth.uid(),p.full_name,p.email,p.role,e.institution_id,e.id,
      coalesce(e.exam_name,e.title,'Exam'),p_student_id,coalesce(s.full_name,'Student'),
      v_attempt.id,v_attempt.attempt_number,'RETAKE',v_previous_status,'RESET_FOR_RETAKE',
      jsonb_build_object('same_attempt',true,'saved_answers_preserved',true,'fresh_timer_on_reentry',true)
    FROM public.exams e
    LEFT JOIN public.consolidated_user_profiles_table p ON p.user_id=auth.uid()
    LEFT JOIN public.consolidated_user_profiles_table s ON s.user_id=p_student_id
    WHERE e.id=p_exam_id;

    RETURN jsonb_build_object($audit$);
 END IF;
 EXECUTE v_def;
END;
$patch$;

DO $patch$
DECLARE v_def text; v_anchor text;
BEGIN
 SELECT pg_get_functiondef('public.admin_clear_exam_choices(uuid,integer)'::regprocedure) INTO v_def;
 v_anchor:='  v_lecturer_staff_id text;';
 IF position('v_previous_status text;' in v_def)=0 THEN
  IF position(v_anchor in v_def)=0 THEN RAISE EXCEPTION 'Reset audit declaration anchor missing.'; END IF;
  v_def:=replace(v_def,v_anchor,v_anchor||E'\n  v_previous_status text;');
 END IF;
 v_anchor:='  IF v_attempt.id IS NULL THEN';
 IF position('v_previous_status := v_attempt.status;' in v_def)=0 THEN
  IF position(v_anchor in v_def)=0 THEN RAISE EXCEPTION 'Reset attempt guard anchor missing.'; END IF;
  v_def:=replace(v_def,v_anchor,'  v_previous_status := v_attempt.status;'||E'\n\n'||v_anchor);
 END IF;
 v_anchor:='  RETURN jsonb_build_object(';
 IF position('INSERT INTO public.exam_action_audit_logs' in v_def)=0 THEN
  IF position(v_anchor in v_def)=0 THEN RAISE EXCEPTION 'Reset return anchor missing.'; END IF;
  v_def:=replace(v_def,v_anchor,$audit$
  INSERT INTO public.exam_action_audit_logs(
    actor_id,actor_name,actor_email,actor_role,institution_id,exam_id,exam_name,
    student_id,student_name,attempt_id,attempt_number,action_type,previous_status,new_status,
    deleted_answer_rows,deleted_grade_rows,metadata
  )
  SELECT auth.uid(),p.full_name,p.email,p.role,v_exam.institution_id,p_exam_id,
    coalesce(v_exam.exam_name,v_exam.title,'Exam'),p_student_id,coalesce(s.full_name,'Student'),
    v_attempt.id,v_attempt.attempt_number,'RESET',v_previous_status,'RESET_FOR_RETAKE',
    v_deleted_answers,v_deleted_grades,
    jsonb_build_object('saved_answers_cleared',true,'fresh_attempt_progress',true)
  FROM public.consolidated_user_profiles_table p
  LEFT JOIN public.consolidated_user_profiles_table s ON s.user_id=p_student_id
  WHERE p.user_id=auth.uid();

  RETURN jsonb_build_object($audit$);
 END IF;
 EXECUTE v_def;
END;
$patch$;

DO $patch$
DECLARE v_def text; v_anchor text:='      v_count := v_count + 1;';
BEGIN
 SELECT pg_get_functiondef('private.auto_finalize_stale_exam_attempts()'::regprocedure) INTO v_def;
 IF position('AUTO_SUBMIT' in v_def)=0 THEN
  IF position(v_anchor in v_def)=0 THEN RAISE EXCEPTION 'Auto-submit audit anchor missing.'; END IF;
  v_def:=replace(v_def,v_anchor,$audit$
      INSERT INTO public.exam_action_audit_logs(
        actor_id,actor_name,actor_email,actor_role,institution_id,exam_id,exam_name,
        student_id,student_name,attempt_id,attempt_number,action_type,previous_status,new_status,metadata
      )
      SELECT NULL,'Campus Nexus Automatic Recovery',NULL,'system',e.institution_id,e.id,
        coalesce(e.exam_name,e.title,'Exam'),v_attempt.student_id,coalesce(p.full_name,'Student'),
        v_attempt.id,v_attempt.attempt_number,'AUTO_SUBMIT','IN_PROGRESS','SUBMITTED',
        jsonb_build_object('saved_draft_answers',v_saved_answers,'stale_after_minutes',5,'answers_preserved',true)
      FROM public.exams e
      LEFT JOIN public.consolidated_user_profiles_table p ON p.user_id=v_attempt.student_id
      WHERE e.id=v_attempt.exam_id;
      v_count := v_count + 1;$audit$);
 END IF;
 EXECUTE v_def;
END;
$patch$;

-- Backfill the existing proctoring history into the new audit centre.
INSERT INTO public.exam_action_audit_logs(
 actor_id,actor_name,actor_email,actor_role,institution_id,exam_id,exam_name,
 student_id,student_name,attempt_id,attempt_number,action_type,previous_status,new_status,
 deleted_answer_rows,deleted_grade_rows,metadata,created_at
)
SELECT
 CASE WHEN substring(l.details from 'Actor: ([0-9a-fA-F-]{36})') IS NOT NULL
      THEN substring(l.details from 'Actor: ([0-9a-fA-F-]{36})')::uuid ELSE NULL END,
 coalesce(actor.full_name,CASE WHEN l.event_type='exam_auto_submitted_stale_session' THEN 'Campus Nexus Automatic Recovery' ELSE 'Legacy action — actor not recorded' END),
 actor.email,coalesce(actor.role,CASE WHEN l.event_type='exam_auto_submitted_stale_session' THEN 'system' ELSE 'not_recorded' END),
 e.institution_id,l.exam_id,coalesce(e.exam_name,e.title,'Exam #'||l.exam_id),
 CASE WHEN l.student_id ~* '^[0-9a-f-]{36}$' THEN l.student_id::uuid ELSE NULL END,
 student.full_name,a.id,a.attempt_number,
 CASE l.event_type WHEN 'exam_retake_authorized' THEN 'RETAKE'
      WHEN 'exam_choices_cleared_and_reset' THEN 'RESET' ELSE 'AUTO_SUBMIT' END,
 NULL,CASE WHEN l.event_type='exam_auto_submitted_stale_session' THEN 'SUBMITTED' ELSE 'RESET_FOR_RETAKE' END,
 coalesce(nullif(substring(l.details from '([0-9]+) exam-answer rows'),''),'0')::integer,
 coalesce(nullif(substring(l.details from 'cleared ([0-9]+) exam-grade answer rows'),''),'0')::integer,
 jsonb_build_object('legacy',true,'source','exam_proctoring_logs','source_log_id',l.id,'original_details',l.details),
 l.timestamp AT TIME ZONE 'UTC'
FROM public.exam_proctoring_logs l
LEFT JOIN public.exams e ON e.id=l.exam_id
LEFT JOIN public.consolidated_user_profiles_table student
  ON student.user_id::text=l.student_id
LEFT JOIN public.consolidated_user_profiles_table actor
  ON actor.user_id::text=substring(l.details from 'Actor: ([0-9a-fA-F-]{36})')
LEFT JOIN LATERAL (
 SELECT ea.id,ea.attempt_number
 FROM public.exam_attempts ea
 WHERE ea.student_id::text=l.student_id AND ea.exam_id=l.exam_id
 ORDER BY ea.attempt_number DESC LIMIT 1
) a ON true
WHERE l.event_type IN ('exam_retake_authorized','exam_choices_cleared_and_reset','exam_auto_submitted_stale_session')
 AND NOT EXISTS (
   SELECT 1 FROM public.exam_action_audit_logs old
   WHERE old.metadata->>'source_log_id'=l.id::text
 );
