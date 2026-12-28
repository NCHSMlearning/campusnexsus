-- Restrict farm notifications to their intended recipient and farm managers.
-- The previous permissive member SELECT policy exposed every notification in a farm
-- to every member, overriding the narrower recipient policy.
DROP POLICY IF EXISTS josdor_notifications_member_select ON public.josdor_notifications;
DROP POLICY IF EXISTS josdor_notifications_recipient_select ON public.josdor_notifications;
CREATE POLICY josdor_notifications_recipient_or_manager_select
ON public.josdor_notifications
FOR SELECT
TO authenticated
USING (
  josdor_is_super_admin()
  OR recipient_user_id = (SELECT auth.uid())
  OR josdor_has_role(farm_id, ARRAY['owner','admin','manager']::text[])
);

-- A recipient may mark only their own notification as read. Farm managers and
-- super-admins retain operational oversight and notification management.
DROP POLICY IF EXISTS josdor_notifications_authorized_update ON public.josdor_notifications;
CREATE POLICY josdor_notifications_recipient_or_manager_update
ON public.josdor_notifications
FOR UPDATE
TO authenticated
USING (
  josdor_is_super_admin()
  OR recipient_user_id = (SELECT auth.uid())
  OR josdor_has_role(farm_id, ARRAY['owner','admin','manager']::text[])
)
WITH CHECK (
  josdor_is_super_admin()
  OR recipient_user_id = (SELECT auth.uid())
  OR josdor_has_role(farm_id, ARRAY['owner','admin','manager']::text[])
);
