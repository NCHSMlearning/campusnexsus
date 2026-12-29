import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const URL=Deno.env.get("SUPABASE_URL")||"", ANON=Deno.env.get("SUPABASE_ANON_KEY")||"", SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"", BREVO=Deno.env.get("BREVO_API_KEY")||"", SENDER=Deno.env.get("BREVO_SENDER_EMAIL")||"";
const headers={ "Access-Control-Allow-Origin":"https://campusnexus.co.ke","Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS" };
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 const out=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...headers,"Content-Type":"application/json"}});
 try{
  if(req.method!=="POST")return out({success:false,error:"POST required"},405);
  if(!URL||!ANON||!SERVICE||!BREVO||!SENDER)return out({success:false,error:"Email service is not configured"},503);
  const auth=req.headers.get("Authorization")||"";
  const userClient=createClient(URL,ANON,{global:{headers:{Authorization:auth}}});
  const {data:{user},error:userErr}=await userClient.auth.getUser();
  if(userErr||!user)return out({success:false,error:"Authentication required"},401);
  const body=await req.json(); const reportId=String(body.report_id||""); const event=String(body.event||"");
  if(!/^[0-9a-f-]{36}$/i.test(reportId)||!["pending","approved","rejected"].includes(event))return out({success:false,error:"Invalid notification request"},400);
  const db=createClient(URL,SERVICE,{auth:{persistSession:false}});
  const {data:report,error:re}=await db.from("session_reports").select("*").eq("id",reportId).single();
  if(re||!report)return out({success:false,error:"Session report not found"},404);
  const {data:actor}=await db.from("consolidated_user_profiles_table").select("role,additional_roles,institution_id").eq("user_id",user.id).maybeSingle();
  if(!actor||actor.institution_id!==report.institution_id)return out({success:false,error:"Institution access denied"},403);
  if(event!=="pending"){
   const hodRoles=["hod","nursing_hod","tvet_hod","head_of_department"];
   const roles=[actor.role,...(actor.additional_roles||[])].map((r:unknown)=>String(r||"").toLowerCase());
   let allowed=["institution_admin","institutional_admin","admin","super_admin","superadmin"].includes(roles[0])||roles.some(r=>hodRoles.includes(r));
   if(!allowed){
    const {data:head}=await db.from("institution_department_heads").select("user_id").eq("user_id",user.id).eq("institution_id",report.institution_id).eq("is_active",true).limit(1);
    allowed=!!head?.length;
   }
   if(!allowed)return out({success:false,error:"Admin or Head of Department role required"},403);
  }
  if(event==="pending"&&report.approval_status!=="pending")return out({success:false,error:"Report is no longer pending"},409);
  if(event==="approved"&&report.approval_status!=="approved")return out({success:false,error:"Report is not approved"},409);
  if(event==="rejected"&&report.approval_status!=="rejected")return out({success:false,error:"Report is not rejected"},409);
  const {data:student}=await db.from("consolidated_user_profiles_table").select("user_id,email,full_name,program,student_id,institution_id").eq("student_id",report.student_id).eq("institution_id",report.institution_id).eq("role","student").maybeSingle();
  if(!student?.email)return out({success:false,error:"Student email unavailable"},404);
  if(event==="pending"&&student.user_id!==user.id)return out({success:false,error:"You may only receive a receipt for your own session report"},403);
  const {data:inst}=await db.from("institutions").select("name").eq("id",report.institution_id).single();
  let rows="";
  if(event==="approved"){
   const {data:charge}=await db.from("session_report_fee_charges").select("amount,period_label,academic_year").eq("report_id",report.id).maybeSingle();
   const {data:account}=await db.from("finance_student_accounts").select("total_due,total_paid,balance,outstanding").eq("student_id",student.user_id).eq("institution_id",report.institution_id).maybeSingle();
   rows=`<tr><td style="padding:10px;color:#596273;border-bottom:1px solid #e8e2eb">Fee added this period</td><td style="padding:10px;color:#241b32;font-weight:bold;border-bottom:1px solid #e8e2eb">KES ${Number(charge?.amount||0).toLocaleString("en-KE")}</td></tr><tr><td style="padding:10px;color:#596273;border-bottom:1px solid #e8e2eb">Total fees charged</td><td style="padding:10px;color:#241b32;border-bottom:1px solid #e8e2eb">KES ${Number(account?.total_due||0).toLocaleString("en-KE")}</td></tr><tr><td style="padding:10px;color:#596273;border-bottom:1px solid #e8e2eb">Total payments received</td><td style="padding:10px;color:#241b32;border-bottom:1px solid #e8e2eb">KES ${Number(account?.total_paid||0).toLocaleString("en-KE")}</td></tr><tr><td style="padding:10px;color:#596273;border-bottom:1px solid #e8e2eb">Outstanding balance</td><td style="padding:10px;color:#241b32;font-weight:bold;border-bottom:1px solid #e8e2eb">KES ${Number(account?.balance??account?.outstanding??0).toLocaleString("en-KE")}</td></tr>`;
  }
  const name=esc(student.full_name||report.student_name||"Student"), school=esc(inst?.name||"Your institution"), period=esc(report.session), year=esc(report.academic_year);
  const approved=event==="approved", rejected=event==="rejected";
  const subject=approved?`Enrollment approved — ${school}`:rejected?`Session report not approved — ${school}`:`Session report received — ${school}`;
  const html=`
  <div style="margin:0;padding:24px 12px;background-color:#f4f3f8;font-family:Arial,Helvetica,sans-serif;color:#241b32">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:620px;margin:0 auto;border-collapse:collapse;background-color:#ffffff;border:1px solid #e5dce8">
      <tr><td bgcolor="#ffffff" style="padding:24px 28px;background-color:#ffffff;color:#241b32;border-bottom:4px solid #a41478">
        <div style="font-size:22px;font-weight:800;color:#35105f">Campus Nexus</div><div style="margin-top:10px;color:#514957;font-size:14px">${school}</div>
      </td></tr>
      <tr><td bgcolor="#ffffff" style="padding:28px;background-color:#ffffff;color:#241b32">
        <div style="color:#8b126b;font-size:12px;font-weight:bold;letter-spacing:1px">${approved?"ENROLLMENT APPROVAL":rejected?"ACTION NEEDED":"APPLICATION RECEIVED"}</div>
        <h1 style="margin:12px 0 18px;color:#35105f;font-size:27px;line-height:1.25">${approved?"Your enrollment is approved":rejected?"Your session report was not approved":"Your session report has been received"}</h1>
        <p style="margin:0 0 14px;color:#241b32;font-size:15px;line-height:1.7">Hello ${name},</p>
        <p style="margin:0 0 22px;color:#3f4652;font-size:14px;line-height:1.7">${approved?"Your session reporting request has been approved. Your academic profile and finance account have been updated.":rejected?"Your session report was reviewed and not approved, so your academic details and fees have not changed. Please submit a new report for the correct academic period: choose your next period if you are progressing, or Repeating if you are repeating your current one. If you are not sure, contact your institution's office.":"We have received your session reporting request. It is awaiting review. Your academic profile and semester fees will only change after approval."}</p>
        <table role="presentation" width="100%" cellpadding="10" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background-color:#faf7fb;color:#241b32;font-size:14px">
          <tr><td style="width:48%;color:#596273;border-bottom:1px solid #e8e2eb">Academic year</td><td style="color:#241b32;font-weight:bold;border-bottom:1px solid #e8e2eb">${year}</td></tr>
          <tr><td style="color:#596273;border-bottom:1px solid #e8e2eb">Year / semester / term</td><td style="color:#241b32;font-weight:bold;border-bottom:1px solid #e8e2eb">${period}</td></tr>
          <tr><td style="color:#596273;border-bottom:1px solid #e8e2eb">Status</td><td style="color:${approved?"#17643a":rejected?"#b91c1c":"#8b5b12"};font-weight:bold;border-bottom:1px solid #e8e2eb">${approved?"APPROVED":rejected?"NOT APPROVED":"PENDING REVIEW"}</td></tr>
          ${rows}
        </table>
        <p style="margin:24px 0 18px;color:#3f4652;font-size:14px;line-height:1.7">${rejected?"Sign in to your Campus Nexus student portal to submit a new session report.":"Sign in to your Campus Nexus student portal to view your current academic details, finance balance and available units for registration."}</p>
        <a href="https://campusnexus.co.ke/" style="display:inline-block;background-color:#a41478;color:#ffffff;text-decoration:none;padding:13px 20px;border-radius:8px;font-weight:bold">Open Student Portal</a>
      </td></tr>
      <tr><td bgcolor="#35105f" style="background-color:#35105f;padding:18px 28px;color:#ffffff;font-size:12px;line-height:1.6">${school}<br>Automated notification from Campus Nexus.</td></tr>
    </table>
  </div>`
  const send=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":BREVO,"Content-Type":"application/json"},body:JSON.stringify({sender:{name:"Campus Nexus",email:SENDER},to:[{email:student.email}],subject,htmlContent:html})});
  if(!send.ok){console.error("Brevo error",send.status,await send.text());return out({success:false,error:"Email provider rejected the notification"},502);}
  return out({success:true,event});
 }catch(e){console.error("session-report-notification",e);return out({success:false,error:e instanceof Error?e.message:"Notification failed"},500);}
});