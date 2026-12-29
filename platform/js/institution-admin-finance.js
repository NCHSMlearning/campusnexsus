(() => {
"use strict";
// Student account manager: audited adjustments and manual payment entries.
const $ = id => document.getElementById(id);
const money = value => new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES",maximumFractionDigits:2}).format(Number(value)||0);
const escape = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let api, accounts=[], payments=[], studentProfiles=[], reminderEligible=[], reminderSelectedIds=new Set();
function build(){
 const nav=document.getElementById("iaNav");
 if(!nav)return;
 let item=nav.querySelector('[data-view="finance"]');
 let group=item?.closest(".ia-nav-group")||nav.querySelector(".ia-finance-nav-group");
 let toggle=group?.querySelector(".ia-nav-group-toggle");
 let items=group?.querySelector(".ia-nav-group-items");
 let feeItem=group?.querySelector('[data-view="fee-governance"]');
 if(!group){
  group=document.createElement("div");group.className="ia-nav-group ia-finance-nav-group";
  toggle=document.createElement("button");toggle.type="button";toggle.className="ia-nav-label ia-nav-group-toggle";toggle.setAttribute("aria-expanded","false");toggle.innerHTML='<span>FINANCE & ACCOUNTS</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
  items=document.createElement("div");items.className="ia-nav-group-items";group.append(toggle,items);
  const adminGroup=[...nav.querySelectorAll(".ia-nav-group")].find(g=>g.querySelector('[data-view="settings"]'));
  if(adminGroup)nav.insertBefore(group,adminGroup);else nav.append(group);
 }
 if(!items){items=document.createElement("div");items.className="ia-nav-group-items";group.append(items);}
 if(!item){item=document.createElement("button");item.type="button";item.className="ia-nav-item";item.dataset.view="finance";item.dataset.module="finance";item.innerHTML='<i class="fa-solid fa-wallet"></i><span>Finance & payments</span>';items.append(item);}
 if(!feeItem){feeItem=document.createElement("button");feeItem.type="button";feeItem.className="ia-nav-item";feeItem.dataset.view="fee-governance";feeItem.dataset.module="finance";feeItem.innerHTML='<i class="fa-solid fa-file-invoice-dollar"></i><span>Fee structures</span>';items.append(feeItem);}
 document.getElementById("iaSidebarSearch")?.dispatchEvent(new Event("input",{bubbles:true}));
 if(toggle&&!toggle.dataset.financeBound){toggle.dataset.financeBound="true";toggle.addEventListener("click",()=>{const open=!group.classList.contains("open");group.classList.toggle("open",open);toggle.setAttribute("aria-expanded",String(open));});}
 if(document.getElementById("view-finance"))return;
 const view=document.createElement("section");view.className="ia-view";view.id="view-finance";
 view.innerHTML='<div class="ia-page-heading"><div><span class="ia-eyebrow">INSTITUTION OPERATIONS</span><h1>Finance & payments</h1><p>Student fee accounts and recorded payments for this institution.</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="ia-secondary-btn" id="iaFinanceOpenWorkspace" type="button"><i class="fa-solid fa-arrow-up-right-from-square"></i> Full Finance & Accounts</button><button class="ia-primary-btn" id="iaFinanceReminders"><i class="fa-solid fa-envelope"></i> Send fee reminders</button><button class="ia-secondary-btn" id="iaFinanceRefresh"><i class="fa-solid fa-rotate"></i> Refresh</button></div></div><div class="ia-stat-grid ia-report-grid"><article class="ia-stat-card"><small>Student accounts</small><strong id="iaFinanceStudents">—</strong></article><article class="ia-stat-card"><small>Total fees due</small><strong id="iaFinanceDue">—</strong></article><article class="ia-stat-card"><small>Total received</small><strong id="iaFinancePaid">—</strong></article><article class="ia-stat-card"><small>Outstanding balance</small><strong id="iaFinanceBalance">—</strong></article><article class="ia-stat-card"><small>Students without accounts</small><strong id="iaFinanceUnlinked">—</strong></article></div><div class="ia-panel" style="margin-bottom:18px;padding:18px"><div class="ia-panel-head"><div><h2>Academic finance clearance</h2><p>Set the minimum verified fee-payment percentage required for unit registration and academic cards. This setting applies only to this institution.</p></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label for="iaFinanceClearanceThreshold" style="font-weight:700;font-size:13px">Minimum paid</label><select id="iaFinanceClearanceThreshold" class="ia-module-search" style="min-width:120px"><option value="20">20%</option><option value="30">30%</option><option value="40">40%</option><option value="45">45%</option><option value="50">50%</option><option value="55">55%</option><option value="70">70%</option></select><button type="button" class="ia-primary-btn" id="iaFinanceClearanceSave">Save setting</button></div></div><p id="iaFinanceClearanceNotice" role="status" style="margin:8px 0 0;color:#64748b;font-size:12px">Loading institution clearance setting…</p><hr style="margin:16px 0;border:0;border-top:1px solid #e2e8f0"><div class="ia-panel-head"><div><h2>Exam card payment requirement</h2><p>Choose a separate threshold for issuing examination cards, or turn the restriction off for this institution.</p></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label for="iaExamCardFinanceRequired" style="font-weight:700;font-size:13px">Require payment</label><select id="iaExamCardFinanceRequired" class="ia-module-search" style="min-width:130px"><option value="true">Yes</option><option value="false">No — allow exam card</option></select><label for="iaExamCardFinanceThreshold" style="font-weight:700;font-size:13px">Minimum paid</label><select id="iaExamCardFinanceThreshold" class="ia-module-search" style="min-width:120px"><option value="0">0%</option><option value="5">5%</option><option value="10">10%</option><option value="15">15%</option><option value="20">20%</option><option value="25">25%</option><option value="30">30%</option><option value="35">35%</option><option value="40">40%</option><option value="45">45%</option><option value="50">50%</option><option value="55">55%</option><option value="60">60%</option><option value="65">65%</option><option value="70">70%</option><option value="75">75%</option><option value="80">80%</option><option value="85">85%</option><option value="90">90%</option><option value="95">95%</option><option value="100">100%</option></select><button type="button" class="ia-primary-btn" id="iaExamCardFinanceSave">Save exam card setting</button></div></div><p id="iaExamCardFinanceNotice" role="status" style="margin:8px 0 0;color:#64748b;font-size:12px">Loading exam card setting…</p></div><div class="ia-panel ia-table-panel"><div class="ia-panel-head"><div><h2>Student fee accounts</h2><p>Account list is filtered by the verified institution assignment. Students without finance accounts are shown separately and are not assigned invented balances.</p></div><input id="iaFinanceSearch" class="ia-module-search" type="search" placeholder="Search student, admission no. or programme"></div><div class="ia-table-scroll"><table><thead><tr><th>Student</th><th>Admission / display ID</th><th>Programme</th><th>Intake</th><th>Period</th><th>Fees due</th><th>Paid</th><th>Balance</th><th>Status</th><th>Manage</th></tr></thead><tbody id="iaFinanceRows"><tr><td colspan="10" class="ia-empty">Loading finance records…</td></tr></tbody></table></div></div><dialog id="iaFinanceAccountDialog" class="ia-finance-account-dialog"><form id="iaFinanceAccountForm"><header class="ia-fam-head"><div><span class="ia-eyebrow">STUDENT FINANCIAL RECORD</span><h2 id="iaFamStudentName">Manage student account</h2><p id="iaFamStudentMeta">Review charges, payments and account adjustments.</p></div><button type="button" id="iaFamClose" aria-label="Close">×</button></header><div id="iaFamNotice" class="ia-fam-notice" hidden></div><div class="ia-fam-summary"><article><small>Total fees charged</small><strong id="iaFamDue">KES 0</strong></article><article><small>Total paid</small><strong id="iaFamPaid">KES 0</strong></article><article><small>Outstanding</small><strong id="iaFamBalance">KES 0</strong></article></div><section class="ia-fam-section"><h3>Record account entry</h3><div class="ia-fam-grid"><label>Entry type<select id="iaFamType" required><option value="charge">Additional charge</option><option value="discount">Discount / credit</option><option value="scholarship">Scholarship</option><option value="bursary">Bursary</option><option value="waiver">Fee waiver</option><option value="correction">Balance correction / credit</option><option value="payment">Record payment</option></select></label><label>Amount (KES)<input id="iaFamAmount" type="number" min="0.01" step="0.01" required placeholder="Enter amount"></label><label>Academic period<select id="iaFamPeriod"><option>General</option><option>Block 1</option><option>Block 2</option><option>Block 3</option><option>Block 4</option><option>Semester 1</option><option>Semester 2</option><option>Term 1</option><option>Term 2</option><option>Term 3</option></select></label><label id="iaFamMethodWrap" hidden>Payment method<select id="iaFamMethod"><option value="">Select method</option><option>M-Pesa</option><option>Bank</option><option>Cash</option><option>Card</option><option>Scholarship sponsor</option><option>Other</option></select></label><label>Reference / receipt number<input id="iaFamReference" type="text" maxlength="100" placeholder="Optional reference"></label><label>Reason for entry<select id="iaFamReasonCategory" required><option value="">Select a reason</option></select></label><label class="ia-fam-reason" id="iaFamReasonDetailsWrap" hidden>Additional explanation<textarea id="iaFamReasonDetails" rows="2" maxlength="450" placeholder="Add details (required when Other is selected)"></textarea></label></div><p class="ia-fam-hint">Payments are recorded as completed payment transactions. Charges and credits are stored separately as adjustments. Existing payment records are never overwritten.</p><footer><button type="button" id="iaFamCancel">Close</button><button type="submit" class="ia-primary-btn" id="iaFamSave">Save account entry</button></footer></section><section class="ia-fam-section"><h3>Adjustment history</h3><div class="ia-table-scroll"><table><thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Reason</th><th>Recorded by</th></tr></thead><tbody id="iaFamHistory"><tr><td colspan="5">Loading history…</td></tr></tbody></table></div></section><section class="ia-fam-section"><h3>Payment history</h3><div class="ia-table-scroll"><table><thead><tr><th>Date</th><th>Method</th><th>Reference</th><th>Amount</th><th>Status</th></tr></thead><tbody id="iaFamPayments"><tr><td colspan="5">Loading payments…</td></tr></tbody></table></div></section></form></dialog><div class="ia-panel ia-table-panel" style="margin-top:18px"><div class="ia-panel-head"><div><h2>Recent payments</h2><p>Payments linked to this institution&#39;s student accounts.</p></div></div><div class="ia-table-scroll"><table><thead><tr><th>Payment date</th><th>Student</th><th>Amount</th><th>Method</th><th>Reference</th><th>Period</th><th>Status</th></tr></thead><tbody id="iaFinancePaymentRows"><tr><td colspan="7" class="ia-empty">Loading payments…</td></tr></tbody></table></div></div>';

 view.insertAdjacentHTML("beforeend",'<dialog id="iaFeeReminderDialog" class="ia-finance-account-dialog ia-fee-reminder-dialog"><form method="dialog" id="iaFeeReminderForm"><header class="ia-fam-head"><div><span class="ia-eyebrow">STUDENT FINANCE COMMUNICATION</span><h2>Send fee reminders</h2><p id="iaFeeReminderSummary">Review students with outstanding balances before sending.</p></div><button type="button" id="iaFeeReminderClose" aria-label="Close">×</button></header><div id="iaFeeReminderNotice" class="ia-fam-notice" role="status" hidden></div><div class="ia-fee-reminder-filters" style="display:grid;grid-template-columns:minmax(220px,2fr) repeat(3,minmax(145px,1fr));gap:10px;margin:16px 0"><label style="display:grid;gap:5px;font-size:12px;font-weight:700;color:#52677b">Search students<input id="iaFeeReminderSearch" type="search" placeholder="Name, admission no., email or programme" style="width:100%;min-width:0;padding:11px 12px;border:1px solid #d5e0e9;border-radius:9px;background:#fff;color:#17324d"></label><label style="display:grid;gap:5px;font-size:12px;font-weight:700;color:#52677b">Intake year<select id="iaFeeReminderIntake" style="width:100%;padding:11px 12px;border:1px solid #d5e0e9;border-radius:9px;background:#fff;color:#17324d"><option value="">All intake years</option></select></label><label style="display:grid;gap:5px;font-size:12px;font-weight:700;color:#52677b">Fees paid<select id="iaFeeReminderPaidBand" style="width:100%;padding:11px 12px;border:1px solid #d5e0e9;border-radius:9px;background:#fff;color:#17324d"><option value="">Any payment progress</option><option value="0">0% paid</option><option value="1-24">1–24% paid</option><option value="25-49">25–49% paid</option><option value="50-74">50–74% paid</option><option value="75-99">75–99% paid</option><option value="100">100% paid</option></select></label><label style="display:grid;gap:5px;font-size:12px;font-weight:700;color:#52677b">Balance remaining<select id="iaFeeReminderBalanceBand" style="width:100%;padding:11px 12px;border:1px solid #d5e0e9;border-radius:9px;background:#fff;color:#17324d"><option value="">Any balance percentage</option><option value="1-24">1–24% remaining</option><option value="25-49">25–49% remaining</option><option value="50-74">50–74% remaining</option><option value="75-99">75–99% remaining</option><option value="100">100% remaining</option></select></label></div><div class="ia-fee-reminder-toolbar"><label><input type="checkbox" id="iaFeeReminderSelectAll" checked> Select all filtered students</label><span id="iaFeeReminderCount">0 selected</span></div><div class="ia-table-scroll ia-fee-reminder-list"><table><thead><tr><th>Select</th><th>Student</th><th>Programme</th><th>Outstanding</th><th>Email</th></tr></thead><tbody id="iaFeeReminderRows"><tr><td colspan="5">Preparing reminder list…</td></tr></tbody></table></div><p class="ia-fam-hint">Only students with a verified outstanding balance and a valid email address are eligible. Messages are sent by email using this institution’s identity. Students without an email address are skipped.</p><footer><button type="button" id="iaFeeReminderCancel">Cancel</button><button type="button" class="ia-primary-btn" id="iaFeeReminderSend">Send selected reminders</button></footer></form></dialog>');
 const main=document.querySelector("#iaApp main.ia-content")||document.querySelector("#iaApp main");
 if(!main)throw new Error("Institution admin content container was not found.");
 const footer=main.querySelector(".ia-footer");
 if(footer)main.insertBefore(view,footer);else main.append(view);
 const activate=()=>{document.querySelectorAll(".ia-view").forEach(x=>{const active=x===view;x.classList.toggle("active",active);x.hidden=!active;});document.querySelectorAll(".ia-nav-item").forEach(x=>x.classList.toggle("active",x===item));group.classList.add("open");group.dataset.userOpened="true";group.dataset.userCollapsed="false";toggle?.setAttribute("aria-expanded","true");try{history.replaceState(null,"",location.pathname+location.search+"#finance");}catch(_){}document.getElementById("iaSidebar")?.classList.remove("open");document.getElementById("iaScrim")?.classList.remove("show");};
 item.addEventListener("click",()=>{activate();load();});
 feeItem.addEventListener("click",()=>{document.querySelectorAll(".ia-view").forEach(x=>{const active=x.id==="view-fee-governance";x.classList.toggle("active",active);x.hidden=!active;});document.querySelectorAll(".ia-nav-item").forEach(x=>x.classList.toggle("active",x===feeItem));});
 $("iaFinanceRefresh")?.addEventListener("click",load);
 $("iaFinanceReminders")?.addEventListener("click",openFeeReminderDialog);
 document.addEventListener("click",async e=>{const trigger=e.target.closest("[data-open-fee-reminders]");if(!trigger)return;e.preventDefault();activate();await load();openFeeReminderDialog();});

 $("iaFeeReminderClose")?.addEventListener("click",()=>$("iaFeeReminderDialog").close());
 $("iaFeeReminderCancel")?.addEventListener("click",()=>$("iaFeeReminderDialog").close());
 $("iaFeeReminderSelectAll")?.addEventListener("change",e=>{filteredReminderRows().forEach(x=>{const id=String(x.account.student_id);if(e.target.checked)reminderSelectedIds.add(id);else reminderSelectedIds.delete(id);});renderFeeReminderRows();});
 ["iaFeeReminderSearch","iaFeeReminderIntake","iaFeeReminderPaidBand","iaFeeReminderBalanceBand"].forEach(id=>$(id)?.addEventListener(id==="iaFeeReminderSearch"?"input":"change",renderFeeReminderRows));
 $("iaFeeReminderRows")?.addEventListener("change",e=>{if(e.target.matches("[data-reminder-select]")){const id=e.target.dataset.studentId;if(e.target.checked)reminderSelectedIds.add(id);else reminderSelectedIds.delete(id);updateReminderSelection();}});
 $("iaFeeReminderSend")?.addEventListener("click",sendSelectedFeeReminders);

 $("iaFinanceOpenWorkspace")?.addEventListener("click",()=>window.open("/platform/finance/","_blank","noopener"));
 $("iaFinanceClearanceSave")?.addEventListener("click",saveClearanceSetting);
 $("iaExamCardFinanceSave")?.addEventListener("click",saveExamCardSetting);
 $("iaExamCardFinanceRequired")?.addEventListener("change",()=>{$("iaExamCardFinanceThreshold").disabled=$("iaExamCardFinanceRequired").value==="false";});
 loadClearanceSetting();
 $("iaFinanceSearch")?.addEventListener("input",renderAccounts);
 const menuSearch=$("iaSidebarSearch");
 menuSearch?.addEventListener("input",()=>{const q=(menuSearch.value||"").trim().toLowerCase();item.hidden=!!q&&!("finance payments accounts".includes(q));feeItem.hidden=!!q&&!("fee structure fees schedule governance finance".includes(q));group.hidden=!!q&&item.hidden&&feeItem.hidden;});
 const originalRefresh=api.refresh;
 if(typeof originalRefresh==="function"&&!api.__financeRefreshWrapped){api.refresh=async()=>{await originalRefresh();if(view.classList.contains("active"))await load();};api.__financeRefreshWrapped=true;}
}
async function loadClearanceSetting(){
 const unit=$("iaFinanceClearanceThreshold"),required=$("iaExamCardFinanceRequired"),exam=$("iaExamCardFinanceThreshold"),unitNotice=$("iaFinanceClearanceNotice"),examNotice=$("iaExamCardFinanceNotice");
 if(!api?.institutionId||!api?.db){unitNotice.textContent="Institution context is not ready. Refresh the page.";examNotice.textContent="Institution context is not ready. Refresh the page.";return;}
 try{
  const {data,error}=await api.db.from("institution_finance_clearance_settings").select("minimum_payment_percentage,exam_card_payment_required,exam_card_minimum_payment_percentage").eq("institution_id",api.institutionId).maybeSingle();
  if(error)throw error;
  const unitValue=Number(data?.minimum_payment_percentage??20);
  const examRequired=data?.exam_card_payment_required!==false;
  const examValue=Number(data?.exam_card_minimum_payment_percentage??100);
  unit.value=String(unitValue);
  required.value=String(examRequired);
  exam.value=String(examValue);
  required.disabled=false;
  exam.disabled=!examRequired;
  unitNotice.textContent="Unit registration minimum: "+unitValue+"% verified payment.";
  examNotice.textContent=examRequired
   ?"Exam card requires "+examValue+"% verified payment."
   :"Exam card payment restriction is disabled for this institution.";
 }catch(e){console.error("[Finance clearance settings]",e);unitNotice.textContent="Could not load finance clearance settings: "+(e.message||"Unknown error");examNotice.textContent="Could not load exam card setting: "+(e.message||"Check your connection and institution permissions.");}
}
async function saveClearanceSetting(){const button=$("iaFinanceClearanceSave");if(!$("iaFinanceClearanceThreshold").value){$("iaFinanceClearanceNotice").textContent="Choose a percentage before saving.";return;}button.disabled=true;button.textContent="Saving…";try{const payload={institution_id:api.institutionId,minimum_payment_percentage:Number($("iaFinanceClearanceThreshold").value),updated_at:new Date().toISOString(),updated_by:api.user?.id||null};const {error}=await api.db.from("institution_finance_clearance_settings").upsert(payload,{onConflict:"institution_id"});if(error)throw error;$("iaFinanceClearanceNotice").textContent="Saved. Unit registration and lecture card now require "+payload.minimum_payment_percentage+"% verified payment.";}catch(e){$("iaFinanceClearanceNotice").textContent="Save failed: "+(e.message||"Unknown error");}finally{button.disabled=false;button.textContent="Save setting";}}
async function saveExamCardSetting(){const button=$("iaExamCardFinanceSave"),requiredSelect=$("iaExamCardFinanceRequired"),threshold=$("iaExamCardFinanceThreshold"),notice=$("iaExamCardFinanceNotice");button.disabled=true;button.textContent="Saving…";try{if(!api?.institutionId||!api?.db)throw new Error("Institution session is not ready.");const required=requiredSelect.value==="true";const percentage=Number(threshold.value);if(![0,5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100].includes(percentage))throw new Error("Select a valid exam card payment percentage.");const payload={institution_id:api.institutionId,exam_card_payment_required:required,exam_card_minimum_payment_percentage:percentage,updated_at:new Date().toISOString(),updated_by:api.user?.id||null};const {error}=await api.db.from("institution_finance_clearance_settings").upsert(payload,{onConflict:"institution_id"});if(error)throw error;requiredSelect.disabled=false;threshold.disabled=!required;notice.textContent=required?"Saved. Students need at least "+percentage+"% verified payment for the exam card.":"Saved. Exam card payment restriction is disabled."; }catch(e){notice.textContent="Save failed: "+(e.message||"Unknown error");}finally{button.disabled=false;button.textContent="Save exam card setting";}}
function accountAmounts(x){
 const assessed=Number(x.total_fees_due)>0?Number(x.total_fees_due):Number(x.total_due)||0;
 const paid=Number(x.total_paid)||0;
 const stored=Number(x.balance??x.outstanding);
 const hasStoredBalance=(x.balance!==null&&x.balance!==undefined)||(x.outstanding!==null&&x.outstanding!==undefined);
 const balance=hasStoredBalance&&Number.isFinite(stored)?Math.max(stored,0):Math.max(assessed-paid,0);
 const status=balance<=0?"Paid":paid>0?"Partially paid":"Outstanding";
 return {assessed,paid,balance,status};
}
function renderAccounts(){
 const q=($("iaFinanceSearch")?.value||"").trim().toLowerCase();
 const list=accounts.filter(x=>[x.student_name,x.student_email,x.display_id,x.program,x.intake,x.current_block].some(v=>String(v||"").toLowerCase().includes(q)));
 const body=$("iaFinanceRows");body.replaceChildren();
 if(!list.length){if(studentProfiles.length){body.innerHTML=studentProfiles.map(x=>'<tr><td>'+escape(x.full_name||"Student")+'</td><td>'+escape(x.admission_number||x.student_id||"—")+'</td><td>'+escape(x.program||"—")+'</td><td>'+escape(x.intake_year||"—")+'</td><td>'+escape(x.current_block||"—")+'</td><td>Not configured</td><td>—</td><td>—</td><td>Account not created</td></tr>').join("");}else body.innerHTML='<tr><td colspan="10" class="ia-empty">No student fee accounts or enrolled student profiles were found for this institution.</td></tr>';return;}
 list.forEach(x=>{const a=accountAmounts(x);const tr=document.createElement("tr");const vals=[x.student_name,x.display_id||"—",x.program,x.intake||x.intake_year,x.current_period||x.current_block,money(a.assessed),money(a.paid),money(a.balance),a.status];vals.forEach(v=>{const td=document.createElement("td");td.textContent=v??"—";tr.append(td);});const action=document.createElement("td");const button=document.createElement("button");button.type="button";button.className="ia-primary-btn";button.textContent="Manage account";button.dataset.manageAccount=x.id;action.append(button);tr.append(action);body.append(tr);});
 const linked=new Set(accounts.map(x=>String(x.student_id)));
 const missing=studentProfiles.filter(p=>!linked.has(String(p.user_id||p.id)) && !linked.has(String(p.id)));
 missing.forEach(p=>{const tr=document.createElement("tr");const vals=[p.full_name||"Student",p.admission_number||p.student_id||"—",p.program||"—",p.intake_year||"—",p.current_block||"—","Not configured","—","—","Awaiting matching published fee schedule"];vals.forEach(v=>{const td=document.createElement("td");td.textContent=v??"—";tr.append(td);});const td=document.createElement("td");td.textContent="No account yet";tr.append(td);body.append(tr);});

}
function renderPayments(){
 const body=$("iaFinancePaymentRows");body.replaceChildren();
 if(!payments.length){body.innerHTML='<tr><td colspan="7" class="ia-empty">No payment records are available for these student accounts.</td></tr>';return;}
 payments.forEach(x=>{const tr=document.createElement("tr");[x.payment_date||x.created_at,x.student_name,money(x.amount),x.payment_method,x.receipt_number||x.reference_number,x.period,x.status].forEach(v=>{const td=document.createElement("td");td.textContent=v??"—";tr.append(td);});body.append(tr);});
}
async function load(){
 const notice=$("iaNotice");
 try{
  $("iaFinanceRows").innerHTML='<tr><td colspan="10" class="ia-empty">Loading finance records…</td></tr>';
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

let activeAccount=null;
function financeDialogNotice(message,bad=false){const n=$("iaFamNotice");n.hidden=!message;n.textContent=message||"";n.dataset.error=String(!!bad);}
function renderAccountSummary(x){const a=accountAmounts(x);$("iaFamDue").textContent=money(a.assessed);$("iaFamPaid").textContent=money(a.paid);$("iaFamBalance").textContent=money(a.balance);}
async function openAccountManager(id){
 const account=accounts.find(x=>x.id===id);if(!account)return;
 activeAccount=account;financeDialogNotice("");
 $("iaFamStudentName").textContent=account.student_name||"Student account";
 $("iaFamStudentMeta").textContent=[account.display_id,account.program,account.intake||account.intake_year].filter(Boolean).join(" · ");
 renderAccountSummary(account);
 $("iaFamType").value="charge";$("iaFamAmount").value="";$("iaFamReasonDetails").value="";$("iaFamReasonDetailsWrap").hidden=true;$("iaFamReference").value="";$("iaFamMethod").value="";$("iaFamPeriod").value=account.current_period||account.current_block||"General";syncReasonOptions();
 $("iaFamMethodWrap").hidden=true;
 $("iaFinanceAccountDialog").showModal();
 $("iaFamHistory").innerHTML='<tr><td colspan="5">Loading adjustment history…</td></tr>';
 $("iaFamPayments").innerHTML='<tr><td colspan="5">Loading payment history…</td></tr>';
 const [adjustments,paymentRows]=await Promise.all([
  api.db.from("finance_account_adjustments").select("id,adjustment_type,amount,reason,created_by_name,created_at,period").eq("institution_id",api.institutionId).eq("account_id",account.id).order("created_at",{ascending:false}),
  api.db.from("finance_payments").select("id,payment_date,payment_method,reference_number,receipt_number,amount,status,notes").eq("institution_id",api.institutionId).eq("student_id",account.student_id).order("payment_date",{ascending:false}).limit(100)
 ]);
 if(adjustments.error)$("iaFamHistory").innerHTML='<tr><td colspan="5">History unavailable: '+escape(adjustments.error.message)+'</td></tr>';
 else $("iaFamHistory").innerHTML=(adjustments.data||[]).map(x=>'<tr><td>'+escape(x.created_at?new Date(x.created_at).toLocaleDateString("en-KE"):"—")+'</td><td>'+escape(x.adjustment_type)+'</td><td>'+money(x.amount)+'</td><td>'+escape(x.reason)+'</td><td>'+escape(x.created_by_name||"—")+'</td></tr>').join("")||'<tr><td colspan="5">No adjustments recorded.</td></tr>';
 if(paymentRows.error)$("iaFamPayments").innerHTML='<tr><td colspan="5">Payment history unavailable: '+escape(paymentRows.error.message)+'</td></tr>';
 else $("iaFamPayments").innerHTML=(paymentRows.data||[]).map(x=>'<tr><td>'+escape(x.payment_date||"—")+'</td><td>'+escape(x.payment_method||"—")+'</td><td>'+escape(x.receipt_number||x.reference_number||"—")+'</td><td>'+money(x.amount)+'</td><td>'+escape(x.status||"—")+'</td></tr>').join("")||'<tr><td colspan="5">No payments recorded.</td></tr>';
}
async function saveAccountEntry(event){
 event.preventDefault();if(!activeAccount)return;
 const button=$("iaFamSave");button.disabled=true;button.textContent="Saving…";financeDialogNotice("");
 try{
  const type=$("iaFamType").value,amount=Number($("iaFamAmount").value),category=$("iaFamReasonCategory"),details=$("iaFamReasonDetails").value.trim(),selectedReason=category.options[category.selectedIndex];
  if(!Number.isFinite(amount)||amount<=0)throw new Error("Enter an amount greater than zero.");
  if(!category.value||!selectedReason)throw new Error("Select a reason for this account entry.");
  if(category.value==="other"&&details.length<5)throw new Error("Please explain the reason in at least five characters.");
  const reason=selectedReason.text+(details?": "+details:"");
  if(reason.length>500)throw new Error("The reason and explanation must be 500 characters or fewer.");
  const method=$("iaFamMethod").value;
  if(type==="payment"&&!method)throw new Error("Select the payment method.");
  const {data,error}=await api.db.rpc("finance_apply_student_account_entry",{p_account_id:activeAccount.id,p_entry_type:type,p_amount:amount,p_reason:reason,p_period:$("iaFamPeriod").value||"General",p_payment_method:type==="payment"?method:null,p_reference_number:$("iaFamReference").value.trim()||null,p_payment_date:new Date().toISOString().slice(0,10)});
  if(error)throw error;
  const result=Array.isArray(data)?data[0]:data;
  if(!result?.success)throw new Error("The account entry was not confirmed by the finance service.");
  Object.assign(activeAccount,{total_fees_due:Number(result.total_fees_due),total_due:Number(result.total_fees_due),total_paid:Number(result.total_paid),balance:Number(result.balance),outstanding:Number(result.balance),payment_status:result.payment_status});
  accounts=accounts.map(x=>x.id===activeAccount.id?activeAccount:x);
  renderAccountSummary(activeAccount);renderAccounts();
  $("iaFamAmount").value="";$("iaFamReasonDetails").value="";syncReasonOptions();$("iaFamReference").value="";
  financeDialogNotice("Account updated successfully. The student's dashboard will read the updated account balance and payment totals.");
  await load();
  activeAccount=accounts.find(x=>x.id===activeAccount.id)||activeAccount;renderAccountSummary(activeAccount);
  await openAccountManager(activeAccount.id);
  financeDialogNotice("Account entry saved. Student balance and payment progress have been recalculated.");
 }catch(e){console.error("[Finance account manager]",e);financeDialogNotice(e.message||"Unable to save account entry.",true);}
 finally{button.disabled=false;button.textContent="Save account entry";}
}
function syncReasonOptions(){
 const type=$("iaFamType")?.value||"charge",select=$("iaFamReasonCategory");
 if(!select)return;
 const options=type==="payment"
  ? [["new_payment","New payment received"],["late_payment","Late payment captured"],["allocation_correction","Payment allocation correction"],["receipt_correction","Receipt / reference correction"],["other","Other"]]
  : type==="charge"
  ? [["approved_fee","Additional approved fee"],["fee_structure_correction","Fee structure correction"],["administrative_charge","Approved administrative charge"],["other","Other"]]
  : [["scholarship_award","Scholarship award"],["bursary_award","Bursary award"],["approved_waiver","Approved fee waiver"],["balance_correction","Balance correction"],["other","Other"]];
 const current=select.value;
 select.innerHTML='<option value="">Select a reason</option>'+options.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join("");
 if(options.some(([value])=>value===current))select.value=current;
 const other=select.value==="other";
 $("iaFamReasonDetailsWrap").hidden=!other;
 $("iaFamReasonDetails").required=other;
}
function bindAccountManager(){
 $("iaFinanceRows")?.addEventListener("click",e=>{const b=e.target.closest("[data-manage-account]");if(b)openAccountManager(b.dataset.manageAccount);});
 $("iaFamType")?.addEventListener("change",()=>{$("iaFamMethodWrap").hidden=$("iaFamType").value!=="payment";$("iaFamReasonCategory").value="";$("iaFamReasonDetails").value="";syncReasonOptions();});
  $("iaFamReasonCategory")?.addEventListener("change",()=>{const other=$("iaFamReasonCategory").value==="other";$("iaFamReasonDetailsWrap").hidden=!other;$("iaFamReasonDetails").required=other;});
 $("iaFinanceAccountForm")?.addEventListener("submit",saveAccountEntry);
 $("iaFamClose")?.addEventListener("click",()=>$("iaFinanceAccountDialog").close());
 $("iaFamCancel")?.addEventListener("click",()=>$("iaFinanceAccountDialog").close());
 const back=document.createElement("button");back.type="button";back.id="iaFamBackToAccounts";back.textContent="Back to Student Accounts";back.addEventListener("click",()=>{$("iaFinanceAccountDialog").close();$("iaFinanceRows")?.scrollIntoView({behavior:"smooth",block:"start"});});$("iaFinanceAccountForm")?.querySelector("footer")?.prepend(back);
 const style=document.createElement("style");style.textContent='.ia-finance-account-dialog{width:min(1050px,96vw);max-height:92vh;border:0;border-radius:16px;padding:22px;box-shadow:0 20px 70px #10243c55}.ia-finance-account-dialog::backdrop{background:#07182a99}.ia-finance-account-dialog form{max-height:86vh;overflow:auto}.ia-fam-head,.ia-finance-account-dialog footer{display:flex;justify-content:space-between;align-items:center;gap:12px}.ia-fam-head h2{margin:4px 0}.ia-fam-head p{margin:0;color:#64748b}.ia-fam-head>button{font-size:24px;border:0;background:#f1f5f9;border-radius:8px;width:38px;height:38px}.ia-fam-summary{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:18px 0}.ia-fam-summary article{padding:14px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc}.ia-fam-summary small{display:block;color:#64748b;margin-bottom:7px}.ia-fam-summary strong{font-size:19px}.ia-fam-section{margin-top:18px;padding:16px;border:1px solid #e2e8f0;border-radius:12px}.ia-fam-section h3{margin:0 0 14px}.ia-fam-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.ia-fam-grid label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600}.ia-fam-grid input,.ia-fam-grid select,.ia-fam-grid textarea{width:100%;box-sizing:border-box;padding:10px;border:1px solid #d5deea;border-radius:8px;font:inherit}.ia-fam-reason{grid-column:1/-1}.ia-fam-hint{font-size:12px;color:#64748b}.ia-fam-notice{padding:11px 14px;margin:12px 0;border-radius:8px;background:#eaf8f2;color:#17664d}.ia-fam-notice[data-error=true]{background:#fff0ef;color:#a12b2b}.ia-fam-section table{width:100%;border-collapse:collapse}.ia-fam-section th,.ia-fam-section td{padding:9px;border-bottom:1px solid #e8edf2;text-align:left;font-size:12px}.ia-finance-account-dialog footer{justify-content:flex-end;margin-top:14px}@media(max-width:650px){.ia-fam-summary,.ia-fam-grid{grid-template-columns:1fr}.ia-fam-reason{grid-column:auto}}';document.head.append(style);
}

function reminderEmailFor(account){
 const candidates=[account.student_email,account.email,studentProfiles.find(p=>[p.user_id,p.id,p.student_uuid,p.student_id].filter(Boolean).some(id=>String(id)===String(account.student_id)))?.email];
 return candidates.map(x=>String(x||"").trim()).find(x=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x))||"";
}
function reminderIntake(account){
 const raw=String(account.intake_year||account.intake||"").trim();
 const year=raw.match(/(?:19|20)\d{2}/)?.[0];
 return year||"Not specified";
}
function reminderPercentages(account){
 const a=accountAmounts(account),paid=a.assessed>0?Math.min(100,Math.max(0,a.paid/a.assessed*100)):0;
 const remaining=a.assessed>0?Math.min(100,Math.max(0,a.balance/a.assessed*100)):0;
 return {paid,remaining};
}
function inReminderBand(value,band){
 if(!band)return true;
 if(band==="100")return value>=99.999;
 if(band==="0")return value<0.001;
 const [min,max]=band.split("-").map(Number);
 return value>=min&&value<=max;
}
function filteredReminderRows(){
 const q=($("iaFeeReminderSearch")?.value||"").trim().toLowerCase();
 const intake=$("iaFeeReminderIntake")?.value||"",paidBand=$("iaFeeReminderPaidBand")?.value||"",balanceBand=$("iaFeeReminderBalanceBand")?.value||"";
 return reminderEligible.filter(({account,percent})=>{
  const searchFields=[account.student_name,account.student_email,account.display_id,account.admission_number,account.program,account.intake,account.intake_year].map(x=>String(x||"").toLowerCase());
  return (!q||searchFields.some(x=>x.includes(q)))&&(!intake||reminderIntake(account)===intake)&&inReminderBand(percent.paid,paidBand)&&inReminderBand(percent.remaining,balanceBand);
 });
}
function renderFeeReminderRows(){
 const body=$("iaFeeReminderRows"),visible=filteredReminderRows();body.replaceChildren();
 if(!visible.length){body.innerHTML='<tr><td colspan="5" class="ia-empty">No eligible students match the selected filters.</td></tr>';}
 else visible.forEach(({account,amount,email,percent})=>{
  const tr=document.createElement("tr"),checkCell=document.createElement("td"),check=document.createElement("input");
  check.type="checkbox";check.checked=reminderSelectedIds.has(String(account.student_id));check.dataset.reminderSelect="true";check.dataset.studentId=String(account.student_id);checkCell.append(check);
  const student=document.createElement("td");student.textContent=account.student_name||"Student";
  const programme=document.createElement("td");programme.textContent=account.program||"—";
  const balance=document.createElement("td");balance.textContent=money(amount.balance)+" ("+Math.round(percent.remaining)+"% remaining)";
  const address=document.createElement("td");address.textContent=email;
  tr.append(checkCell,student,programme,balance,address);body.append(tr);
 });
 $("iaFeeReminderSelectAll").checked=visible.length>0&&visible.every(x=>reminderSelectedIds.has(String(x.account.student_id)));
 updateReminderSelection();
}
function openFeeReminderDialog(){
 reminderEligible=accounts.map(account=>({account,amount:accountAmounts(account),email:reminderEmailFor(account),percent:reminderPercentages(account)})).filter(x=>x.amount.balance>0&&x.email);
 const skipped=accounts.filter(account=>accountAmounts(account).balance>0&&!reminderEmailFor(account)).length;
 reminderSelectedIds=new Set();
 const intakeSelect=$("iaFeeReminderIntake"),years=[...new Set(reminderEligible.map(x=>reminderIntake(x.account)))].sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
 intakeSelect.innerHTML='<option value="">All intake years</option>'+years.map(y=>'<option value="'+escape(y)+'">'+escape(y)+'</option>').join("");
 $("iaFeeReminderSearch").value="";$("iaFeeReminderPaidBand").value="";$("iaFeeReminderBalanceBand").value="";
 $("iaFeeReminderSummary").textContent=reminderEligible.length+" eligible students · "+skipped+" owing accounts skipped because no valid email address was found.";
 $("iaFeeReminderSend").disabled=!reminderEligible.length;
 $("iaFeeReminderNotice").hidden=true;
 renderFeeReminderRows();$("iaFeeReminderDialog").showModal();
}
function updateReminderSelection(){
 const selected=reminderSelectedIds.size,total=reminderEligible.length,visible=filteredReminderRows();
 const visibleSelected=visible.filter(x=>reminderSelectedIds.has(String(x.account.student_id))).length;
 $("iaFeeReminderCount").textContent=selected+" of "+total+" eligible selected · "+visible.length+" shown";
 $("iaFeeReminderSelectAll").checked=visible.length>0&&visibleSelected===visible.length;
 $("iaFeeReminderSelectAll").indeterminate=visibleSelected>0&&visibleSelected<visible.length;
 $("iaFeeReminderSend").disabled=selected===0;
 $("iaFeeReminderSend").textContent="Send "+selected+" reminders";
}
function reminderInstitution(){
 const i=window.CURRENT_INSTITUTION||api?.institution||{};
 const validColor=(value,fallback)=>typeof value==="string"&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)?value:fallback;
 const palette=Array.isArray(i.brand_colors)?i.brand_colors:[];
 const logo=typeof i.logo_url==="string"&&/^https:\/\//i.test(i.logo_url)?i.logo_url:"";
 return {
  name:i.name||i.institution_name||document.documentElement.dataset.institutionName||"Your institution",
  logo,code:i.school_code||i.short_code||"",
  primary:validColor(i.primary_color||palette[0],"#123b5d"),
  secondary:validColor(i.secondary_color||palette[1],"#0f766e"),
  gold:validColor(palette[2]||i.accent_color,"#d5a52b"),
  email:i.contact_email||i.admin_email||"",
  phone:i.contact_phone||"",
  website:i.website_url||""
 };
}
function feeReminderHtml(account,amount){
 const brand=reminderInstitution();
 const logo=brand.logo?'<img src="'+escape(brand.logo)+'" alt="'+escape(brand.name)+' logo" style="display:block;max-height:68px;max-width:190px;object-fit:contain;margin:0 0 14px;background:#fff;padding:7px;border-radius:8px">':"";
 const name=escape(account.student_name||"Student"),school=escape(brand.name),balance=escape(money(amount.balance)),programme=escape(account.program||"");
 const contact=[brand.email,brand.phone].filter(Boolean).map(escape).join(" · ");
 const website=brand.website&&/^https:\/\//i.test(brand.website)?'<a href="'+escape(brand.website)+'" style="color:'+brand.secondary+'">'+escape(brand.website)+'</a>':"";
 const code=brand.code?'<span style="display:inline-block;margin-top:5px">Institution code: '+escape(brand.code)+'</span>':"";
 return '<div style="margin:0;background:#f3f6f9;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#20354a"><div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #dce5ed;border-radius:12px;overflow:hidden"><div style="height:6px;background:'+brand.gold+'"></div><div style="padding:25px 28px 20px;border-bottom:1px solid #e7edf2">'+logo+'<div style="font-size:19px;line-height:1.35;font-weight:700;color:'+brand.primary+'">'+school+'</div><div style="font-size:12px;color:#65788b;margin-top:5px">OFFICIAL STUDENT FINANCE COMMUNICATION</div></div><div style="padding:28px"><p style="margin:0 0 18px">Dear '+name+',</p><p style="line-height:1.65;margin:0 0 18px">This is a courteous reminder from the Finance Office that your student fee account has an outstanding balance.</p><div style="padding:18px 20px;background:#f5f8fb;border:1px solid #e1e9f0;border-left:4px solid '+brand.secondary+';border-radius:8px;margin:20px 0"><div style="font-size:12px;color:#65788b;margin-bottom:7px">OUTSTANDING BALANCE</div><strong style="font-size:27px;color:'+brand.primary+'">'+balance+'</strong>'+(programme?'<div style="font-size:13px;color:#52677b;margin-top:9px">Programme: '+programme+'</div>':"")+'</div><p style="line-height:1.65;margin:0 0 18px">If you have recently made a payment that is not yet reflected, kindly allow time for reconciliation or contact the Finance Office with your payment reference. Please contact us if you need clarification or assistance with your account.</p><p style="margin:0;line-height:1.6">Regards,<br><strong style="color:'+brand.primary+'">'+school+' Finance Office</strong></p></div><div style="padding:17px 28px;background:#f8fafc;border-top:1px solid #e7edf2;font-size:11px;line-height:1.6;color:#65788b">'+(contact?escape(contact)+"<br>":"")+(website?website+"<br>":"")+code+'<div style="margin-top:8px">This is an official communication from '+school+'. If you have already cleared your fees, please disregard this reminder after confirming your account statement.</div></div><div style="height:4px;background:'+brand.secondary+'"></div></div></div>';
}
async function sendSelectedFeeReminders(){
 const checks=[...reminderSelectedIds].map(id=>accounts.find(x=>String(x.student_id)===id)).filter(Boolean);
 if(!checks.length)return;
 const button=$("iaFeeReminderSend"),notice=$("iaFeeReminderNotice");
 if(!confirm("Send fee reminder emails to "+checks.length+" selected students?"))return;
 button.disabled=true;notice.hidden=false;notice.dataset.error="false";notice.textContent="Sending reminders…";
 const selected=checks;
 let sent=0,failed=0;const errors=[];
 for(const account of selected){
  const email=reminderEmailFor(account),amount=accountAmounts(account);
  try{
   const {data,error}=await api.db.functions.invoke("send-email",{body:{to:email,subject:"Student fee account reminder — "+reminderInstitution().name,html:feeReminderHtml(account,amount)}});
   if(error)throw error;if(!data?.success)throw new Error(data?.error||"Email was not accepted by the provider.");sent++;
  }catch(error){failed++;errors.push((account.student_name||email)+": "+(error.message||"Delivery failed"));}
  notice.textContent="Sending… "+sent+" sent, "+failed+" failed.";
 }
 const result="Reminder run complete: "+sent+" sent successfully, "+failed+" failed.";
 notice.textContent=result+(errors.length?" "+errors.slice(0,3).join(" · "):"");notice.dataset.error=String(failed>0);
 notice.style.background=failed?"#fff0ef":"#eaf8f2";notice.style.color=failed?"#a12b2b":"#16634a";
 button.textContent="Send reminders";button.disabled=false;
}
function wait(){api=window.CampusInstitutionAdmin;if(!api?.db||!api?.institutionId){setTimeout(wait,200);return;}if(!api.modules?.has?.("finance"))return;build();bindAccountManager();const live=api.db.channel("ia-finance-clearance-"+api.institutionId).on("postgres_changes",{event:"*",schema:"public",table:"institution_finance_clearance_settings",filter:"institution_id=eq."+api.institutionId},()=>loadClearanceSetting());live.subscribe();window.addEventListener("beforeunload",()=>api.db.removeChannel(live),{once:true});}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",wait,{once:true});else wait();
})();