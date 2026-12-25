-- Lecturer marks-entry RLS repair
-- Mirrors the production Supabase migration applied on 2026-12-25.
-- Allows lecturers to read/insert/update only marks for their own active
-- institution-scoped subject, block, academic year and programme assignment.
begin;

create or replace function private.current_lecturer_can_manage_mark(
  p_institution_id uuid,
  p_subject_name text,
  p_block text,
  p_academic_year text,
  p_program text
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, private, auth
as $function$
  select auth.uid() is not null
    and p_institution_id is not null
    and exists (
      select 1
      from public.consolidated_user_profiles_table p
      join public.institution_users iu
        on iu.user_id = p.user_id
       and iu.institution_id = p.institution_id
       and lower(trim(coalesce(iu.status, ''))) = 'active'
      join public.institutions i
        on i.id = p.institution_id
       and lower(trim(coalesce(i.status, ''))) = 'active'
      join public.lecturer_subject_assignments a
        on a.institution_id = p.institution_id
       and a.lecturer_id = p.user_id::text
       and (
         lower(trim(coalesce(a.subject_name, ''))) = lower(trim(coalesce(p_subject_name, '')))
         or lower(trim(coalesce(a.subject_code, ''))) = lower(trim(coalesce(p_subject_name, '')))
       )
       and lower(trim(coalesce(a.block, ''))) = lower(trim(coalesce(p_block, '')))
       and trim(coalesce(a.academic_year, '')) = trim(coalesce(p_academic_year, ''))
       and (
         nullif(trim(coalesce(a.program, '')), '') is null
         or nullif(trim(coalesce(p_program, '')), '') is null
         or upper(trim(a.program)) = upper(trim(p_program))
       )
      where p.user_id = auth.uid()
        and lower(trim(coalesce(p.role, ''))) = 'lecturer'
        and lower(trim(coalesce(p.status, ''))) in ('active', 'approved')
        and coalesce(p.login_enabled, true) = true
        and p.institution_id = p_institution_id
    );
$function$;

revoke all on function private.current_lecturer_can_manage_mark(uuid,text,text,text,text) from public;
grant execute on function private.current_lecturer_can_manage_mark(uuid,text,text,text,text) to authenticated;

drop policy if exists superadmin_academic_select_gate on public.student_marks;
create policy superadmin_academic_select_gate
on public.student_marks as restrictive for select to authenticated
using (
  private.superadmin_academic_permission('view_marks')
  or (
    private.has_active_institution_admin_access(institution_id)
    and private.module_entitlement_allows_any(institution_id,
      array['marks_entry','marks_approval','mark_entry_control','published_marks','transcripts_certificates']::text[])
  )
  or private.current_lecturer_can_manage_mark(institution_id, subject_name, block, academic_year, program)
);

drop policy if exists superadmin_academic_insert_gate on public.student_marks;
create policy superadmin_academic_insert_gate
on public.student_marks as restrictive for insert to authenticated
with check (
  private.superadmin_academic_permission('edit_marks')
  or (
    private.has_active_institution_admin_access(institution_id)
    and private.module_entitlement_allows_any(institution_id,
      array['marks_entry','marks_approval','mark_entry_control','published_marks','transcripts_certificates']::text[])
  )
  or private.current_lecturer_can_manage_mark(institution_id, subject_name, block, academic_year, program)
);

drop policy if exists superadmin_academic_update_gate on public.student_marks;
create policy superadmin_academic_update_gate
on public.student_marks as restrictive for update to authenticated
using (
  (
    private.superadmin_academic_permission('view_marks')
    and (
      private.superadmin_academic_permission('edit_marks')
      or private.superadmin_academic_permission('approve_marks')
      or private.superadmin_academic_permission('publish_marks')
    )
  )
  or (
    private.has_active_institution_admin_access(institution_id)
    and private.module_entitlement_allows_any(institution_id,
      array['marks_entry','marks_approval','mark_entry_control','published_marks','transcripts_certificates']::text[])
  )
  or private.current_lecturer_can_manage_mark(institution_id, subject_name, block, academic_year, program)
)
with check (
  (
    private.superadmin_academic_permission('view_marks')
    and (
      private.superadmin_academic_permission('edit_marks')
      or private.superadmin_academic_permission('approve_marks')
      or private.superadmin_academic_permission('publish_marks')
    )
  )
  or (
    private.has_active_institution_admin_access(institution_id)
    and private.module_entitlement_allows_any(institution_id,
      array['marks_entry','marks_approval','mark_entry_control','published_marks','transcripts_certificates']::text[])
  )
  or private.current_lecturer_can_manage_mark(institution_id, subject_name, block, academic_year, program)
);

commit;
