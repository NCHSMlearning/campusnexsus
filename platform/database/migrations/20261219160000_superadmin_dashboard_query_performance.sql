-- Campus Nexus: reduce repeated tenant RLS work for the platform Super Admin
-- and support the two audit feed sort orders used by the dashboards.
CREATE INDEX IF NOT EXISTS audit_logs_created_at_desc_idx
  ON public.audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS audit_logs_event_time_desc_idx
  ON public.audit_logs ((COALESCE("timestamp", created_at)) DESC);

CREATE OR REPLACE FUNCTION private.tenant_row_allowed(p_institution_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'private'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND (
      -- Fast path for the designated platform Super Admin. Keep this first:
      -- the function is evaluated by row-level policies on exam and academic tables.
      private.is_primary_superadmin()
      OR p_institution_id IS NULL
      OR p_institution_id = private.current_profile_institution_id()
      OR private.has_active_institution_access(p_institution_id)
      OR private.is_nchsm_director()
    );
$function$;
