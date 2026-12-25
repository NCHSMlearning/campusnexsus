-- Align NurseIQ attempt unit references with units_catalog.id (bigint).
-- Existing attempt rows are preserved; NULL unit references remain NULL.
ALTER TABLE public.nurseiq_attempts
  ALTER COLUMN unit_catalog_id TYPE bigint
  USING unit_catalog_id::text::bigint;

CREATE INDEX IF NOT EXISTS idx_nurseiq_attempts_unit_catalog_id
  ON public.nurseiq_attempts (unit_catalog_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'nurseiq_attempts_unit_catalog_id_fkey'
      AND conrelid = 'public.nurseiq_attempts'::regclass
  ) THEN
    ALTER TABLE public.nurseiq_attempts
      ADD CONSTRAINT nurseiq_attempts_unit_catalog_id_fkey
      FOREIGN KEY (unit_catalog_id)
      REFERENCES public.units_catalog(id)
      ON DELETE SET NULL;
  END IF;
END $$;
