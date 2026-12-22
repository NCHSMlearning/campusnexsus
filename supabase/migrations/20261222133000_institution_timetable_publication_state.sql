-- Publication state and import linkage for institution-owned timetable entries.
begin;
alter table public.institution_timetable_entries
 add column if not exists publication_status text not null default 'published',
 add column if not exists import_id uuid references public.institution_timetable_imports(id) on delete set null;
alter table public.institution_timetable_entries
 drop constraint if exists institution_timetable_publication_status_check;
alter table public.institution_timetable_entries
 add constraint institution_timetable_publication_status_check check (publication_status in ('published','unpublished'));
create index if not exists institution_timetable_entries_import_idx
 on public.institution_timetable_entries(institution_id,import_id);
commit;