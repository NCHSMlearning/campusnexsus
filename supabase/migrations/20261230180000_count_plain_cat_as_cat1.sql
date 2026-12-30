set local lock_timeout = '5s';

-- Exams typed just "CAT" never reached student_marks. They now count as CAT 1.
do $m$
declare fn regprocedure; def text; find text := $a$'CAT 1','CAT1',$a$;
begin
  foreach fn in array array[
    'public.submit_exam_attempt_secure(uuid,integer,uuid,jsonb,integer,boolean,integer)'::regprocedure,
    'public.grade_subjective_exam_attempt(uuid,integer,uuid,jsonb,jsonb)'::regprocedure]
  loop
    def := pg_get_functiondef(fn);
    if position(find in def) = 0 or position($a$'CAT','CAT 1'$a$ in def) > 0 then
      raise exception '% is not in the expected form', fn;
    end if;
    execute replace(def, find, $b$'CAT','CAT 1','CAT1',$b$);
  end loop;
end $m$;
