-- Return the institution-targeting fields with student Online Learning assignments.
-- The secure RPC already scopes assignments, questions and submissions by v_institution_id.
-- Exposing the same academic scope lets the student UI show the programme cohort and period.
DO $$
DECLARE
  v_definition text;
  v_old text := '''unit_name'', a.unit_name,';
  v_new text := '''unit_name'', a.unit_name,
                        ''program'', a.program,
                        ''intake'', a.intake,
                        ''block'', a.block,';
BEGIN
  SELECT pg_get_functiondef('public.get_student_online_learning()'::regprocedure)
    INTO v_definition;

  IF position('''program'', a.program,' in v_definition) > 0
     AND position('''block'', a.block,' in v_definition) > 0 THEN
    RETURN;
  END IF;

  IF position(v_old in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not locate assignment academic-scope JSON fields in get_student_online_learning().';
  END IF;

  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END $$;
