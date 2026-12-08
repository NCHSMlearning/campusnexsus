-- JOSDOR reproduction intelligence: forecast dates and farm-scoped alerts.
alter table public.josdor_notifications add column if not exists dedupe_key text, add column if not exists delivered_at timestamptz;
create unique index if not exists josdor_notifications_dedupe_uidx on public.josdor_notifications(farm_id,dedupe_key) where dedupe_key is not null;
create table if not exists public.josdor_reproduction_forecasts (
 id uuid primary key default gen_random_uuid(), farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 animal_id uuid not null references public.josdor_animals(id) on delete cascade, last_heat_date date, next_expected_heat_date date,
 last_service_date date, pregnancy_check_due_date date, pregnancy_confirmed boolean not null default false,
 expected_calving_date date, last_event_at timestamptz, updated_at timestamptz not null default now(), unique(farm_id,animal_id)
);
create index if not exists josdor_repro_forecast_heat_idx on public.josdor_reproduction_forecasts(farm_id,next_expected_heat_date);
create index if not exists josdor_repro_forecast_calving_idx on public.josdor_reproduction_forecasts(farm_id,expected_calving_date);
alter table public.josdor_reproduction_forecasts enable row level security;
drop policy if exists josdor_repro_forecasts_member_read on public.josdor_reproduction_forecasts;
create policy josdor_repro_forecasts_member_read on public.josdor_reproduction_forecasts for select to authenticated using(public.josdor_is_member(farm_id));
grant select on public.josdor_reproduction_forecasts to authenticated;
create or replace function public.josdor_reproduction_event_intelligence()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_event text:=lower(trim(coalesce(new.event_type,''))); v_tag text; v_name text; v_heat date; v_service date; v_pregnant boolean:=false; v_edd date; v_check_due date; v_next_heat date; v_title text; v_message text; v_schedule timestamptz; v_dedupe text;
begin
 select a.tag_number,coalesce(nullif(a.name,''),a.tag_number) into v_tag,v_name from public.josdor_animals a where a.id=new.animal_id and a.farm_id=new.farm_id;
 if v_tag is null then raise exception 'Breeding animal does not belong to this farm'; end if;
 select last_heat_date,last_service_date,pregnancy_confirmed,expected_calving_date into v_heat,v_service,v_pregnant,v_edd from public.josdor_reproduction_forecasts where farm_id=new.farm_id and animal_id=new.animal_id;
 if v_event in ('heat','oestrus','estrus') then
  v_heat:=new.event_date; v_next_heat:=new.event_date+21; v_service:=null; v_pregnant:=false; v_edd:=null; v_check_due:=null;
  v_title:='Heat detected · '||v_tag; v_message:=v_name||' ('||v_tag||') was recorded on heat. Observe closely and plan insemination during the appropriate heat window.';
  v_schedule:=now(); v_dedupe:='heat-now:'||new.id::text;
  insert into public.josdor_notifications(farm_id,recipient_user_id,title,message,category,related_entity_type,related_entity_id,scheduled_for,dedupe_key)
  select new.farm_id,m.user_id,v_title,v_message,'breeding','animal',new.animal_id,v_schedule,v_dedupe from public.josdor_farm_members m where m.farm_id=new.farm_id and m.is_active on conflict(farm_id,dedupe_key) where dedupe_key is not null do nothing;
  v_title:='Next heat expected · '||v_tag; v_message:='Estimated next heat for '||v_name||' ('||v_tag||') is around '||to_char(v_next_heat,'DD Mon YYYY')||'. Typical cycle is about 21 days; observe daily because individual cycles vary.';
  v_schedule:=(v_next_heat::timestamp+time '06:00') at time zone 'Africa/Nairobi'; v_dedupe:='next-heat:'||new.animal_id::text||':'||v_next_heat::text;
  insert into public.josdor_notifications(farm_id,recipient_user_id,title,message,category,related_entity_type,related_entity_id,scheduled_for,dedupe_key)
  select new.farm_id,m.user_id,v_title,v_message,'breeding','animal',new.animal_id,v_schedule,v_dedupe from public.josdor_farm_members m where m.farm_id=new.farm_id and m.is_active on conflict(farm_id,dedupe_key) where dedupe_key is not null do nothing;
 elsif v_event in ('insemination','natural_mating','service','ai') then
  v_service:=new.event_date; v_check_due:=new.event_date+30; v_pregnant:=false; v_edd:=null;
  v_title:='Pregnancy check due · '||v_tag; v_message:='Schedule a pregnancy check for '||v_name||' ('||v_tag||') around '||to_char(v_check_due,'DD Mon YYYY')||', 30 days after service.';
  v_schedule:=(v_check_due::timestamp+time '07:00') at time zone 'Africa/Nairobi'; v_dedupe:='preg-check:'||new.animal_id::text||':'||new.event_date::text;
  insert into public.josdor_notifications(farm_id,recipient_user_id,title,message,category,related_entity_type,related_entity_id,scheduled_for,dedupe_key)
  select new.farm_id,m.user_id,v_title,v_message,'breeding','animal',new.animal_id,v_schedule,v_dedupe from public.josdor_farm_members m where m.farm_id=new.farm_id and m.is_active on conflict(farm_id,dedupe_key) where dedupe_key is not null do nothing;
 elsif v_event in ('pregnancy_check','pregnancy diagnosis','pregnancy_diagnosis') then
  v_pregnant:=lower(trim(coalesce(new.pregnancy_result,''))) in ('positive','pregnant','confirmed');
  if v_pregnant then
   if v_service is null then select max(event_date) into v_service from public.josdor_breeding_events where farm_id=new.farm_id and animal_id=new.animal_id and lower(event_type) in ('insemination','natural_mating','service','ai') and event_date<=new.event_date; end if;
   v_edd:=coalesce(new.expected_calving_date,v_service+283);
   if v_edd is not null then
    v_title:='Expected calving date · '||v_tag; v_message:='Based on recorded service/pregnancy confirmation, '||v_name||' ('||v_tag||') is expected to calve around '||to_char(v_edd,'DD Mon YYYY')||'. This is an estimate; monitor the cow and consult your veterinarian.';
    v_schedule:=(v_edd::timestamp+time '06:00') at time zone 'Africa/Nairobi'; v_dedupe:='calving:'||new.animal_id::text||':'||v_edd::text;
    insert into public.josdor_notifications(farm_id,recipient_user_id,title,message,category,related_entity_type,related_entity_id,scheduled_for,dedupe_key)
    select new.farm_id,m.user_id,v_title,v_message,'breeding','animal',new.animal_id,v_schedule,v_dedupe from public.josdor_farm_members m where m.farm_id=new.farm_id and m.is_active on conflict(farm_id,dedupe_key) where dedupe_key is not null do nothing;
   end if;
  else v_edd:=null; end if;
 elsif v_event='calving' then v_heat:=null; v_service:=null; v_pregnant:=false; v_edd:=null; v_check_due:=null;
 end if;
 insert into public.josdor_reproduction_forecasts(farm_id,animal_id,last_heat_date,next_expected_heat_date,last_service_date,pregnancy_check_due_date,pregnancy_confirmed,expected_calving_date,last_event_at,updated_at)
 values(new.farm_id,new.animal_id,v_heat,case when v_event in ('heat','oestrus','estrus') then new.event_date+21 when v_event='calving' then null else (select f.next_expected_heat_date from public.josdor_reproduction_forecasts f where f.farm_id=new.farm_id and f.animal_id=new.animal_id) end,v_service,v_check_due,v_pregnant,v_edd,now(),now())
 on conflict(farm_id,animal_id) do update set last_heat_date=excluded.last_heat_date,next_expected_heat_date=case when v_event in ('heat','oestrus','estrus','calving') then excluded.next_expected_heat_date else josdor_reproduction_forecasts.next_expected_heat_date end,last_service_date=excluded.last_service_date,pregnancy_check_due_date=excluded.pregnancy_check_due_date,pregnancy_confirmed=excluded.pregnancy_confirmed,expected_calving_date=excluded.expected_calving_date,last_event_at=now(),updated_at=now();
 return new;
end; $$;
drop trigger if exists josdor_breeding_intelligence on public.josdor_breeding_events;
create trigger josdor_breeding_intelligence after insert on public.josdor_breeding_events for each row execute function public.josdor_reproduction_event_intelligence();
revoke all on function public.josdor_reproduction_event_intelligence() from public;
