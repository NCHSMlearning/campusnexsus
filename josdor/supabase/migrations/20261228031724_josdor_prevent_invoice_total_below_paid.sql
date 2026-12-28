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
  IF NEW.total_amount IS DISTINCT FROM OLD.total_amount
     AND NEW.total_amount < COALESCE(NEW.amount_paid, 0) THEN
    RAISE EXCEPTION 'Invoice total cannot be reduced below the amount already paid. Reconcile or reverse the payment first.';
  END IF;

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
