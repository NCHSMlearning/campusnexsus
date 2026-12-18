-- Persist the cohort progression selected when an operational session is scheduled.
-- Progression is resolved from program_config + program_intakes; this migration
-- only adds explicit session snapshot fields and does not rewrite historical rows.
alter table public.scheduled_sessions
  add column if not exists year_of_study integer,
  add column if not exists semester_number integer,
  add column if not exists semester_in_year integer,
  add column if not exists academic_year text;

create index if not exists scheduled_sessions_cohort_idx
  on public.scheduled_sessions
  (institution_id, target_program, intake_year, year_of_study, semester_number);
