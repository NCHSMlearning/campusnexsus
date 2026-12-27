-- Column-based conflict target used by PostgREST upserts across NCK admin surfaces.
-- Existing composite duplicates were checked before adding this index.
CREATE UNIQUE INDEX IF NOT EXISTS nck_marks_tenant_user_sheet_year_block_uidx
  ON public.nck_marks (institution_id, student_id, academic_year, block, subject_name);
