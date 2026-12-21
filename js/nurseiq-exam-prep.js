/* Campus Nexus NurseIQ exam-preparation pathways.
 * Uses published, institution-scoped medical_assessments; stores practice attempts
 * separately from official grades. Track matching is deliberately metadata-based.
 */
(function () {
  'use strict';
  const TRACKS = [
    { id:'nck', name:'NCK Licensing Preparation', short:'NCK', description:'Kenya-focused nursing licensing revision and clinical judgement.', terms:['nck','nursing council of kenya','kenya licensing'] },
    { id:'nclex', name:'NCLEX-RN Preparation', short:'NCLEX-RN', description:'Client needs, prioritisation, safety and clinical judgement practice.', terms:['nclex','nclex-rn','next generation nclex','ngn'] },
    { id:'fqe', name:'Foreign Qualification Examination', short:'FQE', description:'Professional knowledge and applied nursing practice revision.', terms:['fqe','foreign qualification examination','foreign-trained nurse'] }
  ];
  const state = { sb:null, profile:null, track:'nck', questions:[], index:0, answers:{}, startedAt:null, busy:false };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function client(){ return window.supabaseClient || window.db?.supabase || null; }
  function profile(){ return window.currentUserProfile || window.db?.currentUserProfile || window.currentUser || null; }
  function root(){ return document.getElementById('nurseiq-exam-prep'); }
  function trackFor(q) {
    const hay = [q.exam_track,q.exam_category,q.topic,q.curriculum,q.unit_name,q.unit_code,q.question_text].filter(Boolean).join(' ').toLowerCase();
    return TRACKS.find(t => t.terms.some(term => hay.includes(term)))?.id || null;
  }
  function renderShell(){
    const host = root(); if (!host) return;
    host.innerHTML = '<section class="niq-prep"><header><div><span class="niq-eyebrow">ADVANCED REVISION</span><h2>Professional Exam Preparation</h2><p>Focused practice pathways for nursing registration and qualification examinations.</p></div><span class="niq-live">Practice workspace</span></header><nav class="niq-tracks" aria-label="Exam preparation pathways">'+TRACKS.map(t=>'<button type="button" data-track="'+t.id+'" aria-pressed="'+(state.track===t.id)+'"><strong>'+t.short+'</strong><small>'+t.name+'</small></button>').join('')+'</nav><div class="niq-prep-body" id="niq-prep-body"><div class="niq-prep-loading">Choose a pathway and load available questions.</div></div><footer>Practice results are stored separately and do not change official academic grades.</footer></section>';
    host.querySelectorAll('[data-track]').forEach(btn=>btn.addEventListener('click',()=>{state.track=btn.dataset.track;state.questions=[];state.answers={};state.index=0;renderShell();load();}));
  }
  function renderIntro(count){
    const t=TRACKS.find(x=>x.id===state.track);
    const body=document.getElementById('niq-prep-body'); if(!body)return;
    body.innerHTML='<div class="niq-prep-intro"><div><span class="niq-eyebrow">'+t.short+' PATHWAY</span><h3>'+t.name+'</h3><p>'+t.description+'</p><p class="niq-prep-count">'+count+' published practice question(s) currently available from your institution.</p></div><button type="button" id="niq-prep-start" '+(!count?'disabled':'')+'>Start practice <i class="fas fa-arrow-right"></i></button></div><p class="niq-prep-note">Questions are sourced from approved and published NurseIQ content. An administrator or lecturer must tag content with the relevant exam pathway in its topic/curriculum metadata for it to appear here.</p>';
    document.getElementById('niq-prep-start')?.addEventListener('click',()=>{state.index=0;state.answers={};state.startedAt=new Date().toISOString();renderQuestion();});
  }
  function renderQuestion(){
    const body=document.getElementById('niq-prep-body'); const q=state.questions[state.index]; if(!body||!q)return;
    const options=['option_a','option_b','option_c','option_d'].filter(k=>q[k]).map(k=>({key:k,text:q[k]}));
    const chosen=state.answers[q.id];
    body.innerHTML='<div class="niq-prep-qhead"><button type="button" id="niq-prep-back">← Pathways</button><span>Question '+(state.index+1)+' of '+state.questions.length+'</span><span>'+Math.round((state.index+1)/state.questions.length*100)+'%</span></div><div class="niq-prep-progress"><span style="width:'+((state.index+1)/state.questions.length*100)+'%"></span></div><article class="niq-prep-question"><span class="niq-eyebrow">'+esc(q.unit_code||q.unit_name||'NURSING')+'</span><h3>'+esc(q.question_text)+'</h3><div class="niq-prep-options">'+options.map((o,i)=>'<button type="button" data-answer="'+o.key+'" class="'+(chosen===o.key?'selected':'')+'"><b>'+String.fromCharCode(65+i)+'</b><span>'+esc(o.text)+'</span></button>').join('')+'</div><div class="niq-prep-actions"><button type="button" class="niq-prep-secondary" id="niq-prep-prev" '+(state.index===0?'disabled':'')+'>Previous</button><button type="button" id="niq-prep-next" '+(!chosen?'disabled':'')+'>'+(state.index===state.questions.length-1?'Finish practice':'Next question')+'</button></div></article>';
    body.querySelectorAll('[data-answer]').forEach(btn=>btn.addEventListener('click',()=>{state.answers[q.id]=btn.dataset.answer;renderQuestion();}));
    document.getElementById('niq-prep-back')?.addEventListener('click',()=>renderIntro(state.questions.length));
    document.getElementById('niq-prep-prev')?.addEventListener('click',()=>{state.index=Math.max(0,state.index-1);renderQuestion();});
    document.getElementById('niq-prep-next')?.addEventListener('click',()=>{if(!state.answers[q.id])return;if(state.index<state.questions.length-1){state.index++;renderQuestion();}else finish();});
  }
  async function finish(){
    const total=state.questions.length;
    const correct=state.questions.filter(q=>{const selected=state.answers[q.id];const answer=String(q.correct_answer||'').trim();return selected && (selected===answer || q[selected]===answer);}).length;
    const score=Math.round(correct/Math.max(total,1)*100);
    const sb=state.sb, p=state.profile, auth=await sb.auth.getUser();
    const uid=auth.data?.user?.id;
    if(uid){
      const {error}=await sb.from('nurseiq_exam_prep_attempts').insert({user_id:uid,institution_id:p?.institution_id||window.CURRENT_INSTITUTION_ID||null,exam_track:state.track,total_questions:total,answered_questions:Object.keys(state.answers).length,correct_answers:correct,score_percent:score,answers:state.answers,completed_at:new Date().toISOString()});
      if(error) console.error('NurseIQ practice attempt save failed:',error);
    }
    const body=document.getElementById('niq-prep-body');if(!body)return;
    body.innerHTML='<div class="niq-prep-result"><span class="niq-eyebrow">PRACTICE COMPLETE</span><strong>'+score+'%</strong><h3>'+correct+' correct out of '+total+'</h3><p>'+ (score>=70?'Good progress. Review explanations and strengthen weaker areas.':'Keep practising. Review the questions and explanations before another attempt.')+'</p><button type="button" id="niq-prep-review">Review answers</button> <button type="button" class="niq-prep-secondary" id="niq-prep-again">Try again</button></div>';
    document.getElementById('niq-prep-review')?.addEventListener('click',()=>{state.index=0;renderReview();});
    document.getElementById('niq-prep-again')?.addEventListener('click',()=>{state.answers={};state.index=0;state.startedAt=new Date().toISOString();renderQuestion();});
  }
  function renderReview(){
    const body=document.getElementById('niq-prep-body');if(!body)return;
    body.innerHTML='<div class="niq-prep-review"><h3>Answer review</h3>'+state.questions.map((q,i)=>{const selected=state.answers[q.id];const answer=String(q.correct_answer||'');const correct=selected===answer||q[selected]===answer;return '<article><span class="niq-eyebrow">QUESTION '+(i+1)+' · '+(correct?'CORRECT':'REVIEW')+'</span><h4>'+esc(q.question_text)+'</h4><p><b>Your answer:</b> '+esc(selected?q[selected]||selected:'Not answered')+'</p><p><b>Correct answer:</b> '+esc(answer)+'</p><p>'+esc(q.explanation||'No explanation has been added yet.')+'</p></article>';}).join('')+'<button type="button" id="niq-prep-home">Back to pathways</button></div>';
    document.getElementById('niq-prep-home')?.addEventListener('click',()=>renderIntro(state.questions.length));
  }
  async function load(){
    const body=document.getElementById('niq-prep-body');if(!body)return;
    state.busy=true;body.innerHTML='<div class="niq-prep-loading"><i class="fas fa-circle-notch fa-spin"></i> Loading approved questions…</div>';
    try{
      state.sb=client();state.profile=profile();
      if(!state.sb)throw new Error('Database connection is not ready. Refresh the portal and try again.');
      const institution=window.CURRENT_INSTITUTION_ID||state.profile?.institution_id;
      if(!institution)throw new Error('Your institution could not be identified. Please sign in again.');
      const {data,error}=await state.sb.from('medical_assessments').select('id,unit_name,unit_code,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,topic,curriculum,exam_track').eq('institution_id',institution).eq('is_active',true).eq('is_published',true).eq('status','approved').order('updated_at',{ascending:false}).limit(500);
      if(error)throw error;
      state.questions=(data||[]).filter(q=>trackFor(q)===state.track);
      renderIntro(state.questions.length);
    }catch(e){console.error('NurseIQ exam preparation load failed:',e);body.innerHTML='<div class="niq-prep-error"><b>Unable to load this pathway</b><p>'+esc(e.message||'Please try again.')+'</p><button type="button" id="niq-prep-retry">Retry</button></div>';document.getElementById('niq-prep-retry')?.addEventListener('click',load);}
    finally{state.busy=false;}
  }
  function init(){
    const section=document.getElementById('nurseiq');if(!section||root())return;
    const host=document.createElement('div');host.id='nurseiq-exam-prep';host.className='niq-exam-prep-host';
    const anchor=section.querySelector('#studentQuestionBankContent')||section;
    anchor.insertAdjacentElement('afterend',host);
    renderShell();load();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  document.addEventListener('supabaseReady',init);
  document.addEventListener('studentProfileReady',init);
})();