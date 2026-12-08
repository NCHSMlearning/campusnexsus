do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='josdor_notifications') then alter publication supabase_realtime add table public.josdor_notifications; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='josdor_reproduction_forecasts') then alter publication supabase_realtime add table public.josdor_reproduction_forecasts; end if;
 end if;
end $$;