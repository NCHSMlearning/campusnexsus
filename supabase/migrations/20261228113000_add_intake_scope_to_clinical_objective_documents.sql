alter table public.clinical_rotation_objective_documents
  add column if not exists intake_year text;

create index if not exists idx_clinical_rotation_objective_documents_cohort
  on public.clinical_rotation_objective_documents
  (institution_id, program, intake_year, block, rotation_name);

comment on column public.clinical_rotation_objective_documents.intake_year is
  'Student intake cohort targeted by this source document; NULL denotes a legacy/shared document.';
