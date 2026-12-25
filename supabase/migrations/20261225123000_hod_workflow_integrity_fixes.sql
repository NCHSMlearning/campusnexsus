-- HOD workflow integrity fixes. Existing records are preserved.
-- Keep the deployed RPC definition and patch only the verified unsafe/inconsistent predicates.
do $migration$
declare
  definition text;
begin
  definition := pg_get_functiondef('public.hod_act(text,text,text,jsonb)'::regprocedure);
  while position(chr(92) || 'd' in definition) > 0 loop
    definition := replace(definition, chr(92) || 'd', '[0-9]');
  end loop;

  definition := replace(
    definition,
    'if exists (select 1 from public.lecturer_subject_assignments a where a.institution_id = h.institution_id',
    'perform pg_advisory_xact_lock(hashtext(''hod-allocation:'' || h.institution_id::text));' || chr(10) ||
    '    if exists (select 1 from public.lecturer_subject_assignments a where a.institution_id = h.institution_id'
  );

  definition := replace(
    definition,
    'where x.student_id::text = q.student_id::text limit 1;',
    'where q.student_id::text in (x.student_id::text, x.user_id::text) limit 1;'
  );

  definition := replace(
    definition,
    'and private.hod_norm(a.status) <> ''enrolled'';',
    'and private.hod_norm(a.status) in ('''',''pending'',''reviewing'');'
  );

  if position('hod-allocation:' in definition) = 0
     or position('q.student_id::text in (x.student_id::text, x.user_id::text)' in definition) = 0 then
    raise exception 'HOD workflow action patch did not apply.';
  end if;
  execute definition;

  definition := pg_get_functiondef('public.hod_list(text)'::regprocedure);
  definition := replace(
    definition,
    'join private.hod_students(h) s on s.student_id::text = q.student_id::text',
    'join private.hod_students(h) s on q.student_id::text in (s.student_id::text, s.user_id::text)'
  );
  if position('q.student_id::text in (s.student_id::text, s.user_id::text)' in definition) = 0 then
    raise exception 'HOD session report reader patch did not apply.';
  end if;
  execute definition;
end
$migration$;
