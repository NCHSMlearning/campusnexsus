# JOSDOR Farm — Android and iOS

JOSDOR is a cross-platform native farm operations application built with Expo, React Native and TypeScript. It uses the existing Campus Nexus Supabase project while keeping farm data in dedicated `josdor_*` tables. It does not change the Campus Nexus web application.

## Current workflows

- Email/password account registration and sign-in with secure persisted sessions.
- Create a farm workspace.
- Register cattle and record milk by animal and milking session.
- Create and complete daily farm tasks.
- Record animal health and veterinary events.
- Record heat, insemination, pregnancy checks and calving events.
- Capture feed usage and cost.
- Record farm expenses.
- Register customers and capture sales.
- Record cash, bank and M-PESA reference payments; allocate customer payments to invoices and update outstanding balances.
- Create in-app reminders and schedule local device notifications for heat cycles, pregnancy checks, calving, health follow-ups, withdrawal review, vaccination due dates, maintenance, tasks, low stock and milk-yield alerts.
- Maintain inventory items, employees, farm assets, budgets and branches.
- Track stock purchases, issues and wastage with atomic stock-balance updates.
- Upload animal photographs and farm PDFs to private, farm-scoped storage.
- Review farm audit history for operational changes.
- View live summary reports, seven-day milk trends, indicative cost per litre, feed spend, reproduction KPIs and customer receivables ageing.
- Track calf weights, body condition, parentage and feed ration plans.
- Queue operational records locally while offline and sync when connectivity returns.

## Development

Requirements: Node.js 22 or later and npm.

```bash
cd josdor
npm install
npx expo start
```

Use the supplied `.env.example` for optional environment overrides. The public Supabase publishable/anon key is suitable for the mobile client because Row Level Security protects the data. Never add a Supabase service-role key to the app.

## Validation

GitHub Actions runs:

```bash
npm install
npm run typecheck
npx expo export --platform android --output-dir ../josdor-export-android
npx expo export --platform ios --output-dir ../josdor-export-ios
```

## Native builds

- Android preview APK: `eas build --platform android --profile preview`
- Android production AAB: `eas build --platform android --profile production`
- iOS production: `eas build --platform ios --profile production`

EAS project association and signing credentials must be configured before native builds can be released. iOS App Store/TestFlight distribution requires Apple Developer signing.

## External services requiring credentials

Safaricom Daraja STK Push and callbacks, scheduled push notifications, private file storage and cloud backup need server-side functions and provider credentials. Do not put these secrets in `EXPO_PUBLIC_*` variables or the mobile binary.

See [IMPLEMENTATION_STATUS.md](./IMPLEMENTATION_STATUS.md) for the feature completion and release checklist.


Android release builds use a Google-hosted Maven Central mirror as a fallback to reduce Maven Central HTTP 429 rate-limit failures.


### Notifications

JOSDOR stores operational alerts in `josdor_notifications`, delivers in-app updates through Supabase Realtime, and schedules local device notifications for future reminders when the user grants notification permission. The background email dispatcher is currently intentionally disabled; automated email and remote push delivery must not be treated as active until their provider credentials, scheduled dispatcher and end-to-end delivery are configured and tested. Keep provider secrets server-side in Supabase and never embed them in the mobile app.
