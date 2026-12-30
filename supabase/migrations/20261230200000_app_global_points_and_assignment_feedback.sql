-- NurseIQ points are calculated here, so one person has the same total on every phone and on the website.
-- Answers live in user_progress (one row per account), which college students already share with the portal.
create or replace function public.nurseiq_record_answers(p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'auth'
as $$
declare
  me uuid := auth.uid();
  item jsonb;
  old jsonb;
  progress jsonb;
  answers jsonb;
  q record;
  qid text;
  picked text;
  correct_text text;
  options text[];
  is_right boolean;
  my_institution uuid;
  total int;
  right_total int;
  points int;
  review int;
begin
  if me is null or not private.is_current_auth_session_valid() then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 500 then
    raise exception 'Send up to 500 answers at a time' using errcode = '22023';
  end if;

  select institution_id into my_institution from public.consolidated_user_profiles_table where user_id = me limit 1;

  insert into public.user_progress (user_id, progress_data) values (me, '{}'::jsonb) on conflict (user_id) do nothing;
  select coalesce(progress_data, '{}'::jsonb) into progress from public.user_progress where user_id = me for update;
  answers := coalesce(progress->'answers', '{}'::jsonb);

  for item in select * from jsonb_array_elements(p_answers) loop
    qid := item->>'id';
    picked := item->>'option';
    continue when qid is null or picked is null or qid !~ '^[0-9a-fA-F-]{36}$';

    -- A licensing-course question: only for someone who has had a trial or paid for that course.
    select n.options, n.options[n.answer + 1] as answer_text, n.topic as unit_id, n.topic as unit_name, n.question_text
      into q
      from public.nurseiq_questions n
      where n.id = qid::uuid and n.published
        and exists (select 1 from public.nurseiq_subscriptions s where s.user_id = me and s.course_id = n.course_id);
    if found then
      options := q.options;
      correct_text := q.answer_text;
    else
      -- A college practice question of the person's own institution.
      select array_remove(array[m.option_a, m.option_b, m.option_c, m.option_d, m.option_e], null) as options,
             case
               when lower(btrim(m.correct_answer)) in ('a','b','c','d','e')
                    and lower(btrim(m.correct_answer)) not in (
                      select lower(btrim(o)) from unnest(array[m.option_a, m.option_b, m.option_c, m.option_d, m.option_e]) o where o is not null)
                 then (array[m.option_a, m.option_b, m.option_c, m.option_d, m.option_e])[ascii(lower(btrim(m.correct_answer))) - 96]
               else m.correct_answer
             end as answer_text,
             coalesce(m.unit_catalog_id::text, 'general') as unit_id, coalesce(m.unit_name, 'Other questions') as unit_name, m.question_text
        into q
        from public.medical_assessments m
        where m.id = qid::uuid and m.institution_id = my_institution
          and m.is_active and m.is_published and m.status = 'approved';
      continue when not found;
      options := q.options;
      correct_text := q.answer_text;
    end if;

    is_right := lower(btrim(picked)) = lower(btrim(coalesce(correct_text, '')));
    old := answers->qid;
    -- A point already earned is never taken away by practising the question again.
    continue when coalesce(old->>'correct', 'false') = 'true';
    answers := jsonb_set(answers, array[qid], jsonb_build_object(
      'answered', true, 'correct', is_right, 'selectedOption', picked,
      'selectedOptionIndex', coalesce(array_position(options, picked), 0) - 1,
      'correctAnswer', correct_text,
      'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'courseId', q.unit_id, 'courseName', q.unit_name, 'questionText', q.question_text), true);
  end loop;

  select count(*), count(*) filter (where a.value->>'correct' = 'true') into total, right_total
    from jsonb_each(answers) a where a.value->>'answered' = 'true';
  points := right_total * 2;
  review := coalesce(nullif(regexp_replace(coalesce(progress->'examReviewState'->>'points', progress->>'exam_review_points', ''), '\D', '', 'g'), '')::int, 0);

  update public.user_progress set updated_at = now(), progress_data = progress || jsonb_build_object(
      'answers', answers,
      'lastSaved', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'stats', jsonb_build_object('totalAnswered', total, 'correctAnswers', right_total, 'points', points,
        'examReviewPoints', review, 'totalNurseIQPoints', points + review,
        'accuracy', case when total > 0 then round(right_total * 100.0 / total) else 0 end))
    where user_id = me;

  -- College dashboards read the totals from the profile.
  update public.consolidated_user_profiles_table set
      nurseiq_points = points + review,
      total_points = coalesce(login_count, 0) * 10 + coalesce(gamification_points, 0) + points + review,
      updated_at = now()
    where user_id = me;

  return answers;
end $$;
revoke all on function public.nurseiq_record_answers(jsonb) from public, anon;
grant execute on function public.nurseiq_record_answers(jsonb) to authenticated;

-- A NurseIQ learner may correct their own name.
create or replace function public.nurseiq_update_name(p_name text)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth'
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 3 and 100 then
    raise exception 'Enter your full name' using errcode = '22023';
  end if;
  update public.nurseiq_learners set full_name = btrim(p_name) where user_id = auth.uid();
end $$;
revoke all on function public.nurseiq_update_name(text) from public, anon;
grant execute on function public.nurseiq_update_name(text) to authenticated;

-- The lecturer's comment was kept only in the grading report, so students never saw it.
do $$
declare
  def text := pg_get_functiondef('public.save_online_submission_grade(uuid,uuid,uuid,numeric,numeric,numeric,numeric,jsonb,text,text,boolean)'::regprocedure);
  marker constant text := 'review_required = false,';
begin
  if position('rubric_grades' in def) > 0 then return; end if;
  if position(marker in def) = 0 then raise exception 'save_online_submission_grade has changed; update this migration'; end if;
  execute replace(def, marker, marker || $add$
           feedback = coalesce(nullif((select string_agg(g->>'comment', E'\n') from jsonb_array_elements(
             case when jsonb_typeof(p_report->'rubric_grades') = 'array' then p_report->'rubric_grades' else '[]'::jsonb end) g), ''), feedback),$add$);
end $$;

-- A lecturer could not open the document a student uploaded: only the student could read it.
drop policy if exists cnx_assignment_submissions_marker_select on storage.objects;
create policy cnx_assignment_submissions_marker_select on storage.objects for select to authenticated
using (
  bucket_id = 'assignment-submissions'
  and exists (
    select 1 from public.online_submissions s
    join public.online_assignments a on a.id = s.assignment_id
    where s.file_path = storage.objects.name
      and private.tenant_row_allowed(s.institution_id)
      and public.online_learning_staff()
      and (a.created_by = auth.uid() or public.online_learning_admin())
  )
);
