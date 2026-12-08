alter table public.josdor_sales
  add column if not exists source_milk_record_id uuid
  references public.josdor_milk_records(id) on delete set null;

create unique index if not exists josdor_sales_source_milk_record_uidx
  on public.josdor_sales(source_milk_record_id)
  where source_milk_record_id is not null;

-- Link existing automatically generated milk sales to their source production records.
update public.josdor_sales s
set source_milk_record_id = m.id
from public.josdor_milk_records m
join public.josdor_animals a on a.id = m.animal_id
where s.farm_id = m.farm_id
  and s.source_milk_record_id is null
  and s.product_type = 'milk'
  and s.sale_date::date = m.recorded_on
  and s.notes = 'Automatically generated from milk production · ' || m.session || ' session · ' || coalesce(a.tag_number,'—')
  and round(s.quantity,3) = round(m.sold_litres,3)
  and not exists (select 1 from public.josdor_sales other where other.source_milk_record_id = m.id);

create or replace function public.josdor_sync_milk_sale(
  p_milk_record_id uuid,
  p_sold_litres numeric,
  p_unit_price numeric,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_farm_id uuid;
  v_sold numeric(14,3);
  v_total numeric(14,2);
  v_sale_id uuid;
  v_amount_paid numeric(14,2);
  v_sale_number text;
  v_record_date date;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_sold_litres is null or p_sold_litres < 0 then raise exception 'Sold litres cannot be negative'; end if;
  if p_unit_price is null or p_unit_price < 0 then raise exception 'Milk selling price cannot be negative'; end if;

  select farm_id, recorded_on into v_farm_id, v_record_date
  from public.josdor_milk_records where id = p_milk_record_id for update;
  if not found then raise exception 'Milk record not found'; end if;
  if not public.josdor_has_role(v_farm_id, array['owner','admin','manager','worker']) then
    raise exception 'You do not have permission to manage this farm milk record';
  end if;

  v_sold := round(p_sold_litres,3);
  v_total := round(v_sold * p_unit_price,2);
  select id, amount_paid into v_sale_id, v_amount_paid
  from public.josdor_sales where source_milk_record_id = p_milk_record_id for update;

  if v_sold = 0 then
    if v_sale_id is not null then
      if coalesce(v_amount_paid,0) > 0 or exists(select 1 from public.josdor_payments where sale_id=v_sale_id) then
        raise exception 'This milk sale already has payments. Record a sale adjustment instead of removing its sold litres.';
      end if;
      delete from public.josdor_sales where id=v_sale_id;
    end if;
    return null;
  end if;

  if v_sale_id is not null then
    if coalesce(v_amount_paid,0) > v_total then
      raise exception 'The updated milk sale total is below the amount already paid. Adjust the payment allocation first.';
    end if;
    update public.josdor_sales
    set quantity=v_sold, unit_price=p_unit_price, total_amount=v_total,
        status=case when coalesce(v_amount_paid,0)>=v_total then 'paid'
                    when coalesce(v_amount_paid,0)>0 then 'part_paid' else 'unpaid' end,
        notes=coalesce(p_notes,notes)
    where id=v_sale_id;
    return v_sale_id;
  end if;

  v_sale_number := 'MILK-' || upper(substr(replace(p_milk_record_id::text,'-',''),1,20));
  insert into public.josdor_sales(
    farm_id,sale_number,sale_date,product_type,quantity,unit,unit_price,total_amount,
    amount_paid,status,notes,created_by,source_milk_record_id
  ) values (
    v_farm_id,v_sale_number,v_record_date::timestamptz,'milk',v_sold,'litre',
    p_unit_price,v_total,0,'unpaid',p_notes,auth.uid(),p_milk_record_id
  ) returning id into v_sale_id;
  return v_sale_id;
end;
$$;

revoke all on function public.josdor_sync_milk_sale(uuid,numeric,numeric,text) from public,anon;
grant execute on function public.josdor_sync_milk_sale(uuid,numeric,numeric,text) to authenticated;
