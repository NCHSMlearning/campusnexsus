-- The nck_marks guard trigger evaluates private-schema permission helpers
-- for authenticated lecturer requests. Grant schema lookup only; retain the
-- existing function EXECUTE grants and all table RLS policies.
GRANT USAGE ON SCHEMA private TO authenticated;
