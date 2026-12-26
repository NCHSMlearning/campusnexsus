-- Tenant-scope NCK clinical score sheets so Institutional Admin can review
-- only the NCK marks belonging to its own institution.
alter table public.nck_marks
  add column if not exists institution_id uuid;

update public.nck_marks m
set institution_id = p.institution_id
from public.consolidated_user_profiles_table p
where p.user_id = m.student_id
  and m.institution_id is null
  and p.institution_id is not null;

do $$
begin
  if exists (select 1 from public.nck_marks where institution_id is null) then
    raise exception 'NCK tenant migration stopped: one or more marks cannot be mapped to an institution.';
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.nck_marks'::regclass
      and conname = 'nck_marks_institution_id_fkey'
  ) then
    alter table public.nck_marks
      add constraint nck_marks_institution_id_fkey
      foreign key (institution_id) references public.institutions(id) on delete cascade;
  end if;
end $$;

create index if not exists idx_nck_marks_tenant_sheet_status
  on public.nck_marks (institution_id, academic_year, block, subject_name, approval_status);

-- Remove the legacy policy that granted every authenticated user global access.
drop policy if exists "Enable authenticated access for nck_marks" on public.nck_marks;
drop policy if exists "nck_marks_tenant_scope" on public.nck_marks;

create or replace function private.nck_staff_tenant_access(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $function$
  select auth.uid() is not null
    and p_institution_id is not null
    and (
      private.is_primary_superadmin()
      or private.is_active_institution_admin(p_institution_id)
      or exists (
        select 1
        from public.consolidated_user_profiles_table profile
        where profile.user_id = auth.uid()
          and profile.institution_id = p_institution_id
          and lower(trim(coalesce(profile.role,''))) in ('lecturer','hod','instructor','teacher')
      )
    );
$function$;

drop policy if exists "nck_marks_tenant_select" on public.nck_marks;
drop policy if exists "nck_marks_tenant_insert" on public.nck_marks;
drop policy if exists "nck_marks_tenant_update" on public.nck_marks;
drop policy if exists "nck_marks_tenant_delete" on public.nck_marks;

create policy "nck_marks_tenant_select" on public.nck_marks
  for select to authenticated
  using (private.nck_staff_tenant_access(institution_id));

create policy "nck_marks_tenant_insert" on public.nck_marks
  for insert to authenticated
  with check (private.nck_staff_tenant_access(institution_id));

create policy "nck_marks_tenant_update" on public.nck_marks
  for update to authenticated
  using (private.nck_staff_tenant_access(institution_id))
  with check (private.nck_staff_tenant_access(institution_id));

create policy "nck_marks_tenant_delete" on public.nck_marks
  for delete to authenticated
  using (
    institution_id is not null
    and (
      private.is_primary_superadmin()
      or private.is_active_institution_admin(institution_id)
    )
  );
