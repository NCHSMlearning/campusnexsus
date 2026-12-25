import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function decodeBase32(value: string): Uint8Array {
  const clean = value.toUpperCase().replace(/[\s=-]/g, "");
  if (!clean || /[^A-Z2-7]/.test(clean)) throw new Error("Invalid secret");
  const bytes: number[] = [];
  let buffer = 0, bits = 0;
  for (const char of clean) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >>> bits) & 255);
    }
  }
  return Uint8Array.from(bytes);
}
async function totp(secret: Uint8Array, counter: number): Promise<string> {
  const message = new Uint8Array(8);
  let n = counter;
  for (let i = 7; i >= 0; i--) {
    message[i] = n % 256;
    n = Math.floor(n / 256);
  }
  const keyBytes = new Uint8Array(secret).buffer;
  const messageBytes = new Uint8Array(message).buffer;
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, messageBytes));
  const offset = mac[mac.length - 1] & 15;
  const binary = ((mac[offset] & 127) << 24) | ((mac[offset + 1] & 255) << 16) |
    ((mac[offset + 2] & 255) << 8) | (mac[offset + 3] & 255);
  return String(binary % 1_000_000).padStart(6, "0");
}
async function verifyCode(code: string, encodedSecret: string): Promise<boolean> {
  if (!/^\d{6}$/.test(code)) return false;
  const secret = decodeBase32(encodedSecret);
  const counter = Math.floor(Date.now() / 30_000);
  for (let drift = -1; drift <= 1; drift++) {
    const expected = await totp(secret, counter + drift);
    if (constantTimeEqual(code, expected)) return true;
  }
  return false;
}
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return reply(405, { success: false, error: "Method not allowed." });

  try {
    const authorization = request.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply(401, { success: false, error: "Authentication required." });

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return reply(500, { success: false, error: "Authentication service is not configured." });

    const token = authorization.slice(7);
    const authClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) return reply(401, { success: false, error: "Your sign-in session is invalid. Sign in again." });

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const userId = authData.user.id;
    const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();

    // Prune expired attempts for this account, then enforce a server-side limit.
    await admin.from("native_mfa_attempts").delete().eq("user_id", userId).lt("attempted_at", cutoff);
    const { count, error: countError } = await admin.from("native_mfa_attempts")
      .select("id", { count: "exact", head: true }).eq("user_id", userId).gte("attempted_at", cutoff);
    if (countError) return reply(503, { success: false, error: "Security verification is temporarily unavailable." });
    if ((count || 0) >= 5) return reply(429, { success: false, error: "Too many authenticator attempts. Wait 15 minutes and try again." });

    const body = await request.json().catch(() => ({}));
    const code = String(body?.code || "");
    const { error: attemptError } = await admin.from("native_mfa_attempts").insert({ user_id: userId });
    if (attemptError) return reply(503, { success: false, error: "Security verification is temporarily unavailable." });

    const { data: profile, error: profileError } = await admin.from("consolidated_user_profiles_table")
      .select("two_factor_enabled,two_factor_secret").eq("user_id", userId).maybeSingle();
    if (profileError || !profile?.two_factor_enabled || !profile?.two_factor_secret) {
      return reply(403, { success: false, error: "Authenticator verification is not enabled for this account." });
    }

    let valid = false;
    try { valid = await verifyCode(code, profile.two_factor_secret); } catch { valid = false; }
    if (!valid) return reply(401, { success: false, error: "The authenticator code is incorrect or expired." });

    return reply(200, { success: true, verified: true });
  } catch {
    return reply(500, { success: false, error: "Could not verify the authenticator code. Please try again." });
  }
});
