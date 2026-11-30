-- Session heartbeat updates are high-frequency operational telemetry.
-- Keep auditing inserts, deletes, and meaningful session changes, but do not
-- create a full audit_logs row for a heartbeat-only refresh.
DROP TRIGGER IF EXISTS audit_system_changes ON public.live_exam_sessions;

CREATE TRIGGER audit_system_changes_insert
AFTER INSERT ON public.live_exam_sessions
FOR EACH ROW EXECUTE FUNCTION public.capture_system_audit_log('System');

CREATE TRIGGER audit_system_changes_delete
AFTER DELETE ON public.live_exam_sessions
FOR EACH ROW EXECUTE FUNCTION public.capture_system_audit_log('System');

CREATE TRIGGER audit_system_changes_update
AFTER UPDATE ON public.live_exam_sessions
FOR EACH ROW
WHEN ((to_jsonb(OLD) - 'last_heartbeat') IS DISTINCT FROM (to_jsonb(NEW) - 'last_heartbeat'))
EXECUTE FUNCTION public.capture_system_audit_log('System');

-- Attendance history records inserts and real status transitions only.
DROP TRIGGER IF EXISTS attendance_changes_log ON public.exam_attendance;

CREATE TRIGGER attendance_changes_log_insert
AFTER INSERT ON public.exam_attendance
FOR EACH ROW EXECUTE FUNCTION public.log_attendance_changes();

CREATE TRIGGER attendance_changes_log_status_update
AFTER UPDATE OF status ON public.exam_attendance
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.log_attendance_changes();
