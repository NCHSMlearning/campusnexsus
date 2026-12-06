-- Atomic inventory movements: balance update and movement ledger insert commit together.
create or replace function public.josdor_record_inventory_movement(
 p_item_id uuid,
 p_movement_type text,
 p_quantity numeric,
 p_unit_cost numeric default 0,
 p_reference text default null,
 p_notes text default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
 v_farm_id uuid;
 v_current numeric;
 v_next numeric;
 v_movement_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_quantity is null or p_quantity <= 0 then raise exception 'Quantity must be greater than zero'; end if;
 if p_movement_type not in ('purchase','issue','wastage','adjustment','return') then raise exception 'Unsupported stock movement type'; end if;
 select farm_id, quantity_on_hand into v_farm_id, v_current
 from public.josdor_inventory_items where id = p_item_id for update;
 if not found then raise exception 'Inventory item not found'; end if;
 if not public.josdor_is_member(v_farm_id) then raise exception 'You do not have access to this farm'; end if;
 if p_movement_type in ('issue','wastage') then v_next := v_current - p_quantity;
 else v_next := v_current + p_quantity; end if;
 if v_next < 0 then raise exception 'Insufficient stock: available %, requested %', v_current, p_quantity; end if;
 update public.josdor_inventory_items set quantity_on_hand = v_next, updated_at = now() where id = p_item_id;
 insert into public.josdor_inventory_movements
 (farm_id,item_id,movement_type,quantity,unit_cost,reference,movement_date,notes,recorded_by)
 values (v_farm_id,p_item_id,p_movement_type,p_quantity,coalesce(p_unit_cost,0),p_reference,now(),p_notes,auth.uid())
 returning id into v_movement_id;
 return v_movement_id;
end;
$$;
revoke all on function public.josdor_record_inventory_movement(uuid,text,numeric,numeric,text,text) from public;
grant execute on function public.josdor_record_inventory_movement(uuid,text,numeric,numeric,text,text) to authenticated;
