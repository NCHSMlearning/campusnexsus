-- 1. Three tables accepted writes from people who were not signed in.
revoke insert, update, delete on public.column_settings, public.hod_profiles, public.hod_tracker_data from anon;

-- 2. A student could create, or change, their own unit registration as already approved.
alter policy "Users can insert own registrations" on public.student_unit_registrations
  with check (auth.uid() = student_id and status = 'pending' and approved_by is null and approval_date is null);
alter policy "Users can update own pending registrations" on public.student_unit_registrations
  with check (auth.uid() = student_id and status = 'pending' and approved_by is null and approval_date is null);
