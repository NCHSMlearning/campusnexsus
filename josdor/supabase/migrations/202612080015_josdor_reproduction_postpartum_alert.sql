-- Add a scheduled post-calving follow-up to the existing reproduction email queue.
create or replace function public.josdor_reproduction_postpartum_alert()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_tag text; v_name text; v_due date;
begin
 if lower(trim(coalesce(new.event_type,''))) not in ('calving','postpartum_check') then return new; end if;
 select tag_number,coalesce(nullif(name,''),tag_number) into v_tag,v_name
 from public.josdor_animals where id=new.animal_id and farm_id=new.farm_id;
 if v_tag is null then return new; end if;
 if lower(trim(new.event_type))='calving' then
   v_due:=new.event_date+7;
   insert into public.josdor_notifications(farm_id,recipient_user_id,title,message,category,related_entity_type,related_entity_id,scheduled_for,dedupe_key)
   select new.farm_id,m.user_id,'Post-calving follow-up · '||v_tag,
     'A 7-day post-calving review is due for '||v_name||' ('||v_tag||'). Check recovery, udder health, appetite and any abnormal discharge; contact a veterinarian if concerned.',
     'breeding','animal',new.animal_id,(v_due::timestamp+time '08:00') at time zone 'Africa/Nairobi',
     'postpartum-followup:'||new.animal_id::text||':'||new.event_date::text
   from public.josdor_farm_members m where m.farm_id=new.farm_id and m.is_active
   on conflict(farm_id,recipient_user_id,dedupe_key) where dedupe_key is not null and recipient_user_id is not null do nothing;
 end if;
 return new;
end; $$;
drop trigger if exists josdor_reproduction_postpartum_alert_trigger on public.josdor_breeding_events;
create trigger josdor_reproduction_postpartum_alert_trigger
after insert on public.josdor_breeding_events
for each row execute function public.josdor_reproduction_postpartum_alert();
revoke all on function public.josdor_reproduction_postpartum_alert() from public,anon,authenticated;
