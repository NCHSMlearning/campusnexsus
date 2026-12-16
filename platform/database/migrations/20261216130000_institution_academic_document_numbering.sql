-- Campus Nexus: institution-scoped, sequential academic document numbers.
-- Number format: SCHOOL/DOC-TYPE/YEAR/SEQUENCE, e.g. NASH/TR/2026/00001.

ALTER TABLE public.institutions
  ADD COLUMN IF NOT EXISTS document_code text;

-- Set the agreed Nyanchwa document abbreviation without changing its login/school code.
UPDATE public.institutions
   SET document_code = 'NASH'
 WHERE lower(name) LIKE '%nyanchwa%'
   AND NULLIF(BTRIM(document_code), '') IS NULL;

-- Give Nakuru College its established abbreviation; other institutions can be
-- configured explicitly in institutions.document_code.
UPDATE public.institutions
   SET document_code = 'NCHSM'
 WHERE lower(name) LIKE '%nakuru college%'
   AND NULLIF(BTRIM(document_code), '') IS NULL;

CREATE TABLE IF NOT EXISTS public.institution_academic_document_sequences (
  institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
  issue_year integer NOT NULL,
  last_number bigint NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (institution_id, issue_year)
);

ALTER TABLE public.institution_academic_document_sequences ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.institution_academic_document_sequences TO authenticated;

DROP POLICY IF EXISTS institution_document_sequences_admin_select ON public.institution_academic_document_sequences;
CREATE POLICY institution_document_sequences_admin_select
  ON public.institution_academic_document_sequences
  FOR SELECT TO authenticated
  USING ((SELECT private.has_active_institution_admin_access(institution_id)));

DROP POLICY IF EXISTS institution_document_sequences_admin_insert ON public.institution_academic_document_sequences;
CREATE POLICY institution_document_sequences_admin_insert
  ON public.institution_academic_document_sequences
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_active_institution_admin_access(institution_id)));

DROP POLICY IF EXISTS institution_document_sequences_admin_update ON public.institution_academic_document_sequences;
CREATE POLICY institution_document_sequences_admin_update
  ON public.institution_academic_document_sequences
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_active_institution_admin_access(institution_id)))
  WITH CHECK ((SELECT private.has_active_institution_admin_access(institution_id)));

CREATE OR REPLACE FUNCTION public.next_institution_academic_document_number(
  p_institution_id uuid,
  p_document_type text
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private, auth
AS $$
DECLARE
  v_code text;
  v_type text;
  v_year integer := EXTRACT(YEAR FROM CURRENT_DATE)::integer;
  v_serial bigint;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required' USING ERRCODE = '42501';
  END IF;

  IF NOT private.has_active_institution_admin_access(p_institution_id) THEN
    RAISE EXCEPTION 'You do not have active administrator access to this institution'
      USING ERRCODE = '42501';
  END IF;

  v_type := CASE lower(trim(coalesce(p_document_type, '')))
    WHEN 'transcript' THEN 'TR'
    WHEN 'provisional_transcript' THEN 'PT'
    WHEN 'examination_statement' THEN 'ERS'
    WHEN 'certificate' THEN 'CERT'
    ELSE NULL
  END;

  IF v_type IS NULL THEN
    RAISE EXCEPTION 'Unsupported academic document type'
      USING ERRCODE = '22023';
  END IF;

  SELECT upper(regexp_replace(coalesce(NULLIF(BTRIM(document_code), ''), ''), '[^A-Za-z0-9]', '', 'g'))
    INTO v_code
    FROM public.institutions
   WHERE id = p_institution_id
   FOR SHARE;

  IF v_code IS NULL OR v_code = '' THEN
    RAISE EXCEPTION 'Set the institution document abbreviation in institution settings before issuing documents'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.institution_academic_document_sequences(institution_id, issue_year, last_number)
  VALUES (p_institution_id, v_year, 1)
  ON CONFLICT (institution_id, issue_year)
  DO UPDATE SET last_number = public.institution_academic_document_sequences.last_number + 1,
                updated_at = now()
  RETURNING last_number INTO v_serial;

  RETURN v_code || '/' || v_type || '/' || v_year::text || '/' || lpad(v_serial::text, 5, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_institution_academic_document_number(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_institution_academic_document_number(uuid, text) TO authenticated;
