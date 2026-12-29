-- Public admission / registration fixes.
--  * The server assigns new admission numbers when the account is created.
--  * Registration links that are closed or expired are enforced at sign-up.
--  * The public forms read each programme's configured academic periods.
--  * Anonymous email / registration-number lookups are rate limited.

-- 1. Keep serials above 999 intact (lpad truncates longer values).
create or replace function public.generate_institution_admission_number(
  p_institution_id uuid, p_program_code text, p_intake_code text)
returns text
language plpgsql security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  v_prefix text;
  v_program text := regexp_replace(upper(trim(coalesce(p_program_code,''))), '[^A-Z0-9]', '', 'g');
  v_intake text := regexp_replace(upper(trim(coalesce(p_intake_code,''))), '[^A-Z0-9]', '', 'g');
  v_serial integer;
  v_pattern text;
begin
  if p_institution_id is null or v_program='' or v_intake='' then
    raise exception 'Institution, programme and intake are required';
  end if;
  select upper(trim(admission_prefix)) into v_prefix
  from public.institutions where id=p_institution_id and status='active';
  if v_prefix is null or v_prefix='' then raise exception 'Admission prefix is not configured for this institution'; end if;
  if length(v_prefix)>16 or length(v_program)>12 or length(v_intake)>8 then raise exception 'Invalid admission number component'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_institution_id::text||':'||v_program||':'||v_intake,0));
  v_pattern := '^'||v_prefix||'/'||v_program||'/'||v_intake||'/([0-9]{3,})$';

  select coalesce(max((regexp_match(x, v_pattern))[1]::integer),0)+1 into v_serial
  from (
    select admission_number::text as x from public.consolidated_user_profiles_table
      where institution_id=p_institution_id and admission_number ~ v_pattern
    union all
    select admission_number as x from public.students
      where institution_id=p_institution_id and admission_number ~ v_pattern
  ) q;

  return v_prefix||'/'||v_program||'/'||v_intake||'/'||lpad(v_serial::text, greatest(3, length(v_serial::text)), '0');
end;
$$;

-- 2. Normalise sign-up details before the profile trigger reads them.
create or replace function private.prepare_institution_registration()
returns trigger
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private'
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role text := lower(coalesce(v_meta->>'role', ''));
  v_code text := upper(regexp_replace(coalesce(nullif(trim(v_meta->>'school_code'), ''), v_meta->>'institution_code', ''), '[[:space:]-]+', '', 'g'));
  v_institution record;
  v_program record;
  v_dob date;
  v_structure text;
  v_per_year integer;
  v_semester text;
  v_block text;
  v_number text;
  v_month integer;
  v_year text;
