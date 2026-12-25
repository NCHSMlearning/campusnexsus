CREATE OR REPLACE FUNCTION private.hod_context()
 RETURNS institution_department_heads
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'auth'
AS $function$
declare h public.institution_department_heads;
begin
  select d.* into h
  from public.institution_department_heads d
  join public.consolidated_user_profiles_table p on p.user_id=d.user_id and p.institution_id=d.institution_id
  where d.user_id=auth.uid() and d.is_active
    and (private.hod_norm(p.role) in ('lecturer','hod','nursing_hod','tvet_hod','head_of_department')
      or coalesce(p.additional_roles,'{}'::text[]) && array['hod','nursing_hod','tvet_hod','head_of_department']::text[])
    and private.hod_norm(p.status) in ('active','approved') and p.login_enabled is not false
  order by d.updated_at desc limit 1;
  if h.user_id is not null then return h; end if;

  select p.institution_id,p.user_id,trim(p.department),array_agg(distinct v.programme_key),true,null::uuid,now()
  into h
  from public.consolidated_user_profiles_table p
  join lateral (
    select private.hod_norm(g.program_code) programme_key from public.programs g
    where g.institution_id=p.institution_id
      and (private.hod_norm(g.program_code)=private.hod_norm(p.program)
        or private.hod_norm(g.program_name)=private.hod_norm(p.program)
        or g.id::text=trim(coalesce(p.program,''))
        )
    union
    select private.hod_norm(g.program_name) programme_key from public.programs g
    where g.institution_id=p.institution_id
      and (private.hod_norm(g.program_code)=private.hod_norm(p.program)
        or private.hod_norm(g.program_name)=private.hod_norm(p.program)
        or g.id::text=trim(coalesce(p.program,''))
        )
  ) v on v.programme_key<>''
  where p.user_id=auth.uid()
    and (private.hod_norm(p.role) in ('hod','nursing_hod','tvet_hod','head_of_department')
      or coalesce(p.additional_roles,'{}'::text[]) && array['hod','nursing_hod','tvet_hod','head_of_department']::text[])
    and private.hod_norm(p.status) in ('active','approved') and p.login_enabled is not false
    and coalesce(trim(p.department),'')<>''
  group by p.institution_id,p.user_id,p.department;
  if h.user_id is null then
    raise exception 'You are not an active Head of Department. Check your approved HOD role, department and programme.' using errcode='42501';
  end if;
  return h;
end $function$
;

CREATE OR REPLACE FUNCTION private.hod_students(h institution_department_heads)
 RETURNS SETOF consolidated_user_profiles_table
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'auth'
AS $function$
  select p.* from public.consolidated_user_profiles_table p
  where p.institution_id = h.institution_id
    and private.hod_norm(p.role) = 'student'
    and (
      private.hod_norm(p.program) = any (h.programmes)
      or exists (
        select 1 from public.programs g
        where g.institution_id = h.institution_id
          and (private.hod_norm(g.program_code) = private.hod_norm(p.program)
            or private.hod_norm(g.program_name) = private.hod_norm(p.program)
            or g.id::text = trim(coalesce(p.program, ''))
            )
          and (private.hod_norm(g.program_code) = any (h.programmes)
            or private.hod_norm(g.program_name) = any (h.programmes)
            or g.id::text = any (h.programmes)
            )
      )
    )
$function$
;

