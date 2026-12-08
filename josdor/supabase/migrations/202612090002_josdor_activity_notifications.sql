create or replace function public.josdor_business_event_notification()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_new jsonb:=to_jsonb(new); v_old jsonb; v_farm_id uuid; v_entity_id uuid;
 v_title text; v_message text; v_category text; v_currency text:='KES'; v_event text;
begin
 v_farm_id:=nullif(v_new->>'farm_id','')::uuid; v_entity_id:=nullif(v_new->>'id','')::uuid;
 if v_farm_id is null or v_entity_id is null then return new; end if;
 if tg_op='UPDATE' then v_old:=to_jsonb(old); if v_new=v_old then return new; end if; end if;
 select coalesce(currency_code,'KES') into v_currency from public.josdor_farms where id=v_farm_id;
 v_event:=case when tg_op='INSERT' then 'recorded' else 'updated' end;
 if tg_table_name='josdor_milk_records' then
  v_category:='milk'; v_title:=case when tg_op='INSERT' then 'Milk recorded' else 'Milk record updated' end;
  v_message:=coalesce(v_new->>'quantity_litres','0')||' litres of milk were '||v_event||' for the '||coalesce(v_new->>'session','farm')||' session on '||coalesce(v_new->>'recorded_on',current_date::text)||'.';
 elsif tg_table_name='josdor_sales' then
  v_category:='sales'; v_title:=case when tg_op='INSERT' then 'New sale recorded' else 'Sale updated' end;
  v_message:=coalesce(v_new->>'product_type','Farm product')||' sale '||coalesce(v_new->>'sale_number','')||' was '||v_event||'. Quantity: '||coalesce(v_new->>'quantity','0')||' '||coalesce(v_new->>'unit','units')||'. Total: '||v_currency||' '||coalesce(v_new->>'total_amount','0')||'. Paid: '||coalesce(v_new->>'amount_paid','0')||'. Status: '||coalesce(v_new->>'status','unpaid')||'.';
 elsif tg_table_name='josdor_payments' then
  v_category:='payments'; v_title:=case when v_new->>'reversed_at' is not null then 'Payment reversed' when v_new->>'direction'='received' then 'Payment received' else 'Farm payment recorded' end;
  v_message:='A '||coalesce(v_new->>'method','payment')||' payment of '||v_currency||' '||coalesce(v_new->>'amount','0')||' was '||case when v_new->>'reversed_at' is not null then 'reversed' else v_event end||'. Reference: '||coalesce(nullif(v_new->>'transaction_reference',''),'not provided')||'.';
 elsif tg_table_name='josdor_expenses' then
  v_category:='expenses'; v_title:=case when tg_op='INSERT' then 'New farm expense recorded' else 'Farm expense updated' end;
  v_message:=coalesce(v_new->>'category','Farm expense')||case when nullif(v_new->>'description','') is not null then ' — '||(v_new->>'description') else '' end||' was '||v_event||'. Amount: '||v_currency||' '||coalesce(v_new->>'amount','0')||'. Date: '||coalesce(v_new->>'expense_date',current_date::text)||'.';
 elsif tg_table_name='josdor_feed_records' then
  v_category:='feed'; v_title:=case when tg_op='INSERT' then 'Feed use recorded' else 'Feed record updated' end;
  v_message:=coalesce(v_new->>'feed_name','Feed')||': '||coalesce(v_new->>'quantity','0')||' '||coalesce(v_new->>'unit','')||'. Recorded cost: '||v_currency||' '||coalesce(v_new->>'cost','0')||'.';
 elsif tg_table_name='josdor_health_records' then
  v_category:='health'; v_title:=case when tg_op='INSERT' then 'Animal health record added' else 'Animal health record updated' end;
  v_message:=coalesce(v_new->>'event_type','Health event')||case when nullif(v_new->>'diagnosis','') is not null then ' — '||(v_new->>'diagnosis') else '' end||'. Date: '||coalesce(v_new->>'event_date',current_date::text)||case when coalesce(v_new->>'treatment_cost','0') not in ('0','') then '. Cost: '||v_currency||' '||(v_new->>'treatment_cost') else '' end||'.';
 elsif tg_table_name='josdor_breeding_events' then
  v_category:='reproduction'; v_title:=case when tg_op='INSERT' then 'Reproduction event recorded' else 'Reproduction event updated' end;
  v_message:=replace(coalesce(v_new->>'event_type','Animal event'),'_',' ')||' recorded for an animal on '||coalesce(v_new->>'event_date',current_date::text)||case when nullif(v_new->>'pregnancy_result','') is not null then '. Pregnancy result: '||(v_new->>'pregnancy_result') else '' end||case when nullif(v_new->>'expected_calving_date','') is not null then '. Expected calving: '||(v_new->>'expected_calving_date') else '' end||'.';
 elsif tg_table_name='josdor_animal_weights' then
  v_category:='livestock'; v_title:=case when tg_op='INSERT' then 'Animal weight recorded' else 'Animal weight updated' end;
  v_message:='Animal weight: '||coalesce(v_new->>'weight_kg','0')||' kg on '||coalesce(v_new->>'measured_on',current_date::text)||'.';
 elsif tg_table_name='josdor_animals' then
  v_category:='livestock'; v_title:=case when tg_op='INSERT' then 'New animal registered' else 'Animal record updated' end;
  v_message:=coalesce(v_new->>'tag_number','Animal')||case when nullif(v_new->>'name','') is not null then ' · '||(v_new->>'name') else '' end||' was '||v_event||'. Status: '||coalesce(v_new->>'status','active')||'.';
 elsif tg_table_name='josdor_inventory_movements' then
  v_category:='inventory'; v_title:='Inventory movement recorded';
  v_message:=replace(coalesce(v_new->>'movement_type','stock'),'_',' ')||': '||coalesce(v_new->>'quantity','0')||' units. Unit cost: '||v_currency||' '||coalesce(v_new->>'unit_cost','0')||'.';
 elsif tg_table_name='josdor_inventory_items' then
  v_category:='inventory'; v_title:=case when tg_op='INSERT' then 'Inventory item added' else 'Inventory item updated' end;
  v_message:=coalesce(v_new->>'name','Inventory item')||' — stock on hand: '||coalesce(v_new->>'quantity_on_hand','0')||' '||coalesce(v_new->>'unit','units')||'.';
 elsif tg_table_name='josdor_tasks' then
  v_category:='tasks'; v_title:=case when tg_op='INSERT' then 'New farm task created' else 'Farm task updated' end;
  v_message:=coalesce(v_new->>'title','Farm task')||' was '||v_event||'. Status: '||coalesce(v_new->>'status','pending')||case when nullif(v_new->>'due_at','') is not null then '. Due: '||(v_new->>'due_at') else '' end||'.';
 elsif tg_table_name='josdor_vendors' then
  v_category:='vendors'; v_title:=case when tg_op='INSERT' then 'Milk vendor registered' else 'Milk vendor updated' end;
  v_message:=coalesce(v_new->>'business_name',v_new->>'contact_name','Milk vendor')||' ('||coalesce(v_new->>'vendor_number','no vendor number')||') was '||v_event||'.';
 elsif tg_table_name='josdor_vendor_collections' then
  v_category:='vendors'; v_title:=case when tg_op='INSERT' then 'Vendor milk collection recorded' else 'Vendor collection updated' end;
  v_message:=coalesce(v_new->>'quantity_litres','0')||' litres collected; accepted: '||coalesce(v_new->>'accepted_litres','0')||' L; amount due: '||v_currency||' '||coalesce(v_new->>'gross_amount','0')||'. Date: '||coalesce(v_new->>'collection_date',current_date::text)||'.';
 elsif tg_table_name='josdor_vendor_settlements' then
  v_category:='vendors'; v_title:=case when tg_op='INSERT' then 'Vendor payment recorded' else 'Vendor settlement updated' end;
  v_message:='Vendor settlement of '||v_currency||' '||coalesce(v_new->>'amount','0')||' via '||coalesce(v_new->>'method','payment')||'. Reference: '||coalesce(nullif(v_new->>'reference',''),'not provided')||'.';
 elsif tg_table_name='josdor_customers' then
  v_category:='customers'; v_title:=case when tg_op='INSERT' then 'Customer registered' else 'Customer updated' end; v_message:=coalesce(v_new->>'name','Customer')||' was '||v_event||'.';
 elsif tg_table_name='josdor_employees' then
  v_category:='staff'; v_title:=case when tg_op='INSERT' then 'Farm staff record added' else 'Farm staff record updated' end; v_message:=coalesce(v_new->>'full_name',v_new->>'name','Staff member')||' was '||v_event||'.';
 elsif tg_table_name='josdor_assets' then
  v_category:='assets'; v_title:=case when tg_op='INSERT' then 'Farm asset registered' else 'Farm asset updated' end; v_message:=coalesce(v_new->>'name',v_new->>'asset_name','Farm asset')||' was '||v_event||'.';
 else return new;
 end if;

 insert into public.josdor_notifications(farm_id,recipient_user_id,title,message,category,related_entity_type,related_entity_id,dedupe_key)
 select v_farm_id,r.user_id,v_title,v_message,v_category,tg_table_name,v_entity_id,
  'activity:'||tg_table_name||':'||v_entity_id::text||':'||md5(v_new::text)||':'||r.user_id::text
 from (
  select f.owner_user_id user_id from public.josdor_farms f where f.id=v_farm_id and f.owner_user_id is not null
  union select m.user_id from public.josdor_farm_members m where m.farm_id=v_farm_id and m.is_active=true and m.role in ('owner','admin','manager','accountant')
  union select p.user_id from public.josdor_user_profiles p where p.account_type='super_admin' and p.is_active=true
  union select (v_new->>'assigned_to')::uuid where nullif(v_new->>'assigned_to','') is not null
 ) r
 where r.user_id is not null
 on conflict(farm_id,recipient_user_id,dedupe_key) where dedupe_key is not null and recipient_user_id is not null do nothing;
 return new;
end; $$;

do $$
declare t text;
begin
 foreach t in array array['josdor_expenses','josdor_feed_records','josdor_health_records','josdor_breeding_events','josdor_animal_weights','josdor_animals','josdor_inventory_movements','josdor_inventory_items','josdor_tasks','josdor_vendors','josdor_vendor_collections','josdor_vendor_settlements','josdor_customers','josdor_employees','josdor_assets'] loop
  execute format('drop trigger if exists %I on public.%I',t||'_activity_notifications',t);
  execute format('create trigger %I after insert or update on public.%I for each row execute function public.josdor_business_event_notification()',t||'_activity_notifications',t);
 end loop;
end $$;
revoke all on function public.josdor_business_event_notification() from public,anon,authenticated;