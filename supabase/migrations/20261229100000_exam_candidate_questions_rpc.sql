-- Questions for candidates, without answers, marking keys or explanations.
create or replace function public.get_exam_questions_for_candidate(p_exam_id integer)
returns table(id uuid, exam_id integer, question_number integer, question_text text, option_a text, option_b text,
  option_c text, option_d text, option_e text, question_type text, marks integer, max_chars integer, image_url text)
language sql stable security definer
set search_path = pg_catalog, public, private, auth
as $$
  select q.id, q.exam_id, q.question_number::integer, q.question_text::text, q.option_a::text, q.option_b::text,
    q.option_c::text, q.option_d::text, q.option_e::text, q.question_type::text, q.marks::integer,
    q.max_chars::integer, q.image_url::text
  from public.exam_questions q
  join public.exams e on e.id = q.exam_id
  where q.exam_id = p_exam_id
    and auth.uid() is not null
    and private.is_current_auth_session_valid()
    and lower(coalesce(e.status,'')) = 'published'
    and lower(coalesce(e.approval_status,'')) = 'approved'
    and private.tenant_row_allowed(q.institution_id)
    and (q.institution_id is null
      or private.module_entitlement_allows_any(q.institution_id, array['examinations','admin_exams']))
  order by q.question_number;
$$;
revoke all on function public.get_exam_questions_for_candidate(integer) from public, anon;
grant execute on function public.get_exam_questions_for_candidate(integer) to authenticated;

-- The released-result review also returns the explanation, which NurseIQ shows.
do $$
declare def text := pg_get_functiondef('public.get_released_exam_attempt_review(integer,uuid)'::regprocedure);
begin
  if position('q.explanation' in def) = 0 then
    if position('''marks'', q.marks,' in def) = 0 then raise exception 'Unexpected review function body'; end if;
    execute replace(def, '''marks'', q.marks,', '''marks'', q.marks, ''explanation'', q.explanation,');
  end if;
end $$;
