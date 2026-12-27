-- Clinical rotation objective document uploads and staff objective authoring.
create table if not exists public.clinical_rotation_objective_documents (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 program text not null, block text, rotation_name text not null,
 file_name text not null, storage_path text not null, mime_type text, file_size bigint,
 extracted_text text, uploaded_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index if not exists clinical_rotation_objective_documents_scope_idx
 on public.clinical_rotation_objective_documents(institution_id,program,block,rotation_name,created_at desc);
alter table public.clinical_rotation_objectives enable row level security;
drop policy if exists "clinical objectives staff manage in institution" on public.clinical_rotation_objectives;
create policy "clinical objectives staff manage in institution" on public.clinical_rotation_objectives for all to authenticated
 using (institution_id=(select p.institution_id from public.profiles p where p.id=auth.uid())
 and exists(select 1 from public.profiles p where p.id=auth.uid() and lower(coalesce(p.role,'')) in ('institution_admin','superadmin','lecturer','hod')))
 with check (institution_id=(select p.institution_id from public.profiles p where p.id=auth.uid())
 and exists(select 1 from public.profiles p where p.id=auth.uid() and lower(coalesce(p.role,'')) in ('institution_admin','superadmin','lecturer','hod')));
alter table public.clinical_rotation_objective_documents enable row level security;
grant select,insert,delete on public.clinical_rotation_objective_documents to authenticated;
drop policy if exists "clinical objective documents staff access" on public.clinical_rotation_objective_documents;
create policy "clinical objective documents staff access" on public.clinical_rotation_objective_documents for all to authenticated
 using (institution_id=(select p.institution_id from public.profiles p where p.id=auth.uid())
 and exists(select 1 from public.profiles p where p.id=auth.uid() and lower(coalesce(p.role,'')) in ('institution_admin','superadmin','lecturer','hod')))
 with check (institution_id=(select p.institution_id from public.profiles p where p.id=auth.uid()) and uploaded_by=auth.uid()
 and exists(select 1 from public.profiles p where p.id=auth.uid() and lower(coalesce(p.role,'')) in ('institution_admin','superadmin','lecturer','hod')));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('clinical-objectives','clinical-objectives',false,15728640,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword','text/plain'])
 on conflict(id) do update set public=false,file_size_limit=15728640,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "clinical objective files staff read" on storage.objects;
create policy "clinical objective files staff read" on storage.objects for select to authenticated using(bucket_id='clinical-objectives' and (storage.foldername(name))[1]=(select p.institution_id::text from public.profiles p where p.id=auth.uid()) and exists(select 1 from public.profiles p where p.id=auth.uid() and lower(coalesce(p.role,'')) in ('institution_admin','superadmin','lecturer','hod')));
drop policy if exists "clinical objective files staff upload" on storage.objects;
create policy "clinical objective files staff upload" on storage.objects for insert to authenticated with check(bucket_id='clinical-objectives' and (storage.foldername(name))[1]=(select p.institution_id::text from public.profiles p where p.id=auth.uid()) and exists(select 1 from public.profiles p where p.id=auth.uid() and lower(coalesce(p.role,'')) in ('institution_admin','superadmin','lecturer','hod')));
drop policy if exists "clinical objective files staff delete" on storage.objects;
create policy "clinical objective files staff delete" on storage.objects for delete to authenticated using(bucket_id='clinical-objectives' and (storage.foldername(name))[1]=(select p.institution_id::text from public.profiles p where p.id=auth.uid()) and exists(select 1 from public.profiles p where p.id=auth.uid() and lower(coalesce(p.role,'')) in ('institution_admin','superadmin','lecturer','hod')));
