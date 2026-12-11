-- Add an independent, institution-controlled exam-card payment rule.
alter table public.institution_finance_clearance_settings
  add column if not exists exam_card_payment_required boolean not null default true,
  add column if not exists exam_card_minimum_payment_percentage integer not null default 100;

alter table public.institution_finance_clearance_settings
  drop constraint if exists institution_finance_clearance_settings_exam_card_minimum_payment_percentage_check;

alter table public.institution_finance_clearance_settings
  add constraint institution_finance_clearance_settings_exam_card_minimum_payment_percentage_check
  check (exam_card_minimum_payment_percentage between 20 and 100);
