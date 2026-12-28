import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const allowedOrigins=new Set(["https://campusnexus.co.ke","https://www.campusnexus.co.ke","https://nchsmlearning.github.io"]);
const cors=(origin:string)=>({"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"content-type,authorization,apikey","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"});
const json=(body:unknown,status:number,origin:string)=>new Response(JSON.stringify(body),{status,headers:{...cors(origin),"Content-Type":"application/json"}});
const safeId=(v:unknown)=>typeof v==="string"&&v.length>=8&&v.length<=100&&/^[A-Za-z0-9_-]+$/.test(v);
const clean=(v:unknown,max:number)=>String(v??"").trim().slice(0,max);
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 if(!allowedOrigins.has(origin))return new Response("Origin not allowed",{status:403});
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors(origin)});
 if(req.method!=="POST")return json({error:"Method not allowed"},405,origin);
 try{
  const body=await req.json(),action=clean(body.action,40),url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),anon=Deno.env.get("SUPABASE_ANON_KEY");
  if(!url||!service||!anon)throw new Error("Chat service is not configured");
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  // Public website guest support. Origin allow-list + unguessable visitor/chat IDs,
  // strict payload limits and lightweight per-visitor throttling protect this route.
  const publicActions=["public_create_session","public_history","public_send","public_close_session","public_agent_status"];
  if(publicActions.includes(action)){
   const visitor_id=clean(body.visitor_id,100),chat_id=clean(body.chat_id,100);
   if(!safeId(visitor_id)||!safeId(chat_id))return json({error:"Invalid chat identifiers"},400,origin);
   const sessionQuery=()=>db.from("chat_sessions").select("chat_id,visitor_id,status,assigned_agent_user_id,assigned_agent").eq("chat_id",chat_id).eq("visitor_id",visitor_id).maybeSingle();
   if(action==="public_create_session"){
    const {data:existing,error:existingError}=await sessionQuery();if(existingError)throw existingError;
    if(existing)return json({ok:true,session:existing,resumed:true},200,origin);
    const cutoff=new Date(Date.now()-10*60*1000).toISOString();
    const {data:recent,error:recentError}=await db.from("chat_sessions").select("chat_id").eq("visitor_id",visitor_id).gte("created_at",cutoff).limit(6);
    if(recentError)throw recentError;
    if((recent||[]).length>=5)return json({error:"Too many new conversations. Please wait a few minutes or use WhatsApp."},429,origin);
    const {data,error}=await db.from("chat_sessions").insert({
     chat_id,visitor_id,visitor_ip:null,visitor_page:clean(body.visitor_page,700)||"/",
     visitor_name:clean(body.visitor_name,120)||"Website visitor",
     visitor_email:clean(body.visitor_email,254)||null,status:"active",closed_at:null,
     created_at:new Date().toISOString(),institution_id:null,student_user_id:null
    }).select("chat_id,visitor_id,status,visitor_name,created_at").single();
    if(error)throw error;
    return json({ok:true,session:data},200,origin);
   }
   const {data:session,error:sessionError}=await sessionQuery();if(sessionError)throw sessionError;
   if(!session)return json({error:"Support conversation not found. Please start a new chat."},404,origin);
   if(action==="public_agent_status"){
    const connected=!!session.assigned_agent_user_id&&["in_progress","waiting"].includes(String(session.status||""));
    return json({ok:true,isOnline:connected,connected,assigned:!!session.assigned_agent_user_id,agentName:session.assigned_agent||null,status:session.status},200,origin);
   }
   if(action==="public_history"){
    const {data,error}=await db.from("chat_messages").select("id,chat_id,visitor_id,sender,message,created_at,is_read").eq("chat_id",chat_id).eq("visitor_id",visitor_id).order("created_at",{ascending:true}).limit(150);
    if(error)throw error;
    await db.from("chat_messages").update({is_read:true}).eq("chat_id",chat_id).eq("visitor_id",visitor_id).eq("sender","agent");
    return json({ok:true,status:session.status||"active",messages:data||[]},200,origin);
   }
   if(action==="public_close_session"){
    if(session.status!=="closed"){
     const {error}=await db.from("chat_sessions").update({status:"closed",closed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("chat_id",chat_id).eq("visitor_id",visitor_id);
     if(error)throw error;
    }
    return json({ok:true,status:"closed"},200,origin);
   }
   if(action==="public_send"){
    if(session.status==="closed")return json({error:"This conversation is closed. Start a new chat to continue."},409,origin);
    const message=clean(body.message,2000);if(!message)return json({error:"Please enter a message."},400,origin);
    const {data:last,error:lastError}=await db.from("chat_messages").select("created_at").eq("chat_id",chat_id).eq("visitor_id",visitor_id).eq("sender","visitor").order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(lastError)throw lastError;
    if(last?.created_at&&Date.now()-new Date(last.created_at).getTime()<1200)return json({error:"Please wait a moment before sending another message."},429,origin);
    const {data,error}=await db.from("chat_messages").insert({chat_id,visitor_id,sender:"visitor",message}).select("id,chat_id,visitor_id,sender,message,created_at,is_read").single();
    if(error)throw error;
    await db.from("chat_sessions").update({updated_at:new Date().toISOString(),typing_at:null,typing_role:null,typing_user_id:null}).eq("chat_id",chat_id).eq("visitor_id",visitor_id);
    return json({ok:true,message:data},200,origin);
   }
  }
  const authHeader=req.headers.get("authorization")||"";
  const token=authHeader.replace(/^Bearer\s+/i,"");
  const authenticate=async()=>{
   if(!token)throw new Error("Please sign in to continue.");
   const authClient=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error}=await authClient.auth.getUser(token);
   if(error||!data?.user)throw new Error("Your secure session is invalid. Please sign in again.");
   return data.user;
  };
  const institutionForUser=async(userId:string)=>{
   const {data,error}=await db.from("consolidated_user_profiles_table").select("user_id,role,institution_id,student_id,admission_number,program,current_block,full_name,status").eq("user_id",userId).maybeSingle();
   if(error)throw error;if(!data)throw new Error("Your Campus Nexus profile could not be located.");
   return data;
  };
  const adminContext=async()=>{
   const user=await authenticate(),profile=await institutionForUser(user.id);
   if(!["institution_admin","admin"].includes(String(profile.role||"").toLowerCase()))throw new Error("Institution administrator access is required.");
   const {data,error}=await db.from("institution_users").select("institution_id,role,status").eq("user_id",user.id).eq("status","active");
   if(error)throw error;
   const membership=(data||[]).find(x=>x.institution_id===profile.institution_id&&["institution_admin","admin"].includes(String(x.role||"").toLowerCase()));
   if(!membership)throw new Error("No active administrator assignment was found for this institution.");
   return {user,profile,institutionId:membership.institution_id};
  };
  if(action==="agent_status"){
   const user=await authenticate(),visitor_id=clean(body.visitor_id,100),chat_id=clean(body.chat_id,100);
   if(!safeId(visitor_id)||!safeId(chat_id))return json({error:"Invalid chat identifiers"},400,origin);
   const profile=await institutionForUser(user.id);
   const requesterRole=String(profile.role||"").toLowerCase();if(!["student","lecturer","hod","head_of_department"].includes(requesterRole)||!profile.institution_id)return json({error:"An active student or lecturer profile is required."},403,origin);
   const {data:session,error}=await db.from("chat_sessions").select("chat_id,status,student_user_id,institution_id,assigned_agent_user_id,assigned_agent").eq("chat_id",chat_id).eq("visitor_id",visitor_id).eq("student_user_id",user.id).eq("institution_id",profile.institution_id).maybeSingle();
   if(error)throw error;if(!session)return json({error:"Conversation not found."},404,origin);
   const connected=!!session.assigned_agent_user_id&&["in_progress","waiting"].includes(String(session.status||""));
   return json({ok:true,connected,assigned:!!session.assigned_agent_user_id,agentName:session.assigned_agent||null,status:session.status},200,origin);
  }
  if(action==="admin_list"){
   const {institutionId}=await adminContext();
   const status=clean(body.status,20);
   let q=db.from("chat_sessions").select("chat_id,visitor_id,visitor_name,visitor_email,visitor_page,status,assigned_agent,assigned_agent_user_id,priority,created_at,updated_at,student_admission_number,student_program,student_user_id").eq("institution_id",institutionId).order("created_at",{ascending:false}).limit(200);
   if(status&&status!=="all")q=q.eq("status",status);
   const {data,error}=await q;if(error)throw error;
   return json({ok:true,sessions:data||[]},200,origin);
  }
  if(action==="admin_history"||action==="admin_send"||action==="admin_update_status"||action==="admin_assign"||action==="admin_typing"){
   const {user,institutionId}=await adminContext(),chat_id=clean(body.chat_id,100);
   if(!safeId(chat_id))return json({error:"Invalid conversation identifier"},400,origin);
   const {data:session,error:sessionError}=await db.from("chat_sessions").select("chat_id,visitor_id,status,institution_id,typing_role,typing_at").eq("chat_id",chat_id).eq("institution_id",institutionId).maybeSingle();
   if(sessionError)throw sessionError;if(!session)return json({error:"Conversation not found in your institution."},404,origin);
   if(action==="admin_typing"){const {error}=await db.from("chat_sessions").update({typing_user_id:user.id,typing_role:"agent",typing_at:new Date().toISOString()}).eq("chat_id",chat_id).eq("institution_id",institutionId);if(error)throw error;return json({ok:true},200,origin);}
   if(action==="admin_history"){
    const {data,error}=await db.from("chat_messages").select("id,chat_id,visitor_id,sender,message,created_at,is_read,attachment_path,attachment_name,attachment_mime,attachment_size,is_voice").eq("chat_id",chat_id).eq("visitor_id",session.visitor_id).order("created_at",{ascending:true}).limit(250);
    if(error)throw error;await db.from("chat_messages").update({is_read:true}).eq("chat_id",chat_id).eq("visitor_id",session.visitor_id).eq("sender","visitor");
    const messages=await Promise.all((data||[]).map(async m=>{if(!m.attachment_path)return m;const signed=await db.storage.from("support-attachments").createSignedUrl(m.attachment_path,3600);return {...m,attachment_url:signed.data?.signedUrl||null};}));return json({ok:true,session,messages,typing:session.typing_role==="requester"&&session.typing_at&&Date.now()-new Date(session.typing_at).getTime()<5000},200,origin);
   }
   if(action==="admin_send"){
    const message=clean(body.message,3000);if(!message)return json({error:"Message is required"},400,origin);
    const {data,error}=await db.from("chat_messages").insert({chat_id,visitor_id:session.visitor_id,sender:"agent",message}).select("id,chat_id,visitor_id,sender,message,created_at,is_read").single();
    if(error)throw error;
    await db.from("chat_sessions").update({status:"in_progress",assigned_agent_user_id:user.id,assigned_agent:clean(user.email,180),updated_at:new Date().toISOString()}).eq("chat_id",chat_id).eq("institution_id",institutionId);
    return json({ok:true,message:data},200,origin);
   }
   if(action==="admin_update_status"){
    const next=clean(body.status,20);if(!["active","in_progress","waiting","resolved","closed"].includes(next))return json({error:"Unsupported conversation status"},400,origin);
    const {error}=await db.from("chat_sessions").update({status:next,closed_at:["resolved","closed"].includes(next)?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq("chat_id",chat_id).eq("institution_id",institutionId);
    if(error)throw error;return json({ok:true,status:next},200,origin);
   }
   if(action==="admin_assign"){
    const {error}=await db.from("chat_sessions").update({assigned_agent_user_id:user.id,assigned_agent:clean(user.email,180),status:"in_progress",updated_at:new Date().toISOString()}).eq("chat_id",chat_id).eq("institution_id",institutionId);
    if(error)throw error;return json({ok:true},200,origin);
   }
  }
  const user=await authenticate(),visitor_id=clean(body.visitor_id,100),chat_id=clean(body.chat_id,100);
  if(!safeId(visitor_id)||!safeId(chat_id))return json({error:"Invalid chat identifiers"},400,origin);
  const profile=await institutionForUser(user.id);
  const requesterRole=String(profile.role||"").toLowerCase();if(!["student","lecturer","hod","head_of_department"].includes(requesterRole)||!profile.institution_id)return json({error:"An active student or lecturer profile is required to use institutional support."},403,origin);
  const sessionCheck=async()=>{const {data,error}=await db.from("chat_sessions").select("chat_id,status,student_user_id,institution_id,assigned_agent_user_id,assigned_agent").eq("chat_id",chat_id).eq("visitor_id",visitor_id).eq("student_user_id",user.id).eq("institution_id",profile.institution_id).maybeSingle();if(error)throw error;return data||null;};
  if(action==="typing_update"){
   const {error}=await db.from("chat_sessions").update({typing_user_id:user.id,typing_role:"requester",typing_at:new Date().toISOString()}).eq("chat_id",chat_id).eq("visitor_id",visitor_id).eq("student_user_id",user.id).eq("institution_id",profile.institution_id);
   if(error)throw error;return json({ok:true},200,origin);
  }
  if(action==="create_session"){
   const {data:existing,error:existingError}=await db.from("chat_sessions").select("chat_id").eq("chat_id",chat_id).maybeSingle();if(existingError)throw existingError;if(existing)return json({error:"Conversation identifier already exists"},409,origin);
   const {error}=await db.from("chat_sessions").insert({chat_id,visitor_id,visitor_ip:null,visitor_page:clean(body.visitor_page,700)||"/platform/student.html",visitor_name:clean(profile.full_name||body.visitor_name,120)||"Student",visitor_email:clean(user.email||body.visitor_email,254)||null,status:"active",closed_at:null,created_at:new Date().toISOString(),institution_id:profile.institution_id,student_user_id:user.id,student_admission_number:requesterRole==="student"?(profile.admission_number||profile.student_id||null):null,student_program:requesterRole==="student"?(profile.program||null):null,requester_role:requesterRole,requester_identifier:requesterRole==="student"?(profile.admission_number||profile.student_id||null):null,requester_department:null});
   if(error)throw error;return json({ok:true},200,origin);
  }
  const session=await sessionCheck();if(!session)return json({error:"Chat session not found for your signed-in student account."},404,origin);
  if(action==="close_session"){
   if(session.status!=="closed"){const {error}=await db.from("chat_sessions").update({status:"closed",closed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("chat_id",chat_id).eq("visitor_id",visitor_id).eq("student_user_id",user.id);if(error)throw error;}
   return json({ok:true,status:"closed"},200,origin);
  }
  if(session.status==="closed"&&action!=="history")return json({error:"This conversation is closed. Start a new chat to continue."},409,origin);
  if(action==="history"){
   const {data,error}=await db.from("chat_messages").select("id,chat_id,visitor_id,sender,message,created_at,is_read").eq("chat_id",chat_id).eq("visitor_id",visitor_id).order("created_at",{ascending:true}).limit(150);
   if(error)throw error;return json({ok:true,status:session.status||"active",messages:data||[]},200,origin);
  }
  if(action==="send"){
   const message=clean(body.message,3000),attachmentPath=clean(body.attachment_path,500);
   if(!message&&!attachmentPath)return json({error:"Message or attachment is required"},400,origin);
   if(attachmentPath&&!attachmentPath.startsWith(user.id+"/"+chat_id+"/"))return json({error:"Invalid attachment path"},400,origin);
   const {data,error}=await db.from("chat_messages").insert({chat_id,visitor_id,sender:"visitor",message:message||"Attachment",attachment_path:attachmentPath||null,attachment_name:clean(body.attachment_name,180)||null,attachment_mime:clean(body.attachment_mime,120)||null,attachment_size:Number(body.attachment_size)||null,is_voice:body.is_voice===true}).select("id,chat_id,visitor_id,sender,message,created_at,is_read,attachment_path,attachment_name,attachment_mime,attachment_size,is_voice").single();
   if(error)throw error;
   await db.from("chat_sessions").update({updated_at:new Date().toISOString(),typing_at:null,typing_role:null,typing_user_id:null}).eq("chat_id",chat_id);
   const signed=data.attachment_path?await db.storage.from("support-attachments").createSignedUrl(data.attachment_path,3600):null;
   return json({ok:true,message:{...data,attachment_url:signed?.data?.signedUrl||null}},200,origin);
  }
  return json({error:"Unsupported chat action"},400,origin);
 }catch(error){console.error("Support chat API error:",error);return json({error:error instanceof Error?error.message:"Chat request could not be processed"},400,origin);}
});