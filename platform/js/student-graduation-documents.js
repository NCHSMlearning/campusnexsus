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
  const groupName = unit => [unit.block,unit.term,unit.year?('Year '+unit.year):''].filter(Boolean).join(' · ') || 'Programme units';

  function renderJourney(items, context) {
    const host=byId('studentDocsSmartItems'); if(!host)return;
    const units=items.filter(x=>x.kind==='unit'), checks=items.filter(x=>x.kind!=='unit');
    const doneUnits=units.filter(x=>x.done).length, registeredUnits=units.filter(x=>x.registered).length, publishedUnits=units.filter(x=>/Approved result|Published score|Published result is below/.test(x.detail)).length;
    const unknownUnits=units.filter(x=>x.unknown).length, academicPct=units.length?Math.round(doneUnits/units.length*100):null;
    const knownChecks=checks.filter(x=>!x.unknown), doneChecks=knownChecks.filter(x=>x.done).length;
    const next=items.filter(x=>!x.done).slice(0,3);
    const measurable=academicPct!==null&&unknownUnits===0;
    setText('studentDocsSmartPercent',!measurable?'Review':academicPct+'%');
    const bar=byId('studentDocsSmartBar'); if(bar)bar.style.width=(measurable?academicPct:0)+'%';
    setText('studentDocsSmartStage',academicPct===null?'Your curriculum mapping needs institutional verification.':unknownUnits?doneUnits+' of '+units.length+' units confirmed passed · '+unknownUnits+' published result(s) need the institution to verify the pass rule.':doneUnits+' of '+units.length+' required units passed · '+doneChecks+' of '+knownChecks.length+' known clearance checks complete.');
    const program=context.program||'Programme not confirmed', intake=context.intake||'Intake not confirmed';
    const grouped=new Map(); units.forEach(u=>{const k=u.group;if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(u);});
    const unitSections=Array.from(grouped.entries()).map(([name,rows],i)=>{
      const count=rows.filter(x=>x.done).length;
      return '<details '+(i===0?'open':'')+' class="sdj-section"><summary><span>'+esc(name)+'</span><b>'+count+'/'+rows.length+' passed</b></summary><div class="sdj-list">'+rows.map(u=>'<article class="sdj-item"><span class="sdj-dot '+(u.done?'is-done':'')+'">'+(u.done?'✓':'•')+'</span><div><strong>'+esc(u.label)+'</strong><small>'+esc(u.detail)+'</small></div><em class="'+(u.done?'is-done':'')+'">'+(u.done?'PASSED':u.unknown?'VERIFY':'PENDING')+'</em></article>').join('')+'</div></details>';
    }).join('');
    const checkSections=Array.from(new Map(checks.map(x=>[x.group,x])).keys()).map(name=>{
      const rows=checks.filter(x=>x.group===name);
      return '<details class="sdj-section"><summary><span>'+esc(name)+'</span><b>'+rows.filter(x=>x.done).length+'/'+rows.length+' complete</b></summary><div class="sdj-list">'+rows.map(x=>'<article class="sdj-item"><span class="sdj-dot '+(x.done?'is-done':'')+'">'+(x.done?'✓':'•')+'</span><div><strong>'+esc(x.label)+'</strong><small>'+esc(x.detail)+'</small></div><em class="'+(x.done?'is-done':'')+'">'+(x.done?'DONE':x.unknown?'VERIFY':'PENDING')+'</em></article>').join('')+'</div></details>';
    }).join('');
    host.innerHTML='<section class="sdj-overview"><div><span class="sdj-kicker">YOUR ACADEMIC SNAPSHOT</span><h3>'+esc(program)+'</h3><p>'+esc(intake)+' · '+esc(context.institutionName||'Your institution')+'</p></div><div class="sdj-metrics"><div><strong>'+(academicPct===null?'—':academicPct+'%')+'</strong><small>Curriculum passed</small></div><div><strong>'+doneUnits+'/'+units.length+'</strong><small>Units completed</small></div><div><strong>'+checks.filter(x=>x.done).length+'/'+checks.length+'</strong><small>Other checks</small></div></div></section>'+
      '<section class="sdj-next"><div><span class="sdj-kicker">YOUR NEXT BEST STEPS</span><h3>'+(next.length?'What to do next':'You are up to date on all mapped requirements')+'</h3></div>'+(next.length?'<ol>'+next.map(x=>'<li><strong>'+esc(x.label)+'</strong><small>'+esc(x.detail)+'</small></li>').join('')+'</ol>':'<p>There are no outstanding mapped actions. Your institution still controls the official graduation decision.</p>')+'</section>'+
      '<section class="sdj-group"><div class="sdj-group-head"><h3>Academic units</h3><span>'+doneUnits+' of '+units.length+' passed</span></div>'+(unitSections||'<p class="student-docs-loading">No verified curriculum units were found for this programme. Contact your academic office to confirm the programme mapping.</p>')+'</section>'+
      '<section class="sdj-group"><div class="sdj-group-head"><h3>Graduation requirements</h3><span>'+checks.filter(x=>x.done).length+' of '+checks.length+' complete</span></div>'+checkSections+'</section>';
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
    const items=[];
    curriculum.forEach(unit=>{
      const key=unitKey(unit);
      const registration=studentRegs.find(r=>unitKey(r)===key);
      const result=studentMarks.filter(m=>norm(m.subject_name)===norm(unit.unit_name)).sort((a,b)=>Number(approvedPublished(b))-Number(approvedPublished(a)))[0];
      const released=!!result&&approvedPublished(result);
      const decision=released?passDecision(result,null):false;
      const registered=!!registration&&['approved','registered','active','completed','passed'].includes(norm(registration.status));
      const done=registered&&released&&decision===true;
      const unknown=registered&&released&&decision===null;
      items.push({kind:'unit',group:groupName(unit),registered, label:(unit.unit_code?unit.unit_code+' · ':'')+unit.unit_name,done,unknown,detail:!registration?'Unit not registered for this student':!registered?'Registration is not yet approved':!released?'Official result has not been approved and published':unknown?'Published score needs the institution’s configured pass mark':done?'Approved result recorded':'Published result is below the configured pass requirement'});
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
    renderJourney(itemsAll,{program,intake,institutionName:window.CURRENT_INSTITUTION_NAME||'Your institution'});
  }

  let loading=false,loadedFor='';
  async function waitForContext() {
    for(let i=0;i<24;i++){
      const p=profile(),id=String(window.currentUserId||window.db?.currentUserId||'').trim();
      const institution=String(p.institution_id||window.CURRENT_INSTITUTION_ID||'').trim();
      if(client()&&id&&institution)return {p,id,institution};
      await new Promise(resolve=>setTimeout(resolve,400));
    }
    throw new Error('Your student account is still initializing. Please wait a moment and reopen this section.');
  }
  async function load() {
    if(loading)return;loading=true;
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
  function bind(){
    const button=byId('studentDocsRefresh');
    if(button&&button.dataset.bound!=='true'){button.dataset.bound='true';button.addEventListener('click',load);}
    document.querySelectorAll('[data-tab="graduation-documents"]').forEach(nav=>{
      if(nav.dataset.docsBound!=='true'){nav.dataset.docsBound='true';nav.addEventListener('click',()=>{setTimeout(load,120);});}
    });
    const section=byId('graduation-documents');
    if(window.location.hash==='#graduation-documents'||(section&&getComputedStyle(section).display!=='none'))load();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
  document.addEventListener('appReady',bind);document.addEventListener('studentInstitutionReady',bind);
  window.addEventListener('hashchange',()=>{if(window.location.hash==='#graduation-documents')load();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){const section=byId('graduation-documents');if(section&&getComputedStyle(section).display!=='none')load();}});
})();