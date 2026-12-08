# JOSDOR implementation status

JOSDOR is being built as an isolated Expo / React Native / TypeScript application for Android and iOS. It shares the existing Supabase project but uses dedicated `josdor_*` tables. The Campus Nexus web application is not modified by this work.

## Implemented application workflows

- Native Android/iOS app shell, branding, email/password registration and sign-in.
- Supabase auth session persistence in Expo SecureStore.
- Farm creation through the `josdor_create_farm` RPC and owner membership.
- Overview dashboard with role-aware Super Admin control centre, live platform-wide totals, and farm-owner operational KPIs.
- Farm settings for default milk selling and purchase prices per litre (KES), connected to milk sales pricing defaults.
- Native calendar pickers for module date fields and clear save confirmations for operational records.
- Sales creation records invoices and routes initial payments through the sale-payment RPC so payment ledger and invoice balances stay aligned.
- Livestock register and per-animal morning / midday / evening milk recording.
- Daily task creation and completion.
- Offline SQLite queue and retry synchronization for milk and the additional operational module forms.
- Working CRUD workspaces for animal health, breeding/reproduction, feed records, expenses, customers, sales, payments (manual M-PESA reference capture), inventory, employees, assets, budgets and branches.
- Live report summary for milk, herd, expenses, sales/outstanding balances, health events and low-stock items.
- Farm data isolation and role-based write policies through Row Level Security; branch mutations are restricted to owners/admins/managers. Verified the JOSDOR tables have RLS enabled and policies present.
- Automated GitHub Actions validation workflow for TypeScript and Android/iOS Expo exports.

## Existing database coverage verified

The shared database already contains dedicated JOSDOR tables for farms, farm members, branches, animals, milk, tasks, health, breeding events, feed records, expenses, customers, sales, payments, inventory items/movements, employees, assets, budgets, documents, notifications and audit logs. The tables inspected in the current project have RLS enabled and policies present. Existing schemas were reused instead of adding duplicate tables.

## Latest farm intelligence expansion (version 1.2.8)

- Added database-driven, farm-member-specific alerts for heat detection, heat-cycle windows, pregnancy checks, calving preparation, veterinary follow-ups, milk-withdrawal review, low stock and abnormal milk-yield drops.
- Fixed notification de-duplication to deliver a separate alert row to each active farm member.
- Added a calf growth and body-condition workspace with weight history.
- Added feed ration plans with target group, ingredient summary, daily quantity and estimated per-animal cost.
- Added real-time refresh for milk history and module records, a notification inbox read action, and dashboard reproduction/feed-cost KPIs.
- Added seven-day milk production trend and operating cost-per-litre reporting.
- Added same-farm parentage and weight-record integrity checks, parent selectors and animal lifecycle status editing.
- Added vaccination/next-dose, asset maintenance and task due-date reminders.
- Added task due-date capture, customer receivables ageing and credit-limit monitoring. Sale creation and invoice edits now enforce configured customer credit limits transactionally.

## Remaining before a production-ready release

1. Complete animal profile lifecycle, movement, transfer, sale and mortality workflows; parentage validation is now enforced.
2. Add branch selection and branch-scoped reporting across every module.
3. Configure Expo/EAS project identity, push-token registration and a secured server-side scheduled push dispatcher. Local scheduled notifications and in-app realtime notification records are implemented; remote delivery when all apps are closed is not yet verified.
4. Add customer statements, ageing reports, credit-limit enforcement and customer account reconciliation.
5. Implement M-PESA Daraja STK Push, callback validation and reconciliation in Supabase Edge Functions. Requires the farm owner's Safaricom Daraja credentials, callback URL/domain and production shortcode/passkey; secrets must remain server-side.
6. Add push notification token registration, scheduled reminders and notification preferences. Requires Expo push configuration and deployment of scheduled server functions.
7. Add file retention/archiving policies and bulk document exports; individual file upload and signed access are implemented.
8. Add PDF/Excel exports, printable receipts and statements.
9. Extend staff invitations into temporary-password provisioning with mandatory first-login password change; complete user list, role editing, deactivation and per-module permissions.
10. Add exportable audit history, backup/restore runbook and scheduled data export.
11. Extend analytics with budgets versus actuals, savings, asset depreciation and audited profitability. Current milk trend and indicative operating cost/litre are available.
12. Add automated tests, device QA, accessibility, app icon/splash assets, release signing and store metadata.

## Build and release

- CI runs `npm install`, `npm run typecheck`, and Expo exports for Android and iOS.
- EAS preview profile is configured to produce an Android APK; production profiles are configured for Android and iOS.
- An APK/IPA is not considered released until a successful EAS build is completed and the output is installed and smoke-tested on real devices.
- iOS App Store/TestFlight distribution requires Apple Developer signing. EAS build credentials and an Expo project association may need to be configured.
- Daraja, push notification and storage secrets must never be embedded in the mobile bundle.
- Default currency is KES and farm timezone is Africa/Nairobi.
