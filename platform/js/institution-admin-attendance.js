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
   let profiles=[];try{profiles=await fetchAll(()=>db().from("consolidated_user_profiles_table").select("user_id,student_id,admission_number,full_name,program,year_of_study,institution_id").eq("institution_id",api.institutionId).eq("role","student"));}catch(e){console.warn("[Institution attendance] Profile aliases unavailable:",e.message);}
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
   let manualRows=[];try{manualRows=await fetchAll(()=>db().from("attendance").select("id,student_id,date,timestamp,course_or_rotation,status,marked_by,institution_id").eq("institution_id",api.institutionId).order("timestamp",{ascending:false}));}catch(e){throw new Error("Manual attendance history unavailable: "+e.message);}
   const byStudentKey=new Map(),profileByKey=new Map();
   students.forEach(x=>{[x.id,x.user_id,x.admission_number].filter(Boolean).forEach(k=>byStudentKey.set(String(k),x));});
   profiles.forEach(p=>{[p.user_id,p.student_id,p.admission_number].filter(Boolean).forEach(k=>profileByKey.set(String(k),p));});
   const enrichedLogs=[...new Map(logs.map(x=>[String(x.id||x.student_id)+":"+String(x.check_in_time||x.created_at||""),x])).values()].map(x=>{const st=byStudentKey.get(String(x.student_id||x.user_id))||{},p=profileByKey.get(String(x.student_id||x.user_id))||{};return{...x,student_name:x.student_name||st.full_name||p.full_name||x.student_id,registration_number:x.registration_number||st.admission_number||p.admission_number||x.student_id,program:x.program||st.course||p.program||""};});
   const normalizedManualRows=manualRows.map(x=>{const st=byStudentKey.get(String(x.student_id))||{},p=profileByKey.get(String(x.student_id))||{},parts=String(x.course_or_rotation||"").split(" · "),targetParts=parts.slice(1);return{id:"manual-"+x.id,student_name:st.full_name||p.full_name||st.admission_number||x.student_id,student_id:st.admission_number||p.admission_number||x.student_id,registration_number:st.admission_number||p.admission_number||"",program:st.course||p.program||"",year_of_study:p.year_of_study||st.year_of_study||"",block:targetParts[3]||"",unit_name:targetParts[1]||"",session_type:parts[0]||"Manual",location_type:(parts[0]||"manual").toLowerCase(),target_name:targetParts.join(" · ")||"Manual check-in",check_in_time:x.timestamp||x.date,attendance_status:x.status||"Present",is_verified:String(x.status||"").toLowerCase()==="present",institution_id:api.institutionId,_manual:true};});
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
 async function exportCsv() {
        let ExcelJS; try { ExcelJS = await ensureExcelJS(); } catch (e) { message('Excel library unavailable: ' + e.message, true); return; }

        const filterDate = String($('iaAttendanceDateFrom')?.value ?? '').trim();
        const filterDateFrom = String($('iaAttendanceDateFrom')?.value ?? '').trim();
        const filterDateTo = String($('iaAttendanceDateTo')?.value ?? '').trim();
        const filterBlock = String($('iaAttendanceBlock')?.value ?? 'all').trim() || 'all';
        const filterUnit = String($('iaAttendanceUnit')?.value ?? 'all').trim() || 'all';
        const filterYear = String($('iaAttendanceYear')?.value ?? 'all').trim() || 'all';
        const filterSessionType = String($('iaAttendanceType')?.value ?? 'all').trim() || 'all';
        const searchText = String($('iaAttendanceSearch')?.value ?? '').trim();
        const hasFilters = Boolean(filterDate || filterDateFrom || filterDateTo ||
            ($('iaAttendanceBlock')?.value || 'All') !== 'all' ||
            ($('iaAttendanceUnit')?.value || 'All') !== 'all' ||
            ($('iaAttendanceYear')?.value || 'All') !== 'all' ||
            ($('iaAttendanceType')?.value || 'All') !== 'all' || searchText);

        const source = filtered().filter(l => String(l.session_type || '').toLowerCase() !== 'lecturer check-in');
        const selectedSession = null;

        if (!source.length) {
            message('No records match the current filters.', 'warning');
            return;
        }

        const typeLabel = 'Institution-wide';

        const displayBlock = value => String(value || 'N/A').toLowerCase().startsWith('block') ? String(value) : `Block ${value || 'N/A'}`;

        const groups = {};
        source.forEach(log => {
            const block = (log.block || 'N/A').trim();
            const intake = String(log.intake_year || 'N/A');
            const unit = (log.unit_name || log.target_name || 'General').trim();
            const program = (log.program || 'KRCHN').trim();
            const sessionType = (log.session_type || 'Class').trim();
            const key = `${block}|${intake}|${program}|${unit}|${sessionType}`.toLowerCase();

            if (!groups[key]) groups[key] = {
                block, blockDisplay: displayBlock(block),
                intake, program, unit, sessionType, logs: []
            };
            groups[key].logs.push(log);
        });

        const classList = Object.values(groups).sort((a, b) => {
            const c1 = String(a.block).localeCompare(String(b.block), undefined, { numeric: true });
            if (c1) return c1;
            return a.unit.localeCompare(b.unit);
        });

        const PURPLE = 'FF4F46E5';
        const nairobiDate = value => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(d); };
        const PURPLE_LIGHT = 'FFEEF2FF';
        const GREEN = 'FF10B981';
        const GREEN_LIGHT = 'FFD1FAE5';
        const RED = 'FFEF4444';
        const RED_LIGHT = 'FFFEE2E2';
        const AMBER = 'FFF59E0B';
        const AMBER_LIGHT = 'FFFEF3C7';
        const GREY = 'FF94A3B8';
        const GREY_LIGHT = 'FFF1F5F9';
        const DARK = 'FF0F172A';
        const BORDER = 'FFE2E8F0';

        const wb = new ExcelJS.Workbook();
        wb.creator = 'Campus Nexus';
        wb.created = new Date();

        // ============================================================
        // WORKBOOK SUMMARY SHEET
        // ============================================================
        const summaryWs = wb.addWorksheet('SUMMARY', {
            pageSetup: {
                paperSize: 9,
                orientation: 'landscape',
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 0,
                margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
            }
        });

        const SUMMARY_PURPLE = 'FF4F46E5';
        const SUMMARY_PURPLE_LIGHT = 'FFEEF2FF';
        const SUMMARY_GREEN_LIGHT = 'FFD1FAE5';
        const SUMMARY_RED_LIGHT = 'FFFEE2E2';
        const SUMMARY_AMBER_LIGHT = 'FFFEF3C7';
        const SUMMARY_DARK = 'FF0F172A';
        const SUMMARY_GREY = 'FF64748B';
        const SUMMARY_BORDER = 'FFE2E8F0';
        const summaryCols = 12;

        const summaryMerge = (row, value, opts = {}) => {
            summaryWs.mergeCells(row, 1, row, summaryCols);
            const cell = summaryWs.getCell(row, 1);
            cell.value = value;
            cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            if (opts.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opts.fill } };
            if (opts.font) cell.font = opts.font;
            if (opts.height) summaryWs.getRow(row).height = opts.height;
        };

        let sr = 1;
        summaryMerge(sr++, String(api?.institution?.name || 'INSTITUTION').toUpperCase(), {
            fill: SUMMARY_PURPLE,
            font: { bold: true, color: { argb: 'FFFFFFFF' }, size: 16 },
            height: 34
        });
        summaryMerge(sr++, 'INSTITUTIONAL ATTENDANCE SUMMARY', {
            fill: SUMMARY_PURPLE_LIGHT,
            font: { bold: true, color: { argb: SUMMARY_PURPLE }, size: 13 },
            height: 24
        });
        summaryMerge(sr++, `${[...new Set(source.map(x => x.program).filter(Boolean))].join(', ') || 'All Programs'} | Generated: ${new Date().toLocaleString('en-GB')}`, {
            font: { color: { argb: SUMMARY_DARK }, size: 11 },
            height: 22
        });

        sr++;
        const summaryHeaders = [
            'S/NO', 'CLASS / BLOCK', 'INTAKE', 'PROGRAM', 'UNIT', 'SESSION TYPE',
            'STUDENTS', 'PRESENT', 'ABSENT', 'PENDING', 'ATTENDANCE %', 'ABSENCE %'
        ];
        summaryHeaders.forEach((value, i) => {
            const cell = summaryWs.getCell(sr, i + 1);
            cell.value = value;
            cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_PURPLE } };
            cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            cell.border = {
                top: { style: 'thin', color: { argb: SUMMARY_BORDER } },
                bottom: { style: 'thin', color: { argb: SUMMARY_BORDER } },
                left: { style: 'thin', color: { argb: SUMMARY_BORDER } },
                right: { style: 'thin', color: { argb: SUMMARY_BORDER } }
            };
        });
        summaryWs.getRow(sr).height = 30;
        const summaryHeaderRow = sr;
        sr++;

        const summaryRows = [];

        classList.forEach((cls, index) => {
            const studentMap = {};
            cls.logs.forEach(log => {
                const reg = String(log.registration_number || log.student_id || log.student_name || 'N/A').trim();
                if (!studentMap[reg]) studentMap[reg] = {};
                const iso = nairobiDate(
                    log.check_in_time || log.timestamp || log.date || log.created_at
                );
                if (!iso) return;

                const status = String(log.attendance_status || log.status || '').toLowerCase();
                const verified = log.is_verified === true || status === 'present' || status === 'verified';
                let mark = '-';
                if (verified) mark = '✓';
                else if (status === 'absent') mark = 'A';
                else if (status === 'pending' || status === '') mark = 'P';

                const rank = { '✓': 4, 'P': 3, 'A': 2, '-': 0 };
                if (!studentMap[reg][iso] || rank[mark] > rank[studentMap[reg][iso]]) {
                    studentMap[reg][iso] = mark;
                }
            });

            const students = Object.values(studentMap);
            const dates = [...new Set(cls.logs.map(l =>
                nairobiDate(l.check_in_time || l.timestamp || l.date || l.created_at) || null
            ).filter(Boolean))];

            const totalStudents = students.length;
            const totalSessions = dates.length || 1;
            const possible = totalStudents * totalSessions;

            let present = 0, absent = 0, pending = 0;
            students.forEach(student => dates.forEach(date => {
                const mark = student[date] || '-';
                if (mark === '✓') present++;
                else if (mark === 'A') absent++;
                else pending++;
            }));

            const attendanceRate = possible ? Math.round((present / possible) * 100) : 0;
            const absenceRate = possible ? Math.round((absent / possible) * 100) : 0;

            summaryRows.push([
                index + 1, cls.blockDisplay, cls.intake, cls.program, cls.unit,
                cls.sessionType, totalStudents, present, absent, pending,
                `${attendanceRate}%`, `${absenceRate}%`
            ]);
        });

        summaryRows.forEach(values => {
            values.forEach((value, i) => {
                const cell = summaryWs.getCell(sr, i + 1);
                cell.value = value;
                cell.alignment = { horizontal: i >= 6 ? 'center' : 'left', vertical: 'middle', wrapText: true };
                cell.font = { size: 10, color: { argb: SUMMARY_DARK } };
                cell.border = {
                    top: { style: 'thin', color: { argb: SUMMARY_BORDER } },
                    bottom: { style: 'thin', color: { argb: SUMMARY_BORDER } },
                    left: { style: 'thin', color: { argb: SUMMARY_BORDER } },
                    right: { style: 'thin', color: { argb: SUMMARY_BORDER } }
                };
                if (i === 7) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_GREEN_LIGHT } };
                if (i === 8) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_RED_LIGHT } };
                if (i === 9) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_AMBER_LIGHT } };
            });
            sr++;
        });

        const overall = summaryRows.reduce((a, row) => {
            a.students += Number(row[6]) || 0;
            a.present += Number(row[7]) || 0;
            a.absent += Number(row[8]) || 0;
            a.pending += Number(row[9]) || 0;
            return a;
        }, { students: 0, present: 0, absent: 0, pending: 0 });

        const overallPossible = overall.present + overall.absent + overall.pending;
        const overallAttendance = overallPossible ? Math.round((overall.present / overallPossible) * 100) : 0;
        const overallAbsence = overallPossible ? Math.round((overall.absent / overallPossible) * 100) : 0;

        summaryWs.mergeCells(sr, 1, sr, 6);
        summaryWs.getCell(sr, 1).value = 'OVERALL SUMMARY';
        summaryWs.getCell(sr, 1).font = { bold: true, color: { argb: SUMMARY_DARK }, size: 11 };
        summaryWs.getCell(sr, 1).alignment = { horizontal: 'center', vertical: 'middle' };

        [
            overall.students, overall.present, overall.absent, overall.pending,
            `${overallAttendance}%`, `${overallAbsence}%`
        ].forEach((value, i) => {
            const cell = summaryWs.getCell(sr, i + 7);
            cell.value = value;
            cell.font = { bold: true, color: { argb: SUMMARY_DARK }, size: 11 };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
        });
        for (let c = 1; c <= summaryCols; c++) {
            summaryWs.getCell(sr, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_GREEN_LIGHT } };
            summaryWs.getCell(sr, c).border = {
                top: { style: 'thin', color: { argb: SUMMARY_BORDER } },
                bottom: { style: 'thin', color: { argb: SUMMARY_BORDER } },
                left: { style: 'thin', color: { argb: SUMMARY_BORDER } },
                right: { style: 'thin', color: { argb: SUMMARY_BORDER } }
            };
        }
        summaryWs.getRow(sr).height = 26;
        sr += 2;

        summaryMerge(sr++, 'ATTENDANCE KEY', {
            fill: SUMMARY_PURPLE_LIGHT,
            font: { bold: true, color: { argb: SUMMARY_PURPLE }, size: 11 },
            height: 22
        });
        [
            ['✓', 'Present — valid attendance'],
            ['A', 'Absent — attendance record not valid for the session'],
            ['P', 'Pending / unresolved attendance'],
            ['-', 'No attendance mark available']
        ].forEach(([code, description]) => {
            summaryWs.getCell(sr, 1).value = code;
            summaryWs.getCell(sr, 1).font = { bold: true, size: 11 };
            summaryWs.getCell(sr, 1).alignment = { horizontal: 'center', vertical: 'middle' };
            summaryWs.mergeCells(sr, 2, sr, summaryCols);
            summaryWs.getCell(sr, 2).value = description;
            summaryWs.getCell(sr, 2).font = { size: 10, color: { argb: SUMMARY_GREY } };
            summaryWs.getCell(sr, 2).alignment = { vertical: 'middle', wrapText: true };
            sr++;
        });

        summaryWs.columns = [
            { width: 7 }, { width: 22 }, { width: 12 }, { width: 12 },
            { width: 30 }, { width: 18 }, { width: 11 }, { width: 11 },
            { width: 11 }, { width: 11 }, { width: 15 }, { width: 13 }
        ];
        summaryWs.views = [{ state: 'frozen', ySplit: summaryHeaderRow }];
        summaryWs.autoFilter = {
            from: { row: summaryHeaderRow, column: 1 },
            to: { row: summaryHeaderRow + summaryRows.length, column: summaryCols }
        };

        const usedNames = new Set();

        for (const cls of classList) {
            const dateSet = new Set();
            cls.logs.forEach(log => {
                const date = log.check_in_time || log.timestamp || log.date || log.created_at;
                if (!date) return;
                dateSet.add(nairobiDate(date));
            });
            const sortedDates = [...dateSet].sort();
            const dateDisplayMap = {};
            sortedDates.forEach(iso => {
                const [y, m, d] = iso.split('-');
                dateDisplayMap[iso] = `${d}/${m}`;
            });

            const studentMap = {};
            cls.logs.forEach(log => {
                const reg = (log.registration_number || log.student_id || 'N/A').trim();
                const name = (log.student_name || 'Unknown').trim();
                const iso = nairobiDate(log.check_in_time || log.timestamp || log.date || log.created_at);
                if (!studentMap[reg]) studentMap[reg] = { reg, name, byDate: {} };
                if (!iso) return;

                const status = String(log.attendance_status || log.status || '').toLowerCase();
                const verified = log.is_verified === true || status === 'present' || status === 'verified';
                let mark = '-';
                if (verified || status === 'present' || status === 'verified') mark = '✓';
                else if (status === 'absent') mark = log.verification_source === 'Automatic Session Finalization' && log.latitude == null && !log.face_photo_path ? 'A*' : 'A';
                else if (status === 'pending' || status === '') mark = 'P';

                const rank = { '✓': 3, 'P': 2, 'A*': 1, 'A': 1, '-': 0 };
                const prev = studentMap[reg].byDate[iso];
                if (!prev || rank[mark] > rank[prev]) studentMap[reg].byDate[iso] = mark;
            });

            const students = Object.values(studentMap).sort((a, b) =>
                a.reg.localeCompare(b.reg, undefined, { numeric: true })
            );

            let sheetName = `${cls.blockDisplay} ${cls.unit}`.slice(0, 28).replace(/[\\\/\?\*\[\]:]/g, '-');
            if (usedNames.has(sheetName)) {
                let n = 2;
                while (usedNames.has(`${sheetName} (${n})`.slice(0, 31))) n++;
                sheetName = `${sheetName} (${n})`.slice(0, 31);
            }
            usedNames.add(sheetName);

            const ws = wb.addWorksheet(sheetName, {
                pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } }
            });

            const totalCols = 3 + sortedDates.length + 1;

            const mergeRow = (rowNumber, text, opts = {}) => {
                ws.mergeCells(rowNumber, 1, rowNumber, totalCols);
                const cell = ws.getCell(rowNumber, 1);
                cell.value = text;
                cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
                if (opts.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opts.fill } };
                if (opts.font) cell.font = opts.font;
                if (opts.height) ws.getRow(rowNumber).height = opts.height;
            };

            let r = 1;
            mergeRow(r++, String(api?.institution?.name || 'INSTITUTION').toUpperCase(), {
                fill: PURPLE, font: { bold: true, color: { argb: 'FFFFFFFF' }, size: 14, name: 'Calibri' }, height: 32
            });
            mergeRow(r++, 'INSTITUTIONAL ATTENDANCE', {
                fill: PURPLE_LIGHT, font: { bold: true, italic: true, color: { argb: PURPLE }, size: 12 }, height: 22
            });
            mergeRow(r++, `${cls.program} CLASS  |  ${cls.blockDisplay}  |  Intake ${cls.intake}`, {
                font: { bold: true, color: { argb: DARK }, size: 12 }, height: 22
            });
            mergeRow(r++, `UNIT: ${cls.unit}  |  SESSION TYPE: ${cls.sessionType}  |  ${typeLabel}`, {
                font: { bold: true, color: { argb: DARK }, size: 12 }, height: 22
            });

            if (hasFilters) {
                const bits = [];
                if (filterBlock !== 'all') bits.push(`Block ${filterBlock}`);
                if (filterYear !== 'all') bits.push(`Intake ${filterYear}`);
                if (filterSessionType !== 'all') bits.push(`Type ${filterSessionType}`);
                if (filterDateFrom || filterDateTo) bits.push(`Date ${filterDateFrom || '…'} → ${filterDateTo || '…'}`);
                if (searchText) bits.push(`Search "${searchText}"`);
                mergeRow(r++, `Filtered by → ${bits.join('  ·  ')}`, {
                    fill: AMBER_LIGHT, font: { italic: true, color: { argb: 'FF92400E' }, size: 10 }, height: 18
                });
            }

            mergeRow(r++, 'ATTENDANCE SHEET', {
                fill: PURPLE_LIGHT, font: { bold: true, color: { argb: PURPLE }, size: 13 }, height: 26
            });

            r++;

            const headerRowIdx = r;
            const header = ['S/NO', 'REG NO', 'FULL NAME', ...sortedDates.map(d => dateDisplayMap[d]), 'TOTAL'];
            header.forEach((v, i) => {
                const cell = ws.getCell(r, i + 1);
                cell.value = v;
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PURPLE } };
                cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
                cell.border = { top: { style: 'thin', color: { argb: BORDER } }, bottom: { style: 'thin', color: { argb: BORDER } }, left: { style: 'thin', color: { argb: BORDER } }, right: { style: 'thin', color: { argb: BORDER } } };
            });
            ws.getRow(r).height = 24;
            r++;

            students.forEach((student, idx) => {
                const row = ws.getRow(r);
                row.getCell(1).value = idx + 1;
                row.getCell(2).value = student.reg;
                row.getCell(3).value = student.name;

                let present = 0;
                sortedDates.forEach((iso, i) => {
                    const mark = student.byDate[iso] || '-';
                    const cell = row.getCell(4 + i);
                    cell.value = mark;
                    cell.alignment = { horizontal: 'center', vertical: 'middle' };

                    let fill = GREY_LIGHT, fontColor = GREY;
                    if (mark === '✓') { fill = GREEN_LIGHT; fontColor = GREEN; }
                    else if (mark === 'A' || mark === 'A*') { fill = RED_LIGHT; fontColor = RED; }
                    else if (mark === 'P') { fill = AMBER_LIGHT; fontColor = AMBER; }

                    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
                    cell.font = { bold: mark !== '-', color: { argb: fontColor }, size: 12 };
                    if (mark === '✓') present++;
                });

                const totalCell = row.getCell(4 + sortedDates.length);
                totalCell.value = `${present}/${sortedDates.length}`;
                totalCell.alignment = { horizontal: 'center', vertical: 'middle' };
                totalCell.font = { bold: true, color: { argb: DARK }, size: 11 };
                totalCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PURPLE_LIGHT } };

                for (let c = 1; c <= totalCols; c++) {
                    row.getCell(c).border = {
                        top: { style: 'thin', color: { argb: BORDER } },
                        bottom: { style: 'thin', color: { argb: BORDER } },
                        left: { style: 'thin', color: { argb: BORDER } },
                        right: { style: 'thin', color: { argb: BORDER } }
                    };
                    row.getCell(c).alignment = row.getCell(c).alignment || { vertical: 'middle' };
                    if (!row.getCell(c).font) row.getCell(c).font = { size: 11, color: { argb: DARK } };
                }
                row.height = 20;
                r++;
            });

            r++;
            const totalStudents = students.length;
            const totalSessions = sortedDates.length;
            const totalPossible = totalStudents * totalSessions;
            const totalPresent = students.reduce((sum, student) =>
                sum + Object.values(student.byDate).filter(v => v === '✓').length, 0);
            const rate = totalPossible > 0 ? Math.round((totalPresent / totalPossible) * 100) : 0;

            ws.mergeCells(r, 1, r, totalCols);
            const sumCell = ws.getCell(r, 1);
            sumCell.value = `SUMMARY  ·  Students: ${totalStudents}   Sessions: ${totalSessions}   Present: ${totalPresent}/${totalPossible}   Rate: ${rate}%`;
            sumCell.alignment = { horizontal: 'center', vertical: 'middle' };
            sumCell.font = { bold: true, color: { argb: 'FF065F46' }, size: 11 };
            sumCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_LIGHT } };
            ws.getRow(r).height = 24;
            r += 2;

            const totalAbsent = students.reduce((s, x) => s + Object.values(x.byDate).filter(v => v === 'A' || v === 'A*').length, 0);
            const totalAutoAbsent = cls.logs.filter(l => l.attendance_status === 'Absent' && (l.verification_source === 'Automatic Session Finalization' && l.latitude == null && !l.face_photo_path)).length;
            const totalAttemptedAbsent = cls.logs.filter(l => l.attendance_status === 'Absent' && !(l.verification_source === 'Automatic Session Finalization' && l.latitude == null && !l.face_photo_path)).length;
            const totalPending = students.reduce((s, x) => s + Object.values(x.byDate).filter(v => v === 'P').length, 0);
            const totalPossibleDetailed = totalStudents * totalSessions;
            const attendanceRate = totalPossibleDetailed ? Math.round((totalPresent / totalPossibleDetailed) * 100) : 0;
            const absenceRate = totalPossibleDetailed ? Math.round((totalAbsent / totalPossibleDetailed) * 100) : 0;

            const summaryRows = [
                ['ATTENDANCE SUMMARY', ''],
                ['Total Students', totalStudents],
                ['Sessions / Dates', totalSessions],
                ['Total Possible Attendance', totalPossibleDetailed],
                ['Present', totalPresent],
                ['Absent — No Check-in / Automatic', totalAutoAbsent],
                ['Absent — Check-in Attempt Not Valid', totalAttemptedAbsent],
                ['Pending', totalPending],
                ['Attendance Rate', `${attendanceRate}%`],
                ['Absence Rate', `${absenceRate}%`]
            ];
            summaryRows.forEach((item, idx) => {
                const rr = r + idx;
                ws.mergeCells(rr, 1, rr, Math.max(2, Math.floor(totalCols / 2)));
                ws.mergeCells(rr, Math.max(3, Math.floor(totalCols / 2) + 1), rr, totalCols);
                ws.getCell(rr, 1).value = item[0];
                ws.getCell(rr, 2 + Math.floor(totalCols / 2)).value = item[1];
                ws.getCell(rr, 1).font = { bold: idx === 0, color: { argb: idx === 0 ? PURPLE : DARK }, size: idx === 0 ? 12 : 10 };
                ws.getCell(rr, 2 + Math.floor(totalCols / 2)).font = { bold: true, color: { argb: DARK }, size: 10 };
                ws.getCell(rr, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx === 0 ? PURPLE_LIGHT : GREY_LIGHT } };
                ws.getCell(rr, 2 + Math.floor(totalCols / 2)).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx === 0 ? PURPLE_LIGHT : 'FFFFFFFF' } };
                ws.getRow(rr).height = idx === 0 ? 22 : 19;
            });
            r += summaryRows.length + 1;

            ws.mergeCells(r, 1, r, totalCols);
            ws.getCell(r, 1).value = 'LEGEND: ✓ Present   |   A Absent after an invalid/unsuccessful check-in   |   A* Absent — no check-in recorded   |   P Pending';
            ws.getCell(r, 1).font = { italic: true, color: { argb: 'FF475569' }, size: 9 };
            ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            ws.getRow(r).height = 24;
            r += 2;

            ws.mergeCells(r, 1, r, totalCols);
            const sigHeader = ws.getCell(r, 1);
            sigHeader.value = 'AUTHORIZATION & VERIFICATION';
            sigHeader.alignment = { horizontal: 'center', vertical: 'middle' };
            sigHeader.font = { bold: true, color: { argb: PURPLE }, size: 12 };
            sigHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PURPLE_LIGHT } };
            ws.getRow(r).height = 22;
            r++;

            const sigRow = (label) => {
                if (totalCols >= 2) ws.mergeCells(r, 1, r, 2);
                const labelCell = ws.getCell(r, 1);
                labelCell.value = label;
                labelCell.font = { bold: true, size: 11, color: { argb: DARK } };
                labelCell.alignment = { horizontal: 'left', vertical: 'middle' };

                const lineCell = ws.getCell(r, 3);
                lineCell.value = '_______________________';
                lineCell.alignment = { horizontal: 'center', vertical: 'middle' };
                lineCell.font = { size: 11 };

                if (totalCols >= 5) ws.mergeCells(r, 4, r, 5);
                const sigCell = ws.getCell(r, 4);
                sigCell.value = 'Signature: ______________';
                sigCell.font = { size: 11 };
                sigCell.alignment = { horizontal: 'left', vertical: 'middle' };

                if (totalCols > 6) ws.mergeCells(r, 6, r, totalCols);
                const dateCell = ws.getCell(r, 6);
                dateCell.value = 'Date: ______________';
                dateCell.font = { size: 11 };
                dateCell.alignment = { horizontal: 'left', vertical: 'middle' };

                ws.getRow(r).height = 26;
                r++;
            };
            r++;
            sigRow('Class Representative:');
            r++;
            sigRow('Lecturer:');
            r++;
            sigRow('Checked By:');

            const widths = [];
            widths.push({ width: 7 });
            widths.push({ width: 22 });
            widths.push({ width: 30 });
            sortedDates.forEach(() => widths.push({ width: 8 }));
            widths.push({ width: 10 });
            ws.columns = widths;

            ws.views = [{ state: 'frozen', xSplit: 3, ySplit: headerRowIdx }];
        }

        wb.views = [{ activeTab: 0, firstSheet: 0 }];

        const suffixBits = [];
        if (filterBlock !== 'all') suffixBits.push(String(filterBlock).replace(/\s+/g, ''));
        if (filterYear !== 'all') suffixBits.push(`Intake${String(filterYear)}`);
        if (filterSessionType !== 'all') suffixBits.push(String(filterSessionType));
        if (filterUnit === '__CLINICAL_ONLY__') suffixBits.push('ClinicalOnly');
        const suffix = suffixBits.length ? '_' + suffixBits.join('_') : '';
        const filename = `Institution_AttendanceSheet${suffix}_${new Date().toISOString().split('T')[0]}.xlsx`;

        try {
            const buffer = await wb.xlsx.writeBuffer();
            const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

            {
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url; a.download = filename;
                document.body.appendChild(a); a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(url), 1500);
            }

            message(`Exported ${classList.length} attendance sheets (${source.length} records).`, false);
        } catch (err) {
            console.error('❌ Export error:', err);
            message('Export failed: ' + err.message, true);
        }
    }
 function resetFilters(){["iaAttendanceSearch","iaAttendanceProgram","iaAttendanceStatus","iaAttendanceType","iaAttendanceGps","iaAttendanceBlock","iaAttendanceUnit","iaAttendanceYear","iaAttendanceSession"].forEach(id=>{const el=$(id);if(el)el.value=id==="iaAttendanceSearch"?"":"all";});["iaAttendanceDateFrom","iaAttendanceDateTo"].forEach(id=>{const el=$(id);if(el)el.value="";});render();}
 function printAttendance(){document.body.classList.add("ia-print-attendance");const cleanup=()=>document.body.classList.remove("ia-print-attendance");window.addEventListener("afterprint",cleanup,{once:true});window.print();setTimeout(cleanup,5000);}
 async function recordManual(event){
  event.preventDefault();if(!api?.user?.id){message("Your institution session is still loading. Refresh the page and try again.",true);return;}
  const studentId=$("iaAttStudent")?.value;if(!studentId){message("Select a student first.",true);return;}
  const dateValue=$("iaAttDate")?.value||day(),timeValue=$("iaAttTime")?.value||"12:00";
  const session=$("iaAttSession")?.value||"classroom",department=$("att_department")?.value.trim()||"",course=$("iaAttTarget")?.value.trim()||"",program=$("att_program")?.value||"",block=$("att_block_term")?.value||"",location=$("att_location")?.value.trim()||"",target=[department,course,program,block,location].filter(Boolean).join(" · ")||"Manual check-in";
  const timestamp=new Date(dateValue+"T"+timeValue+":00");if(Number.isNaN(timestamp.getTime())){message("Enter a valid attendance date and time.",true);return;}
  const payload={institution_id:api.institutionId,student_id:studentId,date:dateValue,timestamp:timestamp.toISOString(),course_or_rotation:[session,target].filter(Boolean).join(" · "),status:"Present",marked_by:api.user.id};
  try{const duplicate=await db().from("attendance").select("id").eq("institution_id",api.institutionId).eq("student_id",studentId).eq("date",dateValue).eq("course_or_rotation",payload.course_or_rotation).limit(1);if(duplicate.error)throw duplicate.error;if(duplicate.data?.length){message("This student already has a manual attendance record for this session and date.",true);return;}const {error}=await db().from("attendance").insert(payload);if(error)throw error;message("Manual attendance recorded.");$("iaManualAttendanceForm")?.reset();if($("iaAttDate"))$("iaAttDate").value=day();await load();}catch(e){message("Manual attendance could not be recorded: "+e.message,true);}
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