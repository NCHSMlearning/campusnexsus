-- Kept for administrators: releasing final/end-of-block results, clearing a student's answers,
-- and approving an exam you created yourself. (Alerts and snapshots were already admin only.)
create or replace function private.is_hod_without_admin(p_institution_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog
as $$ select private.is_exam_hod(p_institution_id) and not private.has_active_institution_admin_access(p_institution_id) $$;
revoke all on function private.is_hod_without_admin(uuid) from public;
grant execute on function private.is_hod_without_admin(uuid) to authenticated, service_role;

create or replace function private.guard_hod_final_release()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $$
declare e public.exams%rowtype;
begin
  if tg_table_name = 'exam_grades' then
    if not (
      (coalesce(new.released, false) and (tg_op = 'INSERT' or not coalesce(old.released, false)))
      or (coalesce(new.published, false) and (tg_op = 'INSERT' or not coalesce(old.published, false)))
      or (upper(coalesce(new.result_status, '')) in ('PUBLISHED', 'RELEASED')
          and (tg_op = 'INSERT' or new.result_status is distinct from old.result_status))
    ) then return new; end if;
  end if;
  select * into e from public.exams x where x.id = new.exam_id;
  if found and private.is_hod_without_admin(e.institution_id) and (
    coalesce(e.is_main_exam, false)
    or exists (
      select 1 from unnest(array[e.exam_type, e.exam_name, e.title]) v(label)
      where regexp_replace(upper(trim(coalesce(v.label, ''))), '[^A-Z0-9]+', '_', 'g')
            ~ '(FINAL|(^|_)END_?(OF_?)?(BLOCK|TERM)(_|$))'
    )
  ) then
    raise exception 'Final and end-of-block/term results are released by the administrator only.' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger guard_hod_final_release before insert or update on public.exam_grades
  for each row execute function private.guard_hod_final_release();
create trigger guard_hod_final_release before insert or update on public.released_exam_results
  for each row execute function private.guard_hod_final_release();

do $migration$
declare
  r record;
  body text;
begin
  for r in
    select * from (values
      ('exam_security.enforce_exam_approval_workflow',
       'IF NOT v_platform_reviewer AND NOT v_institution_reviewer THEN',
       'IF NEW.approval_status = ''approved'' AND OLD.approval_status IS DISTINCT FROM NEW.approval_status' || chr(10) ||
       '       AND auth.uid() IN (OLD.created_by, OLD.created_by_actor) AND private.is_hod_without_admin(OLD.institution_id) THEN' || chr(10) ||
       '        RAISE EXCEPTION ''You created this exam, so the administrator or another head of department must approve it.'' USING ERRCODE = ''42501'';' || chr(10) ||
       '    END IF;' || chr(10) ||
       '    IF NOT v_platform_reviewer AND NOT v_institution_reviewer THEN'),
      ('public.admin_clear_exam_choices',
       'v_is_admin:=public.is_admin_or_superadmin();',
       'IF private.is_hod_without_admin(v_exam.institution_id) THEN' || chr(10) ||
       '    RAISE EXCEPTION ''Only the administrator can clear a student''''s answers. You can allow a retake that keeps them.'' USING ERRCODE = ''42501'';' || chr(10) ||
       '  END IF;' || chr(10) ||
       '  v_is_admin:=public.is_admin_or_superadmin();')
    ) as t(name, old_text, new_text)
  loop
    select replace(pg_get_functiondef(p.oid), chr(13), '') into body
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname || '.' || p.proname = r.name;
    if body is null or position(r.old_text in body) = 0 then
      raise exception 'Expected rule not found in %', r.name;
    end if;
    execute replace(body, r.old_text, r.new_text);
  end loop;
end
$migration$;