CREATE OR REPLACE FUNCTION public.hod_list(p_area text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'auth'
AS $function$
declare h public.institution_department_heads := private.hod_context(); r jsonb;
begin
  if p_area='allocation' then
    r:=jsonb_build_object(
      'lecturers',coalesce((select jsonb_agg(jsonb_build_object('user_id',p.user_id,'full_name',p.full_name) order by p.full_name)
        from public.consolidated_user_profiles_table p where p.institution_id=h.institution_id
          and (private.hod_norm(p.role)='lecturer' or 'lecturer'=any(coalesce(p.additional_roles,'{}'::text[])))
          and private.hod_norm(p.status) in ('active','approved') and p.login_enabled is not false
          and (private.hod_norm(p.department)=private.hod_norm(h.department) or p.user_id=h.user_id)),'[]'),
      'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'code',u.unit_code,'name',u.unit_name,'program',u.program,'block',u.block)
        order by u.program,u.block,u.unit_name) from public.units_catalog u
        where u.institution_id=h.institution_id and (private.hod_norm(u.program)=any(h.programmes) or exists(select 1 from public.programs pg where pg.institution_id=h.institution_id and private.hod_norm(pg.program_code)=private.hod_norm(u.program) and (private.hod_norm(pg.program_code)=any(h.programmes) or private.hod_norm(pg.program_name)=any(h.programmes) or pg.id::text=any(h.programmes))))
          and private.hod_norm(u.status) in ('','active')),'[]'),
      'catalogue',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'code',u.unit_code,'name',u.unit_name,
        'program',u.program,'block',u.block,'status',u.status) order by u.program,u.block,u.unit_code)
        from public.units_catalog u where u.institution_id=h.institution_id
          and (private.hod_norm(u.program)=any(h.programmes) or exists(select 1 from public.programs pg where pg.institution_id=h.institution_id and private.hod_norm(pg.program_code)=private.hod_norm(u.program) and (private.hod_norm(pg.program_code)=any(h.programmes) or private.hod_norm(pg.program_name)=any(h.programmes) or pg.id::text=any(h.programmes))))),'[]'),
      'rows',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'lecturer',a.lecturer_name,'code',a.subject_code,'unit',a.subject_name,
        'program',a.program,'block',a.block,'year',a.academic_year) order by a.program,a.block,a.subject_name)
        from public.lecturer_subject_assignments a where a.institution_id=h.institution_id
          and private.hod_norm(a.program)=any(h.programmes)),'[]'));
  elsif p_area='registration' then
    select jsonb_build_object('rows',coalesce(jsonb_agg(x.j order by x.submitted desc,x.name),'[]')) into r
    from (select coalesce(g.submitted_date,g.created_at) submitted,s.full_name name,
      jsonb_build_object('id',g.id,'student',s.full_name,'admission',coalesce(g.admission_number,s.admission_number,s.student_id::text),
        'code',g.unit_code,'unit',g.unit_name,'block',g.block,'program',g.program,'year',g.academic_year,
        'term',g.term,'intake',g.intake_year,'type',g.reg_type,
        'status',coalesce(nullif(private.hod_norm(g.status),''),'pending')) j
      from public.student_unit_registrations g
      join private.hod_students(h) s on g.student_id::text in (s.user_id::text,s.student_id::text)
      where g.institution_id=h.institution_id
        and s.user_id is not null
      order by submitted desc limit 3000) x;
  elsif p_area='research' then
    r:=jsonb_build_object(
      'topics',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'student',s.full_name,'title',t.title,
        'program',t.program,'objectives',t.objectives,'rationale',t.rationale,'status',t.status,
        'comment',t.reviewer_comments,'supervisor',t.supervisor_name,'created',t.created_at) order by t.created_at desc)
        from public.research_topic_vault t join private.hod_students(h) s
          on t.student_id::text in (s.user_id::text,s.student_id::text)
        where t.institution_id=h.institution_id
          and s.user_id is not null),'[]'),
      'submissions',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'student',s.full_name,'title',t.title,
        'type',t.submission_type,'version',t.version_number,'abstract',t.abstract,'status',t.status,
        'comment',t.feedback,'supervisor',t.supervisor_name,'document',t.document_name,
        'document_path',t.document_path,'submitted',t.submitted_at,'created',t.created_at) order by t.created_at desc)
        from public.research_submissions t join private.hod_students(h) s
          on t.student_id::text in (s.user_id::text,s.student_id::text)
        where t.institution_id=h.institution_id
          and s.user_id is not null),'[]'));
  elsif p_area='hostel' then
    r:=jsonb_build_object(
      'students',coalesce((select jsonb_agg(jsonb_build_object('user_id',s.user_id,'full_name',s.full_name,
        'admission',s.admission_number,'program',s.program,'intake',s.intake_year) order by s.full_name)
        from private.hod_students(h) s where private.hod_norm(s.status) in ('active','approved')
           ),'[]'),
      'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',room.id,'hostel',room.hostel_name,'block',room.block,
        'number',room.room_number,'type',room.room_type,'capacity',room.capacity,'fee',room.fee_per_period,
        'occupied',coalesce(occ.n,0),'available',greatest(coalesce(room.capacity,0)-coalesce(occ.n,0),0),
        'label',concat_ws(' · ',room.hostel_name,room.block,'Room '||room.room_number,room.room_type))
        order by room.hostel_name,room.block,room.room_number)
        from public.cn_hostel_rooms room
        left join lateral (select count(*)::int n from public.cn_hostel_allocations a
          where a.institution_id=room.institution_id and a.room_id=room.id and private.hod_norm(a.status)='active'
            and (a.end_date is null or a.end_date>=current_date)) occ on true
        where room.institution_id=h.institution_id and private.hod_norm(room.status) in ('active','available','open')
          and coalesce(room.capacity,0)>coalesce(occ.n,0)),'[]'),
      'rows',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'student',coalesce(a.student_name,s.full_name),
        'admission',coalesce(a.admission_number,s.admission_number),'room',concat_ws(' · ',room.hostel_name,room.block,'Room '||room.room_number),
        'room_id',a.room_id,'from',a.start_date,'to',a.end_date,'status',a.status,'notes',a.notes,'program',a.program,'intake',a.intake_year)
        order by a.created_at desc)
        from public.cn_hostel_allocations a join public.cn_hostel_rooms room
          on room.id=a.room_id and room.institution_id=a.institution_id
        left join private.hod_students(h) s on s.user_id=a.student_id or (coalesce(s.admission_number,'')<>'' and lower(s.admission_number)=lower(coalesce(a.admission_number,'')))
        where a.institution_id=h.institution_id and (s.user_id is not null or private.hod_norm(a.program)=any(h.programmes))),'[]'));
  elsif p_area='admissions' then
    r:=jsonb_build_object(
      'programmes',coalesce((select jsonb_agg(g.program_name order by g.program_name) from public.programs g
        where g.institution_id=h.institution_id and (private.hod_norm(g.program_code)=any(h.programmes)
          or private.hod_norm(g.program_name)=any(h.programmes) or g.id::text=any(h.programmes))),'[]'),
      'rows',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.applicant_name,'number',a.application_number,
        'email',a.email,'phone',a.phone,'programme',a.programme,'intake',a.intake,'status',a.status,'notes',a.notes,'created',a.created_at)
        order by a.created_at desc) from public.institution_admissions a where a.institution_id=h.institution_id
        and (private.hod_norm(a.programme)=any(h.programmes)
          or exists(select 1 from public.programs g where g.institution_id=h.institution_id
            and (g.id::text=a.programme or private.hod_norm(g.program_code)=private.hod_norm(a.programme)
              or private.hod_norm(g.program_name)=private.hod_norm(a.programme) )
            and (private.hod_norm(g.program_code)=any(h.programmes) or private.hod_norm(g.program_name)=any(h.programmes)
              or g.id::text=any(h.programmes) )))),'[]'));
  elsif p_area='sessions' then
    r:=jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'student',coalesce(s.full_name,q.student_name),
      'admission',s.admission_number,'program',q.program,'session',q.session,'status',coalesce(nullif(private.hod_norm(q.approval_status),''),'pending'),
      'report_status',q.status,'remarks',q.remarks,'submitted',q.submitted_at) order by q.submitted_at desc)
      from public.session_reports q join private.hod_students(h) s
        on q.student_id in (s.user_id::text,s.student_id::text)
      where q.institution_id=h.institution_id
        and s.user_id is not null),'[]'));
  elsif p_area='timetable' then
    r:=jsonb_build_object(
      'programmes',coalesce((select jsonb_agg(jsonb_build_object('code',g.program_code,'name',g.program_name) order by g.program_name)
        from public.programs g where g.institution_id=h.institution_id
          and (private.hod_norm(g.program_code)=any(h.programmes)
            or private.hod_norm(g.program_name)=any(h.programmes) or g.id::text=any(h.programmes))),'[]'),
      'lecturers',coalesce((select jsonb_agg(jsonb_build_object('full_name',x.full_name) order by x.full_name)
        from (select distinct on (lower(trim(p.full_name))) p.full_name
          from public.consolidated_user_profiles_table p where p.institution_id=h.institution_id
            and (private.hod_norm(p.role)='lecturer' or 'lecturer'=any(coalesce(p.additional_roles,'{}'::text[])))
            and private.hod_norm(p.status) in ('active','approved') and p.login_enabled is not false
            and (private.hod_norm(p.department)=private.hod_norm(h.department) or p.user_id=h.user_id)
          order by lower(trim(p.full_name)),p.user_id) x),'[]'),
      'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'code',u.unit_code,'name',u.unit_name,'program',u.program,'block',u.block)
        order by u.program,u.block,u.unit_name) from public.units_catalog u
        where u.institution_id=h.institution_id and (private.hod_norm(u.program)=any(h.programmes) or exists(select 1 from public.programs pg where pg.institution_id=h.institution_id and private.hod_norm(pg.program_code)=private.hod_norm(u.program) and (private.hod_norm(pg.program_code)=any(h.programmes) or private.hod_norm(pg.program_name)=any(h.programmes) or pg.id::text=any(h.programmes))))
          and private.hod_norm(u.status) in ('','active')),'[]'),
      'rows',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'status',t.status,
        'entries',jsonb_array_length(coalesce(t.entries,'[]'::jsonb)),'notes',t.review_notes,'updated',t.updated_at,
        'submitted',t.submitted_at,'filename',t.source_filename) order by t.updated_at desc)
        from public.institution_timetable_imports t where t.institution_id=h.institution_id
          and t.department=h.department and (t.created_by=h.user_id or t.submitted_by=h.user_id)),'[]'),
      'published',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.session_title,'programme',t.programme,
        'course',t.course_name,'lecturer',t.lecturer_name,'date',t.session_date,'start',t.start_time,'end',t.end_time,
        'venue',t.venue,'type',t.session_type,'status',t.publication_status) order by t.session_date,t.start_time)
        from public.institution_timetable_entries t where t.institution_id=h.institution_id
          and t.publication_status='published'
          and (private.hod_norm(t.programme)=any(h.programmes) or exists(
            select 1 from public.programs g where g.institution_id=h.institution_id
              and (g.id::text=t.programme or private.hod_norm(g.program_code)=private.hod_norm(t.programme)
                or private.hod_norm(g.program_name)=private.hod_norm(t.programme)
                )
              and (private.hod_norm(g.program_code)=any(h.programmes)
                or private.hod_norm(g.program_name)=any(h.programmes)
                or g.id::text=any(h.programmes)
                )))),'[]'));
  else raise exception 'Unknown area'; end if;
  return r;
