// M-Pesa payments through PayHero.
//
// Who may do what:
//  - stk_push, status: a signed-in person, and only for payments the database lets them see.
//  - webhook: only a caller holding the signature for that one payment. PayHero does not sign its
//    callbacks, so each payment is sent out with its own signed callback address.
// Balances change only through complete_finance_payment_from_payhero.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ============================================================
//  CORS HEADERS
// ============================================================
const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
};

// ============================================================
//  PAYHERO CONFIGURATION
// ============================================================
const PAYHERO_CONFIG = {
    basicAuth: Deno.env.get('PAYHERO_BASIC_AUTH') || '',
    apiUrl: Deno.env.get('PAYHERO_API_URL') || 'https://backend.payhero.co.ke/api/v2',
    channelId: parseInt(Deno.env.get('PAYHERO_CHANNEL_ID') || '11445'),
    accountId: Deno.env.get('PAYHERO_ACCOUNT_ID') || '11408',
    lipwaLink: Deno.env.get('PAYHERO_LIPWA_LINK') || 'https://lipwa.link/11408',
};

// ============================================================
//  CREATE SUPABASE CLIENT
// ============================================================
const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
);

const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// ============================================================
//  ACCESS
// ============================================================
/** The payment, read with the caller's own rights: null when they are not signed in or may not see it. */
async function visiblePayment(req: Request, column: 'id' | 'checkout_request_id', value: unknown) {
    const authorization = req.headers.get('authorization') || '';
    if (!/^Bearer \S+$/i.test(authorization) || !value) return null;
    const caller = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '',
        { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } }
    );
    const { data, error } = await caller.from('finance_payments')
        .select('id, amount, status, reference_number, receipt_number, checkout_request_id, updated_at, notes')
        .eq(column, String(value)).maybeSingle();
    if (error) console.warn('Payment is not visible to the caller:', error.code);
    return data ?? null;
}

const encoder = new TextEncoder();
const signingKey = () => {
    const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!secret) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
    return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
};
const signedText = (paymentId: string) => encoder.encode('payhero-callback:' + paymentId);

async function callbackSignature(paymentId: string): Promise<string> {
    const signature = await crypto.subtle.sign('HMAC', await signingKey(), signedText(paymentId));
    return Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, '0')).join('');
}
/** The payment id in a correctly signed callback address, otherwise null. */
async function signedPaymentId(pathname: string): Promise<string | null> {
    const match = pathname.match(/\/webhook\/([0-9a-f-]{36})\/([0-9a-f]{64})\/?$/);
    if (!match) return null;
    const signature = new Uint8Array(match[2].match(/../g)!.map(pair => parseInt(pair, 16)));
    return await crypto.subtle.verify('HMAC', await signingKey(), signature, signedText(match[1])) ? match[1] : null;
}

