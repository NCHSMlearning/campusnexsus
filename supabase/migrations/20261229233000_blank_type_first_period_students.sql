-- A student with no student type, still in the first period of an intake that
-- started within the last 12 months, registers units like a new student.
create or replace function private.is_current_intake_first_period(p public.consolidated_user_profiles_table)
returns boolean language plpgsql stable
set search_path = pg_catalog, public
as $function$
declare
  v_period text := lower(regexp_replace(coalesce(nullif(trim(p.current_block),''), nullif(trim(p.block),''),
    nullif(trim(p.current_semester),''), nullif(trim(p.semester),''),
    nullif(trim(p.current_term),''), nullif(trim(p.term),''), ''), '[^a-zA-Z0-9]', '', 'g'));
  v_study_year text := substring(coalesce(p.year_of_study,'') from '[0-9]+');
  v_year text := substring(coalesce(p.intake_year::text,'') from '(?<![0-9])20[0-9]{2}(?![0-9])');
  v_month_raw text := lower(trim(coalesce(p.intake_month::text,'')));
  v_month integer;
  v_start date;
begin
  if coalesce(trim(p.student_type),'') <> '' then return false; end if;
  if lower(coalesce(p.status,'')) not in ('approved','active') then return false; end if;
  if v_period not in ('introductory','term1','semester1','y1t1','y1s1','year1term1','year1semester1') then return false; end if;
  if v_study_year is not null and v_study_year::integer <> 1 then return false; end if;
  if v_year is null then return false; end if;

  v_month := case
    when v_month_raw ~ '^(0?[1-9]|1[0-2])$' then v_month_raw::integer
    else coalesce(array_position(array['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'], left(v_month_raw,3)), 1)
  end;
  v_start := make_date(v_year::integer, v_month, 1);
  return v_start <= current_date and v_start > current_date - interval '12 months';
end;
$function$;

revoke all on function private.is_current_intake_first_period(public.consolidated_user_profiles_table) from public, anon, authenticated;

-- The student portal asks this so it applies the same rule as the trigger.
create or replace function public.my_first_period_intake()
returns boolean language sql stable security definer
set search_path = pg_catalog, public, private
as $function$
  select coalesce(bool_or(private.is_current_intake_first_period(p)), false)
  from public.consolidated_user_profiles_table p
  where p.user_id = auth.uid() and lower(coalesce(p.role,'')) = 'student';
$function$;

revoke all on function public.my_first_period_intake() from public, anon;
grant execute on function public.my_first_period_intake() to authenticated;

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
  if not v_has_any_report and (v_student_type in ('new','new_student','first_time','first_year')
      or private.is_current_intake_first_period(v_profile)) then return new; end if;
  if v_has_approved_report then return new; end if;
  if v_has_any_report then raise exception 'Unit registration is locked: your Session Report is awaiting approval or was rejected/reversed.' using errcode='P0001'; end if;
  raise exception 'Unit registration is locked: continuing students must submit a Session Report for the next academic period and wait for approval.' using errcode='P0001';
end;
$function$;

