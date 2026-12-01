-- Allow active lecturers to read proctoring evidence only for their own
-- institution and programme. Student uploads and admin access remain unchanged.

DROP POLICY IF EXISTS lecturer_read_program_proctoring_logs ON public.exam_proctoring_logs;
CREATE POLICY lecturer_read_program_proctoring_logs
ON public.exam_proctoring_logs
FOR SELECT
TO authenticated
USING (
  private.current_user_can_access_lecturer_institution(institution_id)
  AND private.module_entitlement_allows(institution_id, 'proctoring')
  AND EXISTS (
    SELECT 1
    FROM public.exams e
    JOIN public.consolidated_user_profiles_table lecturer
      ON lecturer.user_id = auth.uid()
     AND lecturer.institution_id = e.institution_id
    WHERE e.id = exam_proctoring_logs.exam_id
      AND e.institution_id = exam_proctoring_logs.institution_id
      AND (
        NULLIF(trim(e.target_program), '') IS NULL
        OR lower(trim(e.target_program)) = lower(trim(coalesce(lecturer.program, '')))
      )
  )
);

DROP POLICY IF EXISTS lecturer_read_program_proctoring_snapshots ON storage.objects;
CREATE POLICY lecturer_read_program_proctoring_snapshots
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'proctoring'
  AND private.module_entitlement_allows(
    (
      SELECT p.institution_id
      FROM public.consolidated_user_profiles_table p
      WHERE p.user_id = auth.uid()
        AND lower(trim(coalesce(p.role, ''))) = 'lecturer'
        AND lower(trim(coalesce(p.status, ''))) IN ('active','approved')
        AND coalesce(p.login_enabled, true) = true
      LIMIT 1
    ),
    'proctoring'
  )
  AND EXISTS (
    SELECT 1
    FROM public.consolidated_user_profiles_table student
    JOIN public.exams e ON e.institution_id = student.institution_id
    JOIN public.consolidated_user_profiles_table lecturer
      ON lecturer.user_id = auth.uid()
     AND lecturer.institution_id = student.institution_id
    WHERE student.user_id::text = (storage.foldername(name))[1]
      AND lower(trim(coalesce(student.role, ''))) = 'student'
      AND lower(trim(coalesce(student.status, ''))) IN ('active','approved')
      AND coalesce(student.login_enabled, true) = true
      AND e.id::text = (storage.foldername(name))[3]
      AND e.institution_id = student.institution_id
      AND (
        NULLIF(trim(e.target_program), '') IS NULL
        OR lower(trim(e.target_program)) = lower(trim(coalesce(lecturer.program, '')))
      )
      AND private.current_user_can_access_lecturer_institution(student.institution_id)
  )
);
