-- Complete the existing Campus Nexus registration provisioning flow when a
-- verified Google OAuth user submits the registration form.
--
-- Google OAuth creates the Auth identity before the applicant completes the
-- form. registration.js later updates raw_user_meta_data with the same
-- registration_source and role fields used by the normal signUp path. Reuse
-- the existing SECURITY DEFINER provisioning function for that transition.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'on_campus_nexus_google_registration_completed'
      AND tgrelid = 'auth.users'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER on_campus_nexus_google_registration_completed
      AFTER UPDATE OF raw_user_meta_data ON auth.users
      FOR EACH ROW
      WHEN (
        NEW.raw_user_meta_data->>'registration_source' = 'campus_nexus_school_registration'
        AND OLD.raw_user_meta_data->>'registration_source' IS DISTINCT FROM NEW.raw_user_meta_data->>'registration_source'
      )
      EXECUTE FUNCTION public.handle_campus_nexus_auth_user_created();
  END IF;
END $$;
