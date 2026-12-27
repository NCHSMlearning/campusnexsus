-- Initial ownership policy migration. The follow-up migration aligns this with the
-- existing student_clinical_portfolio_entries.student_id -> auth.users(id) foreign key.
drop policy if exists "clinical entries student create own" on public.student_clinical_portfolio_entries;
drop policy if exists "clinical entries student read own" on public.student_clinical_portfolio_entries;
drop policy if exists "clinical entries student update own drafts" on public.student_clinical_portfolio_entries;

create policy "clinical entries student create own"
on public.student_clinical_portfolio_entries
for insert to authenticated
with check (
  institution_id = coalesce(
    (select p.institution_id from public.profiles p where p.id = auth.uid()),
    (select s.institution_id from public.students s where s.user_id = auth.uid())
  )
  and exists (
    select 1 from public.students s
    where s.id = student_clinical_portfolio_entries.student_id
      and s.user_id = auth.uid()
      and s.institution_id = student_clinical_portfolio_entries.institution_id
  )
  and status in ('draft','submitted')
  and exists (
    select 1 from public.institution_clinical_placements cp
    where cp.id = student_clinical_portfolio_entries.institution_placement_id
      and cp.student_id = student_clinical_portfolio_entries.student_id
      and cp.institution_id = student_clinical_portfolio_entries.institution_id
      and lower(coalesce(cp.status,'')) not in ('cancelled','rejected')
  )
);

create policy "clinical entries student read own"
on public.student_clinical_portfolio_entries
for select to authenticated
using (
  institution_id = coalesce(
    (select p.institution_id from public.profiles p where p.id = auth.uid()),
    (select s.institution_id from public.students s where s.user_id = auth.uid())
  )
  and exists (
    select 1 from public.students s
    where s.id = student_clinical_portfolio_entries.student_id
      and s.user_id = auth.uid()
      and s.institution_id = student_clinical_portfolio_entries.institution_id
  )
);

create policy "clinical entries student update own drafts"
on public.student_clinical_portfolio_entries
for update to authenticated
using (
  institution_id = coalesce(
    (select p.institution_id from public.profiles p where p.id = auth.uid()),
    (select s.institution_id from public.students s where s.user_id = auth.uid())
  )
  and exists (
    select 1 from public.students s
    where s.id = student_clinical_portfolio_entries.student_id
      and s.user_id = auth.uid()
      and s.institution_id = student_clinical_portfolio_entries.institution_id
  )
  and status in ('draft','returned')
)
with check (
  institution_id = coalesce(
    (select p.institution_id from public.profiles p where p.id = auth.uid()),
    (select s.institution_id from public.students s where s.user_id = auth.uid())
  )
  and exists (
    select 1 from public.students s
    where s.id = student_clinical_portfolio_entries.student_id
      and s.user_id = auth.uid()
      and s.institution_id = student_clinical_portfolio_entries.institution_id
  )
  and status in ('draft','submitted','returned')
);
