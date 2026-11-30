-- Query-path indexes for high-volume exam and marks dashboards.
CREATE INDEX IF NOT EXISTS idx_exam_attempts_updated_at_desc
  ON public.exam_attempts (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_marks_created_at_desc
  ON public.student_marks (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_marks_published_approval_created
  ON public.student_marks (published, approval_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_exam_heartbeats_timestamp_desc
  ON public.exam_heartbeats ("timestamp" DESC);

CREATE INDEX IF NOT EXISTS idx_exam_heartbeats_exam_student_timestamp
  ON public.exam_heartbeats (exam_id, student_id, "timestamp" DESC);

-- Students may submit only their own proctoring events for an active exam
-- in their institution, with both required module entitlements.
DROP POLICY IF EXISTS student_insert_own_proctoring_events
  ON public.exam_proctoring_logs;

CREATE POLICY student_insert_own_proctoring_events
  ON public.exam_proctoring_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND student_id = auth.uid()::text
    AND institution_id IS NOT NULL
    AND exam_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.exams e
      WHERE e.id = exam_proctoring_logs.exam_id
        AND e.institution_id = exam_proctoring_logs.institution_id
        AND COALESCE(e.is_active, false) = true
        AND private.has_active_institution_access(e.institution_id)
        AND private.module_entitlement_allows(e.institution_id, 'examinations')
        AND private.module_entitlement_allows(e.institution_id, 'proctoring')
    )
  );
