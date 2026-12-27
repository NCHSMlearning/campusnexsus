-- Keep student clinical portfolio records linked to the institution's actual placement allocation.
begin;

alter table public.student_clinical_portfolio_entries
  add column if not exists institution_placement_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'student_clinical_portfolio_institution_placement_fk'
      and conrelid = 'public.student_clinical_portfolio_entries'::regclass
  ) then
    alter table public.student_clinical_portfolio_entries
      add constraint student_clinical_portfolio_institution_placement_fk
      foreign key (institution_placement_id)
      references public.institution_clinical_placements(id)
      on delete set null;
  end if;
end $$;

create index if not exists student_clinical_portfolio_institution_placement_idx
  on public.student_clinical_portfolio_entries(institution_id,institution_placement_id,entry_date desc);

create index if not exists institution_clinical_placements_student_period_idx
  on public.institution_clinical_placements(institution_id,student_id,start_date,end_date);

create or replace function public.validate_student_clinical_portfolio_placement()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_student_id uuid;
  v_placement public.institution_clinical_placements%rowtype;
  v_objective public.clinical_rotation_objectives%rowtype;
begin
  if new.institution_placement_id is null then
    raise exception 'A published clinical placement is required before submitting a clinical portfolio entry.';
  end if;

  select s.id into v_student_id
  from public.students s
  where s.user_id = new.student_id
    and s.institution_id = new.institution_id
  limit 1;

  if v_student_id is null then
    raise exception 'The signed-in account is not linked to a student record in this institution.';
  end if;

  select p.* into v_placement
  from public.institution_clinical_placements p
  where p.id = new.institution_placement_id
    and p.student_id = v_student_id
    and p.institution_id = new.institution_id
    and lower(coalesce(p.status,'')) not in ('cancelled','rejected')
  limit 1;

  if v_placement.id is null then
    raise exception 'The selected clinical placement is not assigned to this student.';
  end if;

  if (v_placement.start_date is not null and new.entry_date < v_placement.start_date)
     or (v_placement.end_date is not null and new.entry_date > v_placement.end_date) then
    raise exception 'The clinical entry date must fall within the assigned placement dates.';
  end if;

  if new.objective_id is not null then
    select o.* into v_objective
    from public.clinical_rotation_objectives o
    where o.id = new.objective_id
      and o.institution_id = new.institution_id
      and o.is_active = true
      and lower(trim(o.rotation_name)) = lower(trim(coalesce(v_placement.rotation_name,v_placement.department,'')))
      and lower(trim(o.program)) = lower(trim(coalesce(v_placement.programme,'')))
      and (o.block is null or trim(o.block) = '' or lower(trim(o.block)) = lower(trim(coalesce(v_placement.academic_period,''))))
    limit 1;

    if v_objective.id is null then
      raise exception 'The selected objective is not published for this assigned rotation.';
    end if;

    new.nck_form := v_objective.nck_form;
    new.nck_area := v_objective.nck_area;
  end if;

  new.rotation_name := coalesce(nullif(trim(v_placement.rotation_name),''),v_placement.department,'Clinical rotation');
  return new;
end;
$$;

drop trigger if exists student_clinical_portfolio_validate_placement
  on public.student_clinical_portfolio_entries;
create trigger student_clinical_portfolio_validate_placement
before insert or update of institution_id,student_id,institution_placement_id,objective_id,entry_date
on public.student_clinical_portfolio_entries
for each row execute function public.validate_student_clinical_portfolio_placement();

commit;
