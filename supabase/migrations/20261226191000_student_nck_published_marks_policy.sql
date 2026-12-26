-- Students can read only their own approved, published NCK score sheets.
-- No student INSERT, UPDATE, or DELETE access is granted.
drop policy if exists nck_marks_student_own_select on public.nck_marks;
create policy nck_marks_student_own_select
on public.nck_marks
for select
to authenticated
using (
  student_id = auth.uid()
  and institution_id is not null
  and published = true
  and lower(coalesce(approval_status,'')) = 'approved'
  and exists (
    select 1
    from public.consolidated_user_profiles_table p
    where p.user_id = auth.uid()
      and p.institution_id = nck_marks.institution_id
      and lower(coalesce(p.role,'')) = 'student'
  )
);
