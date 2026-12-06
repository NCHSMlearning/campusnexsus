-- JOSDOR Farm Management: isolated tenant data model.
-- This migration adds JOSDOR-specific tables only; it does not alter Campus Nexus tables.
create extension if not exists pgcrypto;

create table if not exists public.josdor_farms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  currency_code text not null default 'KES',
  timezone text not null default 'Africa/Nairobi',
  owner_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.josdor_farm_members (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','manager','veterinarian','farm_worker','finance','viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (farm_id, user_id)
);

create or replace function public.josdor_is_farm_member(target_farm_id uuid)
returns boolean language sql stable security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.josdor_farm_members m
    where m.farm_id = target_farm_id and m.user_id = auth.uid() and m.active = true
  );
$$;

create or replace function public.josdor_farm_role(target_farm_id uuid)
returns text language sql stable security definer
set search_path = public, auth
as $$
  select m.role from public.josdor_farm_members m
  where m.farm_id = target_farm_id and m.user_id = auth.uid() and m.active = true
  limit 1;
$$;

create table if not exists public.josdor_branches (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  name text not null,
  code text,
  address text,
  county text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique (farm_id, code)
);

create table if not exists public.josdor_animals (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  branch_id uuid references public.josdor_branches(id) on delete set null,
  tag_number text not null,
  animal_name text,
  species text not null default 'cattle',
  breed text,
  sex text check (sex in ('female','male','unknown')),
  date_of_birth date,
  acquisition_date date,
  acquisition_type text check (acquisition_type in ('born_on_farm','purchased','transferred','other')),
  acquisition_source text,
  purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
  dam_id uuid references public.josdor_animals(id) on delete set null,
  sire_id uuid references public.josdor_animals(id) on delete set null,
  status text not null default 'active' check (status in ('active','sold','deceased','transferred','culled','missing')),
  notes text,
  photo_path text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (farm_id, tag_number)
);

create table if not exists public.josdor_milk_records (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  branch_id uuid references public.josdor_branches(id) on delete set null,
  animal_id uuid not null references public.josdor_animals(id) on delete restrict,
  production_date date not null default current_date,
  session text not null check (session in ('morning','midday','evening')),
  quantity_litres numeric(10,2) not null check (quantity_litres >= 0),
  sold_litres numeric(10,2) not null default 0 check (sold_litres >= 0),
  consumed_litres numeric(10,2) not null default 0 check (consumed_litres >= 0),
  calf_litres numeric(10,2) not null default 0 check (calf_litres >= 0),
  rejected_litres numeric(10,2) not null default 0 check (rejected_litres >= 0),
  recorded_by uuid references auth.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  unique (animal_id, production_date, session)
);

