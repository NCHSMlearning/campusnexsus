/* Student NCK results — own published and approved tenant-scoped records only. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let rows=[],busy=false,loaded=false,columnConfigs=new Map();
 const typeOf=r=>String(r.assessment_type||'').toUpperCase()==='XY_FORMS'?'XY_FORMS':'ASSESSMENT';
 const columnsOf=r=>{const type=typeOf(r)==='XY_FORMS'?'XY_FORMS':'ASSESSMENT_CASE',configured=columnConfigs.get(String(r.academic_year||'')+'::'+type);if(Array.isArray(configured)&&configured.length)return configured;return type==='XY_FORMS'?['MED1','MED2','MED3','MCH1','MCH2','MCH3','MAT1','MAT2','MAT3','PEAD1','PEAD2','SURG1','SURG2','SURG3','OPD','NBU1','NBU2','THEATRE','PSYCHIATRY','RURALS','DISTRICT','SPECIAL']:['ANC WARD','IMMUNIZATION ASSESSMENT','NURSING CARE','PSYCHIATRY ASSESSMENT','NBU ASSESSMENT','MIDWIFERY ASSESSMENT','WARD MANAGEMENT','MCH/FP CLINIC','PSYCHIATRY CASE STUDY','GENERAL NURSING CASE STUDY','MIDWIFERY CASE STUDY','COMMUNITY DIAGNOSIS'];};
 const scoresOf=r=>{let v=r.scores||{};if(typeof v==='string'){try{v=JSON.parse(v)}catch(_){v={}}}return v&&typeof v==='object'&&!Array.isArray(v)?v:{}};
 const enteredOf=r=>{const scores=scoresOf(r),present=Array.isArray(r.score_presence)?new Set(r.score_presence):new Set(Object.keys(scores).filter(k=>scores[k]!==null&&scores[k]!==undefined&&scores[k]!==''&&Number.isFinite(Number(scores[k]))&&Number(scores[k])!==0));return Object.entries(scores).filter(([k,v])=>present.has(k)&&v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=100);};
 const set=(id,v)=>{const n=$(id);if(n)n.textContent=v};
 function renderGroup(type,hostId,countId){
  const host=$(hostId);if(!host)return;
  const list=rows.filter(r=>typeOf(r)===type);set(countId,list.length);
  if(!list.length){host.innerHTML='<div class="nckj-empty">No published '+(type==='XY_FORMS'?'XY FORMS':'assessment')+' marks are available yet.</div>';return;}
  host.innerHTML=list.map((r,i)=>{
   const scores=scoresOf(r),entries=enteredOf(r),expected=columnsOf(r).length;
   const legacyPartial=r.published===true&&String(r.approval_status||'').toLowerCase()==='approved'&&entries.length<expected;
   const title=type==='XY_FORMS'?'XY FORMS • Clinical practice record':'ASSESSMENT • Case-based clinical assessment';
   return '<article class="nckj-sheet-card"><header><div><strong>'+esc(title)+'</strong><small>'+esc(r.block||'')+' '+(r.academic_year?'• Intake '+esc(r.academic_year):'')+'</small></div><div class="nckj-final"><small>Final score</small><b>'+esc(r.final_score??'—')+'%</b><em>'+esc(r.grade||r.status||'')+'</em></div></header>'+(legacyPartial?'<p class="nckj-empty">Historical published result: the legacy system did not record whether zero values were intentionally entered or left blank. Detailed area entries may be incomplete.</p>':'')+'<div class="nckj-mini">'+entries.slice(0,4).map(([k,v])=>'<span class="'+(Number(v)===0?'is-zero':'is-scored')+'"><small>'+esc(k)+'</small><b>'+esc(v)+'</b></span>').join('')+'</div><div class="nckj-full" id="nckj-'+type+'-'+i+'" hidden><div class="nckj-detail-grid">'+entries.map(([k,v])=>'<div class="nckj-score '+(Number(v)===0?'is-zero':'is-scored')+'"><strong>'+esc(k)+'</strong><b>'+esc(v)+'</b></div>').join('')+'</div></div><button type="button" class="secondary nckj-toggle" data-open="'+type+'-'+i+'">View full marks ('+entries.length+')</button></article>';
  }).join('');
  list.forEach((r,i)=>{const b=host.querySelector('[data-open="'+type+'-'+i+'"]');if(b)b.addEventListener('click',()=>{const d=$('nckj-'+type+'-'+i);d.hidden=!d.hidden;b.textContent=d.hidden?'View full marks ('+enteredOf(r).length+')':'Hide full marks';});});
 }
 function render(){
  renderGroup('XY_FORMS','nckj-xy','nckj-xy-count');renderGroup('ASSESSMENT','nckj-assessment','nckj-assessment-count');
  const finals=rows.map(r=>Number(r.final_score)).filter(n=>Number.isFinite(n)&&n>=0);
  const xyRows=rows.filter(r=>typeOf(r)==='XY_FORMS');
  const assessmentRows=rows.filter(r=>typeOf(r)==='ASSESSMENT');
  const uniqueAreas=list=>new Set(list.flatMap(r=>enteredOf(r).map(([key])=>String(key).trim().toLowerCase()).filter(Boolean)));
  const xyCount=uniqueAreas(xyRows).size,assessmentCount=uniqueAreas(assessmentRows).size;
  const xyExpected=xyRows.length?Math.max(...xyRows.map(r=>columnsOf(r).length)):22,assessmentExpected=assessmentRows.length?Math.max(...assessmentRows.map(r=>columnsOf(r).length)):12;
  const xyCoverage=Math.min(100,xyCount/xyExpected*100),assessmentCoverage=Math.min(100,assessmentCount/assessmentExpected*100);
  const items=xyCount+assessmentCount;
  const mean=finals.length?finals.reduce((a,b)=>a+b,0)/finals.length:null;
  const coverage=Math.min(100,(xyCount+assessmentCount)/(xyExpected+assessmentExpected)*100);
  set('nckj-completion-percent',coverage.toFixed(0)+'%');
  set('nckj-completion-caption','XY FORMS: '+xyCount+' of '+xyExpected+' areas ('+xyCoverage.toFixed(0)+'%). Assessment: '+assessmentCount+' of '+assessmentExpected+' areas ('+assessmentCoverage.toFixed(0)+'%). Coverage counts distinct clinical areas with recorded marks, not the number of score sheets.');
  set('nckj-coverage-count',xyCount+'/'+xyExpected+' XY areas · '+assessmentCount+'/'+assessmentExpected+' assessment areas recorded');
  const ring=$('nckj-completion-ring');if(ring)ring.style.background='conic-gradient(var(--nck-accent) '+coverage+'%,#e8edf2 '+coverage+'%)';
  const coverageBar=$('nckj-coverage-bar');if(coverageBar)coverageBar.style.width=coverage+'%';
  set('nckj-total',rows.length);set('nckj-items',items);set('nckj-average',mean===null?'—':mean.toFixed(2)+'%');
  set('nckj-high',finals.length?Math.max(...finals).toFixed(2)+'%':'—');set('nckj-low',finals.length?Math.min(...finals).toFixed(2)+'%':'—');
  const pct=mean===null?0:Math.max(0,Math.min(100,mean));set('nckj-journey-percent',mean===null?'—':pct.toFixed(1)+'%');
  const bar=$('nckj-journey-bar');if(bar)bar.style.width=pct+'%';
  set('nckj-journey-caption',mean===null?'No published numeric marks are available yet.':'Your overall mean is '+mean.toFixed(2)+'% across '+finals.length+' published NCK score sheet(s).');
  set('nckj-last-updated','Your published NCK results • Updated '+new Date().toLocaleString());
 }
 async function load(){
  if(busy)return;busy=true;
  try{
   const client=window.app?.supabase||window.supabaseClient||window.supabase||window.db?.supabase;
   const p=window.currentUserProfile||window.app?.user||window.db?.currentUserProfile;
   const uid=window.currentUserId||p?.user_id||p?.id||client?.auth?.getUser&& (await client.auth.getUser()).data?.user?.id;
   const tenant=window.CURRENT_INSTITUTION_ID||p?.institution_id;
   if(!client?.from||!uid||!tenant)throw new Error('Your student account is still loading. Please refresh.');
   const {data,error}=await client.from('nck_marks').select('id,student_id,institution_id,student_name,admission_number,assessment_type,scores,score_presence,final_score,grade,status,approval_status,published,block,academic_year,subject_name,program,published_at').eq('student_id',uid).eq('institution_id',tenant).eq('published',true).eq('approval_status','approved').order('academic_year',{ascending:false});
   if(error)throw error;rows=Array.isArray(data)?data:[];columnConfigs=new Map();try{const cfg=await client.from('institution_nck_column_configs').select('intake_year,sheet_type,columns').eq('institution_id',tenant).eq('program','KRCHN');if(cfg.error)throw cfg.error;(cfg.data||[]).forEach(c=>{if(Array.isArray(c.columns)&&c.columns.length)columnConfigs.set(String(c.intake_year||'')+'::'+String(c.sheet_type||'').toUpperCase(),c.columns.map(String));});}catch(configError){console.warn('[Student NCK results] Custom column config unavailable; using standard templates.',configError.message);}loaded=true;render();
  }catch(e){console.error('[Student NCK results]',e);['nck-xy','nck-assessment'].forEach(id=>{if($(id))$(id).innerHTML='<div class="nckj-empty">'+esc(e.message||'Unable to load published NCK marks.')+'</div>';});}
  finally{busy=false;}
 }
 window.nckScoreJourney={load,refresh:load};
 document.addEventListener('click',e=>{if(e.target.closest?.('[data-tab="nck-score-journey"]'))setTimeout(load,180);});
 const bind=()=>{const b=$('nckj-refresh');if(b&&!b.dataset.bound){b.dataset.bound='1';b.addEventListener('click',load);} };
 const isActive=()=>{const p=$('nck-score-journey');return !!p&&(p.classList.contains('active')||p.style.display==='block'||(window.nchsmGetInitialTab&&window.nchsmGetInitialTab()==='nck-score-journey'));};
 const autoInitialize=()=>{bind();if(isActive())load();};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',autoInitialize);else autoInitialize();
 document.addEventListener('appReady',autoInitialize);
 document.addEventListener('supabaseReady',autoInitialize);
 // The student shell may restore its saved tab before Supabase auth finishes.
 // Retry briefly so the initial NCK deep link loads without requiring a manual refresh.
 let initAttempts=0;
 const retryInitialLoad=()=>{if(!isActive()||loaded)return;if((window.app?.supabase||window.supabaseClient||window.supabase)&& (window.currentUserProfile||window.app?.user||window.db?.currentUserProfile)){load();return;}if(++initAttempts<20)setTimeout(retryInitialLoad,350);};
 setTimeout(retryInitialLoad,250);
})();
