-- Each institution sets how its admission numbers look. "Generate" then continues
-- from the last number already issued in that series.
--   {PROG} programme code (NUR for nursing)   {YY}/{YYYY} intake year
--   {TERM} M (January-June) or S (July-December) intake
--   ###    running number, padded to the number of # signs

alter table public.institutions add column if not exists admission_number_format text;

update public.institutions set admission_number_format = 'NASHS/{PROG}/S{YY}/###'
where school_code = '102' and lower(name) like '%nyanchwa%' and admission_number_format is null;

create or replace function public.get_admission_number_format(p_institution_id uuid)
returns text language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private'
as $$
declare v_format text; v_prefix text;
begin
  if not private.is_active_institution_admin(p_institution_id) and not private.is_primary_superadmin() then
    raise exception 'You are not an active administrator of this institution' using errcode = '42501';
  end if;
  select nullif(trim(admission_number_format), ''), upper(nullif(trim(admission_prefix), ''))
    into v_format, v_prefix from public.institutions where id = p_institution_id;
  return coalesce(v_format, v_prefix || '/{PROG}/{TERM}{YY}/###');
end;
$$;
revoke all on function public.get_admission_number_format(uuid) from public, anon;
grant execute on function public.get_admission_number_format(uuid) to authenticated;

create or replace function public.set_admission_number_format(p_institution_id uuid, p_format text)
returns text language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private'
as $$
declare v_format text := upper(regexp_replace(coalesce(p_format, ''), '[[:space:]]+', '', 'g')); v_sample text;
begin
  if not private.is_active_institution_admin(p_institution_id) and not private.is_primary_superadmin() then
    raise exception 'You are not an active administrator of this institution' using errcode = '42501';
  end if;
  if (select count(*) from regexp_matches(v_format, '#+', 'g')) <> 1 then
    raise exception 'Put ### once, where the running number goes';
  end if;
  v_sample := replace(replace(replace(replace(v_format, '{PROG}', 'NUR'), '{YYYY}', '2026'), '{YY}', '26'), '{TERM}', 'S');
  v_sample := regexp_replace(v_sample, '#+', '001');
  if length(v_sample) not between 3 and 40 or v_sample !~ '^[A-Z0-9]+([/.-][A-Z0-9]+){0,6}$' then
    raise exception 'Use letters, numbers, / . - and {PROG}, {YY}, {YYYY}, {TERM}, ###';
  end if;
  update public.institutions set admission_number_format = v_format where id = p_institution_id;
  return v_format;
end;
$$;
revoke all on function public.set_admission_number_format(uuid, text) from public, anon;
grant execute on function public.set_admission_number_format(uuid, text) to authenticated;

create or replace function public.suggest_admission_number(p_user_id uuid)
returns text language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private'
as $$
declare
  v_p record; v_program record; v_format text; v_year text; v_month integer;
  v_code text; v_mark integer; v_width integer; v_head text; v_tail text; v_pattern text; v_serial bigint;
begin
  select institution_id, program, intake_month, intake_year into v_p
  from public.consolidated_user_profiles_table where user_id = p_user_id and role = 'student';
  if v_p.institution_id is null then raise exception 'Application not found'; end if;
  -- Also checks that the caller administers this institution.
  v_format := upper(public.get_admission_number_format(v_p.institution_id));
  if v_format is null then return null; end if;

  select program_code, category into v_program from public.programs
  where institution_id = v_p.institution_id and upper(program_code) = upper(v_p.program) limit 1;
  v_code := case when coalesce(v_program.category, '') ~* '(nurs|krchn)'
                   or upper(coalesce(v_program.program_code, v_p.program)) in ('DCHN', 'KRCHN')
                 then 'NUR'
                 else regexp_replace(upper(coalesce(v_program.program_code, v_p.program, '')), '[^A-Z0-9]', '', 'g') end;
  v_year := coalesce(nullif(v_p.intake_year::text, ''), to_char(current_date, 'YYYY'));
  v_month := case when v_p.intake_month::text ~ '^[0-9]{1,2}$' then v_p.intake_month::integer
                  else extract(month from current_date)::integer end;
  v_format := replace(replace(replace(replace(v_format,
    '{PROG}', v_code), '{YYYY}', v_year), '{YY}', right(v_year, 2)), '{TERM}', case when v_month >= 7 then 'S' else 'M' end);

  v_mark := position('#' in v_format);
  if v_mark = 0 then raise exception 'The admission number structure has no ### for the running number'; end if;
  v_width := length(substring(v_format from '#+'));
  v_head := left(v_format, v_mark - 1);
  v_tail := substr(v_format, v_mark + v_width);
  v_pattern := '^' || regexp_replace(v_head, '([.-])', '\\\1', 'g') || '([0-9]{1,9})'
                   || regexp_replace(v_tail, '([.-])', '\\\1', 'g') || '$';

  perform pg_advisory_xact_lock(hashtextextended(v_p.institution_id::text || ':' || v_format, 0));
  select coalesce(max((regexp_match(upper(trim(x)), v_pattern))[1]::bigint), 0) + 1 into v_serial
  from (
    select admission_number::text as x from public.consolidated_user_profiles_table where institution_id = v_p.institution_id
    union all
    select student_id::text from public.consolidated_user_profiles_table where institution_id = v_p.institution_id and role = 'student'
    union all
    select admission_number::text from public.students where institution_id = v_p.institution_id
  ) q
  where upper(trim(x)) ~ v_pattern;

  return v_head || lpad(v_serial::text, greatest(v_width, length(v_serial::text)), '0') || v_tail;
end;
$$;
revoke all on function public.suggest_admission_number(uuid) from public, anon;
grant execute on function public.suggest_admission_number(uuid) to authenticated;
