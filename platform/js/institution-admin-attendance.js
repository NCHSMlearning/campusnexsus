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
 function statusOf(r){const v=String(r.attendance_status||r.status||"").toLowerCase();if(r.is_verified===true||["present","verified","approved"].includes(v))return"Present";if(v.includes("absent")||v.includes("missed"))return"Absent";return"Pending";}
 function filtered(){const q=($("iaAttendanceSearch")?.value||"").toLowerCase().trim(),st=$("iaAttendanceStatus")?.value||"all",type=$("iaAttendanceType")?.value||"all",program=$("iaAttendanceProgram")?.value||"all";return records.filter(r=>(!q||[r.student_name,r.student_id,r.registration_number,r.program,r.target_name,r.session_type,r.location_address,r.location_name,r.address_snapshot,r.unit_name].some(v=>String(v??"").toLowerCase().includes(q)))&&(program==="all"||(program==="krchn"?String(r.program||"").toUpperCase()==="KRCHN":String(r.program||"").toUpperCase()!=="KRCHN"))&&(st==="all"||statusOf(r).toLowerCase()===st)&&(type==="all"||String(r.session_type||r.location_type||"").toLowerCase()===type));}
 function render(){
  const all=filtered(),today=all.filter(r=>dayOf(r.check_in_time||r.created_at||r.timestamp)===day()),history=all.filter(r=>dayOf(r.check_in_time||r.created_at||r.timestamp)!==day());
  const count=(rows,label)=>rows.filter(r=>statusOf(r)===label).length;
  [["iaAttendanceTotal",all.length],["iaAttendanceToday",today.length],["iaAttendanceVerified",count(all,"Present")],["iaAttendancePending",count(all,"Pending")],["iaAttendanceTotalCard",all.length],["iaAttendanceTodayCard",today.length],["iaAttendancePresentCard",count(all,"Present")],["iaAttendancePendingCard",count(all,"Pending")],["iaAttendanceAbsentCard",count(all,"Absent")],["pastCount",history.length]].forEach(([id,v])=>{if($(id))$(id).textContent=Number(v).toLocaleString("en-KE");});
  const student=r=>r.student_name||r.student_id||"—",status=r=>'<span class="ia-status">'+esc(statusOf(r))+'</span>';
  const fillToday=rows=>{const body=$("iaAttendanceTodayRows");if(!body)return;body.innerHTML=rows.length?rows.map(r=>{const coords=r.latitude!=null&&r.longitude!=null?Number(r.latitude).toFixed(5)+", "+Number(r.longitude).toFixed(5):"—",distance=r.distance_meters??r.verified_distance_m;return'<tr><td>'+esc(student(r))+'</td><td>'+esc(r.session_type||r.location_type||"—")+'</td><td>'+esc(r.program||"—")+'</td><td>'+esc(r.target_name||r.course_or_rotation||r.unit_name||"—")+'</td><td>'+esc(r.location_address||r.address_snapshot||r.location_name||r.location_friendly_name||"—")+'</td><td>'+esc(date(r.check_in_time||r.created_at||r.timestamp))+'</td><td>'+esc(coords)+(distance==null?"":" · "+Math.round(Number(distance))+" m")+'</td><td>'+status(r)+'</td><td>—</td></tr>';}).join(""):'<tr><td colspan="9" class="ia-empty">No attendance records found for today.</td></tr>';};
  const fillHistory=rows=>{const body=$("iaAttendanceHistoryRows");if(!body)return;body.innerHTML=rows.length?rows.map(r=>'<tr><td>'+esc(student(r))+'</td><td>'+esc(r.session_type||r.location_type||(r._manual?"Manual":"—"))+'</td><td>'+esc(r.program||"—")+'</td><td>'+esc(r.target_name||r.course_or_rotation||r.unit_name||"—")+'</td><td>'+esc(date(r.check_in_time||r.created_at||r.timestamp))+'</td><td>'+status(r)+'</td><td>—</td></tr>').join(""):'<tr><td colspan="7" class="ia-empty">No past attendance records found.</td></tr>';};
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
   const normalizedManualRows=manualRows.map(x=>{const st=byStudentKey.get(String(x.student_id))||{},p=profileByKey.get(String(x.student_id))||{};return{id:"manual-"+x.id,student_name:st.full_name||p.full_name||st.admission_number||x.student_id,student_id:st.admission_number||p.admission_number||x.student_id,registration_number:st.admission_number||p.admission_number||"",program:st.course||p.program||"",session_type:"Manual",location_type:"manual",target_name:x.course_or_rotation||"Manual check-in",check_in_time:x.timestamp||x.date,attendance_status:x.status||"Present",is_verified:String(x.status||"").toLowerCase()==="present",institution_id:api.institutionId,_manual:true};});
   records=[...enrichedLogs,...normalizedManualRows].sort((a,b)=>new Date(b.check_in_time||b.created_at||0)-new Date(a.check_in_time||a.created_at||0));
   render();message("Loaded "+records.length+" geo and manual attendance records for "+(api.institution?.name||"this institution")+".");
  }catch(e){console.error("[Institution attendance]",e);message("Attendance could not be loaded: "+e.message,true);}
 }
 function exportCsv(){const rows=filtered();if(!rows.length){message("No attendance records to export.",true);return;}const cols=["student_name","student_id","registration_number","program","session_type","target_name","check_in_time","attendance_status","is_verified","distance_meters","accuracy_m","latitude","longitude","institution_id"];const csv=[cols.join(","),...rows.map(r=>cols.map(k=>'"'+String(r[k]??"").replace(/"/g,'""')+'"').join(","))].join("\n");const a=document.createElement("a");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.href=url;a.download="Institution_Attendance.csv";a.click();URL.revokeObjectURL(url);}
 function resetFilters(){["iaAttendanceSearch","iaAttendanceProgram","iaAttendanceStatus","iaAttendanceType"].forEach((id,i)=>{const el=$(id);if(el)el.value=i===0?"":"all";});render();}
 function printAttendance(){document.body.classList.add("ia-print-attendance");const cleanup=()=>document.body.classList.remove("ia-print-attendance");window.addEventListener("afterprint",cleanup,{once:true});window.print();setTimeout(cleanup,5000);}
 async function recordManual(event){
  event.preventDefault();if(!api?.user?.id)return;
  const studentId=$("iaAttStudent")?.value;if(!studentId){message("Select a student first.",true);return;}
  const dateValue=$("iaAttDate")?.value||day(),timeValue=$("iaAttTime")?.value||"12:00";
  const session=$("iaAttSession")?.value||"classroom",target=$("iaAttTarget")?.value.trim()||"";
  const payload={institution_id:api.institutionId,student_id:studentId,date:dateValue,timestamp:new Date(dateValue+"T"+timeValue+":00").toISOString(),course_or_rotation:[session,target].filter(Boolean).join(" · "),status:"Present",marked_by:api.user.id};
  try{const {error}=await db().from("attendance").insert(payload);if(error)throw error;message("Manual attendance recorded.");$("iaManualAttendanceForm")?.reset();if($("iaAttDate"))$("iaAttDate").value=day();await load();}catch(e){message("Manual attendance could not be recorded: "+e.message,true);}
 }
 function init(){["iaAttendanceSearch","iaAttendanceProgram","iaAttendanceStatus","iaAttendanceType"].forEach(id=>$(id)?.addEventListener(id==="iaAttendanceSearch"?"input":"change",render));$("iaAttendanceRefresh")?.addEventListener("click",load);$("iaAttendanceExport")?.addEventListener("click",exportCsv);$("iaAttendanceReset")?.addEventListener("click",resetFilters);$("iaAttendancePrint")?.addEventListener("click",printAttendance);document.addEventListener("click",e=>{if(e.target.closest('#iaNav [data-view="attendance"]'))setTimeout(load,100);});$("iaManualAttendanceForm")?.addEventListener("submit",recordManual);if($("iaAttDate"))$("iaAttDate").value=day();api=window.CampusInstitutionAdmin;if(api?.institutionId&&$("view-attendance")?.classList.contains("active"))load();}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
 window.InstitutionAdminAttendance={refresh:load,export:exportCsv,reset:resetFilters,print:printAttendance};
})();