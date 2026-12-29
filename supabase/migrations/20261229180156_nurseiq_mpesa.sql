-- M-Pesa payments for NurseIQ courses. Only the payment service writes them.
create table public.nurseiq_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id text not null references public.nurseiq_courses(id),
  email text not null default '',
  phone text not null,
  amount integer not null check (amount > 0),
  days integer not null check (days > 0),
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed')),
  checkout_request_id text,
  receipt_number text,
  note text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.nurseiq_payments enable row level security;
create policy nurseiq_payments_read on public.nurseiq_payments for select to authenticated
  using (user_id = auth.uid() or public.is_current_user_superadmin());
revoke all on public.nurseiq_payments from anon, authenticated;
grant select on public.nurseiq_payments to authenticated;

-- Marks a payment paid and adds the access days, once.
create function public.nurseiq_complete_payment(p_id uuid, p_receipt text) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare p public.nurseiq_payments;
begin
  update public.nurseiq_payments set status = 'completed', receipt_number = p_receipt, completed_at = now()
  where id = p_id and status <> 'completed' returning * into p;
  if not found then return; end if;
  insert into public.nurseiq_subscriptions as s (user_id, course_id, email, paid_until)
  values (p.user_id, p.course_id, p.email, now() + make_interval(days => p.days))
  on conflict (user_id, course_id) do update
    set paid_until = greatest(coalesce(s.paid_until, now()), now()) + make_interval(days => p.days), updated_at = now();
end $$;
revoke all on function public.nurseiq_complete_payment(uuid, text) from public, anon, authenticated;
grant execute on function public.nurseiq_complete_payment(uuid, text) to service_role;
