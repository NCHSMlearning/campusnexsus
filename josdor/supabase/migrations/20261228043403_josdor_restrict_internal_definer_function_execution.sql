-- Internal JOSDOR trigger routines must not be exposed as RPCs.
-- Trigger execution continues to work; privileges are checked when triggers are created.
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_asset_service_reminder() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_audit_row_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_health_reminder_intelligence() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_low_stock_intelligence() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_milk_drop_intelligence() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_reproduction_event_intelligence() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_task_due_reminder() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_validate_farm_references() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_validate_sale_credit_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_write_audit_log() FROM PUBLIC, anon, authenticated;

-- Notification fan-out is an internal helper called by trusted trigger routines.
-- Direct authenticated invocation could otherwise generate notifications for another farm.
REVOKE ALL PRIVILEGES ON FUNCTION public.josdor_emit_farm_notification(uuid,text,text,text,text,uuid,timestamp with time zone,text) FROM PUBLIC, anon, authenticated;
