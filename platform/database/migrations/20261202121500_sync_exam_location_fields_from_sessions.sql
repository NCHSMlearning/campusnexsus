-- Keep legacy exam-level location fields aligned with their authoritative attendance session.
UPDATE public.exams e
SET location_mode = CASE WHEN lower(coalesce(s.attendance_mode,'static'))='flexible' THEN 'flexible' ELSE 'fixed' END,
    location_latitude = CASE
      WHEN lower(coalesce(s.attendance_mode,'static'))='flexible' THEN NULL
      WHEN jsonb_typeof(s.allowed_venues)='array' AND jsonb_array_length(s.allowed_venues)>0
        THEN NULLIF(s.allowed_venues->0->>'latitude','')::double precision
      ELSE s.target_latitude::double precision END,
    location_longitude = CASE
      WHEN lower(coalesce(s.attendance_mode,'static'))='flexible' THEN NULL
      WHEN jsonb_typeof(s.allowed_venues)='array' AND jsonb_array_length(s.allowed_venues)>0
        THEN NULLIF(s.allowed_venues->0->>'longitude','')::double precision
      ELSE s.target_longitude::double precision END,
    location_radius_m = CASE
      WHEN lower(coalesce(s.attendance_mode,'static'))='flexible' THEN NULL
      WHEN jsonb_typeof(s.allowed_venues)='array' AND jsonb_array_length(s.allowed_venues)>0
        THEN coalesce(NULLIF(s.allowed_venues->0->>'radius_meters','')::integer,s.target_radius,150)
      ELSE coalesce(s.target_radius,150) END,
    location_label = CASE
      WHEN lower(coalesce(s.attendance_mode,'static'))='flexible' THEN 'Flexible / Remote'
      WHEN jsonb_typeof(s.allowed_venues)='array' AND jsonb_array_length(s.allowed_venues)>0
        THEN coalesce(s.allowed_venues->0->>'venue_name',s.location_name,'Approved examination venue')
      ELSE coalesce(s.location_name,'Approved examination venue') END,
    updated_at = now()
FROM public.scheduled_sessions s
WHERE s.id=e.attendance_session_id
  AND s.institution_id=e.institution_id;
