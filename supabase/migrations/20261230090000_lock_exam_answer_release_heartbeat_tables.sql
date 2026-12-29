-- Exam answers, released results and heartbeats could be read, changed or deleted by any
-- signed-in user. Students keep their own rows; staff of the exam's institution manage them.

create or replace function private.current_user_is_exam_staff(p_exam_id integer, p_institution_id uuid)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public, private, auth
as $$
  with target as (
    select coalesce(p_institution_id,
      (select e.institution_id from public.exams e where e.id = p_exam_id)) as institution_id
  )
  select public.is_admin_or_superadmin()
    or private.is_primary_superadmin()
    or exists (select 1 from target t where private.has_active_institution_admin_access(t.institution_id))
    or exists (
      select 1 from target t
      join public.consolidated_user_profiles_table p on p.institution_id = t.institution_id
      where p.user_id = auth.uid()
        and lower(trim(coalesce(p.role,''))) in ('lecturer','instructor','teacher','hod','nursing_hod','tvet_hod')
        and lower(trim(coalesce(p.status,''))) in ('active','approved','')
        and coalesce(p.login_enabled, true)
    );
$$;
revoke all on function private.current_user_is_exam_staff(integer, uuid) from public, anon;
grant execute on function private.current_user_is_exam_staff(integer, uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['exam_answers','released_exam_results','exam_heartbeats'] loop
    execute format('drop policy if exists legacy_authenticated_non_director_access on public.%I', t);
    execute format('create policy exam_own_read on public.%I for select to authenticated
      using (student_id = auth.uid()::text)', t);
    execute format('create policy exam_staff_manage on public.%I for all to authenticated
      using (private.current_user_is_exam_staff(exam_id, institution_id))
      with check (private.current_user_is_exam_staff(exam_id, institution_id))', t);
  end loop;
end $$;

-- The student's browser records its own heartbeat rows while an exam is running.
create policy exam_own_heartbeat_insert on public.exam_heartbeats for insert to authenticated
  with check (student_id = auth.uid()::text);

-- A blank intake year made the examination list fail for that account.
do $$
declare def text; changed text;
begin
  select pg_get_functiondef('public.get_student_exams(text)'::regprocedure) into def;
  changed := replace(def, 'intake_year::INTEGER,',
    'CASE WHEN trim(coalesce(intake_year::text,'''')) ~ ''^\d{4}$'' THEN trim(intake_year::text)::INTEGER END,');
  if changed = def then raise exception 'get_student_exams has changed; not replaced'; end if;
  execute changed;
end $$;
