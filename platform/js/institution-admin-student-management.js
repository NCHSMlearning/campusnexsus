/* Campus Nexus — Institution-scoped Student Management
 * Connects the legacy Student Management workspace to tenant-owned records.
 * Every data operation is constrained by the authenticated institution ID.
 */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const state = { admissions:[], changes:[], readmissions:[], reports:[], history:[], activeTab:"admissions", admissionCategory:"all", loading:false };
  const api = () => window.CampusInstitutionAdmin;
  const db = () => api()?.db;
  const tenant = () => api()?.institutionId;
  let sessionReadyPromise = null;
  function waitForInstitutionSession(timeoutMs=20000) {
    if (db() && tenant()) return Promise.resolve();
    if (sessionReadyPromise) return sessionReadyPromise;
    sessionReadyPromise = new Promise((resolve,reject) => {
      const started = Date.now();
      const check = () => {
        if (db() && tenant()) { sessionReadyPromise=null; resolve(); return; }
        if (Date.now()-started >= timeoutMs) { sessionReadyPromise=null; reject(new Error("Institution session is still initializing. Please refresh the dashboard.")); return; }
        setTimeout(check,150);
      };
      check();
    });
    return sessionReadyPromise;
  }
  function toast(message, type) {
    let box=$("smToast");
    if(!box){
      box=document.createElement("div");box.id="smToast";
      box.style.cssText="position:fixed;right:20px;bottom:20px;z-index:2147483000;max-width:min(440px,calc(100vw - 40px));padding:14px 18px;border-radius:12px;color:#fff;font:600 14px/1.45 inherit;box-shadow:0 12px 32px rgba(15,23,42,.28);cursor:pointer";
      box.addEventListener("click",()=>{box.hidden=true;});
      document.body.append(box);
    }
    box.setAttribute("role",type==="error"?"alert":"status");
    box.style.background=type==="error"?"#b91c1c":type==="warning"?"#92400e":"#166534";
    box.textContent=message;box.hidden=false;
    clearTimeout(toast.timer);
    toast.timer=setTimeout(()=>{box.hidden=true;},type==="success"?8000:20000);
  }
  const notify = (message, type="success") => {
    if (typeof window.showNotification === "function") window.showNotification(message, type);
    else if (typeof window.showFeedback === "function") window.showFeedback(message, type);
    else toast(message, type);
  };
  const failRow = (id, message, cols=8) => { const el=$(id); if(el) el.innerHTML='<tr><td colspan="'+cols+'" style="padding:34px;text-align:center;color:#b91c1c">'+esc(message)+' <button onclick="load'+(id==="smSessionReportsBody"?"SessionReportsAdmin":"Admissions")+'()">Retry</button></td></tr>'; };
  async function rows(table, order="created_at") {
    if (!db() || !tenant()) throw new Error("Institution session is not ready. Refresh the dashboard and try again.");
    let q=db().from(table).select("*").eq("institution_id",tenant());
    if(order) q=q.order(order,{ascending:false});
    const result=await q;
    if(result.error) throw result.error;
    return result.data||[];
  }
  function date(value) { return value ? new Date(value).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"}) : "—"; }
  function statusPill(value) {
    const s=String(value||"pending").toLowerCase();
    const colors={pending:["#fef3c7","#92400e"],submitted:["#dbeafe","#1d4ed8"],received:["#dbeafe","#1d4ed8"],reviewing:["#ede9fe","#6d28d9"],approved:["#dcfce7","#166534"],rejected:["#fee2e2","#991b1b"],active:["#dcfce7","#166534"]};
    const c=colors[s]||["#e2e8f0","#475569"];
    const label=s==="pending"?"Submitted":s.charAt(0).toUpperCase()+s.slice(1);
    return '<span style="display:inline-block;padding:4px 9px;border-radius:20px;background:'+c[0]+';color:'+c[1]+';font-size:11px;font-weight:700">'+esc(label)+'</span>';
  }
  function selected(type) {
    const suffix=type==="admissions"?"Admissions":type==="change-program"?"Change":type==="readmission"?"Readmission":"SessionReports";
    const body=type==="admissions"?"smAdmissionsBody":type==="change-program"?"smChangeProgramBody":type==="readmission"?"smReadmissionBody":"smSessionReportsBody";
    return [...($(body)?.querySelectorAll('input[type="checkbox"]:checked')||[])].map(x=>x.dataset.id).filter(Boolean);
  }
  function updateCounts() {
    const pending=state.reports.filter(r=>(r.approval_status||"pending")==="pending").length;
    const vals={
      smTotalRequests:state.admissions.length+state.changes.length+state.readmissions.length+state.reports.length,
      smChangeProgramCount:state.changes.filter(x=>["pending","submitted","reviewing"].includes(String(x.status||"").toLowerCase())).length,
      smReadmissionCount:state.readmissions.filter(x=>["pending","submitted","reviewing"].includes(String(x.status||"").toLowerCase())).length,
      smSessionReportsCount:pending,
      smRejectedCount:[...state.admissions,...state.changes,...state.readmissions,...state.reports].filter(x=>String(x.status||x.approval_status||"").toLowerCase()==="rejected").length,
      smSessionReportsTotal:state.reports.length, smSessionReportsPending:pending,
      smSessionReportsApproved:state.reports.filter(x=>x.approval_status==="approved").length,
      smSessionReportsRejected:state.reports.filter(x=>x.approval_status==="rejected").length
    };
    Object.entries(vals).forEach(([id,v])=>{if($(id))$(id).textContent=String(v);});
    if($("smSessionReportsBadge"))$("smSessionReportsBadge").textContent=String(pending);
    if($("smAdmissionsBadge"))$("smAdmissionsBadge").textContent=String(state.admissions.length);
    const admissionCounts={
      new:state.admissions.filter(r=>admissionKind(r.student_type)==="new").length,
      continuing:state.admissions.filter(r=>admissionKind(r.student_type)==="continuing").length,
      all:state.admissions.length,
      approved:state.admissions.filter(r=>r.status==="approved").length,
      rejected:state.admissions.filter(r=>r.status==="rejected").length
    };
    Object.entries(admissionCounts).forEach(([key,value])=>{const el=$("smAdmissionCount"+key.charAt(0).toUpperCase()+key.slice(1));if(el)el.textContent=String(value);});
    if($("smChangePendingBadge"))$("smChangePendingBadge").textContent=String(vals.smChangeProgramCount);
    if($("smReadmissionBadge"))$("smReadmissionBadge").textContent=String(vals.smReadmissionCount);
  }
  function admissionKind(value) {
    const s=String(value||"").toLowerCase().replace(/[\\s-]+/g,"_");
    if(/continu|return|transfer/.test(s))return "continuing";
    if(/new|fresh|first/.test(s))return "new";
    return "unknown";
  }
  function renderAdmissions() {
    const body=$("smAdmissionsBody"); if(!body)return;
    const q=($("smAdmissionsSearch")?.value||"").trim().toLowerCase();
    const rawStatus=$("smAdmissionsStatusFilter")?.value||"all";
    const status=rawStatus==="submitted"?"pending":rawStatus;
    const program=$("smAdmissionsProgramFilter")?.value||"all";
    const category=state.admissionCategory||"all";
    const list=state.admissions.filter(r=>{
      const kind=admissionKind(r.student_type);
      return (category==="all"||(category==="new"&&kind==="new")||(category==="continuing"&&kind==="continuing")||(category==="approved"&&r.status==="approved")||(category==="rejected"&&r.status==="rejected"))&&
        (!q||[r.applicant_name,r.application_number,r.email,r.phone,r.programme].some(v=>String(v||"").toLowerCase().includes(q)))&&
        (status==="all"||String(r.status).toLowerCase()===status)&&
        (program==="all"||r.programme===program);
    });
    body.innerHTML=list.length?list.map(r=>{
      const docs=r.documents.map(([label,value])=>label+": "+String(value||"pending")).join(" · ");
      const complete=r.documents.every(([,value])=>["uploaded","verified"].includes(String(value||"").toLowerCase()));
      const canReview=["pending","submitted","received","reviewing"].includes(r.status);
      const actions=canReview
        ?'<button type="button" data-admission-action="reviewing" data-id="'+esc(r.id)+'">Review</button> <button type="button" data-admission-action="approved" data-id="'+esc(r.id)+'">Approve</button> <button type="button" data-admission-action="rejected" data-id="'+esc(r.id)+'">Reject</button>'
        :'—';
      return '<tr><td><input class="sm-checkbox admissions-checkbox" type="checkbox" data-id="'+esc(r.id)+'"></td>'+
        '<td><strong>'+esc(r.applicant_name)+'</strong><small style="display:block;color:#64748b">'+esc(r.application_number)+'</small><small style="display:block;color:#64748b">'+esc(r.email||"")+'</small></td>'+
        '<td>'+esc(r.programme||"—")+'</td><td>'+esc(r.student_type)+'</td><td>'+date(r.created_at)+'</td>'+
        '<td><span style="font-size:12px;color:'+(complete?'#166534':'#92400e')+'">'+esc(docs)+'</span></td>'+
        '<td>'+statusPill(r.status)+'</td><td style="white-space:nowrap">'+actions+'</td></tr>';
    }).join(""):'<tr><td colspan="8" style="padding:45px;text-align:center;color:#64748b">'+(state.admissions.length?"No applications match this admissions tab and filters.":"No student applications have been submitted to this institution yet.")+'</td></tr>';
    document.querySelectorAll("[data-admission-category]").forEach(button=>{
      const active=button.dataset.admissionCategory===category;
      button.classList.toggle("active",active);
      button.setAttribute("aria-pressed",active?"true":"false");
      button.style.background=active?"#0A3D62":"#f1f5f9";
      button.style.color=active?"#fff":"#334155";
    });
    const countEl=$("smAdmissionsSelectedCount");if(countEl)countEl.textContent="0";
    const master=$("smSelectAllAdmissions");if(master){master.checked=false;master.indeterminate=false;}
    updateCounts();
  }
  window.showAdmissionsCategory=category=>{
    if(!["new","continuing","all","approved","rejected"].includes(category))return;
    state.admissionCategory=category;
    renderAdmissions();
  };
  async function loadAdmissions() {
    const body=$("smAdmissionsBody"); if(!body)return;
    body.innerHTML='<tr><td colspan="8" style="padding:36px;text-align:center">Loading this institution\'s applications…</td></tr>';
    try {
      if(!db()||!tenant())throw new Error("Institution session is not ready.");
      // Admissions are separate application records. Never count existing student
      // profiles as applications: those profiles are already enrolled students.
      const result=await db().from("institution_admissions")
        .select("id,institution_id,applicant_name,email,phone,programme,intake,application_number,status,notes,created_by,created_at,updated_at")
        .eq("institution_id",tenant())
        .order("created_at",{ascending:false}).limit(2000);
      if(result.error)throw result.error;
      state.admissions=(result.data||[]).map(r=>({
        ...r,
        applicant_name:r.applicant_name||"Unnamed applicant",
        programme:r.programme||"",
        student_type:"new",
        documents:[["Supporting documents",r.notes?"Notes recorded":"Not recorded"]]
      }));
      renderAdmissions();

    } catch(e) {
      console.error("[Institution Student Management] Admissions:",e);
      body.innerHTML='<tr><td colspan="8" style="padding:35px;text-align:center;color:#b91c1c">Could not load institution admissions: '+esc(e.message)+'</td></tr>';
    }
  }
  async function loadRequests(kind) {
    const isChange=kind==="change_program", bodyId=isChange?"smChangeProgramBody":"smReadmissionBody", body=$(bodyId);
    if(!body)return;
    body.innerHTML='<tr><td colspan="7" style="padding:30px;text-align:center">Loading institution requests…</td></tr>';
    try {
      const all=await rows("student_requests");
      const list=all.filter(r=>String(r.request_type||"").toLowerCase().replace(/-/g,"_")===(isChange?"change_program":"readmission"));
      if(isChange)state.changes=list;else state.readmissions=list;
      body.innerHTML=list.length?list.map(r=>{
        const pending=["pending","submitted","processing","reviewing"].includes(String(r.status||"pending").toLowerCase());
        const actions=pending
          ?'<button type="button" data-request-action="approved" data-kind="'+(isChange?"change_program":"readmission")+'" data-id="'+esc(r.id)+'" style="background:#059669;color:#fff;border:0;border-radius:6px;padding:7px 10px;font-weight:600;cursor:pointer;margin:2px"><i class="fas fa-check"></i> Approve</button><button type="button" data-request-action="rejected" data-kind="'+(isChange?"change_program":"readmission")+'" data-id="'+esc(r.id)+'" style="background:#dc2626;color:#fff;border:0;border-radius:6px;padding:7px 10px;font-weight:600;cursor:pointer;margin:2px"><i class="fas fa-times"></i> Reject</button>'
          :'—';
        return '<tr><td><input class="sm-checkbox '+(isChange?"change-checkbox":"readmission-checkbox")+'" type="checkbox" data-id="'+esc(r.id)+'"></td><td><strong>'+esc(r.student_name||r.full_name||r.student_id)+'</strong><small style="display:block;color:#64748b">'+esc(r.student_id||"")+'</small></td><td>'+esc(r.current_program||r.previous_program||r.program||"—")+'</td><td>'+esc(r.requested_program||r.request_type||"—")+'</td><td>'+date(r.created_at)+'</td><td>'+statusPill(r.status)+'</td><td style="white-space:nowrap">'+actions+'</td></tr>';
      }).join(""):'<tr><td colspan="7" style="padding:40px;text-align:center;color:#64748b">No '+(isChange?"change-of-program":"readmission")+' requests for this institution.</td></tr>';
      updateCounts();
    } catch(e) { console.error("[Institution Student Management] Requests:",e); body.innerHTML='<tr><td colspan="7" style="padding:35px;text-align:center;color:#b91c1c">Could not load requests: '+esc(e.message)+'</td></tr>'; }
  }

  async function loadSessionReportsAdmin() {
    const body=$("smSessionReportsBody"); if(!body)return;
    body.innerHTML='<tr><td colspan="8" style="padding:36px;text-align:center">Loading session reports for this institution…</td></tr>';
    try {
      const [reportRows,chargeRows]=await Promise.all([rows("session_reports","submitted_at"),rows("session_report_fee_charges","created_at")]);
      const chargeByReport=new Map(chargeRows.map(c=>[String(c.report_id),c]));
      state.reports=reportRows.map(report=>({...report,_approvalCharge:chargeByReport.get(String(report.id))||null}));
      const q=($("smSessionReportSearch")?.value||"").toLowerCase();
      const status=$("smSessionReportStatusFilter")?.value||"all";
      const type=$("smSessionReportTypeFilter")?.value||"all";
      const list=state.reports.filter(r=>(!q||[r.student_name,r.student_id,r.program,r.session].some(v=>String(v||"").toLowerCase().includes(q)))&&(status==="all"||String(r.approval_status||"pending").toLowerCase()===status)&&(type==="all"||String(r.program_type||"").toLowerCase()===type.toLowerCase()));
      body.innerHTML=list.length?list.map(r=>'<tr><td><input class="session-reports-checkbox" type="checkbox" data-id="'+esc(r.id)+'"></td><td><strong>'+esc(r.student_name||"Unknown student")+'</strong><small style="display:block;color:#64748b">'+esc(r.student_id||"")+'</small></td><td>'+esc(r.program||"—")+'</td><td><strong>'+esc(r.session||"—")+'</strong><small style="display:block;color:#64748b">Previous: '+esc((r.previous_year_of_study?'Year '+r.previous_year_of_study:'—')+(r.previous_session?' · '+r.previous_session:''))+' → Reporting: '+esc(r.target_year_of_study?'Year '+r.target_year_of_study:'Not supplied')+'</small></td><td>'+esc(r.status||"Continuing")+'</td><td>'+date(r.submitted_at)+'</td><td>'+statusPill(r.approval_status||"pending")+'</td><td style="white-space:nowrap">'+(String(r.approval_status||"pending").toLowerCase()==="pending"?'<button type="button" class="sm-report-action" style="background:#0d6efd;color:#fff;border:0;border-radius:6px;padding:7px 10px;font-weight:600;cursor:pointer;margin:2px" data-session-report-action="approved" data-id="'+esc(r.id)+'"><i class="fas fa-check"></i> Approve</button> <button type="button" class="sm-report-action" style="background:#dc3545;color:#fff;border:0;border-radius:6px;padding:7px 10px;font-weight:600;cursor:pointer;margin:2px" data-session-report-action="rejected" data-id="'+esc(r.id)+'"><i class="fas fa-times"></i> Reject</button>':'')+'<button type="button" style="background:#475569;color:#fff;border:0;border-radius:6px;padding:7px 10px;font-weight:600;cursor:pointer;margin:2px" data-session-report-edit="'+esc(r.id)+'"><i class="fas fa-edit"></i> Edit</button> <button type="button" style="background:#991b1b;color:#fff;border:0;border-radius:6px;padding:7px 10px;font-weight:600;cursor:pointer;margin:2px" data-session-report-delete="'+esc(r.id)+'"><i class="fas fa-trash"></i> Delete</button>'+(String(r.approval_status||"").toLowerCase()==="approved"?(r._approvalCharge?.prior_profile_snapshot&&!r._approvalCharge?.reversed_at?'<button type="button" class="sm-report-action" style="background:#b45309;color:#fff;border:0;border-radius:6px;padding:7px 10px;font-weight:700;cursor:pointer;margin:2px" data-session-report-reverse="'+esc(r.id)+'"><i class="fas fa-rotate-left"></i> Reverse Approval</button>':'<button type="button" disabled title="This approval predates reversal snapshots and requires a manual audited correction." style="background:#94a3b8;color:#fff;border:0;border-radius:6px;padding:7px 10px;font-weight:700;margin:2px;cursor:not-allowed">Manual reversal required</button>'):'')+'</td></tr>').join(""):'<tr><td colspan="8" style="padding:45px;text-align:center;color:#64748b">No session reports found for this institution.</td></tr>';
      updateCounts();
    } catch(e) { console.error("[Institution Student Management] Session reports:",e); body.innerHTML='<tr><td colspan="8" style="padding:35px;text-align:center;color:#b91c1c">Could not load session reports: '+esc(e.message)+'</td></tr>'; }
  }
  async function sendSessionReportDecisionEmail(report, profile, decision) {
    const client=db();
    if(!client?.functions?.invoke)return {sent:false,reason:"Campus Nexus notification service is unavailable."};
    const result=await client.functions.invoke("session-report-notification",{
      body:{report_id:report.id,event:decision==="approved"?"approved":"pending"}
    });
    if(result.error)return {sent:false,reason:result.error.message||"Notification service request failed."};
    if(!result.data?.success)return {sent:false,reason:result.data?.error||"Email provider did not accept the notification."};
    return {sent:true,recipient:result.data.recipient||profile?.email||null};
  }

  async function decideReport(id, decision, confirmUser=true) {
    if(!["approved","rejected"].includes(decision)) throw new Error("Invalid session-report decision.");
    if(confirmUser&&!window.confirm((decision==="approved"?"Approve":"Reject")+" this student's session report?"))return false;
    const client=db(), institutionId=tenant();
    if(!client||!institutionId)throw new Error("Institution session is not ready.");
    const reportResult=await client.from("session_reports").select("*").eq("id",id).eq("institution_id",institutionId).maybeSingle();
    if(reportResult.error)throw reportResult.error;
    const report=reportResult.data;
    if(!report)throw new Error("Session report not found in this institution.");
    if(String(report.approval_status||"pending").toLowerCase()!=="pending")throw new Error("This report has already been reviewed.");
    let decisionData=null;
    if(decision==="approved") {
      // The database RPC locks the report and performs academic progression,
      // published-fee posting, balance carry-forward and approval atomically.
      const result=await client.rpc("approve_student_session_report",{p_report_id:id});
      if(result.error)throw result.error;
      decisionData=result.data;
      if(!decisionData?.success)throw new Error(decisionData?.error||"The report approval was not confirmed.");
    } else {
      const result=await client.from("session_reports").update({
        approval_status:"rejected",approved_at:new Date().toISOString(),
        approved_by:api()?.user?.id||"institution_admin",updated_at:new Date().toISOString()
      }).eq("id",id).eq("institution_id",institutionId).eq("approval_status","pending").select("id");
      if(result.error)throw result.error;
      if(!result.data?.length)throw new Error("The report was already reviewed or could not be rejected.");
    }
    const financeText=decision==="approved"&&decisionData?.fee_added!=null
      ?" Fee posted: KES "+Number(decisionData.fee_added).toLocaleString("en-KE")+". New balance: KES "+Number(decisionData.balance||0).toLocaleString("en-KE")+"."
      :"";
    notify("Session report "+decision+"."+financeText,"success");
    // The decision is already saved, so the email is sent without keeping the administrator waiting.
    sendSessionReportDecisionEmail(report,null,decision)
      .catch(error=>({sent:false,reason:error.message}))
      .then(email=>notify("Session report "+decision+"."+financeText+(email.sent?" Student notified.":" Email not sent: "+email.reason),email.sent?"success":"warning"));
    if(confirmUser)await loadSessionReportsAdmin();
    return true;
  }
  async function editSessionReport(id) {
    const report=state.reports.find(r=>String(r.id)===String(id));
    if(!report)throw new Error("Session report is no longer loaded. Refresh and try again.");
    if(["approved","reversed"].includes(String(report.approval_status||"").toLowerCase()))throw new Error("Approved or reversed session reports are locked to protect academic and finance history.");
    const nextSession=window.prompt("Edit academic session / semester:",report.session||"");
    if(nextSession===null)return;
    const session=nextSession.trim();
    if(!session)throw new Error("Academic session cannot be empty.");
    if(session===String(report.session||"").trim())return;
    if(!window.confirm("Save this session change? If already approved, the student's academic-period field will also be updated."))return;
    const client=db(),institutionId=tenant();
    const update=await client.from("session_reports").update({session,updated_at:new Date().toISOString()})
      .eq("id",id).eq("institution_id",institutionId).select("id");
    if(update.error)throw update.error;
    if(!update.data?.length)throw new Error("Session report could not be updated.");
    if(String(report.approval_status||"").toLowerCase()==="approved"&&report.student_id) {
      const profileResult=await client.from("consolidated_user_profiles_table").select("user_id")
        .eq("institution_id",institutionId).eq("student_id",report.student_id).maybeSingle();
      if(profileResult.error)throw profileResult.error;
      if(!profileResult.data)throw new Error("Report updated, but the student's profile was not found. Please correct the academic period in the student profile.");
      let patch;
      if(/semester/i.test(session))patch={current_semester:session,semester:session};
      else if(/term/i.test(session))patch={current_term:session,term:session};
      else if(/block|introductory|fqe/i.test(session))patch={current_block:session,block:session};
      else throw new Error("Report updated, but the academic period label is not recognized.");
      const profileUpdate=await client.from("consolidated_user_profiles_table").update({...patch,updated_at:new Date().toISOString()})
        .eq("user_id",profileResult.data.user_id).eq("institution_id",institutionId).select("user_id");
      if(profileUpdate.error)throw profileUpdate.error;
      if(!profileUpdate.data?.length)throw new Error("Report updated, but student academic period could not be synchronized.");
    }
    await loadSessionReportsAdmin();
    notify("Session report updated successfully.","success");
  }
  async function deleteSessionReport(id) {
    const report=state.reports.find(r=>String(r.id)===String(id));
    if(!report)throw new Error("Session report is no longer loaded. Refresh and try again.");
    const approved=["approved","reversed"].includes(String(report.approval_status||"").toLowerCase());
    if(approved)throw new Error("Approved or reversed session reports cannot be deleted because they are part of the academic and finance audit history.");
    const message="Delete this session report permanently?";
    if(!window.confirm(message))return;
    const result=await db().from("session_reports").delete().eq("id",id).eq("institution_id",tenant()).select("id");
    if(result.error)throw result.error;
    if(!result.data?.length)throw new Error("Report could not be deleted. Check the institution's delete permissions.");
    await loadSessionReportsAdmin();
    notify("Session report deleted.","success");
  }
  async function reverseSessionReportApproval(id) {
    const report=state.reports.find(r=>String(r.id)===String(id));
    if(!report)throw new Error("Session report is no longer loaded. Refresh and try again.");
    if(String(report.approval_status||"").toLowerCase()!=="approved")throw new Error("Only an approved session report can be reversed.");
    if(!report._approvalCharge?.prior_profile_snapshot)throw new Error("This approval predates the reversal snapshots. It requires a manual audited correction.");
    const reason=window.prompt("Why are you reversing this approval? Enter at least 8 characters.");
    if(reason===null)return;
    if(reason.trim().length<8)throw new Error("Enter a reversal reason of at least 8 characters.");
    if(!window.confirm("FINAL CONFIRMATION: Restore this student's previous academic and finance details? Any payments or later academic registrations will block reversal. Original payment and receipt history will be preserved."))return;
    const result=await db().rpc("reverse_student_session_report",{p_report_id:id,p_reason:reason.trim()});
    if(result.error)throw result.error;
    if(!result.data?.success)throw new Error(result.data?.error||"The approval could not be reversed.");
    await loadSessionReportsAdmin();
    notify("Approval reversed. Previous academic and finance details restored; payment and receipt history preserved.","success");
  }
  $("smSessionReportsBody")?.addEventListener("click",event=>{
    const reverseButton=event.target.closest("[data-session-report-reverse]");
    if(reverseButton){const id=reverseButton.dataset.sessionReportReverse;reverseButton.disabled=true;reverseButton.textContent="Reversing…";reverseSessionReportApproval(id).catch(e=>notify(e.message,"error")).finally(()=>{reverseButton.disabled=false;});return;}
    const editButton=event.target.closest("[data-session-report-edit]");
    if(editButton){const id=editButton.dataset.sessionReportEdit;editButton.disabled=true;editSessionReport(id).catch(e=>notify(e.message,"error")).finally(()=>{editButton.disabled=false;});return;}
    const deleteButton=event.target.closest("[data-session-report-delete]");
    if(deleteButton){const id=deleteButton.dataset.sessionReportDelete;deleteButton.disabled=true;deleteSessionReport(id).catch(e=>notify(e.message,"error")).finally(()=>{deleteButton.disabled=false;});return;}
    const button=event.target.closest("[data-session-report-action]");
    if(!button)return;
    const id=button.dataset.id, decision=button.dataset.sessionReportAction;
    if(!id||!["approved","rejected"].includes(decision))return;
    const label=button.innerHTML;
    button.disabled=true; button.textContent=decision==="approved"?"Approving…":"Rejecting…";
    decideReport(id,decision).catch(error=>notify(error.message,"error")).finally(()=>{button.disabled=false;button.innerHTML=label;});
  });
  $("smSelectAllSessionReports")?.addEventListener("change",event=>{
    const checked=event.target.checked;
    $("smSessionReportsBody")?.querySelectorAll(".session-reports-checkbox").forEach(box=>{box.checked=checked;});
    const count=selected("session-reports").length;
    if($("smSessionReportsSelectedCount"))$("smSessionReportsSelectedCount").textContent=String(count);
  });
  $("smSessionReportsBody")?.addEventListener("change",event=>{
    if(event.target.matches(".session-reports-checkbox")){
      const boxes=[...($("smSessionReportsBody")?.querySelectorAll(".session-reports-checkbox")||[])];
      const selectedCount=boxes.filter(box=>box.checked).length;
      const master=$("smSelectAllSessionReports");
      if(master){master.checked=boxes.length>0&&selectedCount===boxes.length;master.indeterminate=selectedCount>0&&selectedCount<boxes.length;}
      if($("smSessionReportsSelectedCount"))$("smSessionReportsSelectedCount").textContent=String(selectedCount);
    }
  });
  /* Legacy count listener */
  $("smSessionReportsBody")?.addEventListener("change",event=>{
    if(!event.target.matches(".session-reports-checkbox"))return;
    const count=selected("session-reports").length;
    if($("smSessionReportsSelectedCount"))$("smSessionReportsSelectedCount").textContent=String(count);
  });
  window.approveSessionReportAdmin=(id)=>decideReport(id,"approved").catch(e=>notify(e.message,"error"));
  window.rejectSessionReportAdmin=(id)=>decideReport(id,"rejected").catch(e=>notify(e.message,"error"));
  window.bulkApproveSessionReports=async()=>{const ids=selected("session-reports");if(!ids.length)return notify("Select at least one session report.","warning");if(!confirm("Approve "+ids.length+" selected session reports?"))return;let ok=0,why="";for(const id of ids){try{if(await decideReport(id,"approved",false))ok++;}catch(e){console.error(e);why=why||e.message;}}notify(ok+" of "+ids.length+" reports approved."+(why?" "+why:""),why?"error":"success");await loadSessionReportsAdmin();};
  window.bulkRejectSessionReports=async()=>{const ids=selected("session-reports");if(!ids.length)return notify("Select at least one session report.","warning");if(!confirm("Reject "+ids.length+" selected session reports?"))return;let ok=0,why="";for(const id of ids){try{if(await decideReport(id,"rejected",false))ok++;}catch(e){console.error(e);why=why||e.message;}}notify(ok+" of "+ids.length+" reports rejected."+(why?" "+why:""),why?"error":"success");await loadSessionReportsAdmin();};
  async function setAdmissionStatus(id,status){const r=await db().rpc("review_institution_student_admission",{p_user_id:id,p_decision:status});if(r.error)throw r.error;if(!r.data?.success)throw new Error("The admission decision was not confirmed.");await loadAdmissions();notify("Application marked "+status+".");}
  $("smAdmissionsBody")?.addEventListener("click",event=>{const button=event.target.closest("[data-admission-action]");if(button)setAdmissionStatus(button.dataset.id,button.dataset.admissionAction).catch(e=>notify(e.message,"error"));});
  async function updateSelected(type,status){
    const ids=selected(type);
    if(!ids.length)return notify("Select at least one record.","warning");
    if(!["approved","rejected","reviewing"].includes(status))return notify("Unsupported request status.","error");
    if(!confirm(status.charAt(0).toUpperCase()+status.slice(1)+" "+ids.length+" selected records?"))return;
    const client=db(),institutionId=tenant(),now=new Date().toISOString();
    if(!client||!institutionId)return notify("Institution session is not ready.","error");
    let succeeded=0;const failures=[];
    for(const id of ids){
      try{
        if(type==="admissions"){
          const result=await client.rpc("review_institution_student_admission",{p_user_id:id,p_decision:status});
          if(result.error)throw result.error;
          if(!result.data?.success)throw new Error("Admission decision was not confirmed.");
        }else{
          const requestResult=await client.from("student_requests").select("*").eq("id",id).eq("institution_id",institutionId).maybeSingle();
          if(requestResult.error)throw requestResult.error;
          const request=requestResult.data;
          if(!request)throw new Error("Request not found in this institution.");
          if(["approved","rejected"].includes(String(request.status||"").toLowerCase()))throw new Error("This request has already been decided.");
          let previousProfile=null;
          if(status==="approved"&&String(request.request_type||"").toLowerCase().replace(/-/g,"_")==="change_program"){
            if(!request.student_id||!request.requested_program)throw new Error("The request is missing its student ID or requested programme.");
            const profileResult=await client.from("consolidated_user_profiles_table").select("user_id,student_id,program,institution_id").eq("institution_id",institutionId).eq("student_id",request.student_id).maybeSingle();
            if(profileResult.error)throw profileResult.error;
            previousProfile=profileResult.data;
            if(!previousProfile)throw new Error("Matching student profile was not found in this institution; request remains unchanged.");
            const profileUpdate=await client.from("consolidated_user_profiles_table").update({program:request.requested_program,updated_at:now}).eq("user_id",previousProfile.user_id).eq("institution_id",institutionId).select("user_id");
            if(profileUpdate.error)throw profileUpdate.error;
            if(!profileUpdate.data?.length)throw new Error("Student programme was not updated; request remains unchanged.");
          }
          const patch={status,updated_at:now};
          if(status==="approved"){patch.approved_at=now;patch.approved_by=api()?.user?.email||api()?.user?.id||"institution_admin";}
          if(status==="rejected"){patch.rejected_at=now;patch.rejected_by=api()?.user?.email||api()?.user?.id||"institution_admin";}
          const result=await client.from("student_requests").update(patch).eq("id",id).eq("institution_id",institutionId).eq("status",request.status).select("id");
          if(result.error||!result.data?.length){
            if(previousProfile){
              const rollback=await client.from("consolidated_user_profiles_table").update({program:previousProfile.program,updated_at:new Date().toISOString()}).eq("user_id",previousProfile.user_id).eq("institution_id",institutionId);
              if(rollback.error)console.error("[Student Management] Programme rollback failed:",rollback.error);
            }
            if(result.error)throw result.error;
            throw new Error("Request changed while it was being processed; no decision was recorded.");
          }
        }
        succeeded++;
      }catch(error){failures.push(id+": "+(error.message||"Update failed"));console.error("[Student Management] Request decision failed:",id,error);}
    }
    notify(succeeded+" of "+ids.length+" record(s) "+status+"."+(failures.length?" "+failures.length+" failed; see details in console.":""),failures.length?"warning":"success");
    if(type==="admissions")await loadAdmissions();else if(type==="change-program")await loadRequests("change_program");else await loadRequests("readmission");
  }
  async function decideSingleRequest(button){
    const id=button.dataset.id,kind=button.dataset.kind;
    const type=kind==="change_program"?"change-program":"readmission";
    const status=button.dataset.requestAction;
    if(!id||!["approved","rejected"].includes(status))return;
    const checkbox=document.querySelector('#'+(type==="change-program"?"smChangeProgramBody":"smReadmissionBody")+' input[data-id="'+CSS.escape(id)+'"]');
    if(!checkbox)return notify("This request is no longer in the current list. Refresh and try again.","warning");
    document.querySelectorAll('#'+(type==="change-program"?"smChangeProgramBody":"smReadmissionBody")+' input[type="checkbox"]').forEach(box=>box.checked=false);
    checkbox.checked=true;
    button.disabled=true;
    try{await updateSelected(type,status);}
    finally{button.disabled=false;}
  }
  ["smChangeProgramBody","smReadmissionBody"].forEach(bodyId=>{
    $(bodyId)?.addEventListener("click",event=>{
      const button=event.target.closest("[data-request-action]");
      if(!button)return;
      decideSingleRequest(button).catch(error=>notify(error.message||"Could not process request.","error"));
    });
  });
  window.bulkApproveSM=type=>updateSelected(type||"admissions","approved");
  window.bulkRejectSM=type=>updateSelected(type||"admissions","rejected");
  window.bulkReviewSM=type=>updateSelected(type||"admissions","reviewing");
  window.loadAdmissions=loadAdmissions;
  window.loadChangeProgramRequests=()=>loadRequests("change_program");
  window.loadReadmissionRequests=()=>loadRequests("readmission");
  window.loadSessionReportsAdmin=loadSessionReportsAdmin;
  async function loadSMHistory(){
    const body=$("smHistoryBody");if(!body)return;
    body.innerHTML='<tr><td colspan="8" style="padding:30px;text-align:center">Loading institution request history…</td></tr>';
    try{
      const [admissions,requests,reports]=await Promise.all([
        rows("institution_admissions"),rows("student_requests"),rows("session_reports","submitted_at")
      ]);
      const entries=[
        ...admissions.map(r=>({id:r.id,kind:"Admission",person:r.applicant_name||r.email||"Applicant",reference:r.application_number||"—",detail:r.programme||"Admission application",status:r.status||"pending",created:r.updated_at||r.created_at,reason:r.notes||"—"})),
        ...requests.map(r=>({id:r.id,kind:String(r.request_type||"Student request").replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase()),person:r.student_name||r.full_name||r.student_id||"Student",reference:r.student_id||"—",detail:r.requested_program||r.current_program||r.program||r.session||"Student request",status:r.status||"pending",created:r.updated_at||r.created_at,reason:r.reason||r.remarks||"—"})),
        ...reports.map(r=>({id:r.id,kind:"Session report",person:r.student_name||r.student_id||"Student",reference:r.student_id||"—",detail:r.session||r.program||"Academic period",status:r.approval_status||"pending",created:r.updated_at||r.submitted_at||r.created_at,reason:r.remarks||r.comments||"—"}))
      ];
      const kind=$("smHistoryType")?.value||"all",status=$("smHistoryStatus")?.value||"all",from=$("smHistoryDateFrom")?.value||"",to=$("smHistoryDateTo")?.value||"";
      const filtered=entries.filter(r=>{
        const k=r.kind.toLowerCase().replace(/\s+/g,"-");
        const requested=String(kind).toLowerCase().replace(/_/g,"-");const matchesKind=kind==="all"||k===requested||(requested==="admissions"&&k==="admission")||(kind==="requests"&&k!=="admission");
        const st=String(r.status).toLowerCase();
        const d=r.created?new Date(r.created):null,day=d&&!Number.isNaN(d.getTime())?d.toISOString().slice(0,10):"";
        return matchesKind&&(status==="all"||st===String(status).toLowerCase())&&(!from||day>=from)&&(!to||day<=to);
      }).sort((a,b)=>new Date(b.created||0)-new Date(a.created||0));
      state.history=filtered;
      body.innerHTML=filtered.length?filtered.map(r=>'<tr><td>'+esc(r.kind)+'</td><td><strong>'+esc(r.person)+'</strong></td><td>'+esc(r.reference)+'</td><td>'+esc(r.detail)+'</td><td>'+statusPill(r.status)+'</td><td>'+date(r.created)+'</td><td>'+esc(r.reason)+'</td><td>'+esc(String(r.id).slice(0,8))+'</td></tr>').join(""):'<tr><td colspan="8" style="padding:40px;text-align:center;color:#64748b">No institution request history matches these filters.</td></tr>';
    }catch(e){console.error("[Institution Student Management] History:",e);body.innerHTML='<tr><td colspan="8" style="padding:35px;text-align:center;color:#b91c1c">Could not load institution history: '+esc(e.message)+'</td></tr>';}
  }
  window.loadSMHistory=loadSMHistory;
  window.refreshStudentManagement=async()=>{await waitForInstitutionSession();await Promise.all([loadAdmissions(),loadRequests("change_program"),loadRequests("readmission"),loadSessionReportsAdmin()]);};
  window.exportStudentRequests=()=>{const table=$("view-students")?.querySelector(".sm-tab-content:not([style*='display: none']) table");if(!table)return notify("Open a Student Management tab before exporting.","warning");const csv=[...table.querySelectorAll("tr")].map(tr=>[...tr.children].map(td=>'"'+(td.innerText||"").replace(/"/g,'""').replace(/\s+/g," ").trim()+'"').join(",")).join("\r\n");const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="institution-student-management.csv";a.click();URL.revokeObjectURL(url);};
  window.showSMSubTab=id=>{
    const map={"admissions":"smAdmissionsTab","change-program":"smChangeProgramTab","readmission":"smReadmissionTab","session-reports":"smSessionReportsTab","history":"smHistoryTab","new-request":"smNewRequestTab"};
    const target=$(map[id]||id);if(!target)return;
    document.querySelectorAll("#view-students .sm-tab-content").forEach(el=>el.style.display="none");
    target.style.display="block";
    document.querySelectorAll("#view-students .sm-tab-btn").forEach(el=>{el.classList.remove("active");el.style.background="transparent";el.style.color="#334155";});
    const active=$("smTab"+({"admissions":"Admissions","change-program":"ChangeProgram","readmission":"Readmission","session-reports":"SessionReports","history":"History","new-request":"NewRequest"}[id]||""));
    if(active){active.classList.add("active");active.style.background="linear-gradient(135deg,#0A3D62,#1a6f9f)";active.style.color="white";}
    const loaders={"admissions":loadAdmissions,"change-program":()=>loadRequests("change_program"),"readmission":()=>loadRequests("readmission"),"session-reports":loadSessionReportsAdmin,"history":window.loadSMHistory};
    loaders[id]?.();
  };
  window.filterSMRequests=type=>{const bodyId=type==="admissions"?"smAdmissionsBody":type==="change-program"?"smChangeProgramBody":type==="readmission"?"smReadmissionBody":"smSessionReportsBody";if(type==="admissions")loadAdmissions();else if(type==="change-program")loadRequests("change_program");else if(type==="readmission")loadRequests("readmission");else loadSessionReportsAdmin();};
  window.toggleAllSMCheckboxes=type=>{const suffix=type==="admissions"?"Admissions":type==="change-program"?"Change":type==="readmission"?"Readmission":"SessionReports";const master=$("smSelectAll"+suffix);const bodyId=type==="admissions"?"smAdmissionsBody":type==="change-program"?"smChangeProgramBody":type==="readmission"?"smReadmissionBody":"smSessionReportsBody";$(bodyId)?.querySelectorAll('input[type="checkbox"]').forEach(cb=>cb.checked=!!master?.checked);};
  window.refreshStudentDirectory=()=>{window.CampusInstitutionAdmin?.refresh?.();};
  const bootStudentManagement=()=>{if($("smAdmissionsBody"))window.refreshStudentManagement().catch(e=>console.warn("[Student Management] Initial load deferred:",e.message));};
  document.querySelectorAll('#iaNav [data-view="students"],[data-open-view="students"]').forEach(link=>link.addEventListener("click",()=>{window.refreshStudentManagement().catch(e=>notify(e.message,"warning"));}));
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bootStudentManagement,{once:true});else bootStudentManagement();
})();