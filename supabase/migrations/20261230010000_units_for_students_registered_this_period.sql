-- A student who signed up during the current academic period registers units for
-- the period on their record; from the next period they report first.
create or replace function private.registered_in_current_period(p public.consolidated_user_profiles_table)
returns boolean language plpgsql stable
set search_path = pg_catalog, public
as $function$
declare
  v_months jsonb;
  v_start date;
begin
  if lower(coalesce(p.status,'')) not in ('approved','active') or p.created_at is null then return false; end if;
  select c.period_start_months into v_months from public.program_config c
  where c.institution_id = p.institution_id and c.is_active is distinct from false
    and jsonb_typeof(c.period_start_months) = 'array' and jsonb_array_length(c.period_start_months) > 0
  order by c.updated_at desc nulls last limit 1;
  -- Without a configured calendar, assume terms starting January, May and September.
  v_months := coalesce(v_months, '[1,5,9]'::jsonb);
  select max(d) into v_start
  from (select make_date(y, m.value::integer, 1) as d
        from jsonb_array_elements_text(v_months) m,
             (values (extract(year from current_date)::integer - 1), (extract(year from current_date)::integer)) years(y)) starts
  where d <= current_date;
  return p.created_at::date >= v_start;
end;
$function$;

revoke all on function private.registered_in_current_period(public.consolidated_user_profiles_table) from public, anon, authenticated;

create or replace function public.my_registration_is_this_period()
returns boolean language sql stable security definer
set search_path = pg_catalog, public, private
as $function$
  select coalesce(bool_or(private.registered_in_current_period(p)), false)
  from public.consolidated_user_profiles_table p
  where p.user_id = auth.uid() and lower(coalesce(p.role,'')) = 'student';
$function$;

revoke all on function public.my_registration_is_this_period() from public, anon;
grant execute on function public.my_registration_is_this_period() to authenticated;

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
  if not v_has_approved_report and (v_student_type in ('new','new_student','first_time','first_year')
      or private.is_current_intake_first_period(v_profile)) then return new; end if;
  if v_has_approved_report then return new; end if;
  if not v_has_any_report and private.registered_in_current_period(v_profile) then return new; end if;
  if v_has_any_report then raise exception 'Unit registration is locked: your Session Report is awaiting approval or was rejected/reversed.' using errcode='P0001'; end if;
  raise exception 'Unit registration is locked: continuing students must submit a Session Report for the next academic period and wait for approval.' using errcode='P0001';
end;
$function$;

revoke all on function public.enforce_session_report_for_unit_registration() from public, anon, authenticated;