// ============================================================
//  MAIN HANDLER
// ============================================================
serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { status: 200, headers: corsHeaders });
    }

    try {
        const url = new URL(req.url);

        if (url.pathname.includes('/webhook')) {
            const paymentId = await signedPaymentId(url.pathname);
            if (!paymentId) {
                console.warn('Rejected an unsigned PayHero callback');
                return reply({ success: false, error: 'Callback is not authorised' }, 403);
            }
            return await handleWebhook(req, paymentId);
        }

        let body;
        try {
            body = await req.json();
        } catch {
            return new Response(
                JSON.stringify({ success: false, error: 'Invalid JSON' }),
                { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        const { action } = body;

        if (action === 'stk_push') {
            return await handleSTKPush(req, body);
        }

        if (action === 'status') {
            return await handleStatus(req, body);
        }

        return new Response(
            JSON.stringify({ success: false, error: `Unknown action: ${action}` }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );

    } catch (error) {
        console.error('❌ Error:', error);
        return new Response(
            JSON.stringify({ success: false, error: error instanceof Error ? error.message : String(error) }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
});

// ============================================================
//  HANDLE STK PUSH - FIXED (Uses correct CheckoutRequestID)
// ============================================================
async function handleSTKPush(req: Request, body: any) {
    const { phone, amount, order_id, payment_id, customer_name } = body;

    if (!phone || amount === undefined || amount === null || !payment_id) {
        return new Response(
            JSON.stringify({ success: false, error: 'Phone, amount, and payment_id required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    const requestedAmount = Number(amount);
    if (!Number.isSafeInteger(requestedAmount) || requestedAmount <= 0) {
        return new Response(
            JSON.stringify({ success: false, error: 'Enter a valid whole-number KES amount greater than zero.' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    let formattedPhone = String(phone).replace(/[\s+()-]/g, '');
    if (formattedPhone.startsWith('0')) formattedPhone = '254' + formattedPhone.substring(1);
    else if (formattedPhone.startsWith('7') || formattedPhone.startsWith('1')) formattedPhone = '254' + formattedPhone;
    if (!/^254[17]\d{8}$/.test(formattedPhone)) {
        return new Response(
            JSON.stringify({ success: false, error: 'Enter a valid Kenyan M-Pesa number, e.g. 0712345678.' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    const payment = await visiblePayment(req, 'id', payment_id);
    if (!payment) return reply({ success: false, error: 'Payment not found. Please sign in again.' }, 404);

    if (Math.abs(Number(payment.amount) - requestedAmount) > 0.001) {
        return new Response(
            JSON.stringify({ success: false, error: 'Payment amount changed. Refresh your finance page and try again.' }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
    if (['completed', 'success', 'successful', 'paid'].includes(String(payment.status || '').toLowerCase())) {
        return reply({ success: false, error: 'This payment has already been completed.' }, 409);
    }
    // One prompt per record: a failed or already prompted record can no longer be completed safely.
    if (String(payment.status || '').toLowerCase() !== 'pending' || payment.checkout_request_id) {
        return reply({ success: false, error: 'This payment request was already used. Start a new payment.' }, 409);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    if (!supabaseUrl) throw new Error('SUPABASE_URL is not configured');
    if (!PAYHERO_CONFIG.basicAuth) throw new Error('PAYHERO_BASIC_AUTH secret is not configured');
    // This address is a secret of PayHero and this function: never log it or return it to the caller.
    const callbackUrl = `${supabaseUrl}/functions/v1/payhero/webhook/${payment.id}/${await callbackSignature(payment.id)}`;

    const externalRef = payment.reference_number || order_id || 'STU-' + Date.now();

    const payload = {
        amount: requestedAmount,
        phone_number: formattedPhone,
        channel_id: PAYHERO_CONFIG.channelId,
        provider: 'm-pesa',
        external_reference: externalRef,
        customer_name: customer_name || 'Student',
        callback_url: callbackUrl
    };

    let response: Response;
    try {
        response = await fetch(`${PAYHERO_CONFIG.apiUrl}/payments`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': PAYHERO_CONFIG.basicAuth,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(25000),
        });
    } catch (networkError) {
        const message = networkError instanceof Error ? networkError.message : 'Gateway request timed out';
        console.error('PayHero request outcome is uncertain; keeping payment pending:', message);
        await supabaseClient.from('finance_payments')
            .update({ notes: 'STK request outcome uncertain. Check payment status before retrying: ' + message, updated_at: new Date().toISOString() })
            .eq('id', payment.id)
            .neq('status', 'completed');
        return new Response(
            JSON.stringify({ success: false, status: 'pending', retry_safe: false, message: 'We could not confirm the gateway response. Check payment status before starting another request.' }),
            { status: 202, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    const result = await response.json().catch(() => ({}));
    console.log('PayHero answered', { paymentId: payment.id, http: response.status, accepted: result.success === true });

    if (response.ok && result.success === true) {
        // ✅ Use CheckoutRequestID explicitly
        const checkoutRequestId = result.CheckoutRequestID || result.checkout_request_id || result.reference;
        const merchantRequestId = result.MerchantRequestID || result.merchant_request_id || null;
        
        // ✅ Update payment with checkout_request_id
        const { data: updated, error: updateError } = await supabaseClient
            .from('finance_payments')
            .update({
                checkout_request_id: checkoutRequestId,
                merchant_request_id: merchantRequestId,
                updated_at: new Date().toISOString()
            })
            .eq('id', payment.id)
            .select()
            .single();

        if (updateError) {
            console.error('❌ Update error:', updateError);
        } else {
            console.log('✅ Payment updated with CheckoutRequestID:', checkoutRequestId);
            console.log('📋 Keeping original reference:', updated?.reference_number || payment.reference_number);
        }

        return new Response(
            JSON.stringify({
                success: true,
                transaction_id: checkoutRequestId,
                checkout_request_id: checkoutRequestId,
                merchant_request_id: merchantRequestId,
                reference_number: payment.reference_number,
                message: '✅ STK Push sent! Check your phone 📱'
            }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    } else {
        await supabaseClient
            .from('finance_payments')
            .update({
                status: 'failed',
                notes: `STK Push failed: ${result.message || 'Unknown error'}`,
                updated_at: new Date().toISOString()
            })
            .eq('id', payment.id);

        return new Response(
            JSON.stringify({
                success: false,
                message: result.message || 'STK Push failed',
                error: result.error || result.error_message
            }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
}

// ============================================================
//  HANDLE STATUS CHECK
// ============================================================
async function handleStatus(req: Request, body: any) {
    if (!body.transaction_id) return reply({ success: false, message: 'Transaction ID required' }, 400);
    const payment = await visiblePayment(req, 'checkout_request_id', body.transaction_id);
    if (!payment) return reply({ success: false, status: 'pending', message: 'Transaction not found' });
    return reply({
        success: true,
        status: payment.status,
        receipt_number: payment.receipt_number,
        reference_number: payment.reference_number,
        updated_at: payment.updated_at,
        notes: payment.notes
    });
}

// ============================================================
//  HANDLE WEBHOOK - COMPLETE FIXED FOR PAYHERO FORMAT
// ============================================================
async function handleWebhook(req: Request, paymentId: string) {
  try {
    const rawBody = await req.text();
    let body: any;
    try { body = JSON.parse(rawBody); }
    catch { return new Response(JSON.stringify({success:false,error:"Invalid callback JSON"}), {status:400,headers:{...corsHeaders,"Content-Type":"application/json"}}); }

    const response = body?.response || body?.data?.response || body?.data || body || {};
    const receiptNumber = response.MPESA_Reference || response.Transaction_Reference ||
      response.MpesaReceiptNumber || response.receipt_number || response.TransactionReceipt ||
      response.mpesa_receipt_number || response.ReceiptNumber || null;
    const externalRef = response.ExternalReference || response.User_Reference ||
      response.external_reference || response.reference || response.order_id || response.Reference || null;
    const checkoutId = response.CheckoutRequestID || response.checkout_request_id ||
      response.CheckoutRequestId || response.transaction_id || response.TransactionID || null;
    const merchantId = response.MerchantRequestID || response.merchant_request_id ||
      response.MerchantRequestId || response.MerchantID || null;
    const rawAmount = response.Amount ?? response.amount ?? response.TotalAmount ?? null;
    const callbackAmount = rawAmount === null ? null : Number(rawAmount);
    const rawCode = response.ResultCode ?? response.result_code ?? response.status_code ?? response.StatusCode;
    const resultCode = rawCode === undefined || rawCode === null || rawCode === "" ? null : Number(rawCode);
    const statusText = String(response.status || response.Status || response.transaction_status || "").toLowerCase();
    const resultDesc = String(response.ResultDesc || response.result_description || response.ResultDescription || response.message || response.status_message || "");

    if (!externalRef && !checkoutId && !merchantId) {
      return new Response(JSON.stringify({success:false,error:"Callback has no transaction identifier"}), {status:400,headers:{...corsHeaders,"Content-Type":"application/json"}});
    }

    const { data: payment, error: lookupError } = await supabaseClient.from("finance_payments").select("*").eq("id", paymentId).maybeSingle();
    if (lookupError) throw lookupError;
    if (!payment) return reply({ success: false, error: "No matching payment record" }, 404);
    // The signature names the payment; a reference that contradicts it is refused.
    const differs = (sent: unknown, saved: unknown) => Boolean(sent && saved) && String(sent) !== String(saved);
    if (differs(checkoutId, payment.checkout_request_id)) console.warn("PayHero callback has another transaction id", { paymentId });
    if (differs(response.ExternalReference, payment.reference_number)) {
      console.error("PayHero callback details do not match its payment", { paymentId });
      return reply({ success: false, error: "Callback does not match the payment record" }, 409);
    }

    if (callbackAmount !== null && (!Number.isFinite(callbackAmount) || Math.abs(callbackAmount - Number(payment.amount)) > 0.01)) {
      console.error("PayHero callback amount mismatch", {paymentId:payment.id, expected:payment.amount, received:callbackAmount});
      return new Response(JSON.stringify({success:false,error:"Gateway amount does not match the payment record"}), {status:409,headers:{...corsHeaders,"Content-Type":"application/json"}});
    }

    const transientFailure = /timeout|timed out|no response|cannot be reached|temporar|try again/i.test(resultDesc);
    const isFailed = !transientFailure && ((resultCode !== null && Number.isFinite(resultCode) && resultCode !== 0) ||
      ["failed","cancelled","canceled","rejected","declined"].includes(statusText));
    const isSuccessful = resultCode === 0 ||
      ["success","successful","completed","paid"].includes(statusText) ||
      (Boolean(receiptNumber) && callbackAmount !== null && Number.isFinite(callbackAmount));

    if (isFailed) {
      if (!["completed","success","successful","paid"].includes(String(payment.status).toLowerCase())) {
        const {error} = await supabaseClient.from("finance_payments")
          .update({status:"failed",notes:"PayHero: "+(resultDesc || "Transaction declined"),updated_at:new Date().toISOString()})
          .eq("id",payment.id).neq("status","completed");
        if (error) throw error;
      }
      return new Response(JSON.stringify({success:true,status:"failed",payment_id:payment.id}), {status:200,headers:{...corsHeaders,"Content-Type":"application/json"}});
    }

    if (!isSuccessful) {
      if (transientFailure && !["completed","success","successful","paid"].includes(String(payment.status).toLowerCase())) {
        await supabaseClient.from("finance_payments")
          .update({notes:"PayHero has not confirmed the STK response yet: "+(resultDesc || "Awaiting customer response"),updated_at:new Date().toISOString()})
          .eq("id",payment.id).neq("status","completed");
      }
      return new Response(JSON.stringify({success:true,status:"pending",message:transientFailure ? "Waiting for customer or gateway response; payment remains pending." : "Waiting for a verified successful PayHero result"}), {status:200,headers:{...corsHeaders,"Content-Type":"application/json"}});
    }

    const {data: completion, error: completionError} = await supabaseClient.rpc(
      "complete_finance_payment_from_payhero",
      {p_payment_id:payment.id,p_receipt_number:receiptNumber,p_gateway_payload:body}
    );
    if (completionError) throw completionError;

    const completedPayment = completion?.payment || payment;
    const recipient = String(completion?.student_email || payment.student_email || "").trim();
    if (!recipient) {
      await supabaseClient.from("finance_payments").update({
        email_error:"No registered student email address was found.",email_sending_at:null
      }).eq("id",payment.id);
      return new Response(JSON.stringify({success:true,status:"completed",email_sent:false,warning:"Student email unavailable"}), {status:200,headers:{...corsHeaders,"Content-Type":"application/json"}});
    }

    const staleBefore = new Date(Date.now()-5*60*1000).toISOString();
    const {data:claim,error:claimError} = await supabaseClient.from("finance_payments")
      .update({email_sending_at:new Date().toISOString(),email_error:null})
      .eq("id",payment.id)
      .eq("email_sent",false)
      .or("email_sending_at.is.null,email_sending_at.lt."+staleBefore)
      .select("id").maybeSingle();
    if (claimError) throw claimError;

    let emailSent = Boolean(completedPayment.email_sent);
    if (claim?.id) {
      try {
        const apiKey = (Deno.env.get("BREVO_API_KEY") || "").trim();
        const senderEmail = (Deno.env.get("BREVO_SENDER_EMAIL") || "").trim();
        if (!apiKey || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
          throw new Error("Campus Nexus receipt email service is not configured (BREVO_API_KEY / BREVO_SENDER_EMAIL).");
        }
        const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string,string>)[c]);
        const {data: institutionBrand, error: brandError} = await supabaseClient
          .from("institutions")
          .select("name,school_code,short_code,logo_url,primary_color,secondary_color,brand_colors,contact_email,admin_email,contact_phone,website_url,physical_address,postal_address,county,country")
          .eq("id",payment.institution_id).maybeSingle();
        if (brandError) throw brandError;
        if (!institutionBrand) throw new Error("Institution branding could not be loaded for this receipt.");
        const institutionName = String(institutionBrand.name || completion?.institution_name || "Institution");
        const studentName = String(completion?.student_name || payment.student_name || "Student");
        const receipt = String(completedPayment.receipt_number || receiptNumber || "Official Receipt");
        const date = new Date().toLocaleString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"long",timeStyle:"short"});
        const primaryRaw = String(institutionBrand.primary_color || institutionBrand.brand_colors?.primary || "#103b5c");
        const secondaryRaw = String(institutionBrand.secondary_color || institutionBrand.brand_colors?.secondary || "#174d70");
        const safeColor = (value:string,fallback:string) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
        const primary = safeColor(primaryRaw,"#103b5c");
        const secondary = safeColor(secondaryRaw,"#174d70");
        const primaryText = (() => { const h=primary.replace("#",""); const c=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4)); return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]>0.30 ? "#35152f" : primary; })();
        const logoUrl = /^https:\/\//i.test(String(institutionBrand.logo_url || "")) ? String(institutionBrand.logo_url) : "";
        const institutionAddress = [institutionBrand.physical_address,institutionBrand.postal_address,institutionBrand.county,institutionBrand.country].filter(Boolean).join(" · ");
        const institutionContact = [institutionBrand.contact_phone,institutionBrand.contact_email || institutionBrand.admin_email,institutionBrand.website_url].filter(Boolean).join(" | ");
        const logoMarkup = logoUrl
          ? `<img src="${esc(logoUrl)}" alt="${esc(institutionName)} logo" style="width:68px;height:68px;object-fit:contain;vertical-align:middle;margin-right:14px">`
          : "";
        const htmlContent = `
          <div style="margin:0;padding:32px 12px;background:#f4f3f8;background-image:linear-gradient(#f4f3f8,#f4f3f8);font-family:Arial,Helvetica,sans-serif;color:#241b32!important;color-scheme:light;-webkit-text-size-adjust:100%">
            <div style="max-width:620px;margin:0 auto;background:#ffffff;background-image:linear-gradient(#ffffff,#ffffff);border:1px solid #e8e2ee;border-radius:18px;overflow:hidden;color:#241b32!important">
              <div style="height:6px;background:linear-gradient(90deg,${primary},#c69a32,#e4c879,${secondary})"></div>
              <div style="padding:25px 30px;background:#0b2945;background-image:linear-gradient(120deg,#0b2945,#174568);color:#ffffff!important">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse"><tr>
                  <td style="width:78px;vertical-align:middle">${logoMarkup}</td>
                  <td style="vertical-align:middle;padding-left:14px;color:#ffffff!important"><div style="font-size:10px;letter-spacing:1.8px;color:#ffffff!important;font-weight:bold">CAMPUS NEXUS · FINANCE NOTICE</div><div style="font-size:17px;font-weight:bold;line-height:1.35;margin-top:6px;color:#ffffff!important">${esc(institutionName)}</div></td>
                </tr></table>
                <h1 style="font-size:23px;line-height:1.3;margin:22px 0 0;color:#ffffff!important">Payment successfully received</h1>
                <p style="margin:7px 0 0;font-size:13px;line-height:1.6;color:#e7eef7!important">Official institutional payment confirmation</p>
              </div>
              <div style="padding:28px 30px;background:#ffffff;color:#241b32!important">
                <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#241b32!important">Hello <strong style="color:#241b32!important">${esc(studentName)}</strong>,</p>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#3f4652!important">Your payment has been verified and posted to your student finance account. Keep this email as confirmation of your payment.</p>
                <div style="padding:18px;background:#fcf5fb;background-image:linear-gradient(#fcf5fb,#fcf5fb);border:1px solid #d8bd7d;border-radius:12px;color:#241b32!important">
                  <div style="font-size:10px;letter-spacing:1.6px;font-weight:bold;color:#805f18!important">AMOUNT RECEIVED</div>
                  <div style="font-size:29px;font-weight:bold;line-height:1.3;margin:8px 0;color:#241b32!important;-webkit-text-fill-color:#241b32">${Number(completedPayment.amount || payment.amount).toLocaleString("en-KE",{minimumFractionDigits:2,maximumFractionDigits:2})} KES</div>
                  <div style="font-size:11px;color:#665a48!important">KENYA SHILLINGS</div>
                </div>
                <h2 style="font-size:16px;margin:24px 0 10px;color:#241b32!important">Official payment details</h2>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;font-size:13px;color:#241b32!important">
                  <tr><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;color:#64748b!important">Official receipt number</td><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;text-align:right;font-weight:bold;color:#241b32!important;-webkit-text-fill-color:#241b32">${esc(receipt)}</td></tr>
                  <tr><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;color:#64748b!important">Student</td><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;text-align:right;color:#241b32!important;-webkit-text-fill-color:#241b32">${esc(studentName)}</td></tr>
                  <tr><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;color:#64748b!important">Programme</td><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;text-align:right;color:#241b32!important;-webkit-text-fill-color:#241b32">${esc(payment.program || "—")}</td></tr>
                  <tr><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;color:#64748b!important">Fee period</td><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;text-align:right;color:#241b32!important;-webkit-text-fill-color:#241b32">${esc(payment.period || "—")}</td></tr>
                  <tr><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;color:#64748b!important">Payment method</td><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;text-align:right;color:#241b32!important;-webkit-text-fill-color:#241b32">${esc(payment.payment_method || "M-Pesa")}</td></tr>
                  <tr><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;color:#64748b!important">Gateway reference</td><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;text-align:right;color:#241b32!important;-webkit-text-fill-color:#241b32">${esc(receiptNumber || "—")}</td></tr>
                  <tr><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;color:#64748b!important">Date received</td><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;text-align:right;color:#241b32!important;-webkit-text-fill-color:#241b32">${esc(date)}</td></tr>
                  <tr><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;color:#64748b!important">Posting status</td><td style="padding:10px 8px;border-bottom:1px solid #e7eaf0;text-align:right;font-weight:bold;color:#17643a!important;-webkit-text-fill-color:#17643a">VERIFIED · COMPLETED</td></tr>
                </table>
                <div style="margin-top:20px;padding:13px 14px;background:#faf9f5;border-left:3px solid #c69a32;border-radius:7px;font-size:12px;line-height:1.7;color:#514735!important">This receipt confirms that the payment has been verified and recorded in the institution finance ledger. Retain it for your records.</div>
              </div>
              <div style="padding:17px 25px;background:#f8f5fa;background-image:linear-gradient(#f8f5fa,#f8f5fa);border-top:1px solid #eee9f1;text-align:center;color:#241b32!important">
                <strong style="font-size:13px;color:#241b32!important">${esc(institutionName)} · Finance Office</strong>
                <p style="margin:7px 0;font-size:11px;color:#596579!important">${esc(institutionContact)}</p>
                <small style="font-size:9px;color:#805f18!important;letter-spacing:1px">OFFICIAL INSTITUTIONAL FINANCIAL RECORD</small>
                <p style="margin:9px 0 0;font-size:10px;color:#697789!important">Secure finance notifications powered by Campus Nexus</p>
              </div>
            </div>
          </div>`;
        const emailPayload: any = {
          sender:{name:institutionName+" Finance Office",email:senderEmail},
          to:[{email:recipient,name:studentName}],
          subject:"Payment receipt "+receipt+" — "+institutionName,
          htmlContent,
          textContent:"Hello "+studentName+". Your payment of KES "+Number(completedPayment.amount || payment.amount).toLocaleString("en-KE",{minimumFractionDigits:2,maximumFractionDigits:2})+" has been verified and posted to your student finance account. Receipt: "+receipt+". Programme: "+(payment.program || "—")+". Fee period: "+(payment.period || "—")+". Payment method: "+(payment.payment_method || "M-Pesa")+". Date received: "+date+". Status: VERIFIED · COMPLETED."
        };
        const adminEmail = String(completion?.institution_email || "").trim();
        if (adminEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) && adminEmail.toLowerCase() !== recipient.toLowerCase()) {
          emailPayload.cc = [{email:adminEmail}];
        }
        const mailResponse = await fetch("https://api.brevo.com/v3/smtp/email", {
          method:"POST",
          headers:{"api-key":apiKey,"Content-Type":"application/json","Accept":"application/json"},
          body:JSON.stringify(emailPayload)
        });
        const mailResult = await mailResponse.json().catch(()=>({}));
        if (!mailResponse.ok) throw new Error("Brevo rejected the receipt email ("+mailResponse.status+").");
        const {error:sentUpdateError} = await supabaseClient.from("finance_payments").update({
          email_sent:true,email_sent_at:new Date().toISOString(),email_sending_at:null,email_error:null
        }).eq("id",payment.id);
        if (sentUpdateError) throw sentUpdateError;
        emailSent = true;
        console.log("Payment receipt accepted by Brevo", {paymentId:payment.id,messageId:mailResult?.messageId});
      } catch (mailError) {
        const message = mailError instanceof Error ? mailError.message : "Receipt email delivery failed.";
        console.error("Payment receipt email failed:",message);
        await supabaseClient.from("finance_payments").update({email_sent:false,email_sending_at:null,email_error:message}).eq("id",payment.id);
      }
    }

    return new Response(JSON.stringify({
      success:true,status:"completed",payment_id:payment.id,
      receipt:completedPayment.receipt_number || receiptNumber,
      email_sent:emailSent,already_completed:Boolean(completion?.already_completed)
    }), {status:200,headers:{...corsHeaders,"Content-Type":"application/json"}});
  } catch (error) {
    console.error("PayHero webhook processing error:",error);
    return new Response(JSON.stringify({success:false,error:error instanceof Error ? error.message : "Webhook processing failed"}), {status:500,headers:{...corsHeaders,"Content-Type":"application/json"}});
  }
}
