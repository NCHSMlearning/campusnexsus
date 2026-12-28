-- Close student write access to marks, and other students' marks.
--
-- Applied to production 2026-12-28.
--
-- 1. student_marks.cn_module_entitlement_guard was PERMISSIVE (it is RESTRICTIVE on
--    sibling tables), so on its own it let any member of an institution read, insert,
--    update, publish and delete every mark there.
-- 2. Students keep their own published and approved results, matched by account id or
--    by admission number (most rows have no student_id).
-- 3. Users could change the profile fields those rules trust: admission number and
--    institution on their own row, or role by deleting and re-creating the row.
--
-- Online exam submission is unaffected: it writes through SECURITY DEFINER functions.

begin;

-- The signed-in student's identity, for the read policy below.
create or replace function private.current_student_mark_identity()
returns table (user_id uuid, student_uuid uuid, institution_id uuid, admission text)
language sql stable security definer
set search_path to 'pg_catalog', 'public', 'auth'
as $function$
  select p.user_id, p.student_uuid, p.institution_id,
         nullif(upper(trim(coalesce(nullif(trim(p.admission_number), ''), p.student_id))), '')
  from public.consolidated_user_profiles_table p
  where p.user_id = auth.uid()
    and lower(trim(coalesce(p.role, ''))) = 'student'
    and lower(trim(coalesce(p.status, ''))) in ('active', 'approved')
    and coalesce(p.login_enabled, true);
$function$;
revoke all on function private.current_student_mark_identity() from public, anon;
grant execute on function private.current_student_mark_identity() to authenticated;

drop policy if exists cn_module_entitlement_guard on public.student_marks;
create policy cn_module_entitlement_guard on public.student_marks
  as restrictive for all to authenticated
  using (private.module_entitlement_allows_any(institution_id, array['marks_entry','marks_approval','mark_entry_control','published_marks','transcripts_certificates']))
  with check (private.module_entitlement_allows_any(institution_id, array['marks_entry','marks_approval','mark_entry_control','published_marks','transcripts_certificates']));

drop policy if exists student_marks_student_read_published on public.student_marks;
create policy student_marks_student_read_published on public.student_marks
  for select to authenticated
  using (
    published is true
    and lower(trim(coalesce(approval_status, ''))) = 'approved'
    and exists (
      select 1 from private.current_student_mark_identity() me
      where me.institution_id = student_marks.institution_id
        and (
          student_marks.student_id in (me.user_id, me.student_uuid)
          -- A row that names an account belongs to that account only.
          or (student_marks.student_id is null and upper(trim(student_marks.admission_number)) = me.admission)
        )
    )
  );

-- Applies to people editing their own row through the API. Edits by administrators and
-- by SECURITY DEFINER functions (admissions review, HOD tools) are not affected.
create or replace function private.protect_own_profile_identity()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public', 'private', 'auth'
as $function$
begin
  if current_user not in ('authenticated', 'anon')
     or auth.uid() is null
     or private.is_primary_superadmin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.user_id = auth.uid() then
      if lower(trim(coalesce(new.role, ''))) not in ('student', 'lecturer', 'applicant') then
        raise exception 'This role can only be assigned by an administrator' using errcode = '42501';
      end if;
      if lower(trim(coalesce(new.status, ''))) in ('active', 'approved') then
        new.status := 'pending';
        new.login_enabled := false;
      end if;
    end if;
    return new;
  end if;

  if old.user_id = auth.uid()
     and not private.has_active_institution_admin_access(old.institution_id) then
    -- Keep the stored values instead of failing: the profile page sends the whole row back.
    new.user_id := old.user_id;
    new.institution_id := old.institution_id;
    new.role := old.role;
    new.additional_roles := old.additional_roles;
    new.status := old.status;
    new.login_enabled := old.login_enabled;
    new.admission_number := old.admission_number;
    new.student_id := old.student_id;
    new.student_uuid := old.student_uuid;
  end if;
  return new;
end;
$function$;
revoke all on function private.protect_own_profile_identity() from public, anon, authenticated;

drop trigger if exists trg_protect_own_profile_identity on public.consolidated_user_profiles_table;
create trigger trg_protect_own_profile_identity
  before insert or update on public.consolidated_user_profiles_table
  for each row execute function private.protect_own_profile_identity();

commit;
