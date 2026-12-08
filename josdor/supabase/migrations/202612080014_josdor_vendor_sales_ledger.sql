-- Link vendor milk collections to the farm sales ledger and allocate receipts.
alter table public.josdor_vendor_collections
  add column if not exists sale_id uuid references public.josdor_sales(id) on delete restrict;
create unique index if not exists josdor_vendor_collection_sale_uidx
  on public.josdor_vendor_collections(sale_id) where sale_id is not null;

create or replace function public.josdor_record_vendor_collection_sale(
 p_vendor_id uuid,
 p_quantity_litres numeric,
 p_accepted_litres numeric,
 p_collection_date date default current_date,
 p_price_per_litre numeric default null,
 p_quality_grade text default null,
 p_rejection_reason text default null,
 p_notes text default null
) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_collection_id uuid;
 v_collection public.josdor_vendor_collections%rowtype;
 v_vendor public.josdor_vendors%rowtype;
 v_sale_id uuid;
begin
 v_collection_id:=public.josdor_record_vendor_collection(
   p_vendor_id,p_quantity_litres,p_accepted_litres,p_collection_date,
   p_price_per_litre,p_quality_grade,p_rejection_reason,p_notes
 );
 select * into v_collection from public.josdor_vendor_collections where id=v_collection_id;
 select * into v_vendor from public.josdor_vendors where id=p_vendor_id;
 v_sale_id:=public.josdor_create_sale(
   v_vendor.farm_id,
   'VND-'||v_vendor.vendor_number||'-'||upper(substr(replace(v_collection_id::text,'-',''),1,10)),
   null,'milk',v_collection.accepted_litres,'litre',v_collection.price_per_litre,0,
   (v_collection.collection_date::timestamp+time '08:00') at time zone 'Africa/Nairobi',
   'Vendor milk collection · '||v_vendor.contact_name||' · collection '||v_collection_id::text
 );
 update public.josdor_vendor_collections set sale_id=v_sale_id where id=v_collection_id;
 return v_collection_id;
end; $$;

create or replace function public.josdor_record_vendor_settlement(
 p_vendor_id uuid,p_amount numeric,p_method text,p_reference text default null
) returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_vendor public.josdor_vendors%rowtype;
 v_sale record;
 v_remaining numeric(14,2);
 v_due numeric(14,2);
 v_allocate numeric(14,2);
 v_count integer:=0;
 v_period_start date;
 v_period_end date;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'Payment amount must be greater than zero'; end if;
 if p_method not in ('mpesa','cash','bank','other') then raise exception 'Unsupported payment method'; end if;
 select * into v_vendor from public.josdor_vendors where id=p_vendor_id and status='active' for update;
 if not found then raise exception 'Active vendor not found'; end if;
 if not (public.josdor_is_super_admin() or public.josdor_can_manage_farm(v_vendor.farm_id)) then
   raise exception 'You do not have permission to record vendor payments';
 end if;
 v_remaining:=round(p_amount,2);
 for v_sale in
   select s.id,s.total_amount,s.amount_paid,c.collection_date
   from public.josdor_vendor_collections c
   join public.josdor_sales s on s.id=c.sale_id
   where c.vendor_id=p_vendor_id and s.status in ('unpaid','part_paid')
   order by c.collection_date,c.created_at
   for update of s
 loop
   v_due:=greatest(round(v_sale.total_amount-v_sale.amount_paid,2),0);
   if v_due>0 and v_remaining>0 then
     v_allocate:=least(v_due,v_remaining);
     perform public.josdor_record_sale_payment(
       v_sale.id,p_method,v_allocate,
       case when nullif(trim(coalesce(p_reference,'')),'') is null then null
            else trim(p_reference)||case when v_count>0 then '-'||v_count::text else '' end end,
       null
     );
     v_remaining:=round(v_remaining-v_allocate,2);
     v_count:=v_count+1;
     v_period_start:=coalesce(v_period_start,v_sale.collection_date);
     v_period_end:=v_sale.collection_date;
   end if;
 end loop;
 if v_remaining>0 then raise exception 'Payment exceeds vendor outstanding balance by KES %',v_remaining; end if;
 insert into public.josdor_vendor_settlements(farm_id,vendor_id,period_start,period_end,amount,method,reference,paid_at,recorded_by,notes)
 values(v_vendor.farm_id,p_vendor_id,coalesce(v_period_start,current_date),coalesce(v_period_end,current_date),round(p_amount,2),p_method,nullif(trim(coalesce(p_reference,'')),''),now(),auth.uid(),'Allocated to vendor milk collection sales');
 return v_count;
end; $$;

revoke all on function public.josdor_record_vendor_collection_sale(uuid,numeric,numeric,date,numeric,text,text,text) from public,anon;
revoke all on function public.josdor_record_vendor_settlement(uuid,numeric,text,text) from public,anon;
grant execute on function public.josdor_record_vendor_collection_sale(uuid,numeric,numeric,date,numeric,text,text,text) to authenticated;
grant execute on function public.josdor_record_vendor_settlement(uuid,numeric,text,text) to authenticated;
