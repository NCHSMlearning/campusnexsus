(function(){
'use strict';
const {ensureLib,qrUrl,downloadPdf,pdfFileName}=window.CampusDocument;
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let ctx=null,students=[],retakes=[],marks=[],registrations=[],catalog=[],docs=[],clearances=[],filtered=[],page=1,previewHtml='',previewDoc=null,scannerStream=null,scannerFrame=null,docTypeFilter='all',programStructures=new Map(),programDurations=[],settings={nursing_pass_mark:60,tvet_pass_mark:50,certificate_template:'standard'};
const say=(s,bad=false)=>{const e=$('iaDocsLoadStatus');if(e){e.textContent=s;e.style.color=bad?'#b42318':'#047857';}};
const GRADE_CONFIG = {
    // TVET Competency-Based Grading
    tvet: {
        grades: {
            'A': { min: 80, max: 100, points: 4.0, label: 'MASTERY', color: '#065f46', bgColor: '#d1fae5' },
            'B': { min: 65, max: 79, points: 3.0, label: 'PROFICIENT', color: '#1e40af', bgColor: '#dbeafe' },
            'C': { min: 50, max: 64.99, points: 2.0, label: 'COMPETENT', color: '#92400e', bgColor: '#fef3c7' },
            'E': { min: 0, max: 49.99, points: 0.0, label: 'NOT YET COMPETENT', color: '#991b1b', bgColor: '#fee2e2' }
        },
        passMark: 50,
        label: 'TVET Competency-Based',
        display: 'A(80-100%)=4, B(65-79.99%)=3, C(50-64.99%)=2, E(0-49.99%)=0'
    },
    // Nursing Academic Grading
    nursing: {
        grades: {
            'A': { min: 75, max: 100, points: 4.0, label: 'DISTINCTION', color: '#065f46', bgColor: '#d1fae5' },
            'B': { min: 65, max: 74.99, points: 3.0, label: 'CREDIT', color: '#1e40af', bgColor: '#dbeafe' },
            'C': { min: 60, max: 64.99, points: 2.0, label: 'PASS', color: '#92400e', bgColor: '#fef3c7' },
            'D': { min: 0, max: 59.99, points: 0.0, label: 'FAIL', color: '#991b1b', bgColor: '#fee2e2' }
        },
        passMark: 60,
        label: 'Nursing Academic',
        display: 'A(75-100%)=4.0, B(65-74.99%)=3.0, C(60-64.99%)=2.0, D(0-59.99%)=0.0'
    },
    creditHours: 3
};

// TVET Program Types
const TVET_PROGRAMS = {
    certificate: ['CPOTT', 'CCH', 'CHRIT', 'CPC', 'CSL', 'CSW', 'CCJS', 'CAG', 'CHSS', 'CICT', 'CCA'],
    diploma: ['DPOTT', 'DCH', 'DHRIT', 'DSL', 'DSW', 'DCJS', 'DHSS', 'DICT', 'DME'],
    artisan: ['ACH', 'AAG', 'ASW']
};

// KRCHN annual academic structure (academic year is determined by block, not calendar year).
// Year 1: Introductory + Block 1
// Year 2: Block 2 + Block 3
// Year 3: Block 4 + Block 5 + FQE
// Block 6 is not assigned to an annual year until its curriculum placement is confirmed.
const KRCHN_BLOCKS = ['Introductory', 'Block 1', 'Block 2', 'Block 3', 'Block 4', 'Block 5', 'Block 6', 'FQE'];

function normalizeKRCHNBlock(value) {
    const raw = String(value || '').trim();
    const normalized = raw.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (/\bfqe\b|final qualifying examination|qualifying examination/.test(normalized)) return 'FQE';
    if (/introductory/.test(normalized)) return 'Introductory';
    const match = normalized.match(/\bblock\s*([1-6])\b/);
    if (match) return 'Block ' + match[1];
    if (/^final$/.test(normalized)) return 'FQE';
    return raw || 'General';
}

function getKRCHNStudyYear(value) {
    const block = normalizeKRCHNBlock(value);
    if (block === 'Introductory' || block === 'Block 1') return 1;
    if (block === 'Block 2' || block === 'Block 3') return 2;
    if (['Block 4', 'Block 5', 'FQE'].includes(block)) return 3;
    return 0;
}

function filterKRCHNMarksByStudyYear(marks, studyYear) {
    return (marks || []).filter(mark => getKRCHNStudyYear(mark.block || mark.unit_name || mark.assessment_name || mark.exam_title) === Number(studyYear));
}

// TVET Terms
const TVET_TERMS_CERTIFICATE = ['Year 1 Term 1', 'Year 1 Term 2', 'Year 1 Term 3'];
const TVET_TERMS_DIPLOMA = ['Year 1 Term 1', 'Year 1 Term 2', 'Year 1 Term 3', 'Year 2 Term 1', 'Year 2 Term 2', 'Year 2 Term 3'];
const TVET_TERMS_ARTISAN = ['Year 1 Term 1', 'Year 1 Term 2', 'Year 1 Term 3'];

// ============================================================
// HELPER FUNCTIONS - CORRECTLY DETECT NURSING VS TVET
// ============================================================

function getProgramType(programCode) {
    if (!programCode) return 'nursing';
    const code = String(programCode).toUpperCase().trim();
    
    if (code === 'KRCHN' || code === 'NURSING') {
        return 'nursing';
    }
    
    if (TVET_PROGRAMS.diploma.includes(code)) return 'tvet_diploma';
    if (TVET_PROGRAMS.certificate.includes(code)) return 'tvet_certificate';
    if (TVET_PROGRAMS.artisan.includes(code)) return 'tvet_artisan';
    
    return 'nursing';
}

function isTVETProgram(programCode) {
    if (!programCode) return false;
    const code = String(programCode).toUpperCase().trim();
    
    if (code === 'KRCHN' || code === 'NURSING') {
        return false;
    }
    
    const type = getProgramType(programCode);
    return type === 'tvet_diploma' || type === 'tvet_certificate' || type === 'tvet_artisan';
}

function isNursingProgram(programCode) {
    if (!programCode) return true;
    const code = String(programCode).toUpperCase().trim();
    return code === 'KRCHN' || code === 'NURSING' || !isTVETProgram(programCode);
}

function getTVETTermStructure(programCode) {
    const type = getProgramType(programCode);
    if (type === 'tvet_certificate') return TVET_TERMS_CERTIFICATE;
    if (type === 'tvet_diploma') return TVET_TERMS_DIPLOMA;
    if (type === 'tvet_artisan') return TVET_TERMS_ARTISAN;
    return TVET_TERMS_CERTIFICATE;
}

function getBlockOptions(programCode) {
    if (isNursingProgram(programCode)) return KRCHN_BLOCKS;
    if (isTVETProgram(programCode)) return getTVETTermStructure(programCode);
    return KRCHN_BLOCKS;
}

const tvetProgram=p=>!isNursingProgram(p)&&isTVETProgram(p);
function getGradingConfig(programCode) {
    const tvet=tvetProgram(programCode);
    return {tvet,passMark:window.CampusGrading.passMark(tvet)};
}

function calculateOfficialGrade(score, programCode) {
    const tvet=tvetProgram(programCode),list=window.CampusGrading.bands(tvet);
    const empty=score===null||score===undefined||score===''||Number(score)===0;
    const band=empty?list[list.length-1]:window.CampusGrading.band(score,tvet);
    const tone=band.points>=4?['#065f46','#d1fae5']:band.points>=3?['#1e40af','#dbeafe']:band.points>0?['#92400e','#fef3c7']:['#991b1b','#fee2e2'];
    return {grade:band.grade,points:band.points,label:band.remark.toUpperCase(),color:tone[0],bgColor:tone[1]};
}

function getStatusLabel(score, programCode) {
    const {tvet,passMark}=getGradingConfig(programCode);
    if (score === null || score === undefined || score === '') return 'PENDING';
    if (Number(score) !== 0 && Number(score) >= passMark) return tvet ? 'COMPETENT' : 'PASS';
    return tvet ? 'NOT YET COMPETENT' : 'FAIL';
}

function calculateGPA(marks, programCode) {
 if (!Array.isArray(marks) || !marks.length) return 0;
 const rows = getEffectiveUnitMarks(marks.filter(m => m && m.published === true && String(m.approval_status || '').trim().toLowerCase() === 'approved'));
 let points = 0, creditsTotal = 0;
 rows.forEach(m => {
  const score = getEffectiveMarkScore(m);
  const passedRetake = ['pass','passed','competent'].includes(String(m.retake_status || '').trim().toLowerCase()) &&
   m.retake_grade !== null && m.retake_grade !== undefined && String(m.retake_grade).trim() !== '';
  // Use a successful retake grade ahead of the original failed attempt in transcript GPA.
  const gradeLabel = String(passedRetake ? m.retake_grade : (m.published_grade ?? m.final_grade ?? m.final_grade_letter ?? m.letter_grade ?? m.grade_letter ?? m.result_grade ?? m.computed_grade ?? m.grade ?? '')).trim().toUpperCase();
  const storedPointsRaw = m.points ?? m.grade_points ?? m.grade_point ?? m.gpa_points;
  const storedPoints = storedPointsRaw !== null && storedPointsRaw !== undefined && storedPointsRaw !== '' && Number.isFinite(Number(storedPointsRaw)) ? Number(storedPointsRaw) : null;
  let gradePoints = score !== null ? Number(calculateOfficialGrade(score, programCode).points)
   : gradeLabel ? window.CampusGrading.points(gradeLabel, tvetProgram(programCode)) : storedPoints;
  if (gradePoints === null || !Number.isFinite(gradePoints)) return;
  const raw = Number(m.credits ?? m.credit_hours ?? m.creditHours);
  const credits = Number.isFinite(raw) && raw > 0 ? raw : GRADE_CONFIG.creditHours;
  points += gradePoints * credits; creditsTotal += credits;
 });
 return creditsTotal ? Math.round(points / creditsTotal * 100) / 100 : 0;
}

function getEffectiveMarkScore(mark) {
 if (!mark) return null;
 const status = String(mark.retake_status || '').trim().toLowerCase();
 if (['pass','passed','competent'].includes(status) && mark.retake_score !== null && mark.retake_score !== undefined && mark.retake_score !== '') { const n = Number(mark.retake_score); if (Number.isFinite(n)) return n; }
 const raw = mark.final_score ?? mark.published_score ?? mark.overall_score ?? mark.final_total ?? mark.total_score ?? mark.total ?? mark.score ?? mark.marks;
 if (raw === null || raw === undefined || raw === '') return null; const n = Number(raw); return Number.isFinite(n) ? n : null;
}
function normalizePeriod(value){return String(value||'General').trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');}
function getEffectiveUnitMarks(marks) {
 const chosen = new Map(); const time = m => { const n = Date.parse(m.updated_at || m.created_at || m.marked_at || m.published_at || ''); return Number.isFinite(n) ? n : 0; }; const rank = m => (Number(m.retake_count) > 0 || m.retake_score !== null && m.retake_score !== undefined || Boolean(m.retake_status)) ? 1 : 0;
 (Array.isArray(marks) ? marks : []).forEach(m => { if (!m) return; const period = normalizePeriod(m.block || 'General'); const unit = String(m.subject_name || m.unit_name || m.unit_code || m.course_code || m.id || m.mark_id || 'unknown-unit').trim().toLowerCase().replace(/\s+/g, ' '); const key = period + '::' + unit; const old = chosen.get(key); if (!old || rank(m) > rank(old) || (rank(m) === rank(old) && time(m) >= time(old))) chosen.set(key, m); }); return Array.from(chosen.values());
}


function grade(n,p){return calculateOfficialGrade(Number(n),p).grade;}
function getScore(m){return getEffectiveMarkScore(m);}
// Retakes are kept in their own register. Attach the latest attempt to its mark, so a
// repeat unit is starred and a passed retake replaces the failed score.
function withRetake(m,admission){
 const norm=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' '),adm=norm(m.admission_number||admission),unit=norm(m.subject_name||m.unit_name);
 const attempts=retakes.filter(r=>norm(r.admission_number)===adm&&norm(r.subject_name)===unit&&(!r.block||!m.block||normalizePeriod(r.block)===normalizePeriod(m.block))).sort((a,b)=>Number(a.attempt_number||0)-Number(b.attempt_number||0)||String(a.created_at||'').localeCompare(String(b.created_at||'')));
 if(!adm||!attempts.length)return m;
 const latest=attempts[attempts.length-1];
 return {...m,retake_count:Number(latest.attempt_number)||attempts.length,retake_status:latest.status||m.retake_status,retake_score:latest.total_score??m.retake_score,retake_grade:latest.grade||m.retake_grade};
}
function studentMarks(s){const id=String(s.id||''),adm=String(s.admission_number||'').trim().toLowerCase();return getEffectiveUnitMarks(marks.filter(m=>m&&m.published===true&&String(m.approval_status||'').trim().toLowerCase()==='approved'&&((id&&String(m.student_id||'')===id)||(adm&&String(m.admission_number||'').trim().toLowerCase()===adm))).map(m=>withRetake(m,s.admission_number)));}
function markExamValue(m){const id=m.examination_id??m.exam_id??m.assessment_id;const name=m.examination_name??m.exam_name??m.exam_title??m.assessment_name??m.exam_type??'';return id!==null&&id!==undefined&&String(id).trim()?'id:'+String(id).trim():(String(name).trim()?'name:'+String(name).trim():'');}
function markExamLabel(m){return String(m.examination_name??m.exam_name??m.exam_title??m.assessment_name??m.exam_type??m.examination_id??m.exam_id??'Examination').trim();}
function markAcademicYear(m){return String(m.academic_year??m.academicYear??m.year_of_study??m.study_year??'').trim();}
function selectedExamMatches(m,value){return value==='all'||markExamValue(m)===value;}
function fillExamOptions(){const e=$('iaDocsExam');if(!e)return;const old=e.value,seen=new Map();marks.forEach(m=>{const v=markExamValue(m);if(v&&!seen.has(v))seen.set(v,markExamLabel(m));});e.innerHTML='<option value="all">All released examinations</option>'+[...seen.entries()].sort((a,b)=>a[1].localeCompare(b[1])).map(([v,l])=>'<option value="'+esc(v)+'">'+esc(l)+'</option>').join('');if(seen.has(old))e.value=old;}
function analyze(s){
 const units=studentMarks(s).map(m=>{const c=catalog.find(u=>(m.unit_code&&u.unit_code===m.unit_code)||(m.subject_name&&u.unit_name===m.subject_name));return {...m,unit_code:m.unit_code||c?.unit_code||'',credits:m.credits||c?.credits||GRADE_CONFIG.creditHours};}),program=s.course||s.program||'',scores=units.map(m=>getScore(m)),valid=scores.filter(Number.isFinite);
 const average=valid.length===units.length&&units.length?valid.reduce((a,b)=>a+b,0)/valid.length:0,gpa=calculateGPA(units,program);
 const regs=registrations.filter(r=>String(r.student_id||'')===String(s.id)||String(r.admission_number||'').toLowerCase()===String(s.admission_number||'').toLowerCase());
 const expected=catalog.filter(u=>String(u.program||'').toLowerCase()===String(program).toLowerCase()&&(!u.status||/active|approved/i.test(u.status)));
 const passed=new Set(units.filter(m=>getScore(m)>=getGradingConfig(program).passMark).map(m=>String(m.unit_code||m.subject_name||m.unit_name||'').toLowerCase()));
 const regExpected=regs.length?regs:expected;
 const requiredRows=regs.filter(r=>/approved|active|completed/i.test(String(r.status||''))||/completed|passed|competent/i.test(String(r.completion_status||'')));const requiredUnits=requiredRows.length?requiredRows:regs.length?regs:expected;const incomplete=requiredUnits.filter(u=>{const key=String(u.unit_code||u.unit_name||u.subject_name||'').toLowerCase();return !passed.has(key)&&!units.some(m=>String(m.unit_code||m.subject_name||m.unit_name||'').toLowerCase()===key&&getScore(m)>=getGradingConfig(program).passMark);});
 const structure=programStructures.get(String(program).trim().toLowerCase())||null;
 // Academic-structure metadata is not consistently populated for legacy programmes.
 // Fall back to the programme's own curriculum catalogue, ordered by block_order.
 const curriculumPeriods=[...new Map(catalog.filter(u=>String(u.program||'').trim().toLowerCase()===String(program).trim().toLowerCase()&&u.block).sort((a,b)=>Number(a.block_order||0)-Number(b.block_order||0)).map(u=>[normalizePeriod(u.block),u.block])).values()];
 const finalPeriod=structure?.periods?.length?structure.periods[structure.periods.length-1].name:(curriculumPeriods[curriculumPeriods.length-1]||null);
 const finalPeriodRecorded=!!finalPeriod&&units.some(m=>normalizePeriod(m.block)===normalizePeriod(finalPeriod)&&getScore(m)>=getGradingConfig(program).passMark);
 const hasCompletionEvidence=requiredUnits.length>0,completionOk=hasCompletionEvidence&&incomplete.length===0;
 const passThreshold=getGradingConfig(program).passMark;
 const reason=!units.length?'No approved, published marks':valid.length!==units.length?'One or more published unit scores are missing':average<passThreshold?'Below programme pass mark':!hasCompletionEvidence?'Curriculum/unit registration data unavailable; cannot certify completion':!completionOk?'Outstanding or unpassed curriculum units: '+incomplete.length:!finalPeriod?'Final curriculum period is not configured':!finalPeriodRecorded?'No passed result recorded for final '+String(finalPeriod).toLowerCase()+' period':'All available curriculum checks passed';
 return {...s,units,average:Math.round(average*100)/100,grade:grade(average,program),gpa,academicStructure:structure,finalPeriod,finalPeriodRecorded,registrationCount:regs.length,expectedCount:regExpected.length,incompleteCount:incomplete.length,eligibilityReason:reason,eligible:units.length>0&&valid.length===units.length&&average>=passThreshold&&completionOk&&finalPeriodRecorded};
}
function clearanceFor(studentId){return clearances.find(c=>String(c.student_id)===String(studentId));}
function renderGraduationStats(){
 const eligible=students.filter(st=>st.eligible);
 const allCleared=x=>['finance_status','library_status','clinical_status','administration_status'].every(k=>['cleared','waived'].includes(x?.[k]));
 const pendingDepartments=eligible.filter(st=>!allCleared(clearanceFor(st.id))).length;
 const awaitingRegistrar=eligible.filter(st=>{const x=clearanceFor(st.id)||{};return allCleared(x)&&x.registrar_recommendation_status!=='recommended'&&x.final_status!=='approved';}).length;
 const awaitingFinal=eligible.filter(st=>{const x=clearanceFor(st.id)||{};return x.registrar_recommendation_status==='recommended'&&x.final_status!=='approved';}).length;
 const approved=eligible.filter(st=>(clearanceFor(st.id)||{}).final_status==='approved').length;
 const certificates=docs.filter(d=>d.document_type==='certificate'&&d.status==='issued').length;
 const values={iaGradEligible:eligible.length,iaGradPendingDepartments:pendingDepartments,iaGradAwaitingRegistrar:awaitingRegistrar,iaGradAwaitingFinal:awaitingFinal,iaGradApproved:approved,iaGradCertificates:certificates};
 Object.entries(values).forEach(([id,value])=>{const el=$(id);if(el)el.textContent=value;});
}
function graduationForecastDate(student){const year=Number(String(student.intake_year||'').trim()),raw=String(student.intake_month||'').trim().toLowerCase();if(!Number.isInteger(year)||year<2000||year>2100||!raw)return null;const monthNames=['january','february','march','april','may','june','july','august','september','october','november','december'];let month=Number(raw);if(!Number.isInteger(month)||month<1||month>12){month=monthNames.findIndex(m=>m.startsWith(raw))+1;}if(month<1||month>12)return null;const code=String(student.course||student.program||'').trim().toLowerCase();const program=programDurations.find(p=>String(p.program_code||'').trim().toLowerCase()===code||String(p.program_name||'').trim().toLowerCase()===code);const duration=Number(program?.duration_months);if(!Number.isFinite(duration)||duration<=0)return null;const d=new Date(Date.UTC(year,month-1,1));d.setUTCMonth(d.getUTCMonth()+duration);return d;}
function renderGraduationIntelligence(rows){
 const charts=window.__iaGradCharts||(window.__iaGradCharts={});
 const valid=rows.filter(r=>r.expectedGraduation);
 const today=new Date(),horizon=48;
 const labels=[],values=[];
 for(let n=0;n<horizon;n++){
  const d=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()+n,1));
  labels.push(d.toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'}));
  values.push(valid.filter(r=>r.expectedGraduation.getUTCFullYear()===d.getUTCFullYear()&&r.expectedGraduation.getUTCMonth()===d.getUTCMonth()).length);
 }
 const cohorts=new Map(),programmes=new Map();
 rows.forEach(r=>{
  const intake=[String(r.intake_month||'Unknown month'),String(r.intake_year||'Unknown year')].join(' ');
  cohorts.set(intake,(cohorts.get(intake)||0)+1);
  const p=String(r.course||r.program||'Unassigned');
  programmes.set(p,(programmes.get(p)||0)+1);
 });
 const done=['cleared','waived'];
 let completed=0,total=0,departmentComplete=0,registrarPending=0,finalPending=0,approved=0;
 rows.forEach(r=>{
  const c=clearanceFor(r.id)||{};
  const fields=['finance_status','library_status','clinical_status','administration_status'];
  const allDone=fields.every(k=>done.includes(c[k]));
  fields.forEach(k=>{total++;if(done.includes(c[k]))completed++;});
  if(allDone)departmentComplete++;
  if(allDone&&c.final_status!=='approved'&&c.registrar_recommendation_status!=='recommended')registrarPending++;
  if(allDone&&c.registrar_recommendation_status==='recommended'&&c.final_status!=='approved')finalPending++;
  if(c.final_status==='approved')approved++;
 });
 const notReady=rows.filter(r=>!r.eligible).length;
 const eligiblePending=rows.filter(r=>r.eligible&&!['finance_status','library_status','clinical_status','administration_status'].every(k=>done.includes(clearanceFor(r.id)?.[k]))).length;
 const set=(id,v)=>{const el=$(id);if(el)el.textContent=String(v);};
 set('iaGradIntelStudents',rows.length);
 set('iaGradIntelNextYear',valid.filter(r=>r.expectedGraduation>today&&r.expectedGraduation<=new Date(Date.UTC(today.getUTCFullYear()+1,today.getUTCMonth(),today.getUTCDate()))).length);
 set('iaGradIntelReady',rows.filter(r=>r.eligible).length);
 set('iaGradIntelClearance',total?Math.round(completed/total*100)+'%':'—');
 const insight=$('iaGradInsights');
 if(insight){
  const incomplete=rows.filter(r=>!r.expectedGraduation).length,peak=Math.max(...values,0),peakMonth=peak?labels[values.indexOf(peak)]:'';
  const notes=[];
  if(incomplete)notes.push(incomplete+' student record(s) need a valid intake month/year or active programme duration before a graduation date can be forecast.');
  if(peak)notes.push('The largest forecasted graduation month within the next 48 months is '+peakMonth+' ('+peak+' student(s)).');
  notes.push(notReady+' student(s) are not yet academically eligible based on the approved and published results currently available.');
  notes.push(departmentComplete+' student(s) have completed all four departmental clearance steps; '+approved+' have final graduation approval.');
  if(!notes.length)notes.push('No graduation insights are available yet.');
  insight.innerHTML=notes.map(n=>'<p><i class="fa-solid fa-arrow-right" style="color:#0284c7;margin-right:7px"></i>'+esc(n)+'</p>').join('');
 }
 if(typeof window.Chart!=='function')return;
 const palette=['#0e7490','#2563eb','#0f766e','#7c3aed','#d97706','#db2777','#64748b','#0891b2'];
 const draw=(id,type,data,options)=>{
  const canvas=$(id);if(!canvas)return;
  if(charts[id])charts[id].destroy();
  charts[id]=new Chart(canvas,{type,data,options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:type==='doughnut'?'bottom':'top',labels:{usePointStyle:true,boxWidth:8,padding:15,font:{size:10}}},tooltip:{enabled:true}},...(options||{})}});
 };
 draw('iaGradChartTimeline','bar',{labels,datasets:[{label:'Expected graduates',data:values,backgroundColor:'#0e7490',borderRadius:6,maxBarThickness:28}]},{scales:{x:{grid:{display:false},ticks:{maxRotation:45,minRotation:0,font:{size:9},autoSkip:true,maxTicksLimit:16}},y:{beginAtZero:true,ticks:{precision:0},grid:{color:'#edf2f7'}}}});
 draw('iaGradChartCohorts','doughnut',{labels:[...cohorts.keys()],datasets:[{data:[...cohorts.values()],backgroundColor:palette,borderWidth:2,borderColor:'#fff'}]},{cutout:'66%'});
 const pipelineLabels=['Not academically eligible','Eligible · pending departments','Departmental clearance complete','Awaiting final approval','Final approval'];
 const pipelineValues=[notReady,eligiblePending,Math.max(0,departmentComplete-registrarPending-finalPending-approved),registrarPending+finalPending,approved];
 draw('iaGradChartClearance','doughnut',{labels:pipelineLabels,datasets:[{data:pipelineValues,backgroundColor:['#94a3b8','#f59e0b','#0e7490','#7c3aed','#16a34a'],borderWidth:2,borderColor:'#fff'}]},{cutout:'62%'});
 draw('iaGradChartProgrammes','bar',{labels:[...programmes.keys()],datasets:[{label:'Students',data:[...programmes.values()],backgroundColor:'#2563eb',borderRadius:6,maxBarThickness:36}]},{indexAxis:'y',scales:{x:{beginAtZero:true,ticks:{precision:0},grid:{color:'#edf2f7'}},y:{grid:{display:false}}}});
}
let graduationRegisterPage=1;const GRADUATION_REGISTER_PAGE_SIZE=25;
function renderGraduationForecast(){const dueEl=$('iaGradDueNow'),sixEl=$('iaGradNextSix'),twelveEl=$('iaGradNextTwelve'),missingEl=$('iaGradMissingDates'),body=$('iaGradForecastRows'),studentBody=$('iaGradForecastStudentRows');if(!body&&!studentBody)return;const today=new Date(),start=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate())),six=new Date(start);six.setUTCMonth(six.getUTCMonth()+6);const twelve=new Date(start);twelve.setUTCMonth(twelve.getUTCMonth()+12);const rows=students.map(st=>({...st,expectedGraduation:graduationForecastDate(st)}));renderGraduationIntelligence(rows);const dated=rows.filter(r=>r.expectedGraduation),due=dated.filter(r=>r.expectedGraduation<=twelve),dueNow=dated.filter(r=>r.expectedGraduation<=start),withinSix=dated.filter(r=>r.expectedGraduation>start&&r.expectedGraduation<=six),withinTwelve=dated.filter(r=>r.expectedGraduation>start&&r.expectedGraduation<=twelve),missing=rows.filter(r=>!r.expectedGraduation);if(dueEl)dueEl.textContent=dueNow.length;if(sixEl)sixEl.textContent=withinSix.length;if(twelveEl)twelveEl.textContent=withinTwelve.length;if(missingEl)missingEl.textContent=missing.length;const fmt=d=>d?d.toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'}):'Missing intake or programme duration';const groups=new Map();dated.forEach(st=>{const key=[st.course||st.program||'Unassigned',st.intake_month||'Unknown month',st.intake_year||'Unknown year',fmt(st.expectedGraduation)].join('|');groups.set(key,(groups.get(key)||0)+1);});if(body)body.innerHTML=[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([key,count])=>{const [program,month,year,expected]=key.split('|');return '<tr><td>'+esc(program)+'</td><td>'+esc(month+' '+year)+'</td><td>'+esc(expected)+'</td><td>'+count+'</td></tr>';}).join('')||'<tr><td colspan="4">No forecastable student records. Check intake dates and programme durations.</td></tr>';const intakeSelect=$('iaGradForecastIntake'),selectedIntake=intakeSelect?.value||'all',years=[...new Set(rows.map(st=>String(st.intake_year??'').trim()).filter(y=>/^20\d{2}$/.test(y)))].sort((a,b)=>Number(b)-Number(a));if(intakeSelect){const keep=selectedIntake==='missing'?'missing':(years.includes(selectedIntake)?selectedIntake:'all');const options=[['all','All intake years ('+rows.length+')'],...years.map(y=>[y,y+' intake']),['missing','Missing intake year']];const signature=options.map(o=>o.join(':')).join('|');if(intakeSelect.dataset.optionsSignature!==signature){intakeSelect.innerHTML=options.map(([v,label])=>'<option value="'+esc(v)+'">'+esc(label)+'</option>').join('');intakeSelect.dataset.optionsSignature=signature;}intakeSelect.value=keep;}const selectedYear=intakeSelect?.value||'all';const search=String($('iaGradForecastSearch')?.value||'').trim().toLowerCase(),filteredRows=rows.filter(st=>(selectedYear==='all'||(selectedYear==='missing'?!String(st.intake_year||'').trim():String(st.intake_year||'').trim()===selectedYear))&&(!search||[st.full_name,st.admission_number,st.course,st.intake_month,st.intake_year].some(v=>String(v||'').toLowerCase().includes(search)))).sort((a,b)=>(a.expectedGraduation?.getTime()??Infinity)-(b.expectedGraduation?.getTime()??Infinity)||String(a.full_name).localeCompare(String(b.full_name)));const pageCount=Math.max(1,Math.ceil(filteredRows.length/GRADUATION_REGISTER_PAGE_SIZE));graduationRegisterPage=Math.min(graduationRegisterPage,pageCount);const pageRows=filteredRows.slice((graduationRegisterPage-1)*GRADUATION_REGISTER_PAGE_SIZE,graduationRegisterPage*GRADUATION_REGISTER_PAGE_SIZE);if(studentBody)studentBody.innerHTML=pageRows.map(st=>'<tr><td>'+esc(st.full_name||'—')+'<small style="display:block">'+esc(st.admission_number||'')+'</small></td><td>'+esc(st.course||st.program||'—')+'</td><td>'+esc([st.intake_month,st.intake_year].filter(Boolean).join(' ')||'Missing')+'</td><td>'+esc(st.current_block||st.block||'—')+'</td><td>'+esc(fmt(st.expectedGraduation))+'</td><td>'+(!st.expectedGraduation?'<span>Incomplete data</span>':st.expectedGraduation<=start?'<span>Due / overdue</span>':st.expectedGraduation<=six?'<span>Within 6 months</span>':st.expectedGraduation<=twelve?'<span>Within 12 months</span>':'<span>Beyond 12 months</span>')+'</td></tr>').join('')||'<tr><td colspan="6">No matching students.</td></tr>';const label=$('iaGradForecastPageLabel');if(label)label.textContent=filteredRows.length?'Showing '+((graduationRegisterPage-1)*GRADUATION_REGISTER_PAGE_SIZE+1)+'–'+Math.min(graduationRegisterPage*GRADUATION_REGISTER_PAGE_SIZE,filteredRows.length)+' of '+filteredRows.length+' students':'0 students';const prev=$('iaGradForecastPrev'),next=$('iaGradForecastNext');if(prev)prev.disabled=graduationRegisterPage<=1;if(next)next.disabled=graduationRegisterPage>=pageCount;}
function renderClearances(){
 const rows=students.filter(st=>st.eligible);
 const body=$('iaGraduationClearanceRows');if(!body)return;
 body.innerHTML=rows.length?rows.map(st=>{
  const x=clearanceFor(st.id)||{},done=['cleared','waived'];
  const all=['finance_status','library_status','clinical_status','administration_status'].every(k=>done.includes(x[k]));
  const cell=(key,label)=>'<button type="button" class="ia-secondary-btn" data-clearance-act="toggle" data-student="'+esc(st.id)+'" data-field="'+key+'" data-value="'+(done.includes(x[key])?'pending':'cleared')+'">'+label+': '+(x[key]||'pending')+'</button>';
  const workflow=x.final_status==='approved'?'Final approval granted':x.final_status==='rejected'?'Final approval rejected':x.registrar_recommendation_status==='recommended'?'Awaiting Principal / Director':x.registrar_recommendation_status==='rejected'?'Registrar did not recommend':all?'Awaiting Registrar recommendation':'Departmental clearance pending';
  const registrarAction=all&&x.registrar_recommendation_status!=='recommended'?'<button type="button" class="ia-primary-btn" data-clearance-act="recommend" data-student="'+esc(st.id)+'">Registrar recommendation</button>':'';
  const finalAction=x.registrar_recommendation_status==='recommended'&&x.final_status!=='approved'?'<button type="button" class="ia-primary-btn" data-clearance-act="finalise" data-student="'+esc(st.id)+'">Final approval</button>':'';
  return '<tr><td><b>'+esc(st.full_name)+'</b><small style="display:block;color:#64748b">'+esc(st.admission_number)+'</small></td><td>'+esc(st.course||st.program)+'</td><td><span class="ia-status-pill ia-status-success">Complete</span></td><td>'+cell('finance_status','Finance')+' '+cell('library_status','Library')+' '+cell('clinical_status','Clinical')+' '+cell('administration_status','Admin')+'</td><td>'+esc(workflow)+'</td><td>'+(x.final_status==='approved'?(x.certificate_document_id?'Certificate issued':'Approved — issuing pending'):registrarAction+' '+finalAction)+'</td></tr>';
 }).join(''):'<tr><td colspan="6" class="ia-empty">No academically eligible students yet. Eligibility updates automatically when approved and published results are loaded.</td></tr>';
 renderGraduationStats();
}
async function syncAcademicCompletion(){
 if(!ctx?.institutionId||!students.length)return;
 const checkedAt=new Date().toISOString();
 // Sync both eligible and newly-ineligible students. Never leave a stale
 // academic_completion=true flag after a mark is unpublished or corrected.
 const payload=students.map(st=>({
  institution_id:ctx.institutionId,student_id:st.id,admission_number:st.admission_number,
  academic_completion:!!st.eligible,academic_completion_checked_at:checkedAt,updated_at:checkedAt
 }));
 const {data,error}=await ctx.db.from('institution_graduation_clearances').upsert(payload,{onConflict:'institution_id,student_id'}).select('*');
 if(error){console.warn('[Graduation clearance] Academic completion sync failed',error);return;}
 const byId=new Map((data||[]).map(x=>[String(x.student_id),x]));
 clearances=clearances.filter(c=>!byId.has(String(c.student_id))).concat(data||[]);
 renderClearances();
}
async function updateClearance(studentId,field,value){
 const student=students.find(st=>String(st.id)===String(studentId));
 if(!student?.eligible)throw new Error('Student must first meet all academic completion requirements.');
 const map={finance_status:'finance',library_status:'library',clinical_status:'clinical',administration_status:'administration'};
 if(!map[field]||!['pending','cleared'].includes(value))throw new Error('Invalid clearance update.');
 const {error}=await ctx.db.rpc('institution_set_graduation_department_clearance',{
  p_student_id:student.id,p_department:map[field],p_status:value,p_reason:null
 });
 if(error)throw error;
 await load();
}
async function recommendGraduation(studentId){
 const notes=prompt('Registrar recommendation notes (optional):')||'';
 const {error}=await ctx.db.rpc('institution_recommend_graduation',{p_student_id:studentId,p_recommend:true,p_notes:notes});
 if(error)throw error;
 await load();
}
async function finaliseGraduation(studentId){
 const notes=prompt('Final approval notes (optional):')||'';
 const {error}=await ctx.db.rpc('institution_finalise_graduation',{p_student_id:studentId,p_approve:true,p_notes:notes});
 if(error)throw error;
 await load();
 const student=students.find(st=>String(st.id)===String(studentId));
 if(!student)throw new Error('Approved student record could not be reloaded.');
 const issued=await issue(student,'certificate',true,'all','all','all');
 if(!issued)throw new Error('Final approval was saved, but certificate issuance did not complete. Retry issuance from the document register after checking the approval record.');
 const {error:linkError}=await ctx.db.from('institution_graduation_clearances').update({certificate_document_id:issued.id,updated_at:new Date().toISOString()}).eq('institution_id',ctx.institutionId).eq('student_id',studentId);
 if(linkError)console.warn('[Graduation] Certificate issued but clearance link update failed',linkError);
 await load();
}
function setStats(){if($('iaDocsTotalStudents'))$('iaDocsTotalStudents').textContent=students.length;$('iaDocsEligible').textContent=students.filter(s=>s.eligible).length;$('iaDocsTranscripts').textContent=docs.filter(d=>['transcript','provisional_transcript','semester_report'].includes(d.document_type)&&d.status==='issued').length;$('iaDocsCertificates').textContent=docs.filter(d=>d.document_type==='certificate'&&d.status==='issued').length;$('iaDocsRevoked').textContent=docs.filter(d=>d.status==='revoked').length;}
function opts(id,vals,label){const e=$(id),old=e.value;e.innerHTML='<option value="all">'+label+'</option>'+vals.filter(Boolean).sort().map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');if(vals.includes(old))e.value=old;}
function fillPeriodFilter(){
 const selected=$('iaDocsProgram')?.value||'all',structures=[...programStructures.entries()].filter(([code])=>selected==='all'||code===String(selected).trim().toLowerCase()).map(([,value])=>value).filter(x=>x?.periods?.length);
 const types=[...new Set(structures.map(x=>x.type))],label=types.length===1?structures[0].plural.toLowerCase():'academic periods',periods=[...new Set(structures.flatMap(x=>x.periods.map(p=>p.name)))],el=$('iaDocsBlock'),old=el.value;
 el.innerHTML='<option value="all">All '+esc(label)+'</option>'+periods.map(p=>'<option value="'+esc(p)+'">'+esc(p)+'</option>').join('');
 if([...el.options].some(o=>o.value===old))el.value=old;
 const title=types.length===1?structures[0].singular:'Academic period';
 const labelEl=el.closest('label')?.querySelector('[data-academic-period-label]');if(labelEl)labelEl.textContent=title;
}
function filters(){const p=$('iaDocsProgram').value,y=$('iaDocsIntake').value,b=$('iaDocsBlock').value,exam=$('iaDocsExam')?.value||'all',ay=$('iaDocsAcademicYear')?.value||'all',q=$('iaDocsSearch').value.toLowerCase();filtered=students.filter(s=>(p==='all'||(s.course||s.program)===p)&&(y==='all'||String(s.intake_year)===y)&&(!q||[s.full_name,s.admission_number,s.course].join(' ').toLowerCase().includes(q))&&(b==='all'||s.units.some(m=>normalizePeriod(m.block)===normalizePeriod(b)))&&(exam==='all'||s.units.some(m=>selectedExamMatches(m,exam)))&&(ay==='all'||s.units.some(m=>markAcademicYear(m)===ay)));const ready=$('iaDocsReadiness')?.value||'all';if(ready!=='all')filtered=filtered.filter(s=>ready==='eligible'?s.eligible:s.units.length>0);filtered.sort((a,b)=>(b.units.length>0)-(a.units.length>0));page=1;renderStudents();}
const DOC_LABELS={transcript:'Academic transcript',provisional_transcript:'Provisional transcript',semester_report:'Semester report',examination_statement:'Examination statement',certificate:'Certificate'};
function updateSelectedCount(){const all=[...document.querySelectorAll('.ia-doc-check:not(:disabled)')],n=all.filter(x=>x.checked).length;$('iaDocsSelectedCount').textContent=n+' selected';$('iaDocsSelectAll').checked=all.length>0&&n===all.length;$('iaDocsSelectAll').disabled=!all.length;}
function studentRow(s){
 const has=s.units.length>0,pending=has&&s.units.some(m=>!Number.isFinite(getScore(m))),id=esc(s.id);
 const state=has?documentState(s,'transcript',selectedScope('transcript')):null,transcriptLabel=!has?'':state.current?'View transcript':state.outdated.length?'Update transcript':'Issue transcript';
 const more=(has?['provisional_transcript','semester_report','examination_statement'].map(t=>'<option value="'+t+'">'+DOC_LABELS[t]+'</option>').join(''):'')+'<option value="preview-certificate">Preview certificate</option>'+(s.eligible?'<option value="certificate">Issue certificate</option>':'');
 return '<tr><td class="docs-check"><input type="checkbox" class="ia-doc-check" value="'+id+'" aria-label="Select '+esc(s.full_name)+'"'+(has?'':' disabled title="No published marks yet"')+'></td>'
  +'<td class="docs-title"><b>'+esc(s.full_name)+'</b><small>'+esc(s.admission_number)+'</small></td>'
  +'<td data-label="Programme"><span>'+esc(s.course||s.program)+'<small>Intake '+esc(s.intake_year||'—')+'</small></span></td>'
  +'<td class="docs-num" data-label="Published units">'+s.units.length+'</td>'
  +'<td class="docs-num" data-label="Average">'+(!has?'—':pending?'Pending':s.average.toFixed(2)+'%')+'</td>'
  +'<td class="docs-num" data-label="Grade"><span>'+(!has||pending?'—':esc(s.grade)+'<small>GPA '+s.gpa.toFixed(2)+'</small>')+'</span></td>'
  +'<td data-label="Certificate"><span><span class="docs-badge '+(s.eligible?'ok':'off')+'">'+(s.eligible?'Eligible':'Not eligible')+'</span>'+(s.eligible?'':'<small>'+esc(s.eligibilityReason)+'</small>')+'</span></td>'
  +'<td class="docs-actions"><div>'+(has?'<button class="ia-primary-btn" data-act="transcript" data-student="'+id+'">'+transcriptLabel+'</button>':'')+'<select class="docs-more" data-student="'+id+'" aria-label="More documents for '+esc(s.full_name)+'"><option value="">More…</option>'+more+'</select></div></td></tr>';
}
function renderStudents(){const rows=filtered.slice((page-1)*20,page*20);$('iaDocsStudentRows').innerHTML=rows.length?rows.map(studentRow).join(''):'<tr><td colspan="8" class="ia-empty">No students match these filters.</td></tr>';$('iaDocsPageLabel').textContent=filtered.length?'Showing '+((page-1)*20+1)+'–'+Math.min(page*20,filtered.length)+' of '+filtered.length:'0 students';$('iaDocsPrev').disabled=page===1;$('iaDocsNext').disabled=page*20>=filtered.length;updateSelectedCount();setStats();}
function runStudentAction(s,act){
 if(act==='preview-certificate')return previewGraduationCertificate(s);
 const scope=selectedScope(act),name=DOC_LABELS[act].toLowerCase(),{current,outdated}=documentState(s,act,scope);
 if(!current&&!confirm(outdated.length?'The marks or details for '+s.full_name+' have changed since '+outdated.map(d=>d.document_number).join(', ')+' was issued.\n\nIssue an updated '+name+' with a new number and QR code? The old '+(outdated.length>1?'ones':'one')+' will be revoked.':'Issue the '+name+' for '+s.full_name+'?\n\nThe student keeps this number and QR code until their marks change.'))return;
 return issue(s,act,true,...scope);
}
// Colour or black-and-white output; the choice is remembered on this computer.
let blackWhite=false,styleChosen=false;try{const v=localStorage.getItem('cnDocumentStyle');styleChosen=!!v;blackWhite=v==='bw';}catch(_){}
function styleButton(d){
 const print=$('iaDocsPreviewPrint');if(!print)return;
 let button=$('iaDocsPreviewStyle');
 if(!button){button=document.createElement('button');button.type='button';button.id='iaDocsPreviewStyle';button.className=print.className;print.before(button);
  button.addEventListener('click',()=>{blackWhite=!blackWhite;styleChosen=true;try{localStorage.setItem('cnDocumentStyle',blackWhite?'bw':'colour');}catch(_){}
   const root=previewRoot();root.querySelector('main')?.classList.toggle('cn-mono',blackWhite);previewHtml=root.innerHTML;button.textContent=blackWhite?'Use colour':'Use black & white';});}
 button.textContent=blackWhite?'Use colour':'Use black & white';
 button.hidden=d.document_type==='certificate';
}
let documentDesign={};
function docHtml(d){
 const student=students.find(x=>String(x.id)===String(d.student_uuid)||(d.admission_number&&x.admission_number===d.admission_number));
 const academicYear=[...new Set((student?.units||[]).map(markAcademicYear).filter(Boolean))].sort().pop()||'';
 return window.CampusDocument.html(d,{institution:ctx.institution,settings,blackWhite,academicYear,design:documentDesign});
}
async function audit(action,student,d,details={}){const {error}=await ctx.db.from('institution_academic_document_audit').insert({institution_id:ctx.institutionId,document_id:d?.id||null,actor_id:ctx.user?.id||null,action,student_name:student?.full_name||d?.student_name||null,admission_number:student?.admission_number||d?.admission_number||null,document_number:d?.document_number||null,details});if(error)console.warn('Audit failed',error);}
// One number per document: a student keeps the same number and QR code until the marks
// (including retakes) or the identity details printed on the document change.
const issuing=new Set();
function scopeUnits(s,type,block='all',exam='all',year='all'){
 if(['transcript','provisional_transcript'].includes(type))block='all';
 return s.units.filter(m=>(block==='all'||normalizePeriod(m.block)===normalizePeriod(block))&&selectedExamMatches(m,exam)&&(year==='all'||markAcademicYear(m)===year));
}
function snapshotUnits(units,program){return units.map(m=>{const score=getScore(m),g=score===null?{grade:'PENDING',points:0}:calculateOfficialGrade(score,program);return {unit_code:m.unit_code||'',subject_name:m.subject_name||m.unit_name||'',block:m.block||'',score,grade:g.grade,points:g.points,credits:Number(m.credits||m.credit_hours||GRADE_CONFIG.creditHours),retake:Boolean(m.retake_status||Number(m.retake_count)>0||m.retake_score!==null&&m.retake_score!==undefined)};});}
function contentKey(who,units){
 const clean=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
 return JSON.stringify([clean(who.student_name),clean(who.admission_number),clean(who.program),units.map(u=>[clean(u.unit_code||u.subject_name),normalizePeriod(u.block),u.score===null||u.score===undefined||u.score===''?null:Number(u.score),clean(u.grade),Number(u.credits)||0,Boolean(u.retake)].join('|')).sort()]);
}
function documentState(s,type,scope,all=docs){
 const program=s.course||s.program,who={student_name:s.full_name,admission_number:s.admission_number,program},keyFor=sc=>contentKey(who,snapshotUnits(scopeUnits(s,type,...sc),program));
 const issued=all.filter(d=>d.document_type===type&&d.status==='issued'&&String(d.student_uuid)===String(s.id)),stored=d=>contentKey({student_name:d.student_name,admission_number:d.admission_number,program:d.program},d.snapshot?.units||[]);
 if(type==='certificate')return {current:issued[0]||null,outdated:[]};
 const wanted=keyFor(scope);
 return {current:issued.find(d=>stored(d)===wanted)||null,outdated:issued.filter(d=>stored(d)!==keyFor([d.snapshot?.block_scope||'all',d.snapshot?.exam_scope||'all',d.snapshot?.academic_year_scope||'all']))};
}
function selectedScope(type){return type==='certificate'?['all','all','all']:[$('iaDocsBlock').value,$('iaDocsExam')?.value||'all',$('iaDocsAcademicYear')?.value||'all'];}
async function revokeRecord(d,reason){
 const now=new Date().toISOString(),{data,error}=await ctx.db.from('institution_academic_documents').update({status:'revoked',revoked_by:ctx.user?.id||null,revoked_at:now,revocation_reason:reason,updated_at:now}).eq('id',d.id).eq('institution_id',ctx.institutionId).eq('status','issued').select('*').maybeSingle();
 if(error)throw error;
 if(!data)throw new Error(d.document_number+' could not be revoked. Refresh the records and try again.');
 const i=docs.findIndex(x=>x.id===d.id);if(i>=0)docs[i]=data;
 await audit('Document revoked',null,d,{reason});
}
async function revoke(d){
 const reason=prompt('Reason for revoking '+d.document_number+' ('+d.student_name+').\n\nIts QR code will show as revoked. This cannot be undone here.');
 if(!reason?.trim())return;
 try{await revokeRecord(d,reason.trim());renderDocs();renderStudents();}catch(e){alert(e.message);}
}
async function verify(value){
 const n=String(value||$('iaDocsVerifyInput').value).trim().toUpperCase(),box=$('iaDocsVerifyResult');
 if(!n){box.textContent='Enter a document number or scan a QR code.';return;}
 const {data,error}=await ctx.db.from('institution_academic_documents').select('id,document_number,document_type,student_name,admission_number,program,status,issued_at,revocation_reason').eq('institution_id',ctx.institutionId).eq('document_number',n).maybeSingle();
 if(error){box.textContent='Verification failed: '+error.message;return;}
 if(!data){box.textContent='No matching document in this institution.';return;}
 const ok=data.status==='issued';
 box.innerHTML='<span class="docs-badge '+(ok?'ok':'bad')+'">'+(ok?'Valid':'Revoked')+'</span> <b>'+esc(data.document_number)+'</b> · '+esc(DOC_LABELS[data.document_type]||data.document_type)+' · '+esc(data.student_name)+' · '+esc(data.admission_number)+(data.revocation_reason?'<br>'+esc(data.revocation_reason):'');
 await audit('Credential verification',null,data,{status:data.status});
}
function csv(name,rows){const text=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n'),blob=new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function issue(s,type,showPreview=true,blockFilter='all',examFilter='all',academicYearFilter='all'){const lock=s.id+':'+type;if(issuing.has(lock))return null;issuing.add(lock);try{if(type==='certificate'&&!s.eligible)throw Error('Certificate blocked: '+s.eligibilityReason);if(type==='certificate'){const c=clearanceFor(s.id);if(c?.final_status!=='approved')throw Error('Certificate blocked: final institutional graduation clearance has not been approved.');}let scopedUnits=s.units;const isAnnual=['transcript','provisional_transcript'].includes(type);if(isAnnual)blockFilter='all';if(type==='semester_report'&&blockFilter==='all')throw Error('Select the semester/block/term to generate its end-of-period report.');scopedUnits=scopeUnits(s,type,blockFilter,examFilter,academicYearFilter);if(!scopedUnits.length)throw Error('No approved and published marks are available for the selected block.');const now=new Date().toISOString();const api=window.CampusInstitutionAdmin||ctx,activeDb=api.db||ctx.db,activeUser=api.user||ctx.user,activeInstitutionId=String(api.institutionId||ctx.institutionId||'').trim();if(!activeDb||!activeUser?.id||!activeInstitutionId)throw new Error('Your authenticated institution workspace is not ready. Refresh the page and try again.');ctx={...ctx,...api,db:activeDb,user:activeUser,institutionId:activeInstitutionId};
 // Check the database, not just this page, in case another administrator has issued it.
 const {data:latest,error:latestError}=await activeDb.from('institution_academic_documents').select('*').eq('institution_id',activeInstitutionId).eq('student_uuid',s.id).eq('document_type',type).order('issued_at',{ascending:false});
 if(latestError)throw latestError;
 docs=[...latest,...docs.filter(d=>!latest.some(x=>x.id===d.id))].sort((x,y)=>Date.parse(y.issued_at)-Date.parse(x.issued_at));
 const {current,outdated}=documentState(s,type,[blockFilter,examFilter,academicYearFilter]);
 if(current){renderDocs();if(showPreview)await preview(current);return current;}
 const {data:no,error:numberError}=await activeDb.rpc('next_institution_academic_document_number',{p_institution_id:activeInstitutionId,p_document_type:type});if(numberError||!no){console.error('[Institution documents] Number reservation failed',{code:numberError?.code,message:numberError?.message,institutionId:activeInstitutionId,userId:activeUser?.id});throw new Error('Document number reservation failed'+(numberError?.message?': '+numberError.message:'')+'. Your existing session and institution assignment have not been changed.');}ctx={...ctx,...api,db:activeDb,user:activeUser,institutionId:activeInstitutionId};const units=snapshotUnits(scopedUnits,s.course||s.program);const scored=units.filter(m=>m.score!==null&&m.score!==undefined&&Number.isFinite(Number(m.score)));const average=scored.length?Math.round(scored.reduce((n,m)=>n+Number(m.score),0)/scored.length*100)/100:0;const gpa=calculateGPA(scopedUnits,s.course||s.program);const examMark=marks.find(m=>markExamValue(m)===examFilter);const examLabel=examFilter==='all'?'All released examinations':(examMark?markExamLabel(examMark):examFilter);const snapshot={results_year:[...new Set(scopedUnits.map(markAcademicYear).filter(Boolean))].sort().pop()||'',grading:window.CampusGrading.scale(tvetProgram(s.course||s.program)),student_name:s.full_name,admission_number:s.admission_number,program:s.course||s.program,intake_year:s.intake_year,document_period:type==='semester_report'?'semester_end':isAnnual?'annual':'all',academic_structure_type:s.academicStructure?.type||null,academic_structure_label:s.academicStructure?.singular||'Academic period',academic_periods:s.academicStructure?.periods?.map(p=>p.name)||[],semester_report_period:type==='semester_report'?blockFilter:null,block_scope:blockFilter,exam_scope:examFilter,exam_label:examLabel,academic_year_scope:academicYearFilter,academic_year:academicYearFilter==='all'?'All academic years':academicYearFilter,average,grade:scored.length?grade(average,s.course||s.program):'PENDING',gpa,units,eligibility_reason:s.eligibilityReason,generated_at:now};const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(snapshot))),hashText=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');const {data,error}=await ctx.db.from('institution_academic_documents').insert({institution_id:ctx.institutionId,student_user_id:s.user_id||null,student_uuid:s.id,admission_number:s.admission_number,student_name:s.full_name,program:snapshot.program,intake_year:s.intake_year,document_type:type,document_number:no,status:'issued',snapshot,snapshot_hash:hashText,issued_by:ctx.user?.id||null,issued_at:now}).select('*').single();if(error)throw error;docs.unshift(data);await audit(type+' issued',s,data,{gpa:s.gpa,average:s.average,replaces:outdated.map(d=>d.document_number)});
 try{for(const d of outdated)await revokeRecord(d,'Replaced by '+no+' after the marks or student details were updated.');}
 catch(e){alert(no+' was issued, but an older copy could not be revoked: '+e.message);}
 renderDocs();renderStudents();if(showPreview)await preview(data);return data;}catch(e){alert(e.message);return null;}finally{issuing.delete(lock);}}
