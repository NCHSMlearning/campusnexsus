(() => {
"use strict";
const $ = id => document.getElementById(id);
const money = value => new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES",maximumFractionDigits:2}).format(Number(value)||0);
const escape = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let api, accounts=[], payments=[], studentProfiles=[];
function build(){
 const nav=document.getElementById("iaNav");
 if(!nav || document.querySelector('[data-view="finance"]')) return;
 const group=document.createElement("div");group.className="ia-nav-group ia-finance-nav-group";
 const toggle=document.createElement("button");toggle.type="button";toggle.className="ia-nav-label ia-nav-group-toggle";toggle.setAttribute("aria-expanded","false");toggle.innerHTML='<span>FINANCE & ACCOUNTS</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
 const items=document.createElement("div");items.className="ia-nav-group-items";
 const item=document.createElement("button");item.type="button";item.className="ia-nav-item";item.dataset.view="finance";item.dataset.module="finance";item.innerHTML='<i class="fa-solid fa-wallet"></i><span>Finance & payments</span>';
 const feeItem=document.createElement("button");feeItem.type="button";feeItem.className="ia-nav-item";feeItem.dataset.view="fee-governance";feeItem.dataset.module="finance";feeItem.innerHTML='<i class="fa-solid fa-file-invoice-dollar"></i><span>Fee structures</span>';items.append(item,feeItem);group.append(toggle,items);
 const adminGroup=[...nav.querySelectorAll(".ia-nav-group")].find(g=>g.querySelector('[data-view="settings"]'));
 if(adminGroup)nav.insertBefore(group,adminGroup);else nav.append(group);
 document.getElementById("iaSidebarSearch")?.dispatchEvent(new Event("input",{bubbles:true}));
 toggle.addEventListener("click",()=>{const open=!group.classList.contains("open");group.classList.toggle("open",open);toggle.setAttribute("aria-expanded",String(open));});
 const view=document.createElement("section");view.className="ia-view";view.id="view-finance";
 view.innerHTML='<div class="ia-page-heading"><div><span class="ia-eyebrow">INSTITUTION OPERATIONS</span><h1>Finance & payments</h1><p>Student fee accounts and recorded payments for this institution.</p></div><button class="ia-secondary-btn" id="iaFinanceRefresh"><i class="fa-solid fa-rotate"></i> Refresh</button></div><div class="ia-stat-grid ia-report-grid"><article class="ia-stat-card"><small>Student accounts</small><strong id="iaFinanceStudents">—</strong></article><article class="ia-stat-card"><small>Total fees due</small><strong id="iaFinanceDue">—</strong></article><article class="ia-stat-card"><small>Total received</small><strong id="iaFinancePaid">—</strong></article><article class="ia-stat-card"><small>Outstanding balance</small><strong id="iaFinanceBalance">—</strong></article><article class="ia-stat-card"><small>Students without accounts</small><strong id="iaFinanceUnlinked">—</strong></article></div><div class="ia-panel ia-table-panel"><div class="ia-panel-head"><div><h2>Student fee accounts</h2><p>Account list is filtered by the verified institution assignment. Students without finance accounts are shown separately and are not assigned invented balances.</p></div><input id="iaFinanceSearch" class="ia-module-search" type="search" placeholder="Search student, admission no. or programme"></div><div class="ia-table-scroll"><table><thead><tr><th>Student</th><th>Admission / display ID</th><th>Programme</th><th>Intake</th><th>Period</th><th>Fees due</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead><tbody id="iaFinanceRows"><tr><td colspan="9" class="ia-empty">Loading finance records…</td></tr></tbody></table></div></div><div class="ia-panel ia-table-panel" style="margin-top:18px"><div class="ia-panel-head"><div><h2>Recent payments</h2><p>Payments linked to this institution&#39;s student accounts.</p></div></div><div class="ia-table-scroll"><table><thead><tr><th>Payment date</th><th>Student</th><th>Amount</th><th>Method</th><th>Reference</th><th>Period</th><th>Status</th></tr></thead><tbody id="iaFinancePaymentRows"><tr><td colspan="7" class="ia-empty">Loading payments…</td></tr></tbody></table></div></div>';
 const main=document.querySelector("#iaApp main")||document.querySelector("#iaApp .ia-main")||document.querySelector("#iaApp");
 main.append(view);
 const activate=()=>{document.querySelectorAll(".ia-view").forEach(x=>x.classList.toggle("active",x===view));document.querySelectorAll(".ia-nav-item").forEach(x=>x.classList.toggle("active",x===item));group.classList.add("open");toggle.setAttribute("aria-expanded","true");document.getElementById("iaSidebar")?.classList.remove("open");document.getElementById("iaScrim")?.classList.remove("show");};
 item.addEventListener("click",()=>{activate();load();});
 $("iaFinanceRefresh")?.addEventListener("click",load);
 $("iaFinanceSearch")?.addEventListener("input",renderAccounts);
 const menuSearch=$("iaSidebarSearch");
 menuSearch?.addEventListener("input",()=>{const q=(menuSearch.value||"").trim().toLowerCase();item.hidden=!!q&&!("finance payments fees accounts".includes(q));group.hidden=!!q&&item.hidden;});
 const originalRefresh=api.refresh;
 if(typeof originalRefresh==="function"&&!api.__financeRefreshWrapped){api.refresh=async()=>{await originalRefresh();if(view.classList.contains("active"))await load();};api.__financeRefreshWrapped=true;}
}
function accountAmounts(x){
 const assessed=Number(x.total_fees_due)>0?Number(x.total_fees_due):Number(x.total_due)||0;
 const paid=Number(x.total_paid)||0;
 const stored=Number(x.balance??x.outstanding);
 const balance=Number.isFinite(stored)&&stored>0?stored:Math.max(assessed-paid,0);
 const status=balance<=0?"Paid":paid>0?"Partially paid":"Outstanding";
 return {assessed,paid,balance,status};
}
function renderAccounts(){
 const q=($("iaFinanceSearch")?.value||"").trim().toLowerCase();
 const list=accounts.filter(x=>[x.student_name,x.student_email,x.display_id,x.program,x.intake,x.current_block].some(v=>String(v||"").toLowerCase().includes(q)));
 const body=$("iaFinanceRows");body.replaceChildren();
 if(!list.length){if(studentProfiles.length){body.innerHTML=studentProfiles.map(x=>'<tr><td>'+escape(x.full_name||"Student")+'</td><td>'+escape(x.admission_number||x.student_id||"—")+'</td><td>'+escape(x.program||"—")+'</td><td>'+escape(x.intake_year||"—")+'</td><td>'+escape(x.current_block||"—")+'</td><td>Not configured</td><td>—</td><td>—</td><td>Account not created</td></tr>').join("");}else body.innerHTML='<tr><td colspan="9" class="ia-empty">No student fee accounts or enrolled student profiles were found for this institution.</td></tr>';return;}
 list.forEach(x=>{const a=accountAmounts(x);const tr=document.createElement("tr");const vals=[x.student_name,x.display_id||"—",x.program,x.intake||x.intake_year,x.current_period||x.current_block,money(a.assessed),money(a.paid),money(a.balance),a.status];vals.forEach(v=>{const td=document.createElement("td");td.textContent=v??"—";tr.append(td);});body.append(tr);});
}
function renderPayments(){
 const body=$("iaFinancePaymentRows");body.replaceChildren();
 if(!payments.length){body.innerHTML='<tr><td colspan="7" class="ia-empty">No payment records are available for these student accounts.</td></tr>';return;}
 payments.forEach(x=>{const tr=document.createElement("tr");[x.payment_date||x.created_at,x.student_name,money(x.amount),x.payment_method,x.receipt_number||x.reference_number,x.period,x.status].forEach(v=>{const td=document.createElement("td");td.textContent=v??"—";tr.append(td);});body.append(tr);});
}
async function load(){
 const notice=$("iaNotice");
 try{
  $("iaFinanceRows").innerHTML='<tr><td colspan="9" class="ia-empty">Loading finance records…</td></tr>';
  // Read every account in bounded pages so institution-wide totals are not silently
  // truncated at the previous 2,000-row cap.
  accounts=[];
  const roster=await api.db.from("consolidated_user_profiles_table").select("id,user_id,student_uuid,student_id,admission_number,full_name,email,program,intake_year,current_block").eq("institution_id",api.institutionId).ilike("role","student").order("full_name");
  if(roster.error)throw roster.error;
  studentProfiles=roster.data||[];
  const pageSize=1000;
  for(let from=0; ; from+=pageSize){
   const a=await api.db.from("finance_student_accounts")
    .select("id,student_id,student_name,student_email,program,intake_year,intake,current_block,current_period,total_due,total_fees_due,total_paid,balance,outstanding,payment_status,account_status,display_id")
    .eq("institution_id",api.institutionId).order("student_name").range(from,from+pageSize-1);
   if(a.error)throw a.error;
   const page=a.data||[];accounts.push(...page);
   if(page.length<pageSize)break;
  }
  const ids=[...new Set(accounts.map(x=>x.student_id).filter(Boolean))];
  payments=[];
  if(ids.length){
   const p=await api.db.from("finance_payments")
    .select("id,student_id,student_name,amount,payment_method,reference_number,receipt_number,payment_date,period,status,created_at")
    .eq("institution_id",api.institutionId)
    .in("student_id",ids)
    .order("payment_date",{ascending:false}).limit(100);
   if(p.error)throw p.error;
   const byId=new Map(accounts.map(x=>[String(x.student_id),x]));
   payments=(p.data||[]).map(x=>({...x,student_name:x.student_name||byId.get(String(x.student_id))?.student_name||"Student"}));
  }
  const totals=accounts.reduce((out,x)=>{const a=accountAmounts(x);out.due+=a.assessed;out.paid+=a.paid;out.balance+=a.balance;return out;},{due:0,paid:0,balance:0});
  $("iaFinanceStudents").textContent=accounts.length.toLocaleString();
  $("iaFinanceDue").textContent=money(totals.due);
  $("iaFinancePaid").textContent=money(totals.paid);
  $("iaFinanceBalance").textContent=money(totals.balance);
  $("iaFinanceUnlinked").textContent=Math.max(studentProfiles.length-accounts.length,0).toLocaleString();
  const panel=$("iaFinanceRows")?.closest(".ia-panel");let warning=$("iaFinanceSetupNotice");
  if(!warning&&panel){warning=document.createElement("div");warning.id="iaFinanceSetupNotice";warning.style.cssText="margin:0 20px 16px;padding:13px 16px;border-radius:10px;background:#fff6df;color:#815500;font-size:13px;";panel.insertBefore(warning,panel.querySelector(".ia-table-scroll"));}
  if(warning){const missing=Math.max(studentProfiles.length-accounts.length,0);warning.hidden=missing===0;warning.textContent=missing+" enrolled student(s) do not yet have finance accounts. Configure and publish fee structures, then initialize accounts before recording balances or payments.";}
  renderAccounts();renderPayments();
  if(notice){notice.hidden=true;}
 }catch(e){console.error("[Institution Finance]",e);if(notice){notice.hidden=false;notice.textContent="Finance records could not be loaded: "+(e.message||"Unknown error");notice.style.background="#fff0ef";notice.style.color="#a12b2b";}}
}
function wait(){api=window.CampusInstitutionAdmin;if(!api?.db||!api?.institutionId){setTimeout(wait,200);return;}if(!api.modules?.has?.("finance"))return;build();}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",wait,{once:true});else wait();
})();