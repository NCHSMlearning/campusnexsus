-- Harden platform role-access management RPCs to run as the caller.
-- The institutions, audit-log and role-access table RLS policies already
-- authorize these operations exclusively for the Campus Nexus Platform Super Admin.
alter function public.platform_list_institution_role_access() security invoker;
alter function public.platform_set_institution_role_access(uuid,text,boolean) security invoker;
