-- Restrict branch changes to farm owners, admins and managers.
drop policy if exists josdor_branches_member_all on public.josdor_branches;
drop policy if exists josdor_branches_member_select on public.josdor_branches;
create policy josdor_branches_member_select on public.josdor_branches
for select to authenticated using (public.josdor_is_member(farm_id));
create policy josdor_branches_authorized_insert on public.josdor_branches
for insert to authenticated with check (public.josdor_has_role(farm_id,array['owner','admin','manager']));
create policy josdor_branches_authorized_update on public.josdor_branches
for update to authenticated using (public.josdor_has_role(farm_id,array['owner','admin','manager']))
with check (public.josdor_has_role(farm_id,array['owner','admin','manager']));
create policy josdor_branches_authorized_delete on public.josdor_branches
for delete to authenticated using (public.josdor_has_role(farm_id,array['owner','admin','manager']));
