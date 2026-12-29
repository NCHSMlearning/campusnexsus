-- Admissions workflow: apply -> review -> admin issues the number -> approve.

-- 1. New applicants no longer receive a number at sign-up.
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
    -- A new applicant has no number until the institution approves the application.
    v_meta := v_meta - 'student_id' - 'admission_number';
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

-- 2. Extracted and verified exam results, one row per applicant.
create table if not exists public.admission_reviews (
  user_id uuid primary key references auth.users(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  extraction_status text not null default 'pending' check (extraction_status in ('pending','done','failed')),
  extraction_error text,
  extracted jsonb,
  extracted_at timestamptz,
  verified jsonb,
  verified_by uuid,
  verified_at timestamptz
);
alter table public.admission_reviews enable row level security;
revoke all on public.admission_reviews from anon;
drop policy if exists admission_reviews_admin on public.admission_reviews;
create policy admission_reviews_admin on public.admission_reviews for all to authenticated
  using (private.has_active_institution_admin_access(institution_id))
  with check (private.has_active_institution_admin_access(institution_id));

-- 3. Files sent with the approval email.
create table if not exists public.institution_admission_pack (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  program_code text,
  title text not null,
  file_path text not null,
  file_name text not null,
  file_size integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists institution_admission_pack_institution_idx on public.institution_admission_pack (institution_id);
alter table public.institution_admission_pack enable row level security;
revoke all on public.institution_admission_pack from anon;
drop policy if exists admission_pack_admin on public.institution_admission_pack;
create policy admission_pack_admin on public.institution_admission_pack for all to authenticated
  using (private.has_active_institution_admin_access(institution_id))
  with check (private.has_active_institution_admin_access(institution_id)
    and file_path like institution_id::text || '/%');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('admission-pack', 'admission-pack', false, 5242880,
  array['application/pdf','image/jpeg','image/png','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;
drop policy if exists admission_pack_admin_files on storage.objects;
create policy admission_pack_admin_files on storage.objects for all to authenticated
  using (bucket_id = 'admission-pack' and case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    then private.has_active_institution_admin_access(((storage.foldername(name))[1])::uuid) else false end)
  with check (bucket_id = 'admission-pack' and case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    then private.has_active_institution_admin_access(((storage.foldername(name))[1])::uuid) else false end);

-- 4. The admin generates, edits and confirms the admission number.
create or replace function public.suggest_admission_number(p_user_id uuid)
returns text language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private'
as $$
declare v_p record; v_program record; v_month integer;
begin
  select institution_id, program, intake_month, intake_year into v_p
  from public.consolidated_user_profiles_table where user_id = p_user_id and role = 'student';
  if v_p.institution_id is null then raise exception 'Application not found'; end if;
  if not private.is_active_institution_admin(v_p.institution_id) and not private.is_primary_superadmin() then
    raise exception 'You are not an active administrator of this institution' using errcode = '42501';
  end if;
  if not exists (select 1 from public.institutions where id = v_p.institution_id and nullif(trim(admission_prefix), '') is not null) then
    return null;
  end if;
  select program_code, category into v_program from public.programs
  where institution_id = v_p.institution_id and upper(program_code) = upper(v_p.program) limit 1;
  v_month := case when v_p.intake_month ~ '^[0-9]{1,2}$' then v_p.intake_month::integer else extract(month from current_date)::integer end;
  return public.generate_institution_admission_number(
    v_p.institution_id,
    case when coalesce(v_program.category, '') ~* '(nurs|krchn)' or upper(coalesce(v_program.program_code, v_p.program)) in ('DCHN', 'KRCHN')
         then 'NUR' else coalesce(v_program.program_code, v_p.program) end,
    case when v_month >= 7 then 'S' else 'M' end || right(coalesce(nullif(v_p.intake_year, ''), to_char(current_date, 'YYYY')), 2));
end;
$$;
revoke all on function public.suggest_admission_number(uuid) from public, anon;
grant execute on function public.suggest_admission_number(uuid) to authenticated;

create or replace function public.approve_admission(p_user_id uuid, p_admission_number text)
returns jsonb language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private'
as $$
declare v_institution uuid; v_number text := upper(regexp_replace(coalesce(p_admission_number, ''), '[[:space:]]+', '', 'g'));
begin
  select institution_id into v_institution
  from public.consolidated_user_profiles_table where user_id = p_user_id and role = 'student' for update;
  if v_institution is null then raise exception 'Application not found'; end if;
  if not private.is_active_institution_admin(v_institution) and not private.is_primary_superadmin() then
    raise exception 'You are not an active administrator of this institution' using errcode = '42501';
  end if;
  if length(v_number) not between 3 and 48 or v_number !~ '^[A-Z0-9]+([/.-][A-Z0-9]+){0,6}$' then
    raise exception 'Enter a valid admission number';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('registration-number:' || v_number, 0));
  if exists (select 1 from public.consolidated_user_profiles_table p where p.user_id <> p_user_id
               and (upper(p.admission_number) = v_number or upper(p.student_id) = v_number))
     or exists (select 1 from public.students s where s.user_id is distinct from p_user_id and upper(s.admission_number) = v_number) then
    raise exception 'Admission number % already belongs to another student', v_number;
  end if;
  update public.consolidated_user_profiles_table set student_id = v_number, admission_number = v_number, updated_at = now()
  where user_id = p_user_id;
  update public.students set admission_number = v_number where user_id = p_user_id and institution_id = v_institution;
  return private.review_institution_registration(p_user_id, 'approve', null)
         || jsonb_build_object('admission_number', v_number);
end;
$$;
revoke all on function public.approve_admission(uuid, text) from public, anon;
grant execute on function public.approve_admission(uuid, text) to authenticated;

-- 5. Other approval screens must not approve a new applicant without a number.
create or replace function private.require_number_before_approval()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog', 'public'
as $$
begin
  if lower(coalesce(new.role, '')) = 'student' and lower(coalesce(new.student_type, '')) = 'new'
     and lower(coalesce(new.status, '')) = 'approved'
     and lower(coalesce(old.status, '')) in ('pending', 'pending_application', 'submitted', 'awaiting_approval')
     and coalesce(nullif(new.admission_number, ''), nullif(new.student_id, '')) is null
     and exists (select 1 from public.institutions i where i.id = new.institution_id and nullif(trim(i.admission_prefix), '') is not null) then
    raise exception 'Generate the admission number under Admissions before approving this applicant';
  end if;
  return new;
end;
$$;
revoke all on function private.require_number_before_approval() from public;
drop trigger if exists require_number_before_approval on public.consolidated_user_profiles_table;
create trigger require_number_before_approval before update of status on public.consolidated_user_profiles_table
  for each row execute function private.require_number_before_approval();
