-- Match the live rule: 70% is an accepted minimum for unit registration.
alter table public.institution_finance_clearance_settings
  drop constraint if exists institution_finance_clearance__minimum_payment_percentage_check;
alter table public.institution_finance_clearance_settings
  add constraint institution_finance_clearance__minimum_payment_percentage_check
  check (minimum_payment_percentage in (20,30,40,45,50,55,70));
