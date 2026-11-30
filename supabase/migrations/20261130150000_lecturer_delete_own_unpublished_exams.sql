DROP POLICY IF EXISTS exams_lecturer_delete_own_unpublished ON public.exams;
CREATE POLICY exams_lecturer_delete_own_unpublished
ON public.exams
FOR DELETE
TO authenticated
USING (
  created_by = auth.uid()
  AND private.current_user_can_access_lecturer_institution(institution_id)
  AND coalesce(lower(status), 'draft') <> 'published'
  AND coalesce(lower(approval_status), 'pending') <> 'approved'
);
