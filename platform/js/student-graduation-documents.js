/* Student-facing graduation journey.
 * Read-only student view. Official clearance and certificate issuance remain institutional actions.
 * Loads after the authenticated student + institution context is ready and refreshes on tab entry.
 */
(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const norm = value => String(value == null ? '' : value).trim().toLowerCase().replace(/\s+/g,' ');
  const client = () => window.db?.supabase || window.supabaseClient || window.supabase || null;
  const profile = () => window.currentUserProfile || window.db?.currentUserProfile || {};
  const label = value => ({cleared:'Cleared',waived:'Waived',approved:'Approved',rejected:'Not approved',pending:'Pending'}[norm(value)] || 'Pending');
  const setText = (id,value) => { const el=byId(id); if(el) el.textContent=value; };

  function renderClearance(row) {
    const host=byId('studentDocsClearanceList'); if(!host) return;
    if(!row){host.innerHTML='<div class="student-docs-loading">Your institution has not started a graduation clearance record for your account yet.</div>';return;}
    const rows=[['Finance',row.finance_status],['Library',row.library_status],['Clinical',row.clinical_status],['Administration',row.administration_status]];
    host.innerHTML=rows.map(([name,status])=>'<div class="student-docs-clearance-row"><div><strong>'+esc(name)+'</strong><small>Updated by your institution</small></div><span class="student-docs-state '+(['cleared','waived'].includes(norm(status))?norm(status):'')+'">'+esc(label(status))+'</span></div>').join('');
  }
  function renderDocuments(rows) {
    const host=byId('studentDocsIssuedList'); if(!host)return;
    setText('studentDocsCount',rows.length+' issued '+(rows.length===1?'record':'records'));
    host.innerHTML=rows.length?rows.map(doc=>'<div class="student-docs-doc"><div><strong>'+esc(String(doc.document_type||'Academic document').replace(/[_-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase()))+'</strong><small>Document No. '+esc(doc.document_number||'Not assigned')+' · Issued '+esc(doc.issued_at?new Date(doc.issued_at).toLocaleDateString():'Date not recorded')+'</small></div><span class="student-docs-state cleared">Issued</span></div>').join(''):'<div class="student-docs-loading">No academic documents have been issued to your account yet. Official documents will appear here after institutional approval.</div>';
  }
  const passDecision = (row, passMark) => { const state=norm(row?.final_status||row?.status); if(['pass','passed','competent','complete','completed'].includes(state))return true; if(['fail','failed','not competent','not passed'].includes(state))return false; const grade=norm(row?.final_grade||row?.grade); if(['pass','passed','competent'].includes(grade))return true; if(['fail','failed','not competent'].includes(grade))return false; const score=Number(row?.final_score); if(row?.final_score!==null&&row?.final_score!==undefined&&Number.isFinite(score)&&Number.isFinite(Number(passMark)))return score>=Number(passMark); return null; };
  const approvedPublished = row => row?.published===true && (!norm(row?.approval_status) || ['approved','published'].includes(norm(row?.approval_status)));
  const unitKey = row => norm(row?.unit_code || row?.unit_name);
  const groupName = unit => [...new Set([unit.year?('Year '+unit.year):'',unit.term||unit.block].filter(Boolean))].join(' · ') || 'Programme units';

  const STAGES=[[100,'All units passed. Ready for review!'],[75,'The final stretch'],[50,'More than halfway there'],[25,'Building real momentum'],[1,'You are on your way'],[0,'Your journey starts here']];
  const MILESTONES=[10,25,50,75,100];

  function injectStyles(){
    if(byId('sdj-styles'))return;
    const style=document.createElement('style');style.id='sdj-styles';
    style.textContent=`
#graduation-documents .sdj{--c:var(--cn-institution-primary,#4C1D95);--c2:var(--cn-institution-secondary,#7c3aed);display:grid;gap:14px;color:#1e293b}
#graduation-documents .sdj h3{margin:0;font-size:16px;font-weight:800;color:#1e293b}
#graduation-documents .sdj-hero{display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding:20px;border-radius:18px;background:linear-gradient(135deg,var(--c),var(--c2));color:#fff}
#graduation-documents .sdj-hero *{color:#fff!important}
#graduation-documents .sdj-ring{width:122px;height:122px;flex:0 0 122px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(#fbbf24 calc(var(--p)*1%),rgba(255,255,255,.22) 0)}
#graduation-documents .sdj-ring>div{width:96px;height:96px;border-radius:50%;background:var(--c);display:grid;place-content:center;text-align:center}
#graduation-documents .sdj-ring strong{font-size:28px;line-height:1}
#graduation-documents .sdj-hero-text{flex:1 1 200px;min-width:0}
#graduation-documents .sdj-hero-text h3{font-size:21px;margin:0 0 6px}
#graduation-documents .sdj-hero-text p{margin:0 0 4px;font-size:13.5px;opacity:.93}
#graduation-documents .sdj-goal{display:inline-block;margin-top:8px;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.18);font-size:12.5px;font-weight:700}
#graduation-documents .sdj-card{background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:16px}
#graduation-documents .sdj-new{background:#fffbeb;border-color:#fcd34d;animation:sdj-pop .5s ease}
#graduation-documents .sdj-new ul{margin:8px 0 0;padding-left:18px;font-size:13.5px}
@keyframes sdj-pop{from{transform:scale(.96);opacity:0}to{transform:none;opacity:1}}
#graduation-documents .sdj-badges{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:10px;margin-top:12px}
#graduation-documents .sdj-badge{text-align:center;padding:12px 6px;border-radius:14px;background:#f8fafc;border:1px dashed #cbd5e1;font-size:12px;font-weight:700;color:#94a3b8}
#graduation-documents .sdj-badge i{display:block;font-size:22px;margin-bottom:6px;color:#cbd5e1}
#graduation-documents .sdj-badge.on{background:#fffbeb;border:1px solid #fcd34d;color:#92400e}
#graduation-documents .sdj-badge.on i{color:#f59e0b}
#graduation-documents .sdj-road{margin-top:12px;display:grid;gap:8px}
#graduation-documents .sdj-section{border:1px solid #e5e7eb;border-radius:13px;background:#fff;overflow:hidden}
#graduation-documents .sdj-section summary{cursor:pointer;display:flex;align-items:center;gap:10px;padding:12px;font-weight:700;list-style:none}
#graduation-documents .sdj-section summary::-webkit-details-marker{display:none}
#graduation-documents .sdj-stop{width:30px;height:30px;flex:0 0 30px;border-radius:50%;display:grid;place-items:center;background:#eef2f7;color:#64748b;font-size:13px}
#graduation-documents .sdj-section.done .sdj-stop{background:#059669;color:#fff}
#graduation-documents .sdj-section.now .sdj-stop{background:var(--c);color:#fff}
#graduation-documents .sdj-name{flex:1;min-width:0}
#graduation-documents .sdj-track{display:block;height:6px;margin-top:6px;border-radius:6px;background:#e8eef4;overflow:hidden}
#graduation-documents .sdj-track span{display:block;height:100%;background:linear-gradient(90deg,var(--c),#10b981)}
#graduation-documents .sdj-count{font-size:12.5px;color:#64748b;white-space:nowrap}
#graduation-documents .sdj-list{border-top:1px solid #eef2f7;padding:4px 12px 10px}
#graduation-documents .sdj-item{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid #f1f5f9}
#graduation-documents .sdj-item:last-child{border-bottom:0}
#graduation-documents .sdj-item strong{display:block;font-size:13.5px}
#graduation-documents .sdj-item small{display:block;color:#64748b;font-size:12px}
#graduation-documents .sdj-dot{width:20px;height:20px;flex:0 0 20px;border-radius:50%;display:grid;place-items:center;background:#e2e8f0;color:#64748b;font-size:11px;font-weight:800}
#graduation-documents .sdj-dot.is-done{background:#d1fae5;color:#047857}
#graduation-documents .sdj-next ol{margin:10px 0 0;padding-left:20px;display:grid;gap:8px;font-size:13.5px}
#graduation-documents .sdj-next small{display:block;color:#64748b}
@media(prefers-reduced-motion:reduce){#graduation-documents .sdj-new{animation:none}}`;
    document.head.appendChild(style);
  }

  // Units passed since this student last opened the page, remembered on this device.
  let fresh=[];
  function newlyPassed(labels,key){
    try{
      const seen=JSON.parse(localStorage.getItem(key)||'null');
      localStorage.setItem(key,JSON.stringify(labels));
      if(Array.isArray(seen))fresh=[...new Set(fresh.concat(labels.filter(x=>!seen.includes(x))))];
    }catch(_){}
    return fresh;
  }

  function renderJourney(items, context) {
    const host=byId('studentDocsSmartItems'); if(!host)return;
    injectStyles();setText('studentDocsSmartStage','');
    const units=items.filter(x=>x.kind==='unit'), checks=items.filter(x=>x.kind!=='unit');
    const passed=units.filter(x=>x.done), total=units.length, count=passed.length;
    const pct=total?Math.round(count/total*100):0;
    const unknown=units.filter(x=>x.unknown).length;
    const stage=STAGES.find(([min])=>pct>=min)[1];
    const milestone=MILESTONES.find(m=>count<Math.ceil(total*m/100));
    const toGo=milestone?Math.ceil(total*milestone/100)-count:0;
    const goal=!total?'':!milestone?'🎓 Every mapped unit is passed':'🎯 '+toGo+' more '+(toGo===1?'unit':'units')+' to reach '+milestone+'%';

    const grouped=new Map();
    units.slice().sort((a,b)=>a.year-b.year||a.group.localeCompare(b.group,undefined,{numeric:true}))
      .forEach(u=>{if(!grouped.has(u.group))grouped.set(u.group,[]);grouped.get(u.group).push(u);});
    const groups=[...grouped.entries()].map(([name,rows])=>{
      const done=rows.filter(x=>x.done).length;
      return {name,rows,done,complete:done===rows.length,active:done<rows.length&&rows.some(x=>x.registered)};
    });
    const openIndex=Math.max(0,groups.findIndex(g=>g.active));
    const unitRow=x=>'<div class="sdj-item"><span class="sdj-dot '+(x.done?'is-done':'')+'">'+(x.done?'✓':'•')+'</span><div><strong>'+esc(x.label)+'</strong><small>'+esc(x.detail)+'</small></div></div>';
    const road=groups.map((g,i)=>'<details class="sdj-section '+(g.complete?'done':g.active?'now':'')+'"'+(i===openIndex?' open':'')+'><summary><span class="sdj-stop">'+(g.complete?'✓':i+1)+'</span><span class="sdj-name">'+esc(g.name)+'<span class="sdj-track"><span style="width:'+Math.round(g.done/g.rows.length*100)+'%"></span></span></span><span class="sdj-count">'+g.done+'/'+g.rows.length+'</span></summary><div class="sdj-list">'+g.rows.map(unitRow).join('')+'</div></details>').join('');

    const cleared=name=>checks.some(x=>x.label===name&&x.done);
    const badges=[
      ['fa-seedling','First unit',count>=1],
      ['fa-fire','10 units',count>=10],
      ['fa-layer-group','Full semester',groups.some(g=>g.complete)],
      ['fa-star-half-stroke','Halfway',total>0&&pct>=50],
      ['fa-graduation-cap','All units',total>0&&count===total],
      ['fa-wallet','Fees cleared',cleared('Finance clearance')],
      ['fa-book','Library cleared',cleared('Library clearance')],
      ['fa-stethoscope','Clinical cleared',cleared('Clinical clearance')]
    ];
    const earned=badges.filter(b=>b[2]).length;

    const news=newlyPassed(passed.map(x=>x.label),'sdj-passed:'+context.studentKey);
    const next=units.filter(x=>x.registered&&!x.done).concat(units.filter(x=>!x.registered&&!x.done),checks.filter(x=>!x.done)).slice(0,3);

    host.innerHTML='<div class="sdj">'+
      '<section class="sdj-hero"><div class="sdj-ring" style="--p:'+pct+'"><div><strong>'+pct+'%</strong><small>passed</small></div></div><div class="sdj-hero-text"><h3>'+esc(stage)+'</h3><p>'+count+' of '+total+' units passed'+(unknown?' · '+unknown+' awaiting verification':'')+'</p><p>'+esc(context.program)+' · Intake '+esc(context.intake)+'</p>'+(goal?'<span class="sdj-goal">'+esc(goal)+'</span>':'')+'</div></section>'+
      (news.length?'<section class="sdj-card sdj-new"><h3>🎉 New since your last visit</h3><ul>'+news.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></section>':'')+
      '<section class="sdj-card"><h3>Achievements · '+earned+' of '+badges.length+'</h3><div class="sdj-badges">'+badges.map(([icon,name,on])=>'<div class="sdj-badge '+(on?'on':'')+'" title="'+(on?'Earned':'Not yet earned')+'"><i class="fas '+(on?icon:'fa-lock')+'"></i>'+esc(name)+'</div>').join('')+'</div></section>'+
      '<section class="sdj-card sdj-next"><h3>'+(next.length?'Your next steps':'You are up to date')+'</h3>'+(next.length?'<ol>'+next.map(x=>'<li><strong>'+esc(x.label)+'</strong><small>'+esc(x.detail)+'</small></li>').join('')+'</ol>':'')+'</section>'+
      '<section class="sdj-card"><h3>Your road to graduation</h3><div class="sdj-road">'+(road||'<p>No verified curriculum units were found for this programme. Contact your academic office.</p>')+'</div></section>'+
      '<section class="sdj-card"><h3>Other requirements · '+checks.filter(x=>x.done).length+' of '+checks.length+'</h3><div class="sdj-road">'+checks.map(unitRow).join('')+'</div></section></div>';
  }

  async function queryRows(sb,table,columns,institutionId,configure) {
    let q=sb.from(table).select(columns).eq('institution_id',institutionId);
    if(configure)q=configure(q);
    const result=await q;
    if(result.error)throw new Error(table+': '+result.error.message);
    return result.data||[];
  }
  async function loadSmartProgress(sb,profileRow,institutionId,userId,clearance) {
    const studentResult=await sb.from('students').select('id,user_id,admission_number,course,intake_year,intake_month,block,current_block,current_year,current_term,current_semester,academic_year,institution_id').eq('institution_id',institutionId).eq('user_id',userId).limit(2);
    if(studentResult.error)throw studentResult.error;
    const student=(studentResult.data||[])[0]||{};
    const program=String(student.course||profileRow.program||profileRow.department||'').trim();
    const intake=String(student.intake_year||profileRow.intake_year||'').trim();
    const admission=String(student.admission_number||profileRow.admission_number||profileRow.student_id||'').trim();
    if(!program)throw new Error('Your programme is not set on your student profile. Ask the registrar to complete your profile.');
    if(!intake)throw new Error('Your intake year is missing. The institution must confirm it before readiness can be calculated.');
    const [catalog,regs,marks,nck,fees,payments]=await Promise.all([
      queryRows(sb,'units_catalog','unit_code,unit_name,program,block,term,year,unit_type,status,block_order',institutionId,q=>q.ilike('program',program)),
      queryRows(sb,'student_unit_registrations','student_id,unit_code,unit_name,program,block,status,intake_year,admission_number,completion_status,total_score,grade',institutionId,q=>q.eq('student_id',userId)),
      queryRows(sb,'student_marks','student_id,admission_number,subject_name,final_score,grade,final_status,approval_status,published,program',institutionId,q=>q.eq('student_id',userId)),
      queryRows(sb,'nck_marks','student_id,admission_number,subject_name,block,scores,score_presence,final_score,grade,status,approval_status,published,program',institutionId,q=>q.eq('student_id',userId)),
      queryRows(sb,'finance_fee_structure','program,intake_year,amount,total,is_active,approval_status',institutionId,q=>q.ilike('program',program).eq('intake_year',intake)),
      queryRows(sb,'finance_payments','student_id,amount,status,program',institutionId,q=>q.eq('student_id',userId))
    ]);
    const active=catalog.filter(x=>!x.status||['active','published','approved'].includes(norm(x.status)));
    const unique=new Map();
    active.forEach(u=>{const key=unitKey(u);if(key&&!unique.has(key))unique.set(key,u);});
    const curriculum=Array.from(unique.values());
    if(!curriculum.length)throw new Error('No active curriculum is mapped to '+program+'. The readiness percentage is withheld until the programme mapping is verified.');
    const studentRegs=regs.filter(r=>(!r.program||norm(r.program)===norm(program))&&(!r.intake_year||String(r.intake_year)===intake)&&(!admission||!r.admission_number||norm(r.admission_number)===norm(admission)));
    const studentMarks=marks.filter(m=>(!m.program||norm(m.program)===norm(program))&&(!admission||!m.admission_number||norm(m.admission_number)===norm(admission)));
    let outcomes=new Map(),dashboard=window.studentDashboard;
    if(dashboard?.loadUnitOutcomes){
      try{outcomes=await dashboard.loadUnitOutcomes(sb);}catch(error){console.warn('[Graduation Journey] retake records unavailable:',error.message);}
    }
    const items=[];
    curriculum.forEach(unit=>{
      const key=unitKey(unit);
      const registration=studentRegs.find(r=>unitKey(r)===key);
      const result=studentMarks.filter(m=>norm(m.subject_name)===norm(unit.unit_name)).sort((a,b)=>Number(approvedPublished(b))-Number(approvedPublished(a)))[0];
      const released=!!result&&approvedPublished(result);
      const decision=released?passDecision(result,null):false;
      const registered=!!registration&&['approved','registered','active','completed','passed'].includes(norm(registration.status));
      const outcome=outcomes.get(dashboard?.unitKey(unit.unit_name));
      const done=registered&&(outcome?outcome.passed:released&&decision===true);
      const unknown=registered&&!done&&!outcome&&released&&decision===null;
      const detail=done?(outcome?.viaRetake?'Passed on retake':'Passed'):!registration?'Not registered yet':!registered?'Registration awaiting approval':outcome?'Not passed yet · supplementary or retake needed':!released?'Registered · result not yet published':unknown?'Published score needs the institution’s pass mark':'Not passed yet';
      items.push({kind:'unit',group:groupName(unit),year:Number(unit.year)||0,registered,label:(unit.unit_code?unit.unit_code+' · ':'')+unit.unit_name,done,unknown,detail});
    });
    const checks=[];
    const add=(group,label,done,detail,unknown)=>checks.push({kind:'check',group,label,done:!!done,detail,unknown:!!unknown});
    const isNursing=/krchn|nurs/i.test(program);
    if(isNursing){
      const clinical=nck.filter(x=>(!x.program||norm(x.program)===norm(program))&&(!admission||!x.admission_number||norm(x.admission_number)===norm(admission)));
      const evaluateNckList=rows=>{
        const total=rows.length;
        const passed=rows.filter(x=>approvedPublished(x)&&passDecision(x,null)===true).length;
        const failed=rows.filter(x=>approvedPublished(x)&&passDecision(x,null)===false).length;
        const awaiting=rows.filter(x=>!approvedPublished(x)).length;
        const unverified=rows.filter(x=>approvedPublished(x)&&passDecision(x,null)===null).length;
        return {total,passed,failed,awaiting,unverified,complete:total>0&&passed===total};
      };
      [
        {names:['xy_forms'],label:'XY clinical evaluation'},
        {names:['assessment_case','assessment'],label:'Assessment & case requirements'}
      ].forEach(group=>{
        const rows=clinical.filter(x=>group.names.includes(norm(x.subject_name)));
        const result=evaluateNckList(rows);
        const detail=!result.total?'No NCK records found for this requirement.':result.complete
          ? result.passed+' of '+result.total+' records approved, published and passed.'
          : result.passed+' of '+result.total+' passed · '+result.awaiting+' awaiting approval/publication · '+result.unverified+' needing pass verification · '+result.failed+' failed.';
        add('NCK clinical',group.label,result.complete,detail,!result.total||result.awaiting>0||result.unverified>0);
      });
    }
    [['finance_status','Finance clearance'],['library_status','Library clearance'],['clinical_status','Clinical clearance'],['administration_status','Administration clearance']].forEach(([key,name])=>add('Institutional clearance',name,['cleared','waived'].includes(norm(clearance?.[key])),clearance?'Institutional status: '+label(clearance[key]):'Your institution has not opened this clearance yet.',!clearance));
    const feeRows=fees.filter(f=>f.is_active!==false&&(!f.approval_status||['approved','published'].includes(norm(f.approval_status))));
    const total=feeRows.reduce((s,f)=>s+Number(f.total??f.amount??0),0);
    const paid=payments.filter(x=>['completed','success','successful','verified'].includes(norm(x.status))&&(!x.program||norm(x.program)===norm(program))).reduce((s,x)=>s+Number(x.amount||0),0);
    add('Finance account','Fee account',!!clearance&&['cleared','waived'].includes(norm(clearance.finance_status)),feeRows.length&&total>0?'Approved fee schedule found for '+program+' · KES '+Math.round(total).toLocaleString()+' scheduled; official finance clearance controls completion.':'Fee schedule needs finance-office verification.',!feeRows.length||!total);
    const itemsAll=items.concat(checks);
    renderJourney(itemsAll,{program,intake,studentKey:userId,institutionName:window.CURRENT_INSTITUTION_NAME||'Your institution'});
  }

  let loading=false,loadedFor='';
  async function waitForContext() {
    for(let i=0;i<75;i++){
      const p=profile(),id=String(window.currentUserId||window.db?.currentUserId||'').trim();
      const institution=String(p.institution_id||window.CURRENT_INSTITUTION_ID||'').trim();
      if(client()&&id&&institution)return {p,id,institution};
      await new Promise(resolve=>setTimeout(resolve,400));
    }
    throw new Error('Your student account is still initializing. Please wait a moment and reopen this section.');
  }
  async function load() {
    if(loading)return;loading=true;lastAttempt=Date.now();
    const button=byId('studentDocsRefresh'),host=byId('studentDocsIssuedList');
    if(button){button.disabled=true;button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Loading…';}
    if(host)host.innerHTML='<div class="student-docs-loading">Preparing your academic journey…</div>';
    try{
      const ctx=await waitForContext(),sb=client(),key=ctx.institution+':'+ctx.id;
      const result=await sb.rpc('get_my_graduation_documents_status');
      if(result.error)throw result.error;
      const payload=result.data||{},clearance=payload.clearance||null,documents=Array.isArray(payload.documents)?payload.documents:[];
      await loadSmartProgress(sb,ctx.p,ctx.institution,ctx.id,clearance);
      const completed=clearance?.academic_completion===true;
      const statuses=clearance?[clearance.finance_status,clearance.library_status,clearance.clinical_status,clearance.administration_status]:[];
      const done=statuses.filter(v=>['cleared','waived'].includes(norm(v))).length;
      const finalStatus=norm(clearance?.final_status)||'pending';
      setText('studentDocsAcademicStatus',clearance?(completed?'Completed':'In review'):'Not assessed');
      setText('studentDocsAcademicNote',clearance?(completed?'Academic requirements have been marked complete.':'Your official academic completion has not yet been confirmed.'):'Awaiting institutional academic review.');
      setText('studentDocsClearanceProgress',clearance?done+' of 4 cleared':'Not started');
      setText('studentDocsClearanceNote',clearance?'Finance · Library · Clinical · Administration':'Awaiting institution review');
      setText('studentDocsFinalStatus',label(finalStatus));
      setText('studentDocsFinalNote',finalStatus==='approved'?'Your institution has approved your graduation.':'Final approval can only be recorded by an authorised institutional officer.');
      setText('studentDocsOverallBadge',!clearance?'Awaiting review':completed&&done===4?'Ready for final review':'Clearance in progress');
      renderClearance(clearance);renderDocuments(documents);loadedFor=key;
      setText('studentDocsSmartNote','Live student records · Last updated '+new Date().toLocaleTimeString()+' · Readiness is guidance, not official graduation approval.');
    }catch(error){
      console.error('[Graduation Journey] initialization/load failed:',error);
      setText('studentDocsSmartPercent','—');setText('studentDocsSmartStage','Readiness is unavailable until the required student records are verified.');
      const smart=byId('studentDocsSmartItems');if(smart)smart.innerHTML='<div class="student-docs-loading">'+esc(error?.message||'Unable to load your graduation journey.')+'</div>';
      if(host)host.innerHTML='<div class="student-docs-loading">'+esc(error?.message||'Unable to load documents.')+'</div>';
      const bar=byId('studentDocsSmartBar');if(bar)bar.style.width='0%';
    }finally{
      if(button){button.disabled=false;button.innerHTML='<i class="fas fa-rotate"></i> Refresh status';}
      loading=false;
    }
  }
  // Start whenever the section is on screen. The portal clones its menu links,
  // so listeners attached to them are lost; watch the section itself instead.
  let lastAttempt=0;
  function isOpen(){const section=byId('graduation-documents');return !!section&&getComputedStyle(section).display!=='none';}
  function autoLoad(){
    if(!isOpen()||loading)return;
    const now=Date.now();
    if(now-lastAttempt<(loadedFor?60000:4000))return;
    load();
  }
  function bind(){
    const section=byId('graduation-documents');
    if(!section||section.dataset.docsBound==='true')return autoLoad();
    section.dataset.docsBound='true';
    byId('studentDocsRefresh')?.addEventListener('click',load);
    new MutationObserver(autoLoad).observe(section,{attributes:true,attributeFilter:['class','style','hidden']});
    document.addEventListener('click',event=>{if(event.target.closest?.('[data-tab="graduation-documents"]'))setTimeout(autoLoad,150);},true);
    window.addEventListener('hashchange',()=>setTimeout(autoLoad,150));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)autoLoad();});
    autoLoad();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
  document.addEventListener('appReady',bind);document.addEventListener('studentInstitutionReady',bind);
})();