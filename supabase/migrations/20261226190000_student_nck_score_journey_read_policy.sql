-- Allow authenticated students to read only their own NCK clinical score journey.
-- Existing staff policies remain unchanged; students receive no write privileges.
drop policy if exists nck_marks_student_own_select on public.nck_marks;
create policy nck_marks_student_own_select
on public.nck_marks
for select
to authenticated
using (
  student_id = auth.uid()
  and institution_id is not null
  and exists (
    select 1
    from public.consolidated_user_profiles_table p
    where p.user_id = auth.uid()
      and p.institution_id = nck_marks.institution_id
      and lower(coalesce(p.role, '')) = 'student'
  )
);
