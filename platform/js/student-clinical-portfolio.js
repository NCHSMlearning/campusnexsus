/* Campus Nexus — rotation-based clinical portfolio, linked to NCK XY FORMS areas. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = { placements: [], objectives: [], entries: [], busy: false };
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const client = () => window.db?.supabase || window.supabaseClient || window.supabase || window.app?.supabase;
  const profile = () => window.currentUserProfile || window.db?.currentUserProfile || window.app?.user || {};
  const uid = () => window.currentUserId || window.db?.currentUserId || profile().user_id || profile().id;
  const tenant = () => window.CURRENT_INSTITUTION_ID || profile().institution_id;
  const notice = (msg, type='info') => window.Swal?.fire ? window.Swal.fire({icon:type,text:msg}) : window.alert(msg);
  const date = v => v ? new Date(v+'T00:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}) : '—';

  function render() {
    const host = $('clinical-list'); if (!host) return;
    const rotations = state.placements.length;
    const verified = state.entries.filter(e => e.status === 'verified').length;
    const objectives = state.objectives.length;
    const achieved = new Set(state.entries.filter(e=>e.status==='verified' && e.objective_id).map(e=>e.objective_id)).size;
    $('clinical-rotation-count').textContent = rotations;
    $('clinical-procedure-count').textContent = state.entries.length;
    $('clinical-verified-count').textContent = verified;
    $('clinical-progress').textContent = objectives ? Math.round(achieved/objectives*100)+'%' : '—';
    if (!rotations) {
      host.innerHTML = '<div class="cportfolio-empty">No clinical rotations have been assigned to your student account yet. Your rotation sections will appear here once the placement is published.</div>';
      return;
    }
    host.innerHTML = state.placements.map((p,i) => {
      const name = p.department || 'Clinical rotation';
      const facility = p.facility_name || 'Facility pending';
      const relevant = state.objectives.filter(o => (!o.block || !profile().block || String(o.block).toLowerCase()===String(profile().block).toLowerCase()) && (!o.program || !profile().program || String(o.program).toLowerCase()===String(profile().program).toLowerCase()) && String(o.rotation_name).toLowerCase()===String(name).toLowerCase());
      const logs = state.entries.filter(e=>e.placement_id===p.id || (e.rotation_name===name && !e.placement_id));
      const done = new Set(logs.filter(e=>e.status==='verified' && e.objective_id).map(e=>e.objective_id)).size;
      return '<details class="cportfolio-rotation" '+(i===0?'open':'')+'><summary><span><strong>'+esc(name)+'</strong><small>'+esc(facility)+' · '+date(p.start_date)+' – '+date(p.end_date)+'</small></span><span class="cportfolio-progress">'+done+'/'+relevant.length+' objectives <i class="fas fa-chevron-down"></i></span></summary><div class="cportfolio-rotation-body">'+
        (relevant.length ? '<div class="cportfolio-objectives"><h3>Rotation objectives</h3>'+relevant.map(o=>{const matched=logs.some(e=>e.objective_id===o.id && e.status==='verified');return '<div class="cportfolio-objective"><span class="cportfolio-check '+(matched?'done':'')+'">'+(matched?'✓':'○')+'</span><div><strong>'+esc(o.objective_text)+'</strong><small>'+esc(o.nck_form||'XY_FORMS')+' · '+esc(o.nck_area||'NCK area not mapped')+'</small></div></div>';}).join('')+'</div>' : '<p class="cportfolio-config-note">Rotation objectives have not yet been configured by your institution for this rotation. Ask the clinical coordinator to publish the approved objective list.</p>')+
        '<form class="cportfolio-entry-form" data-placement="'+esc(p.id)+'" data-rotation="'+esc(name)+'"><h3>Record clinical experience</h3><label>Objective<select name="objective_id"><option value="">General clinical activity</option>'+relevant.map(o=>'<option value="'+esc(o.id)+'">'+esc(o.objective_text)+'</option>').join('')+'</select></label><label>Procedure / activity<input name="procedure_name" required maxlength="180" placeholder="e.g. Wound dressing under supervision"></label><label>Date<input name="entry_date" type="date" required value="'+new Date().toISOString().slice(0,10)+'"></label><label>Clinical area / ward<input name="clinical_area" maxlength="120" placeholder="Ward or department"></label><label>Reflection<textarea name="reflection" rows="3" maxlength="3000" placeholder="What did you do, learn and identify for improvement?"></textarea></label><label>Evidence link (optional)<input name="evidence_url" type="url" placeholder="Secure institutional evidence link"></label><button type="submit" '+(state.busy?'disabled':'')+'><i class="fas fa-cloud-arrow-up"></i> Save clinical entry</button></form>'+
        '<div class="cportfolio-logs"><h3>My records ('+logs.length+')</h3>'+(logs.length?logs.map(e=>'<article><div><strong>'+esc(e.procedure_name)+'</strong><small>'+date(e.entry_date)+' · '+esc(e.clinical_area||'Clinical area not specified')+'</small>'+(e.reflection?'<p>'+esc(e.reflection)+'</p>':'')+'<small>NCK mapping: '+esc(e.nck_form||'XY_FORMS')+' / '+esc(e.nck_area||'Not mapped')+'</small>'+(e.supervisor_comment?'<p>Supervisor: '+esc(e.supervisor_comment)+'</p>':'')+'</div><span class="cportfolio-status '+esc(e.status)+'">'+esc(e.status)+'</span></article>').join(''):'<p class="cportfolio-config-note">No entries recorded for this rotation yet.</p>')+'</div></div></details>';
    }).join('');
    host.querySelectorAll('.cportfolio-entry-form').forEach(form=>form.addEventListener('submit',saveEntry));
  }
  async function load() {
    if (state.busy) return;
    const sb=client(), id=uid(), institution=tenant();
    if (!sb || !id || !institution) { const host=$('clinical-list'); if(host)host.innerHTML='<p class="cportfolio-config-note">Waiting for your authenticated student profile. Reopen this section once the portal finishes loading.</p>'; return; }
    state.busy=true;
    try {
      const [placements, objectives, entries] = await Promise.all([
        sb.from('clinical_placements').select('id,student_id,facility_name,department,start_date,end_date,status,institution_id').eq('student_id',id).eq('institution_id',institution).order('start_date',{ascending:false}),
        sb.from('clinical_rotation_objectives').select('id,institution_id,program,block,rotation_name,objective_code,objective_text,nck_form,nck_area,display_order').eq('institution_id',institution).eq('is_active',true).order('display_order'),
        sb.from('student_clinical_portfolio_entries').select('id,student_id,placement_id,objective_id,rotation_name,entry_date,procedure_name,clinical_area,reflection,evidence_url,nck_form,nck_area,status,supervisor_comment').eq('student_id',id).eq('institution_id',institution).order('entry_date',{ascending:false}).limit(250)
      ]);
      for (const result of [placements,objectives,entries]) if(result.error) throw result.error;
      state.placements=placements.data||[]; state.objectives=objectives.data||[]; state.entries=entries.data||[];
      render();
    } catch(e) {
      console.error('[Clinical portfolio]',e);
      const host=$('clinical-list'); if(host)host.innerHTML='<p class="cportfolio-config-note">Clinical portfolio could not load: '+esc(e.message||'Database error')+'</p>';
    } finally { state.busy=false; }
  }
  async function saveEntry(event) {
    event.preventDefault();
    const form=event.currentTarget, sb=client(), id=uid(), institution=tenant();
    if(!sb||!id||!institution||state.busy)return;
    const data=new FormData(form), objective=state.objectives.find(o=>o.id===data.get('objective_id'));
    const payload={institution_id:institution,student_id:id,placement_id:form.dataset.placement,objective_id:objective?.id||null,rotation_name:form.dataset.rotation,entry_date:data.get('entry_date'),procedure_name:String(data.get('procedure_name')||'').trim(),clinical_area:String(data.get('clinical_area')||'').trim()||null,reflection:String(data.get('reflection')||'').trim()||null,evidence_url:String(data.get('evidence_url')||'').trim()||null,nck_form:objective?.nck_form||'XY_FORMS',nck_area:objective?.nck_area||null,status:'submitted'};
    if(!payload.procedure_name)return notice('Enter the procedure or clinical activity first.','warning');
    state.busy=true; render();
    try { const result=await sb.from('student_clinical_portfolio_entries').insert(payload); if(result.error)throw result.error; notice('Clinical entry saved and submitted for review.','success'); await load(); }
    catch(e){console.error('[Clinical portfolio] Save failed',e);notice('Could not save the clinical entry: '+(e.message||'Database error'),'error');}
    finally{state.busy=false;render();}
  }
  function boot(){ if(!$('clinical-portfolio'))return; $('clinical-search')?.addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('.cportfolio-rotation').forEach(card=>card.hidden=!card.textContent.toLowerCase().includes(q));}); $('clinical-add-entry')?.addEventListener('click',()=>{const first=document.querySelector('.cportfolio-entry-form');if(first){first.scrollIntoView({behavior:'smooth',block:'center'});first.querySelector('[name="procedure_name"]')?.focus();}else notice('A clinical placement must be assigned before recording an entry.','info');}); document.querySelectorAll('[data-tab="clinical-portfolio"]').forEach(a=>a.addEventListener('click',()=>setTimeout(load,150))); load(); }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  document.addEventListener('appReady',()=>setTimeout(load,250));
  window.NCHSMClinicalPortfolio={refresh:load};
})();