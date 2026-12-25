# Campus Nexus native Android app

This is the React Native / Expo implementation of the existing Campus Nexus mobile product. It keeps the production Android package and iOS bundle identifiers: `co.ke.campusnexus.app`. It is a native app, not a WebView wrapper and not a second product.

## Native login-first milestone

The React Native entry point opens the institution-code gate, then the native Campus Nexus sign-in screen. The login flow uses the existing Supabase project and existing authentication endpoints/RPCs, checks institution membership and account status, supports username/email sign-in and the existing authenticator-code step, and stores the Supabase session through Expo SecureStore.

The authenticated landing screen is deliberately a migration placeholder. Native student, lecturer, institutional-admin and superadmin dashboards are not yet represented as complete workflows.

## Release safety

The Capacitor APK remains the production fallback while the React Native candidate is validated. Do not replace the public APK or update manifest until:
- the native login and MFA flow is regression-tested against existing accounts and institution codes;
- native role dashboards and core workflows are implemented;
- the APK is signed with the same release key as existing installations;
- the Android package remains `co.ke.campusnexus.app`;
- the candidate version code is greater than the currently published version code 131;
- physical-device upgrade tests pass.

The first React Native candidate is version 2.3.7, versionCode 132. The dedicated workflow uploads a test artifact only; it does not publish or replace the production download.

## Development

Copy `.env.example` to `.env` and supply the existing Supabase project URL and public publishable key. Never place service-role credentials in the mobile app.

```sh
cd campus-nexus-app/native
npm install
npx expo start
```
