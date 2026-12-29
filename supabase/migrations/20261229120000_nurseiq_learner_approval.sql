-- People who register for NurseIQ wait for the platform superadmin's approval
-- before a trial or paid access works.

create table public.nurseiq_learners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);

alter table public.nurseiq_learners enable row level security;
create policy nurseiq_learners_read on public.nurseiq_learners for select to authenticated
  using (user_id = auth.uid() or public.is_current_user_superadmin());
revoke all on public.nurseiq_learners from anon, authenticated;
grant select on public.nurseiq_learners to authenticated;

-- Anyone who already has a trial or payment, or who paid, stays in.
insert into public.nurseiq_learners (user_id, email, full_name, status, decided_at)
select distinct on (u.id) u.id, coalesce(u.email, ''), coalesce(u.raw_user_meta_data->>'full_name', ''), 'approved', now()
from auth.users u join public.nurseiq_subscriptions s on s.user_id = u.id
on conflict (user_id) do nothing;

insert into public.nurseiq_learners (user_id, email, full_name)
select u.id, coalesce(u.email, ''), coalesce(u.raw_user_meta_data->>'full_name', '')
from auth.users u where u.raw_user_meta_data->>'registration_source' = 'nurseiq'
on conflict (user_id) do nothing;

-- Records the signed-in person as a NurseIQ sign-up and says where they stand.
create function public.nurseiq_register() returns text
language plpgsql security definer set search_path = pg_catalog, public, auth as $$
declare result text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into public.nurseiq_learners (user_id, email, full_name)
  select u.id, coalesce(u.email, ''), coalesce(u.raw_user_meta_data->>'full_name', '') from auth.users u where u.id = auth.uid()
  on conflict (user_id) do nothing;
  select status into result from public.nurseiq_learners where user_id = auth.uid();
  return result;
end $$;

create function public.nurseiq_decide(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = pg_catalog, public, auth as $$
begin
  if not public.is_current_user_superadmin() then raise exception 'Superadmin only' using errcode = '42501'; end if;
  if p_status not in ('approved', 'declined', 'pending') then raise exception 'Unknown decision' using errcode = '22023'; end if;
  update public.nurseiq_learners set status = p_status, decided_at = now(), decided_by = auth.uid() where user_id = p_user;
  if not found then raise exception 'That sign-up was not found' using errcode = 'P0001'; end if;
end $$;

create or replace function public.nurseiq_has_access(p_course text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, auth as $$
  select exists (select 1 from public.nurseiq_subscriptions s
    join public.nurseiq_courses c on c.id = s.course_id
    join public.nurseiq_learners l on l.user_id = s.user_id and l.status = 'approved'
    where s.user_id = auth.uid() and s.course_id = p_course and c.is_open
      and greatest(coalesce(s.trial_ends_at, '-infinity'), coalesce(s.paid_until, '-infinity')) > now())
$$;

create or replace function public.nurseiq_start_trial(p_course text) returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, auth as $$
declare c public.nurseiq_courses; ends timestamptz;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not exists (select 1 from public.nurseiq_learners where user_id = auth.uid() and status = 'approved') then
    raise exception 'Your account is waiting for approval' using errcode = 'P0001';
  end if;
  select * into c from public.nurseiq_courses where id = p_course and is_open;
  if not found or c.trial_days = 0 then raise exception 'No free trial is available for this course' using errcode = 'P0001'; end if;
  insert into public.nurseiq_subscriptions (user_id, course_id, email, trial_ends_at)
  values (auth.uid(), p_course, coalesce((select email from auth.users where id = auth.uid()), ''), now() + make_interval(days => c.trial_days))
  on conflict (user_id, course_id) do nothing
  returning trial_ends_at into ends;
  if ends is null then raise exception 'You have already had your free trial for this course' using errcode = 'P0001'; end if;
  return ends;
end $$;

-- Recording a payment also approves the learner.
create or replace function public.nurseiq_grant_access(p_email text, p_course text, p_days integer) returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, auth as $$
declare uid uuid; until_at timestamptz;
begin
  if not public.is_current_user_superadmin() then raise exception 'Superadmin only' using errcode = '42501'; end if;
  if p_days is null or p_days not between 1 and 730 then raise exception 'Days must be from 1 to 730' using errcode = '22023'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then raise exception 'No account uses that email. Ask the learner to register first.' using errcode = 'P0001'; end if;
  insert into public.nurseiq_learners (user_id, email, status, decided_at, decided_by)
  values (uid, lower(trim(p_email)), 'approved', now(), auth.uid())
  on conflict (user_id) do update set status = 'approved', decided_at = now(), decided_by = auth.uid();
  insert into public.nurseiq_subscriptions as s (user_id, course_id, email, paid_until)
  values (uid, p_course, lower(trim(p_email)), now() + make_interval(days => p_days))
  on conflict (user_id, course_id) do update
    set paid_until = greatest(coalesce(s.paid_until, now()), now()) + make_interval(days => p_days), updated_at = now()
  returning paid_until into until_at;
  return until_at;
end $$;

revoke all on function public.nurseiq_register(), public.nurseiq_decide(uuid, text) from public, anon;
grant execute on function public.nurseiq_register(), public.nurseiq_decide(uuid, text) to authenticated;
