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

// Email layout shared with the results email. Light surfaces use solid colours only:
// a gradient or background image on them stops dark-mode mail apps from darkening the
// background while they still lighten the text, which leaves the message unreadable.
type Brand = { name: string; logo_url?: unknown; primary_color?: unknown; secondary_color?: unknown };
const hex = (v: unknown, fallback: string) => /^#[0-9a-f]{6}$/i.test(String(v || "")) ? String(v) : fallback;

function emailShell(brand: Brand, eyebrow: string, title: string, preview: string, rows: string) {
  const primary = hex(brand.primary_color, "#123B63");
  const secondary = hex(brand.secondary_color, "#16A6A1");
  const name = esc(brand.name);
  const logoUrl = String(brand.logo_url || "").trim();
  const logo = /^https:\/\//i.test(logoUrl)
    ? `<img src="${esc(logoUrl)}" width="54" height="54" alt="${name} logo" style="display:block;width:54px;height:54px;object-fit:contain;border:0;border-radius:12px;background:#ffffff;padding:5px;margin:0 auto 12px">`
    : `<div style="width:54px;height:54px;line-height:54px;border-radius:15px;background:#ffffff;color:${primary};font-size:24px;font-weight:800;text-align:center;margin:0 auto 12px">${esc(brand.name.trim().charAt(0).toUpperCase())}</div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#172b42;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#f1f5f9"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f0;text-align:left">
<tr><td align="center" style="padding:30px 24px 28px;background:${primary};background-image:linear-gradient(135deg,${primary},${secondary});color:#ffffff;text-align:center">${logo}<div style="font-size:11px;line-height:16px;letter-spacing:2px;font-weight:700;color:#dbeafe">${esc(eyebrow)}</div><div style="font-size:25px;line-height:32px;font-weight:800;color:#ffffff;margin-top:9px">${esc(title)}</div><div style="font-size:14px;line-height:21px;color:#eaf4ff;margin-top:8px">${name}</div></td></tr>
${rows}
<tr><td align="center" style="padding:21px 20px;background:#f8fafc;border-top:1px solid #e8eef5;text-align:center"><div style="font-size:13px;font-weight:700;color:#334b63">${name}</div><div style="font-size:12px;line-height:19px;color:#64748b;margin-top:5px">Powered by Campus Nexus</div><div style="font-size:11px;line-height:17px;color:#64748b;margin-top:8px">This is an automated notification. For help, contact your institution's administration office.</div></td></tr>
</table><div style="font-size:11px;line-height:17px;color:#64748b;padding:14px 8px">&copy; ${new Date().getFullYear()} Campus Nexus</div></td></tr></table></body></html>`;
}

// Body blocks. Arguments named "html" must already be escaped.
const greeting = (name: string, html: string) =>
  `<tr><td style="padding:30px 30px 12px"><div style="font-size:17px;line-height:25px;font-weight:700;color:#142d48">Dear ${esc(name)},</div><p style="font-size:15px;line-height:24px;color:#52657a;margin:12px 0 0">${html}</p></td></tr>`;
const summary = (heading: string, items: [string, unknown][]) =>
  `<tr><td style="padding:14px 30px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#f8fafc;border:1px solid #e5edf5;border-radius:13px"><tr><td style="padding:18px 20px"><div style="font-size:11px;line-height:16px;letter-spacing:1.2px;font-weight:700;color:#64748b">${esc(heading)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;font-size:14px">${
    items.map(([label, value], i) => {
      const line = i < items.length - 1 ? "border-bottom:1px solid #e2e8f0;" : "";
      return `<tr><td valign="top" style="padding:10px 12px 10px 0;color:#64748b;white-space:nowrap;${line}">${esc(label)}</td><td align="right" style="padding:10px 0;color:#142d48;font-weight:700;word-break:break-word;${line}">${esc(value)}</td></tr>`;
    }).join("")
  }</table></td></tr></table></td></tr>`;
