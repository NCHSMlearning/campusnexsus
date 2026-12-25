-- Head of Department (HOD): an appointment added to a lecturer. The lecturer's role does not change.
-- Every HOD action goes through the functions below, which check the appointment and the department.
-- No existing table policy is changed.
begin;

create table if not exists public.institution_department_heads (
  institution_id uuid not null,
  user_id uuid not null,
  department text not null,
  programmes text[] not null,              -- programme codes and names, lower case
  is_active boolean not null default true,
  appointed_by uuid,
  updated_at timestamptz not null default now(),
  primary key (institution_id, user_id)
);

create table if not exists public.institution_hod_actions (
  id bigint generated always as identity primary key,
  institution_id uuid not null,
  user_id uuid not null,
  area text not null,
  action text not null,
  record_id text,
  created_at timestamptz not null default now()
);

-- No direct access: only the functions in this file read or write these two tables.
alter table public.institution_department_heads enable row level security;
alter table public.institution_hod_actions enable row level security;
revoke all on public.institution_department_heads, public.institution_hod_actions from anon, authenticated;

create schema if not exists private;

create or replace function private.hod_norm(v text) returns text
language sql immutable as $$ select lower(trim(coalesce(v,''))) $$;

-- Institution where the signed-in user is an active Institution Administrator (else null).
create or replace function private.hod_admin_institution() returns uuid
language sql stable security definer set search_path = pg_catalog, public, private, auth as $$
  select (array_agg(x.institution_id))[1]
  from (
    select distinct iu.institution_id
    from public.institution_users iu
    join public.consolidated_user_profiles_table p on p.user_id = iu.user_id
    where iu.user_id = auth.uid()
      and private.hod_norm(iu.status) = 'active'
      and private.hod_norm(iu.role) in ('institution_admin','admin')
      and private.hod_norm(p.status) in ('active','approved')
      and p.login_enabled is not false
      and (p.institution_id is null or p.institution_id = iu.institution_id)
  ) x
  having count(*) = 1
$$;

-- The signed-in user's HOD appointment. Raises if they are not an active HOD.
create or replace function private.hod_context() returns public.institution_department_heads
language plpgsql stable security definer set search_path = pg_catalog, public, private, auth as $$
declare h public.institution_department_heads;
begin
  select d.* into h
  from public.institution_department_heads d
  join public.consolidated_user_profiles_table p
    on p.user_id = d.user_id and p.institution_id = d.institution_id
  where d.user_id = auth.uid() and d.is_active
    and private.hod_norm(p.role) = 'lecturer'
    and private.hod_norm(p.status) in ('active','approved')
    and p.login_enabled is not false
  limit 1;
  if h.user_id is null then
    raise exception 'You are not an active Head of Department.' using errcode = '42501';
  end if;
  return h;
end $$;

create or replace function private.hod_students(h public.institution_department_heads)
returns setof public.consolidated_user_profiles_table
language sql stable security definer set search_path = pg_catalog, public, private, auth as $$
  select p.* from public.consolidated_user_profiles_table p
  where p.institution_id = h.institution_id
    and private.hod_norm(p.role) = 'student'
    and private.hod_norm(p.program) = any (h.programmes)
$$;

---------------------------------------------------------------- who am I
create or replace function public.hod_me() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, private, auth as $$
declare h public.institution_department_heads; adm uuid; inst uuid; me record;
begin
  if auth.uid() is null then return jsonb_build_object('hod', false, 'admin', false); end if;
  adm := private.hod_admin_institution();
  begin h := private.hod_context(); exception when insufficient_privilege then h := null; end;
  inst := coalesce(h.institution_id, adm);
  if inst is null then return jsonb_build_object('hod', false, 'admin', false); end if;
  select p.full_name into me from public.consolidated_user_profiles_table p where p.user_id = auth.uid() limit 1;
  return jsonb_build_object(
    'hod', h.user_id is not null, 'admin', adm is not null,
    'full_name', me.full_name, 'department', h.department, 'programmes', h.programmes,
    'institution', (select jsonb_build_object('name', i.name, 'school_code', i.school_code, 'primary_color', i.primary_color)
                    from public.institutions i where i.id = inst));
end $$;

