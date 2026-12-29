// Session reports: the list, its filters, and the review window shown before a decision.
(function(){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const low=v=>String(v||'pending').toLowerCase();
const num=v=>Number((String(v??'').match(/\d+/)||[])[0]||0);
const money=v=>'KES '+Number(v||0).toLocaleString('en-KE');
const when=v=>v?new Date(v).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'—';
const TONE={pending:'warn',approved:'ok',rejected:'bad',reversed:'mute'};
const position=(year,session)=>[year?'Year '+num(year):'',session].filter(Boolean).join(' · ')||'Not recorded';
const pill=status=>'<span class="sr-pill '+(TONE[status]||'mute')+'">'+esc(status.replace(/^./,c=>c.toUpperCase()))+'</span>';
function actions(r){
 const status=low(r.approval_status),id=esc(r.id);
 const button=(attr,text,cls)=>'<button type="button" class="sr-btn '+(cls||'')+'" '+attr+'>'+text+'</button>';
 if(status==='pending')return button('data-session-report-review="'+id+'"','Review','go')+button('data-session-report-edit="'+id+'"','Edit')+button('data-session-report-delete="'+id+'"','Delete','danger');
 if(status==='rejected')return button('data-session-report-edit="'+id+'"','Edit')+button('data-session-report-delete="'+id+'"','Delete','danger');
 if(status==='approved')return r._approvalCharge?.can_reverse?button('data-session-report-reverse="'+id+'"','Reverse approval','danger'):'<span class="sr-note">Older approval: reverse by manual correction</span>';
 return '';
}
function row(r){
 const status=low(r.approval_status),charge=r._approvalCharge,name=r.student_name||'Unknown student';
 const initials=name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
 const extra=status==='approved'&&charge?.amount?money(charge.amount)+' added to fees':status==='reversed'&&charge?.reversal_reason?'Reason: '+charge.reversal_reason:'';
 return '<tr class="sr-row"><td><input class="sm-checkbox session-reports-checkbox" type="checkbox" data-id="'+esc(r.id)+'"'+(status==='pending'?'':' disabled')+' aria-label="Select '+esc(name)+'"></td>'
  +'<td><div class="sr-who"><span class="sr-avatar">'+esc(initials)+'</span><div><strong>'+esc(name)+'</strong><small>'+esc([r.student_id,r.program].filter(Boolean).join(' · '))+'</small></div></div></td>'
  +'<td><div class="sr-move"><span>'+esc(position(r.previous_year_of_study,r.previous_session))+'</span><i class="fas fa-arrow-right"></i><b>'+esc(position(r.target_year_of_study,r.session))+'</b></div><small>'+esc([r.status||'Continuing',r.academic_year].filter(Boolean).join(' · '))+'</small></td>'
  +'<td>'+esc(when(r.submitted_at))+'</td><td>'+pill(status)+(extra?'<small>'+esc(extra)+'</small>':'')+'</td><td><div class="sr-actions">'+actions(r)+'</div></td></tr>';
}
function summary(reports,current,onPick){
 let bar=document.getElementById('smSessionSummary');
 if(!bar){bar=document.createElement('div');bar.id='smSessionSummary';document.getElementById('smSessionReportsTab')?.prepend(bar);}
 bar.replaceChildren(...[['all','All reports'],['pending','Waiting for you'],['approved','Approved'],['rejected','Rejected'],['reversed','Reversed']].map(([key,text])=>{
  const b=document.createElement('button');b.type='button';b.setAttribute('aria-pressed',String(current===key));
  b.innerHTML='<b>'+reports.filter(r=>key==='all'||low(r.approval_status)===key).length+'</b><span>'+text+'</span>';
  b.addEventListener('click',()=>onPick(key));return b;
 }));
}
function render(reports){
 const body=document.getElementById('smSessionReportsBody');if(!body)return;
 const field=id=>document.getElementById(id),status=field('smSessionReportStatusFilter')?.value||'all',q=(field('smSessionReportSearch')?.value||'').trim().toLowerCase(),type=(field('smSessionReportTypeFilter')?.value||'all').toLowerCase();
 summary(reports,status,key=>{const select=field('smSessionReportStatusFilter');if(select)select.value=key;render(reports);});
 const list=reports.filter(r=>(status==='all'||low(r.approval_status)===status)&&(type==='all'||String(r.program_type||'').toLowerCase()===type)&&(!q||[r.student_name,r.student_id,r.program,r.session].some(v=>String(v||'').toLowerCase().includes(q))))
  .sort((a,b)=>(low(b.approval_status)==='pending')-(low(a.approval_status)==='pending')||String(b.submitted_at).localeCompare(String(a.submitted_at)));
 body.innerHTML=list.length?list.map(row).join(''):'<tr><td colspan="6" class="sr-empty">'+(reports.length?'No reports match these filters.':'No student has reported for a session yet.')+'</td></tr>';
 const count=field('smSessionReportsSelectedCount');if(count)count.textContent='0';
 const all=field('smSelectAllSessionReports');if(all)all.checked=false;
}
// The same checks the database applies on approval, shown in advance.
async function preview(db,iid,r){
 const found=await db.from('consolidated_user_profiles_table').select('user_id,year_of_study,current_semester,semester,current_term,term,current_block,block,intake_year,program,program_type').eq('institution_id',iid).eq('student_id',r.student_id).limit(1);
 const p=found.data?.[0];if(!p)return {problems:['No student account matches '+r.student_id+'.']};
 const [configs,fees,account]=await Promise.all([
  db.from('program_config').select('*').eq('institution_id',iid).order('updated_at',{ascending:false}),
  db.from('finance_fee_structure').select('*').eq('institution_id',iid).eq('approval_status','published').eq('is_active',true),
  db.from('finance_student_accounts').select('balance').eq('institution_id',iid).eq('student_id',p.user_id).maybeSingle()]);
 const active=(configs.data||[]).filter(c=>c.is_active!==false),cfg=active.find(c=>String(c.program_type||c.program_level||'').toLowerCase()===String(p.program_type||'').toLowerCase())||active[0];
 const current=[p.current_semester,p.semester,p.current_term,p.term,p.current_block,p.block].find(v=>v!==null&&v!==undefined)||'';
 const year=num(r.target_year_of_study),period=num(r.session),prevYear=num(p.year_of_study),prevPeriod=num(current),perYear=Number(cfg?.periods_per_year||0),years=Number(cfg?.total_years||0),repeating=String(r.status||'').toLowerCase()==='repeating';
 const problems=[];
 if(!perYear||!years)problems.push('The academic structure for this programme is not complete.');
 else if(!year||year>years)problems.push('The reporting year is missing or outside the programme.');
 else if(!period||period>perYear)problems.push(r.session+' is not a valid session for this programme.');
 else if(repeating&&prevYear&&(year!==prevYear||(prevPeriod&&period!==prevPeriod)))problems.push('A repeating student must report for the current year and session.');
 else if(!repeating&&prevYear&&prevPeriod&&(year-1)*perYear+period!==(prevYear-1)*perYear+prevPeriod+1)problems.push('This is not the next session after the student\'s current one.');
 const same=(a,b)=>String(a||'').toUpperCase()===String(b||'').toUpperCase();
 const matches=(fees.data||[]).filter(f=>String(f.intake_year??'')===String(p.intake_year??'')&&(same(f.program_code,r.program)||same(f.program,r.program)||same(f.program,p.program))&&((f.year_number===year&&f.period_number===period)||same(f.block_term,r.session)||same(f.period_name,r.session)));
 const fee=matches.find(f=>f.year_number===year&&f.period_number===period)||matches[0],amount=fee?Number(fee.amount??fee.total??0):0;
 if(!fees.error&&amount<=0)problems.push('No published fee matches '+r.program+', intake '+(p.intake_year||'not recorded')+', Year '+(year||'?')+', '+r.session+'.');
 return {now:position(p.year_of_study,current),amount:fees.error?null:amount,balance:account.error?null:Number(account.data?.balance||0),problems};
}
function review(report,db,iid){
 return new Promise(resolve=>{
  document.getElementById('cnSessionReview')?.remove();
  const dialog=document.createElement('dialog');dialog.id='cnSessionReview';
  dialog.style.cssText='width:min(560px,96vw);max-height:92vh;padding:0;border:0;border-radius:18px;overflow:hidden';
  const host=document.createElement('div');dialog.append(host);const root=host.attachShadow({mode:'open'});
  const brand=window.CampusInstitutionAdmin?.institution?.primary_color;
  if(/^#[0-9a-f]{3,6}$/i.test(brand||''))host.style.setProperty('--brand',brand);
  root.innerHTML='<style>:host{--brand:#7a113e;display:block;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#101828;background:#fff}*{box-sizing:border-box}header{padding:18px 22px;color:#fff;background:linear-gradient(120deg,var(--brand),color-mix(in srgb,var(--brand) 50%,#0b1b3a))}h2{margin:0;font-size:19px}header p{margin:2px 0 0;opacity:.85;font-size:13px}main{padding:18px 22px;display:grid;gap:12px;max-height:60vh;overflow:auto}dl{margin:0;display:grid;gap:0;border:1px solid #e6e9f2;border-radius:12px}dl div{display:flex;justify-content:space-between;gap:14px;padding:10px 14px;border-bottom:1px solid #eef1f6}dl div:last-child{border:0}dt{color:#667085}dd{margin:0;font-weight:700;text-align:right}.problem{background:#fef3f2;border:1px solid #fecdca;color:#912018;border-radius:12px;padding:11px 14px;font-weight:600}.ok{background:#ecfdf3;border:1px solid #abefc6;color:#067647;border-radius:12px;padding:11px 14px;font-weight:600}footer{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:14px 22px;border-top:1px solid #e6e9f2}button{padding:10px 18px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;color:#101828;font:700 13px inherit;cursor:pointer}button.go{background:var(--brand);border-color:var(--brand);color:#fff}button.no{color:#b42318;border-color:#fecdca}button:disabled{opacity:.45;cursor:default}</style>'
   +'<header><h2>'+esc(report.student_name||'Unknown student')+'</h2><p>'+esc([report.student_id,report.program,'submitted '+when(report.submitted_at)].filter(Boolean).join(' · '))+'</p></header><main><p>Checking the record…</p></main>'
   +'<footer><button type="button" data-d="">Close</button><button type="button" class="no" data-d="rejected">Reject</button><button type="button" class="go" data-d="approved" disabled>Approve</button></footer>';
  let decision=null;
  root.querySelectorAll('[data-d]').forEach(b=>b.addEventListener('click',()=>{decision=b.dataset.d||null;dialog.close();}));
  dialog.addEventListener('close',()=>{dialog.remove();resolve(decision);},{once:true});
  document.body.append(dialog);dialog.showModal();
  preview(db,iid,report).catch(err=>({problems:[],error:err.message})).then(info=>{
   if(!dialog.isConnected)return;
   const approve=root.querySelector('[data-d="approved"]'),fee=info.amount,balance=info.balance;
   const line=(k,v)=>'<div><dt>'+k+'</dt><dd>'+esc(v)+'</dd></div>';
   root.querySelector('main').innerHTML='<dl>'+line('Now',info.now||'Not available')+line('Reporting for',position(report.target_year_of_study,report.session))+line('Reporting as',report.status||'Continuing')+line('Academic year',report.academic_year||'—')+line('Fee to be added',fee?money(fee):'—')+line('Balance now',balance===null||balance===undefined?'—':money(balance))+line('Balance after approval',fee&&balance!==null&&balance!==undefined?money(balance+fee):'—')+(report.remarks?line('Student\'s note',report.remarks):'')+'</dl>'
    +(info.problems.length?'<div class="problem">'+info.problems.map(esc).join('<br>')+'<br>Approval would be refused until this is fixed.</div>':info.error?'<div class="problem">The record could not be checked: '+esc(info.error)+'</div>':'<div class="ok">Ready to approve. The student moves to the new session, the fee is added to their balance and they are emailed.</div>');
   approve.disabled=info.problems.length>0;
  });
 });
}
window.CampusSessionReports={render,review,preview};
})();
