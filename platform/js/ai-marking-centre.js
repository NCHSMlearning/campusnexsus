/* Campus Nexus — AI-assisted written-answer marking centre.
 * AI produces a suggestion only. Lecturer approval is required for official marks.
 */
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const written=['saq','short_answer','shortanswer','laq','essay','long_answer','longanswer','written','short_answer_question','long_answer_question'];
 let client=null,profile=null,candidates=[],reviews=[],busy=false;
 function notify(message,type='info'){
  if(typeof window.showToast==='function'){window.showToast(message,type);return;}
  const el=document.createElement('div');el.textContent=message;
  el.style.cssText='position:fixed;top:18px;right:18px;z-index:100800;padding:12px 16px;border-radius:11px;background:'+(type==='error'?'#991b1b':type==='success'?'#166534':'#17365c')+';color:white;box-shadow:0 8px 24px #0f172a33;font:600 13px Inter,sans-serif;max-width:340px';
  document.body.appendChild(el);setTimeout(()=>el.remove(),4500);
 }
 function setStatus(message,error=false){const el=$('aiMarkingStatus');if(el){el.textContent=message;el.style.color=error?'#b91c1c':'#64748b';}}
 async function boot(){
  client=window.sb||window.supabaseClient;
  if(!client){setStatus('Secure database session is not ready. Reload this page after signing in.',true);return;}
  const {data:{user},error:ue}=await client.auth.getUser();
  if(ue||!user){setStatus('Your lecturer session has expired. Sign in again.',true);return;}
  const {data:p,error:pe}=await client.from('consolidated_user_profiles_table').select('user_id,role,status,login_enabled,institution_id,full_name').eq('user_id',user.id).maybeSingle();
  if(pe||!p){setStatus('Unable to verify your lecturer profile: '+(pe?.message||'profile not found'),true);return;}
  profile=p;
  await Promise.all([loadCandidates(),loadReviews()]);
 }
 async function loadCandidates(){
  const host=$('aiMarkingCandidates');if(!host)return;
  host.innerHTML='<div class="ai-empty"><i class="fas fa-spinner fa-spin"></i> Finding submitted written answers…</div>';
  try{
   // Candidate discovery is server-side so legitimate exam ownership can be
   // checked consistently without exposing answer-draft tables to the browser.
   const {data,error}=await client.functions.invoke('ai-marking-review',{body:{action:'candidates'}});
   if(error)throw new Error(error.message||'Could not load submitted answers');
   if(!data?.success)throw new Error(data?.error||'Could not load submitted answers');
   candidates=(data.items||[]).map(c=>{
    const key=String(c.attempt_id)+'|'+String(c.question_id);
    const prior=reviews.find(r=>String(r.attempt_id)+'|'+String(r.question_id)===key);
    return {...c,key,ai_status:prior?.status||c.ai_status||null};
   }).slice(0,250);
   refreshFilterOptions();updateOverview();renderCandidates();
   setStatus(candidates.length+' submitted written answer(s), including previously marked responses.');
  }catch(e){console.error('AI marking candidate load failed',e);host.innerHTML='<div class="ai-empty ai-error">Could not load submitted answers: '+esc(e.message||e)+'</div>';setStatus('Check lecturer access to submitted exam answers.',true);}
 }

 function filterValue(id){return String($(id)?.value||'').trim();}
 function filteredRows(rows){
  const year=filterValue('aiFilterIntakeYear'),exam=filterValue('aiFilterExam'),klass=filterValue('aiFilterClass'),status=filterValue('aiFilterStatus'),search=filterValue('aiFilterSearch').toLowerCase();
  return rows.filter(r=>{
   const state=String(r.status||r.ai_status||'').toLowerCase(),official=!!r.officially_marked;
   const statusOK=!status||(status==='awaiting'&&!r.id&&!r.ai_status&&!official)||(status==='review'&&!!r.id&&!['approved','rejected'].includes(state))||(status==='approved'&&state==='approved')||(status==='rejected'&&state==='rejected')||(status==='official'&&official)||(status==='attention'&&(state==='rejected'||(Array.isArray(r.flags)&&r.flags.length>0)));
   const hay=[r.student,r.student_label,r.exam,r.exam_label,r.question,r.question_text,r.question_number,r.answer,r.program,r.class_name,r.admission_number].join(' ').toLowerCase();
   return (!year||String(r.intake_year||r.exam_intake_year||'')===year)&&(!exam||String(r.exam_id||'')===exam)&&(!klass||String(r.class_name||r.exam_class||r.program||'')===klass)&&statusOK&&(!search||hay.includes(search));
  });
 }
 function updateOverview(){
  const total=candidates.length,approved=reviews.filter(r=>r.status==='approved').length;
  const pending=candidates.filter(c=>!c.officially_marked&&!['approved','rejected'].includes(String(c.ai_status||'').toLowerCase())).length;
  const attention=reviews.filter(r=>r.status==='rejected'||(Array.isArray(r.flags)&&r.flags.length)).length;
  [['aiKpiSubmitted',total],['aiKpiPending',pending],['aiKpiApproved',approved],['aiKpiAttention',attention]].forEach(([id,n])=>{const el=$(id);if(el)el.textContent=String(n);});
 }
 function exportMarkingList(){
  const rows=[...candidates.map(c=>({...c,record_status:c.officially_marked?'Officially marked':c.ai_status||'Awaiting marking'})),...reviews.map(r=>({...r,student:r.student_label,exam:r.exam_label,record_status:r.status}))];
  const filtered=filteredRows(rows);if(!filtered.length){notify('There are no records matching the current filters.','info');return;}
  const cols=['student','exam','intake_year','program','class_name','question_number','type','marks','suggested_marks','approved_marks','official_marks','record_status'];
  const csv=[cols.join(','),...filtered.map(r=>cols.map(k=>'"'+String(r[k]??'').replace(/"/g,'""')+'"').join(','))].join('\r\n');
  const blob=new Blob(['\\ufeff'+csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='campus-nexus-ai-marking-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  notify('Filtered marking list exported.','success');
 }
 function refreshFilterOptions(){
  const all=[...candidates,...reviews];
  const specs=[['aiFilterIntakeYear',r=>r.intake_year||r.exam_intake_year],['aiFilterExam',r=>r.exam_id?String(r.exam_id)+'|'+(r.exam||r.exam_label||('Exam '+r.exam_id)):null],['aiFilterClass',r=>r.class_name||r.exam_class||r.program]];
  for(const [id,get] of specs){
   const el=$(id);if(!el)continue;const selected=el.value;
   const values=[...new Set(all.map(get).filter(v=>v!==null&&v!==undefined&&String(v).trim()).map(String))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
   el.innerHTML='<option value="">All '+(id==='aiFilterIntakeYear'?'intake years':id==='aiFilterExam'?'exams':'classes / programmes')+'</option>'+values.map(v=>'<option value="'+esc(id==='aiFilterExam'?v.split('|')[0]:v)+'">'+esc(v.includes('|')?v.split('|').slice(1).join('|'):v)+'</option>').join('');
   if(values.some(v=>(id==='aiFilterExam'?v.split('|')[0]:v)===selected))el.value=selected;
  }
 }
 function renderCandidates(){
  const host=$('aiMarkingCandidates'),count=$('aiCandidateCount');if(!host)return;
  const visible=filteredRows(candidates);if(count)count.textContent=String(visible.length)+' / '+String(candidates.length);
  if(!visible.length){host.innerHTML='<div class="ai-empty"><i class="fas fa-inbox"></i><strong>No unmarked written answers found</strong><span>Submitted SAQ/LAQ responses assigned to your account will appear here.</span></div>';return;}
  host.innerHTML=visible.map(c=>{
   const aiState=String(c.ai_status||'').toLowerCase();
   const isDone=c.officially_marked||['approved','rejected'].includes(aiState);
   const stateLabel=c.officially_marked?'Officially marked':aiState==='approved'?'AI reviewed · Lecturer approved':aiState==='rejected'?'AI suggestion rejected':aiState?'AI suggestion · '+aiState.replace(/_/g,' '):'Awaiting marking';
   const markLabel=c.officially_marked?' · '+esc(c.official_marks??'')+' marks':aiState==='approved'?' · '+esc(c.ai_approved_marks??'')+' marks':'';
   let action='';
   if(c.ai_item_id&&aiState==='approved'){
    action='<button class="ai-approve" type="button" data-ai-reopen="'+esc(c.ai_item_id)+'"><i class="fas fa-rotate"></i> Re-mark this answer</button>';
   }else if(c.officially_marked&&!c.ai_item_id){
    action='<button class="ai-primary" type="button" data-ai-generate="'+esc(c.key)+'"><i class="fas fa-wand-magic-sparkles"></i> Re-mark with AI</button><small class="ai-re-mark-note">Your current official mark remains until you approve the revised mark.</small>';
   }else if(isDone){
    action='<span class="ai-final-status">'+stateLabel+markLabel+'</span>';
   }else if(aiState){
    action='<span class="ai-final-status">'+stateLabel+'</span>';
   }else{
    action='<button class="ai-primary" type="button" data-ai-generate="'+esc(c.key)+'"><i class="fas fa-wand-magic-sparkles"></i> Generate AI suggestion</button>';
   }
   return '<article class="ai-candidate"><div class="ai-card-top"><div><span class="ai-type">'+esc(String(c.type).toUpperCase())+'</span><h4>'+esc(c.exam)+'</h4><p>'+esc(c.student)+' · Question '+esc(c.question_number||'—')+'</p></div><span class="ai-max">'+esc(c.marks)+' marks</span></div><p class="ai-question">'+esc(c.question)+'</p><div class="ai-answer">'+esc(c.answer)+'</div><div class="ai-candidate-status">'+stateLabel+'</div>'+action+'</article>';
  }).join('');
 }
 async function generate(key,button){
  const c=candidates.find(x=>x.key===key);if(!c||busy)return;
  busy=true;button.disabled=true;button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Gemini is assessing…';
  setStatus('Sending the submitted answer and marking guidance to Gemini. No official grade will be changed.');
  try{
   const {data,error}=await client.functions.invoke('ai-mark-exam-attempt',{body:{exam_id:c.exam_id,attempt_id:c.attempt_id,question_id:c.question_id}});
   if(error){
    let detail='';
    try{
     const response=error.context;
     if(response&&typeof response.clone==='function'){
      const payload=await response.clone().json();
      detail=[payload.error,payload.details,payload.provider_status?'Provider HTTP '+payload.provider_status:''].filter(Boolean).join(' — ');
     }
    }catch(_){}
    throw new Error(detail||error.message||'AI marking request failed. Check Gemini API configuration and try again.');
   }
   if(!data?.success)throw new Error(data?.error||'Gemini did not return a saved suggestion');
   notify('AI suggestion generated. Lecturer review is required.','success');
   await Promise.all([loadCandidates(),loadReviews()]);
  }catch(e){console.error(e);notify(e.message||'AI marking failed','error');button.disabled=false;button.innerHTML='<i class="fas fa-wand-magic-sparkles"></i> Retry AI suggestion';setStatus(e.message||'AI marking failed.',true);}
  finally{busy=false;}
 }
 async function loadReviews(){
  const host=$('aiMarkingReviews');if(!host)return;
  host.innerHTML='<div class="ai-empty"><i class="fas fa-spinner fa-spin"></i> Loading saved AI suggestions…</div>';
  try{
   const {data,error}=await client.functions.invoke('ai-marking-review',{body:{action:'list'}});
   if(error)throw error;if(!data?.success)throw new Error(data?.error||'Could not load reviews');
   reviews=data.items||[];
   candidates=candidates.map(c=>{
    const prior=reviews.find(r=>String(r.attempt_id)+'|'+String(r.question_id)===String(c.key));
    return prior?{...c,ai_status:prior.status,ai_suggested_marks:prior.suggested_marks,ai_approved_marks:prior.approved_marks}:c;
   });refreshFilterOptions();updateOverview();renderCandidates();renderReviews();
   const pending=reviews.filter(x=>!['approved','rejected'].includes(x.status)).length;
   const el=$('aiReviewCount');if(el)el.textContent=String(pending);
  }catch(e){console.error(e);host.innerHTML='<div class="ai-empty ai-error">Review queue unavailable: '+esc(e.message||e)+'</div>';}
 }
 function renderReviews(){
  const host=$('aiMarkingReviews');if(!host)return;
  if(!reviews.length){host.innerHTML='<div class="ai-empty"><i class="fas fa-clipboard-check"></i><strong>No AI suggestions yet</strong><span>Generate a suggestion from a submitted written answer to begin lecturer review.</span></div>';return;}
  const visible=filteredRows(reviews);if(!visible.length){host.innerHTML='<div class="ai-empty"><i class="fas fa-filter"></i><strong>No records match these filters</strong><span>Change or clear the filters to see more marking records.</span></div>';return;}
  host.innerHTML=visible.map(r=>{
   const flags=Array.isArray(r.flags)?r.flags:[];
   const state=r.status==='approved'?'Approved':r.status==='rejected'?'Rejected':flags.length?'Needs attention':'Ready for review';
   const criteria=Array.isArray(r.criterion_scores)?r.criterion_scores.map(x=>'<div class="ai-criterion"><span>'+esc(x.criterion||'Criterion')+'</span><strong>'+esc(x.marks_awarded??'—')+' / '+esc(x.max_marks??'—')+'</strong><small>'+esc(x.comment||'')+'</small></div>').join(''):'';
   return '<article class="ai-review-card" data-ai-item="'+esc(r.id)+'"><div class="ai-card-top"><div><span class="ai-state '+(r.status==='approved'?'approved':flags.length?'attention':'pending')+'">'+esc(state)+'</span><h4>'+esc(r.exam_label||'Examination')+'</h4><p>'+esc(r.student_label||'Student')+' · Question '+esc(r.question?.question_number||'—')+'</p></div><div class="ai-score"><strong>'+esc(r.suggested_marks)+' / '+esc(r.maximum_marks)+'</strong><small>AI suggestion</small></div></div><p class="ai-question">'+esc(r.question?.question_text||'Written question')+'</p><div class="ai-answer">'+esc(r.answer||'Answer not available')+'</div><div class="ai-metrics"><span>Confidence: '+Math.round(Number(r.confidence||0)*100)+'% (AI estimate)</span><span>'+esc(r.status||'pending')+'</span></div>'+(flags.length?'<div class="ai-flags"><strong><i class="fas fa-triangle-exclamation"></i> Human review flags</strong><p>'+flags.map(esc).join(' · ')+'</p></div>':'')+'<div class="ai-criteria">'+criteria+'</div><div class="ai-rationale"><strong>AI rationale</strong><p>'+esc(r.rationale_summary||'No rationale provided')+'</p><strong>Suggested feedback</strong><p>'+esc(r.feedback||'—')+'</p></div>'+(r.status==='approved'||r.status==='rejected'?'<div class="ai-final-status">Lecturer decision: '+esc(state)+(r.approved_marks!=null?' · '+esc(r.approved_marks)+' marks':'')+'</div>'+(r.status==='approved'?'<div class="ai-review-actions"><button type="button" class="ai-refresh" data-ai-view-results data-ai-exam="'+esc(r.exam_id)+'"><i class="fas fa-chart-line"></i> View this result in Results</button><button type="button" class="ai-approve" data-ai-reopen="'+esc(r.id)+'"><i class="fas fa-rotate"></i> Re-mark this answer</button></div>':''):'<div class="ai-edit-grid"><label>Lecturer-approved mark<input type="number" min="0" max="'+esc(r.maximum_marks)+'" step="1" value="'+esc(r.suggested_marks)+'" data-ai-marks></label><label>Lecturer feedback<textarea rows="2" data-ai-feedback>'+esc(r.feedback||'')+'</textarea></label></div><div class="ai-review-actions"><button type="button" class="ai-approve" data-ai-approve="'+esc(r.id)+'"><i class="fas fa-check"></i> Approve &amp; save official mark</button><button type="button" class="ai-reject" data-ai-reject="'+esc(r.id)+'">Reject suggestion</button></div>')+'</article>';
  }).join('');
 }
 async function openApprovedResult(examId){
  if(typeof window.switchTab==='function')window.switchTab('results');
  const status=$('aiMarkingStatus');if(status)status.textContent='Opening the official Results page…';
  try{
   if(typeof window.loadResults==='function')await window.loadResults();
   const filter=$('resultExamFilter');
   if(filter&&examId){filter.value=String(examId);if(typeof window.applyLecturerResultFilters==='function')window.applyLecturerResultFilters();}
   document.getElementById('results')?.scrollIntoView({behavior:'smooth',block:'start'});
   notify('Official Results page opened. Approved marks are shown in the lecturer results register.','success');
  }catch(e){console.error('Could not open approved result:',e);notify('Results page could not refresh: '+(e.message||e),'error');}
 }
 async function decide(id,action,button){
  const card=button.closest('[data-ai-item]');if(!card||busy)return;
  busy=true;button.disabled=true;
  try{
   let body={action,item_id:id};
   if(action==='approve'){
    const marks=Number(card.querySelector('[data-ai-marks]')?.value);
    const feedback=card.querySelector('[data-ai-feedback]')?.value||'';
    body={...body,marks,feedback};
    if(!Number.isInteger(marks)||marks<0||marks>Number(reviews.find(x=>x.id===id)?.maximum_marks)){throw new Error('Enter a whole-number mark within the maximum marks.');}
    if(!confirm('Approve '+marks+' mark(s) for this answer? This saves the official lecturer grade but does not release results to students.'))return;
   }else{
    const note=prompt('Reason for rejecting this AI suggestion (optional):')||'';
    body.note=note;
    if(!confirm('Reject this AI marking suggestion?'))return;
   }
   const {data,error}=await client.functions.invoke('ai-marking-review',{body});
   if(error)throw error;if(!data?.success)throw new Error(data?.error||'The review decision was not saved');
   notify(action==='approve'?'Lecturer-approved marks saved. Results are not released.':'AI suggestion rejected.','success');
   await Promise.all([loadReviews(),loadCandidates()]);
  }catch(e){console.error(e);notify(e.message||'Unable to save lecturer decision','error');button.disabled=false;}
  finally{busy=false;}
 }
 document.addEventListener('click',e=>{
  const gen=e.target.closest('[data-ai-generate]');if(gen){generate(gen.dataset.aiGenerate,gen);return;}
  const approve=e.target.closest('[data-ai-approve]');if(approve){decide(approve.dataset.aiApprove,'approve',approve);return;}
  const reject=e.target.closest('[data-ai-reject]');if(reject){decide(reject.dataset.aiReject,'reject',reject);return;}
  const reopen=e.target.closest('[data-ai-reopen]');if(reopen){
   if(!confirm('Reopen this approved answer for re-marking? The current official mark remains in Results until you approve the revised mark.'))return;
   reopen.disabled=true;
   client.functions.invoke('ai-marking-review',{body:{action:'reopen',item_id:reopen.dataset.aiReopen}}).then(({data,error})=>{
    if(error)throw error;if(!data?.success)throw new Error(data?.error||'Could not reopen answer');
    notify('Answer reopened. You can now revise the mark and approve it again.','success');
    return loadReviews();
   }).catch(err=>{console.error(err);notify(err.message||'Could not reopen answer','error');reopen.disabled=false;});
   return;
  }
  const view=e.target.closest('[data-ai-view-results]');if(view){openApprovedResult(view.dataset.aiExam);return;}
  const openResults=e.target.closest('[data-ai-open-results]');if(openResults){openApprovedResult('');return;}
 });
 document.addEventListener('DOMContentLoaded',()=>{
  if(!$('aiMarkingCentre'))return;
  $('aiMarkingRefresh')?.addEventListener('click',()=>Promise.all([loadCandidates(),loadReviews()]));
  $('aiMarkingRefreshCandidates')?.addEventListener('click',loadCandidates);
  $('aiMarkingRefreshReviews')?.addEventListener('click',loadReviews);
  ['aiFilterIntakeYear','aiFilterExam','aiFilterClass','aiFilterStatus'].forEach(id=>$(id)?.addEventListener('change',()=>{renderCandidates();renderReviews();}));
  $('aiFilterSearch')?.addEventListener('input',()=>{renderCandidates();renderReviews();});
  $('aiClearFilters')?.addEventListener('click',()=>{['aiFilterIntakeYear','aiFilterExam','aiFilterClass','aiFilterStatus','aiFilterSearch'].forEach(id=>{const el=$(id);if(el)el.value='';});renderCandidates();renderReviews();});
  $('aiMarkingRefreshOverview')?.addEventListener('click',()=>Promise.all([loadCandidates(),loadReviews()]));
  $('aiMarkingExport')?.addEventListener('click',exportMarkingList);
  const original=window.switchTab;
  if(typeof original==='function'&&!original.__aiMarkingHooked){
   const wrapped=function(tab){const result=original.apply(this,arguments);if(tab==='aiMarking'){setTimeout(()=>Promise.all([loadCandidates(),loadReviews()]),80);}return result;};
   wrapped.__aiMarkingHooked=true;window.switchTab=wrapped;
  }
  boot();
 });
})();