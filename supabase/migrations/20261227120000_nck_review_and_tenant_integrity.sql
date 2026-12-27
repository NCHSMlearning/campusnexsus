-- NCK clinical marks: institution-scoped identity and review workflow integrity.
-- Existing duplicate checks were run before this migration: no duplicate composite student/sheet/block/year rows were found.

ALTER TABLE public.nck_marks
  DROP CONSTRAINT IF EXISTS nck_marks_admission_number_subject_name_block_key;

CREATE UNIQUE INDEX IF NOT EXISTS nck_marks_tenant_student_sheet_year_block_uidx
  ON public.nck_marks (
    institution_id,
    academic_year,
    block,
    subject_name,
    COALESCE(student_id::text, upper(trim(admission_number)))
  )
  WHERE institution_id IS NOT NULL
    AND (student_id IS NOT NULL OR admission_number IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_nck_marks_tenant_program_year_block
  ON public.nck_marks (institution_id, program, academic_year, block, subject_name);

CREATE OR REPLACE FUNCTION private.guard_nck_review_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'auth'
AS $function$
DECLARE
  v_institution_id uuid;
  v_can_approve boolean := false;
  v_can_publish boolean := false;
  v_mark_changed boolean := false;
  v_review_changed boolean := false;
  v_publish_changed boolean := false;
BEGIN
  IF auth.uid() IS NULL AND current_user IN ('postgres','service_role') THEN
    RETURN NEW;
  END IF;

  v_institution_id := NEW.institution_id;
  v_can_approve := private.is_primary_superadmin()
    OR private.is_active_institution_admin(v_institution_id)
    OR (private.is_nchsm_superadmin() AND private.superadmin_academic_permission('approve_marks'));
  v_can_publish := private.is_primary_superadmin()
    OR private.is_active_institution_admin(v_institution_id)
    OR (private.is_nchsm_superadmin() AND private.superadmin_academic_permission('publish_marks'));

  IF TG_OP = 'INSERT' THEN
    IF lower(coalesce(NEW.approval_status,'')) IN ('approved','rejected') AND NOT v_can_approve THEN
      RAISE EXCEPTION 'Only an authorised institutional reviewer can approve or reject NCK marks'
        USING ERRCODE = '42501';
    END IF;
    IF coalesce(NEW.published,false) AND NOT v_can_publish THEN
      RAISE EXCEPTION 'Only an authorised publisher can release NCK results'
        USING ERRCODE = '42501';
    END IF;
    IF coalesce(NEW.published,false) AND lower(coalesce(NEW.approval_status,'')) <> 'approved' THEN
      RAISE EXCEPTION 'NCK results must be approved before publication'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  v_mark_changed :=
    (to_jsonb(NEW) - ARRAY['approval_status','approved_by','approved_at','rejection_reason','published','published_at','published_by','updated_at'])
    IS DISTINCT FROM
    (to_jsonb(OLD) - ARRAY['approval_status','approved_by','approved_at','rejection_reason','published','published_at','published_by','updated_at']);

  v_review_changed :=
    NEW.approval_status IS DISTINCT FROM OLD.approval_status
    OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
    OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
    OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason;

  v_publish_changed :=
    NEW.published IS DISTINCT FROM OLD.published
    OR NEW.published_at IS DISTINCT FROM OLD.published_at
    OR NEW.published_by IS DISTINCT FROM OLD.published_by;

  IF OLD.published AND (v_mark_changed OR v_review_changed OR v_publish_changed) THEN
    RAISE EXCEPTION 'Published NCK results are locked. Use the authorised amendment workflow.'
      USING ERRCODE = '42501';
  END IF;

  IF v_review_changed AND NOT v_can_approve THEN
    RAISE EXCEPTION 'Only an authorised institutional reviewer can approve or reject NCK marks'
      USING ERRCODE = '42501';
  END IF;

  IF v_publish_changed AND NOT v_can_publish THEN
    RAISE EXCEPTION 'Only an authorised publisher can release NCK results'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.published AND lower(coalesce(NEW.approval_status,'')) <> 'approved' THEN
    RAISE EXCEPTION 'NCK results must be approved before publication'
      USING ERRCODE = '23514';
  END IF;

  -- Any score or identity amendment invalidates the previous approval.
  -- The record must be reviewed again in a separate action.
  IF v_mark_changed THEN
    NEW.approval_status := 'pending';
    NEW.approved_by := NULL;
    NEW.approved_at := NULL;
    NEW.rejection_reason := NULL;
    NEW.published := false;
    NEW.published_at := NULL;
    NEW.published_by := NULL;
    NEW.submitted_at := coalesce(NEW.submitted_at, now());
    NEW.submitted_by := auth.uid();
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_nck_review_authorization ON public.nck_marks;
CREATE TRIGGER trg_nck_review_authorization
BEFORE INSERT OR UPDATE ON public.nck_marks
FOR EACH ROW EXECUTE FUNCTION private.guard_nck_review_authorization();

COMMENT ON FUNCTION private.guard_nck_review_authorization() IS
'Enforces separate NCK score editing, institutional approval and result publication stages; invalidates approval after any score amendment.';
