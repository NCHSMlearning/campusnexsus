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
4. Add customer statements, receivables ageing reports and customer account reconciliation. Customer credit-limit enforcement is implemented in the sale creation and sale-edit database guards.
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


## Production audit and repairs — 28 December 2026

The following repairs were applied to the production database and source repository:

- **Notification privacy:** removed the permissive farm-member-wide notification read policy. A user can now read and update their own notifications; farm owners, admins, managers and platform super-admins retain oversight. The matching migration is `20261228031042_josdor_notification_recipient_isolation.sql`.
- **Financial integrity:** invoice paid balances and status can no longer be edited directly through the REST table API; audited payment/reversal RPCs own those changes. Invoice edits recalculate status, and a total cannot be reduced below recorded payments. Migrations: `20261228031633_josdor_protect_sale_payment_fields.sql` and `20261228031724_josdor_prevent_invoice_total_below_paid.sql`. Both the blocked direct-write paths and the valid payment/edit RPC paths were tested inside rolled-back database transactions.
- **Account administration:** fixed platform-account pagination (100-user pages were previously treated as complete at 1000), removed the unsupported super-admin account-type choice from ordinary profile editing, prevented farm ownership from being assigned through ordinary membership updates, validated invitation farm roles, and added server-enforced first-login password changes for invited accounts. Only the ownership-transfer workflow should transfer the owner role.
- **Registration and farm provisioning:** backfilled three self-registered employer accounts that had no JOSDOR profile. Farm creation now validates the account type, creates a missing employer profile when appropriate, and provisions the owner membership and primary branch together. Vendor and other non-employer accounts are blocked from creating farm workspaces. Sign-up metadata is now consistent across the app and backend.
- **Mobile reliability:** serialised offline queue synchronisation so concurrent refresh/network events cannot race the same pending financial operations; prevented Android APK updates from being offered to iOS devices; and added exception handling so a failed auth request does not leave the login button permanently busy.
- **Database verification:** all 31 JOSDOR public tables have RLS enabled and at least one policy. JOSDOR SECURITY DEFINER functions are not executable by the anon role. JOSDOR document and video buckets are private and have farm-scoped storage policies.
- **Runtime verification:** no JOSDOR-related errors were returned by the project logs query for the inspected 24-hour window. GitHub Actions JOSDOR validation was triggered by the source changes; its final result must be checked before treating the new APK as released.

### Findings that still require completion

- One existing sale record is financially inconsistent: its recorded paid amount is KES 5,000 against a KES 650 total, while its status is `part_paid`. Its payment ledger matches the recorded paid amount, so this is not safe to auto-correct. Reconcile the underlying receipt/payment evidence with the farm owner before changing or reversing it.
- Safaricom Daraja STK Push and callback reconciliation still require the farm's production credentials, shortcode/passkey and callback configuration.
- Remote push delivery when the app is closed is not verified. Local device reminders and in-app Realtime notifications are implemented; automated email delivery is intentionally disabled.
- Branch selection and branch-scoped reporting, customer statements/exports, PDF/Excel exports and printable receipts remain incomplete.
- Existing invited accounts created before the new enforcement need to be checked for the legacy `require_password_change` metadata flag; the mobile app now enforces that flag and clears it only through the authenticated server-side password-change action.
- iOS App Store/TestFlight signing and distribution, real-device QA, accessibility testing and backup/restore verification remain release tasks.

Do not describe JOSDOR as fully production-ready until the outstanding financial record is reconciled, external integrations are configured, the build passes, and real-device workflows are smoke-tested.


## 28 December 2026 — production audit and milk-date update

- Milk recording now supports an explicit production date, defaults to the farm's current Nairobi date, prevents future dates, and persists the selected date in the existing `recorded_on` field. The selected date is carried through offline queue sync and the existing `josdor_sync_milk_sale` RPC derives the linked sale date from the milk record.
- Production data checks: 31 JOSDOR public tables, all 31 with RLS enabled; 90 JOSDOR policies; 26 JOSDOR SQL functions. Milk integrity checks found no invalid allocations, duplicate farm/animal/date/session groups, orphan farms, orphan animals, or future-dated records.
- Two historical milk records have sold litres but no linked sale. One farm has a configured price; the other has no milk price. These records were not auto-repaired because the correct financial treatment and price need owner reconciliation.
- Supabase logs showed four HTTP 500 responses from `josdor-account-admin` during Auth user-list requests. The corresponding Auth service logs show `/admin/users` failing because a NULL `confirmation_token` could not be scanned into a string. Updated account listing to read JOSDOR profiles/invitations first and resolve Auth users individually with bounded concurrency, so one malformed Auth row cannot fail the entire list. Deployed Edge Function version 17 with JWT verification still enabled.
- No new post-deployment invocation of `josdor-account-admin` was present in logs at audit time; the resilience fix is deployed but requires a real super-admin account-list request to confirm runtime behavior.
- Build 536 is validating the milk-date UI and Edge Function source update. Do not treat the APK as released until the workflow and release asset are confirmed.