begin
  if coalesce(v_meta->>'registration_source', '') <> 'campus_nexus_school_registration'
     or v_role not in ('student', 'lecturer') then
    return new;
  end if;

  select i.id, i.admission_prefix into v_institution
  from public.institutions i
  where upper(regexp_replace(coalesce(i.school_code, ''), '[[:space:]-]+', '', 'g')) = v_code
    and lower(coalesce(i.status, '')) = 'active'
  limit 1;
  if v_institution.id is null then
    raise exception 'No active institution matches the supplied school code';
  end if;

  if not exists (
    select 1 from public.institution_registration_links l
    where l.institution_id = v_institution.id and l.is_active
      and (l.expires_at is null or l.expires_at > now())
      and (l.max_uses is null or l.use_count < l.max_uses)
  ) then
    raise exception 'Registration is currently closed for this institution';
  end if;

  if nullif(trim(v_meta->>'date_of_birth'), '') is not null then
    v_dob := (v_meta->>'date_of_birth')::date;
    if v_dob < date '1920-01-01' or v_dob > current_date - interval '10 years' then
      raise exception 'Date of birth is not valid';
    end if;
  end if;

  if v_role <> 'student' then
    return new;
  end if;

  select p.id, p.program_code, p.program_name, p.category, p.program_type, p.structure_type into v_program
  from public.programs p
  where p.institution_id = v_institution.id
    and upper(p.program_code) = upper(trim(coalesce(v_meta->>'program', '')))
    and lower(coalesce(p.status, '')) = 'active'
  limit 1;
  if v_program.id is null then
    raise exception 'The selected programme is not offered by this institution';
  end if;

  select c.periods_per_year, coalesce(v_program.structure_type, c.period_label)
    into v_per_year, v_structure
  from (select 1) one
  left join public.program_config c
    on c.institution_id = v_institution.id and c.is_active
   and lower(c.program_type) = lower(coalesce(v_program.program_type, ''))
  limit 1;

  if lower(coalesce(v_structure, '')) like '%semester%' then
    v_semester := nullif(trim(v_meta->>'semester'), '');
    if v_semester is not null and (v_semester !~ '^[0-9]{1,2}$' or v_semester::integer not between 1 and coalesce(v_per_year, 3)) then
      v_meta := v_meta - 'semester' - 'current_semester';
    end if;
  else
    v_meta := v_meta - 'semester' - 'current_semester';
    select b.block_name into v_block
    from public.program_blocks b
    where b.institution_id = v_institution.id and b.program_id = v_program.id and b.status = 'active'
      and lower(b.block_name) = lower(trim(coalesce(v_meta->>'current_block', '')))
    limit 1;
    v_block := coalesce(v_block, 'Introductory');
    v_meta := v_meta || jsonb_build_object('block', v_block, 'current_block', v_block);
  end if;

  if lower(coalesce(v_meta->>'student_type', '')) = 'new' then
    -- Never trust a browser-supplied number for a new applicant.
    v_meta := v_meta - 'student_id' - 'admission_number';
    if nullif(trim(v_institution.admission_prefix), '') is not null then
      v_year := coalesce(nullif(v_meta->>'intake_year', ''), to_char(current_date, 'YYYY'));
      v_month := case when v_meta->>'intake_month' ~ '^[0-9]{1,2}$' then (v_meta->>'intake_month')::integer
                      else extract(month from current_date)::integer end;
      v_number := public.generate_institution_admission_number(
        v_institution.id,
        case when coalesce(v_program.category, '') ~* '(nurs|krchn)' or upper(v_program.program_code) in ('DCHN', 'KRCHN')
             then 'NUR' else v_program.program_code end,
        case when v_month >= 7 then 'S' else 'M' end || right(v_year, 2));
      v_meta := v_meta || jsonb_build_object('student_id', v_number);
    end if;
  else
    v_number := nullif(upper(trim(coalesce(v_meta->>'student_id', ''))), '');
    if v_number is null then
      raise exception 'A registration number is required for a continuing student';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('registration-number:' || v_number, 0));
    if public.check_registration_number_exists(v_number) then
      raise exception 'This registration number already exists';
    end if;
    v_meta := v_meta || jsonb_build_object('student_id', v_number);
  end if;

  new.raw_user_meta_data := v_meta;
  return new;
end;
$$;
revoke all on function private.prepare_institution_registration() from public;

drop trigger if exists aa_prepare_institution_registration on auth.users;
create trigger aa_prepare_institution_registration
  before insert on auth.users
  for each row execute function private.prepare_institution_registration();

drop trigger if exists aa_prepare_institution_google_registration on auth.users;
create trigger aa_prepare_institution_google_registration
  before update of raw_user_meta_data on auth.users
  for each row
  when ((new.raw_user_meta_data ->> 'registration_source') = 'campus_nexus_school_registration'
        and (old.raw_user_meta_data ->> 'registration_source') is distinct from (new.raw_user_meta_data ->> 'registration_source'))
  execute function private.prepare_institution_registration();

-- 3. Academic periods as the institution configured them.
create or replace function public.get_public_program_academic_periods(p_institution_id uuid, p_program_code text)
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public'
set row_security to 'off'
as $$
declare
  v_program record;
  v_config record;
  v_type text;
  v_label text;
  v_periods jsonb;
begin
  select p.id, p.program_type, p.structure_type into v_program
  from public.programs p
  join public.institutions i on i.id = p.institution_id
  where p.institution_id = p_institution_id
    and upper(p.program_code) = upper(p_program_code)
    and lower(coalesce(p.status, '')) = 'active'
    and lower(coalesce(i.status, '')) = 'active'
  limit 1;
  if v_program.id is null then return null; end if;

  select c.period_label, c.periods_per_year into v_config
  from public.program_config c
  where c.institution_id = p_institution_id and c.is_active
    and lower(c.program_type) = lower(coalesce(v_program.program_type, ''))
  limit 1;

  v_type := coalesce(v_program.structure_type, v_config.period_label, '');
  v_type := case when v_type ilike '%semester%' then 'Semester'
                 when v_type ilike '%term%' then 'Term'
                 else 'Block' end;
  v_label := coalesce(nullif(trim(v_config.period_label), ''), v_type);

  if v_type = 'Semester' and coalesce(v_config.periods_per_year, 0) > 0 then
    -- Semester numbering restarts every academic year.
    select jsonb_agg(jsonb_build_object('value', n::text, 'label', v_label || ' ' || n) order by n)
      into v_periods
    from generate_series(1, v_config.periods_per_year) n;
  else
    select jsonb_agg(jsonb_build_object(
             'value', case when v_type = 'Semester' then position::text else block_name end,
             'label', block_name) order by position)
      into v_periods
    from (
      select b.block_name, row_number() over (order by b.block_sequence, b.block_name) as position
      from public.program_blocks b
      where b.institution_id = p_institution_id and b.program_id = v_program.id and b.status = 'active'
    ) ordered;
  end if;

  return jsonb_build_object('structure_type', v_type, 'period_label', v_label,
                            'periods', coalesce(v_periods, '[]'::jsonb));
