-- Heads of department teach and mark, so give them the lecturer's examination rights
-- (same institution and assignment limits as lecturers).
do $migration$
declare
  extra constant text := '''hod'', ''nursing_hod'', ''tvet_hod'', ''head_of_department''';
  -- A role inside a list: ('lecturer', ...) or ARRAY['lecturer'::text, ...]
  in_list constant text := '([\(\[,]\s*''lecturer''(::text)?)(?=\s*[,\)\]])';
  r record;
  old_text text;
  new_text text;
  changed int := 0;
  function_names constant text[] := array[
    'private.current_user_can_access_lecturer_institution',
    'private.can_manage_exam_attempt_action',
    'private.current_lecturer_can_manage_mark',
    'private.can_create_scheduled_session',
    'private.has_exam_permission',
    'public.current_lecturer_staff_assignment_identity',
    'public.is_online_learning_staff',
    'public.is_teacher_or_lecturer',
    'public.is_report_lecturer',
    'public.lecturer_release_exam_results',
    'public.grade_subjective_exam_attempt',
    'public.log_lecturer_exams_page_access'];
  policy_names constant text[] := array[
    'lecturer_release_own_exam_results',
    'Lecturers read submitted answer drafts for assigned exams',
    'lecturer_read_program_proctoring_snapshots',
    'lecturers_can_finalize_owned_session_attendance'];
begin
  for r in
    select p.oid, n.nspname || '.' || p.proname as name
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname || '.' || p.proname = any(function_names)
  loop
    old_text := pg_get_functiondef(r.oid);
    new_text := regexp_replace(old_text, in_list, '\1, ' || extra, 'g');
    new_text := regexp_replace(new_text, '<>\s*''lecturer''', 'not in (''lecturer'', ' || extra || ')', 'g');
    new_text := regexp_replace(new_text, '([^<>!:])=\s*''lecturer''', '\1 in (''lecturer'', ' || extra || ')', 'g');
    if new_text = old_text then raise exception 'No lecturer role rule found in %', r.name; end if;
    execute new_text;
    changed := changed + 1;
  end loop;
  if changed <> array_length(function_names, 1) then raise exception 'Expected % functions, changed %', array_length(function_names, 1), changed; end if;

  changed := 0;
  for r in select schemaname, tablename, policyname, qual, with_check from pg_policies where policyname = any(policy_names)
  loop
    execute format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename)
      || case when r.qual is null then '' else ' using (' || regexp_replace(regexp_replace(r.qual, in_list, '\1, ' || extra, 'g'),
           '([^<>!:])=\s*''lecturer''(::text)?', '\1 in (''lecturer'', ' || extra || ')', 'g') || ')' end
      || case when r.with_check is null then '' else ' with check (' || regexp_replace(regexp_replace(r.with_check, in_list, '\1, ' || extra, 'g'),
           '([^<>!:])=\s*''lecturer''(::text)?', '\1 in (''lecturer'', ' || extra || ')', 'g') || ')' end;
    changed := changed + 1;
  end loop;
  if changed <> array_length(policy_names, 1) then raise exception 'Expected % policies, changed %', array_length(policy_names, 1), changed; end if;
end
$migration$;
