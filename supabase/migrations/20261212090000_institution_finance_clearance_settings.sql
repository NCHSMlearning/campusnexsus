-- Institution-controlled minimum fee payment percentage for academic access.
create table if not exists public.institution_finance_clearance_settings (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  minimum_payment_percentage integer not null default 20
    check (minimum_payment_percentage in (20,30,40,45,50,55)),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.institution_finance_clearance_settings enable row level security;
drop policy if exists "Institution users read own finance clearance settings" on public.institution_finance_clearance_settings;
create policy "Institution users read own finance clearance settings"
on public.institution_finance_clearance_settings for select to authenticated
using (exists (
  select 1 from public.consolidated_user_profiles_table p
  where p.user_id=auth.uid() and p.institution_id=institution_finance_clearance_settings.institution_id
    and lower(coalesce(p.role,'')) in ('student','institution_admin','finance_officer','admin','superadmin')
));
drop policy if exists "Institution admins manage own finance clearance settings" on public.institution_finance_clearance_settings;
create policy "Institution admins manage own finance clearance settings"
on public.institution_finance_clearance_settings for all to authenticated
using (exists (
  select 1 from public.consolidated_user_profiles_table p
  where p.user_id=auth.uid() and p.institution_id=institution_finance_clearance_settings.institution_id
    and lower(coalesce(p.role,'')) in ('institution_admin','finance_officer','admin')
))
with check (exists (
  select 1 from public.consolidated_user_profiles_table p
  where p.user_id=auth.uid() and p.institution_id=institution_finance_clearance_settings.institution_id
    and lower(coalesce(p.role,'')) in ('institution_admin','finance_officer','admin')
));
grant select, insert, update on public.institution_finance_clearance_settings to authenticated;