async function previewGraduationCertificate(student){
 const snapshot={student_name:student.full_name,admission_number:student.admission_number,program:student.course||student.program,intake_year:student.intake_year,units:[],gpa:student.gpa,grade:student.grade,academic_structure_type:student.academicStructure?.type||null};
 const draft={document_type:'certificate',document_number:'',student_name:student.full_name,admission_number:student.admission_number,program:snapshot.program,intake_year:student.intake_year,status:'preview',issued_at:new Date().toISOString(),preview:true,snapshot};
 previewDoc=draft;$('iaDocsPreviewTitle').textContent='Graduation certificate design preview';
 previewRoot().innerHTML=docHtml(draft);
 const qrHost=previewRoot().querySelector('#docQr');
 try{const q=await qrUrl({...draft,document_number:'PREVIEW'});if(q&&qrHost){const img=document.createElement('img');img.src=q;img.alt='Draft QR preview — not a valid credential';img.style='display:block;width:92px;height:92px;object-fit:contain;margin:0 auto';qrHost.append(img);}}catch(err){console.error('[Institution documents] Preview QR generation failed:',err);if(qrHost)qrHost.textContent='QR added when issued';}
 previewHtml=previewRoot().innerHTML;
 styleButton(draft); $('iaDocsPreviewDialog').showModal();
}
// A shadow root keeps portal table styles out, so the preview matches the PDF.
function previewRoot(){const body=$('iaDocsPreviewBody');return body.shadowRoot||body.attachShadow({mode:'open'});}
async function preview(d){previewDoc=d;$('iaDocsPreviewTitle').textContent=d.document_number;previewRoot().innerHTML=docHtml(d);const qrHost=previewRoot().querySelector('#docQr');try{const q=await qrUrl(d);if(q&&qrHost){const img=document.createElement('img');img.src=q;img.alt='Scan to verify credential';img.style='display:block;width:88px;height:88px;object-fit:contain;margin:8px auto';qrHost.append(img);}}catch(err){console.error('[Institution documents] QR generation failed:',err);if(qrHost)qrHost.innerHTML='<small style="color:#b42318">QR unavailable — use document number to verify.</small>';}previewHtml=previewRoot().innerHTML;styleButton(d);$('iaDocsPreviewDialog').showModal();}
// Resolves true once the image is decoded and paintable, false if it failed or stalled.
function printImageReady(img,ms){
 return new Promise(resolve=>{
  const timer=setTimeout(()=>resolve(false),ms);
  const finish=ok=>{clearTimeout(timer);resolve(ok);};
  img.loading='eager';
  img.decode().then(()=>finish(true),()=>finish(img.complete&&img.naturalWidth>0));
 });
}
// The print window decodes its own copies of the QR code, logo and seal, so printing
// must wait for them; otherwise they are visible in the preview but absent from the PDF.
async function printPreview(){
 const button=$('iaDocsPreviewPrint');
 if(button.disabled)return;
 const w=open('','_blank');
 if(!w)return alert('Allow pop-ups to print or save PDF.');
 const printed=docs.find(d=>d.document_number===$('iaDocsPreviewTitle').textContent);
 button.disabled=true;
 try{
  w.document.write('<html><head><title>Academic document</title><style>@page{size:A4;margin:15mm}body{margin:0}</style></head><body>'+previewHtml+'</body></html>');
  w.document.close();
  const images=[...w.document.images],ready=await Promise.all(images.map(img=>printImageReady(img,10000)));
  await Promise.race([w.document.fonts.ready,new Promise(resolve=>setTimeout(resolve,3000))]);
  if(w.closed)return;
  w.focus();
  const missing=images.filter((_,i)=>!ready[i]).map(img=>img.alt||'image');
  if(missing.length){
   console.error('[Institution documents] Print images failed to load:',missing);
   if(!w.confirm('These items did not load and will be missing from the PDF: '+missing.join(', ')+'. Continue anyway?')){w.close();return;}
  }
  w.print();
  audit('Document printed / PDF export',null,printed);
 }catch(err){
  console.error('[Institution documents] Print failed:',err);
  alert('Could not prepare the document for printing: '+err.message);
 }finally{button.disabled=false;}
}
// Issued-document HTML with its QR code, built off-screen so a register row can be
// downloaded without opening the preview first.
async function documentHtmlWithQr(d){
 const holder=document.createElement('template');holder.innerHTML=docHtml(d);
 const img=holder.content.ownerDocument.createElement('img');
 img.src=await qrUrl(d);img.alt='Scan to verify credential';
 img.setAttribute('style','display:block;width:88px;height:88px;object-fit:contain;margin:8px auto');
 holder.content.querySelector('#docQr').append(img);
 return holder.innerHTML;
}
// html2canvas ignores object-fit and cannot read cross-origin pixels, so replace each
// image with a same-origin copy already fitted to its box.
async function downloadQR(d){try{const a=document.createElement('a');a.href=await qrUrl(d);a.download='QR_'+String(d.document_number).replace(/[^\p{L}\p{N}]+/gu,'-')+'.png';a.click();await audit('QR downloaded',null,d);}catch(e){console.error('[Institution documents] QR download failed:',e);alert('QR code could not be generated: '+e.message);}}
function registerRow(d){
 const id=esc(d.id),issued=d.status==='issued',btn=(act,text,label,cls='ia-secondary-btn')=>'<button class="'+cls+'" data-act="'+act+'" data-id="'+id+'" aria-label="'+label+' '+esc(d.document_number)+'">'+text+'</button>';
 return '<tr><td class="docs-title"><b>'+esc(d.document_number)+'</b><small>'+esc(DOC_LABELS[d.document_type]||d.document_type)+'</small></td>'
  +'<td data-label="Student"><span>'+esc(d.student_name)+'<small>'+esc(d.admission_number)+'</small></span></td>'
  +'<td data-label="Programme">'+esc(d.program)+'</td>'
  +'<td class="docs-num" data-label="Issued">'+new Date(d.issued_at).toLocaleDateString('en-KE')+'</td>'
  +'<td data-label="Status"><span class="docs-badge '+(issued?'ok':'bad')+'">'+esc(String(d.status||'').replace(/^./,c=>c.toUpperCase()))+'</span></td>'
  +'<td class="docs-actions"><div>'+btn('view','View','View or print')+btn('pdf','Download PDF','Download PDF of','ia-primary-btn')+btn('qr','QR','Download QR code for')+(issued?btn('revoke','Revoke','Revoke','ia-secondary-btn docs-danger'):'')+'</div></td></tr>';
}
function renderDocs(){const q=$('iaDocsRegisterSearch').value.toLowerCase(),list=docs.filter(d=>(docTypeFilter==='all'||(docTypeFilter==='revoked'?d.status==='revoked':d.document_type===docTypeFilter))&&[d.document_number,d.student_name,d.admission_number,d.program].join(' ').toLowerCase().includes(q));document.querySelectorAll('[data-doc-filter]').forEach(b=>{const active=b.dataset.docFilter===docTypeFilter;b.classList.toggle('ia-primary-btn',active);b.classList.toggle('ia-secondary-btn',!active);b.setAttribute('aria-pressed',String(active));});$('iaDocsRegisterRows').innerHTML=list.length?list.map(registerRow).join(''):'<tr><td colspan="6" class="ia-empty">No documents match.</td></tr>';setStats();}
async function loadAudit(){const body=$('iaDocsAuditRows');if(!body||!ctx?.db||!ctx.institutionId)return;const {data,error}=await ctx.db.from('institution_academic_document_audit').select('*').eq('institution_id',ctx.institutionId).order('created_at',{ascending:false}).limit(300);if(error){body.innerHTML='<tr><td colspan="5">'+esc(error.message)+'</td></tr>';return;}body.innerHTML=(data||[]).map(r=>'<tr><td>'+esc(r.created_at||'—')+'</td><td>'+esc(r.action||'—')+'</td><td>'+esc(r.student_name||'—')+'</td><td>'+esc(r.document_number||'—')+'</td><td>'+esc(r.actor_id||'—')+'</td></tr>').join('')||'<tr><td colspan="5">No audit records.</td></tr>';}
async function loadGraduationAudit(){const body=$('iaGradAuditRows');if(!body||!ctx?.db||!ctx.institutionId)return;const {data,error}=await ctx.db.from('institution_graduation_clearance_audit').select('*').eq('institution_id',ctx.institutionId).order('created_at',{ascending:false}).limit(300);if(error){body.innerHTML='<tr><td colspan="8">'+esc(error.message)+'</td></tr>';return;}const rows=data||[],ids=[...new Set(rows.map(r=>r.student_id).filter(Boolean))],names=new Map();if(ids.length){const q=await ctx.db.from('students').select('id,full_name').eq('institution_id',ctx.institutionId).in('id',ids);if(!q.error)(q.data||[]).forEach(r=>names.set(String(r.id),r.full_name));}body.innerHTML=rows.map(r=>'<tr><td>'+esc(r.created_at||'—')+'</td><td>'+esc(names.get(String(r.student_id))||'—')+'</td><td>'+esc(r.action||'—')+'</td><td>'+esc(r.field_name||'—')+'</td><td>'+esc(r.old_value||'—')+'</td><td>'+esc(r.new_value||'—')+'</td><td>'+esc(r.reason||'—')+'</td><td>'+esc(r.actor_id||'—')+'</td></tr>').join('')||'<tr><td colspan="8">No graduation decisions yet.</td></tr>';}
async function loadGraduationStaffOptions(){
 const select=$('iaGradAuthorityUser');if(!select)return;
 const api=window.CampusInstitutionAdmin||{};ctx={...ctx,...api};
 const institutionId=String(api.institutionId||ctx.institutionId||'').trim();
 if(!ctx.db||!institutionId){select.innerHTML='<option value="">Institution session unavailable</option>';return;}
 select.innerHTML='<option value="">Loading staff list…</option>';
 const {data,error}=await ctx.db.rpc('institution_admin_list_staff',{p_institution_id:institutionId});
 if(error){console.error('[Graduation] Staff directory lookup failed',error);select.innerHTML='<option value="">Unable to load staff: '+esc(error.message)+'</option>';return;}
 const rows=(Array.isArray(data)?data:[]).filter(p=>p.portal_user_id&&['active','approved'].includes(String(p.portal_status||p.status||'').toLowerCase()));
 rows.sort((a,b)=>String([a.first_name,a.other_names].filter(Boolean).join(' ')||a.email||'').localeCompare(String([b.first_name,b.other_names].filter(Boolean).join(' ')||b.email||'')));
 select.innerHTML='<option value="">Select an active staff member</option>'+rows.map(p=>{
  const name=[p.title,p.first_name,p.other_names].filter(Boolean).join(' ')||p.email||'Staff member';
  const role=p.designation||p.portal_role||p.portal_role_id||'Staff';
  return '<option value="'+esc(p.portal_user_id)+'">'+esc(name)+' · '+esc(role)+(p.email?' · '+esc(p.email):'')+'</option>';
 }).join('');
 if(!rows.length)select.innerHTML='<option value="">No active staff accounts found</option>';
}
async function assignGraduationAuthority(){
 const status=$('iaGradAuthorityStatus'),userId=$('iaGradAuthorityUser')?.value,key=$('iaGradAuthorityKey')?.value,active=$('iaGradAuthorityActive')?.value==='true';
 if(!userId){if(status)status.textContent='Select a staff member from the list.';return;}
 if(!ctx?.db){if(status)status.textContent='Database connection unavailable.';return;}
 const button=$('iaGradAssignAuthority');if(button){button.disabled=true;button.textContent='Saving assignment…';}
 if(status)status.textContent='Saving authority assignment…';
 try{
  const {error}=await ctx.db.rpc('institution_manage_graduation_authority',{p_user_id:userId,p_authority_key:key,p_active:active});
  if(error)throw error;
  if(status)status.textContent=active?'Staff authority assigned successfully.':'Staff authority deactivated.';
  await loadGraduationStaffOptions();await loadGraduationAudit();
 }catch(error){console.error('[Graduation] Authority assignment failed',error);if(status)status.textContent='Assignment failed: '+(error.message||'Unknown error');}
 finally{if(button){button.disabled=false;button.textContent='Save authority assignment';}}
}
// Opening a section fires both the menu click and the view observer. Share the
// load already running instead of fetching everything twice.
let openingLoad=null;
function loadOnOpen(){return openingLoad||(openingLoad=Promise.resolve(load()).finally(()=>{openingLoad=null;}));}
async function load(){
 await window.CampusGrading.load();
 const api=window.CampusInstitutionAdmin||{};
 try{if(api.db&&api.institutionId){documentDesign=await window.CampusDocument.loadDesign(api.db,api.institutionId);if(!styleChosen)blackWhite=!!documentDesign.blackWhite;}}catch(err){console.warn('[Institution documents] Design not loaded:',err.message);}
 ctx={...ctx,...api};
 ctx.institutionId=String(api.institutionId||ctx.institutionId||api.institution_id||api.institution?.id||window.CURRENT_INSTITUTION_ID||document.documentElement.dataset.institutionId||'').trim();
 if(!ctx?.db||!ctx.institutionId){say('Database connection is ready, but the institution could not be identified. Refresh your institution session.',true);return;}
 say('Loading institution academic records…');
 const setStat=(id,value)=>{const el=$(id);if(el)el.textContent=String(value);};
 try{
  const queries=[
   ['students',ctx.db.from('students').select('id,user_id,admission_number,full_name,course,status,intake_year,intake_month,block,current_block,current_term,institution_id').eq('institution_id',ctx.institutionId).in('status',['active','approved']).order('full_name').limit(10000)],
   ['marks',ctx.db.from('student_marks').select('*').eq('institution_id',ctx.institutionId).eq('published',true).eq('approval_status','approved').limit(10000)],
   ['documents',ctx.db.from('institution_academic_documents').select('*').eq('institution_id',ctx.institutionId).order('issued_at',{ascending:false}).limit(5000)],
   ['registrations',ctx.db.from('student_unit_registrations').select('*').eq('institution_id',ctx.institutionId).limit(20000)],
   ['catalogue',ctx.db.from('units_catalog').select('*').eq('institution_id',ctx.institutionId).limit(10000)],
   ['settings',ctx.db.from('institution_academic_document_settings').select('*').eq('institution_id',ctx.institutionId).maybeSingle()],
   ['retakes',ctx.db.from('student_retakes').select('admission_number,subject_name,block,attempt_number,total_score,grade,status,created_at').eq('institution_id',ctx.institutionId).limit(10000)],
   ['clearances',ctx.db.from('institution_graduation_clearances').select('*').eq('institution_id',ctx.institutionId)],
   ['programs',ctx.db.from('programs').select('program_code,program_name,duration_months').eq('institution_id',ctx.institutionId).eq('status','active').limit(500)]
  ];
  const results=await Promise.all(queries.map(async([name,promise])=>({name,result:await promise})));
  const failed=results.filter(x=>x.result.error);
  const coreFailure=failed.find(x=>['students','marks','retakes','clearances'].includes(x.name));
  if(coreFailure)throw new Error(coreFailure.name+' query failed: '+coreFailure.result.error.message);
  const byName=Object.fromEntries(results.map(x=>[x.name,x.result]));
  programDurations=byName.programs?.data||[];marks=byName.marks.data||[];retakes=byName.retakes.data||[];docs=byName.documents.data||[];registrations=byName.registrations.data||[];catalog=byName.catalogue.data||[];clearances=byName.clearances.data||[];
  if(byName.settings.data)settings={...settings,...byName.settings.data};
  programStructures.clear();
  const resolver=window.CampusAcademicStructure;
  if(resolver?.resolve){
   const codes=[...new Set((byName.students.data||[]).map(s=>String(s.course||s.program||'').trim()).filter(Boolean))];
   await Promise.all(codes.map(async code=>{try{programStructures.set(code.toLowerCase(),await resolver.resolve(ctx.db,ctx.institutionId,code));}catch(err){console.warn('[Institution documents] Academic structure lookup failed for '+code,err);}}));
  }
  students=(byName.students.data||[]).map(analyze);
  if($('iaDocsNursingPass'))$('iaDocsNursingPass').value=settings.nursing_pass_mark;
  if($('iaDocsTvetPass'))$('iaDocsTvetPass').value=settings.tvet_pass_mark;
  if($('iaDocsGraduationDate'))$('iaDocsGraduationDate').value=settings.graduation_date||'';
  if($('iaDocsCertificateFee'))$('iaDocsCertificateFee').value=settings.certificate_fee||0;
  opts('iaDocsProgram',[...new Set(students.map(s=>s.course||s.program))],'All programmes');opts('iaDocsIntake',[...new Set(students.map(s=>s.intake_year))],'All intakes');
  fillPeriodFilter();opts('iaDocsAcademicYear',[...new Set(marks.map(markAcademicYear).filter(Boolean))],'All academic years');fillExamOptions();filters();renderDocs();renderGraduationForecast();renderClearances();
  const staffOptions=loadGraduationStaffOptions();await syncAcademicCompletion();renderGraduationForecast();requestAnimationFrame(()=>{Object.values(window.__iaGradCharts||{}).forEach(chart=>{try{chart.resize();}catch(_){}});});await Promise.all([staffOptions,loadAudit(),loadGraduationAudit()]);
  const optionalErrors=failed.filter(x=>!['students','marks','clearances'].includes(x.name));
  say('Loaded '+students.length+' students · '+marks.length+' approved and released marks · '+registrations.length+' unit registrations.'+(optionalErrors.length?' Supporting data unavailable: '+optionalErrors.map(x=>x.name).join(', ')+'.':''),optionalErrors.length>0);
 }catch(e){
  console.error('[Institution documents] Database load failed',{institutionId:ctx.institutionId,error:e});
  ['iaGradEligible','iaGradPendingDepartments','iaGradAwaitingRegistrar','iaGradAwaitingFinal','iaGradApproved','iaGradCertificates','iaGradDueNow','iaGradNextSix','iaGradNextTwelve','iaGradMissingDates'].forEach(id=>setStat(id,'!'));
  say('Graduation data could not load: '+(e.message||'Unknown database error')+'. Check institution database access and refresh.',true);
  if($('iaDocsStudentRows'))$('iaDocsStudentRows').innerHTML='<tr><td colspan="10">'+esc(e.message||'Database load failed')+'</td></tr>';
  if($('iaGraduationClearanceRows'))$('iaGraduationClearanceRows').innerHTML='<tr><td colspan="6">'+esc(e.message||'Database load failed')+'</td></tr>';
 }
}
// Persist institution-scoped academic document and graduation settings.
async function saveSettings(){
 const button=$('iaDocsSaveSettings'),status=$('iaDocsSettingsStatus');
 const setStatus=(message,bad=false)=>{if(status){status.textContent=message;status.style.color=bad?'#b42318':'#047857';}};
 if(!ctx?.db||!ctx.institutionId){setStatus('Institution database is not ready. Refresh and try again.',true);return;}
 const nursing=window.CampusGrading.passMark(false),tvet=window.CampusGrading.passMark(true);
 const fee=Number($('iaDocsCertificateFee')?.value);
 const graduationDate=$('iaDocsGraduationDate')?.value||null;
 if(!Number.isFinite(nursing)||nursing<0||nursing>100||!Number.isFinite(tvet)||tvet<0||tvet>100){
  setStatus('Pass marks must be numbers between 0 and 100.',true);return;
 }
 if(!Number.isFinite(fee)||fee<0){setStatus('Certificate fee must be zero or a positive amount.',true);return;}
 const original=button?.textContent;
 if(button){button.disabled=true;button.textContent='Saving…';button.setAttribute('aria-busy','true');}
 setStatus('Saving institution settings…');
 try{
  const payload={institution_id:ctx.institutionId,nursing_pass_mark:nursing,tvet_pass_mark:tvet,graduation_date:graduationDate,certificate_fee:fee};
  const {data,error}=await ctx.db.from('institution_academic_document_settings')
   .upsert(payload,{onConflict:'institution_id'}).select().single();
  if(error)throw error;
  settings={...settings,...(data||payload)};
  setStatus('Graduation settings saved successfully.');
 }catch(error){
  console.error('[Institution documents] Saving graduation settings failed',error);
  setStatus('Could not save settings: '+(error.message||'Database error'),true);
 }finally{
  if(button){button.disabled=false;button.removeAttribute('aria-busy');button.textContent=original||'Save graduation settings';}
 }
}

