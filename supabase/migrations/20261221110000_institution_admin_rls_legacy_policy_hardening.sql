-- Remove legacy broad/public policies that bypass the intended tenant-scoped
-- authenticated policies. The remaining policies include restrictive tenant,
-- module-entitlement, and active-session checks.
begin;

drop policy if exists "Anyone can view timetables" on public.timetables;
drop policy if exists "Enable read for all users" on public.timetables;
drop policy if exists "Authenticated users can delete timetables" on public.timetables;
drop policy if exists "Authenticated users can insert timetables" on public.timetables;
drop policy if exists "Authenticated users can update timetables" on public.timetables;
drop policy if exists "Enable delete for authenticated" on public.timetables;
drop policy if exists "Enable insert for authenticated" on public.timetables;

-- Programme configuration remains available to authenticated users through
-- tenant_row_allowed + module_entitlement policies; it is not public data.
drop policy if exists "legacy_anon_public_read" on public.program_config;

commit;
