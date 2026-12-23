-- Complete institution-scoped clinical education workflows.
-- Builds on institution_clinical_placements and existing clinical hour/supervision tables.
begin;

alter table public.institution_clinical_placements
  add column if not exists programme text,
  add column if not exists intake_year text,
  add column if not exists academic_year text,
  add column if not exists academic_period text,
  add column if not exists year_of_study integer,
  add column if not exists rotation_name text,
  add column if not exists supervisor_id uuid,
  add column if not exists facility_id uuid,
  add column if not exists allocated_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists completion_notes text;

alter table public.institution_clinical_placements
  alter column status set default 'allocated';

create table if not exists public.institution_clinical_rotation_schedules (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 placement_id uuid not null references public.institution_clinical_placements(id) on delete cascade,
 rotation_name text not null,
 department text not null,
 facility_name text not null,
 supervisor_id uuid,
 supervisor_name text not null,
 start_date date not null,
 end_date date not null,
 required_hours numeric(8,2) not null default 0 check(required_hours >= 0),
 status text not null default 'scheduled' check(status in ('scheduled','active','completed','cancelled')),
 notes text,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint clinical_rotation_dates_check check(end_date >= start_date)
);

create table if not exists public.institution_clinical_logbooks (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 placement_id uuid not null references public.institution_clinical_placements(id) on delete cascade,
 student_id uuid not null references public.students(id) on delete cascade,
 log_date date not null,
 facility_name text not null,
 department text not null,
 shift_start timestamptz,
 shift_end timestamptz,
 hours numeric(6,2) not null check(hours > 0 and hours <= 24),
 activities text not null,
 cases_observed text,
 reflection text,
 evidence_urls text[] not null default '{}',
 status text not null default 'submitted' check(status in ('draft','submitted','approved','returned')),
 supervisor_id uuid,
 supervisor_name text,
 supervisor_feedback text,
 reviewed_by uuid,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint clinical_logbook_shift_check check(shift_end is null or shift_start is null or shift_end > shift_start)
);

create table if not exists public.institution_clinical_competencies (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 programme text not null,
 competency_code text not null,
 competency_name text not null,
 domain text not null,
 description text,
 required_level text not null default 'competent',
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(institution_id,programme,competency_code)
);

create table if not exists public.institution_clinical_assessments (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 placement_id uuid not null references public.institution_clinical_placements(id) on delete cascade,
 student_id uuid not null references public.students(id) on delete cascade,
 competency_id uuid not null references public.institution_clinical_competencies(id) on delete restrict,
 assessed_by uuid not null,
 assessor_name text not null,
 assessment_date date not null default current_date,
 level_awarded text not null check(level_awarded in ('not_observed','needs_support','developing','competent','proficient')),
 score numeric(5,2) check(score is null or (score >= 0 and score <= 100)),
 comments text,
 action_plan text,
 student_acknowledged_at timestamptz,
 assessor_signed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.institution_clinical_incidents (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 placement_id uuid references public.institution_clinical_placements(id) on delete set null,
 student_id uuid references public.students(id) on delete set null,
 reported_by uuid not null default auth.uid(),
 incident_date timestamptz not null,
 category text not null,
 severity text not null check(severity in ('low','moderate','high','critical')),
 description text not null,
 immediate_action text,
 follow_up_owner text,
 follow_up_due date,
 status text not null default 'open' check(status in ('open','investigating','resolved','closed')),
 resolution text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create index if not exists institution_clinical_rotation_tenant_dates_idx on public.institution_clinical_rotation_schedules(institution_id,start_date,end_date);
create index if not exists institution_clinical_logbook_student_date_idx on public.institution_clinical_logbooks(institution_id,student_id,log_date desc);
create index if not exists institution_clinical_assessment_student_idx on public.institution_clinical_assessments(institution_id,student_id,assessment_date desc);
create index if not exists institution_clinical_incident_tenant_status_idx on public.institution_clinical_incidents(institution_id,status,incident_date desc);
create index if not exists institution_clinical_placements_student_dates_idx on public.institution_clinical_placements(institution_id,student_id,start_date,end_date);

do $$
declare t text;
begin
 foreach t in array array[
  'institution_clinical_rotation_schedules',
  'institution_clinical_logbooks',
  'institution_clinical_competencies',
  'institution_clinical_assessments',
  'institution_clinical_incidents'
 ] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('drop policy if exists clinical_tenant_admin_manage on public.%I',t);
  execute format(
   'create policy clinical_tenant_admin_manage on public.%I for all to authenticated using (private.has_active_institution_admin_access(institution_id) and private.module_entitlement_allows(institution_id,%L)) with check (private.has_active_institution_admin_access(institution_id) and private.module_entitlement_allows(institution_id,%L))',
   t,'clinical_placements','clinical_placements'
  );
 end loop;
end $$;

drop policy if exists clinical_placement_student_read_own on public.institution_clinical_placements;
create policy clinical_placement_student_read_own on public.institution_clinical_placements
 for select to authenticated using (exists(select 1 from public.students s where s.id=student_id and s.user_id=auth.uid() and s.institution_id=institution_clinical_placements.institution_id) and private.tenant_row_allowed(institution_id)
  and private.module_entitlement_allows(institution_id,'clinical_placements'));

-- Students may read their own clinical plan and logbook rows; submissions are
-- tied to the same institution and placement. Supervisors/admins review via
-- tenant-scoped policies in the follow-up role policy migration.
drop policy if exists clinical_logbook_student_read_own on public.institution_clinical_logbooks;
create policy clinical_logbook_student_read_own on public.institution_clinical_logbooks
 for select to authenticated using (exists (select 1 from public.students s where s.id = institution_clinical_logbooks.student_id and s.user_id = auth.uid() and s.institution_id = institution_clinical_logbooks.institution_id) and private.tenant_row_allowed(institution_id) and private.module_entitlement_allows(institution_id,'clinical_placements'));
drop policy if exists clinical_logbook_student_submit_own on public.institution_clinical_logbooks;
create policy clinical_logbook_student_submit_own on public.institution_clinical_logbooks
 for insert to authenticated with check (
  exists(select 1 from public.students s where s.id=student_id and s.user_id=auth.uid() and s.institution_id=institution_clinical_logbooks.institution_id)
  and status in ('draft','submitted')
  and private.tenant_row_allowed(institution_id)
  and exists(select 1 from public.institution_clinical_placements p
    where p.id=placement_id and p.student_id=institution_clinical_logbooks.student_id and p.institution_id=institution_clinical_logbooks.institution_id)
 );

commit;
