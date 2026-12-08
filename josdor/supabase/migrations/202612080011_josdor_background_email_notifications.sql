-- JOSDOR server-side email delivery: process queued alerts without an open mobile app.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema public;
create extension if not exists supabase_vault with schema vault;

alter table public.josdor_notifications
  add column if not exists email_attempts integer not null default 0;
alter table public.josdor_notifications
  drop constraint if exists josdor_notifications_email_status_check;
alter table public.josdor_notifications
  add constraint josdor_notifications_email_status_check
  check (email_status in ('pending', 'sent', 'skipped', 'failed'));

create or replace function public.validate_josdor_email_cron_secret(candidate_secret text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select candidate_secret is not null and length(candidate_secret) >= 32
     and exists (select 1 from vault.decrypted_secrets
                 where name = 'josdor_email_cron_secret'
                   and decrypted_secret = candidate_secret);
$$;
revoke all on function public.validate_josdor_email_cron_secret(text) from public, anon, authenticated;
grant execute on function public.validate_josdor_email_cron_secret(text) to service_role;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'josdor_email_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(48), 'hex'), 'josdor_email_cron_secret', 'Private token for JOSDOR scheduled email processing');
  end if;
  if not exists (select 1 from vault.secrets where name = 'josdor_project_url') then
    perform vault.create_secret('https://irahplkvocaakjxuisto.supabase.co', 'josdor_project_url', 'JOSDOR Supabase project URL');
  end if;
  if not exists (select 1 from vault.secrets where name = 'josdor_publishable_key') then
    perform vault.create_secret('sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX', 'josdor_publishable_key', 'Public API key for JOSDOR scheduled email requests');
  end if;
end $$;

select cron.schedule(
  'josdor-email-notifications-every-minute', '* * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'josdor_project_url') || '/functions/v1/josdor-email-notifications',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'josdor_publishable_key'),
        'x-josdor-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'josdor_email_cron_secret')
      ),
      body := jsonb_build_object('source', 'pg_cron', 'requested_at', now()),
      timeout_milliseconds := 20000
    ) as request_id;
  $job$
) as scheduled_job_id;
