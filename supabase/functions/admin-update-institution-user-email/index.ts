import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const norm = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);
    const { data: authData, error: authError } = await admin.auth.getUser(auth.slice(7));
    const caller = authData?.user;
    if (authError || !caller) return json({ error: "Invalid session" }, 401);

    const { data: callerProfile, error: callerProfileError } = await admin
      .from("consolidated_user_profiles_table")
      .select("user_id,role,status,login_enabled,institution_id")
      .eq("user_id", caller.id).maybeSingle();
    if (callerProfileError || !callerProfile) return json({ error: "Administrator profile not found" }, 403);

    const acceptedAdminRoles = ["institution_admin", "admin"];
    if (!acceptedAdminRoles.includes(norm(callerProfile.role)) ||
        !["active", "approved"].includes(norm(callerProfile.status)) ||
        callerProfile.login_enabled === false || !callerProfile.institution_id) {
      return json({ error: "Active institution administrator access required" }, 403);
    }

    const { data: memberships, error: membershipError } = await admin
      .from("institution_users").select("id,role,status")
      .eq("user_id", caller.id).eq("institution_id", callerProfile.institution_id).eq("status", "active");
    if (membershipError) return json({ error: "Unable to verify institution membership" }, 403);
    if (!(memberships || []).some((m: any) => acceptedAdminRoles.includes(norm(m.role)))) {
      return json({ error: "Active institution membership required" }, 403);
    }

    const body = await req.json();
    const userId = String(body?.userId || "").trim();
    const newEmail = String(body?.newEmail || "").trim().toLowerCase();
    if (!userId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      return json({ error: "A valid userId and email address are required" }, 400);
    }

    const { data: target, error: targetError } = await admin
      .from("consolidated_user_profiles_table").select("user_id,email,institution_id")
      .eq("user_id", userId).eq("institution_id", callerProfile.institution_id).maybeSingle();
    if (targetError || !target) return json({ error: "User not found in your institution" }, 404);
    if (target.user_id === caller.id) return json({ error: "Use your own account settings to change your login email" }, 400);

    const { data: duplicate, error: duplicateError } = await admin
      .from("consolidated_user_profiles_table").select("user_id")
      .eq("email", newEmail).neq("user_id", userId).maybeSingle();
    if (duplicateError) return json({ error: "Unable to verify whether the email is already in use" }, 500);
    if (duplicate) return json({ error: "Email is already used by another account" }, 409);

    const oldEmail = target.email;
    const { error: authUpdateError } = await admin.auth.admin.updateUserById(userId, { email: newEmail, email_confirm: true });
    if (authUpdateError) return json({ error: authUpdateError.message }, 400);

    const { error: profileUpdateError } = await admin.from("consolidated_user_profiles_table")
      .update({ email: newEmail, updated_at: new Date().toISOString() })
      .eq("user_id", userId).eq("institution_id", callerProfile.institution_id);
    if (profileUpdateError) {
      await admin.auth.admin.updateUserById(userId, { email: oldEmail });
      return json({ error: "Profile email update failed: " + profileUpdateError.message }, 500);
    }
    return json({ success: true, message: "Login email updated", user: { user_id: userId, email: newEmail } });
  } catch (error) {
    console.error("[admin-update-institution-user-email]", error);
    return json({ error: error instanceof Error ? error.message : "Internal server error" }, 500);
  }
});