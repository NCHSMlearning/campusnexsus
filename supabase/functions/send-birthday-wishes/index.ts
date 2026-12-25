import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const BREVO = (Deno.env.get("BREVO_API_KEY") || "").trim();
const SENDER = (Deno.env.get("BREVO_SENDER_EMAIL") || "").trim();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validEmail = (v: unknown): v is string => typeof v === "string" && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v);
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]!));
const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin"
});
const reply = (body: unknown, status: number, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });
const nairobiDate = () => new Intl.DateTimeFormat("en-CA", {
  timeZone:"Africa/Nairobi", year:"numeric", month:"2-digit", day:"2-digit"
}).format(new Date());

async function send(to: string, subject: string, htmlContent: string, textContent: string) {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method:"POST",
    headers:{ "api-key":BREVO, "Content-Type":"application/json", "Accept":"application/json" },
    body:JSON.stringify({ sender:{ name:"Campus Nexus", email:SENDER }, to:[{ email:to }], subject, htmlContent, textContent })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("[Birthday email] Brevo rejected message", response.status, JSON.stringify(payload).slice(0,400));
    throw new Error("Brevo did not accept the email.");
  }
  return payload?.messageId || null;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "https://campusnexus.co.ke";
  if (req.method === "OPTIONS") return new Response("ok", { headers:cors(origin) });
  if (req.method !== "POST") return reply({ success:false, error:"Method not allowed." },405,origin);
  try {
    if (!SUPABASE_URL || !SERVICE || !ANON || !BREVO || !validEmail(SENDER)) {
      return reply({ success:false, error:"Birthday email service is not configured." },503,origin);
    }
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply({ success:false, error:"Authentication required." },401,origin);
    const caller = createClient(SUPABASE_URL, ANON, {
      global:{ headers:{ Authorization:authorization } },
      auth:{ persistSession:false, autoRefreshToken:false }
    });
    const { data:authData, error:authError } = await caller.auth.getUser();
    if (authError || !authData.user) return reply({ success:false, error:"Your session could not be verified." },401,origin);
    const { data:isSuperadmin, error:roleError } = await caller.rpc("is_current_user_superadmin");
    if (roleError || isSuperadmin !== true) return reply({ success:false, error:"Only an authenticated Super Admin can send birthday messages." },403,origin);

    const body = await req.json().catch(() => ({}));
    const userIds = [...new Set((Array.isArray(body?.user_ids) ? body.user_ids : [])
      .map((id: unknown) => String(id || "").trim())
      .filter((id: string) => uuid.test(id)))].slice(0,500);
    if (!userIds.length) return reply({ success:false, error:"Select at least one valid student account." },400,origin);
    const today = nairobiDate();
    const requestedDate = String(body?.birthday_date || today).slice(0,10);
    if (requestedDate !== today) return reply({ success:false, error:"Birthday messages can only be sent for today's Kenya date." },400,origin);
    const [,month,day] = today.split("-").map(Number);
    const message = String(body?.custom_message || "Happy Birthday! The Campus Nexus community wishes you a wonderful day and a successful year ahead.").trim().slice(0,2000);
    if (!message) return reply({ success:false, error:"Birthday message cannot be empty." },400,origin);

    const admin = createClient(SUPABASE_URL, SERVICE, { auth:{ persistSession:false, autoRefreshToken:false } });
    const { data:profiles, error:profileError } = await admin.from("consolidated_user_profiles_table")
      .select("user_id,email,full_name,role,status,program,date_of_birth,institution_id")
      .in("user_id",userIds).eq("role","student").in("status",["approved","active"]).not("date_of_birth","is",null);
    if (profileError) throw new Error("Could not load eligible student profiles.");
    const eligible = (profiles || []).filter(profile => {
      const dob = String(profile.date_of_birth || "").slice(0,10);
      return dob.length >= 10 && Number(dob.slice(5,7)) === month && Number(dob.slice(8,10)) === day;
    });
    const rows: Array<Record<string,unknown>> = [];
    let sent = 0, failed = 0, skipped = 0;
    for (const profile of eligible) {
      const userId = String(profile.user_id);
      const entityId = today;
      const { data:prior } = await admin.from("notification_delivery_logs").select("delivery_status")
        .eq("notification_type","birthday_wish").eq("entity_type","birthday").eq("entity_id",entityId)
        .eq("recipient_user_id",userId).maybeSingle();
      if (prior?.delivery_status === "accepted") {
        skipped++;
        rows.push({ user_id:userId, name:profile.full_name, status:"skipped", reason:"Already accepted today" });
        continue;
      }
      let email = validEmail(profile.email) ? profile.email : "";
      if (!email) {
        const { data:authUser } = await admin.auth.admin.getUserById(userId);
        email = validEmail(authUser?.user?.email) ? authUser!.user!.email! : "";
      }
      if (!email) {
        skipped++;
        rows.push({ user_id:userId, name:profile.full_name, status:"skipped", reason:"No valid email address on the student account" });
        continue;
      }
      let institutionName = "Campus Nexus";
      let primary = "#0A3D62";
      if (profile.institution_id) {
        const { data:institution } = await admin.from("institutions").select("name,primary_color").eq("id",profile.institution_id).maybeSingle();
        if (institution?.name) institutionName = String(institution.name);
        if (/^#[0-9a-f]{6}$/i.test(String(institution?.primary_color || ""))) primary = String(institution.primary_color);
      }
      const name = String(profile.full_name || "Student").slice(0,120);
      const subject = "Happy Birthday " + name + "!";
      const html = '<div style="margin:0;padding:26px 12px;background:#f4f3f8;font-family:Arial,Helvetica,sans-serif;color:#241b32"><div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #e8e2ee;border-radius:18px;overflow:hidden"><div style="height:5px;background:linear-gradient(90deg,#35105f,#a41478,#d64aab)"></div><div style="padding:30px 28px;text-align:center;background:#35105f;color:#fff"><div style="font-size:11px;letter-spacing:2px;font-weight:800;color:#f2c5e6">CAMPUS NEXUS · CELEBRATION</div><div style="font-size:48px;margin:18px 0 8px">🎂</div><h1 style="margin:0;font-size:27px;line-height:1.25">Happy Birthday '+esc(name)+'!</h1><p style="margin:10px 0 0;color:#eadcf0;font-size:14px">'+esc(institutionName)+'</p></div><div style="padding:28px"><p style="font-size:16px;margin:0 0 14px">Dear <strong>'+esc(name)+'</strong>,</p><p style="font-size:15px;line-height:1.8;color:#625b6b;margin:0 0 16px">'+esc(message)+'</p><p style="font-size:14px;line-height:1.7;color:#625b6b">May the year ahead bring you growth, good health, meaningful achievements and many reasons to celebrate.</p><p style="margin:24px 0 0;font-weight:700;line-height:1.6;color:#35105f">Warm wishes,<br>'+esc(institutionName)+' · Campus Nexus</p></div><div style="padding:16px 22px;text-align:center;background:#f8f5fa;color:#776b80;font-size:11px">'+esc(institutionName)+' · Powered by Campus Nexus</div></div></div>';
      const textContent = "Dear " + name + ",\n\n" + message + "\n\nWarm wishes,\n" + institutionName + " · Campus Nexus";
      const attemptedAt = new Date().toISOString();
      try {
        const messageId = await send(email,subject,html,textContent);
        const acceptedAt = new Date().toISOString();
        const { error:logError } = await admin.from("notification_delivery_logs").upsert({
          institution_id:profile.institution_id, recipient_user_id:userId, recipient_email:email,
          notification_type:"birthday_wish", entity_type:"birthday", entity_id:entityId,
          delivery_status:"accepted", provider:"brevo", provider_message_id:messageId,
          attempted_at:attemptedAt, accepted_at:acceptedAt, error_message:null
        },{ onConflict:"notification_type,entity_type,entity_id,recipient_user_id" });
        if (logError) console.error("[Birthday email] Accepted email could not be logged",logError.message);
        sent++;
        rows.push({ user_id:userId, name, email, status:"accepted", provider_message_id:messageId });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Email delivery failed.";
        await admin.from("notification_delivery_logs").upsert({
          institution_id:profile.institution_id, recipient_user_id:userId, recipient_email:email,
          notification_type:"birthday_wish", entity_type:"birthday", entity_id:entityId,
          delivery_status:"failed", provider:"brevo", attempted_at:attemptedAt, error_message:reason.slice(0,500)
        },{ onConflict:"notification_type,entity_type,entity_id,recipient_user_id" });
        failed++;
        rows.push({ user_id:userId, name, email, status:"failed", reason });
      }
    }
    const notEligible = userIds.filter(id => !eligible.some(profile => String(profile.user_id) === id));
    notEligible.forEach(id => { skipped++; rows.push({ user_id:id, status:"skipped", reason:"Not an approved/active student with a birthday today" }); });
    return reply({ success:true, birthday_date:today, eligible:eligible.length, sent, failed, skipped, results:rows },200,origin);
  } catch (error) {
    console.error("[Birthday email] Request failed",error);
    return reply({ success:false, error:error instanceof Error ? error.message : "Birthday emails could not be processed." },500,origin);
  }
});