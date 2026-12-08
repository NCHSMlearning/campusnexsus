-- JOSDOR Farm intelligence expansion. Safe to apply after 202612080003.
drop index if exists public.josdor_notifications_dedupe_uidx;
create unique index if not exists josdor_notifications_recipient_dedupe_uidx
 on public.josdor_notifications(farm_id,recipient_user_id,dedupe_key)
 where dedupe_key is not null and recipient_user_id is not null;

create or replace function public.josdor_emit_farm_notification(
 p_farm_id uuid,p_title text,p_message text,p_category text,p_entity_type text,
 p_entity_id uuid,p_scheduled_for timestamptz,p_dedupe_key text
) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into public.josdor_notifications(farm_id,recipient_user_id,title,message,category,related_entity_type,related_entity_id,scheduled_for,dedupe_key)
 select p_farm_id,m.user_id,p_title,p_message,p_category,p_entity_type,p_entity_id,p_scheduled_for,p_dedupe_key
 from public.josdor_farm_members m where m.farm_id=p_farm_id and m.is_active
 on conflict(farm_id,recipient_user_id,dedupe_key) where dedupe_key is not null and recipient_user_id is not null do nothing;
end; $$;
revoke all on function public.josdor_emit_farm_notification(uuid,text,text,text,text,uuid,timestamptz,text) from public,anon,authenticated;

create or replace function public.josdor_reproduction_event_intelligence()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_event text:=lower(trim(coalesce(new.event_type,''))); v_tag text; v_name text;
 v_heat date; v_service date; v_pregnant boolean:=false; v_edd date; v_check_due date;
 v_next_heat date;
