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
   let q=client.from('exams').select('id,exam_name,title,created_by,created_by_actor,institution_id').eq('institution_id',profile.institution_id).order('id',{ascending:false}).limit(150);
   const {data:exams,error}=await q;if(error)throw error;
   const privileged=['institution_admin','super_admin','superadmin'].includes(String(profile.role).toLowerCase());
   const mine=(exams||[]).filter(e=>privileged||String(e.created_by||'')===profile.user_id||String(e.created_by_actor||'')===profile.user_id);
   if(!mine.length){candidates=[];renderCandidates();setStatus('No examinations assigned to this account were found.');return;}
   const examIds=mine.map(e=>e.id);
   const [{data:attempts,error:ae},{data:questions,error:qe}]=await Promise.all([
    client.from('exam_attempts').select('id,exam_id,student_id,status,submitted_at,institution_id').in('exam_id',examIds).in('status',['submitted','SUBMITTED','Submitted']).eq('institution_id',profile.institution_id).order('submitted_at',{ascending:false}).limit(800),
    client.from('exam_questions').select('id,exam_id,question_number,question_text,question_type,marks,created_by,lecturer_id,institution_id').in('exam_id',examIds).eq('institution_id',profile.institution_id)
   ]);
   if(ae)throw ae;if(qe)throw qe;
   const qs=(questions||[]).filter(q=>written.includes(String(q.question_type||'').toLowerCase())&&(privileged||String(q.created_by||'')===profile.user_id||String(q.lecturer_id||'')===profile.user_id||mine.some(e=>e.id===q.exam_id&&(String(e.created_by||'')===profile.user_id||String(e.created_by_actor||'')===profile.user_id))));
   if(!attempts?.length||!qs.length){candidates=[];renderCandidates();setStatus('No submitted SAQ/LAQ answers are waiting for AI marking.');return;}
   const aIds=attempts.map(a=>a.id),qIds=qs.map(q=>q.id),studentIds=[...new Set(attempts.map(a=>String(a.student_id)))];
   const [{data:answers,error:ansErr},{data:drafts,error:draftErr},{data:students}]=await Promise.all([
    client.from('exam_answers').select('exam_id,question_id,student_id,selected_answer').in('exam_id',examIds).in('question_id',qIds),
    client.from('exam_attempt_answer_drafts').select('attempt_id,exam_id,question_id,student_id,answer,institution_id').in('attempt_id',attempts.map(a=>a.id)).in('question_id',qIds).eq('institution_id',profile.institution_id),
    client.from('consolidated_user_profiles_table').select('user_id,full_name,student_id,admission_number').in('user_id',studentIds)
   ]);
   if(ansErr)throw ansErr;if(draftErr)throw draftErr;
   const examMap=new Map(mine.map(e=>[String(e.id),e])),studentMap=new Map((students||[]).map(s=>[String(s.user_id),s]));
   const answerMap=new Map((answers||[]).map(a=>[String(a.exam_id)+'|'+a.question_id+'|'+String(a.student_id),a]));
   const draftMap=new Map((drafts||[]).map(d=>[String(d.attempt_id)+'|'+d.question_id,d]));
   candidates=[];
   for(const q of qs){
    for(const a of attempts.filter(x=>String(x.exam_id)===String(q.exam_id))){
     const savedAnswer=answerMap.get(String(q.exam_id)+'|'+q.id+'|'+String(a.student_id));
     const draft=draftMap.get(String(a.id)+'|'+q.id);
     const answerText=String(savedAnswer?.selected_answer||draft?.answer||'').trim();
     if(!answerText)continue;
     const ex=examMap.get(String(q.exam_id)),student=studentMap.get(String(a.student_id))||{};
     candidates.push({key:a.id+'|'+q.id,exam_id:q.exam_id,attempt_id:a.id,question_id:q.id,student_id:a.student_id,
      student:student.full_name||student.student_id||student.admission_number||'Student',exam:ex?.exam_name||ex?.title||('Exam '+q.exam_id),
      question_number:q.question_number,question:q.question_text,type:q.question_type,marks:q.marks,answer:answerText,answer_source:savedAnswer?'exam_answers':'submitted_draft'});
    }
   }
   const alreadyReviewed=new Set(reviews.map(r=>String(r.attempt_id)+'|'+String(r.question_id)));
   candidates=candidates.filter(c=>!alreadyReviewed.has(String(c.attempt_id)+'|'+String(c.question_id))).slice(0,250);renderCandidates();
   setStatus(candidates.length+' submitted written answer(s) available for AI-assisted marking.');
  }catch(e){console.error('AI marking candidate load failed',e);host.innerHTML='<div class="ai-empty ai-error">Could not load submitted answers: '+esc(e.message||e)+'</div>';setStatus('Check lecturer access to submitted exam answers.',true);}
 }
 function renderCandidates(){
  const host=$('aiMarkingCandidates'),count=$('aiCandidateCount');if(!host)return;
  if(count)count.textContent=String(candidates.length);
  if(!candidates.length){host.innerHTML='<div class="ai-empty"><i class="fas fa-inbox"></i><strong>No unmarked written answers found</strong><span>Submitted SAQ/LAQ responses assigned to your account will appear here.</span></div>';return;}
  host.innerHTML=candidates.map(c=>'<article class="ai-candidate"><div class="ai-card-top"><div><span class="ai-type">'+esc(String(c.type).toUpperCase())+'</span><h4>'+esc(c.exam)+'</h4><p>'+esc(c.student)+' · Question '+esc(c.question_number||'—')+'</p></div><span class="ai-max">'+esc(c.marks)+' marks</span></div><p class="ai-question">'+esc(c.question)+'</p><div class="ai-answer">'+esc(c.answer)+'</div><button class="ai-primary" type="button" data-ai-generate="'+esc(c.key)+'"><i class="fas fa-wand-magic-sparkles"></i> Generate AI suggestion</button></article>').join('');
 }
 async function generate(key,button){
  const c=candidates.find(x=>x.key===key);if(!c||busy)return;
  busy=true;button.disabled=true;button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Gemini is assessing…';
  setStatus('Sending the submitted answer and marking guidance to Gemini. No official grade will be changed.');
  try{
   const {data,error}=await client.functions.invoke('ai-mark-exam-attempt',{body:{exam_id:c.exam_id,attempt_id:c.attempt_id,question_id:c.question_id}});
   if(error)throw new Error(error.message||'AI marking request failed');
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
   const reviewedKeys=new Set(reviews.map(r=>String(r.attempt_id)+'|'+String(r.question_id)));
   candidates=candidates.filter(c=>!reviewedKeys.has(String(c.attempt_id)+'|'+String(c.question_id)));renderCandidates();renderReviews();
   const pending=reviews.filter(x=>!['approved','rejected'].includes(x.status)).length;
   const el=$('aiReviewCount');if(el)el.textContent=String(pending);
  }catch(e){console.error(e);host.innerHTML='<div class="ai-empty ai-error">Review queue unavailable: '+esc(e.message||e)+'</div>';}
 }
 function renderReviews(){
  const host=$('aiMarkingReviews');if(!host)return;
  if(!reviews.length){host.innerHTML='<div class="ai-empty"><i class="fas fa-clipboard-check"></i><strong>No AI suggestions yet</strong><span>Generate a suggestion from a submitted written answer to begin lecturer review.</span></div>';return;}
  host.innerHTML=reviews.map(r=>{
   const flags=Array.isArray(r.flags)?r.flags:[];
   const state=r.status==='approved'?'Approved':r.status==='rejected'?'Rejected':flags.length?'Needs attention':'Ready for review';
   const criteria=Array.isArray(r.criterion_scores)?r.criterion_scores.map(x=>'<div class="ai-criterion"><span>'+esc(x.criterion||'Criterion')+'</span><strong>'+esc(x.marks_awarded??'—')+' / '+esc(x.max_marks??'—')+'</strong><small>'+esc(x.comment||'')+'</small></div>').join(''):'';
   return '<article class="ai-review-card" data-ai-item="'+esc(r.id)+'"><div class="ai-card-top"><div><span class="ai-state '+(r.status==='approved'?'approved':flags.length?'attention':'pending')+'">'+esc(state)+'</span><h4>'+esc(r.exam_label||'Examination')+'</h4><p>'+esc(r.student_label||'Student')+' · Question '+esc(r.question?.question_number||'—')+'</p></div><div class="ai-score"><strong>'+esc(r.suggested_marks)+' / '+esc(r.maximum_marks)+'</strong><small>AI suggestion</small></div></div><p class="ai-question">'+esc(r.question?.question_text||'Written question')+'</p><div class="ai-answer">'+esc(r.answer||'Answer not available')+'</div><div class="ai-metrics"><span>Confidence: '+Math.round(Number(r.confidence||0)*100)+'% (AI estimate)</span><span>'+esc(r.status||'pending')+'</span></div>'+(flags.length?'<div class="ai-flags"><strong><i class="fas fa-triangle-exclamation"></i> Human review flags</strong><p>'+flags.map(esc).join(' · ')+'</p></div>':'')+'<div class="ai-criteria">'+criteria+'</div><div class="ai-rationale"><strong>AI rationale</strong><p>'+esc(r.rationale_summary||'No rationale provided')+'</p><strong>Suggested feedback</strong><p>'+esc(r.feedback||'—')+'</p></div>'+(r.status==='approved'||r.status==='rejected'?'<div class="ai-final-status">Lecturer decision: '+esc(state)+(r.approved_marks!=null?' · '+esc(r.approved_marks)+' marks':'')+'</div>'+(r.status==='approved'?'<div class="ai-review-actions"><button type="button" class="ai-refresh" data-ai-view-results data-ai-exam="'+esc(r.exam_id)+'"><i class="fas fa-chart-line"></i> View this result in Results</button></div>':''):'<div class="ai-edit-grid"><label>Lecturer-approved mark<input type="number" min="0" max="'+esc(r.maximum_marks)+'" step="1" value="'+esc(r.suggested_marks)+'" data-ai-marks></label><label>Lecturer feedback<textarea rows="2" data-ai-feedback>'+esc(r.feedback||'')+'</textarea></label></div><div class="ai-review-actions"><button type="button" class="ai-approve" data-ai-approve="'+esc(r.id)+'"><i class="fas fa-check"></i> Approve &amp; save official mark</button><button type="button" class="ai-reject" data-ai-reject="'+esc(r.id)+'">Reject suggestion</button></div>')+'</article>';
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
  const view=e.target.closest('[data-ai-view-results]');if(view){openApprovedResult(view.dataset.aiExam);return;}
  const openResults=e.target.closest('[data-ai-open-results]');if(openResults){openApprovedResult('');return;}
 });
 document.addEventListener('DOMContentLoaded',()=>{
  if(!$('aiMarkingCentre'))return;
  $('aiMarkingRefresh')?.addEventListener('click',()=>Promise.all([loadCandidates(),loadReviews()]));
  $('aiMarkingRefreshCandidates')?.addEventListener('click',loadCandidates);
  $('aiMarkingRefreshReviews')?.addEventListener('click',loadReviews);
  const original=window.switchTab;
  if(typeof original==='function'&&!original.__aiMarkingHooked){
   const wrapped=function(tab){const result=original.apply(this,arguments);if(tab==='aiMarking'){setTimeout(()=>Promise.all([loadCandidates(),loadReviews()]),80);}return result;};
   wrapped.__aiMarkingHooked=true;window.switchTab=wrapped;
  }
  boot();
 });
})();