// M-Pesa prompt (STK push) for NurseIQ, through the same PayHero account as college fees.
//  - pay: a signed-in, approved learner. The price comes from the database, never from the phone.
//  - webhook: only a caller holding the signature for that one payment.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function sign(id: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const out = await crypto.subtle.sign("HMAC", key, enc.encode("nurseiq-callback:" + id));
  return Array.from(new Uint8Array(out), (b) => b.toString(16).padStart(2, "0")).join("");
}
const same = (a: string, b: string) => a.length === b.length && [...a].reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;

async function webhook(req: Request, id: string) {
  const body = await req.json().catch(() => null);
  if (!body) return reply({ success: false }, 400);
  const r = body.response || body.data?.response || body.data || body;
  const { data: p } = await db.from("nurseiq_payments").select("*").eq("id", id).maybeSingle();
  if (!p) return reply({ success: false }, 404);
  const amount = r.Amount ?? r.amount;
  if (amount !== undefined && Math.abs(Number(amount) - p.amount) > 0.01) return reply({ success: false, error: "Amount differs" }, 409);
  const code = r.ResultCode ?? r.result_code;
  const status = String(r.Status ?? r.status ?? "").toLowerCase();
  const receipt = r.MPESA_Reference || r.MpesaReceiptNumber || r.mpesa_receipt_number || r.receipt_number || null;
  const paid = (code !== undefined && code !== "" && Number(code) === 0) || ["success", "successful", "completed", "paid"].includes(status);
  const failed = (code !== undefined && code !== "" && Number(code) !== 0) || ["failed", "cancelled", "canceled", "rejected"].includes(status);
  if (paid) {
    const { error } = await db.rpc("nurseiq_complete_payment", { p_id: id, p_receipt: receipt });
    if (error) return reply({ success: false }, 500);
  } else if (failed) {
    await db.from("nurseiq_payments").update({ status: "failed", note: String(r.ResultDesc ?? r.message ?? "Declined") })
      .eq("id", id).neq("status", "completed");
  }
  return reply({ success: true });
}

async function pay(req: Request, body: Record<string, unknown>) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user) return reply({ success: false, message: "Sign in again." }, 401);

  let phone = String(body.phone ?? "").replace(/[\s+()-]/g, "");
  if (phone.startsWith("0")) phone = "254" + phone.slice(1);
  else if (/^[71]/.test(phone)) phone = "254" + phone;
  if (!/^254[17]\d{8}$/.test(phone)) return reply({ success: false, message: "Enter an M-Pesa number such as 0712345678." });

  const { data: learner } = await db.from("nurseiq_learners").select("status").eq("user_id", user.id).maybeSingle();
  if (learner?.status !== "approved") return reply({ success: false, message: "Your account is waiting for approval." });
  const { data: course } = await db.from("nurseiq_courses").select("*").eq("id", String(body.course_id ?? "")).eq("is_open", true).maybeSingle();
  const price = Math.round(Number(course?.price_kes));
  if (!course || !(price > 0)) return reply({ success: false, message: "This course cannot be paid for yet." });

  // One prompt at a time, so a double tap cannot charge twice.
  const { data: recent } = await db.from("nurseiq_payments").select("id").eq("user_id", user.id).eq("status", "pending")
    .gt("created_at", new Date(Date.now() - 90_000).toISOString()).limit(1);
  if (recent?.length) return reply({ success: false, message: "A request is already on your phone. Wait a minute before trying again." });

  if (!env("PAYHERO_BASIC_AUTH")) return reply({ success: false, message: "M-Pesa is not set up." }, 500);
  const { data: row, error } = await db.from("nurseiq_payments")
    .insert({ user_id: user.id, course_id: course.id, email: user.email ?? "", phone, amount: price, days: course.access_days })
    .select("id").single();
  if (error) return reply({ success: false, message: "The payment could not be started." }, 500);

  try {
    const response = await fetch(`${env("PAYHERO_API_URL") || "https://backend.payhero.co.ke/api/v2"}/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: env("PAYHERO_BASIC_AUTH") },
      body: JSON.stringify({
        amount: price, phone_number: phone, channel_id: parseInt(env("PAYHERO_CHANNEL_ID") || "11445"), provider: "m-pesa",
        external_reference: "NIQ-" + row.id, customer_name: user.user_metadata?.full_name || "NurseIQ learner",
        callback_url: `${env("SUPABASE_URL")}/functions/v1/nurseiq-pay/webhook/${row.id}/${await sign(row.id)}`,
      }),
      signal: AbortSignal.timeout(25000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success !== true) {
      await db.from("nurseiq_payments").update({ status: "failed", note: String(result.message ?? "Refused") }).eq("id", row.id);
      return reply({ success: false, message: "M-Pesa did not accept the request. Check the number and try again." });
    }
    await db.from("nurseiq_payments").update({ checkout_request_id: result.CheckoutRequestID || result.checkout_request_id || result.reference }).eq("id", row.id);
  } catch {
    // The prompt may still have been sent: leave it pending for the callback.
  }
  return reply({ success: true, payment_id: row.id });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const hook = new URL(req.url).pathname.match(/\/webhook\/([0-9a-f-]{36})\/([0-9a-f]{64})\/?$/);
  if (hook) return same(hook[2], await sign(hook[1])) ? webhook(req, hook[1]) : reply({ success: false }, 403);
  if (req.method !== "POST") return reply({ success: false }, 405);
  const body = await req.json().catch(() => ({}));
  return pay(req, body);
});
