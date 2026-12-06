import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);

  const callerClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser();
  if (callerError || !callerData.user) return json({ error: "Invalid session" }, 401);
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: callerProfile } = await admin.from("josdor_user_profiles").select("account_type,is_active").eq("user_id", callerData.user.id).maybeSingle();
  const isSuper = callerProfile?.is_active !== false && (callerData.user.app_metadata?.josdor_role === "super_admin" || callerProfile?.account_type === "super_admin");
  const isEmployee = callerProfile?.account_type === "employee" && callerProfile?.is_active !== false;

  try {
    const body = await req.json();
    const action = String(body.action || "");
    if (action === "superadmin_overview") {
      if (!isSuper) return json({ error: "Super administrator access required." }, 403);
      const tables = ["josdor_farms","josdor_animals","josdor_milk_records","josdor_sales","josdor_expenses","josdor_tasks","josdor_user_profiles","josdor_vendors","josdor_health_records","josdor_inventory_items","josdor_farm_members"];
      const counts = await Promise.all(tables.map(async (table) => {
        const { count, error } = await admin.from(table).select("*", { count: "exact", head: true });
        return [table, error ? null : Number(count || 0)] as const;
      }));
      const stats: Record<string, number | null> = Object.fromEntries(counts);
      return json({ stats: {
        farms: stats.josdor_farms, animals: stats.josdor_animals, milkRecords: stats.josdor_milk_records,
        sales: stats.josdor_sales, expenses: stats.josdor_expenses, tasks: stats.josdor_tasks,
        profiles: stats.josdor_user_profiles, vendors: stats.josdor_vendors, health: stats.josdor_health_records,
        inventory: stats.josdor_inventory_items, employees: stats.josdor_farm_members
      }, errors: counts.filter(([, value]) => value === null).map(([table]) => table) });
    }
    if (action === "list_platform_accounts") {
      if (!isSuper) return json({ error: "Super administrator access required." }, 403);
      const [{ data: users, error: usersError }, { data: profiles, error: profilesError }] = await Promise.all([
        admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
        admin.from("josdor_user_profiles").select("user_id,account_type,full_name,is_active,created_at")
      ]);
      if (usersError) return json({ error: usersError.message }, 500);
      if (profilesError) return json({ error: profilesError.message }, 500);
      const byId = new Map((profiles || []).map((p: any) => [p.user_id, p]));
      const accounts = (users?.users || []).map((u: any) => {
        const p: any = byId.get(u.id) || {};
        return { id: u.id, email: u.email, full_name: p.full_name || u.user_metadata?.full_name || "", account_type: p.account_type || u.app_metadata?.josdor_role || u.user_metadata?.josdor_account_type || "unassigned", is_active: p.is_active !== false && !u.banned_until, email_confirmed: !!u.email_confirmed_at, last_sign_in_at: u.last_sign_in_at, created_at: u.created_at };
      });
      return json({ accounts });
    }
    if (action === "set_platform_account_status") {
      if (!isSuper) return json({ error: "Super administrator access required." }, 403);
      const userId = String(body.user_id || "");
      const active = body.is_active === true;
      if (!userId || userId === callerData.user.id) return json({ error: "You cannot change your own account status here." }, 400);
      const { error: authError } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
      if (authError) return json({ error: authError.message }, 400);
      const { error: profileError } = await admin.from("josdor_user_profiles").update({ is_active: active }).eq("user_id", userId);
      if (profileError) return json({ error: profileError.message }, 400);
      return json({ ok: true, message: active ? "Account activated." : "Account suspended." });
    }
    if (action === "invite") {
      const accountType = String(body.account_type || "");
      const email = String(body.email || "").trim().toLowerCase();
      const fullName = String(body.full_name || "").trim();
      const phone = String(body.phone || "").trim();
      const farmId = body.farm_id ? String(body.farm_id) : null;
      const farmRole = String(body.farm_role || "worker");
      if (!email.includes("@") || fullName.length < 2) return json({ error: "Enter a valid email and full name." }, 400);
      if (!["employee", "user", "vendor"].includes(accountType)) return json({ error: "Unsupported invitation account type." }, 400);
      if (accountType === "employee" && !isSuper) return json({ error: "Only super administrators can create employees." }, 403);
      if (accountType === "user" && !(isSuper || isEmployee)) return json({ error: "Only super administrators or authorized employees can create user accounts." }, 403);
      if (accountType === "vendor" && !isSuper) {
        if (!farmId) return json({ error: "A farm is required for vendor registration." }, 400);
        const { data: membership } = await admin.from("josdor_farm_members").select("role,is_active").eq("farm_id", farmId).eq("user_id", callerData.user.id).maybeSingle();
        if (!membership || !membership.is_active || !["owner","admin","manager"].includes(membership.role)) return json({ error: "Only the employer or an authorized farm manager can create vendors." }, 403);
      }
      if (accountType === "user" && !isSuper && !isEmployee && farmId) {
        const { data: membership } = await admin.from("josdor_farm_members").select("role,is_active").eq("farm_id", farmId).eq("user_id", callerData.user.id).maybeSingle();
        if (!membership || !membership.is_active || !["owner","admin","manager"].includes(membership.role)) return json({ error: "You cannot add users to this farm." }, 403);
      }
      let vendorId: string | null = null;
      if (accountType === "vendor") {
        if (!farmId) return json({ error: "Select a farm for this vendor." }, 400);
        const { data: vendor, error: vendorError } = await admin.from("josdor_vendors").insert({
          farm_id: farmId, vendor_number: String(body.vendor_number || "").trim(), business_name: body.business_name || null,
          contact_name: fullName, phone, email, price_per_litre: Number(body.price_per_litre || 0),
          collection_route: body.collection_route || null, created_by: callerData.user.id
        }).select("id").single();
        if (vendorError) return json({ error: vendorError.message }, 400);
        vendorId = vendor.id;
      }
      const metadata = { josdor_account_type: accountType, full_name: fullName, phone, farm_id: farmId, farm_role: farmRole, vendor_id: vendorId };
      const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { data: metadata });
      if (inviteError) {
        if (vendorId) await admin.from("josdor_vendors").delete().eq("id", vendorId);
        return json({ error: inviteError.message }, 400);
      }
      const { error: recordError } = await admin.from("josdor_account_invitations").insert({
        email, full_name: fullName, phone, account_type: accountType, farm_id: farmId,
        farm_role: accountType === "user" ? farmRole : null, invited_by: callerData.user.id, auth_invitation_id: invited.user.id
      });
      if (recordError) return json({ error: recordError.message, invited: true }, 500);
      return json({ ok: true, invited_user_id: invited.user.id, message: "Invitation email sent." });
    }
    if (action === "bootstrap_super_admin") {
      const supplied = req.headers.get("x-josdor-bootstrap-secret") || "";
      const expected = Deno.env.get("JOSDOR_BOOTSTRAP_SECRET") || "";
      if (!expected || supplied !== expected) return json({ error: "Bootstrap authorization failed." }, 403);
      const targetEmail = String(body.email || "").trim().toLowerCase();
      const { data: users, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (listError) return json({ error: listError.message }, 500);
      const target = users.users.find((u) => u.email?.toLowerCase() === targetEmail);
      if (!target) return json({ error: "Create the account through registration first, then bootstrap it." }, 404);
      const { error: updateError } = await admin.auth.admin.updateUserById(target.id, { app_metadata: { ...target.app_metadata, josdor_role: "super_admin" } });
      if (updateError) return json({ error: updateError.message }, 500);
      const { error: profileError } = await admin.from("josdor_user_profiles").upsert({ user_id: target.id, account_type: "super_admin", full_name: String(body.full_name || target.email), is_active: true });
      if (profileError) return json({ error: profileError.message }, 500);
      return json({ ok: true, message: "Super administrator role assigned." });
    }
    if (action === "list_farm_users") {
      const farmId = String(body.farm_id || "");
      const { data: membership } = await admin.from("josdor_farm_members").select("role,is_active").eq("farm_id", farmId).eq("user_id", callerData.user.id).maybeSingle();
      if (!isSuper && !(membership?.is_active && ["owner","admin","manager"].includes(membership.role))) return json({ error: "Not authorized." }, 403);
      const { data, error } = await admin.from("josdor_farm_members").select("user_id,role,display_name,is_active,created_at").eq("farm_id", farmId).order("created_at");
      if (error) return json({ error: error.message }, 400);
      return json({ users: data || [] });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected server error." }, 500);
  }
});