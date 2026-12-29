-- Check-in pictures for class sessions, and lecturer access to compare them
-- with profile photos. Apply this before deploying the portal changes.

alter table public.geo_attendance_logs
  add column if not exists face_photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attendance-faces', 'attendance-faces', false, 204800, array['image/jpeg'])
on conflict (id) do nothing;

-- A student may add pictures to their own folder only. There is no update or
-- delete policy, so a saved picture cannot be swapped from the portal.
create policy cnx_attendance_faces_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attendance-faces'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Readable by the student, the lecturer who owns the session, and
-- administrators of the record's institution.
create policy cnx_attendance_faces_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'attendance-faces'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1
        from public.geo_attendance_logs l
        left join public.scheduled_sessions s on s.id = l.session_id
        where l.face_photo_path = objects.name
          and l.user_id::text = (storage.foldername(objects.name))[1]
          and (
            s.created_by = (select auth.uid())
            or private.has_active_institution_admin_access(l.institution_id)
          )
      )
    )
  );

-- A lecturer may read the current profile photo of a student who has checked in
-- to one of that lecturer's sessions. No other student documents are opened up.
create policy cnx_lecturer_attendee_profile_photo_select on storage.objects
  for select to authenticated
  using (
    bucket_id in ('user-documents', 'passports')
    and exists (
      select 1
      from public.geo_attendance_logs l
      join public.scheduled_sessions s on s.id = l.session_id
      join public.consolidated_user_profiles_table p on p.user_id = l.user_id
      where s.created_by = (select auth.uid())
        and (
          (objects.bucket_id = 'user-documents'
            and objects.name like 'profiles/%'
            and right(p.profile_photo_url, length(objects.name)) = objects.name)
          or (objects.bucket_id = 'passports'
            and right(p.passport_url, length(objects.name)) = objects.name)
        )
    )
  );
