-- Match objective block labels to student academic period labels such as "Year 2 - Semester 2".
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
  where s.user_id = new.student_id and s.institution_id = new.institution_id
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
      and (o.block is null or trim(o.block) = ''
        or position(lower(trim(o.block)) in lower(trim(coalesce(v_placement.academic_period,'')))) > 0
        or position(lower(trim(coalesce(v_placement.academic_period,''))) in lower(trim(o.block))) > 0)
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
