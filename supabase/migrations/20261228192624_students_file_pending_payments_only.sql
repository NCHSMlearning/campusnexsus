-- Students may only file payment requests. Only staff or a verified M-Pesa callback can complete one.
alter policy finance_payments_student_insert on public.finance_payments
with check (
  ((student_id = auth.uid()) or exists (
    select 1 from public.consolidated_user_profiles_table p
    where p.id = finance_payments.student_id and p.user_id = auth.uid()
      and p.institution_id = finance_payments.institution_id))
  and status = 'pending' and amount > 0
  and receipt_number is null and recorded_by is null
  and checkout_request_id is null and merchant_request_id is null
  and coalesce(email_sent, false) = false
  and not (coalesce(metadata, '{}'::jsonb) ?| array['payhero_verified_at','payhero_callback','manual_entry'])
);
-- This rule compares a profile with itself instead of with the payment, so it never did its job, and
-- would open every payment to anyone whose profile happened to match.
drop policy finance_payments_student_update on public.finance_payments;