---------------------------------------------------------------- appointing HODs (Institution Admin)
create or replace function public.hod_admin_data() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, private, auth as $$
declare inst uuid := private.hod_admin_institution();
begin
  if inst is null then raise exception 'Only an Institution Administrator can do this.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'lecturers', coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'full_name', p.full_name, 'department', p.department) order by p.full_name)
        from public.consolidated_user_profiles_table p
        where p.institution_id = inst and private.hod_norm(p.role) = 'lecturer'
          and private.hod_norm(p.status) in ('active','approved')), '[]'),
    'programmes', coalesce((select jsonb_agg(jsonb_build_object('code', g.program_code, 'name', g.program_name) order by g.program_name)
        from public.programs g where g.institution_id = inst), '[]'),
    'heads', coalesce((select jsonb_agg(jsonb_build_object('user_id', d.user_id, 'full_name', p.full_name,
          'department', d.department, 'programmes', d.programmes, 'is_active', d.is_active) order by d.department)
        from public.institution_department_heads d
        left join public.consolidated_user_profiles_table p on p.user_id = d.user_id
        where d.institution_id = inst), '[]'));
end $$;

create or replace function public.hod_admin_save(p_user uuid, p_department text, p_programmes text[], p_active boolean)
returns void
language plpgsql security definer set search_path = pg_catalog, public, private, auth as $$
declare inst uuid := private.hod_admin_institution(); progs text[];
begin
  if inst is null then raise exception 'Only an Institution Administrator can do this.' using errcode = '42501'; end if;
  if not p_active then
    update public.institution_department_heads set is_active = false, updated_at = now()
     where institution_id = inst and user_id = p_user;
    return;
  end if;
  if not exists (select 1 from public.consolidated_user_profiles_table p
                  where p.user_id = p_user and p.institution_id = inst
                    and private.hod_norm(p.role) = 'lecturer'
                    and private.hod_norm(p.status) in ('active','approved')
                    and p.login_enabled is not false
                    and private.hod_norm(p.department) = private.hod_norm(p_department)) then
    raise exception 'Choose an active, enabled lecturer from the selected department in your institution.';
  end if;
  if private.hod_norm(p_department) = '' then raise exception 'Enter the department.'; end if;
  -- Keep both the code and the name of each chosen programme, because records use either.
  select array_agg(distinct v) into progs from (
    select unnest(array[private.hod_norm(g.program_code), private.hod_norm(g.program_name)]) v
    from public.programs g
    where g.institution_id = inst and (g.program_code = any (p_programmes) or g.program_name = any (p_programmes))
  ) x where v <> '';
  if progs is null then raise exception 'Choose at least one programme.'; end if;
  insert into public.institution_department_heads (institution_id, user_id, department, programmes, is_active, appointed_by)
  values (inst, p_user, trim(p_department), progs, true, auth.uid())
  on conflict (institution_id, user_id) do update
    set department = excluded.department, programmes = excluded.programmes, is_active = true,
        appointed_by = excluded.appointed_by, updated_at = now();
end $$;

