-- Enforce one Student Portal mirror per institutional timetable entry.
-- Preflight checks on 2026-12-21 found no duplicate links, missing tenant IDs,
-- or cross-institution source/mirror mismatches.
begin;

create unique index if not exists timetables_unique_institution_entry
  on public.timetables (institution_timetable_entry_id)
  where institution_timetable_entry_id is not null;

alter table public.timetables
  add constraint timetables_link_requires_institution
  check (institution_timetable_entry_id is null or institution_id is not null);

create index if not exists attendance_institution_date_idx
  on public.attendance (institution_id, date desc);

create index if not exists institution_timetable_entries_tenant_date_idx
  on public.institution_timetable_entries (institution_id, session_date, start_time);

commit;
