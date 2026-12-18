-- Campus Nexus biometric attendance security foundation.
-- Face verification remains disabled by default until a verified matching service is deployed.

create schema if not exists private;

alter table public.student_face_enrollments
  add column if not exists institution_id uuid references public.institutions(id) on delete cascade,
  add column if not exists consent_version text,
  add column if not exists last_verified_at timestamptz,
  add column if not exists verification_count bigint not null default 0;

alter table public.student_face_consent_events
  add column if not exists institution_id uuid references public.institutions(id) on delete cascade,
  add column if not exists source text not null default 'student_portal';

-- Encrypted biometric templates are isolated from browser-readable public tables.
create table if not exists private.student_face_templates (
  user_id uuid primary key references auth.users(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  template_ciphertext text not null,
  encryption_key_version text not null,
  template_format text not null,
  model_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
revoke all on schema private from public, anon, authenticated;
revoke all on table private.student_face_templates from public, anon, authenticated;

-- Per-institution controls. No client-side write policy: trusted admin backend only.
create table if not exists public.institution_face_attendance_settings (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  enabled boolean not null default false,
  require_enrolment boolean not null default false,
  liveness_required boolean not null default true,
  manual_fallback_enabled boolean not null default true,
  pilot_mode boolean not null default true,
  consent_version text not null default '2026-12-v1',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.institution_face_attendance_settings enable row level security;
revoke all on public.institution_face_attendance_settings from anon, authenticated;
grant select on public.institution_face_attendance_settings to authenticated;
drop policy if exists "Institution members can read face attendance settings" on public.institution_face_attendance_settings;
create policy "Institution members can read face attendance settings"
on public.institution_face_attendance_settings
for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.institution_id = institution_face_attendance_settings.institution_id
  )
);

-- Audit outcomes only; no face image or biometric template is stored here.
create table if not exists public.student_face_verification_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  session_id uuid references public.scheduled_sessions(id) on delete set null,
  outcome text not null check (outcome in ('verified','no_match','liveness_failed','not_enrolled','manual_review','service_unavailable')),
  reason_code text,
  model_version text,
  created_at timestamptz not null default now()
);
create index if not exists student_face_verification_events_user_time_idx
  on public.student_face_verification_events(user_id, created_at desc);
create index if not exists student_face_verification_events_institution_time_idx
  on public.student_face_verification_events(institution_id, created_at desc);
alter table public.student_face_verification_events enable row level security;
revoke all on public.student_face_verification_events from anon, authenticated;
grant select on public.student_face_verification_events to authenticated;
drop policy if exists "Students can read own face verification events" on public.student_face_verification_events;
create policy "Students can read own face verification events"
on public.student_face_verification_events for select to authenticated
using (user_id = auth.uid());

-- Existing consent history supports both grant and withdrawal.
drop policy if exists "Students can record their own face consent withdrawals" on public.student_face_consent_events;
create policy "Students can record their own face consent withdrawals"
on public.student_face_consent_events
for insert to authenticated
with check (user_id = auth.uid() and action = 'withdrawn');

-- Provision a disabled-by-default settings row for every existing institution.
insert into public.institution_face_attendance_settings (institution_id)
select id from public.institutions
on conflict (institution_id) do nothing;
