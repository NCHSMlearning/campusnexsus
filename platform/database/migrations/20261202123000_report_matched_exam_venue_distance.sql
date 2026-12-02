-- Report the distance to the venue that actually matched, not a nearer non-matching venue.
DO $patch$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef(
    'public.prepare_exam_attempt(uuid,integer,boolean,double precision,double precision,double precision)'::regprocedure
  ) INTO v_def;
  IF position('v_match := true;' || E'\n        v_best_distance := v_distance;' in v_def)=0 THEN
    IF position('v_match := true;' in v_def)=0 THEN
      RAISE EXCEPTION 'Geofence match block not found; refusing to patch.';
    END IF;
    v_def := replace(v_def,'v_match := true;','v_match := true;' || E'\n        v_best_distance := v_distance;');
    EXECUTE v_def;
  END IF;
END;
$patch$;