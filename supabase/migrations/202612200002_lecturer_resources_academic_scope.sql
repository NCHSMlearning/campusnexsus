-- Lecturer resources must carry the same academic-year scope used by the Student Resources portal.
-- Safe for existing installations and preserves all previously uploaded resources.
ALTER TABLE public.resources
  ADD COLUMN IF NOT EXISTS year_of_study text;

COMMENT ON COLUMN public.resources.year_of_study IS
  'Institution-configured academic year of study (for example Year 1); used to scope resources to the correct student cohort.';

CREATE INDEX IF NOT EXISTS resources_institution_program_year_scope_idx
  ON public.resources (institution_id, target_program, year_of_study);
