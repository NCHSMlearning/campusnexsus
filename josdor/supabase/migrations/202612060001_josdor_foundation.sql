-- JOSDOR native app foundation. Applied to the shared CAMPUS NEXUS Supabase project.
-- All JOSDOR records are isolated in josdor_* tables and protected by farm membership RLS.
create table if not exists public.josdor_farms (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name)) between 2 and 120),
 owner_user_id uuid not null references auth.users(id) on delete restrict,
 currency_code text not null default 'KES',
 timezone text not null default 'Africa/Nairobi',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.josdor_farm_members (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'worker' check (role in ('owner','admin','manager','vet','worker','accountant','read_only')),
 display_name text,
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 unique (farm_id,user_id)
);
create table if not exists public.josdor_branches (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 name text not null, location text, is_primary boolean not null default false,
 created_at timestamptz not null default now()
);
create table if not exists public.josdor_animals (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 branch_id uuid references public.josdor_branches(id) on delete set null,
 tag_number text not null, name text, species text not null default 'cattle', breed text,
 sex text check (sex in ('female','male','unknown')),
 date_of_birth date, acquisition_date date,
 acquisition_type text check (acquisition_type in ('born_on_farm','purchased','transferred','other')),
 purchase_price numeric(14,2) check (purchase_price is null or purchase_price >= 0),
 dam_id uuid references public.josdor_animals(id) on delete set null,
 sire_id uuid references public.josdor_animals(id) on delete set null,
 photo_path text,
 status text not null default 'active' check (status in ('active','sold','deceased','transferred','culled')),
 notes text, created_by uuid references auth.users(id) on delete set null default auth.uid(),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique (farm_id,tag_number)
);
create table if not exists public.josdor_milk_records (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 branch_id uuid references public.josdor_branches(id) on delete set null,
 animal_id uuid not null references public.josdor_animals(id) on delete restrict,
 recorded_on date not null default current_date,
 session text not null check (session in ('morning','midday','evening')),
 quantity_litres numeric(10,2) not null check (quantity_litres >= 0),
 sold_litres numeric(10,2) not null default 0 check (sold_litres >= 0),
 retained_litres numeric(10,2) not null default 0 check (retained_litres >= 0),
 rejected_litres numeric(10,2) not null default 0 check (rejected_litres >= 0),
 notes text, recorded_by uuid references auth.users(id) on delete set null default auth.uid(),
 created_at timestamptz not null default now(),
 unique (farm_id,animal_id,recorded_on,session),
 check (sold_litres + retained_litres + rejected_litres <= quantity_litres)
);
create table if not exists public.josdor_tasks (
 id uuid primary key default gen_random_uuid(),
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 branch_id uuid references public.josdor_branches(id) on delete set null,
 title text not null, description text, category text not null default 'general',
 due_at timestamptz,
 status text not null default 'pending' check (status in ('pending','in_progress','completed','cancelled')),
 assigned_to uuid references auth.users(id) on delete set null,
 created_by uuid references auth.users(id) on delete set null default auth.uid(),
 completed_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.josdor_audit_logs (
 id bigint generated always as identity primary key,
 farm_id uuid not null references public.josdor_farms(id) on delete cascade,
 actor_user_id uuid references auth.users(id) on delete set null default auth.uid(),
 action text not null, entity_type text not null, entity_id text,
 details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists josdor_farm_members_user_idx on public.josdor_farm_members(user_id,is_active);
create index if not exists josdor_animals_farm_status_idx on public.josdor_animals(farm_id,status);
create index if not exists josdor_milk_farm_date_idx on public.josdor_milk_records(farm_id,recorded_on desc);
create index if not exists josdor_milk_animal_date_idx on public.josdor_milk_records(animal_id,recorded_on desc);
create index if not exists josdor_tasks_farm_status_due_idx on public.josdor_tasks(farm_id,status,due_at);
create index if not exists josdor_audit_farm_created_idx on public.josdor_audit_logs(farm_id,created_at desc);

create or replace function public.josdor_is_member(p_farm_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp
as $$ select exists(select 1 from public.josdor_farm_members m where m.farm_id=p_farm_id and m.user_id=auth.uid() and m.is_active); $$;
create or replace function public.josdor_has_role(p_farm_id uuid,p_roles text[])
returns boolean language sql stable security definer set search_path=public,pg_temp
as $$ select exists(select 1 from public.josdor_farm_members m where m.farm_id=p_farm_id and m.user_id=auth.uid() and m.is_active and m.role=any(p_roles)); $$;

create or replace function public.josdor_create_farm(p_name text,p_location text default null)
returns uuid language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_farm_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_name is null or length(trim(p_name))<2 then raise exception 'Enter a farm name'; end if;
 insert into public.josdor_farms(name,owner_user_id) values(trim(p_name),auth.uid()) returning id into v_farm_id;
 insert into public.josdor_farm_members(farm_id,user_id,role) values(v_farm_id,auth.uid(),'owner');
 insert into public.josdor_branches(farm_id,name,location,is_primary) values(v_farm_id,'Main Farm',nullif(trim(coalesce(p_location,'')),''),true);
 return v_farm_id;
end;
$$;

alter table public.josdor_farms enable row level security;
alter table public.josdor_farm_members enable row level security;
alter table public.josdor_branches enable row level security;
alter table public.josdor_animals enable row level security;
alter table public.josdor_milk_records enable row level security;
alter table public.josdor_tasks enable row level security;
alter table public.josdor_audit_logs enable row level security;

drop policy if exists josdor_farms_select_member on public.josdor_farms;
create policy josdor_farms_select_member on public.josdor_farms for select to authenticated using(public.josdor_is_member(id));
drop policy if exists josdor_members_select_member on public.josdor_farm_members;
create policy josdor_members_select_member on public.josdor_farm_members for select to authenticated using(public.josdor_is_member(farm_id));
drop policy if exists josdor_branches_member_all on public.josdor_branches;
create policy josdor_branches_member_all on public.josdor_branches for all to authenticated using(public.josdor_is_member(farm_id)) with check(public.josdor_has_role(farm_id,array['owner','admin','manager']));
drop policy if exists josdor_animals_member_select on public.josdor_animals;
create policy josdor_animals_member_select on public.josdor_animals for select to authenticated using(public.josdor_is_member(farm_id));
drop policy if exists josdor_animals_authorized_write on public.josdor_animals;
create policy josdor_animals_authorized_write on public.josdor_animals for all to authenticated using(public.josdor_has_role(farm_id,array['owner','admin','manager'])) with check(public.josdor_has_role(farm_id,array['owner','admin','manager']));
drop policy if exists josdor_milk_member_select on public.josdor_milk_records;
create policy josdor_milk_member_select on public.josdor_milk_records for select to authenticated using(public.josdor_is_member(farm_id));
drop policy if exists josdor_milk_authorized_write on public.josdor_milk_records;
create policy josdor_milk_authorized_write on public.josdor_milk_records for all to authenticated using(public.josdor_has_role(farm_id,array['owner','admin','manager','worker'])) with check(public.josdor_has_role(farm_id,array['owner','admin','manager','worker']));
drop policy if exists josdor_tasks_member_select on public.josdor_tasks;
create policy josdor_tasks_member_select on public.josdor_tasks for select to authenticated using(public.josdor_is_member(farm_id));
drop policy if exists josdor_tasks_authorized_write on public.josdor_tasks;
create policy josdor_tasks_authorized_write on public.josdor_tasks for all to authenticated using(public.josdor_has_role(farm_id,array['owner','admin','manager'])) with check(public.josdor_has_role(farm_id,array['owner','admin','manager']));
drop policy if exists josdor_audit_member_select on public.josdor_audit_logs;
create policy josdor_audit_member_select on public.josdor_audit_logs for select to authenticated using(public.josdor_has_role(farm_id,array['owner','admin','manager']));
drop policy if exists josdor_audit_member_insert on public.josdor_audit_logs;
create policy josdor_audit_member_insert on public.josdor_audit_logs for insert to authenticated with check(public.josdor_is_member(farm_id) and actor_user_id=auth.uid());

revoke all on function public.josdor_is_member(uuid) from public;
revoke all on function public.josdor_has_role(uuid,text[]) from public;
grant execute on function public.josdor_is_member(uuid) to authenticated;
grant execute on function public.josdor_has_role(uuid,text[]) to authenticated;
revoke all on function public.josdor_create_farm(text,text) from public;
grant execute on function public.josdor_create_farm(text,text) to authenticated;
