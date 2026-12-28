# Campus Nexus native application

This is the React Native / Expo client for the existing Campus Nexus mobile product. It is not a second product and it retains the existing Android application ID and iOS bundle identifier: `co.ke.campusnexus.app`.

## Implemented native foundation

- Institution-code gate using the existing `resolve_institution_registration_context` RPC.
- Existing Campus Nexus sign-in, username/email/staff-ID resolution, arithmetic challenge and TOTP verification.
- Secure Supabase session persistence using Expo SecureStore.
- Session, user, role and institution revalidation before workspace access.
- Student home, profile and native bottom navigation.
- Native LMS workspace for approved units, protected view-only PDF/image resources, assignments with question and document submission, announcements and timetable entries.
- Native examination dashboard with published schedule, attempt history and institution-gated examination login.
- Native Nurse IQ FQE question-bank practice, institution-published clinical objectives, scoring and attempt persistence.

## Production migration safety

The current Capacitor package remains the production fallback while the React Native client is migrated and validated. Do not replace the current APK or update feed until:

- native authentication and all role-based access flows pass end-to-end tests;
- LMS resources, assignments and submissions work with the existing RLS policies;
- secure examination entry and proctoring are validated on physical Android devices;
- Nurse IQ FQE, skills and clinical tracks are validated against the institution's approved content;
- Android signing is confirmed to use the same release key as existing installations;
- the version code is incremented above the currently published version;
- native builds, regression tests and physical-device upgrade tests pass.

## Development

Copy `.env.example` to `.env` and supply the existing Supabase project URL and publishable key. Never place service-role credentials in the mobile app.

```sh
cd campus-nexus-app/native
npm install
npm run typecheck
npx expo start
```

The native application must continue using the existing Campus Nexus Supabase project, institutional tenant boundaries, role checks, portal availability settings and RLS policies. Do not create a parallel authentication model or bypass existing access controls.
