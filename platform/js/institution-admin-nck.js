/* Institutional Admin NCK workspace — follows the lecturer NCK data contract.
 * The lecturer implementation remains untouched. Every read/write is tenant + intake + block + sheet scoped.
 */
(() => {
"use strict";
const $=id=>document.getElementById(id);
const XY=["MED1","MED2","MED3","MCH1","MCH2","MCH3","MAT1","MAT2","MAT3","PEAD1","PEAD2","SURG1","SURG2","SURG3","OPD","NBU1","NBU2","THEATRE","PSYCHIATRY","RURALS","DISTRICT","SPECIAL"];
const ASSESS=["ANC WARD","IMMUNIZATION ASSESSMENT","NURSING CARE","PSYCHIATRY ASSESSMENT","NBU ASSESSMENT","MIDWIFERY ASSESSMENT","WARD MANAGEMENT","MCH/FP CLINIC","PSYCHIATRY CASE STUDY","GENERAL NURSING CASE STUDY","MIDWIFERY CASE STUDY","COMMUNITY DIAGNOSIS"];
const BLOCK_MAP={"2024":"Block 4","2025":"Block 2","2026":"Introductory","2027":"Block 1","2028":"Block 2","2029":"Block 3","2030":"Block 4"};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let api=null,tenantId=null,records=[],students=[],selected=new Set(),columns=[],busy=false;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const notify=(m,bad=false)=>{
 if(typeof window.showNotification==="function"){window.showNotification(m,bad?"error":"success");return;}
 console[bad?"error":"log"]("[NCK Admin]",m);
 let t=$("iaNckToast");if(!t){t=document.createElement("div");t.id="iaNckToast";t.setAttribute("role","status");document.body.append(t);}
 t.textContent=m;t.style.cssText="position:fixed;right:18px;bottom:18px;z-index:10080;max-width:min(420px,90vw);padding:13px 16px;border-radius:12px;font-weight:700;font-size:14px;color:#fff;box-shadow:0 10px 30px #0005;background:"+(bad?"#b42318":"#0f766e");
 clearTimeout(notify.timer);notify.timer=setTimeout(()=>t.remove(),7000);
};
// Pending sheets are still awaiting review, so scores can be added or corrected.
// Approved and published sheets are locked.
const locked=r=>r.published===true||String(r.approval_status||"draft").toLowerCase()==="approved";
// Typed but unsaved scores, so searching or selecting does not discard them.
const drafts=new Map(),draftKey=(id,column)=>id+"|"+column;
const intake=()=>$("iaNckIntake")?.value||"",sheet=()=>{const v=$("iaNckSheetType")?.value||"XY_FORMS";return v==="ASSESSMENT"?"ASSESSMENT_CASE":v;};
const block=()=>BLOCK_MAP[intake()]||"Block 1";
const db=()=>{if(!api?.db||!tenantId||!api?.user?.id)throw new Error("Verified institution administrator session is not ready.");return api.db;};
const key=()=>"campusnexus:nck-columns:"+tenantId+":"+intake()+":"+sheet();
const defaults=()=>sheet()==="XY_FORMS"?XY:ASSESS;
const getColumns=()=>{try{const x=JSON.parse(localStorage.getItem(key())||"null");return Array.isArray(x)&&x.length?x:defaults().slice();}catch(_){return defaults().slice();}};
const parseScores=r=>{if(typeof r?.scores==="string"){try{return JSON.parse(r.scores)||{};}catch(_){return {};}}return r?.scores&&typeof r.scores==="object"?r.scores:{};};
const enteredColumns=(r,cols=columns)=>{const raw=parseScores(r),list=Array.isArray(r?.score_presence)?r.score_presence:cols.filter(c=>raw[c]!==undefined&&raw[c]!==null&&raw[c]!==""&&Number.isFinite(Number(raw[c]))&&Number(raw[c])!==0);return new Set(list.map(String));};
const scoreValues=(r,cols=columns)=>{const raw=parseScores(r),present=enteredColumns(r,cols);return cols.filter(c=>present.has(c)).map(c=>Number(raw[c])).filter(Number.isFinite);};
const mean=(r,cols=columns)=>{const a=scoreValues(r,cols);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null;};
const grade=n=>n>=80?"A":n>=75?"A-":n>=70?"B+":n>=65?"B":n>=60?"B-":n>=55?"C+":n>=50?"C":n>=45?"C-":n>=40?"D+":n>=35?"D":"E";
function status(m,bad){const e=$("iaNckStatus");if(e){e.textContent=m;e.style.color=bad?"#b42318":"#475569";}}
function setBusy(v){busy=v;["iaNckRefresh","iaNckAssignCohort","iaNckSave","iaNckPublish","iaNckRemove","iaNckExport","iaNckColumns"].forEach(id=>{const e=$(id);if(e)e.disabled=v;});}
function stats(){
 const vals=records.map(r=>mean(r)).filter(v=>v!==null),avg=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:0;
 const total=records.reduce((n,r)=>n+scoreValues(r).length,0),published=records.filter(r=>r.published===true).length,ordered=vals.slice().sort((a,b)=>a-b);
 const pass=vals.length?vals.filter(v=>v>=60).length/vals.length*100:null;
 [["iaNckStatSheets",records.length],["iaNckStatStudents",new Set(records.map(r=>r.student_id||r.admission_number)).size],["iaNckStatAverage",vals.length?avg.toFixed(1)+"%":"—"],["iaNckStatPublished",published],["iaNckStatScores",total],["iaNckStatHighest",ordered.length?ordered.at(-1).toFixed(1)+"%":"—"],["iaNckStatLowest",ordered.length?ordered[0].toFixed(1)+"%":"—"],["iaNckStatPassRate",pass===null?"—":pass.toFixed(1)+"%"]].forEach(([id,v])=>{if($(id))$(id).textContent=String(v);});
}
function render(){
 columns=getColumns();stats();analytics();const head=$("iaNckTableHead"),body=$("iaNckTableBody");if(!head||!body)return;
 head.innerHTML="<tr><th><input type='checkbox' id='iaNckSelectAll' aria-label='Select all'></th><th>Student</th><th>Admission no.</th>"+columns.map(c=>"<th>"+esc(c)+"</th>").join("")+"<th>Mean</th><th>Grade</th><th>Status</th><th>Publication</th></tr>";
 const q=($("iaNckSearch")?.value||"").trim().toLowerCase();
 const shown=records.filter(r=>!q||[r.student_name,r.admission_number,r.academic_year,r.block,r.status,r.approval_status].some(v=>String(v||"").toLowerCase().includes(q)));
 if(!shown.length){body.innerHTML="<tr><td colspan='"+(columns.length+7)+"' class='ia-empty'>No NCK sheets found for "+esc(intake())+" · "+esc(block())+" · "+esc(sheet())+". Use Assign cohort to add approved KRCHN students.</td></tr>";return;}
 body.innerHTML=shown.map(r=>{
  const s=parseScores(r),avg=mean(r),id=esc(r.id),published=r.published===true;
  return "<tr data-nck-id='"+id+"'><td><input type='checkbox' class='ia-nck-select' value='"+id+"' "+(selected.has(String(r.id))?"checked":"")+"></td><td><strong>"+esc(r.student_name||"Student")+"</strong><small>"+esc(r.program||"KRCHN")+" · "+esc(r.block||"Block not set")+"</small></td><td>"+esc(r.admission_number||"—")+"</td>"+
  columns.map(c=>"<td><input class='ia-nck-score' type='number' min='0' max='100' step='0.01' inputmode='decimal' data-column='"+esc(c)+"' aria-label='"+esc(c)+" score' value='"+esc(drafts.has(draftKey(r.id,c))?drafts.get(draftKey(r.id,c)):enteredColumns(r,columns).has(c)?s[c]:"")+"' "+(locked(r)?"disabled":"")+"></td>").join("")+
  "<td><strong>"+(avg===null?"—":avg.toFixed(1)+"%")+"</strong></td><td>"+(avg===null?"—":grade(avg))+"</td><td>"+esc(r.status||r.approval_status||"draft")+"</td><td><span class='ia-nck-pill "+(published?"is-published":"is-draft")+"'>"+(published?"Published":"Not published")+"</span></td></tr>";
 }).join("");
 $("iaNckSelectAll")?.addEventListener("change",e=>{shown.forEach(r=>{if(e.target.checked)selected.add(String(r.id));else selected.delete(String(r.id));});render();});
 body.querySelectorAll(".ia-nck-score").forEach(el=>el.addEventListener("input",()=>drafts.set(draftKey(el.closest("tr").dataset.nckId,el.dataset.column),el.value)));
 body.querySelectorAll(".ia-nck-select").forEach(el=>el.addEventListener("change",()=>{if(el.checked)selected.add(el.value);else selected.delete(el.value);}));
 status(shown.length+" of "+records.length+" sheets · "+intake()+" · "+block()+" · "+sheet()+" · "+columns.length+" clinical columns");
}
async function fetchAllPages(buildQuery,pageSize=500,maxRows=50000){const out=[];for(let from=0;from<maxRows;from+=pageSize){const {data,error}=await buildQuery().range(from,from+pageSize-1);if(error)throw error;const page=Array.isArray(data)?data:[];out.push(...page);if(page.length<pageSize)return out;}throw new Error("The result set exceeded "+maxRows+" rows. Narrow the cohort filters before continuing.");}
async function loadIntakes(){
 const data=await fetchAllPages(()=>db().from("consolidated_user_profiles_table").select("intake_year").eq("institution_id",tenantId).eq("role","student").eq("program","KRCHN").eq("status","approved").not("intake_year","is",null).order("intake_year",{ascending:false}));
 const years=[...new Set(data.map(x=>String(x.intake_year||"").trim()).filter(Boolean))].sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
 const el=$("iaNckIntake");if(!el)return;const old=el.value;el.innerHTML=years.map(y=>"<option value='"+esc(y)+"'>"+esc(y)+" Intake</option>").join("")||"<option value=''>No approved KRCHN intakes found</option>";if(years.includes(old))el.value=old;
}
// reload() is also used after saving, while the buttons are still busy.
async function reload(){
 status("Loading tenant-scoped NCK records…");
 try{
  api=window.CampusInstitutionAdmin;tenantId=api?.institutionId;if(!tenantId)throw new Error("Institution context is not ready.");
  if(!intake()){records=[];render();status("No approved KRCHN intake is available.",true);return;}
  await loadSavedColumns();
  const data=await fetchAllPages(()=>db().from("nck_marks").select("*").eq("institution_id",tenantId).eq("program","KRCHN").eq("academic_year",intake()).eq("block",block()).eq("subject_name",sheet()).order("student_name",{ascending:true}));
  records=data;selected.clear();render();
 }catch(e){console.error("[Institution NCK]",e);status("NCK load failed: "+e.message,true);notify("NCK load failed: "+e.message,true);}
}
// A change of intake or sheet made while loading is run afterwards, not dropped.
let loadAgain=false;
async function load(){
 if(busy){loadAgain=true;return;}setBusy(true);
 try{do{loadAgain=false;await reload();}while(loadAgain);}finally{setBusy(false);}
}
async function resolveUserId(p){
 const candidate=String(p?.user_id||"").trim();if(UUID.test(candidate))return candidate;
 const adm=String(p?.admission_number||p?.student_id||"").trim();if(!adm)return null;
 const {data,error}=await db().from("consolidated_user_profiles_table").select("user_id").eq("institution_id",tenantId).eq("program","KRCHN").eq("admission_number",adm).limit(2);
 if(error)throw error;
 const valid=(data||[]).map(x=>String(x.user_id||"")).filter(x=>UUID.test(x));
 return valid.length===1?valid[0]:null;
}
async function assign(){
 if(busy)return;setBusy(true);
 try{
  students=await fetchAllPages(()=>db().from("consolidated_user_profiles_table").select("user_id,student_id,full_name,admission_number,program,intake_year,institution_id,status,role").eq("institution_id",tenantId).eq("role","student").eq("program","KRCHN").eq("intake_year",intake()).eq("status","approved").order("full_name",{ascending:true}));
  if(!students.length){notify("No approved KRCHN students found for this intake.",true);return;}
  const existingByAdmission=new Set(records.map(r=>String(r.admission_number||"").trim().toUpperCase()).filter(Boolean));
  const existingByUser=new Set(records.map(r=>String(r.student_id||"").trim()).filter(Boolean));
  const missing=students.filter(p=>{
   const adm=String(p.admission_number||p.student_id||"").trim().toUpperCase();
   return !(adm&&existingByAdmission.has(adm))&&!(p.user_id&&existingByUser.has(String(p.user_id)));
  });
  if(!missing.length){notify("All approved students in this intake already have a sheet for this block and NCK section.");return;}
  if(!confirm("Assign "+missing.length+" approved KRCHN students to "+sheet()+" · "+block()+" · "+intake()+" intake?"))return;
  let inserted=0,skipped=0,failed=[];
  for(const p of missing){
   try{
    const userId=await resolveUserId(p),adm=String(p.admission_number||p.student_id||"").trim();
    if(!adm){skipped++;failed.push((p.full_name||"Student")+": admission number is required by the NCK marks table");continue;}
    if(!userId){skipped++;failed.push((p.full_name||adm||"Student")+": valid profile user_id not found");continue;}
    const row={student_id:userId,institution_id:tenantId,student_name:p.full_name||"Unknown",admission_number:adm||null,subject_name:sheet(),block:block(),assessment_type:sheet(),scores:{},score_presence:[],cat1_score:null,cat2_score:null,exam_score:null,final_score:null,grade:null,status:"pending",graded_by:null,academic_year:intake(),program:"KRCHN",created_at:new Date().toISOString(),updated_at:new Date().toISOString(),published:false,published_at:null,published_by:null,approval_status:"draft",approved_by:null,approved_at:null,rejection_reason:null,submitted_at:null,submitted_by:null};
    const {error:insertError}=await db().from("nck_marks").insert([row]);if(insertError){if(/duplicate|unique/i.test(insertError.message||"")){skipped++;continue;}throw insertError;}inserted++;
   }catch(e){failed.push((p.full_name||p.admission_number||"Student")+": "+e.message);}
  }
  notify(inserted+" sheets assigned; "+skipped+" skipped; "+failed.length+" failed.",failed.length>0);
  if(failed.length)console.warn("[NCK cohort assignment issues]",failed);
  await reload();
 }catch(e){status("Cohort assignment failed: "+e.message,true);notify("Cohort assignment failed: "+e.message,true);}
 finally{setBusy(false);}
}
async function save(){
 if(busy)return;const edited=records.filter(r=>columns.some(c=>drafts.has(draftKey(r.id,c))));
 if(!edited.length){notify("No score changes to save. Type a score first.");return;}
 setBusy(true);status("Saving scores…");
 let saved=0,skipped=0,failed=[];
 try{
  for(const row of edited){
   const id=String(row.id);if(locked(row)){skipped++;continue;}
   try{
    const rawOriginal=parseScores(row),present=enteredColumns(row,columns),original={};columns.forEach(c=>{if(present.has(c))original[c]=rawOriginal[c];});const next={...original};
    columns.forEach(c=>{if(!drafts.has(draftKey(id,c)))return;const v=drafts.get(draftKey(id,c));if(v==="")delete next[c];else next[c]=Number(v);});
    const clear=()=>columns.forEach(c=>drafts.delete(draftKey(id,c)));
    const changed=columns.some(c=>String(next[c]??"")!==String(original[c]??""));if(!changed){clear();skipped++;continue;}
    const numeric=columns.map(c=>next[c]).filter(v=>v!==null&&v!==undefined&&v!=="").map(Number).filter(Number.isFinite);
    if(numeric.some(v=>v<0||v>100))throw new Error("Scores must be between 0 and 100.");
    const vals=numeric;
    const avg=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:0,final=vals.length?Math.round(avg*10)/10:null,now=new Date().toISOString();
    const resolvedStudentId=UUID.test(String(row.student_id||""))?row.student_id:await resolveUserId(row);if(!resolvedStudentId)throw new Error("Student profile user_id could not be verified; refresh the cohort before saving.");
    const patch={student_id:resolvedStudentId,institution_id:tenantId,student_name:row.student_name||"Unknown",admission_number:row.admission_number||null,subject_name:sheet(),block:block(),assessment_type:row.assessment_type||sheet(),scores:next,score_presence:columns.filter(c=>next[c]!==undefined),cat1_score:row.cat1_score??null,cat2_score:row.cat2_score??null,exam_score:row.exam_score??null,final_score:final,grade:vals.length?grade(avg):null,status:vals.length?(avg>=60?"passed":"failed"):"pending",graded_by:api.user.full_name||api.user.name||api.user.email||"Institution Administrator",academic_year:intake(),program:"KRCHN",updated_at:now,approval_status:"pending",approved_by:null,approved_at:null,published:false,published_at:null,published_by:null,rejection_reason:null,submitted_at:now,submitted_by:api.user.id};
    const {data,error}=await db().from("nck_marks").update(patch).eq("id",id).eq("institution_id",tenantId).eq("academic_year",intake()).eq("block",block()).eq("subject_name",sheet()).eq("published",false).select("id");
    if(error)throw error;if(!data?.length)throw new Error("Record was not updated; it may have been published or is outside this institution.");
    clear();saved++;
   }catch(e){failed.push((row.student_name||id)+": "+e.message);}
  }
  notify(saved+" score sheets saved and submitted for institutional review; "+skipped+" skipped; "+failed.length+" failed.",failed.length>0);
  if(failed.length)console.error("[NCK save errors]",failed);
  await reload();
 }catch(e){status("Save failed: "+e.message,true);notify("Save failed: "+e.message,true);}
 finally{setBusy(false);}
}
async function publish(){
 const ids=[...selected];if(!ids.length){notify("Select student sheets to publish.",true);return;}
 const body=$("iaNckTableBody");
 const unsaved=[...body.querySelectorAll("tr[data-nck-id]")].some(tr=>{if(!ids.includes(tr.dataset.nckId))return false;const row=records.find(r=>String(r.id)===tr.dataset.nckId),saved=parseScores(row||{});return [...tr.querySelectorAll(".ia-nck-score")].some(input=>input.value!==(saved[input.dataset.column]===undefined||saved[input.dataset.column]===null?"":String(saved[input.dataset.column])));});
 if(unsaved){notify("Save score changes before publishing selected sheets.",true);return;}
 const eligible=records.filter(r=>ids.includes(String(r.id))&&!r.published&&String(r.approval_status||"draft").toLowerCase()==="approved"&&columns.every(c=>{const v=parseScores(r)[c];return v!==undefined&&v!==null&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=100;}));
 if(!eligible.length){notify("Select approved, fully completed and unpublished sheets. Save changes and complete institutional review before publishing.",true);return;}
 if(!confirm("Publish "+eligible.length+" NCK result(s) for student portals?"))return;
 setBusy(true);
 try{
  const now=new Date().toISOString(),{data,error}=await db().from("nck_marks").update({published:true,published_at:now,published_by:api.user.id,status:"published",approval_status:"approved",approved_by:api.user.id,approved_at:now,updated_at:now}).in("id",eligible.map(r=>r.id)).eq("institution_id",tenantId).eq("academic_year",intake()).eq("block",block()).eq("subject_name",sheet()).eq("published",false).select("id");
  if(error)throw error;const count=data?.length||0;notify(count+" NCK result(s) published.");selected.clear();await reload();
 }catch(e){status("Publication failed: "+e.message,true);notify("Publication failed: "+e.message,true);}
 finally{setBusy(false);}
}
async function removeSelected(){
 const ids=[...selected];if(!ids.length){notify("Select student sheets to remove.",true);return;}
 const eligible=records.filter(r=>ids.includes(String(r.id))&&!r.published);
 if(!eligible.length){notify("Published sheets cannot be removed.",true);return;}
 if(!confirm("Remove "+eligible.length+" selected unpublished sheets? This cannot be undone."))return;
 setBusy(true);try{const {data,error}=await db().from("nck_marks").delete().in("id",eligible.map(r=>r.id)).eq("institution_id",tenantId).eq("academic_year",intake()).eq("block",block()).eq("subject_name",sheet()).eq("published",false).select("id");if(error)throw error;notify((data?.length||0)+" unpublished sheets removed.");selected.clear();await reload();}catch(e){status(e.message,true);notify("Removal failed: "+e.message,true);}finally{setBusy(false);}
}
function exportCsv(){
 const rows=[["Student","Admission number","Intake","Block","Sheet",...columns,"Mean","Grade","Result status","Approval","Published"]];
 records.forEach(r=>{const avg=mean(r),raw=parseScores(r),present=enteredColumns(r,columns);rows.push([r.student_name,r.admission_number,r.academic_year,r.block,r.subject_name,...columns.map(c=>present.has(c)?raw[c]:""),avg===null?"":avg.toFixed(1),avg===null?"":grade(avg),r.status,r.approval_status,r.published?"Yes":"No"]);});
 const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="NCK-"+sheet()+"-"+intake()+"-"+block().replace(/\s+/g,"-")+".csv";a.click();URL.revokeObjectURL(url);
}
async function persistColumns(next){
 const clean=[...new Set(next.map(v=>String(v||"").trim()).filter(Boolean))];
 if(!clean.length)throw new Error("At least one clinical column is required.");
 if(clean.length>60)throw new Error("A sheet can contain at most 60 clinical columns.");
 if(clean.some(v=>v.length>80))throw new Error("Column names must be 80 characters or fewer.");
 const payload={institution_id:tenantId,program:"KRCHN",intake_year:intake(),sheet_type:sheet(),columns:clean,updated_by:api.user.id,updated_at:new Date().toISOString()};
 const {error}=await db().from("institution_nck_column_configs").upsert(payload,{onConflict:"institution_id,program,intake_year,sheet_type"});
 if(error)throw error;
 try{localStorage.setItem(key(),JSON.stringify(clean));}catch(_){}
 columns=clean;render();
}
async function loadSavedColumns(){
 const {data,error}=await db().from("institution_nck_column_configs").select("columns").eq("institution_id",tenantId).eq("program","KRCHN").eq("intake_year",intake()).eq("sheet_type",sheet()).maybeSingle();
 if(error)throw error;
 if(Array.isArray(data?.columns)&&data.columns.length){columns=data.columns.map(String);try{localStorage.setItem(key(),JSON.stringify(columns));}catch(_){}}
 else{columns=defaults().slice();try{localStorage.setItem(key(),JSON.stringify(columns));}catch(_){}}
}
function columnsDialog(){
 let draft=columns.slice();
 const overlay=document.createElement("div");overlay.className="ia-nck-column-overlay";
 overlay.innerHTML="<section class='ia-nck-column-dialog' role='dialog' aria-modal='true' aria-labelledby='iaNckColumnTitle'><header><div><h2 id='iaNckColumnTitle'>Manage clinical columns</h2><p>Changes apply to this institution, intake and NCK sheet.</p></div><button type='button' data-close aria-label='Close'>×</button></header><div class='ia-nck-column-list' data-list></div><div class='ia-nck-column-add'><input data-new maxlength='80' placeholder='New clinical area name' aria-label='New clinical area name'><button type='button' data-add>Add column</button></div><footer><span data-count></span><button type='button' data-reset>Restore standard template</button><button type='button' data-cancel>Cancel</button><button type='button' data-save>Save changes</button></footer><p class='ia-nck-column-note'>Removing or renaming a column changes the active sheet layout only. Previously saved scores remain in the database and are not automatically erased.</p></section>";
 const style=document.createElement("style");style.textContent=".ia-nck-column-overlay{position:fixed;inset:0;z-index:10050;background:rgba(8,20,37,.58);display:grid;place-items:center;padding:16px}.ia-nck-column-dialog{width:min(620px,100%);max-height:min(86vh,760px);overflow:auto;background:#fff;color:#172b43;border-radius:18px;padding:20px;box-shadow:0 24px 80px rgba(0,0,0,.28)}.ia-nck-column-dialog header,.ia-nck-column-dialog footer{display:flex;align-items:center;justify-content:space-between;gap:12px}.ia-nck-column-dialog h2{margin:0;font-size:20px}.ia-nck-column-dialog p{margin:5px 0 0;color:#64748b;font-size:13px}.ia-nck-column-dialog header button{border:0;background:#eef2f7;border-radius:9px;font-size:23px;width:36px;height:36px}.ia-nck-column-list{display:grid;gap:8px;margin:18px 0}.ia-nck-column-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto auto;gap:6px;align-items:center}.ia-nck-column-row input{min-width:0;width:100%;padding:10px;border:1px solid #d8e1ea;border-radius:9px}.ia-nck-column-row button,.ia-nck-column-add button,.ia-nck-column-dialog footer button{border:1px solid #d8e1ea;background:#f8fafc;color:#1e293b;border-radius:9px;padding:9px 11px;font-weight:700}.ia-nck-column-add{display:flex;gap:8px}.ia-nck-column-add input{flex:1;min-width:0;padding:10px;border:1px solid #d8e1ea;border-radius:9px}.ia-nck-column-dialog footer{margin-top:16px;justify-content:flex-end;flex-wrap:wrap}.ia-nck-column-dialog footer [data-count]{margin-right:auto;color:#64748b;font-size:12px}.ia-nck-column-dialog [data-save]{background:var(--cn-institution-primary,#0c1445);border-color:var(--cn-institution-primary,#0c1445);color:#fff}.ia-nck-column-note{padding:10px;background:#f8fafc;border-radius:9px}@media(max-width:480px){.ia-nck-column-dialog{padding:14px}.ia-nck-column-row{grid-template-columns:minmax(0,1fr) repeat(4,auto)}.ia-nck-column-row button{padding:8px 9px;font-size:12px}}";
 document.head.append(style);document.body.append(overlay);
 const list=overlay.querySelector("[data-list]"),count=overlay.querySelector("[data-count]"),input=overlay.querySelector("[data-new]");
 const close=()=>{overlay.remove();style.remove();};
 const draw=()=>{list.replaceChildren();draft.forEach((name,index)=>{const row=document.createElement("div");row.className="ia-nck-column-row";const field=document.createElement("input");field.value=name;field.maxLength=80;field.setAttribute("aria-label","Column "+(index+1)+" name");field.addEventListener("change",()=>{const value=field.value.trim();if(value)draft[index]=value;else field.value=draft[index];});const button=(label,title,fn,disabled=false)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.title=title;b.disabled=disabled;b.addEventListener("click",fn);return b;};row.append(field,button("↑","Move up",()=>{if(index){[draft[index-1],draft[index]]=[draft[index],draft[index-1]];draw();}},index===0),button("↓","Move down",()=>{if(index<draft.length-1){[draft[index+1],draft[index]]=[draft[index],draft[index+1]];draw();}},index===draft.length-1),button("✎","Rename",()=>{field.focus();field.select();}),button("×","Remove column",()=>{if(!confirm("Remove '"+draft[index]+"' from this sheet layout? Existing saved scores will remain stored."))return;draft.splice(index,1);draw();}));list.append(row);});count.textContent=draft.length+" columns · "+intake()+" · "+sheet();};
 overlay.querySelector("[data-close]").addEventListener("click",close);overlay.querySelector("[data-cancel]").addEventListener("click",close);overlay.querySelector("[data-reset]").addEventListener("click",()=>{if(!confirm("Restore the standard "+sheet()+" clinical columns for this intake? Your saved marks will not be deleted."))return;draft=defaults().slice();draw();});
 overlay.querySelector("[data-add]").addEventListener("click",()=>{const value=input.value.trim();if(!value)return;if(draft.some(x=>x.toLowerCase()===value.toLowerCase())){notify("That column already exists.",true);return;}if(draft.length>=60){notify("Maximum 60 columns.",true);return;}draft.push(value);input.value="";draw();});
 input.addEventListener("keydown",e=>{if(e.key==="Enter")overlay.querySelector("[data-add]").click();});
 overlay.querySelector("[data-save]").addEventListener("click",async()=>{const fields=[...list.querySelectorAll("input")];fields.forEach((field,index)=>{if(draft[index]!==undefined)draft[index]=field.value.trim();});const names=draft.map(x=>String(x).trim());if(names.some(x=>!x)){notify("Column names cannot be blank.",true);return;}if(new Set(names.map(x=>x.toLowerCase())).size!==names.length){notify("Column names must be unique.",true);return;}const b=overlay.querySelector("[data-save]");b.disabled=true;b.textContent="Saving…";try{await persistColumns(names);notify("NCK clinical columns saved for this institution and sheet.");close();}catch(e){b.disabled=false;b.textContent="Save changes";notify("Could not save columns: "+e.message,true);}});
 draw();
}

function analytics(){
 const vals=records.map(r=>mean(r)).filter(v=>v!==null),pass=vals.filter(v=>v>=60).length,fail=vals.filter(v=>v<60).length,complete=records.filter(r=>columns.every(c=>enteredColumns(r,columns).has(c))).length;
 const stats=columns.map(c=>{const a=records.filter(r=>enteredColumns(r,columns).has(c)).map(r=>Number(parseScores(r)[c])).filter(Number.isFinite);return {name:c,count:a.length,avg:a.length?a.reduce((x,y)=>x+y,0)/a.length:0};}).filter(x=>x.count).sort((a,b)=>b.avg-a.avg);
 const host=$("iaNckAnalytics");if(!host)return;const bar=x=>"<div class='ia-nck-bar-row'><span>"+esc(x.name)+"</span><div><i style='width:"+Math.max(0,Math.min(100,x.avg))+"%'></i></div><b>"+x.avg.toFixed(1)+"%</b></div>";
 host.innerHTML="<div class='ia-nck-insight-grid'><article><small>Pass rate</small><strong>"+(vals.length?(pass/vals.length*100).toFixed(1)+"%":"—")+"</strong><span>"+pass+" passing · "+fail+" below 60%</span></article><article><small>Assessment completion</small><strong>"+(records.length?(complete/records.length*100).toFixed(1)+"%":"—")+"</strong><span>"+complete+" fully scored · "+(records.length-complete)+" incomplete</span></article><article><small>Awaiting publication</small><strong>"+records.filter(r=>!r.published&&mean(r)!==null).length+"</strong><span>Scored sheets not yet published</span></article><article><small>Not yet assessed</small><strong>"+records.filter(r=>mean(r)===null).length+"</strong><span>Students without recorded marks</span></article></div><div class='ia-nck-analysis-columns'><div class='ia-nck-analysis-card'><h3>Strongest clinical areas</h3>"+(stats.length?stats.slice(0,4).map(bar).join(""):"No scored areas yet.")+"</div><div class='ia-nck-analysis-card'><h3>Areas needing attention</h3>"+(stats.length?stats.slice(-4).reverse().map(bar).join(""):"No scored areas yet.")+"</div></div><div class='ia-nck-analysis-card' style='margin-top:12px'><h3>Performance distribution</h3><div class='ia-nck-distribution'>"+[["A · 80–100",vals.filter(v=>v>=80).length],["B · 60–79",vals.filter(v=>v>=60&&v<80).length],["Below 60",fail],["No mark",records.length-vals.length]].map(([n,v])=>"<div><strong>"+v+"</strong><span>"+n+"</span><i style='width:"+(records.length?v/records.length*100:0)+"%'></i></div>").join("")+"</div></div>";
}
function consolidatedRows(){return records.map(r=>{const raw=parseScores(r),present=enteredColumns(r,columns),scores={};columns.forEach(c=>{if(present.has(c))scores[c]=raw[c];});const a=scoreValues(r,columns),avg=a.length?a.reduce((x,y)=>x+y,0)/a.length:null;return {r,scores,avg,grade:avg===null?"":grade(avg)};}).sort((a,b)=>String(a.r.student_name||"").localeCompare(String(b.r.student_name||"")));}
function exportConsolidated(){const data=consolidatedRows();if(!data.length){notify("No cohort data is available to export.",true);return;}const headers=["#","Student name","Admission number","Programme","Intake","Block",...columns,"Areas scored","Mean score","Grade","Result","Approval","Publication"];const rows=data.map((x,i)=>[i+1,x.r.student_name,x.r.admission_number,x.r.program||"KRCHN",x.r.academic_year,x.r.block,...columns.map(c=>x.scores[c]??""),scoreValues(x.r).length,x.avg===null?"":x.avg.toFixed(1),x.grade,x.avg===null?"NOT ASSESSED":x.avg>=60?"PASS":"FAIL",x.r.approval_status||"draft",x.r.published?"PUBLISHED":"NOT PUBLISHED"]);const csv=[headers,...rows].map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="KRCHN_"+sheet()+"_Consolidated_"+intake()+"_"+block().replace(/\s+/g,"-")+".csv";a.click();URL.revokeObjectURL(url);}
function printConsolidated(){const data=consolidatedRows();if(!data.length){notify("No cohort data is available to print.",true);return;}const w=window.open("","_blank");if(!w){notify("Allow pop-ups to print the consolidated marksheet.",true);return;}const th=["#","Student","Admission no.",...columns,"Mean","Grade","Result"].map(x=>"<th>"+esc(x)+"</th>").join(""),body=data.map((x,i)=>"<tr><td>"+(i+1)+"</td><td>"+esc(x.r.student_name)+"</td><td>"+esc(x.r.admission_number)+"</td>"+columns.map(c=>"<td>"+esc(x.scores[c]??"—")+"</td>").join("")+"<td>"+(x.avg===null?"—":x.avg.toFixed(1)+"%")+"</td><td>"+esc(x.grade||"—")+"</td><td>"+(x.avg===null?"Not assessed":x.avg>=60?"Pass":"Fail")+"</td></tr>").join(""),vals=data.map(x=>x.avg).filter(v=>v!==null),avg=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:0,pass=vals.filter(v=>v>=60).length;w.document.write("<!doctype html><html><head><title>KRCHN Consolidated Marksheet</title><style>body{font:12px Arial;color:#172033;margin:24px}h1{font-size:21px}table{width:100%;border-collapse:collapse;font-size:9px}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left}th{background:#eaf0f6}@page{size:landscape;margin:12mm}</style></head><body><h1>KRCHN · "+esc(sheet().replace("_"," "))+" — Consolidated Marksheet</h1><p>Intake "+esc(intake())+" · "+esc(block())+" · Generated "+new Date().toLocaleString()+"</p><p>"+data.length+" students · Mean "+(vals.length?avg.toFixed(1)+"%":"—")+" · Pass rate "+(vals.length?(pass/vals.length*100).toFixed(1)+"%":"—")+"</p><table><thead><tr>"+th+"</tr></thead><tbody>"+body+"</tbody></table><script>window.onload=()=>window.print()<\/script></body></html>");w.document.close();}
async function fullCohortRows(){
 if(!intake())throw new Error("Select an intake before generating the full cohort report.");
 const roster=await fetchAllPages(()=>db().from("consolidated_user_profiles_table").select("user_id,student_id,full_name,admission_number,program,intake_year,institution_id,status,role").eq("institution_id",tenantId).eq("role","student").eq("program","KRCHN").eq("intake_year",intake()).eq("status","approved").order("full_name",{ascending:true}));
 const marks=await fetchAllPages(()=>db().from("nck_marks").select("student_id,admission_number,student_name,subject_name,scores,score_presence,published").eq("institution_id",tenantId).eq("program","KRCHN").eq("academic_year",intake()).eq("block",block()).in("subject_name",["XY_FORMS","ASSESSMENT_CASE"]));
 const configs=await fetchAllPages(()=>db().from("institution_nck_column_configs").select("sheet_type,columns").eq("institution_id",tenantId).eq("program","KRCHN").eq("intake_year",intake()));
 const xyColumns=configs.find(c=>String(c.sheet_type).toUpperCase()==="XY_FORMS"&&Array.isArray(c.columns)&&c.columns.length)?.columns.map(String)||XY;
 const assessmentColumns=configs.find(c=>String(c.sheet_type).toUpperCase()==="ASSESSMENT_CASE"&&Array.isArray(c.columns)&&c.columns.length)?.columns.map(String)||ASSESS;
 const norm=v=>String(v||"").trim().toUpperCase(),byStudent=new Map();
 (marks||[]).forEach(m=>{const k=norm(m.student_id);if(k){if(!byStudent.has(k))byStudent.set(k,{});byStudent.get(k)[m.subject_name]=m;}});
 return (roster||[]).map(p=>{
  const uid=norm(p.user_id),adm=norm(p.admission_number||p.student_id),matched=byStudent.get(uid)||[...(marks||[])].reduce((o,m)=>{if(norm(m.admission_number)===adm)o[m.subject_name]=m;return o;},{});
  const xy=matched.XY_FORMS||{},ass=matched.ASSESSMENT_CASE||{},xraw=parseScores(xy),araw=parseScores(ass),xp=enteredColumns(xy,xyColumns),ap=enteredColumns(ass,assessmentColumns),xs={},as={};xyColumns.forEach(c=>{if(xp.has(c))xs[c]=xraw[c];});assessmentColumns.forEach(c=>{if(ap.has(c))as[c]=araw[c];});const xvals=scoreValues({scores:xs,score_presence:[...xp]},xyColumns),avals=scoreValues({scores:as,score_presence:[...ap]},assessmentColumns),all=[...xvals,...avals];
  const xmean=xvals.length?xvals.reduce((a,b)=>a+b,0)/xvals.length:null,amean=avals.length?avals.reduce((a,b)=>a+b,0)/avals.length:null,overall=all.length?all.reduce((a,b)=>a+b,0)/all.length:null;
  return {name:p.full_name||xy.student_name||ass.student_name||"Student",admission:p.admission_number||p.student_id||"",xy:xs,assessment:as,xyColumns,assessmentColumns,xyMean:xmean,assessmentMean:amean,overall,xyPublished:xy.published===true,assessmentPublished:ass.published===true};
 }).sort((a,b)=>String(a.name).localeCompare(String(b.name)));
}
async function exportFullCohort(){
 try{status("Preparing full NCK cohort report…");const data=await fullCohortRows();if(!data.length){notify("No approved KRCHN students found for this intake.",true);return;}
 const xyColumns=data[0]?.xyColumns||XY,assessmentColumns=data[0]?.assessmentColumns||ASSESS;const headers=["#","Student name","Admission number",...xyColumns.map(c=>"XY · "+c),"XY mean",...assessmentColumns.map(c=>"Assessment · "+c),"Assessment mean","Overall mean","Overall grade","Result","XY published","Assessment published"];
 const rows=data.map((x,i)=>[i+1,x.name,x.admission,...xyColumns.map(c=>x.xy[c]??""),x.xyMean===null?"":x.xyMean.toFixed(1),...assessmentColumns.map(c=>x.assessment[c]??""),x.assessmentMean===null?"":x.assessmentMean.toFixed(1),x.overall===null?"":x.overall.toFixed(1),x.overall===null?"":grade(x.overall),x.overall===null?"NOT ASSESSED":x.overall>=60?"PASS":"FAIL",x.xyPublished?"YES":"NO",x.assessmentPublished?"YES":"NO"]);
 const csv=[headers,...rows].map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n"),url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="KRCHN_Full_NCK_Cohort_"+intake()+"_"+block().replace(/\s+/g,"-")+".csv";a.click();URL.revokeObjectURL(url);
 const assessed=data.filter(x=>x.overall!==null),passed=assessed.filter(x=>x.overall>=60).length,avg=assessed.length?assessed.reduce((n,x)=>n+x.overall,0)/assessed.length:0;status("Full cohort export ready · "+data.length+" approved students · "+assessed.length+" assessed · "+(assessed.length?(passed/assessed.length*100).toFixed(1)+"% pass rate":"no marks yet")+".");
 }catch(e){status("Full cohort export failed: "+e.message,true);notify("Full cohort export failed: "+e.message,true);}
}
async function printFullCohort(){
 try{status("Preparing printable full NCK cohort marksheet…");const data=await fullCohortRows();if(!data.length){notify("No approved KRCHN students found for this intake.",true);return;}const w=window.open("","_blank");if(!w){notify("Allow pop-ups to print the full cohort marksheet.",true);return;}
 const xyColumns=data[0]?.xyColumns||XY,assessmentColumns=data[0]?.assessmentColumns||ASSESS;const headers=["#","Student","Admission no.",...xyColumns.map(c=>"XY "+c),"XY mean",...assessmentColumns.map(c=>"AS "+c),"AS mean","Overall","Grade","Result"],th=headers.map(c=>"<th>"+esc(c)+"</th>").join("");
 const body=data.map((x,i)=>"<tr><td>"+(i+1)+"</td><td>"+esc(x.name)+"</td><td>"+esc(x.admission)+"</td>"+XY.map(c=>"<td>"+esc(x.xy[c]??"—")+"</td>").join("")+"<td>"+(x.xyMean===null?"—":x.xyMean.toFixed(1))+"</td>"+ASSESS.map(c=>"<td>"+esc(x.assessment[c]??"—")+"</td>").join("")+"<td>"+(x.assessmentMean===null?"—":x.assessmentMean.toFixed(1))+"</td><td>"+(x.overall===null?"—":x.overall.toFixed(1))+"</td><td>"+(x.overall===null?"—":grade(x.overall))+"</td><td>"+(x.overall===null?"Not assessed":x.overall>=60?"Pass":"Fail")+"</td></tr>").join("");
 const assessed=data.filter(x=>x.overall!==null),passed=assessed.filter(x=>x.overall>=60).length,avg=assessed.length?assessed.reduce((n,x)=>n+x.overall,0)/assessed.length:0;
 w.document.write("<!doctype html><html><head><title>Full NCK Cohort Marksheet</title><style>body{font:11px Arial;color:#172033;margin:20px}h1{font-size:20px}p{font-size:11px}table{width:100%;border-collapse:collapse;font-size:7px}th,td{border:1px solid #cbd5e1;padding:4px;text-align:left;white-space:nowrap}th{background:#eaf0f6}@page{size:landscape;margin:8mm}</style></head><body><h1>KRCHN · Full NCK Cohort Marksheet</h1><p>Intake "+esc(intake())+" · "+esc(block())+" · "+data.length+" approved students · "+assessed.length+" assessed · Mean "+(assessed.length?avg.toFixed(1)+"%":"—")+" · Pass rate "+(assessed.length?(passed/assessed.length*100).toFixed(1)+"%":"—")+"</p><p>Combined report: XY FORMS and Assessment &amp; Case. Blank cells are unrecorded assessments; zero is a valid recorded score.</p><table><thead><tr>"+th+"</tr></thead><tbody>"+body+"</tbody></table><script>window.onload=()=>window.print()<\\/script></body></html>");w.document.close();
 }catch(e){status("Full cohort print failed: "+e.message,true);notify("Full cohort print failed: "+e.message,true);}
}

function fastEntryDialog(){
 const eligible=records.filter(r=>!locked(r)).slice().sort((a,b)=>String(a.student_name||"").localeCompare(String(b.student_name||"")));
 if(!eligible.length){notify(records.length?"Every sheet here is approved or published, so scores are locked.":"Assign the cohort first. There are no NCK sheets for this intake yet.",true);return;}
 let index=0,area=columns[0]||"",saving=false;
 const overlay=document.createElement("div");overlay.className="ia-nck-fast-overlay";
 overlay.innerHTML="<section class='ia-nck-fast-dialog' role='dialog' aria-modal='true' aria-labelledby='iaNckFastTitle'><header><div><span>NCK CLINICAL ASSESSMENT</span><h2 id='iaNckFastTitle'>Fast Entry</h2><p>Record one clinical area at a time and move through the cohort.</p></div><button type='button' data-close aria-label='Close'>×</button></header><div class='ia-nck-fast-progress'><span data-progress></span><div><i data-bar></i></div></div><label>Student<select data-student></select></label><div class='ia-nck-fast-student' data-info></div><label>Assessment area<select data-area></select></label><label>Clinical score <small>(0–100)</small><input data-score type='number' min='0' max='100' step='0.5' inputmode='decimal' placeholder='Enter score'></label><p class='ia-nck-fast-message' data-message aria-live='polite'>Scores save immediately. Blank means not assessed; 0 is a valid score.</p><footer><button type='button' data-prev>Previous</button><button type='button' data-save>Save &amp; Next</button></footer></section>";
 const style=document.createElement("style");style.textContent=".ia-nck-fast-overlay{position:fixed;inset:0;z-index:10060;background:rgba(8,20,37,.62);display:grid;place-items:center;padding:16px}.ia-nck-fast-dialog{width:min(520px,100%);max-height:90vh;overflow:auto;background:#fff;color:#172b43;border-radius:18px;padding:22px;box-shadow:0 24px 80px #0004}.ia-nck-fast-dialog header{display:flex;justify-content:space-between;gap:14px}.ia-nck-fast-dialog header span{font-size:10px;letter-spacing:.12em;font-weight:800;color:#0d9488}.ia-nck-fast-dialog h2{margin:5px 0;font-size:23px}.ia-nck-fast-dialog p{margin:4px 0;color:#64748b;font-size:13px}.ia-nck-fast-dialog header button{border:0;border-radius:9px;background:#eef2f7;width:38px;height:38px;font-size:23px}.ia-nck-fast-dialog label{display:grid;gap:7px;margin-top:16px;font-size:13px;font-weight:700}.ia-nck-fast-dialog label small{font-weight:500;color:#64748b}.ia-nck-fast-dialog select,.ia-nck-fast-dialog input{width:100%;min-height:44px;border:1px solid #cbd5e1;border-radius:10px;padding:10px;font:inherit;background:white;color:#172b43}.ia-nck-fast-student{margin-top:12px;padding:12px;border-radius:10px;background:#f1f5f9;color:#475569;font-size:13px}.ia-nck-fast-progress{margin:18px 0 8px;font-size:12px;color:#64748b}.ia-nck-fast-progress div{height:6px;background:#e2e8f0;border-radius:99px;margin-top:7px;overflow:hidden}.ia-nck-fast-progress i{display:block;height:100%;width:0;background:#0d9488}.ia-nck-fast-message{min-height:36px;padding:10px;background:#f8fafc;border-radius:9px}.ia-nck-fast-dialog footer{display:flex;justify-content:space-between;gap:10px;margin-top:18px}.ia-nck-fast-dialog footer button{border:1px solid #cbd5e1;border-radius:10px;padding:11px 16px;background:#f8fafc;font-weight:700;color:#1e293b}.ia-nck-fast-dialog footer [data-save]{background:var(--cn-institution-primary,#0c1445);border-color:var(--cn-institution-primary,#0c1445);color:#fff}.ia-nck-fast-dialog button:disabled{opacity:.55}@media(max-width:480px){.ia-nck-fast-dialog{padding:16px}.ia-nck-fast-dialog footer button{flex:1}}";
 document.head.append(style);document.body.append(overlay);
 const student=overlay.querySelector("[data-student]"),areaSelect=overlay.querySelector("[data-area]"),score=overlay.querySelector("[data-score]"),info=overlay.querySelector("[data-info]"),progress=overlay.querySelector("[data-progress]"),bar=overlay.querySelector("[data-bar]"),message=overlay.querySelector("[data-message]"),saveBtn=overlay.querySelector("[data-save]"),prevBtn=overlay.querySelector("[data-prev]");
 student.innerHTML=eligible.map((r,i)=>"<option value='"+i+"'>"+esc(r.student_name)+" · "+esc(r.admission_number||"No admission no.")+"</option>").join("");
 areaSelect.innerHTML=columns.map(c=>"<option value='"+esc(c)+"'>"+esc(c)+"</option>").join("");
 const close=()=>{overlay.remove();style.remove();};
 const show=()=>{const r=eligible[index],raw=parseScores(r),present=enteredColumns(r,columns);student.value=String(index);areaSelect.value=area;score.value=present.has(area)&&raw[area]!==undefined?String(raw[area]):"";info.innerHTML="<strong>"+esc(r.student_name||"Student")+"</strong><br>Admission: "+esc(r.admission_number||"—")+" · "+esc(r.program||"KRCHN")+" · "+esc(r.block||block());progress.textContent="Student "+(index+1)+" of "+eligible.length;bar.style.width=((index+1)/eligible.length*100)+"%";prevBtn.disabled=index===0;saveBtn.textContent=index===eligible.length-1?"Save mark":"Save & Next";message.textContent="Scores save immediately. Blank means not assessed; 0 is a valid score.";};
 student.addEventListener("change",()=>{index=Number(student.value);show();});areaSelect.addEventListener("change",()=>{area=areaSelect.value;show();});
 prevBtn.addEventListener("click",()=>{if(index>0){index--;show();}});
 score.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();saveBtn.click();}});
 overlay.querySelector("[data-close]").addEventListener("click",close);
 saveBtn.addEventListener("click",async()=>{
  if(saving)return;const r=eligible[index],value=score.value.trim();if(value===""){message.textContent="Enter a score before saving, or leave this area blank and choose another student.";return;}
  const n=Number(value);if(!Number.isFinite(n)||n<0||n>100){message.textContent="Enter a valid score from 0 to 100.";return;}
  saving=true;saveBtn.disabled=true;prevBtn.disabled=true;message.textContent="Saving score…";
  try{
   const raw=parseScores(r),present=enteredColumns(r,columns);raw[area]=n;present.add(area);
   const vals=columns.filter(c=>present.has(c)).map(c=>Number(raw[c])).filter(Number.isFinite),avg=vals.length?vals.reduce((x,y)=>x+y,0)/vals.length:null,now=new Date().toISOString();
   const patch={scores:raw,score_presence:[...present],final_score:avg===null?null:Math.round(avg*10)/10,grade:avg===null?null:grade(avg),status:avg===null?"pending":avg>=60?"passed":"failed",graded_by:api.user.full_name||api.user.name||api.user.email||"Institution Administrator",updated_at:now,approval_status:"pending",approved_by:null,approved_at:null,published:false,published_at:null,published_by:null,rejection_reason:null,submitted_at:now,submitted_by:api.user.id};
   const {data,error}=await db().from("nck_marks").update(patch).eq("id",r.id).eq("institution_id",tenantId).eq("academic_year",intake()).eq("block",block()).eq("subject_name",sheet()).eq("published",false).select("id");
   if(error)throw error;if(!data?.length)throw new Error("Record was not updated. Refresh and check its review/publication status.");
   Object.assign(r,patch);drafts.delete(draftKey(r.id,area));render();message.textContent="Saved "+area+" for "+(r.student_name||"student")+".";
   if(index<eligible.length-1){index++;show();score.focus();}else{message.textContent="All students visited. The last mark was saved successfully.";saveBtn.textContent="Done";setTimeout(close,700);}
  }catch(e){message.textContent="Save failed: "+e.message;notify("Fast Entry failed: "+e.message,true);}
  finally{saving=false;saveBtn.disabled=false;prevBtn.disabled=index===0;}
 });
 show();score.focus();
}

