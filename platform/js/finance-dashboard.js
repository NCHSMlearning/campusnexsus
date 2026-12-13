(() => {
"use strict";
const SUPABASE_URL="https://irahplkvocaakjxuisto.supabase.co";
const SUPABASE_KEY="sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX";
const $=id=>document.getElementById(id);
const state={db:null,user:null,profile:null,institution:null,institutionId:null,accounts:[],payments:[],profiles:[],charts:{}};
const money=n=>new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES",maximumFractionDigits:2}).format(Number(n)||0);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function boot(msg){$("finBootMessage").textContent=msg;}
function fail(msg){$("finBoot").innerHTML='<div class="fin-boot-card"><h2>Finance access unavailable</h2><p class="fin-muted">'+esc(msg)+'</p><button class="fin-btn primary" onclick="location.replace(\'/platform/login/\')">Return to sign in</button></div>';}
async function verifyAccess(){
 const auth=await state.db.auth.getUser();if(auth.error||!auth.data?.user)throw new Error("Your Campus Nexus session has expired. Sign in again.");
 state.user=auth.data.user;boot("Checking your verified Campus Nexus profile…");
 const p=await state.db.rpc("get_my_login_profile");if(p.error)throw new Error("Could not verify your Campus Nexus profile: "+p.error.message);
 const profile=Array.isArray(p.data)?p.data[0]:p.data;
 if(!profile||profile.user_id!==state.user.id)throw new Error("No verified Campus Nexus profile was found for this account.");
 state.profile=profile;
 const role=String(profile.role||"").toLowerCase().replace(/[\s-]+/g,"_");
 if(!["finance_officer","finance"].includes(role))throw new Error("This dashboard is restricted to verified finance officers.");
 if(!["active","approved"].includes(String(profile.status||"").toLowerCase())||profile.login_enabled===false)throw new Error("Your finance account is not active. Contact your institution administrator.");
 boot("Verifying your institution assignment…");
 const m=await state.db.from("institution_users").select("institution_id,role,status").eq("user_id",state.user.id).eq("status","active");
 if(m.error)throw new Error("Could not verify institution membership: "+m.error.message);
 const memberships=(m.data||[]).filter(x=>["finance_officer","finance"].includes(String(x.role||"").toLowerCase())&&(!profile.institution_id||x.institution_id===profile.institution_id));
 if(memberships.length!==1)throw new Error("Your account must have exactly one active finance-officer assignment at one institution.");
 state.institutionId=memberships[0].institution_id;
 if(profile.institution_id&&String(profile.institution_id)!==String(state.institutionId))throw new Error("Your profile and institution assignment do not match. Contact platform support.");
 boot("Loading your institution branding…");
 const i=await state.db.from("institutions").select("id,name,school_code,short_code,logo_url,primary_color,secondary_color,brand_colors,status").eq("id",state.institutionId).single();
 if(i.error)throw new Error("Could not load your institution: "+i.error.message);
 state.institution=i.data;
}
function applyBrand(){
 const i=state.institution||{},name=i.name||"Your Institution",code=i.school_code||i.short_code||"";
 document.title=name+" | Finance Dashboard";
 $("finSchoolName").textContent=name;$("finSchoolCode").textContent=code?"School code "+code:"Finance workspace";
 $("finTenantName").textContent=name;$("finTenantMeta").textContent=code?"School code "+code+" · Verified finance access":"Verified finance access";
 const logo=i.logo_url&&/^https:\/\//i.test(i.logo_url)?i.logo_url:"";
 if(logo){["finLogo","finTenantLogo"].forEach(id=>{const el=$(id);el.src=logo;el.hidden=false;});$("finLogoMark").hidden=true;}
 const valid=(v,f)=>typeof v==="string"&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)?v:f;
 const palette=Array.isArray(i.brand_colors)?i.brand_colors:[];
 const primary=valid(i.primary_color||palette[0],"#0c1445"),secondary=valid(i.secondary_color||palette[1],"#0f766e"),accent=valid(palette[2],"#f59e0b");
 document.documentElement.style.setProperty("--fin-primary",primary);document.documentElement.style.setProperty("--fin-secondary",secondary);document.documentElement.style.setProperty("--fin-accent",accent);
}
function amounts(a){const due=Number(a.total_fees_due)>0?Number(a.total_fees_due):Number(a.total_due)||0;const paid=Number(a.total_paid)||0;const raw=Number(a.balance??a.outstanding);const balance=Number.isFinite(raw)&&raw>=0?raw:Math.max(due-paid,0);return{due,paid,balance,status:balance<=0?"paid":paid>0?"partial":"outstanding"};}
async function loadAll(){
 $("finAccountRows").innerHTML='<tr><td colspan="8" class="fin-empty">Loading student accounts…</td></tr>';
 $("finPaymentRows").innerHTML='<tr><td colspan="6" class="fin-empty">Loading payments…</td></tr>';
 const roster=await state.db.from("consolidated_user_profiles_table").select("id,user_id,student_id,admission_number,full_name,email,program,intake_year").eq("institution_id",state.institutionId).ilike("role","student").order("full_name");
 if(roster.error)throw roster.error;state.profiles=roster.data||[];
 state.accounts=[];
 for(let from=0;;from+=1000){const r=await state.db.from("finance_student_accounts").select("id,student_id,student_name,student_email,program,intake_year,intake,total_due,total_fees_due,total_paid,balance,outstanding,payment_status,account_status,display_id").eq("institution_id",state.institutionId).order("student_name").range(from,from+999);if(r.error)throw r.error;const page=r.data||[];state.accounts.push(...page);if(page.length<1000)break;}
 const paymentResult=await state.db.from("finance_payments").select("id,student_id,student_name,amount,payment_date,created_at,payment_method,reference_number,receipt_number,status,period").eq("institution_id",state.institutionId).order("payment_date",{ascending:false}).limit(500);
 if(paymentResult.error)throw paymentResult.error;state.payments=paymentResult.data||[];
 render();$("finLastUpdated").textContent="Last refreshed "+new Date().toLocaleString("en-KE");
}
function render(){
 const totals=state.accounts.reduce((s,a)=>{const x=amounts(a);s.due+=x.due;s.paid+=x.paid;s.balance+=x.balance;return s;},{due:0,paid:0,balance:0});
 $("finAccounts").textContent=state.accounts.length.toLocaleString("en-KE");$("finDue").textContent=money(totals.due);$("finPaid").textContent=money(totals.paid);$("finBalance").textContent=money(totals.balance);
 renderAccounts();renderPayments();drawCharts();
}
function renderAccounts(){
 const q=($("finAccountSearch").value||"").trim().toLowerCase(),status=$("finAccountStatus").value;
 const rows=state.accounts.filter(a=>{const x=amounts(a),hay=[a.student_name,a.student_email,a.display_id,a.program,a.intake,a.intake_year].join(" ").toLowerCase();return(!q||hay.includes(q))&&(!status||x.status===status);});
 $("finAccountRows").innerHTML=rows.length?rows.map(a=>{const x=amounts(a);return '<tr><td><strong>'+esc(a.student_name||"Student")+'</strong><br><span class="fin-muted">'+esc(a.student_email||"")+'</span></td><td>'+esc(a.display_id||"—")+'</td><td>'+esc(a.program||"—")+'</td><td>'+esc(a.intake||a.intake_year||"—")+'</td><td>'+money(x.due)+'</td><td>'+money(x.paid)+'</td><td>'+money(x.balance)+'</td><td><span class="fin-pill '+x.status+'">'+(x.status==="partial"?"Partially paid":x.status[0].toUpperCase()+x.status.slice(1))+'</span></td></tr>';}).join(""):'<tr><td colspan="8" class="fin-empty">No student accounts match this filter.</td></tr>';
}
function renderPayments(){
 const q=($("finPaymentSearch").value||"").trim().toLowerCase(),status=$("finPaymentStatus").value;
 const rows=state.payments.filter(p=>(!status||String(p.status||"").toLowerCase()===status)&&(!q||[p.student_name,p.receipt_number,p.reference_number,p.payment_method].join(" ").toLowerCase().includes(q)));
 $("finPaymentRows").innerHTML=rows.length?rows.map(p=>{const s=String(p.status||"pending").toLowerCase();return '<tr><td>'+esc(p.payment_date||p.created_at||"—")+'</td><td><strong>'+esc(p.student_name||"—")+'</strong></td><td>'+money(p.amount)+'</td><td>'+esc(p.payment_method||"—")+'</td><td>'+esc(p.receipt_number||p.reference_number||"—")+'</td><td><span class="fin-pill '+esc(s)+'">'+esc(s.replace(/_/g," "))+'</span></td></tr>';}).join(""):'<tr><td colspan="6" class="fin-empty">No payment records match this filter.</td></tr>';
}
function drawCharts(){
 if(!window.Chart)return;
 Object.values(state.charts).forEach(c=>c.destroy());state.charts={};
 const monthMap=new Map();for(let n=5;n>=0;n--){const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-n);monthMap.set(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"),0);}
 state.payments.filter(p=>["completed","success","paid"].includes(String(p.status||"").toLowerCase())).forEach(p=>{const d=new Date(p.payment_date||p.created_at);if(Number.isNaN(d.getTime()))return;const k=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");if(monthMap.has(k))monthMap.set(k,monthMap.get(k)+Number(p.amount||0));});
 state.charts.collections=new Chart($("finCollectionsChart"),{type:"bar",data:{labels:[...monthMap.keys()].map(k=>new Date(k+"-01").toLocaleDateString("en-KE",{month:"short"})),datasets:[{label:"Collections (KES)",data:[...monthMap.values()],backgroundColor:"#0f766e",borderRadius:7,maxBarThickness:36}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,ticks:{callback:v=>"KES "+Number(v).toLocaleString("en-KE")}},x:{grid:{display:false}}}}});
 const counts={Paid:0,"Partially paid":0,Outstanding:0};state.accounts.forEach(a=>{const s=amounts(a).status;counts[s==="paid"?"Paid":s==="partial"?"Partially paid":"Outstanding"]++;});
 state.charts.status=new Chart($("finStatusChart"),{type:"doughnut",data:{labels:Object.keys(counts),datasets:[{data:Object.values(counts),backgroundColor:["#0f9f6e","#f59e0b","#64748b"],borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,cutout:"68%",plugins:{legend:{position:"bottom"}}}});
}
function exportCsv(){
 const headers=["Student","Admission ID","Programme","Intake","Fees Due KES","Paid KES","Balance KES","Status"];
 const lines=[headers,...state.accounts.map(a=>{const x=amounts(a);return[a.student_name,a.display_id,a.program,a.intake||a.intake_year,x.due,x.paid,x.balance,x.status];})].map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const blob=new Blob([lines],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="institution-finance-accounts-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(url);
}
async function start(){
 try{
  if(!window.supabase?.createClient)throw new Error("Campus Nexus authentication library did not load.");
  state.db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  await verifyAccess();applyBrand();await loadAll();
  $("finBoot").hidden=true;$("finApp").hidden=false;
 }catch(e){console.error("[Finance Dashboard]",e);fail(e.message||"Unable to open finance dashboard.");}
}
$("finRefresh").addEventListener("click",async()=>{const b=$("finRefresh");b.disabled=true;b.textContent="Refreshing…";try{await loadAll();}catch(e){$("finNotice").hidden=false;$("finNotice").textContent=e.message;}finally{b.disabled=false;b.textContent="↻ Refresh data";}});
$("finAccountSearch").addEventListener("input",renderAccounts);$("finAccountStatus").addEventListener("change",renderAccounts);$("finPaymentSearch").addEventListener("input",renderPayments);$("finPaymentStatus").addEventListener("change",renderPayments);$("finExport").addEventListener("click",exportCsv);
$("finLogout").addEventListener("click",async()=>{await state.db.auth.signOut();location.replace("/platform/login/");});
document.querySelectorAll(".fin-nav a").forEach(a=>a.addEventListener("click",()=>{document.querySelectorAll(".fin-nav a").forEach(x=>x.classList.remove("active"));a.classList.add("active");}));
start();
})();