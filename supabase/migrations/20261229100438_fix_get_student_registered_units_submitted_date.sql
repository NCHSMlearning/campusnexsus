-- submitted_date is timestamptz in the table but the function declares timestamp,
-- so every call failed with a type mismatch.
CREATE OR REPLACE FUNCTION public.get_student_registered_units()
 RETURNS TABLE(code character varying, name character varying, block character varying, reg_type character varying, status character varying, approval_date date, submitted_date timestamp without time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'auth'
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        sur.unit_code,
        sur.unit_name,
        sur.block,
        sur.reg_type,
        sur.status,
        sur.approval_date,
        sur.submitted_date::timestamp without time zone
    FROM student_unit_registrations sur
    WHERE sur.student_id = auth.uid()
    ORDER BY sur.submitted_date DESC;
END;
$function$;
