import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const BREVO = (Deno.env.get("BREVO_API_KEY") || "").trim();
const SENDER = (Deno.env.get("BREVO_SENDER_EMAIL") || "").trim();
const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const reply = (body: unknown, status: number, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]!));
const validEmail = (v: unknown): v is string => typeof v === "string" && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

type Attachment = { name: string; content: string };
async function send(to: string, subject: string, htmlContent: string, textContent: string, attachment: Attachment[] = []) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": BREVO, "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({
      sender: { name: "Campus Nexus", email: SENDER },
      to: [{ email: to }],
      subject, htmlContent, textContent,
      ...(attachment.length ? { attachment } : {})
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("Brevo approval email error", res.status, JSON.stringify(data).slice(0, 400));
    throw new Error("Brevo could not accept the approval email.");
  }
  return data?.messageId || null;
}

let failureStage = "request";

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "https://campusnexus.co.ke";
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return reply({ success:false, error:"Method not allowed" },405,origin);
  try {
    failureStage = "configuration";
    if (!SUPABASE_URL || !SERVICE || !BREVO || !validEmail(SENDER)) throw new Error("Approval email service is not configured.");
    failureStage = "authentication";
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return reply({success:false,error:"Authentication required."},401,origin);
    const admin = createClient(SUPABASE_URL,SERVICE,{auth:{persistSession:false,autoRefreshToken:false}});
    const callerClient = createClient(SUPABASE_URL,Deno.env.get("SUPABASE_ANON_KEY") || "",{
      global:{headers:{Authorization:authHeader}},auth:{persistSession:false,autoRefreshToken:false}
    });
    const {data:callerData,error:callerError}=await callerClient.auth.getUser();
    if(callerError || !callerData.user) return reply({success:false,error:"Your session could not be verified."},401,origin);
    const callerId=callerData.user.id;
    const {data:superadmin}=await callerClient.rpc("is_current_user_superadmin");
    const body=await req.json().catch(()=>({}));
    const userId=String(body?.user_id||"").trim();
    if(!uuid.test(userId)) return reply({success:false,error:"A valid approved account is required."},400,origin);

    failureStage = "approved_profile_lookup";
    const {data:profile,error:profileError}=await admin.from("consolidated_user_profiles_table")
      .select("user_id,email,full_name,role,status,login_enabled,student_type,student_id,admission_number,staff_id,program,department,intake_year,intake_month,current_block,institution_id")
      .eq("user_id",userId).maybeSingle();
    if(profileError || !profile) return reply({success:false,error:"Approved account could not be found."},404,origin);
    const approvedRole = ["student","lecturer"].includes(String(profile.role||"").trim().toLowerCase());
    const approvedStatus = ["approved","active"].includes(String(profile.status||"").trim().toLowerCase());
    const loginEnabled = profile.login_enabled === true || String(profile.login_enabled).trim().toLowerCase() === "true";
    const hasInstitution = Boolean(profile.institution_id);
    if(!approvedRole || !approvedStatus || !loginEnabled || !hasInstitution) {
      return reply({
        success:false,
        error:"The account is not fully approved or login is not enabled.",
        stage:"approval_state",
        checks:{approvedRole,approvedStatus,loginEnabled,hasInstitution},
        accountStatus:String(profile.status||""),
        accountRole:String(profile.role||"")
      },409,origin);
    }

    // The approval RPC transaction creates/activates institution_users before this
    // function is invoked. The profile's approved + login_enabled state is the
    // authoritative recipient gate; do not block delivery on a stale membership read.
    failureStage = "administrator_authorization";
    if(superadmin!==true) {
      const {data:callerMembership}=await admin.from("institution_users").select("id")
        .eq("user_id",callerId).eq("institution_id",profile.institution_id).eq("role","institution_admin").eq("status","active").maybeSingle();
      if(!callerMembership) return reply({success:false,error:"You are not an active administrator for this institution."},403,origin);
    }

    failureStage = "recipient_lookup";
    const {data:authData,error:authError}=await admin.auth.admin.getUserById(userId);
    const authUser=authData?.user;
    const recipientEmail = validEmail(authUser?.email) ? authUser.email : profile.email;
    if(!validEmail(recipientEmail)) return reply({success:false,error:"The approved account does not have a valid email address.",stage:"recipient_email"},409,origin);
    const metadata=authUser.app_metadata||{};
    if(metadata.registration_approval_email_sent_at && body?.resend !== true) {
      return reply({success:true,alreadySent:true,recipient:recipientEmail},200,origin);
    }
    failureStage = "institution_lookup";
    const {data:inst,error:instError}=await admin.from("institutions")
      .select("name,logo_url,primary_color,secondary_color,portal_domain,custom_login_url,website_url,school_code")
      .eq("id",profile.institution_id).maybeSingle();
    if(instError || !inst) return reply({success:false,error:"Institution details could not be loaded."},409,origin);

    // Account-approval emails must direct users to the dedicated examination
    // authentication page, never the general student/institution portal login.
    // Use the canonical route so institution custom-login settings cannot redirect
    // an approved learner or lecturer to the wrong authentication flow.
    // Admitted applicants sign in to the student portal; everyone else keeps the exam login.
    const isAdmission=String(profile.role||"").toLowerCase()==="student" && String(profile.student_type||"").toLowerCase()==="new";
    const portalUrl = isAdmission
      ? "https://campusnexus.co.ke/platform/login?school_code="+encodeURIComponent(String(inst.school_code||""))
      : "https://campusnexus.co.ke/examlogin";
    const portalLabel = isAdmission ? "Open Student Portal" : "Open Exam Login";
    const name=String(profile.full_name||authUser.user_metadata?.full_name||"there").slice(0,120);
    const institution=String(inst.name||"your institution").slice(0,160);
    const role=String(profile.role).toLowerCase();
    const program=role==="student" ? String(profile.program||"Not specified") : String(profile.department||"Not specified");
    const identifier=String(profile.admission_number||profile.student_id||profile.staff_id||"To be assigned");
    const brand: Brand = { ...inst, name: institution };
    const subject="Your account has been approved — "+institution;
    const html=emailShell(
      brand,
      "ACCOUNT APPROVAL",
      "You're officially approved!",
      "Your "+role+" account is now active.",
      greeting(name, "Great news! Your "+esc(role)+" account has been reviewed and approved by <strong>"+esc(institution)+"</strong>. Your account is now active and your portal access has been enabled.") +
      summary("YOUR APPROVED ACCOUNT", [
        ["Full name", name], ["Account type", role.charAt(0).toUpperCase()+role.slice(1)],
        [role==="student"?"Admission number":"Staff number", identifier],
        [role==="student"?"Programme":"Department", program],
      ]) +
      "<!--admission-pack-->" +
      button(brand, portalUrl, portalLabel, "Sign in with the email address and password you set when you applied. If you have not set a password or cannot sign in, use the password reset option on the login page."),
    );
    const textContent=`Hello ${name}, your ${role} account at ${institution} has been approved. Your login access is enabled. Programme/Department: ${program}. Account number: ${identifier}. ${portalLabel}: ${portalUrl}`;

    failureStage = "admission_pack";
    const attachments: Attachment[] = [];
    const links: string[] = [];
    if (isAdmission) {
      const {data:pack,error:packError}=await admin.from("institution_admission_pack")
        .select("title,file_path,file_name,file_size,program_code")
        .eq("institution_id",profile.institution_id).order("created_at");
      if(packError) throw new Error("The admission documents could not be loaded.");
      let attached=0;
      for (const item of (pack||[]).filter(f=>!f.program_code || String(f.program_code).toUpperCase()===String(profile.program||"").toUpperCase())) {
        // Keep the message deliverable: attach up to 8 MB, link the rest for 7 days.
        if (attached + item.file_size <= 8*1024*1024) {
          const {data:file,error}=await admin.storage.from("admission-pack").download(item.file_path);
          if(error || !file) throw new Error("Could not read admission document: "+item.title);
          const bytes=new Uint8Array(await file.arrayBuffer());
          let binary=""; for(let i=0;i<bytes.length;i+=0x8000) binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
          attachments.push({name:item.file_name,content:btoa(binary)});
          attached+=bytes.length;
          links.push("<li>"+esc(item.title)+" (attached)</li>");
        } else {
          const {data:signed,error}=await admin.storage.from("admission-pack").createSignedUrl(item.file_path,7*24*3600);
          if(error || !signed) throw new Error("Could not link admission document: "+item.title);
          links.push('<li><a href="'+esc(signed.signedUrl)+'">'+esc(item.title)+"</a> (link valid for 7 days)</li>");
        }
      }
    }
    const packHtml = links.length
      ? '<tr><td style="padding:14px 30px 0;font-size:13px;line-height:1.8;color:#142d48"><strong>Your admission documents</strong><ul style="margin:8px 0 0;padding-left:20px">'+links.join("")+"</ul></td></tr>"
      : "";
    failureStage = "brevo_delivery";
    const messageId=await send(recipientEmail,subject,html.replace("<!--admission-pack-->",packHtml),textContent,attachments);
    failureStage = "delivery_record";
    const {error:markError}=authUser ? await admin.auth.admin.updateUserById(userId,{app_metadata:{...metadata,registration_approval_email_sent_at:new Date().toISOString()}}) : {error:new Error("Auth user record unavailable after successful email delivery.")};
    const {error:logError}=await admin.from("notification_delivery_logs").upsert({
      institution_id:profile.institution_id,recipient_user_id:userId,recipient_email:recipientEmail,
      notification_type:"registration_approved",entity_type:"registration",entity_id:userId,
      delivery_status:"accepted",provider:"brevo",provider_message_id:messageId,
      accepted_at:new Date().toISOString(),attempted_at:new Date().toISOString(),error_message:null
    },{onConflict:"notification_type,entity_type,entity_id,recipient_user_id"});
    if(logError) console.error("Approval notification log could not be saved:",logError.message);
    if(markError) console.error("Could not save approval email idempotency marker:",markError.message);
    console.log("Approval email accepted by Brevo",{userId,messageId});
    return reply({success:true,recipient:recipientEmail,messageId},200,origin);
  } catch(error) {
    console.error("Approval email failed:",{stage:failureStage,message:error instanceof Error?error.message:"Unknown error"});
    return reply({success:false,error:error instanceof Error?error.message:"Unable to send approval email.",stage:failureStage},500,origin);
  }
});