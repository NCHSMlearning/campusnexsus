import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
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
  // Reuse the Brevo credentials already configured for Campus Nexus email Edge Functions.
  const brevoKey = (Deno.env.get("BREVO_API_KEY") || "").trim();
  const senderEmail = (Deno.env.get("BREVO_SENDER_EMAIL") || "").trim();
  if (!url || !anon || !service) return json({ ok: false, error: "Supabase server configuration is incomplete." }, 503);
  if (!brevoKey || !validEmail(senderEmail)) {
    console.error("JOSDOR email notifications require the existing BREVO_API_KEY and BREVO_SENDER_EMAIL secrets.");
    return json({ ok: false, error: "The existing email sender is not configured." }, 503);
  }

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ ok: false, error: "Sign in is required." }, 401);
  const callerClient = createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await callerClient.auth.getUser();
  if (authError || !authData.user) return json({ ok: false, error: "Your session is invalid or expired." }, 401);

  try {
    const body = await req.json().catch(() => ({}));
    const notificationId = String(body.notification_id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(notificationId)) {
      return json({ ok: false, error: "A valid notification ID is required." }, 400);
    }

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: notification, error: lookupError } = await admin
      .from("josdor_notifications")
      .select("id,farm_id,recipient_user_id,title,message,scheduled_for,email_status")
      .eq("id", notificationId)
      .eq("recipient_user_id", authData.user.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!notification) return json({ ok: false, error: "Notification not found for this account." }, 404);
    if (notification.email_status === "sent" || notification.email_status === "skipped") {
      return json({ ok: true, already_processed: true, status: notification.email_status });
    }
    if (notification.scheduled_for && new Date(notification.scheduled_for).getTime() > Date.now()) {
      return json({ ok: true, scheduled: true, sent: false });
    }

    const recipientEmail = String(authData.user.email || "").trim().toLowerCase();
    if (!validEmail(recipientEmail)) return json({ ok: false, error: "Your account does not have a valid email address." }, 422);

    // Atomic claim prevents duplicate emails when multiple app sessions process the same notification.
    const now = new Date();
    const staleClaim = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
    const { data: claimed, error: claimError } = await admin
      .from("josdor_notifications")
      .update({ email_claimed_at: now.toISOString(), email_error: null })
      .eq("id", notificationId)
      .eq("recipient_user_id", authData.user.id)
      .eq("email_status", "pending")
      .or("email_claimed_at.is.null,email_claimed_at.lt." + staleClaim)
      .select("id")
      .maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return json({ ok: true, already_sent_or_processing: true });

    const { data: farm } = await admin.from("josdor_farms").select("name").eq("id", notification.farm_id).maybeSingle();
    const farmName = String(farm?.name || "Your JOSDOR farm").slice(0, 120);
    const title = String(notification.title || "Farm notification").slice(0, 180);
    const message = String(notification.message || "").slice(0, 3000);
    const sentAt = new Date().toISOString();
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
            <p style="margin-top:24px;font-size:12px;color:#718078">This is an automated JOSDOR notification sent to the email address on your account.</p>
          </div>
        </div>
      </div>`;
    const textContent = `${title}\n\n${message}\n\nFarm: ${farmName}\nJOSDOR Farm Management`;

    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": brevoKey, "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          sender: { name: "JOSDOR Farm Management", email: senderEmail },
          to: [{ email: recipientEmail }],
          subject: `JOSDOR · ${title}`,
          htmlContent,
          textContent,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        console.error("JOSDOR email delivery rejected by Brevo:", response.status, JSON.stringify(result).slice(0, 400));
        throw new Error("The email provider could not accept this notification.");
      }
      const { error: sentUpdateError } = await admin.from("josdor_notifications")
        .update({ email_status: "sent", email_sent_at: sentAt, email_claimed_at: null, email_error: null })
        .eq("id", notificationId).eq("recipient_user_id", authData.user.id);
      if (sentUpdateError) throw sentUpdateError;
      return json({ ok: true, sent: true, message_id: result?.messageId || null });
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message : "Email delivery failed.";
      await admin.from("josdor_notifications")
        .update({ email_claimed_at: null, email_error: message.slice(0, 500) })
        .eq("id", notificationId).eq("recipient_user_id", authData.user.id);
      throw sendError;
    }
  } catch (error) {
    console.error("JOSDOR email notification failed:", error instanceof Error ? error.message : "Unknown error");
    return json({ ok: false, error: error instanceof Error ? error.message : "Email notification failed." }, 500);
  }
});