-- Distinguish a destructive clean Reset from an answer-preserving Retake.
ALTER TABLE public.exam_grades
  ADD COLUMN IF NOT EXISTS clear_answers_on_retake boolean NOT NULL DEFAULT false;

DO $patch$
DECLARE v_def text; v_anchor text;
BEGIN
  v_anchor := '  DELETE FROM public.exam_heartbeats';
  SELECT pg_get_functiondef('public.admin_clear_exam_choices(uuid,integer)'::regprocedure) INTO v_def;
  IF position('clear_answers_on_retake = true' in v_def)=0 THEN
    IF position(v_anchor in v_def)=0 THEN RAISE EXCEPTION 'Reset RPC anchor missing'; END IF;
    EXECUTE replace(v_def,v_anchor,
      '  UPDATE public.exam_grades SET clear_answers_on_retake = true' ||
      E'\n  WHERE student_id=p_student_id AND exam_id=p_exam_id' ||
      E'\n    AND question_id=''00000000-0000-0000-0000-000000000000''::uuid' ||
      E'\n    AND attempt_id=v_attempt.id;' || E'\n\n' || v_anchor);
  END IF;
END;
$patch$;

DO $patch$
DECLARE v_def text; v_anchor text;
BEGIN
  v_anchor := '    -- Clear only the stale heartbeat.';
  SELECT pg_get_functiondef('public.admin_authorize_exam_retake_internal(uuid,integer)'::regprocedure) INTO v_def;
  IF position('clear_answers_on_retake = false' in v_def)=0 THEN
    IF position(v_anchor in v_def)=0 THEN RAISE EXCEPTION 'Retake RPC anchor missing'; END IF;
    EXECUTE replace(v_def,v_anchor,
      '    UPDATE public.exam_grades SET clear_answers_on_retake = false' ||
      E'\n    WHERE student_id=p_student_id AND exam_id=p_exam_id' ||
      E'\n      AND question_id=''00000000-0000-0000-0000-000000000000''::uuid' ||
      E'\n      AND attempt_id=v_attempt.id;' || E'\n\n' || v_anchor);
  END IF;
END;
$patch$;

DO $patch$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef('public.prepare_exam_attempt(uuid,integer,boolean)'::regprocedure) INTO v_def;
  IF position('v_clear_answers boolean' in v_def)=0 THEN
    v_def := replace(v_def,'    v_authorization public.exam_grades%ROWTYPE;',
      '    v_authorization public.exam_grades%ROWTYPE;' || E'\n    v_clear_answers boolean := false;');
    v_def := replace(v_def,'        IF v_authorization.id IS NULL THEN',
      '        v_clear_answers := coalesce(v_authorization.clear_answers_on_retake,false);' || E'\n        IF v_authorization.id IS NULL THEN');
    v_def := replace(v_def,'retake_unlocked = false,',
      'retake_unlocked = false, clear_answers_on_retake = false,');
    v_def := replace(v_def,'        ''continuation'', v_continuation',
      '        ''continuation'', v_continuation, ''clear_answers'', v_clear_answers');
    IF position('v_clear_answers boolean' in v_def)=0 OR position('clear_answers' in v_def)=0 THEN
      RAISE EXCEPTION 'Could not safely patch prepare_exam_attempt.';
    END IF;
    EXECUTE v_def;
  END IF;
END;
$patch$;
