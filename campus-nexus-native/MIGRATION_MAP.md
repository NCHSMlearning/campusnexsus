# Campus Nexus native migration map

The native application is a parallel React Native implementation of the existing Campus Nexus website. The website remains in service and is not replaced or modified by native screen work.

## Source-of-truth rules
- Existing Campus Nexus Supabase project, authentication, tenant IDs, RLS, RPCs, storage and Edge Functions remain authoritative.
- Never duplicate user or academic data in a native-only database.
- Never use service-role credentials in the mobile bundle.
- Each native module must be mapped to its existing web route, data sources, RPCs, Edge Functions, role checks and tenant policies before implementation.
- Do not mark a module complete until its read/write workflows, validation, errors, empty states and role/tenant isolation are tested.

## Native implementation inventory

| Native module | Existing web source | Status |
|---|---|---|
| Authentication and institution selection | platform/student-auth-boot.js and login scripts | Native foundation exists; parity audit ongoing |
| Student overview | js/dashboard.js / get_student_dashboard | First native integration exists |
| Student learning | platform/student.html | Backend/schema audit required |
| Student timetable | platform/student.html and timetable services | Backend/schema audit required |
| Student examinations | platform/student.html and exam services | Backend/schema audit required |
| Student finance | platform/student.html and finance services | Backend/schema audit required |
| Attendance | platform/student.html and attendance services | Backend/schema audit required |
| Research | platform/student.html and research services | Backend/schema audit required |
| Lecturer workspace | platform/lecturer.html | Backend/schema audit required |
| HOD workspace | lecturer and HOD routes/services | Backend/schema audit required |
| Institutional administration | platform/institution-admin.html | Backend/schema audit required |
| Superadmin | existing superadmin routes/services | Backend/schema audit required |

## Migration sequence
1. Inventory each existing portal workflow and its exact data contract.
2. Implement native navigation and reusable UI primitives.
3. Port one module at a time, preserving server-side permission checks and RLS.
4. Test with institution-scoped test accounts and verify writes against existing services.
5. Run typecheck and Android/iOS Expo exports on every change.
6. Produce signed Android and iOS builds only after functional acceptance and signing setup.
