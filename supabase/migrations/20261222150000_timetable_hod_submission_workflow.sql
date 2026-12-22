begin;

alter table public.institution_timetable_imports
  add column if not exists department text,
  add column if not exists submitted_by uuid,
  add column if not exists submitted_at timestamptz,
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_notes text;

alter table public.institution_timetable_entries
  add column if not exists department text;

alter table public.institution_timetable_imports
  drop constraint if exists institution_timetable_imports_status_check;
alter table public.institution_timetable_imports
  add constraint institution_timetable_imports_status_check
  check (status in ('draft','submitted','approved','rejected','published','unpublished','archived'));

create index if not exists institution_timetable_imports_department_review_idx
  on public.institution_timetable_imports(institution_id, department, status, updated_at desc);

create or replace function private.has_active_hod_timetable_access(p_institution_id uuid, p_department text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, private, auth
as $function$
  select auth.uid() is not null
    and p_institution_id is not null
    and nullif(trim(coalesce(p_department,'')), '') is not null
    and private.module_entitlement_allows(p_institution_id,'timetable')
    and private.is_current_auth_session_valid()
    and exists (
      select 1
      from public.institution_users iu
      join public.consolidated_user_profiles cup on cup.user_id=iu.user_id
      where iu.user_id=auth.uid()
        and iu.institution_id=p_institution_id
        and lower(trim(coalesce(iu.status,'')))='active'
        and lower(trim(coalesce(iu.role,''))) in ('hod','head_of_department','nursing_hod','tvet_hod')
        and lower(trim(coalesce(cup.status,''))) in ('active','approved')
        and lower(trim(coalesce(cup.role,''))) in ('hod','head_of_department','nursing_hod','tvet_hod')
        and lower(trim(coalesce(cup.department,'')))=lower(trim(p_department))
    );
$function$;

revoke all on function private.has_active_hod_timetable_access(uuid,text) from public, anon;
grant execute on function private.has_active_hod_timetable_access(uuid,text) to authenticated;

drop policy if exists institution_timetable_imports_hod_read on public.institution_timetable_imports;
create policy institution_timetable_imports_hod_read
on public.institution_timetable_imports for select to authenticated
using (
  created_by=auth.uid()
  and private.has_active_hod_timetable_access(institution_id,department)
);

drop policy if exists institution_timetable_imports_hod_insert on public.institution_timetable_imports;
create policy institution_timetable_imports_hod_insert
on public.institution_timetable_imports for insert to authenticated
with check (
  created_by=auth.uid()
  and status='draft'
  and private.has_active_hod_timetable_access(institution_id,department)
);

drop policy if exists institution_timetable_imports_hod_update on public.institution_timetable_imports;
create policy institution_timetable_imports_hod_update
on public.institution_timetable_imports for update to authenticated
using (
  created_by=auth.uid()
  and status in ('draft','submitted','rejected')
  and private.has_active_hod_timetable_access(institution_id,department)
)
with check (
  created_by=auth.uid()
  and status in ('draft','submitted')
  and private.has_active_hod_timetable_access(institution_id,department)
);

commit;
