-- Align security-definer RPCs and Storage writes with the farm's role policies.
create or replace function public.josdor_record_inventory_movement(
 p_item_id uuid,p_movement_type text,p_quantity numeric,p_unit_cost numeric default 0,p_reference text default null,p_notes text default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_farm_id uuid; v_current numeric; v_next numeric; v_movement_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_quantity is null or p_quantity<=0 then raise exception 'Quantity must be greater than zero'; end if;
 if p_movement_type not in ('purchase','issue','wastage','adjustment','return') then raise exception 'Unsupported stock movement type'; end if;
 select farm_id,quantity_on_hand into v_farm_id,v_current from public.josdor_inventory_items where id=p_item_id for update;
 if not found then raise exception 'Inventory item not found'; end if;
 if not public.josdor_has_role(v_farm_id,array['owner','admin','manager','worker']) then raise exception 'You do not have permission to change farm inventory'; end if;
 if p_movement_type in ('issue','wastage') then v_next:=v_current-p_quantity; else v_next:=v_current+p_quantity; end if;
 if v_next<0 then raise exception 'Insufficient stock: available %, requested %',v_current,p_quantity; end if;
 update public.josdor_inventory_items set quantity_on_hand=v_next,updated_at=now() where id=p_item_id;
 insert into public.josdor_inventory_movements(farm_id,item_id,movement_type,quantity,unit_cost,reference,movement_date,notes,recorded_by)
 values(v_farm_id,p_item_id,p_movement_type,p_quantity,coalesce(p_unit_cost,0),p_reference,now(),p_notes,auth.uid()) returning id into v_movement_id;
 return v_movement_id;
end; $$;
revoke all on function public.josdor_record_inventory_movement(uuid,text,numeric,numeric,text,text) from public;
grant execute on function public.josdor_record_inventory_movement(uuid,text,numeric,numeric,text,text) to authenticated;

create or replace function public.josdor_record_sale_payment(
 p_sale_id uuid,p_method text,p_amount numeric,p_transaction_reference text default null,p_phone_number text default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_farm_id uuid; v_total numeric; v_paid numeric; v_payment_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'Payment amount must be greater than zero'; end if;
 if p_method not in ('mpesa','cash','bank','other') then raise exception 'Unsupported payment method'; end if;
 select farm_id,total_amount,amount_paid into v_farm_id,v_total,v_paid from public.josdor_sales where id=p_sale_id for update;
 if not found then raise exception 'Sale not found'; end if;
 if not public.josdor_has_role(v_farm_id,array['owner','admin','manager','accountant']) then raise exception 'You do not have permission to post farm payments'; end if;
 if p_amount>greatest(v_total-v_paid,0) then raise exception 'Payment exceeds outstanding balance of %',greatest(v_total-v_paid,0); end if;
 insert into public.josdor_payments(farm_id,sale_id,direction,method,amount,transaction_reference,phone_number,paid_at,reconciliation_status,recorded_by)
 values(v_farm_id,p_sale_id,'received',p_method,p_amount,p_transaction_reference,p_phone_number,now(),'pending',auth.uid()) returning id into v_payment_id;
 update public.josdor_sales set amount_paid=v_paid+p_amount,status=case when v_paid+p_amount>=v_total then 'paid' else 'part_paid' end where id=p_sale_id;
 return v_payment_id;
end; $$;
revoke all on function public.josdor_record_sale_payment(uuid,text,numeric,text,text) from public;
grant execute on function public.josdor_record_sale_payment(uuid,text,numeric,text,text) to authenticated;

drop policy if exists josdor_documents_insert on storage.objects;
create policy josdor_documents_insert on storage.objects for insert to authenticated
with check (bucket_id='josdor-documents' and public.josdor_has_role(((storage.foldername(name))[1])::uuid,array['owner','admin','manager','vet','worker','accountant']));
drop policy if exists josdor_documents_update on storage.objects;
create policy josdor_documents_update on storage.objects for update to authenticated
using (bucket_id='josdor-documents' and public.josdor_has_role(((storage.foldername(name))[1])::uuid,array['owner','admin','manager','vet','worker','accountant']))
with check (bucket_id='josdor-documents' and public.josdor_has_role(((storage.foldername(name))[1])::uuid,array['owner','admin','manager','vet','worker','accountant']));
drop policy if exists josdor_documents_delete on storage.objects;
create policy josdor_documents_delete on storage.objects for delete to authenticated
using (bucket_id='josdor-documents' and public.josdor_has_role(((storage.foldername(name))[1])::uuid,array['owner','admin','manager','vet','worker','accountant']));
