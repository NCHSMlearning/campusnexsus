create or replace function public.josdor_is_super_admin()
returns boolean language sql stable security definer set search_path=public,auth,pg_temp
as $$ select coalesce((auth.jwt()->'app_metadata'->>'josdor_role')='super_admin',false)
 or exists(select 1 from public.josdor_user_profiles p where p.user_id=auth.uid() and p.account_type='super_admin' and p.is_active); $$;

-- Give authenticated JOSDOR super administrators platform-wide operational access.
-- This deliberately centralizes the override so existing RLS policies remain enforced for everyone else.
create or replace function public.josdor_is_member(p_farm_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp
as $$ select public.josdor_is_super_admin() or exists(
  select 1 from public.josdor_farm_members m
  where m.farm_id=p_farm_id and m.user_id=auth.uid() and m.is_active
); $$;

create or replace function public.josdor_has_role(p_farm_id uuid,p_roles text[])
returns boolean language sql stable security definer set search_path=public,pg_temp
as $$ select public.josdor_is_super_admin() or exists(
  select 1 from public.josdor_farm_members m
  where m.farm_id=p_farm_id and m.user_id=auth.uid() and m.is_active and m.role=any(p_roles)
); $$;

create or replace function public.josdor_can_manage_farm(p_farm_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp
as $$ select public.josdor_is_super_admin() or public.josdor_has_role(p_farm_id,array['owner','admin','manager']); $$;

revoke all on function public.josdor_is_member(uuid) from public;
revoke all on function public.josdor_has_role(uuid,text[]) from public;
revoke all on function public.josdor_can_manage_farm(uuid) from public;
grant execute on function public.josdor_is_member(uuid) to authenticated;
grant execute on function public.josdor_has_role(uuid,text[]) to authenticated;
grant execute on function public.josdor_can_manage_farm(uuid) to authenticated;
