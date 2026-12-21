-- Restrict timetable mirror writes to active institution administrators
-- with the timetable module enabled and a valid authenticated session.
DROP POLICY IF EXISTS institution_admin_timetable_mirror_manage ON public.timetables;
CREATE POLICY institution_admin_timetable_mirror_manage
ON public.timetables
FOR ALL
TO authenticated
USING (
  private.has_active_institution_admin_access(institution_id)
  AND private.module_entitlement_allows(institution_id, 'timetable')
  AND private.is_current_auth_session_valid()
)
WITH CHECK (
  private.has_active_institution_admin_access(institution_id)
  AND private.module_entitlement_allows(institution_id, 'timetable')
  AND private.is_current_auth_session_valid()
);
