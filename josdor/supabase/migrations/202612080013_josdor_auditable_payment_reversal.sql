-- Auditable, atomic payment reversal for the JOSDOR payments register.
alter table public.josdor_payments
  add column if not exists reversed_at timestamptz,
  add column if not exists reversed_by uuid references auth.users(id) on delete set null,
  add column if not exists reversal_reason text;

create or replace function public.josdor_reverse_payment(p_payment_id uuid, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.josdor_payments%rowtype;
  v_sale public.josdor_sales%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into v_payment
  from public.josdor_payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'Payment record not found';
  end if;

  if not public.josdor_has_role(v_payment.farm_id, array['owner','admin','manager','accountant']) then
    raise exception 'You do not have permission to reverse farm payments';
  end if;

  if v_payment.reconciliation_status = 'reversed' then
    raise exception 'This payment has already been reversed';
  end if;

  if v_payment.sale_id is not null and v_payment.direction = 'received' then
    select * into v_sale
    from public.josdor_sales
    where id = v_payment.sale_id
    for update;

    if not found or v_sale.farm_id <> v_payment.farm_id then
      raise exception 'The linked sale could not be verified';
    end if;

    if v_sale.status = 'cancelled' then
      raise exception 'A payment linked to a cancelled sale cannot be reversed here';
    end if;

    if v_payment.amount > v_sale.amount_paid then
      raise exception 'Payment amount exceeds the sale recorded paid balance; reconcile the sale before reversing';
    end if;

    update public.josdor_sales
    set amount_paid = greatest(0, amount_paid - v_payment.amount),
        status = case
          when greatest(0, amount_paid - v_payment.amount) >= total_amount then 'paid'
          when greatest(0, amount_paid - v_payment.amount) > 0 then 'part_paid'
          else 'unpaid'
        end
    where id = v_sale.id;
  end if;

  update public.josdor_payments
  set reconciliation_status = 'reversed',
      reversed_at = now(),
      reversed_by = auth.uid(),
      reversal_reason = coalesce(nullif(trim(p_reason), ''), 'Reversed by an authorized farm user')
  where id = p_payment_id;

  return p_payment_id;
end;
$$;

revoke all on function public.josdor_reverse_payment(uuid, text) from public, anon;
grant execute on function public.josdor_reverse_payment(uuid, text) to authenticated;
