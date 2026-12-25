begin;

-- Institutional Admin role assignment is authoritative for legacy HOD accounts.
-- Prefer an explicit appointment; otherwise derive a strictly tenant-scoped context
-- from an approved/enabled profile whose role is exactly "hod".
create or replace function private.hod_context()
returns public.institution_department_heads
language plpgsql stable security definer
set search_path = pg_catalog, public, private, auth
as $$
declare h public.institution_department_heads;
begin
  select d.* into h
  from public.institution_department_heads d
  join public.consolidated_user_profiles_table p
    on p.user_id = d.user_id and p.institution_id = d.institution_id
  where d.user_id = auth.uid() and d.is_active
    and private.hod_norm(p.role) in ('lecturer','hod')
    and private.hod_norm(p.status) in ('active','approved')
    and p.login_enabled is not false
  order by d.updated_at desc limit 1;

  if h.user_id is not null then return h; end if;

  select p.institution_id, p.user_id, trim(p.department),
         array_agg(distinct v.programme_key), true, null::uuid, now()
    into h
  from public.consolidated_user_profiles_table p
  join lateral (
    select private.hod_norm(g.program_code) programme_key
      from public.programs g
     where g.institution_id=p.institution_id
       and private.hod_norm(g.program_code)=private.hod_norm(p.program)
    union
    select private.hod_norm(g.program_name) programme_key
      from public.programs g
     where g.institution_id=p.institution_id
       and private.hod_norm(g.program_code)=private.hod_norm(p.program)
  ) v on v.programme_key <> ''
  where p.user_id=auth.uid()
    and private.hod_norm(p.role)='hod'
    and private.hod_norm(p.status) in ('active','approved')
    and p.login_enabled is not false
    and coalesce(trim(p.department),'') <> ''
  group by p.institution_id,p.user_id,p.department;

  if h.user_id is null then
    raise exception 'You are not an active Head of Department. Check your Institutional Admin role, status, department and programme.'
      using errcode='42501';
  end if;
  return h;
end $$;

create or replace function public.hod_admin_data()
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,private,auth as $$
declare inst uuid := private.hod_admin_institution();
begin
  if inst is null then raise exception 'Only an Institution Administrator can do this.' using errcode='42501'; end if;
  return jsonb_build_object(
    'lecturers',coalesce((select jsonb_agg(jsonb_build_object('user_id',p.user_id,'full_name',p.full_name,'department',p.department,'role',p.role) order by p.full_name)
      from public.consolidated_user_profiles_table p
      where p.institution_id=inst and private.hod_norm(p.role) in ('lecturer','hod')
        and private.hod_norm(p.status) in ('active','approved') and p.login_enabled is not false),'[]'),
    'programmes',coalesce((select jsonb_agg(jsonb_build_object('code',g.program_code,'name',g.program_name) order by g.program_name)
      from public.programs g where g.institution_id=inst),'[]'),
    'heads',coalesce((select jsonb_agg(jsonb_build_object('user_id',d.user_id,'full_name',p.full_name,'department',d.department,
      'programmes',d.programmes,'is_active',d.is_active) order by d.department)
      from public.institution_department_heads d
      left join public.consolidated_user_profiles_table p on p.user_id=d.user_id and p.institution_id=d.institution_id
      where d.institution_id=inst),'[]'));
end $$;

create or replace function public.hod_admin_save(p_user uuid,p_department text,p_programmes text[],p_active boolean)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private,auth as $$
declare inst uuid := private.hod_admin_institution(); progs text[];
begin
  if inst is null then raise exception 'Only an Institution Administrator can do this.' using errcode='42501'; end if;
  if not p_active then
    update public.institution_department_heads set is_active=false,updated_at=now()
     where institution_id=inst and user_id=p_user;
    return;
  end if;
  if private.hod_norm(p_department)='' then raise exception 'Enter the department.'; end if;
  if not exists(select 1 from public.consolidated_user_profiles_table p
    where p.user_id=p_user and p.institution_id=inst
      and private.hod_norm(p.role) in ('lecturer','hod')
      and private.hod_norm(p.status) in ('active','approved') and p.login_enabled is not false
      and private.hod_norm(p.department)=private.hod_norm(p_department)) then
    raise exception 'Choose an active, enabled lecturer or HOD from the selected department in your institution.';
  end if;
  select array_agg(distinct v) into progs from (
    select unnest(array[private.hod_norm(g.program_code),private.hod_norm(g.program_name)]) v
    from public.programs g where g.institution_id=inst
      and (g.program_code=any(coalesce(p_programmes,'{}')) or g.program_name=any(coalesce(p_programmes,'{}')))
  ) x where v<>'';
  if progs is null then raise exception 'Choose at least one programme.'; end if;
  insert into public.institution_department_heads(institution_id,user_id,department,programmes,is_active,appointed_by)
  values(inst,p_user,trim(p_department),progs,true,auth.uid())
  on conflict(institution_id,user_id) do update set department=excluded.department,programmes=excluded.programmes,
    is_active=true,appointed_by=excluded.appointed_by,updated_at=now();
end $$;

revoke all on function private.hod_context() from public,anon,authenticated;
grant execute on function public.hod_me(),public.hod_admin_data(),public.hod_admin_save(uuid,text,text[],boolean),
  public.hod_list(text),public.hod_act(text,text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;