---------------------------------------------------------------- reading
create or replace function public.hod_list(p_area text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, private, auth as $$
declare h public.institution_department_heads := private.hod_context(); r jsonb;
begin
  if p_area = 'allocation' then
    r := jsonb_build_object(
      'lecturers', coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'full_name', p.full_name) order by p.full_name)
          from public.consolidated_user_profiles_table p
          where p.institution_id = h.institution_id and private.hod_norm(p.role) = 'lecturer'
            and private.hod_norm(p.status) in ('active','approved')
            and (private.hod_norm(p.department) = private.hod_norm(h.department) or p.user_id = h.user_id)), '[]'),
      'units', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'code', u.unit_code, 'name', u.unit_name, 'program', u.program, 'block', u.block) order by u.program, u.block, u.unit_name)
          from public.units_catalog u
          where u.institution_id = h.institution_id and private.hod_norm(u.program) = any (h.programmes)
            and private.hod_norm(u.status) in ('','active')), '[]'),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'lecturer', a.lecturer_name, 'code', a.subject_code, 'unit', a.subject_name,
              'program', a.program, 'block', a.block, 'year', a.academic_year) order by a.program, a.block, a.subject_name)
          from public.lecturer_subject_assignments a
          where a.institution_id = h.institution_id and private.hod_norm(a.program) = any (h.programmes)), '[]'));
  elsif p_area = 'registration' then
    select jsonb_build_object('rows', coalesce(jsonb_agg(x.j order by x.pending desc, x.name), '[]')) into r from (
      select (private.hod_norm(to_jsonb(g)->>'status') in ('','pending')) pending, s.full_name name,
             jsonb_build_object('id', g.id, 'student', s.full_name, 'admission', coalesce(s.admission_number, s.student_id::text),
               'code', to_jsonb(g)->>'unit_code', 'unit', to_jsonb(g)->>'unit_name', 'block', to_jsonb(g)->>'block',
               'status', coalesce(nullif(private.hod_norm(to_jsonb(g)->>'status'),''),'pending')) j
      from public.student_unit_registrations g
      join private.hod_students(h) s on s.user_id::text = g.student_id::text
      where g.institution_id = h.institution_id
      order by 1 desc limit 1000) x;
  elsif p_area = 'research' then
    r := jsonb_build_object(
      'topics', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'student', s.full_name, 'title', t.title,
              'status', t.status, 'comment', t.reviewer_comments, 'supervisor', t.supervisor_name) order by t.created_at desc)
          from public.research_topic_vault t
          join private.hod_students(h) s on t.student_id::text in (s.user_id::text, s.student_id::text)
          where t.institution_id = h.institution_id), '[]'),
      'submissions', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'student', s.full_name, 'title', t.title,
              'type', t.submission_type, 'version', t.version_number, 'status', t.status, 'comment', t.feedback,
              'supervisor', t.supervisor_name, 'document', t.document_name) order by t.created_at desc)
          from public.research_submissions t
          join private.hod_students(h) s on t.student_id::text in (s.user_id::text, s.student_id::text)
          where t.institution_id = h.institution_id), '[]'));
  elsif p_area = 'hostel' then
    r := jsonb_build_object(
      'students', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'full_name', s.full_name, 'admission', s.admission_number) order by s.full_name)
          from private.hod_students(h) s where private.hod_norm(s.status) in ('active','approved')), '[]'),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'room', w.reference_code, 'student', w.assigned_to,
              'status', w.status, 'from', w.start_date, 'to', w.due_date) order by w.created_at desc)
          from public.institution_workspace_records w
          where w.institution_id = h.institution_id and w.module_key = 'hostel_management'
            and exists (select 1 from private.hod_students(h) s
                         where s.user_id::text = w.details->>'student_user_id'
                            or (coalesce(s.admission_number,'') <> '' and position('(' || s.admission_number || ')' in coalesce(w.assigned_to,'')) > 0))), '[]'));
  elsif p_area = 'admissions' then
    r := jsonb_build_object(
      'programmes', coalesce((select jsonb_agg(g.program_name order by g.program_name) from public.programs g
          where g.institution_id = h.institution_id and private.hod_norm(g.program_name) = any (h.programmes)), '[]'),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.applicant_name, 'number', a.application_number,
              'email', a.email, 'phone', a.phone, 'programme', a.programme, 'intake', a.intake, 'status', a.status) order by a.created_at desc)
          from public.institution_admissions a
          where a.institution_id = h.institution_id and private.hod_norm(a.programme) = any (h.programmes)), '[]'));
  elsif p_area = 'sessions' then
    r := jsonb_build_object('rows', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'student', s.full_name, 'admission', s.admission_number, 'session', q.session,
               'status', coalesce(nullif(private.hod_norm(q.approval_status),''),'pending'), 'submitted', to_jsonb(q)->>'submitted_at'))
      from public.session_reports q
      join private.hod_students(h) s on s.student_id::text = q.student_id::text
      where q.institution_id = h.institution_id), '[]'));
  elsif p_area = 'timetable' then
    r := jsonb_build_object(
      'programmes', coalesce((select jsonb_agg(g.program_name order by g.program_name) from public.programs g
          where g.institution_id = h.institution_id and private.hod_norm(g.program_name) = any (h.programmes)), '[]'),
      'lecturers', coalesce((select jsonb_agg(p.full_name order by p.full_name) from public.consolidated_user_profiles_table p
          where p.institution_id = h.institution_id and private.hod_norm(p.role) = 'lecturer'
            and private.hod_norm(p.status) in ('active','approved')), '[]'),
      'units', coalesce((select jsonb_agg(distinct u.unit_name) from public.units_catalog u
          where u.institution_id = h.institution_id and private.hod_norm(u.program) = any (h.programmes)), '[]'),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('title', t.title, 'status', t.status, 'entries', jsonb_array_length(t.entries),
              'notes', t.review_notes, 'updated', t.updated_at) order by t.updated_at desc)
          from public.institution_timetable_imports t
          where t.institution_id = h.institution_id and t.created_by = h.user_id), '[]'));
  else
    raise exception 'Unknown area';
  end if;
  return r;
