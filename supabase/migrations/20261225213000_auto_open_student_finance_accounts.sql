-- Automatically open a student finance account from the institution's published fee schedule.
create unique index if not exists finance_student_accounts_student_id_uidx
  on public.finance_student_accounts (student_id);

create or replace function public.ensure_student_finance_account_from_fee_structure()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student_id uuid;
  v_program text;
  v_intake_year text;
  v_period text;
  v_year_number integer;
  v_period_number integer;
  v_fee numeric(12,2);
  v_program_name text;
begin
  if lower(coalesce(new.status, '')) not in ('approved','active','enrolled') then
    return new;
  end if;

  v_student_id := coalesce(new.user_id, new.id);
  if v_student_id is null or new.institution_id is null then return new; end if;
  if exists (select 1 from public.finance_student_accounts a where a.student_id = v_student_id) then
    return new;
  end if;

  v_program := upper(trim(coalesce(new.course, '')));
  v_intake_year := nullif(trim(coalesce(new.intake_year, '')), '');
  v_period := trim(coalesce(new.current_block, new.block, ''));
  if v_program = '' or v_intake_year is null or v_period = '' then return new; end if;

  v_year_number := nullif((regexp_match(v_period, 'Year\s*([0-9]+)', 'i'))[1], '')::integer;
  v_period_number := nullif((regexp_match(v_period, '(?:Semester|Term)\s*([0-9]+)', 'i'))[1], '')::integer;
  if v_year_number is null then
    v_year_number := nullif((regexp_match(coalesce(new.current_year, ''), '([0-9]+)', 'i'))[1], '')::integer;
  end if;

  select fs.amount::numeric(12,2), fs.program
    into v_fee, v_program_name
  from public.finance_fee_structure fs
  where fs.institution_id = new.institution_id
    and fs.is_active = true
    and lower(coalesce(fs.approval_status, 'published')) = 'published'
    and fs.intake_year::text = v_intake_year
    and (
      upper(coalesce(fs.program_code, '')) = v_program
      or upper(coalesce(fs.program_level, '')) = v_program
      or upper(coalesce(fs.program, '')) = v_program
    )
    and (
      (v_year_number is not null and v_period_number is not null
        and fs.year_number = v_year_number and fs.period_number = v_period_number)
      or lower(coalesce(fs.block_term, '')) = lower(v_period)
    )
  order by fs.version_number desc nulls last, fs.updated_at desc nulls last, fs.created_at desc
  limit 1;

  if v_fee is null or v_fee <= 0 then return new; end if;

  insert into public.finance_student_accounts (
    student_id, student_name, student_email, program, intake_year,
    current_block, total_fees_due, total_due, total_paid, balance,
    outstanding, payment_status, display_id, program_type, program_level,
    current_period, current_period_index, institution_id, intake, created_at, updated_at
  ) values (
    v_student_id, new.full_name, new.email, v_program, v_intake_year,
    v_period, v_fee, v_fee, 0, v_fee, v_fee, 'outstanding',
    new.admission_number, v_program, 'diploma', v_period,
    greatest(0, (coalesce(v_year_number, 1) - 1) * 2 + coalesce(v_period_number, 1) - 1),
    new.institution_id, new.intake_month, now(), now()
  )
  on conflict (student_id) do nothing;

  return new;
end;
$$;

drop trigger if exists trg_auto_open_student_finance_account on public.students;
create trigger trg_auto_open_student_finance_account
after insert or update of status, user_id, course, intake_year, current_block, block, current_year, institution_id
on public.students
for each row execute function public.ensure_student_finance_account_from_fee_structure();

update public.students s
set status = s.status
where lower(coalesce(s.status, '')) in ('approved','active','enrolled')
  and s.user_id is not null
  and s.institution_id is not null
  and not exists (
    select 1 from public.finance_student_accounts a
    where a.student_id = s.user_id
  );
