// Bulk actions for an intake or for ticked students: class list, email and semester moves.
(function(){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const periodOf=u=>u.current_block||u.block||u.current_semester||u.semester||'';
const active=u=>['approved','active'].includes(String(u.status||'').toLowerCase());
const FIELDS=['current_block','block','current_semester','semester','current_term'];
// New values keep the shape each record already uses: "Semester 2" stays a label, "2" stays a number.
function movePayload(row,label){
 const number=(label.match(/\d+/)||[''])[0],semester=/^semester/i.test(label),payload={current_block:label,block:label,current_term:label};
 ['current_semester','semester'].forEach(key=>{if(semester&&number)payload[key]=/^\d+$/.test(String(row[key]??'').trim())?number:label;});
 return payload;
}
function csv(rows,intakeName){
 const cell=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 const lines=[['Name','Admission number','Email','Phone','Programme','Intake','Current period','Status']]
  .concat(rows.map(u=>[u.full_name,u.admission_number||u.student_id,u.email,u.phone,u.program,intakeName(u),periodOf(u),u.status]));
 return '\ufeff'+lines.map(l=>l.map(cell).join(',')).join('\r\n');
}
function save(name,text){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function copy(text,button){
 const before=button.textContent;
 try{await navigator.clipboard.writeText(text);button.textContent='Copied';}catch(_){window.prompt('Copy these addresses:',text);}
 setTimeout(()=>{button.textContent=before;},1600);
}
async function periodsFor(db,iid,students){
 const labels=[];
 for(const program of [...new Set(students.map(u=>u.program).filter(Boolean))]){
  const r=await db.rpc('get_public_program_academic_periods',{p_institution_id:iid,p_program_code:program});
  (r.data?.periods||[]).forEach(p=>{if(p.label&&!labels.includes(p.label))labels.push(p.label);});
 }
 return labels;
}
// The older students record can also carry the year, as in "Year 2 - Semester 1".
function keepYear(old,label){const year=String(old||'').match(/^\s*Year\s*\d+\s*-\s*/i);return year?year[0]+label:label;}
async function apply(db,iid,changes,report){
 const done=[],failed=[];
 for(const change of changes){
  const {data,error}=await db.from('consolidated_user_profiles_table').update({...change.values,updated_at:new Date().toISOString()}).eq('user_id',change.user_id).eq('institution_id',iid).select('user_id');
  if(error||!data?.length)failed.push(change.name+': '+(error?.message||'not updated'));
  else{
   done.push(change);
   if(change.student){const r=await db.from('students').update(change.student).eq('user_id',change.user_id).eq('institution_id',iid).select('user_id');if(r.error)failed.push(change.name+': the year label could not be kept');}
  }
  report(done.length+failed.length);
 }
 return {done,failed};
}
async function openMove(students,title,reload){
 const api=window.CampusInstitutionAdmin||{},db=api.db,iid=api.institutionId;
 if(!db||!iid)return alert('The page is still loading. Try again in a moment.');
 const eligible=students.filter(u=>u.user_id&&active(u));
 if(!eligible.length)return alert('There are no approved students to move.');
 let labels;
 try{labels=await periodsFor(db,iid,eligible);}catch(err){return alert('The semesters could not be read: '+err.message);}
 if(!labels.length)return alert('No semesters or blocks are set up for these programmes.');
 document.getElementById('cnMove')?.remove();
 const dialog=document.createElement('dialog');dialog.id='cnMove';
 dialog.style.cssText='width:min(620px,96vw);max-height:90vh;padding:0;border:0;border-radius:16px;overflow:hidden';
 const host=document.createElement('div');dialog.append(host);
 const root=host.attachShadow({mode:'open'});
 root.innerHTML='<style>:host{display:block;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#101828}*{box-sizing:border-box}.w{padding:20px;max-height:90vh;display:flex;flex-direction:column;gap:12px;background:#fff}h2{margin:0;font-size:19px}p{margin:0;color:#667085;font-size:13px}label{font-weight:700;font-size:13px}select{display:block;width:100%;margin-top:4px;padding:9px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;background:#fff;color:#101828}.list{overflow:auto;border:1px solid #e6e9f2;border-radius:10px;min-height:90px;flex:1}.list label{display:flex;gap:10px;align-items:center;padding:8px 12px;border-bottom:1px solid #eef1f6;font-weight:500}.list span{margin-left:auto;color:#667085;font-size:12px}.a{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}button{padding:9px 16px;border-radius:9px;border:1px solid #cbd5e1;background:#fff;color:#101828;font:700 13px inherit;cursor:pointer}button.go{background:#7a113e;border-color:#7a113e;color:#fff}button:disabled{opacity:.5;cursor:default}.msg{font-weight:700;white-space:pre-line}</style>'
  +'<div class="w"><h2>Move to a new semester</h2><p>'+esc(title)+'. Untick anyone who should stay.</p><label>Move to<select><option value="">Choose…</option>'+labels.map(l=>'<option>'+esc(l)+'</option>').join('')+'</select></label>'
  +'<div class="list">'+eligible.map((u,i)=>'<label><input type="checkbox" data-i="'+i+'" checked>'+esc(u.full_name||u.email)+'<span>'+esc([u.program,periodOf(u)||'no period'].filter(Boolean).join(' · '))+'</span></label>').join('')+'</div>'
  +'<p>Year of study is not changed. A student with no fee account may have one opened from your fee structure; existing balances stay the same.'+(students.length>eligible.length?' '+(students.length-eligible.length)+' not yet approved are left out.':'')+'</p><p class="msg" role="status"></p><div class="a"><button type="button" data-close>Close</button><button type="button" data-undo hidden>Undo this move</button><button type="button" class="go" disabled>Move students</button></div></div>';
 document.body.append(dialog);
 const $=s=>root.querySelector(s),select=$('select'),go=$('.go'),message=$('.msg'),undo=$('[data-undo]');
 const ticked=()=>[...root.querySelectorAll('[data-i]:checked')].map(x=>eligible[Number(x.dataset.i)]);
 let busy=false,changed=false,previous=[];
 const refresh=()=>{const n=ticked().length;go.disabled=busy||!select.value||!n;go.textContent=select.value?'Move '+n+' to '+select.value:'Move students';};
 root.addEventListener('change',refresh);
 go.addEventListener('click',async()=>{
  const chosen=ticked(),label=select.value;
  if(!window.confirm('Move '+chosen.length+' student'+(chosen.length===1?'':'s')+' to '+label+'?'))return;
  busy=true;refresh();select.disabled=true;
  try{
   // Read the current values first so the move can be undone exactly.
   const found=await db.from('consolidated_user_profiles_table').select('user_id,full_name,'+FIELDS.join(',')).eq('institution_id',iid).in('user_id',chosen.map(u=>u.user_id));
   if(found.error)throw found.error;
   const records=await db.from('students').select('user_id,current_block,block').eq('institution_id',iid).in('user_id',chosen.map(u=>u.user_id));
   if(records.error)throw records.error;
   const byUser=new Map((records.data||[]).map(r=>[r.user_id,r]));
   const wanted=new Set(chosen.map(u=>u.user_id));
   const changes=(found.data||[]).filter(row=>wanted.has(row.user_id)).map(row=>{const record=byUser.get(row.user_id);return {user_id:row.user_id,name:row.full_name,values:movePayload(row,label),old:Object.fromEntries(FIELDS.map(k=>[k,row[k]])),
    student:record?{current_block:keepYear(record.current_block,label),block:label}:null,oldStudent:record?{current_block:record.current_block,block:record.block}:null};});
   const result=await apply(db,iid,changes,n=>{message.textContent='Moving '+n+' of '+changes.length+'…';});
   previous=result.done.map(c=>({user_id:c.user_id,name:c.name,values:c.old,student:c.oldStudent}));changed=changed||result.done.length>0;
   message.textContent=result.done.length+' moved to '+label+'.'+(result.failed.length?'\nNot moved: '+result.failed.join('; '):'');
   undo.hidden=!previous.length;go.hidden=true;
  }catch(err){message.textContent='Nothing was moved: '+err.message;busy=false;select.disabled=false;refresh();}
 });
 undo.addEventListener('click',async()=>{
  undo.disabled=true;
  const result=await apply(db,iid,previous,n=>{message.textContent='Restoring '+n+' of '+previous.length+'…';});
  message.textContent=result.done.length+' restored.'+(result.failed.length?'\nNot restored: '+result.failed.join('; '):'');
  if(!result.failed.length)undo.hidden=true;else undo.disabled=false;
 });
 $('[data-close]').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{if(changed)reload();},{once:true});
 dialog.showModal();
}
function render(host,{students,title,intakeName,reload}){
 host.querySelector('.ia-intake-actions')?.remove();
 if(!students.length)return;
 const bar=document.createElement('div');bar.className='ia-intake-actions';
 const label=document.createElement('strong');label.textContent=title;bar.append(label);
 const button=(text,action)=>{const b=document.createElement('button');b.type='button';b.className='ia-intake-chip';b.textContent=text;b.addEventListener('click',()=>action(b));bar.append(b);};
 const emails=[...new Set(students.map(u=>String(u.email||'').trim()).filter(Boolean))];
 button('Export class list',()=>save('class-list-'+title.replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.csv',csv(students,intakeName)));
 button('Email '+emails.length,b=>{
  if(!emails.length)return alert('None of these students has an email address.');
  const link='mailto:?bcc='+encodeURIComponent(emails.join(','));
  // Very long mail links are cut off, so large groups are copied instead.
  if(link.length>1900){alert('That is too many addresses to open at once. They will be copied: paste them into the BCC box.');return copy(emails.join(', '),b);}
  window.location.href=link;
 });
 button('Copy emails',b=>copy(emails.join(', '),b));
 button('Move to semester…',()=>openMove(students,title,reload));
 host.append(bar);
}
window.CampusIntakeActions={render,movePayload,keepYear,csv};
})();
