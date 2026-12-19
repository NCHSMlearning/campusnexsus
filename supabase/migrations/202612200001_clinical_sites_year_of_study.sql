-- Clinical site academic eligibility: scope each site to a student's current year of study.
ALTER TABLE public.clinical_names
  ADD COLUMN IF NOT EXISTS year_of_study integer;

COMMENT ON COLUMN public.clinical_names.year_of_study IS
  'Student academic year (1-based) required for clinical attendance eligibility.';
