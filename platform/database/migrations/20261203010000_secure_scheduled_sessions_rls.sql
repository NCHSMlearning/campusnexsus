-- Secure scheduled attendance sessions with tenant-aware access while preserving
-- student discovery, lecturer session management and institution administration.
ALTER TABLE public.scheduled_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS legacy_anon_public_read ON public.scheduled_sessions;
DROP POLICY IF EXISTS scheduled_sessions_tenant_select ON public.scheduled_sessions;
DROP POLICY IF EXISTS scheduled_sessions_tenant_manager_update ON public.scheduled_sessions;
DROP POLICY IF EXISTS scheduled_sessions_tenant_manager_delete ON public.scheduled_sessions;

REVOKE ALL ON TABLE public.scheduled_sessions FROM anon;
REVOKE ALL ON TABLE public.scheduled_sessions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.scheduled_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.scheduled_sessions TO service_role;

-- Authenticated users can discover sessions only for their own institution.
-- This is required by student attendance, lecturer calendars and admin views.
CREATE POLICY scheduled_sessions_tenant_select
ON public.scheduled_sessions
AS PERMISSIVE
FOR SELECT
TO authenticated
USING (private.tenant_row_allowed(institution_id));

-- A lecturer can manage sessions they created/own; active institution admins
-- and the primary superadmin can manage sessions within their authorized tenant.
CREATE POLICY scheduled_sessions_tenant_manager_update
ON public.scheduled_sessions
AS PERMISSIVE
FOR UPDATE
TO authenticated
USING (
  private.tenant_row_allowed(institution_id)
  AND (
    private.has_active_institution_admin_access(institution_id)
    OR private.is_primary_superadmin()
    OR created_by = (SELECT auth.uid())
    OR lecturer_id = (SELECT auth.uid())
  )
)
WITH CHECK (
  private.tenant_row_allowed(institution_id)
  AND (
    private.has_active_institution_admin_access(institution_id)
    OR private.is_primary_superadmin()
    OR created_by = (SELECT auth.uid())
    OR lecturer_id = (SELECT auth.uid())
  )
);

-- Preserve the lecturer delete workflow and authorized institution-admin
-- cleanup. Existing restrictive director policies remain effective.
CREATE POLICY scheduled_sessions_tenant_manager_delete
ON public.scheduled_sessions
AS PERMISSIVE
FOR DELETE
TO authenticated
USING (
  private.tenant_row_allowed(institution_id)
  AND (
    private.has_active_institution_admin_access(institution_id)
    OR private.is_primary_superadmin()
    OR created_by = (SELECT auth.uid())
    OR lecturer_id = (SELECT auth.uid())
  )
);

-- Institution administrators may create operational attendance sessions in their
-- own tenant; lecturers may create only sessions assigned to their own auth UUID.
DROP POLICY IF EXISTS scheduled_sessions_tenant_manager_insert ON public.scheduled_sessions;
CREATE POLICY scheduled_sessions_tenant_manager_insert
ON public.scheduled_sessions
FOR INSERT
TO authenticated
WITH CHECK (
 private.tenant_row_allowed(institution_id)
 AND (
  private.has_active_institution_admin_access(institution_id)
  OR private.is_primary_superadmin()
  OR (created_by = (SELECT auth.uid()) AND lecturer_id = (SELECT auth.uid()))
 )
);
