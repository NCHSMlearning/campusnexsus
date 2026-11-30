-- Composite indexes for the most common institution/exam monitoring feeds.
-- Applied to the Campus Nexus Supabase project as migration
-- campus_nexus_exam_workload_composite_indexes_and_stats.

CREATE INDEX IF NOT EXISTS idx_exam_attempts_exam_updated_attempt
  ON public.exam_attempts (exam_id, updated_at DESC, attempt_number DESC);

CREATE INDEX IF NOT EXISTS idx_exam_proctoring_logs_institution_timestamp
  ON public.exam_proctoring_logs (institution_id, "timestamp" DESC);

CREATE INDEX IF NOT EXISTS idx_exam_proctoring_logs_exam_timestamp
  ON public.exam_proctoring_logs (exam_id, "timestamp" DESC);

CREATE INDEX IF NOT EXISTS idx_exam_attendance_institution_exam_date
  ON public.exam_attendance (institution_id, exam_id, date DESC);

ANALYZE public.institutions;
ANALYZE public.institution_users;
ANALYZE public.consolidated_user_profiles_table;
ANALYZE public.exams;
ANALYZE public.exam_attempts;
ANALYZE public.exam_grades;
ANALYZE public.exam_attendance;
ANALYZE public.exam_proctoring_logs;
ANALYZE public.exam_heartbeats;
ANALYZE public.live_exam_sessions;
ANALYZE public.exam_attempt_answer_drafts;
ANALYZE public.device_registrations;
ANALYZE public.student_marks;
