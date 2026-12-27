-- Enforce complete, valid clinical score entry before any NCK approval.
CREATE OR REPLACE FUNCTION private.nck_scores_complete(
  p_subject_name text,
  p_scores jsonb,
  p_score_presence text[]
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  SELECT CASE
    WHEN upper(trim(coalesce(p_subject_name,''))) = 'XY_FORMS' THEN
      coalesce(p_score_presence, ARRAY[]::text[]) @> ARRAY[
        'MED1','MED2','MED3','MCH1','MCH2','MCH3','MAT1','MAT2','MAT3','PEAD1','PEAD2',
        'SURG1','SURG2','SURG3','OPD','NBU1','NBU2','THEATRE','PSYCHIATRY','RURALS','DISTRICT','SPECIAL'
      ]::text[]
      AND NOT EXISTS (
        SELECT 1 FROM unnest(ARRAY[
          'MED1','MED2','MED3','MCH1','MCH2','MCH3','MAT1','MAT2','MAT3','PEAD1','PEAD2',
          'SURG1','SURG2','SURG3','OPD','NBU1','NBU2','THEATRE','PSYCHIATRY','RURALS','DISTRICT','SPECIAL'
        ]::text[]) AS col
        WHERE CASE WHEN jsonb_typeof(coalesce(p_scores,'{}'::jsonb)->col) = 'number'
          THEN (p_scores->>col)::numeric BETWEEN 0 AND 100 ELSE false END IS NOT TRUE
      )
    WHEN upper(trim(coalesce(p_subject_name,''))) IN ('ASSESSMENT_CASE','ASSESSMENT') THEN
      coalesce(p_score_presence, ARRAY[]::text[]) @> ARRAY[
        'ANC WARD','IMMUNIZATION ASSESSMENT','NURSING CARE','PSYCHIATRY ASSESSMENT','NBU ASSESSMENT',
        'MIDWIFERY ASSESSMENT','WARD MANAGEMENT','MCH/FP CLINIC','PSYCHIATRY CASE STUDY',
        'GENERAL NURSING CASE STUDY','MIDWIFERY CASE STUDY','COMMUNITY DIAGNOSIS'
      ]::text[]
      AND NOT EXISTS (
        SELECT 1 FROM unnest(ARRAY[
          'ANC WARD','IMMUNIZATION ASSESSMENT','NURSING CARE','PSYCHIATRY ASSESSMENT','NBU ASSESSMENT',
          'MIDWIFERY ASSESSMENT','WARD MANAGEMENT','MCH/FP CLINIC','PSYCHIATRY CASE STUDY',
          'GENERAL NURSING CASE STUDY','MIDWIFERY CASE STUDY','COMMUNITY DIAGNOSIS'
        ]::text[]) AS col
        WHERE CASE WHEN jsonb_typeof(coalesce(p_scores,'{}'::jsonb)->col) = 'number'
          THEN (p_scores->>col)::numeric BETWEEN 0 AND 100 ELSE false END IS NOT TRUE
      )
    ELSE false
  END;
$function$;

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
  v_safe_resubmission boolean := false;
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
      RAISE EXCEPTION 'Only an authorised institutional reviewer can approve or reject NCK marks' USING ERRCODE = '42501';
    END IF;
    IF lower(coalesce(NEW.approval_status,'')) = 'approved'
       AND NOT private.nck_scores_complete(NEW.subject_name,NEW.scores,NEW.score_presence) THEN
      RAISE EXCEPTION 'NCK approval requires every clinical assessment area to contain a valid entered score' USING ERRCODE = '23514';
    END IF;
    IF coalesce(NEW.published,false) AND NOT v_can_publish THEN
      RAISE EXCEPTION 'Only an authorised publisher can release NCK results' USING ERRCODE = '42501';
    END IF;
    IF coalesce(NEW.published,false) AND lower(coalesce(NEW.approval_status,'')) <> 'approved' THEN
      RAISE EXCEPTION 'NCK results must be approved before publication' USING ERRCODE = '23514';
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
    RAISE EXCEPTION 'Published NCK results are locked. Use the authorised amendment workflow.' USING ERRCODE = '42501';
  END IF;
  v_safe_resubmission := v_mark_changed
    AND lower(coalesce(NEW.approval_status,'')) IN ('draft','pending')
    AND NEW.approved_by IS NULL
    AND NEW.approved_at IS NULL
    AND NEW.rejection_reason IS NULL;
  IF v_review_changed AND NOT v_can_approve AND NOT v_safe_resubmission THEN
    RAISE EXCEPTION 'Only an authorised institutional reviewer can approve or reject NCK marks' USING ERRCODE = '42501';
  END IF;
  IF v_publish_changed AND NOT v_can_publish THEN
    RAISE EXCEPTION 'Only an authorised publisher can release NCK results' USING ERRCODE = '42501';
  END IF;
  IF v_mark_changed THEN
    IF NOT v_safe_resubmission THEN
      NEW.approval_status := 'pending';
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
      NEW.rejection_reason := NULL;
    END IF;
    NEW.published := false;
    NEW.published_at := NULL;
    NEW.published_by := NULL;
  END IF;
  IF lower(coalesce(NEW.approval_status,'')) = 'approved'
     AND NOT private.nck_scores_complete(NEW.subject_name,NEW.scores,NEW.score_presence) THEN
    RAISE EXCEPTION 'NCK approval requires every clinical assessment area to contain a valid entered score' USING ERRCODE = '23514';
  END IF;
  IF NEW.published AND lower(coalesce(NEW.approval_status,'')) <> 'approved' THEN
    RAISE EXCEPTION 'NCK results must be approved before publication' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;