begin
 select a.tag_number,coalesce(nullif(a.name,''),a.tag_number) into v_tag,v_name
 from public.josdor_animals a where a.id=new.animal_id and a.farm_id=new.farm_id;
 if v_tag is null then raise exception 'Breeding animal does not belong to this farm'; end if;
 select last_heat_date,last_service_date,pregnancy_confirmed,expected_calving_date
 into v_heat,v_service,v_pregnant,v_edd from public.josdor_reproduction_forecasts
 where farm_id=new.farm_id and animal_id=new.animal_id;
 if v_event in ('heat','oestrus','estrus') then
  v_heat:=new.event_date; v_next_heat:=new.event_date+21; v_service:=null; v_pregnant:=false; v_edd:=null; v_check_due:=null;
  update public.josdor_notifications set read_at=coalesce(read_at,now())
   where farm_id=new.farm_id and related_entity_type='animal' and related_entity_id=new.animal_id and read_at is null
    and (dedupe_key like 'heat-watch:'||new.animal_id::text||':%' or dedupe_key like 'next-heat:'||new.animal_id::text||':%' or dedupe_key like 'service-return-heat:'||new.animal_id::text||':%' or dedupe_key like 'return-heat:'||new.animal_id::text||':%');
  perform public.josdor_emit_farm_notification(new.farm_id,'Heat detected · '||v_tag,v_name||' ('||v_tag||') was recorded on heat. Observe for standing heat and arrange timely insemination if appropriate.','breeding','animal',new.animal_id,now(),'heat-now:'||new.id::text);
  perform public.josdor_emit_farm_notification(new.farm_id,'Heat cycle approaching · '||v_tag,'Watch for signs of heat from '||to_char(new.event_date+18,'DD Mon YYYY')||'. Estimated next cycle date is '||to_char(v_next_heat,'DD Mon YYYY')||'.','breeding','animal',new.animal_id,((new.event_date+18)::timestamp+time '08:00') at time zone 'Africa/Nairobi','heat-watch:'||new.animal_id::text||':'||(new.event_date+21)::text);
  perform public.josdor_emit_farm_notification(new.farm_id,'Expected heat window · '||v_tag,'A 21-day cycle estimate places the next heat around '||to_char(v_next_heat,'DD Mon YYYY')||'. Check the cow; cycle length varies.','breeding','animal',new.animal_id,(v_next_heat::timestamp+time '06:00') at time zone 'Africa/Nairobi','next-heat:'||new.animal_id::text||':'||v_next_heat::text);
 elsif v_event in ('insemination','natural_mating','service','ai') then
  v_service:=new.event_date; v_check_due:=new.event_date+30; v_pregnant:=false; v_edd:=coalesce(new.expected_calving_date,new.event_date+283);
  v_next_heat:=new.event_date+21;
  update public.josdor_notifications set read_at=coalesce(read_at,now())
   where farm_id=new.farm_id and related_entity_type='animal' and related_entity_id=new.animal_id and read_at is null
    and (dedupe_key like 'heat-watch:'||new.animal_id::text||':%' or dedupe_key like 'next-heat:'||new.animal_id::text||':%' or dedupe_key like 'return-heat:'||new.animal_id::text||':%');
  perform public.josdor_emit_farm_notification(new.farm_id,'Pregnancy check due · '||v_tag,'Schedule a pregnancy examination for '||v_name||' around '||to_char(v_check_due,'DD Mon YYYY')||'.','breeding','animal',new.animal_id,(v_check_due::timestamp+time '07:00') at time zone 'Africa/Nairobi','preg-check:'||new.animal_id::text||':'||new.event_date::text);
  perform public.josdor_emit_farm_notification(new.farm_id,'Watch for return to heat · '||v_tag,'Observe for a return to heat from '||to_char(new.event_date+18,'DD Mon YYYY')||' after the recorded service.','breeding','animal',new.animal_id,((new.event_date+18)::timestamp+time '08:00') at time zone 'Africa/Nairobi','service-return-heat:'||new.animal_id::text||':'||new.event_date::text);
 elsif v_event in ('pregnancy_check','pregnancy diagnosis','pregnancy_diagnosis') then
  v_pregnant:=lower(trim(coalesce(new.pregnancy_result,''))) in ('positive','pregnant','confirmed');
  if v_service is null then
   select max(event_date) into v_service from public.josdor_breeding_events where farm_id=new.farm_id and animal_id=new.animal_id and lower(event_type) in ('insemination','natural_mating','service','ai') and event_date<=new.event_date;
  end if;
  if v_pregnant then
   update public.josdor_notifications set read_at=coalesce(read_at,now()) where farm_id=new.farm_id and related_entity_type='animal' and related_entity_id=new.animal_id and read_at is null and (dedupe_key like 'service-return-heat:'||new.animal_id::text||':%' or dedupe_key like 'return-heat:'||new.animal_id::text||':%');
   v_edd:=coalesce(new.expected_calving_date,v_edd,v_service+283); v_next_heat:=null;
   if v_edd is not null then
    perform public.josdor_emit_farm_notification(new.farm_id,'Calving preparation · '||v_tag,v_name||' is expected to calve around '||to_char(v_edd,'DD Mon YYYY')||'. Prepare the maternity area and monitor the cow.','breeding','animal',new.animal_id,((v_edd-14)::timestamp+time '08:00') at time zone 'Africa/Nairobi','calving-prep:'||new.animal_id::text||':'||v_edd::text);
    perform public.josdor_emit_farm_notification(new.farm_id,'Calving approaching · '||v_tag,'Expected calving is in approximately two days ('||to_char(v_edd,'DD Mon YYYY')||'). Increase observation and have assistance ready.','breeding','animal',new.animal_id,((v_edd-2)::timestamp+time '06:00') at time zone 'Africa/Nairobi','calving-soon:'||new.animal_id::text||':'||v_edd::text);
    perform public.josdor_emit_farm_notification(new.farm_id,'Expected calving today · '||v_tag,v_name||' is at the estimated calving date. Observe closely; contact a veterinarian if there are signs of difficulty.','breeding','animal',new.animal_id,(v_edd::timestamp+time '06:00') at time zone 'Africa/Nairobi','calving-day:'||new.animal_id::text||':'||v_edd::text);
   end if;
  else
   v_edd:=null;
   if v_service is not null then v_next_heat:=v_service+21;
    perform public.josdor_emit_farm_notification(new.farm_id,'Heat may return · '||v_tag,'Pregnancy result was negative. The expected return-to-heat window was around '||to_char(v_next_heat,'DD Mon YYYY')||'. Check whether she has returned to heat; contact a veterinarian if no signs are observed.','breeding','animal',new.animal_id,now(),'return-heat:'||new.animal_id::text||':'||v_next_heat::text);
   end if;
  end if;
 elsif v_event='calving' then
  update public.josdor_notifications set read_at=coalesce(read_at,now()) where farm_id=new.farm_id and related_entity_type='animal' and related_entity_id=new.animal_id and read_at is null and (dedupe_key like 'calving-prep:'||new.animal_id::text||':%' or dedupe_key like 'calving-soon:'||new.animal_id::text||':%' or dedupe_key like 'calving-day:'||new.animal_id::text||':%');
  v_heat:=null;v_service:=null;v_pregnant:=false;v_edd:=null;v_check_due:=null;v_next_heat:=null;
 end if;
 insert into public.josdor_reproduction_forecasts(farm_id,animal_id,last_heat_date,next_expected_heat_date,last_service_date,pregnancy_check_due_date,pregnancy_confirmed,expected_calving_date,last_event_at,updated_at)
 values(new.farm_id,new.animal_id,v_heat,
 case when v_event in ('heat','oestrus','estrus','insemination','natural_mating','service','ai','pregnancy_check','pregnancy diagnosis','pregnancy_diagnosis','calving') then v_next_heat else (select f.next_expected_heat_date from public.josdor_reproduction_forecasts f where f.farm_id=new.farm_id and f.animal_id=new.animal_id) end,
 v_service,v_check_due,v_pregnant,v_edd,now(),now())
 on conflict(farm_id,animal_id) do update set last_heat_date=excluded.last_heat_date,
 next_expected_heat_date=case when v_event in ('heat','oestrus','estrus','insemination','natural_mating','service','ai','pregnancy_check','pregnancy diagnosis','pregnancy_diagnosis','calving') then excluded.next_expected_heat_date else josdor_reproduction_forecasts.next_expected_heat_date end,
 last_service_date=excluded.last_service_date,pregnancy_check_due_date=excluded.pregnancy_check_due_date,
 pregnancy_confirmed=excluded.pregnancy_confirmed,expected_calving_date=excluded.expected_calving_date,last_event_at=now(),updated_at=now();
 return new;
