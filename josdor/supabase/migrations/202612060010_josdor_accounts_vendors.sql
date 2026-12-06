-- JOSDOR account hierarchy, invitations, milk vendors and collection ledger.
-- Uses the existing Campus Nexus Supabase Auth project; no second auth store.

create table if not exists public.josdor_user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  account_type text not null check (account_type in ('super_admin','employee','employer','user','vendor')),
  full_name text not null,
  phone text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.josdor_account_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text not null,
  phone text,
  account_type text not null check (account_type in ('employee','employer','user','vendor')),
  farm_id uuid references public.josdor_farms(id) on delete cascade,
  farm_role text check (farm_role in ('admin','manager','vet','worker','accountant','read_only')),
  invited_by uuid not null references auth.users(id) on delete restrict,
  auth_invitation_id uuid,
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
create unique index if not exists josdor_pending_invite_email_idx
  on public.josdor_account_invitations (lower(email), coalesce(farm_id,'00000000-0000-0000-0000-000000000000'::uuid), account_type)
  where status='pending';

create table if not exists public.josdor_vendors (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  vendor_number text not null,
  business_name text,
  contact_name text not null,
  phone text not null,
  email text,
  national_id_or_business_no text,
  collection_route text,
  price_per_litre numeric(12,2) not null default 0 check (price_per_litre >= 0),
  status text not null default 'active' check (status in ('active','inactive','suspended')),
  notes text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(farm_id,vendor_number)
);
create unique index if not exists josdor_vendor_user_farm_idx
  on public.josdor_vendors(farm_id,user_id) where user_id is not null;

