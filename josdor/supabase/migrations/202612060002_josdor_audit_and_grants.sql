-- Explicit grants and automatic activity history for JOSDOR data.
grant select on public.josdor_farms to authenticated;
grant select on public.josdor_farm_members to authenticated;
grant select,insert,update,delete on public.josdor_branches to authenticated;
grant select,insert,update,delete on public.josdor_animals to authenticated;
grant select,insert,update,delete on public.josdor_milk_records to authenticated;
grant select,insert,update,delete on public.josdor_tasks to authenticated;
grant select,insert on public.josdor_audit_logs to authenticated;
grant usage,select on sequence public.josdor_audit_logs_id_seq to authenticated;

create or replace function public.josdor_write_audit_log()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_farm_id uuid; v_entity_id text; v_details jsonb;
begin
 if TG_OP='DELETE' then
  v_farm_id:=OLD.farm_id; v_entity_id:=OLD.id::text; v_details:=jsonb_build_object('before',to_jsonb(OLD));
 elsif TG_OP='INSERT' then
  v_farm_id:=NEW.farm_id; v_entity_id:=NEW.id::text; v_details:=jsonb_build_object('after',to_jsonb(NEW));
 else
  v_farm_id:=NEW.farm_id; v_entity_id:=NEW.id::text; v_details:=jsonb_build_object('before',to_jsonb(OLD),'after',to_jsonb(NEW));
 end if;
 insert into public.josdor_audit_logs(farm_id,actor_user_id,action,entity_type,entity_id,details)
 values(v_farm_id,auth.uid(),lower(TG_OP),TG_TABLE_NAME,v_entity_id,v_details);
 if TG_OP='DELETE' then return OLD; end if;
 return NEW;
end;
$$;
drop trigger if exists josdor_animals_audit on public.josdor_animals;
create trigger josdor_animals_audit after insert or update or delete on public.josdor_animals for each row execute function public.josdor_write_audit_log();
drop trigger if exists josdor_milk_records_audit on public.josdor_milk_records;
create trigger josdor_milk_records_audit after insert or update or delete on public.josdor_milk_records for each row execute function public.josdor_write_audit_log();
drop trigger if exists josdor_tasks_audit on public.josdor_tasks;
create trigger josdor_tasks_audit after insert or update or delete on public.josdor_tasks for each row execute function public.josdor_write_audit_log();
drop trigger if exists josdor_branches_audit on public.josdor_branches;
create trigger josdor_branches_audit after insert or update or delete on public.josdor_branches for each row execute function public.josdor_write_audit_log();
revoke all on function public.josdor_write_audit_log() from public;
