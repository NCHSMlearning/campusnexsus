-- Timetable duration support for operational sessions.
-- Existing rows remain valid; unknown historical end times stay nullable.
alter table public.scheduled_sessions
  add column if not exists session_end_time time;

create index if not exists scheduled_sessions_tenant_date_time_idx
  on public.scheduled_sessions (institution_id, session_date, session_time);
