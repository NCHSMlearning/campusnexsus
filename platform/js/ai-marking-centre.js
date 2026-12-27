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
  if(ue||!user){setStatus('Your examination staff session has expired. Sign in again.',true);return;}
  const {data:p,error:pe}=await client.from('consolidated_user_profiles_table').select('user_id,role,status,login_enabled,institution_id,full_name').eq('user_id',user.id).maybeSingle();
  if(pe||!p){setStatus('Unable to verify your examination staff profile: '+(pe?.message||'profile not found'),true);return;}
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
   }).slice(0,1000);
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
 function groupByAttempt(rows){
  const map=new Map();
  rows.forEach(r=>{const key=String(r.attempt_id);if(!map.has(key))map.set(key,[]);map.get(key).push(r);});
  return [...map.entries()].map(([attempt_id,items])=>({attempt_id,items,first:items[0]}));
 }
 function renderCandidates(){
  const host=$('aiMarkingCandidates'),count=$('aiCandidateCount');if(!host)return;
  const visible=filteredRows(candidates),groups=groupByAttempt(visible);
  if(count)count.textContent=String(visible.length)+' / '+String(candidates.length)+' questions · '+groups.length+' student attempts';
  if(!groups.length){host.innerHTML='<div class="ai-empty"><i class="fas fa-inbox"></i><strong>No submitted student answers found</strong><span>Submitted SAQ/LAQ responses assigned to your account will appear here.</span></div>';return;}
  host.innerHTML=groups.map(g=>{
   const f=g.first,answered=g.items.filter(x=>x.has_answer!==false&&String(x.answer||'').trim()),unanswered=g.items.length-answered.length;
   const marked=answered.filter(x=>x.officially_marked||x.ai_status==='approved').length;
   const eligible=answered.filter(x=>!x.officially_marked&&!x.ai_item_id&&!x.ai_status).length;
   const pending=answered.length-marked;
   const manualEligible=answered.filter(x=>!x.officially_marked).length;
   const list=g.items.slice().sort((x,y)=>Number(x.question_number)-Number(y.question_number)).map(q=>'<div class="ai-student-q"><span>Q'+esc(q.question_number||'—')+' · '+esc(q.type)+'</span><strong>'+(!q.has_answer?'Not answered':q.officially_marked?'Official mark saved':q.ai_status==='approved'?'Lecturer approved':q.ai_item_id?'AI suggestion saved · review pending':'Ready for AI')+'</strong></div>').join('');
   const actionLabel=eligible?'AI mark remaining '+eligible+' question'+(eligible===1?'':'s'):pending?'Open lecturer review queue':'All answered questions already marked';
   return '<article class="ai-student-batch"><div class="ai-student-head"><div class="ai-student-avatar"><i class="fas fa-user-graduate"></i></div><div class="ai-student-identity"><h4>'+esc(f.student||'Student')+'</h4><p>'+esc(f.exam||'Examination')+' · '+esc(f.program||f.exam_program||'Programme')+' · '+esc(f.class_name||f.exam_class||'Class not set')+'</p><small>Intake '+esc(f.intake_year||'Not recorded')+' · '+esc(f.intake_month||'')+'</small></div><span class="ai-batch-state">'+(eligible?'Awaiting AI marking':pending?'Review saved marks':'Completed')+'</span></div><div class="ai-student-stats"><div><strong>'+g.items.length+'</strong><span>Assigned written</span></div><div><strong>'+answered.length+'</strong><span>Answered</span></div><div><strong>'+unanswered+'</strong><span>Unanswered</span></div><div><strong>'+marked+'</strong><span>Officially marked</span></div></div><div class="ai-batch-progress"><span style="width:'+(g.items.length?Math.round(answered.length/g.items.length*100):0)+'%"></span></div><div class="ai-batch-actions"><button type="button" class="ai-primary" data-ai-batch="'+esc(g.attempt_id)+'" '+(!eligible?'disabled':'')+'><i class="fas fa-wand-magic-sparkles"></i> '+esc(actionLabel)+'</button><button type="button" class="ai-manual-open" data-ai-manual-attempt="'+esc(g.attempt_id)+'" '+(!manualEligible?'disabled':'')+'><i class="fas fa-pen-to-square"></i> Manual mark ('+manualEligible+')</button></div><details class="ai-student-details"><summary>View all '+g.items.length+' questions and marking status</summary><div class="ai-student-question-list">'+list+'</div></details></article>';
  }).join('');
 }
 async function readFunctionError(error){
  let detail='';
  try{const response=error?.context;if(response&&typeof response.clone==='function'){const payload=await response.clone().json();detail=[payload.error,payload.details,payload.provider_status?'Provider HTTP '+payload.provider_status:'',Array.isArray(payload.attempted_models)?'Tried '+payload.attempted_models.join(', '):'',payload.retryable?'Safe to retry this batch.':''].filter(Boolean).join(' — ');}else if(response&&typeof response==='object'){detail=[response.error,response.details,response.provider_status?'Provider HTTP '+response.provider_status:''].filter(Boolean).join(' — ');}}catch(_){}
  return detail||error?.message||'AI marking request failed. Check Supabase Edge Function logs for the request details.';
 }
 async function generateBatch(attemptId,button){
  if(busy)return;
  const studentRows=candidates.filter(x=>String(x.attempt_id)===String(attemptId)&&x.has_answer!==false&&String(x.answer||'').trim());
  const rows=studentRows.filter(x=>!x.officially_marked&&!x.ai_item_id&&!x.ai_status);
  if(!rows.length){notify('No new questions need AI marking. Existing suggestions are in the lecturer review queue and official marks were left unchanged.','info');return;}
  if(!confirm('Run AI marking for '+rows.length+' written answers for '+(rows[0].student||'this student')+'? Existing official marks remain unchanged until lecturer approval.'))return;
  busy=true;button.disabled=true;const original=button.innerHTML;let completed=0,failed=[];
  const chunks=[];for(let i=0;i<rows.length;i+=10)chunks.push(rows.slice(i,i+10));
  const startedAt=Date.now();
  button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Sending '+rows.length+' answers to AI provider…';
  setStatus('Sending '+rows.length+' answered questions for AI assessment. This can take a short while; keep this page open.');
  const progressTimer=setInterval(()=>{
   const seconds=Math.floor((Date.now()-startedAt)/1000);
   button.innerHTML='<i class="fas fa-spinner fa-spin"></i> AI marking · '+seconds+'s';
   setStatus('AI provider is assessing '+rows.length+' answers. '+seconds+' seconds elapsed; saved suggestions and official marks remain safe.');
  },1000);
  try{
   let next=0;
   const worker=async()=>{while(next<chunks.length){const index=next++,chunk=chunks[index];try{
    const {data,error}=await client.functions.invoke('ai-mark-exam-attempt',{body:{exam_id:chunk[0].exam_id,attempt_id:attemptId,question_ids:chunk.map(x=>x.question_id)}});
    if(error)throw new Error(await readFunctionError(error));
    if(!data?.success)throw new Error(data?.error||'Batch marking failed');
    completed+=Number(data.processed_items??chunk.length);
   }catch(err){failed.push({questions:chunk.length,message:err.message||String(err)});}
   button.innerHTML=failed.length?'<i class="fas fa-exclamation-triangle"></i> '+completed+' / '+rows.length+' done · '+failed.length+' retry':'<i class="fas fa-spinner fa-spin"></i> '+completed+' / '+rows.length+' processed';
   setStatus('AI batch progress: '+completed+' of '+rows.length+' questions completed · '+failed.length+' failed chunk(s). Failed answers are not counted as processed.');
   }};
   await worker();
   await Promise.all([loadCandidates(),loadReviews()]);
   if(failed.length){notify(failed.length+' batch(es) failed. Retry the student batch; successful suggestions have been retained. '+failed.map(x=>x.message).join(' | '),'error');setStatus('AI marking partially completed: '+completed+' of '+rows.length+' questions saved. '+failed.map(x=>x.message).join(' | ')+'. Retry only the failed questions; existing suggestions are retained.',true);}
   else{notify('AI marking completed for '+rows.length+' written answers. Open the review workspace to inspect every question.','success');setStatus('AI marking completed for '+rows.length+' questions. Lecturer review is now required.');}
  }catch(e){console.error(e);notify(e.message||'AI batch marking failed','error');setStatus(e.message||'AI batch marking failed.',true);}
  finally{clearInterval(progressTimer);busy=false;button.disabled=false;button.innerHTML=original;}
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
  const visible=filteredRows(reviews);
  if(!visible.length){host.innerHTML='<div class="ai-empty"><i class="fas fa-clipboard-check"></i><strong>No AI suggestions to review</strong><span>Run a student batch to generate question-level suggestions.</span></div>';return;}
  host.innerHTML=groupByAttempt(visible).map(g=>{
   const f=g.first,pending=g.items.filter(r=>!['approved','rejected'].includes(r.status));
   const cards=g.items.map(r=>{
    const flags=Array.isArray(r.flags)?r.flags:[],state=r.status==='approved'?'Approved':r.status==='rejected'?'Rejected':flags.length?'Needs attention':'Ready for review';
    const criteria=Array.isArray(r.criterion_scores)?r.criterion_scores.map(x=>'<div class="ai-criterion"><span>'+esc(x.criterion||'Criterion')+'</span><strong>'+esc(x.marks_awarded??'—')+' / '+esc(x.max_marks??'—')+'</strong><small>'+esc(x.comment||'')+'</small></div>').join(''):'';
    const final=r.status==='approved'||r.status==='rejected';
    return '<article class="ai-review-card" data-ai-item="'+esc(r.id)+'"><div class="ai-card-top"><div><span class="ai-state '+(r.status==='approved'?'approved':flags.length?'attention':'pending')+'">'+esc(state)+'</span><h4>'+esc(r.exam_label||'Examination')+' · Q'+esc(r.question?.question_number||'—')+'</h4><p>'+esc(r.student_label||'Student')+'</p></div><div class="ai-score"><strong>'+esc(r.suggested_marks)+' / '+esc(r.maximum_marks)+'</strong><small>AI suggestion</small></div></div><p class="ai-question">'+esc(r.question?.question_text||'Written question')+'</p><div class="ai-answer">'+esc(r.answer||'Answer not available')+'</div><div class="ai-metrics"><span>Confidence: '+Math.round(Number(r.confidence||0)*100)+'% · AI estimate</span><span>'+esc(r.status||'pending')+'</span></div>'+(flags.length?'<div class="ai-flags"><strong><i class="fas fa-triangle-exclamation"></i> Human review flags</strong><p>'+flags.map(esc).join(' · ')+'</p></div>':'')+'<div class="ai-criteria">'+criteria+'</div><div class="ai-rationale"><strong>AI rationale</strong><p>'+esc(r.rationale_summary||'No rationale provided')+'</p><strong>Suggested feedback</strong><p>'+esc(r.feedback||'—')+'</p></div>'+(final?'<div class="ai-final-status">Lecturer decision: '+esc(state)+(r.approved_marks!=null?' · '+esc(r.approved_marks)+' marks':'')+'</div>'+(r.status==='approved'?'<div class="ai-review-actions"><button type="button" class="ai-refresh" data-ai-view-results data-ai-exam="'+esc(r.exam_id)+'">View Results</button><button type="button" class="ai-approve" data-ai-reopen="'+esc(r.id)+'">Re-mark this answer</button></div>':''):'<div class="ai-edit-grid"><label>Lecturer final mark<input type="number" min="0" max="'+esc(r.maximum_marks)+'" step="1" value="'+esc(r.suggested_marks)+'" data-ai-marks></label><label>Lecturer feedback<textarea rows="2" data-ai-feedback>'+esc(r.feedback||'')+'</textarea></label></div>')+'</article>';
   }).join('');
   const batchButton=pending.length?'<div class="ai-student-finalise"><div><strong>'+pending.length+' question(s) awaiting lecturer final marks</strong><small>Review and edit each question above, then submit this student’s marks together.</small></div><button type="button" class="ai-approve" data-ai-batch-approve="'+esc(g.attempt_id)+'"><i class="fas fa-check-double"></i> Submit '+pending.length+' final marks</button></div>':'<div class="ai-final-status">All displayed questions have a lecturer decision.</div>';
   return '<section class="ai-review-student"><header><div><h3>'+esc(f.student_label||'Student')+'</h3><p>'+esc(f.exam_label||'Examination')+' · '+g.items.length+' AI-marked question(s)</p></div><span class="ai-batch-state">'+pending.length+' awaiting finalisation</span></header>'+cards+batchButton+'</section>';
  }).join('');
 }
 function openManualMarking(attemptId){
  const modal=$("aiManualMarkModal"),host=$("aiManualMarkBody");
  if(!modal||!host)return;
  const rows=candidates.filter(x=>String(x.attempt_id)===String(attemptId)&&x.has_answer!==false&&String(x.answer||"").trim()&&!x.officially_marked);
  if(!rows.length){notify("There are no unmarked submitted written answers in this attempt.","info");return;}
  const first=rows[0];modal.dataset.examId=String(first.exam_id);modal.dataset.attemptId=String(attemptId);
  const rubricText=q=>q.marking_rubric?(typeof q.marking_rubric==="string"?q.marking_rubric:JSON.stringify(q.marking_rubric,null,2)):(q.marking_key||"No marking rubric has been configured. Apply the question's published marking guidance and record your rationale.");
  host.innerHTML=rows.slice().sort((a,b)=>Number(a.question_number)-Number(b.question_number)).map(q=>{
   const rubric=rubricText(q);
   const suggestion=q.ai_suggested_marks!=null?'<span class="ai-manual-aihint">AI suggestion available: '+esc(q.ai_suggested_marks)+' / '+esc(q.marks)+' · optional reference only</span>':'';
   return '<article class="ai-manual-question" data-manual-question="'+esc(q.question_id)+'"><header><div><span>QUESTION '+esc(q.question_number||"—")+' · '+esc(q.type||"Written")+'</span><h4>'+esc(q.question||"Written question")+'</h4></div><strong>Maximum '+esc(q.marks)+'</strong></header><div class="ai-manual-answer"><label>STUDENT RESPONSE</label><p>'+esc(q.answer||"No saved response")+'</p></div><details class="ai-manual-rubric" open><summary><i class="fas fa-list-check"></i> Lecturer marking rubric / answer key</summary><pre>'+esc(rubric)+'</pre></details>'+suggestion+'<div class="ai-manual-inputs"><label>Marks awarded<input type="number" min="0" max="'+esc(q.marks)+'" step="1" required inputmode="numeric" data-manual-marks placeholder="0 – '+esc(q.marks)+'"></label><label>Lecturer feedback / rationale<textarea rows="2" maxlength="4000" data-manual-feedback placeholder="Explain the marks awarded, accepted alternatives or areas to improve…"></textarea></label></div></article>';
  }).join("");
  const title=$("aiManualMarkTitle");if(title)title.textContent=(first.student||"Student")+" · "+(first.exam||"Examination");
  const subtitle=$("aiManualMarkSubtitle");if(subtitle)subtitle.textContent=rows.length+" answered written question(s) · manual marking · AI is optional";
  modal.hidden=false;modal.setAttribute("aria-hidden","false");document.body.classList.add("ai-manual-modal-open");
  $("aiManualMarkBody")?.querySelector("[data-manual-marks]")?.focus();
 }
 function closeManualMarking(){
  const modal=$("aiManualMarkModal");if(!modal)return;
  modal.hidden=true;modal.setAttribute("aria-hidden","true");document.body.classList.remove("ai-manual-modal-open");
 }
 async function submitManualMarking(button){
  if(busy)return;
  const modal=$("aiManualMarkModal");if(!modal)return;
  const rows=[...modal.querySelectorAll("[data-manual-question]")];
  const items=rows.map(card=>({question_id:card.dataset.manualQuestion,marks:Number(card.querySelector("[data-manual-marks]")?.value),feedback:card.querySelector("[data-manual-feedback]")?.value||""}));
  for(let i=0;i<items.length;i++){
   const max=Number(rows[i].querySelector("[data-manual-marks]")?.max);
   if(!rows[i].querySelector("[data-manual-marks]")?.value?.trim()||!Number.isInteger(items[i].marks)||items[i].marks<0||items[i].marks>max){notify("Enter a whole-number mark between 0 and the maximum for every question. Blank marks are not accepted.","error");rows[i].querySelector("[data-manual-marks]")?.focus();return;}
  }
  if(!confirm("Save "+items.length+" manually awarded question marks? This will record official lecturer marks. Examination result approval and publication remain separate."))return;
  busy=true;button.disabled=true;const original=button.innerHTML;button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Saving marks…';
  try{
   const {data,error}=await client.functions.invoke("ai-marking-review",{body:{action:"manual_batch",exam_id:Number(modal.dataset.examId),attempt_id:modal.dataset.attemptId,items}});
   if(error)throw new Error(await readFunctionError(error));
   if(!data?.success)throw new Error(data?.error||"Manual marks were not saved.");
   closeManualMarking();notify(data.message||"Manual marks saved successfully.","success");
   await Promise.all([loadCandidates(),loadReviews()]);
  }catch(e){console.error("Manual marking failed",e);notify(e.message||"Could not save manual marks.","error");}
  finally{busy=false;button.disabled=false;button.innerHTML=original;}
 }
 async function decideBatch(attemptId,button){
  if(busy)return;
  const section=button.closest('.ai-review-student');if(!section)return;
  const cards=[...section.querySelectorAll('[data-ai-item]')].filter(card=>card.querySelector('[data-ai-marks]'));
  if(!cards.length){notify('There are no pending marks to submit.','info');return;}
  const items=cards.map(card=>({item_id:card.dataset.aiItem,marks:Number(card.querySelector('[data-ai-marks]').value),feedback:card.querySelector('[data-ai-feedback]')?.value||''}));
  if(items.some(x=>!Number.isInteger(x.marks)||x.marks<0)){notify('Check every lecturer mark. Marks must be whole numbers within the question maximum.','error');return;}
  if(!confirm('Submit '+items.length+' lecturer-reviewed question marks for this student? This saves official marks but does not approve or release the final examination result.'))return;
  busy=true;button.disabled=true;
  try{
   const {data,error}=await client.functions.invoke('ai-marking-review',{body:{action:'approve_batch',items}});
   if(error)throw new Error(await readFunctionError(error));
   if(!data?.success)throw new Error(data?.error||'Could not save final marks');
   notify(data.message||'Student question marks saved. Result approval and release remain separate.','success');
   await Promise.all([loadReviews(),loadCandidates()]);
  }catch(e){console.error(e);notify(e.message||'Unable to submit final marks','error');button.disabled=false;}
  finally{busy=false;}
 }
 async function openApprovedResult(examId){
  const adminDashboard=!!$('assessmentApprovals')&&!$('results');
  const target=adminDashboard?'students':'results';
  if(typeof window.switchTab==='function')window.switchTab(target);
  const status=$('aiMarkingStatus');if(status)status.textContent='Opening the official results and approval workspace…';
  try{
   if(!adminDashboard&&typeof window.loadResults==='function')await window.loadResults();
   const filter=$(adminDashboard?'studentExamFilter':'resultExamFilter');
   if(filter&&examId){filter.value=String(examId);filter.dispatchEvent(new Event('change',{bubbles:true}));}
   document.getElementById(target)?.scrollIntoView({behavior:'smooth',block:'start'});
   notify(adminDashboard?'Official Admin Exams results workspace opened. Continue with academic approval and release.':'Official Results page opened. Approved marks remain subject to result approval and release.','success');
  }catch(e){console.error('Could not open official result workspace:',e);notify('Results workspace could not refresh: '+(e.message||e),'error');}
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
    if(!(await window.CNDialogs?.confirm({title:'Approve lecturer mark?',message:'Approve '+marks+' mark(s) for this answer? This saves the official lecturer grade but does not release results to students.',confirmLabel:'Approve marks'})))return;
   }else{
    const form=await window.CNDialogs?.form({title:'Reject AI marking suggestion',description:'You may record why this suggestion is being rejected.',fields:[{name:'note',label:'Reason (optional)',type:'textarea'}],submitLabel:'Continue'});
    if(form===null)return;
    body.note=form.note||'';
    if(!(await window.CNDialogs?.confirm({title:'Reject this AI suggestion?',message:'The suggestion will be rejected. The manual lecturer marking workflow remains available.',confirmLabel:'Reject suggestion',danger:true})))return;
   }
   const {data,error}=await client.functions.invoke('ai-marking-review',{body});
   if(error)throw error;if(!data?.success)throw new Error(data?.error||'The review decision was not saved');
   notify(action==='approve'?'Lecturer-approved marks saved. Results are not released.':'AI suggestion rejected.','success');
   await Promise.all([loadReviews(),loadCandidates()]);
  }catch(e){console.error(e);notify(e.message||'Unable to save lecturer decision','error');button.disabled=false;}
  finally{busy=false;}
 }
 document.addEventListener('click',e=>{
  const batch=e.target.closest('[data-ai-batch]');if(batch){generateBatch(batch.dataset.aiBatch,batch);return;}
  const manual=e.target.closest('[data-ai-manual-attempt]');if(manual){openManualMarking(manual.dataset.aiManualAttempt);return;}
  if(e.target.closest('[data-ai-manual-close]')){closeManualMarking();return;}
  const manualSave=e.target.closest('#aiManualMarkSubmit');if(manualSave){submitManualMarking(manualSave);return;}
  const finalise=e.target.closest('[data-ai-batch-approve]');if(finalise){decideBatch(finalise.dataset.aiBatchApprove,finalise);return;}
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
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('aiManualMarkModal')?.hidden)closeManualMarking();});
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