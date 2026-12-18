-- Institution-scoped venue directory for timetable allocation.
create table if not exists public.institution_venues (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id) on delete cascade,
 venue_name text not null,
 capacity integer not null default 0 check (capacity >= 0),
 latitude double precision,
 longitude double precision,
 geofence_radius integer not null default 100 check (geofence_radius > 0),
 is_active boolean not null default true,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint institution_venues_name_unique unique (institution_id, venue_name),
 constraint institution_venues_latitude_check check (latitude is null or latitude between -90 and 90),
 constraint institution_venues_longitude_check check (longitude is null or longitude between -180 and 180)
);
create index if not exists institution_venues_tenant_active_idx
 on public.institution_venues (institution_id, is_active, venue_name);
alter table public.institution_venues enable row level security;
revoke all on table public.institution_venues from anon, public;
grant select, insert, update, delete on table public.institution_venues to authenticated;
drop policy if exists institution_venues_tenant_manage on public.institution_venues;
create policy institution_venues_tenant_manage
 on public.institution_venues for all to authenticated
 using (
  private.has_active_institution_admin_access(institution_id)
  and private.module_entitlement_allows(institution_id, 'timetable')
 )
 with check (
  private.has_active_institution_admin_access(institution_id)
  and private.module_entitlement_allows(institution_id, 'timetable')
 );
