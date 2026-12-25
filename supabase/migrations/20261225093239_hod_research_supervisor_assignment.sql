-- Adds HOD-scoped research supervisor assignment through the authenticated HOD action RPC.
do $$
declare
  fn text;
  anchor text := $a$elsif p_area='submission' and p_action in ('approved','rejected','revision_required') then$a$;
  replacement text := $b$elsif p_area='submission' and p_action='assign_supervisor' then
    select * into q from public.research_submissions t
    where t.id::text=p_id and t.institution_id=h.institution_id
      and exists(select 1 from private.hod_students(h) x
        where t.student_id::text in (x.user_id::text,x.student_id::text)
          and (private.hod_norm(x.program)=any(h.programmes)
            or exists(select 1 from public.research_topic_vault rt where rt.student_id=t.student_id
              and rt.institution_id=h.institution_id and private.hod_norm(rt.program)=any(h.programmes))));
    if not found then raise exception '%',outside; end if;

    select * into l from public.consolidated_user_profiles_table p
    where p.user_id::text=p->>'lecturer' and p.institution_id=h.institution_id
      and (private.hod_norm(p.role)='lecturer' or 'lecturer'=any(coalesce(p.additional_roles,'{}'::text[])))
      and private.hod_norm(p.status) in ('active','approved') and p.login_enabled is not false
      and (private.hod_norm(p.department)=private.hod_norm(h.department) or p.user_id=h.user_id);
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

  elsif p_area='submission' and p_action in ('approved','rejected','revision_required') then$b$;
begin
  select pg_get_functiondef('public.hod_act(text,text,text,jsonb)'::regprocedure) into fn;
  if position(anchor in fn)=0 then raise exception 'HOD submission action insertion point was not found.'; end if;
  fn:=replace(fn,anchor,replacement);
  execute fn;
end $$;
notify pgrst,'reload schema';
