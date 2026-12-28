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
    if (action === "complete_password_change") {
      const newPassword = String(body.new_password || "");
      if (newPassword.length < 8) return json({ error: "Choose a new password with at least 8 characters." }, 400);
      const { error: passwordError } = await admin.auth.admin.updateUserById(callerData.user.id, {
        password: newPassword,
        app_metadata: { ...callerData.user.app_metadata, josdor_require_password_change: false },
        user_metadata: { ...callerData.user.user_metadata, require_password_change: false }
      });
      if (passwordError) return json({ error: passwordError.message }, 400);
      return json({ ok: true, message: "Your password has been changed. You can now access JOSDOR." });
    }
    if (action === "get_access_context") {
      const { data: profile, error: profileError } = await admin
        .from("josdor_user_profiles")
        .select("account_type,full_name,is_active")
        .eq("user_id", callerData.user.id)
        .maybeSingle();
      if (profileError) return json({ error: "Could not read your JOSDOR account profile: " + profileError.message }, 500);
      let resolvedProfile: any = profile;
      if (!resolvedProfile) {
        const [ownedCheck, memberCheck, vendorCheck] = await Promise.all([
          admin.from("josdor_farms").select("id").eq("owner_user_id", callerData.user.id).limit(1),
          admin.from("josdor_farm_members").select("farm_id").eq("user_id", callerData.user.id).eq("is_active", true).limit(1),
          admin.from("josdor_vendors").select("id").eq("user_id", callerData.user.id).eq("status", "active").limit(1)
        ]);
        const inferredType = vendorCheck.data?.length ? "vendor" : ownedCheck.data?.length ? "employer" : memberCheck.data?.length ? "user" : null;
        if (!inferredType) return json({ error: "Your JOSDOR account profile has not been provisioned. Ask the farm owner to add you as a user." }, 409);
        const { data: repaired, error: repairError } = await admin.from("josdor_user_profiles").upsert({
          user_id: callerData.user.id, account_type: inferredType,
          full_name: String(callerData.user.user_metadata?.full_name || callerData.user.email || "JOSDOR User"), is_active: true
        }, { onConflict: "user_id" }).select("account_type,full_name,is_active").single();
        if (repairError) return json({ error: "Could not repair your JOSDOR account profile: " + repairError.message }, 500);
        resolvedProfile = repaired;
      }
      if (resolvedProfile.is_active === false) return json({ error: "Your JOSDOR account is inactive. Contact the platform administrator." }, 403);
      let farms: any[] = [];
      let canManageFarm = isSuper || isEmployee;
      if (isSuper || isEmployee) {
        const { data, error } = await admin.from("josdor_farms").select("id,name").order("name");
        if (error) return json({ error: "Could not load farm workspaces: " + error.message }, 500);
        farms = data || [];
      } else {
        const [owned, memberships] = await Promise.all([
          admin.from("josdor_farms").select("id").eq("owner_user_id", callerData.user.id),
          admin.from("josdor_farm_members").select("farm_id").eq("user_id", callerData.user.id).eq("is_active", true)
        ]);
        if (owned.error) return json({ error: "Could not load your farm ownership: " + owned.error.message }, 500);
        if (memberships.error) return json({ error: "Could not load your farm permissions: " + memberships.error.message }, 500);
        const ids = [...new Set([...(owned.data || []).map((row: any) => row.id), ...(memberships.data || []).map((row: any) => row.farm_id)])];
        canManageFarm = !!(owned.data?.length || (memberships.data || []).some((row: any) => ["owner","admin","manager"].includes(row.role)));
        if (ids.length) {
          const { data, error } = await admin.from("josdor_farms").select("id,name").in("id", ids).order("name");
          if (error) return json({ error: "Could not load your farm workspaces: " + error.message }, 500);
          farms = data || [];
        }
      }
      return json({ profile: { ...resolvedProfile, can_manage_farm: canManageFarm }, farms });
    }
    if (action === "get_vendor_dashboard") {
      let resolvedVendorProfile: any = callerProfile;
      let vendor: any = null;
      const { data: initialVendor, error: vendorError } = await admin.from("josdor_vendors")
        .select("id,farm_id,vendor_number,business_name,contact_name,phone,email,price_per_litre,status")
        .eq("user_id", callerData.user.id).eq("status", "active").maybeSingle();
      vendor = initialVendor;
      if (vendorError) return json({ error: "Could not load your vendor record: " + vendorError.message }, 500);
      // Legacy invitations may have created the Auth login but left user_id empty on the vendor.
      // Link only an unclaimed active vendor record whose email exactly matches this signed-in account.
      if (!vendor && callerData.user.email) {
        const { data: emailVendor, error: emailVendorError } = await admin.from("josdor_vendors")
          .select("id,farm_id,vendor_number,business_name,contact_name,phone,email,price_per_litre,status")
          .is("user_id", null).eq("status", "active").ilike("email", callerData.user.email).maybeSingle();
        if (emailVendorError) return json({ error: "Could not match your vendor login: " + emailVendorError.message }, 500);
        if (emailVendor) {
          const { error: linkError } = await admin.from("josdor_vendors").update({ user_id: callerData.user.id }).eq("id", emailVendor.id).is("user_id", null);
          if (linkError) return json({ error: "Could not link your vendor login: " + linkError.message }, 500);
          vendor = { ...emailVendor, user_id: callerData.user.id };
        }
      }
      const metadataType = String(callerData.user.user_metadata?.josdor_account_type || callerData.user.app_metadata?.josdor_role || "");
      if (!resolvedVendorProfile && (metadataType === "vendor" || vendor)) {
        const { data: repairedProfile, error: repairError } = await admin.from("josdor_user_profiles").upsert({
          user_id: callerData.user.id, account_type: "vendor",
          full_name: String(callerData.user.user_metadata?.full_name || vendor?.contact_name || callerData.user.email || "Vendor"),
          is_active: true
        }, { onConflict: "user_id" }).select("account_type,is_active").single();
        if (repairError) return json({ error: "Could not repair your vendor account profile: " + repairError.message }, 500);
        resolvedVendorProfile = repairedProfile;
      }
      if (resolvedVendorProfile?.account_type !== "vendor" || resolvedVendorProfile?.is_active === false) return json({ error: "Vendor account access required. Ask the farm owner to confirm your vendor account." }, 403);
      if (!vendor) return json({ error: "Your login is not linked to an active vendor record. Ask the farm owner to add your email to the vendor record." }, 404);
      const [{ data: farm }, { data: collections, error: collectionsError }, { data: settlements, error: settlementsError }] = await Promise.all([
        admin.from("josdor_farms").select("name").eq("id", vendor.farm_id).maybeSingle(),
        admin.from("josdor_vendor_collections").select("id,collection_date,quantity_litres,accepted_litres,gross_amount,quality_grade").eq("farm_id", vendor.farm_id).eq("vendor_id", vendor.id).order("collection_date", { ascending: false }).limit(100),
        admin.from("josdor_vendor_settlements").select("id,amount,method,reference,paid_at").eq("farm_id", vendor.farm_id).eq("vendor_id", vendor.id).order("paid_at", { ascending: false }).limit(100)
      ]);
      if (collectionsError) return json({ error: "Could not load vendor collections: " + collectionsError.message }, 500);
      if (settlementsError) return json({ error: "Could not load vendor payments: " + settlementsError.message }, 500);
      const rows = collections || [], payments = settlements || [];
      const gross = rows.reduce((sum: number, row: any) => sum + Number(row.gross_amount || 0), 0);
      const paid = payments.reduce((sum: number, row: any) => sum + Number(row.amount || 0), 0);
      return json({ vendor, farm_name: farm?.name || "Farm", collections: rows, settlements: payments,
        totals: { litres: rows.reduce((sum: number, row: any) => sum + Number(row.accepted_litres || 0), 0), gross, paid, balance: Math.max(0, gross - paid) } });
    }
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
      const { data: profiles, error: profilesError } = await admin
        .from("josdor_user_profiles")
        .select("user_id,account_type,full_name,is_active,created_at");
      if (profilesError) return json({ error: profilesError.message }, 500);
      // Only expose accounts that belong to JOSDOR: directly registered profiles
      // or accounts explicitly onboarded through the JOSDOR invitation workflow.
      const { data: invitations, error: invitationsError } = await admin
        .from("josdor_account_invitations")
        .select("auth_invitation_id,email,full_name,account_type,farm_id,farm_role");
      if (invitationsError) return json({ error: invitationsError.message }, 500);
      const byId = new Map((profiles || []).map((p: any) => [p.user_id, p]));
      const invitedById = new Map((invitations || [])
        .filter((i: any) => i.auth_invitation_id)
        .map((i: any) => [i.auth_invitation_id, i]));
      const accountIds = [...new Set([...byId.keys(), ...invitedById.keys()])];

      // Do not call listUsers(): a single malformed Auth row (for example a NULL
      // confirmation_token) can make Supabase's entire /admin/users endpoint fail.
      // Resolve JOSDOR users individually so one bad Auth record cannot break the
      // complete account-management screen. Profile/invitation data remains usable
      // when an individual Auth lookup is unavailable.
      const usersById = new Map<string, any>();
      let cursor = 0;
      const workers = Array.from({ length: Math.min(8, accountIds.length) }, async () => {
        while (cursor < accountIds.length) {
          const userId = accountIds[cursor++];
          try {
            const { data, error } = await admin.auth.admin.getUserById(userId);
            if (!error && data?.user) usersById.set(userId, data.user);
          } catch (lookupError) {
            console.warn("JOSDOR Auth lookup unavailable for account", userId, lookupError);
          }
        }
      });
      await Promise.all(workers);

      const accounts = accountIds.map((id: string) => {
        const p: any = byId.get(id) || {};
        const invitation: any = invitedById.get(id) || {};
        const u: any = usersById.get(id) || null;
        return {
          id,
          email: u?.email || invitation.email || "",
          full_name: p.full_name || invitation.full_name || u?.user_metadata?.full_name || "",
          account_type: p.account_type || invitation.account_type || u?.app_metadata?.josdor_role || u?.user_metadata?.josdor_account_type || "user",
          registration_source: byId.has(id) ? "Registered in app" : "Onboarded by administrator",
          is_active: p.is_active !== false && !(u?.banned_until),
          email_confirmed: u ? !!u.email_confirmed_at : null,
          last_sign_in_at: u?.last_sign_in_at || null,
          created_at: u?.created_at || p.created_at || null,
          auth_lookup_available: !!u
        };
      });
      return json({ accounts });
    }

    if (action === "update_platform_account") {
      if (!isSuper) return json({ error: "Super administrator access required." }, 403);
      const userId = String(body.user_id || "");
      if (!userId || userId === callerData.user.id) return json({ error: "You cannot change your own role or profile here." }, 400);
      const allowedTypes = ["user", "employee", "vendor"];
      const accountType = String(body.account_type || "");
      if (!allowedTypes.includes(accountType)) return json({ error: "Choose a valid account type." }, 400);
      const fullName = String(body.full_name || "").trim();
      const phone = String(body.phone || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      if (fullName.length < 2 || !email.includes("@")) return json({ error: "A valid name and email are required." }, 400);
      const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId);
      if (targetError || !target.user) return json({ error: "Account not found." }, 404);
      if (target.user.app_metadata?.josdor_role === "super_admin" || accountType === "super_admin") {
        return json({ error: "Super administrator role changes require the protected bootstrap process." }, 403);
      }
      const { error: authUpdateError } = await admin.auth.admin.updateUserById(userId, {
        email,
        user_metadata: { ...target.user.user_metadata, full_name: fullName, phone }
      });
      if (authUpdateError) return json({ error: authUpdateError.message }, 400);
      const { error: profileError } = await admin.from("josdor_user_profiles").upsert({
        user_id: userId, full_name: fullName, account_type: accountType, phone
      }, { onConflict: "user_id" });
      if (profileError) return json({ error: profileError.message }, 400);
      return json({ ok: true, message: "Account profile updated. Email changes may require confirmation." });
    }
    if (action === "set_farm_member") {
      if (!isSuper) return json({ error: "Super administrator access required." }, 403);
      const farmId = String(body.farm_id || "");
      const userId = String(body.user_id || "");
      const role = String(body.role || "worker");
      const operation = String(body.operation || "upsert");
      const allowedRoles = ["admin", "manager", "vet", "worker", "accountant", "read_only"];
      if (!farmId || !userId) return json({ error: "Farm and user are required." }, 400);
      if (userId === callerData.user.id && operation === "remove") return json({ error: "You cannot remove your own platform access." }, 400);
      const { data: farm } = await admin.from("josdor_farms").select("id,owner_user_id").eq("id", farmId).maybeSingle();
      if (!farm) return json({ error: "Farm not found." }, 404);
      if (operation === "remove") {
        if (farm.owner_user_id === userId) return json({ error: "Transfer farm ownership before removing its owner." }, 409);
        const { error } = await admin.from("josdor_farm_members").update({ is_active: false }).eq("farm_id", farmId).eq("user_id", userId);
        if (error) return json({ error: error.message }, 400);
      } else {
        if (!allowedRoles.includes(role)) return json({ error: "Invalid farm role." }, 400);
        const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId);
        if (targetError || !target.user) return json({ error: "User account not found." }, 404);
        const { error } = await admin.from("josdor_farm_members").upsert({
          farm_id: farmId, user_id: userId, role, is_active: true,
          display_name: String(body.display_name || target.user.user_metadata?.full_name || target.user.email || "")
        }, { onConflict: "farm_id,user_id" });
        if (error) return json({ error: error.message }, 400);
      }
      await admin.from("josdor_audit_logs").insert({
        farm_id: farmId, actor_user_id: callerData.user.id,
        action: operation === "remove" ? "platform_member_deactivated" : "platform_member_upserted",
        entity_type: "farm_member", entity_id: userId,
        details: { role: operation === "remove" ? null : role, operation }
      });
      return json({ ok: true, message: operation === "remove" ? "Farm access deactivated." : "Farm membership saved." });
    }
    if (action === "transfer_farm_ownership") {
      if (!isSuper) return json({ error: "Super administrator access required." }, 403);
      const farmId = String(body.farm_id || "");
      const newOwnerId = String(body.new_owner_user_id || "");
      if (!farmId || !newOwnerId) return json({ error: "Farm and new owner are required." }, 400);
      const { data: target, error: targetError } = await admin.auth.admin.getUserById(newOwnerId);
      if (targetError || !target.user) return json({ error: "New owner account not found." }, 404);
      const { data: farm, error: farmError } = await admin.from("josdor_farms").select("id,owner_user_id,name").eq("id", farmId).maybeSingle();
      if (farmError || !farm) return json({ error: "Farm not found." }, 404);
      const previousOwnerId = farm.owner_user_id;
      const { error: memberError } = await admin.from("josdor_farm_members").upsert({
        farm_id: farmId, user_id: newOwnerId, role: "owner", is_active: true,
        display_name: String(target.user.user_metadata?.full_name || target.user.email || "")
      }, { onConflict: "farm_id,user_id" });
      if (memberError) return json({ error: memberError.message }, 400);
      const { error: farmUpdateError } = await admin.from("josdor_farms").update({ owner_user_id: newOwnerId }).eq("id", farmId);
      if (farmUpdateError) return json({ error: farmUpdateError.message }, 400);
      if (previousOwnerId && previousOwnerId !== newOwnerId) {
        await admin.from("josdor_farm_members").update({ role: "admin", is_active: true }).eq("farm_id", farmId).eq("user_id", previousOwnerId);
      }
      await admin.from("josdor_audit_logs").insert({
        farm_id: farmId, actor_user_id: callerData.user.id,
        action: "farm_ownership_transferred", entity_type: "farm",
        entity_id: farmId, details: { previous_owner_user_id: previousOwnerId, new_owner_user_id: newOwnerId }
      });
      return json({ ok: true, message: "Farm ownership transferred." });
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
      const allowedFarmRoles = ["manager", "vet", "worker", "accountant", "read_only"];
      if (!email.includes("@") || fullName.length < 2) return json({ error: "Enter a valid email and full name." }, 400);
      if (!["employee", "user", "vendor"].includes(accountType)) return json({ error: "Unsupported invitation account type." }, 400);
      if (accountType === "employee" && !isSuper) return json({ error: "Only super administrators can create employees." }, 403);
      if (accountType === "user" && !(isSuper || isEmployee)) return json({ error: "Only super administrators or authorized employees can create user accounts." }, 403);
      if (accountType === "vendor" && !isSuper) {
        if (!farmId) return json({ error: "A farm is required for vendor registration." }, 400);
        const { data: membership } = await admin.from("josdor_farm_members").select("role,is_active").eq("farm_id", farmId).eq("user_id", callerData.user.id).maybeSingle();
        if (!membership || !membership.is_active || !["owner","admin","manager"].includes(membership.role)) return json({ error: "Only the employer or an authorized farm manager can create vendors." }, 403);
      }
      if (accountType === "user" && !farmId) return json({ error: "Choose the farm workspace this employee belongs to." }, 400);
      if (accountType === "user" && !allowedFarmRoles.includes(farmRole)) return json({ error: "Choose a permitted farm role. Farm ownership must be transferred through the ownership workflow, and administrator roles must be assigned by a platform administrator." }, 400);
      if (accountType === "user" && !isSuper && !isEmployee) {
        const { data: membership } = await admin.from("josdor_farm_members").select("role,is_active").eq("farm_id", farmId).eq("user_id", callerData.user.id).maybeSingle();
        if (!membership || !membership.is_active || !["owner","admin","manager"].includes(membership.role)) return json({ error: "Only the farm owner or an authorized farm manager can add employees." }, 403);
        if (farmRole === "manager" && !["owner", "admin"].includes(membership.role)) return json({ error: "Only the farm owner or farm administrator can assign the manager role." }, 403);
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
      const initialPassword = String(body.initial_password || "");
      if (initialPassword.length < 8) {
        if (vendorId) await admin.from("josdor_vendors").delete().eq("id", vendorId);
        return json({ error: "Set an initial password of at least 8 characters." }, 400);
      }
      const metadata = { josdor_account_type: accountType, full_name: fullName, phone, farm_id: farmId, farm_role: farmRole, vendor_id: vendorId, require_password_change: true };
      const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password: initialPassword, email_confirm: true, user_metadata: metadata, app_metadata: { josdor_require_password_change: true } });
      if (createError || !created.user) {
        if (vendorId) await admin.from("josdor_vendors").delete().eq("id", vendorId);
        return json({ error: createError?.message || "Account creation failed." }, 400);
      }
      const { error: recordError } = await admin.from("josdor_account_invitations").insert({
        email, full_name: fullName, phone, account_type: accountType, farm_id: farmId,
        farm_role: accountType === "user" ? farmRole : null, invited_by: callerData.user.id, auth_invitation_id: created.user.id
      });
      if (recordError) {
        await admin.auth.admin.deleteUser(created.user.id);
        if (vendorId) await admin.from("josdor_vendors").delete().eq("id", vendorId);
        return json({ error: recordError.message }, 500);
      }
      const { error: profileError } = await admin.from("josdor_user_profiles").upsert({
        user_id: created.user.id, account_type: accountType, full_name: fullName, phone, is_active: true, created_by: callerData.user.id
      }, { onConflict: "user_id" });
      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        await admin.from("josdor_account_invitations").delete().eq("auth_invitation_id", created.user.id);
        if (vendorId) await admin.from("josdor_vendors").delete().eq("id", vendorId);
        return json({ error: "Could not create the JOSDOR account profile: " + profileError.message }, 500);
      }
      if (vendorId) {
        const { error: vendorLinkError } = await admin.from("josdor_vendors").update({ user_id: created.user.id }).eq("id", vendorId);
        if (vendorLinkError) {
          await admin.auth.admin.deleteUser(created.user.id);
          await admin.from("josdor_account_invitations").delete().eq("auth_invitation_id", created.user.id);
          await admin.from("josdor_user_profiles").delete().eq("user_id", created.user.id);
          await admin.from("josdor_vendors").delete().eq("id", vendorId);
          return json({ error: "Could not link vendor login to vendor record: " + vendorLinkError.message }, 500);
        }
      }
      if (farmId && accountType === "user") {
        const { error: memberError } = await admin.from("josdor_farm_members").upsert({ farm_id: farmId, user_id: created.user.id, role: farmRole, is_active: true, display_name: fullName }, { onConflict: "farm_id,user_id" });
        if (memberError) {
          await admin.auth.admin.deleteUser(created.user.id);
          await admin.from("josdor_account_invitations").delete().eq("auth_invitation_id", created.user.id);
          if (vendorId) await admin.from("josdor_vendors").delete().eq("id", vendorId);
          return json({ error: memberError.message }, 500);
        }
      }
      return json({ ok: true, created_user_id: created.user.id, message: "Account created. The user can sign in with the email and initial password you set. They should change it immediately." });
    }
    if (action === "bootstrap_super_admin") {
      const supplied = req.headers.get("x-josdor-bootstrap-secret") || "";
      const expected = Deno.env.get("JOSDOR_BOOTSTRAP_SECRET") || "";
      if (!expected || supplied !== expected) return json({ error: "Bootstrap authorization failed." }, 403);
      const targetEmail = String(body.email || "").trim().toLowerCase();
      const { data: users, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 100 });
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