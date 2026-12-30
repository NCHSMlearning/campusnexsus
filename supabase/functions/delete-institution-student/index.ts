import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const cors = {
  "Access-Control-Allow-Origin": "https://campusnexus.co.ke",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const uuid = (v: unknown) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(v || ""));
const unique = (values: unknown[]) => [...new Set(values.map(v => String(v || "").trim()).filter(Boolean))];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ success: false, error: "Authentication required" }, 401);

  try {
    const token = authorization.slice(7);
    const caller = createClient(URL, ANON, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
    const { data: authData, error: authError } = await caller.auth.getUser(token);
    if (authError || !authData.user) return json({ success: false, error: "Your session could not be verified" }, 401);

    const body = await req.json();
    const targetId = String(body?.user_id || "").trim();
    const institutionId = String(body?.institution_id || "").trim();
    const confirmation = String(body?.confirmation || "").trim();
    if (!uuid(targetId) || !uuid(institutionId)) return json({ success: false, error: "A valid student and institution are required" }, 400);
    if (targetId === authData.user.id) return json({ success: false, error: "You cannot delete your own account from this screen" }, 400);

    const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: memberships, error: membershipError } = await admin.from("institution_users")
      .select("role,status").eq("user_id", authData.user.id).eq("institution_id", institutionId).eq("status", "active");
    if (membershipError) throw new Error("Could not verify administrator permissions: " + membershipError.message);
    const allowedRoles = ["institution_admin", "super_admin", "platform_admin"];
    const memberAllowed = (memberships || []).some((m: any) => allowedRoles.includes(String(m.role || "").toLowerCase()));
    const { data: callerProfile } = await admin.from("consolidated_user_profiles_table")
      .select("role,institution_id,status").eq("user_id", authData.user.id).eq("institution_id", institutionId).maybeSingle();
    const profileAllowed = callerProfile && ["institution_admin", "super_admin", "platform_admin"].includes(String(callerProfile.role || "").toLowerCase())
      && !["suspended", "disabled", "inactive"].includes(String(callerProfile.status || "").toLowerCase());
    const { data: isSuperAdmin } = await caller.rpc("is_current_user_superadmin");
    if (!memberAllowed && !profileAllowed && isSuperAdmin !== true) {
      return json({ success: false, error: "Only an authorised institution administrator can permanently delete student accounts" }, 403);
    }

    const { data: profile, error: profileError } = await admin.from("consolidated_user_profiles_table")
      .select("user_id,email,full_name,role,status,student_id,admission_number,institution_id,profile_photo_url,passport_url,student_uuid")
      .eq("user_id", targetId).eq("institution_id", institutionId).maybeSingle();
    if (profileError) throw new Error("Could not verify the student record: " + profileError.message);
    if (!profile || String(profile.role || "").toLowerCase() !== "student") {
      return json({ success: false, error: "The selected account is not a student in this institution. No records were changed." }, 404);
    }

    // The database refuses to delete a pending profile without a Super Admin. Stop here,
    // before any file or record is removed, instead of failing half way through.
    if (profile.status === "pending" && isSuperAdmin !== true) {
      return json({ success: false, error: "This student is still pending approval, and only a Super Admin can delete a pending account. Nothing was removed" }, 409);
    }

    const { data: studentRow, error: studentError } = await admin.from("students")
      .select("id,user_id,admission_number,email,institution_id").eq("user_id", targetId).eq("institution_id", institutionId).maybeSingle();
    if (studentError) throw new Error("Could not verify the student register: " + studentError.message);
    const admission = String(profile.admission_number || studentRow?.admission_number || profile.student_id || "").trim();
    const expectedConfirmation = admission || String(profile.email || "").trim();
    if (!expectedConfirmation || confirmation.toLowerCase() !== expectedConfirmation.toLowerCase()) {
      return json({ success: false, error: "Confirmation did not match. Enter the student's exact admission number (or email when no admission number exists)." }, 400);
    }

    const studentUuids = unique([targetId, studentRow?.id, profile.student_uuid]);
    const studentTextIds = unique([targetId, studentRow?.id]);
    const email = String(profile.email || studentRow?.email || "").trim().toLowerCase();
    const removedFiles: Record<string, Set<string>> = {};

    const addFile = (bucket: string, path: string) => {
      const clean = String(path || "").split("?")[0].replace(/^\/+/, "");
      if (!clean) return;
      if (!removedFiles[bucket]) removedFiles[bucket] = new Set<string>();
      removedFiles[bucket].add(clean);
    };
    const parseFileRef = (value: unknown, defaultBucket = "user-documents") => {
      if (!value || typeof value !== "string") return;
      const raw = value.trim();
      const match = raw.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+?)(?:\?.*)?$/i);
      if (match) { addFile(decodeURIComponent(match[1]), decodeURIComponent(match[2])); return; }
      const prefixed = raw.match(/^([a-z0-9_-]+)\/(.+)$/i);
      if (prefixed && ["user-documents", "passports", "exam-proctoring", "student-uploads", "documents"].includes(prefixed[1])) {
        addFile(prefixed[1], prefixed[2]); return;
      }
      if (!/^https?:\/\//i.test(raw)) addFile(defaultBucket, raw);
    };

    parseFileRef(profile.profile_photo_url);
    parseFileRef(profile.passport_url, "passports");

    const collect = async (table: string, columns: string[], column: string, values: string[], scoped: boolean) => {
      if (!values.length) return;
      let query = admin.from(table).select(columns.join(",")).in(column, values);
      if (scoped) query = query.eq("institution_id", institutionId);
      const result = await query;
      if (result.error) {
        if (result.error.code === "42P01" || result.error.code === "42703") return;
        throw new Error("Could not collect student files from " + table + ": " + result.error.message);
      }
      for (const row of result.data || []) {
        for (const col of columns) {
          const value = row[col];
          if (typeof value === "string") parseFileRef(value);
          else if (Array.isArray(value)) value.forEach(parseFileRef);
          else if (value && typeof value === "object") Object.values(value).forEach(parseFileRef);
        }
      }
    };
    await collect("user_documents", ["file_path", "file_url"], "user_id", [targetId], true);
    await collect("application_documents", ["storage_path"], "user_id", [targetId], false);
    await collect("applications", ["document_paths", "passport_photo_path"], "user_id", [targetId], false);
    await collect("drms_documents", ["file_path", "file_url"], "owner_id", [targetId], false);
    await collect("exam_proctoring_logs", ["file_path", "snapshot_url"], "student_id", studentTextIds, true);
    await collect("video_recordings", ["file_path"], "student_id", studentTextIds, false);

    // Remove only objects in this student's exact user/student folders.
    const { data: buckets, error: bucketError } = await admin.storage.listBuckets();
    if (bucketError) throw new Error("Could not inspect student file storage: " + bucketError.message);
    const prefixes = unique([
      targetId, studentRow?.id,
      "documents/" + targetId, "students/" + targetId, "passports/" + targetId,
    ]);
    for (const bucket of buckets || []) {
      for (const prefix of prefixes) {
        const paths: string[] = [];
        const walk = async (folder: string, depth: number) => {
          if (depth > 5) return;
          let offset = 0;
          while (true) {
            const { data: items, error } = await admin.storage.from(bucket.name).list(folder, { limit: 100, offset });
            if (error) throw new Error("Could not inspect " + bucket.name + " student files: " + error.message);
            if (!items?.length) break;
            for (const item of items) {
              const full = folder ? folder + "/" + item.name : item.name;
              if (item.id || item.metadata) paths.push(full);
              else await walk(full, depth + 1);
            }
            if (items.length < 100) break;
            offset += 100;
          }
        };
        await walk(prefix, 0);
        if (paths.length) {
          const { error } = await admin.storage.from(bucket.name).remove(paths);
          if (error) throw new Error("Could not remove student files from " + bucket.name + ": " + error.message);
        }
      }
    }
    for (const [bucket, paths] of Object.entries(removedFiles)) {
      const { error } = await admin.storage.from(bucket).remove([...paths]);
      if (error && !/not found|does not exist/i.test(error.message)) throw new Error("Could not remove linked files from " + bucket + ": " + error.message);
    }

    const deleted: Record<string, number> = {};
    const removeRows = async (table: string, column: string, values: string[], scoped: boolean) => {
      if (!values.length) return;
      let query = admin.from(table).delete({ count: "exact" }).in(column, values);
      if (scoped) query = query.eq("institution_id", institutionId);
      const { error, count } = await query;
      if (error) {
        if (error.code === "42P01" || error.code === "42703") return;
        throw new Error("Database cleanup stopped at " + table + "." + column + ": " + error.message);
      }
      deleted[table] = (deleted[table] || 0) + (count || 0);
    };
    const run = async (table: string, column: string, values: string[], scoped: boolean) => {
      await removeRows(table, column, values, scoped);
    };

    // Auth-linked records: UUIDs are globally unique, so tenant filtering is not needed where the schema has no institution_id.
    const userTables = [
      ["application_documents",false],["application_logs",false],["applications",false],["chatbot_conversations",false],
      ["cms_admins",false],["drms_reviewers",false],["hod_profiles",false],["hod_tracker_data",false],
      ["login_history",false],["mark_entry_logs",false],["newsletter_reads",false],["newsletter_subscribers",false],
      ["notifications",true],["research_document_comments",true],["research_document_draft_versions",true],
      ["research_document_drafts",true],["research_document_suggestions",true],["review_helpful",false],
      ["staff_profile_documents",false],["student_face_consent_events",false],["student_face_enrollments",false],
      ["superadmin_profile_preferences",false],["two_factor_recovery_codes",false],["user_2fa_settings",false],
      ["user_assessment_progress",false],["user_device_links",false],["user_progress",false],["user_sessions",true],
      ["user_status_monitor",false],["users_resumes",false],["verification_codes",false],["geo_attendance_logs",true],
      ["lms_enrollments",true],["lms_progress",true],["lms_quiz_attempts",true],["audit_logs",false],
      ["drms_audit_logs",false]
    ];
    for (const [table, scoped] of userTables as [string,boolean][]) await run(table, "user_id", [targetId], scoped);
    await run("drms_documents", "owner_id", [targetId], false);
    await run("transcript_verification_registry", "student_user_id", [targetId], false);

    const uuidStudentTables = [
      ["attendance",true],["clinical_hours_logs",true],["clinical_placements",true],["clinical_rotation_preferences",true],
      ["device_registrations",true],["enrollments",false],["exam_action_audit_logs",true],
      ["exam_attempt_answer_drafts",true],["exam_attempt_configuration_snapshots",true],["exam_attempts",true],
      ["exam_grades",true],["exam_marking_audit",true],["exam_results",true],["fee_payments",false],
      ["finance_invoices",false],["finance_payments",true],["finance_student_accounts",true],["finance_transactions",false],
      ["institution_clinical_placements",true],["live_exam_sessions",true],["nurseiq_attempts",true],
      ["online_learning_submissions",true],["online_submissions",true],["past_exam_records",true],
      ["released_exam_results",true],["research_comments",false],["research_submissions",true],
      ["research_topic_vault",true],["results",false],["score_publication_logs",false],["session_reports",true],
      ["student_courses",false],["student_gamification",false],["student_marks",true],
      ["student_messages",true],["student_reviews",true],["student_unit_registrations",true],["student_uploads",false],
      ["support_tickets",true],["geo_attendance_logs",true]
    ];
    for (const [table, scoped] of uuidStudentTables as [string,boolean][]) await run(table, "student_id", studentUuids, scoped);

    const textStudentTables = [
      ["admin_notifications",true],["attendance_logs",false],["clinical_supervision",true],["drms_documents",false],["student_evaluations",false],["exam_answers",true],
      ["exam_attendance",true],["exam_heartbeats",true],["exam_proctoring_logs",true],["finance_stk_logs",false],
      ["student_requests",true],["transcript_verification_registry",false],["video_recordings",false],["nck_marks",false],["pending_student_uploads",false]
    ];
    for (const [table, scoped] of textStudentTables as [string,boolean][]) await run(table, "student_id", scoped ? unique([...studentTextIds, admission, profile.student_id]) : studentTextIds, scoped);

    // Admission-number keyed legacy academic records.
    const admissionTables = [
      ["clinical_hours_logs",true],["institution_clinical_placements",true],["student_marks",true],["student_retakes",true],
      ["student_unit_registrations",true]
    ];
    for (const [table, scoped] of admissionTables as [string,boolean][]) {
      if (admission) await run(table, "admission_number", [admission], scoped);
    }

    // Remove student register and consolidated profiles only after dependent records.
    await run("students", "user_id", [targetId], true);
    if (studentRow?.id) await run("students", "id", [String(studentRow.id)], true);
    if (admission) await run("students", "admission_number", [admission], true);
    await run("consolidated_user_profiles", "user_id", [targetId], false);
    await run("consolidated_user_profiles_table", "user_id", [targetId], true);
    await run("institution_users", "user_id", [targetId], true);

    // Remove remaining student-specific email queues only after verifying this exact student identity.

    // Auth deletion is deliberately last: a failure leaves the account available for a safe retry.
    const { data: authTarget, error: authTargetError } = await admin.auth.admin.getUserById(targetId);
    if (authTargetError && !/not found|does not exist/i.test(authTargetError.message)) {
      throw new Error("Student data was removed, but Auth lookup failed; retry deletion after checking the account: " + authTargetError.message);
    }
    if (authTarget?.user) {
      const { error: deleteAuthError } = await admin.auth.admin.deleteUser(targetId);
      if (deleteAuthError) throw new Error("Student data was removed, but the Auth account could not be deleted: " + deleteAuthError.message);
    }
    return json({
      success: true,
      message: "Student account, Auth identity, linked database records and uploaded files were permanently deleted.",
      deleted_tables: Object.keys(deleted).length,
      deleted_rows: Object.values(deleted).reduce((a,b) => a+b, 0),
      auth_deleted: !!authTarget?.user,
      storage_cleanup: "completed"
    });
  } catch (error) {
    console.error("[delete-institution-student]", error instanceof Error ? error.message : "Unknown error");
    return json({ success: false, error: error instanceof Error ? error.message : "Permanent student deletion failed. Retry after reviewing the error." }, 500);
  }
});