// Bulk document actions used by the generator toolbar. Keep the same issue()
// validation, institution-scoped numbering, audit trail and preview pipeline as
// single-student issuance; never bypass eligibility or final clearance checks.
async function bulkIssueDocuments(type){
 const selectedIds=[...document.querySelectorAll('.ia-doc-check:checked')].map(el=>String(el.value||''));
 if(!selectedIds.length){alert('Select at least one student first.');return;}
 const selectedStudents=selectedIds.map(id=>students.find(s=>String(s.id)===id)).filter(Boolean);
 if(!selectedStudents.length){alert('The selected student records are no longer available. Refresh the list and try again.');return;}
 const scoped=['semester_report','examination_statement'].includes(type),scope=scoped?[$('iaDocsBlock').value,$('iaDocsExam')?.value||'all',$('iaDocsAcademicYear')?.value||'all']:['all','all','all'];
 if(type==='semester_report'&&scope[0]==='all'){alert('Choose a semester, block or term in the filters first, then generate the semester reports.');return;}
 const label=DOC_LABELS[type].toLowerCase()+'s';
 if(!confirm('Generate '+label+' for '+selectedStudents.length+' selected student(s)? Students whose marks have not changed keep their existing number. If marks have changed, a new number is issued and the old one is revoked.'))return;
 const button=$(type==='certificate'?'iaDocsBulkCertificate':'iaDocsBulkTranscript');
 const original=button?.textContent;
 if(button){button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Generating…';}
 let issued=0,kept=0,failed=0,firstIssued=null;const known=new Set(docs.map(d=>d.id));
 try{
  for(const student of selectedStudents){
   try{
    const documentRecord=await issue(student,type,false,...scope);
    if(documentRecord){if(known.has(documentRecord.id))kept++;else issued++;if(!firstIssued)firstIssued=documentRecord;}else failed++;
   }catch(error){failed++;console.error('[Institution documents] Bulk '+type+' failed for student',student.id,error);}
  }
  if(firstIssued)await preview(firstIssued);
  alert('Bulk generation finished. New: '+issued+'. Already up to date: '+kept+'. Not issued: '+failed+'. Review the document register for the results.');
 }finally{
  if(button){button.disabled=false;button.removeAttribute('aria-busy');button.textContent=original|| (type==='certificate'?'Generate selected certificates':'Generate selected transcripts');}
 }
}
async function bulkTranscript(){return bulkIssueDocuments($('iaDocsTranscriptType')?.value||'transcript');}
async function bulkCert(){return bulkIssueDocuments('certificate');}


/* QR credential scanner — use the browser's native BarcodeDetector API.
   Camera access requires HTTPS and user permission. */
function scannedDocumentNumber(rawValue){
 const raw=String(rawValue||'').trim();
 if(!raw)return '';
 try{
  const url=new URL(raw,location.origin);
  const number=url.searchParams.get('number')||url.searchParams.get('document_number');
  if(number)return number.trim();
 }catch(_){}
 return raw;
}
function applyScannedCredential(rawValue){
 const number=scannedDocumentNumber(rawValue);
 if(!number)return;
 const input=$('iaDocsVerifyInput'),result=$('iaDocsVerifyResult');
 if(input){input.value=number;input.dispatchEvent(new Event('input',{bubbles:true}));}
 if(result)result.textContent='QR code detected. Document number '+number+' is ready for verification.';
 stopScanner();
}
async function startScanner(){
 const video=$('iaDocsQrVideo'),result=$('iaDocsVerifyResult');
 if(!video)return;
 if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
  if(result)result.textContent='Camera scanning requires a secure HTTPS connection and browser camera access.';
  return;
 }
 if(!('BarcodeDetector' in window)){
  if(result)result.textContent='QR scanning is not supported by this browser. Use “Upload QR image” or enter the document number manually.';
  return;
 }
 try{
  stopScanner();
  const supported=await BarcodeDetector.getSupportedFormats();
  if(!supported.includes('qr_code'))throw new Error('This browser does not support QR-code detection.');
  const detector=new BarcodeDetector({formats:['qr_code']});
  scannerStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
  video.srcObject=scannerStream;video.hidden=false;
  await video.play();
  if(result)result.textContent='Camera active. Hold the QR code steady inside the camera view.';
  const scanFrame=async()=>{
   if(!scannerStream||!video.srcObject)return;
   try{
    if(video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA){
     const codes=await detector.detect(video);
     if(codes.length&&codes[0].rawValue){applyScannedCredential(codes[0].rawValue);return;}
    }
   }catch(error){console.warn('[Institution documents] QR camera detection:',error);}
   scannerFrame=requestAnimationFrame(scanFrame);
  };
  scannerFrame=requestAnimationFrame(scanFrame);
 }catch(error){
  stopScanner();
  if(result)result.textContent='Could not start QR scanner: '+(error.message||'Camera permission was denied.');
  console.error('[Institution documents] QR scanner start failed',error);
 }
}
function stopScanner(){
 if(scannerFrame){cancelAnimationFrame(scannerFrame);scannerFrame=null;}
 if(scannerStream){scannerStream.getTracks().forEach(track=>track.stop());scannerStream=null;}
 const video=$('iaDocsQrVideo');
 if(video){video.pause();video.srcObject=null;video.hidden=true;}
}
async function scanImage(file){
 const result=$('iaDocsVerifyResult');
 if(!file)return;
 if(!('BarcodeDetector' in window)||!window.createImageBitmap){
  if(result)result.textContent='QR image scanning is not supported by this browser. Enter the document number manually.';
  return;
 }
 let bitmap;
 try{
  const supported=await BarcodeDetector.getSupportedFormats();
  if(!supported.includes('qr_code'))throw new Error('QR-code detection is unavailable in this browser.');
  bitmap=await createImageBitmap(file);
  const detector=new BarcodeDetector({formats:['qr_code']});
  const codes=await detector.detect(bitmap);
  if(!codes.length||!codes[0].rawValue)throw new Error('No QR code was found in that image. Try a clearer image.');
  applyScannedCredential(codes[0].rawValue);
 }catch(error){
  if(result)result.textContent=error.message||'Unable to read the QR image.';
  console.error('[Institution documents] QR image scan failed',error);
 }finally{
  if(bitmap)bitmap.close();
  const input=$('iaDocsQrImage');if(input)input.value='';
 }
}


