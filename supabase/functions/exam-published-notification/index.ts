import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const SUPABASE_URL=Deno.env.get("SUPABASE_URL")||"",SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const BREVO=(Deno.env.get("BREVO_API_KEY")||"").trim(),SENDER=(Deno.env.get("BREVO_SENDER_EMAIL")||"").trim();
const headers=(o:string)=>({"Access-Control-Allow-Origin":o,"Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"});
const out=(v:unknown,s:number,o:string)=>new Response(JSON.stringify(v),{status:s,headers:{...headers(o),"Content-Type":"application/json"}});
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const valid=(v:unknown):v is string=>typeof v==="string"&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v);
async function send(to:string,subject:string,htmlContent:string,textContent:string){const r=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":BREVO,"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({sender:{name:"Campus Nexus",email:SENDER},to:[{email:to}],subject,htmlContent,textContent})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error("Brevo rejected an exam notification: "+r.status);return d?.messageId||null;}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"https://campusnexus.co.ke";
 if(req.method==="OPTIONS")return new Response("ok",{headers:headers(origin)});
 if(req.method!=="POST")return out({success:false,error:"Method not allowed"},405,origin);
 try{
  if(!SUPABASE_URL||!SERVICE||!BREVO||!valid(SENDER))throw new Error("Exam notification service is not configured.");
  const token=req.headers.get("Authorization")||"";if(!token.startsWith("Bearer "))return out({success:false,error:"Authentication required."},401,origin);
  const admin=createClient(SUPABASE_URL,SERVICE,{auth:{persistSession:false,autoRefreshToken:false}});
  const caller=createClient(SUPABASE_URL,Deno.env.get("SUPABASE_ANON_KEY")||"",{global:{headers:{Authorization:token}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:callerData,error:callerError}=await caller.auth.getUser();if(callerError||!callerData.user)return out({success:false,error:"Session could not be verified."},401,origin);
  const {data:isSuper}=await caller.rpc("is_current_user_superadmin");
  const body=await req.json().catch(()=>({}));const examId=Number(body?.exam_id);
  if(!Number.isInteger(examId)||examId<=0)return out({success:false,error:"A valid examination is required."},400,origin);
  const {data:exam,error:examError}=await admin.from("exams").select("id,institution_id,title,exam_name,exam_type,program_type,target_program,block,block_term,intake_year,intake_month,notification_scope,notification_enabled,exam_date,start_time,exam_start_time,duration_minutes,instructions,exam_link,online_link,is_published,status,approval_status").eq("id",examId).maybeSingle();
  if(examError||!exam)return out({success:false,error:"Examination not found."},404,origin);
  if(exam.notification_enabled===false)return out({success:true,exam_id:examId,eligible:0,sent:0,skipped:0,failed:0,notifications_disabled:true},200,origin);
  if(exam.is_published!==true||String(exam.status||"").toLowerCase()!=="published"||String(exam.approval_status||"").toLowerCase()!=="approved")return out({success:false,error:"Only approved and published examinations can be announced."},409,origin);
  if(isSuper!==true){const {data:membership}=await admin.from("institution_users").select("id").eq("user_id",callerData.user.id).eq("institution_id",exam.institution_id).eq("role","institution_admin").eq("status","active").maybeSingle();if(!membership)return out({success:false,error:"Active institution administrator access is required."},403,origin);}
  const {data:inst,error:instError}=await admin.from("institutions").select("name,logo_url,logo_storage_path,primary_color,secondary_color,brand_colors,portal_domain,custom_login_url").eq("id",exam.institution_id).maybeSingle();
  if(instError||!inst)return out({success:false,error:"Institution details unavailable."},409,origin);

  const palette=Array.isArray(inst.brand_colors)?inst.brand_colors:[];
  const safeColor=(v:unknown,fallback:string)=>/^#[0-9a-f]{6}$/i.test(String(v||"").trim())?String(v).trim():fallback;
  const primary=safeColor(inst.primary_color||palette[0],"#0b2945");
  const secondary=safeColor(inst.secondary_color||palette[1],"#087f79");
  let logoUrl=String(inst.logo_url||"").trim();
  if(!logoUrl && inst.logo_storage_path){
    const {data:signed}=await admin.storage.from("institution-logos").createSignedUrl(String(inst.logo_storage_path),604800);
    logoUrl=signed?.signedUrl||"";
  }
  try { if(logoUrl && new URL(logoUrl).protocol!=="https:") logoUrl=""; } catch { logoUrl=""; }
  const logo=logoUrl
    ? '<img src="'+esc(logoUrl)+'" alt="'+esc(inst.name)+' logo" width="68" height="68" style="display:block;width:68px;height:68px;object-fit:contain;border-radius:11px;background:#fff;padding:5px;border:1px solid #e5edf3">'
    : '<div style="display:inline-block;padding:11px 13px;border:1px solid rgba(255,255,255,.45);border-radius:10px;color:#fff;font-weight:bold">'+esc(inst.name)+'</div>';

  const program=String(exam.program_type||exam.target_program||"").trim(),block=String(exam.block_term||exam.block||"").trim();
  const scope=["block","intake","program","institution"].includes(String(exam.notification_scope||""))?String(exam.notification_scope):"block";
  const norm=(v:unknown)=>String(v??"").trim().toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ");
  let query=admin.from("consolidated_user_profiles_table").select("user_id,email,full_name,program,block,current_block,current_semester,semester,current_term,term,intake_year,intake_month").eq("institution_id",exam.institution_id).eq("role","student").in("status",["approved","active"]);
  const students:any[]=[];
  for(let offset=0;offset<50000;offset+=1000){
   let pageQuery=query;
   const {data:page,error:pageError}=await pageQuery.order("full_name",{ascending:true}).range(offset,offset+999);
   if(pageError)throw new Error("Could not load eligible students: "+pageError.message);
   const batch=page||[];students.push(...batch);if(batch.length<1000)break;
  }
  let eligibleStudents=students;
  if(scope!=="institution")eligibleStudents=eligibleStudents.filter(s=>norm(s.program)===norm(program));
  if(scope==="block"||scope==="intake")eligibleStudents=eligibleStudents.filter(s=>String(s.intake_year||"").trim()===String(exam.intake_year||"").trim()&&(!exam.intake_month||norm(s.intake_month)===norm(exam.intake_month)));
  if(scope==="block")eligibleStudents=eligibleStudents.filter(s=>norm(s.current_block||s.current_semester||s.current_term||s.block||s.semester||s.term)===norm(block));
  // Exam notices must always send students through the dedicated institution-aware
  // examination sign-in page. Never use an exam/deep link or the authenticated
  // student workspace as the email destination.
  let portal="https://campusnexus.co.ke/examlogin";
  const configuredLogin=String(inst.custom_login_url||"").trim();
  const configuredDomain=String(inst.portal_domain||"").trim();
  const candidateLogin=configuredLogin||(configuredDomain?(configuredDomain.startsWith("https://")?configuredDomain:"https://"+configuredDomain):"");
  if(candidateLogin){
    try{
      const u=new URL(candidateLogin);
      if(u.protocol==="https:")portal=u.origin+"/examlogin";
    }catch{}
  }
  const title=String(exam.title||exam.exam_name||"Scheduled examination"),institution=String(inst.name||"Your institution");
  const date=String(exam.exam_date||"To be confirmed"),time=String(exam.start_time||exam.exam_start_time||"See portal");
  let sent=0,skipped=0,failed=0;
  for(const student of eligibleStudents||[]){
   if(!valid(student.email)){skipped++;continue;}
   const {data:userResult}=await admin.auth.admin.getUserById(student.user_id);
   const authUser=userResult?.user;if(!authUser){skipped++;continue;}
   const metadata=authUser.app_metadata||{},key="exam_notice_"+examId;
   if(metadata[key]){skipped++;continue;}
   const studentName=String(student.full_name||"Student");
   const subject="Examination scheduled: "+title;
   const html=`<div style="margin:0;padding:32px 12px;background:#eef3f8;font-family:Arial,Helvetica,sans-serif;color:#17324d"><div style="max-width:620px;margin:auto;background:#fff;border-radius:18px;overflow:hidden;border:1px solid #e0e9ef"><div style="padding:25px 30px;background:${primary};background-image:linear-gradient(120deg,${primary},${secondary});color:#fff"><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse"><tr><td style="width:78px;vertical-align:middle">${logo}</td><td style="vertical-align:middle;padding-left:14px"><div style="font-size:10px;letter-spacing:1.8px;color:#fff;font-weight:bold">CAMPUS NEXUS · EXAMINATION NOTICE</div><div style="font-size:17px;font-weight:bold;line-height:1.35;margin-top:6px">${esc(institution)}</div></td></tr></table><h1 style="font-size:24px;margin:22px 0 0">Your examination is scheduled</h1></div><div style="padding:28px 30px"><p>Hello <strong>${esc(studentName)}</strong>,</p><p style="font-size:14px;line-height:1.7;color:#526579">An examination has been scheduled for your programme. Please review the details below and make the necessary preparations.</p><div style="padding:18px;background:#f7fbfa;border:1px solid ${secondary};border-radius:12px"><h2 style="font-size:18px;margin:0 0 14px;color:#0b4357">${esc(title)}</h2><table style="width:100%;font-size:13px;border-collapse:collapse"><tr><td style="padding:7px;color:#718096">Type</td><td style="padding:7px;font-weight:bold">${esc(exam.exam_type||"Assessment")}</td></tr><tr><td style="padding:7px;color:#718096">Date</td><td style="padding:7px;font-weight:bold">${esc(date)}</td></tr><tr><td style="padding:7px;color:#718096">Start time</td><td style="padding:7px;font-weight:bold">${esc(time)}</td></tr><tr><td style="padding:7px;color:#718096">Duration</td><td style="padding:7px;font-weight:bold">${esc(exam.duration_minutes||"—")} minutes</td></tr><tr><td style="padding:7px;color:#718096">Programme / Block</td><td style="padding:7px;font-weight:bold">${esc(program||"—")} / ${esc(block||"—")}</td></tr></table></div><p style="font-size:13px;line-height:1.7;color:#526579">${esc(exam.instructions||"Please sign in before the examination and follow all instructions displayed in the examination portal.")}</p><div style="text-align:center;margin:26px 0"><a href="${esc(portal)}" style="display:inline-block;padding:15px 26px;background:${primary};color:#fff;border-radius:10px;text-decoration:none;font-weight:bold">Open Examination Portal →</a></div><p style="font-size:11px;color:#8291a0">Sign in using your registered student account. If the examination is not yet open, return to the portal at the scheduled start time.</p></div><div style="padding:16px 30px;background:#f8fafc;color:#8291a0;font-size:11px;text-align:center">${esc(institution)} · Secure examinations powered by Campus Nexus</div></div></div>`;
   const plain=`Hello ${studentName}. ${title} at ${institution} is scheduled for ${date} at ${time}. Duration: ${exam.duration_minutes||"—"} minutes. Open the examination portal: ${portal}`;
   try{const messageId=await send(student.email,subject,html,plain);const acceptedAt=new Date().toISOString();const {error:markError}=await admin.auth.admin.updateUserById(student.user_id,{app_metadata:{...metadata,[key]:acceptedAt}});if(markError)console.error("Exam email marker failed",student.user_id,markError.message);const {error:logError}=await admin.from("notification_delivery_logs").upsert({institution_id:exam.institution_id,recipient_user_id:student.user_id,recipient_email:student.email,notification_type:"exam_published",entity_type:"exam",entity_id:String(examId),delivery_status:"accepted",provider:"brevo",provider_message_id:messageId,attempted_at:acceptedAt,accepted_at:acceptedAt,error_message:null},{onConflict:"notification_type,entity_type,entity_id,recipient_user_id"});if(logError)console.error("Exam notification log failed",student.user_id,logError.message);console.log("Exam notice accepted",examId,student.user_id,messageId);sent++;}
   catch(e){console.error("Exam email failed",examId,student.user_id,e);const {error:logError}=await admin.from("notification_delivery_logs").upsert({institution_id:exam.institution_id,recipient_user_id:student.user_id,recipient_email:student.email,notification_type:"exam_published",entity_type:"exam",entity_id:String(examId),delivery_status:"failed",provider:"brevo",error_message:String(e?.message||e).slice(0,500),attempted_at:new Date().toISOString()},{onConflict:"notification_type,entity_type,entity_id,recipient_user_id"});if(logError)console.error("Failed exam notification log could not be saved",logError.message);failed++;}
  }
  return out({success:true,exam_id:examId,eligible:(eligibleStudents||[]).length,sent,skipped,failed},200,origin);
 }catch(e){console.error("Exam notification error",e);return out({success:false,error:e instanceof Error?e.message:"Unable to send exam notifications."},500,origin);}
});