-- Public, read-only credential verification by exact document number.
-- Returns only the fields needed to confirm authenticity; never exposes snapshots or marks.

CREATE OR REPLACE FUNCTION public.verify_academic_credential(p_document_number text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT jsonb_build_object(
    'document_number', d.document_number,
    'document_type', d.document_type,
    'status', CASE
      WHEN lower(coalesce(d.status,'')) = 'revoked' OR d.revoked_at IS NOT NULL THEN 'revoked'
      WHEN lower(coalesce(d.status,'')) = 'issued' THEN 'valid'
      ELSE 'not_valid'
    END,
    'student_name', d.student_name,
    'admission_number', d.admission_number,
    'program', d.program,
    'issued_at', d.issued_at,
    'institution_name', i.name,
    'revocation_reason', CASE WHEN d.revoked_at IS NOT NULL OR lower(coalesce(d.status,''))='revoked'
      THEN d.revocation_reason ELSE NULL END
  )
  FROM public.institution_academic_documents d
  JOIN public.institutions i ON i.id = d.institution_id
  WHERE d.document_number = upper(trim(coalesce(p_document_number,'')))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.verify_academic_credential(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_academic_credential(text) TO anon, authenticated;
