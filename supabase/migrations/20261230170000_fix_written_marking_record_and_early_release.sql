set local lock_timeout = '5s';

-- 1. Marking written answers wrote to the MARKER's row in student_marks (or nowhere), not the student's,
--    so the results record kept only the multiple-choice score.
do $m$
declare def text; a text; b text; pairs text[][]; i int;
begin
  def := replace(pg_get_functiondef('public.grade_subjective_exam_attempt(uuid,integer,uuid,jsonb,jsonb)'::regprocedure), chr(13), '');
  pairs := array[
    array[$a$  v_block text;
BEGIN$a$, $b$  v_block text;
  v_student record;
BEGIN$b$],
    array[$a$  IF v_exam_type_norm IN
    ('EXAM','END TERM EXAM','END OF TERM EXAM','END TERM','END OF TERM',
     'END BLOCK','END OF BLOCK','EOB','FINAL','FINAL EXAM','MAIN EXAM')
     AND nullif(trim(coalesce(v_profile.admission_number,'')),'') IS NOT NULL THEN$a$,
          $b$  SELECT coalesce(nullif(trim(p.admission_number),''), nullif(trim(p.student_id),'')) AS admission_number,
         p.full_name, p.program, p.program_type
    INTO v_student
    FROM public.consolidated_user_profiles_table p WHERE p.user_id=p_student_id LIMIT 1;

  IF v_pending=0 AND v_student.admission_number IS NOT NULL AND (coalesce(v_exam.is_main_exam,false) OR v_exam_type_norm IN
    ('EXAM','END TERM EXAM','END OF TERM EXAM','END TERM','END OF TERM',
     'END BLOCK','END OF BLOCK','EOB','FINAL','FINAL EXAM','MAIN EXAM',
     'CAT 1','CAT1','CONTINUOUS ASSESSMENT 1','CAT 2','CAT2','CONTINUOUS ASSESSMENT 2')) THEN$b$],
    array[$a$      (v_profile.admission_number,coalesce(v_profile.full_name,'Student'),v_block,v_subject_name,
       coalesce(nullif(trim(v_exam.exam_type),''),'full'),$a$,
          $b$      (v_student.admission_number,coalesce(v_student.full_name,'Student'),v_block,v_subject_name,
       CASE WHEN v_exam_type_norm IN ('CAT 1','CAT1','CONTINUOUS ASSESSMENT 1') THEN 'cat1'
            WHEN v_exam_type_norm IN ('CAT 2','CAT2','CONTINUOUS ASSESSMENT 2') THEN 'cat2'
            ELSE 'full' END,$b$],
    array[$a$       v_academic_year,'pending',false,now(),v_actor,$a$,
          $b$       v_academic_year,CASE WHEN v_exam_type_norm LIKE '%CAT%' OR v_exam_type_norm LIKE 'CONTINUOUS%' THEN 'draft' ELSE 'pending' END,false,now(),v_actor,$b$],
    array[$a$       coalesce(nullif(v_profile.program,''),nullif(v_profile.program_type,''),'KRCHN'),$a$,
          $b$       coalesce(nullif(v_student.program,''),nullif(v_student.program_type,''),'KRCHN'),$b$],
    array[$a$      approval_status='pending',
      published=false,$a$, $b$      approval_status=EXCLUDED.approval_status,
      published=false,$b$]
  ];
  for i in 1..array_length(pairs,1) loop
    a := replace(pairs[i][1], chr(13), ''); b := replace(pairs[i][2], chr(13), '');
    if position(a in def) = 0 then raise exception 'marking function has changed, pattern % not found', i; end if;
    def := replace(def, a, b);
  end loop;
  execute def;
end $m$;

-- 2. A result with written answers still waiting to be marked could be released.
create or replace function private.block_unmarked_release()
returns trigger language plpgsql security definer set search_path to 'pg_catalog','public' as $f$
begin
  if tg_table_name = 'released_exam_results' then
    if exists (select 1 from public.exam_grades g where g.id = new.result_id and g.result_status = 'PENDING_REVIEW') then
      raise exception 'Mark the written answers before releasing this result.' using errcode = '22023';
    end if;
  elsif old.question_id = '00000000-0000-0000-0000-000000000000'::uuid and old.result_status = 'PENDING_REVIEW'
        and coalesce(new.released,false) and not coalesce(old.released,false) then
    raise exception 'Mark the written answers before releasing this result.' using errcode = '22023';
  end if;
  return new;
end $f$;

drop trigger if exists trg_block_unmarked_release on public.released_exam_results;
create trigger trg_block_unmarked_release before insert on public.released_exam_results
  for each row execute function private.block_unmarked_release();
drop trigger if exists trg_block_unmarked_release on public.exam_grades;
create trigger trg_block_unmarked_release before update on public.exam_grades
  for each row execute function private.block_unmarked_release();
