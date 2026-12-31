-- Heads of department oversee examinations for their whole institution: approve, reject,
-- publish and edit exams and questions, mark, release, monitor and authorise retakes.
-- Deleting exams and institution-wide settings stay with administrators.
create or replace function private.is_exam_hod(p_institution_id uuid)
returns boolean
language sql stable security definer
set search_path = pg_catalog
as $$
  select p_institution_id is not null and auth.uid() is not null and exists (
    select 1
    from public.consolidated_user_profiles_table p
    join public.institution_users iu
      on iu.user_id = p.user_id and iu.institution_id = p.institution_id
    where p.user_id = auth.uid()
      and p.institution_id = p_institution_id
      and lower(trim(coalesce(p.role, ''))) in ('hod', 'nursing_hod', 'tvet_hod', 'head_of_department')
      and lower(trim(coalesce(p.status, ''))) in ('active', 'approved')
      and coalesce(p.login_enabled, true)
      and lower(trim(coalesce(iu.status, ''))) = 'active'
  );
$$;
revoke all on function private.is_exam_hod(uuid) from public;
grant execute on function private.is_exam_hod(uuid) to authenticated, service_role;

-- Add the HOD to existing exam rules, failing loudly if any rule no longer reads as expected.
do $migration$
declare
  r record;
  body text;
  changed text;
begin
  for r in
    select * from (values
      ('exam_security.enforce_exam_approval_workflow',
       'IF NOT v_platform_reviewer AND NOT v_institution_reviewer THEN',
       'IF OLD.institution_id = NEW.institution_id AND private.is_exam_hod(NEW.institution_id) THEN v_institution_reviewer := true; END IF;' || chr(10) ||
       '    IF NOT v_platform_reviewer AND NOT v_institution_reviewer THEN'),
      ('private.current_user_can_edit_exam_questions',
       'select public.is_admin_or_superadmin() or',
       'select public.is_admin_or_superadmin() or exists (select 1 from public.exams h where h.id = p_exam_id and private.is_exam_hod(h.institution_id)) or'),
      ('private.current_user_can_access_exam_attempt',
       'IF NOT private.current_user_can_access_lecturer_institution(p_institution_id)',
       'IF private.is_exam_hod(p_institution_id) AND private.module_entitlement_allows(p_institution_id,''examinations'')' || chr(10) ||
       '     AND EXISTS (SELECT 1 FROM public.exams h WHERE h.id=p_exam_id AND h.institution_id=p_institution_id) THEN RETURN true; END IF;' || chr(10) ||
       '  IF NOT private.current_user_can_access_lecturer_institution(p_institution_id)'),
      ('private.can_manage_exam_attempt_action',
       '-- Lecturers retain access only to exams they personally created.',
       'if private.is_exam_hod(v_exam.institution_id) then return true; end if;' || chr(10) ||
       '  -- Lecturers retain access only to exams they personally created.'),
      ('public.grade_subjective_exam_attempt',
       'AND v_exam.created_by IS DISTINCT FROM v_actor' || chr(10),
       'AND NOT private.is_exam_hod(v_exam.institution_id)' || chr(10) ||
       '     AND v_exam.created_by IS DISTINCT FROM v_actor' || chr(10)),
      ('public.lecturer_release_exam_results',
       'v_exam.created_by=v_uid',
       'private.is_exam_hod(v_exam.institution_id)' || chr(10) || '       or v_exam.created_by=v_uid'),
      ('public.admin_force_submit_exam_attempt',
       'and not private.has_exam_permission(''exam_global_reset'') then',
       'and not private.has_exam_permission(''exam_global_reset'')' || chr(10) ||
       '     and not private.is_exam_hod((select h.institution_id from public.exams h where h.id = p_exam_id)) then'),
      ('public.log_admin_exams_page_access',
       'if v_role not in (''institution_admin'',',
       'if v_role not in (''hod'', ''nursing_hod'', ''tvet_hod'', ''head_of_department'', ''institution_admin'',')
    ) as t(name, old_text, new_text)
  loop
    select replace(pg_get_functiondef(p.oid), chr(13), '') into body
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname || '.' || p.proname = r.name;
    if body is null or position(r.old_text in body) = 0 then
      raise exception 'Expected rule not found in %', r.name;
    end if;
    changed := replace(body, r.old_text, r.new_text);
    execute changed;
  end loop;
end
$migration$;

create policy hod_update_institution_exams on public.exams for update to authenticated
  using (private.is_exam_hod(institution_id)) with check (private.is_exam_hod(institution_id));
create policy hod_insert_institution_exams on public.exams for insert to authenticated
  with check (private.is_exam_hod(institution_id) and created_by = auth.uid());
create policy hod_read_answer_drafts on public.exam_attempt_answer_drafts for select to authenticated
  using (private.is_exam_hod(institution_id));
create policy hod_read_proctoring_logs on public.exam_proctoring_logs for select to authenticated
  using (private.is_exam_hod(institution_id));
create policy hod_update_result_grades on public.exam_grades for update to authenticated
  using (exists (select 1 from public.exams e where e.id = exam_grades.exam_id and private.is_exam_hod(e.institution_id)))
  with check (exists (select 1 from public.exams e where e.id = exam_grades.exam_id and private.is_exam_hod(e.institution_id)));
create policy hod_update_exam_sessions on public.scheduled_sessions for update to authenticated
  using (private.is_exam_hod(institution_id)) with check (private.is_exam_hod(institution_id));
create policy hod_read_proctoring_snapshots on storage.objects for select to authenticated
  using (bucket_id = 'proctoring' and exists (
    select 1 from public.consolidated_user_profiles_table s
    where s.user_id::text = (storage.foldername(objects.name))[1] and private.is_exam_hod(s.institution_id)));