function bind(){
 $("iaNckRefresh")?.addEventListener("click",load);
 $("iaNckIntake")?.addEventListener("change",()=>{selected.clear();load();});
 $("iaNckSheetType")?.addEventListener("change",()=>{selected.clear();load();});
 $("iaNckSearch")?.addEventListener("input",render);
 $("iaNckAssignCohort")?.addEventListener("click",assign);
 $("iaNckSave")?.addEventListener("click",save);
 $("iaNckPublish")?.addEventListener("click",publish);
 $("iaNckRemove")?.addEventListener("click",removeSelected);
 $("iaNckExport")?.addEventListener("click",exportCsv);
 $("iaNckColumns")?.addEventListener("click",columnsDialog);
 $("iaNckFastEntry")?.addEventListener("click",fastEntryDialog);
 $("iaNckConsolidatedExport")?.addEventListener("click",exportConsolidated);
 $("iaNckConsolidatedPrint")?.addEventListener("click",printConsolidated);
 $("iaNckFullCohortExport")?.addEventListener("click",exportFullCohort);
 $("iaNckFullCohortPrint")?.addEventListener("click",printFullCohort);
}
async function boot(){
 api=window.CampusInstitutionAdmin;
 if(!api?.db||!api?.institutionId||!api?.user?.id){setTimeout(boot,200);return;}
 tenantId=api.institutionId;bind();
 try{await loadIntakes();await load();}catch(e){status(e.message,true);console.error("[Institution NCK boot]",e);}
}
window.InstitutionAdminNCK={refresh:load,load};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();