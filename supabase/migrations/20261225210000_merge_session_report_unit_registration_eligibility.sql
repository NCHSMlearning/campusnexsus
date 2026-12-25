-- Keep student unit registration aligned with the Institutional Admin controls.
-- The configured percentage remains institution-specific; absent configuration defaults to 20%.
create or replace function public.enforce_unit_registration_finance_clearance()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
  v_required integer := 20;
  v_assessed numeric := 0;
  v_paid numeric := 0;
  v_percent numeric := 0;
  v_setting_found boolean := false;
begin
  if new.status is distinct from 'pending' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'pending' then return new; end if;
  if new.institution_id is null then raise exception 'Institution is required for unit registration' using errcode='P0001'; end if;
  select minimum_payment_percentage, true into v_required, v_setting_found
  from public.institution_finance_clearance_settings where institution_id = new.institution_id;
  if not coalesce(v_setting_found,false) then v_required := 20; end if;
  if v_required <= 0 then return new; end if;
  select greatest(coalesce(nullif(total_fees_due,0),total_due,0),0), greatest(coalesce(total_paid,0),0)
    into v_assessed,v_paid
  from public.finance_student_accounts
  where institution_id = new.institution_id and student_id = new.student_id
  order by updated_at desc nulls last limit 1;
  if not found then raise exception 'Unit registration is blocked: your institution fee account is not available. Contact the finance office.' using errcode='P0001'; end if;
  if coalesce(v_assessed,0) <= 0 then raise exception 'Unit registration is blocked: your assessed fees are not yet configured. Contact the finance office.' using errcode='P0001'; end if;
  v_percent := (coalesce(v_paid,0) / v_assessed) * 100;
  if v_percent + 0.0001 < v_required then
    raise exception 'Unit registration requires at least % percent verified fee payment. Your current payment is % percent.', v_required, round(v_percent,2) using errcode='P0001';
  end if;
  return new;
end;
$function$;

create or replace function public.enforce_session_report_for_unit_registration()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
  v_profile public.consolidated_user_profiles_table%rowtype;
  v_student_type text;
  v_has_approved_report boolean := false;
  v_has_any_report boolean := false;
begin
  if new.status is distinct from 'pending' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'pending' then return new; end if;
  if new.institution_id is null or new.student_id is null then
    raise exception 'Student and institution are required for unit registration' using errcode='P0001';
  end if;
  select * into v_profile from public.consolidated_user_profiles_table p
  where p.user_id = new.student_id and p.institution_id = new.institution_id
    and lower(coalesce(p.role,'')) = 'student' limit 1;
  if not found then raise exception 'Unit registration is blocked: the student profile could not be verified for this institution.' using errcode='P0001'; end if;
  v_student_type := lower(regexp_replace(trim(coalesce(v_profile.student_type,'')), '[ -]+', '_', 'g'));
  select coalesce(bool_or(lower(coalesce(sr.approval_status,'')) = 'approved'),false),
         coalesce(bool_or(true),false)
    into v_has_approved_report, v_has_any_report
  from public.session_reports sr
  where sr.institution_id = new.institution_id
    and sr.student_id in (v_profile.user_id::text, coalesce(v_profile.student_id,''),
      coalesce(v_profile.admission_number,''), coalesce(v_profile.student_uuid::text,''));
  if v_student_type in ('new','new_student','first_time','first_year') and not v_has_any_report then return new; end if;
  if v_has_approved_report then return new; end if;
  if v_has_any_report then raise exception 'Unit registration is locked: your Session Report is awaiting approval or was rejected/reversed.' using errcode='P0001'; end if;
  raise exception 'Unit registration is locked: continuing students must submit a Session Report for the next academic period and wait for approval.' using errcode='P0001';
end;
$function$;

drop trigger if exists enforce_session_report_unit_registration on public.student_unit_registrations;
create trigger enforce_session_report_unit_registration
before insert or update of status on public.student_unit_registrations
for each row execute function public.enforce_session_report_for_unit_registration();

revoke all on function public.enforce_session_report_for_unit_registration() from public, anon, authenticated;
revoke all on function public.enforce_unit_registration_finance_clearance() from public, anon, authenticated;
