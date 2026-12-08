-- Enable queued email delivery for JOSDOR farm notifications.
-- Existing rows are marked skipped only when this column is first introduced,
-- preventing later migration replays from suppressing newly-created alerts.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'josdor_notifications'
      and column_name = 'email_status'
  ) then
    alter table public.josdor_notifications
      add column email_status text not null default 'pending';
    update public.josdor_notifications set email_status = 'skipped';
  end if;
end $$;

alter table public.josdor_notifications
  add column if not exists email_sent_at timestamptz,
  add column if not exists email_claimed_at timestamptz,
  add column if not exists email_error text;

alter table public.josdor_notifications
  drop constraint if exists josdor_notifications_email_status_check;
alter table public.josdor_notifications
  add constraint josdor_notifications_email_status_check
  check (email_status in ('pending', 'sent', 'skipped'));

create index if not exists josdor_notifications_email_pending_idx
  on public.josdor_notifications(recipient_user_id, created_at)
  where email_status = 'pending';
