-- Create actionable farm activity notifications for owners, admins and platform superadmins.
create or replace function public.josdor_business_event_notification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb;
  v_farm_id uuid;
  v_entity_id uuid;
  v_title text;
  v_message text;
  v_category text;
  v_event text;
  v_amount text;
  v_currency text := 'KES';
begin
  v_farm_id := (v_new->>'farm_id')::uuid;
  v_entity_id := (v_new->>'id')::uuid;

  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    if tg_table_name = 'josdor_milk_records'
       and v_new->'quantity_litres' is not distinct from v_old->'quantity_litres'
       and v_new->'session' is not distinct from v_old->'session'
       and v_new->'recorded_on' is not distinct from v_old->'recorded_on'
       and v_new->'animal_id' is not distinct from v_old->'animal_id' then
      return new;
    elsif tg_table_name = 'josdor_sales'
       and v_new->'quantity' is not distinct from v_old->'quantity'
       and v_new->'unit_price' is not distinct from v_old->'unit_price'
       and v_new->'total_amount' is not distinct from v_old->'total_amount'
       and v_new->'status' is not distinct from v_old->'status'
       and v_new->'product_type' is not distinct from v_old->'product_type' then
      return new;
    elsif tg_table_name = 'josdor_payments'
       and v_new->'amount' is not distinct from v_old->'amount'
       and v_new->'method' is not distinct from v_old->'method'
       and v_new->'direction' is not distinct from v_old->'direction'
       and v_new->'transaction_reference' is not distinct from v_old->'transaction_reference'
       and v_new->'reversed_at' is not distinct from v_old->'reversed_at' then
      return new;
    end if;
  end if;

  select coalesce(currency_code, 'KES') into v_currency
  from public.josdor_farms where id = v_farm_id;

  if tg_table_name = 'josdor_milk_records' then
    v_category := 'milk';
    v_event := case when tg_op = 'INSERT' then 'recorded' else 'updated' end;
    v_title := case when tg_op = 'INSERT' then 'Milk recorded' else 'Milk record updated' end;
    v_message := coalesce(v_new->>'quantity_litres', '0') || ' litres of milk were ' || v_event ||
      ' for the ' || coalesce(v_new->>'session', 'farm') || ' session on ' ||
      coalesce(v_new->>'recorded_on', current_date::text) || '.';
  elsif tg_table_name = 'josdor_sales' then
    v_category := 'sales';
    v_event := case when tg_op = 'INSERT' then 'recorded' else 'updated' end;
    v_title := case when tg_op = 'INSERT' then 'New sale recorded' else 'Sale updated' end;
    v_amount := coalesce(v_new->>'total_amount', '0');
    v_message := coalesce(v_new->>'product_type', 'Farm product') || ' sale ' ||
      coalesce(v_new->>'sale_number', '') || ' was ' || v_event ||
      '. Quantity: ' || coalesce(v_new->>'quantity', '0') || ' ' || coalesce(v_new->>'unit', 'units') ||
      '. Total: ' || v_currency || ' ' || v_amount ||
      '. Paid: ' || coalesce(v_new->>'amount_paid', '0') ||
      '. Status: ' || coalesce(v_new->>'status', 'unpaid') || '.';
  elsif tg_table_name = 'josdor_payments' then
    v_category := 'payments';
    if v_new->>'reversed_at' is not null then
      v_title := 'Sale payment reversed';
      v_message := 'A payment of ' || v_currency || ' ' || coalesce(v_new->>'amount', '0') ||
        ' was reversed. Reference: ' || coalesce(nullif(v_new->>'transaction_reference', ''), 'not provided') || '.';
    else
      v_title := case when v_new->>'direction' = 'paid' then 'Farm payment recorded' else 'Payment received' end;
      v_message := 'A ' || coalesce(v_new->>'method', 'payment') || ' payment of ' ||
        v_currency || ' ' || coalesce(v_new->>'amount', '0') || ' was recorded. Reference: ' ||
        coalesce(nullif(v_new->>'transaction_reference', ''), 'not provided') || '.';
    end if;
  else
    return new;
  end if;

  insert into public.josdor_notifications
    (farm_id, recipient_user_id, title, message, category, related_entity_type, related_entity_id, dedupe_key)
  select
    v_farm_id,
    recipients.user_id,
    v_title,
    v_message,
    v_category,
    tg_table_name,
    v_entity_id,
    'business-event:' || tg_table_name || ':' || v_entity_id::text || ':' || recipients.user_id::text
  from (
    select f.owner_user_id as user_id
    from public.josdor_farms f
    where f.id = v_farm_id and f.owner_user_id is not null
    union
    select m.user_id
    from public.josdor_farm_members m
    where m.farm_id = v_farm_id
      and m.is_active = true
      and m.role in ('owner', 'admin')
    union
    select p.user_id
    from public.josdor_user_profiles p
    where p.account_type = 'super_admin' and p.is_active = true
  ) recipients
  where recipients.user_id is not null
  on conflict (farm_id, dedupe_key) where dedupe_key is not null do nothing;

  return new;
end;
$$;

drop trigger if exists josdor_milk_business_notifications on public.josdor_milk_records;
create trigger josdor_milk_business_notifications
after insert or update on public.josdor_milk_records
for each row execute function public.josdor_business_event_notification();

drop trigger if exists josdor_sales_business_notifications on public.josdor_sales;
create trigger josdor_sales_business_notifications
after insert or update on public.josdor_sales
for each row execute function public.josdor_business_event_notification();

drop trigger if exists josdor_payments_business_notifications on public.josdor_payments;
create trigger josdor_payments_business_notifications
after insert or update on public.josdor_payments
for each row execute function public.josdor_business_event_notification();

revoke all on function public.josdor_business_event_notification() from public, anon, authenticated;
