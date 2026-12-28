# Campus Nexus Android App

Separate Android portal client. It is not the Campus Nexus Secure Exam Browser (CN-SEB).

- Android application ID: `co.ke.campusnexus.app`
- Installed app version is read from the Android package at runtime (`versionName` and `versionCode`). The latest available version is published separately in `/downloads/app-update.json`; do not use this README as the version source of truth.
- Opens the production Campus Nexus portal login over HTTPS and activates the native app navigation experience across supported role portals.
- Existing Supabase authentication and role-based portal authorization remain authoritative.
- Supports student, lecturer, institution administrator and superadmin portal routes available to the signed-in account.
- Secure examination lockdown remains a separate CN-SEB product.

The first CI APK is a debug-signed preview for installation and device testing. It is not a Play Store release. A production APK/AAB must be signed with the dedicated Campus Nexus release keystore stored in GitHub Actions secrets before public distribution.

## Android release rebuild

This documentation update triggers the signed production Android release workflow. The workflow calculates the next version and publishes the APK plus the checksum-verified in-app update manifest only after a successful build. A successful CI build is not a substitute for testing installation and launch on a physical Android device.
