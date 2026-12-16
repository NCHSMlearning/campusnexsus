(function(){
'use strict';
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let ctx=null,students=[],marks=[],registrations=[],catalog=[],docs=[],filtered=[],page=1,previewHtml='',scannerStream=null,settings={nursing_pass_mark:60,tvet_pass_mark:50,certificate_template:'standard'};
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

function getGradingConfig(programCode) {
    if (isNursingProgram(programCode)) {
        return GRADE_CONFIG.nursing;
    }
    if (isTVETProgram(programCode)) {
        return GRADE_CONFIG.tvet;
    }
    return GRADE_CONFIG.nursing;
}

function calculateOfficialGrade(score, programCode) {
    const config = getGradingConfig(programCode);
    const grades = config.grades;
    
    if (score === null || score === undefined || score === 0) {
        const defaultGrade = isNursingProgram(programCode) ? 'D' : 'E';
        return {
            grade: defaultGrade,
            points: 0.0,
            label: config === GRADE_CONFIG.tvet ? 'NOT YET COMPETENT' : 'FAIL',
            color: '#991b1b',
            bgColor: '#fee2e2'
        };
    }
    
    for (const [grade, gConfig] of Object.entries(grades)) {
        if (score >= gConfig.min && score <= gConfig.max) {
            return {
                grade: grade,
                points: gConfig.points,
                label: gConfig.label,
                color: gConfig.color,
                bgColor: gConfig.bgColor
            };
        }
    }
    
    const defaultGrade = isNursingProgram(programCode) ? 'D' : 'E';
    return {
        grade: defaultGrade,
        points: 0.0,
        label: config === GRADE_CONFIG.tvet ? 'NOT YET COMPETENT' : 'FAIL',
        color: '#991b1b',
        bgColor: '#fee2e2'
    };
}

function getStatusLabel(score, programCode) {
    const config = getGradingConfig(programCode);
    const passMark = config.passMark;
    
    if (score === null || score === undefined || score === '') return 'PENDING';
    if (Number(score) === 0) return config === GRADE_CONFIG.tvet ? 'NOT YET COMPETENT' : 'FAIL';
    if (score >= passMark) return config === GRADE_CONFIG.tvet ? 'COMPETENT' : 'PASS';
    return config === GRADE_CONFIG.tvet ? 'NOT YET COMPETENT' : 'FAIL';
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
  const gradePointMap = { A:4, DISTINCTION:4, EXCELLENT:4, B:3, CREDIT:3, GOOD:3, C:2, PASS:2, SATISFACTORY:2, D:0, F:0, FAIL:0, E:0, 'NOT YET COMPETENT':0 };
  let gradePoints = Object.prototype.hasOwnProperty.call(gradePointMap, gradeLabel) ? gradePointMap[gradeLabel] : storedPoints;
  if (gradePoints === null && score !== null) gradePoints = Number(calculateOfficialGrade(score, programCode).points || 0);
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
function getEffectiveUnitMarks(marks) {
 const chosen = new Map(); const time = m => { const n = Date.parse(m.updated_at || m.created_at || m.marked_at || m.published_at || ''); return Number.isFinite(n) ? n : 0; }; const rank = m => (Number(m.retake_count) > 0 || m.retake_score !== null && m.retake_score !== undefined || Boolean(m.retake_status)) ? 1 : 0;
 (Array.isArray(marks) ? marks : []).forEach(m => { if (!m) return; const block = normalizeKRCHNBlock(m.block || 'General').toLowerCase(); const unit = String(m.subject_name || m.unit_name || m.unit_code || m.course_code || m.id || m.mark_id || 'unknown-unit').trim().toLowerCase().replace(/\\s+/g, ' '); const key = block + '::' + unit; const old = chosen.get(key); if (!old || rank(m) > rank(old) || (rank(m) === rank(old) && time(m) >= time(old))) chosen.set(key, m); }); return Array.from(chosen.values());
}


function grade(n,p){return calculateOfficialGrade(Number(n),p).grade;}
function getScore(m){return getEffectiveMarkScore(m);}
function studentMarks(s){const id=String(s.id||''),adm=String(s.admission_number||'').trim().toLowerCase();return getEffectiveUnitMarks(marks.filter(m=>(id&&String(m.student_id||'')===id)||(adm&&String(m.admission_number||'').trim().toLowerCase()===adm)));}
function analyze(s){
 const units=studentMarks(s).map(m=>{const c=catalog.find(u=>(m.unit_code&&u.unit_code===m.unit_code)||(m.subject_name&&u.unit_name===m.subject_name));return {...m,unit_code:m.unit_code||c?.unit_code||'',credits:m.credits||c?.credits||GRADE_CONFIG.creditHours};}),program=s.course||s.program||'',scores=units.map(m=>getScore(m)),valid=scores.filter(Number.isFinite);
 const average=valid.length===units.length&&units.length?valid.reduce((a,b)=>a+b,0)/valid.length:0,gpa=calculateGPA(units,program);
 const regs=registrations.filter(r=>String(r.student_id||'')===String(s.id)||String(r.admission_number||'').toLowerCase()===String(s.admission_number||'').toLowerCase());
 const expected=catalog.filter(u=>String(u.program||'').toLowerCase()===String(program).toLowerCase()&&(!u.status||/active|approved/i.test(u.status)));
 const passed=new Set(units.filter(m=>getScore(m)>=getGradingConfig(program).passMark).map(m=>String(m.unit_code||m.subject_name||m.unit_name||'').toLowerCase()));
 const regExpected=regs.length?regs:expected;
 const requiredRows=regs.filter(r=>/approved|active|completed/i.test(String(r.status||''))||/completed|passed|competent/i.test(String(r.completion_status||'')));const requiredUnits=requiredRows.length?requiredRows:regs.length?regs:expected;const incomplete=requiredUnits.filter(u=>{const key=String(u.unit_code||u.unit_name||u.subject_name||'').toLowerCase();return !passed.has(key)&&!units.some(m=>String(m.unit_code||m.subject_name||m.unit_name||'').toLowerCase()===key&&getScore(m)>=getGradingConfig(program).passMark);});
 const finalBlock=/final|block\s*6|fqe|year\s*2\s*term\s*3|year\s*1\s*term\s*3/i.test(String(s.block||s.current_block||s.current_term||''));
 const hasCompletionEvidence=requiredUnits.length>0;
 const completionOk=hasCompletionEvidence&&incomplete.length===0;
 const reason=!units.length?'No approved, published marks':valid.length!==units.length?'One or more published unit scores are missing':average<(/krchn|nursing/i.test(program)?Number(settings.nursing_pass_mark||60):Number(settings.tvet_pass_mark||50))?'Below programme pass mark':!hasCompletionEvidence?'Curriculum/unit registration data unavailable; cannot certify completion':!completionOk?'Outstanding or unpassed curriculum units: '+incomplete.length:!finalBlock?'Final block/term not recorded':'All available curriculum checks passed';
 return {...s,units,average:Math.round(average*100)/100,grade:grade(average,program),gpa,finalBlock,registrationCount:regs.length,expectedCount:regExpected.length,incompleteCount:incomplete.length,eligibilityReason:reason,eligible:units.length>0&&valid.length===units.length&&average>=(/krchn|nursing/i.test(program)?Number(settings.nursing_pass_mark||60):Number(settings.tvet_pass_mark||50))&&completionOk&&finalBlock};
}
function setStats(){if($('iaDocsTotalStudents'))$('iaDocsTotalStudents').textContent=students.length;$('iaDocsEligible').textContent=students.filter(s=>s.eligible).length;$('iaDocsTranscripts').textContent=docs.filter(d=>['transcript','provisional_transcript'].includes(d.document_type)&&d.status==='issued').length;$('iaDocsCertificates').textContent=docs.filter(d=>d.document_type==='certificate'&&d.status==='issued').length;$('iaDocsRevoked').textContent=docs.filter(d=>d.status==='revoked').length;}
function opts(id,vals,label){const e=$(id),old=e.value;e.innerHTML='<option value="all">'+label+'</option>'+vals.filter(Boolean).sort().map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');if(vals.includes(old))e.value=old;}
function filters(){const p=$('iaDocsProgram').value,y=$('iaDocsIntake').value,b=$('iaDocsBlock').value,q=$('iaDocsSearch').value.toLowerCase();filtered=students.filter(s=>(p==='all'||(s.course||s.program)===p)&&(y==='all'||String(s.intake_year)===y)&&(!q||[s.full_name,s.admission_number,s.course].join(' ').toLowerCase().includes(q))&&(b==='all'||s.units.some(m=>m.block===b)));page=1;renderStudents();}
function renderStudents(){const rows=filtered.slice((page-1)*20,page*20);$('iaDocsStudentRows').innerHTML=rows.length?rows.map(s=>'<tr><td><input type="checkbox" class="ia-doc-check" value="'+esc(s.id)+'"></td><td><b>'+esc(s.full_name)+'</b><small style="display:block;color:#64748b">'+esc(s.eligibilityReason)+'</small></td><td>'+esc(s.admission_number)+'</td><td>'+esc(s.course||s.program)+'</td><td>'+esc(s.intake_year)+'</td><td>'+s.units.length+'</td><td>'+s.average.toFixed(2)+'%</td><td>'+s.grade+' · GPA '+s.gpa.toFixed(2)+'</td><td><span title="'+esc(s.eligibilityReason)+'">'+(s.eligible?'Eligible':'Not eligible')+'</span></td><td><button class="ia-secondary-btn" data-act="transcript" data-student="'+esc(s.id)+'">Academic transcript</button> <button class="ia-secondary-btn" data-act="provisional_transcript" data-student="'+esc(s.id)+'">Provisional</button> '+(s.eligible?'<button class="ia-primary-btn" data-act="certificate" data-student="'+esc(s.id)+'">Certificate</button>':'')+'</td></tr>').join(''):'<tr><td colspan="10" class="ia-empty">No students match these filters.</td></tr>';$('iaDocsPageLabel').textContent=filtered.length?'Showing '+((page-1)*20+1)+'–'+Math.min(page*20,filtered.length)+' of '+filtered.length:'0 students';$('iaDocsPrev').disabled=page===1;$('iaDocsNext').disabled=page*20>=filtered.length;setStats();}
function docHtml(d){const s=d.snapshot||{},u=s.units||[],isCert=d.document_type==='certificate',title=isCert?'CERTIFICATE OF COMPLETION':d.document_type==='provisional_transcript'?'PROVISIONAL ACADEMIC TRANSCRIPT':'ACADEMIC TRANSCRIPT';return '<main style="font:15px Arial;color:#172033;max-width:950px;margin:auto;padding:36px;border:7px double #173b63;background:white"><header style="text-align:center"><h2>'+esc(ctx.institution?.name||ctx.institution?.institution_name||'Institution')+'</h2><h1>'+title+'</h1></header><h2 style="text-align:center">'+esc(s.student_name)+'</h2><p style="text-align:center">Admission: '+esc(s.admission_number)+' · Programme: '+esc(s.program)+' · Intake: '+esc(s.intake_year||'—')+'</p>'+(isCert?'<h2 style="text-align:center;margin:70px 0">HAS SUCCESSFULLY COMPLETED THE REQUIRED ACADEMIC PROGRAMME<br>'+esc(s.program)+'</h2>':'<table style="width:100%;border-collapse:collapse"><thead><tr><th>Unit code</th><th>Unit</th><th>Block / term</th><th>Score</th><th>Grade</th><th>Points</th></tr></thead><tbody>'+u.map(m=>'<tr><td>'+esc(m.unit_code||'—')+'</td><td>'+esc(m.subject_name||m.unit_name)+'</td><td>'+esc(m.block||'—')+'</td><td>'+m.score+'</td><td>'+esc(m.grade)+'</td><td>'+m.points+'</td></tr>').join('')+'</tbody></table><h3 style="text-align:right">Average '+s.average+'% · GPA '+s.gpa+' · '+s.grade+'</h3>')+'<p style="text-align:center">Document No: '+esc(d.document_number)+' · Issued: '+new Date(d.issued_at).toLocaleDateString('en-KE')+'</p><div style="display:flex;justify-content:space-between;margin-top:70px"><span>Registrar: __________________</span><span>Principal: __________________</span></div><div id="docQr" style="text-align:center;margin-top:18px"></div></main>';}
async function audit(action,student,d,details={}){const {error}=await ctx.db.from('institution_academic_document_audit').insert({institution_id:ctx.institutionId,document_id:d?.id||null,actor_id:ctx.user?.id||null,action,student_name:student?.full_name||d?.student_name||null,admission_number:student?.admission_number||d?.admission_number||null,document_number:d?.document_number||null,details});if(error)console.warn('Audit failed',error);}
async function issue(s,type){try{if(type==='certificate'&&!s.eligible)throw Error('Certificate blocked: '+s.eligibilityReason);if(!s.units.length)throw Error('No approved and published marks are available.');const now=new Date().toISOString(),prefix=type==='certificate'?'CERT':type==='provisional_transcript'?'PROV':'TRN',no=prefix+'-'+new Date().getFullYear()+'-'+crypto.randomUUID().slice(0,13).toUpperCase();const units=s.units.map(m=>{const score=getScore(m),g=calculateOfficialGrade(score,s.course||s.program);return {unit_code:m.unit_code||'',subject_name:m.subject_name||m.unit_name||'',block:m.block||'',score,grade:g.grade,points:g.points,credits:Number(m.credits||m.credit_hours||GRADE_CONFIG.creditHours)};});const snapshot={student_name:s.full_name,admission_number:s.admission_number,program:s.course||s.program,intake_year:s.intake_year,average:s.average,grade:s.grade,gpa:s.gpa,units,eligibility_reason:s.eligibilityReason,generated_at:now};const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(snapshot))),hashText=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');const {data,error}=await ctx.db.from('institution_academic_documents').insert({institution_id:ctx.institutionId,student_user_id:s.user_id||null,student_uuid:s.id,admission_number:s.admission_number,student_name:s.full_name,program:snapshot.program,intake_year:s.intake_year,document_type:type,document_number:no,status:'issued',snapshot,snapshot_hash:hashText,issued_by:ctx.user?.id||null,issued_at:now}).select('*').single();if(error)throw error;docs.unshift(data);await audit(type+' issued',s,data,{gpa:s.gpa,average:s.average});renderDocs();preview(data);return data;}catch(e){alert(e.message);return null;}}
async function ensureLib(name,url,globalName){if(window[globalName])return true;if(window['__'+name])return window['__'+name];window['__'+name]=new Promise(resolve=>{const x=document.createElement('script');x.src=url;x.onload=()=>resolve(!!window[globalName]);x.onerror=()=>resolve(false);document.head.append(x);});return window['__'+name];}
async function qrUrl(d){if(!await ensureLib('qr','https://cdnjs.cloudflare.com/ajax/libs/qrcode/1.5.3/qrcode.min.js','QRCode'))return null;return QRCode.toDataURL(location.origin+'/platform/verify-credential?number='+encodeURIComponent(d.document_number),{width:180,margin:1});}
async function preview(d){previewHtml=docHtml(d);$('iaDocsPreviewTitle').textContent=d.document_number;$('iaDocsPreviewBody').innerHTML=previewHtml;const q=await qrUrl(d);if(q){const img=document.createElement('img');img.src=q;img.alt='Credential QR code';img.style='display:block;width:120px;margin:10px auto';$('iaDocsPreviewBody').querySelector('#docQr')?.append(img);} $('iaDocsPreviewDialog').showModal();}
function renderDocs(){const q=$('iaDocsRegisterSearch').value.toLowerCase(),list=docs.filter(d=>[d.document_number,d.student_name,d.admission_number,d.program].join(' ').toLowerCase().includes(q));$('iaDocsRegisterRows').innerHTML=list.length?list.map(d=>'<tr><td><b>'+esc(d.document_number)+'</b></td><td>'+esc(d.student_name)+'<br>'+esc(d.admission_number)+'</td><td>'+esc(d.program)+'</td><td>'+esc(d.document_type)+'</td><td>'+new Date(d.issued_at).toLocaleDateString('en-KE')+'</td><td>'+esc(d.status)+'</td><td><button class="ia-secondary-btn" data-act="view" data-id="'+d.id+'">Preview / print</button> <button class="ia-secondary-btn" data-act="qr" data-id="'+d.id+'">Download QR</button> '+(d.status==='issued'?'<button class="ia-secondary-btn" data-act="revoke" data-id="'+d.id+'">Revoke</button>':'')+'</td></tr>').join(''):'<tr><td colspan="7" class="ia-empty">No issued documents.</td></tr>';setStats();}
async function load(){if(!ctx?.db||!ctx.institutionId){say('Waiting for secure institution context…',true);return;}say('Loading institution academic records…');try{const [a,b,c,d,e,f]=await Promise.all([ctx.db.from('students').select('id,user_id,admission_number,full_name,course,status,intake_year,block,current_block,current_term,institution_id').eq('institution_id',ctx.institutionId).in('status',['active','approved']).order('full_name').limit(10000),ctx.db.from('student_marks').select('*').eq('institution_id',ctx.institutionId).eq('published',true).eq('approval_status','approved').limit(10000),ctx.db.from('institution_academic_documents').select('*').eq('institution_id',ctx.institutionId).order('issued_at',{ascending:false}).limit(5000),ctx.db.from('student_unit_registrations').select('*').eq('institution_id',ctx.institutionId).limit(20000),ctx.db.from('units_catalog').select('*').eq('institution_id',ctx.institutionId).limit(10000),ctx.db.from('institution_academic_document_settings').select('*').eq('institution_id',ctx.institutionId).maybeSingle()]);for(const x of [a,b,c,d,e])if(x.error)throw x.error;marks=b.data||[];registrations=d.data||[];catalog=e.data||[];docs=c.data||[];if(f.data)settings={...settings,...f.data};students=(a.data||[]).map(analyze);$('iaDocsNursingPass').value=settings.nursing_pass_mark;$('iaDocsTvetPass').value=settings.tvet_pass_mark;$('iaDocsGraduationDate').value=settings.graduation_date||'';$('iaDocsCertificateFee').value=settings.certificate_fee||0;opts('iaDocsProgram',[...new Set(students.map(s=>s.course||s.program))],'All programmes');opts('iaDocsIntake',[...new Set(students.map(s=>s.intake_year))],'All intakes');opts('iaDocsBlock',[...new Set(marks.map(m=>m.block))],'All blocks / terms');filters();renderDocs();await loadAudit();say('Loaded '+students.length+' students · '+marks.length+' approved published marks · '+registrations.length+' unit registrations.');}catch(e){say('Load failed: '+e.message,true);$('iaDocsStudentRows').innerHTML='<tr><td colspan="10">'+esc(e.message)+'</td></tr>';}}
async function loadAudit(){const r=await ctx.db.from('institution_academic_document_audit').select('created_at,action,student_name,document_number,actor_id').eq('institution_id',ctx.institutionId).order('created_at',{ascending:false}).limit(100);if(r.error)throw r.error;$('iaDocsAuditRows').innerHTML=(r.data||[]).length?r.data.map(x=>'<tr><td>'+new Date(x.created_at).toLocaleString('en-KE')+'</td><td>'+esc(x.action)+'</td><td>'+esc(x.student_name||'—')+'</td><td>'+esc(x.document_number||'—')+'</td><td>'+esc(x.actor_id||'—')+'</td></tr>').join(''):'<tr><td colspan="5">No audit activity yet.</td></tr>';}
async function revoke(d){const reason=prompt('Reason for revoking '+d.document_number);if(!reason?.trim())return;const {error}=await ctx.db.from('institution_academic_documents').update({status:'revoked',revoked_by:ctx.user?.id||null,revoked_at:new Date().toISOString(),revocation_reason:reason,updated_at:new Date().toISOString()}).eq('id',d.id).eq('institution_id',ctx.institutionId).eq('status','issued');if(error)return alert(error.message);await audit('Document revoked',null,d,{reason});await load();}
async function verify(value){const n=String(value||$('iaDocsVerifyInput').value).trim(),box=$('iaDocsVerifyResult');if(!n){box.textContent='Enter a document number or scan a QR code.';return;}const {data,error}=await ctx.db.from('institution_academic_documents').select('document_number,document_type,student_name,admission_number,program,status,issued_at,revocation_reason').eq('institution_id',ctx.institutionId).eq('document_number',n).maybeSingle();box.textContent=error?'Verification failed: '+error.message:data?(data.status==='issued'?'VERIFIED — VALID CREDENTIAL':'INVALID / REVOKED')+' · '+data.document_type+' · '+data.student_name+' · '+data.document_number+(data.revocation_reason?' · '+data.revocation_reason:''):'No matching credential in this institution.';if(data)await audit('Credential verification',null,{...data,document_number:data.document_number},{status:data.status});}
function csv(name,rows){const text=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n'),blob=new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function selected(){return [...document.querySelectorAll('.ia-doc-check:checked')].map(x=>students.find(s=>s.id===x.value)).filter(Boolean);}
async function bulkTranscript(){const list=selected();if(!list.length)return alert('Select students first.');const type=$('iaDocsTranscriptType').value;let done=0;for(const s of list){if(s.units.length){if(await issue(s,type))done++;}}alert(done+' of '+list.length+' transcripts issued.');}
async function bulkCert(){const list=selected(),eligible=list.filter(s=>s.eligible);if(!eligible.length)return alert('No selected students meet all graduation checks.');if(!confirm('Issue certificates for '+eligible.length+' eligible students?'))return;let done=0;for(const s of eligible)if(await issue(s,'certificate'))done++;alert(done+' certificates issued.');}
async function saveSettings(){const n=Number($('iaDocsNursingPass').value),t=Number($('iaDocsTvetPass').value),fee=Number($('iaDocsCertificateFee').value);if(![n,t,fee].every(Number.isFinite)||n<0||n>100||t<0||t>100||fee<0)return alert('Enter valid settings.');settings={...settings,nursing_pass_mark:n,tvet_pass_mark:t,certificate_fee:fee,graduation_date:$('iaDocsGraduationDate').value||null,updated_by:ctx.user?.id||null,updated_at:new Date().toISOString(),institution_id:ctx.institutionId};const {error}=await ctx.db.from('institution_academic_document_settings').upsert(settings,{onConflict:'institution_id'});if(error)return alert(error.message);await audit('Graduation settings updated',null,null,settings);$('iaDocsSettingsStatus').textContent='Saved';students=(students.map(s=>analyze(s)));filters();}
async function downloadQR(d){const data=await qrUrl(d);if(!data)return alert('QR generator failed to load.');const a=document.createElement('a');a.href=data;a.download=d.document_number+'_QR.png';a.click();await audit('QR downloaded',null,d);}
async function startScanner(){if(!navigator.mediaDevices?.getUserMedia)return alert('Camera scanning is unavailable on this device.');if(!await ensureLib('jsqr','https://cdnjs.cloudflare.com/ajax/libs/jsQR/1.4.0/jsQR.min.js','jsQR'))return alert('QR scanner library failed to load.');const video=$('iaDocsQrVideo'),canvas=$('iaDocsQrCanvas');try{scannerStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});video.srcObject=scannerStream;video.hidden=false;await video.play();const tick=()=>{if(!scannerStream)return; if(video.readyState>=2){canvas.width=video.videoWidth;canvas.height=video.videoHeight;const c=canvas.getContext('2d');c.drawImage(video,0,0);const code=jsQR(c.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);if(code?.data){stopScanner();let v=code.data;try{const u=new URL(v);v=u.searchParams.get('number')||v;}catch{}$('iaDocsVerifyInput').value=v;verify(v);return;}}requestAnimationFrame(tick);};tick();}catch(e){alert('Could not start camera: '+e.message);}}
function stopScanner(){if(scannerStream){scannerStream.getTracks().forEach(t=>t.stop());scannerStream=null;}$('iaDocsQrVideo').hidden=true;}
async function scanImage(file){if(!file)return;if(!await ensureLib('jsqr','https://cdnjs.cloudflare.com/ajax/libs/jsQR/1.4.0/jsQR.min.js','jsQR'))return alert('QR scanner library failed to load.');const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{const c=$('iaDocsQrCanvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const x=c.getContext('2d');x.drawImage(img,0,0);const q=jsQR(x.getImageData(0,0,c.width,c.height).data,c.width,c.height);URL.revokeObjectURL(url);if(!q)return alert('No QR code found in image.');let v=q.data;try{v=new URL(v).searchParams.get('number')||v;}catch{}$('iaDocsVerifyInput').value=v;verify(v);};img.src=url;}
function bind(){if(window.__iaDocsBound)return;window.__iaDocsBound=true;$('iaAcademicDocsRefresh').onclick=load;['iaDocsProgram','iaDocsIntake','iaDocsBlock','iaDocsSearch'].forEach(id=>$(id).addEventListener('input',filters));$('iaDocsPrev').onclick=()=>{if(page>1){page--;renderStudents();}};$('iaDocsNext').onclick=()=>{if(page*20<filtered.length){page++;renderStudents();}};$('iaDocsStudentRows').onclick=e=>{const b=e.target.closest('[data-act]');if(!b)return;const s=students.find(x=>x.id===b.dataset.student);if(s)issue(s,b.dataset.act);};$('iaDocsRegisterRows').onclick=e=>{const b=e.target.closest('[data-act]'),d=docs.find(x=>x.id===b?.dataset.id);if(!d)return;if(b.dataset.act==='view')preview(d);if(b.dataset.act==='revoke')revoke(d);if(b.dataset.act==='qr')downloadQR(d);};$('iaDocsRegisterSearch').oninput=renderDocs;$('iaDocsVerifyBtn').onclick=()=>verify();$('iaDocsPreviewClose').onclick=()=>$('iaDocsPreviewDialog').close();$('iaDocsPreviewPrint').onclick=()=>{const w=open('','_blank');if(!w)return alert('Allow pop-ups to print or save PDF.');w.document.write('<html><head><title>Academic document</title><style>@page{size:A4;margin:15mm}body{margin:0}</style></head><body>'+previewHtml+'</body></html>');w.document.close();w.focus();w.print();audit('Document printed / PDF export',null,docs.find(d=>d.document_number===$('iaDocsPreviewTitle').textContent));};$('iaDocsBulkTranscript').onclick=bulkTranscript;$('iaDocsBulkCertificate').onclick=bulkCert;$('iaDocsSaveSettings').onclick=saveSettings;$('iaDocsExportStudents').onclick=()=>csv('institution-students.csv',[['Admission','Name','Programme','Intake','Published units','Average','Grade','GPA','Eligibility'],...filtered.map(s=>[s.admission_number,s.full_name,s.course,s.intake_year,s.units.length,s.average,s.grade,s.gpa,s.eligibilityReason])]);$('iaDocsExportDocuments').onclick=()=>csv('academic-documents.csv',[['Document','Student','Admission','Programme','Type','Status','Issued'],...docs.map(d=>[d.document_number,d.student_name,d.admission_number,d.program,d.document_type,d.status,d.issued_at])]);$('iaDocsSelectAll').onchange=e=>document.querySelectorAll('.ia-doc-check').forEach(x=>x.checked=e.target.checked);$('iaDocsQrStart').onclick=startScanner;$('iaDocsQrStop').onclick=stopScanner;$('iaDocsQrImage').onchange=e=>scanImage(e.target.files?.[0]);}
window.addEventListener('campus:institution-context-ready',e=>{ctx={...(window.CampusInstitutionAdmin||{}),...e.detail};ctx.institutionId=ctx.institutionId||window.CURRENT_INSTITUTION_ID||document.documentElement.dataset.institutionId;bind();if($('view-transcripts-certificates')?.classList.contains('active'))load();});
document.addEventListener('DOMContentLoaded',()=>{bind();if(window.CampusInstitutionAdmin){ctx=window.CampusInstitutionAdmin;ctx.institutionId=ctx.institutionId||window.CURRENT_INSTITUTION_ID||document.documentElement.dataset.institutionId;if($('view-transcripts-certificates')?.classList.contains('active'))load();}});
document.addEventListener('click',e=>{if(e.target.closest('#iaNav [data-view="transcripts-certificates"]'))setTimeout(load,100);});
const view=$('view-transcripts-certificates');if(view&&window.MutationObserver)new MutationObserver(()=>{if(view.classList.contains('active'))load();}).observe(view,{attributes:true,attributeFilter:['class']});
})();