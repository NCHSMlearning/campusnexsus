# Campus Nexus native migration map

The native application is a parallel React Native implementation of the existing Campus Nexus website. The website remains in service and is not replaced or modified by native screen work.

## Source-of-truth rules
- Existing Campus Nexus Supabase project, authentication, tenant IDs, RLS, RPCs, storage and Edge Functions remain authoritative.
- Never duplicate user or academic data in a native-only database.
- Never use service-role credentials in the mobile bundle.
- Each native module must be mapped to its existing web route, data sources, RPCs, Edge Functions, role checks and tenant policies before implementation.
- Do not mark a module complete until its read/write workflows, validation, errors, empty states and role/tenant isolation are tested.

## Running it

```bash
npm ci
npm run typecheck && npm test
npx expo run:android
```

Builds default to a separate identity, "Campus Nexus Preview" (`co.ke.campusnexus.app.preview`), so they
install beside the published app. `APP_VARIANT=production` selects the published identity and needs the release key.
Since 3.15.0 this native app is the official download: `main` releases it when the version in `package.json` changes.
Every push touching this directory builds a self-contained APK; only `main` updates the
preview download (GitHub release `campus-nexus-preview`).

## Native implementation inventory

"Built" means implemented and exercised against a mocked backend. Acceptance with real test accounts on a phone is still required.

| Module | Web source | Status |
|---|---|---|
| Institution choice, sign-in, authenticator code, screen lock | js/login scripts | Built |
| Student home, announcements | js/dashboard.js | Built |
| Timetable (student and lecturer) | js/dashboard.js | Built |
| Units, assignments, resources | js/resources.js, js/online-learning.js, js/unit-registration.js | Built, including sending work and normal registration |
| Unit marks and exam results | js/exams.js, js/academic-reports.js | Built, released results only |
| Fees and payments | js/student-finance.js | Built: M-Pesa, bank transfer reports, fee structure, clearance, receipts and statement |
| Attendance history | js/attendance.js | Built, read only |
| Support tickets | support RPC | Built |
| Attendance check-in | js/attendance.js | Opens the web portal (camera, averaged GPS and device lock still to port) |
| Notifications and class reminders | none | Built; the phone checks about every 30 minutes, no push service |
| App updates (preview build) | none | Built; reads `update.json` from the `campus-nexus-preview` release |
| Sitting exams, retake registration, session reports, bank transfers | student portal | Opens the web portal |
| Staff overviews: teaching, department, fee collection, institution counts, student balances | staff portals | Built, read only |
| Mark entry, HOD approvals, finance office, institution admin, superadmin, research | staff portals | Opens the web portal |

## Before replacing the published app

1. Accept the preview on real Android and iOS phones with a test account for each role.
2. Port attendance check-in, which students use daily.
3. Build with `APP_VARIANT=production`, a version code above the published one, and the release key.
| Calendar, NCK scores, hostel, exam and lecture cards, academic report, NurseIQ college practice | student portal | Built |
| Session reporting, graduation documents, location check-in, reviews, blog | student portal | Opens the web portal |
| NurseIQ learner accounts, NCLEX, FQE and NCK courses, trial, superadmin manager | new | Built. Needs migration 20261229090000. M-Pesa payment not built |
| Superadmin dashboard: figures, institutions, users, NurseIQ | platform/superadmin.html | Built |
| Colour themes, light and dark, college colours, app lock kept per account, in-app notifications | app only | Built |
| Resources opened in the app (PDF, image, video, audio, read aloud), assignments, exam and class details | student portal | Built. Office files use Microsoft's viewer, as the portal does |
| NurseIQ college practice: points and progress shared with the website | student portal | Built |
| NurseIQ learner progress | new | Kept in `user_progress` on the account |
| Earlier exam and lecture cards, edit profile, fingerprint sign-in | student portal and app | Built |
