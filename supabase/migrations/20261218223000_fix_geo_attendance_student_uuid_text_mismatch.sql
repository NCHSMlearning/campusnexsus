-- Fix geo attendance trigger comparing UUID auth identity with TEXT admission number.
-- geo_attendance_logs.user_id is UUID; geo_attendance_logs.student_id is TEXT.
CREATE OR REPLACE FUNCTION public.insert_missing_student()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public', 'private', 'auth', 'extensions'
AS $function$
BEGIN
    IF NEW.user_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.consolidated_user_profiles_table p
           WHERE p.user_id = NEW.user_id
       ) THEN
        INSERT INTO public.consolidated_user_profiles_table
            (user_id, student_id, status, role, full_name, email)
        VALUES (
            NEW.user_id,
            NEW.student_id,
            'active',
            'student',
            COALESCE(NULLIF(NEW.student_name, ''), 'Unknown'),
            COALESCE(NULLIF(NEW.student_email, ''), 'attendance-' || NEW.user_id::text || '@placeholder.invalid')
        )
        ON CONFLICT (user_id) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$function$;
