# Campus Nexus native-client migration

This directory is the React Native / Expo implementation of the existing Campus Nexus mobile product. It is **not a second product**. It retains the existing Android package and iOS bundle identifiers: `co.ke.campusnexus.app`.

The current Capacitor package remains the production fallback while the native client is migrated and validated. Do not replace the current APK or update feed until:
- native authentication supports the existing account identifiers, institution scoping, roles and MFA;
- native role-based dashboards and core workflows are implemented;
- Android signing is confirmed to use the same release key as existing installations;
- the version code is incremented above the currently published 127;
- native builds, regression tests and physical-device upgrade tests pass.

## First migration slice

- React Native entry point and native institution-code gate.
- Direct Supabase RPC call to `resolve_institution_registration_context`.
- Supabase session storage adapter backed by Expo SecureStore.
- No website iframe, browser portal or HTML login is used by this native screen.

## Development

Copy `.env.example` to `.env` and supply the existing Supabase project URL and publishable key. Never place service-role credentials in the mobile app.

```sh
cd campus-nexus-app/native
npm install
npx expo start
```

The next slice is native sign-in with the existing username/email/staff-ID resolution, institution checks, role access and MFA behavior. Do not create a parallel auth model or bypass existing RLS.
