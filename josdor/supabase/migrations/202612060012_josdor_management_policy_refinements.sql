-- JOSDOR management access refinements.
drop policy if exists josdor_farms_select_member on public.josdor_farms;
create policy josdor_farms_select_member on public.josdor_farms for select to authenticated
using(public.josdor_is_super_admin() or public.josdor_is_member(id));

drop policy if exists josdor_vendor_collections_member_read on public.josdor_vendor_collections;
create policy josdor_vendor_collections_member_read on public.josdor_vendor_collections for select to authenticated
using(public.josdor_is_super_admin() or public.josdor_is_member(josdor_vendor_collections.farm_id)
 or exists(select 1 from public.josdor_vendors v where v.id=josdor_vendor_collections.vendor_id and v.user_id=auth.uid()));

drop policy if exists josdor_vendor_collections_authorized_insert on public.josdor_vendor_collections;
create policy josdor_vendor_collections_authorized_insert on public.josdor_vendor_collections for insert to authenticated
with check(public.josdor_is_super_admin() or public.josdor_can_manage_farm(josdor_vendor_collections.farm_id)
 or exists(select 1 from public.josdor_vendors v where v.id=josdor_vendor_collections.vendor_id and v.farm_id=josdor_vendor_collections.farm_id and v.user_id=auth.uid()));

drop policy if exists josdor_vendor_settlements_manager_read on public.josdor_vendor_settlements;
create policy josdor_vendor_settlements_manager_read on public.josdor_vendor_settlements for select to authenticated
using(public.josdor_is_super_admin() or public.josdor_can_manage_farm(josdor_vendor_settlements.farm_id)
 or exists(select 1 from public.josdor_vendors v where v.id=josdor_vendor_settlements.vendor_id and v.user_id=auth.uid()));