create table if not exists public.josdor_vendor_collections (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  vendor_id uuid not null references public.josdor_vendors(id) on delete restrict,
  collection_date date not null default current_date,
  collection_time timestamptz not null default now(),
  quantity_litres numeric(12,2) not null check (quantity_litres > 0),
  accepted_litres numeric(12,2) not null check (accepted_litres >= 0 and accepted_litres <= quantity_litres),
  rejected_litres numeric(12,2) generated always as (quantity_litres-accepted_litres) stored,
  price_per_litre numeric(12,2) not null check (price_per_litre >= 0),
  gross_amount numeric(14,2) generated always as (accepted_litres*price_per_litre) stored,
  quality_grade text,
  rejection_reason text,
  milk_test_notes text,
  recorded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists josdor_vendor_collections_farm_date_idx
  on public.josdor_vendor_collections(farm_id,collection_date desc);
create index if not exists josdor_vendor_collections_vendor_date_idx
  on public.josdor_vendor_collections(vendor_id,collection_date desc);

create table if not exists public.josdor_vendor_settlements (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.josdor_farms(id) on delete cascade,
  vendor_id uuid not null references public.josdor_vendors(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  amount numeric(14,2) not null check (amount > 0),
  method text not null check (method in ('mpesa','cash','bank','other')),
  reference text,
  paid_at timestamptz not null default now(),
  recorded_by uuid references auth.users(id) on delete set null default auth.uid(),
  notes text,
  check(period_end >= period_start)
);

create or replace function public.josdor_is_super_admin()
returns boolean language sql stable security definer set search_path=public,auth,pg_temp
as $$ select coalesce((auth.jwt()->'app_metadata'->>'josdor_role')='super_admin',false); $$;

create or replace function public.josdor_can_manage_farm(p_farm_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp
as $$ select public.josdor_is_super_admin() or public.josdor_has_role(p_farm_id,array['owner','admin','manager']); $$;

alter table public.josdor_user_profiles enable row level security;
alter table public.josdor_account_invitations enable row level security;
alter table public.josdor_vendors enable row level security;
alter table public.josdor_vendor_collections enable row level security;
alter table public.josdor_vendor_settlements enable row level security;

drop policy if exists josdor_profile_self_read on public.josdor_user_profiles;
create policy josdor_profile_self_read on public.josdor_user_profiles for select to authenticated
using(user_id=auth.uid() or public.josdor_is_super_admin());
drop policy if exists josdor_profile_superadmin_manage on public.josdor_user_profiles;
create policy josdor_profile_superadmin_manage on public.josdor_user_profiles for all to authenticated
using(public.josdor_is_super_admin()) with check(public.josdor_is_super_admin());

drop policy if exists josdor_invites_manager_read on public.josdor_account_invitations;
create policy josdor_invites_manager_read on public.josdor_account_invitations for select to authenticated
using(public.josdor_is_super_admin() or (farm_id is not null and public.josdor_can_manage_farm(farm_id)));

drop policy if exists josdor_vendors_member_read on public.josdor_vendors;
create policy josdor_vendors_member_read on public.josdor_vendors for select to authenticated
using(public.josdor_is_super_admin() or public.josdor_is_member(farm_id) or user_id=auth.uid());
drop policy if exists josdor_vendors_manager_write on public.josdor_vendors;
create policy josdor_vendors_manager_write on public.josdor_vendors for all to authenticated
using(public.josdor_is_super_admin() or public.josdor_can_manage_farm(farm_id))
with check(public.josdor_is_super_admin() or public.josdor_can_manage_farm(farm_id));

drop policy if exists josdor_vendor_collections_member_read on public.josdor_vendor_collections;
create policy josdor_vendor_collections_member_read on public.josdor_vendor_collections for select to authenticated
using(public.josdor_is_super_admin() or public.josdor_is_member(farm_id) or exists(select 1 from public.josdor_vendors v where v.id=vendor_id and v.user_id=auth.uid()));
drop policy if exists josdor_vendor_collections_authorized_insert on public.josdor_vendor_collections;
create policy josdor_vendor_collections_authorized_insert on public.josdor_vendor_collections for insert to authenticated
with check(public.josdor_is_super_admin() or public.josdor_can_manage_farm(farm_id) or exists(select 1 from public.josdor_vendors v where v.id=vendor_id and v.farm_id=farm_id and v.user_id=auth.uid()));

drop policy if exists josdor_vendor_settlements_manager_read on public.josdor_vendor_settlements;
create policy josdor_vendor_settlements_manager_read on public.josdor_vendor_settlements for select to authenticated
using(public.josdor_is_super_admin() or public.josdor_can_manage_farm(farm_id) or exists(select 1 from public.josdor_vendors v where v.id=vendor_id and v.user_id=auth.uid()));
drop policy if exists josdor_vendor_settlements_manager_write on public.josdor_vendor_settlements;
create policy josdor_vendor_settlements_manager_write on public.josdor_vendor_settlements for all to authenticated
using(public.josdor_is_super_admin() or public.josdor_can_manage_farm(farm_id))
with check(public.josdor_is_super_admin() or public.josdor_can_manage_farm(farm_id));

revoke all on function public.josdor_is_super_admin() from public;
revoke all on function public.josdor_can_manage_farm(uuid) from public;
grant execute on function public.josdor_is_super_admin() to authenticated;
grant execute on function public.josdor_can_manage_farm(uuid) to authenticated;

create or replace function public.josdor_record_vendor_collection(
 p_vendor_id uuid,p_quantity_litres numeric,p_accepted_litres numeric,p_collection_date date default current_date,
 p_price_per_litre numeric default null,p_quality_grade text default null,p_rejection_reason text default null,p_notes text default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_vendor public.josdor_vendors%rowtype; v_id uuid; v_price numeric;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into v_vendor from public.josdor_vendors where id=p_vendor_id and status='active';
 if not found then raise exception 'Active vendor not found'; end if;
 if not (public.josdor_is_super_admin() or public.josdor_can_manage_farm(v_vendor.farm_id) or v_vendor.user_id=auth.uid()) then
   raise exception 'You do not have permission to record this vendor collection';
 end if;
 if p_quantity_litres<=0 or p_accepted_litres<0 or p_accepted_litres>p_quantity_litres then raise exception 'Check collected and accepted litres'; end if;
 v_price:=coalesce(p_price_per_litre,v_vendor.price_per_litre);
 if v_price<0 then raise exception 'Price cannot be negative'; end if;
 insert into public.josdor_vendor_collections(farm_id,vendor_id,collection_date,quantity_litres,accepted_litres,price_per_litre,quality_grade,rejection_reason,milk_test_notes,recorded_by)
 values(v_vendor.farm_id,v_vendor.id,coalesce(p_collection_date,current_date),p_quantity_litres,p_accepted_litres,v_price,p_quality_grade,p_rejection_reason,p_notes,auth.uid())
 returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.josdor_record_vendor_collection(uuid,numeric,numeric,date,numeric,text,text,text) from public;
grant execute on function public.josdor_record_vendor_collection(uuid,numeric,numeric,date,numeric,text,text,text) to authenticated;
