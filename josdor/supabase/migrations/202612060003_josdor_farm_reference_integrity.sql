
-- Prevent cross-farm foreign-key references even when a user belongs to multiple farms.
create or replace function public.josdor_validate_farm_references()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $$
begin
  if TG_TABLE_NAME = 'josdor_animals' then
    if NEW.branch_id is not null and not exists (
      select 1 from public.josdor_branches b where b.id=NEW.branch_id and b.farm_id=NEW.farm_id
    ) then raise exception 'Branch does not belong to this farm'; end if;
    if NEW.dam_id is not null and not exists (
      select 1 from public.josdor_animals a where a.id=NEW.dam_id and a.farm_id=NEW.farm_id
    ) then raise exception 'Dam must belong to the same farm'; end if;
    if NEW.sire_id is not null and not exists (
      select 1 from public.josdor_animals a where a.id=NEW.sire_id and a.farm_id=NEW.farm_id
    ) then raise exception 'Sire must belong to the same farm'; end if;
  elsif TG_TABLE_NAME = 'josdor_milk_records' then
    if not exists (
      select 1 from public.josdor_animals a where a.id=NEW.animal_id and a.farm_id=NEW.farm_id
    ) then raise exception 'Animal does not belong to this farm'; end if;
    if NEW.branch_id is not null and not exists (
      select 1 from public.josdor_branches b where b.id=NEW.branch_id and b.farm_id=NEW.farm_id
    ) then raise exception 'Branch does not belong to this farm'; end if;
  elsif TG_TABLE_NAME = 'josdor_tasks' then
    if NEW.branch_id is not null and not exists (
      select 1 from public.josdor_branches b where b.id=NEW.branch_id and b.farm_id=NEW.farm_id
    ) then raise exception 'Branch does not belong to this farm'; end if;
    if NEW.assigned_to is not null and not exists (
      select 1 from public.josdor_farm_members m
      where m.farm_id=NEW.farm_id and m.user_id=NEW.assigned_to and m.is_active
    ) then raise exception 'Assigned user is not an active member of this farm'; end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists josdor_animals_validate_farm on public.josdor_animals;
create trigger josdor_animals_validate_farm before insert or update on public.josdor_animals
for each row execute function public.josdor_validate_farm_references();

drop trigger if exists josdor_milk_validate_farm on public.josdor_milk_records;
create trigger josdor_milk_validate_farm before insert or update on public.josdor_milk_records
for each row execute function public.josdor_validate_farm_references();

drop trigger if exists josdor_tasks_validate_farm on public.josdor_tasks;
create trigger josdor_tasks_validate_farm before insert or update on public.josdor_tasks
for each row execute function public.josdor_validate_farm_references();

revoke all on function public.josdor_validate_farm_references() from public;
