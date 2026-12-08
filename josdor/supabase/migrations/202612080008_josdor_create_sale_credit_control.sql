create or replace function public.josdor_create_sale(
 p_farm_id uuid,
 p_sale_number text,
 p_customer_id uuid,
 p_product_type text,
 p_quantity numeric,
 p_unit text,
 p_unit_price numeric,
 p_initial_payment numeric default 0,
 p_sale_date timestamptz default now(),
 p_notes text default null
) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_total numeric(14,2); v_credit_limit numeric(14,2):=0; v_outstanding numeric(14,2):=0; v_sale_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not public.josdor_has_role(p_farm_id,array['owner','admin','manager','accountant']) then raise exception 'You do not have permission to create farm sales'; end if;
 if coalesce(trim(p_sale_number),'')='' then raise exception 'Sale number is required'; end if;
 if p_quantity is null or p_quantity<=0 then raise exception 'Sale quantity must be greater than zero'; end if;
 if p_unit_price is null or p_unit_price<0 then raise exception 'Unit price must not be negative'; end if;
 if coalesce(p_initial_payment,0)<0 then raise exception 'Initial payment must not be negative'; end if;
 v_total:=round(p_quantity*p_unit_price,2);
 if coalesce(p_initial_payment,0)>v_total then raise exception 'Initial payment cannot exceed the sale total'; end if;
 if p_customer_id is not null then
  select credit_limit into v_credit_limit from public.josdor_customers where id=p_customer_id and farm_id=p_farm_id;
  if not found then raise exception 'Selected customer does not belong to this farm'; end if;
  if coalesce(v_credit_limit,0)>0 then
   select coalesce(sum(greatest(total_amount-amount_paid,0)),0) into v_outstanding
   from public.josdor_sales where farm_id=p_farm_id and customer_id=p_customer_id and status in ('unpaid','part_paid');
   if v_outstanding+(v_total-coalesce(p_initial_payment,0))>v_credit_limit then
    raise exception 'Customer credit limit exceeded. Current balance KES %, new balance KES %, credit limit KES %',round(v_outstanding,2),round(v_outstanding+v_total-coalesce(p_initial_payment,0),2),round(v_credit_limit,2);
   end if;
  end if;
 end if;
 insert into public.josdor_sales(farm_id,customer_id,sale_number,sale_date,product_type,quantity,unit,unit_price,total_amount,amount_paid,status,notes,created_by)
 values(p_farm_id,p_customer_id,trim(p_sale_number),coalesce(p_sale_date,now()),coalesce(nullif(trim(p_product_type),''),'milk'),p_quantity,coalesce(nullif(trim(p_unit),''),'litre'),p_unit_price,v_total,0,'unpaid',p_notes,auth.uid())
 returning id into v_sale_id;
 if coalesce(p_initial_payment,0)>0 then
  perform public.josdor_record_sale_payment(v_sale_id,'cash',p_initial_payment,null,null);
 end if;
 return v_sale_id;
end; $$;
revoke all on function public.josdor_create_sale(uuid,text,uuid,text,numeric,text,numeric,numeric,timestamptz,text) from public,anon;
grant execute on function public.josdor_create_sale(uuid,text,uuid,text,numeric,text,numeric,numeric,timestamptz,text) to authenticated;
