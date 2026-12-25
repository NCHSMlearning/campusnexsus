# Campus Nexus native Android app

The React Native / Expo application is a native mobile client, not a WebView wrapper. Its institution gate, authentication, dashboard shell, workspace navigation and student overview are rendered with React Native components.

## Implemented in this milestone

- Native three-digit institution-code gate.
- Native username/email and password form with server-issued arithmetic challenge.
- Existing Campus Nexus Supabase authentication.
- Server-side authenticator-code verification through `native-verify-totp`.
- SecureStore-backed Supabase session persistence and explicit MFA completion marker.
- Session restoration revalidates the authenticated user, institution membership, profile status and MFA marker.
- Role-aware native dashboard navigation for student, lecturer, HOD, institution administrator and superadmin.
- Student overview reads the existing finance, attendance, timetable, exam, unit-registration and announcement records from Supabase. Each data section fails independently and shows unavailable states rather than invented values.
- Workspace cards are role-scoped. A card that is not yet migrated is explicitly labelled as in development; it does not pretend the web workflow is native.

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
- all five role dashboards and their core workflows are implemented and tested natively;
- the APK is signed with the same release key as existing installations;
- package identity remains `co.ke.campusnexus.app`;
- upgrade tests pass on devices with the currently published app.

Candidate version: 2.3.7, versionCode 132. The dedicated workflow uploads a candidate artifact only; it does not publish or replace the production download.

## Development

Copy `.env.example` to `.env` and supply the existing Supabase project URL and public publishable key. Never place service-role credentials in the mobile app.

```sh
npm install
npx expo start
```
