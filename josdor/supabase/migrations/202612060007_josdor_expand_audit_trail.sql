-- Record create/update/delete events for the operational JOSDOR tables.
create or replace function public.josdor_audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
 v_row jsonb;
 v_farm_id uuid;
 v_entity_id uuid;
begin
 v_row := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 v_farm_id := nullif(v_row->>'farm_id','')::uuid;
 v_entity_id := nullif(v_row->>'id','')::uuid;
 if v_farm_id is not null then
  insert into public.josdor_audit_logs(farm_id,actor_user_id,action,entity_type,entity_id,details)
  values(v_farm_id,auth.uid(),lower(tg_op),tg_table_name,v_entity_id,jsonb_build_object('operation',tg_op,'record_id',v_entity_id));
 end if;
 if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
do $$
declare t text;
begin
 foreach t in array array[
 'josdor_health_records','josdor_breeding_events','josdor_feed_records','josdor_expenses',
 'josdor_customers','josdor_sales','josdor_payments','josdor_inventory_items',
 'josdor_inventory_movements','josdor_employees','josdor_assets','josdor_budgets',
 'josdor_documents','josdor_notifications'
 ] loop
  execute format('drop trigger if exists %I on public.%I',t||'_audit_row_change',t);
  execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.josdor_audit_row_change()',t||'_audit_row_change',t);
 end loop;
end $$;
