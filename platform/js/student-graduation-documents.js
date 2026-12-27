/* Student-facing graduation and academic document status.
 * Read-only: all clearance decisions and certificate issuance remain institutional actions.
 * Does not participate in the portal's authentication or initialization flow.
 */
(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const client = () => window.db?.supabase || window.supabaseClient || window.supabase || null;
  const profile = () => window.currentUserProfile || window.db?.currentUserProfile || {};
  const label = value => {
    const v = String(value || 'pending').toLowerCase();
    return v === 'cleared' ? 'Cleared' : v === 'waived' ? 'Waived' :
      v === 'approved' ? 'Approved' : v === 'rejected' ? 'Not approved' : 'Pending';
  };

  function setText(id, value) {
    const el = byId(id);
    if (el) el.textContent = value;
  }

  function renderClearance(row) {
    const items = [
      ['Finance', row?.finance_status],
      ['Library', row?.library_status],
      ['Clinical', row?.clinical_status],
      ['Administration', row?.administration_status]
    ];
    const host = byId('studentDocsClearanceList');
    if (!host) return;
    if (!row) {
      host.innerHTML = '<div class="student-docs-loading">Your institution has not started a graduation clearance record for your account yet.</div>';
      return;
    }
    host.innerHTML = items.map(([name, status]) => {
      const state = String(status || 'pending').toLowerCase();
      const cls = ['cleared', 'waived'].includes(state) ? state : '';
      return '<div class="student-docs-clearance-row"><div><strong>' + escapeHtml(name) +
        '</strong><small>Updated by your institution</small></div><span class="student-docs-state ' +
        cls + '">' + escapeHtml(label(state)) + '</span></div>';
    }).join('');
  }

  function renderDocuments(rows) {
    const host = byId('studentDocsIssuedList');
    if (!host) return;
    setText('studentDocsCount', rows.length + (rows.length === 1 ? ' document' : ' documents'));
    if (!rows.length) {
      host.innerHTML = '<div class="student-docs-loading">No academic documents have been issued to your account yet.</div>';
      return;
    }
    host.innerHTML = rows.map(doc => {
      const issued = doc.issued_at ? new Date(doc.issued_at).toLocaleDateString() : 'Date not recorded';
      const type = String(doc.document_type || 'Academic document').replace(/[_-]+/g, ' ');
      return '<div class="student-docs-doc"><div><strong>' + escapeHtml(type.replace(/\b\w/g, c => c.toUpperCase())) +
        '</strong><small>Document No. ' + escapeHtml(doc.document_number || 'Not assigned') +
        ' · Issued ' + escapeHtml(issued) + '</small></div><span class="student-docs-state cleared">Issued</span></div>';
    }).join('');
  }

  async function loadSmartProgress(sb, p, institutionId, userId, clearance) {
    const host=byId('studentDocsSmartItems');
    const put=(group,label,ok,detail,unknown)=>items.push({group,label,ok:!!ok,detail:detail||'',unknown:!!unknown});
    const items=[];
    const program=String(p.program||p.department||'').trim();
    const admission=String(p.admission_number||p.student_id||'').trim();
    const safeQuery=async(table,select,configure)=>{
      let q=sb.from(table).select(select).eq('institution_id',institutionId);
      if(configure)q=configure(q);
      const r=await q;
      if(r.error)throw r.error;
      return r.data||[];
    };
    const [units,regs,marks,nck,fees,payments]=await Promise.all([
      safeQuery('units_catalog','unit_code,unit_name,program,unit_type,status',q=>q.eq('program',program)),
      safeQuery('student_unit_registrations','student_id,unit_code,unit_name,status,admission_number',q=>q.eq('student_id',userId)),
      safeQuery('student_marks','student_id,admission_number,subject_name,final_score,grade,final_status,approval_status,published',q=>q.eq('student_id',userId)),
      safeQuery('nck_marks','student_id,admission_number,subject_name,academic_year,scores,score_presence,final_score,grade,status,approval_status,published',q=>q.eq('student_id',userId)),
      safeQuery('finance_fee_structure','program,intake_year,amount,total,is_active,approval_status',q=>q.eq('program',program)),
      safeQuery('finance_payments','student_id,amount,status',q=>q.eq('student_id',userId))
    ]);
    const norm=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
    const threshold=/krchn|nurs/i.test(program)?60:50;
    const curriculum=units.filter(u=>!u.status||['active','published','approved'].includes(norm(u.status)));
    if(!curriculum.length)put('Academic','Programme curriculum',false,'No active curriculum units are mapped to your programme.',true);
    curriculum.forEach(u=>{
      const reg=regs.find(x=>(u.unit_code&&norm(x.unit_code)===norm(u.unit_code))||norm(x.unit_name)===norm(u.unit_name));
      const m=marks.find(x=>x.published===true&&(!x.approval_status||['approved','published'].includes(norm(x.approval_status)))&&norm(x.subject_name)===norm(u.unit_name));
      const score=m?.final_score;
      const passed=!!reg&&['approved','registered','active','completed','passed'].includes(norm(reg.status))&&!!m&&((['pass','passed','competent','complete','completed'].includes(norm(m.final_status)))||(score!==null&&score!==undefined&&Number(score)>=threshold));
      put('Academic · '+String(u.block||u.term||'Curriculum').trim(),u.unit_code?u.unit_code+' · '+u.unit_name:u.unit_name,passed,!reg?'Unit not registered':!m?'Result not released':passed?'Passed':'Published result below pass mark');
    });
    if(/krchn|nurs/i.test(program)){
      const xyCols=['MED1','MED2','MED3','MCH1','MCH2','MCH3','MAT1','MAT2','MAT3','PEAD1','PEAD2','SURG1','SURG2','SURG3','OPD','NBU1','NBU2','THEATRE','PSYCHIATRY','RURALS','DISTRICT','SPECIAL'];
      const assessmentCols=['ANC WARD','IMMUNIZATION ASSESSMENT','NURSING CARE','PSYCHIATRY ASSESSMENT','NBU ASSESSMENT','MIDWIFERY ASSESSMENT','WARD MANAGEMENT','MCH/FP CLINIC','PSYCHIATRY CASE STUDY','GENERAL NURSING CASE STUDY','MIDWIFERY CASE STUDY','COMMUNITY DIAGNOSIS'];
      const forIntake=nck.filter(x=>!p.intake_year||String(x.academic_year||'')===String(p.intake_year));
      const scoreObject=x=>{let v=x?.scores||{};if(typeof v==='string'){try{v=JSON.parse(v)}catch(_){v={}}}return v&&typeof v==='object'&&!Array.isArray(v)?v:{};};
      const checkSheet=(record,cols,label)=>{
        const scores=record?scoreObject(record):{},presence=record?(Array.isArray(record.score_presence)?new Set(record.score_presence):new Set(cols.filter(k=>scores[k]!==undefined&&scores[k]!==null&&scores[k]!==''&&Number.isFinite(Number(scores[k]))&&Number(scores[k])!==0))):new Set();
        const legacyPublished=!!record&&record.published===true&&norm(record.approval_status)==='approved'&&!cols.every(k=>presence.has(k)&&Number.isFinite(Number(scores[k]))&&Number(scores[k])>=0&&Number(scores[k])<=100);
        const complete=!!record&&(cols.every(k=>presence.has(k)&&Number.isFinite(Number(scores[k]))&&Number(scores[k])>=0&&Number(scores[k])<=100)||legacyPublished);
        const released=!!record&&record.published===true&&norm(record.approval_status)==='approved';
        const passed=complete&&released&&(Number(record.final_score)>=threshold||['pass','passed','competent'].includes(norm(record.status)));
        const entered=[...presence].filter(k=>Number.isFinite(Number(scores[k]))).length;
        put('NCK clinical',label,passed,!record?'NCK score sheet has not been assigned':legacyPublished?'Historical approved and published result retained; legacy area-entry detail is unavailable':!complete?'Clinical assessment incomplete ('+entered+'/'+cols.length+' areas)':!released?'NCK result awaiting institutional approval or publication':passed?'Passed':'Published clinical result not passed');
      };
      checkSheet(forIntake.find(x=>String(x.subject_name||'').toUpperCase()==='XY_FORMS'),xyCols,'XY FORMS · Clinical evaluation');
      checkSheet(forIntake.find(x=>['ASSESSMENT_CASE','ASSESSMENT'].includes(String(x.subject_name||'').toUpperCase())),assessmentCols,'Assessment & Case');
    }else put('NCK clinical','NCK clinical requirements',true,'NCK KRCHN clinical sheets are not required for this programme.');
    const feeRows=fees.filter(f=>(!f.intake_year||!p.intake_year||String(f.intake_year)===String(p.intake_year))&&f.is_active!==false&&(!f.approval_status||['approved','published'].includes(norm(f.approval_status))));
    const total=feeRows.reduce((s,f)=>s+Number(f.total??f.amount??0),0);
    const paid=payments.filter(x=>norm(x.status)==='completed').reduce((s,x)=>s+Number(x.amount||0),0);
    const known=feeRows.length>0&&total>0;
    put('Finance','Fee account',known&&paid>=total,known?'KES '+paid.toLocaleString()+' paid of KES '+total.toLocaleString()+' · Balance KES '+Math.max(0,total-paid).toLocaleString():'Approved fee schedule not found for your programme and intake',!known);
    ['finance_status','library_status','clinical_status','administration_status'].forEach(k=>{
      const s=norm(clearance?.[k]||'pending');
      put('Institutional clearance',k.replace('_status','').replace(/^\w/,c=>c.toUpperCase()),['cleared','waived'].includes(s),clearance?'Status: '+s:'Awaiting institutional clearance record',!clearance);
    });
    const done=items.filter(x=>x.ok).length,pct=items.length?Math.round(done/items.length*100):0;
    const percent=byId('studentDocsSmartPercent'),bar=byId('studentDocsSmartBar'),stage=byId('studentDocsSmartStage');
    if(percent)percent.textContent=pct+'%';
    if(bar)bar.style.width=pct+'%';
    if(stage)stage.textContent=done+' of '+items.length+' mapped requirements complete · '+(items.some(x=>x.unknown)?'Some source requirements need institutional configuration':'Live academic and clearance review');
    if(host){
      const groups=new Map();
      items.forEach(item=>{const key=item.group||'Other';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);});
      host.innerHTML=Array.from(groups.entries()).map(([name,rows],index)=>{
        const passed=rows.filter(x=>x.ok).length;
        const academic=name.startsWith('Academic · ');
        const heading=academic?name.replace('Academic · ','Academic · '):name;
        return '<details class="student-graduation-check-group" '+(index===0?'open':'')+' style="grid-column:1/-1;border:1px solid #dce7f1;border-radius:12px;background:#fff;overflow:hidden">'+
          '<summary style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px;cursor:pointer;list-style:none;color:#173b5e;font-weight:700;font-size:13px">'+
          '<span>'+escapeHtml(heading)+'</span><span style="white-space:nowrap;color:#64748b;font-size:11px;font-weight:600">'+passed+'/'+rows.length+' complete</span></summary>'+
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:7px;padding:0 10px 10px">'+
          rows.map(x=>'<div style="border:1px solid '+(x.ok?'#cdebdc':'#e3eaf1')+';border-radius:9px;padding:9px;background:'+(x.ok?'#f4fbf7':'#fff')+'"><strong style="font-size:12px;color:#173b5e">'+(x.ok?'✓ ':'• ')+escapeHtml(x.label)+'</strong><small style="display:block;color:#64748b;margin-top:4px">'+escapeHtml(x.detail)+'</small></div>').join('')+
          '</div></details>';
      }).join('');
    }
  }

  async function load() {
    const button = byId('studentDocsRefresh');
    const host = byId('studentDocsIssuedList');
    if (button) { button.disabled = true; button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Refreshing…'; }
    if (host) host.innerHTML = '<div class="student-docs-loading">Loading your academic documents…</div>';

    try {
      const sb = client();
      const p = profile();
      const institutionId = String(p.institution_id || window.CURRENT_INSTITUTION_ID || '').trim();
      const studentId = String(p.student_id || '').trim();
      const userId = String(window.currentUserId || window.db?.currentUserId || '').trim();

      if (!sb || !userId || !institutionId) {
        throw new Error('Your authenticated student profile is not ready. Please refresh the portal.');
      }

      const result = await sb.rpc('get_my_graduation_documents_status');
      if (result.error) throw result.error;
      const payload = result.data || {};
      const clearance = payload.clearance || null;
      const documents = Array.isArray(payload.documents) ? payload.documents : [];
      // The readiness function was defined but never called during page initialization.
      try {
        await loadSmartProgress(sb, p, institutionId, userId, clearance);
      } catch (progressError) {
        console.error('[Student Graduation Documents] Readiness calculation failed:', progressError);
        setText('studentDocsSmartPercent', '—');
        setText('studentDocsSmartStage', 'Readiness could not be calculated. ' + (progressError?.message || 'Please refresh.'));
        const progressHost = byId('studentDocsSmartItems');
        if (progressHost) progressHost.innerHTML = '<div class="student-docs-loading">We could not calculate your academic readiness from the available records. Your official clearance remains unchanged. Please refresh or contact your institution.</div>';
      }

      const completed = clearance?.academic_completion === true;
      const statuses = clearance ? [
        clearance.finance_status, clearance.library_status,
        clearance.clinical_status, clearance.administration_status
      ] : [];
      const done = statuses.filter(v => ['cleared', 'waived'].includes(String(v || '').toLowerCase())).length;
      const finalStatus = String(clearance?.final_status || 'pending').toLowerCase();

      setText('studentDocsAcademicStatus', clearance ? (completed ? 'Completed' : 'In review') : 'Not assessed');
      setText('studentDocsAcademicNote', clearance
        ? (completed ? 'Academic requirements have been marked complete.' : 'Your academic completion has not yet been confirmed.')
        : 'The institution has not created your clearance record yet.');
      setText('studentDocsClearanceProgress', clearance ? done + ' of 4 cleared' : 'Not started');
      setText('studentDocsClearanceNote', clearance ? ('Academic Completion ID: ' + (clearance.academic_completion_id || 'Being assigned') + ' · Finance · Library · Clinical · Administration') : 'Awaiting institution review');
      setText('studentDocsFinalStatus', label(finalStatus));
      setText('studentDocsFinalNote', finalStatus === 'approved'
        ? 'Your institution has approved your graduation.'
        : 'Only an authorised institutional officer can approve graduation.');
      setText('studentDocsOverallBadge', !clearance ? 'Awaiting review' : (completed && done === 4 ? 'Ready for final review' : 'Clearance in progress'));

      renderClearance(clearance);
      renderDocuments(documents);
    } catch (error) {
      console.error('[Student Graduation Documents] Load failed:', error);
      setText('studentDocsAcademicStatus', 'Unavailable');
      setText('studentDocsClearanceProgress', 'Unavailable');
      setText('studentDocsFinalStatus', 'Unavailable');
      if (byId('studentDocsClearanceList')) byId('studentDocsClearanceList').innerHTML =
        '<div class="student-docs-loading">We could not load your clearance status. Please refresh or contact your institution.</div>';
      if (host) host.innerHTML = '<div class="student-docs-loading">' + escapeHtml(error?.message || 'Unable to load documents.') + '</div>';
    } finally {
      if (button) { button.disabled = false; button.innerHTML = '<i class="fas fa-rotate"></i> Refresh status'; }
    }
  }

  function bind() {
    const button = byId('studentDocsRefresh');
    if (button && button.dataset.bound !== 'true') {
      button.dataset.bound = 'true';
      button.addEventListener('click', load);
    }
    // Re-fetch on every visit so a failed/early initialization can recover
    // after the authenticated institution context becomes available.
    document.querySelectorAll('[data-tab="graduation-documents"]').forEach(nav => {
      if (nav.dataset.docsBound !== 'true') {
        nav.dataset.docsBound = 'true';
        nav.addEventListener('click', () => load());
      }
    });
    const section = byId('graduation-documents');
    const sectionVisible = !!section && getComputedStyle(section).display !== 'none';
    if (window.location.hash === '#graduation-documents' || sectionVisible) load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true });
  else bind();
  document.addEventListener('appReady', bind);
  document.addEventListener('studentInstitutionReady', bind);
  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#graduation-documents') load();
  });
})();