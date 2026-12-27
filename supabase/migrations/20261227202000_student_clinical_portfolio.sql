-- Clinical portfolio: institution-scoped objectives and student clinical records.
create table if not exists public.clinical_rotation_objectives (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 program text not null,
 block text,
 rotation_name text not null,
 objective_code text,
 objective_text text not null,
 nck_form text not null default 'XY_FORMS',
 nck_area text,
 display_order integer not null default 0,
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists clinical_rotation_objectives_scope_idx on public.clinical_rotation_objectives(institution_id,program,block,rotation_name,display_order);
create table if not exists public.student_clinical_portfolio_entries (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 student_id uuid not null references auth.users(id) on delete cascade,
 placement_id uuid references public.clinical_placements(id) on delete set null,
 objective_id uuid references public.clinical_rotation_objectives(id) on delete set null,
 rotation_name text not null,
 entry_date date not null default current_date,
 procedure_name text not null,
 clinical_area text,
 reflection text,
 evidence_url text,
 nck_form text,
 nck_area text,
 status text not null default 'submitted' check (status in ('draft','submitted','verified','returned')),
 supervisor_id uuid,
 supervisor_name text,
 supervisor_comment text,
 verified_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists student_clinical_portfolio_entries_student_idx on public.student_clinical_portfolio_entries(institution_id,student_id,entry_date desc);
create index if not exists student_clinical_portfolio_entries_objective_idx on public.student_clinical_portfolio_entries(objective_id,status);
alter table public.clinical_rotation_objectives enable row level security;
alter table public.student_clinical_portfolio_entries enable row level security;
grant select on public.clinical_rotation_objectives to authenticated;
grant select,insert,update on public.student_clinical_portfolio_entries to authenticated;
drop policy if exists "clinical objectives visible in institution" on public.clinical_rotation_objectives;
create policy "clinical objectives visible in institution" on public.clinical_rotation_objectives for select to authenticated using (
 institution_id = coalesce((select institution_id from public.profiles where id=auth.uid()), (select institution_id from public.students where user_id=auth.uid()))
);
drop policy if exists "clinical entries student read own" on public.student_clinical_portfolio_entries;
create policy "clinical entries student read own" on public.student_clinical_portfolio_entries for select to authenticated using (
 student_id=auth.uid() and institution_id=coalesce((select institution_id from public.profiles where id=auth.uid()),(select institution_id from public.students where user_id=auth.uid()))
);
drop policy if exists "clinical entries student create own" on public.student_clinical_portfolio_entries;
create policy "clinical entries student create own" on public.student_clinical_portfolio_entries for insert to authenticated with check (
 student_id=auth.uid() and institution_id=coalesce((select institution_id from public.profiles where id=auth.uid()),(select institution_id from public.students where user_id=auth.uid())) and status in ('draft','submitted')
);
drop policy if exists "clinical entries student update own drafts" on public.student_clinical_portfolio_entries;
create policy "clinical entries student update own drafts" on public.student_clinical_portfolio_entries for update to authenticated using (
 student_id=auth.uid() and status in ('draft','returned') and institution_id=coalesce((select institution_id from public.profiles where id=auth.uid()),(select institution_id from public.students where user_id=auth.uid()))
) with check (student_id=auth.uid() and status in ('draft','submitted','returned'));
