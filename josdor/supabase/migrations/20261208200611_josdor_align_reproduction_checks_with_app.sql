-- Keep the reproduction form's selectable values aligned with database CHECK constraints.
-- The app allows pregnancy_result = pending while a pregnancy check is awaiting confirmation.
-- The app also records postpartum_check and pregnancy_loss events.
alter table public.josdor_breeding_events
  drop constraint if exists josdor_breeding_events_pregnancy_result_check,
  drop constraint if exists josdor_breeding_events_event_type_check;

alter table public.josdor_breeding_events
  add constraint josdor_breeding_events_pregnancy_result_check
    check (pregnancy_result = any (array['positive'::text, 'negative'::text, 'pending'::text])),
  add constraint josdor_breeding_events_event_type_check
    check (event_type = any (array[
      'heat'::text,
      'insemination'::text,
      'natural_mating'::text,
      'pregnancy_check'::text,
      'calving'::text,
      'postpartum_check'::text,
      'abortion'::text,
      'pregnancy_loss'::text,
      'dry_off'::text
    ]));
