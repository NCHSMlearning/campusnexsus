-- Exam results are released by a head of department or an administrator, never by a lecturer.
create or replace function private.is_ordinary_lecturer(p_institution_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog
as $$
  select exists (select 1 from public.consolidated_user_profiles_table p
                 where p.user_id = auth.uid() and lower(trim(p.role)) in ('lecturer','instructor','teacher'))
     and not private.has_active_institution_admin_access(p_institution_id)
     and not coalesce(public.is_admin_or_superadmin(), false)
$$;
revoke all on function private.is_ordinary_lecturer(uuid) from public;
grant execute on function private.is_ordinary_lecturer(uuid) to authenticated, service_role;

do $migration$
declare
  r record;
  body text;
begin
  for r in
    select * from (values
      ('private.guard_hod_final_release',
       'if found and private.is_hod_without_admin(e.institution_id) and (',
       'if found and private.is_ordinary_lecturer(e.institution_id) then' || chr(10) ||
       '    raise exception ''Results are released by the head of department or the administrator.'' using errcode = ''42501'';' || chr(10) ||
       '  end if;' || chr(10) ||
       '  if found and private.is_hod_without_admin(e.institution_id) and ('),
      ('public.lecturer_release_exam_results',
       'not in (''lecturer'', ''hod'', ''nursing_hod'', ''tvet_hod'', ''head_of_department'',''teacher'')',
       'not in (''hod'', ''nursing_hod'', ''tvet_hod'', ''head_of_department'')'),
      ('public.lecturer_release_exam_results',
       'Active lecturer account required',
       'Results are released by the head of department or the administrator.')
    ) as t(name, old_text, new_text)
  loop
    select replace(pg_get_functiondef(p.oid), chr(13), '') into body
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname || '.' || p.proname = r.name;
    if body is null or position(r.old_text in body) = 0 then
      raise exception 'Expected rule not found in %', r.name;
    end if;
    execute replace(body, r.old_text, r.new_text);
  end loop;
end
$migration$;
