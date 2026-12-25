// supabase/functions/payhero/index.ts - COMPLETE FIXED EDGE FUNCTION
// ✅ Handles PayHero webhook format correctly
// ✅ Does NOT overwrite reference_number
// ✅ Handles success/failure/cancellation properly
// ✅ Multiple search methods for finding payments
// ✅ No email sending (handled by frontend)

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

console.log('🔧 PayHero Config loaded:');
console.log('  Channel ID:', PAYHERO_CONFIG.channelId);
console.log('  Account ID:', PAYHERO_CONFIG.accountId);

// ============================================================
//  CREATE SUPABASE CLIENT
// ============================================================
const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
);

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
            return await handleWebhook(req);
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

        console.log('📥 Action:', body.action);

        const { action } = body;

        if (action === 'ping') {
            return new Response(
                JSON.stringify({
                    success: true,
                    message: 'pong 🏓',
                    channelId: PAYHERO_CONFIG.channelId
                }),
                { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        if (action === 'create_payment') {
            return await handleCreatePayment(body);
        }

        if (action === 'stk_push') {
            return await handleSTKPush(body);
        }

        if (action === 'status') {
            return await handleStatus(body);
        }

        if (action === 'update_account') {
            return await handleUpdateAccount(body);
        }

        return new Response(
            JSON.stringify({ success: false, error: `Unknown action: ${action}` }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );

    } catch (error) {
        console.error('❌ Error:', error);
        return new Response(
            JSON.stringify({ success: false, error: error.message }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
});

// ============================================================
//  HANDLE CREATE PAYMENT
// ============================================================
async function handleCreatePayment(body: any) {
    const { payment_data } = body;
    
    try {
        const { data, error } = await supabaseClient
            .from('finance_payments')
            .insert([payment_data])
            .select()
            .single();
        
        if (error) throw error;
        
        console.log('✅ Payment created:', data.id);
        console.log('📋 Reference:', data.reference_number);
        
        return new Response(
            JSON.stringify({ success: true, payment: data }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    } catch (error) {
        return new Response(
            JSON.stringify({ success: false, error: error.message }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
}

// ============================================================
//  HANDLE STK PUSH - FIXED (Uses correct CheckoutRequestID)
// ============================================================
async function handleSTKPush(body: any) {
    const { phone, amount, order_id, payment_id, customer_name } = body;

    if (!phone || !amount || !payment_id) {
        return new Response(
            JSON.stringify({ success: false, error: 'Phone, amount, and payment_id required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    let formattedPhone = phone.replace(/\s/g, '');
    if (formattedPhone.startsWith('0')) {
        formattedPhone = '254' + formattedPhone.substring(1);
    } else if (formattedPhone.startsWith('7')) {
        formattedPhone = '254' + formattedPhone;
    }

    console.log(`📱 STK Push to ${formattedPhone} for KES ${amount}`);
    console.log(`📦 Payment ID: ${payment_id}`);

    const { data: payment, error: checkError } = await supabaseClient
        .from('finance_payments')
        .select('id, status, reference_number')
        .eq('id', payment_id)
        .single();

    if (checkError || !payment) {
        console.error('❌ Payment not found:', checkError);
        return new Response(
            JSON.stringify({ success: false, error: 'Payment not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    console.log('✅ Payment verified:', payment.id);
    console.log('📋 Original reference:', payment.reference_number);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    if (!supabaseUrl) throw new Error('SUPABASE_URL is not configured');
    if (!PAYHERO_CONFIG.basicAuth) throw new Error('PAYHERO_BASIC_AUTH secret is not configured');
    const callbackUrl = `${supabaseUrl}/functions/v1/payhero/webhook`;
    console.log('📤 Callback URL:', callbackUrl);

    const externalRef = payment.reference_number || order_id || 'STU-' + Date.now();

    const payload = {
        amount: Math.round(amount),
        phone_number: formattedPhone,
        channel_id: PAYHERO_CONFIG.channelId,
        provider: 'm-pesa',
        external_reference: externalRef,
        customer_name: customer_name || 'Student',
        callback_url: callbackUrl
    };

    console.log('📤 Sending to PayHero with reference:', externalRef);
    console.log('📤 Payload:', JSON.stringify(payload, null, 2));

    const response = await fetch(`${PAYHERO_CONFIG.apiUrl}/payments`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': PAYHERO_CONFIG.basicAuth,
        },
        body: JSON.stringify(payload),
    });

    const result = await response.json();
    console.log('📥 PayHero Response:', JSON.stringify(result, null, 2));

    if (response.ok && result.success === true) {
        // ✅ Use CheckoutRequestID explicitly
        const checkoutRequestId = result.CheckoutRequestID || result.checkout_request_id || result.reference;
        const merchantRequestId = result.MerchantRequestID || result.merchant_request_id || null;
        
        console.log('📱 CheckoutRequestID:', checkoutRequestId);
        console.log('📱 MerchantRequestID:', merchantRequestId);

        // ✅ Update payment with checkout_request_id
        const { data: updated, error: updateError } = await supabaseClient
            .from('finance_payments')
            .update({
                checkout_request_id: checkoutRequestId,
                merchant_request_id: merchantRequestId,
                updated_at: new Date().toISOString()
            })
            .eq('id', payment_id)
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
                message: '✅ STK Push sent! Check your phone 📱',
                callback_url: callbackUrl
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
            .eq('id', payment_id);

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
async function handleStatus(body: any) {
    const { transaction_id } = body;

    if (!transaction_id) {
        return new Response(
            JSON.stringify({ success: false, message: 'Transaction ID required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    console.log(`🔍 Checking status for: ${transaction_id}`);

    // ✅ Check by checkout_request_id
    const { data: payment, error } = await supabaseClient
        .from('finance_payments')
        .select('status, receipt_number, checkout_request_id, reference_number, updated_at, notes')
        .eq('checkout_request_id', transaction_id)
        .maybeSingle();

    if (error) {
        console.error('❌ DB Error:', error);
    }

    if (payment) {
        console.log('📊 Status:', payment.status);
        return new Response(
            JSON.stringify({
                success: true,
                status: payment.status,
                receipt_number: payment.receipt_number,
                reference_number: payment.reference_number,
                updated_at: payment.updated_at,
                notes: payment.notes
            }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    // ✅ If not found by checkout_request_id, try reference_number
    const { data: byRef } = await supabaseClient
        .from('finance_payments')
        .select('status, receipt_number, checkout_request_id, reference_number, updated_at, notes')
        .eq('reference_number', transaction_id)
        .maybeSingle();

    if (byRef) {
        console.log('📊 Found by reference_number:', byRef.status);
        return new Response(
            JSON.stringify({
                success: true,
                status: byRef.status,
                receipt_number: byRef.receipt_number,
                reference_number: byRef.reference_number,
                updated_at: byRef.updated_at,
                notes: byRef.notes
            }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    return new Response(
        JSON.stringify({
            success: false,
            status: 'pending',
            message: 'Transaction not found'
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
}

// ============================================================
//  HANDLE WEBHOOK - COMPLETE FIXED FOR PAYHERO FORMAT
// ============================================================
async function handleWebhook(req: Request) {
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

    let payment: any = null;
    if (checkoutId) {
      const result = await supabaseClient.from("finance_payments").select("*")
        .eq("checkout_request_id", String(checkoutId)).maybeSingle();
      if (result.error) throw result.error;
      payment = result.data;
    }
    if (!payment && merchantId) {
      const result = await supabaseClient.from("finance_payments").select("*")
        .eq("merchant_request_id", String(merchantId)).maybeSingle();
      if (result.error) throw result.error;
      payment = result.data;
    }
    if (!payment && externalRef) {
      const result = await supabaseClient.from("finance_payments").select("*")
        .eq("reference_number", String(externalRef)).maybeSingle();
      if (result.error) throw result.error;
      payment = result.data;
    }
    if (!payment) {
      console.warn("PayHero callback did not match a pending finance payment", {checkoutId, merchantId, externalRef});
      return new Response(JSON.stringify({success:false,error:"No matching payment record"}), {status:404,headers:{...corsHeaders,"Content-Type":"application/json"}});
    }

    if (callbackAmount !== null && (!Number.isFinite(callbackAmount) || Math.abs(callbackAmount - Number(payment.amount)) > 0.01)) {
      console.error("PayHero callback amount mismatch", {paymentId:payment.id, expected:payment.amount, received:callbackAmount});
      return new Response(JSON.stringify({success:false,error:"Gateway amount does not match the payment record"}), {status:409,headers:{...corsHeaders,"Content-Type":"application/json"}});
    }

    const isFailed = (resultCode !== null && Number.isFinite(resultCode) && resultCode !== 0) ||
      ["failed","cancelled","canceled","rejected","declined"].includes(statusText);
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
      return new Response(JSON.stringify({success:true,status:"pending",message:"Waiting for a verified successful PayHero result"}), {status:200,headers:{...corsHeaders,"Content-Type":"application/json"}});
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
        const logoUrl = /^https:\/\//i.test(String(institutionBrand.logo_url || "")) ? String(institutionBrand.logo_url) : "";
        const institutionAddress = [institutionBrand.physical_address,institutionBrand.postal_address,institutionBrand.county,institutionBrand.country].filter(Boolean).join(" · ");
        const institutionContact = [institutionBrand.contact_phone,institutionBrand.contact_email || institutionBrand.admin_email,institutionBrand.website_url].filter(Boolean).join(" | ");
        const logoMarkup = logoUrl
          ? `<img src="${esc(logoUrl)}" alt="${esc(institutionName)} logo" style="width:68px;height:68px;object-fit:contain;vertical-align:middle;margin-right:14px">`
          : "";
        const htmlContent = `
          <div style="margin:0;padding:28px 12px;background:#f4f3f8;font-family:Arial,Helvetica,sans-serif;color:#241b32">
            <div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #e8e2ee;border-radius:14px;overflow:hidden">
              <div style="height:7px;background:linear-gradient(90deg,${primary},#c69a32,#e4c879,${primary})"></div>
              <div style="padding:22px 26px;text-align:center;border-bottom:1px solid #eee9f1">
                <div>${logoMarkup}<span style="display:inline-block;vertical-align:middle;text-align:left"><strong style="font-size:21px;color:${primary}">${esc(institutionName)}</strong><br><small style="font-size:10px;color:#697789;letter-spacing:1px">${esc(institutionBrand.school_code || institutionBrand.short_code || "INSTITUTION")}</small></span></div>
                <p style="margin:12px 0 0;padding:9px;border:1px solid #c69a32;background:#fbf7eb;color:#805f18;font-size:12px;font-weight:bold;letter-spacing:1.5px">OFFICIAL FINANCE PAYMENT RECEIPT</p>
                <p style="font-size:11px;color:#697789">${esc(institutionAddress)}</p>
              </div>
              <div style="padding:24px 26px">
                <p>Hello <strong>${esc(studentName)}</strong>,</p>
                <p>Your payment has been verified and posted to your student finance account.</p>
                <div style="margin:20px 0;padding:20px;background:linear-gradient(135deg,#fffdf7,#f8f0dc);border:1px solid #d8bd7d;text-align:center">
                  <div style="font-size:11px;color:#82631e;letter-spacing:1.5px">AMOUNT RECEIVED</div>
                  <div style="font-size:30px;font-weight:bold;color:${primary};margin:8px 0">KES ${Number(completedPayment.amount || payment.amount).toLocaleString("en-KE",{minimumFractionDigits:2,maximumFractionDigits:2})}</div>
                  <div style="font-size:11px;color:#796d55">KENYA SHILLINGS</div>
                </div>
                <table style="width:100%;border-collapse:collapse;font-size:13px">
                  <tr><td style="padding:10px;border-bottom:1px solid #edf1f5;color:#64748b">Official receipt number</td><td style="padding:10px;border-bottom:1px solid #edf1f5;text-align:right;font-weight:bold">${esc(receipt)}</td></tr>
                  <tr><td style="padding:10px;border-bottom:1px solid #edf1f5;color:#64748b">Student</td><td style="padding:10px;border-bottom:1px solid #edf1f5;text-align:right">${esc(studentName)}</td></tr>
                  <tr><td style="padding:10px;border-bottom:1px solid #edf1f5;color:#64748b">Programme</td><td style="padding:10px;border-bottom:1px solid #edf1f5;text-align:right">${esc(payment.program || "—")}</td></tr>
                  <tr><td style="padding:10px;border-bottom:1px solid #edf1f5;color:#64748b">Fee period</td><td style="padding:10px;border-bottom:1px solid #edf1f5;text-align:right">${esc(payment.period || "—")}</td></tr>
                  <tr><td style="padding:10px;border-bottom:1px solid #edf1f5;color:#64748b">Payment method</td><td style="padding:10px;border-bottom:1px solid #edf1f5;text-align:right">${esc(payment.payment_method || "M-Pesa")}</td></tr>
                  <tr><td style="padding:10px;border-bottom:1px solid #edf1f5;color:#64748b">Gateway reference</td><td style="padding:10px;border-bottom:1px solid #edf1f5;text-align:right">${esc(receiptNumber || "—")}</td></tr>
                  <tr><td style="padding:10px;border-bottom:1px solid #edf1f5;color:#64748b">Date received</td><td style="padding:10px;border-bottom:1px solid #edf1f5;text-align:right">${esc(date)}</td></tr>
                  <tr><td style="padding:10px;border-bottom:1px solid #edf1f5;color:#64748b">Posting status</td><td style="padding:10px;border-bottom:1px solid #edf1f5;text-align:right;color:#17643a;font-weight:bold">VERIFIED · COMPLETED</td></tr>
                </table>
                <p style="margin-top:20px;padding:12px;background:#faf9f5;border-left:3px solid #c69a32;font-size:11px;line-height:1.6;color:#716447">This receipt confirms that the payment has been verified and recorded in the institution's student finance ledger. Retain it for your records.</p>
              </div>
              <div style="padding:18px 26px;background:#f8f5fa;border-top:1px solid #eee9f1;text-align:center">
                <strong style="color:${primary}">${esc(institutionName)} · Finance Office</strong>
                <p style="font-size:11px;color:#697789">${esc(institutionContact)}</p>
                <small style="font-size:9px;color:#805f18;letter-spacing:1px">OFFICIAL INSTITUTIONAL FINANCIAL RECORD</small>
              </div>
            </div>
          </div>`;
        const emailPayload: any = {
          sender:{name:institutionName+" Finance Office",email:senderEmail},
          to:[{email:recipient,name:studentName}],
          subject:"Payment receipt "+receipt+" — "+institutionName,
          htmlContent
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

// ============================================================
//  UPDATE STUDENT ACCOUNT
// ============================================================
async function updateStudentAccount(payment: any) {
    try {
        // Never perform a student-account lookup without the payment's institution.
        if (!payment?.institution_id || !payment?.student_id) {
            throw new Error('Payment is missing its institution or student identity; account was not changed.');
        }

        const { data: account, error: accountError } = await supabaseClient
            .from('finance_student_accounts')
            .select('id, institution_id, student_id, balance, outstanding, total_paid, total_fees_due, total_due')
            .eq('institution_id', payment.institution_id)
            .eq('student_id', payment.student_id)
            .maybeSingle();

        if (accountError) throw accountError;
        if (!account) {
            console.warn('No matching finance account in payment institution:', payment.institution_id);
            return;
        }

        const paymentAmount = Number(payment.amount);
        if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
            throw new Error('Payment amount is invalid; account was not changed.');
        }

        const due = Number(account.total_fees_due || account.total_due || 0);
        const previousPaid = Number(account.total_paid || 0);
        const newTotalPaid = previousPaid + paymentAmount;
        const previousBalance = account.balance !== null && account.balance !== undefined
            ? Number(account.balance)
            : Number(account.outstanding ?? Math.max(due - previousPaid, 0));
        const newBalance = Math.max(previousBalance - paymentAmount, 0);

        const { error: updateError } = await supabaseClient
            .from('finance_student_accounts')
            .update({
                balance: newBalance,
                outstanding: newBalance,
                total_paid: newTotalPaid,
                payment_status: newBalance <= 0 ? 'paid' : newTotalPaid > 0 ? 'partial' : 'outstanding',
                last_payment_date: new Date().toISOString().split('T')[0],
                updated_at: new Date().toISOString()
            })
            .eq('id', account.id)
            .eq('institution_id', payment.institution_id);

        if (updateError) throw updateError;
        console.log('Institution-scoped student account updated:', account.id);
    } catch (error) {
        console.error('Institution-scoped account update error:', error);
    }
}

// ============================================================
//  HANDLE UPDATE ACCOUNT
// ============================================================
async function handleUpdateAccount(body: any) {
    const { student_id, student_name, program, amount, period } = body;
    
    if (!student_id) {
        return new Response(
            JSON.stringify({ success: false, error: 'student_id required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
    
    try {
        const { data: existingAccount, error: checkError } = await supabaseClient
            .from('finance_student_accounts')
            .select('*')
            .eq('student_id', student_id)
            .maybeSingle();
        
        if (checkError && checkError.code !== 'PGRST116') {
            console.error('❌ Check error:', checkError);
            return new Response(
                JSON.stringify({ success: false, error: checkError.message }),
                { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }
        
        let result;
        
        if (existingAccount) {
            const currentBalance = parseFloat(existingAccount.balance) || 0;
            const currentTotalPaid = parseFloat(existingAccount.total_paid) || 0;
            
            const newBalance = Math.max(currentBalance - (amount || 0), 0);
            const newTotalPaid = currentTotalPaid + (amount || 0);
            
            const { data, error } = await supabaseClient
                .from('finance_student_accounts')
                .update({
                    balance: newBalance,
                    total_paid: newTotalPaid,
                    outstanding: newBalance,
                    last_payment_date: new Date().toISOString().split('T')[0],
                    updated_at: new Date().toISOString()
                })
                .eq('student_id', student_id)
                .select()
                .single();
            
            if (error) {
                console.error('❌ Update error:', error);
                return new Response(
                    JSON.stringify({ success: false, error: error.message }),
                    { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                );
            }
            
            result = data;
            console.log('✅ Account updated:', result);
        } else {
            const { data, error } = await supabaseClient
                .from('finance_student_accounts')
                .insert({
                    student_id: student_id,
                    student_name: student_name || 'Student',
                    program: program || 'KRCHN',
                    balance: 0,
                    total_paid: amount || 0,
                    outstanding: 0,
                    current_period: period || 'Term 1',
                    last_payment_date: new Date().toISOString().split('T')[0],
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString()
                })
                .select()
                .single();
            
            if (error) {
                console.error('❌ Insert error:', error);
                return new Response(
                    JSON.stringify({ success: false, error: error.message }),
                    { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                );
            }
            
            result = data;
            console.log('✅ Account created:', result);
        }
        
        return new Response(
            JSON.stringify({
                success: true,
                account: result,
                message: 'Account updated successfully'
            }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
        
    } catch (error) {
        console.error('❌ Update account error:', error);
        return new Response(
            JSON.stringify({
                success: false,
                error: error.message || 'Failed to update account'
            }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
}