-- Students get questions through get_exam_questions_for_candidate(); the table exposes answers.
drop policy if exists exam_questions_student_safe_read on public.exam_questions;