create table if not exists public.josdor_health_records (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  animal_id uuid not null references public.josdor_animals(id) on delete restrict,
  event_type text not null check (event_type in ('illness','diagnosis','treatment','vaccination','deworming','veterinary_visit','mastitis','mortality','other')),
  event_date date not null default current_date,
  symptoms text,
  diagnosis text,
  treatment text,
  medicine text,
  dosage text,
  treatment_cost numeric(14,2) not null default 0 check (treatment_cost >= 0),
  withdrawal_until date,
  veterinarian_name text,
  follow_up_date date,
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.josdor_breeding_events (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  animal_id uuid not null references public.josdor_animals(id) on delete restrict,
  event_type text not null check (event_type in ('heat','insemination','natural_mating','pregnancy_check','calving','abortion','dry_off')),
  event_date date not null default current_date,
  sire_reference text,
  semen_reference text,
  pregnancy_result text check (pregnancy_result in ('positive','negative','inconclusive')),
  expected_calving_date date,
  outcome text,
  calf_animal_id uuid references public.josdor_animals(id) on delete set null,
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.josdor_feed_items (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  name text not null,
  category text,
  unit text not null default 'kg',
  quantity_on_hand numeric(12,2) not null default 0,
  reorder_level numeric(12,2) not null default 0,
  unit_cost numeric(14,2) not null default 0,
  expiry_date date,
  created_at timestamptz not null default now(),
  unique (farm_id, name)
);

create table if not exists public.josdor_customers (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  address text,
  credit_limit numeric(14,2) not null default 0,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.josdor_sales (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  branch_id uuid references public.josdor_branches(id) on delete set null,
  customer_id uuid references public.josdor_customers(id) on delete set null,
  sale_number text not null,
  sale_date timestamptz not null default now(),
  product_type text not null default 'milk',
  quantity numeric(12,2) not null default 0,
  unit text not null default 'litre',
  unit_price numeric(14,2) not null default 0,
  total_amount numeric(14,2) not null default 0,
  amount_paid numeric(14,2) not null default 0,
  status text not null default 'unpaid' check (status in ('unpaid','part_paid','paid','cancelled')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (farm_id, sale_number)
);

create table if not exists public.josdor_payments (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  sale_id uuid references public.josdor_sales(id) on delete set null,
  direction text not null default 'received' check (direction in ('received','paid')),
  method text not null check (method in ('mpesa','cash','bank','other')),
  amount numeric(14,2) not null check (amount > 0),
  transaction_reference text,
  phone_number text,
  paid_at timestamptz not null default now(),
  reconciliation_status text not null default 'pending' check (reconciliation_status in ('pending','matched','unmatched','reversed')),
  raw_reference text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.josdor_expenses (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  branch_id uuid references public.josdor_branches(id) on delete set null,
  category text not null,
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  expense_date date not null default current_date,
  payment_method text,
  reference text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.josdor_reminders (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  animal_id uuid references public.josdor_animals(id) on delete cascade,
  assigned_to uuid references auth.users(id) on delete set null,
  title text not null,
  description text,
  due_at timestamptz not null,
  reminder_type text not null default 'general',
  status text not null default 'pending' check (status in ('pending','completed','dismissed')),
  created_at timestamptz not null default now()
);

create table if not exists public.josdor_audit_events (
  id bigint generated always as identity primary key,
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists josdor_animals_farm_status_idx on public.josdor_animals(farm_id, status);
create index if not exists josdor_milk_farm_date_idx on public.josdor_milk_records(farm_id, production_date desc);
create index if not exists josdor_health_farm_date_idx on public.josdor_health_records(farm_id, event_date desc);
create index if not exists josdor_breeding_farm_date_idx on public.josdor_breeding_events(farm_id, event_date desc);
create index if not exists josdor_sales_farm_date_idx on public.josdor_sales(farm_id, sale_date desc);
create index if not exists josdor_payments_farm_date_idx on public.josdor_payments(farm_id, paid_at desc);
create index if not exists josdor_reminders_due_idx on public.josdor_reminders(farm_id, status, due_at);

alter table public.josdor_farms enable row level security;
alter table public.josdor_farm_members enable row level security;
alter table public.josdor_branches enable row level security;
alter table public.josdor_animals enable row level security;
alter table public.josdor_milk_records enable row level security;
alter table public.josdor_health_records enable row level security;
alter table public.josdor_breeding_events enable row level security;
alter table public.josdor_feed_items enable row level security;
alter table public.josdor_customers enable row level security;
alter table public.josdor_sales enable row level security;
alter table public.josdor_payments enable row level security;
alter table public.josdor_expenses enable row level security;
alter table public.josdor_reminders enable row level security;
alter table public.josdor_audit_events enable row level security;

create policy josdor_farms_select on public.josdor_farms for select using (public.josdor_is_farm_member(id));
create policy josdor_farms_insert on public.josdor_farms for insert with check (owner_id = auth.uid());
create policy josdor_farms_update on public.josdor_farms for update using (public.josdor_farm_role(id) in ('owner','manager')) with check (public.josdor_farm_role(id) in ('owner','manager'));
create policy josdor_farms_delete on public.josdor_farms for delete using (public.josdor_farm_role(id) = 'owner');

create policy josdor_members_select on public.josdor_farm_members for select using (
  user_id = auth.uid() or public.josdor_farm_role(farm_id) in ('owner','manager')
);
create or replace function public.josdor_is_farm_owner(target_farm_id uuid)
returns boolean language sql stable security definer
set search_path = public, auth
as $function$
  select exists (select 1 from public.josdor_farms f where f.id = target_farm_id and f.owner_id = auth.uid());
$function$;

create policy josdor_members_insert on public.josdor_farm_members for insert with check (
  (user_id = auth.uid() and role = 'owner' and public.josdor_is_farm_owner(farm_id))
  or public.josdor_farm_role(farm_id) = 'owner'
);
create policy josdor_members_update on public.josdor_farm_members for update using (public.josdor_farm_role(farm_id) = 'owner') with check (public.josdor_farm_role(farm_id) = 'owner');
create policy josdor_members_delete on public.josdor_farm_members for delete using (public.josdor_farm_role(farm_id) = 'owner');

do $$
declare t text;
begin
  foreach t in array array[
    'josdor_branches','josdor_animals','josdor_milk_records','josdor_health_records',
    'josdor_breeding_events','josdor_feed_items','josdor_customers','josdor_sales',
    'josdor_payments','josdor_expenses','josdor_reminders'
  ] loop
    execute format('create policy %I on public.%I for all using (public.josdor_is_farm_member(farm_id)) with check (public.josdor_is_farm_member(farm_id))', t || '_member_access', t);
  end loop;
end $$;

create policy josdor_audit_select on public.josdor_audit_events for select using (
  public.josdor_farm_role(farm_id) in ('owner','manager')
);
create policy josdor_audit_insert on public.josdor_audit_events for insert with check (
  public.josdor_is_farm_member(farm_id) and (actor_id is null or actor_id = auth.uid())
);

grant select, insert, update, delete on public.josdor_farms to authenticated;
grant select, insert, update, delete on public.josdor_farm_members to authenticated;
grant select, insert, update, delete on public.josdor_branches to authenticated;
grant select, insert, update, delete on public.josdor_animals to authenticated;
grant select, insert, update, delete on public.josdor_milk_records to authenticated;
grant select, insert, update, delete on public.josdor_health_records to authenticated;
grant select, insert, update, delete on public.josdor_breeding_events to authenticated;
grant select, insert, update, delete on public.josdor_feed_items to authenticated;
grant select, insert, update, delete on public.josdor_customers to authenticated;
grant select, insert, update, delete on public.josdor_sales to authenticated;
grant select, insert, update, delete on public.josdor_payments to authenticated;
grant select, insert, update, delete on public.josdor_expenses to authenticated;
grant select, insert, update, delete on public.josdor_reminders to authenticated;
grant select, insert on public.josdor_audit_events to authenticated;
grant execute on function public.josdor_is_farm_member(uuid) to authenticated;
grant execute on function public.josdor_farm_role(uuid) to authenticated;
grant execute on function public.josdor_is_farm_owner(uuid) to authenticated;