end; $$;

create or replace function public.josdor_health_reminder_intelligence()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_tag text; v_name text;
begin
 select tag_number,coalesce(nullif(name,''),tag_number) into v_tag,v_name from public.josdor_animals where id=new.animal_id and farm_id=new.farm_id;
 if new.follow_up_date is not null then
  perform public.josdor_emit_farm_notification(new.farm_id,'Veterinary follow-up due · '||coalesce(v_tag,'Animal'),coalesce(v_name,'Animal')||' has a follow-up scheduled for '||to_char(new.follow_up_date,'DD Mon YYYY')||'. Review the health record.','health','animal',new.animal_id,(new.follow_up_date::timestamp+time '08:00') at time zone 'Africa/Nairobi','health-followup:'||new.id::text);
 end if;
 if new.withdrawal_until is not null then
  perform public.josdor_emit_farm_notification(new.farm_id,'Milk withdrawal review · '||coalesce(v_tag,'Animal'),'Check veterinary instructions and confirm the withdrawal period has ended before returning milk from '||coalesce(v_name,'this animal')||' to the milk supply.','health','animal',new.animal_id,(new.withdrawal_until::timestamp+time '06:00') at time zone 'Africa/Nairobi','milk-withdrawal-review:'||new.id::text);
 end if;
 return new;
end; $$;
drop trigger if exists josdor_health_reminder_trigger on public.josdor_health_records;
create trigger josdor_health_reminder_trigger after insert or update of follow_up_date,withdrawal_until on public.josdor_health_records for each row execute function public.josdor_health_reminder_intelligence();

create or replace function public.josdor_milk_drop_intelligence()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_avg numeric; v_count integer; v_tag text; v_name text;
begin
 select count(*),avg(daily_litres) into v_count,v_avg from (
  select recorded_on,sum(quantity_litres) daily_litres from public.josdor_milk_records
  where farm_id=new.farm_id and animal_id=new.animal_id and session=new.session and recorded_on>=new.recorded_on-14 and recorded_on<new.recorded_on group by recorded_on
 ) history;
 if v_count>=3 and v_avg>=2 and new.quantity_litres<=v_avg*0.75 then
  select tag_number,coalesce(nullif(name,''),tag_number) into v_tag,v_name from public.josdor_animals where id=new.animal_id and farm_id=new.farm_id;
  perform public.josdor_emit_farm_notification(new.farm_id,'Milk yield drop detected · '||coalesce(v_tag,'Cow'),coalesce(v_name,'This cow')||' produced '||round(new.quantity_litres,1)||' L in the '||new.session||' session, at least 25% below its recent average of '||round(v_avg,1)||' L. Check recording completeness, feed, water, heat and health; this alert is not a diagnosis.','production','animal',new.animal_id,now(),'milk-drop:'||new.animal_id::text||':'||new.recorded_on::text||':'||new.session);
 end if;
 return new;
end; $$;
drop trigger if exists josdor_milk_drop_trigger on public.josdor_milk_records;
create trigger josdor_milk_drop_trigger after insert on public.josdor_milk_records for each row execute function public.josdor_milk_drop_intelligence();

create or replace function public.josdor_low_stock_intelligence()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.quantity_on_hand<=new.reorder_level then
  perform public.josdor_emit_farm_notification(new.farm_id,'Low stock · '||new.name,new.name||' is at '||new.quantity_on_hand||' '||new.unit||', at or below reorder level '||new.reorder_level||' '||new.unit||'. Arrange replenishment.','inventory','inventory_item',new.id,now(),'low-stock:'||new.id::text||':'||current_date::text);
 end if;
 return new;
