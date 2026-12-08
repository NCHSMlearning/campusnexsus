alter table public.josdor_health_records add column if not exists next_due_date date;

create or replace function public.josdor_health_reminder_intelligence()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_tag text; v_name text;
begin
 select tag_number,coalesce(nullif(name,''),tag_number) into v_tag,v_name from public.josdor_animals where id=new.animal_id and farm_id=new.farm_id;
 if new.follow_up_date is not null then
  perform public.josdor_emit_farm_notification(new.farm_id,'Veterinary follow-up due · '||coalesce(v_tag,'Animal'),coalesce(v_name,'Animal')||' has a follow-up scheduled for '||to_char(new.follow_up_date,'DD Mon YYYY')||'. Review the health record.','health','animal',new.animal_id,(new.follow_up_date::timestamp+time '08:00') at time zone 'Africa/Nairobi','health-followup:'||new.id::text||':'||new.follow_up_date::text);
 end if;
 if new.withdrawal_until is not null then
  perform public.josdor_emit_farm_notification(new.farm_id,'Milk withdrawal review · '||coalesce(v_tag,'Animal'),'Check veterinary instructions and confirm the withdrawal period has ended before returning milk from '||coalesce(v_name,'this animal')||' to the milk supply.','health','animal',new.animal_id,(new.withdrawal_until::timestamp+time '06:00') at time zone 'Africa/Nairobi','milk-withdrawal-review:'||new.id::text||':'||new.withdrawal_until::text);
 end if;
 if new.next_due_date is not null then
  perform public.josdor_emit_farm_notification(new.farm_id,'Next animal health dose due · '||coalesce(v_tag,'Animal'),coalesce(v_name,'Animal')||' is due for the next '||coalesce(new.event_type,'health')||' on '||to_char(new.next_due_date,'DD Mon YYYY')||'. Confirm the product and veterinary schedule before administering.','health','animal',new.animal_id,(new.next_due_date::timestamp+time '08:00') at time zone 'Africa/Nairobi','health-next-dose:'||new.id::text||':'||new.next_due_date::text);
 end if;
 return new;
end; $$;
drop trigger if exists josdor_health_reminder_trigger on public.josdor_health_records;
create trigger josdor_health_reminder_trigger after insert or update of follow_up_date,withdrawal_until,next_due_date on public.josdor_health_records for each row execute function public.josdor_health_reminder_intelligence();

create or replace function public.josdor_asset_service_reminder()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.next_service_date is not null then
  perform public.josdor_emit_farm_notification(new.farm_id,'Asset maintenance due · '||new.asset_name,new.asset_name||' is scheduled for maintenance on '||to_char(new.next_service_date,'DD Mon YYYY')||'. Arrange inspection or servicing.','operations','asset',new.id,(new.next_service_date::timestamp+time '08:00') at time zone 'Africa/Nairobi','asset-service:'||new.id::text||':'||new.next_service_date::text);
 end if;
 return new;
end; $$;
drop trigger if exists josdor_asset_service_reminder_trigger on public.josdor_assets;
create trigger josdor_asset_service_reminder_trigger after insert or update of next_service_date on public.josdor_assets for each row execute function public.josdor_asset_service_reminder();

create or replace function public.josdor_task_due_reminder()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.due_at is not null and new.status not in ('completed','cancelled') then
  perform public.josdor_emit_farm_notification(new.farm_id,'Farm task due · '||new.title,'Task "'||new.title||'" is due at '||to_char(new.due_at at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')||' EAT. Review its status and assigned staff member.','operations','task',new.id,new.due_at,'task-due:'||new.id::text||':'||new.due_at::text);
 end if;
 return new;
end; $$;
drop trigger if exists josdor_task_due_reminder_trigger on public.josdor_tasks;
create trigger josdor_task_due_reminder_trigger after insert or update of due_at,status on public.josdor_tasks for each row execute function public.josdor_task_due_reminder();
