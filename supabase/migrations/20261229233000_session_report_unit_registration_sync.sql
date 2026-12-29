-- Session reporting and unit registration follow one set of rules.
-- Applied after 20261229192745_blank_type_first_period_students.

-- 1. A Head of Department approval does what an administrator approval does
--    (year, period, student record and published fee), for their own students only.
create or replace function private.hod_covers_student(p_institution_id uuid, p_student_ref text)
returns boolean
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'private', 'auth'
as $$
declare h public.institution_department_heads;
begin
  h := private.hod_context();
  return h.institution_id = p_institution_id and exists (
    select 1 from private.hod_students(h) x
    where p_student_ref in (x.user_id::text, x.student_id::text));
exception when insufficient_privilege then
  return false;
end $$;
revoke all on function private.hod_covers_student(uuid, text) from public, anon, authenticated;

do $do$
declare def text; changed text;
begin
  select pg_get_functiondef('public.approve_student_session_report(uuid)'::regprocedure) into def;
  changed := replace(def,
    $q$'super_admin','superadmin')) then raise exception 'Not authorised for this institution'; end if;$q$,
    $q$'super_admin','superadmin')) and not private.hod_covers_student(r.institution_id, r.student_id) then raise exception 'Not authorised for this institution'; end if;$q$);
  if changed = def then raise exception 'approve_student_session_report has changed; review this migration'; end if;
  execute changed;

  select pg_get_functiondef('public.hod_act(text,text,text,jsonb)'::regprocedure) into def;
  changed := regexp_replace(def,
    $re$if p_action='approved' and private\.hod_norm\(q\.session\)<>'' then.*?get diagnostics n=row_count;$re$,
    $new$if p_action='approved' then
      perform public.approve_student_session_report(q.id);
      n:=1;
    else
      update public.session_reports x set approval_status=p_action,approved_at=now(),approved_by=auth.uid()::text,updated_at=now()
        where x.id::text=p_id and x.institution_id=h.institution_id and private.hod_norm(x.approval_status) in ('','pending');
      get diagnostics n=row_count;
    end if;$new$);
  if changed = def then raise exception 'hod_act has changed; review this migration'; end if;
  execute changed;

  -- 2. A new student keeps registration for their first period until a report is approved.
  --    Before, any pending or rejected report locked them out.
  select pg_get_functiondef('public.enforce_session_report_for_unit_registration()'::regprocedure) into def;
  changed := replace(def, 'if not v_has_any_report and (', 'if not v_has_approved_report and (');
  if changed = def then raise exception 'unit registration gate has changed; review this migration'; end if;
  execute changed;
end $do$;

-- 3. A report that could never be approved is refused when it is submitted (web and app).
create or replace function public.validate_session_report_period()
returns trigger
language plpgsql security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  prof record;
  cfg record;
  v_year integer;
  v_period integer;
  v_now_year integer;
  v_now_period integer;
begin
  select * into prof from public.consolidated_user_profiles_table p
  where p.student_id = new.student_id and p.institution_id = new.institution_id
    and lower(coalesce(p.role, '')) = 'student'
  order by p.updated_at desc limit 1;
  if not found then return new; end if;

  select * into cfg from public.program_config pc
  where pc.institution_id = new.institution_id and pc.is_active is distinct from false
  order by (lower(coalesce(pc.program_type, pc.program_level, '')) = lower(coalesce(prof.program_type, ''))) desc,
           pc.updated_at desc nulls last
  limit 1;
  if not found or coalesce(cfg.periods_per_year, 0) < 1 then return new; end if;

  v_year := new.target_year_of_study;
  v_period := nullif(substring(coalesce(new.session, '') from '[0-9]+'), '')::integer;
  v_now_year := nullif(substring(coalesce(prof.year_of_study, '') from '[0-9]+'), '')::integer;
  v_now_period := nullif(substring(coalesce(prof.current_semester, prof.semester, prof.current_term,
    prof.term, prof.current_block, prof.block, '') from '[0-9]+'), '')::integer;
  if v_year is null or v_period is null or v_now_year is null or v_now_period is null then return new; end if;

  if lower(coalesce(new.status, 'continuing')) = 'repeating' then
    if v_year <> v_now_year or v_period <> v_now_period then
      raise exception 'You are in Year % period %. A repeating report must be for that same period.', v_now_year, v_now_period;
    end if;
  elsif (v_year - 1) * cfg.periods_per_year + v_period
        <> (v_now_year - 1) * cfg.periods_per_year + v_now_period + 1 then
    raise exception 'You are in Year % period %. Report for your next period, or choose Repeating.', v_now_year, v_now_period;
  end if;
  return new;
end $$;
revoke all on function public.validate_session_report_period() from public, anon, authenticated;

drop trigger if exists validate_session_report_period on public.session_reports;
create trigger validate_session_report_period before insert on public.session_reports
for each row execute function public.validate_session_report_period();
