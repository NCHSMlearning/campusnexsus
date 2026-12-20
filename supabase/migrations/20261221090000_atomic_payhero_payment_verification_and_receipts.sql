
-- Keep PayHero receipt delivery state in the active Campus Nexus project.
alter table public.finance_payments
  add column if not exists email_sent_at timestamptz,
  add column if not exists email_error text,
  add column if not exists email_sending_at timestamptz;

-- Atomically credit a verified payment exactly once and return the verified
-- student/institution details required by the receipt email.
create or replace function public.complete_finance_payment_from_payhero(
  p_payment_id uuid,
  p_receipt_number text,
  p_gateway_payload jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.finance_payments%rowtype;
  v_account public.finance_student_accounts%rowtype;
  v_profile public.consolidated_user_profiles_table%rowtype;
  v_institution public.institutions%rowtype;
  v_receipt text;
  v_email text;
  v_name text;
begin
  select * into v_payment from public.finance_payments where id = p_payment_id for update;
  if not found then raise exception 'Payment record not found'; end if;

  if lower(coalesce(v_payment.status, '')) in ('completed','success','successful','paid') then
    select * into v_profile from public.consolidated_user_profiles_table
      where user_id = v_payment.student_id and institution_id = v_payment.institution_id limit 1;
    select * into v_institution from public.institutions where id = v_payment.institution_id;
    return jsonb_build_object(
      'already_completed', true, 'payment', to_jsonb(v_payment),
      'student_email', coalesce(nullif(v_payment.student_email,''), v_profile.email),
      'student_name', coalesce(v_payment.student_name, v_profile.full_name, 'Student'),
      'institution_name', v_institution.name,
      'institution_email', coalesce(v_institution.admin_email, v_institution.contact_email)
    );
  end if;

  if lower(coalesce(v_payment.status, '')) in ('failed','cancelled','canceled','rejected') then
    raise exception 'A failed or cancelled payment cannot be completed';
  end if;
  if v_payment.institution_id is null or v_payment.student_id is null then
    raise exception 'Payment is missing institution or student identity';
  end if;
  if coalesce(v_payment.amount, 0) <= 0 then raise exception 'Payment amount is invalid'; end if;

  select * into v_account from public.finance_student_accounts
    where institution_id = v_payment.institution_id and student_id = v_payment.student_id
    order by created_at desc nulls last limit 1 for update;
  if not found then raise exception 'Student finance account not found for this institution'; end if;

  v_receipt := coalesce(
    nullif(trim(p_receipt_number), ''), nullif(trim(v_payment.receipt_number), ''),
    'CN-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(v_payment.id::text, '-', ''), 1, 8))
  );

  update public.finance_student_accounts
  set total_paid = coalesce(total_paid, 0) + v_payment.amount,
      balance = greatest(coalesce(balance, outstanding,
        greatest(coalesce(total_fees_due, total_due, 0) - coalesce(total_paid, 0), 0)) - v_payment.amount, 0),
      outstanding = greatest(coalesce(balance, outstanding,
        greatest(coalesce(total_fees_due, total_due, 0) - coalesce(total_paid, 0), 0)) - v_payment.amount, 0),
      payment_status = case
        when greatest(coalesce(balance, outstanding,
          greatest(coalesce(total_fees_due, total_due, 0) - coalesce(total_paid, 0), 0)) - v_payment.amount, 0) <= 0 then 'paid'
        else 'partial' end,
      last_payment_date = current_date, updated_at = now()
  where id = v_account.id;

  update public.finance_payments
  set status = 'completed', receipt_number = v_receipt, email_sent = false,
      email_error = null, updated_at = now(),
      metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
        'payhero_verified_at', now(), 'payhero_callback', coalesce(p_gateway_payload, '{}'::jsonb))
  where id = v_payment.id returning * into v_payment;

  select * into v_profile from public.consolidated_user_profiles_table
    where user_id = v_payment.student_id and institution_id = v_payment.institution_id limit 1;
  select * into v_institution from public.institutions where id = v_payment.institution_id;
  v_email := coalesce(nullif(trim(v_payment.student_email), ''), nullif(trim(v_profile.email), ''));
  v_name := coalesce(nullif(v_payment.student_name, ''), nullif(v_profile.full_name, ''), 'Student');

  return jsonb_build_object(
    'already_completed', false, 'payment', to_jsonb(v_payment),
    'student_email', v_email, 'student_name', v_name,
    'institution_name', v_institution.name,
    'institution_email', coalesce(v_institution.admin_email, v_institution.contact_email)
  );
end;
$$;

revoke all on function public.complete_finance_payment_from_payhero(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.complete_finance_payment_from_payhero(uuid, text, jsonb) to service_role;
