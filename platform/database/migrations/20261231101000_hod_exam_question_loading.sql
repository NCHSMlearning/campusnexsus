-- Heads of department can load their institution's exam questions for review.
do $migration$
declare r record; body text; n int := 0;
  old_text constant text := 'private.has_active_institution_admin_access(v_institution_id)';
begin
  for r in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('get_exam_questions_for_staff','get_exam_questions_for_staff_with_key')
  loop
    body := pg_get_functiondef(r.oid);
    if position(old_text in body) = 0 then raise exception 'Expected rule not found in %', r.proname; end if;
    execute replace(body, old_text, '(' || old_text || ' or private.is_exam_hod(v_institution_id))');
    n := n + 1;
  end loop;
  if n <> 2 then raise exception 'Expected 2 functions, changed %', n; end if;
end
$migration$;
