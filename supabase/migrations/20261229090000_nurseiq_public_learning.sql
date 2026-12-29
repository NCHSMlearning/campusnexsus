-- NurseIQ for the public (NCLEX, FQE, NCK), managed by the platform superadmin,
-- and read access to college revision questions, which had no permissive policy.

create table public.nurseiq_courses (
  id text primary key,
  name text not null,
  description text not null default '',
  is_open boolean not null default false,
  trial_days integer not null default 3 check (trial_days between 0 and 60),
  price_kes integer check (price_kes is null or price_kes > 0),
  access_days integer not null default 30 check (access_days between 1 and 730),
  payment_instructions text not null default '',
  updated_at timestamptz not null default now()
);

create table public.nurseiq_questions (
  id uuid primary key default gen_random_uuid(),
  course_id text not null references public.nurseiq_courses(id),
  topic text not null default 'General',
  question_text text not null check (length(trim(question_text)) > 0),
  options text[] not null check (cardinality(options) between 2 and 6),
  answer smallint not null,
  explanation text not null default '',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (answer >= 0 and answer < cardinality(options))
);
create index nurseiq_questions_course on public.nurseiq_questions (course_id, published, topic);

create table public.nurseiq_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id text not null references public.nurseiq_courses(id),
  email text not null default '',
  trial_ends_at timestamptz,
  paid_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, course_id)
);

create function public.nurseiq_has_access(p_course text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, auth as $$
  select exists (select 1 from public.nurseiq_subscriptions s join public.nurseiq_courses c on c.id = s.course_id
    where s.user_id = auth.uid() and s.course_id = p_course and c.is_open
      and greatest(coalesce(s.trial_ends_at, '-infinity'), coalesce(s.paid_until, '-infinity')) > now())
$$;

alter table public.nurseiq_courses enable row level security;
alter table public.nurseiq_questions enable row level security;
alter table public.nurseiq_subscriptions enable row level security;

create policy nurseiq_courses_read on public.nurseiq_courses for select to anon, authenticated using (true);
create policy nurseiq_courses_manage on public.nurseiq_courses for update to authenticated
  using (public.is_current_user_superadmin()) with check (public.is_current_user_superadmin());
create policy nurseiq_questions_learn on public.nurseiq_questions for select to authenticated
  using (published and public.nurseiq_has_access(course_id));
create policy nurseiq_questions_manage on public.nurseiq_questions for all to authenticated
  using (public.is_current_user_superadmin()) with check (public.is_current_user_superadmin());
create policy nurseiq_subscriptions_read on public.nurseiq_subscriptions for select to authenticated
  using (user_id = auth.uid() or public.is_current_user_superadmin());

revoke all on public.nurseiq_courses, public.nurseiq_questions, public.nurseiq_subscriptions from anon, authenticated;
grant select on public.nurseiq_courses to anon, authenticated;
grant update on public.nurseiq_courses to authenticated;
grant select, insert, update, delete on public.nurseiq_questions to authenticated;
grant select on public.nurseiq_subscriptions to authenticated;

-- One free trial per person per course. Subscriptions are only ever written by these functions.
create function public.nurseiq_start_trial(p_course text) returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, auth as $$
declare c public.nurseiq_courses; ends timestamptz;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select * into c from public.nurseiq_courses where id = p_course and is_open;
  if not found or c.trial_days = 0 then raise exception 'No free trial is available for this course' using errcode = 'P0001'; end if;
  insert into public.nurseiq_subscriptions (user_id, course_id, email, trial_ends_at)
  values (auth.uid(), p_course, coalesce((select email from auth.users where id = auth.uid()), ''), now() + make_interval(days => c.trial_days))
  on conflict (user_id, course_id) do nothing
  returning trial_ends_at into ends;
  if ends is null then raise exception 'You have already had your free trial for this course' using errcode = 'P0001'; end if;
  return ends;
end $$;

-- The superadmin records a payment received by adding days to a learner.
create function public.nurseiq_grant_access(p_email text, p_course text, p_days integer) returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, auth as $$
declare uid uuid; until_at timestamptz;
begin
  if not public.is_current_user_superadmin() then raise exception 'Superadmin only' using errcode = '42501'; end if;
  if p_days is null or p_days not between 1 and 730 then raise exception 'Days must be from 1 to 730' using errcode = '22023'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then raise exception 'No account uses that email. Ask the learner to register first.' using errcode = 'P0001'; end if;
  insert into public.nurseiq_subscriptions as s (user_id, course_id, email, paid_until)
  values (uid, p_course, lower(trim(p_email)), now() + make_interval(days => p_days))
  on conflict (user_id, course_id) do update
    set paid_until = greatest(coalesce(s.paid_until, now()), now()) + make_interval(days => p_days), updated_at = now()
  returning paid_until into until_at;
  return until_at;
end $$;

revoke all on function public.nurseiq_has_access(text), public.nurseiq_start_trial(text), public.nurseiq_grant_access(text, text, integer) from public, anon;
grant execute on function public.nurseiq_has_access(text), public.nurseiq_start_trial(text), public.nurseiq_grant_access(text, text, integer) to authenticated;

insert into public.nurseiq_courses (id, name, description) values
  ('nclex', 'NCLEX revision', 'For the NCLEX licensing exam'),
  ('fqe', 'FQE revision', 'Final qualifying examination'),
  ('nck', 'NCK revision', 'Nursing Council of Kenya licensing exam');

-- College revision questions: approved students read their own college's published ones.
create policy medical_assessments_student_practice on public.medical_assessments for select to authenticated using (
  is_published and is_active and status = 'approved' and exists (
    select 1 from public.consolidated_user_profiles_table p
    where p.user_id = auth.uid() and p.institution_id = medical_assessments.institution_id
      and lower(coalesce(p.role, '')) = 'student' and lower(coalesce(p.status, '')) in ('approved', 'active')
      and coalesce(p.login_enabled, true)));
create policy medical_assessments_superadmin_read on public.medical_assessments for select to authenticated
  using (public.is_current_user_superadmin());
