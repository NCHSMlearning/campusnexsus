import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const allowedOrigins=new Set(["https://campusnexus.co.ke","https://www.campusnexus.co.ke","https://nchsmlearning.github.io"]);
const cors=(origin:string)=>({"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"});
const json=(body:unknown,status:number,origin:string)=>new Response(JSON.stringify(body),{status,headers:{...cors(origin),"Content-Type":"application/json"}});
const safeId=(v:unknown)=>typeof v==="string"&&v.length>=8&&v.length<=100&&/^[A-Za-z0-9_-]+$/.test(v);
const clean=(v:unknown,max:number)=>String(v??"").trim().slice(0,max);
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 if(!allowedOrigins.has(origin))return new Response("Origin not allowed",{status:403});
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors(origin)});
 if(req.method!=="POST")return json({error:"Method not allowed"},405,origin);
 try{
  const body=await req.json(),action=clean(body.action,30);
  const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!key)throw new Error("Chat service is not configured");
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  if(action==="agent_status"){
   const cutoff=new Date(Date.now()-120000).toISOString();
   const {data,error}=await db.from("users").select("id").in("role",["admin","agent"]).eq("is_online",true).gt("last_seen",cutoff).limit(1);
   if(error)throw error;
   return json({ok:true,isOnline:(data||[]).length>0},200,origin);
  }
  const visitor_id=clean(body.visitor_id,100),chat_id=clean(body.chat_id,100);
  if(!safeId(visitor_id)||!safeId(chat_id))return json({error:"Invalid chat identifiers"},400,origin);
  const sessionCheck=async()=>{const {data,error}=await db.from("chat_sessions").select("chat_id,status").eq("chat_id",chat_id).eq("visitor_id",visitor_id).maybeSingle();if(error)throw error;return data||null;};
  if(action==="create_session"){
   const {error}=await db.from("chat_sessions").insert({chat_id,visitor_id,visitor_ip:null,visitor_page:clean(body.visitor_page,700)||"/",visitor_name:clean(body.visitor_name,120)||"Anonymous Visitor",visitor_email:clean(body.visitor_email,254)||null,status:"active",closed_at:null,created_at:new Date().toISOString()});
   if(error)throw error;return json({ok:true},200,origin);
  }
  const session=await sessionCheck();
  if(!session)return json({error:"Chat session not found"},404,origin);
  if(action==="close_session"){
   if(session.status!=="closed"){const {error}=await db.from("chat_sessions").update({status:"closed",closed_at:new Date().toISOString()}).eq("chat_id",chat_id).eq("visitor_id",visitor_id);if(error)throw error;}
   return json({ok:true,status:"closed"},200,origin);
  }
  if(session.status==="closed"&&action!=="history")return json({error:"This conversation is closed. Start a new chat to continue."},409,origin);
  if(action==="update_visitor"){
   const {error}=await db.from("chat_sessions").update({visitor_name:clean(body.visitor_name,120)||"Anonymous Visitor",visitor_email:clean(body.visitor_email,254)||null}).eq("chat_id",chat_id).eq("visitor_id",visitor_id);
   if(error)throw error;return json({ok:true},200,origin);
  }
  if(action==="history"){
   const {data,error}=await db.from("chat_messages").select("id,chat_id,visitor_id,sender,message,created_at,is_read").eq("chat_id",chat_id).eq("visitor_id",visitor_id).order("created_at",{ascending:true}).limit(150);
   if(error)throw error;return json({ok:true,status:session.status||"active",messages:data||[]},200,origin);
  }
  if(action==="send"){
   const message=clean(body.message,3000);if(!message)return json({error:"Message is required"},400,origin);
   const {data,error}=await db.from("chat_messages").insert({chat_id,visitor_id,sender:"visitor",message}).select("id,chat_id,visitor_id,sender,message,created_at,is_read").single();
   if(error)throw error;return json({ok:true,message:data},200,origin);
  }
  return json({error:"Unsupported chat action"},400,origin);
 }catch(error){console.error("Public chat API error:",error);return json({error:"Chat request could not be processed"},500,origin);}
});