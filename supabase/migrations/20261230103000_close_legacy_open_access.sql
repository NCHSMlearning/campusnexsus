-- "legacy_authenticated_non_director_access" let any signed-in user read, change or delete
-- every row of these tables. Replace it with rules by owner and role.

create or replace function private.current_user_is_office_admin(p_institution_id uuid)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public, private, auth
as $$
  select public.is_admin_or_superadmin()
    or private.is_primary_superadmin()
    or (p_institution_id is not null and private.has_active_institution_admin_access(p_institution_id));
$$;
revoke all on function private.current_user_is_office_admin(uuid) from public, anon;
grant execute on function private.current_user_is_office_admin(uuid) to authenticated;

do $$
declare t text;
begin
  for t in select c.relname from pg_policy p join pg_class c on c.oid = p.polrelid
           where p.polname = 'legacy_authenticated_non_director_access' and c.relnamespace = 'public'::regnamespace
  loop
    execute format('drop policy legacy_authenticated_non_director_access on public.%I', t);
  end loop;

  -- Settings everyone signed in reads and only administrators change.
  foreach t in array array['program_config','calendar_events','newsletters'] loop
    execute format('create policy signed_in_read on public.%I for select to authenticated using (true)', t);
    execute format('create policy office_admin_manage on public.%I for all to authenticated
      using (private.current_user_is_office_admin(institution_id))
      with check (private.current_user_is_office_admin(institution_id))', t);
  end loop;
  foreach t in array array['block_progression_rules','clinical_departments','fee_structure','column_settings','clinical_names','review_helpful'] loop
    execute format('create policy signed_in_read on public.%I for select to authenticated using (true)', t);
  end loop;
  foreach t in array array['block_progression_rules','clinical_departments','fee_structure','column_settings'] loop
    execute format('create policy office_admin_manage on public.%I for all to authenticated
      using (private.current_user_is_office_admin(null))
      with check (private.current_user_is_office_admin(null))', t);
  end loop;

  -- column_settings also had eight "allow everything" rules.
  for t in select p.polname from pg_policy p where p.polrelid = 'public.column_settings'::regclass
           and p.polpermissive and p.polname not in ('signed_in_read','office_admin_manage','director_read_all')
  loop
    execute format('drop policy %I on public.column_settings', t);
  end loop;
end $$;

create policy staff_manage on public.clinical_names for all to authenticated
  using (private.current_user_is_exam_staff(null, institution_id))
  with check (private.current_user_is_exam_staff(null, institution_id));

create policy own_vote on public.review_helpful for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_sessions on public.user_sessions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy office_admin_manage on public.user_sessions for all to authenticated
  using (private.current_user_is_office_admin(institution_id))
  with check (private.current_user_is_office_admin(institution_id));

create policy read_own_or_broadcast on public.student_messages for select to authenticated
  using (student_id = auth.uid() or recipient_id = auth.uid() or recipient_id is null
         or private.current_user_is_exam_staff(null, institution_id));
create policy send_as_self on public.student_messages for insert to authenticated
  with check (student_id = auth.uid() or private.current_user_is_exam_staff(null, institution_id));
create policy mark_own_read on public.student_messages for update to authenticated
  using (student_id = auth.uid() or recipient_id = auth.uid())
  with check (student_id = auth.uid() or recipient_id = auth.uid());
create policy staff_manage on public.student_messages for all to authenticated
  using (private.current_user_is_exam_staff(null, institution_id))
  with check (private.current_user_is_exam_staff(null, institution_id));

create policy own_payments_read on public.fee_payments for select to authenticated
  using (student_id = auth.uid());
create policy office_admin_manage on public.fee_payments for all to authenticated
  using (private.current_user_is_office_admin(null))
  with check (private.current_user_is_office_admin(null));

-- A trigger on exam_attendance writes this log as the signed-in user.
create policy own_or_staff_log_insert on public.attendance_logs for insert to authenticated
  with check (student_id = auth.uid()::text or private.current_user_is_exam_staff(exam_id, null));
create policy own_or_staff_log_read on public.attendance_logs for select to authenticated
  using (student_id = auth.uid()::text or private.current_user_is_exam_staff(exam_id, null));

-- A student could file a report that was already marked approved.
do $$
declare condition text;
begin
  select pg_get_expr(polwithcheck, polrelid) into condition from pg_policy
    where polrelid = 'public.session_reports'::regclass and polname = 'Students can insert their own session reports';
  if condition is null then raise exception 'student insert rule not found'; end if;
  execute format('alter policy "Students can insert their own session reports" on public.session_reports
    with check ((%s) and coalesce(approval_status, ''pending'') = ''pending'')', condition);
end $$;
