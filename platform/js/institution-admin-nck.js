/* Tenant-scoped Institutional Admin NCK workspace. */
(() => {
"use strict";
const $=id=>document.getElementById(id);
const XY=["MED1","MED2","MED3","MCH1","MCH2","MCH3","MAT1","MAT2","MAT3","PEAD1","PEAD2","SURG1","SURG2","SURG3","OPD","NBU1","NBU2","THEATRE","PSYCHIATRY","RURALS","DISTRICT","SPECIAL"];
const ASSESS=["ANC WARD","IMMUNIZATION ASSESSMENT","NURSING CARE","PSYCHIATRY ASSESSMENT","NBU ASSESSMENT","MIDWIFERY ASSESSMENT","WARD MANAGEMENT","MCH/FP CLINIC","PSYCHIATRY CASE STUDY","GENERAL NURSING CASE STUDY","MIDWIFERY CASE STUDY","COMMUNITY DIAGNOSIS"];
let api=null,tenantId=null,records=[],selected=new Set(),columns=[],busy=false;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const notify=(m,bad=false)=>window.showNotification?.(m,bad?"error":"success");
const intake=()=>$("iaNckIntake")?.value||"",sheet=()=>$("iaNckSheetType")?.value||"XY_FORMS";
const db=()=>{if(!api?.db||!tenantId||!api?.user?.id)throw new Error("Verified institution administrator session is not ready.");return api.db;};
const key=()=>"campusnexus:nck-columns:"+tenantId+":"+intake()+":"+sheet();
const defaults=()=>sheet()==="XY_FORMS"?XY:ASSESS;
const blockFor=p=>String(p?.block||({"2024":"Block 4","2025":"Block 2","2026":"Introductory","2027":"Block 1","2028":"Block 2","2029":"Block 3","2030":"Block 4"}[intake()]||"Block 1"));
const getColumns=()=>{try{const x=JSON.parse(localStorage.getItem(key())||"null");return Array.isArray(x)&&x.length?x:defaults().slice();}catch(_){return defaults().slice();}};
const scores=r=>{if(typeof r.scores==="string"){try{return JSON.parse(r.scores)||{};}catch(_){return {};}}return r.scores&&typeof r.scores==="object"?r.scores:{};};
const values=r=>columns.map(c=>scores(r)[c]).filter(v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))).map(Number);
const mean=r=>{const a=values(r);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null;};
function status(m,bad){const e=$("iaNckStatus");if(e){e.textContent=m;e.style.color=bad?"#b42318":"#475569";}}
function stats(){
 const scored=records.map(mean).filter(v=>v!==null),average=scored.length?scored.reduce((a,b)=>a+b,0)/scored.length:0;
 const total=records.reduce((n,r)=>n+values(r).length,0),published=records.filter(r=>r.published===true).length,ordered=scored.slice().sort((a,b)=>a-b),passRate=scored.length?(scored.filter(v=>v>=60).length/scored.length*100):null;
 [["iaNckStatSheets",records.length],["iaNckStatStudents",new Set(records.map(r=>r.student_id||r.admission_number)).size],["iaNckStatAverage",scored.length?average.toFixed(1)+"%":"—"],["iaNckStatPublished",published],["iaNckStatScores",total],["iaNckStatHighest",ordered.length?ordered[ordered.length-1].toFixed(1)+"%":"—"],["iaNckStatLowest",ordered.length?ordered[0].toFixed(1)+"%":"—"],["iaNckStatPassRate",passRate===null?"—":passRate.toFixed(1)+"%"]].forEach(([id,v])=>{if($(id))$(id).textContent=String(v);});
}
function render(){
 columns=getColumns();stats();const head=$("iaNckTableHead"),body=$("iaNckTableBody");if(!head||!body)return;
 head.innerHTML="<tr><th><input type='checkbox' id='iaNckSelectAll' aria-label='Select all'></th><th>Student</th><th>Admission no.</th>"+columns.map(c=>"<th>"+esc(c)+"</th>").join("")+"<th>Mean</th><th>Publication</th></tr>";
 const q=($("iaNckSearch")?.value||"").trim().toLowerCase(),shown=records.filter(r=>!q||[r.student_name,r.admission_number,r.academic_year,r.block].some(v=>String(v||"").toLowerCase().includes(q)));
 if(!shown.length){body.innerHTML="<tr><td colspan='"+(columns.length+5)+"' class='ia-empty'>No NCK sheets found. Use Assign cohort to add eligible KRCHN students.</td></tr>";return;}
 body.innerHTML=shown.map(r=>{
  const s=scores(r),avg=mean(r),id=esc(r.id);
  return "<tr data-nck-id='"+id+"'><td><input type='checkbox' class='ia-nck-select' value='"+id+"' "+(selected.has(String(r.id))?"checked":"")+"></td><td><strong>"+esc(r.student_name||"Student")+"</strong><small>"+esc(r.program||"KRCHN")+" · "+esc(r.block||"Block not set")+"</small></td><td>"+esc(r.admission_number||"—")+"</td>"+
  columns.map(c=>"<td><input class='ia-nck-score' type='number' min='0' max='100' step='0.01' inputmode='decimal' data-column='"+esc(c)+"' aria-label='"+esc(c)+" score' value='"+esc(s[c]??"")+"' "+(r.published===true?"disabled":"")+"></td>").join("")+
  "<td><strong>"+(avg===null?"—":avg.toFixed(1)+"%")+"</strong></td><td><span class='ia-nck-pill "+(r.published?"is-published":"is-draft")+"'>"+(r.published?"Published":"Not published")+"</span></td></tr>";
 }).join("");
 $("iaNckSelectAll")?.addEventListener("change",e=>{shown.forEach(r=>{if(e.target.checked)selected.add(String(r.id));else selected.delete(String(r.id));});render();});
 body.querySelectorAll(".ia-nck-select").forEach(el=>el.addEventListener("change",()=>{if(el.checked)selected.add(el.value);else selected.delete(el.value);}));
 status(shown.length+" of "+records.length+" student sheets · "+columns.length+" clinical columns");
}
async function loadIntakes(){
 const {data,error}=await db().from("consolidated_user_profiles_table").select("intake_year").eq("institution_id",tenantId).eq("role","student").eq("program","KRCHN").not("intake_year","is",null).limit(1000);
 if(error)throw error;const years=[...new Set((data||[]).map(x=>String(x.intake_year||"").trim()).filter(Boolean))].sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
 const el=$("iaNckIntake");if(!el)return;const old=el.value;el.innerHTML=years.map(y=>"<option value='"+esc(y)+"'>"+esc(y)+" Intake</option>").join("")||"<option value=''>No KRCHN intakes found</option>";if(years.includes(old))el.value=old;
}
async function load(){
 if(busy)return;busy=true;status("Loading NCK records for this institution…");
 try{
  api=window.CampusInstitutionAdmin;tenantId=api?.institutionId;if(!tenantId)throw new Error("Institution context is not ready.");
  if(!intake()){status("No KRCHN intake is available.",true);return;}
  columns=getColumns();
  const {data,error}=await db().from("nck_marks").select("id,institution_id,student_id,student_name,admission_number,subject_name,block,assessment_type,scores,final_score,grade,status,program,academic_year,approval_status,published,published_at,created_at,updated_at").eq("institution_id",tenantId).eq("program","KRCHN").eq("academic_year",intake()).eq("subject_name",sheet()).order("student_name",{ascending:true}).limit(2000);
  if(error)throw error;records=Array.isArray(data)?data:[];render();
 }catch(e){console.error("[Institution NCK]",e);status("NCK load failed: "+e.message,true);notify("NCK load failed: "+e.message,true);}
 finally{busy=false;}
}
async function assign(){
 if(busy)return;busy=true;
 try{
  const {data,error}=await db().from("consolidated_user_profiles_table").select("user_id,student_id,full_name,admission_number,program,intake_year,block,institution_id,status").eq("institution_id",tenantId).eq("role","student").eq("program","KRCHN").eq("intake_year",intake()).limit(2000);
  if(error)throw error;const existing=new Set(records.map(r=>String(r.student_id||r.admission_number||"")));
  const missing=(data||[]).filter(p=>(p.admission_number||p.student_id)&&!existing.has(String(p.user_id||p.admission_number||"")));
  if(!missing.length){notify("All students in this intake are already assigned.");return;}
  if(!confirm("Assign "+missing.length+" KRCHN students to "+sheet()+" for "+intake()+" intake?"))return;
  const payload=missing.map(p=>({institution_id:tenantId,student_id:p.user_id||null,admission_number:p.admission_number||p.student_id||null,student_name:p.full_name||"Student",academic_year:intake(),block:blockFor(p),subject_name:sheet(),assessment_type:sheet(),program:"KRCHN",scores:{},final_score:null,status:"draft",approval_status:"draft",published:false,created_at:new Date().toISOString(),updated_at:new Date().toISOString()}));
  const {error:insertError}=await db().from("nck_marks").insert(payload);if(insertError)throw insertError;notify(payload.length+" students assigned.");busy=false;await load();
 }catch(e){status(e.message,true);notify("Cohort assignment failed: "+e.message,true);}
 finally{busy=false;}
}
async function save(){
 if(busy)return;busy=true;let saved=0;
 try{
  for(const tr of [...$("iaNckTableBody").querySelectorAll("tr[data-nck-id]")]){
   const id=tr.dataset.nckId,row=records.find(r=>String(r.id)===id);if(!row||row.published===true)continue;
   const next={...scores(row)};tr.querySelectorAll(".ia-nck-score").forEach(input=>{if(input.value==="")delete next[input.dataset.column];else next[input.dataset.column]=Number(input.value);});
   const vals=columns.map(c=>next[c]).filter(v=>v!==undefined&&v!==null&&v!==""&&Number.isFinite(Number(v))).map(Number);if(vals.some(v=>v<0||v>100))throw new Error("Clinical scores must be between 0 and 100.");
   const final=vals.length?Number((vals.reduce((a,b)=>a+b,0)/vals.length).toFixed(2)):null;
   const patch={scores:next,final_score:final,status:final===null?"pending":(final>=60?"passed":"failed"),approval_status:"approved",approved_by:api.user.id,approved_at:new Date().toISOString(),updated_at:new Date().toISOString()};
   const {data,error}=await db().from("nck_marks").update(patch).eq("id",id).eq("institution_id",tenantId).eq("published",false).select("id");if(error)throw error;if(data?.length)saved++;
  }
  notify(saved+" NCK score sheet(s) saved.");busy=false;await load();
 }catch(e){status(e.message,true);notify("Save failed: "+e.message,true);}
 finally{busy=false;}
}
async function publish(){
 const ids=[...selected];if(!ids.length){notify("Select student sheets to publish.",true);return;}
 const unsaved=[...$("iaNckTableBody").querySelectorAll("tr[data-nck-id]")].some(tr=>{if(!ids.includes(tr.dataset.nckId))return false;const row=records.find(r=>String(r.id)===tr.dataset.nckId);const saved=scores(row||{});return [...tr.querySelectorAll(".ia-nck-score")].some(input=>input.value!==(saved[input.dataset.column]===undefined||saved[input.dataset.column]===null?"":String(saved[input.dataset.column])));});
 if(unsaved){notify("Save score changes before publishing selected sheets.",true);return;}
 const eligible=records.filter(r=>ids.includes(String(r.id))&&!r.published&&mean(r)!==null);
 if(!eligible.length){notify("Selected sheets have no numeric scores or are already published.",true);return;}
 if(!confirm("Publish "+eligible.length+" NCK result(s)? Students will be able to see these marks."))return;
 busy=true;
 try{
  const {data,error}=await db().from("nck_marks").update({published:true,published_at:new Date().toISOString(),published_by:api.user.id,status:"published",approval_status:"approved",updated_at:new Date().toISOString()}).in("id",eligible.map(r=>r.id)).eq("institution_id",tenantId).eq("published",false).select("id");
  if(error)throw error;notify((data?.length||0)+" NCK result(s) published.");selected.clear();busy=false;await load();
 }catch(e){status(e.message,true);notify("Publication failed: "+e.message,true);}
 finally{busy=false;}
}
async function removeSelected(){
 const ids=[...selected];if(!ids.length){notify("Select student sheets to remove.",true);return;}
 const eligible=records.filter(r=>ids.includes(String(r.id))&&!r.published);
 if(!eligible.length){notify("Published sheets cannot be removed here.",true);return;}
 if(!confirm("Remove "+eligible.length+" selected unpublished student sheet(s) from this NCK intake?"))return;
 busy=true;try{const {data,error}=await db().from("nck_marks").delete().in("id",eligible.map(r=>r.id)).eq("institution_id",tenantId).eq("published",false).select("id");if(error)throw error;notify((data?.length||0)+" student sheet(s) removed.");selected.clear();busy=false;await load();}catch(e){status(e.message,true);notify("Removal failed: "+e.message,true);}finally{busy=false;}
}
function exportCsv(){
 const rows=[["Student","Admission number","Intake","Block","Sheet",...columns,"Mean","Published"]];
 records.forEach(r=>{const s=scores(r);rows.push([r.student_name,r.admission_number,r.academic_year,r.block,r.subject_name,...columns.map(c=>s[c]??""),mean(r)??"",r.published?"Yes":"No"]);});
 const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="NCK-"+sheet()+"-"+intake()+"-"+tenantId+".csv";a.click();URL.revokeObjectURL(url);
}
function columnsDialog(){
 const answer=prompt("Edit clinical columns, separated by commas. Existing marks are retained for matching names.",columns.join(", "));if(answer===null)return;
 const next=[...new Set(answer.split(",").map(v=>v.trim()).filter(Boolean))];if(!next.length){notify("At least one column is required.",true);return;}
 localStorage.setItem(key(),JSON.stringify(next));columns=next;render();notify("Column layout saved on this device for this institution, intake and sheet.");
}
function bind(){
 $("iaNckRefresh")?.addEventListener("click",load);$("iaNckIntake")?.addEventListener("change",()=>{selected.clear();load();});
 $("iaNckSheetType")?.addEventListener("change",()=>{selected.clear();load();});$("iaNckSearch")?.addEventListener("input",render);
 $("iaNckAssignCohort")?.addEventListener("click",assign);$("iaNckSave")?.addEventListener("click",save);
 $("iaNckPublish")?.addEventListener("click",publish);$("iaNckRemove")?.addEventListener("click",removeSelected);$("iaNckExport")?.addEventListener("click",exportCsv);
 $("iaNckColumns")?.addEventListener("click",columnsDialog);
}
async function boot(){api=window.CampusInstitutionAdmin;if(!api?.db||!api?.institutionId||!api?.user?.id){setTimeout(boot,200);return;}tenantId=api.institutionId;bind();try{await loadIntakes();await load();}catch(e){status(e.message,true);}}
window.InstitutionAdminNCK={refresh:load,load};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();