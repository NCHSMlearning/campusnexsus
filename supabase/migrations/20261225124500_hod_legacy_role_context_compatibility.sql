-- Backward compatibility for active HOD profiles created before department-head appointments.
-- Scope remains constrained to the user's own institution and matching programme catalogue.
create or replace function private.hod_context()
returns public.institution_department_heads
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
  h public.institution_department_heads;
begin
  select d.* into h
  from public.institution_department_heads d
  join public.consolidated_user_profiles_table p
    on p.user_id = d.user_id and p.institution_id = d.institution_id
  where d.user_id = auth.uid()
    and d.is_active
    and private.hod_norm(p.role) in ('lecturer','hod')
    and private.hod_norm(p.status) in ('active','approved')
    and p.login_enabled is not false
  order by d.updated_at desc
  limit 1;

  if h.user_id is not null then return h; end if;

  select p.institution_id, p.user_id, trim(p.department), array_agg(distinct v.programme_key),
         true, null::uuid, now()
  into h
  from public.consolidated_user_profiles_table p
  join lateral (
    select private.hod_norm(g.program_code) as programme_key
    from public.programs g
    where g.institution_id = p.institution_id
      and private.hod_norm(g.program_code) = private.hod_norm(p.program)
    union
    select private.hod_norm(g.program_name) as programme_key
    from public.programs g
    where g.institution_id = p.institution_id
      and private.hod_norm(g.program_code) = private.hod_norm(p.program)
  ) v on v.programme_key <> ''
  where p.user_id = auth.uid()
    and private.hod_norm(p.role) = 'hod'
    and private.hod_norm(p.status) in ('active','approved')
    and p.login_enabled is not false
    and coalesce(trim(p.department),'') <> ''
  group by p.institution_id, p.user_id, p.department
  having count(*) > 0;

  if h.user_id is null then
    raise exception 'You are not an active Head of Department. Check your Institutional Admin role, status, department and programme.'
      using errcode = '42501';
  end if;
  return h;
end
$function$;
