-- JOSDOR expansion modules. All records are isolated by farm_id and existing JOSDOR membership helpers.
create table if not exists public.josdor_health_records (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 animal_id uuid not null references public.josdor_animals(id) on delete restrict,
 event_type text not null check (event_type in ('illness','diagnosis','treatment','vaccination','deworming','veterinary_visit','mastitis','mortality','other')),
 event_date date not null default current_date,
 symptoms text, diagnosis text, treatment text, medicine text, dosage text,
 treatment_cost numeric(14,2) not null default 0 check (treatment_cost >= 0),
 withdrawal_until date, veterinarian_name text, veterinarian_phone text, follow_up_date date, notes text,
 recorded_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create table if not exists public.josdor_breeding_events (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 animal_id uuid not null references public.josdor_animals(id) on delete restrict,
 event_type text not null check (event_type in ('heat','insemination','natural_mating','pregnancy_check','calving','abortion','dry_off')),
 event_date date not null default current_date, sire_reference text, semen_reference text,
 pregnancy_result text check (pregnancy_result in ('positive','negative','inconclusive')),
 expected_calving_date date, outcome text, calf_animal_id uuid references public.josdor_animals(id) on delete set null,
 notes text, recorded_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.josdor_feed_records (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 branch_id uuid references public.josdor_branches(id) on delete set null,
 animal_id uuid references public.josdor_animals(id) on delete set null,
 feed_name text not null, quantity numeric(12,2) not null check (quantity >= 0), unit text not null default 'kg',
 cost numeric(14,2) not null default 0 check (cost >= 0), recorded_on date not null default current_date,
 wastage_quantity numeric(12,2) not null default 0 check (wastage_quantity >= 0), notes text,
 recorded_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.josdor_inventory_items (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 name text not null, category text not null, unit text not null default 'unit',
 quantity_on_hand numeric(14,2) not null default 0, reorder_level numeric(14,2) not null default 0,
 unit_cost numeric(14,2) not null default 0, supplier_name text, expiry_date date, notes text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(farm_id,name)
);
create table if not exists public.josdor_inventory_movements (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 item_id uuid not null references public.josdor_inventory_items(id) on delete restrict,
 movement_type text not null check (movement_type in ('purchase','issue','wastage','adjustment','return')),
 quantity numeric(14,2) not null check (quantity > 0), unit_cost numeric(14,2) not null default 0,
 reference text, movement_date timestamptz not null default now(), notes text,
 recorded_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.josdor_customers (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 name text not null, phone text, email text, address text,
 customer_price_per_unit numeric(14,2), credit_limit numeric(14,2) not null default 0,
 notes text, created_at timestamptz not null default now()
);
create table if not exists public.josdor_sales (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 branch_id uuid references public.josdor_branches(id) on delete set null,
 customer_id uuid references public.josdor_customers(id) on delete set null,
 sale_number text not null, sale_date timestamptz not null default now(),
 product_type text not null default 'milk', quantity numeric(14,2) not null default 0,
 unit text not null default 'litre', unit_price numeric(14,2) not null default 0,
 total_amount numeric(14,2) not null default 0, amount_paid numeric(14,2) not null default 0,
 status text not null default 'unpaid' check (status in ('unpaid','part_paid','paid','cancelled')),
 notes text, created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), unique(farm_id,sale_number)
);
create table if not exists public.josdor_payments (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 sale_id uuid references public.josdor_sales(id) on delete set null,
 direction text not null default 'received' check (direction in ('received','paid')),
 method text not null check (method in ('mpesa','cash','bank','other')),
 amount numeric(14,2) not null check (amount > 0), transaction_reference text, phone_number text,
 paid_at timestamptz not null default now(),
 reconciliation_status text not null default 'pending' check (reconciliation_status in ('pending','matched','unmatched','reversed')),
 recorded_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.josdor_expenses (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 branch_id uuid references public.josdor_branches(id) on delete set null,
 category text not null, description text not null,
 amount numeric(14,2) not null check (amount > 0), expense_date date not null default current_date,
 payment_method text, reference text, recorded_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create table if not exists public.josdor_employees (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 auth_user_id uuid references auth.users(id) on delete set null,
 full_name text not null, phone text, email text, job_title text,
 employment_status text not null default 'active' check (employment_status in ('active','on_leave','inactive')),
 start_date date, salary numeric(14,2) not null default 0, notes text, created_at timestamptz not null default now()
);
create table if not exists public.josdor_budgets (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 name text not null, category text not null, period_start date not null, period_end date not null,
 budget_amount numeric(14,2) not null check (budget_amount >= 0),
 savings_target numeric(14,2) not null default 0, notes text, created_at timestamptz not null default now(),
 check(period_end >= period_start)
);
create table if not exists public.josdor_assets (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 branch_id uuid references public.josdor_branches(id) on delete set null,
 asset_name text not null, category text, acquisition_date date, purchase_price numeric(14,2) not null default 0,
 condition text, serial_number text, last_service_date date, next_service_date date,
 maintenance_cost numeric(14,2) not null default 0, notes text, created_at timestamptz not null default now()
);
create table if not exists public.josdor_documents (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 animal_id uuid references public.josdor_animals(id) on delete cascade,
 related_entity_type text, related_entity_id uuid, document_type text not null,
 file_name text not null, storage_path text not null, mime_type text, file_size_bytes bigint,
 uploaded_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.josdor_notifications (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 recipient_user_id uuid references auth.users(id) on delete cascade,
 title text not null, message text not null, category text not null default 'general',
 related_entity_type text, related_entity_id uuid, scheduled_for timestamptz,
 read_at timestamptz, created_at timestamptz not null default now()
);

create index if not exists josdor_health_animal_date_idx on public.josdor_health_records(farm_id,animal_id,event_date desc);
create index if not exists josdor_breeding_animal_date_idx on public.josdor_breeding_events(farm_id,animal_id,event_date desc);
create index if not exists josdor_feed_records_date_idx on public.josdor_feed_records(farm_id,recorded_on desc);
create index if not exists josdor_inventory_movements_item_idx on public.josdor_inventory_movements(farm_id,item_id,movement_date desc);
create index if not exists josdor_sales_date_idx on public.josdor_sales(farm_id,sale_date desc);
create index if not exists josdor_payments_date_idx on public.josdor_payments(farm_id,paid_at desc);
create index if not exists josdor_expenses_date_idx on public.josdor_expenses(farm_id,expense_date desc);
create index if not exists josdor_notifications_recipient_idx on public.josdor_notifications(farm_id,recipient_user_id,read_at);

do $policies$
declare t text; write_roles text[];
begin
 foreach t in array array['josdor_health_records','josdor_breeding_events','josdor_feed_records','josdor_inventory_items','josdor_inventory_movements','josdor_customers','josdor_sales','josdor_payments','josdor_expenses','josdor_employees','josdor_budgets','josdor_assets','josdor_documents','josdor_notifications'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy %I on public.%I for select using (public.josdor_is_member(farm_id))',t||'_member_select',t);
  write_roles := case
   when t='josdor_health_records' then array['owner','admin','manager','vet']
   when t='josdor_breeding_events' then array['owner','admin','manager','vet','worker']
   when t in ('josdor_feed_records','josdor_inventory_items','josdor_inventory_movements') then array['owner','admin','manager','worker']
   when t in ('josdor_customers','josdor_sales','josdor_payments','josdor_expenses','josdor_budgets') then array['owner','admin','manager','accountant']
   when t='josdor_notifications' then array['owner','admin','manager','vet','worker','accountant']
   when t='josdor_documents' then array['owner','admin','manager','vet','worker','accountant']
   else array['owner','admin','manager']
  end;
  execute format('create policy %I on public.%I for insert with check (public.josdor_has_role(farm_id,%L::text[]))',t||'_authorized_insert',t,write_roles);
  execute format('create policy %I on public.%I for update using (public.josdor_has_role(farm_id,%L::text[])) with check (public.josdor_has_role(farm_id,%L::text[]))',t||'_authorized_update',t,write_roles,write_roles);
  execute format('create policy %I on public.%I for delete using (public.josdor_has_role(farm_id,%L::text[]))',t||'_authorized_delete',t,write_roles);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
 end loop;
end
$policies$;
