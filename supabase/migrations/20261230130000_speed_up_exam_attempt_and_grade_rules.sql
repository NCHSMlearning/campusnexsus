-- Reading exam grades took 5 to 7 seconds, close to the 8 second limit.
set local lock_timeout = '5s';

-- Same rules as before, but each answer is worked out once per request instead of once per row.
alter policy enforce_active_auth_session on public.exam_attempts using ((select private.is_current_auth_session_valid()));
alter policy tenant_admin_restrictive_boundary on public.exam_attempts using (
  (select not private.is_any_active_institution_admin())
  or institution_id in (select l.institution_id from public.consolidated_user_profiles_table l where l.user_id = (select auth.uid()) and private.has_active_institution_admin_access(l.institution_id))
  or private.has_active_institution_admin_access(institution_id)
  or (select private.is_primary_superadmin()));
alter policy cn_module_entitlement_guard on public.exam_attempts using (
  institution_id in (select l.institution_id from public.consolidated_user_profiles_table l where l.user_id = (select auth.uid()) and private.module_entitlement_allows_any(l.institution_id, array['examinations','admin_exams']))
  or private.module_entitlement_allows_any(institution_id, array['examinations','admin_exams']));
alter policy director_read_all on public.exam_attempts using ((select private.is_nchsm_director()));
alter policy exam_attempts_student_select_own on public.exam_attempts using (student_id = (select auth.uid()));
alter policy institution_admin_manage_exam_attempts on public.exam_attempts using (
  (select private.is_any_active_institution_admin()) and private.has_active_institution_admin_access(institution_id)
  and private.module_entitlement_allows_any(institution_id, array['admin_exams','examinations']));
alter policy institution_admin_view_own_exam_attempts on public.exam_attempts using (
  (select private.is_any_active_institution_admin()) and private.has_active_institution_admin_access(institution_id)
  and private.module_entitlement_allows(institution_id, 'examinations'));
alter policy tenant_membership_boundary on public.exam_attempts using (
  (select private.is_any_active_institution_admin()) and private.has_active_institution_admin_access(institution_id));

alter policy enforce_active_auth_session on public.exam_grades using ((select private.is_current_auth_session_valid()));
alter policy campus_nexus_exam_tenant_boundary on public.exam_grades using (
  (select not private.is_any_active_institution_admin()) or (select private.is_primary_superadmin())
  or exam_id in (select e.id from public.exams e where private.has_active_institution_admin_access(e.institution_id)));
alter policy cn_module_entitlement_guard on public.exam_grades using (
  exam_id in (select e.id from public.exams e where private.module_entitlement_allows_any(e.institution_id, array['examinations','published_marks','transcripts_certificates','marks_entry','marks_approval','admin_exams']))
  or (select private.is_primary_superadmin()));
alter policy cn_student_tenant_scope on public.exam_grades using (
  institution_id in (select l.institution_id from public.consolidated_user_profiles_table l where l.user_id = (select auth.uid()) and private.tenant_row_allowed(l.institution_id))
  or private.tenant_row_allowed(institution_id));
alter policy superadmin_academic_select_gate on public.exam_grades using (
  (select private.superadmin_academic_permission('view_marks'))
  or exam_id in (select e.id from public.exams e where private.has_active_institution_admin_access(e.institution_id)));
alter policy "Admins and superadmins can view all grades" on public.exam_grades using ((select public.is_admin_or_superadmin() or public.is_teacher_or_lecturer()));
alter policy "Admins and superadmins can manage all grades" on public.exam_grades using ((select public.is_admin_or_superadmin()));
alter policy director_read_all on public.exam_grades using ((select private.is_nchsm_director()));
alter policy institution_admin_select_own_exam_grades on public.exam_grades using (
  exam_id in (select e.id from public.exams e where private.has_active_institution_admin_access(e.institution_id) and private.module_entitlement_allows(e.institution_id, 'examinations')));
