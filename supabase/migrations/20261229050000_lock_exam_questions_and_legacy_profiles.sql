-- Close open access to exam_questions and public inserts into the unused legacy profile table.
-- Staff rules now read consolidated_user_profiles_table; the legacy table is empty.

create or replace function private.current_user_can_edit_exam_questions(p_exam_id integer)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public, private, auth
as $$
  select public.is_admin_or_superadmin()
    or exists (
      select 1
      from public.exams e
      join public.consolidated_user_profiles_table p on p.user_id = auth.uid()
      where e.id = p_exam_id
        and p.institution_id = e.institution_id
        and lower(trim(coalesce(p.role,''))) in ('lecturer','instructor','teacher','hod','nursing_hod','tvet_hod')
        and lower(trim(coalesce(p.status,''))) in ('active','approved')
        and coalesce(p.login_enabled, true)
        and (e.created_by = auth.uid() or e.created_by_actor = auth.uid())
    );
$$;

-- Lecturers assigned to the exam's unit may read its questions in order to mark them.
-- The matching mirrors grade_subjective_exam_attempt().
create or replace function private.current_lecturer_is_assigned_to_exam(p_exam_id integer)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public, private, auth
as $$
  select exists (
    select 1
    from public.exams e
    cross join lateral (values
      (case when lower(trim(coalesce(e.course_name,''))) in ('select course / unit','select course/unit','select course')
            then coalesce(nullif(trim(e.exam_name),''), nullif(trim(e.title),''), 'Online Examination')
            else coalesce(nullif(trim(e.course_name),''), nullif(trim(e.exam_name),''), nullif(trim(e.title),''), 'Online Examination') end),
      (nullif(trim(e.course_code),''))
    ) u(unit)
    where e.id = p_exam_id
      and private.current_lecturer_can_manage_mark(
        e.institution_id, u.unit,
        coalesce(nullif(trim(e.block_term),''), nullif(trim(e.block),''), 'Unassigned'),
        coalesce(extract(year from e.exam_date)::integer, extract(year from now())::integer)::text,
        coalesce(nullif(trim(e.target_program),''), nullif(trim(e.program_type),''), ''))
  );
$$;

revoke all on function private.current_user_can_edit_exam_questions(integer) from public, anon;
revoke all on function private.current_lecturer_is_assigned_to_exam(integer) from public, anon;
grant execute on function private.current_user_can_edit_exam_questions(integer) to authenticated;
grant execute on function private.current_lecturer_is_assigned_to_exam(integer) to authenticated;

drop policy if exists legacy_authenticated_non_director_access on public.exam_questions;
drop policy if exists exam_questions_admin_progress_read on public.exam_questions;
drop policy if exists exam_questions_lecturer_own_exam_read on public.exam_questions;
drop policy if exists exam_questions_lecturer_own_update_guard on public.exam_questions;
drop policy if exists exam_questions_lecturer_own_delete_guard on public.exam_questions;
drop policy if exists exam_questions_staff_insert on public.exam_questions;
drop policy if exists exam_questions_staff_update on public.exam_questions;
drop policy if exists exam_questions_staff_delete on public.exam_questions;
drop policy if exists exam_questions_staff_read on public.exam_questions;

create policy exam_questions_staff_read on public.exam_questions for select to authenticated
  using (private.current_user_can_edit_exam_questions(exam_id)
      or private.current_lecturer_is_assigned_to_exam(exam_id));
create policy exam_questions_staff_insert on public.exam_questions for insert to authenticated
  with check (private.current_user_can_edit_exam_questions(exam_id));
create policy exam_questions_staff_update on public.exam_questions for update to authenticated
  using (private.current_user_can_edit_exam_questions(exam_id))
  with check (private.current_user_can_edit_exam_questions(exam_id));
create policy exam_questions_staff_delete on public.exam_questions for delete to authenticated
  using (private.current_user_can_edit_exam_questions(exam_id));

drop policy if exists "Allow inserts from auth function" on public.consolidated_user_profiles;
drop policy if exists allow_inserts_from_function on public.consolidated_user_profiles;
drop policy if exists allow_trigger_insert on public.consolidated_user_profiles;
revoke insert, update, delete, truncate on public.consolidated_user_profiles from anon, authenticated;
