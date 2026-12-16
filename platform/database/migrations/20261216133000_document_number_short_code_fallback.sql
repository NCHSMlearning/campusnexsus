-- Fall back to each institution's existing short_code when no document_code is configured.
-- Explicit document_code always takes precedence (e.g. Nyanchwa = NASH).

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

  SELECT upper(regexp_replace(
    coalesce(NULLIF(BTRIM(document_code), ''), NULLIF(BTRIM(short_code), ''), ''),
    '[^A-Za-z0-9]', '', 'g'
  ))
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
