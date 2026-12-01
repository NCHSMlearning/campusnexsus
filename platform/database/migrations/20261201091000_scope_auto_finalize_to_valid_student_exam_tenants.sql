-- Limit automatic stale-attempt closure to records with a verified matching tenant.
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
    JOIN public.exams e ON e.id=a.exam_id
    JOIN public.consolidated_user_profiles_table p ON p.user_id=a.student_id
    WHERE upper(coalesce(a.status,''))='IN_PROGRESS' AND a.submitted_at IS NULL
      AND p.institution_id=e.institution_id
      AND (a.institution_id IS NULL OR a.institution_id=e.institution_id)
      AND NOT EXISTS (SELECT 1 FROM public.live_exam_sessions s
        WHERE s.attempt_id=a.id AND s.last_heartbeat>now()-interval '5 minutes')
    ORDER BY a.updated_at FOR UPDATE OF a SKIP LOCKED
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
