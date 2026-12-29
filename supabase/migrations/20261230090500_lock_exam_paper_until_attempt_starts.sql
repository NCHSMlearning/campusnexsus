-- A signed-in student could download a published paper days before the examination, and the
-- server allowed an attempt to be started before the scheduled time.

create or replace function public.get_exam_question_count(p_exam_id integer)
returns integer
language sql stable security definer
set search_path = pg_catalog, public, private, auth
as $$
  select count(*)::integer
  from public.exam_questions q join public.exams e on e.id = q.exam_id
  where q.exam_id = p_exam_id and auth.uid() is not null and private.is_current_auth_session_valid()
    and lower(coalesce(e.status,'')) = 'published' and lower(coalesce(e.approval_status,'')) = 'approved'
    and private.tenant_row_allowed(q.institution_id)
    and (q.institution_id is null or private.module_entitlement_allows_any(q.institution_id, array['examinations','admin_exams']));
$$;
revoke all on function public.get_exam_question_count(integer) from public, anon;
grant execute on function public.get_exam_question_count(integer) to authenticated;

do $$
declare def text; changed text;
begin
  select pg_get_functiondef('public.get_exam_questions_for_candidate(integer)'::regprocedure) into def;
  changed := replace(def, 'order by q.question_number;',
    'and (private.current_user_is_exam_staff(e.id, e.institution_id)
         or exists (select 1 from public.exam_attempts a
                    where a.exam_id = e.id and a.student_id = auth.uid() and upper(coalesce(a.status,'''')) = ''IN_PROGRESS''))
  order by q.question_number;');
  if changed = def then raise exception 'get_exam_questions_for_candidate has changed; not replaced'; end if;
  execute changed;

  select pg_get_functiondef(p.oid) into def from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'prepare_exam_attempt';
  changed := replace(def, 'INSERT INTO public.exam_attempts(',
    'IF v_exam.exam_date IS NOT NULL AND v_exam.exam_start_time IS NOT NULL
         AND now() < ((v_exam.exam_date + v_exam.exam_start_time) AT TIME ZONE ''Africa/Nairobi'') - interval ''2 minutes'' THEN
        RAISE EXCEPTION ''This examination is not open yet. It starts on % (East Africa Time).'',
          to_char(v_exam.exam_date + v_exam.exam_start_time, ''DD Mon YYYY HH24:MI'') USING errcode=''42501'';
      END IF;
      INSERT INTO public.exam_attempts(');
  if changed = def then raise exception 'prepare_exam_attempt has changed; not replaced'; end if;
  execute changed;
end $$;
