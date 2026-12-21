CREATE OR REPLACE FUNCTION public.enforce_unit_registration_finance_clearance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','private','auth'
AS $function$
DECLARE
  v_required integer := 0;
  v_assessed numeric := 0;
  v_paid numeric := 0;
  v_percent numeric := 0;
BEGIN
  IF NEW.status IS DISTINCT FROM 'pending' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'pending' THEN RETURN NEW; END IF;
  IF NEW.institution_id IS NULL THEN
    RAISE EXCEPTION 'Institution is required for unit registration' USING ERRCODE='P0001';
  END IF;
  SELECT coalesce(minimum_payment_percentage,0) INTO v_required
  FROM public.institution_finance_clearance_settings WHERE institution_id=NEW.institution_id;
  IF coalesce(v_required,0) <= 0 THEN RETURN NEW; END IF;
  SELECT greatest(coalesce(nullif(total_fees_due,0),total_due,0),0),
         greatest(coalesce(total_paid,0),0)
    INTO v_assessed,v_paid
  FROM public.finance_student_accounts
  WHERE institution_id=NEW.institution_id AND student_id=NEW.student_id
  ORDER BY updated_at DESC NULLS LAST LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unit registration is blocked: your institution fee account is not available. Contact the finance office.' USING ERRCODE='P0001';
  END IF;
  IF coalesce(v_assessed,0) <= 0 THEN
    RAISE EXCEPTION 'Unit registration is blocked: your assessed fees are not yet configured. Contact the finance office.' USING ERRCODE='P0001';
  END IF;
  v_percent := (coalesce(v_paid,0) / v_assessed) * 100;
  IF v_percent + 0.0001 < v_required THEN
    RAISE EXCEPTION 'Unit registration requires at least % percent verified fee payment. Your current payment is % percent.',v_required,round(v_percent,2) USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS enforce_unit_registration_finance_clearance ON public.student_unit_registrations;
CREATE TRIGGER enforce_unit_registration_finance_clearance
BEFORE INSERT OR UPDATE OF status ON public.student_unit_registrations
FOR EACH ROW EXECUTE FUNCTION public.enforce_unit_registration_finance_clearance();
