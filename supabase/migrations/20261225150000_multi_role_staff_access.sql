-- Multi-role staff access for Campus Nexus.
-- The primary role remains in role; additional_roles stores independently granted roles.
alter table public.consolidated_user_profiles_table
  add column if not exists additional_roles text[] not null default '{}'::text[];
alter table public.consolidated_user_profiles
  add column if not exists additional_roles text[] not null default '{}'::text[];

update public.consolidated_user_profiles_table
set additional_roles = array(select distinct x from unnest(coalesce(additional_roles, '{}'::text[]) || array['lecturer']::text[]) x where x <> lower(coalesce(role,'')))
where lower(coalesce(role,'')) in ('hod','nursing_hod','tvet_hod')
  and not ('lecturer' = any(coalesce(additional_roles, '{}'::text[])));
update public.consolidated_user_profiles
set additional_roles = array(select distinct x from unnest(coalesce(additional_roles, '{}'::text[]) || array['lecturer']::text[]) x where x <> lower(coalesce(role,'')))
where lower(coalesce(role,'')) in ('hod','nursing_hod','tvet_hod')
  and not ('lecturer' = any(coalesce(additional_roles, '{}'::text[])));

update public.consolidated_user_profiles_table p
set additional_roles = array(select distinct x from unnest(coalesce(p.additional_roles, '{}'::text[]) || array['hod']::text[]) x where x <> lower(coalesce(p.role,'')))
where exists (select 1 from public.institution_department_heads h where h.user_id=p.user_id and h.is_active=true)
  and lower(coalesce(p.role,'')) not in ('hod','nursing_hod','tvet_hod')
  and not ('hod' = any(coalesce(p.additional_roles, '{}'::text[])));
update public.consolidated_user_profiles p
set additional_roles = array(select distinct x from unnest(coalesce(p.additional_roles, '{}'::text[]) || array['hod']::text[]) x where x <> lower(coalesce(p.role,'')))
where exists (select 1 from public.institution_department_heads h where h.user_id=p.user_id and h.is_active=true)
  and lower(coalesce(p.role,'')) not in ('hod','nursing_hod','tvet_hod')
  and not ('hod' = any(coalesce(p.additional_roles, '{}'::text[])));

create or replace function public.hod_admin_save(p_user uuid, p_department text, p_programmes text[], p_active boolean)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'auth'
as $function$
declare
  inst uuid := private.hod_admin_institution();
  progs text[];
begin
  if inst is null then
    raise exception 'Only an Institution Administrator can do this.' using errcode = '42501';
  end if;

  if not p_active then
    update public.institution_department_heads
       set is_active = false, updated_at = now()
     where institution_id = inst and user_id = p_user;

    if not exists (select 1 from public.institution_department_heads where user_id=p_user and is_active=true) then
      update public.consolidated_user_profiles_table
         set additional_roles=array_remove(coalesce(additional_roles, '{}'::text[]),'hod')
       where user_id=p_user and lower(coalesce(role,'')) not in ('hod','nursing_hod','tvet_hod');
      update public.consolidated_user_profiles
         set additional_roles=array_remove(coalesce(additional_roles, '{}'::text[]),'hod')
       where user_id=p_user and lower(coalesce(role,'')) not in ('hod','nursing_hod','tvet_hod');
    end if;
    return;
  end if;

  if private.hod_norm(p_department)='' then raise exception 'Enter the department.'; end if;
  if not exists (
    select 1 from public.consolidated_user_profiles_table p
    where p.user_id=p_user and p.institution_id=inst
      and private.hod_norm(p.role) in ('lecturer','hod')
      and private.hod_norm(p.status) in ('active','approved')
      and p.login_enabled is not false
      and private.hod_norm(p.department)=private.hod_norm(p_department)
  ) then
    raise exception 'Choose an active, enabled lecturer or HOD from the selected department in your institution.';
  end if;

  select array_agg(distinct v) into progs
  from (
    select unnest(array[private.hod_norm(g.program_code),private.hod_norm(g.program_name)]) v
    from public.programs g
    where g.institution_id=inst
      and (g.program_code=any(coalesce(p_programmes,'{}')) or g.program_name=any(coalesce(p_programmes,'{}')))
  ) x where v<>'';
  if progs is null then raise exception 'Choose at least one programme.'; end if;

  insert into public.institution_department_heads
    (institution_id,user_id,department,programmes,is_active,appointed_by)
  values (inst,p_user,trim(p_department),progs,true,auth.uid())
  on conflict (institution_id,user_id) do update
    set department=excluded.department, programmes=excluded.programmes,
        is_active=true, appointed_by=excluded.appointed_by, updated_at=now();

  update public.consolidated_user_profiles_table
  set additional_roles=case when lower(coalesce(role,'')) in ('hod','nursing_hod','tvet_hod')
    then coalesce(additional_roles,'{}'::text[])
    else array(select distinct x from unnest(coalesce(additional_roles,'{}'::text[]) || array['hod']::text[]) x) end
  where user_id=p_user and institution_id=inst;
  update public.consolidated_user_profiles
  set additional_roles=case when lower(coalesce(role,'')) in ('hod','nursing_hod','tvet_hod')
    then coalesce(additional_roles,'{}'::text[])
    else array(select distinct x from unnest(coalesce(additional_roles,'{}'::text[]) || array['hod']::text[]) x) end
  where user_id=p_user and institution_id=inst;
end
$function$;

revoke all on function public.hod_admin_save(uuid,text,text[],boolean) from public, anon;
grant execute on function public.hod_admin_save(uuid,text,text[],boolean) to authenticated;
