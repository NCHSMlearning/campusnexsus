-- Portfolio entries intentionally reference auth.users(id), while placements reference students(id).
-- Bridge those identifiers through students.user_id and enforce the same assigned placement.
drop policy if exists "clinical entries student create own" on public.student_clinical_portfolio_entries;
drop policy if exists "clinical entries student read own" on public.student_clinical_portfolio_entries;
drop policy if exists "clinical entries student update own drafts" on public.student_clinical_portfolio_entries;

create policy "clinical entries student create own"
on public.student_clinical_portfolio_entries
for insert to authenticated
with check (
  student_id = auth.uid()
  and institution_id = coalesce(
    (select p.institution_id from public.profiles p where p.id = auth.uid()),
    (select s.institution_id from public.students s where s.user_id = auth.uid())
  )
  and exists (
    select 1
    from public.students s
    join public.institution_clinical_placements cp
      on cp.student_id = s.id
     and cp.institution_id = s.institution_id
    where s.user_id = auth.uid()
      and s.institution_id = student_clinical_portfolio_entries.institution_id
      and cp.id = student_clinical_portfolio_entries.institution_placement_id
      and lower(coalesce(cp.status,'')) not in ('cancelled','rejected')
  )
  and status in ('draft','submitted')
);

create policy "clinical entries student read own"
on public.student_clinical_portfolio_entries
for select to authenticated
using (
  student_id = auth.uid()
  and institution_id = coalesce(
    (select p.institution_id from public.profiles p where p.id = auth.uid()),
    (select s.institution_id from public.students s where s.user_id = auth.uid())
  )
);

create policy "clinical entries student update own drafts"
on public.student_clinical_portfolio_entries
for update to authenticated
using (
  student_id = auth.uid()
  and institution_id = coalesce(
    (select p.institution_id from public.profiles p where p.id = auth.uid()),
    (select s.institution_id from public.students s where s.user_id = auth.uid())
  )
  and status in ('draft','returned')
)
with check (
  student_id = auth.uid()
  and institution_id = coalesce(
    (select p.institution_id from public.profiles p where p.id = auth.uid()),
    (select s.institution_id from public.students s where s.user_id = auth.uid())
  )
  and status in ('draft','submitted','returned')
);