end;
$$;
revoke all on function public.get_public_program_academic_periods(uuid, text) from public;
grant execute on function public.get_public_program_academic_periods(uuid, text) to anon, authenticated;

-- 4. Rate limit anonymous existence checks.
create table if not exists private.public_lookup_hits (
  client text not null,
  hit_at timestamptz not null default now()
);
create index if not exists public_lookup_hits_client_idx on private.public_lookup_hits (client, hit_at);
alter table private.public_lookup_hits enable row level security;

create or replace function private.throttle_public_lookup()
returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'private'
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '');
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_client text;
begin
  if v_role <> 'anon' or v_headers is null then return; end if;
  v_client := coalesce(v_headers->>'cf-connecting-ip', split_part(v_headers->>'x-forwarded-for', ',', 1), 'unknown');
  delete from private.public_lookup_hits where hit_at < now() - interval '10 minutes';
  -- Generous because a whole campus can share one address.
  if (select count(*) from private.public_lookup_hits where client = v_client) >= 120 then
    raise exception 'Too many checks from this network. Please wait a few minutes and try again.';
  end if;
  insert into private.public_lookup_hits (client) values (v_client);
end;
$$;
revoke all on function private.throttle_public_lookup() from public;

create or replace function public.check_registration_email_exists(p_email text)
returns boolean
language plpgsql volatile security definer
set search_path to 'pg_catalog', 'public', 'auth'
as $$
begin
  perform private.throttle_public_lookup();
  return nullif(lower(btrim(coalesce(p_email, ''))), '') is not null
    and (
      exists (select 1 from auth.users u where u.deleted_at is null and lower(btrim(u.email)) = lower(btrim(p_email)))
      or exists (select 1 from public.consolidated_user_profiles_table p where lower(btrim(p.email)) = lower(btrim(p_email)))
      or exists (select 1 from public.consolidated_user_profiles p where lower(btrim(p.email)) = lower(btrim(p_email)))
      or exists (select 1 from public.students s where lower(btrim(s.email)) = lower(btrim(p_email)))
      or exists (select 1 from public.lecturers l where lower(btrim(l.email)) = lower(btrim(p_email)))
      or exists (select 1 from public.applications a where lower(btrim(a.email)) = lower(btrim(p_email)) or lower(btrim(a.user_email)) = lower(btrim(p_email)))
      or exists (select 1 from public.pending_student_uploads ps where lower(btrim(ps.email)) = lower(btrim(p_email)))
      or exists (select 1 from public.staff_records sr where lower(btrim(sr.email)) = lower(btrim(p_email)))
      or exists (select 1 from public.users u where lower(btrim(u.email)) = lower(btrim(p_email)))
    );
end;
$$;

create or replace function public.check_registration_number_exists(p_student_number text)
returns boolean
language plpgsql volatile security definer
set search_path to 'pg_catalog', 'public', 'auth'
as $$
declare
  v_wanted text := upper(regexp_replace(btrim(coalesce(p_student_number, '')), '[[:space:]-]+', '/', 'g'));
begin
  perform private.throttle_public_lookup();
  return v_wanted <> ''
    and (
      exists (select 1 from public.consolidated_user_profiles_table p
              where upper(regexp_replace(btrim(coalesce(p.student_id, '')), '[[:space:]-]+', '/', 'g')) = v_wanted
                 or upper(regexp_replace(btrim(coalesce(p.admission_number, '')), '[[:space:]-]+', '/', 'g')) = v_wanted)
      or exists (select 1 from public.consolidated_user_profiles p
                 where upper(regexp_replace(btrim(coalesce(p.student_id, '')), '[[:space:]-]+', '/', 'g')) = v_wanted)
      or exists (select 1 from public.students s
                 where upper(regexp_replace(btrim(coalesce(s.admission_number, '')), '[[:space:]-]+', '/', 'g')) = v_wanted)
      or exists (select 1 from public.pending_student_uploads ps
                 where upper(regexp_replace(btrim(coalesce(ps.student_id, '')), '[[:space:]-]+', '/', 'g')) = v_wanted)
      or exists (select 1 from auth.users u
                 where u.deleted_at is null
                   and (upper(coalesce(u.raw_user_meta_data->>'student_id', '')) = upper(btrim(p_student_number))
                     or upper(coalesce(u.raw_user_meta_data->>'admission_number', '')) = upper(btrim(p_student_number))))
    );
end;
$$;
