-- Enable queued email delivery for JOSDOR farm notifications.
-- Existing notifications are intentionally skipped to avoid sending an old backlog.
alter table public.josdor_notifications
  add column if not exists email_status text not null default 'pending',
  add column if not exists email_sent_at timestamptz,
  add column if not exists email_claimed_at timestamptz,
  add column if not exists email_error text;

update public.josdor_notifications
set email_status = 'skipped'
where email_status = 'pending'
  and email_sent_at is null
  and created_at < now();

alter table public.josdor_notifications
  drop constraint if exists josdor_notifications_email_status_check;
alter table public.josdor_notifications
  add constraint josdor_notifications_email_status_check
  check (email_status in ('pending', 'sent', 'skipped'));

create index if not exists josdor_notifications_email_pending_idx
  on public.josdor_notifications(recipient_user_id, created_at)
  where email_status = 'pending';