end $$;

---------------------------------------------------------------- acting
create or replace function public.hod_act(p_area text, p_action text, p_id text default null, p jsonb default '{}')
returns void
language plpgsql security definer set search_path = pg_catalog, public, private, auth as $$
declare
  h public.institution_department_heads := private.hod_context();
  s public.consolidated_user_profiles_table;
  u record; l record; q record; e jsonb; clean jsonb := '[]';
  n int := 0; new_status text; period text;
  outside constant text := 'That record was not found in your department, or it was already reviewed.';
begin
  if p_area = 'allocation' and p_action = 'add' then
    select * into u from public.units_catalog x where x.id::text = p->>'unit' and x.institution_id = h.institution_id
       and private.hod_norm(x.program) = any (h.programmes);
    if not found then raise exception '%', outside; end if;
    select * into l from public.consolidated_user_profiles_table x where x.user_id::text = p->>'lecturer'
       and x.institution_id = h.institution_id and private.hod_norm(x.role) = 'lecturer'
       and private.hod_norm(x.status) in ('active','approved')
       and (private.hod_norm(x.department) = private.hod_norm(h.department) or x.user_id = h.user_id);
    if not found then raise exception 'Choose a lecturer in your department.'; end if;
    if coalesce(p->>'year','') !~ '^\d{4}(/\d{4})?$' then raise exception 'Enter the academic year, for example 2027.'; end if;
    if exists (select 1 from public.lecturer_subject_assignments a where a.institution_id = h.institution_id
                and a.lecturer_id::text = l.user_id::text and a.program = u.program and a.block is not distinct from u.block
                and a.subject_name = u.unit_name and a.academic_year::text = p->>'year') then
      raise exception 'This unit is already allocated to that lecturer.';
    end if;
    -- jsonb_populate_record converts each value to the column's own type.
    insert into public.lecturer_subject_assignments
      (institution_id, lecturer_id, lecturer_name, department, program, block, subject_name, subject_code, academic_year)
    select x.institution_id, x.lecturer_id, x.lecturer_name, x.department, x.program, x.block, x.subject_name, x.subject_code, x.academic_year
    from jsonb_populate_record(null::public.lecturer_subject_assignments, jsonb_build_object(
      'institution_id', h.institution_id, 'lecturer_id', l.user_id, 'lecturer_name', l.full_name, 'department', h.department,
      'program', u.program, 'block', u.block, 'subject_name', u.unit_name, 'subject_code', u.unit_code, 'academic_year', p->>'year')) x;
    n := 1;

  elsif p_area = 'allocation' and p_action = 'remove' then
    delete from public.lecturer_subject_assignments a where a.id::text = p_id and a.institution_id = h.institution_id
       and private.hod_norm(a.program) = any (h.programmes);
    get diagnostics n = row_count;

  elsif p_area = 'registration' and p_action in ('approved','rejected') then
    update public.student_unit_registrations g
       set status = p_action, updated_at = now(),
           approval_date = case when p_action = 'approved' then current_date else g.approval_date end,
           approved_at = case when p_action = 'approved' then now() else g.approved_at end,
           approved_by = case when p_action = 'approved' then auth.uid() else null end
     where g.id::text = p_id and g.institution_id = h.institution_id
       and private.hod_norm(g.status) in ('','pending')
       and exists (select 1 from private.hod_students(h) x where x.user_id::text = g.student_id::text);
    get diagnostics n = row_count;

  elsif p_area = 'topic' and p_action in ('approved','rejected','revision_required') then
    if p_action <> 'approved' and private.hod_norm(p->>'comment') = '' then raise exception 'Enter a reason.'; end if;
    update public.research_topic_vault t
       set status = p_action, reviewer_comments = nullif(trim(p->>'comment'),''), reviewed_by = auth.uid(),
           reviewed_at = now(), updated_at = now()
     where t.id::text = p_id and t.institution_id = h.institution_id
       and private.hod_norm(t.status) in ('','pending','revision_required')
       and exists (select 1 from private.hod_students(h) x where t.student_id::text in (x.user_id::text, x.student_id::text));
    get diagnostics n = row_count;

  elsif p_area = 'submission' and p_action in ('approved','rejected','revision_required') then
    if p_action <> 'approved' and private.hod_norm(p->>'comment') = '' then raise exception 'Enter a reason.'; end if;
    update public.research_submissions t
       set status = p_action, feedback = coalesce(nullif(trim(p->>'comment'),''), t.feedback), reviewed_by = auth.uid(),
           reviewed_at = now(), updated_at = now()
     where t.id::text = p_id and t.institution_id = h.institution_id
       and private.hod_norm(t.status) in ('','pending','revision_required')
       and exists (select 1 from private.hod_students(h) x where t.student_id::text in (x.user_id::text, x.student_id::text));
    get diagnostics n = row_count;

  elsif p_area = 'hostel' and p_action = 'allocate' then
    select * into s from private.hod_students(h) x where x.user_id::text = p->>'student';
    if s.user_id is null then raise exception '%', outside; end if;
    if private.hod_norm(p->>'room') = '' then raise exception 'Enter the room.'; end if;
    -- One bed per reference and one active bed per student. The lock stops two HODs taking it at once.
    perform pg_advisory_xact_lock(hashtext('hostel:' || h.institution_id::text));
    if exists (select 1 from public.institution_workspace_records w where w.institution_id = h.institution_id
                and w.module_key = 'hostel_management' and private.hod_norm(w.status) in ('occupied','reserved')
                and private.hod_norm(w.reference_code) = private.hod_norm(p->>'room')) then
      raise exception 'That room or bed is already taken.';
    end if;
    if exists (select 1 from public.institution_workspace_records w where w.institution_id = h.institution_id
                and w.module_key = 'hostel_management' and private.hod_norm(w.status) in ('occupied','reserved')
                and w.details->>'student_user_id' = s.user_id::text) then
      raise exception 'This student already has a room. Vacate it first.';
    end if;
    insert into public.institution_workspace_records
      (institution_id, module_key, title, reference_code, category, assigned_to, status, start_date, due_date, details, created_by)
    select x.institution_id, x.module_key, x.title, x.reference_code, x.category, x.assigned_to, x.status, x.start_date, x.due_date, x.details, x.created_by
    from jsonb_populate_record(null::public.institution_workspace_records, jsonb_build_object(
      'institution_id', h.institution_id, 'module_key', 'hostel_management',
      'title', 'Hostel allocation: ' || s.full_name, 'reference_code', trim(p->>'room'), 'category', 'allocation',
      'assigned_to', s.full_name || ' (' || coalesce(s.admission_number,'') || ')', 'status', 'occupied',
      'start_date', coalesce(nullif(p->>'from',''), current_date::text), 'due_date', nullif(p->>'to',''),
      'details', jsonb_build_object('student_user_id', s.user_id), 'created_by', auth.uid())) x;
    n := 1;

  elsif p_area = 'hostel' and p_action = 'vacate' then
    update public.institution_workspace_records w set status = 'vacated', updated_at = now()
     where w.id::text = p_id and w.institution_id = h.institution_id and w.module_key = 'hostel_management'
       and exists (select 1 from private.hod_students(h) x
                    where x.user_id::text = w.details->>'student_user_id'
                       or (coalesce(x.admission_number,'') <> '' and position('(' || x.admission_number || ')' in coalesce(w.assigned_to,'')) > 0));
    get diagnostics n = row_count;

  elsif p_area = 'admissions' and p_action = 'add' then
    if private.hod_norm(p->>'name') = '' then raise exception 'Enter the applicant name.'; end if;
    if not (private.hod_norm(p->>'programme') = any (h.programmes)) then raise exception 'Choose a programme in your department.'; end if;
    insert into public.institution_admissions (institution_id, applicant_name, application_number, email, phone, programme, intake, status)
    values (h.institution_id, trim(p->>'name'), nullif(trim(p->>'number'),''), nullif(trim(p->>'email'),''),
            nullif(trim(p->>'phone'),''), p->>'programme', nullif(trim(p->>'intake'),''), 'pending');
    n := 1;

  elsif p_area = 'admissions' and p_action in ('reviewing','approved','rejected') then
    update public.institution_admissions a set status = p_action, updated_at = now()
     where a.id::text = p_id and a.institution_id = h.institution_id and private.hod_norm(a.programme) = any (h.programmes)
       and private.hod_norm(a.status) <> 'enrolled';
    get diagnostics n = row_count;

  elsif p_area = 'sessions' and p_action in ('approved','rejected') then
    select * into q from public.session_reports x where x.id::text = p_id and x.institution_id = h.institution_id
       and private.hod_norm(x.approval_status) in ('','pending') for update;
    if not found then raise exception '%', outside; end if;
    select * into s from private.hod_students(h) x where x.student_id::text = q.student_id::text limit 1;
    if s.user_id is null then raise exception '%', outside; end if;
    if p_action = 'approved' and private.hod_norm(q.session) <> '' then
      period := trim(q.session);
      if period ~* 'semester' then
        update public.consolidated_user_profiles_table set current_semester = period, semester = period, updated_at = now() where user_id = s.user_id and institution_id = h.institution_id;
      elsif period ~* 'term' then
        update public.consolidated_user_profiles_table set current_term = period, term = period, updated_at = now() where user_id = s.user_id and institution_id = h.institution_id;
      elsif period ~* '(block|introductory|fqe)' then
        update public.consolidated_user_profiles_table set current_block = period, block = period, updated_at = now() where user_id = s.user_id and institution_id = h.institution_id;
      else
        raise exception 'The reported academic period could not be identified. The report remains pending.';
      end if;
    end if;
    update public.session_reports x set approval_status = p_action, approved_at = now(), approved_by = auth.uid(), updated_at = now()
     where x.id::text = p_id and x.institution_id = h.institution_id;
    get diagnostics n = row_count;

  elsif p_area = 'timetable' and p_action = 'submit' then
    if jsonb_typeof(p->'entries') is distinct from 'array' or jsonb_array_length(p->'entries') not between 1 and 500 then
      raise exception 'Add between 1 and 500 sessions.';
    end if;
    for e in select * from jsonb_array_elements(p->'entries') loop
      n := n + 1;
      if not (private.hod_norm(e->>'programme') = any (h.programmes)) then raise exception 'Row %: the programme is not in your department.', n; end if;
      if private.hod_norm(e->>'session_title') = '' or private.hod_norm(e->>'course_name') = '' or private.hod_norm(e->>'lecturer_name') = ''
         or private.hod_norm(e->>'venue') = '' or private.hod_norm(e->>'block') = ''
         or private.hod_norm(e->>'intake_year') = '' or private.hod_norm(e->>'year_of_study') = '' then
        raise exception 'Row %: fill in every column.', n;
      end if;
      if coalesce(e->>'session_date','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(e->>'start_time','') !~ '^([01]\d|2[0-3]):[0-5]\d$'
         or coalesce(e->>'end_time','') !~ '^([01]\d|2[0-3]):[0-5]\d$' or e->>'end_time' <= e->>'start_time' then
        raise exception 'Row %: check the date and the start and end times.', n;
      end if;
      perform (e->>'session_date')::date;
      -- Only known columns are kept, because publishing copies each entry into the timetable table.
      clean := clean || jsonb_build_array(jsonb_build_object(
        'institution_id', h.institution_id, 'session_title', e->>'session_title', 'programme', e->>'programme',
        'intake_year', e->>'intake_year', 'year_of_study', e->>'year_of_study', 'block', e->>'block',
        'course_name', e->>'course_name', 'lecturer_name', e->>'lecturer_name',
        'session_type', coalesce(nullif(private.hod_norm(e->>'session_type'),''),'lecture'),
        'session_date', e->>'session_date', 'start_time', e->>'start_time', 'end_time', e->>'end_time', 'venue', e->>'venue'));
    end loop;
    insert into public.institution_timetable_imports
      (institution_id, title, source_filename, department, status, entries, created_by, submitted_by, submitted_at)
    values (h.institution_id, coalesce(nullif(trim(p->>'title'),''), h.department || ' timetable'), p->>'filename',
            h.department, 'submitted', clean, h.user_id, h.user_id, now());
  else
    raise exception 'Unknown action';
  end if;

  if n = 0 then raise exception '%', outside; end if;
  insert into public.institution_hod_actions (institution_id, user_id, area, action, record_id)
  values (h.institution_id, h.user_id, p_area, p_action, p_id);
end $$;

revoke all on function public.hod_me(), public.hod_admin_data(), public.hod_admin_save(uuid,text,text[],boolean),
  public.hod_list(text), public.hod_act(text,text,text,jsonb) from public, anon;
grant execute on function public.hod_me(), public.hod_admin_data(), public.hod_admin_save(uuid,text,text[],boolean),
  public.hod_list(text), public.hod_act(text,text,text,jsonb) to authenticated;
revoke all on function private.hod_admin_institution(), private.hod_context(),
  private.hod_students(public.institution_department_heads) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
