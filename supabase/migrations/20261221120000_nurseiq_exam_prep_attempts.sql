-- NurseIQ exam-preparation practice attempts.
-- This table is intentionally separate from official exam grades and transcripts.
begin;

-- Explicit pathway tagging for approved NurseIQ questions.
alter table public.medical_assessments add column if not exists exam_track text
  check (exam_track is null or exam_track in ('nck','nclex','fqe'));
create index if not exists medical_assessments_exam_track_idx
  on public.medical_assessments(institution_id, exam_track, is_published)
  where is_active = true;
create table if not exists public.nurseiq_exam_prep_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  institution_id bigint,
  exam_track text not null check (exam_track in ('nck','nclex','fqe')),
  total_questions integer not null check (total_questions >= 0),
  answered_questions integer not null check (answered_questions >= 0),
  correct_answers integer not null check (correct_answers >= 0),
  score_percent numeric(5,2) not null check (score_percent >= 0 and score_percent <= 100),
  answers jsonb not null default '{}'::jsonb,
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists nurseiq_exam_prep_user_track_idx
  on public.nurseiq_exam_prep_attempts(user_id, exam_track, completed_at desc);
alter table public.nurseiq_exam_prep_attempts enable row level security;
drop policy if exists nurseiq_exam_prep_select_own on public.nurseiq_exam_prep_attempts;
create policy nurseiq_exam_prep_select_own on public.nurseiq_exam_prep_attempts
  for select to authenticated using (user_id = auth.uid());
drop policy if exists nurseiq_exam_prep_insert_own on public.nurseiq_exam_prep_attempts;
create policy nurseiq_exam_prep_insert_own on public.nurseiq_exam_prep_attempts
  for insert to authenticated with check (user_id = auth.uid());
revoke all on public.nurseiq_exam_prep_attempts from public, anon;
grant select, insert on public.nurseiq_exam_prep_attempts to authenticated;
commit;