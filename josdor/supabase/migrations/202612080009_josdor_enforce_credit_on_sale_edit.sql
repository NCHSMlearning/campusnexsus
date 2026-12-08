create or replace function public.josdor_validate_sale_credit_update()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_limit numeric:=0; v_outstanding numeric:=0;
begin
 if new.customer_id is null then return new; end if;
 select credit_limit into v_limit from public.josdor_customers where id=new.customer_id and farm_id=new.farm_id;
 if not found then raise exception 'Selected customer does not belong to this farm'; end if;
 if coalesce(v_limit,0)<=0 then return new; end if;
 select coalesce(sum(greatest(total_amount-amount_paid,0)),0) into v_outstanding
 from public.josdor_sales where farm_id=new.farm_id and customer_id=new.customer_id
 and id<>new.id and status in ('unpaid','part_paid');
 if v_outstanding+greatest(new.total_amount-new.amount_paid,0)>v_limit then
  raise exception 'Customer credit limit exceeded. Outstanding including this invoice would be KES %, limit KES %',round(v_outstanding+greatest(new.total_amount-new.amount_paid,0),2),round(v_limit,2);
 end if;
 return new;
end; $$;
drop trigger if exists josdor_sales_credit_update_guard on public.josdor_sales;
create trigger josdor_sales_credit_update_guard before update of customer_id,total_amount on public.josdor_sales
for each row execute function public.josdor_validate_sale_credit_update();