end; $$;
drop trigger if exists josdor_low_stock_trigger on public.josdor_inventory_items;
create trigger josdor_low_stock_trigger after insert or update of quantity_on_hand,reorder_level on public.josdor_inventory_items for each row execute function public.josdor_low_stock_intelligence();

create or replace function public.josdor_validate_animal_parentage()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare v_dam record; v_sire record;
begin
 if new.dam_id is not null then
  if new.dam_id=new.id then raise exception 'An animal cannot be its own dam'; end if;
  select farm_id,sex into v_dam from public.josdor_animals where id=new.dam_id;
  if not found or v_dam.farm_id<>new.farm_id then raise exception 'Dam must belong to the same farm'; end if;
  if v_dam.sex='male' then raise exception 'Dam must be a female animal'; end if;
 end if;
 if new.sire_id is not null then
  if new.sire_id=new.id then raise exception 'An animal cannot be its own sire'; end if;
  select farm_id,sex into v_sire from public.josdor_animals where id=new.sire_id;
  if not found or v_sire.farm_id<>new.farm_id then raise exception 'Sire must belong to the same farm'; end if;
  if v_sire.sex='female' then raise exception 'Sire must be a male animal'; end if;
 end if;
 return new;
end; $$;
drop trigger if exists josdor_animal_parentage_validate on public.josdor_animals;
create trigger josdor_animal_parentage_validate before insert or update of farm_id,dam_id,sire_id on public.josdor_animals for each row execute function public.josdor_validate_animal_parentage();

create table if not exists public.josdor_animal_weights (
 id uuid primary key default gen_random_uuid(),farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 animal_id uuid not null references public.josdor_animals(id) on delete cascade,measured_on date not null default current_date,
 weight_kg numeric(10,2) not null check(weight_kg>0),body_condition_score numeric(3,1) check(body_condition_score is null or body_condition_score between 1 and 5),
 notes text,recorded_by uuid references auth.users(id) on delete set null default auth.uid(),created_at timestamptz not null default now()
);
create index if not exists josdor_animal_weights_history_idx on public.josdor_animal_weights(farm_id,animal_id,measured_on desc);
alter table public.josdor_animal_weights enable row level security;
drop policy if exists josdor_animal_weights_member_read on public.josdor_animal_weights;
create policy josdor_animal_weights_member_read on public.josdor_animal_weights for select to authenticated using(public.josdor_is_member(farm_id));
drop policy if exists josdor_animal_weights_authorized_write on public.josdor_animal_weights;
create policy josdor_animal_weights_authorized_write on public.josdor_animal_weights for all to authenticated using(public.josdor_has_role(farm_id,array['owner','admin','manager','vet','worker'])) with check(public.josdor_has_role(farm_id,array['owner','admin','manager','vet','worker']));
grant select,insert,update,delete on public.josdor_animal_weights to authenticated;

create or replace function public.josdor_validate_weight_animal()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare v_farm uuid;
begin
 select farm_id into v_farm from public.josdor_animals where id=new.animal_id;
 if not found or v_farm<>new.farm_id then raise exception 'Weight record animal must belong to the same farm'; end if;
 return new;
end; $$;
drop trigger if exists josdor_weight_animal_validate on public.josdor_animal_weights;
create trigger josdor_weight_animal_validate before insert or update of farm_id,animal_id on public.josdor_animal_weights for each row execute function public.josdor_validate_weight_animal();

create table if not exists public.josdor_feed_rations (
 id uuid primary key default gen_random_uuid(),farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 ration_name text not null,target_group text not null default 'lactating_cows',ingredients_summary text,
 daily_quantity_kg numeric(10,2) check(daily_quantity_kg is null or daily_quantity_kg>0),
 daily_cost_per_animal numeric(12,2) not null default 0 check(daily_cost_per_animal>=0),
 notes text,created_by uuid references auth.users(id) on delete set null default auth.uid(),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index if not exists josdor_feed_rations_farm_idx on public.josdor_feed_rations(farm_id,created_at desc);
alter table public.josdor_feed_rations enable row level security;
drop policy if exists josdor_feed_rations_member_read on public.josdor_feed_rations;
create policy josdor_feed_rations_member_read on public.josdor_feed_rations for select to authenticated using(public.josdor_is_member(farm_id));
drop policy if exists josdor_feed_rations_authorized_write on public.josdor_feed_rations;
create policy josdor_feed_rations_authorized_write on public.josdor_feed_rations for all to authenticated using(public.josdor_has_role(farm_id,array['owner','admin','manager','worker'])) with check(public.josdor_has_role(farm_id,array['owner','admin','manager','worker']));
grant select,insert,update,delete on public.josdor_feed_rations to authenticated;

create index if not exists josdor_milk_session_history_idx on public.josdor_milk_records(farm_id,animal_id,session,recorded_on desc);
