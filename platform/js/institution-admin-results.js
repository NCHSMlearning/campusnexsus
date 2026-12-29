/* Campus Nexus Institution Admin — tenant-scoped results governance.
 * Reads and updates only student_marks for the verified active institution.
 * Approval is separate from publication; published grades are derived from effective scores.
 */
(() => {
  "use strict";
  const aliases = {"iaMASearch":"marksApprovalSearch","iaMASubjectFilter":"marksApprovalSubjectFilter","iaMABlockFilter":"marksApprovalBlockFilter"};
  const $ = id => document.getElementById(id) || document.getElementById(aliases[id] || "");
  let api = null, records = [], nckRecords = [], nckColumnConfigs = new Map(), control = null, busy = false, nckBusy = false, retakeMap = new Map(), academicStructure = {programmes:[], intakes:[], blocks:[]}, publishStatusFilter = "all";
  const selectedPublishStudents = new Set();
  const selectedPublishMarks = new Set();
  const escText = value => String(value ?? "—");
  const statusOf = row => String(row.approval_status || (row.published ? "published" : "draft")).toLowerCase();
  // Keep the official Super Admin grading thresholds: KRCHN passes at 60%;
  // TVET/CDACC programmes pass at 50%.
  const passThreshold = row => String(row.program || row.program_code || "").trim().toUpperCase() === "KRCHN" ? 60 : 50;
  const isRetake = row => {
    const value=String(row.retake_status||"").trim().toLowerCase();
    return !!value && !["none","not_required","false","no","n/a"].includes(value);
  };
  const notify = (message, error=false) => {
    if (typeof window.showNotification === "function") window.showNotification(message, error ? "error" : "success");
    else if (typeof window.showFeedback === "function") window.showFeedback(message, error ? "error" : "success");
    else { const host=$("iaNotice"); if(host){host.hidden=false;host.textContent=message;host.style.background=error?"#fff0ef":"#eaf8f2";host.style.color=error?"#a12b2b":"#16634a";} }
  };
  function confirmResultsAction(message,title="Confirm publication",confirmLabel="Continue") {
    return new Promise(resolve=>{
      document.getElementById("iaResultsConfirmDialog")?.remove();
      const overlay=document.createElement("div");overlay.id="iaResultsConfirmDialog";
      overlay.style.cssText="position:fixed;inset:0;z-index:100800;background:rgba(15,23,42,.58);display:flex;align-items:center;justify-content:center;padding:18px";
      const panel=document.createElement("section");panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-labelledby","iaResultsConfirmTitle");
      panel.style.cssText="width:min(480px,100%);background:#fff;border-radius:16px;padding:22px;box-shadow:0 24px 70px rgba(15,23,42,.28);color:#1e293b";
      const heading=document.createElement("h2");heading.id="iaResultsConfirmTitle";heading.textContent=title;heading.style.cssText="margin:0 0 10px;font-size:19px";
      const copy=document.createElement("p");copy.textContent=message;copy.style.cssText="margin:0 0 22px;line-height:1.55;color:#475569;white-space:pre-line";
      const actions=document.createElement("div");actions.style.cssText="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap";
      const cancel=document.createElement("button");cancel.type="button";cancel.className="ia-secondary-btn";cancel.textContent="Cancel";
      const accept=document.createElement("button");accept.type="button";accept.className="ia-primary-btn";accept.textContent=confirmLabel;
      const finish=value=>{document.removeEventListener("keydown",onKey);overlay.remove();resolve(value);};
      const onKey=e=>{if(e.key==="Escape")finish(false);};
      cancel.addEventListener("click",()=>finish(false));accept.addEventListener("click",()=>finish(true));
      overlay.addEventListener("click",e=>{if(e.target===overlay)finish(false);});
      actions.append(cancel,accept);panel.append(heading,copy,actions);overlay.append(panel);document.body.append(overlay);
      document.addEventListener("keydown",onKey);cancel.focus();
    });
  }
  const db = () => {
    if (!api?.db || !api?.institutionId || !api?.user?.id) throw new Error("Your institution administrator session is not ready.");
    return api.db;
  };
  // Main dashboard navigation can request the results module before the
  // authenticated institution context has finished booting. Wait briefly
  // instead of issuing an avoidable failed tenant query during startup.
  async function waitForInstitutionSession(timeoutMs=12000) {
    const started=Date.now();
    while(!api?.db||!api?.institutionId||!api?.user?.id) {
      api=window.CampusInstitutionAdmin||api;
      if(api?.db&&api?.institutionId&&api?.user?.id)return;
      if(Date.now()-started>=timeoutMs)throw new Error("Institution administrator session did not become ready. Please retry after the dashboard finishes loading.");
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  }
  const tenant = () => api.institutionId;
  const cell = (tr, value) => { const td=document.createElement("td"); td.textContent=escText(value); tr.append(td); return td; };
  const empty = (id, colspan, message) => {
    const body=$(id); if(!body)return;
    const tr=document.createElement("tr"),td=document.createElement("td");
    td.colSpan=colspan;td.className="ia-empty";td.textContent=message;tr.append(td);body.replaceChildren(tr);
  };
  const dateLabel = value => value ? new Date(value).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short"}) : "—";
  const filtered = inputId => {
    const q=($(inputId)?.value||"").trim().toLowerCase();
    const year=inputId==="iaMESearch"?$("iaMEYearFilter")?.value:(inputId==="iaMASearch"?$("iaMAYearFilter")?.value:"all");
    const program=inputId==="iaMESearch"?$("iaMEProgramFilter")?.value:(inputId==="iaMASearch"?$("iaMAProgramFilter")?.value:"all");
    const block=inputId==="iaMESearch"?$("iaMEBlockFilter")?.value:(inputId==="iaMASearch"?$("iaMABlockFilter")?.value:"all");
    const subject=inputId==="iaMASearch"?$("iaMASubjectFilter")?.value:"all";
    const intake=inputId==="iaMASearch"?$("iaMAIntakeFilter")?.value:"all";
    return records.filter(r=>
      (!q||[r.student_name,r.admission_number,r.program,r.block,r.subject_name,r.academic_year,r.grade,r.approval_status].some(v=>String(v??"").toLowerCase().includes(q))) &&
      (year==="all"||String(r.academic_year||"")===year) &&
      (program==="all"||String(r.program||"").toLowerCase()===program.toLowerCase()) &&
      (block==="all"||String(r.block||"")===block) &&
      (subject==="all"||String(r.subject_name||"")===subject) &&
      (intake==="all"||String(r.intake_year??"")===intake)
    );
  };
  async function audit(action,row,description) {
    try { await db().rpc("log_marks_security_event",{p_action:action,p_target_table:"student_marks",p_target_id:row?.id||null,p_description:description||action,p_status:"success",p_details:{institution_id:tenant(),page_path:location.pathname}}); }
    catch(e) { console.warn("[Institution marks audit]",e); }
  }
  async function loadRecords() {
    await waitForInstitutionSession();
    const body=$("iaMarksApprovalRows");
    ["iaPMTotalMarks","iaPMStudents","iaPMPassed","iaPMFailed","iaPMCount","iaPMUnpublished","iaPMRetakes"].forEach(id=>{const el=$(id);if(el)el.textContent="Loading…";});
    if(body){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=8;td.className="ia-approval-loading";td.textContent="Loading marks for this institution…";tr.append(td);body.replaceChildren(tr);}
    try {
      // Independent reads are started together instead of one after another.
      const structureLoad=loadAcademicStructure();
      const retakeLoad=db().from("student_retakes")
        .select("admission_number,subject_name,attempt_number,exam_score,total_score,status,grade,created_at")
        .eq("institution_id",tenant()).order("attempt_number",{ascending:true}).order("created_at",{ascending:true})
        .then(result=>result,error=>({data:null,error}));
      let all=[];let offset=0,batch=[];
      do {
        const {data,error}=await db().from("student_marks")
          .select("*")
          .eq("institution_id",tenant()).range(offset,offset+999);
        if(error)throw error;
        batch=data||[];all.push(...batch);offset+=batch.length;
      } while(batch.length===1000);
      // Resolve student identity and programme from the same institution's
      // canonical profiles, matching the Superadmin published-marks loader.
      // Resolve every mark identity through the institution's canonical profile.
      // Older marks rows may store an admission number in student_id, while newer
      // rows may store the profile UUID there. Query both profile identifiers.
      const admissionKeys=[...new Set(all.flatMap(r=>[r.admission_number,r.student_id]).map(v=>String(v||"").trim()).filter(v=>v&&!v.includes("-")))];
      const uuidKeys=[...new Set(all.map(r=>String(r.student_id||"").trim()).filter(v=>v&&v.includes("-")))];
      const aliasesByKey=new Map();
      const profileBatches=(values,column)=>{
        const requests=[];
        for(let i=0;i<values.length;i+=100){
          requests.push(db().from("consolidated_user_profiles_table")
            .select("user_id,student_id,admission_number,full_name,program,intake_year")
            .eq("institution_id",tenant()).in(column,values.slice(i,i+100)).then(result=>result));
        }
        return requests;
      };
      const profileResults=await Promise.all([
        ...profileBatches(admissionKeys,"admission_number"),
        ...profileBatches(admissionKeys,"student_id"),
        ...profileBatches(uuidKeys,"user_id"),
        ...profileBatches(uuidKeys,"student_id")
      ]);
      // Applied in the original order, so a later match still takes precedence.
      for(const {data,error} of profileResults){
          if(error){console.warn("[Institution results] Profile enrichment unavailable:",error.message);continue;}
          (data||[]).forEach(p=>{
            const details={name:p.full_name||"",admission:p.admission_number||p.student_id||"",program:p.program||"",intake_year:p.intake_year??""};
            [p.user_id,p.student_id,p.admission_number].forEach(k=>{if(k!==null&&k!==undefined&&String(k).trim())aliasesByKey.set(String(k).trim(),details);});
          });
      }
      all=all.map(r=>{
        const p=aliasesByKey.get(String(r.admission_number||"").trim())||aliasesByKey.get(String(r.student_id||"").trim())||{};
        const admission=String(r.admission_number||p.admission||(!String(r.student_id||"").includes("-")?r.student_id:"")||"").trim();
        return {...r,student_name:r.student_name||p.name||"Student profile not found",admission_number:admission,program:r.program||p.program||"",intake_year:r.intake_year??p.intake_year??""};
      });
      records=all;
      await structureLoad;
      retakeMap=new Map();
      try {
        const {data:retakes,error:retakeError}=await retakeLoad;
        if(retakeError)throw retakeError;
        (retakes||[]).forEach(r=>{const key=String(r.admission_number||"")+"::"+String(r.subject_name||"");if(!retakeMap.has(key))retakeMap.set(key,[]);retakeMap.get(key).push(r);});
      } catch(retakeError) { console.warn("[Institution results] Retake history unavailable:",retakeError.message); }
      populateFilters();
      paint();
      
    } catch(error) {
      console.error("[Institution results] Data load failed:",error);
      ["iaPMTotalMarks","iaPMStudents","iaPMPassed","iaPMFailed","iaPMCount","iaPMUnpublished","iaPMRetakes"].forEach(id=>{const el=$(id);if(el)el.textContent="!";});
      if(body){
        const tr=document.createElement("tr"),td=document.createElement("td");
        td.colSpan=8;td.className="ia-approval-loading";td.textContent="Unable to load this institution's marks: "+(error?.message||"Unknown database or permission error")+". Check the browser console and use Refresh to retry.";
        tr.append(td);body.replaceChildren(tr);
      }
      throw error;
    }
  }
  async function loadAcademicStructure() {
    const institutionId=tenant();
    try {
      const [programResult,intakeResult,blockResult]=await Promise.all([
        db().from("programs").select("program_code,program_name").eq("institution_id",institutionId),
        db().from("program_intakes").select("intake_year,intake_name,program_id").eq("institution_id",institutionId),
        db().from("program_blocks").select("block_name,block_sequence,program_id").eq("institution_id",institutionId)
      ]);
      const errors=[programResult.error,intakeResult.error,blockResult.error].filter(Boolean);
      if(errors.length)throw errors[0];
      academicStructure={
        programmes:(programResult.data||[]).map(p=>p.program_code||p.program_name).filter(Boolean),
        intakes:(intakeResult.data||[]).map(i=>i.intake_year).filter(v=>v!==null&&v!==undefined),
        blocks:(blockResult.data||[]).map(b=>b.block_name).filter(Boolean)
      };
    } catch(error) {
      academicStructure={programmes:[],intakes:[],blocks:[]};
      console.warn("[Institution results] Academic structure filters will use available marks data:",error.message);
    }
  }
  function populateFilters() {
    const fill=(id,values,label)=>{const el=$(id);if(!el)return;const old=el.value;const opts=[...new Set(values.map(v=>String(v||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));el.innerHTML='<option value="all">'+label+'</option>'+opts.map(v=>'<option value="'+v.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'">'+v.replace(/&/g,"&amp;").replace(/</g,"&lt;")+'</option>').join("");if(opts.includes(old))el.value=old;};
    fill("iaMEYearFilter",records.map(r=>r.academic_year),"All academic years");
    fill("iaMEProgramFilter",records.map(r=>r.program),"All programmes");
    fill("iaMEBlockFilter",records.map(r=>r.block),"All blocks / terms");
    fill("iaMASubjectFilter",records.map(r=>r.subject_name),"All units");
    fill("iaMABlockFilter",[...records.map(r=>r.block),...academicStructure.blocks],"All blocks / terms");
    fill("iaMAYearFilter",records.map(r=>r.academic_year),"All academic years");
    fill("iaMAProgramFilter",records.map(r=>r.program),"All programmes");
     fill("iaMAIntakeFilter",[...records.map(r=>r.intake_year),...academicStructure.intakes],"All intakes");
    fill("iaPMYear",records.map(r=>r.academic_year),"All academic years");
    fill("iaPMIntake",records.map(r=>r.intake_year),"All intake years");
    fill("iaPMProgram",records.map(r=>r.program),"All programmes");
    fill("iaPMBlock",records.map(r=>r.block),"All blocks / terms");
    fill("iaPMSubject",records.map(r=>r.subject_name),"All units");
    const pmProgram=$("iaPMProgram");if(pmProgram&&!Array.from(pmProgram.options).some(o=>o.value==="TVET")){const option=document.createElement("option");option.value="TVET";option.textContent="TVET programmes";pmProgram.add(option);}
  }
  function exportRegisterCsv() {
    const rows=filtered("iaMESearch");if(!rows.length){notify("No marks records to export.",true);return;}
    const cols=["student_name","admission_number","program","block","subject_name","academic_year","cat1_score","cat2_score","exam_score","final_score","final_grade","approval_status","published"];
    const csv=[cols.join(","),...rows.map(r=>cols.map(k=>'"'+String(r[k]??"").replace(/"/g,'""')+'"').join(","))].join("\\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="Institution_Marks_Register.csv";a.click();URL.revokeObjectURL(url);
  }
  function exportApprovalCsv() {
    const data=filtered("iaMASearch").filter(r=>statusOf(r)==="pending"&&!r.published);
    if(!data.length){notify("No pending marks match the approval filters.",true);return;}
    const cols=["student_name","admission_number","program","block","subject_name","academic_year","cat1_score","cat2_score","exam_score","final_score","grade","submitted_at"];
    const csv=[cols.join(","),...data.map(r=>cols.map(k=>'"'+String(r[k]??"").replace(/"/g,'""')+'"').join(","))].join("\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="Institution_Marks_Approval_Queue.csv";a.click();URL.revokeObjectURL(url);
  }
  function paint() {
    const meRows=filtered("iaMESearch");
    const approvalFiltered=filtered("iaMASearch");
    const approvalRows=approvalFiltered.filter(r=>statusOf(r)==="pending"&&!r.published);
    const allPending=approvalRows;
    const allApproved=records.filter(r=>statusOf(r)==="approved"&&!r.published);
    const published=records.filter(r=>r.published===true&&statusOf(r)==="approved");
    const meScored=meRows.map(r=>({row:r,score:Number(r.final_score)})).filter(x=>Number.isFinite(x.score));
    const mePassed=meScored.filter(x=>x.score>=passThreshold(x.row)).length;
    const meAverage=meScored.length?meScored.reduce((a,x)=>a+x.score,0)/meScored.length:0;
    const meUnits=new Set(meRows.map(r=>r.subject_name).filter(Boolean));
    const pmYear=$("iaPMYear")?.value||"all",pmIntake=$("iaPMIntake")?.value||"all",pmProgram=$("iaPMProgram")?.value||"all",pmBlock=$("iaPMBlock")?.value||"all",pmSubject=$("iaPMSubject")?.value||"all";
    const pmFilter=r=>matches(r,"iaPMSearch")&&(pmYear==="all"||String(r.academic_year||"")===pmYear)&&(pmIntake==="all"||String(r.intake_year||"")===pmIntake)&&(pmBlock==="all"||String(r.block||"")===pmBlock)&&(pmSubject==="all"||String(r.subject_name||"")===pmSubject)&&(pmProgram==="all"||String(r.program||"").toLowerCase()===pmProgram.toLowerCase()||(pmProgram==="TVET"&&String(r.program||"").trim().toUpperCase()!=="KRCHN"));
    // Match Superadmin's Published Marks workspace: overall figures use
    // all approved records in the selected filters, while Published and its
    // results table use only records explicitly released.
    const pmAllApproved=records.filter(r=>statusOf(r)==="approved"&&pmFilter(r));
    const pmBase=pmAllApproved.filter(r=>r.published===true);
    const readyRows=pmAllApproved.filter(r=>r.published!==true&&hasFinalScore(r));
    const incompleteRows=pmAllApproved.filter(r=>r.published!==true&&!hasFinalScore(r));
    // Use the same score-state rules as Superadmin: zero/missing is pending,
    // a positive score below the programme threshold is failed.
    const pmPassed=pmAllApproved.filter(r=>{const score=effectiveScore(r);return Number.isFinite(score)&&score>=passThreshold(r);}).length;
    const pmFailed=pmAllApproved.filter(r=>{const score=effectiveScore(r);return Number.isFinite(score)&&score>0&&score<passThreshold(r);}).length;
    const pmRetakes=pmAllApproved.filter(isRepeat).length;
    const approvedTotal=records.filter(r=>statusOf(r)==="approved").length;
    const today=new Date().toISOString().slice(0,10);
    const approvedToday=filtered("iaMASearch").filter(r=>statusOf(r)==="approved"&&String(r.approved_at||"").slice(0,10)===today).length;
    const rejectedTotal=filtered("iaMASearch").filter(r=>statusOf(r)==="rejected").length;
    [["iaMEAverage",meScored.length?meAverage.toFixed(1)+"%":"—"],["iaMEPassRate",meScored.length?(mePassed/meScored.length*100).toFixed(1)+"%":"—"],["iaMEStudents",new Set(meRows.map(r=>r.admission_number||r.student_id).filter(Boolean)).size],["iaMEUnits",meUnits.size],["iaMEAtRisk",meScored.length-mePassed],["iaMECount",meRows.length],["iaMEPending",allPending.length],["iaMEApproved",approvedTotal],["iaMEPublished",published.length],
     ["iaMAPending",allPending.length],["iaMAApproved",approvedToday],["iaMARejected",rejectedTotal],["iaMAUnits",new Set(approvalRows.map(r=>r.subject_name).filter(Boolean)).size],
     ["iaPMCount",pmBase.length],["iaPMStudents",new Set(pmAllApproved.map(r=>r.admission_number||r.student_id).filter(Boolean)).size],["iaPMUnits",new Set(pmAllApproved.map(r=>r.subject_name).filter(Boolean)).size],
     ["iaPMTotalMarks",pmAllApproved.length],["iaPMPassed",pmPassed],["iaPMFailed",pmFailed],["iaPMUnpublished",readyRows.length],["iaPMRetakes",pmRetakes],["iaPMIncomplete",incompleteRows.length]
    ].forEach(([id,value])=>{if($(id))$(id).textContent=typeof value==="number"?value.toLocaleString("en-KE"):value;});
    renderRegister(meRows);
    renderApproval(approvalRows);
    const inline=$("iaMAPendingInline");if(inline)inline.textContent=approvalRows.length.toLocaleString("en-KE");
    const summary=$("iaMAFilterSummary");if(summary){const total=records.filter(r=>statusOf(r)==="pending"&&!r.published).length;summary.textContent="Showing "+approvalRows.length.toLocaleString("en-KE")+" of "+total.toLocaleString("en-KE")+" pending results"+(approvalRows.length!==total?" · filters active":"");}
    const reset=$("iaMAClearFilters");if(reset){const active=["iaMASearch","iaMASubjectFilter","iaMABlockFilter","iaMAYearFilter","iaMAProgramFilter","iaMAIntakeFilter"].some(id=>{const el=$(id);return el&&(id==="iaMASearch"?!!el.value:el.value!=="all");});reset.disabled=!active;}
    renderPublishQueue(pmAllApproved);
    renderIncompletePublishQueue(incompleteRows);
    renderPublished(pmBase);
  }
  function matches(row,inputId) {
    const q=($(inputId)?.value||"").trim().toLowerCase();
    return !q||[row.student_name,row.admission_number,row.program,row.block,row.subject_name,row.academic_year,row.grade].some(v=>String(v??"").toLowerCase().includes(q));
  }
  function renderRegister(rows) {
    const body=$("iaMarksEntryRows");if(!body)return;
    if(!rows.length){empty("iaMarksEntryRows",12,"No marks records found for this institution.");return;}
    body.replaceChildren();
    rows.forEach(r=>{const tr=document.createElement("tr");
      [r.student_name,r.admission_number,r.program,r.block,r.subject_name,r.academic_year,r.cat1_score,r.cat2_score,r.exam_score,r.final_score,r.final_grade||r.grade,statusOf(r).replace(/_/g," ")].forEach(v=>cell(tr,v));
      body.append(tr);
    });
  }
  function renderApproval(rows) {
    const body=$("iaMarksApprovalRows");if(!body)return;
    if(!rows.length){empty("iaMarksApprovalRows",8,"There are no marks awaiting approval.");return;}
    body.replaceChildren();
    rows.forEach(r=>{const tr=document.createElement("tr");
      [r.student_name,r.admission_number,r.program,r.block,unitLabel(r),effectiveScore(r),dateLabel(r.submitted_at)].forEach(v=>cell(tr,v));
      const td=document.createElement("td");td.className="ia-mark-approval-actions";
      const review=document.createElement("button");review.type="button";review.className="ia-secondary-btn";review.textContent=retakesFor(r).length?"Review marks · Retake":"Review marks";review.dataset.markReview=r.id;
      const approve=document.createElement("button");approve.type="button";approve.className="ia-primary-btn";approve.textContent="Approve";approve.dataset.markAction="approve";approve.dataset.id=r.id;
      const reject=document.createElement("button");reject.type="button";reject.className="ia-danger-btn";reject.textContent="Reject";reject.dataset.markAction="reject";reject.dataset.id=r.id;
      td.append(review,approve,reject);tr.append(td);body.append(tr);
    });
  }
  function renderPublishQueue(rows) {
    // The release queue is consolidated by student + intake + programme +
    // academic year + block. Each action publishes every approved unit in
    // that exact cohort/period, while retaining one student_marks row per unit.
    renderStudentPublishQueue(rows);
  }
  function exportPublishedCsv() {
    const year=$("iaPMYear")?.value||"all",program=$("iaPMProgram")?.value||"all",block=$("iaPMBlock")?.value||"all",subject=$("iaPMSubject")?.value||"all";
    const data=records.filter(r=>r.published===true&&statusOf(r)==="approved"&&matches(r,"iaPMSearch")&&(year==="all"||String(r.academic_year||"")===year)&&(block==="all"||String(r.block||"")===block)&&(subject==="all"||String(r.subject_name||"")===subject)&&(program==="all"||String(r.program||"").toLowerCase()===program.toLowerCase()||(program==="TVET"&&String(r.program||"").trim().toUpperCase()!=="KRCHN")));
    if(!data.length){notify("No published results match the current filters.",true);return;}
    const cols=["student_name","admission_number","program","block","subject_name","academic_year","final_score","retake_status","retake_score","final_grade","published_at"];
    const csv=[cols.join(","),...data.map(row=>cols.map(key=>'"'+String(key==="final_score"?effectiveScore(row):(row[key]??"")).replace(/"/g,'""')+'"').join(","))].join("\\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="Institution_Published_Marks.csv";a.click();URL.revokeObjectURL(url);
  }
  function retakesFor(row) {
    return retakeMap.get(String(row.admission_number||"")+"::"+String(row.subject_name||""))||[];
  }
  // A star marks a repeat unit, whether the retake is stored on the mark or in the retake register.
  function isRepeat(row){return isRetake(row)||Number(row.retake_count)>0||retakesFor(row).length>0;}
  function unitLabel(row){return (row.subject_name||"—")+(isRepeat(row)?" ★":"");}
  function effectiveScore(row) {
    const attempts=retakesFor(row);
    if(attempts.length){const latest=attempts[attempts.length-1],score=Number(latest.total_score);if(latest.total_score!==null&&latest.total_score!==undefined&&latest.total_score!==""&&Number.isFinite(score))return score;}
    if(row.final_score===null||row.final_score===undefined||String(row.final_score).trim()==="")return NaN;
    const score=Number(row.final_score);
    return Number.isFinite(score)?score:NaN;
  }
  function hasFinalScore(row){return Number.isFinite(effectiveScore(row));}
  function isCompleteForApproval(row){
    const score=effectiveScore(row);
    return Number.isFinite(score)&&score>0
      && !!String(row.subject_name||"").trim()
      && !["select course / unit","select unit","select subject"].includes(String(row.subject_name||"").trim().toLowerCase());
  }
  function renderIncompletePublishQueue(rows){
    const body=$("iaIncompletePublishRows");if(!body)return;
    if(!rows.length){empty("iaIncompletePublishRows",8,"No approved results need score completion.");return;}
    body.replaceChildren();
    rows.forEach(r=>{
      const tr=document.createElement("tr");
      [r.student_name||"Student",r.admission_number||r.student_id||"—",r.program||"—",r.block||"—",r.subject_name||"—",r.academic_year||"—"].forEach(v=>cell(tr,v));
      const scoreBits=[["CAT 1",r.cat1_score],["CAT 2",r.cat2_score],["Exam",r.exam_score]].filter(([,v])=>v!==null&&v!==undefined&&String(v).trim()!=="").map(([label,v])=>label+" "+v);
      cell(tr,scoreBits.length?scoreBits.join(" · "):"No component scores");
      const action=document.createElement("td"),button=document.createElement("button");
      button.type="button";button.className="ia-secondary-btn";button.textContent="Open Marks Entry";
      button.addEventListener("click",()=>{const nav=document.querySelector('#iaNav [data-view="marks-entry"]');if(nav)nav.click();else notify("Open Marks Entry from the institution menu to complete this result.",true);});
      action.append(button);tr.append(action);body.append(tr);
    });
  }
  function studentPublishKey(row) {
    const identity=String(row.admission_number||row.student_id||"").trim();
    if(!identity)return "";
    return [identity,row.intake_year??"",row.program??"",row.block??"",row.academic_year??""].map(v=>String(v).trim()).join("::");
  }
  // Always derive the displayed grade from the effective final/retake score.
  // Stored grade columns can be stale after a score edit (e.g. 80% saved as D).
  function officialGrade(row){
    const score=effectiveScore(row);if(!Number.isFinite(score))return "—";
    const isTVET=String(row.program||row.program_code||"").trim().toUpperCase()!=="KRCHN";
    if(isTVET)return score>=75?"A":score>=65?"B":score>=50?"C":"FAIL";
    return score>=75?"A":score>=65?"B":score>=60?"C":"D";
  }
  function officialStatus(row){
    const score=effectiveScore(row);if(!Number.isFinite(score)||score===0)return "PENDING";
    const isTVET=String(row.program||row.program_code||"").trim().toUpperCase()!=="KRCHN";
    if(isTVET)return score>=75?"EXCELLENT":score>=65?"GOOD":score>=50?"SATISFACTORY":"FAIL";
    return score>=75?"DISTINCTION":score>=65?"CREDIT":score>=60?"PASS":"FAIL";
  }
  function gradePoints(row){
    const grade=officialGrade(row);
    return ({A:4,B:3,C:2,D:0,FAIL:0})[grade]??0;
  }
  function groupGpa(items){
    const published=items.filter(r=>r.published===true&&statusOf(r)==="approved");
    if(!published.length)return 0;
    const credits=published.reduce((sum,r)=>{const c=Number(r.credits||r.credit_hours||3);return sum+(Number.isFinite(c)&&c>0?c:3);},0);
    const points=published.reduce((sum,r)=>{const c=Number(r.credits||r.credit_hours||3);return sum+gradePoints(r)*(Number.isFinite(c)&&c>0?c:3);},0);
    return credits?points/credits:0;
  }
  function approvedGroupRows(){
    const year=$("iaPMYear")?.value||"all",intake=$("iaPMIntake")?.value||"all",program=$("iaPMProgram")?.value||"all",block=$("iaPMBlock")?.value||"all",subject=$("iaPMSubject")?.value||"all";
    return records.filter(r=>statusOf(r)==="approved"&&matches(r,"iaPMSearch")
      &&(year==="all"||String(r.academic_year||"")===year)
      &&(intake==="all"||String(r.intake_year||"")===intake)
      &&(block==="all"||String(r.block||"")===block)
      &&(subject==="all"||String(r.subject_name||"")===subject)
      &&(program==="all"||String(r.program||"").toLowerCase()===program.toLowerCase()||(program==="TVET"&&String(r.program||"").trim().toUpperCase()!=="KRCHN")));
  }
  function renderStudentPublishQueue(rows) {
    const body=$("iaReadyToPublishRows");if(!body)return;
    const grouped=new Map();
    rows.forEach(r=>{const key=studentPublishKey(r);if(key){if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(r);}});
    if(!grouped.size){const stats=$("iaPMGroupSummary");if(stats)stats.textContent="0 students · 0 marks";empty("iaReadyToPublishRows",10,"No approved student results match these filters.");return;}
    body.replaceChildren();
    const ordered=[...grouped.entries()].sort((a,b)=>String(a[1][0].student_name||a[0]).localeCompare(String(b[1][0].student_name||b[0])));
    const visible=ordered.filter(([key,items])=>{
      const allPublished=items.every(r=>r.published===true),allDraft=items.every(r=>r.published!==true);
      const state=allPublished?"published":allDraft?"draft":"mixed";
      return publishStatusFilter==="all"||publishStatusFilter===state;
    });
    visible.forEach(([key,items],index)=>{
      const first=items[0],tr=document.createElement("tr");
      const checkCell=document.createElement("td"),check=document.createElement("input");
      check.type="checkbox";check.checked=selectedPublishStudents.has(key);check.dataset.selectPublishStudent=key;checkCell.append(check);tr.append(checkCell);
      cell(tr,index+1);const repeats=items.filter(isRepeat),nameCell=cell(tr,(first.student_name||"Student profile not found")+(repeats.length?" ★":""));if(repeats.length)nameCell.title="★ Repeat unit (retake): "+repeats.map(r=>r.subject_name).join(", ");cell(tr,first.admission_number||first.student_id||"—");cell(tr,first.program||"—");
      const scores=items.map(effectiveScore),scored=scores.filter(Number.isFinite);
      const pass=items.filter(r=>Number.isFinite(effectiveScore(r))&&effectiveScore(r)>=passThreshold(r)).length;
      const fail=items.filter(r=>Number.isFinite(effectiveScore(r))&&effectiveScore(r)>0&&effectiveScore(r)<passThreshold(r)).length;
      const pending=items.length-pass-fail;
      const avg=scored.length?scored.reduce((a,b)=>a+b,0)/scored.length:0;
      const gpa=groupGpa(items);
      const allPublished=items.every(r=>r.published===true),allDraft=items.every(r=>r.published!==true);
      const status=allPublished?"Published":allDraft?"Draft":"Mixed";
      const unitCell=document.createElement("td");unitCell.style.textAlign="center";
      const unitCount=document.createElement("strong");unitCount.textContent=pass+" / "+fail+" / "+pending;unitCell.append(unitCount);
      const unitHint=document.createElement("small");unitHint.textContent="P / F / P";unitHint.style.cssText="display:block;font-size:9px;color:#94a3b8;margin-top:3px";unitCell.append(unitHint);tr.append(unitCell);
      const avgCell=cell(tr,scored.length?avg.toFixed(1)+"%":"—");avgCell.style.textAlign="center";
      const gpaCell=cell(tr,gpa.toFixed(2));gpaCell.style.textAlign="center";
      const statusCell=document.createElement("td");statusCell.style.textAlign="center";
      const pill=document.createElement("span");pill.className="ia-publish-status "+(allPublished?"is-published":allDraft?"is-draft":"is-mixed");pill.textContent=status;statusCell.append(pill);tr.append(statusCell);
      const action=document.createElement("td");action.style.whiteSpace="nowrap";
      const pendingRows=items.filter(r=>r.published!==true&&isCompleteForApproval(r));
      const publishedRows=items.filter(r=>r.published===true);
      if(pendingRows.length){const publish=document.createElement("button");publish.type="button";publish.className="ia-primary-btn";publish.textContent="Publish";publish.dataset.publishStudent=key;action.append(publish);}
      else if(publishedRows.length){const unpublish=document.createElement("button");unpublish.type="button";unpublish.className="ia-danger-btn";unpublish.textContent="Unpublish";unpublish.dataset.unpublishStudent=key;action.append(unpublish);}
      const view=document.createElement("button");view.type="button";view.className="ia-secondary-btn";view.textContent="View";view.dataset.viewStudent=key;action.append(view);
      tr.append(action);body.append(tr);
    });
    const stats=$("iaPMGroupSummary");if(stats)stats.textContent=grouped.size+" students · "+rows.length+" marks · Showing "+visible.length+" students";
    const selected=$("iaPMSelectedCount");if(selected)selected.textContent=selectedPublishStudents.size+" selected";
    [["iaPMStudentCount",grouped.size],["iaPMMarkCount",rows.length],["iaPMShowingCount",visible.length]].forEach(([id,value])=>{const el=$(id);if(el)el.textContent=String(value);});
    const stamp=$("iaPMRefreshTime");if(stamp)stamp.textContent=new Date().toLocaleString("en-KE",{timeZone:"Africa/Nairobi"});
  }
  function showStudentPublishDetails(key){
    const items=approvedGroupRows().filter(r=>studentPublishKey(r)===String(key));
    if(!items.length){notify("No approved results for this student match the current filters.",true);return;}
    document.getElementById("iaStudentPublishModal")?.remove();
    const first=items[0],overlay=document.createElement("div");overlay.id="iaStudentPublishModal";overlay.className="ia-student-publish-overlay";
    const card=document.createElement("section");card.className="ia-student-publish-card";card.setAttribute("role","dialog");card.setAttribute("aria-modal","true");card.setAttribute("aria-label","Student result publication details");
    const head=document.createElement("header");head.className="ia-student-publish-head";
    const title=document.createElement("div"),h=document.createElement("h2"),sub=document.createElement("p");
    h.textContent=first.student_name||"Student results";sub.textContent=(first.admission_number||first.student_id||"No admission number")+" · "+(first.program||"—")+" · Intake "+(first.intake_year||"—")+" · "+(first.block||"—")+" · Academic year "+(first.academic_year||"—");
    title.append(h,sub);const close=document.createElement("button");close.type="button";close.className="ia-danger-btn";close.textContent="✕";close.setAttribute("aria-label","Close student results");close.addEventListener("click",()=>overlay.remove());head.append(title,close);card.append(head);
    const summary=document.createElement("div");summary.className="ia-student-publish-summary";
    const passed=items.filter(r=>Number.isFinite(effectiveScore(r))&&effectiveScore(r)>=passThreshold(r)).length;
    const failed=items.filter(r=>Number.isFinite(effectiveScore(r))&&effectiveScore(r)>0&&effectiveScore(r)<passThreshold(r)).length;
    const pending=items.length-passed-failed;
    const gpa=groupGpa(items);
    [["TOTAL UNITS",items.length],["PASSED",passed],["FAILED",failed],["PENDING",pending],["GPA",gpa.toFixed(2)],["RETAKE",items.filter(r=>retakesFor(r).length>0).length]].forEach(([label,value])=>{const box=document.createElement("div"),small=document.createElement("small"),strong=document.createElement("strong");small.textContent=label;strong.textContent=String(value);box.append(small,strong);summary.append(box);});card.append(summary);
    const scroll=document.createElement("div");scroll.className="ia-table-scroll";
    const table=document.createElement("table");table.className="ia-student-publish-units";
    const thead=document.createElement("thead"),header=document.createElement("tr");
    ["#","Subject / Unit","Score","Grade","Points","Approval","Published","Action"].forEach(v=>{const th=document.createElement("th");th.textContent=v;header.append(th);});thead.append(header);table.append(thead);
    const tbody=document.createElement("tbody");
    items.forEach((row,i)=>{const tr=document.createElement("tr");cell(tr,i+1);cell(tr,unitLabel(row));cell(tr,Number.isFinite(effectiveScore(row))?effectiveScore(row)+"%":"—");cell(tr,officialGrade(row));cell(tr,gradePoints(row));cell(tr,officialStatus(row));const pub=cell(tr,row.published===true?"Published":"Draft");pub.className=row.published===true?"ia-publish-cell-live":"ia-publish-cell-draft";
      const action=document.createElement("td");
      if(row.published===true){const b=document.createElement("button");b.type="button";b.className="ia-danger-btn";b.textContent="Unpublish";b.dataset.modalUnpublishUnit=row.id;action.append(b);}
      else if(isCompleteForApproval(row)){const b=document.createElement("button");b.type="button";b.className="ia-primary-btn";b.textContent="Publish";b.dataset.modalPublishUnit=row.id;action.append(b);}
      else {const label=document.createElement("span");label.textContent="Incomplete";label.className="ia-publish-cell-draft";action.append(label);}
      tr.append(action);tbody.append(tr);
    });table.append(tbody);scroll.append(table);card.append(scroll);
    const footer=document.createElement("footer");footer.className="ia-student-publish-footer";
    const publish=document.createElement("button");publish.type="button";publish.className="ia-primary-btn";publish.textContent="✓ Publish filtered units ("+items.filter(r=>!r.published&&isCompleteForApproval(r)).length+")";publish.addEventListener("click",()=>publishRows(items.filter(r=>!r.published&&isCompleteForApproval(r)),"this student's approved units"));
    const unpublish=document.createElement("button");unpublish.type="button";unpublish.className="ia-danger-btn";unpublish.textContent="🔒 Unpublish filtered units ("+items.filter(r=>r.published).length+")";unpublish.addEventListener("click",()=>unpublishRows(items.filter(r=>r.published),"this student's published units"));
    const done=document.createElement("button");done.type="button";done.className="ia-secondary-btn";done.textContent="Close";done.addEventListener("click",()=>overlay.remove());
    footer.append(publish,unpublish,done);card.append(footer);overlay.append(card);overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});document.body.append(overlay);
    overlay.addEventListener("click",async e=>{const p=e.target.closest("[data-modal-publish-unit]");if(p){const row=records.find(r=>String(r.id)===p.dataset.modalPublishUnit);if(row)await publishRows([row],"the selected unit");overlay.remove();showStudentPublishDetails(key);}const u=e.target.closest("[data-modal-unpublish-unit]");if(u){const row=records.find(r=>String(r.id)===u.dataset.modalUnpublishUnit);if(row)await unpublishRows([row],"the selected unit");overlay.remove();showStudentPublishDetails(key);}});
  }
  function renderPublished(rows) {
    const body=$("iaPublishedMarksRows");if(!body)return;
    if(!rows.length){empty("iaPublishedMarksRows",10,"No published results are available for this institution.");return;}
    body.replaceChildren();
    rows.forEach(r=>{const tr=document.createElement("tr");
      [r.student_name,r.admission_number,r.program,r.block,unitLabel(r),r.academic_year,effectiveScore(r),officialGrade(r),dateLabel(r.published_at)].forEach(v=>cell(tr,v));
      const td=document.createElement("td"),button=document.createElement("button");button.type="button";button.className="ia-danger-btn";button.textContent="Unpublish";button.dataset.unpublishMark=r.id;td.append(button);tr.append(td);body.append(tr);
    });
  }
  function showMarkReview(id) {
    const row=records.find(r=>String(r.id)===String(id));if(!row)return;
    const attempts=retakesFor(row),scoreKeys=[["CAT 1",row.cat1_score],["CAT 2",row.cat2_score],["Main Exam",row.exam_score],["Final score",row.final_score]];
    const assessment=String(row.assessment_type||"").replace(/_/g," ")||"Not specified";
    const panel=document.createElement("section");panel.className="ia-mark-review-overlay";panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-label","Marks review");
    const card=document.createElement("div");card.className="ia-mark-review-card";
    const head=document.createElement("div");head.className="ia-mark-review-head";
    const heading=document.createElement("div"),title=document.createElement("h2"),sub=document.createElement("p"),close=document.createElement("button");
    title.textContent="Assessment review";sub.textContent=(row.student_name||"Student")+" · "+(row.admission_number||"No admission number")+" · "+(row.subject_name||"Unit");
    close.type="button";close.className="ia-secondary-btn";close.textContent="Close";close.addEventListener("click",()=>panel.remove());
    heading.append(title,sub);head.append(heading,close);card.append(head);
    const meta=document.createElement("div");meta.className="ia-mark-review-meta";
    [["Programme",row.program],["Block / Term",row.block],["Academic year",row.academic_year],["Assessment structure",assessment],["Submitted",dateLabel(row.submitted_at||row.created_at)],["Current status",statusOf(row)]].forEach(([label,value])=>{const item=document.createElement("div"),small=document.createElement("small"),strong=document.createElement("strong");small.textContent=label;strong.textContent=escText(value);item.append(small,strong);meta.append(item);});
    card.append(meta);
    const table=document.createElement("table"),tbody=document.createElement("tbody");
    scoreKeys.forEach(([label,value])=>{const tr=document.createElement("tr");cell(tr,label);cell(tr,value===null||value===undefined||value===""?"Not entered":value);tbody.append(tr);});
    table.append(tbody);card.append(table);
    const noteBox=document.createElement("p");noteBox.className="ia-mark-review-note";
    const missing=scoreKeys.slice(0,3).filter(([,v])=>v===null||v===undefined||v==="").map(([k])=>k);
    noteBox.textContent=missing.length?"Review note: "+missing.join(", ")+" score(s) are blank. Confirm the assessment structure before approval. Scores are shown as stored; this review does not recalculate or modify them.":"Assessment components are populated. Scores are shown as stored; this review does not recalculate or modify them.";
    card.append(noteBox);
    if(attempts.length){const h=document.createElement("h3");h.textContent="Retake history";card.append(h);const rt=document.createElement("table"),rb=document.createElement("tbody");attempts.forEach(a=>{const tr=document.createElement("tr");[a.attempt_number,a.exam_score,a.total_score,a.status].forEach(v=>cell(tr,v));rb.append(tr);});rt.append(rb);card.append(rt);}
    panel.append(card);panel.addEventListener("click",e=>{if(e.target===panel)panel.remove();});document.addEventListener("keydown",function esc(e){if(e.key==="Escape"&&panel.isConnected){panel.remove();document.removeEventListener("keydown",esc);}});
    document.body.append(panel);close.focus();
  }
  async function updateMark(id,action) {
    if(busy)return;
    const row=records.find(r=>String(r.id)===String(id));if(!row)return;
    let patch={};
    if(action==="approve") {
      if(statusOf(row)!=="pending"||row.published)return;
      if(!isCompleteForApproval(row)){notify("Approval blocked: this record needs a valid final score, grade and selected unit. Complete it in Marks Entry first.",true);return;}
      if(!confirm("Approve marks for "+(row.student_name||row.admission_number||"this student")+" — "+(row.subject_name||"this unit")+"?"))return;
      patch={approval_status:"approved",approved_by:api.user.id,approved_at:new Date().toISOString(),rejection_reason:null};
    } else if(action==="reject") {
      if(statusOf(row)!=="pending"||row.published)return;
      const reason=prompt("Enter the reason for rejecting these marks:");
      if(!reason||!reason.trim())return;
      patch={approval_status:"rejected",rejection_reason:reason.trim(),approved_by:api.user.id,approved_at:new Date().toISOString()};
    } else if(action==="publish") {
      if(statusOf(row)!=="approved"||row.published)return;
      await publishRows([row],"the selected student and unit");
      return;
    } else return;
    busy=true;
    try {
      let updateQuery=db().from("student_marks").update(patch).eq("id",row.id).eq("institution_id",tenant());
      if(action==="approve"||action==="reject")updateQuery=updateQuery.eq("approval_status","pending").eq("published",false);
      if(action==="publish")updateQuery=updateQuery.eq("approval_status","approved").eq("published",false);
      const {data:updated,error}=await updateQuery.select("id").maybeSingle();
      if(error)throw error;
      if(!updated)throw new Error("No record was updated. It may have changed already or your institution permissions do not allow this action.");
      await audit(action==="approve"?"institution_admin_approve_marks":action==="reject"?"institution_admin_reject_marks":"institution_admin_publish_marks",row,"Institution administrator "+action+"d marks.");
      notify(action==="approve"?"Marks approved.":action==="reject"?"Marks rejected.":"Result published.");
      await loadRecords();
    } catch(e) { notify("Unable to "+action+" marks: "+e.message,true); }
    finally {busy=false;}
  }
  async function bulkApproval(action) {
    if(busy)return;
    const pending=filtered("iaMASearch").filter(r=>statusOf(r)==="pending"&&!r.published);
    if(!pending.length){notify("There are no pending marks matching the current search.",true);return;}
    const incomplete=action==="approve"?pending.filter(r=>!isCompleteForApproval(r)):[];
    const eligible=action==="approve"?pending.filter(isCompleteForApproval):pending;
    if(action==="approve"&&!eligible.length){notify("Approval blocked: all "+incomplete.length+" pending record(s) are incomplete. Complete their final scores, grades and unit names first.",true);return;}
    if(!confirm(action==="approve"?"Approve "+eligible.length+" complete marks? "+incomplete.length+" incomplete record(s) will remain pending.":"Reject all "+pending.length+" pending marks for this institution?"))return;
    let reason="";
    if(action==="reject"){reason=prompt("Enter a reason for rejecting these marks:")||"";if(!reason.trim())return;}
    busy=true;
    try{
      const ids=eligible.map(r=>r.id);
      const patch=action==="approve"
        ?{approval_status:"approved",approved_by:api.user.id,approved_at:new Date().toISOString(),rejection_reason:null}
        :{approval_status:"rejected",rejection_reason:reason.trim(),approved_by:api.user.id,approved_at:new Date().toISOString()};
      const {data,error}=await db().from("student_marks").update(patch).in("id",ids).eq("institution_id",tenant()).eq("approval_status","pending").eq("published",false).select("id");
      if(error)throw error;
      const succeeded=(data||[]).length,failed=ids.length-succeeded;
      if(succeeded)await audit("institution_admin_bulk_"+action+"_marks",null,"Institution administrator bulk "+action+" of "+succeeded+" marks; "+failed+" unchanged.");
      notify(succeeded+" of "+ids.length+" marks "+(action==="approve"?"approved.":"rejected.")+(failed?" "+failed+" were not changed; review the remaining pending records.":"")+(incomplete.length?" "+incomplete.length+" incomplete record(s) were left pending.":""));
      await loadRecords();
    }catch(e){notify("Bulk "+action+" failed: "+e.message,true);}
    finally{busy=false;}
  }
  function currentPublishRows() {
    const year=$("iaPMYear")?.value||"all",intake=$("iaPMIntake")?.value||"all",program=$("iaPMProgram")?.value||"all",block=$("iaPMBlock")?.value||"all",subject=$("iaPMSubject")?.value||"all";
    return records.filter(r=>statusOf(r)==="approved"&&!r.published&&isCompleteForApproval(r)&&matches(r,"iaPMSearch")&&(year==="all"||String(r.academic_year||"")===year)&&(intake==="all"||String(r.intake_year||"")===intake)&&(block==="all"||String(r.block||"")===block)&&(subject==="all"||String(r.subject_name||"")===subject)&&(program==="all"||String(r.program||"").toLowerCase()===program.toLowerCase()||(program==="TVET"&&String(r.program||"").trim().toUpperCase()!=="KRCHN")));
  }
  async function resolveStudentEmail(key) {
    for(const column of ["admission_number","student_id"]) {
      try {const {data,error}=await db().from("consolidated_user_profiles_table").select("email").eq("institution_id",tenant()).eq(column,String(key)).limit(1).maybeSingle();if(!error&&data?.email)return String(data.email).trim();}
      catch(e){console.warn("[Institution publication] Email lookup failed",e);}
    }
    return null;
  }
  async function sendPublicationEmail(student,items) {
    const email=await resolveStudentEmail(student.admission_number||student.student_id);if(!email)return "missing";
    const safe=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    let institution={name:"Campus Nexus",primary_color:"#123B63",secondary_color:"#16A6A1",logo_url:""};
    try{
      const {data,error}=await db().from("institutions").select("name,logo_url,primary_color,secondary_color").eq("id",tenant()).maybeSingle();
      if(!error&&data)institution={...institution,...data};
    }catch(e){console.warn("[Institution publication] Institution branding lookup failed:",e?.message||e);}
    const validColor=v=>/^#[0-9a-f]{6}$/i.test(String(v||""));
    const primary=validColor(institution.primary_color)?institution.primary_color:"#123B63";
    const secondary=validColor(institution.secondary_color)?institution.secondary_color:"#16A6A1";
    const institutionName=safe(institution.name||"Campus Nexus");
    const rawLogo=String(institution.logo_url||"").trim();
    const logoUrl=/^https:\/\//i.test(rawLogo)?safe(rawLogo):"";
    const logo=logoUrl
      ? "<img src='"+logoUrl+"' width='54' height='54' alt='"+institutionName+" logo' style='display:block;width:54px;height:54px;object-fit:contain;border:0;border-radius:12px;background:#ffffff;padding:5px;margin:0 auto 12px'>"
      : "<div style='width:54px;height:54px;line-height:54px;border-radius:15px;background:#ffffff;color:"+primary+";font-size:24px;font-weight:800;text-align:center;margin:0 auto 12px'>"+safe(String(institution.name||"C").trim().charAt(0).toUpperCase())+"</div>";
    const count=items.length;
    const publishedDate=new Date().toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi",day:"numeric",month:"long",year:"numeric"});
    const subject="Your academic results are now available | "+String(student.program||"Academic results");
    const html="<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><meta name='color-scheme' content='light only'><title>Academic results published</title></head>"+
      "<body style='margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#172b42;-webkit-text-size-adjust:100%'>"+
      "<div style='display:none;max-height:0;overflow:hidden;opacity:0;color:transparent'>Your "+count+" approved academic result"+(count===1?" is":"s are")+" now available in the Campus Nexus Student Portal.</div>"+
      "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;background:#f1f5f9'><tr><td align='center' style='padding:28px 12px'>"+
      "<table role='presentation' width='600' cellpadding='0' cellspacing='0' border='0' style='width:100%;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f0'>"+
      "<tr><td align='center' style='padding:30px 24px 28px;background:"+primary+";background-image:linear-gradient(135deg,"+primary+","+secondary+");color:#ffffff'>"+
      logo+"<div style='font-size:11px;line-height:16px;letter-spacing:2px;font-weight:700;color:#dbeafe'>OFFICIAL ACADEMIC NOTIFICATION</div>"+
      "<div style='font-size:25px;line-height:32px;font-weight:800;color:#ffffff;margin-top:9px'>Your results are published</div>"+
      "<div style='font-size:14px;line-height:21px;color:#eaf4ff;margin-top:8px'>"+institutionName+"</div></td></tr>"+
      "<tr><td style='padding:30px 30px 12px'><div style='font-size:17px;line-height:25px;font-weight:700;color:#142d48'>Dear "+safe(student.student_name||"Student")+",</div>"+
      "<p style='font-size:15px;line-height:24px;color:#52657a;margin:12px 0 0'>Your institution has released your academic results. You can now securely view your published results in the Student Portal.</p></td></tr>"+
      "<tr><td style='padding:14px 30px 8px'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;background:#f8fafc;border:1px solid #e5edf5;border-radius:13px'><tr><td style='padding:18px 20px'>"+
      "<div style='font-size:11px;line-height:16px;letter-spacing:1.2px;font-weight:700;color:#64748b'>PUBLICATION SUMMARY</div>"+
      "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;font-size:14px'><tr><td style='padding:13px 0 9px;color:#64748b;border-bottom:1px solid #e2e8f0'>Programme</td><td align='right' style='padding:13px 0 9px;color:#142d48;font-weight:700;border-bottom:1px solid #e2e8f0'>"+safe(student.program)+"</td></tr>"+
      "<tr><td style='padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0'>Academic period</td><td align='right' style='padding:10px 0;color:#142d48;font-weight:700;border-bottom:1px solid #e2e8f0'>"+safe(student.block)+"</td></tr>"+
      "<tr><td style='padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0'>Academic year</td><td align='right' style='padding:10px 0;color:#142d48;font-weight:700;border-bottom:1px solid #e2e8f0'>"+safe(student.academic_year)+"</td></tr>"+
      "<tr><td style='padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0'>Units published</td><td align='right' style='padding:10px 0;border-bottom:1px solid #e2e8f0'><span style='display:inline-block;padding:5px 12px;background:#dcfce7;color:#166534;border-radius:20px;font-weight:800'>"+count+"</span></td></tr>"+
      "<tr><td style='padding:10px 0 2px;color:#64748b'>Published on</td><td align='right' style='padding:10px 0 2px;color:#142d48;font-weight:700'>"+safe(publishedDate)+"</td></tr></table></td></tr></table></td></tr>"+
      "<tr><td align='center' style='padding:22px 30px 12px'><a href='https://campusnexus.co.ke/student/' style='display:inline-block;background:"+primary+";color:#ffffff;text-decoration:none;font-size:15px;line-height:20px;font-weight:700;padding:15px 28px;border-radius:9px'>View my academic results</a>"+
      "<p style='font-size:12px;line-height:19px;color:#64748b;margin:14px 0 0'>Sign in using your usual student portal credentials.</p></td></tr>"+
      "<tr><td style='padding:20px 30px 26px'><div style='border-top:1px solid #e8eef5;padding-top:18px;font-size:13px;line-height:21px;color:#64748b'>If you believe any result is missing or incorrect, please contact your institution's academic office through the official channels.</div></td></tr>"+
      "<tr><td align='center' style='padding:21px 20px;background:#f8fafc;border-top:1px solid #e8eef5'><div style='font-size:13px;font-weight:700;color:#334b63'>"+institutionName+"</div><div style='font-size:12px;line-height:19px;color:#8291a2;margin-top:5px'>Powered by Campus Nexus</div><div style='font-size:11px;line-height:17px;color:#94a3b8;margin-top:8px'>This is an automated academic notification. Please do not reply to this email.</div></td></tr>"+
      "</table><div style='font-size:11px;line-height:17px;color:#94a3b8;padding:14px 8px'>© "+new Date().getFullYear()+" Campus Nexus · Secure academic communication</div></td></tr></table></body></html>";
    if(typeof window.sendEmailWithBrevo==="function"){const result=await window.sendEmailWithBrevo(email,subject,html);return result?.success===false?"failed":"sent";}
    const {data,error}=await db().functions.invoke("send-email",{body:{to:email,subject,html}});
    if(error||!data?.success)return "failed";return "sent";
  }
  async function publishRows(rows,label) {
    if(busy)return;rows=rows.filter(r=>statusOf(r)==="approved"&&!r.published);
    if(!rows.length){notify("No approved unpublished marks match "+label+".",true);return;}
    const invalid=rows.filter(r=>!isCompleteForApproval(r));
    if(invalid.length){notify("Publication blocked: "+invalid.length+" approved mark(s) have incomplete scores, grades or unit names. Complete them first.",true);return;}
    const retakeRows=rows.filter(r=>retakesFor(r).length>0);
    const retakeNote=retakeRows.length?"\\n\\nRetake records exist for "+retakeRows.length+" selected unit result(s). The latest retake total score and outcome will be reflected in the displayed result.":"";
    if(!await confirmResultsAction("Publish "+rows.length+" approved unit result(s) for "+label+"? Students will be able to view them."+retakeNote,"Publish student results","Publish results"))return;
    busy=true;
    try {
      const ids=rows.map(r=>r.id),publishedAt=new Date().toISOString();
      // Persist the approved effective outcome before release. Keep the complete
      // attempt-by-attempt history in student_retakes; never replace CAT/exam components.
      const updates=rows.map(async row=>{
        const attempts=retakesFor(row),latest=attempts[attempts.length-1],effective=effectiveScore(row);
        const patch={published:true,published_at:publishedAt,published_by:api.user.id,final_grade:officialGrade(row),grade:officialGrade(row)};
        if(latest){
          patch.final_score=effective;
          patch.retake_score=effective;
          patch.retake_status=String(latest.status||"").toLowerCase();
          patch.final_grade=officialGrade(row);patch.grade=officialGrade(row);
          patch.final_status=String(latest.status||"").toLowerCase();
        }
        const {data,error}=await db().from("student_marks").update(patch).eq("id",row.id).eq("institution_id",tenant()).eq("approval_status","approved").eq("published",false).select("id,admission_number,student_id,student_name,program,block,academic_year,final_score").maybeSingle();
        if(error)throw error;if(!data)throw new Error("A result was not updated; it may have changed or already been published.");
        return data;
      });
      const settled=await Promise.allSettled(updates);
      const updated=settled.filter(x=>x.status==="fulfilled").map(x=>x.value);
      const failures=settled.filter(x=>x.status==="rejected");
      if(failures.length)throw new Error(updated.length+" of "+ids.length+" results were published. "+failures.length+" failed; refresh and reconcile before retrying. First error: "+failures[0].reason.message);
      if(updated.length!==ids.length)throw new Error("Only "+updated.length+" of "+ids.length+" records were published. Refresh and review the remaining records.");
      const groups=new Map();updated.forEach(r=>{const key=String(r.admission_number||r.student_id||"");if(key){if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}});
      let sent=0,failed=0,missing=0;
      for(const group of groups.values()){
        try {const outcome=await sendPublicationEmail(group[0],group);if(outcome==="sent")sent++;else if(outcome==="missing")missing++;else failed++;}
        catch(emailError){failed++;console.warn("[Institution publication] Email notification failed:",emailError);}
      }
      await audit("institution_admin_publish_marks",null,"Institution administrator published "+updated.length+" results; email sent "+sent+", failed "+failed+", missing "+missing+".");
      notify(updated.length+" results published. Email: "+sent+" sent, "+failed+" failed, "+missing+" missing address.");
      await loadRecords();
    }catch(e){notify("Publication failed: "+e.message,true);}
    finally{busy=false;}
  }
  async function bulkPublishSelectedMarks(){
    const ids=new Set(selectedPublishMarks);
    if(!ids.size){notify("Select at least one ready result first.",true);return;}
    await publishRows(currentPublishRows().filter(r=>ids.has(String(r.id))),ids.size+" selected results");
    selectedPublishMarks.clear();paint();
  }
  async function bulkPublishFiltered(){await publishRows(currentPublishRows(),"the current institution filters");}
  async function publishStudent(key){await publishRows(currentPublishRows().filter(r=>studentPublishKey(r)===String(key)),"the selected student, intake and academic year");selectedPublishStudents.delete(String(key));paint();}
  async function publishSelectedStudents(){
    const keys=new Set(selectedPublishStudents);if(!keys.size){notify("Select at least one student to publish.",true);return;}
    await publishRows(approvedGroupRows().filter(r=>keys.has(studentPublishKey(r))&&!r.published&&isCompleteForApproval(r)),keys.size+" selected student groups");
    selectedPublishStudents.clear();paint();
  }
  async function publishQuick(scope){
    const rows=approvedGroupRows().filter(r=>!r.published&&isCompleteForApproval(r)).filter(r=>{
      if(scope==="KRCHN")return String(r.program||"").trim().toUpperCase()==="KRCHN";
      if(scope==="TVET")return String(r.program||"").trim().toUpperCase()!=="KRCHN";
      if(scope==="BLOCK"){const block=$("iaPMBlock")?.value||"all";return block!=="all"&&String(r.block||"")===block;}
      return true;
    });
    if(scope==="BLOCK"&&($("iaPMBlock")?.value||"all")==="all"){notify("Select a block / term filter before using Block Quick Publish.",true);return;}
    await publishRows(rows,scope==="all"?"all currently filtered student groups":scope+" results in the current filters");
  }
  async function unpublishRows(rows,label) {
    if(busy)return;rows=rows.filter(r=>r.published===true&&statusOf(r)==="approved");
    if(!rows.length){notify("No published approved marks match "+label+".",true);return;}
    if(!await confirmResultsAction("Unpublish "+rows.length+" result(s) for "+label+"? Students will no longer see these results.","Unpublish results","Unpublish results"))return;
    busy=true;
    try {
      const ids=rows.map(r=>r.id);
      const {data,error}=await db().from("student_marks").update({published:false,published_at:null,published_by:null}).in("id",ids).eq("institution_id",tenant()).eq("approval_status","approved").eq("published",true).select("id");
      if(error)throw error;if((data||[]).length!==ids.length)throw new Error("Only "+(data||[]).length+" of "+ids.length+" records were unpublished.");
      await audit("institution_admin_unpublish_marks",null,"Institution administrator unpublished "+ids.length+" results.");
      notify(ids.length+" results unpublished.");await loadRecords();
    }catch(e){notify("Unpublish failed: "+e.message,true);}
    finally{busy=false;}
  }
  async function unpublishMark(id){const row=records.find(r=>String(r.id)===String(id));if(row)await unpublishRows([row],"the selected student and unit");}
  async function unpublishFiltered() {
    const year=$("iaPMYear")?.value||"all",intake=$("iaPMIntake")?.value||"all",program=$("iaPMProgram")?.value||"all",block=$("iaPMBlock")?.value||"all",subject=$("iaPMSubject")?.value||"all";
    const rows=records.filter(r=>r.published===true&&statusOf(r)==="approved"&&matches(r,"iaPMSearch")&&(year==="all"||String(r.academic_year||"")===year)&&(intake==="all"||String(r.intake_year||"")===intake)&&(block==="all"||String(r.block||"")===block)&&(subject==="all"||String(r.subject_name||"")===subject)&&(program==="all"||String(r.program||"").toLowerCase()===program.toLowerCase()||(program==="TVET"&&String(r.program||"").trim().toUpperCase()!=="KRCHN")));
    await unpublishRows(rows,"the current institution filters");
  }
  async function loadControl() {
    const host=$("iaEntryControlContent");if(!host)return;
    const {data,error}=await db().from("institution_mark_entry_controls").select("id,institution_id,is_open,reason,updated_by,updated_at").eq("institution_id",tenant()).maybeSingle();
    if(error)throw error;control=data||null;renderControl();
  }
  function renderControl() {
    const host=$("iaEntryControlContent");if(!host)return;host.replaceChildren();
    const isOpen=control?!!control.is_open:false;
    const status=document.createElement("p");status.className="ia-entry-control-status";status.textContent=control?(isOpen?"Mark entry is OPEN for this institution.":"Mark entry is CLOSED for this institution."):"No institution entry-control record exists yet.";
    const reason=document.createElement("textarea");reason.id="iaEntryControlReason";reason.rows=3;reason.placeholder="Reason / notice for lecturers (optional)";reason.value=control?.reason||"";
    reason.className="ia-module-search";reason.style.width="100%";reason.style.margin="12px 0";
    const button=document.createElement("button");button.type="button";button.className=isOpen?"ia-danger-btn":"ia-primary-btn";button.textContent=isOpen?"Close mark entry":"Open mark entry";button.addEventListener("click",saveControl);
    const updated=document.createElement("small");updated.textContent=control?.updated_at?"Last updated "+dateLabel(control.updated_at):"";
    host.append(status,reason,button,updated);
  }
  async function saveControl() {
    const reason=$("iaEntryControlReason")?.value.trim()||"";
    const payload={institution_id:tenant(),is_open:!control?.is_open,reason,updated_by:api.user.id,updated_at:new Date().toISOString()};
    const q=control?db().from("institution_mark_entry_controls").update(payload).eq("id",control.id).eq("institution_id",tenant()):db().from("institution_mark_entry_controls").insert(payload);
    const {error}=await q;if(error){notify("Could not update mark-entry control: "+error.message,true);return;}
    await loadControl();notify(control?.is_open?"Mark entry is now open.":"Mark entry is now closed.");
  }
  // NCK clinical score sheets are stored separately from standard CAT/exam marks.
  // The table is tenant-scoped in both the query and database RLS policy.
  const NCK_XY_COLUMNS=["MED1","MED2","MED3","MCH1","MCH2","MCH3","MAT1","MAT2","MAT3","PEAD1","PEAD2","SURG1","SURG2","SURG3","OPD","NBU1","NBU2","THEATRE","PSYCHIATRY","RURALS","DISTRICT","SPECIAL"];
  const NCK_ASSESSMENT_COLUMNS=["ANC WARD","IMMUNIZATION ASSESSMENT","NURSING CARE","PSYCHIATRY ASSESSMENT","NBU ASSESSMENT","MIDWIFERY ASSESSMENT","WARD MANAGEMENT","MCH/FP CLINIC","PSYCHIATRY CASE STUDY","GENERAL NURSING CASE STUDY","MIDWIFERY CASE STUDY","COMMUNITY DIAGNOSIS"];
  const nckStatus=row=>String(row.approval_status||"draft").toLowerCase();
  const nckEsc=value=>String(value??"—").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  function nckColumnsFor(row){
    const subject=String(row.subject_name||"").toUpperCase()==="ASSESSMENT"?"ASSESSMENT_CASE":String(row.subject_name||"").toUpperCase();
    const configured=nckColumnConfigs.get(String(row.academic_year||"")+"::"+subject);
    return Array.isArray(configured)&&configured.length?configured:(subject==="XY_FORMS"?NCK_XY_COLUMNS:NCK_ASSESSMENT_COLUMNS);
  }
  function nckEntered(row){const scores=typeof row.scores==="string"?(()=>{try{return JSON.parse(row.scores)||{}}catch(_){return {}}})():(row.scores||{});const cols=nckColumnsFor(row);const present=Array.isArray(row.score_presence)?new Set(row.score_presence):new Set(cols.filter(k=>scores[k]!==undefined&&scores[k]!==null&&scores[k]!==""&&Number.isFinite(Number(scores[k]))&&Number(scores[k])!==0));return cols.filter(k=>present.has(k)&&Number.isFinite(Number(scores[k]))&&Number(scores[k])>=0&&Number(scores[k])<=100).length;}
  function nckComplete(row){const scores=typeof row.scores==="string"?(()=>{try{return JSON.parse(row.scores)||{}}catch(_){return {}}})():(row.scores||{});const cols=String(row.subject_name||"").toUpperCase().includes("XY")?NCK_XY_COLUMNS:NCK_ASSESSMENT_COLUMNS;const present=Array.isArray(row.score_presence)?new Set(row.score_presence):new Set(cols.filter(k=>scores[k]!==undefined&&scores[k]!==null&&scores[k]!==""&&Number.isFinite(Number(scores[k]))&&Number(scores[k])!==0));return cols.every(k=>present.has(k)&&Number.isFinite(Number(scores[k]))&&Number(scores[k])>=0&&Number(scores[k])<=100);}
  async function nckFetchAll(build,pageSize=500,maxRows=50000){const out=[];for(let from=0;from<maxRows;from+=pageSize){const {data,error}=await build().range(from,from+pageSize-1);if(error)throw error;const page=Array.isArray(data)?data:[];out.push(...page);if(page.length<pageSize)return out;}throw new Error("NCK review exceeded "+maxRows+" records. Narrow the filters.");}
  function filteredNckRecords(){
    const intake=$("iaNCKIntake")?.value||"all",sheet=$("iaNCKSheet")?.value||"all",status=$("iaNCKStatus")?.value||"pending",q=($("iaNCKSearch")?.value||"").trim().toLowerCase();
    return nckRecords.filter(r=>(intake==="all"||String(r.academic_year||"")===intake)&&(sheet==="all"||String(r.subject_name||"")===sheet)&&(status==="all"||nckStatus(r)===status)&&(!q||[r.student_name,r.admission_number,r.subject_name,r.block,r.academic_year].some(v=>String(v??"").toLowerCase().includes(q))));
  }
  function paintNck(){
    const rows=filteredNckRecords(),pending=nckRecords.filter(r=>nckStatus(r)==="pending"&&!r.published),approved=nckRecords.filter(r=>nckStatus(r)==="approved"),rejected=nckRecords.filter(r=>nckStatus(r)==="rejected"),published=nckRecords.filter(r=>r.published===true);
    [["iaNCKPending",pending.length],["iaNCKApproved",approved.length],["iaNCKRejected",rejected.length],["iaNCKPublished",published.length]].forEach(([id,v])=>{if($(id))$(id).textContent=v.toLocaleString("en-KE");});
    const fill=(id,values,label)=>{const el=$(id);if(!el)return;const old=el.value;const opts=[...new Set(values.map(v=>String(v||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));el.innerHTML='<option value="all">'+label+'</option>'+opts.map(v=>'<option value="'+nckEsc(v)+'">'+nckEsc(v)+'</option>').join("");if(opts.includes(old))el.value=old;};
    fill("iaNCKIntake",nckRecords.map(r=>r.academic_year),"All intake years");
    fill("iaNCKSheet",nckRecords.map(r=>r.subject_name),"All NCK sheets");
    const body=$("iaNCKRows");if(!body)return;
    if(!rows.length){empty("iaNCKRows",9,"No NCK score sheets match these filters.");return;}
    body.innerHTML=rows.map(r=>{
      const scores=typeof r.scores==="string"?(()=>{try{return JSON.parse(r.scores)}catch(_){return {}}})():(r.scores||{});
      const cols=nckColumnsFor(r);
      const entered=nckEntered(r);
      const status=nckStatus(r),complete=nckComplete(r),canReview=status==="pending"&&!r.published;
      const stateLabel=status.charAt(0).toUpperCase()+status.slice(1);
      return '<tr data-nck-row="'+nckEsc(r.id)+'"><td><b>'+nckEsc(r.student_name||"Student")+'</b><small>'+nckEsc(r.program||"KRCHN")+'</small></td><td>'+nckEsc(r.admission_number)+'</td><td>'+nckEsc(r.academic_year||"—")+'</td><td>'+nckEsc(r.block||"—")+'</td><td><b>'+nckEsc(r.subject_name||"NCK assessment")+'</b><small>'+entered+' / '+cols.length+' scores entered · '+nckEsc(r.graded_by||"Marker not recorded")+'</small><small>Submitted '+nckEsc(dateLabel(r.submitted_at||r.created_at))+'</small></td><td><b>'+nckEsc(r.final_score??"—")+'</b></td><td>'+nckEsc(r.grade||"—")+'</td><td><span class="ia-nck-status ia-nck-'+nckEsc(status)+'">'+nckEsc(stateLabel)+'</span></td><td><div class="ia-nck-actions"><button type="button" class="ia-secondary-btn" data-nck-view="'+nckEsc(r.id)+'">View sheet</button>'+(canReview?(complete?'<button type="button" class="ia-primary-btn" data-nck-action="approve" data-nck-id="'+nckEsc(r.id)+'">Approve</button>':'<button type="button" class="ia-secondary-btn" disabled title="Complete all required clinical areas before approval">Incomplete</button>')+'<button type="button" class="ia-danger-btn" data-nck-action="reject" data-nck-id="'+nckEsc(r.id)+'">Reject</button>':(r.published?'<small>Published</small>':''))+'</div></td></tr>';
    }).join("");
  }
  async function loadNckRecords(){
    await waitForInstitutionSession();
    const body=$("iaNCKRows");if(body){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=9;td.className="ia-approval-loading";td.textContent="Loading NCK clinical score sheets for this institution…";tr.append(td);body.replaceChildren(tr);}
    try{
      nckColumnConfigs=new Map();
      try{
        const {data:configs,error:configError}=await db().from("institution_nck_column_configs").select("intake_year,sheet_type,columns").eq("institution_id",tenant()).eq("program","KRCHN");
        if(configError)throw configError;
        (configs||[]).forEach(c=>{if(Array.isArray(c.columns)&&c.columns.length)nckColumnConfigs.set(String(c.intake_year||"")+"::"+String(c.sheet_type||"").toUpperCase(),c.columns.map(String));});
      }catch(configError){console.warn("[Institution NCK review] Custom column templates unavailable; using standard templates:",configError.message);}
      nckRecords=await nckFetchAll(()=>db().from("nck_marks").select("id,institution_id,student_id,student_name,admission_number,subject_name,block,assessment_type,scores,score_presence,final_score,grade,status,program,academic_year,approval_status,graded_by,submitted_at,submitted_by,approved_at,approved_by,rejection_reason,published,published_at,created_at,updated_at").eq("institution_id",tenant()).eq("program","KRCHN").order("submitted_at",{ascending:false,nullsFirst:false}));
      paintNck();
    }catch(error){
      console.error("[Institution NCK approval] Load failed:",error);
      if(body){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=9;td.className="ia-approval-loading";td.textContent="Unable to load NCK sheets: "+(error?.message||"Database or tenant permission error");tr.append(td);body.replaceChildren(tr);}
      throw error;
    }
  }
  function viewNckSheet(id){
    const row=nckRecords.find(r=>String(r.id)===String(id));if(!row)return;
    const scores=typeof row.scores==="string"?(()=>{try{return JSON.parse(row.scores)}catch(_){return {}}})():(row.scores||{});
    const cols=String(row.subject_name||"").toUpperCase().includes("XY")?NCK_XY_COLUMNS:NCK_ASSESSMENT_COLUMNS;
    const present=Array.isArray(row.score_presence)?new Set(row.score_presence):new Set(cols.filter(k=>scores[k]!==undefined&&scores[k]!==null&&scores[k]!==""&&Number.isFinite(Number(scores[k]))&&Number(scores[k])!==0));
    const panel=document.createElement("section");panel.className="ia-mark-review-overlay";panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");
    const card=document.createElement("div");card.className="ia-mark-review-card";card.style.maxWidth="1000px";
    const head=document.createElement("div");head.className="ia-mark-review-head";
    const heading=document.createElement("div"),title=document.createElement("h2"),sub=document.createElement("p"),close=document.createElement("button");
    title.textContent="NCK clinical score sheet";sub.textContent=(row.student_name||"Student")+" · "+(row.admission_number||"No admission number")+" · "+(row.subject_name||"Assessment");
    close.type="button";close.className="ia-secondary-btn";close.textContent="Close";close.onclick=()=>panel.remove();heading.append(title,sub);head.append(heading,close);card.append(head);
    const meta=document.createElement("div");meta.className="ia-mark-review-meta";
    [["Programme",row.program],["Intake",row.academic_year],["Block",row.block],["Assessment",row.assessment_type||row.subject_name],["Final score",row.final_score],["Grade",row.grade],["Approval status",nckStatus(row)],["Marked by",row.graded_by],["Submitted by (user ID)",row.submitted_by],["Submitted",dateLabel(row.submitted_at||row.created_at)]].forEach(([label,value])=>{const item=document.createElement("div"),small=document.createElement("small"),strong=document.createElement("strong");small.textContent=label;strong.textContent=String(value??"—");item.append(small,strong);meta.append(item);});card.append(meta);
    const wrap=document.createElement("div");wrap.style.cssText="overflow:auto;margin-top:14px";
    const table=document.createElement("table");table.className="ia-nck-score-detail";const thead=document.createElement("thead"),hr=document.createElement("tr");["Clinical assessment area","Score recorded"].forEach(v=>{const th=document.createElement("th");th.textContent=v;hr.append(th);});thead.append(hr);table.append(thead);
    const tbody=document.createElement("tbody");cols.forEach(key=>{const tr=document.createElement("tr"),a=document.createElement("td"),b=document.createElement("td");a.textContent=key;b.textContent=!present.has(key)||scores[key]===undefined||scores[key]===null||scores[key]===""?"Not entered":String(scores[key]);tr.append(a,b);tbody.append(tr);});table.append(tbody);wrap.append(table);card.append(wrap);
    if(row.rejection_reason){const note=document.createElement("p");note.className="ia-mark-review-note";note.textContent="Previous rejection reason: "+row.rejection_reason;card.append(note);}
    panel.append(card);panel.addEventListener("click",e=>{if(e.target===panel)panel.remove();});document.body.append(panel);close.focus();
  }
  async function updateNckMark(id,action){
    if(nckBusy)return;const row=nckRecords.find(r=>String(r.id)===String(id));if(!row||nckStatus(row)!=="pending"||row.published)return;
    let patch={};
    if(action==="approve"){if(!nckComplete(row)){notify("Approval blocked: complete every required clinical area first.",true);return;}if(!confirm("Approve the NCK clinical score sheet for "+(row.student_name||row.admission_number)+" — "+row.subject_name+"?"))return;patch={approval_status:"approved",approved_by:api.user.id,approved_at:new Date().toISOString(),rejection_reason:null};}
    else if(action==="reject"){const reason=prompt("Enter the reason for rejecting this NCK score sheet:");if(!reason||!reason.trim())return;patch={approval_status:"rejected",approved_by:api.user.id,approved_at:new Date().toISOString(),rejection_reason:reason.trim()};}
    else return;
    nckBusy=true;
    try{
      const {data,error}=await db().from("nck_marks").update(patch).eq("id",row.id).eq("institution_id",tenant()).eq("approval_status","pending").eq("published",false).select("id");
      if(error)throw error;if(!data?.length)throw new Error("The record was not changed. It may have been reviewed by another administrator.");
      try{await db().rpc("log_marks_security_event",{p_action:"institution_admin_nck_"+action,p_target_table:"nck_marks",p_target_id:row.id,p_description:"Institution administrator "+action+" NCK clinical score sheet.",p_status:"success",p_details:{institution_id:tenant(),subject_name:row.subject_name,academic_year:row.academic_year}});}catch(auditError){console.warn("[Institution NCK audit]",auditError);}
      notify("NCK score sheet "+(action==="approve"?"approved.":"rejected."));await loadNckRecords();
    }catch(error){notify("NCK "+action+" failed: "+error.message,true);}
    finally{nckBusy=false;}
  }
  async function bulkApproveNck(){
    if(nckBusy)return;const rows=filteredNckRecords().filter(r=>nckStatus(r)==="pending"&&!r.published&&nckComplete(r));
    if(!rows.length){notify("No pending NCK score sheets match the selected filters.",true);return;}
    if(!confirm("Approve "+rows.length+" pending NCK clinical score sheet(s) for this institution?"))return;
    nckBusy=true;
    try{
      const ids=rows.map(r=>r.id);
      const {data,error}=await db().from("nck_marks").update({approval_status:"approved",approved_by:api.user.id,approved_at:new Date().toISOString(),rejection_reason:null}).in("id",ids).eq("institution_id",tenant()).eq("approval_status","pending").eq("published",false).select("id");
      if(error)throw error;notify((data||[]).length+" of "+ids.length+" NCK score sheets approved.");await loadNckRecords();
    }catch(error){notify("Bulk NCK approval failed: "+error.message,true);}
    finally{nckBusy=false;}
  }
  async function load(view) {
    try { if(view==="entry-control")await loadControl(); else if(view==="marks"||view==="marks-approval"){await Promise.all([loadRecords(),loadNckRecords()]);} else await loadRecords(); }
    catch(e) { console.error("[Institution results]",e);notify("Unable to load "+view+": "+e.message,true); }
  }
  function bind() {
    ["iaMESearch","iaMASearch","iaPMSearch","iaMEYearFilter","iaMEProgramFilter","iaMEBlockFilter","iaMASubjectFilter","iaMABlockFilter","iaMAYearFilter","iaMAProgramFilter","iaMAIntakeFilter"].forEach(id=>$(id)?.addEventListener("input",paint));
    ["iaMEYearFilter","iaMEProgramFilter","iaMEBlockFilter","iaMASubjectFilter","iaMABlockFilter","iaMAYearFilter","iaMAProgramFilter","iaMAIntakeFilter"].forEach(id=>$(id)?.addEventListener("change",paint));
    $("iaMEExport")?.addEventListener("click",exportRegisterCsv);
    $("iaMAExport")?.addEventListener("click",exportApprovalCsv);
    ["iaPMSearch","iaPMYear","iaPMIntake","iaPMProgram","iaPMBlock","iaPMSubject"].forEach(id=>$(id)?.addEventListener(id==="iaPMSearch"?"input":"change",paint));
    document.querySelectorAll("[data-pm-program]").forEach(button=>button.addEventListener("click",()=>{const v=button.dataset.pmProgram||"all";if($("iaPMProgram"))$("iaPMProgram").value=v;paint();}));
    $("iaPMExport")?.addEventListener("click",exportPublishedCsv);
    $("iaPMPrint")?.addEventListener("click",()=>window.print());
    $("iaPMPublishFiltered")?.addEventListener("click",bulkPublishFiltered);
    $("iaPMGroupSelectAll")?.addEventListener("change",e=>{approvedGroupRows().forEach(r=>{const key=studentPublishKey(r);if(key){if(e.target.checked)selectedPublishStudents.add(key);else selectedPublishStudents.delete(key);}});paint();});
    $("iaPMPublishSelectAll")?.addEventListener("click",()=>{approvedGroupRows().forEach(r=>{const key=studentPublishKey(r);if(key)selectedPublishStudents.add(key);});paint();});
    $("iaPMDeselectAll")?.addEventListener("click",()=>{selectedPublishStudents.clear();paint();});
    $("iaPMHeaderSelectAll")?.addEventListener("click",()=>{approvedGroupRows().forEach(r=>{const key=studentPublishKey(r);if(key)selectedPublishStudents.add(key);});paint();});
    $("iaPMHeaderDeselectAll")?.addEventListener("click",()=>{selectedPublishStudents.clear();paint();});
    $("iaPMHeaderPublishAll")?.addEventListener("click",()=>publishQuick("all"));
    $("iaPMHeaderUnpublishAll")?.addEventListener("click",unpublishFiltered);
    $("iaPMPublishSelectedMarks")?.addEventListener("click",publishSelectedStudents);
    $("iaPMPublishSelectedStudents")?.addEventListener("click",publishSelectedStudents);
    $("iaPMQuickAll")?.addEventListener("click",()=>publishQuick("all"));
    $("iaPMQuickKRCHN")?.addEventListener("click",()=>publishQuick("KRCHN"));
    $("iaPMQuickTVET")?.addEventListener("click",()=>publishQuick("TVET"));
    $("iaPMQuickBlock")?.addEventListener("click",()=>publishQuick("BLOCK"));
    $("iaPMUnpublishFiltered")?.addEventListener("click",unpublishFiltered);
    $("iaMAClearFilters")?.addEventListener("click",()=>{["iaMASearch","iaMASubjectFilter","iaMABlockFilter","iaMAYearFilter","iaMAProgramFilter","iaMAIntakeFilter"].forEach(id=>{const el=$(id);if(el)el.value=id==="iaMASearch"?"":"all";});paint();});
    $("iaNCKApproveFiltered")?.addEventListener("click",bulkApproveNck);
    ["iaNCKIntake","iaNCKSheet","iaNCKStatus"].forEach(id=>$(id)?.addEventListener("change",paintNck));
    $("iaNCKSearch")?.addEventListener("input",paintNck);
    $("iaNCKRefresh")?.addEventListener("click",()=>loadNckRecords().catch(e=>notify("NCK refresh failed: "+e.message,true)));
    $("iaApproveAllPending")?.addEventListener("click",()=>bulkApproval("approve"));
    $("iaRejectAllPending")?.addEventListener("click",()=>bulkApproval("reject"));
    document.querySelectorAll("[data-marks-refresh]").forEach(b=>b.addEventListener("click",()=>load(b.dataset.marksRefresh==="control"?"entry-control":"marks")));
    document.addEventListener("click",e=>{
      const nckAction=e.target.closest("[data-nck-action]");
      if(nckAction)updateNckMark(nckAction.dataset.nckId,nckAction.dataset.nckAction);
      const nckView=e.target.closest("[data-nck-view]");
      if(nckView)viewNckSheet(nckView.dataset.nckView);
      const review=e.target.closest("[data-mark-review]");
      if(review)showMarkReview(review.dataset.markReview);
      const action=e.target.closest("[data-mark-action]");
      if(action)updateMark(action.dataset.id,action.dataset.markAction);
      const statusFilter=e.target.closest("[data-publish-status-filter]");
      if(statusFilter){publishStatusFilter=statusFilter.dataset.publishStatusFilter||"all";document.querySelectorAll("[data-publish-status-filter]").forEach(b=>b.classList.toggle("is-active",b===statusFilter));paint();}
      const publishStudentButton=e.target.closest("[data-publish-student]");
      if(publishStudentButton)publishStudent(publishStudentButton.dataset.publishStudent);
      const unpublishStudentButton=e.target.closest("[data-unpublish-student]");
      if(unpublishStudentButton)unpublishRows(approvedGroupRows().filter(r=>studentPublishKey(r)===unpublishStudentButton.dataset.unpublishStudent&&r.published),"the selected student group");
      const viewStudentButton=e.target.closest("[data-view-student]");
      if(viewStudentButton)showStudentPublishDetails(viewStudentButton.dataset.viewStudent);
      const selectStudent=e.target.closest("[data-select-publish-student]");
      if(selectStudent){if(selectStudent.checked)selectedPublishStudents.add(selectStudent.dataset.selectPublishStudent);else selectedPublishStudents.delete(selectStudent.dataset.selectPublishStudent);}
      const unpublishButton=e.target.closest("[data-unpublish-mark]");
      if(unpublishButton)unpublishMark(unpublishButton.dataset.unpublishMark);
      const nav=e.target.closest("#iaNav [data-view]");
      if(nav&&["marks-entry","marks-approval","published-marks","entry-control"].includes(nav.dataset.view))setTimeout(()=>load(nav.dataset.view),120);
    });
  }
  function wait() {
    api=window.CampusInstitutionAdmin;
    if(!api?.db||!api?.institutionId||!api?.user){setTimeout(wait,150);return;}
    bind();
    console.info("[Institution results] External results module ready for institution",api.institutionId);
    document.querySelectorAll("#iaNav [data-view]").forEach(b=>{
      const module=b.dataset.module;
      if(module&&api.modules instanceof Set&&!api.modules.has(module))b.hidden=true;
    });
    const initial=document.querySelector(".ia-view.active")?.id;
    if(initial==="view-marks-entry"||initial==="view-marks-approval"||initial==="view-published-marks"||initial==="view-entry-control")load(initial.replace("view-",""));
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",wait,{once:true});else wait();
  window.InstitutionAdminResults={refresh:()=>loadRecords(),load:loadRecords,approveAll:()=>bulkApproval("approve"),rejectAll:()=>bulkApproval("reject"),publishFiltered:bulkPublishFiltered,unpublishFiltered};
})();