-- Counting integrity alerts took up to 16 seconds because each rule was worked out again for every row,
-- and lecturers could not record a snapshot request or an unlock for continuation.
set local lock_timeout = '5s';

alter policy lecturer_read_program_proctoring_logs on public.exam_proctoring_logs using (
  (exam_id, institution_id) in (
    select e.id, e.institution_id
    from public.exams e
    join public.consolidated_user_profiles_table l on l.user_id = (select auth.uid()) and l.institution_id = e.institution_id
    where (nullif(trim(coalesce(l.program, '')), '') is null
        or nullif(trim(coalesce(e.target_program, '')), '') is null
        or lower(trim(e.target_program)) = lower(trim(l.program)))
      and private.current_user_can_access_lecturer_institution(e.institution_id)
      and private.module_entitlement_allows(e.institution_id, 'proctoring')));

alter policy enforce_active_auth_session on public.exam_proctoring_logs
  using ((select private.is_current_auth_session_valid()));

alter policy tenant_admin_restrictive_boundary on public.exam_proctoring_logs using (
  (select not private.is_any_active_institution_admin())
  or private.has_active_institution_admin_access(institution_id)
  or (select private.is_primary_superadmin()));

alter policy director_read_all on public.exam_proctoring_logs
  using ((select private.is_nchsm_director()));

alter policy exam_proctoring_logs_tenant_admin_manage on public.exam_proctoring_logs using (
  (select private.is_any_active_institution_admin()) and private.has_active_institution_admin_access(institution_id));

-- The first test is answered once for the signed-in user's own institution; the second keeps every other case.
alter policy cn_module_entitlement_guard on public.exam_proctoring_logs using (
  institution_id in (
    select l.institution_id from public.consolidated_user_profiles_table l
    where l.user_id = (select auth.uid()) and private.module_entitlement_allows(l.institution_id, 'proctoring'))
  or private.module_entitlement_allows(institution_id, 'proctoring'));

-- Lecturers' "request snapshot" and "unlock for continuation" entries were refused.
drop policy if exists exam_staff_log_events on public.exam_proctoring_logs;
create policy exam_staff_log_events on public.exam_proctoring_logs for insert to authenticated
  with check (event_type in ('snapshot_requested', 'exam_retake_unlocked')
    and private.current_user_is_exam_staff(exam_id, institution_id));
