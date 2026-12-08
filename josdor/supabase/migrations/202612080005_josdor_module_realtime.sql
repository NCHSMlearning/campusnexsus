-- Publish operational JOSDOR tables so connected app screens refresh from live changes.
do $$
declare t text;
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  foreach t in array array['josdor_health_records','josdor_breeding_events','josdor_feed_records','josdor_expenses','josdor_customers','josdor_sales','josdor_payments','josdor_inventory_items','josdor_inventory_movements','josdor_employees','josdor_assets','josdor_budgets','josdor_branches','josdor_feed_rations','josdor_animal_weights','josdor_tasks'] loop
   if to_regclass('public.'||t) is not null and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
    execute format('alter publication supabase_realtime add table public.%I',t);
   end if;
  end loop;
 end if;
end $$;