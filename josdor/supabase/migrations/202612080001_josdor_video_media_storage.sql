create table if not exists public.josdor_media (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  animal_id uuid null references public.josdor_animals(id) on delete set null,
  related_entity_type text not null default 'farm',
  related_entity_id uuid null,
  media_type text not null check (media_type in ('video')),
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null,
  file_size_bytes bigint,
  duration_seconds numeric,
  caption text,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists josdor_media_farm_created_idx on public.josdor_media(farm_id, created_at desc);
create index if not exists josdor_media_animal_created_idx on public.josdor_media(animal_id, created_at desc);
alter table public.josdor_media enable row level security;
drop policy if exists josdor_media_member_select on public.josdor_media;
create policy josdor_media_member_select on public.josdor_media for select to authenticated using (public.josdor_is_member(farm_id));
drop policy if exists josdor_media_member_insert on public.josdor_media;
create policy josdor_media_member_insert on public.josdor_media for insert to authenticated with check (public.josdor_is_member(farm_id) and uploaded_by = auth.uid());
drop policy if exists josdor_media_member_delete on public.josdor_media;
create policy josdor_media_member_delete on public.josdor_media for delete to authenticated using (uploaded_by = auth.uid() or public.josdor_has_role(farm_id, array['owner','admin','manager']));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('josdor-videos','josdor-videos',false,104857600,array['video/mp4','video/quicktime','video/webm','video/3gpp'])
on conflict (id) do update set public=false, file_size_limit=104857600, allowed_mime_types=array['video/mp4','video/quicktime','video/webm','video/3gpp'];
drop policy if exists josdor_videos_member_select on storage.objects;
create policy josdor_videos_member_select on storage.objects for select to authenticated using (bucket_id='josdor-videos' and public.josdor_is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists josdor_videos_member_insert on storage.objects;
create policy josdor_videos_member_insert on storage.objects for insert to authenticated with check (bucket_id='josdor-videos' and public.josdor_is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists josdor_videos_member_delete on storage.objects;
create policy josdor_videos_member_delete on storage.objects for delete to authenticated using (bucket_id='josdor-videos' and public.josdor_has_role(((storage.foldername(name))[1])::uuid,array['owner','admin','manager']));
