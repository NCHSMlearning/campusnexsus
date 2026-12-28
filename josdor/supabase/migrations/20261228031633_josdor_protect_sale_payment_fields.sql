CREATE OR REPLACE FUNCTION public.josdor_validate_sale_credit_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_limit numeric := 0;
  v_outstanding numeric := 0;
BEGIN
  -- Recalculate invoice state whenever an authorized edit changes its total.
  IF NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
    NEW.status := CASE
      WHEN COALESCE(NEW.amount_paid, 0) >= NEW.total_amount THEN 'paid'
      WHEN COALESCE(NEW.amount_paid, 0) > 0 THEN 'part_paid'
      ELSE 'unpaid'
    END;
  END IF;

  IF NEW.customer_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT credit_limit INTO v_limit
  FROM public.josdor_customers
  WHERE id = NEW.customer_id AND farm_id = NEW.farm_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected customer does not belong to this farm';
  END IF;

  IF COALESCE(v_limit, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(GREATEST(total_amount - amount_paid, 0)), 0)
  INTO v_outstanding
  FROM public.josdor_sales
  WHERE farm_id = NEW.farm_id
    AND customer_id = NEW.customer_id
    AND id <> NEW.id
    AND status IN ('unpaid', 'part_paid');

  IF v_outstanding + GREATEST(NEW.total_amount - NEW.amount_paid, 0) > v_limit THEN
    RAISE EXCEPTION 'Customer credit limit exceeded. Outstanding including this invoice would be KES %, limit KES %',
      ROUND(v_outstanding + GREATEST(NEW.total_amount - NEW.amount_paid, 0), 2),
      ROUND(v_limit, 2);
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.josdor_guard_sale_payment_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Financial balance changes must pass through the audited SECURITY DEFINER RPCs.
  IF current_user <> 'postgres' THEN
    IF TG_OP = 'INSERT' THEN
      IF COALESCE(NEW.amount_paid, 0) <> 0 OR COALESCE(NEW.status, 'unpaid') <> 'unpaid' THEN
        RAISE EXCEPTION 'Initial payment and sale status must be recorded through josdor_create_sale';
      END IF;
    ELSE
      IF NEW.amount_paid IS DISTINCT FROM OLD.amount_paid THEN
        RAISE EXCEPTION 'Sale paid balance can only be changed through the payment or reversal workflow';
      END IF;

      IF NEW.status IS DISTINCT FROM OLD.status
         AND NEW.total_amount IS NOT DISTINCT FROM OLD.total_amount THEN
        RAISE EXCEPTION 'Sale status is calculated from the invoice total and payment ledger';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.josdor_guard_sale_payment_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS josdor_sales_payment_fields_guard ON public.josdor_sales;
CREATE TRIGGER josdor_sales_payment_fields_guard
BEFORE INSERT OR UPDATE OF amount_paid, status, total_amount
ON public.josdor_sales
FOR EACH ROW
EXECUTE FUNCTION public.josdor_guard_sale_payment_fields();