end $function$
;

CREATE OR REPLACE FUNCTION public.hod_act(p_area text, p_action text, p_id text DEFAULT NULL::text, p jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'auth'
AS $function$
declare
  h public.institution_department_heads := private.hod_context();
  s public.consolidated_user_profiles_table;
  u record; l record; q record; e jsonb; clean jsonb:='[]';
  n int:=0; period text; room record; student record; occupied integer;
  outside constant text:='That record was not found in your department, or it was already reviewed.';
begin
  if p_area='allocation' and p_action='add' then
    select * into u from public.units_catalog x where x.id::text=p->>'unit' and x.institution_id=h.institution_id
      and (private.hod_norm(x.program)=any(h.programmes) or exists(select 1 from public.programs pg where pg.institution_id=h.institution_id and private.hod_norm(pg.program_code)=private.hod_norm(x.program) and (private.hod_norm(pg.program_code)=any(h.programmes) or private.hod_norm(pg.program_name)=any(h.programmes) or pg.id::text=any(h.programmes)))) and private.hod_norm(x.status) in ('','active');
    if not found then raise exception '%',outside; end if;
    select * into l from public.consolidated_user_profiles_table x where x.user_id::text=p->>'lecturer'
      and x.institution_id=h.institution_id and (private.hod_norm(x.role)='lecturer' or 'lecturer'=any(coalesce(x.additional_roles,'{}'::text[])))
      and private.hod_norm(x.status) in ('active','approved') and x.login_enabled is not false
      and (private.hod_norm(x.department)=private.hod_norm(h.department) or x.user_id=h.user_id);
    if not found then raise exception 'Choose an active lecturer in your department.'; end if;
    if coalesce(p->>'year','') !~ '^[0-9]{4}(/[0-9]{4})?$' then raise exception 'Enter the academic year, for example 2027.'; end if;
    if exists(select 1 from public.lecturer_subject_assignments a where a.institution_id=h.institution_id
      and a.lecturer_id::text=l.user_id::text and a.program=u.program and a.block is not distinct from u.block
      and a.subject_name=u.unit_name and a.academic_year::text=p->>'year') then
      raise exception 'This unit is already allocated to that lecturer.';
    end if;
    insert into public.lecturer_subject_assignments(institution_id,lecturer_id,lecturer_name,department,program,block,subject_name,subject_code,academic_year)
    select x.institution_id,x.lecturer_id,x.lecturer_name,x.department,x.program,x.block,x.subject_name,x.subject_code,x.academic_year
    from jsonb_populate_record(null::public.lecturer_subject_assignments,jsonb_build_object(
      'institution_id',h.institution_id,'lecturer_id',l.user_id,'lecturer_name',l.full_name,'department',h.department,
      'program',u.program,'block',u.block,'subject_name',u.unit_name,'subject_code',u.unit_code,'academic_year',p->>'year')) x;
    n:=1;
  elsif p_area='allocation' and p_action='remove' then
    delete from public.lecturer_subject_assignments a where a.id::text=p_id and a.institution_id=h.institution_id
      and private.hod_norm(a.program)=any(h.programmes);
    get diagnostics n=row_count;

  elsif p_area='registration' and p_action in ('approved','rejected') then
    if p_action='rejected' and private.hod_norm(p->>'comment')='' then raise exception 'Enter a rejection reason.'; end if;
    update public.student_unit_registrations g set status=p_action,updated_at=now(),
      approval_date=case when p_action='approved' then current_date else g.approval_date end,
      approved_at=case when p_action='approved' then now() else g.approved_at end,
      approved_by=case when p_action='approved' then auth.uid() else null end,
      rejection_reason=case when p_action='rejected' then nullif(trim(p->>'comment'),'') else null end
    where g.id::text=p_id and g.institution_id=h.institution_id and private.hod_norm(g.status) in ('','pending')
      and exists(select 1 from private.hod_students(h) x where g.student_id::text in (x.user_id::text,x.student_id::text));
    get diagnostics n=row_count;

  elsif p_area='topic' and p_action in ('approved','rejected','revision_required') then
    if p_action<>'approved' and private.hod_norm(p->>'comment')='' then raise exception 'Enter a review comment.'; end if;
    update public.research_topic_vault t set status=p_action,reviewer_comments=nullif(trim(p->>'comment'),''),
      reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now(),
      approved_at=case when p_action='approved' then now() else t.approved_at end
    where t.id::text=p_id and t.institution_id=h.institution_id
      and private.hod_norm(t.status) in ('','pending','submitted','revision_required','under_review')
      and exists(select 1 from private.hod_students(h) x where t.student_id::text in (x.user_id::text,x.student_id::text));
    get diagnostics n=row_count;

  elsif p_area='submission' and p_action='assign_supervisor' then
    select * into q from public.research_submissions t
    where t.id::text=p_id and t.institution_id=h.institution_id
      and exists(select 1 from private.hod_students(h) x
        where t.student_id::text in (x.user_id::text,x.student_id::text));
    if not found then raise exception '%',outside; end if;

    select * into l from public.consolidated_user_profiles_table lecturer_profile
    where lecturer_profile.user_id::text=p->>'lecturer' and lecturer_profile.institution_id=h.institution_id
      and (private.hod_norm(lecturer_profile.role)='lecturer' or 'lecturer'=any(coalesce(lecturer_profile.additional_roles,'{}'::text[])))
      and private.hod_norm(lecturer_profile.status) in ('active','approved') and lecturer_profile.login_enabled is not false
      and (private.hod_norm(lecturer_profile.department)=private.hod_norm(h.department) or lecturer_profile.user_id=h.user_id);
    if not found then raise exception 'Choose an active lecturer in your department.'; end if;

    perform pg_advisory_xact_lock(hashtext('research-supervision:'||h.institution_id::text||':'||q.student_id::text));
    update public.research_supervision_assignments a set status='transferred',updated_at=now()
      where a.institution_id=h.institution_id and a.student_id=q.student_id and a.status='active';
    insert into public.research_supervision_assignments(institution_id,student_id,lecturer_id,assigned_by,assigned_at,status,updated_at,notes)
      values(h.institution_id,q.student_id,l.user_id,auth.uid(),now(),'active',now(),nullif(trim(p->>'notes'),''));
    update public.research_submissions t set supervisor_name=coalesce(nullif(trim(l.full_name),''),l.email),updated_at=now()
      where t.id=q.id and t.institution_id=h.institution_id;
    update public.research_topic_vault t set supervisor_user_id=l.user_id,
      supervisor_name=coalesce(nullif(trim(l.full_name),''),l.email),updated_at=now()
      where t.student_id=q.student_id and t.institution_id=h.institution_id;
    n:=1;

  elsif p_area='submission' and p_action in ('approved','rejected','revision_required') then
    if p_action<>'approved' and private.hod_norm(p->>'comment')='' then raise exception 'Enter a review comment.'; end if;
    update public.research_submissions t set status=p_action,feedback=coalesce(nullif(trim(p->>'comment'),''),t.feedback),
      reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
    where t.id::text=p_id and t.institution_id=h.institution_id
      and private.hod_norm(t.status) in ('','pending','submitted','revision_required','under_review')
      and exists(select 1 from private.hod_students(h) x where t.student_id::text in (x.user_id::text,x.student_id::text));
    get diagnostics n=row_count;

  elsif p_area='hostel' and p_action='allocate' then
    select * into s from private.hod_students(h) x where x.user_id::text=p->>'student'
      ;
    if s.user_id is null then raise exception '%',outside; end if;
    select * into student from public.students st where st.institution_id=h.institution_id and st.user_id=s.user_id;
    if student.id is null then raise exception 'The student record is not linked to this institution. Ask the administrator to reconcile the student account.'; end if;
    select * into room from public.cn_hostel_rooms x where x.id::text=p->>'room'
      and x.institution_id=h.institution_id and private.hod_norm(x.status) in ('active','available','open') for update;
    if not found then raise exception 'Choose an active hostel room in this institution.'; end if;
    if coalesce(room.capacity,0)<1 then raise exception 'This room has no valid bed capacity.'; end if;
    if coalesce(p->>'from','')<>'' and (p->>'from')::date<current_date then raise exception 'Check-in date cannot be in the past.'; end if;
    if coalesce(p->>'to','')<>'' and (p->>'to')::date<coalesce(nullif(p->>'from','')::date,current_date) then
      raise exception 'Check-out date must be on or after check-in date.';
    end if;
    perform pg_advisory_xact_lock(hashtext('cn-hostel:'||h.institution_id::text||':'||room.id::text));
    select count(*)::int into occupied from public.cn_hostel_allocations a
      where a.institution_id=h.institution_id and a.room_id=room.id and private.hod_norm(a.status)='active'
        and (a.end_date is null or a.end_date>=coalesce(nullif(p->>'from','')::date,current_date));
    if occupied>=room.capacity then raise exception 'The selected room is full. Choose another room.'; end if;
    if exists(select 1 from public.cn_hostel_allocations a where a.institution_id=h.institution_id
      and a.student_id=student.id and private.hod_norm(a.status)='active'
      and (a.end_date is null or a.end_date>=current_date)) then
      raise exception 'This student already has an active hostel allocation.';
    end if;
    insert into public.cn_hostel_allocations(institution_id,room_id,student_id,student_name,admission_number,
      start_date,end_date,status,allocated_by,program,intake_year,academic_year,year_of_study,semester,notes)
    values(h.institution_id,room.id,student.id,s.full_name,s.admission_number,
      coalesce(nullif(p->>'from','')::date,current_date),nullif(p->>'to','')::date,'active',auth.uid(),
      s.program,s.intake_year,null,s.year_of_study,coalesce(s.current_semester,s.semester),nullif(trim(p->>'comment'),''));
    n:=1;
  elsif p_area='hostel' and p_action='vacate' then
    update public.cn_hostel_allocations a set status='checked_out',end_date=coalesce(a.end_date,current_date),updated_at=now()
    where a.id::text=p_id and a.institution_id=h.institution_id and private.hod_norm(a.status)='active'
      and exists(select 1 from private.hod_students(h) x join public.students st
        on st.institution_id=h.institution_id and st.user_id=x.user_id
        where st.id=a.student_id);
    get diagnostics n=row_count;

  elsif p_area='admissions' and p_action='add' then
    if private.hod_norm(p->>'name')='' then raise exception 'Enter the applicant name.'; end if;
    if not exists(select 1 from public.programs g where g.institution_id=h.institution_id
      and (private.hod_norm(g.program_code)=private.hod_norm(p->>'programme')
        or private.hod_norm(g.program_name)=private.hod_norm(p->>'programme')
        or g.id::text=p->>'programme' )
      and (private.hod_norm(g.program_code)=any(h.programmes)
        or private.hod_norm(g.program_name)=any(h.programmes)
        or g.id::text=any(h.programmes) )) then
      raise exception 'Choose a programme in your department.';
    end if;
    if coalesce(trim(p->>'email'),'')<>'' and exists(select 1 from public.institution_admissions a
      where a.institution_id=h.institution_id and lower(a.email)=lower(trim(p->>'email'))
        and private.hod_norm(a.status) not in ('rejected','withdrawn')) then raise exception 'An application already exists for this email.'; end if;
    insert into public.institution_admissions(institution_id,applicant_name,application_number,email,phone,programme,intake,status,created_by)
    values(h.institution_id,trim(p->>'name'),nullif(trim(p->>'number'),''),nullif(trim(p->>'email'),''),
      nullif(trim(p->>'phone'),''),p->>'programme',nullif(trim(p->>'intake'),''),'pending',auth.uid());
    n:=1;
  elsif p_area='admissions' and p_action in ('reviewing','approved','rejected') then
    update public.institution_admissions a set status=p_action,updated_at=now()
    where a.id::text=p_id and a.institution_id=h.institution_id
      and (private.hod_norm(a.programme)=any(h.programmes) or exists(select 1 from public.programs g where g.institution_id=h.institution_id
        and (g.id::text=a.programme or private.hod_norm(g.program_code)=private.hod_norm(a.programme)
          or private.hod_norm(g.program_name)=private.hod_norm(a.programme) )
        and (private.hod_norm(g.program_code)=any(h.programmes) or private.hod_norm(g.program_name)=any(h.programmes)
          or g.id::text=any(h.programmes) )))
      and private.hod_norm(a.status) in ('','pending','submitted','reviewing');
    get diagnostics n=row_count;

  elsif p_area='sessions' and p_action in ('approved','rejected') then
    select * into q from public.session_reports x where x.id::text=p_id and x.institution_id=h.institution_id
      and private.hod_norm(x.approval_status) in ('','pending') for update;
    if not found then raise exception '%',outside; end if;
    select * into s from private.hod_students(h) x where q.student_id in (x.user_id::text,x.student_id::text)
      limit 1;
    if s.user_id is null then raise exception '%',outside; end if;
    if p_action='approved' and private.hod_norm(q.session)<>'' then
      period:=trim(q.session);
      if period~*'semester' then
        update public.consolidated_user_profiles_table set current_semester=period,semester=period,updated_at=now()
          where user_id=s.user_id and institution_id=h.institution_id;
      elsif period~*'term' then
        update public.consolidated_user_profiles_table set current_term=period,term=period,updated_at=now()
          where user_id=s.user_id and institution_id=h.institution_id;
      elsif period~*'(block|introductory|fqe)' then
        update public.consolidated_user_profiles_table set current_block=period,block=period,updated_at=now()
          where user_id=s.user_id and institution_id=h.institution_id;
      else raise exception 'The reported academic period could not be identified. The report remains pending.'; end if;
    end if;
    update public.session_reports x set approval_status=p_action,approved_at=now(),approved_by=auth.uid()::text,updated_at=now()
      where x.id::text=p_id and x.institution_id=h.institution_id and private.hod_norm(x.approval_status) in ('','pending');
    get diagnostics n=row_count;

  elsif p_area='timetable' and p_action='submit' then
    if jsonb_typeof(p->'entries') is distinct from 'array' or jsonb_array_length(p->'entries') not between 1 and 500 then
      raise exception 'Add between 1 and 500 sessions.';
    end if;
    for e in select * from jsonb_array_elements(p->'entries') loop
      n:=n+1;
      if not(private.hod_norm(e->>'programme')=any(h.programmes)) and not exists(
        select 1 from public.programs g where g.institution_id=h.institution_id
          and (g.id::text=e->>'programme' or private.hod_norm(g.program_name)=private.hod_norm(e->>'programme')
            or private.hod_norm(g.program_code)=private.hod_norm(e->>'programme'))
          and (private.hod_norm(g.program_code)=any(h.programmes) or private.hod_norm(g.program_name)=any(h.programmes))) then
        raise exception 'Row %: programme is outside your department.',n;
      end if;
      if private.hod_norm(e->>'session_title')='' or private.hod_norm(e->>'course_name')=''
        or private.hod_norm(e->>'lecturer_name')='' or private.hod_norm(e->>'venue')=''
        or private.hod_norm(e->>'block')='' or private.hod_norm(e->>'intake_year')=''
        or private.hod_norm(e->>'year_of_study')='' then raise exception 'Row %: fill in every column.',n; end if;
      if coalesce(e->>'session_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or coalesce(e->>'start_time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(e->>'end_time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or e->>'end_time'<=e->>'start_time' then raise exception 'Row %: check date and start/end times.',n; end if;
      perform (e->>'session_date')::date;
      if not exists(select 1 from public.units_catalog uc where uc.institution_id=h.institution_id
        and private.hod_norm(uc.unit_name)=private.hod_norm(e->>'course_name')
        and private.hod_norm(uc.program)=any(h.programmes) and private.hod_norm(uc.status) in ('','active')
        and (private.hod_norm(uc.program)=private.hod_norm(e->>'programme')
          or exists(select 1 from public.programs pg where pg.institution_id=h.institution_id
            and pg.program_code=uc.program and private.hod_norm(pg.program_name)=private.hod_norm(e->>'programme')))) then
        raise exception 'Row %: selected unit is not in your programme catalogue.',n;
      end if;
      if not exists(select 1 from public.consolidated_user_profiles_table p where p.institution_id=h.institution_id
        and lower(trim(p.full_name))=lower(trim(e->>'lecturer_name'))
        and (private.hod_norm(p.role)='lecturer' or 'lecturer'=any(coalesce(p.additional_roles,'{}'::text[])))
        and private.hod_norm(p.status) in ('active','approved') and p.login_enabled is not false
        and (private.hod_norm(p.department)=private.hod_norm(h.department) or p.user_id=h.user_id)) then
        raise exception 'Row %: lecturer is not an active lecturer in your department.',n;
      end if;
      clean:=clean||jsonb_build_array(jsonb_build_object('institution_id',h.institution_id,
        'session_title',e->>'session_title','programme',e->>'programme','intake_year',e->>'intake_year',
        'year_of_study',e->>'year_of_study','block',e->>'block','course_name',e->>'course_name',
        'lecturer_name',e->>'lecturer_name','session_type',coalesce(nullif(private.hod_norm(e->>'session_type'),''),'lecture'),
        'session_date',e->>'session_date','start_time',e->>'start_time','end_time',e->>'end_time','venue',e->>'venue'));
    end loop;
    insert into public.institution_timetable_imports(institution_id,title,source_filename,department,status,entries,created_by,submitted_by,submitted_at)
    values(h.institution_id,coalesce(nullif(trim(p->>'title'),''),h.department||' timetable'),nullif(trim(p->>'filename'),''),
      h.department,'submitted',clean,h.user_id,h.user_id,now());
    n:=1;
  else raise exception 'Unknown action'; end if;

  if n=0 then raise exception '%',outside; end if;
  insert into public.institution_hod_actions(institution_id,user_id,area,action,record_id)
    values(h.institution_id,h.user_id,p_area,p_action,p_id);
end $function$
;