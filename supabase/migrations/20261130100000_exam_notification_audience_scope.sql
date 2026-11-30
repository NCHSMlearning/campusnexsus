-- Persist the selected audience for exam publication notifications.
ALTER TABLE public.exams
  ADD COLUMN IF NOT EXISTS notification_scope text NOT NULL DEFAULT 'block',
  ADD COLUMN IF NOT EXISTS notification_enabled boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'exams_notification_scope_check'
      AND conrelid = 'public.exams'::regclass
  ) THEN
    ALTER TABLE public.exams
      ADD CONSTRAINT exams_notification_scope_check
      CHECK (notification_scope IN ('block', 'intake', 'program', 'institution'));
  END IF;
END
$$;
