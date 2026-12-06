-- Atomically post a customer payment and update its sale balance/status.
create or replace function public.josdor_record_sale_payment(
 p_sale_id uuid,
 p_method text,
 p_amount numeric,
 p_transaction_reference text default null,
 p_phone_number text default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
 v_farm_id uuid;
 v_total numeric;
 v_paid numeric;
 v_payment_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_amount is null or p_amount <= 0 then raise exception 'Payment amount must be greater than zero'; end if;
 if p_method not in ('mpesa','cash','bank','other') then raise exception 'Unsupported payment method'; end if;
 select farm_id,total_amount,amount_paid into v_farm_id,v_total,v_paid
 from public.josdor_sales where id=p_sale_id for update;
 if not found then raise exception 'Sale not found'; end if;
 if not public.josdor_is_member(v_farm_id) then raise exception 'You do not have access to this farm'; end if;
 if p_amount > greatest(v_total-v_paid,0) then raise exception 'Payment exceeds outstanding balance of %', greatest(v_total-v_paid,0); end if;
 insert into public.josdor_payments
 (farm_id,sale_id,direction,method,amount,transaction_reference,phone_number,paid_at,reconciliation_status,recorded_by)
 values (v_farm_id,p_sale_id,'received',p_method,p_amount,p_transaction_reference,p_phone_number,now(),'pending',auth.uid())
 returning id into v_payment_id;
 update public.josdor_sales
 set amount_paid=v_paid+p_amount,
     status=case when v_paid+p_amount>=v_total then 'paid' else 'part_paid' end
 where id=p_sale_id;
 return v_payment_id;
end;
$$;
revoke all on function public.josdor_record_sale_payment(uuid,text,numeric,text,text) from public;
grant execute on function public.josdor_record_sale_payment(uuid,text,numeric,text,text) to authenticated;
