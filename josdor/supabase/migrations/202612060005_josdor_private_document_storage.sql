-- Private JOSDOR document and animal-photo storage, scoped by farm membership.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('josdor-documents','josdor-documents',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists josdor_documents_select on storage.objects;
create policy josdor_documents_select on storage.objects for select to authenticated
using (bucket_id='josdor-documents' and public.josdor_is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists josdor_documents_insert on storage.objects;
create policy josdor_documents_insert on storage.objects for insert to authenticated
with check (bucket_id='josdor-documents' and public.josdor_is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists josdor_documents_update on storage.objects;
create policy josdor_documents_update on storage.objects for update to authenticated
using (bucket_id='josdor-documents' and public.josdor_is_member(((storage.foldername(name))[1])::uuid))
with check (bucket_id='josdor-documents' and public.josdor_is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists josdor_documents_delete on storage.objects;
create policy josdor_documents_delete on storage.objects for delete to authenticated
using (bucket_id='josdor-documents' and public.josdor_is_member(((storage.foldername(name))[1])::uuid));
