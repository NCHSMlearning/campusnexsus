-- The admission number format is set with "Admission numbers" in the institution
-- admin (table institution_admission_formats, migration
-- institution_admission_number_formats). Remove the duplicate setting added by mistake.
-- suggest_admission_number was restored to that migration's version.
drop function if exists public.set_admission_number_format(uuid, text);
drop function if exists public.get_admission_number_format(uuid);
alter table public.institutions drop column if exists admission_number_format;
