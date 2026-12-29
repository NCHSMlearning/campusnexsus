import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const BREVO_API_KEY = (Deno.env.get("BREVO_API_KEY") || "").trim();
const BREVO_SENDER_EMAIL = (Deno.env.get("BREVO_SENDER_EMAIL") || "").trim();

const isSecureOrigin = (origin: string) => {
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch { return false; }
};
const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (body: unknown, status: number, origin: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
);
const validEmail = (value: unknown): value is string =>
  typeof value === "string" && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);

async function sendBrevo(to: string, subject: string, htmlContent: string, replyTo?: string) {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": BREVO_API_KEY,
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    body: JSON.stringify({
      sender: { name: "Campus Nexus", email: BREVO_SENDER_EMAIL },
      to: [{ email: to }],
      ...(replyTo ? { replyTo: { email: replyTo } } : {}),
      subject,
      htmlContent,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Brevo delivery failed:", response.status, JSON.stringify(payload).slice(0, 500));
    throw new Error("Brevo could not accept a registration notification.");
  }
  return payload?.messageId || null;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (!isSecureOrigin(origin)) return new Response("Secure origin required", { status: 403 });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405, origin);

  try {
    if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Supabase server credentials are unavailable.");
    if (!BREVO_API_KEY || !validEmail(BREVO_SENDER_EMAIL)) {
      console.error("Registration email function is missing BREVO_API_KEY or a valid BREVO_SENDER_EMAIL.");
      return json({ success: false, error: "Registration email service is not configured." }, 503, origin);
    }

    const body = await req.json().catch(() => ({}));
    const userId = String(body?.user_id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
      return json({ success: false, error: "A valid registration account is required." }, 400, origin);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authResult, error: authError } = await admin.auth.admin.getUserById(userId);
    const authUser = authResult?.user;
    if (authError || !authUser || authUser.user_metadata?.registration_source !== "campus_nexus_school_registration") {
      return json({ success: false, error: "Registration account could not be verified." }, 403, origin);
    }

    const createdAt = new Date(authUser.created_at).getTime();
    if (!Number.isFinite(createdAt) || Date.now() - createdAt > 30 * 60 * 1000 || createdAt > Date.now() + 60_000) {
      return json({ success: false, error: "Registration notification window has expired." }, 403, origin);
    }
    if (!validEmail(authUser.email)) return json({ success: false, error: "Registered email address is invalid." }, 400, origin);

    const appMetadata = authUser.app_metadata || {};
    if (appMetadata.registration_brevo_notified_at) {
      return json({
        success: true,
        alreadySent: true,
        applicantEmailSent: true,
        institutionEmailSent: Boolean(appMetadata.registration_brevo_institution_sent),
      }, 200, origin);
    }

    let profile: Record<string, unknown> | null = null;
    let profileError: unknown = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const result = await admin.from("consolidated_user_profiles_table")
        .select("user_id,email,full_name,role,status,student_type,student_id,admission_number,staff_id,program,department,intake_year,intake_month,current_block,institution_id,created_at")
        .eq("user_id", userId)
        .maybeSingle();
      profile = result.data as Record<string, unknown> | null;
      profileError = result.error;
      if (profile || profileError) break;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (profileError || !profile) {
      console.error("Registration profile lookup failed:", profileError);
      return json({ success: false, error: "Registration profile is not ready yet. Please retry shortly." }, 409, origin);
    }

    const role = String(profile.role || authUser.user_metadata?.role || "").toLowerCase();
    const status = String(profile.status || "").toLowerCase();
    if (!["student", "lecturer"].includes(role) || status !== "pending" || !profile.institution_id) {
      return json({ success: false, error: "This account is not an eligible pending institution registration." }, 403, origin);
    }

    const { data: institution, error: institutionError } = await admin.from("institutions")
      .select("id,name,admin_email,contact_email,school_code,portal_domain,administrator_portal_url")
      .eq("id", String(profile.institution_id))
      .maybeSingle();
    if (institutionError || !institution) {
      console.error("Registration institution lookup failed:", institutionError?.message);
      return json({ success: false, error: "The institution linked to this registration could not be verified." }, 409, origin);
    }

    const requestHost = new URL(origin).hostname.toLowerCase();
    let institutionPortalHost = "";
    try {
      const configuredHost = String(institution.portal_domain || "").trim();
      if (configuredHost) {
        const portalUrl = configuredHost.startsWith("http://") || configuredHost.startsWith("https://")
          ? configuredHost : "https://" + configuredHost;
        institutionPortalHost = new URL(portalUrl).hostname.toLowerCase();
      }
    } catch { institutionPortalHost = ""; }
    const isCampusNexusHost = ["campusnexus.co.ke", "www.campusnexus.co.ke"].includes(requestHost);
    if (!isCampusNexusHost && (!institutionPortalHost || requestHost !== institutionPortalHost)) {
      return json({ success: false, error: "Registration origin does not match the institution portal." }, 403, origin);
    }

    const applicantEmail = authUser.email.toLowerCase();
    const applicantName = String(profile.full_name || authUser.user_metadata?.full_name || applicantEmail).slice(0, 120);
    const institutionName = String(institution.name || "Your institution").slice(0, 160);
    const adminEmail = [institution.admin_email, institution.contact_email]
      .map(value => String(value || "").trim().toLowerCase())
      .find(validEmail) || "";
    // Applicant-facing account-created emails use the dedicated exam login URL.
    // The account is still pending approval, so the email clearly explains that
    // access becomes available only after the institution approves the account.
    const examLoginUrl = "https://campusnexus.co.ke/examlogin";
    // Institution administrators continue to receive the institution portal link.
    const reviewUrl = "https://campusnexus.co.ke/platform/login";
    const programOrDepartment = role === "student"
      ? String(profile.program || authUser.user_metadata?.program || "Not provided")
      : String(profile.department || authUser.user_metadata?.department || "Not provided");
    const isApplication = role === "student" && String(profile.student_type || "").toLowerCase() === "new";
    const identifier = isApplication ? "Issued when your admission is approved"
      : String(profile.admission_number || profile.student_id || profile.staff_id || authUser.user_metadata?.student_id || "Pending assignment");

        const applicantHtml = `
      <div style="margin:0;padding:24px 12px;background:#f4f3f8;background-image:linear-gradient(#f4f3f8,#f4f3f8);font-family:Arial,Helvetica,sans-serif;color:#241b32">
        <div style="max-width:620px;margin:0 auto;background:#ffffff;background-image:linear-gradient(#ffffff,#ffffff);border:1px solid #e8e2ee;border-radius:18px;overflow:hidden">
          <div style="padding:22px 28px;background:#ffffff;background-image:linear-gradient(#ffffff,#ffffff);border-bottom:4px solid #a41478">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
              <td style="font-size:21px;font-weight:800;letter-spacing:-.5px;color:#35105f">◆ Campus Nexus</td>
              <td align="right" style="font-size:12px;line-height:1.4;color:#62576d;font-weight:700">INSTITUTIONAL<br/>COMMUNICATION</td>
            </tr></table>
            <div style="margin-top:15px;font-size:13px;line-height:1.5;color:#6c6076;font-weight:700">${esc(institutionName)}</div>
          </div>
          <div style="padding:30px 28px 12px">
            <p style="margin:0 0 18px;font-size:16px;color:#30243d">Hello ${esc(applicantName)},</p>
            <div style="font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#a41478">${isApplication ? "Admission application" : "Registration confirmation"}</div>
            <h1 style="margin:8px 0 12px;font-size:29px;line-height:1.2;letter-spacing:-.7px;color:#35105f">${isApplication ? "Application received" : "Registration received"}</h1>
            <p style="margin:0;font-size:15px;line-height:1.7;color:#625b6b">${isApplication ? `You have applied for admission to ${esc(institutionName)}. Please wait for an email confirming your admission.` : `Your ${esc(role)} registration has been received successfully by ${esc(institutionName)}. Thank you for choosing to be part of our academic community.`}</p>
          </div>
          <div style="padding:18px 28px 8px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #ead8e8;border-radius:13px;background:#fcf5fb;background-image:linear-gradient(#fcf5fb,#fcf5fb)"><tr><td style="padding:18px">
              <div style="font-size:12px;font-weight:700;color:#6f5570;margin-bottom:7px">CURRENT ACCOUNT STATUS</div>
              <div style="display:inline-block;padding:8px 13px;border-radius:20px;background:#f3d9ef;background-image:linear-gradient(#f3d9ef,#f3d9ef);color:#8b126b;font-size:14px;font-weight:800">Pending approval</div>
              <p style="margin:11px 0 0;font-size:13px;line-height:1.6;color:#625b6b">The institution will review your details. Access to the relevant portal will be available after your account has been approved.</p>
            </td></tr></table>
          </div>
          <div style="padding:22px 28px 26px">
            <h2 style="margin:0 0 12px;font-size:17px;color:#35105f">Your registration details</h2>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px">
              <tr><td width="34%" style="padding:11px 8px;border-bottom:1px solid #eee9f1;color:#7a7182">Name</td><td style="padding:11px 8px;border-bottom:1px solid #eee9f1;color:#30243d;font-weight:700">${esc(applicantName)}</td></tr>
              <tr><td style="padding:11px 8px;border-bottom:1px solid #eee9f1;color:#7a7182">Email</td><td style="padding:11px 8px;border-bottom:1px solid #eee9f1;color:#30243d;word-break:break-word">${esc(applicantEmail)}</td></tr>
              <tr><td style="padding:11px 8px;border-bottom:1px solid #eee9f1;color:#7a7182">${isApplication ? "Admission number" : role === "student" ? "Student ID" : "Staff ID"}</td><td style="padding:11px 8px;border-bottom:1px solid #eee9f1;color:#30243d;font-weight:600">${esc(identifier)}</td></tr>
              <tr><td style="padding:11px 8px;color:#7a7182">${role === "student" ? "Programme" : "Department"}</td><td style="padding:11px 8px;color:#30243d;font-weight:600">${esc(programOrDepartment)}</td></tr>
            </table>
            <div style="margin:24px 0 12px;text-align:center"><a href="https://campusnexus.co.ke" style="display:inline-block;padding:13px 24px;border-radius:9px;background:#a41478;background-image:linear-gradient(#a41478,#a41478);color:#ffffff;text-decoration:none;font-size:14px;font-weight:700">Visit Campus Nexus &nbsp; &#8594;</a></div>
            <p style="margin:0;text-align:center;font-size:12px;line-height:1.6;color:#817889">Please wait for an approval notification from your institution before attempting to access restricted portal services.</p>
          </div>
          <div style="padding:20px 28px;background:#35105f;background-image:linear-gradient(#35105f,#35105f);color:#ffffff">
            <div style="font-size:15px;font-weight:800">${esc(institutionName)}</div>
            <div style="margin-top:6px;font-size:12px;line-height:1.6;color:#e8dced">This is an automated registration notification sent through Campus Nexus. For assistance, contact your institution's administration office.</div>
          </div>
          <div style="padding:12px 20px;text-align:center;background:#24103e;background-image:linear-gradient(#24103e,#24103e);color:#d9cde3;font-size:11px">Powered by Campus Nexus &nbsp;|&nbsp; © ${new Date().getFullYear()}</div>
        </div>
      </div>`;

    const adminRows = [
      ["Applicant", applicantName], ["Email", applicantEmail], ["Account type", role],
      [role === "student" ? "Student ID" : "Staff ID", identifier],
      [role === "student" ? "Programme" : "Department", programOrDepartment],
      ["School code", String(institution.school_code || "Not available")],
      ["Account status", "Pending approval"],
    ].map(([label, value]) => `<tr><th align="left" style="padding:10px;border-bottom:1px solid #e8eef3;color:#718096">${esc(label)}</th><td style="padding:10px;border-bottom:1px solid #e8eef3;font-weight:600">${esc(value)}</td></tr>`).join("");
        const adminHtml = `
      <div style="margin:0;padding:24px 12px;background:#f4f3f8;background-image:linear-gradient(#f4f3f8,#f4f3f8);font-family:Arial,Helvetica,sans-serif;color:#241b32">
        <div style="max-width:640px;margin:0 auto;background:#ffffff;background-image:linear-gradient(#ffffff,#ffffff);border:1px solid #e8e2ee;border-radius:16px;overflow:hidden">
          <div style="padding:22px 26px;background:#35105f;background-image:linear-gradient(#35105f,#35105f);color:#ffffff;border-bottom:4px solid #c21b91">
            <div style="font-size:12px;font-weight:800;letter-spacing:1.5px;color:#f2c5e6">CAMPUS NEXUS &nbsp; / &nbsp; ADMIN ALERT</div>
            <h1 style="margin:10px 0 5px;font-size:24px;line-height:1.25">New registration awaiting review</h1>
            <p style="margin:0;font-size:13px;color:#eadcf0">${esc(institutionName)}</p>
          </div>
          <div style="padding:25px 26px">
            <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#625b6b">A new ${esc(role)} account has been submitted and requires institutional review.</p>
            <div style="margin-bottom:10px;font-size:12px;font-weight:800;letter-spacing:1px;color:#a41478">REGISTRATION SUMMARY</div>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;border:1px solid #eee9f1">${adminRows}</table>
            <div style="margin:24px 0 12px"><a href="${reviewUrl}" style="display:inline-block;padding:13px 20px;border-radius:9px;background:#a41478;background-image:linear-gradient(#a41478,#a41478);color:#ffffff;text-decoration:none;font-size:14px;font-weight:700">Review in Institution Portal &nbsp; &#8594;</a></div>
            <p style="margin:0;font-size:12px;line-height:1.6;color:#817889">The account remains pending until an authorised institution administrator approves it.</p>
          </div>
          <div style="padding:16px 26px;background:#f8f5fa;background-image:linear-gradient(#f8f5fa,#f8f5fa);color:#776b80;font-size:11px;line-height:1.5">Automated notification · Campus Nexus</div>
        </div>
      </div>`;

    const applicantMessageId = await sendBrevo(
      applicantEmail,
      `${isApplication ? "Admission application received" : "Registration received"} — ${institutionName}`,
      applicantHtml,
    );
    let institutionMessageId: string | null = null;
    if (adminEmail && adminEmail !== applicantEmail) {
      institutionMessageId = await sendBrevo(
        adminEmail,
        `New ${role} registration awaiting approval — ${institutionName}`,
        adminHtml,
        applicantEmail,
      );
    }

    const notifiedAt = new Date().toISOString();
    const { error: metadataError } = await admin.auth.admin.updateUserById(userId, {
      app_metadata: {
        ...appMetadata,
        registration_brevo_notified_at: notifiedAt,
        registration_brevo_institution_sent: Boolean(institutionMessageId),
      },
    });
    if (metadataError) console.error("Could not record registration email idempotency marker:", metadataError.message);

    console.log("Registration emails accepted by Brevo:", {
      userId,
      applicantMessageId,
      institutionMessageId,
      institutionRecipientConfigured: Boolean(adminEmail),
    });
    return json({
      success: true,
      applicantEmailSent: true,
      institutionEmailSent: Boolean(institutionMessageId),
      institutionRecipientConfigured: Boolean(adminEmail),
    }, 200, origin);
  } catch (error) {
    console.error("Registration Brevo notification failed:", error instanceof Error ? error.message : "Unknown error");
    return json({ success: false, error: error instanceof Error ? error.message : "Unable to send registration notifications." }, 500, origin);
  }
});
