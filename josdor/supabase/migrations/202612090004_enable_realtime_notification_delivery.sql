do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'josdor_notifications'
  ) then
    alter publication supabase_realtime add table public.josdor_notifications;
  end if;
end
$$;

drop policy if exists josdor_notifications_recipient_select on public.josdor_notifications;
create policy josdor_notifications_recipient_select
on public.josdor_notifications
for select
to authenticated
using (
  recipient_user_id = (select auth.uid())
  or public.josdor_is_member(farm_id)
);

comment on policy josdor_notifications_recipient_select on public.josdor_notifications
is 'Allows a signed-in recipient to receive their own JOSDOR notifications over Realtime, while preserving farm-member visibility.';