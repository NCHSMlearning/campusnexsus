create or replace function public.josdor_task_due_reminder()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' and old.due_at is distinct from new.due_at and old.due_at is not null then
  update public.josdor_notifications set read_at=coalesce(read_at,now())
  where farm_id=new.farm_id and related_entity_type='task' and related_entity_id=new.id
   and dedupe_key='task-due:'||new.id::text||':'||old.due_at::text and read_at is null;
 end if;
 if new.status in ('completed','cancelled') then
  update public.josdor_notifications set read_at=coalesce(read_at,now())
  where farm_id=new.farm_id and related_entity_type='task' and related_entity_id=new.id and read_at is null;
  return new;
 end if;
 if new.due_at is not null then
  perform public.josdor_emit_farm_notification(new.farm_id,'Farm task due · '||new.title,
   'Task "'||new.title||'" is due at '||to_char(new.due_at at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')||' EAT. Review its status and assigned staff member.',
   'operations','task',new.id,new.due_at,'task-due:'||new.id::text||':'||new.due_at::text);
 end if;
 return new;
end; $$;
