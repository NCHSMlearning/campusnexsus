/* Lecturer Consolidated Marksheet — mirrors Institutional Admin marksheet layout. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let payload=null, lastRows=[];
 const safeNum=v=>Number.isFinite(Number(v))?Number(v):0;
 function status(message,error){const el=$('lecCmStatus');if(el){el.textContent=message;el.className='lec-cm-status'+(error?' error':'');}}
 function unique(values){return [...new Set(values.map(v=>String(v??'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));}
 function fill(id,values,label){const el=$(id);if(!el)return;const prior=el.value;el.innerHTML='<option value="all">'+esc(label)+'</option>'+values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');if(values.includes(prior))el.value=prior;}
 function populateFilters(){
  const m=payload?.marks||[],s=payload?.students||[],a=payload?.assignments||[];
  fill('lecCmProgram',unique([...m.map(x=>x.studentProgram||x.program),...s.map(x=>x.program),...a.map(x=>x.program)]),'All programmes');
  fill('lecCmBlock',unique([...m.map(x=>x.block),...s.map(x=>x.block),...a.map(x=>x.block)]),'All blocks');
  fill('lecCmIntake',unique([...m.map(x=>x.intakeYear),...s.map(x=>x.intake_year)]),'All intakes');
  fill('lecCmYear',unique(m.map(x=>x.academicYear)),'All academic years');
 }
 function render(){
  if(!payload)return;
  const program=$('lecCmProgram')?.value||'all',block=$('lecCmBlock')?.value||'all',intake=$('lecCmIntake')?.value||'all',year=$('lecCmYear')?.value||'all';
  const search=String($('lecCmSearch')?.value||'').trim().toLowerCase(),sort=$('lecCmSort')?.value||'avg',limit=$('lecCmLimit')?.value||'all';
  const roster=(payload.students||[]).filter(s=>(program==='all'||String(s.program||'')===program)&&(block==='all'||String(s.block||'')===block)&&(intake==='all'||String(s.intake_year||'')===intake));
  const assignments=(payload.assignments||[]).filter(a=>(program==='all'||String(a.program||'')===program)&&(block==='all'||String(a.block||'')===block));
  const marks=(payload.marks||[]).filter(m=>m.published===true&&String(m.approvalStatus||'').toLowerCase()==='approved'&&(program==='all'||String(m.studentProgram||m.program||'')===program)&&(block==='all'||String(m.block||'')===block)&&(intake==='all'||String(m.intakeYear||'')===intake)&&(year==='all'||String(m.academicYear||'')===year));
  // Unit columns come from the lecturer's verified assignments; approved/published
  // marks populate cells, while learners without published results remain visible.
  const units=unique([...assignments.map(a=>a.subject_name||a.subject_code),...marks.map(m=>m.unit)]);
  const map=new Map();
  roster.forEach(s=>{
   const key=String(s.student_id||'').trim();if(!key)return;
   map.set(key,{admission:key,name:s.full_name||'Unknown',block:s.block||'',program:s.program||'',intake:s.intake_year||'',values:{}});
  });
  marks.forEach(m=>{
   const key=String(m.admission||'').trim();if(!key)return;
   if(!map.has(key))map.set(key,{admission:key,name:m.studentName||m.name||'Unknown',block:m.block||'',program:m.studentProgram||m.program||'',intake:m.intakeYear||'',values:{}});
   const s=map.get(key),prior=s.values[m.unit];
   if(m.unit&&(!prior||String(m.updatedAt||m.createdAt||'')>String(prior.updatedAt||prior.createdAt||'')))s.values[m.unit]=m;
  });
  let rows=[...map.values()].map(s=>{
   const scores=units.map(u=>s.values[u]?.total).filter(v=>v!==undefined&&v!==null&&Number.isFinite(Number(v))).map(Number);
   const total=scores.reduce((a,b)=>a+b,0),avg=scores.length?total/scores.length:null;
   const info=avg===null?{grade:'—',points:0}:window.getLecturerReportGrade?.(avg)||{grade:'—',points:0};
   return {...s,total,avg,grade:info.grade,points:info.points??0,count:scores.length};
  });
  if(search)rows=rows.filter(s=>(s.name+' '+s.admission+' '+s.program+' '+s.block).toLowerCase().includes(search));
  rows.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='grade'||sort==='points'?b.points-a.points:(b.avg??-1)-(a.avg??-1));
  if(limit!=='all')rows=rows.slice(0,Number(limit));
  lastRows=rows;
  const header='<th>#</th><th>Adm No.</th><th>Learner Name</th>'+units.map(u=>'<th title="'+esc(u)+'">'+esc(u)+' <small>(/100)</small></th>').join('')+'<th>Total</th><th>Avg</th><th>Grade</th><th>Points</th><th>Status</th>';
  const body=rows.map((s,i)=>{
   const unitCells=units.map(u=>{const v=s.values[u]?.total;if(v===undefined||v===null)return '<td class="missing">—</td>';const n=Number(v);return '<td class="'+(n>=60?'pass':'fail')+'">'+(Number.isFinite(n)?n.toFixed(1):'—')+'</td>';}).join('');
   const state=s.count===0?'Pending':s.avg>=60?'Pass':'Fail';
   return '<tr><td>'+(i+1)+'</td><td>'+esc(s.admission||'—')+'</td><td class="student">'+esc(s.name)+'</td>'+unitCells+'<td><strong>'+(s.count?s.total.toFixed(1):'—')+'</strong></td><td><strong>'+(s.avg===null?'—':s.avg.toFixed(1)+'%')+'</strong></td><td><strong>'+esc(s.grade)+'</strong></td><td>'+s.points+'</td><td><span class="lec-cm-status-pill '+state.toLowerCase()+'">'+state+'</span></td></tr>';
  }).join('');
  const table=$('lecCmTable');
  if(table){table.querySelector('thead').innerHTML='<tr>'+header+'</tr>';table.querySelector('tbody').innerHTML=body||'<tr><td colspan="'+(units.length+8)+'" class="lec-cm-empty-cell">No approved and published marks match the selected filters.</td></tr>';}
  const scored=rows.filter(s=>s.avg!==null),avg=scored.length?scored.reduce((a,s)=>a+s.avg,0)/scored.length:null,passed=scored.filter(s=>s.avg>=60).length;
  $('lecCmCount').textContent=rows.length+' learners · '+units.length+' units';
  $('lecCmTotalCount').textContent=rows.length;
  $('lecCmAvg').textContent=avg===null?'—':avg.toFixed(1)+'%';
  $('lecCmPassRate').textContent=scored.length?Math.round(passed/scored.length*100)+'%':'—';
  $('lecCmTop').textContent=[...scored].sort((a,b)=>b.avg-a.avg)[0]?.name||'—';
  $('lecCmExport').disabled=!rows.length;$('lecCmPrint').disabled=!rows.length;
  $('lecCmTableWrap').style.display='block';
 }
 let loadPromise=null;
 async function performLoad(){
  const btn=$('lecCmRefresh');if(btn)btn.disabled=true;
  status('Loading consolidated marks for your assigned units…');
  try{
   // Script bundles and portal sections can initialize in either order. Wait briefly
   // for the lecturer reports service instead of failing the first automatic load.
   for(let attempt=0;typeof window.loadLecturerReportMarks!=='function'&&attempt<24;attempt++){
    await new Promise(resolve=>setTimeout(resolve,250));
   }
   if(typeof window.loadLecturerReportMarks!=='function')throw new Error('Lecturer reports service is still initializing. Use Refresh in a moment.');
   const year=$('lecCmYear')?.value||'all';
   payload=await window.loadLecturerReportMarks({includeRoster:true,...(year!=='all'?{year}:{})});
   payload=payload||{marks:[],assignments:[],students:[]};
   payload.marks=(payload.marks||[]).map(m=>({...m,program:m.studentProgram||m.program}));
   populateFilters();render();
   status('Loaded the institution-scoped class roster and assigned units. Only approved and published marks are displayed; pending results remain blank.');
  }catch(e){console.error('[Lecturer Consolidated Marksheet]',e);status(e.message||'Unable to load marks.',true);$('lecCmTableWrap').innerHTML='<div class="lec-cm-empty">'+esc(e.message||'Unable to load marks.')+'</div>';}
  finally{if(btn)btn.disabled=false;}
 }
 function load(){
  // Automatic initialization and tab navigation may both request a refresh.
  // Share the in-flight request so a late duplicate cannot overwrite good data.
  if(loadPromise)return loadPromise;
  loadPromise=performLoad().finally(()=>{loadPromise=null;});
  return loadPromise;
 }
 function csv(){
  if(!lastRows.length)return;
  const units=unique(lastRows.flatMap(s=>Object.keys(s.values)));
  const fields=['Admission No.','Learner Name','Block',...units,'Total','Average','Grade','Points','Status'];
  const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const lines=[fields.map(quote).join(',')];
  lastRows.forEach(s=>lines.push([s.admission,s.name,s.block,...units.map(u=>s.values[u]?.total??''),s.total,s.avg??'',s.grade,s.points,s.count?(s.avg>=60?'Pass':'Fail'):'Pending'].map(quote).join(',')));
  const blob=new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Consolidated_Marksheet.csv';a.click();URL.revokeObjectURL(url);
 }
 async function loadSpecificExamOptions(){
  const select=$('lecCmSpecificExam'),button=$('lecCmSpecificExamExport');
  if(!select||!button)return;
  const statusEl=$('lecCmSpecificExamStatus');
  try{
   for(let attempt=0;typeof window.listLecturerExportableExams!=='function'&&attempt<24;attempt++)await new Promise(resolve=>setTimeout(resolve,250));
   if(typeof window.listLecturerExportableExams!=='function')throw new Error('Examination export service is still initializing.');
   const exams=await window.listLecturerExportableExams();
   select.innerHTML='<option value="">Select an assigned examination…</option>'+exams.map(exam=>{
    const label=[exam.exam_name||exam.title||exam.course_name||'Examination',exam.course_name,exam.exam_date,exam.block||exam.block_term].filter(Boolean).join(' · ');
    return '<option value="'+esc(exam.id)+'">'+esc(label)+'</option>';
   }).join('');
   select.disabled=!exams.length;
   button.disabled=!exams.length;
   if(statusEl)statusEl.textContent=exams.length?exams.length+' assigned examination(s) available. Select one to export its released/published results.':'No examinations matched your assigned units and institution.';
  }catch(error){
   console.error('[Lecturer Specific Exam Export]',error);
   select.innerHTML='<option value="">Examinations could not be loaded</option>';
   select.disabled=true;button.disabled=true;
   if(statusEl)statusEl.textContent=error.message||'Unable to load assigned examinations.';
  }
 }
 async function exportSpecificExam(){
  const select=$('lecCmSpecificExam'),button=$('lecCmSpecificExamExport'),statusEl=$('lecCmSpecificExamStatus');
  const examId=select?.value;
  if(!examId){if(statusEl)statusEl.textContent='Select an examination first.';return;}
  if(typeof window.loadLecturerSpecificExamResults!=='function'){if(statusEl)statusEl.textContent='Specific examination export service is still initializing.';return;}
  button.disabled=true;
  if(statusEl)statusEl.textContent='Preparing selected examination results…';
  try{
   const result=await window.loadLecturerSpecificExamResults(examId),exam=result.exam||{},rows=result.rows||[];
   if(!rows.length)throw new Error('No released or published student results are available for this examination yet.');
   const fields=['Admission Number','Learner Name','Programme','Block / Term','Intake','Score','CAT Score','Exam Score','Total Marks','Grade','Result Status','Remarks'];
   const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
   const lines=[fields.map(quote).join(',')];
   rows.forEach(row=>lines.push([row.admission,row.name,row.program,row.block,row.intake,row.score,row.catScore,row.examScore,row.totalMarks,row.grade,row.status,row.remarks].map(quote).join(',')));
   const blob=new Blob(['\\ufeff'+lines.join('\\r\\n')],{type:'text/csv;charset=utf-8;'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   const base=String(exam.exam_name||exam.title||exam.course_name||'Examination').replace(/[^a-z0-9_-]+/gi,'_').replace(/^_+|_+$/g,'');
   a.href=url;a.download=(base||'Examination')+'_Results.csv';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
   if(statusEl)statusEl.textContent='Exported '+rows.length+' released/published result(s) for '+(exam.exam_name||exam.title||'the selected examination')+'.';
  }catch(error){
   console.error('[Lecturer Specific Exam Export]',error);
   if(statusEl)statusEl.textContent=error.message||'Specific examination export failed.';
  }finally{button.disabled=!select?.options?.length||select.options.length<=1;}
 }
 function print(){
  const table=$('lecCmTable');if(!table)return;
  const win=window.open('','_blank');if(!win)return;
  win.document.write('<!doctype html><html><head><title>Consolidated Marksheet</title><style>body{font:11px Arial;color:#172b4d;padding:20px}h1{color:#102a43}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:6px;text-align:center}th{background:#0a66c2;color:#fff}td:nth-child(2),td:nth-child(3){text-align:left}@page{size:A4 landscape;margin:10mm}</style></head><body><h1>Consolidated Marksheet</h1><p>'+esc($('lecCmCount').textContent)+'</p>'+table.outerHTML+'</body></html>');win.document.close();win.focus();win.print();
 }
 let initialized=false;
 function init(){
  const root=$('lecConsolidatedMarks');
  if(!root||initialized)return false;
  initialized=true;
  $('lecCmRefresh')?.addEventListener('click',load);['lecCmProgram','lecCmBlock','lecCmIntake'].forEach(id=>$(id)?.addEventListener('change',render));
  $('lecCmYear')?.addEventListener('change',load);$('lecCmSearch')?.addEventListener('input',render);['lecCmSort','lecCmLimit'].forEach(id=>$(id)?.addEventListener('change',render));
  $('lecCmExport')?.addEventListener('click',csv);$('lecCmPrint')?.addEventListener('click',print);
  $('lecCmSpecificExamExport')?.addEventListener('click',exportSpecificExam);
  loadSpecificExamOptions();
  load();
  return true;
 }
 function autoInit(){
  if(init())return;
  // Portal panels may be mounted after DOMContentLoaded. Initialize the marksheet
  // automatically when its existing section is inserted; never remove or replace it.
  if(!window.__lecturerConsolidatedMarksObserver&&document.documentElement&&window.MutationObserver){
   const observer=new MutationObserver(()=>{if(init()){observer.disconnect();window.__lecturerConsolidatedMarksObserver=null;}});
   observer.observe(document.documentElement,{childList:true,subtree:true});
   window.__lecturerConsolidatedMarksObserver=observer;
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',autoInit,{once:true});else autoInit();
 document.addEventListener('lecturerMainReady',autoInit);
 document.addEventListener('lecturerTabChanged',autoInit);
 window.LecturerConsolidatedMarksheets={init:autoInit,refresh:load,render};
})();