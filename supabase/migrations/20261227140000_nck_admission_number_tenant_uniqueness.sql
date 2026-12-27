-- Admission-number uniqueness is also tenant and cohort scoped.
CREATE UNIQUE INDEX IF NOT EXISTS nck_marks_tenant_admission_sheet_year_block_uidx
  ON public.nck_marks (
    institution_id,
    academic_year,
    block,
    subject_name,
    upper(trim(admission_number))
  )
  WHERE institution_id IS NOT NULL AND admission_number IS NOT NULL;
