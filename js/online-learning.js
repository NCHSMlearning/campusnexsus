// NCHSM Student Portal — Online Learning module with integrated Research Papers tab
// Research Papers is an INTERNAL tab under Online Learning. Existing Resources remain untouched.

(function(){
'use strict';
console.info('[NCHSM] online-learning.js initialized');

var state={moduleDisabled:false,tab:'assignments',assignments:[],submissions:[],results:[],research:[],current:null,currentQuestions:[],file:null,bound:false,researchCurrent:null,researchFile:null};

function client(){
  var candidates=[window.db&&window.db.supabase,window.sb,window.supabaseClient,window.supabase];
  for(var i=0;i<candidates.length;i++){
    var candidate=candidates[i];
    if(candidate&&typeof candidate.rpc==='function'&&candidate.auth&&typeof candidate.auth.getSession==='function')return candidate;
  }
  return null;
}
function uid(){
  var p=(window.db&&window.db.currentUserProfile)||window.currentUserProfile||window.currentUser||{};
  return (window.db&&window.db.currentUserId)||window.currentUserId||window.currentUser?.id||p.user_id||p.id||null;
}
async function resolveStudentSession(sb){
  var id=uid();
  if(id)return id;
  if(!sb||!sb.auth)return null;
  var sessionResult=await sb.auth.getSession();
  if(sessionResult.error)throw sessionResult.error;
  var user=sessionResult.data&&sessionResult.data.session&&sessionResult.data.session.user;
  if(user&&user.id){
    window.currentUserId=user.id;
    if(window.db)window.db.currentUserId=window.db.currentUserId||user.id;
    return user.id;
  }
  return null;
}
function profile(){return (window.db&&window.db.currentUserProfile)||window.currentUserProfile||{}}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function fmtDate(v){if(!v)return '—';var d=new Date(v);return isNaN(d)?String(v):d.toLocaleDateString(undefined,{day:'2-digit',month:'short',year:'numeric'})}
function fmtDateTime(v){if(!v)return '—';var d=new Date(v);return isNaN(d)?String(v):d.toLocaleString(undefined,{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}
function daysTo(v){if(!v)return null;return Math.ceil((new Date(v).getTime()-Date.now())/86400000)}
function setError(msg){var e=document.getElementById('ol-error');if(!e)return;e.textContent=msg||'';e.hidden=!msg}
function setContent(html){var c=document.getElementById('ol-content');if(c)c.innerHTML=html}
function loading(){setContent('<div class="ol-loading"><i class="fas fa-spinner fa-spin"></i>Loading...</div>')}
function statusPill(s){
  var x=String(s||'').toLowerCase(), cls=x==='released'?'success':(x==='graded'?'success':(x==='submitted'?'':'due'));
  return '<span class="ol-pill '+cls+'">'+esc(s||'Pending')+'</span>';
}
function getSubmission(aid){return state.submissions.find(function(s){return String(s.assignment_id)===String(aid)})||null}
function assignmentStatus(a){
  var s=getSubmission(a.id);
  if(s&&s.result_released)return 'released';
  if(s&&s.status==='graded')return 'graded';
  if(s)return 'submitted';
  return 'pending';
}
function dueLabel(a){
  if(!a.due_at)return '<span class="ol-pill">No due date</span>';
  var n=daysTo(a.due_at);
  if(n<0)return '<span class="ol-pill danger">Past due</span>';
  if(n===0)return '<span class="ol-pill danger">Due today</span>';
  if(n<=3)return '<span class="ol-pill due">Due in '+n+' day'+(n===1?'':'s')+'</span>';
  return '<span class="ol-pill">Due '+esc(fmtDate(a.due_at))+'</span>';
}
function card(a){
  var s=getSubmission(a.id), st=assignmentStatus(a), type=String(a.assignment_type||'assignment');
  var icon=type==='case_study'?'fa-user-doctor':(type==='quiz'?'fa-circle-question':'fa-file-pen');
  var button=s&&s.result_released
    ? '<button class="ol-btn ol-btn-secondary" type="button" data-ol-result="'+esc(s.id)+'"><i class="fas fa-chart-column"></i> View Result</button>'
    : '<button class="ol-btn ol-btn-primary" type="button" data-ol-open="'+esc(a.id)+'"><i class="fas '+(s?'fa-eye':'fa-paper-plane')+'"></i> '+(s?'View Submission':'Open & Submit')+'</button>';
  return '<article class="ol-card"><div class="ol-card-icon"><i class="fas '+icon+'"></i></div><div class="ol-card-main"><h3>'+esc(a.title||'Untitled Assignment')+'</h3><p>'+esc(a.unit_code||'')+(a.unit_name?' — '+esc(a.unit_name):'')+'</p><div class="ol-meta">'+
    '<span class="ol-pill"><i class="fas fa-tag"></i>'+esc(type.replace('_',' '))+'</span>'+
    (a.max_marks?'<span class="ol-pill"><i class="fas fa-award"></i>'+esc(a.max_marks)+' marks</span>':'')+
    (a.block?'<span class="ol-pill"><i class="fas fa-calendar-alt"></i>'+esc(a.block)+'</span>':'')+
    (a.intake?'<span class="ol-pill"><i class="fas fa-users"></i>Intake '+esc(a.intake)+'</span>':'')+
    dueLabel(a)+statusPill(st)+'</div></div><div class="ol-actions">'+button+'</div></article>';
}
function renderAssignments(){
  var q=(document.getElementById('ol-search')?.value||'').toLowerCase().trim(), f=document.getElementById('ol-status-filter')?.value||'all';
  var arr=state.assignments.filter(function(a){
    var text=[a.title,a.unit_code,a.unit_name,a.instructions,a.assignment_type].join(' ').toLowerCase();
    return (!q||text.includes(q))&&(f==='all'||assignmentStatus(a)===f);
  });
  setContent(arr.length?arr.map(card).join(''):'<div class="ol-empty"><i class="fas fa-inbox"></i><strong>No assignments found</strong><br>Published learning activities for your programme, block and units will appear here.</div>');
}
function renderSubmissions(){
  var arr=state.submissions.slice().sort(function(a,b){return new Date(b.submitted_at||0)-new Date(a.submitted_at||0)});
  if(!arr.length){setContent('<div class="ol-empty"><i class="fas fa-cloud-arrow-up"></i><strong>No submissions yet</strong><br>Your submitted assignments will appear here.</div>');return}
  setContent(arr.map(function(s){
    var a=state.assignments.find(function(x){return String(x.id)===String(s.assignment_id)})||{};
    var file=s.file_name?'<span><i class="fas fa-file"></i> '+esc(s.file_name)+'</span>':'<span>No document</span>';
    var score=s.result_released&&s.marks_obtained!=null?esc(s.marks_obtained)+' / '+esc(s.max_marks||a.max_marks||'—'):'Not released';
    return '<div class="ol-submission-row"><div><strong>'+esc(a.title||s.assignment_title||'Assignment')+'</strong>'+file+'</div><div><strong>Submitted</strong><span>'+esc(fmtDateTime(s.submitted_at))+'</span></div><div><strong>Status</strong><span>'+statusPill(s.result_released?'Released':(s.status||'Submitted'))+'</span></div><div><strong>Result</strong><span>'+score+'</span></div><div class="ol-actions">'+(s.result_released?'<button class="ol-btn ol-btn-secondary" data-ol-result="'+esc(s.id)+'" type="button">View Result</button>':'<span class="ol-pill">Under Review</span>')+'</div></div>';
  }).join(''));
}
function renderResults(){
  var arr=state.results.filter(function(r){return r.result_released});
  if(!arr.length){setContent('<div class="ol-empty"><i class="fas fa-chart-column"></i><strong>No released results</strong><br>Lecturer results will appear here after they are released.</div>');return}
  setContent(arr.map(function(r){
    var a=state.assignments.find(function(x){return String(x.id)===String(r.assignment_id)})||{};
    var pct=r.max_marks?Math.round((Number(r.marks_obtained)/Number(r.max_marks))*100):0;
    return '<div class="ol-result-card"><div class="ol-result-score">'+esc(r.marks_obtained)+'<small style="font-size:8px">/'+esc(r.max_marks)+'</small></div><div style="flex:1"><strong style="font-size:12px;color:#18304d">'+esc(a.title||r.assignment_title||'Assignment')+'</strong><span style="display:block;font-size:10px;color:#71859c;margin-top:4px">'+esc(a.unit_code||'')+' · '+pct+'% · Released '+esc(fmtDate(r.released_at))+'</span></div><button class="ol-btn ol-btn-secondary" data-ol-result="'+esc(r.id)+'" type="button">View</button></div>';
  }).join(''));
}
function render(){
  if(state.tab==='assignments'||state.tab==='case-studies')renderAssignments();
  else if(state.tab==='submissions')renderSubmissions();
  else if(state.tab==='research')renderResearch();
  else renderResults();
  updateStats();
}
function updateStats(){
  var as=state.assignments, sub=state.submissions;
  var avg=state.results.filter(function(r){return r.result_released&&r.max_marks}).map(function(r){return Number(r.marks_obtained)/Number(r.max_marks)*100});
  var due=as.filter(function(a){var n=daysTo(a.due_at);return !getSubmission(a.id)&&n!==null&&n>=0&&n<=7}).length;
  var set=function(id,v){var e=document.getElementById(id);if(e)e.textContent=v};
  set('ol-stat-assigned',as.length);set('ol-stat-due',due);set('ol-stat-submitted',sub.length);set('ol-stat-average',avg.length?(Math.round(avg.reduce(function(x,y){return x+y},0)/avg.length)+'%'):'—');
}
async function loadData() {
        if (state.moduleDisabled) return;
        if (window.waitForStudentPortalContext) await window.waitForStudentPortalContext();
  setError('');
  setContent('<div class="ol-loading"><i class="fas fa-spinner fa-spin"></i><strong>Connecting to Online Learning…</strong><span style="display:block;margin-top:6px;color:#64748b;font-size:12px">Restoring your secure student session</span></div>');
  var sb=client(),id=null;
  // Wait for config.js and Supabase auth restoration instead of leaving the
  // module in a permanent loading state during a hard refresh.
  for(var attempt=0;attempt<24;attempt++){
    sb=client();
    if(sb){
      try{id=await resolveStudentSession(sb)}catch(authError){console.warn('Online Learning session restore retry:',authError&&authError.message||authError)}
      if(id)break;
    }
    await new Promise(function(resolve){setTimeout(resolve,250)});
  }
  if(!sb||!id){
    setError('Your secure student session could not be restored. Please sign out and sign in again, then select Refresh.');
    setContent('<div class="ol-empty"><i class="fas fa-lock"></i><strong>Secure session not ready</strong><br>Online Learning is waiting for your authenticated student session. Use the portal refresh button or sign in again.</div>');
    updateStats();
    return;
  }
  loading();
  try{
    /*
     * IMPORTANT:
     * The lecturer dashboard writes to online_assignments and
     * online_assignment_questions. The secure RPC is now the single
     * source of truth for student targeting and reads those same tables.
     *
     * Do NOT apply the old student_unit_registrations filter here.
     * Lecturer targeting is Program + Intake + Block, and an assignment
     * must not disappear merely because its unit_code is not present in
     * the student's unit-registration list.
     */
    var rr=await sb.rpc('get_student_online_learning');
    if(rr.error)throw rr.error;

    var feed=rr.data||{};

    state.assignments=Array.isArray(feed.assignments)?feed.assignments:[];
    state.submissions=Array.isArray(feed.submissions)?feed.submissions:[];
    state.results=state.submissions.filter(function(s){return !!s.result_released;});

    console.log('NCHSM Online Learning loaded from secure RPC:',{
      student:feed.student||null,
      assignments:state.assignments.length,
      submissions:state.submissions.length
    });

    render();
  }catch(e){
    if (e?.code === 'P0001' && /not enabled for this institution/i.test(e?.message || '')) {
      state.moduleDisabled=true;
      setError('Online Learning is not enabled by your institution.');
      setContent('<div class="ol-empty"><i class="fas fa-lock"></i><strong>Online Learning is currently disabled</strong><br>Your institution administrator can enable this module in Manage Institutions.</div>');
      updateStats();
      return;
    }
    console.error('Online Learning load failed:',e);
    setError('Online Learning could not load. Details: '+(e.message||e));
    setContent('<div class="ol-empty"><i class="fas fa-database"></i><strong>Learning data is not available yet</strong><br>Once the Online Learning database is configured, your assignments will appear here.</div>');
    updateStats();
  }
}

async function openModal(a){
  state.current=a;state.file=null;
  var m=document.getElementById('ol-assignment-modal'),b=document.getElementById('ol-modal-body'),title=document.getElementById('ol-modal-title'),btn=document.getElementById('ol-submit-btn');
  var existing=getSubmission(a.id);
  var released=!!(existing&&existing.result_released);
  var locked=!!(existing&&(existing.status==='graded'||existing.status==='released'||released));
  var canEdit=!!(existing&&!locked);
  var canSubmit=(!existing&&!a.due_at||!existing&&(!a.due_at||new Date(a.due_at).getTime()>=Date.now())) || canEdit;
  if(a.due_at&&new Date(a.due_at).getTime()<Date.now()&&!canEdit) canSubmit=false;
  title.textContent=a.title||'Assignment';
  var qs=[];
  var html='<div class="ol-notice"><i class="fas fa-circle-info"></i> '+(released?'This result has been released. You can view the complete submitted document from View Result.':(existing?'Your current submission is editable until the lecturer grades/releases it. You can replace or delete the document and submit again.':'Complete the required work and submit before the due date. You can drag and drop your document below.'))+'</div>';
  try{
    var qr=await client().rpc('get_online_assignment_questions',{p_assignment_id:a.id});
    if(qr.error)throw qr.error;
    qs=qr.data||[];state.currentQuestions=qs;
  }catch(qe){state.currentQuestions=[];console.error('Question load failed:',qe);html+='<div class="ol-error" style="display:block;margin-bottom:12px">Questions could not be loaded. Please refresh and try again.</div>';}
  html+='<div style="font-size:10px;color:#64748b;margin-bottom:12px"><strong>Unit:</strong> '+esc(a.unit_code||'—')+' &nbsp; <strong>Due:</strong> '+esc(fmtDateTime(a.due_at))+' &nbsp; <strong>Total:</strong> '+esc(a.max_marks||'—')+' marks</div>';
  if(a.instructions)html+='<div style="padding:11px;border-radius:9px;background:#f7fafc;border:1px solid #e4edf5;font-size:11px;line-height:1.55;margin-bottom:12px"><strong>Instructions</strong><br>'+esc(a.instructions).replace(/\n/g,'<br>')+'</div>';
  if(qs.length){qs.forEach(function(q,i){
    var ans=existing&&existing.answers?existing.answers.find(function(x){return String(x.question_id)===String(q.id)}):null;
    html+='<div class="ol-question"><div class="ol-question-title">'+(i+1)+'. '+esc(q.question_text||q.text||'Question')+' <span style="color:#8aa0b5;font-weight:600">('+esc(q.marks||0)+' marks)</span></div>';
    if(q.question_type==='mcq'){
      (q.options||[]).forEach(function(o){var val=typeof o==='object'?o.value:o;html+='<label class="ol-option"><input type="radio" name="olq_'+esc(q.id)+'" value="'+esc(val)+'" '+(ans&&ans.answer_text===String(val)?'checked':'')+' '+(existing&&!canEdit?'disabled':'')+'> '+esc(val)+'</label>'});
    }else if(q.question_type==='true_false'){
      ['True','False'].forEach(function(o){html+='<label class="ol-option"><input type="radio" name="olq_'+esc(q.id)+'" value="'+o+'" '+(ans&&ans.answer_text===o?'checked':'')+' '+(existing&&!canEdit?'disabled':'')+'> '+o+'</label>'});
    }else html+='<textarea class="ol-answer-input" data-ol-question="'+esc(q.id)+'" placeholder="Enter your answer..." '+(existing&&!canEdit?'disabled':'')+'>'+esc(ans?ans.answer_text:'')+'</textarea>';
    html+='</div>';
  });}
  if(a.allow_document_upload!==false){
    html+='<div class="ol-upload ol-dropzone" id="ol-dropzone" tabindex="0"><i class="fas fa-cloud-arrow-up"></i><strong>Drag & Drop your completed work here</strong><small>or click to choose · PDF or Word (.pdf, .docx) · Maximum 10 MB</small><input id="ol-file" type="file" accept=".pdf,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" '+(!canSubmit?'disabled':'')+'><div class="ol-file-name" id="ol-file-name">'+esc(existing&&existing.file_name?existing.file_name:'')+'</div></div>';
  }
  if(existing){
    html+='<div class="ol-existing-file"><i class="fas fa-file-word"></i><div><strong>Current submitted document</strong><span>'+esc(existing.file_name||'Document')+'</span></div><button type="button" class="ol-btn ol-btn-danger" data-ol-delete-submission="'+esc(existing.id)+'" '+(locked?'disabled':'')+'><i class="fas fa-trash"></i> Delete Document</button></div>';
    if(locked)html+='<div class="ol-notice" style="background:#f0fdf4;border-color:#bbf7d0;color:#166534"><i class="fas fa-lock"></i> This submission is locked because the lecturer has graded or released the result.</div>';
  }
  b.innerHTML=html;
  btn.style.display=canSubmit?'inline-flex':'none';
  btn.innerHTML=existing?'<i class="fas fa-rotate"></i> Replace & Submit Again':'<i class="fas fa-paper-plane"></i> Submit Work';
  m.classList.add('open');m.setAttribute('aria-hidden','false');
  setupAssignmentDropzone();
}

function setupAssignmentDropzone(){
  var zone=document.getElementById('ol-dropzone'),input=document.getElementById('ol-file');if(!zone||!input||input.disabled)return;
  function setFile(file){
    if(!file)return;
    if(file.size>10*1024*1024){setError('The selected document is larger than 10 MB.');return;}
    var ok=/\.(docx|pdf)$/i.test(file.name)||['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.type);
    if(!ok){setError('Please upload a PDF (.pdf) or Microsoft Word (.docx) document.');return;}
    state.file=file;var n=document.getElementById('ol-file-name');if(n)n.textContent=file.name;
  }
  input.onchange=function(){setFile(this.files&&this.files[0])};
  ['dragenter','dragover'].forEach(function(ev){zone.addEventListener(ev,function(e){e.preventDefault();e.stopPropagation();zone.classList.add('dragover')})});
  ['dragleave','drop'].forEach(function(ev){zone.addEventListener(ev,function(e){e.preventDefault();e.stopPropagation();zone.classList.remove('dragover')})});
  zone.addEventListener('drop',function(e){setFile(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0])});
  zone.addEventListener('click',function(e){if(e.target!==input)input.click()});
  zone.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}});
}

async function deleteSubmissionDocument(id){
  var sb=client(),studentId=uid(),s=state.submissions.find(function(x){return String(x.id)===String(id)});
  if(!sb||!studentId||!s)return;
  if(s.result_released||s.status==='graded'||s.status==='released'){alert('This submission is locked because it has already been graded or released.');return;}
  if(!confirm('Delete this submitted document? You will be able to upload and submit a new document again.'))return;
  try{
    if(s.file_path){var rm=await sb.storage.from('assignment-submissions').remove([s.file_path]);if(rm.error)console.warn('Storage delete warning:',rm.error)}
    var del=await sb.from('online_submissions').delete().eq('id',s.id).eq('student_id',studentId).eq('institution_id',window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id);
    if(del.error)throw del.error;
    state.submissions=state.submissions.filter(function(x){return String(x.id)!==String(id)});
    state.results=state.submissions.filter(function(x){return !!x.result_released});
    close('assignment');render();
    alert('Submitted document deleted. You can now submit a new document.');
  }catch(e){console.error('Delete submission failed:',e);alert('Could not delete the submission: '+(e.message||e))}
}

/* ============================================================
   RESEARCH PAPERS — STUDENT SIDE
   ============================================================ */
function researchStatus(s){
  var x=String(s||'submitted').toLowerCase();
  var label={submitted:'Submitted',under_review:'Under Review',revision_required:'Revision Required',approved:'Approved',rejected:'Rejected'}[x]||x.replace(/_/g,' ');
  var cls=x==='approved'?'success':(x==='revision_required'||x==='rejected'?'danger':(x==='under_review'?'review':''));
  return '<span class="ol-pill '+cls+'">'+esc(label)+'</span>';
}
async function loadResearch(){
  var sb=client(),id=uid(); if(!sb||!id)return;
  var r=await sb.from('research_submissions')
    .select('id,student_id,research_group_id,version_number,title,submission_type,supervisor_name,abstract,status,document_name,document_path,feedback,reviewed_at,submitted_at,created_at,updated_at')
    .eq('student_id',id).eq('institution_id',window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id).order('created_at',{ascending:false});
  if(r.error){console.error('Research load failed:',r.error);return;}
  state.research=r.data||[];
  if(state.tab==='research')renderResearch();
}
function renderResearch(){
  var rows=state.research||[];
  var html='<div class="ol-card" style="padding:14px"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><div><h3 style="margin:0">Research Papers</h3><p style="font-size:11px;color:#64748b;margin:5px 0">Track proposals, final papers, revisions and lecturer corrections.</p></div><button class="ol-btn ol-btn-secondary" type="button" id="ol-research-refresh"><i class="fas fa-sync"></i> Refresh</button></div>';
  if(!rows.length){html+='<div class="ol-empty" style="margin-top:12px"><i class="fas fa-file-signature"></i><strong>No research submissions yet</strong></div></div>';setContent(html);return;}
  html+='<div style="overflow:auto;margin-top:12px"><table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr><th style="text-align:left;padding:8px">Title</th><th>Type</th><th>Version</th><th>Status</th><th>Action</th></tr></thead><tbody>';
  rows.forEach(function(r){
    html+='<tr style="border-top:1px solid #e5e7eb"><td style="padding:9px"><b>'+esc(r.title||'Untitled Research')+'</b><div style="font-size:10px;color:#64748b">'+esc(r.document_name||'No document')+'</div></td><td>'+esc(r.submission_type||'—')+'</td><td>v'+esc(r.version_number||1)+'</td><td>'+researchStatus(r.status)+'</td><td><button class="ol-btn ol-btn-secondary" data-ol-research-view="'+esc(r.id)+'" type="button">View</button></td></tr>';
  });
  html+='</tbody></table></div></div>';
  setContent(html);
  document.getElementById('ol-research-refresh')?.addEventListener('click',loadResearch);
  document.querySelectorAll('[data-ol-research-view]').forEach(function(b){b.addEventListener('click',function(){viewResearch(this.dataset.olResearchView)})});
}
async function viewResearch(id){
  var r=state.research.find(function(x){return String(x.id)===String(id)}); if(!r)return;
  state.researchCurrent=r;
  var body=document.getElementById('ol-research-body'),title=document.getElementById('ol-research-title');
  if(!body)return;
  title.textContent=r.title||'Research Paper';
  body.innerHTML='<div class="ol-loading"><i class="fas fa-spinner fa-spin"></i>Opening document…</div>';
  document.getElementById('ol-research-modal').classList.add('open');
  var html='<div class="ol-notice">'+researchStatus(r.status)+'<br><b>Version:</b> '+esc(r.version_number||1)+' · <b>Type:</b> '+esc(r.submission_type||'—')+'</div>';
  if(r.feedback)html+='<div style="padding:11px;border:1px solid #e2e8f0;border-radius:9px;margin-bottom:10px"><b>Lecturer Feedback</b><div style="white-space:pre-wrap;color:#526b86;margin-top:6px">'+esc(r.feedback)+'</div></div>';
  if(r.abstract)html+='<div style="padding:11px;border:1px solid #e2e8f0;border-radius:9px;margin-bottom:10px"><b>Abstract / Notes</b><div style="white-space:pre-wrap;color:#526b86;margin-top:6px">'+esc(r.abstract)+'</div></div>';
  if(r.document_path){
    var u=await sbSignedResearchUrl(r.document_path);
    if(researchCanCorrect(r)){
      html+='<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0"><button class="ol-btn ol-btn-primary" type="button" id="ol-start-research-correction"><i class="fas fa-pen-to-square"></i> View & Correct DOCX</button></div>';
    }
    html+='<div><b>Document</b><iframe src="'+esc(u)+'" style="width:100%;height:520px;border:1px solid #dbe6ef;border-radius:9px;margin-top:7px"></iframe><div style="margin-top:7px"><a href="'+esc(u)+'" target="_blank" rel="noopener" class="ol-btn ol-btn-secondary" style="display:inline-block;text-decoration:none">Open / Download</a></div></div>';
  }else html+='<div class="ol-empty">No document attached.</div>';
  body.innerHTML=html;
}

/* ============================================================
   RESEARCH CORRECTION WORKFLOW — ORIGINAL FORMAT PRESERVED
   ============================================================ */
function researchCanCorrect(r){
  return String(r.status||'').toLowerCase()==='revision_required';
}
function ensureResearchCorrectionModal(){
  if(document.getElementById('ol-research-correction-modal'))return;
  var m=document.createElement('div');
  m.id='ol-research-correction-modal';m.className='ol-modal';m.setAttribute('aria-hidden','true');
  m.innerHTML='<div class="ol-modal-dialog" style="width:98vw;max-width:1400px;height:94vh">'+
    '<div class="ol-modal-head"><div><h3 id="ol-research-correction-title" style="margin:0">Correct Research Paper</h3>'+
    '<small id="ol-research-correction-state" style="color:#64748b">Loading…</small></div>'+
    '<button class="ol-close" type="button" id="ol-research-correction-close"><i class="fas fa-times"></i></button></div>'+
    '<div style="display:flex;gap:7px;flex-wrap:wrap;padding:8px 12px;border-bottom:1px solid #e5edf4">'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="bold"><b>B</b></button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="italic"><i>I</i></button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="underline"><u>U</u></button>'+
    '<select data-rce-format title="Paragraph style"><option value="p">Normal</option><option value="h1">Title</option><option value="h2">Heading 1</option><option value="h3">Heading 2</option><option value="h4">Heading 3</option></select>'+
    '<select data-rce-font title="Font family"><option>Arial</option><option>Times New Roman</option><option>Calibri</option><option>Georgia</option><option>Verdana</option></select>'+
    '<select data-rce-size title="Font size"><option value="2">10 pt</option><option value="3" selected>12 pt</option><option value="4">14 pt</option><option value="5">18 pt</option><option value="6">24 pt</option></select>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="strikeThrough">S</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="insertUnorderedList">• List</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="insertOrderedList">1. List</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="justifyLeft">Left</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="justifyCenter">Center</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="justifyRight">Right</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="justifyFull">Justify</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-link>Link</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-table>Table</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-pagebreak>Page break</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="undo">Undo</button>'+
    '<button type="button" class="ol-btn ol-btn-secondary" data-rce-cmd="redo">Redo</button>'+
    '</div>'+
    '<div id="ol-research-correction-editor" contenteditable="true" spellcheck="true" style="height:calc(94vh - 205px);overflow:auto;padding:35px;max-width:900px;margin:0 auto;background:#fff;line-height:1.6;font-size:14px;outline:none"></div>'+
    '<div id="ol-research-correction-feedback" style="max-width:900px;margin:0 auto;padding:10px 16px;font-size:10px;color:#526b86;max-height:150px;overflow:auto"></div>'+
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border-top:1px solid #e5edf4;background:#f8fafc">'+
    '<span id="ol-rce-file-label" style="font-size:11px;color:#64748b">Original document format</span><span id="ol-rce-word-count" style="font-size:10px;color:#64748b">0 words</span>'+
    '<div style="display:flex;gap:7px"><button type="button" class="ol-btn ol-btn-secondary" id="ol-rce-save"><i class="fas fa-cloud-arrow-up"></i> Save Draft</button>'+
    '<button type="button" class="ol-btn ol-btn-primary" id="ol-rce-submit"><i class="fas fa-paper-plane"></i> Submit Correction for Review</button></div></div>'+
    '</div>';
  document.body.appendChild(m);
  document.getElementById('ol-research-correction-close').onclick=function(){m.classList.remove('open');m.setAttribute('aria-hidden','true')};
  var savedRange=null;
  function saveEditorSelection(){
    var e=document.getElementById('ol-research-correction-editor'),s=window.getSelection();
    if(!e||!s||!s.rangeCount)return;
    var rg=s.getRangeAt(0);
    if(e.contains(rg.commonAncestorContainer))savedRange=rg.cloneRange();
  }
  function restoreEditorSelection(){
    var e=document.getElementById('ol-research-correction-editor');
    if(!e)return;
    e.focus({preventScroll:true});
    if(savedRange){
      var s=window.getSelection();s.removeAllRanges();s.addRange(savedRange);
    }
  }
  function applyEditorColor(cmd,color){
    restoreEditorSelection();
    try{document.execCommand(cmd,false,color)}catch(e){}
    saveEditorSelection();
    markResearchCorrectionDirty();
  }

  m.querySelectorAll('[data-rce-cmd]').forEach(function(b){
    b.onclick=function(){var e=document.getElementById('ol-research-correction-editor');e.focus();document.execCommand(this.dataset.rceCmd,false,null);markResearchCorrectionDirty()};
  });
  m.querySelector('[data-rce-format]').addEventListener('change',function(){var e=document.getElementById('ol-research-correction-editor');e.focus();document.execCommand('formatBlock',false,this.value);markResearchCorrectionDirty()});
  m.querySelector('[data-rce-font]').addEventListener('change',function(){var e=document.getElementById('ol-research-correction-editor');e.focus();document.execCommand('fontName',false,this.value);markResearchCorrectionDirty()});
  m.querySelector('[data-rce-size]').addEventListener('change',function(){var e=document.getElementById('ol-research-correction-editor');e.focus();document.execCommand('fontSize',false,this.value);markResearchCorrectionDirty()});
  m.querySelector('[data-rce-link]').onclick=async function(){var form=await window.CNDialogs?.form({title:'Insert web link',fields:[{name:'url',label:'Web address',type:'url',placeholder:'https://example.com',required:true}],submitLabel:'Insert link'});if(!form)return;try{var x=new URL(form.url);if(!['https:','http:'].includes(x.protocol))throw 0;var e=document.getElementById('ol-research-correction-editor');e.focus();document.execCommand('createLink',false,x.href);markResearchCorrectionDirty()}catch(e){window.CNDialogs?.toast('Enter a valid http or https link.','error')}};
  m.querySelector('[data-rce-table]').onclick=async function(){var form=await window.CNDialogs?.form({title:'Insert table',fields:[{name:'rows',label:'Rows (1–12)',type:'number',value:3,required:true,min:1,max:12},{name:'cols',label:'Columns (1–8)',type:'number',value:3,required:true,min:1,max:8}],submitLabel:'Insert table'});if(!form)return;var rows=Math.max(1,Math.min(12,Number(form.rows)||3)),cols=Math.max(1,Math.min(8,Number(form.cols)||3)),h='<table border="1" style="width:100%;border-collapse:collapse"><tbody>';for(var i=0;i<rows;i++){h+='<tr>';for(var j=0;j<cols;j++)h+='<td style="padding:7px">'+(i===0?'Heading':'&nbsp;')+'</td>';h+='</tr>'}h+='</tbody></table><p><br></p>';var e=document.getElementById('ol-research-correction-editor');e.focus();document.execCommand('insertHTML',false,h);markResearchCorrectionDirty()};
  m.querySelector('[data-rce-pagebreak]').onclick=function(){var e=document.getElementById('ol-research-correction-editor');e.focus();document.execCommand('insertHTML',false,'<div style="break-before:page;page-break-before:always"><p><br></p></div>');markResearchCorrectionDirty()};
  document.getElementById('ol-rce-save').onclick=function(){saveResearchCorrection(false)};
  document.getElementById('ol-rce-submit').onclick=function(){saveResearchCorrection(true)};
}
function researchDraftKey(r){
  return 'nchsm_research_correction_draft_'+String(r.id);
}
async function openResearchCorrection(id){
  var r=state.research.find(function(x){return String(x.id)===String(id)});if(!r)return;
  if(!researchCanCorrect(r)){alert('This research paper is not currently marked Revision Required.');return}
  if(!/\.docx$/i.test(String(r.document_name||''))){
    alert('Only Microsoft Word (.docx) research documents can be corrected online.');
    return;
  }
  ensureResearchCorrectionModal();
  state.researchCurrent=r;
  var m=document.getElementById('ol-research-correction-modal');
  var ed=document.getElementById('ol-research-correction-editor');
  document.getElementById('ol-research-correction-title').textContent=(r.title||'Research Paper')+' — Correction';
  document.getElementById('ol-rce-file-label').textContent=(/\.docx$/i.test(String(r.document_name||''))?'DOCX':'HTML')+' · Current version V'+(r.version_number||1);
  document.getElementById('ol-research-correction-state').textContent='Opening document…';
  m.classList.add('open');m.setAttribute('aria-hidden','false');
  try{
    studentResearchLastSaved='';
    var restored=await loadStudentResearchCloudDraft(r,ed);
    if(restored){await loadStudentResearchFeedback(r);ed.oninput=markResearchCorrectionDirty;return}
    var localDraft=localStorage.getItem(researchDraftKey(r));
    if(localDraft){ed.innerHTML=studentResearchSanitize(localDraft);studentResearchSaveState('Local draft restored · saving to cloud…')}
    else{
    var url=await sbSignedResearchUrl(r.document_path);
    if(window.mammoth){
      var resp=await fetch(url);var ab=await resp.arrayBuffer();
      var out=await window.mammoth.convertToHtml({arrayBuffer:ab});
      ed.innerHTML=out.value||'<p></p>';
    }else{
      ed.innerHTML='<p>Mammoth.js is required to edit DOCX documents. Please load Mammoth before opening the editor.</p>';
    }
    studentResearchLastSaved=ed.innerHTML;
    studentResearchSaveState('Editing V'+(r.version_number||1)+' · cloud autosave enabled');
    }
    await loadStudentResearchFeedback(r);
  }catch(e){
    console.error('Research correction open failed:',e);
    ed.innerHTML='<p style="color:#b42318">Could not open this DOCX document. '+esc(e.message||e)+'</p>';
    document.getElementById('ol-research-correction-state').textContent='Unable to open document';
  }
  ed.oninput=markResearchCorrectionDirty;
  ed.addEventListener('input',function(){
    var wc=document.getElementById('ol-rce-word-count');if(wc)wc.textContent=studentResearchWordCount(ed.innerHTML)+' words';
    scheduleStudentResearchCloudSave(1400);
  });
  var wc=document.getElementById('ol-rce-word-count');if(wc)wc.textContent=studentResearchWordCount(ed.innerHTML)+' words';
}
function markResearchCorrectionDirty(){
  var r=state.researchCurrent,ed=document.getElementById('ol-research-correction-editor');if(!r||!ed)return;
  ed.dataset.dirty='1';
  try{localStorage.setItem(researchDraftKey(r),ed.innerHTML)}catch(e){}
  scheduleStudentResearchCloudSave(1400);
}


function studentResearchSaveState(message){
  var e=document.getElementById('ol-research-correction-state');if(e)e.textContent=message;
}
function studentResearchWordCount(html){
  var d=document.createElement('div');d.innerHTML=String(html||'');return (d.innerText||d.textContent||'').trim().split(/\s+/).filter(Boolean).length;
}
function studentResearchSanitize(html){
  var d=new DOMParser().parseFromString('<!doctype html><body>'+String(html||'')+'</body>','text/html');
  d.querySelectorAll('script,style,iframe,object,embed,form,input,button,textarea,select,link,meta,base,video,audio,source').forEach(function(n){n.remove()});
  var allowed=new Set(['P','DIV','SPAN','BR','HR','H1','H2','H3','H4','H5','H6','STRONG','B','EM','I','U','S','DEL','INS','BLOCKQUOTE','UL','OL','LI','A','IMG','TABLE','THEAD','TBODY','TFOOT','TR','TD','TH','SUB','SUP']);
  d.body.querySelectorAll('*').forEach(function(el){
    if(!allowed.has(el.tagName)){el.replaceWith.apply(el,Array.from(el.childNodes));return}
    Array.from(el.attributes).forEach(function(a){
      var n=a.name.toLowerCase(),v=String(a.value||'').trim();
      if(n.indexOf('on')===0||n==='contenteditable'||n==='srcset'||n==='formaction'){el.removeAttribute(a.name);return}
      if(n==='href'||n==='src'){
        if(n==='src'&&el.tagName==='IMG'&&/^data:image\/(png|jpeg|gif|webp);base64,/i.test(v))return;
        try{var u=new URL(v,location.href);if(!['http:','https:','mailto:'].includes(u.protocol))el.removeAttribute(a.name);else el.setAttribute(a.name,u.href)}catch(e){el.removeAttribute(a.name)}
      }
      if(n==='style'&&/(?:javascript:|expression\s*\(|url\s*\(|@import)/i.test(v))el.removeAttribute(a.name);
    });
    if(el.tagName==='A'){el.setAttribute('target','_blank');el.setAttribute('rel','noopener noreferrer')}
  });
  return d.body.innerHTML;
}
var studentResearchCloudTimer=null,studentResearchCloudSaving=false,studentResearchCloudPending=false,studentResearchLastSaved='';
async function saveStudentResearchCloudDraft(manual){
  var r=state.researchCurrent,ed=document.getElementById('ol-research-correction-editor'),sb=client(),id=uid();
  if(!r||!ed||!sb||!id)throw new Error('Your research editor session is not ready.');
  var html=studentResearchSanitize(ed.innerHTML).trim();if(!html)throw new Error('There is no document content to save.');
  if(studentResearchCloudSaving){studentResearchCloudPending=true;return false}
  studentResearchCloudSaving=true;studentResearchSaveState('Saving securely to NCHSM cloud…');
  try{
    var now=new Date().toISOString();
    var saved=await sb.from('research_document_drafts').upsert({
      institution_id:window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id,research_submission_id:r.id,user_id:id,content_html:html,updated_at:now
    },{onConflict:'research_submission_id,user_id'}).select('id,updated_at').single();
    if(saved.error)throw saved.error;
    studentResearchLastSaved=html;ed.dataset.dirty='0';
    studentResearchSaveState('All changes saved · '+new Date(saved.data.updated_at||now).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}));
    if(manual)alert('Your research draft is saved securely to your NCHSM account.');
    return true;
  }catch(e){studentResearchSaveState('Cloud save failed · retry');throw e}
  finally{
    studentResearchCloudSaving=false;
    if(studentResearchCloudPending){studentResearchCloudPending=false;scheduleStudentResearchCloudSave(350)}
  }
}
function scheduleStudentResearchCloudSave(delay){
  if(studentResearchCloudTimer)clearTimeout(studentResearchCloudTimer);
  studentResearchSaveState('Unsaved changes · autosaving…');
  studentResearchCloudTimer=setTimeout(function(){
    var ed=document.getElementById('ol-research-correction-editor');
    if(!ed||!ed.isConnected||!state.researchCurrent||ed.innerHTML===studentResearchLastSaved)return;
    saveStudentResearchCloudDraft(false).catch(function(e){console.error('[Student Research] Cloud autosave failed',e)});
  },delay||1400);
}
async function loadStudentResearchCloudDraft(r,editor){
  var sb=client(),id=uid();if(!sb||!id)return false;
  var q=await sb.from('research_document_drafts').select('content_html,updated_at')
    .eq('research_submission_id',r.id).eq('user_id',id).eq('institution_id',window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id).maybeSingle();
  if(q.error){console.warn('[Student Research] Cloud draft lookup failed',q.error.message);return false}
  if(!q.data||!q.data.content_html)return false;
  var sourceTime=new Date(r.submitted_at||r.updated_at||r.created_at||0).getTime();
  var draftTime=new Date(q.data.updated_at||0).getTime();
  if(sourceTime&&draftTime&&draftTime<sourceTime)return false;
  editor.innerHTML=studentResearchSanitize(q.data.content_html);
  studentResearchLastSaved=editor.innerHTML;editor.dataset.dirty='0';
  studentResearchSaveState('Cloud draft restored · '+fmtDateTime(q.data.updated_at));
  return true;
}
async function loadStudentResearchFeedback(r){
  var host=document.getElementById('ol-research-correction-feedback');if(!host)return;
  var sb=client();if(!sb)return;
  var [comments,suggestions]=await Promise.all([
    sb.from('research_document_comments').select('id,author_name,selected_text,comment_text,status,created_at').eq('research_submission_id',r.id).eq('institution_id',window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id).order('created_at',{ascending:true}),
    sb.from('research_document_suggestions').select('id,author_name,old_text,new_text,status,created_at').eq('research_submission_id',r.id).eq('institution_id',window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id).order('created_at',{ascending:true})
  ]);
  var html='';
  if(!comments.error&&(comments.data||[]).length)html+='<h4>Supervisor comments</h4>'+(comments.data||[]).map(function(c){return '<article class="ol-rs-feedback-item"><b>'+esc(c.author_name||'Supervisor')+'</b><small>'+esc(fmtDateTime(c.created_at))+' · '+esc(c.status||'open')+'</small><blockquote>'+esc(c.selected_text||'')+'</blockquote><p>'+esc(c.comment_text||'')+'</p></article>'}).join('');
  if(!suggestions.error&&(suggestions.data||[]).length)html+='<h4>Suggested corrections</h4>'+(suggestions.data||[]).map(function(c){return '<article class="ol-rs-feedback-item"><b>'+esc(c.author_name||'Supervisor')+'</b><small>'+esc(fmtDateTime(c.created_at))+' · '+esc(c.status||'pending')+'</small><del>'+esc(c.old_text||'')+'</del><ins>'+esc(c.new_text||'')+'</ins></article>'}).join('');
  if(!html)html='<p>No paragraph comments or suggested edits have been added yet.</p>';
  host.innerHTML=html;
}

function researchFileExtension(item){
  var raw=String((item&&item.document_name)||(item&&item.document_path)||'').toLowerCase();
  var m=raw.match(/\.([a-z0-9]+)(?:[?#].*)?$/);
  return m?m[1]:'';
}

function researchRootVersion(current){
  var group=String((current&&current.research_group_id)||((current&&current.id)||''));
  var versions=(state.research||[]).filter(function(x){
    return String(x.research_group_id||x.id||'')===group;
  }).sort(function(a,b){
    return Number(a.version_number||1)-Number(b.version_number||1);
  });
  return versions[0]||current;
}

async function ensureStudentDocxGenerator(){
  if(window.docx&&window.docx.Document&&window.docx.Packer)return window.docx;
  return await new Promise(function(resolve,reject){
    var existing=document.querySelector('script[data-nchsm-student-docx-generator]');
    if(existing){
      existing.addEventListener('load',function(){
        window.docx?resolve(window.docx):reject(new Error('DOCX generator unavailable.'));
      });
      existing.addEventListener('error',function(){reject(new Error('DOCX generator could not load.'));});
      return;
    }
    var s=document.createElement('script');
    s.src='https://cdn.jsdelivr.net/npm/docx@9.5.1/build/index.umd.js';
    s.dataset.nchsmStudentDocxGenerator='1';
    s.onload=function(){window.docx?resolve(window.docx):reject(new Error('DOCX generator unavailable.'));};
    s.onerror=function(){reject(new Error('DOCX generator could not load.'));};
    document.head.appendChild(s);
  });
}

function studentDocxRuns(node,docx){
  var runs=[];
  function walk(n,style){
    style=style||{};
    Array.prototype.forEach.call(n.childNodes||[],function(ch){
      if(ch.nodeType===3){
        if(ch.nodeValue)runs.push(new docx.TextRun({
          text:ch.nodeValue,
          bold:!!style.bold,
          italics:!!style.italics,
          underline:style.underline?'single':undefined,
          strike:!!style.strike,
          color:style.color||undefined,
          highlight:style.highlight||undefined
        }));
        return;
      }
      if(ch.nodeType!==1)return;
      var tag=String(ch.tagName||'').toLowerCase();
      var next={
        bold:style.bold||tag==='strong'||tag==='b',
        italics:style.italics||tag==='em'||tag==='i',
        underline:style.underline||tag==='u',
        strike:style.strike||tag==='s'||tag==='strike',
        color:style.color,
        highlight:style.highlight
      };
      var cs=ch.style||{};
      if(cs.color){
        var c=cs.color.match(/^#([0-9a-f]{6})$/i);
        if(c)next.color=c[1].toUpperCase();
      }
      if(cs.backgroundColor){
        var h=cs.backgroundColor.match(/^#([0-9a-f]{6})$/i);
        if(h)next.highlight=h[1].toUpperCase();
      }
      if(tag==='br'){runs.push(new docx.TextRun({text:'\\n'}));return;}
      walk(ch,next);
    });
  }
  walk(node,{});
  return runs.length?runs:[new docx.TextRun({text:''})];
}

async function researchHtmlToDocxBlob(html,title){
  var docx=await ensureStudentDocxGenerator();
  var parsed=new DOMParser().parseFromString(String(html||''),'text/html');
  var children=[];
  Array.prototype.forEach.call(parsed.body&&parsed.body.children||[],function(el){
    var tag=String(el.tagName||'').toLowerCase();
    var runs=studentDocxRuns(el,docx);
    var opts={children:runs};
    if(/^h[1-6]$/.test(tag)){
      var level=Number(tag.slice(1));
      opts.heading=level===1?docx.HeadingLevel.HEADING_1:
        level===2?docx.HeadingLevel.HEADING_2:
        level===3?docx.HeadingLevel.HEADING_3:
        level===4?docx.HeadingLevel.HEADING_4:
        level===5?docx.HeadingLevel.HEADING_5:
        docx.HeadingLevel.HEADING_6;
    }
    children.push(new docx.Paragraph(opts));
  });
  if(!children.length){
    children.push(new docx.Paragraph({
      children:[new docx.TextRun({text:String(parsed.body&&parsed.body.textContent||'')})]
    }));
  }
  var document=new docx.Document({
    sections:[{properties:{},children:children}]
  });
  return await docx.Packer.toBlob(document);
}

async function saveResearchCorrection(submit){
  var r=state.researchCurrent,sb=client(),id=uid(),ed=document.getElementById('ol-research-correction-editor');
  if(!r||!sb||!id||!ed)return;
  var html=studentResearchSanitize(ed.innerHTML).trim();
  if(!html||html==='<br>'){alert('Please make the required corrections before submitting.');return}
  var btn=document.getElementById(submit?'ol-rce-submit':'ol-rce-save');
  if(btn)btn.disabled=true;
  try{
    if(studentResearchCloudTimer){clearTimeout(studentResearchCloudTimer);studentResearchCloudTimer=null}
    await saveStudentResearchCloudDraft(false);
    if(!submit){
      alert('Correction draft saved securely to your NCHSM account. You can continue on another device.');
      return;
    }
    /*
      A new immutable version is inserted. The original row/document is never
      overwritten. This requires the research_submissions table to permit a
      correction row linked through research_group_id and version_number.
    */
    var next=state.research.filter(function(x){
      return String(x.research_group_id||'')===String(r.research_group_id||r.id);
    }).reduce(function(mx,x){return Math.max(mx,Number(x.version_number)||1)},Number(r.version_number)||1)+1;
    var fileName=(String(r.title||'research').replace(/[^a-zA-Z0-9_-]+/g,'_')+'_V'+next+'.html');
    var path=id+'/'+(r.research_group_id||r.id)+'/'+Date.now()+'_'+fileName;
    var blob=new Blob(['<!doctype html><html><head><meta charset="utf-8"><title>'+esc(r.title||'Research Paper')+'</title></head><body>'+html+'</body></html>'],{type:'text/html'});
    var up=await sb.storage.from('research-papers').upload(path,blob,{upsert:false,contentType:'text/html'});
    if(up.error)throw up.error;
    var payload={
      student_id:id,
      research_group_id:r.research_group_id||r.id,
      version_number:next,
      title:r.title,
      submission_type:'correction',
      supervisor_name:r.supervisor_name||null,
      abstract:r.abstract||null,
      status:'submitted',
      document_name:fileName,
      document_path:path,
      submitted_at:new Date().toISOString(),
      created_at:new Date().toISOString()
    };
    var ins=await sb.from('research_submissions').insert({ ...payload, institution_id: window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id }).select().single();
    if(ins.error){
      await sb.storage.from('research-papers').remove([path]);
      throw ins.error;
    }
    var newDraft=await sb.from('research_document_drafts').upsert({
      institution_id:window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id,research_submission_id:ins.data.id,user_id:id,content_html:html,updated_at:now
    },{onConflict:'research_submission_id,user_id'});
    if(newDraft.error)console.warn('New correction draft seed failed:',newDraft.error.message);
    var version=await sb.from('research_document_draft_versions').insert({
      institution_id:window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id,draft_id:(await sb.from('research_document_drafts').select('id').eq('research_submission_id',ins.data.id).eq('user_id',id).eq('institution_id',window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id).single()).data?.id,
      research_submission_id:ins.data.id,user_id:id,version_number:next,content_html:html,word_count:studentResearchWordCount(html),label:'Submitted correction V'+next
    });
    if(version.error)console.warn('Submitted version history snapshot failed:',version.error.message);
    localStorage.removeItem(researchDraftKey(r));
    state.research.unshift(ins.data);
    state.researchCurrent=ins.data;
    document.getElementById('ol-research-correction-modal').classList.remove('open');
    document.getElementById('ol-research-correction-modal').setAttribute('aria-hidden','true');
    renderResearch();
    alert('Correction submitted successfully as V'+next+' and sent back for lecturer review.');
  }catch(e){
    console.error('Research correction submission failed:',e);
    alert('Correction could not be submitted: '+(e.message||e));
  }finally{if(btn)btn.disabled=false}
}
async function sbSignedResearchUrl(path){
  var sb=client();var r=await sb.storage.from('research-papers').createSignedUrl(path,3600);
  if(r.error)throw r.error;return r.data.signedUrl;
}
function ensureResearchModal(){
  if(document.getElementById('ol-research-modal'))return;
  var m=document.createElement('div');m.id='ol-research-modal';m.className='ol-modal';m.setAttribute('aria-hidden','true');m.style.display='none';
  m.innerHTML='<div class="ol-modal-dialog" style="max-width:1200px;width:96vw"><div class="ol-modal-head"><h3 id="ol-research-title">Research Paper</h3><button class="ol-close" type="button" id="ol-research-close"><i class="fas fa-times"></i></button></div><div class="ol-modal-body" id="ol-research-body"></div></div>';
  document.body.appendChild(m);
  document.getElementById('ol-research-close').onclick=function(){m.classList.remove('open');m.setAttribute('aria-hidden','true')};
}
function addResearchTab(){
  var tabs=document.querySelectorAll('#hub-online-learning [data-ol-tab]');
  if(!tabs.length)return;
  var parent=tabs[0].parentElement;
  if(parent && !parent.querySelector('[data-ol-tab="research"]')){
    var b=document.createElement('button');b.type='button';b.className='ol-tab';b.dataset.olTab='research';b.innerHTML='<i class="fas fa-file-signature"></i> Research Papers';parent.appendChild(b);
  }
  ensureResearchModal();
}
async function submitCurrent(){
  var a=state.current,sb=client(),id=uid(),btn=document.getElementById('ol-submit-btn');
  if(!a||!sb||!id)return;
  var existing=getSubmission(a.id);
  var locked=!!(existing&&(existing.result_released||existing.status==='graded'||existing.status==='released'));
  var canEdit=!!(existing&&!locked);
  if(a.due_at&&new Date(a.due_at).getTime()<Date.now()&&!canEdit){setError('This assignment is past its due date and can no longer be submitted.');close('assignment');return}
  if(!state.file){setError('Please choose or drag and drop a PDF or Word document before submitting.');return}
  if(state.file.size>10*1024*1024){setError('The selected document is larger than 10 MB.');return}
  var isDocx=/\.docx$/i.test(state.file.name)||state.file.type==='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  var isPdf=/\.pdf$/i.test(state.file.name)||state.file.type==='application/pdf';
  if(!isDocx&&!isPdf){setError('Please upload a PDF (.pdf) or Microsoft Word (.docx) document.');return}
  btn.disabled=true;btn.innerHTML='<i class="fas fa-spinner fa-spin"></i> Submitting...';
  var newPath=null,oldPath=existing&&existing.file_path?existing.file_path:null;
  try{
    var safe=state.file.name.replace(/[^a-zA-Z0-9._-]/g,'_'),path=id+'/'+a.id+'/'+Date.now()+'_'+safe;
    var up=await sb.storage.from('assignment-submissions').upload(path,state.file,{upsert:false,contentType:state.file.type||(isPdf?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document')});
    if(up.error)throw up.error;newPath=path;
    var answers=[];(state.currentQuestions||[]).forEach(function(q){
      var value='';
      if(q.question_type==='mcq'||q.question_type==='true_false'){var r=document.querySelector('input[name="olq_'+CSS.escape(String(q.id))+'"]:checked');value=r?r.value:''}
      else{var t=document.querySelector('[data-ol-question="'+CSS.escape(String(q.id))+'"]');value=t?t.value:''}
      answers.push({question_id:q.id,answer_text:value});
    });
    var now=new Date().toISOString();
    var payload={assignment_id:a.id,student_id:id,status:'submitted',submitted_at:now,result_released:false,marks_obtained:null,percentage:null,feedback:null,answers:answers,file_path:path,file_name:state.file.name,file_type:state.file.type||'application/vnd.openxmlformats-officedocument.wordprocessingml.document',file_size:state.file.size,graded_by:null,graded_at:null,released_at:null,review_required:false};
    var result;
    if(existing){
      var upd=await sb.from('online_submissions').update({ ...payload, institution_id: window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id }).eq('id',existing.id).eq('student_id',id).eq('institution_id',window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id).select().single();
      if(upd.error)throw upd.error;result=upd.data;
    }else{
      var ins=await sb.from('online_submissions').insert({ ...payload, institution_id: window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id }).select().single();
      if(ins.error)throw ins.error;result=ins.data;
    }
    if(oldPath&&oldPath!==newPath){try{await sb.storage.from('assignment-submissions').remove([oldPath])}catch(ignore){}}
    state.submissions=state.submissions.filter(function(x){return String(x.id)!==String(result.id)});state.submissions.unshift(result);state.results=state.submissions.filter(function(x){return !!x.result_released});
    close('assignment');render();
    alert(existing?'Your assignment has been replaced and resubmitted successfully.':'Your work has been submitted successfully. The result will appear after the lecturer grades and releases it.');
  }catch(e){
    if(newPath){try{await sb.storage.from('assignment-submissions').remove([newPath])}catch(ignore){}}
    console.error('Submission failed:',e);setError('Submission failed: '+(e.message||e));
  }finally{btn.disabled=false;btn.innerHTML=existing?'<i class="fas fa-rotate"></i> Replace & Submit Again':'<i class="fas fa-paper-plane"></i> Submit Work'}
}

async function signedAssignmentUrl(s){
  if(!s?.file_path)throw new Error('No submitted document is attached to this assignment.');
  var db=client(),r=await db.storage.from('assignment-submissions').createSignedUrl(s.file_path,3600);if(r.error)throw r.error;return r.data.signedUrl;
}
async function loadAssignmentDocument(s){
  var host=document.getElementById('ol-result-document');if(!host)return;
  host.innerHTML='<div class="ol-doc-loading"><i class="fas fa-spinner fa-spin"></i> Loading submitted document…</div>';
  if(!s.file_path){host.innerHTML='<div class="ol-doc-empty">No uploaded document was attached to this submission.</div>';return}
  try{
    var url=await signedAssignmentUrl(s),ext=String(s.file_name||s.file_path||'').toLowerCase().split('.').pop();
    if(ext==='pdf'){
      host.innerHTML='<iframe class="ol-result-pdf" src="'+esc(url)+'#toolbar=1&navpanes=0" title="Submitted PDF"></iframe>';
    }else if(ext==='docx'){
      if(!window.mammoth)throw new Error('Document viewer is not ready. Please refresh the page.');
      var resp=await fetch(url);if(!resp.ok)throw new Error('Could not download the submitted document.');
      var ab=await resp.arrayBuffer(),out=await mammoth.convertToHtml({arrayBuffer:ab});
      host.innerHTML='<div class="ol-result-paper">'+(out.value||'<p>No readable document content was found.</p>')+'</div>';
    }else if(ext==='html'||ext==='htm'){
      var hr=await fetch(url);if(!hr.ok)throw new Error('Could not load the submitted HTML document.');
      var text=await hr.text();host.innerHTML='<iframe class="ol-result-html" sandbox="allow-same-origin" title="Submitted document"></iframe>';
      var frame=host.querySelector('iframe');frame.srcdoc=text;
    }else{
      host.innerHTML='<div class="ol-doc-empty">Preview is not available for this file type. <a href="'+esc(url)+'" target="_blank" rel="noopener">Open document</a></div>';
    }
  }catch(e){console.error('Assignment document viewer failed:',e);host.innerHTML='<div class="ol-doc-empty">Could not display the submitted document. <button type="button" class="ol-btn ol-btn-secondary" data-ol-download-result>Download Document</button></div>'}
}
async function downloadAssignmentDocument(s){try{var u=await signedAssignmentUrl(s),a=document.createElement('a');a.href=u;a.target='_blank';a.rel='noopener';a.download=s.file_name||'submitted-work';a.click()}catch(e){alert('Could not download the document: '+(e.message||e))}}

async function viewResult(id){
  var s=state.submissions.find(function(x){return String(x.id)===String(id)})||state.results.find(function(x){return String(x.id)===String(id)});if(!s)return;
  var a=state.assignments.find(function(x){return String(x.id)===String(s.assignment_id)})||{};
  if(!s.result_released){alert('This result has not been released yet.');return}
  var body=document.getElementById('ol-result-body'),pct=s.max_marks?Math.round(Number(s.marks_obtained)/Number(s.max_marks)*100):0;
  body.innerHTML='<div class="ol-result-viewer-head"><div><strong>'+esc(a.title||s.assignment_title||'Assignment Result')+'</strong><span>'+esc(a.unit_code||'')+' · Released '+esc(fmtDate(s.released_at))+'</span></div><button type="button" class="ol-btn ol-btn-secondary" data-ol-download-result><i class="fas fa-download"></i> Download Submitted Work</button></div>'+
  '<div class="ol-result-score-grid"><div><strong>'+esc(s.marks_obtained??'—')+'</strong><small>Marks / '+esc(s.max_marks||a.max_marks||'—')+'</small></div><div><strong>'+pct+'%</strong><small>Percentage</small></div><div><strong>'+esc(fmtDate(s.released_at))+'</strong><small>Released</small></div></div>'+
  '<div class="ol-result-layout"><div><div class="ol-result-section-title"><i class="fas fa-file-lines"></i> Complete Submitted Work</div><div id="ol-result-document" class="ol-result-document"><div class="ol-doc-loading"><i class="fas fa-spinner fa-spin"></i> Loading…</div></div></div><aside class="ol-result-side"><div class="ol-result-feedback"><h4><i class="fas fa-comment-dots"></i> Lecturer Corrections & Feedback</h4><div>'+esc(s.feedback||'No lecturer corrections or feedback were added.')+'</div></div><div class="ol-result-history"><h4><i class="fas fa-clock-rotate-left"></i> Submission Record</h4><p><b>Submitted:</b> '+esc(fmtDateTime(s.submitted_at))+'</p><p><b>Released:</b> '+esc(fmtDateTime(s.released_at))+'</p><p><b>Document:</b> '+esc(s.file_name||'—')+'</p></div><div class="ol-result-note"><i class="fas fa-circle-info"></i> Your complete submitted document is shown here. Lecturer corrections/feedback are displayed beside it.</div></aside></div>';
  var m=document.getElementById('ol-result-modal');m.classList.add('open');m.setAttribute('aria-hidden','false');
  body.querySelector('[data-ol-download-result]')?.addEventListener('click',function(){downloadAssignmentDocument(s)});
  await loadAssignmentDocument(s);
}

function close(which){var m=document.getElementById(which==='result'?'ol-result-modal':'ol-assignment-modal');if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true')}}
function bind(){
  if(state.bound)return;
  var hub=document.getElementById('hub-online-learning');
  if(!hub)return false;
  state.bound=true;
  ensureAssignmentEnhancementStyles();
  document.querySelectorAll('#hub-online-learning [data-ol-tab]').forEach(function(b){b.addEventListener('click',function(){state.tab=this.dataset.olTab;document.querySelectorAll('#hub-online-learning [data-ol-tab]').forEach(function(x){x.classList.toggle('active',x===b)});if(state.tab==='research')loadResearch();render()})});
  document.getElementById('ol-search')?.addEventListener('input',render);
  document.getElementById('ol-status-filter')?.addEventListener('change',render);
  document.getElementById('ol-refresh')?.addEventListener('click',loadData);
  document.getElementById('ol-submit-btn')?.addEventListener('click',submitCurrent);
  document.querySelectorAll('#hub-online-learning [data-ol-close]').forEach(function(b){b.addEventListener('click',function(){close(this.dataset.olClose)})});
  hub.addEventListener('click',function(e){
    var del=e.target.closest('[data-ol-delete-submission]');if(del){deleteSubmissionDocument(del.dataset.olDeleteSubmission);return}
    var o=e.target.closest('[data-ol-open]');if(o){var a=state.assignments.find(function(x){return String(x.id)===String(o.dataset.olOpen)});if(a)openModal(a);return}
    var r=e.target.closest('[data-ol-result]');if(r)viewResult(r.dataset.olResult);
  });
  document.querySelectorAll('#hub-online-learning .ol-modal').forEach(function(m){m.addEventListener('click',function(e){if(e.target===m)close(m.id==='ol-result-modal'?'result':'assignment')})});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'){close('assignment');close('result')}});
  return true;
}

/* ============================================================
   🔬 RESEARCH PAPERS — INTERNAL ONLINE LEARNING TAB
   Student research workflow with inline document correction.
   ============================================================ */

function researchClient(){ return client(); }
function researchUserId(){ return uid(); }

function researchStatusLabel(s){
  var x=String(s||'submitted').toLowerCase();
  return {submitted:'Submitted',under_review:'Under Review',revision_required:'Revision Required',approved:'Approved',rejected:'Rejected'}[x] || String(s||'Submitted').replace(/_/g,' ');
}
function researchStatusClass(s){
  var x=String(s||'submitted').toLowerCase();
  if(x==='approved') return 'success';
  if(x==='revision_required'||x==='rejected') return 'danger';
  if(x==='under_review') return 'review';
  return 'pending';
}
function researchEscape(v){ return esc(v); }
function researchTypeLabel(v){
  var x=String(v||'').toLowerCase();
  if(x==='proposal') return 'Research Proposal';
  if(x==='final_paper') return 'Research Project / Final Paper';
  if(x==='correction') return 'Correction / Revised Paper';
  return v||'Research Paper';
}
function researchIsEditableDocument(r){
  var n=String(r?.document_name||'').toLowerCase();
  var p=String(r?.document_path||'').toLowerCase();
  return /\.(html?|docx?)($|[?#])/.test(n) || /\.(html?|docx?)($|[?#])/.test(p);
}
function researchIsHtml(r){
  var n=String(r?.document_name||'').toLowerCase();
  var p=String(r?.document_path||'').toLowerCase();
  return /\.html?($|[?#])/.test(n) || /\.html?($|[?#])/.test(p);
}
function researchIsDocx(r){
  var n=String(r?.document_name||'').toLowerCase();
  var p=String(r?.document_path||'').toLowerCase();
  return /\.docx?($|[?#])/.test(n) || /\.docx?($|[?#])/.test(p);
}

function ensureResearchStyles(){
  if(document.getElementById('ol-research-styles')) return;
  var st=document.createElement('style'); st.id='ol-research-styles';
  st.textContent=`
    #hub-online-learning .ol-research-wrap{padding:10px}
    #hub-online-learning .ol-research-head{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:14px;border:1px solid #dce8f3;border-radius:11px;background:linear-gradient(135deg,#f7fbff,#fff);margin-bottom:10px}
    #hub-online-learning .ol-research-head h3{margin:0;color:#18304d;font-size:14px}
    #hub-online-learning .ol-research-head p{margin:4px 0 0;color:#71859c;font-size:10px}
    #hub-online-learning .ol-research-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:10px}
    #hub-online-learning .ol-research-stat{border:1px solid #e1eaf2;border-radius:10px;padding:11px;background:#fff}
    #hub-online-learning .ol-research-stat strong{display:block;font-size:18px;color:#132a48}
    #hub-online-learning .ol-research-stat span{display:block;margin-top:3px;font-size:9px;font-weight:800;color:#71859c}
    #hub-online-learning .ol-research-toolbar{display:flex;gap:8px;flex-wrap:wrap;padding:10px;border-bottom:1px solid #edf2f7}
    #hub-online-learning .ol-research-toolbar input,#hub-online-learning .ol-research-toolbar select{border:1px solid #dbe6ef;border-radius:8px;background:#f8fbfe;padding:8px 10px;font-size:10px;color:#263e5b;outline:0}
    #hub-online-learning .ol-research-toolbar input{flex:1;min-width:180px}
    #hub-online-learning .ol-research-list{display:grid;gap:8px;padding:10px}
    #hub-online-learning .ol-research-card{border:1px solid #e1eaf2;border-radius:10px;padding:12px;background:#fff}
    #hub-online-learning .ol-research-card-top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
    #hub-online-learning .ol-research-card h4{margin:0;color:#18304d;font-size:12px}
    #hub-online-learning .ol-research-meta{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
    #hub-online-learning .ol-research-pill{padding:4px 7px;border-radius:99px;background:#f1f5f9;color:#526b86;font-size:9px;font-weight:800}
    #hub-online-learning .ol-research-pill.success{background:#e9f9f1;color:#087a4d}
    #hub-online-learning .ol-research-pill.danger{background:#ffedf0;color:#b42338}
    #hub-online-learning .ol-research-pill.review{background:#fff6df;color:#9a6200}
    #hub-online-learning .ol-research-pill.pending{background:#edf4ff;color:#0870d6}
    #hub-online-learning .ol-research-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}
    #hub-online-learning .ol-research-btn{border:0;border-radius:8px;padding:8px 10px;font-size:10px;font-weight:800;cursor:pointer}
    #hub-online-learning .ol-research-primary{background:#087bf0;color:#fff}
    #hub-online-learning .ol-research-secondary{background:#edf4ff;color:#0870d6}
    #hub-online-learning .ol-research-muted{background:#eef2f5;color:#536b84}
    #hub-online-learning .ol-research-success{background:#0b875b;color:#fff}
    #hub-online-learning .ol-research-empty{padding:38px 15px;text-align:center;color:#71859c;font-size:10px}
    #hub-online-learning .ol-research-modal{position:fixed;inset:0;background:rgba(5,20,35,.62);z-index:10001;display:none;align-items:center;justify-content:center;padding:15px}
    #hub-online-learning .ol-research-modal.open{display:flex}

    /* ============================================================
       RESEARCH PAPER VIEWER — TARGET LAYOUT
       Matches the approved visual mockup: centered dialog, large
       document canvas, centered paper, clean right review panel.
       ============================================================ */
    body > #ol-research-modal > #ol-research-dialog{
      width:min(1190px,calc(100vw - 40px))!important;
      max-width:min(1190px,calc(100vw - 40px))!important;
      height:min(92vh,calc(100vh - 40px))!important;
      max-height:calc(100vh - 40px)!important;
      background:#fff!important;
      border-radius:12px!important;
      box-shadow:0 22px 65px rgba(8,32,58,.28)!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-research-dialog-head{
      min-height:68px!important;
      padding:12px 16px!important;
      background:#fff!important;
      border-bottom:1px solid #e2eaf2!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-research-dialog-head h3{
      font-size:16px!important;
      font-weight:800!important;
      color:#102d4e!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-view-actions{
      gap:8px!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-back-online,
    body > #ol-research-modal > #ol-research-dialog .ol-rs-fullscreen-btn{
      height:38px!important;
      padding:0 13px!important;
      border-radius:8px!important;
      font-size:11px!important;
      font-weight:800!important;
      display:inline-flex!important;
      align-items:center!important;
      justify-content:center!important;
      gap:6px!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-close-paper{
      width:38px!important;
      height:38px!important;
      border-radius:8px!important;
      background:#edf2f7!important;
      color:#334e68!important;
      font-size:15px!important;
    }
    body > #ol-research-modal > #ol-research-dialog > #ol-research-modal-body{
      padding:12px 16px 16px!important;
      background:#fff!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-workspace{
      grid-template-columns:minmax(0,1fr) 320px!important;
      gap:12px!important;
      min-height:0!important;
      height:100%!important;
      align-items:stretch!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-document{
      background:#f3f6f9!important;
      border:1px solid #dbe5ee!important;
      border-radius:10px!important;
      min-height:0!important;
      height:100%!important;
      overflow:auto!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-document-head{
      min-height:48px!important;
      padding:8px 11px!important;
      background:#fff!important;
      border-bottom:1px solid #dbe5ee!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-document-head strong{
      font-size:10px!important;
      color:#173452!important;
      font-weight:800!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-editor-toolbar{
      min-height:43px!important;
      padding:6px 8px!important;
      background:#fff!important;
      border-bottom:1px solid #dbe5ee!important;
      position:sticky!important;
      top:0!important;
      z-index:20!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-correction-actions{
      min-height:48px!important;
      box-sizing:border-box!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-correction-actions .ol-research-btn{
      min-height:34px!important;
      white-space:nowrap!important;
    }
    @media(max-width:760px){
      body > #ol-research-modal > #ol-research-dialog .ol-rs-correction-actions{
        top:43px!important;
        align-items:flex-start!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-correction-actions > div:first-child{
        width:100%!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-correction-actions > div:last-child{
        width:100%!important;
        margin-left:0!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-correction-actions .ol-research-btn{
        flex:1 1 auto!important;
      }
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-tool{
      min-width:30px!important;
      height:30px!important;
      padding:0 8px!important;
      display:inline-flex!important;
      align-items:center!important;
      justify-content:center!important;
      font-size:11px!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-editor{
      width:min(900px,calc(100% - 54px))!important;
      max-width:900px!important;
      min-height:650px!important;
      margin:18px auto 24px!important;
      padding:58px 68px!important;
      background:#fff!important;
      color:#202b38!important;
      box-shadow:0 2px 16px rgba(20,40,60,.09)!important;
      border:1px solid #edf1f5!important;
      line-height:1.7!important;
      font-size:13px!important;
      box-sizing:border-box!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-side{
      background:#fff!important;
      border:1px solid #dbe5ee!important;
      border-radius:10px!important;
      padding:11px!important;
      height:100%!important;
      min-height:0!important;
      overflow:auto!important;
      position:relative!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-side-section{
      padding:10px 0!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-history-item{
      padding:8px!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-document::after{
      content:"";
      display:block;
      height:4px;
    }
    @media(max-width:1050px){
      body > #ol-research-modal > #ol-research-dialog .ol-rs-workspace{
        grid-template-columns:minmax(0,1fr) 285px!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-editor{
        width:min(860px,calc(100% - 30px))!important;
        padding:45px 52px!important;
      }
    }
    @media(max-width:850px){
      body > #ol-research-modal > #ol-research-dialog{
        width:calc(100vw - 16px)!important;
        max-width:calc(100vw - 16px)!important;
        height:calc(100vh - 16px)!important;
        max-height:calc(100vh - 16px)!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-workspace{
        grid-template-columns:1fr!important;
        height:auto!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-side{
        height:auto!important;
        max-height:260px!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-editor{
        width:calc(100% - 20px)!important;
        min-height:600px!important;
        padding:30px 24px!important;
      }
    }
    @media(max-width:620px){
      body > #ol-research-modal > #ol-research-dialog .ol-research-dialog-head{
        align-items:flex-start!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-view-actions{
        flex-wrap:wrap!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-back-online{
        font-size:0!important;
        width:38px!important;
        padding:0!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-back-online i{
        font-size:13px!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-fullscreen-btn{
        font-size:0!important;
        width:38px!important;
        padding:0!important;
      }
      body > #ol-research-modal > #ol-research-dialog .ol-rs-fullscreen-btn i{
        font-size:13px!important;
      }
    }

    /* FINAL RESEARCH VIEWER POSITIONING — viewport centered, independent of sidebar/main */
    /* IMPORTANT: the modal is appended directly to <body>, not inside #hub-online-learning.
       Keep it completely hidden until openResearchModal() explicitly adds .open. */
    body > #ol-research-modal:not(.open){
      display:none!important;
      visibility:hidden!important;
      pointer-events:none!important;
    }
    body > #ol-research-modal{
      position:fixed!important;
      inset:0!important;
      left:0!important;
      top:0!important;
      right:0!important;
      bottom:0!important;
      width:100vw!important;
      height:100vh!important;
      max-width:100vw!important;
      max-height:100vh!important;
      margin:0!important;
      padding:18px!important;
      box-sizing:border-box!important;
      transform:none!important;
      z-index:2147483000!important;
      align-items:center!important;
      justify-content:center!important;
      overflow:hidden!important;
    }
    body > #ol-research-modal.open{
      display:flex!important;
    }
    body > #ol-research-modal > #ol-research-dialog{
      position:relative!important;
      left:auto!important;
      right:auto!important;
      top:auto!important;
      margin:0 auto!important;
      width:min(1480px,calc(100vw - 36px))!important;
      max-width:min(1480px,calc(100vw - 36px))!important;
      height:min(94vh,calc(100vh - 36px))!important;
      max-height:calc(100vh - 36px)!important;
      min-height:0!important;
      overflow:hidden!important;
      transform:none!important;
      box-sizing:border-box!important;
      display:flex!important;
      flex-direction:column!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-research-dialog-head{
      position:relative!important;
      flex:0 0 auto!important;
      width:100%!important;
      box-sizing:border-box!important;
    }
    body > #ol-research-modal > #ol-research-dialog > #ol-research-modal-body{
      flex:1 1 auto!important;
      min-height:0!important;
      overflow:auto!important;
      width:100%!important;
      box-sizing:border-box!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-workspace{
      width:100%!important;
      max-width:100%!important;
      margin:0 auto!important;
      box-sizing:border-box!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-document{
      min-width:0!important;
      width:100%!important;
      box-sizing:border-box!important;
    }
    body > #ol-research-modal > #ol-research-dialog .ol-rs-editor{
      width:min(100%,1000px)!important;
      max-width:1000px!important;
      margin:14px auto!important;
      box-sizing:border-box!important;
    }
    @media(max-width:850px){
      body > #ol-research-modal{padding:8px!important}
      body > #ol-research-modal > #ol-research-dialog{
        width:calc(100vw - 16px)!important;
        max-width:calc(100vw - 16px)!important;
        height:calc(100vh - 16px)!important;
        max-height:calc(100vh - 16px)!important;
        border-radius:10px!important;
      }
    }

    #hub-online-learning .ol-research-dialog{width:min(1180px,100%);max-height:94vh;overflow:auto;background:#fff;border-radius:14px;box-shadow:0 25px 70px rgba(0,0,0,.25)}
    #hub-online-learning .ol-research-dialog-head{padding:13px 16px;border-bottom:1px solid #e5edf5;display:flex;justify-content:space-between;gap:10px;align-items:center;position:sticky;top:0;background:#fff;z-index:5}
    #hub-online-learning .ol-research-dialog-head h3{margin:0;font-size:14px;color:#132b48}
    #hub-online-learning .ol-research-body{padding:16px}
    #hub-online-learning .ol-research-field{margin-bottom:10px}
    #hub-online-learning .ol-research-field label{display:block;font-size:10px;font-weight:800;color:#526b86;margin-bottom:5px}
    #hub-online-learning .ol-research-field input,#hub-online-learning .ol-research-field select,#hub-online-learning .ol-research-field textarea{width:100%;box-sizing:border-box;border:1px solid #dbe6ef;border-radius:8px;background:#f8fbfe;padding:9px 10px;font-size:10px;color:#263e5b;outline:0}
    #hub-online-learning .ol-research-field textarea{min-height:90px;resize:vertical}
    #hub-online-learning .ol-research-grid{display:grid;grid-template-columns:1fr 1fr;gap:9px}
    #hub-online-learning .ol-research-file{border:2px dashed #bcd2e5;border-radius:10px;padding:17px;text-align:center;background:#f8fbfe}
    #hub-online-learning .ol-research-file i{font-size:25px;color:#087bf0}
    #hub-online-learning .ol-research-file strong{display:block;margin-top:6px;font-size:11px;color:#18304d}
    #hub-online-learning .ol-research-file small{display:block;margin-top:3px;color:#71859c;font-size:9px}
    #hub-online-learning .ol-research-feedback{padding:11px;border-radius:9px;background:#f7fafc;border:1px solid #e1eaf2;font-size:10px;line-height:1.55;color:#526b86;white-space:pre-wrap}
    #hub-online-learning .ol-rs-workspace{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:12px;min-height:600px}
    #hub-online-learning .ol-rs-document{border:1px solid #dbe6ef;border-radius:10px;background:#f4f7fa;overflow:hidden;min-height:560px}
    #hub-online-learning .ol-rs-document-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 11px;background:#fff;border-bottom:1px solid #dbe6ef;position:sticky;top:0;z-index:3}
    #hub-online-learning .ol-rs-document-head strong{font-size:10px;color:#18304d}
    #hub-online-learning .ol-rs-editor-toolbar{display:flex;gap:4px;flex-wrap:wrap;padding:7px;background:#fff;border-bottom:1px solid #dbe6ef}
    #hub-online-learning .ol-rs-tool{border:1px solid #d8e2eb;background:#f8fbfe;border-radius:6px;padding:6px 8px;font-size:10px;cursor:pointer;color:#334e68}
    #hub-online-learning .ol-rs-tool:hover{background:#edf4ff}
    #hub-online-learning .ol-rs-editor{box-sizing:border-box;background:#fff;min-height:520px;max-width:900px;margin:14px auto;padding:42px;outline:0;line-height:1.7;font-size:13px;color:#202b38;box-shadow:0 2px 12px rgba(20,40,60,.08)}
    #hub-online-learning .ol-rs-editor[contenteditable="true"]{cursor:text}
    #hub-online-learning .ol-rs-view-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    #hub-online-learning .ol-rs-fullscreen-btn{background:#0b5ed7;color:#fff;border:0;border-radius:7px;padding:7px 10px;font-size:10px;font-weight:800;cursor:pointer}
    #hub-online-learning .ol-rs-back-online{background:#edf4ff;color:#075fb7;border:1px solid #cfe0f1;border-radius:7px;padding:7px 10px;font-size:10px;font-weight:800;cursor:pointer}
    #hub-online-learning .ol-rs-close-paper{background:#eef2f6;color:#334e68;border:0;border-radius:7px;width:32px;height:32px;font-size:14px;cursor:pointer}
    #hub-online-learning .ol-rs-fullscreen-dialog{
      width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;
      border-radius:0!important;margin:0!important;overflow:hidden!important;
    }
    #hub-online-learning .ol-rs-fullscreen-dialog .ol-research-body{
      height:calc(100vh - 62px)!important;max-height:none!important;overflow:hidden!important;padding:10px!important;
    }
    #hub-online-learning .ol-rs-fullscreen-dialog .ol-rs-workspace{
      height:100%!important;min-height:0!important;grid-template-columns:minmax(0,1fr)!important;
    }
    #hub-online-learning .ol-rs-fullscreen-dialog .ol-rs-document{
      height:100%!important;min-height:0!important;overflow:auto!important;
    }
    #hub-online-learning .ol-rs-fullscreen-dialog .ol-rs-side{display:none!important}
    #hub-online-learning .ol-rs-fullscreen-dialog .ol-rs-editor{
      min-height:calc(100vh - 150px)!important;max-width:1000px!important;margin:10px auto!important;
    }
    #hub-online-learning .ol-rs-fullscreen-dialog .ol-rs-pdf{height:calc(100vh - 125px)!important}
    #hub-online-learning .ol-rs-fullscreen-dialog .ol-rs-editor-toolbar{
      position:sticky!important;top:0!important;z-index:20!important;
    }
    :fullscreen.ol-research-modal .ol-research-dialog{width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;border-radius:0!important}
    :fullscreen.ol-research-modal{padding:0!important}
    @media(max-width:700px){
      #hub-online-learning .ol-rs-view-actions{width:100%;justify-content:flex-start}
      #hub-online-learning .ol-rs-fullscreen-dialog .ol-rs-document-head{flex-direction:column;align-items:flex-start}
    }
    #hub-online-learning .ol-rs-pdf{width:100%;height:560px;border:0;background:#fff}
    #hub-online-learning .ol-rs-side{border:1px solid #dbe6ef;border-radius:10px;background:#fff;padding:12px;height:max-content;position:sticky;top:0}
    #hub-online-learning .ol-rs-side h4{margin:0 0 9px;color:#18304d;font-size:11px}
    #hub-online-learning .ol-rs-side-section{padding:10px 0;border-top:1px solid #edf2f7}
    #hub-online-learning .ol-rs-side-section:first-of-type{border-top:0}
    #hub-online-learning .ol-rs-history{display:grid;gap:6px}
    #hub-online-learning .ol-rs-history-item{padding:8px;border:1px solid #e1eaf2;border-radius:8px;background:#f8fbfe;cursor:pointer}
    #hub-online-learning .ol-rs-history-item.active{border-color:#087bf0;background:#edf4ff}
    #hub-online-learning .ol-rs-history-item strong{display:block;font-size:10px;color:#18304d}
    #hub-online-learning .ol-rs-history-item small{display:block;margin-top:2px;font-size:8px;color:#71859c}
    #hub-online-learning .ol-rs-note{font-size:9px;color:#71859c;line-height:1.55}
    body.dark-mode #hub-online-learning .ol-research-head,body.dark-mode #hub-online-learning .ol-research-stat,body.dark-mode #hub-online-learning .ol-research-card,body.dark-mode #hub-online-learning .ol-research-dialog,body.dark-mode #hub-online-learning .ol-rs-side{background:#0d1b2d!important;border-color:#263d55!important}
    body.dark-mode #hub-online-learning .ol-research-head h3,body.dark-mode #hub-online-learning .ol-research-stat strong,body.dark-mode #hub-online-learning .ol-research-card h4,body.dark-mode #hub-online-learning .ol-research-dialog-head h3,body.dark-mode #hub-online-learning .ol-research-file strong,body.dark-mode #hub-online-learning .ol-rs-side h4,body.dark-mode #hub-online-learning .ol-rs-history-item strong{color:#f1f5f9}
    body.dark-mode #hub-online-learning .ol-rs-document,body.dark-mode #hub-online-learning .ol-rs-document-head,body.dark-mode #hub-online-learning .ol-rs-editor{background:#111c2b!important;color:#e8eef5}
    @media(max-width:850px){#hub-online-learning .ol-rs-workspace{grid-template-columns:1fr}#hub-online-learning .ol-rs-side{position:static}#hub-online-learning .ol-rs-editor{padding:22px;font-size:12px}}
    @media(max-width:700px){#hub-online-learning .ol-research-stats{grid-template-columns:repeat(2,1fr)}#hub-online-learning .ol-research-grid{grid-template-columns:1fr}#hub-online-learning .ol-research-head{align-items:flex-start;flex-direction:column}}
  `;

  st.textContent += `
    /* Research Centre — modern responsive workspace */
    #hub-online-learning .ol-research-wrap{padding:clamp(8px,1.4vw,18px);color:#14263f}
    #hub-online-learning .ol-research-hero{position:relative;isolation:isolate;overflow:hidden;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(190px,.65fr);gap:18px;align-items:center;padding:clamp(20px,3vw,34px);border-radius:20px;background:radial-gradient(circle at 85% 12%,rgba(42,196,255,.22),transparent 34%),linear-gradient(125deg,#071a32 0%,#0c3156 58%,#075b79 100%);color:#fff;box-shadow:0 18px 38px rgba(8,38,68,.16);margin-bottom:14px}
    #hub-online-learning .ol-research-hero:after{content:"";position:absolute;z-index:-1;width:240px;height:240px;border:1px solid rgba(255,255,255,.12);border-radius:50%;right:8%;top:-125px;box-shadow:0 0 0 28px rgba(255,255,255,.025),0 0 0 58px rgba(255,255,255,.02)}
    #hub-online-learning .ol-research-kicker{display:inline-flex;align-items:center;gap:7px;padding:6px 10px;border:1px solid rgba(255,255,255,.2);border-radius:99px;background:rgba(255,255,255,.08);font-size:9px;letter-spacing:.12em;text-transform:uppercase;font-weight:900;color:#b9edff}
    #hub-online-learning .ol-research-hero h2{font-size:clamp(22px,3vw,34px);line-height:1.08;letter-spacing:-.035em;color:#fff;margin:13px 0 8px;font-weight:850}
    #hub-online-learning .ol-research-hero p{max-width:650px;color:#c8d9e8;font-size:12px;line-height:1.65;margin:0}
    #hub-online-learning .ol-research-hero-art{justify-self:end;width:min(100%,230px);aspect-ratio:1.25;display:grid;place-items:center;border:1px solid rgba(255,255,255,.18);border-radius:18px;background:linear-gradient(145deg,rgba(255,255,255,.13),rgba(255,255,255,.035));backdrop-filter:blur(10px)}
    #hub-online-learning .ol-research-hero-art i{font-size:clamp(52px,7vw,82px);color:#8ce4ff;filter:drop-shadow(0 8px 22px rgba(0,198,255,.3))}
    #hub-online-learning .ol-research-hero-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:17px}
    #hub-online-learning .ol-research-btn{min-height:37px;padding:9px 13px;border-radius:10px;font-size:10px;transition:transform .18s ease,box-shadow .18s ease,background .18s ease}
    #hub-online-learning .ol-research-btn:hover{transform:translateY(-1px);box-shadow:0 7px 16px rgba(10,45,80,.12)}
    #hub-online-learning .ol-research-primary{background:linear-gradient(135deg,#087bf0,#06a6c7);color:#fff}
    #hub-online-learning .ol-research-hero .ol-research-primary{background:#fff;color:#07527a}
    #hub-online-learning .ol-research-stats{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0 0 14px}
    #hub-online-learning .ol-research-stat{position:relative;overflow:hidden;border:1px solid #e3ebf3;border-radius:14px;padding:14px;background:linear-gradient(145deg,#fff,#f8fbff);box-shadow:0 5px 16px rgba(19,48,78,.035)}
    #hub-online-learning .ol-research-stat:after{content:"";position:absolute;right:-18px;bottom:-26px;width:75px;height:75px;border-radius:50%;background:rgba(10,143,208,.055)}
    #hub-online-learning .ol-research-stat strong{font-size:24px;letter-spacing:-.04em;color:#102b49}
    #hub-online-learning .ol-research-stat span{font-size:9px;letter-spacing:.07em;text-transform:uppercase}
    #hub-online-learning .ol-research-section{border:1px solid #e2eaf2;border-radius:16px;background:#fff;box-shadow:0 8px 24px rgba(19,48,78,.045);margin-bottom:14px;overflow:hidden}
    #hub-online-learning .ol-research-section-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:16px 18px;border-bottom:1px solid #edf2f7}
    #hub-online-learning .ol-research-section-head h3{margin:0;color:#142f4d;font-size:14px;font-weight:850}
    #hub-online-learning .ol-research-section-head p{margin:5px 0 0;color:#71849a;font-size:10px;line-height:1.5}
    #hub-online-learning .ol-research-topic-form{padding:16px 18px;display:grid;grid-template-columns:1fr 1fr;gap:12px}
    #hub-online-learning .ol-research-topic-form .ol-research-field:first-child,#hub-online-learning .ol-research-topic-form .ol-research-field:nth-child(3){grid-column:1/-1}
    #hub-online-learning .ol-research-topic-form .ol-research-field{margin:0}
    #hub-online-learning .ol-research-field label{font-size:10px;color:#344d68}
    #hub-online-learning .ol-research-field input,#hub-online-learning .ol-research-field select,#hub-online-learning .ol-research-field textarea{border:1px solid #dce6ef;border-radius:10px;background:#f9fbfd;padding:11px 12px;font-size:11px;min-height:40px;transition:border .15s,box-shadow .15s}
    #hub-online-learning .ol-research-field input:focus,#hub-online-learning .ol-research-field textarea:focus,#hub-online-learning .ol-research-field select:focus{border-color:#169bd1;box-shadow:0 0 0 3px rgba(22,155,209,.12);background:#fff}
    #hub-online-learning .ol-research-topic-form textarea{min-height:92px}
    #hub-online-learning .ol-research-topic-submit{grid-column:1/-1;display:flex;justify-content:flex-end}
    #hub-online-learning .ol-research-topic-list{display:grid;gap:8px;padding:0 18px 16px}
    #hub-online-learning .ol-research-topic-card{padding:12px 14px;border:1px solid #e6edf4;border-radius:12px;background:#fbfdff}
    #hub-online-learning .ol-research-topic-card h4{font-size:11px;margin:0;color:#1c3856}
    #hub-online-learning .ol-research-topic-card p{font-size:10px;line-height:1.55;color:#60758c;margin:7px 0 0}
    #hub-online-learning .ol-research-toolbar{padding:12px;border:1px solid #e2eaf2;border-radius:14px;background:#fff;box-shadow:0 6px 20px rgba(19,48,78,.035);margin-bottom:10px}
    #hub-online-learning .ol-research-toolbar input,#hub-online-learning .ol-research-toolbar select{min-height:38px;border-radius:9px;font-size:10px;background:#f9fbfd}
    #hub-online-learning .ol-research-list{padding:0;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    #hub-online-learning .ol-research-card{padding:15px;border-radius:14px;border-color:#e3ebf2;box-shadow:0 5px 16px rgba(19,48,78,.035);transition:transform .18s,border-color .18s,box-shadow .18s}
    #hub-online-learning .ol-research-card:hover{transform:translateY(-2px);border-color:#b9d9ea;box-shadow:0 12px 25px rgba(19,48,78,.08)}
    #hub-online-learning .ol-research-card h4{font-size:12px;line-height:1.45}
    #hub-online-learning .ol-research-pill{padding:5px 8px;font-size:9px}
    #hub-online-learning .ol-research-feedback{border-radius:10px;background:#f5f9fc;border-color:#e4edf4}
    #hub-online-learning .ol-research-empty{border:1px dashed #d7e3ed;border-radius:13px;background:#fbfdff;padding:28px}
    body.dark-mode #hub-online-learning .ol-research-section,body.dark-mode #hub-online-learning .ol-research-toolbar{background:#0d1b2d!important;border-color:#263d55!important}
    body.dark-mode #hub-online-learning .ol-research-section-head{border-color:#263d55!important}
    body.dark-mode #hub-online-learning .ol-research-section-head h3,body.dark-mode #hub-online-learning .ol-research-topic-card h4{color:#edf5fc!important}
    body.dark-mode #hub-online-learning .ol-research-topic-card{background:#12243a!important;border-color:#2b4058!important}
    body.dark-mode #hub-online-learning .ol-research-topic-card p{color:#b4c4d5!important}
    @media(max-width:760px){#hub-online-learning .ol-research-hero{grid-template-columns:1fr;padding:20px;border-radius:15px}#hub-online-learning .ol-research-hero-art{display:none}#hub-online-learning .ol-research-stats{grid-template-columns:repeat(2,minmax(0,1fr))}#hub-online-learning .ol-research-list{grid-template-columns:1fr}#hub-online-learning .ol-research-topic-form{grid-template-columns:1fr;padding:13px}#hub-online-learning .ol-research-topic-form .ol-research-field{grid-column:1/-1}#hub-online-learning .ol-research-section-head{padding:13px;flex-direction:column}#hub-online-learning .ol-research-topic-list{padding:0 13px 13px}}
    @media(max-width:420px){#hub-online-learning .ol-research-stats{gap:7px}#hub-online-learning .ol-research-stat{padding:11px}#hub-online-learning .ol-research-stat strong{font-size:21px}#hub-online-learning .ol-research-hero-actions .ol-research-btn{width:100%;justify-content:center}}
`;

  /* Final tenant theme layer: this is appended after all Research Centre defaults. */
  st.textContent += `
    #hub-online-learning .ol-research-hero{
      background:linear-gradient(118deg,var(--cn-institution-color-1,var(--cn-institution-primary,#12324a)),var(--cn-institution-color-2,var(--cn-institution-secondary,#087b72)))!important;
      border:1px solid var(--cn-institution-color-3,var(--cn-institution-gold,#d4a017))!important;
      box-shadow:0 18px 38px color-mix(in srgb,var(--cn-institution-color-1,var(--cn-institution-primary,#12324a)) 18%,transparent)!important
    }
    #hub-online-learning .ol-research-hero h2,#hub-online-learning .ol-research-hero p{color:#fff!important}
    #hub-online-learning .ol-research-kicker{color:var(--cn-institution-color-3,var(--cn-institution-gold,#f4d36a))!important;border-color:color-mix(in srgb,var(--cn-institution-color-3,var(--cn-institution-gold,#f4d36a)) 65%,white)!important;background:color-mix(in srgb,var(--cn-institution-color-1,var(--cn-institution-primary,#12324a)) 35%,transparent)!important}
    #hub-online-learning .ol-research-kicker i,#hub-online-learning .ol-research-hero-art i{color:var(--cn-institution-color-3,var(--cn-institution-gold,#f4d36a))!important}
    #hub-online-learning .ol-research-hero-art{border-color:color-mix(in srgb,var(--cn-institution-color-3,var(--cn-institution-gold,#f4d36a)) 45%,transparent)!important;background:color-mix(in srgb,var(--cn-institution-color-1,var(--cn-institution-primary,#12324a)) 30%,transparent)!important}
    #hub-online-learning .ol-research-hero .ol-research-primary{background:var(--cn-institution-color-3,var(--cn-institution-gold,#f4d36a))!important;color:var(--cn-institution-color-1,var(--cn-institution-primary,#12324a))!important;border-color:var(--cn-institution-color-3,var(--cn-institution-gold,#f4d36a))!important}
    #hub-online-learning .ol-research-hero [data-research-refresh]{background:color-mix(in srgb,var(--cn-institution-color-2,var(--cn-institution-secondary,#087b72)) 65%,transparent)!important;border-color:color-mix(in srgb,var(--cn-institution-color-3,var(--cn-institution-gold,#f4d36a)) 35%,white)!important;color:#fff!important}
    #hub-online-learning .ol-research-stat{border-color:color-mix(in srgb,var(--cn-institution-color-1,var(--cn-institution-primary,#12324a)) 18%,#dce6ef)!important}
    #hub-online-learning .ol-research-stat:before{background:var(--cn-institution-color-1,var(--cn-institution-primary,#12324a))!important}
    #hub-online-learning .ol-research-stat:nth-child(6n+2):before{background:var(--cn-institution-color-2,var(--cn-institution-secondary,#087b72))!important}
    #hub-online-learning .ol-research-stat:nth-child(6n+3):before{background:var(--cn-institution-color-3,var(--cn-institution-gold,#d4a017))!important}
    #hub-online-learning .ol-research-stat:nth-child(6n+4):before{background:var(--cn-institution-color-4,var(--cn-institution-color-1,#12324a))!important}
    #hub-online-learning .ol-research-stat:nth-child(6n+5):before{background:var(--cn-institution-color-5,var(--cn-institution-color-2,#087b72))!important}
    #hub-online-learning .ol-research-stat:nth-child(6n):before{background:var(--cn-institution-color-6,var(--cn-institution-color-3,#d4a017))!important}
    #hub-online-learning .ol-research-stat:after{background:color-mix(in srgb,var(--cn-institution-color-2,var(--cn-institution-secondary,#087b72)) 8%,transparent)!important}
    #hub-online-learning .ol-research-section-head h3 i,#hub-online-learning .ol-research-card-top>i{color:var(--cn-institution-color-2,var(--cn-institution-secondary,#087b72))!important}
    #hub-online-learning .ol-research-primary{background:var(--cn-institution-color-1,var(--cn-institution-primary,#12324a))!important;border-color:var(--cn-institution-color-1,var(--cn-institution-primary,#12324a))!important;color:#fff!important}
    #hub-online-learning .ol-research-secondary{background:color-mix(in srgb,var(--cn-institution-color-2,var(--cn-institution-secondary,#087b72)) 11%,white)!important;border-color:color-mix(in srgb,var(--cn-institution-color-2,var(--cn-institution-secondary,#087b72)) 25%,white)!important;color:var(--cn-institution-color-2,var(--cn-institution-secondary,#087b72))!important}
    #hub-online-learning .ol-research-field input:focus,#hub-online-learning .ol-research-field select:focus,#hub-online-learning .ol-research-field textarea:focus,#hub-online-learning #ol-research-search:focus,#hub-online-learning #ol-research-status:focus{border-color:var(--cn-institution-color-1,var(--cn-institution-primary,#12324a))!important;box-shadow:0 0 0 3px color-mix(in srgb,var(--cn-institution-color-1,var(--cn-institution-primary,#12324a)) 13%,transparent)!important}
    body.dark-mode #hub-online-learning .ol-research-hero{background:linear-gradient(118deg,color-mix(in srgb,var(--cn-institution-color-1,var(--cn-institution-primary,#12324a)) 78%,#071321),color-mix(in srgb,var(--cn-institution-color-2,var(--cn-institution-secondary,#087b72)) 78%,#071321))!important}
  `;
  document.head.appendChild(st);
}

function researchEnsureUI(){
  ensureResearchStyles();
  var panel=document.querySelector('#hub-online-learning .ol-panel');
  if(!panel)return;
  var tabs=panel.querySelector('.ol-tabs');
  if(tabs&&!tabs.querySelector('[data-ol-tab="research"]')){
    var b=document.createElement('button');b.className='ol-tab';b.type='button';b.dataset.olTab='research';b.innerHTML='<i class="fas fa-file-signature"></i> Research Papers';tabs.appendChild(b);
  }
  if(document.getElementById('ol-research-modal'))return;
  var modal=document.createElement('div');modal.className='ol-research-modal';modal.id='ol-research-modal';modal.setAttribute('aria-hidden','true');modal.style.display='none';
  modal.innerHTML='<div class="ol-research-dialog" id="ol-research-dialog"><div class="ol-research-dialog-head"><div style="min-width:0"><h3 id="ol-research-modal-title">Research Paper</h3><div id="ol-research-modal-subtitle" style="font-size:9px;color:#71859c;margin-top:3px">Online Learning · Research Papers</div></div><div class="ol-rs-view-actions"><button class="ol-rs-back-online" type="button" data-rs-back-online><i class="fas fa-arrow-left"></i> Back to Online Learning</button><button class="ol-rs-fullscreen-btn" type="button" data-rs-fullscreen><i class="fas fa-expand"></i> Full Screen</button><button class="ol-rs-close-paper" type="button" data-research-close title="Close"><i class="fas fa-times"></i></button></div></div><div class="ol-research-body" id="ol-research-modal-body"></div></div>';
  document.body.appendChild(modal);
}

async function loadResearch(){
  var db=researchClient(),id=researchUserId(),profile=(window.db&&window.db.currentUserProfile)||window.currentUserProfile||window.userProfile||{},institutionId=window.CURRENT_INSTITUTION_ID||profile.institution_id;
  if(!db||!id||!institutionId)return;
  researchEnsureUI();
  var results=await Promise.all([
    db.from('research_submissions').select('id,student_id,research_group_id,version_number,title,submission_type,supervisor_name,abstract,status,document_name,document_path,feedback,reviewed_by,reviewed_at,submitted_at,created_at,updated_at').eq('student_id',id).eq('institution_id',institutionId).order('created_at',{ascending:false}).limit(100),
    db.from('research_topic_vault').select('id,student_id,title,objectives,rationale,program,department,intake_year,academic_year,supervisor_user_id,supervisor_name,status,similarity_note,reviewer_comments,created_at,updated_at').eq('student_id',id).eq('institution_id',institutionId).order('created_at',{ascending:false}).limit(50)
  ]);
  if(results[0].error){console.error('Research Papers load error:',results[0].error);throw results[0].error}
  if(results[1].error){console.error('Research topic load error:',results[1].error);throw results[1].error}
  state.research=results[0].data||[];state.researchTopics=results[1].data||[];
  if(state.tab==='research')renderResearch();
}

function researchStatusPill(s){return '<span class="ol-research-pill '+researchStatusClass(s)+'">'+researchEscape(researchStatusLabel(s))+'</span>'}

function renderResearch(){
  researchEnsureUI();var content=document.getElementById('ol-content');if(!content)return;
  var all=state.research||[],topics=state.researchTopics||[],rows=all.slice();
  var search=(document.getElementById('ol-research-search')?.value||'').toLowerCase().trim(),statusFilter=state.researchStatus||'';
  if(search)rows=rows.filter(function(r){return [r.title,researchTypeLabel(r.submission_type),r.supervisor_name,r.status,r.document_name].join(' ').toLowerCase().includes(search)});
  if(statusFilter)rows=rows.filter(function(r){return String(r.status||'').toLowerCase()===statusFilter});
  var counts={total:all.length,review:all.filter(r=>r.status==='under_review').length,revision:all.filter(r=>r.status==='revision_required').length,approved:all.filter(r=>r.status==='approved').length};
  var topicCards=topics.length?topics.map(function(t){return '<article class="ol-research-topic-card"><div class="ol-research-card-top"><h4>'+researchEscape(t.title)+'</h4>'+researchStatusPill(t.status)+'</div><div class="ol-research-meta"><span class="ol-research-pill">'+researchEscape(t.program||'Programme')+'</span><span class="ol-research-pill">'+researchEscape(fmtDate(t.created_at))+'</span></div><p><b>Objectives:</b> '+researchEscape(t.objectives||'—')+'</p><p><b>Supervisor:</b> '+researchEscape(t.supervisor_name||'Awaiting allocation')+'</p>'+(t.similarity_note?'<div class="ol-research-feedback" style="margin-top:9px"><b>Similarity screening</b><br>'+researchEscape(t.similarity_note)+'</div>':'')+(t.reviewer_comments?'<div class="ol-research-feedback" style="margin-top:9px"><b>Review feedback</b><br>'+researchEscape(t.reviewer_comments)+'</div>':'')+'</article>'}).join(''):'<div class="ol-research-empty">No topic proposals yet. Submit your proposed title and objectives to begin.</div>';
  content.innerHTML=`
    <div class="ol-research-wrap">
      <section class="ol-research-hero">
        <div><span class="ol-research-kicker"><i class="fas fa-graduation-cap"></i> Campus Nexus · Student Research</span><h2>Research Centre</h2><p>Your research journey, organised in one place. Propose a topic, follow institutional review, work with your allocated supervisor and track every submitted document and revision.</p><div class="ol-research-hero-actions"><button class="ol-research-btn ol-research-primary" type="button" data-research-new><i class="fas fa-cloud-arrow-up"></i> Submit research document</button><button class="ol-research-btn" style="background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.2)" type="button" data-research-refresh><i class="fas fa-rotate"></i> Refresh records</button></div></div>
        <div class="ol-research-hero-art" aria-hidden="true"><i class="fas fa-book-open-reader"></i></div>
      </section>
      <div class="ol-research-stats">
        <div class="ol-research-stat"><strong>${topics.length}</strong><span>Topic proposals</span></div>
        <div class="ol-research-stat"><strong>${counts.total}</strong><span>Documents</span></div>
        <div class="ol-research-stat"><strong>${counts.review}</strong><span>Under review</span></div>
        <div class="ol-research-stat"><strong>${counts.revision}</strong><span>Revisions due</span></div>
      </div>
      <section class="ol-research-section">
        <div class="ol-research-section-head"><div><h3><i class="fas fa-lightbulb" style="color:#0b91bd;margin-right:7px"></i> My research topic</h3><p>Submit a clear, focused topic for institutional review. The institution reviews your topic and allocates your supervisor.</p></div><span class="ol-research-pill">${topics.length} submitted</span></div>
        <form id="ol-student-topic-form" class="ol-research-topic-form">
          <div class="ol-research-field"><label for="ol-topic-title">Proposed research title *</label><input id="ol-topic-title" name="title" required maxlength="240" placeholder="Enter your proposed research title"></div>
          <div class="ol-research-field"><label for="ol-topic-objectives">Research objectives / questions *</label><textarea id="ol-topic-objectives" name="objectives" required minlength="20" maxlength="5000" rows="3" placeholder="What do you intend to investigate or establish?"></textarea></div>
          <div class="ol-research-field"><label for="ol-topic-rationale">Background and rationale *</label><textarea id="ol-topic-rationale" name="rationale" required minlength="30" maxlength="8000" rows="4" placeholder="Explain the problem, context and importance of the study."></textarea></div>
          <div class="ol-research-topic-submit"><button class="ol-research-btn ol-research-primary" type="submit"><i class="fas fa-paper-plane"></i> Submit topic for review</button></div>
        </form>
        <div class="ol-research-topic-list">${topicCards}</div>
      </section>
      <div class="ol-research-toolbar"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:180px;position:relative"><i class="fas fa-search" style="position:absolute;left:11px;top:13px;color:#8092a5"></i><input id="ol-research-search" type="search" aria-label="Search research documents" placeholder="Search title, type or supervisor..." value="${researchEscape(search)}" style="width:100%;padding-left:32px;box-sizing:border-box"></div><select id="ol-research-status" aria-label="Filter research status"><option value="">All statuses</option><option value="submitted">Submitted</option><option value="under_review">Under review</option><option value="revision_required">Revision required</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div></div>
      <div class="ol-research-list">${rows.length?rows.map(function(r){return `<article class="ol-research-card"><div class="ol-research-card-top"><div><h4>${researchEscape(r.title||'Untitled Research')}</h4><div class="ol-research-meta"><span class="ol-research-pill">${researchEscape(researchTypeLabel(r.submission_type))}</span><span class="ol-research-pill">Version ${researchEscape(r.version_number||1)}</span><span class="ol-research-pill">${researchEscape(fmtDate(r.submitted_at||r.created_at))}</span>${researchStatusPill(r.status)}</div></div><i class="fas fa-file-signature" style="color:#078dbb;font-size:19px"></i></div>${r.supervisor_name?`<div style="margin-top:9px;font-size:10px;color:#71859c"><strong>Supervisor:</strong> ${researchEscape(r.supervisor_name)}</div>`:''}${r.feedback?`<div style="margin-top:10px"><div style="font-size:9px;font-weight:900;color:#526b86;margin-bottom:5px;letter-spacing:.06em">LATEST FEEDBACK</div><div class="ol-research-feedback">${researchEscape(r.feedback)}</div></div>`:''}<div class="ol-research-actions"><button class="ol-research-btn ol-research-secondary" type="button" data-research-view="${researchEscape(r.id)}"><i class="fas fa-eye"></i> View document</button>${String(r.status||'').toLowerCase()==='revision_required'?`<button class="ol-research-btn ol-research-primary" type="button" data-research-edit="${researchEscape(r.id)}"><i class="fas fa-pen-to-square"></i> Correct inline</button>`:''}</div></article>`}).join(''):'<div class="ol-research-empty">No research documents match these filters. Submit your approved research proposal or clear the search and status filters.</div>'}</div>
    </div>`;
  var sf=document.getElementById('ol-research-status');if(sf)sf.value=state.researchStatus||'';
  document.getElementById('ol-research-search')?.addEventListener('input',renderResearch);
  document.getElementById('ol-research-status')?.addEventListener('change',function(){state.researchStatus=this.value;renderResearch()});
  document.getElementById('ol-student-topic-form')?.addEventListener('submit',submitStudentResearchTopic);
}
function researchTopicTokens(value){
  var stop=new Set(['the','and','for','with','from','into','among','about','study','assessment','evaluation','analysis','impact','effect','factors','related','of','in','on','to','a','an']);
  return new Set(String(value||'').toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').split(/\\s+/).filter(w=>w.length>2&&!stop.has(w)));
}
function researchTopicSimilarity(a,b){
  var x=researchTopicTokens(a),y=researchTopicTokens(b);if(!x.size||!y.size)return 0;
  var intersection=0;x.forEach(w=>{if(y.has(w))intersection++});
  return intersection/Math.max(1,new Set([...x,...y]).size);
}
async function submitStudentResearchTopic(e){
  e.preventDefault();var form=e.currentTarget,db=researchClient(),id=researchUserId(),profile=(window.db&&window.db.currentUserProfile)||window.currentUserProfile||window.userProfile||{},institutionId=window.CURRENT_INSTITUTION_ID||profile.institution_id;
  if(!db||!id||!institutionId){alert('Your student session or institution could not be verified. Sign in again and reload.');return}
  var title=document.getElementById('ol-topic-title')?.value.trim(),objectives=document.getElementById('ol-topic-objectives')?.value.trim(),rationale=document.getElementById('ol-topic-rationale')?.value.trim();
  if(!title||!objectives||objectives.length<20||!rationale||rationale.length<30){alert('Complete the title, objectives and rationale before submitting.');return}
  var button=form.querySelector('button[type="submit"]');if(button){button.disabled=true;button.textContent='Screening topic…'}
  try{
    var program=profile.program||profile.programme||profile.course||null;
    var vault=await db.rpc('get_research_topic_screening_candidates',{p_institution_id:institutionId,p_program:program});
    if(vault.error)throw vault.error;
    var norm=v=>String(v||'').trim().toLowerCase().replace(/\\s+/g,' ');
    var sameProgram=row=>!program||!row.program||norm(row.program)===norm(program);
    var candidates=(vault.data||[]).filter(sameProgram);
    var proposed=title+' '+objectives;
    var matches=candidates.map(row=>({row,score:Math.max(researchTopicSimilarity(title,row.title),researchTopicSimilarity(proposed,String(row.title||'')+' '+String(row.objectives||'')))})).filter(x=>x.score>=0.68).sort((a,b)=>b.score-a.score);
    var completed=matches.find(x=>String(x.row.status).toLowerCase()==='approved');
    if(completed){
      var pct=Math.round(completed.score*100);
      alert('TOPIC SCREENING: A similar topic has already been approved in this institution'+(completed.row.program?' for '+completed.row.program:'')+'.\\n\\nExisting topic: '+completed.row.title+'\\nSimilarity indicator: '+pct+'%\\n\\nYour submission has not been sent. Refine the research problem, population, setting or objectives and submit a clearly distinct topic. If your study is genuinely different, contact your research coordinator for manual clearance.');
      return;
    }
    var pending=matches.find(x=>String(x.row.status).toLowerCase()==='pending');
    if(pending&&!confirm('A similar topic is currently awaiting institutional review:\\n\\n“'+pending.row.title+'”\\n\\nContinue? Your proposal will be flagged for lecturer review.'))return;
    var row={institution_id:institutionId,student_id:id,title,objectives,rationale,program,department:profile.department||null,intake_year:profile.intake_year==null?null:String(profile.intake_year),academic_year:String(new Date().getFullYear()),status:'pending',similarity_note:pending?'Possible overlap with pending topic '+pending.row.id:null};
    var result=await db.from('research_topic_vault').insert(row).select('id').single();if(result.error)throw result.error;
    await loadResearch();alert(pending?'Your topic was submitted and flagged for a lecturer to check for overlap.':'Your research topic has been screened against approved topics and submitted to the Research Vault.');
  }catch(error){console.error('Research topic screening failed:',error);alert('Could not screen or submit your topic: '+(error.message||error))}
  finally{if(button){button.disabled=false;button.innerHTML='<i class="fas fa-paper-plane"></i> Submit Topic for Review'}}
}
function openResearchModal(){var m=document.getElementById('ol-research-modal');if(m){m.classList.add('open');m.setAttribute('aria-hidden','false')}}
function closeResearchModal(){var m=document.getElementById('ol-research-modal');if(m){m.classList.remove('open');m.setAttribute('aria-hidden','true')}state.researchCurrent=null;state.researchFile=null}

function openResearchForm(existing){
  researchEnsureUI();state.researchCurrent=existing||null;state.researchFile=null;
  var body=document.getElementById('ol-research-modal-body'),title=document.getElementById('ol-research-modal-title');if(!body||!title)return;
  title.textContent=existing?'Submit Research Revision':'Submit Research Paper';
  body.innerHTML=`<form id="ol-research-form"><div class="ol-research-grid"><div class="ol-research-field"><label>Research Type</label><select id="ol-research-type" required><option value="proposal">Research Proposal</option><option value="final_paper">Research Project / Final Paper</option><option value="correction">Correction / Revised Paper</option></select></div><div class="ol-research-field"><label>Version</label><input id="ol-research-version" type="number" min="1" value="${researchEscape(existing?(Number(existing.version_number||1)+1):1)}" required></div></div><div class="ol-research-field"><label>Research Title</label><input id="ol-research-title" type="text" value="${researchEscape(existing?.title||'')}" required></div><div class="ol-research-field"><label>Assigned Supervisor</label><input id="ol-research-supervisor" type="text" value="${researchEscape(existing?.supervisor_name||'Awaiting institutional allocation')}" readonly aria-readonly="true"><small>The institution assigns supervisors. Students cannot select or change this field.</small></div><div class="ol-research-field"><label>Abstract / Notes</label><textarea id="ol-research-abstract" placeholder="Brief abstract or submission notes...">${researchEscape(existing?.abstract||'')}</textarea></div><div class="ol-research-field"><label>Research Document ${existing?'(upload the revised document)':''}</label><div class="ol-research-file"><i class="fas fa-file-arrow-up"></i><strong>Choose PDF or Word document</strong><small>Accepted: PDF, DOC, DOCX</small><input id="ol-research-file" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required><div id="ol-research-file-name" style="margin-top:7px;font-size:9px;font-weight:800;color:#0870d6"></div></div></div><div style="display:flex;justify-content:flex-end;gap:7px;margin-top:12px"><button class="ol-research-btn ol-research-muted" type="button" data-research-close>Cancel</button><button class="ol-research-btn ol-research-primary" type="submit"><i class="fas fa-paper-plane"></i> Submit to Lecturer</button></div></form>`;
  var type=document.getElementById('ol-research-type');if(existing?.submission_type&&type)type.value=existing.submission_type==='correction'?'correction':existing.submission_type;
  document.getElementById('ol-research-file')?.addEventListener('change',function(){state.researchFile=this.files?.[0]||null;var n=document.getElementById('ol-research-file-name');if(n)n.textContent=state.researchFile?state.researchFile.name:''});
  document.getElementById('ol-research-form')?.addEventListener('submit',submitResearch);openResearchModal();
}

async function ensureMammoth(){
  if(window.mammoth&&typeof window.mammoth.convertToHtml==='function')return window.mammoth;
  return await new Promise(function(resolve,reject){
    var old=document.querySelector('script[data-ol-mammoth]');if(old){old.addEventListener('load',function(){resolve(window.mammoth)});old.addEventListener('error',reject);return}
    var s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js';s.dataset.olMammoth='1';s.onload=function(){if(window.mammoth)resolve(window.mammoth);else reject(new Error('Mammoth library did not load.'))};s.onerror=function(){reject(new Error('Could not load the DOCX document editor.'))};document.head.appendChild(s);
  });
}

/* Load the browser DOCX generator only when a DOCX correction is submitted. */
async function ensureDocxGenerator(){
  if(window.docx&&window.docx.Document&&window.docx.Packer)return window.docx;
  return await new Promise(function(resolve,reject){
    var existing=document.querySelector('script[data-ol-docx-generator]');
    if(existing){existing.addEventListener('load',function(){if(window.docx)resolve(window.docx);else reject(new Error('DOCX generator did not load.'))});existing.addEventListener('error',function(){reject(new Error('Could not load the DOCX generator.'))});return}
    var s=document.createElement('script');
    s.src='https://cdn.jsdelivr.net/npm/docx@9.5.1/build/index.umd.js';
    s.dataset.olDocxGenerator='1';
    s.onload=function(){if(window.docx&&window.docx.Document&&window.docx.Packer)resolve(window.docx);else reject(new Error('DOCX generator did not load correctly.'))};
    s.onerror=function(){reject(new Error('Could not load the DOCX generator.'))};
    document.head.appendChild(s);
  });
}

function researchDocxTextRuns(node,docx){
  var out=[];
  function walk(n,marks){
    if(n.nodeType===3){
      var text=n.nodeValue||'';if(text)out.push(new docx.TextRun(Object.assign({text:text},marks)));return;
    }
    if(n.nodeType!==1)return;
    var tag=n.tagName.toLowerCase(),m=Object.assign({},marks);
    if(tag==='strong'||tag==='b')m.bold=true;
    if(tag==='em'||tag==='i')m.italics=true;
    if(tag==='u')m.underline={};
    if(tag==='s'||tag==='strike'||tag==='del')m.strike=true;
    Array.prototype.forEach.call(n.childNodes,function(c){walk(c,m)});
  }
  walk(node,{});return out.length?out:[new docx.TextRun({text:''})];
}

async function researchHtmlToDocxBlob(html,title){
  var docx=await ensureDocxGenerator();
  var parser=new DOMParser(),parsed=parser.parseFromString('<!doctype html><html><body>'+html+'</body></html>','text/html'),body=parsed.body;
  var children=[];
  function addNode(node){
    if(node.nodeType===3){if((node.nodeValue||'').trim())children.push(new docx.Paragraph({children:[new docx.TextRun({text:node.nodeValue})]}));return;}
    if(node.nodeType!==1)return;
    var tag=node.tagName.toLowerCase();
    if(/^h[1-6]$/.test(tag)){
      var level=Number(tag.substring(1));
      children.push(new docx.Paragraph({heading:docx.HeadingLevel['HEADING_'+level],children:researchDocxTextRuns(node,docx)}));return;
    }
    if(tag==='ul'||tag==='ol'){
      Array.prototype.forEach.call(node.children,function(li,index){
        var runs=researchDocxTextRuns(li,docx);
        if(tag==='ul')runs.unshift(new docx.TextRun({text:'• '}));
        else runs.unshift(new docx.TextRun({text:(index+1)+'. '}));
        children.push(new docx.Paragraph({children:runs}));
      });return;
    }
    if(tag==='br'){children.push(new docx.Paragraph({children:[new docx.TextRun({text:''})]}));return;}
    if(['p','div','section','article','blockquote'].includes(tag)){
      var runs=researchDocxTextRuns(node,docx);
      var alignment=tag==='blockquote'?docx.AlignmentType.LEFT:undefined;
      children.push(new docx.Paragraph({children:runs,alignment:alignment}));return;
    }
    var runs=researchDocxTextRuns(node,docx);
    if(runs.length)children.push(new docx.Paragraph({children:runs}));
  }
  Array.prototype.forEach.call(body.children,addNode);
  if(!children.length)children=[new docx.Paragraph({children:[new docx.TextRun({text:title||'Research Paper'})]})];
  var documentObj=new docx.Document({sections:[{properties:{},children:children}]});
  return await docx.Packer.toBlob(documentObj);
}

function researchCorrectionFileName(base,next,ext){
  var original=String(base&&base.document_name||'Research Paper').split(/[\/]/).pop();
  var stem=original.replace(/\.(docx?|html?)$/i,'').trim()||String(base&&base.title||'Research Paper').replace(/[^a-zA-Z0-9 _-]/g,'').trim()||'Research Paper';
  return stem+'_Correction_V'+next+'.'+ext;
}

async function signedResearchUrl(r){
  var db=researchClient();if(!db||!r?.document_path)throw new Error('Document path is missing.');
  var signed=await db.storage.from('research-papers').createSignedUrl(r.document_path,3600);if(signed.error)throw signed.error;return signed.data?.signedUrl||'';
}
function researchDecodeHtmlEntities(value){
  var t=document.createElement('textarea');
  t.innerHTML=String(value||'');
  return t.value;
}
function researchLooksLikeHtmlSource(value){
  var x=String(value||'').trim().toLowerCase();
  return /^<!doctype\s+html|^<html[\s>]|^<head[\s>]|^<body[\s>]/.test(x) || /<\/?(p|div|h[1-6]|table|strong|em|ul|ol|li|br)\b/i.test(x);
}
function stripHtmlDocument(raw){
  var text=String(raw||'').replace(/^\uFEFF/,'').trim();
  for(var pass=0;pass<3;pass++){
    var bodyMatch=text.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if(bodyMatch){
      var body=bodyMatch[1];
      if(researchLooksLikeHtmlSource(body))text=body;
      else return body;
    }else if(researchLooksLikeHtmlSource(text)){
      text=text.replace(/<!doctype[^>]*>/ig,'').replace(/<\/?(?:html|head|meta|title|style)[^>]*>/ig,'').trim();
      if(!researchLooksLikeHtmlSource(text))return text;
    }else{
      return text;
    }
    var decoded=researchDecodeHtmlEntities(text);
    if(decoded===text)break;
    text=decoded.trim();
  }
  var finalBody=text.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if(finalBody)return finalBody[1];
  return text.replace(/<!doctype[^>]*>/ig,'').replace(/<\/?(?:html|head|meta|title|style)[^>]*>/ig,'');
}

async function loadResearchInlineDocument(r,editor){
  if(!r?.document_path||!editor)throw new Error('Research document is not available.');
  var url=await signedResearchUrl(r);
  if(researchIsHtml(r)){
    var response=await fetch(url);if(!response.ok)throw new Error('Could not read the corrected document.');
    editor.innerHTML=stripHtmlDocument(await response.text());return 'html';
  }
  if(researchIsDocx(r)){
    var resp=await fetch(url);if(!resp.ok)throw new Error('Could not read the Word document.');
    var mammoth=await ensureMammoth(),ab=await resp.arrayBuffer(),converted=await mammoth.convertToHtml({arrayBuffer:ab});
    editor.innerHTML=converted.value||'<p>No editable text was found in this document.</p>';return 'docx';
  }
  throw new Error('This document type cannot be edited inline. PDF files remain view-only; submit a revised PDF when needed.');
}

function nextResearchVersion(base){
  var key=base?.research_group_id?String(base.research_group_id):null;
  var list=(state.research||[]).filter(function(x){
    if(key)return String(x.research_group_id||'')===key;
    return String(x.student_id)===String(base.student_id)&&String(x.title||'').trim().toLowerCase()===String(base.title||'').trim().toLowerCase();
  });
  return Math.max(1,Number(base?.version_number||1),...list.map(function(x){return Number(x.version_number)||1}))+1;
}

async function submitResearch(e){
  e.preventDefault();var db=researchClient(),id=researchUserId(),f=state.researchFile,existing=state.researchCurrent;
  if(!db||!id){alert('Please sign in again and reload the portal.');return}
  if(!f){alert('Please choose your research document.');return}
  var title=document.getElementById('ol-research-title')?.value.trim(),type=document.getElementById('ol-research-type')?.value,version=Number(document.getElementById('ol-research-version')?.value||1),supervisor=existing?.supervisor_name||null,abstractText=document.getElementById('ol-research-abstract')?.value.trim()||null;
  if(!title){alert('Research title is required.');return}
  if(!['proposal','final_paper','correction'].includes(type)){alert('Invalid research type selected.');return}
  if(f.size>10*1024*1024){alert('The selected document is larger than 10 MB.');return}
  if(!['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(f.type)&&!/\.(pdf|doc|docx)$/i.test(f.name)){alert('Please upload a PDF, DOC or DOCX document.');return}
  var btn=e.target.querySelector('button[type="submit"]');if(btn){btn.disabled=true;btn.textContent='Submitting to Lecturer...'}
  try{
  var studentProfile=(window.db&&window.db.currentUserProfile)||window.currentUserProfile||window.userProfile||{};
  var institutionId=window.CURRENT_INSTITUTION_ID||studentProfile.institution_id;
  if(!institutionId){alert('Your institution could not be verified. Please sign in again.');return}
  if(!existing){
    if(type!=='proposal'){alert('The first research document must be a Research Proposal.');return}
    var topicResult=await db.from('research_topic_vault').select('id,title,status,supervisor_name,supervisor_user_id').eq('student_id',id).eq('institution_id',institutionId).eq('status','approved').order('approved_at',{ascending:false}).limit(1);
    if(topicResult.error)throw topicResult.error;
    if(!topicResult.data||!topicResult.data.length){alert('Your research topic must be approved by the institution before you can submit a research document.');return}
    var approvedTopic=topicResult.data[0];
    var assignmentResult=await db.from('research_supervision_assignments').select('lecturer_id').eq('student_id',id).eq('institution_id',institutionId).eq('status','active').limit(2);
    if(assignmentResult.error)throw assignmentResult.error;
    if(!assignmentResult.data||assignmentResult.data.length!==1){alert('Your institution must allocate exactly one active research supervisor before document submission. Please contact the Research Office.');return}
    var supervisorResult=await db.from('consolidated_user_profiles_table').select('full_name').eq('user_id',assignmentResult.data[0].lecturer_id).eq('institution_id',institutionId).maybeSingle();
    if(supervisorResult.error)throw supervisorResult.error;
    supervisor=supervisorResult.data?.full_name||approvedTopic.supervisor_name||null;
    if(!supervisor){alert('Your assigned supervisor profile could not be verified. Please contact the Research Office.');return}
  }

    var path=id+'/'+Date.now()+'-'+f.name.replace(/[^a-zA-Z0-9._-]/g,'_');var up=await db.storage.from('research-papers').upload(path,f,{upsert:false,contentType:f.type||undefined});if(up.error)throw up.error;
    var row={student_id:id,version_number:existing?version:1,title:title,submission_type:type,supervisor_name:supervisor,abstract:abstractText,status:'submitted',document_name:f.name,document_path:up.data.path,submitted_at:new Date().toISOString(),updated_at:new Date().toISOString(),created_at:new Date().toISOString()};if(existing){row.research_group_id=existing.research_group_id||existing.id;}
    var ins=await db.from('research_submissions').insert({ ...row, institution_id: institutionId }).select().single();if(ins.error){await db.storage.from('research-papers').remove([up.data.path]);throw ins.error}
    closeResearchModal();await loadResearch();state.tab='research';document.querySelectorAll('#hub-online-learning [data-ol-tab]').forEach(function(x){x.classList.toggle('active',x.dataset.olTab==='research')});renderResearch();alert(existing?'Your corrected research has been submitted to the lecturer for review.':'Your research paper has been submitted successfully.');
  }catch(e2){console.error('Research submission failed:',e2);alert('Research submission failed: '+(e2.message||e2))}
  finally{if(btn){btn.disabled=false;btn.innerHTML='<i class="fas fa-paper-plane"></i> Submit to Lecturer'}}
}

async function renderResearchVersionHistory(current){
  var box=document.getElementById('ol-rs-history');if(!box||!current)return;
  var group=current.research_group_id?String(current.research_group_id):null;
  var list=(state.research||[]).filter(function(x){return group?String(x.research_group_id||'')===group:String(x.student_id)===String(current.student_id)&&String(x.title||'').trim().toLowerCase()===String(current.title||'').trim().toLowerCase()}).sort(function(a,b){return (Number(a.version_number)||1)-(Number(b.version_number)||1)});
  box.innerHTML=list.map(function(x){return `<button type="button" class="ol-rs-history-item ${String(x.id)===String(current.id)?'active':''}" data-rs-history="${researchEscape(x.id)}"><strong>V${researchEscape(x.version_number||1)} · ${researchEscape(researchTypeLabel(x.submission_type))}</strong><small>${researchEscape(fmtDateTime(x.submitted_at||x.created_at))} · ${researchEscape(researchStatusLabel(x.status))}</small></button>`}).join('')||'<div class="ol-rs-note">No version history available.</div>';
}


async function researchEnterBrowserFullscreen(){
  var modal=document.getElementById('ol-research-modal');
  var dialog=document.getElementById('ol-research-dialog');
  if(!modal||!dialog)return;
  modal.classList.add('research-browser-fullscreen');
  dialog.classList.add('ol-rs-fullscreen-dialog');
  document.body.classList.add('ol-rs-browser-fullscreen');
  try{
    if(document.fullscreenElement!==modal && modal.requestFullscreen){
      await modal.requestFullscreen({navigationUI:'hide'});
    }
  }catch(e){}
  researchUpdateFullscreenButton();
}

async function researchExitBrowserFullscreen(){
  try{
    if(document.fullscreenElement&&document.exitFullscreen)await document.exitFullscreen();
  }catch(e){}
  var modal=document.getElementById('ol-research-modal');
  var dialog=document.getElementById('ol-research-dialog');
  if(modal)modal.classList.remove('research-browser-fullscreen');
  if(dialog)dialog.classList.remove('ol-rs-fullscreen-dialog');
  document.body.classList.remove('ol-rs-browser-fullscreen');
  researchUpdateFullscreenButton();
}

function researchToggleFullscreen(){
  var dialog=document.getElementById('ol-research-dialog');
  if(document.fullscreenElement || dialog?.classList.contains('ol-rs-fullscreen-dialog')) researchExitBrowserFullscreen();
  else researchEnterBrowserFullscreen();
}

function researchUpdateFullscreenButton(){
  var b=document.querySelector('#ol-research-modal [data-rs-fullscreen]');
  if(!b)return;
  var active=!!document.fullscreenElement || !!document.querySelector('#ol-research-dialog.ol-rs-fullscreen-dialog');
  b.innerHTML=active?'<i class="fas fa-compress"></i> Exit Full Screen':'<i class="fas fa-expand"></i> Full Screen';
}

function researchBackToOnlineLearning(){
  if(document.fullscreenElement) researchExitBrowserFullscreen();
  closeResearchModal();
  state.tab='assignments';
  var tabs=document.querySelectorAll('#hub-online-learning [data-ol-tab]');
  tabs.forEach(function(t){t.classList.toggle('active',t.dataset.olTab==='assignments')});
  render();
  var hub=document.getElementById('hub-online-learning');
  if(hub)hub.scrollIntoView({behavior:'smooth',block:'start'});
}

async function openResearchViewer(id,editMode){
  var r=state.research.find(function(x){return String(x.id)===String(id)});if(!r)return;
  state.researchCurrent=r;researchEnsureUI();var body=document.getElementById('ol-research-modal-body'),title=document.getElementById('ol-research-modal-title');if(!body||!title)return;
  title.textContent=(r.title||'Research Paper')+' · Version '+(r.version_number||1);
  var sub=document.getElementById('ol-research-modal-subtitle');
  if(sub)sub.textContent=(r.student_name||r.student_full_name||'Student')+' · '+(r.admission_number||r.student_admission_number||'Research Paper')+' · Version '+(r.version_number||1);
  body.innerHTML=`<div class="ol-rs-workspace"><section class="ol-rs-document"><div class="ol-rs-document-head"><strong id="ol-rs-doc-name">${researchEscape(r.document_name||'Research Document')}</strong><div style="display:flex;gap:5px;flex-wrap:wrap"><button class="ol-research-btn ol-research-secondary" type="button" data-rs-download><i class="fas fa-download"></i> Download</button>${String(r.status||'').toLowerCase()==='revision_required'&&researchIsEditableDocument(r)?'<button class="ol-research-btn ol-research-primary" type="button" data-rs-edit><i class="fas fa-pen-to-square"></i> Edit Inline</button>':''}</div></div><div id="ol-rs-doc-content" style="min-height:520px"></div></section><aside class="ol-rs-side"><h4>Research Review</h4><div class="ol-rs-side-section"><div style="font-size:9px;color:#71859c">Status</div><div style="margin-top:5px">${researchStatusPill(r.status)}</div></div><div class="ol-rs-side-section"><div style="font-size:9px;color:#71859c">Research Type</div><div style="font-size:10px;font-weight:800;color:#18304d;margin-top:4px">${researchEscape(researchTypeLabel(r.submission_type))}</div></div><div class="ol-rs-side-section"><div style="font-size:9px;color:#71859c">Supervisor</div><div style="font-size:10px;font-weight:800;color:#18304d;margin-top:4px">${researchEscape(r.supervisor_name||'—')}</div></div>${r.feedback?`<div class="ol-rs-side-section"><div style="font-size:9px;color:#71859c;font-weight:800">LECTURER FEEDBACK</div><div class="ol-research-feedback" style="margin-top:6px">${researchEscape(r.feedback)}</div></div>`:''}<div class="ol-rs-side-section"><h4 style="margin-bottom:7px">Version History</h4><div class="ol-rs-history" id="ol-rs-history"></div></div><div class="ol-rs-side-section"><div class="ol-rs-note">When a lecturer requests revision, edit the document here and submit the new version. The previous version remains unchanged.</div></div><div id="ol-rs-submit-area"></div></aside></div>`;
  openResearchModal();await renderResearchVersionHistory(r);await loadResearchDocumentForViewer(r,!!editMode);
}

async function loadResearchDocumentForViewer(r,editMode){
  var host=document.getElementById('ol-rs-doc-content');if(!host)return;
  if(String(r.document_name||'').toLowerCase().match(/\.pdf$/)){try{var url=await signedResearchUrl(r);host.innerHTML='<iframe class="ol-rs-pdf" src="'+researchEscape(url)+'" title="Research document"></iframe>'}catch(e){host.innerHTML='<div class="ol-research-empty">Could not open the PDF: '+researchEscape(e.message||e)+'</div>'}return}
  host.innerHTML='<div style="padding:30px;text-align:center;color:#71859c;font-size:10px"><i class="fas fa-spinner fa-spin"></i> Loading document...</div>';
  try{
    var editor=document.createElement('div');editor.id='ol-rs-inline-editor';editor.className='ol-rs-editor';editor.contentEditable=editMode?'true':'false';
    var kind=await loadResearchInlineDocument(r,editor);host.innerHTML='';
    if(editMode){
      var toolbar=document.createElement('div');toolbar.className='ol-rs-editor-toolbar';toolbar.innerHTML='<button class="ol-rs-tool" type="button" data-cmd="bold"><b>B</b></button><button class="ol-rs-tool" type="button" data-cmd="italic"><i>I</i></button><button class="ol-rs-tool" type="button" data-cmd="underline"><u>U</u></button><button class="ol-rs-tool" type="button" data-rce-color>A</button><input type="color" data-rce-color-picker value="#000000" title="Text color" style="width:30px;height:28px;padding:2px"><button class="ol-rs-tool" type="button" data-rce-highlight>▰</button><input type="color" data-rce-highlight-picker value="#ffff00" title="Highlight color" style="width:30px;height:28px;padding:2px"><button class="ol-rs-tool" type="button" data-cmd="insertUnorderedList">• List</button><button class="ol-rs-tool" type="button" data-cmd="insertOrderedList">1. List</button><button class="ol-rs-tool" type="button" data-cmd="justifyLeft">Left</button><button class="ol-rs-tool" type="button" data-cmd="justifyCenter">Center</button><button class="ol-rs-tool" type="button" data-cmd="justifyRight">Right</button><button class="ol-rs-tool" type="button" data-cmd="undo">↶</button><button class="ol-rs-tool" type="button" data-cmd="redo">↷</button>';
      var savedRange=null;
      function saveRange(){var s=window.getSelection();if(s&&s.rangeCount&&editor.contains(s.getRangeAt(0).commonAncestorContainer))savedRange=s.getRangeAt(0).cloneRange()}
      function restoreRange(){editor.focus({preventScroll:true});if(savedRange){var s=window.getSelection();s.removeAllRanges();s.addRange(savedRange)}}
      editor.addEventListener('mouseup',saveRange);editor.addEventListener('keyup',saveRange);editor.addEventListener('touchend',saveRange,{passive:true});
      toolbar.addEventListener('mousedown',function(ev){
        var b=ev.target.closest('[data-cmd]');
        if(b){ev.preventDefault();restoreRange();document.execCommand(b.dataset.cmd,false,null);saveRange();return}
        if(ev.target.closest('[data-rce-color]')||ev.target.closest('[data-rce-highlight]')){ev.preventDefault();saveRange()}
      });
      var cp=toolbar.querySelector('[data-rce-color-picker]'),hp=toolbar.querySelector('[data-rce-highlight-picker]');
      if(cp)cp.addEventListener('input',function(){restoreRange();document.execCommand('foreColor',false,this.value);saveRange()});
      if(hp)hp.addEventListener('input',function(){restoreRange();document.execCommand('hiliteColor',false,this.value);saveRange()});
      host.appendChild(toolbar);
    }
    if(editMode){
      var save=document.createElement('div');
      save.className='ol-rs-correction-actions';
      save.style.cssText='position:sticky;top:43px;z-index:19;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 10px;background:#fff;border-bottom:1px solid #cbd8e5;box-shadow:0 2px 6px rgba(20,40,60,.08)';
      save.innerHTML='<div style="display:flex;align-items:center;gap:7px;font-size:11px;font-weight:800;color:#173452"><i class="fas fa-pen-to-square"></i><span>Correction Mode</span><span style="font-size:9px;font-weight:600;color:#71859c">Edit the paper, then submit your corrected version.</span></div><div style="display:flex;gap:7px;flex-wrap:wrap;margin-left:auto"><button class="ol-research-btn ol-research-muted" type="button" data-rs-view-only>View Only</button><button class="ol-research-btn ol-research-primary" type="button" data-rs-submit-correction><i class="fas fa-paper-plane"></i> Submit Correction to Lecturer</button></div>';
      host.appendChild(save);
      host.appendChild(editor);
      editor.addEventListener('input',function(){editor.dataset.dirty='1'});
    }else{
      host.appendChild(editor);
    }
    
    if(!editMode){
      var viewFooter=document.createElement('div');
      viewFooter.className='ol-rs-view-footer';
      viewFooter.style.cssText='display:flex;justify-content:center;align-items:center;gap:18px;padding:8px 10px;background:#fff;border-top:1px solid #dbe5ee;color:#18304d;font-size:10px;font-weight:800;position:sticky;bottom:0;z-index:15';
      viewFooter.innerHTML='<span>Research Paper View</span><span style="font-weight:500;color:#71859c">Use the scroll bar to read the full document</span>';
      host.appendChild(viewFooter);
    }

    if(kind==='docx'&&!editMode){var note=document.createElement('div');note.className='ol-rs-note';note.style.cssText='padding:8px 14px;background:#fff;border-top:1px solid #dbe6ef';note.textContent='Word document preview converted for browser viewing.';host.appendChild(note)}
  }catch(e){host.innerHTML='<div class="ol-research-empty"><i class="fas fa-circle-exclamation"></i><strong>Could not open this document</strong><br>'+researchEscape(e.message||e)+'</div>'}
}

async function saveInlineResearchCorrection(){
  var base=state.researchCurrent,editor=document.getElementById('ol-rs-inline-editor'),db=researchClient(),id=researchUserId();
  if(!base||!editor){alert('The correction editor is not ready. Please reopen the paper and try again.');return;}
  if(!db||!id){alert('Your student session is not available. Please sign in again and reload the portal.');return;}
  if(String(base.status||'').toLowerCase()!=='revision_required')return alert('This research is not currently awaiting revision.');
  var html=editor.innerHTML.trim();if(!html)return alert('There is no corrected document content to submit.');
  var next=nextResearchVersion(base),now=new Date().toISOString();
  var original=String(base.document_name||base.document_path||'').toLowerCase();
  var isDocx=/\.docx?$/.test(original),isHtml=/\.html?$/.test(original);
  if(!isDocx&&!isHtml)return alert('This document type cannot be submitted through the inline editor.');

  var ext=isDocx?'docx':'html';
  var filename=researchCorrectionFileName(base,next,ext);
  var path=id+'/'+(base.research_group_id||base.id)+'/corrections/'+Date.now()+'_'+filename;
  var fileBlob;
  try{
    if(isDocx){
      /* The browser editor is HTML, but a DOCX submission must be a real DOCX. */
      fileBlob=await researchHtmlToDocxBlob(html,base.title||'Research Paper');
    }else{
      var wrapper='<!doctype html><html><head><meta charset=\"utf-8\"><title>'+researchEscape(base.title||'Research Correction')+'</title><style>body{font-family:Arial,sans-serif;line-height:1.7;max-width:850px;margin:40px auto;padding:0 40px;color:#202b38}img{max-width:100%}</style></head><body>'+html+'</body></html>';
      fileBlob=new Blob([wrapper],{type:'text/html'});
    }
    var upload=await db.storage.from('research-papers').upload(path,fileBlob,{contentType:isDocx?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'text/html',upsert:false});
    if(upload.error)throw upload.error;
    var payload={student_id:id,research_group_id:base.research_group_id||base.id,version_number:next,title:base.title,submission_type:'correction',supervisor_name:base.supervisor_name||null,abstract:base.abstract||null,status:'submitted',document_name:filename,document_path:upload.data.path,feedback:null,reviewed_by:null,reviewed_at:null,submitted_at:now,created_at:now,updated_at:now};
    var ins=await db.from('research_submissions').insert({ ...payload, institution_id: window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id }).select().single();
    if(ins.error){try{await db.storage.from('research-papers').remove([path])}catch{};throw ins.error;}
    alert('Correction submitted to the lecturer for review as Version '+next+'.');
    await loadResearch();state.researchCurrent=ins.data;await openResearchViewer(ins.data.id,false);
  }catch(e){
    console.error('Research correction submission failed:',e);
    alert('Correction could not be submitted: '+(e.message||e));
  }
}


async function downloadCurrentResearch(){var r=state.researchCurrent;if(!r)return;try{var url=await signedResearchUrl(r);var a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.click()}catch(e){alert('Could not download the document: '+(e.message||e))}}

async function viewResearch(id){await openResearchViewer(id,false)}

function bindResearch(){
  researchEnsureUI();
  var modal=document.getElementById('ol-research-modal');
  if(modal&&!modal.dataset.researchViewerControls){
    modal.dataset.researchViewerControls='1';
    modal.addEventListener('click',function(e){
      var fs=e.target.closest('[data-rs-fullscreen]');
      if(fs){e.preventDefault();researchToggleFullscreen();return}
      var back=e.target.closest('[data-rs-back-online]');
      if(back){e.preventDefault();researchBackToOnlineLearning();return}
      var submitCorrection=e.target.closest('[data-rs-submit-correction]');
      if(submitCorrection){e.preventDefault();submitCorrection.disabled=true;Promise.resolve(saveInlineResearchCorrection()).finally(function(){submitCorrection.disabled=false});return}
      var viewOnly=e.target.closest('[data-rs-view-only]');
      if(viewOnly){e.preventDefault();if(state.researchCurrent)loadResearchDocumentForViewer(state.researchCurrent,false);return}
      var closePaper=e.target.closest('[data-research-close]');
      if(closePaper){e.preventDefault();closeResearchModal();return}
    });
  }
  if(!document.documentElement.dataset.researchFullscreenKeys){
    document.documentElement.dataset.researchFullscreenKeys='1';
    document.addEventListener('fullscreenchange',function(){
      var d=document.getElementById('ol-research-dialog');
      if(d&&!document.fullscreenElement)d.classList.remove('ol-rs-fullscreen-dialog');
      researchUpdateFullscreenButton();
    });
    document.addEventListener('keydown',function(e){
      if(e.key!=='Escape')return;
      var d=document.getElementById('ol-research-dialog');
      if(document.fullscreenElement){
        e.preventDefault();researchExitBrowserFullscreen();return;
      }
      if(d&&d.classList.contains('ol-rs-fullscreen-dialog')){
        e.preventDefault();researchExitBrowserFullscreen();
      }
    },true);
  }
  document.querySelectorAll('#hub-online-learning [data-ol-tab]').forEach(function(b){if(b.dataset.researchBound)return;b.dataset.researchBound='1';b.addEventListener('click',function(){if(this.dataset.olTab==='research'){state.tab='research';document.querySelectorAll('#hub-online-learning [data-ol-tab]').forEach(function(x){x.classList.toggle('active',x===b)});loadResearch().then(renderResearch)}})});
  var hub=document.getElementById('hub-online-learning');
  if(hub&&!hub.dataset.researchClicks){
    hub.dataset.researchClicks='1';
    hub.addEventListener('click',function(e){
      var n=e.target.closest('[data-research-new]');if(n){openResearchForm();return}
      var v=e.target.closest('[data-research-view]');if(v){viewResearch(v.dataset.researchView);return}
      var ed=e.target.closest('[data-research-edit]');if(ed){openResearchViewer(ed.dataset.researchEdit,true);return}
      var rv=e.target.closest('[data-research-revise]');if(rv){var r=state.research.find(function(x){return String(x.id)===String(rv.dataset.researchRevise)});if(r)openResearchForm(r);return}
      var rf=e.target.closest('[data-research-refresh]');if(rf){loadResearch().then(renderResearch);return}
      var c=e.target.closest('[data-research-close]');if(c){closeResearchModal();return}
      var dl=e.target.closest('[data-rs-download]');if(dl){downloadCurrentResearch();return}
      var ie=e.target.closest('[data-rs-edit]');if(ie){if(state.researchCurrent)loadResearchDocumentForViewer(state.researchCurrent,true);return}
      var so=e.target.closest('[data-rs-submit-correction]');if(so){saveInlineResearchCorrection();return}
      var vo=e.target.closest('[data-rs-view-only]');if(vo){if(state.researchCurrent)loadResearchDocumentForViewer(state.researchCurrent,false);return}
      var vh=e.target.closest('[data-rs-history]');if(vh){openResearchViewer(vh.dataset.rsHistory,false);return}
    });
  }
  var modal=document.getElementById('ol-research-modal');if(modal&&!modal.dataset.researchModalBound){modal.dataset.researchModalBound='1';modal.addEventListener('click',function(e){if(e.target===modal)closeResearchModal()})}
}


function ensureAssignmentEnhancementStyles(){
  if(document.getElementById('ol-assignment-enhancement-styles'))return;
  var st=document.createElement('style');st.id='ol-assignment-enhancement-styles';st.textContent=`
    #hub-online-learning .ol-dropzone{position:relative;border:2px dashed #b9d2e6;transition:.18s ease;cursor:pointer}
    #hub-online-learning .ol-dropzone:hover,#hub-online-learning .ol-dropzone.dragover{border-color:#087bf0;background:#eef7ff;transform:translateY(-1px)}
    #hub-online-learning .ol-dropzone input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
    #hub-online-learning .ol-existing-file{display:flex;align-items:center;gap:10px;margin-top:10px;padding:10px 12px;border:1px solid #e1eaf2;border-radius:9px;background:#f8fbfe}
    #hub-online-learning .ol-existing-file>i{font-size:20px;color:#087bf0}.ol-existing-file div{flex:1;min-width:0}.ol-existing-file strong,.ol-existing-file span{display:block}.ol-existing-file strong{font-size:10px;color:#18304d}.ol-existing-file span{font-size:9px;color:#71859c;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #hub-online-learning .ol-btn-danger{background:#fff0f1!important;color:#b42338!important;border:1px solid #fecdd3!important}
    #ol-result-modal .ol-result-viewer-head{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:10px 12px;border:1px solid #e1eaf2;border-radius:10px;background:#f8fbfe;margin-bottom:10px}.ol-result-viewer-head strong,.ol-result-viewer-head span{display:block}.ol-result-viewer-head strong{font-size:12px;color:#18304d}.ol-result-viewer-head span{font-size:9px;color:#71859c;margin-top:3px}
    #ol-result-modal .ol-result-score-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}.ol-result-score-grid>div{padding:10px;border:1px solid #e1eaf2;border-radius:9px;text-align:center;background:#fff}.ol-result-score-grid strong{display:block;font-size:19px;color:#087bf0}.ol-result-score-grid small{display:block;font-size:9px;color:#71859c;margin-top:2px}
    #ol-result-modal .ol-result-layout{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:10px;min-height:560px}.ol-result-section-title{font-size:11px;font-weight:800;color:#18304d;margin:0 0 6px}.ol-result-document{height:540px;overflow:auto;border:1px solid #dbe6ef;border-radius:10px;background:#f3f6f9;padding:12px}.ol-result-paper{max-width:820px;min-height:500px;margin:0 auto;background:#fff;padding:42px 48px;box-shadow:0 3px 14px rgba(15,23,42,.08);color:#202b38;line-height:1.7;font-size:12px}.ol-result-paper img{max-width:100%;height:auto}.ol-result-paper table{max-width:100%;border-collapse:collapse}.ol-result-paper td,.ol-result-paper th{border:1px solid #dbe6ef;padding:5px}.ol-result-pdf,.ol-result-html{width:100%;height:100%;min-height:510px;border:0;background:#fff;border-radius:7px}.ol-result-side{display:flex;flex-direction:column;gap:9px}.ol-result-feedback,.ol-result-history,.ol-result-note{padding:12px;border:1px solid #e1eaf2;border-radius:10px;background:#fff}.ol-result-feedback h4,.ol-result-history h4{margin:0 0 8px;font-size:10px;color:#18304d}.ol-result-feedback>div{font-size:10px;line-height:1.65;color:#526b86;white-space:pre-wrap}.ol-result-history p{margin:5px 0;font-size:9px;color:#64748b}.ol-result-note{font-size:9px;line-height:1.55;color:#607994;background:#f8fbfe}
    .ol-doc-loading,.ol-doc-empty{height:100%;min-height:300px;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;color:#71859c;font-size:10px;text-align:center}.ol-doc-loading i{font-size:20px;color:#087bf0}
    @media(max-width:800px){#ol-result-modal .ol-result-layout{grid-template-columns:1fr}.ol-result-side{display:grid;grid-template-columns:1fr 1fr}.ol-result-note{grid-column:1/-1}.ol-result-document{height:480px}.ol-result-paper{padding:25px 22px}.ol-result-viewer-head{flex-wrap:wrap}}
    @media(max-width:560px){#ol-result-modal .ol-result-score-grid{grid-template-columns:1fr 1fr}.ol-result-score-grid>div:last-child{grid-column:1/-1}.ol-result-side{display:block}.ol-result-side>*{margin-bottom:8px}.ol-result-viewer-head .ol-btn{width:100%}}
  `;document.head.appendChild(st);
}

function initResearch(){researchEnsureUI();bindResearch();loadResearch()}

var _originalRender=render;
render=function(){if(state.tab==='research'){renderResearch();return}_originalRender.apply(this,arguments)};

var bootBound=false;
function boot(){
  if(!document.getElementById('hub-online-learning'))return;
  if(!bootBound){bind();bootBound=true}
  // Re-run research loading too; the first attempt may precede auth restore.
  initResearch();
  loadData();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
document.addEventListener('appReady',function(){setTimeout(boot,300)});
document.addEventListener('click',function(e){
  var link=e.target&&e.target.closest?e.target.closest('[data-tab="hub-online-learning"]'):null;
  if(link)setTimeout(boot,350);
});
window.NCHSMStudentOnlineLearning=window.NCHSMStudentOnlineLearning||{};
window.NCHSMStudentOnlineLearning.load=function(){boot()};
window.NCHSMStudentOnlineLearning.refresh=function(){state.moduleDisabled=false;return loadData()};
window.NCHSMStudentOnlineLearning.deleteSubmissionDocument=deleteSubmissionDocument;
window.NCHSMStudentOnlineLearning.viewResult=viewResult;
// Legacy inline handlers in the student portal call this function by its global name.
window.deleteSubmissionDocument=deleteSubmissionDocument;
})();

/* Optional Research Topics Vault is not deployed in this build; avoid a failing 404 request. */
