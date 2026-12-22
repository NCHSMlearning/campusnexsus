(() => {
"use strict";
const SUPABASE_URL="https://irahplkvocaakjxuisto.supabase.co";
const SUPABASE_KEY="sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX";
const $=id=>document.getElementById(id);
const state={db:null,user:null,profile:null,institution:null,institutionId:null,accounts:[],payments:[],adjustments:[],feeStructures:[],invoices:[],profiles:[],charts:{},channel:null,activeAccount:null,refreshing:false,refreshQueued:false};
let reminderEligible=[],reminderSelectedIds=new Set();
const money=n=>new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES",maximumFractionDigits:2}).format(Number(n)||0);
const num=n=>Number.isFinite(Number(n))?Number(n):0;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm=s=>String(s??"").trim().toLowerCase();
function boot(msg){$("finBootMessage").textContent=msg;}
function withTimeout(promise,label,ms=15000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+" timed out after "+Math.round(ms/1000)+" seconds. Check your connection, then refresh. If this continues, contact Campus Nexus support.")),ms);})]).finally(()=>clearTimeout(timer));}
function notice(msg,bad=false){const n=$("finNotice");n.hidden=!msg;n.textContent=msg||"";n.classList.toggle("error",!!bad);}
function fail(msg){$("finBoot").innerHTML='<div class="fin-boot-card"><h2>Finance access unavailable</h2><p class="fin-muted">'+esc(msg)+'</p><button class="fin-btn primary" onclick="location.replace(\'/platform/login/\')">Return to sign in</button></div>';}
function amounts(a){const due=num(a.total_fees_due)>0?num(a.total_fees_due):num(a.total_due);const paid=num(a.total_paid);const stored=a.balance!==null&&a.balance!==undefined?num(a.balance):num(a.outstanding);const balance=Math.max(0,stored);return{due,paid,balance,status:balance<=0?"paid":paid>0?"partial":"outstanding"};}
async function verifyAccess(){
 const auth=await withTimeout(state.db.auth.getUser(),"Campus Nexus session verification");if(auth.error||!auth.data?.user)throw new Error("Your Campus Nexus session has expired. Sign in again.");
 state.user=auth.data.user;boot("Checking your verified Campus Nexus profile…");
 const p=await withTimeout(state.db.rpc("get_my_login_profile"),"Profile verification");if(p.error)throw new Error("Could not verify your Campus Nexus profile: "+p.error.message);
 const profile=Array.isArray(p.data)?p.data[0]:p.data;
 if(!profile||profile.user_id!==state.user.id)throw new Error("No verified Campus Nexus profile was found for this account.");
 state.profile=profile;const role=norm(profile.role).replace(/[\s-]+/g,"_");
 const financeRoles=["finance_officer","institution_admin","admin"];if(!financeRoles.includes(role))throw new Error("This dashboard is restricted to authorised institutional finance personnel.");
 if(!["active","approved"].includes(norm(profile.status))||profile.login_enabled===false)throw new Error("Your finance account is not active. Contact your institution administrator.");
 boot("Verifying your institution assignment…");
 const m=await withTimeout(state.db.from("institution_users").select("institution_id,role,status").eq("user_id",state.user.id).eq("status","active"),"Institution assignment verification");
 if(m.error)throw new Error("Could not verify institution membership: "+m.error.message);
  const memberships=(m.data||[]).filter(x=>financeRoles.includes(norm(x.role).replace(/[\s-]+/g,"_"))&&(!profile.institution_id||String(x.institution_id)===String(profile.institution_id)));
  if(memberships.length!==1)throw new Error("Your account must have exactly one active authorised finance assignment at one institution.");
  state.institutionId=memberships[0].institution_id;
 if(profile.institution_id&&String(profile.institution_id)!==String(state.institutionId))throw new Error("Your profile and institution assignment do not match. Contact platform support.");
 const i=await withTimeout(state.db.from("institutions").select("id,name,school_code,short_code,logo_url,primary_color,secondary_color,brand_colors,status").eq("id",state.institutionId).single(),"Institution details loading");
 if(i.error)throw new Error("Could not load your institution: "+i.error.message);state.institution=i.data;
}
function applyBrand(){
 const i=state.institution||{},name=i.name||"Your Institution",code=i.school_code||i.short_code||"";
 document.title=name+" | Finance Dashboard";$("finSchoolName").textContent=name;$("finSchoolCode").textContent=code?"School code "+code:"Finance workspace";
 $("finTenantName").textContent=name;$("finTenantMeta").textContent=code?"School code "+code+" · Verified finance access":"Verified finance access";
 const logo=i.logo_url&&/^https:\/\//i.test(i.logo_url)?i.logo_url:"";
 if(logo){["finLogo","finTenantLogo"].forEach(id=>{const el=$(id);el.src=logo;el.hidden=false;});$("finLogoMark").hidden=true;}
 const valid=(v,f)=>{if(typeof v!=="string")return f;const x=v.trim();if(/^#[0-9a-f]{3}$/i.test(x))return "#"+x.slice(1).split("").map(c=>c+c).join("");return /^#[0-9a-f]{6}$/i.test(x)?x:f;};
 const raw=i.brand_colors, named=raw&&!Array.isArray(raw)&&typeof raw==="object"?raw:{};
 const palette=Array.isArray(raw)?raw:[named.primary,named.secondary,named.accent1||named.accent||named.gold||named.tertiary,named.accent2,named.accent3,named.accent4];
 const colors=[
  valid(i.primary_color||palette[0],"#0c1445"),
  valid(i.secondary_color||palette[1],"#0f766e"),
  valid(palette[2]||i.accent_color,"#f59e0b"),
  valid(palette[3],"#2563eb"),
  valid(palette[4],"#7c3aed"),
  valid(palette[5],"#db2777")
 ];
 const root=document.documentElement;
 const vars={"--fin-primary":colors[0],"--fin-secondary":colors[1],"--fin-accent":colors[2],
  "--fin-accent-1":colors[2],"--fin-accent-2":colors[3],"--fin-accent-3":colors[4],"--fin-accent-4":colors[5],
  "--fin-page-bg":"color-mix(in srgb,"+colors[0]+" 3%,#f4f7fb)",
  "--fin-border":"color-mix(in srgb,"+colors[0]+" 16%,#e6ebf2)",
  "--fin-soft":"color-mix(in srgb,"+colors[1]+" 8%,#fff)"};
 Object.entries(vars).forEach(([key,value])=>root.style.setProperty(key,value));
 colors.forEach((value,index)=>root.style.setProperty("--cn-institution-color-"+(index+1),value));
 root.dataset.institutionId=String(i.id||"");
 root.dataset.institutionName=name;
 root.dataset.institutionCode=code;
 const theme=document.getElementById("finInstitutionTheme")||document.createElement("style");
 theme.id="finInstitutionTheme";
 theme.textContent=[
  "#finApp{--fin-brand-primary:"+colors[0]+";--fin-brand-secondary:"+colors[1]+";--fin-brand-accent:"+colors[2]+";--fin-brand-accent-2:"+colors[3]+";--fin-brand-accent-3:"+colors[4]+";--fin-brand-accent-4:"+colors[5]+"}",
  "#finApp .fin-sidebar{background:linear-gradient(160deg,"+colors[0]+" 0%,"+colors[0]+" 58%,"+colors[1]+" 125%)!important;border-right:1px solid color-mix(in srgb,"+colors[2]+" 35%,transparent)!important}",
  "#finApp .fin-brand{border-bottom-color:color-mix(in srgb,"+colors[2]+" 40%,transparent)!important}",
  "#finApp .fin-brand-mark{color:"+colors[0]+"!important;border:2px solid "+colors[2]+"!important}",
  "#finApp .fin-nav a{border:1px solid transparent!important;color:#ffffffd9!important}",
  "#finApp .fin-nav a:hover{background:color-mix(in srgb,"+colors[1]+" 45%,transparent)!important;border-color:color-mix(in srgb,"+colors[2]+" 35%,transparent)!important}",
  "#finApp .fin-nav a.active{background:linear-gradient(105deg,"+colors[1]+","+colors[0]+")!important;border:1px solid color-mix(in srgb,"+colors[2]+" 70%,transparent)!important;border-left:4px solid "+colors[2]+"!important;color:#fff!important}",
  "#finApp .fin-side-foot{border-top-color:color-mix(in srgb,"+colors[2]+" 40%,transparent)!important}",
  "#finApp .fin-heading small{color:"+colors[1]+"!important}",
  "#finApp .fin-heading h1,#finApp .fin-panel h2{color:"+colors[0]+"!important}",
  "#finApp .fin-top{border-bottom:3px solid color-mix(in srgb,"+colors[0]+" 15%,#fff)!important;padding-bottom:16px}",
  "#finApp .fin-tenant{border-color:var(--fin-border)!important;border-left:4px solid "+colors[2]+"!important;background:linear-gradient(100deg,color-mix(in srgb,"+colors[0]+" 4%,#fff),#fff)!important}",
  "#finApp .fin-card,#finApp .fin-panel{border-color:var(--fin-border)!important}",
  "#finApp .fin-card:after{background:color-mix(in srgb,"+colors[1]+" 12%,transparent)!important}",
  "#finApp .fin-card strong,#finApp .fin-progress strong{color:"+colors[0]+"!important}",
  "#finApp .fin-card:nth-child(4n+1){border-top:3px solid "+colors[2]+"!important}",
  "#finApp .fin-card:nth-child(4n+2){border-top:3px solid "+colors[3]+"!important}",
  "#finApp .fin-card:nth-child(4n+3){border-top:3px solid "+colors[4]+"!important}",
  "#finApp .fin-card:nth-child(4n){border-top:3px solid "+colors[5]+"!important}",
  "#finApp .fin-btn.primary{background:"+colors[0]+"!important;border-color:"+colors[0]+"!important;color:#fff!important}",
  "#finApp .fin-btn.primary:hover{background:"+colors[1]+"!important;border-color:"+colors[1]+"!important}",
  "#finApp .fin-row-action{background:color-mix(in srgb,"+colors[3]+" 11%,#fff)!important;color:"+colors[0]+"!important}",
  "#finApp .fin-search:focus,#finApp .fin-select:focus,#finApp .fin-entry-grid input:focus,#finApp .fin-entry-grid select:focus,#finApp .fin-entry-grid textarea:focus{border-color:"+colors[1]+"!important;box-shadow:0 0 0 3px color-mix(in srgb,"+colors[1]+" 17%,transparent)!important}",
  "#finApp .fin-table th{background:color-mix(in srgb,"+colors[0]+" 8%,#fff)!important;color:"+colors[0]+"!important}",
  "#finApp .fin-table td,#finApp .fin-table th{border-color:var(--fin-border)!important}",
  "#finApp .fin-progress-track{background:color-mix(in srgb,"+colors[0]+" 9%,#fff)!important}",
  "#finApp .fin-progress-track i{background:linear-gradient(90deg,"+colors[0]+","+colors[1]+")!important}",
  "#finApp .fin-dialog-head small{color:"+colors[1]+"!important}",
  "#finApp .fin-dialog-summary article{border-color:var(--fin-border)!important;background:color-mix(in srgb,"+colors[0]+" 4%,#fff)!important}",
  "#finApp .fin-icon-btn{background:color-mix(in srgb,"+colors[0]+" 7%,#fff)!important;color:"+colors[0]+"!important}",
  "#finApp .fin-settings-grid select,#finApp .fin-entry-grid input,#finApp .fin-entry-grid select,#finApp .fin-entry-grid textarea{accent-color:"+colors[1]+"}",
  "#finApp input[type=checkbox],#finApp input[type=radio]{accent-color:"+colors[1]+"}",
  "@media(max-width:760px){#finApp .fin-sidebar{border-bottom:3px solid "+colors[2]+"!important}#finApp .fin-nav a.active{border-left:1px solid "+colors[2]+"!important;border-bottom:3px solid "+colors[2]+"!important}}"
 ].join("\n");
 if(!theme.parentNode)document.head.append(theme);
}
async function loadPagedAccounts(){
 const all=[];for(let from=0;;from+=1000){const r=await state.db.from("finance_student_accounts").select("id,institution_id,student_id,student_name,student_email,program,intake_year,current_block,total_fees_due,total_paid,balance,outstanding,last_payment_date,payment_status,updated_at,display_id,program_type,program_level,current_period,current_period_index,total_periods,academic_year,account_status,intake,total_due,created_at").eq("institution_id",state.institutionId).order("student_name").range(from,from+999);if(r.error)throw r.error;all.push(...(r.data||[]));if((r.data||[]).length<1000)break;}return all;
}
async function loadPagedRows(buildQuery,pageSize=500){
 const all=[];
 for(let from=0;;from+=pageSize){
  const r=await buildQuery().range(from,from+pageSize-1);
  if(r.error)throw r.error;
  const batch=r.data||[];all.push(...batch);
  if(batch.length<pageSize)break;
 }
 return all;
}
async function loadPagedInvoices(profileIds){
 const all=[];
 for(let i=0;i<profileIds.length;i+=200){
  const ids=profileIds.slice(i,i+200);
  all.push(...await loadPagedRows(()=>state.db.from("finance_invoices").select("id,invoice_number,student_id,student_name,student_email,program,intake_year,invoice_date,due_date,period,total_amount,amount_paid,balance,status,items,notes,created_at,updated_at").in("student_id",ids).order("created_at",{ascending:false})));
 }
 return all;
}
async function loadAll(){
 if(state.refreshing){state.refreshQueued=true;return;}state.refreshing=true;
 try{
  const [roster,accounts]=await Promise.all([
   state.db.from("consolidated_user_profiles_table").select("id,user_id,student_uuid,student_id,admission_number,full_name,email,program,intake_year,current_block,status").eq("institution_id",state.institutionId).ilike("role","student").order("full_name"),
   loadPagedAccounts()
  ]);
  if(roster.error)throw roster.error;state.profiles=roster.data||[];state.accounts=accounts;
  const profileIds=state.profiles.map(p=>p.id).filter(Boolean);
  const [payments,adjustments,feeResult,invoices]=await Promise.all([
   loadPagedRows(()=>state.db.from("finance_payments").select("id,student_id,student_name,student_email,program,amount,payment_method,reference_number,payment_date,period,status,notes,recorded_by,recorded_by_name,created_at,program_type,checkout_request_id,merchant_request_id,phone_number,receipt_number,metadata,institution_id").eq("institution_id",state.institutionId).order("created_at",{ascending:false})),
   loadPagedRows(()=>state.db.from("finance_account_adjustments").select("id,institution_id,account_id,student_id,adjustment_type,amount,signed_amount,period,reason,reference_number,created_by,created_by_name,created_at").eq("institution_id",state.institutionId).order("created_at",{ascending:false})),
   state.db.from("finance_fee_structure").select("id,program,program_code,block_term,intake_year,amount,total,description,level,duration,mode,approval_status,is_active,effective_from,effective_to,version_number,period_type,currency_code,published_at").eq("institution_id",state.institutionId).eq("is_active",true).in("approval_status",["approved","published"]).order("created_at",{ascending:false}).limit(500),
   profileIds.length?loadPagedInvoices(profileIds):Promise.resolve([])
  ]);
  if(feeResult.error)throw feeResult.error;
  state.payments=payments;state.adjustments=adjustments;state.feeStructures=feeResult.data||[];state.invoices=invoices;
  render();$("finLastUpdated").textContent="Updated "+new Date().toLocaleString("en-KE");notice("");
 }finally{state.refreshing=false;if(state.refreshQueued){state.refreshQueued=false;queueRefresh();}}
}
let refreshTimer=null;
function queueRefresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>loadAll().catch(e=>{console.error("[Finance live refresh]",e);notice("Live data refresh failed: "+(e.message||"Unknown error"),true);}),250);}
function setupRealtime(){
 const filter="institution_id=eq."+state.institutionId;
 state.channel=state.db.channel("finance-dashboard-"+state.institutionId)
  .on("postgres_changes",{event:"*",schema:"public",table:"finance_student_accounts",filter},queueRefresh)
  .on("postgres_changes",{event:"*",schema:"public",table:"finance_payments",filter},queueRefresh)
  .on("postgres_changes",{event:"*",schema:"public",table:"finance_account_adjustments",filter},queueRefresh)
  .on("postgres_changes",{event:"*",schema:"public",table:"consolidated_user_profiles_table",filter},queueRefresh)
  .on("postgres_changes",{event:"*",schema:"public",table:"institution_finance_clearance_settings",filter},loadSettings)
  .on("postgres_changes",{event:"*",schema:"public",table:"finance_fee_structure",filter},queueRefresh)
  .subscribe(status=>{
   const el=$("finLiveState");el.classList.toggle("offline",status!=="SUBSCRIBED");
   el.innerHTML=status==="SUBSCRIBED"?"<i></i> Live updates connected":"<i></i> "+(status==="CHANNEL_ERROR"?"Live connection error":"Connecting live updates");
   if(status==="SUBSCRIBED")queueRefresh();
  });
}
function totals(){
 return state.accounts.reduce((s,a)=>{const x=amounts(a);s.due+=x.due;s.paid+=x.paid;s.balance+=x.balance;return s;},{due:0,paid:0,balance:0});
}
function matchedProfile(account){
 return state.profiles.find(p=>[p.id,p.user_id,p.student_uuid,p.student_id].filter(Boolean).some(v=>String(v)===String(account.student_id)));
}
function render(){
 const t=totals(),missing=state.profiles.filter(p=>!state.accounts.some(a=>[p.id,p.user_id,p.student_uuid,p.student_id].filter(Boolean).some(v=>String(v)===String(a.student_id)))).length;
 const pending=state.payments.filter(p=>["pending","pending_verification","awaiting_confirmation","processing"].includes(norm(p.status))).length;const unlinked=state.accounts.filter(a=>!matchedProfile(a)).length;
 $("finAccounts").textContent=state.accounts.length.toLocaleString("en-KE");$("finDue").textContent=money(t.due);$("finPaid").textContent=money(t.paid);$("finBalance").textContent=money(t.balance);
 $("finPending").textContent=pending.toLocaleString("en-KE");$("finMissing").textContent=missing.toLocaleString("en-KE");$("finUnlinked").textContent=unlinked.toLocaleString("en-KE");
 renderProgramFilter();renderAccounts();renderPayments();renderAdjustments();renderFeeSchedules();renderInvoices();drawCharts();
 const ledgerPaid=state.payments.filter(p=>["completed","success","successful","paid"].includes(norm(p.status))).reduce((s,p)=>s+num(p.amount),0);
 const reconcile=[];if(unlinked>0)reconcile.push(unlinked+" finance account record(s) are not matched to a current student profile.");if(missing>0)reconcile.push(missing+" active student profile(s) do not yet have a finance account.");
 if(t.paid>ledgerPaid+0.01)reconcile.push("Account balances include "+money(t.paid)+" in credited payments, while the loaded settled payment ledger contains "+money(ledgerPaid)+". Historical payment records may be missing; reconcile the ledger before relying on transaction-level reports.");
 const reconcileEl=$("finReconcileNotice");reconcileEl.hidden=reconcile.length===0;reconcileEl.textContent=reconcile.join(" ");
 const rate=t.due>0?Math.min(100,t.paid/t.due*100):0;$("finCollectionRate").textContent=rate.toFixed(1)+"%";$("finCollectionBar").style.width=rate+"%";
 $("finCollectionText").textContent=money(t.paid)+" collected from "+money(t.due)+" assessed fees. Remaining balance: "+money(t.balance)+".";
 $("finReportMeta").textContent=state.accounts.length+" accounts · "+state.payments.length+" payments · "+state.adjustments.length+" adjustments · "+state.invoices.length+" invoices currently loaded.";
}
function renderProgramFilter(){
 const sel=$("finProgramFilter"),current=sel.value,programs=[...new Set(state.accounts.map(a=>a.program).filter(Boolean))].sort();
 sel.innerHTML='<option value="">All programmes</option>'+programs.map(p=>'<option value="'+esc(p)+'">'+esc(p)+'</option>').join("");if(programs.includes(current))sel.value=current;
}
function renderAccounts(){
 const q=norm($("finAccountSearch").value),status=$("finAccountStatus").value,program=$("finProgramFilter").value;
 const rows=state.accounts.filter(a=>{const x=amounts(a),hay=[a.student_name,a.student_email,a.display_id,a.program,a.intake,a.intake_year,a.current_block].join(" ").toLowerCase();return(!q||hay.includes(q))&&(!status||x.status===status)&&(!program||a.program===program);});
 $("finAccountRows").innerHTML=rows.length?rows.map(a=>{const x=amounts(a);return '<tr><td><strong>'+esc(a.student_name||"Student")+'</strong><br><span class="fin-muted">'+esc(a.student_email||"")+'</span></td><td>'+esc(a.display_id||"—")+'</td><td>'+esc(a.program||"—")+'</td><td>'+esc(a.intake||a.intake_year||"—")+'</td><td>'+money(x.due)+'</td><td>'+money(x.paid)+'</td><td><strong>'+money(x.balance)+'</strong></td><td><span class="fin-pill '+x.status+'">'+(x.status==="partial"?"Partially paid":x.status[0].toUpperCase()+x.status.slice(1))+'</span></td><td><button class="fin-row-action" data-manage="'+esc(a.id)+'">Manage</button></td></tr>';}).join(""):'<tr><td colspan="9" class="fin-empty">No student accounts match this filter.</td></tr>';
}
function renderPayments(){
 const q=norm($("finPaymentSearch").value),status=$("finPaymentStatus").value;
 const rows=state.payments.filter(p=>(!status||norm(p.status)===status)&&(!q||[p.student_name,p.receipt_number,p.reference_number,p.payment_method,p.phone_number,p.checkout_request_id].join(" ").toLowerCase().includes(q)));
 $("finPaymentRows").innerHTML=rows.length?rows.map(p=>{const s=norm(p.status)||"pending";return '<tr><td>'+esc(p.payment_date||p.created_at||"—")+'</td><td><strong>'+esc(p.student_name||"—")+'</strong></td><td>'+money(p.amount)+'</td><td>'+esc(p.payment_method||"—")+'</td><td>'+esc(p.phone_number||"—")+'</td><td>'+esc(p.receipt_number||p.reference_number||p.checkout_request_id||"—")+'</td><td><span class="fin-pill '+esc(s)+'">'+esc(s.replace(/_/g," ")) +'</span></td><td><button class="fin-row-action" data-print-payment="'+esc(p.id)+'" '+(["completed","success","successful","paid"].includes(s)?"":"disabled title=\"Receipt available after payment confirmation\"")+'>'+(["completed","success","successful","paid"].includes(s)?"Receipt":"Not settled")+'</button></td></tr>';}).join(""):'<tr><td colspan="8" class="fin-empty">No payment records match this filter.</td></tr>';
}
function renderAdjustments(){
 const names=new Map(state.accounts.map(a=>[String(a.student_id),a.student_name||"Student"]));
 $("finAdjustmentRows").innerHTML=state.adjustments.length?state.adjustments.map(a=>'<tr><td>'+esc(new Date(a.created_at).toLocaleDateString("en-KE"))+'</td><td>'+esc(names.get(String(a.student_id))||"Student")+'</td><td>'+esc(a.adjustment_type)+'</td><td>'+money(a.amount)+'</td><td>'+esc(a.reason)+'</td><td>'+esc(a.created_by_name||"—")+'</td></tr>').join(""):'<tr><td colspan="6" class="fin-empty">No adjustments have been recorded.</td></tr>';
}
function renderFeeSchedules(){
 $("finFeeScheduleCount").textContent=state.feeStructures.length+" active approved schedules";
 $("finFeeScheduleRows").innerHTML=state.feeStructures.length?state.feeStructures.map(f=>'<tr><td><strong>'+esc(f.program||"—")+'</strong></td><td>'+esc(f.program_code||"—")+'</td><td>'+esc(f.level||"—")+'</td><td>'+esc(f.block_term||f.period_type||"—")+'</td><td>'+esc(f.intake_year||"—")+'</td><td>'+money(num(f.total)>0?f.total:f.amount)+'</td><td>v'+esc(f.version_number||1)+'</td><td>'+esc([f.effective_from,f.effective_to].filter(Boolean).join(" → ")||"—")+'</td></tr>').join(""):'<tr><td colspan="8" class="fin-empty">No approved active fee schedules are published for this institution.</td></tr>';
}
function invoiceStatus(inv){
 const bal=Math.max(0,num(inv.balance)),due=inv.due_date?new Date(inv.due_date+"T23:59:59"):null;
 if(bal<=0)return "paid";
 if(due&&due<new Date())return "overdue";
 if(num(inv.amount_paid)>0)return "partial";
 return norm(inv.status)||"pending";
}
function renderInvoices(){
 const q=norm($("finInvoiceSearch").value),status=$("finInvoiceStatus").value;
 const rows=state.invoices.filter(i=>{const s=invoiceStatus(i);return(!status||s===status)&&(!q||[i.invoice_number,i.student_name,i.student_email,i.program,i.period].join(" ").toLowerCase().includes(q));});
 const due=state.invoices.reduce((s,i)=>s+num(i.balance),0);
 $("finInvoiceSummary").textContent=state.invoices.length+" invoices · "+money(due)+" invoiced balance";
 $("finInvoiceRows").innerHTML=rows.length?rows.map(i=>{const s=invoiceStatus(i);return '<tr><td><strong>'+esc(i.invoice_number||"—")+'</strong></td><td>'+esc(i.student_name||"Student")+'</td><td>'+esc(i.program||"—")+'</td><td>'+esc(i.invoice_date||"—")+'</td><td>'+esc(i.due_date||"—")+'</td><td>'+money(i.total_amount)+'</td><td>'+money(i.amount_paid)+'</td><td><strong>'+money(i.balance)+'</strong></td><td><span class="fin-pill '+s+'">'+esc(s.replace(/_/g," "))+'</span></td><td><button class="fin-row-action" data-print-invoice="'+esc(i.id)+'">Print</button></td></tr>';}).join(""):'<tr><td colspan="10" class="fin-empty">No invoices match this filter.</td></tr>';
}
function printPayment(id){
 const p=state.payments.find(x=>String(x.id)===String(id));if(!p)return;if(!["completed","success","successful","paid"].includes(norm(p.status))){notice("A receipt can only be printed after the payment is confirmed.",true);return;}
 const w=window.open("","_blank","width=850,height=700");if(!w){notice("Allow pop-ups to print receipts.",true);return;}
 const i=state.institution||{};
 w.document.write('<!doctype html><html><head><title>Payment receipt '+esc(p.receipt_number||p.reference_number||"")+'</title><style>body{font:14px Arial,sans-serif;color:#17233b;padding:42px;max-width:820px;margin:auto}.head{display:flex;justify-content:space-between;border-bottom:2px solid #0f766e;padding-bottom:20px}.brand{font-size:22px;font-weight:bold}.muted{color:#64748b;font-size:12px}.box{margin:24px 0;padding:16px;background:#f8fafc;border-radius:10px}table{width:100%;border-collapse:collapse;margin-top:20px}td{padding:12px;border-bottom:1px solid #e2e8f0}.amount{font-size:24px;font-weight:bold;color:#08784d}.foot{margin-top:45px;text-align:center;color:#64748b;font-size:11px}</style></head><body><div class="head"><div><div class="brand">'+esc(i.name||"Campus Nexus Institution")+'</div><div class="muted">Official payment receipt</div></div><div><h1>RECEIPT</h1><strong>'+esc(p.receipt_number||p.reference_number||"Pending reference")+'</strong><div class="muted">'+esc(p.payment_date||p.created_at||"")+'</div></div></div><div class="box"><strong>Received from</strong><p>'+esc(p.student_name||"Student")+'<br>'+esc(p.student_email||"")+'<br>'+esc(p.program||"")+'</p></div><table><tr><td>Amount received</td><td class="amount">'+money(p.amount)+'</td></tr><tr><td>Payment method</td><td>'+esc(p.payment_method||"—")+'</td></tr><tr><td>Reference</td><td>'+esc(p.reference_number||"—")+'</td></tr><tr><td>Receipt number</td><td>'+esc(p.receipt_number||"—")+'</td></tr><tr><td>Period</td><td>'+esc(p.period||"—")+'</td></tr><tr><td>Status</td><td>'+esc(p.status||"—")+'</td></tr></table><div class="foot">Generated by Campus Nexus Finance · This receipt reflects the recorded transaction status.</div></body></html>');
 w.document.close();w.focus();w.print();
}
function openInvoiceDialog(){
 const select=$("finInvoiceStudent");
 select.innerHTML='<option value="">Select student</option>'+state.profiles.map(p=>'<option value="'+esc(p.id)+'">'+esc((p.full_name||"Student")+" · "+(p.admission_number||p.student_id||p.email||""))+'</option>').join("");
 $("finInvoiceAmount").value="";$("finInvoiceDueDate").value="";$("finInvoicePeriod").value="";$("finInvoiceNotes").value="";$("finInvoiceMessage").hidden=true;
 $("finInvoiceDialog").showModal();
}
async function createInvoice(event){
 event.preventDefault();const button=$("finInvoiceSave");button.disabled=true;button.textContent="Creating…";
 const message=$("finInvoiceMessage");message.hidden=true;
 try{
  const profile=state.profiles.find(p=>String(p.id)===$("finInvoiceStudent").value);
  const amount=Number($("finInvoiceAmount").value),dueDate=$("finInvoiceDueDate").value,period=$("finInvoicePeriod").value.trim()||"General";
  if(!profile)throw new Error("Select a valid student from this institution.");
  if(!Number.isFinite(amount)||amount<=0)throw new Error("Enter an invoice amount greater than zero.");
  if(!dueDate)throw new Error("Select an invoice due date.");
  const today=new Date().toISOString().slice(0,10);
  const invoiceStudentId=profile.id;if(!invoiceStudentId)throw new Error("This student profile has no valid profile identity. Reconcile the student profile before issuing an invoice.");
  const payload={student_id:invoiceStudentId,student_name:profile.full_name||"Student",student_email:profile.email||null,program:profile.program||null,intake_year:profile.intake_year||null,invoice_date:today,due_date:dueDate,period,total_amount:amount,amount_paid:0,balance:amount,status:"pending",items:[{description:period+" fees",amount}],notes:$("finInvoiceNotes").value.trim()||"Issued by Campus Nexus Finance",created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
  const {error}=await state.db.from("finance_invoices").insert(payload);if(error)throw error;
  $("finInvoiceDialog").close();notice("Invoice created successfully.");
  try{await loadAll();}catch(refreshError){console.error("[Finance invoice refresh]",refreshError);notice("Invoice created, but the list could not refresh: "+(refreshError.message||"Unknown error"),true);}
 }catch(e){message.hidden=false;message.classList.add("error");message.textContent=e.message||"Could not create invoice.";}
 finally{button.disabled=false;button.textContent="Create invoice";}
}
function printInvoice(id){
 const inv=state.invoices.find(x=>String(x.id)===String(id));if(!inv)return;
 const w=window.open("","_blank","width=900,height=700");if(!w){notice("Allow pop-ups to print invoices.",true);return;}
 const i=state.institution||{};
 w.document.write('<!doctype html><html><head><title>Invoice '+esc(inv.invoice_number)+'</title><style>body{font:14px Arial,sans-serif;color:#17233b;padding:42px;max-width:900px;margin:auto}.head{display:flex;justify-content:space-between;border-bottom:2px solid #172554;padding-bottom:20px}.brand{font-size:22px;font-weight:700}.muted{color:#64748b;font-size:12px}.box{margin:24px 0;padding:16px;background:#f8fafc;border-radius:10px}table{width:100%;border-collapse:collapse;margin-top:22px}th,td{padding:12px;border-bottom:1px solid #e2e8f0;text-align:left}.total{text-align:right;font-size:20px;font-weight:bold;margin-top:22px}.foot{margin-top:45px;text-align:center;color:#64748b;font-size:11px}@media print{body{padding:0}}</style></head><body><div class="head"><div><div class="brand">'+esc(i.name||"Campus Nexus Institution")+'</div><div class="muted">Finance Department</div></div><div><h1>INVOICE</h1><strong>'+esc(inv.invoice_number||"")+'</strong><div class="muted">Issued: '+esc(inv.invoice_date||"")+'</div><div class="muted">Due: '+esc(inv.due_date||"")+'</div></div></div><div class="box"><strong>Bill to</strong><p>'+esc(inv.student_name||"Student")+'<br>'+esc(inv.student_email||"")+'<br>'+esc(inv.program||"")+'</p></div><table><thead><tr><th>Description</th><th>Period</th><th>Amount</th></tr></thead><tbody><tr><td>Tuition / institutional fees</td><td>'+esc(inv.period||"")+'</td><td>'+money(inv.total_amount)+'</td></tr></tbody></table><div class="total">Total: '+money(inv.total_amount)+'</div><p>Paid: '+money(inv.amount_paid)+'<br><strong>Balance due: '+money(inv.balance)+'</strong></p><div class="foot">Generated by Campus Nexus Finance · All amounts in KES</div><script>window.onload=()=>window.print()<\/script></body></html>');
 w.document.close();w.focus();w.print();
}
function drawCharts(){
 if(!window.Chart)return;Object.values(state.charts).forEach(c=>c.destroy());state.charts={};
 const monthMap=new Map();for(let n=5;n>=0;n--){const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-n);monthMap.set(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"),0);}
 const successful=state.payments.filter(p=>["completed","success","paid"].includes(norm(p.status)));
 successful.forEach(p=>{const d=new Date(p.payment_date||p.created_at);if(Number.isNaN(d.getTime()))return;const k=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");if(monthMap.has(k))monthMap.set(k,monthMap.get(k)+num(p.amount));});
 state.charts.collections=new Chart($("finCollectionsChart"),{type:"bar",data:{labels:[...monthMap.keys()].map(k=>new Date(k+"-01").toLocaleDateString("en-KE",{month:"short",year:"2-digit"})),datasets:[{label:"Collections (KES)",data:[...monthMap.values()],backgroundColor:"#0f766e",borderRadius:7,maxBarThickness:36}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,ticks:{callback:v=>"KES "+Number(v).toLocaleString("en-KE")}},x:{grid:{display:false}}}}});
 const counts={Paid:0,"Partially paid":0,Outstanding:0};state.accounts.forEach(a=>{const s=amounts(a).status;counts[s==="paid"?"Paid":s==="partial"?"Partially paid":"Outstanding"]++;});
 state.charts.status=new Chart($("finStatusChart"),{type:"doughnut",data:{labels:Object.keys(counts),datasets:[{data:Object.values(counts),backgroundColor:["#0f9f6e","#f59e0b","#64748b"],borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,cutout:"68%",plugins:{legend:{position:"bottom"}}}});
 const methods={};successful.forEach(p=>{const k=p.payment_method||"Other";methods[k]=(methods[k]||0)+num(p.amount);});
 state.charts.methods=new Chart($("finMethodsChart"),{type:"doughnut",data:{labels:Object.keys(methods),datasets:[{data:Object.values(methods),backgroundColor:["#0f766e","#2563eb","#f59e0b","#8b5cf6","#64748b"],borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,cutout:"60%",plugins:{legend:{position:"bottom"}}}});
}
function csvDownload(filename,rows){
 const data=rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const blob=new Blob(["\ufeff"+data],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportAccounts(){const rows=[["Student","Email","Admission ID","Programme","Intake","Fees due KES","Paid KES","Balance KES","Status"],...state.accounts.map(a=>{const x=amounts(a);return[a.student_name,a.student_email,a.display_id,a.program,a.intake||a.intake_year,x.due,x.paid,x.balance,x.status];})];csvDownload("campus-nexus-student-accounts-"+new Date().toISOString().slice(0,10)+".csv",rows);}
function exportPayments(){const rows=[["Date","Student","Amount KES","Method","Phone","Reference","Receipt","Status","Period"],...state.payments.map(p=>[p.payment_date||p.created_at,p.student_name,p.amount,p.payment_method,p.phone_number,p.reference_number,p.receipt_number,p.status,p.period])];csvDownload("campus-nexus-payments-"+new Date().toISOString().slice(0,10)+".csv",rows);}
function exportAll(){const rows=[["SECTION","STUDENT","ADMISSION ID","PROGRAMME","DATE","TYPE / METHOD","REFERENCE","DUE KES","PAID KES","BALANCE KES","AMOUNT KES","STATUS","DETAILS"]];state.accounts.forEach(a=>{const x=amounts(a);rows.push(["ACCOUNT",a.student_name,a.display_id,a.program,"","","",x.due,x.paid,x.balance,"",x.status,a.intake||a.intake_year]);});state.payments.forEach(p=>rows.push(["PAYMENT",p.student_name,"",p.program,p.payment_date,p.payment_method,p.reference_number,"","","",p.amount,p.status,p.period]));state.adjustments.forEach(a=>rows.push(["ADJUSTMENT",state.accounts.find(x=>String(x.student_id)===String(a.student_id))?.student_name||"Student","","",a.created_at,a.adjustment_type,a.reference_number,"","","",a.amount,"recorded",a.reason]));csvDownload("campus-nexus-finance-report-"+new Date().toISOString().slice(0,10)+".csv",rows);}
function reminderEmailForFinance(account){const candidates=[account.student_email,account.email];return candidates.map(x=>String(x||"").trim()).find(x=>/^[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+$/.test(x))||"";}
function reminderIntakeForFinance(account){const raw=String(account.intake_year||account.intake||"").trim();return raw.match(/(?:19|20)\\d{2}/)?.[0]||"Not specified";}
function reminderPercentagesForFinance(account){const a=amounts(account),paid=a.due>0?Math.min(100,Math.max(0,a.paid/a.due*100)):0,remaining=a.due>0?Math.min(100,Math.max(0,a.balance/a.due*100)):0;return{paid,remaining};}
function reminderBandMatch(value,band){if(!band)return true;if(band==="100")return value>=99.999;if(band==="0")return value<0.001;const[min,max]=band.split("-").map(Number);return value>=min&&value<=max;}
function filteredFinanceReminderRows(){const q=($("finReminderSearch")?.value||"").trim().toLowerCase(),intake=$("finReminderIntake")?.value||"",paid=$("finReminderPaidBand")?.value||"",remaining=$("finReminderBalanceBand")?.value||"";return reminderEligible.filter(x=>{const a=x.account,fields=[a.student_name,a.student_email,a.display_id,a.admission_number,a.program,a.intake,a.intake_year].map(v=>String(v||"").toLowerCase());return(!q||fields.some(v=>v.includes(q)))&&(!intake||reminderIntakeForFinance(a)===intake)&&reminderBandMatch(x.percent.paid,paid)&&reminderBandMatch(x.percent.remaining,remaining);});}
function updateFinanceReminderSelection(){const visible=filteredFinanceReminderRows(),selected=reminderSelectedIds.size,shown=visible.filter(x=>reminderSelectedIds.has(String(x.account.id))).length;$("finReminderCount").textContent=selected+" of "+reminderEligible.length+" eligible selected · "+visible.length+" shown";$("finReminderSelectAll").checked=visible.length>0&&shown===visible.length;$("finReminderSelectAll").indeterminate=shown>0&&shown<visible.length;$("finReminderSend").disabled=selected===0;$("finReminderSend").textContent="Send "+selected+" reminders";}
function renderFinanceReminderRows(){const body=$("finReminderRows"),visible=filteredFinanceReminderRows();body.replaceChildren();if(!visible.length){body.innerHTML='<tr><td colspan="5" class="fin-empty">No eligible students match the selected filters.</td></tr>';}else visible.forEach(({account,amount,email,percent})=>{const tr=document.createElement("tr"),td=document.createElement("td"),check=document.createElement("input");check.type="checkbox";check.checked=reminderSelectedIds.has(String(account.id));check.dataset.financeReminderSelect="true";check.dataset.accountId=String(account.id);td.append(check);const cell=(value)=>{const e=document.createElement("td");e.textContent=value;return e;};tr.append(td,cell(account.student_name||"Student"),cell(account.program||"—"),cell(money(amount.balance)+" ("+Math.round(percent.remaining)+"% remaining)"),cell(email));body.append(tr);});updateFinanceReminderSelection();}
function financeReminderBrand(){const i=state.institution||{},palette=Array.isArray(i.brand_colors)?i.brand_colors:[];const color=(v,f)=>typeof v==="string"&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)?v:f;return{name:i.name||"Your institution",logo:typeof i.logo_url==="string"&&/^https:\\/\\//i.test(i.logo_url)?i.logo_url:"",code:i.school_code||i.short_code||"",primary:color(i.primary_color||palette[0],"#123b5d"),secondary:color(i.secondary_color||palette[1],"#0f766e"),gold:color(palette[2]||i.accent_color,"#d5a52b"),email:i.contact_email||i.admin_email||"",phone:i.contact_phone||"",website:i.website_url||""};}
function financeFeeReminderHtml(account,amount){const b=financeReminderBrand(),logo=b.logo?'<img src="'+esc(b.logo)+'" alt="'+esc(b.name)+' logo" style="display:block;max-height:68px;max-width:190px;object-fit:contain;margin:0 0 14px;background:#fff;padding:7px;border-radius:8px">':"",contact=[b.email,b.phone].filter(Boolean).map(esc).join(" · "),website=b.website&&/^https:\\/\\//i.test(b.website)?'<a href="'+esc(b.website)+'" style="color:'+b.secondary+'">'+esc(b.website)+'</a>':"",code=b.code?'<span style="display:inline-block;margin-top:5px">Institution code: '+esc(b.code)+'</span>':"";return'<div style="margin:0;background:#f3f6f9;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#20354a"><div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #dce5ed;border-radius:12px;overflow:hidden"><div style="height:6px;background:'+b.gold+'"></div><div style="padding:25px 28px 20px;border-bottom:1px solid #e7edf2">'+logo+'<div style="font-size:19px;font-weight:700;color:'+b.primary+'">'+esc(b.name)+'</div><div style="font-size:12px;color:#65788b;margin-top:5px">OFFICIAL STUDENT FINANCE COMMUNICATION</div></div><div style="padding:28px"><p>Dear '+esc(account.student_name||"Student")+',</p><p style="line-height:1.65">This is a courteous reminder from the Finance Office that your student fee account has an outstanding balance.</p><div style="padding:18px 20px;background:#f5f8fb;border:1px solid #e1e9f0;border-left:4px solid '+b.secondary+';border-radius:8px;margin:20px 0"><div style="font-size:12px;color:#65788b;margin-bottom:7px">OUTSTANDING BALANCE</div><strong style="font-size:27px;color:'+b.primary+'">'+esc(money(amount.balance))+'</strong>'+(account.program?'<div style="font-size:13px;color:#52677b;margin-top:9px">Programme: '+esc(account.program)+'</div>':"")+'</div><p style="line-height:1.65">If you have recently made a payment that is not yet reflected, kindly allow time for reconciliation or contact the Finance Office with your payment reference. Please contact us if you need clarification or assistance with your account.</p><p>Regards,<br><strong style="color:'+b.primary+'">'+esc(b.name)+' Finance Office</strong></p></div><div style="padding:17px 28px;background:#f8fafc;border-top:1px solid #e7edf2;font-size:11px;line-height:1.6;color:#65788b">'+(contact?contact+"<br>":"")+(website?website+"<br>":"")+code+'<div style="margin-top:8px">This is an official communication from '+esc(b.name)+'. If you have already cleared your fees, please disregard this reminder after confirming your account statement.</div></div><div style="height:4px;background:'+b.secondary+'"></div></div></div>';}
function openFinanceFeeReminderDialog(){reminderEligible=state.accounts.map(account=>({account,amount:amounts(account),email:reminderEmailForFinance(account),percent:reminderPercentagesForFinance(account)})).filter(x=>x.amount.balance>0&&x.email);const skipped=state.accounts.filter(a=>amounts(a).balance>0&&!reminderEmailForFinance(a)).length;reminderSelectedIds=new Set();const years=[...new Set(reminderEligible.map(x=>reminderIntakeForFinance(x.account)))].sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));$("finReminderIntake").innerHTML='<option value="">All intake years</option>'+years.map(y=>'<option value="'+esc(y)+'">'+esc(y)+'</option>').join("");$("finReminderSearch").value="";$("finReminderPaidBand").value="";$("finReminderBalanceBand").value="";$("finReminderSummary").textContent=reminderEligible.length+" eligible students · "+skipped+" owing accounts skipped because no valid email address was found.";const n=$("finReminderNotice");n.hidden=true;n.textContent="";$("finReminderSelectAll").checked=false;renderFinanceReminderRows();$("finReminderDialog").showModal();}
async function sendFinanceFeeReminders(){const selected=[...reminderSelectedIds].map(id=>state.accounts.find(a=>String(a.id)===id)).filter(Boolean);if(!selected.length)return;if(!confirm("Send fee reminder emails to "+selected.length+" selected students?"))return;const button=$("finReminderSend"),noticeEl=$("finReminderNotice");button.disabled=true;noticeEl.hidden=false;noticeEl.classList.remove("error");noticeEl.textContent="Sending reminders…";let sent=0,failed=0;const errors=[];for(const account of selected){const email=reminderEmailForFinance(account);try{const{data,error}=await state.db.functions.invoke("send-email",{body:{to:email,subject:"Student fee account reminder — "+financeReminderBrand().name,html:financeFeeReminderHtml(account,amounts(account))}});if(error)throw error;if(!data?.success)throw new Error(data?.error||"Email was not accepted by the provider.");sent++;}catch(error){failed++;errors.push((account.student_name||email)+": "+(error.message||"Delivery failed"));}noticeEl.textContent="Sending… "+sent+" sent, "+failed+" failed.";}noticeEl.textContent="Reminder run complete: "+sent+" sent successfully, "+failed+" failed."+(errors.length?" "+errors.slice(0,3).join(" · "):"");noticeEl.classList.toggle("error",failed>0);button.disabled=false;updateFinanceReminderSelection();}
function showAccountSummary(a){const x=amounts(a);$("finDialogDue").textContent=money(x.due);$("finDialogPaid").textContent=money(x.paid);$("finDialogBalance").textContent=money(x.balance);}
async function openAccount(id){
 const a=state.accounts.find(x=>String(x.id)===String(id));if(!a)return;state.activeAccount=a;
 $("finDialogName").textContent=a.student_name||"Student account";$("finDialogMeta").textContent=[a.display_id,a.program,a.intake||a.intake_year,a.current_period||a.current_block].filter(Boolean).join(" · ");
 showAccountSummary(a);$("finEntryType").value="payment";$("finEntryAmount").value="";$("finEntryMethod").value="";$("finEntryPeriod").value=a.current_period||a.current_block||"General";$("finEntryReference").value="";$("finEntryReason").value="";$("finDialogMessage").hidden=true;
 $("finEntryMethod").disabled=false;
 $("finDialogPayments").innerHTML='<tr><td colspan="5" class="fin-empty">Loading payment history…</td></tr>';$("finDialogAdjustments").innerHTML='<tr><td colspan="4" class="fin-empty">Loading adjustment history…</td></tr>';
 $("finAccountDialog").showModal();
 const [p,ad]=await Promise.all([
  state.db.from("finance_payments").select("payment_date,payment_method,reference_number,receipt_number,amount,status").eq("institution_id",state.institutionId).eq("student_id",a.student_id).order("created_at",{ascending:false}).limit(100),
  state.db.from("finance_account_adjustments").select("created_at,adjustment_type,amount,reason").eq("institution_id",state.institutionId).eq("account_id",a.id).order("created_at",{ascending:false}).limit(100)
 ]);
 $("finDialogPayments").innerHTML=p.error?'<tr><td colspan="5" class="fin-empty">Payment history unavailable.</td></tr>':(p.data||[]).map(x=>'<tr><td>'+esc(x.payment_date||"—")+'</td><td>'+esc(x.payment_method||"—")+'</td><td>'+esc(x.receipt_number||x.reference_number||"—")+'</td><td>'+money(x.amount)+'</td><td>'+esc(x.status||"—")+'</td></tr>').join("")||'<tr><td colspan="5" class="fin-empty">No payments recorded.</td></tr>';
 $("finDialogAdjustments").innerHTML=ad.error?'<tr><td colspan="4" class="fin-empty">Adjustment history unavailable.</td></tr>':(ad.data||[]).map(x=>'<tr><td>'+esc(new Date(x.created_at).toLocaleDateString("en-KE"))+'</td><td>'+esc(x.adjustment_type)+'</td><td>'+money(x.amount)+'</td><td>'+esc(x.reason)+'</td></tr>').join("")||'<tr><td colspan="4" class="fin-empty">No adjustments recorded.</td></tr>';
}
function setEntryControls(){const payment=$("finEntryType").value==="payment";$("finEntryMethod").disabled=!payment;$("finEntryMethod").required=payment;}
async function saveEntry(event){
 event.preventDefault();const a=state.activeAccount;if(!a)return;
 const button=$("finEntrySave");button.disabled=true;button.textContent="Saving…";const msg=$("finDialogMessage");msg.hidden=true;
 try{
  const type=$("finEntryType").value,amount=Number($("finEntryAmount").value),reason=$("finEntryReason").value.trim(),method=$("finEntryMethod").value;
  if(!Number.isFinite(amount)||amount<=0)throw new Error("Enter an amount greater than zero.");
  if(reason.length<5)throw new Error("Enter a reason of at least five characters.");
  if(type==="payment"&&!method)throw new Error("Select the payment method.");
  const {data,error}=await state.db.rpc("finance_apply_student_account_entry",{p_account_id:a.id,p_entry_type:type,p_amount:amount,p_reason:reason,p_period:$("finEntryPeriod").value.trim()||"General",p_payment_method:type==="payment"?method:null,p_reference_number:$("finEntryReference").value.trim()||null,p_payment_date:new Date().toISOString().slice(0,10)});
  if(error)throw error;const result=Array.isArray(data)?data[0]:data;if(!result?.success)throw new Error("The finance service did not confirm this entry.");
  msg.hidden=false;msg.classList.remove("error");msg.textContent="Entry saved. Student account totals have been recalculated.";
  await loadAll();const updated=state.accounts.find(x=>x.id===a.id);if(updated){state.activeAccount=updated;showAccountSummary(updated);}
  $("finEntryAmount").value="";$("finEntryReference").value="";$("finEntryReason").value="";
  await openAccount(a.id);
  const success=$("finDialogMessage");success.hidden=false;success.classList.remove("error");success.textContent="Entry saved successfully. The student's finance account is updated.";
 }catch(e){msg.hidden=false;msg.classList.add("error");msg.textContent=e.message||"Unable to save the account entry.";console.error("[Finance entry]",e);}
 finally{button.disabled=false;button.textContent="Save account entry";}
}
async function loadSettings(){
 const r=await state.db.from("institution_finance_clearance_settings").select("minimum_payment_percentage,exam_card_payment_required,exam_card_minimum_payment_percentage").eq("institution_id",state.institutionId).maybeSingle();
 if(r.error){$("finSettingsMessage").textContent="Unable to load settings: "+r.error.message;return;}
 $("finClearanceThreshold").value=String(r.data?.minimum_payment_percentage??20);
 $("finExamRequired").value=String(r.data?.exam_card_payment_required??true);
 $("finExamThreshold").value=String(r.data?.exam_card_minimum_payment_percentage??100);
}
async function saveSettings(){
 const b=$("finSaveSettings");b.disabled=true;b.textContent="Saving…";$("finSettingsMessage").textContent="";
 try{
  const payload={institution_id:state.institutionId,minimum_payment_percentage:Number($("finClearanceThreshold").value),exam_card_payment_required:$("finExamRequired").value==="true",exam_card_minimum_payment_percentage:Number($("finExamThreshold").value),updated_at:new Date().toISOString(),updated_by:state.user.id};
  const r=await state.db.from("institution_finance_clearance_settings").upsert(payload,{onConflict:"institution_id"});if(r.error)throw r.error;
  $("finSettingsMessage").textContent="Clearance settings saved."; 
 }catch(e){$("finSettingsMessage").textContent="Save failed: "+e.message;}
 finally{b.disabled=false;b.textContent="Save clearance settings";}
}
function bindFinanceFeeReminders(){$("finSendReminders")?.addEventListener("click",openFinanceFeeReminderDialog);["finReminderClose","finReminderCancel"].forEach(id=>$(id)?.addEventListener("click",()=>$("finReminderDialog").close()));$("finReminderSearch")?.addEventListener("input",renderFinanceReminderRows);["finReminderIntake","finReminderPaidBand","finReminderBalanceBand"].forEach(id=>$(id)?.addEventListener("change",renderFinanceReminderRows));$("finReminderSelectAll")?.addEventListener("change",e=>{filteredFinanceReminderRows().forEach(x=>{const id=String(x.account.id);if(e.target.checked)reminderSelectedIds.add(id);else reminderSelectedIds.delete(id);});renderFinanceReminderRows();});$("finReminderRows")?.addEventListener("change",e=>{const c=e.target.closest("[data-finance-reminder-select]");if(!c)return;const id=c.dataset.accountId;if(c.checked)reminderSelectedIds.add(id);else reminderSelectedIds.delete(id);updateFinanceReminderSelection();});$("finReminderSend")?.addEventListener("click",sendFinanceFeeReminders);}
function bind(){
 bindFinanceFeeReminders();
 $("finRefresh").addEventListener("click",async()=>{const b=$("finRefresh");b.disabled=true;b.textContent="Refreshing…";try{await loadAll();}catch(e){notice("Refresh failed: "+e.message,true);}finally{b.disabled=false;b.textContent="↻ Refresh";}});
 $("finLogout").addEventListener("click",async()=>{await state.db.auth.signOut();location.replace("/platform/login/");});
 $("finAccountSearch").addEventListener("input",renderAccounts);$("finAccountStatus").addEventListener("change",renderAccounts);$("finProgramFilter").addEventListener("change",renderAccounts);
 $("finPaymentSearch").addEventListener("input",renderPayments);$("finPaymentStatus").addEventListener("change",renderPayments);$("finPaymentRows").addEventListener("click",e=>{const b=e.target.closest("[data-print-payment]");if(b)printPayment(b.dataset.printPayment);});$("finInvoiceSearch").addEventListener("input",renderInvoices);$("finInvoiceStatus").addEventListener("change",renderInvoices);
 $("finAccountRows").addEventListener("click",e=>{const b=e.target.closest("[data-manage]");if(b)openAccount(b.dataset.manage).catch(err=>notice(err.message,true));});$("finInvoiceRows").addEventListener("click",e=>{const b=e.target.closest("[data-print-invoice]");if(b)printInvoice(b.dataset.printInvoice);});$("finCreateInvoice").addEventListener("click",openInvoiceDialog);$("finInvoiceForm").addEventListener("submit",createInvoice);["finInvoiceClose","finInvoiceCancel"].forEach(id=>$(id).addEventListener("click",()=>$("finInvoiceDialog").close()));
 $("finEntryType").addEventListener("change",setEntryControls);$("finAccountForm").addEventListener("submit",saveEntry);
 ["finDialogClose","finDialogCancel"].forEach(id=>$(id).addEventListener("click",()=>$("finAccountDialog").close()));
 $("finSaveSettings").addEventListener("click",saveSettings);$("finExportAccounts").addEventListener("click",exportAccounts);$("finExportPayments").addEventListener("click",exportPayments);$("finExportAll").addEventListener("click",exportAll);
 const nav=document.querySelector(".fin-nav");
 if(nav)nav.addEventListener("click",e=>{const a=e.target.closest("a[href^='#']");if(!a)return;e.preventDefault();activateFinanceSection(a.getAttribute("href").slice(1));});
 window.CampusNexusFinanceNavigate=activateFinanceSection;
}
function activateFinanceSection(id){
 const sections=[...document.querySelectorAll(".fin-main > section[id]")];
 const target=sections.find(s=>s.id===id);
 if(!target)return;
 sections.forEach(s=>{s.hidden=s!==target;s.classList.toggle("fin-view-active",s===target);});
 document.querySelectorAll(".fin-nav a").forEach(a=>a.classList.toggle("active",a.getAttribute("href")==="#"+id));
 if(history.replaceState)history.replaceState(null,"","#"+id);
 window.scrollTo({top:0,behavior:"instant"});
}
async function start(){
 try{
  if(!window.supabase?.createClient)throw new Error("Campus Nexus authentication library did not load.");
  state.db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  await verifyAccess();
  applyBrand();bind();setEntryControls();
  // Reveal the verified workspace before loading large finance datasets. This avoids
  // keeping mobile browsers on the boot screen while paginated queries complete.
  $("finBoot").hidden=true;$("finApp").hidden=false;
  requestAnimationFrame(()=>activateFinanceSection(location.hash?decodeURIComponent(location.hash.slice(1)):"overview"));
  window.CampusNexusFinance={db:state.db,user:state.user,profile:state.profile,institutionId:state.institutionId,institution:state.institution};
  window.dispatchEvent(new CustomEvent("campusnexus:finance-ready"));
  setupRealtime();
  const initialLoads=await Promise.allSettled([
   withTimeout(loadAll(),"Finance data loading",45000),
   withTimeout(loadSettings(),"Finance settings loading",20000)
  ]);
  const failed=initialLoads.filter(x=>x.status==="rejected");
  if(failed.length)notice("Your secure finance workspace is open, but some data could not finish loading. Use Refresh to try again. "+failed.map(x=>x.reason?.message||"").filter(Boolean).join(" "),true);
 }catch(e){console.error("[Finance Dashboard]",e);fail(e.message||"Unable to open finance dashboard.");}
}
window.addEventListener("beforeunload",()=>{if(state.channel)state.db.removeChannel(state.channel);});
start();
})();