-- Keep the published marks dashboard feed and its filters indexed as records grow.
CREATE INDEX IF NOT EXISTS idx_student_marks_academic_year_id
  ON public.student_marks (academic_year, id ASC);

CREATE INDEX IF NOT EXISTS idx_student_marks_admission_published_status
  ON public.student_marks (admission_number, published, approval_status);

CREATE INDEX IF NOT EXISTS idx_student_marks_published_status_trgm
  ON public.student_marks USING gin (approval_status gin_trgm_ops)
  WHERE published = true;

CREATE INDEX IF NOT EXISTS idx_student_marks_approved_created_id
  ON public.student_marks (approval_status, created_at DESC, id DESC);

ANALYZE public.student_marks;
ANALYZE public.exam_attempts;
ANALYZE public.live_exam_sessions;
ANALYZE public.exam_heartbeats;
