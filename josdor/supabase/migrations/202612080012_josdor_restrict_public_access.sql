-- Restrict JOSDOR farm policies and RPC functions to signed-in users.
-- Every JOSDOR table policy uses auth.uid()/farm membership; public access is not required.
do $$
declare rec record;
begin
  for rec in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename like 'josdor_%'
      and roles @> array['public']::name[]
  loop
    execute format('alter policy %I on %I.%I to authenticated', rec.policyname, rec.schemaname, rec.tablename);
  end loop;

  for rec in
    select f.oid::regprocedure as signature
    from pg_proc f
    join pg_namespace n on n.oid = f.pronamespace
    where n.nspname = 'public'
      and f.proname like 'josdor_%'
  loop
    execute format('revoke execute on function %s from public, anon', rec.signature);
    execute format('grant execute on function %s to authenticated', rec.signature);
  end loop;
end $$;
