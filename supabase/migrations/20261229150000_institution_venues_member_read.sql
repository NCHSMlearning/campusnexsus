-- Lecturers need to read their school's venues to set a session's location.
-- Writing stays limited to institution admins.
create policy institution_venues_member_read on public.institution_venues
for select to authenticated
using (
  exists (
    select 1 from public.institution_users iu
    where iu.institution_id = institution_venues.institution_id
      and iu.user_id = auth.uid()
      and iu.status = 'active'
  )
);
