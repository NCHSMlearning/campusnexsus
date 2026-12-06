# JOSDOR Farm mobile application

Standalone Expo / React Native application housed in the Campus Nexus monorepository.

## Run locally
1. Install Node.js LTS and Expo tooling.
2. `cd josdor && npm install`
3. Copy `.env.example` to `.env` and configure the existing Campus Nexus Supabase project URL and public anon/publishable key.
4. `npx expo start`

## Build Android APK
Configure EAS Build, then run `eas build -p android --profile preview` (APK profile to be added to eas.json).

## Architecture
- Independent mobile app entry point and scheme (`josdor://`).
- Shared Campus Nexus Supabase project, with JOSDOR-specific tables and RLS.
- Local SQLite queue is the foundation for offline capture; cloud sync is enabled only after authenticated farm membership is established.
- Never put a Supabase service-role key in this app.

## Scope
The first vertical slice provides native navigation and dashboard shell. Animal registration, milk capture, health, breeding, feeds, sales, accounting, M-PESA, inventory, staff, reporting, attachments, reminders and multi-branch operations are implemented incrementally.
