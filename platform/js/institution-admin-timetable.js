/* Campus Nexus — Institution Admin unified timetable enhancements.
 * Enhances the scheduled_sessions manager without creating a second data store.
 */
(function(){
 "use strict";
 const $=id=>document.getElementById(id);
 const statusOf=row=>String(row?.querySelector("td:nth-child(5)")?.textContent||"scheduled").trim().toLowerCase();
 const dateOf=row=>String(row?.querySelector("td:nth-child(4)")?.textContent||"").trim();
 const textOf=row=>String(row?.textContent||"").toLowerCase();
 function applyFilters(){
  const body=$("iaOperationalSessionRows");if(!body)return;
  const query=String($("iaSessionsSearch")?.value||"").trim().toLowerCase();
  const status=String($("iaSessionsStatusFilter")?.value||"all").toLowerCase();
  const date=String($("iaSessionsDateFilter")?.value||"");
  [...body.querySelectorAll("tr")].forEach(row=>{
   if(!row.querySelector("td:nth-child(2)")){row.hidden=false;return;}
   row.hidden=!((status==="all"||statusOf(row).includes(status))&&(!date||dateOf(row).includes(date))&&(!query||textOf(row).includes(query)));
  });
 }
 function updateStats(){
  const body=$("iaOperationalSessionRows");if(!body)return;
  const rows=[...body.querySelectorAll("tr")].filter(row=>row.querySelector("td:nth-child(2)"));
  const today=new Date();today.setHours(0,0,0,0);
  const upcoming=rows.filter(row=>{const raw=dateOf(row).match(/\d{4}-\d{2}-\d{2}/)?.[0];return raw&&new Date(raw+"T00:00:00")>=today&&statusOf(row)!=="cancelled";}).length;
  const countStatus=value=>rows.filter(row=>statusOf(row).includes(value)).length;
  [["iaTimetableTotal",rows.length],["iaTimetableUpcoming",upcoming],["iaTimetableOpen",countStatus("open")+countStatus("active")],["iaTimetableCompleted",countStatus("closed")],["iaTimetableCancelled",countStatus("cancelled")]].forEach(([id,value])=>{const el=$(id);if(el)el.textContent=Number(value).toLocaleString("en-KE");});
 }
 function init(){
  ["iaSessionsSearch","iaSessionsStatusFilter","iaSessionsDateFilter"].forEach(id=>$(id)?.addEventListener(id==="iaSessionsSearch"?"input":"change",applyFilters));
  const repeat=$("iaSessionRepeat"),weeks=$("iaSessionRepeatWeeks");
  const syncRepeat=()=>{if(weeks)weeks.disabled=repeat?.value!=="weekly";};
  repeat?.addEventListener("change",syncRepeat);syncRepeat();
  const body=$("iaOperationalSessionRows");
  if(body){new MutationObserver(()=>{updateStats();applyFilters();}).observe(body,{childList:true,subtree:true});updateStats();applyFilters();}
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
 window.CampusInstitutionTimetable={refresh(){updateStats();applyFilters();}};
})();

/* Bulk timetable import: parse -> validate -> draft -> publish/unpublish.
 * No imported entry is published automatically. */
(function(){
 "use strict";
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const norm=v=>String(v??"").trim();
 const toIsoDate=v=>{
  if(v instanceof Date&&!Number.isNaN(v.getTime()))return v.toISOString().slice(0,10);
  const s=norm(v); if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
  const d=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if(d){const y=Number(d[3])<100?2000+Number(d[3]):Number(d[3]);return y+"-"+String(Number(d[2])).padStart(2,"0")+"-"+String(Number(d[1])).padStart(2,"0");}
  const parsed=new Date(s);return s&& !Number.isNaN(parsed.getTime())?parsed.toISOString().slice(0,10):"";
 };
 const time24=v=>{
  const s=norm(v).toUpperCase();if(!s)return "";
  const m=s.match(/^(\d{1,2}):([0-5]\d)\s*(AM|PM)?$/);if(!m)return "";
  let h=Number(m[1]);if(m[3]==="PM"&&h<12)h+=12;if(m[3]==="AM"&&h===12)h=0;
  return String(h).padStart(2,"0")+":"+m[2]+":00";
 };
 const field=(o,...keys)=>{for(const k of keys){const v=o?.[k];if(v!==undefined&&v!==null&&norm(v)!=="")return v;}return "";};
 const normalizeEntry=(raw,i)=>{
  const start=time24(field(raw,"start_time","start","start time","Start Time","from"));
  const end=time24(field(raw,"end_time","end","end time","End Time","to"));
  return {row:i+1,session_title:norm(field(raw,"session_title","session title","unit_name","unit","subject","title","Session","Unit")),
   unit_code:norm(field(raw,"unit_code","unit code","code","Unit Code")),program:norm(field(raw,"program","programme","target_program","Programme")),
   block:norm(field(raw,"block","target_block","Block","class")),session_date:toIsoDate(field(raw,"session_date","date","Date","session date")),
   start_time:start,end_time:end,lecturer_name:norm(field(raw,"lecturer_name","lecturer","Lecturer","teacher")),
   lecturer_id:norm(field(raw,"lecturer_id","Lecturer ID")),venue:norm(field(raw,"venue","room","location","Venue")),
   session_type:norm(field(raw,"session_type","type","Type"))||"lecture",notes:norm(field(raw,"notes","description","Notes"))};
 };
 const parseCsv=raw=>{
  const lines=raw.replace(/^\uFEFF/,"").split(/\r?\n/).filter(x=>x.trim());
  if(!lines.length)return [];
  const delimiter=[",",";","\t"].sort((a,b)=>lines[0].split(b).length-lines[0].split(a).length)[0];
  const split=line=>{const out=[];let s="",q=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'&&line[i+1]==='"'&&q){s+='"';i++;}else if(c==='"')q=!q;else if(c===delimiter&&!q){out.push(s.trim());s="";}else s+=c;}out.push(s.trim());return out;};
  const headers=split(lines[0]).map(x=>x.toLowerCase().replace(/[_-]+/g," ").trim());
  return lines.slice(1).map(line=>{const cells=split(line);return Object.fromEntries(headers.map((h,i)=>[h,cells[i]??""]));}).filter(o=>Object.values(o).some(Boolean));
 };
 function validate(entries){
  const errors=[],warnings=[],seen=new Map();
  entries.forEach((e,i)=>{
   const p="Row "+(i+1)+": ";
   if(!e.session_title)errors.push(p+"missing session or unit title.");
   if(!e.session_date)errors.push(p+"missing/invalid date.");
   if(!e.start_time||!e.end_time)errors.push(p+"start/end time must use HH:MM or 8:00 AM format.");
   else if(e.end_time<=e.start_time)errors.push(p+"end time must be after start time.");
   if(!e.program)warnings.push(p+"programme not supplied.");
   if(!e.venue)warnings.push(p+"venue missing.");
   if(e.lecturer_name&&!e.lecturer_id)warnings.push(p+"lecturer name needs mapping to a lecturer account before publishing.");
   const key=[e.session_date,e.start_time,e.end_time,e.session_title.toLowerCase(),e.program.toLowerCase(),e.block.toLowerCase()].join("|");
   if(seen.has(key))errors.push(p+"duplicate-looking slot (same date, time, unit and cohort).");else seen.set(key,i);
  });
  const valid=entries.filter(e=>e.session_title&&e.session_date&&e.start_time&&e.end_time&&e.end_time>e.start_time);
  for(let i=0;i<entries.length;i++)for(let j=i+1;j<entries.length;j++){
   const a=entries[i],b=entries[j];if(a.session_date!==b.session_date||!a.start_time||!a.end_time||!b.start_time||!b.end_time)continue;
   if(a.start_time<b.end_time&&b.start_time<a.end_time){
    if(a.lecturer_id&&a.lecturer_id===b.lecturer_id)errors.push("Rows "+(i+1)+" and "+(j+1)+": lecturer is double-booked.");
    if(a.venue&&b.venue&&a.venue.toLowerCase()===b.venue.toLowerCase())errors.push("Rows "+(i+1)+" and "+(j+1)+": venue is double-booked.");
   }
  }
  return {errors,warnings,valid};
 }
 function csvDownload(){
  const sample="session_title,unit_code,program,block,session_date,start_time,end_time,lecturer_name,lecturer_id,venue,session_type\nMental Health & Psychiatry,NUR401,KRCHN,Block 3,2026-10-12,08:00,10:30,Mr Kevin Matoka,,Lecture Hall 6,lecture";
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([sample],{type:"text/csv"}));a.download="campus-nexus-timetable-template.csv";a.click();URL.revokeObjectURL(a.href);
 }
 function institutionId(){
  return window.CURRENT_INSTITUTION_ID||window.currentInstitution?.id||window.currentUserProfile?.institution_id||window.institutionProfile?.id||"";
 }
 let entries=[],draftId=null,sourceName="";
 function ensurePanel(){
  if($("cnBulkTimetablePanel"))return;
  const body=$("iaOperationalSessionRows");if(!body)return;
  const anchor=body.closest("table")?.parentElement||body.parentElement;
  if(!anchor)return;
  const panel=document.createElement("section");panel.id="cnBulkTimetablePanel";
  panel.style.cssText="margin:18px 0;padding:20px;border:1px solid #dbe6ef;border-radius:18px;background:linear-gradient(145deg,#fff,#f6faff);color:#102f54";
  panel.innerHTML='<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><div style="font-size:17px;font-weight:850">Bulk timetable import</div><div style="font-size:12px;color:#64748b;margin-top:5px">Upload, review and validate a complete timetable before saving it as a private draft.</div></div><button id="cnTimetableTemplate" type="button" style="border:1px solid #cbd9e5;background:#fff;border-radius:10px;padding:9px 12px;font-weight:700">Download CSV template</button></div><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:15px"><input id="cnTimetableFile" type="file" accept=".csv,.xlsx,.xls,.pdf,text/csv,application/pdf" style="max-width:100%;padding:9px;border:1px dashed #9fb5c9;border-radius:10px;background:#fff"><input id="cnTimetableTitle" placeholder="Draft title (e.g. KRCHN Block 3 – Oct 2026)" style="flex:1;min-width:220px;padding:10px;border:1px solid #d6e2ed;border-radius:10px"><button id="cnTimetableParse" type="button" style="background:#075fc5;color:#fff;border:0;border-radius:10px;padding:10px 16px;font-weight:800">Parse & preview</button></div><div id="cnTimetableFeedback" role="status" style="font-size:12px;margin-top:12px;color:#52677d">Nothing is published by uploading a file.</div><div id="cnTimetablePreview" style="margin-top:14px"></div><div id="cnTimetableDraftActions" style="display:none;gap:8px;flex-wrap:wrap;margin-top:12px"><button id="cnTimetableSaveDraft" type="button" style="background:#0f766e;color:white;border:0;border-radius:10px;padding:10px 15px;font-weight:800">Save draft</button><button id="cnTimetablePublish" type="button" style="background:#075fc5;color:white;border:0;border-radius:10px;padding:10px 15px;font-weight:800">Publish reviewed draft</button><button id="cnTimetableUnpublish" type="button" style="background:#fff;color:#9a3412;border:1px solid #fdba74;border-radius:10px;padding:10px 15px;font-weight:800">Unpublish</button></div>';
  anchor.parentElement?.insertBefore(panel,anchor);
  $("cnTimetableTemplate").addEventListener("click",csvDownload);
  $("cnTimetableParse").addEventListener("click",parseFile);
  $("cnTimetableSaveDraft").addEventListener("click",saveDraft);
  $("cnTimetablePublish").addEventListener("click",publishDraft);
  $("cnTimetableUnpublish").addEventListener("click",unpublishDraft);
 }
 function feedback(msg,bad=false){const el=$("cnTimetableFeedback");if(el){el.textContent=msg;el.style.color=bad?"#b91c1c":"#52677d";}}

 async function parsePdfTimetable(file){
  if(!window.pdfjsLib)throw new Error("PDF reader is not loaded. Upload an Excel/CSV copy or enable the approved PDF.js library in the admin shell.");
  const pdf=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise,rows=[];
  const days=["MON","TUE","WED","THU","FRI","SAT","SUN"],times=[["08:00:00","10:30:00"],["11:00:00","13:00:00"],["14:00:00","17:00:00"]];
  const months={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
  for(let p=1;p<=pdf.numPages;p++){
   const page=await pdf.getPage(p),tc=await page.getTextContent(),items=tc.items.map(x=>({s:norm(x.str),x:Number(x.transform?.[4]||0),y:Number(x.transform?.[5]||0)})).filter(x=>x.s),all=items.map(x=>x.s).join(" ");
   const w=all.match(/WEEK\s*(\d+)\s*[·•-]\s*(\d{1,2})\s+([A-Za-z]{3,9})\s*[–-]\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/i);if(!w)continue;
   const base=new Date(Number(w[6]),months[w[3].slice(0,3).toLowerCase()],Number(w[2]));if(Number.isNaN(base.getTime()))continue;
   const anchors=items.filter(x=>x.x<100&&days.includes(x.s.toUpperCase())).map(x=>({day:days.indexOf(x.s.toUpperCase()),y:x.y}));
   for(const a of anchors)for(let n=0;n<3;n++){
    const cell=items.filter(x=>x.x>=[82,420,740][n]&&x.x<[360,680,1018][n]&&Math.abs(x.y-a.y)<58).sort((x,y)=>y.y-x.y),parts=cell.map(x=>x.s),joined=parts.join(" ");
    if(!joined||/^(BREAK|LUNCH)$/i.test(joined.trim()))continue;
    const holiday=/PUBLIC\s*HOLIDAY/i.test(joined),self=/SELF\s*STUDY/i.test(joined),exam=/EXAMINATION|PAPER\s*\d+/i.test(joined);
    const lecturer=joined.match(/(?:Mr\.?|Ms\.?|Mrs\.?|Md\.?|Dr\.?|Prof\.?|All\s+Trainers)[^⚲]*?(?=Lecture Hall|Hall\b|$)/i),venue=joined.match(/(?:Lecture\s+Hall\s*\d+|Hall\s*\d*)/i);
    const titleBits=parts.filter(s=>!/(?:Mr\.?|Ms\.?|Mrs\.?|Md\.?|Dr\.?|Prof\.?|All\s+Trainers|Lecture\s+Hall|\bHall\b|♟|⚲)/i.test(s));
    let title=holiday?"Public Holiday":self?"Self Study":exam?"Examination":titleBits.slice(0,2).join(" ").trim();if(!title)continue;
    const paper=joined.match(/PAPER\s*(\d+)/i);if(paper)title+=" — Paper "+paper[1];
    const date=new Date(base);date.setDate(date.getDate()+a.day);
    rows.push({session_title:title,unit_code:"",program:"",block:"",session_date:date.toISOString().slice(0,10),start_time:times[n][0],end_time:times[n][1],lecturer_name:lecturer?lecturer[0].trim():"",lecturer_id:"",venue:venue?venue[0]:"",session_type:holiday?"holiday":self?"self_study":exam?"examination":"lecture"});
   }
  }
  if(!rows.length)throw new Error("PDF text was readable, but the weekly grid could not be mapped confidently. No records were guessed. Upload a structured Excel/CSV version or use manual entry.");
  return rows;
 }
 async function parseFile(){
  const file=$("cnTimetableFile")?.files?.[0];if(!file){feedback("Choose a PDF, Excel or CSV file first.",true);return;}
  sourceName=file.name;feedback("Reading "+file.name+"…");
  try{
   let raw=[];
   if(/\.csv$/i.test(file.name)){raw=parseCsv(await file.text());}
   else if(/\.xlsx?$/i.test(file.name)){
    if(!window.XLSX)throw new Error("Excel reader is not loaded on this page. Save the sheet as CSV and upload it, or enable the approved XLSX library.");
    const wb=window.XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true});const ws=wb.Sheets[wb.SheetNames[0]];raw=window.XLSX.utils.sheet_to_json(ws,{defval:""});
   }else if(/\\.pdf$/i.test(file.name)){
    raw=await parsePdfTimetable(file);
   }else throw new Error("Unsupported file. Upload PDF, Excel or CSV.");
   entries=raw.map(normalizeEntry).filter(e=>Object.values(e).some(v=>v!==""));
   draftId=null;renderPreview();feedback("Extracted "+entries.length+" rows. Review every field and resolve validation issues before saving or publishing.");
  }catch(e){entries=[];renderPreview();feedback(e.message||"Could not parse this file.",true);}
 }
 function renderPreview(){
  const host=$("cnTimetablePreview"),actions=$("cnTimetableDraftActions");if(!host)return;
  if(!entries.length){host.innerHTML="";if(actions)actions.style.display="none";return;}
  const v=validate(entries);
  host.innerHTML='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;font-size:11px"><b>'+entries.length+' extracted</b><span style="color:#b91c1c">'+v.errors.length+' errors</span><span style="color:#b45309">'+v.warnings.length+' warnings</span></div><div style="overflow:auto;border:1px solid #dbe6ef;border-radius:12px;background:#fff"><table style="border-collapse:collapse;width:100%;min-width:1050px;font-size:11px"><thead><tr>'+["Date","Start","End","Session / unit","Programme","Block","Lecturer","Lecturer ID","Venue","Type"].map(x=>'<th style="position:sticky;top:0;background:#0b315f;color:#fff;padding:9px;text-align:left">'+x+'</th>').join("")+'</tr></thead><tbody>'+entries.map((e,i)=>'<tr>'+[["session_date","date"],["start_time","time"],["end_time","time"],["session_title","text"],["program","text"],["block","text"],["lecturer_name","text"],["lecturer_id","text"],["venue","text"],["session_type","text"]].map(([k,type])=>'<td style="border-top:1px solid #edf2f7;padding:5px"><input data-row="'+i+'" data-field="'+k+'" type="text" value="'+esc(e[k])+'" style="width:100%;min-width:75px;padding:6px;border:1px solid #dbe6ef;border-radius:6px"></td>').join("")+'</tr>').join("")+'</tbody></table></div>'+((v.errors.length||v.warnings.length)?'<div style="margin-top:10px;padding:10px;border-radius:10px;background:#fff7ed;font-size:11px">'+v.errors.slice(0,12).map(x=>'<div style="color:#b91c1c">• '+esc(x)+'</div>').join("")+v.warnings.slice(0,12).map(x=>'<div style="color:#a16207">• '+esc(x)+'</div>').join("")+'</div>':'');
  host.querySelectorAll("input[data-row]").forEach(input=>input.addEventListener("change",()=>{const e=entries[Number(input.dataset.row)];const k=input.dataset.field;e[k]=k==="start_time"||k==="end_time"?time24(input.value)||input.value:input.value;renderPreview();}));
  if(actions)actions.style.display="flex";
 }
 async function saveDraft(){
  const id=institutionId(),client=window.sb||window.supabaseClient||window.supabase;
  if(!client||!id){feedback("Could not verify the institution-scoped Supabase session. Reload and sign in again.",true);return;}
  const v=validate(entries);if(v.errors.length){feedback("Fix the "+v.errors.length+" validation errors before saving this draft.",true);return;}
  const title=norm($("cnTimetableTitle")?.value)||sourceName||"Imported timetable draft";
  const payload={institution_id:id,title,source_filename:sourceName,status:"draft",entries:entries.map(({row,...e})=>e),created_by:(await client.auth.getUser()).data?.user?.id};
  const {data,error}=await client.from("institution_timetable_imports").insert(payload).select("id").single();
  if(error){feedback("Draft save failed: "+error.message,true);return;}
  draftId=data.id;feedback("Draft saved privately. It is not visible to students or lecturers.");$("cnTimetablePublish").disabled=false;
 }
 async function publishDraft(){
  const client=window.sb||window.supabaseClient||window.supabase,id=institutionId();if(!client||!id||!draftId){feedback("Save the reviewed import as a draft before publishing.",true);return;}
  const v=validate(entries);if(v.errors.length){feedback("Publishing blocked: resolve all validation errors first.",true);return;}
  if(entries.some(e=>e.lecturer_name&&!e.lecturer_id)){feedback("Publishing blocked: map each lecturer name to a verified lecturer ID first. This prevents sessions being assigned to the wrong lecturer.",true);return;}
  if(!confirm("Publish "+entries.length+" timetable entries to this institution's live timetable?"))return;
  const {data:userData}=await client.auth.getUser();const userId=userData?.user?.id;
  const sessions=entries.map(e=>({institution_id:id,session_title:e.session_title,unit_name:e.session_title,unit_code:e.unit_code||null,session_date:e.session_date,session_time:e.start_time,session_end_time:e.end_time,target_program:e.program||null,program_type:e.program||null,block_term:e.block||null,target_block:e.block||null,lecturer_id:e.lecturer_id||null,location_name:e.venue||null,session_type:e.session_type||"lecture",approval_status:"approved",status:"scheduled",created_by:userId}));
  const {data:created,error}=await client.from("scheduled_sessions").insert(sessions).select("id");
  if(error){feedback("Publish failed; no draft status was changed. "+error.message,true);return;}
  const ids=(created||[]).map(x=>x.id);
  const {error:updateError}=await client.from("institution_timetable_imports").update({status:"published",published_session_ids:ids,published_by:userId,published_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",draftId).eq("institution_id",id);
  if(updateError){feedback("Sessions were inserted, but draft publication status could not be updated. Contact support before retrying to avoid duplicate sessions: "+updateError.message,true);return;}
  feedback("Published "+ids.length+" sessions. Refresh the timetable to verify student and lecturer synchronization.");
 }
 async function unpublishDraft(){
  const client=window.sb||window.supabaseClient||window.supabase,id=institutionId();if(!client||!draftId)return;
  if(!confirm("Unpublish this imported timetable? Existing records will be retained and hidden from student timetable views."))return;
  const {data:row,error:readError}=await client.from("institution_timetable_imports").select("published_session_ids").eq("id",draftId).eq("institution_id",id).single();
  if(readError){feedback(readError.message,true);return;}
  const ids=row?.published_session_ids||[];if(ids.length){const {error}=await client.from("scheduled_sessions").update({approval_status:"unpublished",status:"unpublished"}).eq("institution_id",id).in("id",ids);if(error){feedback("Unpublish failed: "+error.message,true);return;}}
  const {data:userData}=await client.auth.getUser();
  const {error}=await client.from("institution_timetable_imports").update({status:"unpublished",unpublished_by:userData?.user?.id,unpublished_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",draftId).eq("institution_id",id);
  if(error){feedback("Sessions were hidden, but import status update failed: "+error.message,true);return;}
  feedback("Timetable unpublished. Records were retained; nothing was deleted.");
 }
 function bootBulk(){ensurePanel();}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bootBulk,{once:true});else bootBulk();
 const observer=new MutationObserver(()=>{if(!$("cnBulkTimetablePanel"))bootBulk();});
 if(document.body)observer.observe(document.body,{childList:true,subtree:true});
})();