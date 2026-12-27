-- NCK-specific structured audit events.
-- Keeps the general system audit trigger intact while adding tenant-attributed,
-- semantically classified NCK events to the existing audit_logs stream.

CREATE OR REPLACE FUNCTION private.capture_nck_marks_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','private','auth'
AS $function$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_actor uuid := auth.uid();
  v_name text;
  v_email text;
  v_role text;
  v_institution_id uuid;
  v_action text;
  v_description text;
  v_reason text;
  v_event_time timestamptz := clock_timestamp();
  v_record_id text;
  v_claims jsonb;
  v_sheet text;
  v_block text;
  v_intake text;
  v_student text;
BEGIN
  IF TG_OP IN ('UPDATE','DELETE') THEN
    v_old := public.audit_redact_jsonb(to_jsonb(OLD));
  END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN
    v_new := public.audit_redact_jsonb(to_jsonb(NEW));
  END IF;
  v_row := coalesce(v_new,v_old);

  BEGIN
    v_institution_id := nullif(v_row->>'institution_id','')::uuid;
  EXCEPTION WHEN others THEN
    v_institution_id := NULL;
  END;

  IF v_actor IS NULL THEN
    BEGIN
      v_claims := nullif(current_setting('request.jwt.claims',true),'')::jsonb;
      v_actor := nullif(v_claims->>'sub','')::uuid;
    EXCEPTION WHEN others THEN
      v_actor := NULL;
    END;
  END IF;

  SELECT p.full_name,p.email,p.role
    INTO v_name,v_email,v_role
  FROM public.consolidated_user_profiles_table p
  WHERE p.user_id=v_actor
  LIMIT 1;

  IF v_email IS NULL AND v_actor IS NOT NULL THEN
    SELECT u.email INTO v_email FROM auth.users u WHERE u.id=v_actor;
  END IF;

  v_record_id := v_row->>'id';
  v_sheet := coalesce(v_row->>'subject_name','NCK clinical sheet');
  v_block := coalesce(v_row->>'block','');
  v_intake := coalesce(v_row->>'academic_year','');
  v_student := coalesce(v_row->>'student_name',v_row->>'admission_number','');

  IF TG_OP='INSERT' THEN
    IF lower(coalesce(NEW.approval_status,'')) IN ('pending','submitted') OR NEW.submitted_at IS NOT NULL THEN
      v_action := 'NCK_MARKS_SUBMITTED';
      v_description := 'NCK clinical marks submitted for institutional review';
    ELSE
      v_action := 'NCK_SHEET_CREATED';
      v_description := 'NCK clinical score sheet created';
    END IF;
    v_reason := nullif(NEW.rejection_reason,'');
  ELSIF TG_OP='DELETE' THEN
    v_action := 'NCK_SHEET_DELETED';
    v_description := 'Unpublished NCK clinical score sheet deleted';
    v_reason := NULL;
  ELSIF OLD.published IS DISTINCT FROM NEW.published AND NEW.published IS TRUE THEN
    v_action := 'NCK_RESULTS_PUBLISHED';
    v_description := 'NCK clinical results published to student portal';
    v_reason := NULL;
  ELSIF OLD.published IS DISTINCT FROM NEW.published AND NEW.published IS FALSE THEN
    v_action := 'NCK_RESULTS_UNPUBLISHED';
    v_description := 'NCK clinical results publication status changed to unpublished';
    v_reason := NULL;
  ELSIF OLD.approval_status IS DISTINCT FROM NEW.approval_status
        AND lower(coalesce(NEW.approval_status,''))='approved' THEN
    v_action := 'NCK_MARKS_APPROVED';
    v_description := 'NCK clinical score sheet approved';
    v_reason := NULL;
  ELSIF OLD.approval_status IS DISTINCT FROM NEW.approval_status
        AND lower(coalesce(NEW.approval_status,''))='rejected' THEN
    v_action := 'NCK_MARKS_REJECTED';
    v_description := 'NCK clinical score sheet rejected';
    v_reason := nullif(NEW.rejection_reason,'');
  ELSIF OLD.approval_status IS DISTINCT FROM NEW.approval_status THEN
    v_action := 'NCK_REVIEW_STATUS_CHANGED';
    v_description := 'NCK clinical review status changed';
    v_reason := nullif(NEW.rejection_reason,'');
  ELSIF OLD.scores IS DISTINCT FROM NEW.scores
        OR OLD.score_presence IS DISTINCT FROM NEW.score_presence
        OR OLD.final_score IS DISTINCT FROM NEW.final_score
        OR OLD.grade IS DISTINCT FROM NEW.grade THEN
    v_action := 'NCK_MARKS_AMENDED';
    v_description := 'NCK clinical scores amended; record returned to review';
    v_reason := nullif(NEW.rejection_reason,'');
  ELSE
    v_action := 'NCK_RECORD_UPDATED';
    v_description := 'NCK clinical score sheet metadata updated';
    v_reason := NULL;
  END IF;

  INSERT INTO public.audit_logs(
    "timestamp",user_id,user_email,role,action_type,module,target_table,target_id,
    description,status,details,user_role,created_at,actor_name,old_data,new_data,
    source,institution_id
  ) VALUES (
    v_event_time,v_actor,v_email,v_role,v_action,'NCK Clinical Assessments',
    'nck_marks',v_record_id,v_description,'success',
    concat_ws(' · ',
      'Student: '||coalesce(v_student,'Unknown'),
      'Sheet: '||v_sheet,
      nullif('Block: '||v_block,'Block: '),
      nullif('Intake: '||v_intake,'Intake: '),
      nullif('Reason: '||v_reason,'Reason: ')
    ),
    v_role,v_event_time,v_name,v_old,v_new,'nck_marks_audit_trigger',v_institution_id
  );

  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_nck_marks_structured_audit ON public.nck_marks;
CREATE TRIGGER trg_nck_marks_structured_audit
AFTER INSERT OR UPDATE OR DELETE ON public.nck_marks
FOR EACH ROW EXECUTE FUNCTION private.capture_nck_marks_audit();

CREATE INDEX IF NOT EXISTS audit_logs_nck_tenant_time_idx
ON public.audit_logs (institution_id,"timestamp" DESC)
WHERE module='NCK Clinical Assessments' AND source='nck_marks_audit_trigger';

-- Keep structured NCK audit entries append-only, including for privileged SQL clients.
CREATE OR REPLACE FUNCTION private.prevent_nck_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','private'
AS $function$
BEGIN
  IF OLD.source='nck_marks_audit_trigger' THEN
    RAISE EXCEPTION 'NCK audit history is append-only' USING ERRCODE='42501';
  END IF;
  RETURN OLD;
END;
$function$;

DROP TRIGGER IF EXISTS trg_nck_audit_append_only ON public.audit_logs;
CREATE TRIGGER trg_nck_audit_append_only
BEFORE UPDATE OR DELETE ON public.audit_logs
FOR EACH ROW EXECUTE FUNCTION private.prevent_nck_audit_mutation();
