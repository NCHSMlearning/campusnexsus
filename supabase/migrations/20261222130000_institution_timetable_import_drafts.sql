-- Tenant-isolated timetable import drafts.
begin;
create table if not exists public.institution_timetable_imports (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 title text not null, source_filename text,
 status text not null default 'draft' check (status in ('draft','published','unpublished','archived')),
 entries jsonb not null default '[]'::jsonb check (jsonb_typeof(entries) = 'array'),
 published_session_ids uuid[] not null default '{}',
 created_by uuid not null default auth.uid(), published_by uuid, published_at timestamptz,
 unpublished_by uuid, unpublished_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists institution_timetable_imports_tenant_status_idx on public.institution_timetable_imports(institution_id,status,updated_at desc);
alter table public.institution_timetable_imports enable row level security;
revoke all on table public.institution_timetable_imports from anon, public;
grant select,insert,update,delete on table public.institution_timetable_imports to authenticated;
drop policy if exists institution_timetable_imports_admin_manage on public.institution_timetable_imports;
create policy institution_timetable_imports_admin_manage on public.institution_timetable_imports for all to authenticated
using (private.has_active_institution_admin_access(institution_id) and private.module_entitlement_allows(institution_id,'timetable') and private.is_current_auth_session_valid())
with check (private.has_active_institution_admin_access(institution_id) and private.module_entitlement_allows(institution_id,'timetable') and private.is_current_auth_session_valid());
commit;