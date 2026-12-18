-- Allow an active institution administrator to manage only resources belonging
-- to their own institution, and only when Learning Management is entitled.
-- Existing Super Admin / lecturer policies remain in place.
do $$
begin
  if to_regclass('public.resources') is null then
    raise notice 'public.resources does not exist; skipping institution resource policy.';
    return;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='resources' and column_name='institution_id'
  ) then
    raise exception 'public.resources must have institution_id before tenant-scoped management can be enabled.';
  end if;

  execute 'alter table public.resources enable row level security';
  execute 'drop policy if exists institution_admin_resources_manage on public.resources';
  execute $policy$
    create policy institution_admin_resources_manage
    on public.resources
    for all
    to authenticated
    using (
      private.has_active_institution_admin_access(institution_id)
      and private.module_entitlement_allows(institution_id, 'learning_management')
    )
    with check (
      private.has_active_institution_admin_access(institution_id)
      and private.module_entitlement_allows(institution_id, 'learning_management')
    )
  $policy$;
end $$;

create index if not exists resources_institution_created_at_idx
  on public.resources (institution_id, created_at desc);