function bind(){if(window.__iaDocsBound)return;window.__iaDocsBound=true;const setDocSection=key=>{document.querySelectorAll('[data-doc-section]').forEach(p=>p.hidden=p.dataset.docSection!==key);document.querySelectorAll('[data-doc-section-tab]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.docSectionTab===key));});};document.querySelectorAll('[data-doc-section-tab]').forEach(b=>b.addEventListener('click',()=>setDocSection(b.dataset.docSectionTab)));setDocSection('generator');$('iaAcademicDocsRefresh').onclick=load;$('iaGraduationRefresh')?.addEventListener('click',async()=>{
 const button=$('iaGraduationRefresh');if(!button||button.dataset.refreshing==='true')return;
 const original=button.innerHTML;button.dataset.refreshing='true';button.disabled=true;button.setAttribute('aria-busy','true');
 button.innerHTML='<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Refreshing…';
 button.style.opacity='.75';button.style.cursor='wait';
 say('Refreshing graduation records from the database…');
 try{await load();}
 finally{button.innerHTML=original;button.disabled=false;button.removeAttribute('aria-busy');button.dataset.refreshing='false';button.style.opacity='';button.style.cursor='';}
});$('iaGradAssignAuthority')?.addEventListener('click',assignGraduationAuthority);$('iaGradAuditRefresh')?.addEventListener('click',loadGraduationAudit);$('iaGradForecastSearch')?.addEventListener('input',()=>{graduationRegisterPage=1;renderGraduationForecast();});$('iaGradForecastIntake')?.addEventListener('change',()=>{graduationRegisterPage=1;renderGraduationForecast();});$('iaGradForecastPrev')?.addEventListener('click',()=>{if(graduationRegisterPage>1){graduationRegisterPage--;renderGraduationForecast();}});$('iaGradForecastNext')?.addEventListener('click',()=>{graduationRegisterPage++;renderGraduationForecast();});['iaDocsProgram','iaDocsIntake','iaDocsBlock','iaDocsExam','iaDocsAcademicYear','iaDocsReadiness','iaDocsSearch'].forEach(id=>$(id)?.addEventListener('input',filters));$('iaDocsProgram')?.addEventListener('change',()=>{fillPeriodFilter();filters();});$('iaDocsPrev').onclick=()=>{if(page>1){page--;renderStudents();}};$('iaDocsNext').onclick=()=>{if(page*20<filtered.length){page++;renderStudents();}};$('iaDocsStudentRows').onclick=e=>{const b=e.target.closest('button[data-act]'),s=b&&students.find(x=>String(x.id)===b.dataset.student);if(s)runStudentAction(s,b.dataset.act);};$('iaDocsStudentRows').onchange=e=>{if(e.target.matches('.ia-doc-check'))return updateSelectedCount();if(!e.target.matches('.docs-more')||!e.target.value)return;const act=e.target.value,s=students.find(x=>String(x.id)===e.target.dataset.student);e.target.value='';if(s)runStudentAction(s,act);};$('iaDocsRegisterRows').onclick=e=>{const b=e.target.closest('[data-act]'),d=docs.find(x=>x.id===b?.dataset.id);if(!d)return;if(b.dataset.act==='view')preview(d);if(b.dataset.act==='revoke')revoke(d);if(b.dataset.act==='qr')downloadQR(d);if(b.dataset.act==='pdf')downloadPdf(b,d,()=>documentHtmlWithQr(d),()=>{if(d.id)audit('Document downloaded (PDF)',null,d);});};$('iaDocsRegisterSearch').oninput=renderDocs;$('iaGraduationClearanceRows')?.addEventListener('click',async e=>{const b=e.target.closest('[data-clearance-act]');if(!b)return;try{if(b.dataset.clearanceAct==='toggle')await updateClearance(b.dataset.student,b.dataset.field,b.dataset.value);if(b.dataset.clearanceAct==='recommend')await recommendGraduation(b.dataset.student);if(b.dataset.clearanceAct==='finalise')await finaliseGraduation(b.dataset.student);}catch(err){alert(err.message);}});document.querySelectorAll('[data-doc-filter]').forEach(b=>b.addEventListener('click',()=>{docTypeFilter=b.dataset.docFilter;renderDocs();}));$('iaDocsVerifyBtn').onclick=()=>verify();$('iaDocsPreviewClose').onclick=()=>$('iaDocsPreviewDialog').close();$('iaDocsPreviewPrint').onclick=printPreview;$('iaDocsPreviewDownload').onclick=e=>downloadPdf(e.currentTarget,previewDoc,()=>previewHtml,()=>{if(previewDoc?.id)audit('Document downloaded (PDF)',null,previewDoc);});$('iaDocsBulkTranscript').onclick=bulkTranscript;$('iaDocsBulkCertificate').onclick=bulkCert;$('iaDocsSaveSettings').onclick=saveSettings;$('iaDocsExportStudents').onclick=()=>csv('institution-students.csv',[['Admission','Name','Programme','Intake','Published units','Average','Grade','GPA','Eligibility'],...filtered.map(s=>[s.admission_number,s.full_name,s.course,s.intake_year,s.units.length,s.average,s.grade,s.gpa,s.eligibilityReason])]);$('iaDocsExportDocuments').onclick=()=>csv('academic-documents.csv',[['Document','Student','Admission','Programme','Type','Status','Issued'],...docs.map(d=>[d.document_number,d.student_name,d.admission_number,d.program,d.document_type,d.status,d.issued_at])]);$('iaDocsSelectAll').onchange=e=>{document.querySelectorAll('.ia-doc-check:not(:disabled)').forEach(x=>x.checked=e.target.checked);updateSelectedCount();};$('iaDocsQrStart').onclick=startScanner;$('iaDocsQrStop').onclick=stopScanner;$('iaDocsQrImage').onchange=e=>scanImage(e.target.files?.[0]);}
window.addEventListener('campus:institution-context-ready',e=>{ctx={...(window.CampusInstitutionAdmin||{}),...e.detail};ctx.institutionId=ctx.institutionId||window.CURRENT_INSTITUTION_ID||document.documentElement.dataset.institutionId;bind();if($('view-transcripts-certificates')?.classList.contains('active')||$('view-graduation-management')?.classList.contains('active'))loadOnOpen();});
document.addEventListener('DOMContentLoaded',()=>{bind();if(window.CampusInstitutionAdmin){ctx=window.CampusInstitutionAdmin;ctx.institutionId=ctx.institutionId||window.CURRENT_INSTITUTION_ID||document.documentElement.dataset.institutionId;if($('view-transcripts-certificates')?.classList.contains('active'))loadOnOpen();}});
document.addEventListener('click',e=>{if(e.target.closest('#iaNav [data-view="transcripts-certificates"],#iaNav [data-view="graduation-management"]'))setTimeout(loadOnOpen,100);});
['view-transcripts-certificates','view-graduation-management'].forEach(id=>{const view=$(id);if(view&&window.MutationObserver)new MutationObserver(()=>{if(view.classList.contains('active'))loadOnOpen();}).observe(view,{attributes:true,attributeFilter:['class']});});
})();