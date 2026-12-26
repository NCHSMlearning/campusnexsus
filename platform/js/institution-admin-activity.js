/* Campus Nexus Institution Admin — tenant-scoped read-only activity log. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  let api = null, records = [], offset = 0, hasMore = false, loading = false;
  const dateLabel = value => value ? new Date(value).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short"}) : "—";
  const notify = (message,error=false) => {const host=$("iaActivityNotice")||$("iaNotice");if(!host){console[error?"error":"info"]("[Institution activity]",message);return;}host.hidden=false;host.textContent=message;host.style.background=error?"#fff0ef":"#eaf8f2";host.style.color=error?"#a12b2b":"#16634a";};
  const detailsText = value => {if(value===null||value===undefined)return "—";if(typeof value==="string")return value;try{return JSON.stringify(value,null,2);}catch(_){return String(value);}};
  const humanize = value => String(value||"Institutional action").replace(/[_-]+/g," ").replace(/\b\w/g,ch=>ch.toUpperCase());
  const safeValue = (key,value) => {
    if(value===null||value===undefined||value==="")return "—";
    if(/password|secret|token|national.?id|passport|phone|address|dob|birth|email|last.?login|last.?seen|ip.?address|user.?agent|uuid/i.test(key))return "[protected]";
    if(typeof value==="object")return JSON.stringify(value);
    return String(value);
  };
  const changedFields = r => {
    const before=r.old_data&&typeof r.old_data==="object"?r.old_data:{};
    const after=r.new_data&&typeof r.new_data==="object"?r.new_data:{};
    const keys=[...new Set([...Object.keys(before),...Object.keys(after)])];
    return keys.filter(k=>!["id","updated_at","created_at","institution_id","user_id","student_uuid","student_id","last_login","last_seen","last_login_at","updated_by","created_by","approved_by","reversed_by","deleted_at","ip_address","user_agent"].includes(k)&&JSON.stringify(before[k])!==JSON.stringify(after[k]))
      .slice(0,12).map(k=>humanize(k)+": "+safeValue(k,before[k])+" → "+safeValue(k,after[k]));
  };
  const detailSummary = r => {
    const d=r.details&&typeof r.details==="object"?r.details:{};
    const before=r.old_data&&typeof r.old_data==="object"?r.old_data:{};
    const after=r.new_data&&typeof r.new_data==="object"?r.new_data:{};
    const pick=(...values)=>values.find(v=>v!==undefined&&v!==null&&String(v).trim()!=="");
    const subject=pick(d.student_name,d.full_name,d.applicant_name,d.staff_name,d.institution_name,d.program_name,d.unit_name,d.title,after.student_name,before.student_name,after.full_name,before.full_name,after.name,before.name);
    const parts=[];
    if(subject)parts.push(String(subject));
    const status=pick(after.approval_status,after.status,d.status,before.approval_status,before.status);
    if(status)parts.push("Status: "+humanize(status));
    const changes=changedFields(r).filter(x=>!/^Last Activity:/i.test(x)&&!/^Updated At:/i.test(x)&&!/^Created At:/i.test(x));
    const important=changes.filter(x=>!/^Metadata:/i.test(x)).slice(0,5);
    if(important.length)parts.push(...important);
    if(d.reason)parts.push("Reason: "+String(d.reason).slice(0,180));
    if(d.amount!==undefined)parts.push("Amount: KES "+Number(d.amount).toLocaleString("en-KE"));
    if(d.program||after.program||before.program)parts.push("Programme: "+pick(d.program,after.program,before.program));
    if(d.academic_year||after.academic_year||before.academic_year)parts.push("Academic year: "+pick(d.academic_year,after.academic_year,before.academic_year));
    if(!parts.length&&r.description&&r.source!=="database_trigger")parts.push(String(r.description).slice(0,220));
    return parts.length?parts.join(" · "):"No additional details recorded";
  };
  const summarizeTransaction = rows => {
    const tables=[...new Set(rows.map(r=>r.entity_type||r.target_table||r.module).filter(Boolean))];
    const report=rows.find(r=>(r.entity_type||r.target_table)==="session_reports");
    let action;
    if(report){
      const old=report.old_data||{},next=report.new_data||{};
      const before=String(old.approval_status||old.status||"").toLowerCase(),after=String(next.approval_status||next.status||"").toLowerCase();
      action=after==="approved"&&before!=="approved"?"Session report approved":after==="reversed"?"Session report reversed":after==="rejected"?"Session report rejected":"Session report updated";
    } else {
      const primary=rows.find(r=>r.old_data&&r.new_data)||rows[0];
      action=humanize(primary.action||primary.action_type||primary.description||"Institutional action");
    }
    const primary=report||rows.find(r=>r.new_data?.student_name||r.old_data?.student_name)||rows[0];
    const summary=detailSummary(primary);
    const extras=rows.filter(r=>r!==primary).map(r=>{
      const table=r.entity_type||r.target_table||r.module||"record";
      const changes=changedFields(r);
      return humanize(table)+(changes.length?": "+changes.slice(0,4).join(", "):" updated");
    });
    return {...primary,action,entity_type:tables.join(", "),entity_id:primary.entity_id||primary.target_id||primary.record_id||"—",details:{summary,related:extras.slice(0,3)},_transaction_count:rows.length};
  };
  const category = r => {const s=String(r.entity_type||r.target_table||r.module||"").toLowerCase();if(/finance|payment|fee|invoice|receipt|transaction/.test(s))return "finance";if(/admission|application|applicant|registration/.test(s))return "admissions";if(/attendance|exam|mark|grade|assessment|timetable|course|unit|session|academic|student/.test(s))return "academic";if(/auth|user|role|permission|login|security|device|session/.test(s))return "security";return "other";};
  function filtered(){const q=($("iaActivitySearch")?.value||"").trim().toLowerCase(),mod=$("iaActivityModule")?.value||"",act=$("iaActivityAction")?.value||"",from=$("iaActivityFrom")?.value||"",to=$("iaActivityTo")?.value||"";return records.filter(r=>{const date=String(r.created_at||r.timestamp||"").slice(0,10),action=String(r.action||r.action_type||"").toLowerCase();return (!q||[r.action,r.entity_type,r.entity_id,r.actor_name,r.actor_email,r.actor_user_id,r.module,r.target_table,r.description,detailSummary(r),detailsText(r.old_data),detailsText(r.new_data)].some(v=>String(v??"").toLowerCase().includes(q)))&&(!mod||String(r.entity_type||r.target_table||r.module||"")===mod)&&(!act||action.includes(act)||({approve:action.includes("approved"),reject:action.includes("rejected"),reverse:action.includes("reversed")}[act]));}) .filter(r=>{const date=String(r.created_at||r.timestamp||"").slice(0,10);return (!from||date>=from)&&(!to||date<=to);});}
  function render(){
    const rows=filtered(),body=$("iaActivityRows");if(!body)return;
    const today=new Date().toLocaleDateString("en-CA");
    $("iaActivityTotal").textContent=records.length.toLocaleString("en-KE");
    $("iaActivityToday").textContent=records.filter(r=>r.created_at&&new Date(r.created_at).toLocaleDateString("en-CA")===today).length.toLocaleString("en-KE");
    $("iaActivityActors").textContent=new Set(records.map(r=>r.actor_user_id||r.user_id||r.user_email).filter(Boolean)).size.toLocaleString("en-KE");
    const count=fn=>records.filter(fn).length;
    $("iaActivityCritical").textContent=count(r=>/delete|reject|reverse|suspend|disable|permission|role|security/i.test(String(r.action||r.action_type||""))).toLocaleString("en-KE");
    $("iaActivityAcademic").textContent=count(r=>category(r)==="academic").toLocaleString("en-KE");
    $("iaActivityFinance").textContent=count(r=>category(r)==="finance").toLocaleString("en-KE");
    $("iaActivityAdmissions").textContent=count(r=>category(r)==="admissions").toLocaleString("en-KE");
    $("iaActivitySecurity").textContent=count(r=>category(r)==="security").toLocaleString("en-KE");
    const coverage=$("iaActivityCoverage");if(coverage)coverage.textContent="Showing "+records.length.toLocaleString("en-KE")+" recent recorded events across "+new Set(records.map(r=>r.entity_type||r.target_table||r.module).filter(Boolean)).size+" modules. Use filters to investigate.";
    body.replaceChildren();
    if(!rows.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=6;td.className="ia-empty";td.textContent=records.length?"No activity matches your search.":"No activity has been recorded for this institution yet.";tr.append(td);body.append(tr);return;}
    rows.forEach(r=>{
      const tr=document.createElement("tr");
      const actor=r.actor_name||r.actor_email||r.user_email||r.actor_user_id||r.user_id||"System";
      const recordType=r.entity_type||r.target_table||r.module||"—";
      const recordId=r.entity_id||r.target_id||r.record_id||r.details?.student_name||r.details?.full_name||"—";
      const action=humanize(r.action||r.action_type||r.description);
      const detail=(r.details&&r.details.summary?r.details.summary:detailSummary(r))+(r._transaction_count?" · "+r._transaction_count+" linked changes":"");
      [dateLabel(r.created_at||r.timestamp),action,recordType,recordId,actor,detail].forEach((value,index)=>{
        const td=document.createElement("td");td.textContent=value||"—";
        if(index===5){td.style.maxWidth="420px";td.style.whiteSpace="normal";td.style.overflowWrap="anywhere";}
        if(index===4){td.style.minWidth="150px";td.style.whiteSpace="normal";}
        tr.append(td);
      });
      body.append(tr);
    });
  }
  async function load(append=false){
    if(!api?.db||!api?.institutionId||loading)return;
    loading=true;
    const body=$("iaActivityRows");
    if(!append){offset=0;records=[];if(body){body.replaceChildren();const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=6;td.className="ia-empty";td.textContent="Loading the latest 50 important events…";tr.append(td);body.append(tr);}}
    const coverage=$("iaActivityCoverage");if(coverage)coverage.textContent="Loading the latest 50 important institutional events…";
    try{
      const result=await api.db.rpc("institution_admin_get_audit_logs",{p_institution_id:api.institutionId,p_limit:50,p_offset:offset});
      if(result.error)throw new Error("Institution audit access failed: "+result.error.message);
      const batch=result.data||[];hasMore=batch.length===50;offset+=batch.length;
      const transactional=new Map(),standalone=[];
      batch.forEach(r=>{if(r.request_id&&r.source==="database_trigger"){if(!transactional.has(r.request_id))transactional.set(r.request_id,[]);transactional.get(r.request_id).push(r);}else standalone.push(r);});
      const grouped=[...standalone,...[...transactional.values()].map(summarizeTransaction)];
      const seen=new Set(records.map(r=>[r.created_at,r.action||r.action_type,r.entity_type||r.target_table,r.entity_id||r.target_id,r.actor_user_id||r.user_id].join("|")));
      const next=grouped.filter(r=>{const key=[r.created_at,r.action||r.action_type,r.entity_type||r.target_table,r.entity_id||r.target_id,r.actor_user_id||r.user_id].join("|");if(seen.has(key))return false;seen.add(key);return true;});
      records=append?[...records,...next]:next;
      records.sort((a,b)=>new Date(b.created_at||b.timestamp||0)-new Date(a.created_at||a.timestamp||0));
      const moduleSelect=$("iaActivityModule");if(moduleSelect){const current=moduleSelect.value,modules=[...new Set(records.map(r=>r.entity_type||r.target_table||r.module).filter(Boolean))].sort();moduleSelect.replaceChildren(new Option("All modules",""),...modules.map(m=>new Option(humanize(m),m)));moduleSelect.value=current;}
      render();
      if(coverage)coverage.textContent="Showing "+records.length.toLocaleString("en-KE")+" important events. High-volume technical events are excluded; use Load more for older important activity.";
      const more=$("iaActivityLoadMore");if(more)more.hidden=!hasMore;
    }catch(error){console.error("[Institution activity]",error);if(!append)records=[];render();notify("Unable to load institution activity: "+error.message,true);}
    finally{loading=false;}
  }
  function exportCsv(){const rows=filtered();if(!rows.length){notify("There are no activity records to export.",true);return;}const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';const csv=[["Date & time","Action","Record type","Record ID","Actor","Details"].map(quote).join(","),...rows.map(r=>[r.created_at||r.timestamp,humanize(r.action||r.action_type||r.description),r.entity_type||r.target_table||r.module,r.entity_id||r.target_id||r.record_id,r.actor_name||r.actor_email||r.user_email||r.actor_user_id||r.user_id,detailSummary(r)].map(quote).join(","))].join("\r\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="institution-activity-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(url);}
  function wait(){api=window.CampusInstitutionAdmin;if(!api?.db||!api?.institutionId){if(window.__iaActivityWaitCount===undefined)window.__iaActivityWaitCount=0;if(++window.__iaActivityWaitCount>100){notify("Institution activity could not connect to the verified administrator session. Refresh the portal and try again.",true);return;}setTimeout(wait,150);return;}window.__iaActivityWaitCount=0;$("iaActivitySearch")?.addEventListener("input",render);["iaActivityModule","iaActivityAction","iaActivityFrom","iaActivityTo"].forEach(id=>$(id)?.addEventListener("change",render));$("iaActivityClear")?.addEventListener("click",()=>{["iaActivitySearch","iaActivityModule","iaActivityAction","iaActivityFrom","iaActivityTo"].forEach(id=>{if($(id))$(id).value="";});render();});$("iaActivityRefresh")?.addEventListener("click",()=>load(false));$("iaActivityLoadMore")?.addEventListener("click",()=>load(true));$("iaActivityExport")?.addEventListener("click",exportCsv);document.querySelectorAll('#iaNav [data-view="activity"]').forEach(b=>b.addEventListener("click",()=>setTimeout(load,100)));window.addEventListener("campus:institution-context-ready",()=>{api=window.CampusInstitutionAdmin;load();},{once:true});load();}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",wait,{once:true});else wait();
})();