-- Speed up geo_attendance_logs reads without changing who can see which rows.
-- Measured before: about 0.8s per attendance row, so lookups hit the 8s timeout.
begin;
set local lock_timeout = '5s';

-- Casting profile.user_id to text stopped the index being used, so every
-- attendance row scanned all profiles and ran their nested RLS checks.
-- Compare as uuid instead. The CASE skips values that are not lowercase
-- UUIDs, such as admission numbers, which never matched before either.
alter policy lecturer_view_students_attendance on public.geo_attendance_logs
using (
  exists (
    select 1
    from public.consolidated_user_profiles_table u
    where u.user_id = (select auth.uid())
      and u.department = (
        select s.department
        from public.consolidated_user_profiles_table s
        where s.user_id = case
          when geo_attendance_logs.student_id
               ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then geo_attendance_logs.student_id::uuid
        end
      )
  )
);

-- This policy joins staff_records, which RLS only shows to the primary super
-- admin and directors. Both already have their own read policies here, so it
-- grants nobody extra access while scanning all profiles for every row.
drop policy if exists lecturers_view_attendance_for_assigned_unit_registrations
  on public.geo_attendance_logs;

commit;
