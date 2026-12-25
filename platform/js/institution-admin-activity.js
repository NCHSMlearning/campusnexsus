/* Campus Nexus Institution Admin — tenant-scoped read-only activity log. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  let api = null, records = [];
  const dateLabel = value => value ? new Date(value).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short"}) : "—";
  const notify = (message,error=false) => {const host=$("iaNotice");if(!host)return;host.hidden=false;host.textContent=message;host.style.background=error?"#fff0ef":"#eaf8f2";host.style.color=error?"#a12b2b":"#16634a";};
  const detailsText = value => {if(value===null||value===undefined)return "—";if(typeof value==="string")return value;try{return JSON.stringify(value,null,2);}catch(_){return String(value);}};
  const humanize = value => String(value||"Institutional action").replace(/[_-]+/g," ").replace(/\\b\\w/g,ch=>ch.toUpperCase());
  const detailSummary = r => {
    const d=r.details&&typeof r.details==="object"?r.details:{};
    const parts=[];
    const subject=d.student_name||d.full_name||d.applicant_name||d.email||d.user_email||d.staff_name||d.institution_name||d.program_name||d.unit_name||d.title;
    if(subject)parts.push(String(subject));
    if(d.role)parts.push("Role: "+d.role);
    if(d.decision)parts.push("Decision: "+humanize(d.decision));
    if(d.enabled!==undefined)parts.push("Access: "+(d.enabled?"Enabled":"Disabled"));
    if(d.login_enabled!==undefined)parts.push("Login: "+(d.login_enabled?"Enabled":"Disabled"));
    if(d.status)parts.push("Status: "+humanize(d.status));
    if(d.reason)parts.push("Reason: "+d.reason);
    if(d.amount!==undefined)parts.push("Amount: "+d.amount);
    if(d.changes&&typeof d.changes==="object")parts.push("Changed fields: "+Object.keys(d.changes).join(", "));
    if(r.description)parts.push(r.description);
    return parts.length?parts.join(" · "):detailsText(r.details);
  };
  function filtered(){const q=($("iaActivitySearch")?.value||"").trim().toLowerCase();if(!q)return records;return records.filter(r=>[r.action,r.entity_type,r.entity_id,r.actor_name,r.actor_email,r.actor_user_id,r.module,r.target_table,r.description,detailSummary(r),detailsText(r.old_data),detailsText(r.new_data)].some(v=>String(v??"").toLowerCase().includes(q)));}
  function render(){
    const rows=filtered(),body=$("iaActivityRows");if(!body)return;
    const today=new Date().toLocaleDateString("en-CA");
    $("iaActivityTotal").textContent=records.length.toLocaleString("en-KE");
    $("iaActivityToday").textContent=records.filter(r=>r.created_at&&new Date(r.created_at).toLocaleDateString("en-CA")===today).length.toLocaleString("en-KE");
    $("iaActivityActors").textContent=new Set(records.map(r=>r.actor_user_id||r.user_id).filter(Boolean)).size.toLocaleString("en-KE");
    body.replaceChildren();
    if(!rows.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=6;td.className="ia-empty";td.textContent=records.length?"No activity matches your search.":"No activity has been recorded for this institution yet.";tr.append(td);body.append(tr);return;}
    rows.forEach(r=>{
      const tr=document.createElement("tr");
      const actor=r.actor_name||r.actor_email||r.user_email||r.actor_user_id||r.user_id||"System";
      const recordType=r.entity_type||r.target_table||r.module||"—";
      const recordId=r.entity_id||r.target_id||r.record_id||"—";
      const action=humanize(r.action||r.action_type||r.description);
      const detail=detailSummary(r);
      [dateLabel(r.created_at||r.timestamp),action,recordType,recordId,actor,detail].forEach((value,index)=>{
        const td=document.createElement("td");td.textContent=value||"—";
        if(index===5){td.style.maxWidth="420px";td.style.whiteSpace="normal";td.style.overflowWrap="anywhere";}
        if(index===4){td.style.minWidth="150px";td.style.whiteSpace="normal";}
        tr.append(td);
      });
      body.append(tr);
    });
  }
  async function load(){
    if(!api?.db||!api?.institutionId){notify("Your institution session is not ready. Please refresh the page.",true);return;}
    const body=$("iaActivityRows");if(body){body.replaceChildren();const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=6;td.className="ia-empty";td.textContent="Loading institution activity…";tr.append(td);body.append(tr);}
    try{
      const [platform,system]=await Promise.all([
        api.db.from("platform_audit_logs").select("id,actor_user_id,institution_id,action,entity_type,entity_id,details,created_at").eq("institution_id",api.institutionId).order("created_at",{ascending:false}).limit(500),
        api.db.from("audit_logs").select("id,user_id,user_email,actor_name,user_role,action_type,module,target_table,target_id,description,details,old_data,new_data,created_at,institution_id").eq("institution_id",api.institutionId).order("created_at",{ascending:false}).limit(500)
      ]);
      if(platform.error&&system.error)throw new Error(platform.error.message+"; "+system.error.message);
      const merged=[...(platform.data||[]),...(system.data||[])];
      const seen=new Set();
      records=merged.filter(r=>{const key=[r.created_at,r.action||r.action_type,r.entity_type||r.target_table,r.entity_id||r.target_id,r.actor_user_id||r.user_id].join("|");if(seen.has(key))return false;seen.add(key);return true;}).sort((a,b)=>new Date(b.created_at||b.timestamp||0)-new Date(a.created_at||a.timestamp||0)).slice(0,500);
      render();
      if(platform.error||system.error)notify("Some audit sources could not be loaded: "+[platform.error?.message,system.error?.message].filter(Boolean).join(" · "),true);
    }
    catch(error){console.error("[Institution activity]",error);notify("Unable to load institution activity: "+error.message,true);}
  }
  function exportCsv(){const rows=filtered();if(!rows.length){notify("There are no activity records to export.",true);return;}const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';const csv=[["Date & time","Action","Record type","Record ID","Actor","Details"].map(quote).join(","),...rows.map(r=>[r.created_at||r.timestamp,humanize(r.action||r.action_type||r.description),r.entity_type||r.target_table||r.module,r.entity_id||r.target_id||r.record_id,r.actor_name||r.actor_email||r.user_email||r.actor_user_id||r.user_id,detailSummary(r)].map(quote).join(","))].join("\r\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="institution-activity-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(url);}
  function wait(){api=window.CampusInstitutionAdmin;if(!api?.db||!api?.institutionId){setTimeout(wait,150);return;}$("iaActivitySearch")?.addEventListener("input",render);$("iaActivityRefresh")?.addEventListener("click",load);$("iaActivityExport")?.addEventListener("click",exportCsv);document.querySelectorAll('#iaNav [data-view="activity"]').forEach(b=>b.addEventListener("click",()=>setTimeout(load,100)));}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",wait,{once:true});else wait();
})();