const button = (brand: Brand, url: string, label: string, note: string) => {
  const primary = hex(brand.primary_color, "#123B63");
  return `<tr><td align="center" style="padding:22px 30px 12px;text-align:center"><a href="${esc(url)}" style="display:inline-block;background:${primary};color:#ffffff;text-decoration:none;font-size:15px;line-height:20px;font-weight:700;padding:15px 28px;border-radius:9px">${esc(label)}</a><p style="font-size:12px;line-height:19px;color:#64748b;margin:14px 0 0">${esc(note)}</p></td></tr>`;
};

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
      .select("id,name,logo_url,primary_color,secondary_color,admin_email,contact_email,school_code,portal_domain,administrator_portal_url")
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
    const portalUrl = "https://campusnexus.co.ke/platform/login?school_code=" + encodeURIComponent(String(institution.school_code || ""));
    const portalName = role === "student" ? "Student Portal" : "Lecturer Portal";
    // Institution administrators continue to receive the institution portal link.
    const reviewUrl = "https://campusnexus.co.ke/platform/login";
    const programOrDepartment = role === "student"
      ? String(profile.program || authUser.user_metadata?.program || "Not provided")
      : String(profile.department || authUser.user_metadata?.department || "Not provided");
    const isApplication = role === "student" && String(profile.student_type || "").toLowerCase() === "new";
    const identifier = isApplication ? "Issued when your admission is approved"
      : String(profile.admission_number || profile.student_id || profile.staff_id || authUser.user_metadata?.student_id || "Pending assignment");

    const brand: Brand = { ...institution, name: institutionName };
    const idLabel = isApplication ? "Admission number" : role === "student" ? "Student ID" : "Staff ID";
    const programLabel = role === "student" ? "Programme" : "Department";
    const applicantTitle = isApplication ? "Application received" : "Registration received";

    const applicantHtml = emailShell(
      brand,
      isApplication ? "ADMISSION APPLICATION" : "REGISTRATION CONFIRMATION",
      applicantTitle,
      `${applicantTitle}. Your account is pending approval.`,
      greeting(applicantName, isApplication
        ? `You have applied for admission to ${esc(institutionName)}. Please wait for an email confirming your admission.`
        : `Your ${esc(role)} registration has been received successfully by ${esc(institutionName)}. Thank you for choosing to be part of our academic community.`) +
      `<tr><td style="padding:14px 30px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#fffbeb;border:1px solid #fde68a;border-radius:13px"><tr><td style="padding:18px 20px"><span style="display:inline-block;padding:5px 12px;background:#fef3c7;color:#92400e;border-radius:20px;font-size:13px;font-weight:800">Pending approval</span><p style="font-size:13px;line-height:21px;color:#78350f;margin:10px 0 0">The institution will review your details. Access to the portal will be available after your account has been approved.</p></td></tr></table></td></tr>` +
      summary("YOUR REGISTRATION DETAILS", [
        ["Name", applicantName], ["Email", applicantEmail], [idLabel, identifier], [programLabel, programOrDepartment],
      ]) +
      button(brand, portalUrl, "Open " + portalName, "You can sign in once your institution has approved your account.") +
      `<tr><td align="center" style="padding:4px 30px 18px;text-align:center;font-size:13px;line-height:21px;color:#52657a">Meanwhile, you can <a href="https://campusnexus.co.ke" style="color:${hex(brand.primary_color, "#123B63")};font-weight:700">visit the Campus Nexus platform</a>.</td></tr>`,
    );

    const adminHtml = emailShell(
      brand,
      "ADMIN ALERT",
      "New registration awaiting review",
      `${applicantName} has registered and is waiting for approval.`,
      `<tr><td style="padding:30px 30px 12px"><p style="font-size:15px;line-height:24px;color:#52657a;margin:0">A new ${esc(role)} account has been submitted and requires institutional review.</p></td></tr>` +
      summary("REGISTRATION SUMMARY", [
        ["Applicant", applicantName], ["Email", applicantEmail], ["Account type", role.charAt(0).toUpperCase() + role.slice(1)], [idLabel, identifier],
        [programLabel, programOrDepartment], ["School code", institution.school_code || "Not available"], ["Account status", "Pending approval"],
      ]) +
      button(brand, reviewUrl, "Review in Institution Portal", "The account remains pending until an authorised institution administrator approves it."),
    );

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
