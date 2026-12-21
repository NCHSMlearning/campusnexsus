-- Fix Student Portal timetable synchronisation conflict inference.
-- A full unique index supports ON CONFLICT (institution_timetable_entry_id)
-- while still allowing multiple legacy rows with NULL linkage values.
-- Production data was checked for duplicate non-NULL linkage IDs before applying.
create unique index if not exists timetables_institution_entry_conflict_uidx
  on public.timetables (institution_timetable_entry_id);
