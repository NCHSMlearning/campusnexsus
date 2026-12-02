-- Enforce fixed examination geofences inside the authenticated attempt-creation RPC.
-- The server, not the browser, calculates the distance against the saved session venues.
DROP FUNCTION IF EXISTS public.prepare_exam_attempt(uuid, integer, boolean);

CREATE FUNCTION public.prepare_exam_attempt(
  p_student_id uuid,
  p_exam_id integer,
  p_is_retake boolean DEFAULT false,
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_accuracy_m double precision DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','private','auth','extensions','vault'
SET row_security TO 'off'
AS $function$
DECLARE
  v_latest public.exam_attempts%rowtype;
  v_attempt public.exam_attempts%rowtype;
  v_authorization public.exam_grades%rowtype;
  v_exam public.exams%rowtype;
  v_session public.scheduled_sessions%rowtype;
  v_clear_answers boolean := false;
  v_continuation boolean := false;
  v_mode text := 'flexible';
  v_venues jsonb := '[]'::jsonb;
  v_item jsonb;
  v_lat double precision;
  v_lon double precision;
  v_radius double precision;
  v_distance double precision;
  v_match boolean := false;
  v_best_distance double precision := NULL;
  v_venue_name text;
  v_lat_text text;
  v_lon_text text;
  v_radius_text text;
BEGIN
  IF auth.uid() IS NULL OR p_student_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Student identity could not be verified' USING errcode='42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.consolidated_user_profiles_table p
    WHERE p.user_id=auth.uid()
      AND lower(coalesce(p.role,''))='student'
      AND lower(coalesce(p.status,'')) IN ('active','approved')
      AND coalesce(p.login_enabled,true)=true
  ) THEN
    RAISE EXCEPTION 'An active student account is required to start an examination' USING errcode='42501';
  END IF;

  IF p_student_id IS NULL OR p_exam_id IS NULL THEN
    RAISE EXCEPTION 'Student and exam are required.';
  END IF;

  SELECT * INTO v_exam FROM public.exams e WHERE e.id=p_exam_id;
  IF NOT FOUND
     OR lower(coalesce(v_exam.status,'')) <> 'published'
     OR lower(coalesce(v_exam.approval_status,'')) <> 'approved'
     OR v_exam.is_published IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'This exam is not published and approved for student access.' USING errcode='42501';
  END IF;

  -- The linked scheduled session is authoritative because it can contain
  -- multiple approved venues. Exam-level location fields remain a fallback
  -- for older exams that have not yet been linked to a session.
  IF v_exam.attendance_session_id IS NOT NULL THEN
    SELECT * INTO v_session
    FROM public.scheduled_sessions
    WHERE id=v_exam.attendance_session_id
      AND institution_id=v_exam.institution_id;
  END IF;

  v_mode := lower(coalesce(v_session.attendance_mode, v_exam.location_mode, 'flexible'));
  IF v_mode NOT IN ('flexible','static','fixed') THEN
    RAISE EXCEPTION 'The examination has an invalid attendance location policy.';
  END IF;

  IF v_mode IN ('static','fixed') THEN
    IF p_latitude IS NULL OR p_longitude IS NULL
       OR p_latitude < -90 OR p_latitude > 90
       OR p_longitude < -180 OR p_longitude > 180 THEN
      RAISE EXCEPTION 'Location permission is required for this fixed-venue examination. Enable GPS and try again.' USING ERRCODE='22023';
    END IF;
    IF p_accuracy_m IS NULL OR p_accuracy_m < 0 OR p_accuracy_m > 100 THEN
      RAISE EXCEPTION 'Your GPS accuracy is too low to verify the examination venue. Move to an open area and retry.' USING ERRCODE='22023';
    END IF;

    v_venues := CASE
      WHEN jsonb_typeof(v_session.allowed_venues)='array' THEN v_session.allowed_venues
      ELSE '[]'::jsonb
    END;

    IF jsonb_array_length(v_venues)=0
       AND v_session.target_latitude IS NOT NULL
       AND v_session.target_longitude IS NOT NULL THEN
      v_venues := jsonb_build_array(jsonb_build_object(
        'venue_name',coalesce(v_session.location_name,'Approved examination venue'),
        'latitude',v_session.target_latitude,
        'longitude',v_session.target_longitude,
        'radius_meters',coalesce(v_session.target_radius,150)
      ));
    END IF;

    IF jsonb_array_length(v_venues)=0
       AND v_exam.location_latitude IS NOT NULL
       AND v_exam.location_longitude IS NOT NULL THEN
      v_venues := jsonb_build_array(jsonb_build_object(
        'venue_name',coalesce(v_exam.location_label,'Approved examination venue'),
        'latitude',v_exam.location_latitude,
        'longitude',v_exam.location_longitude,
        'radius_meters',coalesce(v_exam.location_radius_m,150)
      ));
    END IF;

    IF jsonb_array_length(v_venues)=0 THEN
      RAISE EXCEPTION 'This fixed-venue examination has no approved GPS venue. Contact the institution administrator.';
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(v_venues)
    LOOP
      v_lat_text := coalesce(v_item->>'latitude','');
      v_lon_text := coalesce(v_item->>'longitude','');
      v_radius_text := coalesce(v_item->>'radius_meters',v_item->>'radius','150');

      IF v_lat_text !~ '^-?[0-9]+([.][0-9]+)?$'
         OR v_lon_text !~ '^-?[0-9]+([.][0-9]+)?$'
         OR v_radius_text !~ '^[0-9]+([.][0-9]+)?$' THEN
        CONTINUE;
      END IF;

      v_lat := v_lat_text::double precision;
      v_lon := v_lon_text::double precision;
      v_radius := v_radius_text::double precision;
      IF v_lat < -90 OR v_lat > 90 OR v_lon < -180 OR v_lon > 180
         OR v_radius < 10 OR v_radius > 5000 THEN
        CONTINUE;
      END IF;

      -- Haversine distance in metres, calculated on the database server.
      v_distance := 6371000 * 2 * asin(least(1::double precision,sqrt(
        power(sin(radians(v_lat-p_latitude)/2),2)
        + cos(radians(p_latitude))*cos(radians(v_lat))
        * power(sin(radians(v_lon-p_longitude)/2),2)
      )));
      IF v_best_distance IS NULL OR v_distance < v_best_distance THEN
        v_best_distance := v_distance;
      END IF;
      IF v_distance <= v_radius THEN
        v_match := true;
        v_venue_name := coalesce(v_item->>'venue_name',v_item->>'name','Approved examination venue');
        EXIT;
      END IF;
    END LOOP;

    IF NOT v_match THEN
      RAISE EXCEPTION 'You are outside the approved examination venue radius. Nearest approved venue is approximately % metres away. Exam access has been blocked.',
        coalesce(round(v_best_distance)::text,'unknown');
    END IF;
  END IF;

  SELECT * INTO v_latest
  FROM public.exam_attempts
  WHERE student_id=p_student_id AND exam_id=p_exam_id
  ORDER BY attempt_number DESC
  LIMIT 1
  FOR UPDATE;

  IF p_is_retake THEN
    IF v_latest.id IS NULL THEN
      RAISE EXCEPTION 'No existing examination attempt is available for continuation.';
    END IF;

    SELECT * INTO v_authorization
    FROM public.exam_grades
    WHERE student_id=p_student_id
      AND exam_id=p_exam_id
      AND question_id='00000000-0000-0000-0000-000000000000'::uuid
      AND result_status='RESET_FOR_RETAKE'
      AND allow_retake=true
      AND retake_unlocked=true
    ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST
    LIMIT 1
    FOR UPDATE;

    v_clear_answers:=coalesce(v_authorization.clear_answers_on_retake,false);
    IF v_authorization.id IS NULL THEN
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

      UPDATE public.exam_attempts
      SET status='IN_PROGRESS',started_at=now(),submitted_at=null,
          score=null,percentage=null,updated_at=now(),
          institution_id=v_exam.institution_id,last_seen_at=now(),
          duration_seconds=null,last_event_type='exam_recovered'
      WHERE id=v_latest.id RETURNING * INTO v_attempt;

      UPDATE public.exam_grades
      SET result_status='IN_PROGRESS',allow_retake=false,retake_unlocked=false,
          clear_answers_on_retake=false,completed=false,timer_reset_at=now(),updated_at=now()
      WHERE id=v_authorization.id;
      v_continuation:=true;
    END IF;
  ELSE
    IF v_latest.id IS NOT NULL AND upper(coalesce(v_latest.status,''))='IN_PROGRESS' THEN
      v_attempt:=v_latest;
    ELSIF v_latest.id IS NOT NULL THEN
      RAISE EXCEPTION 'This examination attempt has already been submitted. An administrator must authorize continuation before it can be reopened.';
    ELSE
      INSERT INTO public.exam_attempts(
        student_id,exam_id,attempt_number,status,is_retake,started_at,updated_at,institution_id,last_seen_at
      ) VALUES (
        p_student_id,p_exam_id,1,'IN_PROGRESS',false,now(),now(),v_exam.institution_id,now()
      ) RETURNING * INTO v_attempt;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id',v_attempt.id,'student_id',v_attempt.student_id,'exam_id',v_attempt.exam_id,
    'attempt_number',v_attempt.attempt_number,'status',v_attempt.status,
    'is_retake',v_attempt.is_retake,'started_at',v_attempt.started_at,
    'updated_at',v_attempt.updated_at,'continuation',v_continuation,
    'clear_answers',v_clear_answers,'location_mode',v_mode,
    'location_verified',case when v_mode in ('static','fixed') then true else null end,
    'verified_venue',v_venue_name,'distance_to_venue_m',case when v_mode in ('static','fixed') then round(v_best_distance)::integer else null end
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.prepare_exam_attempt(uuid,integer,boolean,double precision,double precision,double precision) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.prepare_exam_attempt(uuid,integer,boolean,double precision,double precision,double precision) TO authenticated;
