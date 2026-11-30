-- Drop only exact duplicate, non-constraint indexes that had zero scans.
-- Preserve unique and constraint-backed indexes and actively used equivalents.

DROP INDEX IF EXISTS public.idx_consolidated_user_profiles_user_id;
DROP INDEX IF EXISTS public.idx_device_hash;
DROP INDEX IF EXISTS public.idx_attendance_status;
DROP INDEX IF EXISTS public.idx_attendance_student;
DROP INDEX IF EXISTS public.idx_proctoring_logs_timestamp;

ANALYZE public.consolidated_user_profiles_table;
ANALYZE public.device_registrations;
ANALYZE public.exam_attendance;
ANALYZE public.exam_proctoring_logs;
