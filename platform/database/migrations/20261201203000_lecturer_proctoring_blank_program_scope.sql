-- Refresh lecturer evidence read access when the lecturer profile has no
-- explicit programme value. Institution and module boundaries remain enforced.
DROP POLICY IF EXISTS lecturer_read_program_proctoring_logs ON public.exam_proctoring_logs;
CREATE POLICY lecturer_read_program_proctoring_logs
ON public.exam_proctoring_logs
FOR SELECT TO authenticated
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
        NULLIF(trim(coalesce(lecturer.program,'')), '') IS NULL
        OR NULLIF(trim(coalesce(e.target_program,'')), '') IS NULL
        OR lower(trim(e.target_program)) = lower(trim(lecturer.program))
      )
  )
);

DROP POLICY IF EXISTS lecturer_read_program_proctoring_snapshots ON storage.objects;
CREATE POLICY lecturer_read_program_proctoring_snapshots
ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'proctoring'
  AND EXISTS (
    SELECT 1
    FROM public.consolidated_user_profiles_table lecturer
    JOIN public.consolidated_user_profiles_table student
      ON student.institution_id = lecturer.institution_id
    JOIN public.exams e
      ON e.institution_id = student.institution_id
    WHERE lecturer.user_id = auth.uid()
      AND lower(trim(coalesce(lecturer.role,''))) = 'lecturer'
      AND lower(trim(coalesce(lecturer.status,''))) IN ('active','approved')
      AND coalesce(lecturer.login_enabled,true) = true
      AND lower(trim(coalesce(student.role,''))) = 'student'
      AND lower(trim(coalesce(student.status,''))) IN ('active','approved')
      AND coalesce(student.login_enabled,true) = true
      AND student.user_id::text = (storage.foldername(name))[1]
      AND e.id::text = (storage.foldername(name))[3]
      AND e.institution_id = student.institution_id
      AND private.current_user_can_access_lecturer_institution(student.institution_id)
      AND private.module_entitlement_allows(student.institution_id,'proctoring')
      AND (
        NULLIF(trim(coalesce(lecturer.program,'')), '') IS NULL
        OR NULLIF(trim(coalesce(e.target_program,'')), '') IS NULL
        OR lower(trim(e.target_program)) = lower(trim(lecturer.program))
      )
  )
);
