set local lock_timeout = '5s';

-- A student could open another programme's examination by going to it directly.
-- Mirrors the rule the student dashboard already applies. Only new attempts a student starts for themselves.
create or replace function private.enforce_exam_programme()
returns trigger language plpgsql security definer set search_path to 'pg_catalog','public' as $f$
declare v_exam text; v_prog text; v_kind text;
begin
  if auth.uid() is null or auth.uid() is distinct from new.student_id then return new; end if;
  select lower(trim(coalesce(nullif(trim(e.target_program),''), e.program_type, ''))) into v_exam
    from public.exams e where e.id = new.exam_id;
  if coalesce(v_exam,'') in ('','general','all') then return new; end if;
  select lower(trim(coalesce(nullif(trim(p.program),''), p.program_type, ''))),
         coalesce(nullif(trim(p.program_type),''), p.program, '')
    into v_prog, v_kind
    from public.consolidated_user_profiles_table p where p.user_id = new.student_id limit 1;
  if v_exam = v_prog then return new; end if;
  if v_exam = 'tvet' and v_prog <> 'krchn' and v_kind ~* 'TVET|DIPLOMA|CERTIFICATE|ARTISAN' then return new; end if;
  raise exception 'This examination is for the % programme, not yours.', upper(v_exam) using errcode = '42501';
end $f$;

drop trigger if exists trg_exam_attempts_programme on public.exam_attempts;
create trigger trg_exam_attempts_programme before insert on public.exam_attempts
  for each row execute function private.enforce_exam_programme();
