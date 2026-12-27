-- Remove the earlier expression index now that student_id is required and the
-- column-based tenant/student/year/block/sheet unique index is active.
DROP INDEX IF EXISTS public.nck_marks_tenant_student_sheet_year_block_uidx;
