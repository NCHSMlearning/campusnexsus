-- Normalize receipt-email delivery state so callback retries can safely claim it.
update public.finance_payments set email_sent = false where email_sent is null;
alter table public.finance_payments alter column email_sent set default false;
