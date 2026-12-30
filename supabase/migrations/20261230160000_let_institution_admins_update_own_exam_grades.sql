set local lock_timeout = '5s';

-- Release recorded the result but could not update it: institution admins could only read exam_grades.
create policy institution_admin_update_own_exam_grades on public.exam_grades
  for update to authenticated
  using (exam_id in (select e.id from public.exams e where private.has_active_institution_admin_access(e.institution_id) and private.module_entitlement_allows(e.institution_id, 'examinations')))
  with check (exam_id in (select e.id from public.exams e where private.has_active_institution_admin_access(e.institution_id) and private.module_entitlement_allows(e.institution_id, 'examinations')));
