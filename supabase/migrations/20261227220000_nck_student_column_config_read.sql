DO $policy$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='institution_nck_column_configs'
      AND policyname='institution_nck_column_configs_student_select'
  ) THEN
    CREATE POLICY institution_nck_column_configs_student_select
      ON public.institution_nck_column_configs
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.consolidated_user_profiles_table p
          WHERE p.user_id = auth.uid()
            AND p.institution_id = institution_nck_column_configs.institution_id
            AND lower(coalesce(p.role,'')) = 'student'
            AND lower(coalesce(p.status,'')) = 'approved'
        )
      );
  END IF;
END;
$policy$;