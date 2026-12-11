-- Align fee-structure creator identity with the Campus Nexus user model.
-- created_by stores the authenticated auth.users.id, which maps to
-- consolidated_user_profiles_table.user_id (not the profile row's id).
begin;

alter table public.finance_fee_structure
  drop constraint if exists finance_fee_structure_created_by_fkey;

alter table public.finance_fee_structure
  add constraint finance_fee_structure_created_by_fkey
  foreign key (created_by)
  references public.consolidated_user_profiles_table(user_id)
  on update cascade
  on delete set null;

comment on column public.finance_fee_structure.created_by is
  'Supabase auth user UUID; references consolidated_user_profiles_table.user_id.';

commit;
