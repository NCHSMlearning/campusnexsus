# Legacy Finance module onboarding

Source repository: https://github.com/NCHSMlearning/NCHSM-Digital-campus-
Source commit: 8bc9d253f98dd4cfc0fa88dcad1813c4a1b784cd

This folder is a quarantined source import for the legacy standalone Finance dashboard.

## Important
These files are NOT production-ready for Campus Nexus. The legacy JavaScript creates its own Supabase client and points to the former project `lwhtjozfsmbyihenfunw.supabase.co`. It also uses a separate finance login/session flow and contains workflows that still need verification.

Do not expose this dashboard through Institutional Admin navigation or deploy it as an active route until the integration checklist below is complete.

## Integration checklist
- [ ] Replace the legacy Supabase client with the authenticated Campus Nexus client; do not create a second auth session.
- [ ] Resolve the active institution from the authenticated Campus Nexus profile, never from a browser-supplied institution ID.
- [ ] Apply institution_id scoping to every finance read/write and verify RLS.
- [ ] Map the remaining legacy workflows to the existing Campus Nexus finance tables; do not create duplicate fee, account, payment, invoice or transaction tables.\n- [x] Institutional Admin already has a Campus Nexus finance view using the authenticated `CampusInstitutionAdmin` client and institution-scoped account/payment queries. Account loading now pages through all records in batches of 1,000 so institution totals are not capped at 2,000 rows.
- [ ] Remove the legacy finance login and use Campus Nexus role/permission checks.
- [ ] Move financial clearance configuration to Institutional Admin.
- [ ] Replace simulated exports, reminders, imports and statement workflows with verified implementations or clearly disable them.
- [ ] Test with at least two institutions and finance officer/admin/student roles.
- [ ] Only then add the Finance Dashboard route/navigation and deploy.

The original source files are retained here for comparison. The active Institutional Admin finance view remains the Campus Nexus implementation; the imported legacy page is not wired into production. The account pagination improvement is isolated to the existing finance view. This change does not alter production database records.
