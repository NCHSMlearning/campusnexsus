-- Retire automatic JOSDOR email delivery. In-app notifications remain enabled.
do $$
declare j record;
begin
  for j in select jobid from cron.job where jobname='josdor-email-notifications-every-minute'
  loop
    perform cron.unschedule(j.jobid);
  end loop;
end $$;

-- Do not leave a backlog that could be emailed if the scheduler is ever re-enabled.
update public.josdor_notifications
set email_status='skipped',
    email_claimed_at=null,
    email_error='Automatic email notifications have been retired; view this alert in the JOSDOR app.'
where email_status='pending';

comment on column public.josdor_notifications.email_status is
'Legacy email-delivery status. Automatic JOSDOR email notifications are retired; use in-app notifications.';
