/* Campus Nexus Institution Admin — tenant-scoped geo attendance
 * Resolves the institution's own students first, then loads only their geo logs.
 */
(() => {
 "use strict";
 const aliases={"iaAttendanceTotal":"attendanceTotalCount","iaAttendanceToday":"todayCount","iaAttendanceTodayRows":"attendance-table-body","iaAttendanceHistoryRows":"past-attendance-table-body","iaAttendanceSearch":"attendance_search","iaAttendanceStatus":"attendance_status_filter","iaAttendanceType":"attendance_type_filter","iaAttendanceProgram":"attendance_program_filter","iaAttStudent":"att_student_id","iaAttDate":"att_date","iaAttTime":"att_time","iaAttSession":"att_session_type","iaAttTarget":"att_course_id","iaManualAttendanceForm":"manual-attendance-form"}; const $=id=>document.getElementById(id)||document.getElementById(aliases[id]||"");let api=null,records=[],students=[];
 const db=()=>{if(!api?.db||!api?.institutionId)throw new Error("Institution session is not ready.");return api.db;};
 const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const date=v=>v?new Date(v).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short"}):"—";
 const day=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const dayOf=value=>value?new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value)):"";
 function message(v,bad=false){const el=$("iaAttendanceNotice");if(el){el.textContent=v;el.style.color=bad?"#a12b2b":"#16634a";}}
 function statusOf(r){const v=String(r.attendance_status||r.status||"").trim().toLowerCase();if(r.is_verified===true||["verified","approved"].includes(v))return"Verified";if(["present","attended","complete","completed"].includes(v))return"Present";if(v.includes("absent")||v.includes("missed"))return"Absent";if(v.includes("late"))return"Late";if(v.includes("excused"))return"Excused";return"Pending";}
 function filtered(){
 const q=($("iaAttendanceSearch")?.value||"").toLowerCase().trim(),st=$("iaAttendanceStatus")?.value||"all",type=$("iaAttendanceType")?.value||"all",program=$("iaAttendanceProgram")?.value||"all";
 const from=$("iaAttendanceDateFrom")?.value||"",to=$("iaAttendanceDateTo")?.value||"",gps=$("iaAttendanceGps")?.value||"all",block=$("iaAttendanceBlock")?.value||"all",unit=$("iaAttendanceUnit")?.value||"all",year=$("iaAttendanceYear")?.value||"all",session=$("iaAttendanceSession")?.value||"all";
 return records.filter(r=>{
  const dateKey=dayOf(r.check_in_time||r.created_at||r.timestamp);
  const hasGps=r.latitude!==null&&r.latitude!==undefined&&r.longitude!==null&&r.longitude!==undefined&&Number.isFinite(Number(r.latitude))&&Number.isFinite(Number(r.longitude)),recordBlock=String(r.block||r.block_term||""),recordUnit=String(r.target_name||r.course_or_rotation||r.unit_name||r.subject_name||""),recordYear=String(r.intake_year||r.academic_year||"");
  return (!q||[r.student_name,r.student_id,r.registration_number,r.program,r.target_name,r.session_type,r.location_address,r.location_name,r.address_snapshot,r.unit_name,r.block,r.intake_year].some(v=>String(v??"").toLowerCase().includes(q)))
   &&(program==="all"||(program==="krchn"?String(r.program||"").toUpperCase()==="KRCHN":String(r.program||"").toUpperCase()!=="KRCHN"))
   &&(st==="all"||statusOf(r).toLowerCase()===st)
   &&(type==="all"||String(r.session_type||r.location_type||"").toLowerCase()===type)
   &&(!from||dateKey>=from)&&(!to||dateKey<=to)
   &&(gps==="all"||(gps==="with-gps"?hasGps:!hasGps))&&(block==="all"||recordBlock.toLowerCase()===block.toLowerCase())&&(unit==="all"||recordUnit.toLowerCase()===unit.toLowerCase())&&(year==="all"||recordYear.toLowerCase()===year.toLowerCase())&&(session==="all"||String(r.session_id||"")===session);
 });
}
 function ensureDetailsDialog(){
  let d=document.getElementById("iaAttendanceDetailsDialog");if(d)return d;
  d=document.createElement("dialog");d.id="iaAttendanceDetailsDialog";d.style.cssText="width:min(680px,calc(100vw - 24px));max-height:88vh;border:1px solid #dbe5ef;border-radius:18px;padding:0;box-shadow:0 24px 80px rgba(15,35,55,.28);color:#173653";
  d.innerHTML='<header style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:18px 20px;background:#f4f8fc;border-bottom:1px solid #dbe5ef"><div><small style="font-weight:800;letter-spacing:.08em;color:#64748b">ATTENDANCE RECORD</small><h2 style="margin:4px 0;font-size:20px">Record details</h2></div><button type="button" data-att-close aria-label="Close details" style="width:40px;height:40px;border:1px solid #cbd8e6;border-radius:10px;background:#fff;font-size:24px">×</button></header><div id="iaAttendanceDetailsBody" style="padding:20px;overflow:auto;max-height:68vh"></div>';
  document.body.append(d);d.querySelector("[data-att-close]").addEventListener("click",()=>d.close());d.addEventListener("click",e=>{if(e.target===d)d.close();});return d;
 }
 function showRecordDetails(id){
  const r=records.find(x=>String(x.id||"")===String(id));if(!r){message("This attendance record is no longer available. Refresh the list and try again.",true);return;}
  const d=ensureDetailsDialog(),photo=r.student_photo_url||r.profile_photo_url||r.photo_url||r.avatar_url||"",name=r.student_name||r.student_id||"Student",coords=r.latitude!=null&&r.longitude!=null?Number(r.latitude).toFixed(6)+", "+Number(r.longitude).toFixed(6):"Not captured";
  const fields=[["Student",name],["Admission number",r.registration_number||r.student_id],["Programme",r.program],["Session type",r.session_type||r.location_type||(r._manual?"Manual":"—")],["Unit / target",r.target_name||r.course_or_rotation||r.unit_name],["Date and time",date(r.check_in_time||r.created_at||r.timestamp)],["Attendance status",statusOf(r)],["Location",r.location_address||r.address_snapshot||r.location_name||r.location_friendly_name],["GPS coordinates",coords],["Distance from venue",r.distance_meters??r.verified_distance_m],["GPS accuracy",r.accuracy_m],["Verification source",r.verification_source],["Verified",r.is_verified===true?"Yes":"No"],["Marked by",r.marked_by]];
  const initials=name.trim().split(/\\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"S";
  d.querySelector("#iaAttendanceDetailsBody").innerHTML='<div style="display:flex;align-items:center;gap:14px;margin-bottom:18px">'+(photo?'<img src="'+esc(photo)+'" alt="Student photo" style="width:68px;height:68px;object-fit:cover;border-radius:50%;border:2px solid #dbe5ef">':'<div style="width:68px;height:68px;border-radius:50%;display:grid;place-items:center;background:#e7f0fa;color:#17466e;font-size:24px;font-weight:800">'+esc(initials)+'</div>')+'<div><strong style="font-size:18px">'+esc(name)+'</strong><div style="margin-top:5px"><span class="ia-status">'+esc(statusOf(r))+'</span></div></div></div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px">'+fields.map(([k,v])=>'<div style="padding:11px 12px;border:1px solid #e1e9f1;border-radius:10px;background:#fbfdff;min-width:0"><small style="display:block;color:#64748b;font-weight:700;margin-bottom:5px">'+esc(k)+'</small><strong style="font-size:13px;overflow-wrap:anywhere">'+esc(v==null||v===""?"—":v)+'</strong></div>').join("")+'</div>';
  if(typeof d.showModal==="function")d.showModal();else d.setAttribute("open","");
 }
 function populateAttendanceFilters(){
  const configs=[["iaAttendanceBlock",r=>r.block||r.block_term,"All Blocks / Terms"],["iaAttendanceUnit",r=>r.target_name||r.course_or_rotation||r.unit_name||r.subject_name,"All Units / Areas"],["iaAttendanceYear",r=>r.intake_year||r.academic_year,"All Intake Years"]];
  configs.forEach(([id,get,label])=>{const el=$(id);if(!el)return;const current=el.value;const vals=[...new Set(records.map(get).map(v=>String(v||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));el.innerHTML='<option value="all">'+label+'</option>'+vals.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");if(vals.includes(current))el.value=current;});
  const el=$("iaAttendanceSession");if(el){const current=el.value,vals=[...new Map(records.filter(r=>r.session_id).map(r=>[String(r.session_id),r])).entries()];el.innerHTML='<option value="all">All Sessions</option>'+vals.map(([id,r])=>'<option value="'+esc(id)+'">'+esc(r.session_title||r.session_name||r.target_name||r.session_type||"Attendance session")+' · '+esc(dayOf(r.check_in_time||r.created_at||r.timestamp))+'</option>').join("");if(vals.some(([id])=>id===current))el.value=current;}
 }
 function render(){
  const all=filtered(),today=all.filter(r=>dayOf(r.check_in_time||r.created_at||r.timestamp)===day()),history=all.filter(r=>dayOf(r.check_in_time||r.created_at||r.timestamp)!==day());
  const count=(rows,label)=>rows.filter(r=>statusOf(r)===label).length;
  [["iaAttendanceTotal",all.length],["iaAttendanceToday",today.length],["iaAttendanceVerified",count(all,"Verified")+count(all,"Present")],["iaAttendancePending",count(all,"Pending")],["iaAttendanceTotalCard",all.length],["iaAttendanceTodayCard",today.length],["iaAttendancePresentCard",count(all,"Present")],["iaAttendancePendingCard",count(all,"Pending")],["iaAttendanceAbsentCard",count(all,"Absent")],["pastCount",history.length]].forEach(([id,v])=>{if($(id))$(id).textContent=Number(v).toLocaleString("en-KE");});
  const student=r=>r.student_name||r.student_id||"—",status=r=>'<span class="ia-status">'+esc(statusOf(r))+'</span>';
  const fillToday=rows=>{const body=$("iaAttendanceTodayRows");if(!body)return;body.innerHTML=rows.length?rows.map(r=>{const coords=r.latitude!=null&&r.longitude!=null?Number(r.latitude).toFixed(5)+", "+Number(r.longitude).toFixed(5):"—",distance=r.distance_meters??r.verified_distance_m;return'<tr><td>'+esc(student(r))+'</td><td>'+esc(r.session_type||r.location_type||"—")+'</td><td>'+esc(r.program||"—")+'</td><td>'+esc(r.target_name||r.course_or_rotation||r.unit_name||"—")+'</td><td>'+esc(r.location_address||r.address_snapshot||r.location_name||r.location_friendly_name||"—")+'</td><td>'+esc(date(r.check_in_time||r.created_at||r.timestamp))+'</td><td>'+esc(coords)+(distance==null?"":" · "+Math.round(Number(distance))+" m")+'</td><td>'+status(r)+'</td><td><button type="button" class="ia-att-view" data-att-view="today" data-att-id="'+esc(r.id||"")+'" style="border:1px solid #bfd3e8;background:#eff6ff;color:#16456d;border-radius:9px;padding:8px 12px;font-weight:700;white-space:nowrap">View details</button>'+(r.latitude!=null&&r.longitude!=null?'<button type="button" data-att-map="'+esc(r.id||"")+'" style="margin-left:6px;background:#164e83;color:#fff;border:0;border-radius:8px;padding:8px 10px;font-weight:700">View map</button>':'<span style="margin-left:6px;color:#94a3b8;font-size:11px">No GPS</span>')+'</td></tr>';}).join(""):'<tr><td colspan="9" class="ia-empty">No attendance records found for today.</td></tr>';};
  const fillHistory=rows=>{const body=$("iaAttendanceHistoryRows");if(!body)return;body.innerHTML=rows.length?rows.map(r=>'<tr><td>'+esc(student(r))+'</td><td>'+esc(r.session_type||r.location_type||(r._manual?"Manual":"—"))+'</td><td>'+esc(r.program||"—")+'</td><td>'+esc(r.target_name||r.course_or_rotation||r.unit_name||"—")+'</td><td>'+esc(date(r.check_in_time||r.created_at||r.timestamp))+'</td><td>'+status(r)+'</td><td><button type="button" class="ia-att-view" data-att-view="history" data-att-id="'+esc(r.id||"")+'" style="border:1px solid #bfd3e8;background:#eff6ff;color:#16456d;border-radius:9px;padding:8px 12px;font-weight:700;white-space:nowrap">View details</button>'+(r.latitude!=null&&r.longitude!=null?'<button type="button" data-att-map="'+esc(r.id||"")+'" style="margin-left:6px;background:#164e83;color:#fff;border:0;border-radius:8px;padding:8px 10px;font-weight:700">View map</button>':'<span style="margin-left:6px;color:#94a3b8;font-size:11px">No GPS</span>')+'</td></tr>').join(""):'<tr><td colspan="7" class="ia-empty">No past attendance records found.</td></tr>';};
  fillToday(today);fillHistory(history);
  if($("iaAttendanceNotice")&&records.length===0)message("No attendance records have been recorded for this institution yet.");
 }
 async function load(){
  api=window.CampusInstitutionAdmin;if(!api?.institutionId)return;
  try{message("Loading institution attendance…");
   const fetchAll=async build=>{const rows=[];for(let from=0;;from+=1000){const {data,error}=await build().range(from,from+999);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<1000)break;}return rows;};
   let studentRows=[];try{studentRows=await fetchAll(()=>db().from("students").select("id,user_id,admission_number,full_name,course").eq("institution_id",api.institutionId));}catch(e){console.warn("[Institution attendance] Student table unavailable; falling back to institution profiles:",e.message);}
   // The live NCHSM tenant stores its learner directory in consolidated profiles;
   // keep students-table rows when present and add any missing profile-backed users.
   let profiles=[];try{profiles=await fetchAll(()=>db().from("consolidated_user_profiles_table").select("user_id,student_id,admission_number,full_name,program,institution_id").eq("institution_id",api.institutionId).eq("role","student"));}catch(e){console.warn("[Institution attendance] Profile aliases unavailable:",e.message);}
   students=studentRows.slice();
   const knownStudents=new Set(students.flatMap(x=>[x.id,x.user_id,x.admission_number]).filter(Boolean).map(String));
   profiles.forEach(p=>{const key=String(p.user_id||p.student_id||p.admission_number||"");if(key&&!knownStudents.has(key)){students.push({id:p.user_id||p.student_id,user_id:p.user_id,admission_number:p.admission_number||p.student_id,full_name:p.full_name,course:p.program});knownStudents.add(key);}});
   const studentSelect=$("iaAttStudent");if(studentSelect){const previous=studentSelect.value;studentSelect.replaceChildren();const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Select student";studentSelect.append(placeholder);students.forEach(x=>{const o=document.createElement("option");o.value=String(x.id||x.user_id);o.textContent=(x.full_name||x.admission_number||x.id)+" · "+(x.admission_number||"");studentSelect.append(o);});if(students.some(x=>String(x.user_id||x.id)===previous))studentSelect.value=previous;}
   // Geo logs may identify a learner by auth user ID, student row ID,
   // admission number or profile student ID. Resolve all aliases first.
   const studentKeys=[...new Set([...students.flatMap(x=>[x.id,x.user_id,x.admission_number]),...profiles.flatMap(x=>[x.student_id,x.admission_number])].filter(Boolean).map(String))];
   const userIds=[...new Set([...students.flatMap(x=>[x.id,x.user_id]),...profiles.map(x=>x.user_id)].filter(Boolean).map(String))];
   let logs=[];
   for(let i=0;i<studentKeys.length;i+=150){
    const batch=studentKeys.slice(i,i+150);
    const page=await fetchAll(()=>db().from("geo_attendance_logs").select("*").in("student_id",batch).eq("institution_id",api.institutionId).order("check_in_time",{ascending:false}));
    logs.push(...page);
   }
   for(let i=0;i<userIds.length;i+=150){
    const batch=userIds.slice(i,i+150);
    const page=await fetchAll(()=>db().from("geo_attendance_logs").select("*").in("user_id",batch).eq("institution_id",api.institutionId).order("check_in_time",{ascending:false}));
    logs.push(...page);
   }
   // Always query the institution_id-scoped manual attendance table, even when
   // the institution has no student identifiers and therefore no geo-log batch.
   let manualRows=[];try{manualRows=await fetchAll(()=>db().from("attendance").select("id,student_id,date,timestamp,course_or_rotation,status,marked_by,institution_id").eq("institution_id",api.institutionId).order("timestamp",{ascending:false}));}catch(e){console.warn("[Institution attendance] Manual attendance history unavailable:",e.message);}
   const byStudentKey=new Map(),profileByKey=new Map();
   students.forEach(x=>{[x.id,x.user_id,x.admission_number].filter(Boolean).forEach(k=>byStudentKey.set(String(k),x));});
   profiles.forEach(p=>{[p.user_id,p.student_id,p.admission_number].filter(Boolean).forEach(k=>profileByKey.set(String(k),p));});
   const enrichedLogs=[...new Map(logs.map(x=>[String(x.id||x.student_id)+":"+String(x.check_in_time||x.created_at||""),x])).values()].map(x=>{const st=byStudentKey.get(String(x.student_id||x.user_id))||{},p=profileByKey.get(String(x.student_id||x.user_id))||{};return{...x,student_name:x.student_name||st.full_name||p.full_name||x.student_id,registration_number:x.registration_number||st.admission_number||p.admission_number||x.student_id,program:x.program||st.course||p.program||""};});
   const normalizedManualRows=manualRows.map(x=>{const st=byStudentKey.get(String(x.student_id))||{},p=profileByKey.get(String(x.student_id))||{};return{id:"manual-"+x.id,student_name:st.full_name||p.full_name||st.admission_number||x.student_id,student_id:st.admission_number||p.admission_number||x.student_id,registration_number:st.admission_number||p.admission_number||"",program:st.course||p.program||"",session_type:(String(x.course_or_rotation||"").split(" · ")[0]||"Manual"),location_type:(String(x.course_or_rotation||"").split(" · ")[0]||"manual").toLowerCase(),target_name:String(x.course_or_rotation||"Manual check-in").split(" · ").slice(1).join(" · ")||"Manual check-in",check_in_time:x.timestamp||x.date,attendance_status:x.status||"Present",is_verified:String(x.status||"").toLowerCase()==="present",institution_id:api.institutionId,_manual:true};});
   records=[...enrichedLogs,...normalizedManualRows].sort((a,b)=>new Date(b.check_in_time||b.created_at||0)-new Date(a.check_in_time||a.created_at||0));
   populateAttendanceFilters();
   render();message("Loaded "+records.length+" geo and manual attendance records for "+(api.institution?.name||"this institution")+".");
  }catch(e){console.error("[Institution attendance]",e);message("Attendance could not be loaded: "+e.message,true);}
 }
 async function ensureExcelJS(){
  if(window.ExcelJS)return window.ExcelJS;
  if(window.__iaExcelJsPromise)return window.__iaExcelJsPromise;
  window.__iaExcelJsPromise=new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";s.onload=()=>window.ExcelJS?resolve(window.ExcelJS):reject(new Error("Excel export library did not initialize."));s.onerror=()=>reject(new Error("Excel export library could not be loaded. Check your connection and try again."));document.head.append(s);});
  try{return await window.__iaExcelJsPromise;}catch(e){window.__iaExcelJsPromise=null;throw e;}
 }
 async function exportCsv(){
  const rows=filtered();if(!rows.length){message("No attendance records match the current filters.",true);return;}
  const btn=$("iaAttendanceExport");if(btn){btn.disabled=true;btn.dataset.originalText=btn.textContent;btn.textContent="Preparing Excel…";}
  try{
   const Excel=await ensureExcelJS(),wb=new Excel.Workbook();wb.creator="Campus Nexus";wb.created=new Date();wb.subject="Institution attendance report";
   const navy="FF123B5D",blue="FF1D5F91",pale="FFEAF2F8",green="FFD1FAE5",red="FFFEE2E2",amber="FFFEF3C7",border="FFD9E2EC",white="FFFFFFFF";
   const institution=api?.institution?.name||"Institution Attendance";
   const summary=wb.addWorksheet("SUMMARY",{views:[{state:"frozen",ySplit:5}],pageSetup:{paperSize:9,orientation:"landscape",fitToPage:true,fitToWidth:1}});
   summary.mergeCells("A1:J1");summary.getCell("A1").value=String(institution).toUpperCase();summary.getCell("A1").font={bold:true,size:16,color:{argb:white}};summary.getCell("A1").fill={type:"pattern",pattern:"solid",fgColor:{argb:navy}};summary.getCell("A1").alignment={horizontal:"center",vertical:"middle"};summary.getRow(1).height=32;
   summary.mergeCells("A2:J2");summary.getCell("A2").value="INSTITUTIONAL ATTENDANCE SUMMARY";summary.getCell("A2").font={bold:true,size:13,color:{argb:navy}};summary.getCell("A2").alignment={horizontal:"center"};summary.getRow(2).height=24;
   summary.mergeCells("A3:J3");summary.getCell("A3").value="Generated: "+new Date().toLocaleString("en-KE")+" | Records in report: "+rows.length;summary.getCell("A3").alignment={horizontal:"center"};summary.getCell("A3").font={italic:true,color:{argb:"FF64748B"}};
   const counts={Present:0,Verified:0,Absent:0,Late:0,Excused:0,Pending:0};rows.forEach(r=>{const s=statusOf(r);counts[s]=(counts[s]||0)+1;});
   summary.addRow([]);summary.addRow(["TOTAL RECORDS",rows.length,"PRESENT",counts.Present||0,"ABSENT",counts.Absent||0,"LATE",counts.Late||0,"PENDING",counts.Pending||0]);
   summary.getRow(5).eachCell(c=>{c.font={bold:true,color:{argb:navy}};c.fill={type:"pattern",pattern:"solid",fgColor:{argb:pale}};c.alignment={horizontal:"center"};c.border={bottom:{style:"thin",color:{argb:border}}};});
   summary.addRow(["STATUS","COUNT","ATTENDANCE SHARE"]);const statusHeader=summary.lastRow;statusHeader.font={bold:true,color:{argb:white}};statusHeader.fill={type:"pattern",pattern:"solid",fgColor:{argb:blue}};
   ["Present","Verified","Absent","Late","Excused","Pending"].forEach(s=>summary.addRow([s,counts[s]||0,rows.length?((counts[s]||0)/rows.length):0]));
   for(let r=7;r<=summary.rowCount;r++){summary.getCell(r,3).numFmt="0.0%";summary.getRow(r).eachCell(c=>{c.border={bottom:{style:"hair",color:{argb:border}}};if(r%2===0)c.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFF8FAFC"}};});}
   const groupMap=new Map();rows.forEach(r=>{const key=[r.block||r.block_term||"N/A",r.intake_year||"N/A",r.program||"N/A",r.target_name||r.course_or_rotation||r.unit_name||"General",r.session_type||r.location_type||"General"].join("|");if(!groupMap.has(key))groupMap.set(key,{block:r.block||r.block_term||"N/A",intake:r.intake_year||"N/A",program:r.program||"N/A",unit:r.target_name||r.course_or_rotation||r.unit_name||"General",type:r.session_type||r.location_type||"General",total:0,present:0,absent:0,pending:0,late:0,excused:0});const g=groupMap.get(key);g.total++;const s=statusOf(r).toLowerCase();if(s==="present"||s==="verified")g.present++;else if(s==="absent")g.absent++;else if(s==="late")g.late++;else if(s==="excused")g.excused++;else g.pending++;});
   summary.addRow([]);summary.addRow(["BLOCK / TERM","INTAKE","PROGRAM","UNIT / CLINICAL AREA","SESSION TYPE","RECORDS","PRESENT / VERIFIED","ABSENT","PENDING","ATTENDANCE %"]);const gh=summary.lastRow;gh.font={bold:true,color:{argb:white}};gh.fill={type:"pattern",pattern:"solid",fgColor:{argb:blue}};gh.alignment={horizontal:"center",vertical:"middle",wrapText:true};gh.height=32;
   [...groupMap.values()].sort((a,b)=>String(a.block).localeCompare(String(b.block),undefined,{numeric:true})||String(a.unit).localeCompare(String(b.unit))).forEach(g=>summary.addRow([g.block,g.intake,g.program,g.unit,g.type,g.total,g.present,g.absent,g.pending+g.late+g.excused,g.total?g.present/g.total:0]));
   for(let r=gh.number+1;r<=summary.rowCount;r++){summary.getCell(r,10).numFmt="0.0%";summary.getRow(r).eachCell(c=>{c.border={bottom:{style:"hair",color:{argb:border}}};if(r%2===0)c.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFF8FAFC"}};});}
   [18,14,16,26,22,12,18,12,12,16].forEach((w,i)=>summary.getColumn(i+1).width=w);
   const detail=wb.addWorksheet("ATTENDANCE REGISTER",{views:[{state:"frozen",ySplit:4}],autoFilter:{from:"A4",to:"O4"},pageSetup:{paperSize:9,orientation:"landscape",fitToPage:true,fitToWidth:1}});
   detail.mergeCells("A1:O1");detail.getCell("A1").value=String(institution).toUpperCase();detail.getCell("A1").font={bold:true,size:15,color:{argb:white}};detail.getCell("A1").fill={type:"pattern",pattern:"solid",fgColor:{argb:navy}};detail.getCell("A1").alignment={horizontal:"center"};detail.getRow(1).height=30;
   detail.mergeCells("A2:O2");detail.getCell("A2").value="ATTENDANCE REGISTER · FILTERED REPORT";detail.getCell("A2").font={bold:true,size:12,color:{argb:navy}};detail.getCell("A2").alignment={horizontal:"center"};
   detail.mergeCells("A3:O3");detail.getCell("A3").value="Generated "+new Date().toLocaleString("en-KE")+" · "+rows.length+" records";detail.getCell("A3").alignment={horizontal:"center"};detail.getCell("A3").font={italic:true,color:{argb:"FF64748B"}};
   const headers=["S/NO","STUDENT NAME","ADMISSION NO.","PROGRAM","BLOCK / TERM","INTAKE YEAR","SESSION TYPE","UNIT / TARGET","DATE & TIME","STATUS","VERIFIED","LOCATION","GPS COORDINATES","DISTANCE (M)","GPS ACCURACY (M)"];
   detail.addRow(headers);const dh=detail.getRow(4);dh.font={bold:true,color:{argb:white}};dh.fill={type:"pattern",pattern:"solid",fgColor:{argb:blue}};dh.alignment={horizontal:"center",vertical:"middle",wrapText:true};dh.height=34;
   rows.forEach((r,i)=>{const lat=r.latitude,lng=r.longitude;detail.addRow([i+1,r.student_name||"—",r.registration_number||r.student_id||"—",r.program||"—",r.block||r.block_term||"—",r.intake_year||"—",r.session_type||r.location_type||(r._manual?"Manual":"—"),r.target_name||r.course_or_rotation||r.unit_name||"—",date(r.check_in_time||r.created_at||r.timestamp),statusOf(r),r.is_verified===true?"Yes":"No",r.location_address||r.address_snapshot||r.location_name||r.location_friendly_name||"—",lat!=null&&lng!=null?Number(lat).toFixed(6)+", "+Number(lng).toFixed(6):"—",r.distance_meters??r.verified_distance_m??"",r.accuracy_m??""]);const row=detail.lastRow;row.eachCell(c=>{c.border={bottom:{style:"hair",color:{argb:border}}};if(i%2===1)c.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFF8FAFC"}};});const st=statusOf(r);const cell=row.getCell(10);if(st==="Present"||st==="Verified")cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:green}};else if(st==="Absent")cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:red}};else if(st==="Late"||st==="Pending")cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:amber}};});
   [8,26,18,16,15,13,18,26,22,14,12,28,24,14,16].forEach((w,i)=>detail.getColumn(i+1).width=w);
   const buffer=await wb.xlsx.writeBuffer(),blob=new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="Institution_Attendance_"+new Date().toISOString().slice(0,10)+".xlsx";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);message("Excel attendance report exported: "+rows.length+" records.");
  }catch(e){console.error("[Institution attendance export]",e);message("Excel export failed: "+e.message,true);}
  finally{if(btn){btn.disabled=false;btn.textContent=btn.dataset.originalText||"Export Excel";}}
 }
 function resetFilters(){["iaAttendanceSearch","iaAttendanceProgram","iaAttendanceStatus","iaAttendanceType","iaAttendanceGps","iaAttendanceBlock","iaAttendanceUnit","iaAttendanceYear","iaAttendanceSession"].forEach(id=>{const el=$(id);if(el)el.value=id==="iaAttendanceSearch"?"":"all";});["iaAttendanceDateFrom","iaAttendanceDateTo"].forEach(id=>{const el=$(id);if(el)el.value="";});render();}
 function printAttendance(){document.body.classList.add("ia-print-attendance");const cleanup=()=>document.body.classList.remove("ia-print-attendance");window.addEventListener("afterprint",cleanup,{once:true});window.print();setTimeout(cleanup,5000);}
 async function recordManual(event){
  event.preventDefault();if(!api?.user?.id){message("Your institution session is still loading. Refresh the page and try again.",true);return;}
  const studentId=$("iaAttStudent")?.value;if(!studentId){message("Select a student first.",true);return;}
  const dateValue=$("iaAttDate")?.value||day(),timeValue=$("iaAttTime")?.value||"12:00";
  const session=$("iaAttSession")?.value||"classroom",department=$("att_department")?.value.trim()||"",course=$("iaAttTarget")?.value.trim()||"",program=$("att_program")?.value||"",block=$("att_block_term")?.value||"",location=$("att_location")?.value.trim()||"",target=[department,course,program,block,location].filter(Boolean).join(" · ")||"Manual check-in";
  const payload={institution_id:api.institutionId,student_id:studentId,date:dateValue,timestamp:new Date(dateValue+"T"+timeValue+":00").toISOString(),course_or_rotation:[session,target].filter(Boolean).join(" · "),status:"Present",marked_by:api.user.id};
  try{const {error}=await db().from("attendance").insert(payload);if(error)throw error;message("Manual attendance recorded.");$("iaManualAttendanceForm")?.reset();if($("iaAttDate"))$("iaAttDate").value=day();await load();}catch(e){message("Manual attendance could not be recorded: "+e.message,true);}
 }
 let attendanceMap=null;
 async function showAttendanceMap(id){
  const r=records.find(x=>String(x.id||"")===String(id));
  if(!r||r.latitude==null||r.longitude==null){message("GPS coordinates were not captured for this check-in.",true);return;}
  const lat=Number(r.latitude),lng=Number(r.longitude);
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180){message("The stored GPS coordinates are invalid.",true);return;}
  let d=document.getElementById("iaAttendanceMapDialog");
  if(!d){d=document.createElement("dialog");d.id="iaAttendanceMapDialog";d.style.cssText="width:min(900px,calc(100vw - 24px));max-width:900px;padding:0;border:1px solid #dbe5ef;border-radius:16px";
   d.innerHTML='<header style="padding:14px 18px;background:#f4f8fc;display:flex;justify-content:space-between;align-items:center"><strong>Student check-in location</strong><button type="button" data-map-close style="padding:6px 12px">×</button></header><div id="iaAttendanceMapCanvas" style="height:60vh;min-height:320px"></div><footer style="padding:12px 16px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><span id="iaAttendanceMapCoords"></span><a id="iaAttendanceGoogleMaps" target="_blank" rel="noopener">Open in Google Maps</a></footer>';
   document.body.append(d);d.querySelector("[data-map-close]").addEventListener("click",()=>d.close());d.addEventListener("click",e=>{if(e.target===d)d.close();});d.addEventListener("close",()=>{if(attendanceMap){attendanceMap.remove();attendanceMap=null;}});
  }
  const name=r.student_name||r.registration_number||r.student_id||"Student";
  d.querySelector("#iaAttendanceMapCoords").textContent=name+" · "+lat.toFixed(6)+", "+lng.toFixed(6);
  d.querySelector("#iaAttendanceGoogleMaps").href="https://www.google.com/maps?q="+encodeURIComponent(lat+","+lng);
  if(!d.open)d.showModal();
  try{
   if(!window.L){
    if(!document.getElementById("ia-att-leaflet-css")){const css=document.createElement("link");css.id="ia-att-leaflet-css";css.rel="stylesheet";css.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";document.head.append(css);}
    await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";script.onload=resolve;script.onerror=()=>reject(new Error("Map service could not be loaded."));document.head.append(script);});
   }
   if(attendanceMap)attendanceMap.remove();
   attendanceMap=L.map(d.querySelector("#iaAttendanceMapCanvas")).setView([lat,lng],17);
   L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(attendanceMap);
   L.marker([lat,lng]).addTo(attendanceMap).bindPopup(String(name).replace(/[<>&"]/g,"")).openPopup();
   L.circle([lat,lng],{radius:50,color:"#2563eb",fillColor:"#2563eb",fillOpacity:.1}).addTo(attendanceMap);
   setTimeout(()=>attendanceMap&&attendanceMap.invalidateSize(),150);
  }catch(error){message(error.message||"Map could not be displayed.",true);}
 }
 document.addEventListener("click",e=>{const map=e.target.closest("[data-att-map]");if(map){showAttendanceMap(map.dataset.attMap);return;}const b=e.target.closest("[data-att-view]");if(b)showRecordDetails(b.dataset.attId);});
 function init(){["iaAttendanceSearch","iaAttendanceProgram","iaAttendanceStatus","iaAttendanceType","iaAttendanceDateFrom","iaAttendanceDateTo","iaAttendanceGps","iaAttendanceBlock","iaAttendanceUnit","iaAttendanceYear","iaAttendanceSession"].forEach(id=>$(id)?.addEventListener(id==="iaAttendanceSearch"?"input":"change",render));$("iaAttendanceRefresh")?.addEventListener("click",load);$("iaAttendanceExport")?.addEventListener("click",exportCsv);$("iaAttendanceReset")?.addEventListener("click",resetFilters);$("iaAttendanceQuickReset")?.addEventListener("click",resetFilters);$("iaAttendancePrint")?.addEventListener("click",printAttendance);$("iaAttendanceQuickCheckin")?.addEventListener("click",()=>{$("iaManualAttendanceForm")?.scrollIntoView({behavior:"smooth",block:"center"});$("iaAttStudent")?.focus({preventScroll:true});});$("iaAttendanceQuickRefresh")?.addEventListener("click",load);$("iaAttendanceQuickExport")?.addEventListener("click",exportCsv);$("iaAttendanceApplyFilters")?.addEventListener("click",render);document.addEventListener("click",e=>{if(e.target.closest('#iaNav [data-view="attendance"]'))setTimeout(load,100);});$("iaManualAttendanceForm")?.addEventListener("submit",recordManual);if($("iaAttDate"))$("iaAttDate").value=day();api=window.CampusInstitutionAdmin;if(api?.institutionId&&$("view-attendance")?.classList.contains("active"))load();}
 window.addEventListener("campus:institution-context-ready",()=>{api=window.CampusInstitutionAdmin;if(api?.institutionId&&$("view-attendance")?.classList.contains("active"))load();});
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
 window.InstitutionAdminAttendance={refresh:load,export:exportCsv,reset:resetFilters,print:printAttendance,filter:render};
})();