/* Campus Nexus — student clinical portfolio with a dedicated, responsive entry dialog. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = { placements: [], objectives: [], entries: [], student: null, busy: false };
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const client = () => window.db?.supabase || window.supabaseClient || window.supabase || window.app?.supabase;
  const profile = () => window.currentUserProfile || window.db?.currentUserProfile || window.app?.user || {};
  const uid = () => window.currentUserId || window.db?.currentUserId || profile().user_id || profile().id;
  const tenant = () => window.CURRENT_INSTITUTION_ID || profile().institution_id;
  const notice = (msg, type='info') => {
    if (window.Swal?.fire) return window.Swal.fire({icon:type,text:msg,confirmButtonText:'OK'});
    let host=$('cportfolio-notice');
    if(!host){host=document.createElement('div');host.id='cportfolio-notice';host.setAttribute('role','status');host.setAttribute('aria-live','polite');host.style.cssText='position:fixed;z-index:100001;left:16px;right:16px;bottom:18px;max-width:620px;margin:auto;padding:14px 16px;border:1px solid #cbd5e1;border-radius:12px;background:#fff;color:#17324d;box-shadow:0 12px 35px rgba(15,23,42,.2);font:600 14px system-ui';document.body.append(host);}
    host.textContent=msg;host.style.borderColor=type==='error'||type==='warning'?'#fca5a5':'#7dd3fc';host.hidden=false;
    clearTimeout(host._hideTimer);host._hideTimer=setTimeout(()=>{host.hidden=true;},6500);
  };
  const date = v => v ? new Date(v+'T00:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}) : '—';
  const today = () => new Date().toISOString().slice(0,10);

  function placementsForForm() {
    return state.placements.map(p => ({id:p.id,name:p.rotation_name||p.department||'Clinical rotation',facility:p.facility_name||'Facility pending'}));
  }
  function cohortObjectives() {
    const student=state.student||{};
    const norm=value=>String(value||'').trim().toLowerCase().replace(/\s+/g,' ');
    const program=norm(student.course),intake=String(student.intake_year||'').trim();
    const block=norm(student.current_block||student.current_semester||student.block||student.semester);
    if(!program)return [];
    return state.objectives.filter(o=>{
      const programMatches=norm(o.program)===program;
      const intakeMatches=!o.intake_year||(intake&&String(o.intake_year).trim()===intake);
      const objectiveBlock=norm(o.block);
      const blockMatches=!objectiveBlock||!block||block.includes(objectiveBlock)||objectiveBlock.includes(block);
      return programMatches&&intakeMatches&&blockMatches;
    });
  }
  function objectivesFor(placementId) {
    const p=state.placements.find(x=>String(x.id)===String(placementId));
    if(!p)return [];
    const norm=value=>String(value||'').trim().toLowerCase().replace(/\s+/g,' ');
    const program=norm(p.programme||state.student?.course);
    const intake=String(p.intake_year||state.student?.intake_year||'').trim();
    const block=norm(p.academic_period||state.student?.current_block||state.student?.current_semester||state.student?.block||state.student?.semester);
    const name=norm(p.rotation_name||p.department||'Clinical rotation');
    return cohortObjectives().filter(o=>{
      const rotationMatches=norm(o.rotation_name)===name;
      const objectiveBlock=norm(o.block);
      const blockMatches=!objectiveBlock||!block||block.includes(objectiveBlock)||objectiveBlock.includes(block);
      return norm(o.program)===program&&(!o.intake_year||(intake&&String(o.intake_year).trim()===intake))&&blockMatches&&rotationMatches;
    });
  }
  function ensureDialog() {
    if($('cportfolio-dialog'))return;
    const style=document.createElement('style');
    style.id='cportfolio-dialog-style';
    style.textContent = '.cportfolio-dialog[hidden]{display:none!important}.cportfolio-dialog{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:12px;padding-bottom:calc(12px + env(safe-area-inset-bottom));background:rgba(8,22,40,.72);backdrop-filter:blur(5px);isolation:isolate}.cportfolio-dialog-panel{display:flex;flex-direction:column;width:min(100%,680px);height:auto;max-height:calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom));overflow:hidden;background:#fff;color:#14243a;border:1px solid #dce6ef;border-radius:20px;box-shadow:0 24px 80px rgba(0,0,0,.28)}.cportfolio-dialog-head{position:sticky;top:0;z-index:2;display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:20px 22px;background:linear-gradient(125deg,#07345a,#0b6680);color:#fff}.cportfolio-dialog-head h2{margin:0;font-size:21px}.cportfolio-dialog-head p{margin:5px 0 0;color:#e0f4fb;font-size:13px}.cportfolio-dialog-close{width:36px;height:36px;flex:0 0 36px;border:1px solid #ffffff55;border-radius:10px;background:#ffffff18;color:#fff;font-size:22px;cursor:pointer}.cportfolio-dialog-form{display:grid;grid-template-columns:1fr 1fr;gap:14px;padding:20px 22px 22px;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;flex:1}.cportfolio-dialog-form label{display:flex;flex-direction:column;gap:6px;color:#263b52;font-size:13px;font-weight:750}.cportfolio-dialog-form label.full{grid-column:1/-1}.cportfolio-dialog-form input,.cportfolio-dialog-form select,.cportfolio-dialog-form textarea{width:100%;box-sizing:border-box;border:1px solid #cbd8e5;border-radius:10px;background:#fff;color:#172b43;padding:11px 12px;font:500 14px Inter,system-ui,sans-serif;outline:none}.cportfolio-dialog-form input:focus,.cportfolio-dialog-form select:focus,.cportfolio-dialog-form textarea:focus{border-color:#147b9b;box-shadow:0 0 0 3px #147b9b20}.cportfolio-dialog-form textarea{resize:vertical;min-height:92px}.cportfolio-dialog-actions{grid-column:1/-1;display:flex;justify-content:flex-end;gap:10px;padding:12px 0 calc(8px + env(safe-area-inset-bottom));position:sticky;bottom:0;background:#fff;z-index:3;box-shadow:0 -8px 16px rgba(15,35,55,.06)}.cportfolio-dialog-actions button{border-radius:10px;padding:11px 16px;font-weight:800;cursor:pointer}.cportfolio-cancel{border:1px solid #cbd5e1;background:#fff;color:#334155}.cportfolio-save{border:0;background:#0b5c7c;color:#fff}.cportfolio-save:disabled{opacity:.6;cursor:wait}.cportfolio-dialog-note{grid-column:1/-1;margin:0;padding:10px 12px;border-radius:10px;background:#f0f7fb;color:#476277;font-size:12px}.dark-mode .cportfolio-dialog-panel{background:#0d1b2d;color:#e8eef7;border-color:#28415c}.dark-mode .cportfolio-dialog-form label{color:#d5e2ef}.dark-mode .cportfolio-dialog-form input,.dark-mode .cportfolio-dialog-form select,.dark-mode .cportfolio-dialog-form textarea{background:#14263b;color:#e8eef7;border-color:#36516c}.dark-mode .cportfolio-cancel{background:#172a40;color:#e8eef7;border-color:#36516c}@media(max-width:600px){.cportfolio-dialog{align-items:center;justify-content:center;padding:8px;padding-top:calc(8px + env(safe-area-inset-top));padding-bottom:calc(8px + env(safe-area-inset-bottom))}.cportfolio-dialog-panel{width:100%;height:auto;max-height:calc(100dvh - 16px - env(safe-area-inset-top) - env(safe-area-inset-bottom));border-radius:18px;min-height:0}.cportfolio-dialog-head{padding:14px 16px;flex:0 0 auto}.cportfolio-dialog-head h2{font-size:19px}.cportfolio-dialog-form{grid-template-columns:1fr;padding:14px 16px 10px;gap:11px;overflow-y:auto;min-height:0;flex:1}.cportfolio-dialog-form label.full,.cportfolio-dialog-actions,.cportfolio-dialog-note{grid-column:1}.cportfolio-dialog-actions{display:grid;grid-template-columns:1fr 1fr;position:sticky;bottom:0;padding:12px 0 calc(8px + env(safe-area-inset-bottom));background:#fff;box-shadow:0 -8px 16px rgba(15,35,55,.08)}.cportfolio-dialog-actions button{width:100%;min-height:46px}.dark-mode .cportfolio-dialog-actions{background:#0d1b2d}}';
    document.head.appendChild(style);
    const dialog=document.createElement('div');
    dialog.id='cportfolio-dialog';dialog.className='cportfolio-dialog';dialog.hidden=true;
    dialog.innerHTML='<section class="cportfolio-dialog-panel" role="dialog" aria-modal="true" aria-labelledby="cportfolio-dialog-title"><header class="cportfolio-dialog-head"><div><h2 id="cportfolio-dialog-title">Add clinical entry</h2><p>Record a procedure or clinical experience for supervisor review.</p></div><button type="button" class="cportfolio-dialog-close" aria-label="Close form" data-cportfolio-close>&times;</button></header><form id="cportfolio-dialog-form" class="cportfolio-dialog-form"><label class="full">Assigned rotation / placement<select name="placement_id" required></select></label><label class="full">Clinical objective<select name="objective_id"><option value="">General clinical activity</option></select></label><label class="full">Procedure / activity<input name="procedure_name" required maxlength="180" placeholder="e.g. Wound dressing under supervision"></label><label>Clinical date<input name="entry_date" type="date" required value="'+today()+'"></label><label>Clinical area / ward<input name="clinical_area" maxlength="120" placeholder="Ward or department"></label><label class="full">Reflection and learning outcomes<textarea name="reflection" maxlength="3000" placeholder="Describe what you did, what you learned and what you need to improve."></textarea></label><label class="full">Evidence link (optional)<input name="evidence_url" type="url" placeholder="Secure institutional evidence link"></label><p class="cportfolio-dialog-note">Do not enter patient names, admission numbers, photographs or other identifiable patient information.</p><div class="cportfolio-dialog-actions"><button type="button" class="cportfolio-cancel" data-cportfolio-close>Cancel</button><button type="submit" class="cportfolio-save"><i class="fas fa-paper-plane"></i> Save and submit</button></div></form></section>';
    document.body.appendChild(dialog);
    dialog.querySelectorAll('[data-cportfolio-close]').forEach(b=>b.addEventListener('click',closeDialog));
    dialog.addEventListener('click',e=>{if(e.target===dialog)closeDialog();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dialog.hidden)closeDialog();});
    $('cportfolio-dialog-form').addEventListener('submit',saveEntry);
    $('cportfolio-dialog-form').elements.placement_id.addEventListener('change',updateObjectiveOptions);
  }
  function updateObjectiveOptions() {
    const form=$('cportfolio-dialog-form');if(!form)return;
    const select=form.elements.objective_id;
    const options=objectivesFor(form.elements.placement_id.value);
    select.innerHTML='<option value="">General clinical activity</option>'+options.map(o=>'<option value="'+esc(o.id)+'">'+esc(o.objective_text)+'</option>').join('');
    const note=$('cportfolio-dialog')?.querySelector('.cportfolio-dialog-note');
    if(note)note.textContent=options.length?'Select the objective that best matches this activity. Do not enter identifiable patient information.':'No objectives have been published for this rotation yet. You can still record a general clinical activity. Do not enter identifiable patient information.';
  }
  function openDialog(placementId, prefillProcedure) {
    if(!state.placements.length)return notice('A clinical placement must be assigned before recording a clinical entry.','info');
    ensureDialog();
    const form=$('cportfolio-dialog-form'), select=form.elements.placement_id;
    select.innerHTML=placementsForForm().map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' — '+esc(p.facility)+'</option>').join('');
    if(placementId && state.placements.some(p=>String(p.id)===String(placementId)))select.value=placementId;
    form.reset();select.value=placementId&&state.placements.some(p=>String(p.id)===String(placementId))?placementId:String(state.placements[0].id);
    form.elements.entry_date.value=today();
    if(prefillProcedure)form.elements.procedure_name.value=prefillProcedure;
    updateObjectiveOptions();
    $('cportfolio-dialog').hidden=false;
    document.body.style.overflow='hidden';
    setTimeout(()=>form.elements.procedure_name.focus(),40);
  }
  function closeDialog() {
    const dialog=$('cportfolio-dialog');if(!dialog||dialog.hidden)return;
    dialog.hidden=true;document.body.style.overflow='';
  }
  function render() {
    const host=$('clinical-list');if(!host)return;
    const rotations=state.placements.length,verified=state.entries.filter(e=>e.status==='verified').length;
    const published=cohortObjectives();
    const objectiveIds=new Set(published.map(o=>o.id));
    const achieved=new Set(state.entries.filter(e=>e.status==='verified'&&e.objective_id&&objectiveIds.has(e.objective_id)).map(e=>e.objective_id)).size;
    $('clinical-rotation-count').textContent=rotations;
    $('clinical-procedure-count').textContent=state.entries.length;
    $('clinical-verified-count').textContent=verified;
    $('clinical-progress').textContent=published.length?(Math.round(achieved/published.length*100)+'%'):'No objectives';
    const addButton=$('clinical-add-entry');
    if(addButton){
      addButton.disabled=!rotations;
      addButton.setAttribute('aria-disabled',String(!rotations));
      addButton.title=rotations?'Record a clinical activity in an assigned rotation':'A published clinical placement is required before recording entries';
      addButton.innerHTML=rotations?'<i class="fas fa-plus"></i> Add Clinical Entry':'<i class="fas fa-lock"></i> Awaiting Rotation';
      addButton.style.opacity=rotations?'1':'.65';
      addButton.style.cursor=rotations?'pointer':'not-allowed';
    }
    const student=state.student||{};
    const cohortLabel=[student.course,student.intake_year?'Intake '+student.intake_year:'',student.current_block||student.current_semester||student.block||student.semester].filter(Boolean).map(esc).join(' · ');
    const grouped=new Map();
    published.forEach(o=>{const key=o.rotation_name||'Clinical objectives';if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(o);});
    const objectiveSection=published.length
      ?'<section class="cportfolio-objectives" style="margin-bottom:18px"><h3>Published clinical objectives</h3><p class="cportfolio-config-note">These objectives are published for your programme and intake. You can review them before a clinical placement is assigned.</p>'+
       [...grouped.entries()].map(([rotation,rows])=>'<div style="margin:14px 0"><strong>'+esc(rotation)+'</strong><small style="display:block;color:#64748b;margin:3px 0 8px">'+rows.length+' objectives · '+esc(rows[0].nck_form||'XY_FORMS')+'</small>'+
       rows.map(o=>{const matched=state.entries.some(e=>e.objective_id===o.id&&e.status==='verified');return '<div class="cportfolio-objective"><span class="cportfolio-check '+(matched?'done':'')+'">'+(matched?'✓':'○')+'</span><div><strong>'+esc(o.objective_text)+'</strong><small>'+esc(o.nck_form||'XY_FORMS')+' · '+esc(o.nck_area||'NCK area not mapped')+'</small></div></div>';}).join('')+'</div>').join('')+'</section>'
      :'<div class="cportfolio-empty"><strong>No clinical objectives have been published for your cohort yet.</strong><br>Objectives will appear here when your coordinator publishes them for '+(cohortLabel||'your programme and intake')+'. You do not need a clinical placement assignment to view published objectives.</div>';
    if(!rotations){
      host.innerHTML=objectiveSection+'<div class="cportfolio-empty" style="margin-top:16px"><strong>Awaiting clinical placement.</strong><br>Your published objectives remain available above. Your coordinator will separately assign your clinical facility, rotation and dates. Once a placement is published, you can record clinical experiences in your logbook.</div>';
      ensureDialog();
      return;
    }
    host.innerHTML=objectiveSection+state.placements.map((p,i)=>{
      const name=p.rotation_name||p.department||'Clinical rotation',facility=p.facility_name||'Facility pending';
      const relevant=objectivesFor(p.id),logs=state.entries.filter(e=>e.institution_placement_id===p.id||(e.rotation_name===name&&!e.institution_placement_id));
      const done=new Set(logs.filter(e=>e.status==='verified'&&e.objective_id).map(e=>e.objective_id)).size;
      return '<details class="cportfolio-rotation" '+(i===0?'open':'')+'><summary><span><strong>'+esc(name)+'</strong><small>'+esc(facility)+' · '+date(p.start_date)+' – '+date(p.end_date)+'</small></span><span class="cportfolio-progress">'+done+'/'+relevant.length+' objectives <i class="fas fa-chevron-down"></i></span></summary><div class="cportfolio-rotation-body">'+
        (relevant.length?'<div class="cportfolio-objectives"><h3>Objectives for this placement</h3>'+relevant.map(o=>{const matched=logs.some(e=>e.objective_id===o.id&&e.status==='verified');return '<div class="cportfolio-objective"><span class="cportfolio-check '+(matched?'done':'')+'">'+(matched?'✓':'○')+'</span><div><strong>'+esc(o.objective_text)+'</strong><small>'+esc(o.nck_form||'XY_FORMS')+' · '+esc(o.nck_area||'NCK area not mapped')+'</small></div></div>';}).join('')+'</div>':'<p class="cportfolio-config-note">No objectives have been published for this rotation and cohort.</p>')+
        '<button type="button" class="cportfolio-open-entry" data-cportfolio-placement="'+esc(p.id)+'"><i class="fas fa-plus"></i> Add clinical entry for this rotation</button>'+
        '<div class="cportfolio-logs"><h3>My records ('+logs.length+')</h3>'+(logs.length?logs.map(e=>'<article><div><strong>'+esc(e.procedure_name)+'</strong><small>'+date(e.entry_date)+' · '+esc(e.clinical_area||'Clinical area not specified')+'</small>'+(e.reflection?'<p>'+esc(e.reflection)+'</p>':'')+'<small>NCK mapping: '+esc(e.nck_form||'XY_FORMS')+' / '+esc(e.nck_area||'Not mapped')+'</small>'+(e.supervisor_comment?'<p>Supervisor: '+esc(e.supervisor_comment)+'</p>':'')+'</div><span class="cportfolio-status '+esc(e.status)+'">'+esc(e.status)+'</span></article>').join(''):'<p class="cportfolio-config-note">No entries recorded for this rotation yet.</p>')+'</div></div></details>';
    }).join('');
    host.querySelectorAll('[data-cportfolio-placement]').forEach(button=>button.addEventListener('click',()=>openDialog(button.dataset.cportfolioPlacement)));
    ensureDialog();
  }
  async function load() {
    if(state.busy)return;
    const sb=client(),id=uid(),institution=tenant();
    if(!sb||!id||!institution){const host=$('clinical-list');if(host)host.innerHTML='<p class="cportfolio-config-note">Waiting for your authenticated student profile. Reopen this section once the portal finishes loading.</p>';return;}
    state.busy=true;
    try {
      // The institution's clinical assignment workflow stores placements against students.id,
      // not auth.users.id. Resolve the authenticated student's canonical row first.
      const studentResult=await sb.from('students').select('id,admission_number,course,block,current_block,semester,current_semester,academic_year,intake_year').eq('user_id',id).eq('institution_id',institution).maybeSingle();
      if(studentResult.error)throw studentResult.error;
      state.student=studentResult.data||null;
      if(!state.student)throw new Error('Your student record could not be matched to your signed-in account. Please contact the institutional administrator.');
      const [placements,objectives,entries]=await Promise.all([
        sb.from('institution_clinical_placements').select('id,student_id,admission_number,programme,intake_year,academic_year,academic_period,year_of_study,rotation_name,facility_name,department,start_date,end_date,status,institution_id').eq('student_id',state.student.id).eq('institution_id',institution).order('start_date',{ascending:false}),
        sb.from('clinical_rotation_objectives').select('id,institution_id,program,intake_year,block,rotation_name,objective_code,objective_text,nck_form,nck_area,display_order').eq('institution_id',institution).eq('is_active',true).order('display_order'),
        sb.from('student_clinical_portfolio_entries').select('id,student_id,placement_id,institution_placement_id,objective_id,rotation_name,entry_date,procedure_name,clinical_area,reflection,evidence_url,nck_form,nck_area,status,supervisor_comment').eq('student_id',id).eq('institution_id',institution).order('entry_date',{ascending:false}).limit(250)
      ]);
      for(const result of [placements,objectives,entries])if(result.error)throw result.error;
      state.placements=(placements.data||[]).filter(p=>!['cancelled','rejected'].includes(String(p.status||'').toLowerCase()));state.objectives=objectives.data||[];state.entries=entries.data||[];
      render();
    } catch(e) {
      console.error('[Clinical portfolio]',e);
      const host=$('clinical-list');if(host)host.innerHTML='<p class="cportfolio-config-note">Clinical portfolio could not load: '+esc(e.message||'Database error')+'</p>';
    } finally {state.busy=false;}
  }
  async function saveEntry(event) {
    event.preventDefault();
    const form=event.currentTarget,sb=client(),id=uid(),institution=tenant();
    if(!sb||!id||!institution||state.busy)return;
    const data=new FormData(form),placement=state.placements.find(p=>String(p.id)===String(data.get('placement_id'))),objective=state.objectives.find(o=>o.id===data.get('objective_id'));
    if(!placement)return notice('Select one of your assigned clinical rotations.','warning');
    const entryDate=String(data.get('entry_date')||'');
    if(placement.start_date&&entryDate<placement.start_date||placement.end_date&&entryDate>placement.end_date)return notice('Choose a clinical date within the assigned placement dates.','warning');
    if(objective&&!objectivesFor(placement.id).some(o=>o.id===objective.id))return notice('Choose an objective published for this assigned rotation.','warning');
    const payload={institution_id:institution,student_id:id,placement_id:null,institution_placement_id:placement.id,objective_id:objective?.id||null,rotation_name:placement.rotation_name||placement.department||'Clinical rotation',entry_date:entryDate,procedure_name:String(data.get('procedure_name')||'').trim(),clinical_area:String(data.get('clinical_area')||'').trim()||null,reflection:String(data.get('reflection')||'').trim()||null,evidence_url:String(data.get('evidence_url')||'').trim()||null,nck_form:objective?.nck_form||'XY_FORMS',nck_area:objective?.nck_area||null,status:'submitted'};
    if(!payload.procedure_name)return notice('Enter the procedure or clinical activity first.','warning');
    const submit=form.querySelector('[type="submit"]');state.busy=true;if(submit){submit.disabled=true;submit.textContent='Saving…';}
    let saved=false;
    try {
      const result=await sb.from('student_clinical_portfolio_entries').insert(payload);
      if(result.error)throw result.error;
      saved=true;closeDialog();notice('Your clinical entry has been saved and submitted for supervisor review.','success');
    } catch(e) {
      console.error('[Clinical portfolio] Save failed',e);
      notice('Could not save the clinical entry: '+(e.message||'Database error'),'error');
    } finally {
      state.busy=false;
      if(submit){submit.disabled=false;submit.innerHTML='<i class="fas fa-paper-plane"></i> Save and submit';}
      if(saved)await load();
    }
  }
  function boot() {
    if(!$('clinical-portfolio'))return;
    $('clinical-search')?.addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('.cportfolio-rotation').forEach(card=>card.hidden=!card.textContent.toLowerCase().includes(q));});
    $('clinical-add-entry')?.addEventListener('click',()=>{if(!state.placements.length){notice('No clinical rotation has been assigned to your account yet. Contact your clinical coordinator.','info');return;}openDialog();});
    document.querySelectorAll('[data-tab="clinical-portfolio"]').forEach(a=>a.addEventListener('click',()=>setTimeout(load,150)));
    ensureDialog();load();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  document.addEventListener('appReady',()=>setTimeout(load,250));
  window.NCHSMClinicalPortfolio={refresh:load,open:openDialog};
})();