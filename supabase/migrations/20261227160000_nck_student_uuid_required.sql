-- Every NCK record must reference the authenticated profile UUID.
-- Live data was checked before applying this constraint: zero NULL student_id values.
ALTER TABLE public.nck_marks
  ALTER COLUMN student_id SET NOT NULL;
