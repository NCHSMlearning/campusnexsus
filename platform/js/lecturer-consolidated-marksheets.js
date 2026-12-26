/* Lecturer Consolidated Marksheets — uses the tenant/assignment-scoped lecturer report loader. */
(function () {
 'use strict';
 const rootId='lecConsolidatedMarks';
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let payload=null, filtered=[];
 const norm=v=>String(v??'').trim();
 function setStatus(message,error=false){const el=$('lecCmStatus');if(el){el.textContent=message;el.className='lec-cm-status'+(error?' error':'');}}
 function unique(values){return [...new Set(values.map(norm).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));}
 function fill(id,values,label){const el=$(id);if(!el)return;const old=el.value;el.innerHTML='<option value="all">'+esc(label)+'</option>'+values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');if(values.includes(old))el.value=old;}
 function renderFilters(){
  const marks=payload?.marks||[];
  fill('lecCmProgram',unique(marks.map(m=>m.studentProgram||m.program)),'All programmes');
  fill('lecCmBlock',unique(marks.map(m=>m.block)),'All blocks');
  fill('lecCmIntake',unique(marks.map(m=>m.intakeYear)),'All intakes');
  fill('lecCmYear',unique([...marks.map(m=>m.academicYear),...Array.from({length:6},(_,i)=>String(new Date().getFullYear()-i))]),'All academic years');
 }
 function applyFilters(){
  if(!payload)return;
  const program=$('lecCmProgram').value,block=$('lecCmBlock').value,intake=$('lecCmIntake').value,year=$('lecCmYear').value;
  const marks=payload.marks.filter(m=>
   (program==='all'||norm(m.studentProgram||m.program)===program)&&
   (block==='all'||norm(m.block)===block)&&
   (intake==='all'||norm(m.intakeYear)===intake)&&
   (year==='all'||norm(m.academicYear)===year)&&
   m.published===true&&String(m.approvalStatus||'').toLowerCase()==='approved'
  );
  const units=unique(marks.map(m=>m.unit));
  const byStudent=new Map();
  marks.forEach(m=>{
   const key=m.admission||m.name;
   if(!byStudent.has(key))byStudent.set(key,{admission:m.admission,name:m.studentName||m.name,block:m.block,program:m.studentProgram||m.program,intake:m.intakeYear,values:{}});
   const s=byStudent.get(key);
   // Prefer the most recently updated row if duplicate records exist for a unit.
   const prior=s.values[m.unit];
   if(!prior||String(m.updatedAt||m.createdAt||'')>String(prior.updatedAt||prior.createdAt||''))s.values[m.unit]=m;
  });
  filtered=[...byStudent.values()].sort((a,b)=>a.name.localeCompare(b.name));
  const rows=filtered.map(s=>{
   const vals=units.map(u=>s.values[u]?.total);
   const scored=vals.filter(v=>Number.isFinite(Number(v)));
   const total=scored.reduce((a,b)=>a+Number(b),0);
   const avg=scored.length?total/scored.length:0;
   const cells=units.map(u=>s.values[u]?'<td>'+Number(s.values[u].total).toFixed(1)+'</td>':'<td class="missing">—</td>').join('');
   return '<tr><td>'+esc(s.admission)+'</td><td class="student">'+esc(s.name)+'</td><td>'+esc(s.block)+'</td>'+cells+'<td><strong>'+total.toFixed(1)+'</strong></td><td><strong>'+avg.toFixed(1)+'%</strong></td><td><span class="lec-cm-grade">'+(scored.length?esc(window.getLecturerReportGrade?.(avg)?.grade||'—'):'—')+'</span></td></tr>';
  }).join('');
  const headUnits=units.map(u=>'<th>'+esc(u)+'</th>').join('');
  $('lecCmTableWrap').innerHTML=filtered.length?
   '<table id="lecCmTable"><thead><tr><th>Admission no.</th><th>Student</th><th>Block</th>'+headUnits+'<th>Total</th><th>Average</th><th>Grade</th></tr></thead><tbody>'+rows+'</tbody></table>':
   '<div class="lec-cm-empty"><strong>No published marks found</strong><span>Try another academic year, programme, block or intake. Only approved and published marks are included.</span></div>';
  $('lecCmCount').textContent=filtered.length+' students · '+units.length+' units';
  $('lecCmUnits').textContent=units.length+' units';
  $('lecCmExport').disabled=!filtered.length;
  $('lecCmPrint').disabled=!filtered.length;
 }
 async function load(){
  const btn=$('lecCmRefresh');if(btn)btn.disabled=true;
  setStatus('Loading approved and published marks for your assigned units…');
  try{
   if(typeof window.loadLecturerReportMarks!=='function')throw new Error('Lecturer marks service is not available. Refresh the page and try again.');
   const year=$('lecCmYear')?.value;
   const result=await window.loadLecturerReportMarks(year&&year!=='all'?{year}:{});
   payload=result||{marks:[],assignments:[],students:[]};
   payload.marks=(payload.marks||[]).map(m=>({...m,program:m.studentProgram||m.program}));
   renderFilters();applyFilters();
   setStatus('Data loaded from your assigned units. Only institution-scoped, approved and published marks are displayed.');
  }catch(err){console.error('[Consolidated Marksheets]',err);setStatus(err.message||'Unable to load marksheets.',true);$('lecCmTableWrap').innerHTML='<div class="lec-cm-empty error">'+esc(err.message||'Unable to load marksheets.')+'</div>';}
  finally{if(btn)btn.disabled=false;}
 }
 function exportExcel(){
  const table=$('lecCmTable');if(!table||!window.XLSX)return;
  const wb=XLSX.utils.table_to_book(table,{sheet:'Consolidated Marks'});
  XLSX.writeFile(wb,'Consolidated_Marksheet.xlsx');
 }
 function printSheet(){
  const table=$('lecCmTable');if(!table)return;
  const win=window.open('','_blank','noopener');if(!win)return;
  win.document.write('<!doctype html><html><head><title>Consolidated Marksheet</title><style>body{font:12px Arial;color:#172b4d;padding:24px}h1{font-size:20px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5e1;padding:7px;text-align:left}th{background:#edf2f8}td:nth-last-child(-n+3){text-align:center}@media print{body{padding:0}}</style></head><body><h1>Consolidated Marksheet</h1><p>'+esc($('lecCmCount').textContent)+'</p>'+table.outerHTML+'</body></html>');
  win.document.close();win.focus();win.print();
 }
 function init(){
  if(!$('lecConsolidatedMarks'))return;
  $('lecCmRefresh')?.addEventListener('click',load);
  ['lecCmProgram','lecCmBlock','lecCmIntake'].forEach(id=>$(id)?.addEventListener('change',applyFilters));\n  $('lecCmYear')?.addEventListener('change',load);
  $('lecCmExport')?.addEventListener('click',exportExcel);$('lecCmPrint')?.addEventListener('click',printSheet);
  load();
 }
 document.addEventListener('DOMContentLoaded',init,{once:true});
 window.LecturerConsolidatedMarksheets={refresh:load};
})();