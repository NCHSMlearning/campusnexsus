-- Server-side rate limiting for native app authenticator verification.
create table if not exists public.native_mfa_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create index if not exists native_mfa_attempts_user_time_idx
  on public.native_mfa_attempts (user_id, attempted_at desc);

alter table public.native_mfa_attempts enable row level security;
revoke all on table public.native_mfa_attempts from anon, authenticated;
grant all on table public.native_mfa_attempts to service_role;
