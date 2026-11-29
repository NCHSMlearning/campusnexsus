# Campus Nexus Native Android

This is the native Android client workstream, separate from the existing Capacitor app and separate from the sign-in/authentication workstream.

## What is included

- Kotlin Android application using Jetpack Compose and Navigation Compose.
- Native bottom navigation on phones and a navigation rail on wider screens.
- Role-aware workspace shell for student, lecturer, institution administrator and superadmin.
- Native Home, Learning, Exams, Services and More destinations.
- Scrollable native content and adaptive layouts.
- A small launch-context contract for the authentication workstream:
  - `campus_nexus_role`
  - `campus_nexus_user_name`
  - `campus_nexus_institution_name`

## Explicitly out of scope

This project does not implement or modify sign-in, passwords, PIN, fingerprint/biometrics, session persistence, logout, or authentication policy. Those remain in the separate authentication workstream.

## Preview installation

The CI debug build uses application ID `co.ke.campusnexus.app.nativepreview` so it can be installed alongside the current Campus Nexus app without replacing it. This is a real native Android build, not a WebView or iframe wrapper.

The production application ID remains `co.ke.campusnexus.app` in the release build configuration. Before production rollout, the native app must be integrated with the separately maintained secure session handoff, signed with the existing production keystore, assigned a version code above the latest published release, and tested on physical devices.

## Build locally

Use JDK 17, Android SDK 35 and Gradle 8.11.1:

```bash
cd native-android
gradle lintDebug testDebugUnitTest assembleDebug
```
