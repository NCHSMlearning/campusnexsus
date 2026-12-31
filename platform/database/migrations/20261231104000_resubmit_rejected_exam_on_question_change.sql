-- A rejected assessment goes back for approval when its lecturer adds or corrects a question.
create or replace function private.resubmit_rejected_exam()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.question_text, new.question_type, new.option_a, new.option_b, new.option_c, new.option_d, new.option_e,
        new.correct_answer, new.marks, new.marking_key, new.image_url)
       is not distinct from
       (old.question_text, old.question_type, old.option_a, old.option_b, old.option_c, old.option_d, old.option_e,
        old.correct_answer, old.marks, old.marking_key, old.image_url) then
      return new;
    end if;
  end if;
  perform set_config('cn.resubmit_exam', new.exam_id::text, true);
  update public.exams e set approval_status = 'pending', updated_at = now()
   where e.id = new.exam_id and e.approval_status = 'rejected'
     and auth.uid() in (e.created_by, e.created_by_actor);
  perform set_config('cn.resubmit_exam', '', true);
  return new;
end
$$;
revoke all on function private.resubmit_rejected_exam() from public;
create trigger resubmit_rejected_exam after insert or update on public.exam_questions
  for each row execute function private.resubmit_rejected_exam();

-- Let exactly that change through the approval guard: rejected to pending, made by the rule above.
do $migration$
declare
  body text;
  old_text constant text := 'IF NOT v_workflow_fields_changed THEN RETURN NEW; END IF;';
begin
  body := replace(pg_get_functiondef('exam_security.enforce_exam_approval_workflow'::regproc), chr(13), '');
  if position(old_text in body) = 0 then raise exception 'Expected rule not found'; end if;
  execute replace(body, old_text, old_text || chr(10) ||
    '    IF pg_trigger_depth() > 1 AND current_setting(''cn.resubmit_exam'', true) = OLD.id::text' || chr(10) ||
    '       AND OLD.approval_status = ''rejected'' AND NEW.approval_status = ''pending'' THEN' || chr(10) ||
    '        NEW.approved_by := NULL; NEW.approved_at := NULL; NEW.rejection_reason := NULL;' || chr(10) ||
    '        NEW.is_published := false; NEW.status := ''draft'';' || chr(10) ||
    '        RETURN NEW;' || chr(10) ||
    '    END IF;');
end
$migration$;
