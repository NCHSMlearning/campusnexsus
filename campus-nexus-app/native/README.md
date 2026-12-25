# Campus Nexus native Android app

This is the React Native / Expo implementation of the Campus Nexus mobile product. It retains the production Android package and iOS bundle identifiers: `co.ke.campusnexus.app`. The login and institution-gate screens use React Native controls; this is not a WebView wrapper.

## Current milestone

- Native three-digit institution-code gate.
- Native username/email and password form.
- Existing Campus Nexus Supabase authentication and arithmetic challenge.
- Server-side authenticator-code verification through `native-verify-totp`.
- SecureStore-backed Supabase session persistence.
- Session restoration revalidates the account and institution and refuses to restore a session without a completed native MFA marker.
- The authenticated landing page is still a migration placeholder. Student, lecturer, HOD, institutional-admin and superadmin dashboards and workflows are not yet native implementations.

## Backend deployment required for MFA

Before testing accounts with authenticator MFA enabled, deploy the backend migration and Edge Function to the existing Campus Nexus Supabase project:

```sh
supabase db push
supabase functions deploy native-verify-totp
```

The Edge Function uses the existing Supabase environment variables and reads the authenticator secret only with its service-role client. The mobile client receives only a verification result. The migration creates a private server-only attempt table; do not grant `anon` or `authenticated` access to it. Do not put the service-role key in the app.

## Release safety

The Capacitor APK remains the production fallback while the React Native candidate is validated. Do not replace the public APK or update the public update manifest until:
- the MFA migration and Edge Function are deployed;
- institution-code, password, username, MFA, session restore and logout flows pass on physical devices;
- student, lecturer, HOD, institutional-admin and superadmin native dashboards and core workflows are implemented and tested;
- the APK is signed with the same release key as existing installations;
- package identity remains `co.ke.campusnexus.app`;
- upgrade tests pass on devices with the currently published app.

Candidate version: 2.3.7, versionCode 132. The dedicated workflow uploads a test artifact only; it does not publish or replace the production download.

## Development

Copy `.env.example` to `.env` and supply the existing Supabase project URL and public publishable key. Never place service-role credentials in the mobile app.

```sh
cd campus-nexus-app/native
npm install
npx expo start
```
