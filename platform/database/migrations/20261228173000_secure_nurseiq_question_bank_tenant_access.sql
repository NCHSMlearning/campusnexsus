-- Keep Nurse IQ question banks behind authenticated, institution-scoped RLS.
-- The legacy policies allowed anonymous reads and broad cross-tenant authenticated reads.
BEGIN;

DROP POLICY IF EXISTS legacy_anon_public_read ON public.medical_assessments;
DROP POLICY IF EXISTS legacy_authenticated_non_director_access ON public.medical_assessments;
DROP POLICY IF EXISTS legacy_authenticated_non_director_access ON public.units_catalog;

REVOKE SELECT ON TABLE public.medical_assessments FROM anon;
REVOKE SELECT ON TABLE public.units_catalog FROM anon;

GRANT SELECT ON TABLE public.medical_assessments TO authenticated;
GRANT SELECT ON TABLE public.units_catalog TO authenticated;

COMMIT;
