alter table public.clinical_rotation_objectives
  add column if not exists intake_year text;

create index if not exists idx_clinical_rotation_objectives_intake_scope
  on public.clinical_rotation_objectives (institution_id, program, intake_year, block, rotation_name)
  where is_active = true;

comment on column public.clinical_rotation_objectives.intake_year is
  'Optional cohort intake year. NULL denotes legacy/shared objectives available to all intakes for the matching programme, block and rotation.';
