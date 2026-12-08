import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-josdor-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
);
const validEmail = (value: unknown): value is string =>
  typeof value === "string" && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST required." }, 405);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const brevoKey = (Deno.env.get("BREVO_API_KEY") || "").trim();
  const senderEmail = (Deno.env.get("BREVO_SENDER_EMAIL") || "").trim();
  if (!url || !anon || !service) return json({ ok: false, error: "Supabase server configuration is incomplete." }, 503);
  if (!brevoKey || !validEmail(senderEmail)) {
    console.error("JOSDOR email sender secrets are missing or invalid.");
    return json({ ok: false, error: "The existing email sender is not configured." }, 503);
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const cronSecret = req.headers.get("x-josdor-cron-secret") || "";
  let cronMode = false;
  let caller: any = null;

  // Scheduled calls use a high-entropy secret stored in Supabase Vault.
  if (cronSecret) {
    const { data, error } = await admin.rpc("validate_josdor_email_cron_secret", { candidate_secret: cronSecret });
    if (error) {
      console.error("JOSDOR cron secret validation failed:", error.message);
      return json({ ok: false, error: "Scheduled authorization could not be verified." }, 503);
    }
    if (data !== true) return json({ ok: false, error: "Scheduled authorization failed." }, 401);
    cronMode = true;
  } else {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json({ ok: false, error: "Sign in is required." }, 401);
    const callerClient = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await callerClient.auth.getUser();
    if (authError || !authData.user) return json({ ok: false, error: "Your session is invalid or expired." }, 401);
    caller = authData.user;
  }

  async function deliver(notification: any, recipientEmail: string) {
    if (notification.email_status === "sent" || notification.email_status === "skipped" || notification.email_status === "failed") {
      return { status: notification.email_status, skipped: true };
    }
    if (notification.scheduled_for && new Date(notification.scheduled_for).getTime() > Date.now()) {
      return { status: "scheduled", skipped: true };
    }
    if (!validEmail(recipientEmail)) {
      await admin.from("josdor_notifications").update({
        email_status: "skipped", email_claimed_at: null,
        email_error: "Recipient account has no valid email address."
      }).eq("id", notification.id).eq("email_status", "pending");
      return { status: "skipped", reason: "no_valid_recipient_email" };
    }

    const now = new Date();
    const staleClaim = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
    const { data: claimed, error: claimError } = await admin.from("josdor_notifications")
      .update({ email_claimed_at: now.toISOString(), email_error: null, email_attempts: (notification.email_attempts || 0) + 1 })
      .eq("id", notification.id)
      .eq("email_status", "pending")
      .or("email_claimed_at.is.null,email_claimed_at.lt." + staleClaim)
      .select("id,email_attempts")
      .maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return { status: "processing", skipped: true };

    try {
      const { data: farm } = await admin.from("josdor_farms").select("name").eq("id", notification.farm_id).maybeSingle();
      const farmName = String(farm?.name || "Your JOSDOR farm").slice(0, 120);
      const title = String(notification.title || "Farm notification").slice(0, 180);
      const message = String(notification.message || "").slice(0, 3000);
      const htmlContent = `
        <div style="margin:0;padding:28px 12px;background:#f3f8f5;font-family:Arial,sans-serif;color:#17352b">
          <div style="max-width:620px;margin:auto;background:#fff;border:1px solid #dce9e1;border-radius:18px;overflow:hidden">
            <div style="padding:24px 28px;background:#075b43;color:#fff">
              <div style="font-size:11px;font-weight:bold;letter-spacing:2px;color:#c6efda">JOSDOR FARM MANAGEMENT</div>
              <h1 style="margin:12px 0 4px;font-size:22px">${esc(title)}</h1>
              <p style="margin:0;color:#d8f1e4;font-size:13px">${esc(farmName)}</p>
            </div>
            <div style="padding:26px 28px">
              <p style="font-size:14px;line-height:1.75;color:#40584d;white-space:pre-line">${esc(message)}</p>
              <p style="margin-top:24px;font-size:12px;color:#718078">Automated JOSDOR farm notification.</p>
            </div>
          </div>
        </div>`;
      const textContent = `${title}\n\n${message}\n\nFarm: ${farmName}\nJOSDOR Farm Management`;
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": brevoKey, "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          sender: { name: "JOSDOR Farm Management", email: senderEmail },
          to: [{ email: recipientEmail }],
          subject: `JOSDOR · ${title}`,
          htmlContent, textContent,
        }),
      });
      const providerResult = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error("Email provider rejected delivery (" + response.status + ").");
      const { error: updateError } = await admin.from("josdor_notifications")
        .update({ email_status: "sent", email_sent_at: new Date().toISOString(), email_claimed_at: null, email_error: null })
        .eq("id", notification.id);
      if (updateError) throw updateError;
      return { status: "sent", message_id: providerResult?.messageId || null };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Email delivery failed.";
      const attempts = Number(claimed.email_attempts || 1);
      await admin.from("josdor_notifications").update({
        email_status: attempts >= 8 ? "failed" : "pending",
        email_claimed_at: null,
        email_error: reason.slice(0, 500),
      }).eq("id", notification.id);
      console.error("JOSDOR notification email failed:", notification.id, reason);
      return { status: attempts >= 8 ? "failed" : "pending", error: reason };
    }
  }

  try {
    if (cronMode) {
      const { data: pending, error } = await admin.from("josdor_notifications")
        .select("id,farm_id,recipient_user_id,title,message,scheduled_for,email_status,email_attempts,email_claimed_at")
        .eq("email_status", "pending")
        .or("scheduled_for.is.null,scheduled_for.lte." + new Date().toISOString())
        .or("email_claimed_at.is.null,email_claimed_at.lt." + new Date(Date.now() - 15 * 60 * 1000).toISOString())
        .order("created_at", { ascending: true })
        .limit(30);
      if (error) throw error;
      const results = [];
      for (const notification of pending || []) {
        const { data: authUser, error: userError } = await admin.auth.admin.getUserById(notification.recipient_user_id);
        if (userError || !authUser?.user?.email) {
          await admin.from("josdor_notifications").update({
            email_status: "skipped", email_claimed_at: null,
            email_error: "Recipient account has no valid email address."
          }).eq("id", notification.id).eq("email_status", "pending");
          results.push({ id: notification.id, status: "skipped", reason: "no_valid_recipient_email" });
          continue;
        }
        results.push({ id: notification.id, ...(await deliver(notification, authUser.user.email)) });
      }
      return json({ ok: true, mode: "scheduled", processed: results.length, results });
    }

    const body = await req.json().catch(() => ({}));
    const notificationId = String(body.notification_id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(notificationId)) {
      return json({ ok: false, error: "A valid notification ID is required." }, 400);
    }
    const { data: notification, error } = await admin.from("josdor_notifications")
      .select("id,farm_id,recipient_user_id,title,message,scheduled_for,email_status,email_attempts,email_claimed_at")
      .eq("id", notificationId)
      .eq("recipient_user_id", caller.id)
      .maybeSingle();
    if (error) throw error;
    if (!notification) return json({ ok: false, error: "Notification not found for this account." }, 404);
    return json({ ok: true, ...(await deliver(notification, caller.email || "")) });
  } catch (error) {
    console.error("JOSDOR email notification processor failed:", error instanceof Error ? error.message : "Unknown error");
    return json({ ok: false, error: error instanceof Error ? error.message : "Email notification failed." }, 500);
  }
});