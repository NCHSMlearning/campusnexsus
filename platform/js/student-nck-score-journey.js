/* Student NCK Score Journey — read-only, authenticated student's own tenant records. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const XY=['MED1','MED2','MED3','MCH1','MCH2','MCH3','MAT1','MAT2','MAT3','PEAD1','PEAD2','SURG1','SURG2','SURG3','OPD','NBU1','NBU2','THEATRE','PSYCHIATRY','RURALS','DISTRICT','SPECIAL'];
 const ASSESS=['ANC WARD','IMMUNIZATION ASSESSMENT','FAMILY PLANNING','POSTNATAL WARD','LABOUR WARD','THEATRE','PAEDIATRIC WARD','MEDICAL WARD','SURGICAL WARD','COMMUNITY','MENTAL HEALTH','OPD'];
 let rows=[],busy=false,activeId=null;
 const status=r=>r.published===true?'published':String(r.approval_status||'draft').toLowerCase();
 const label=s=>({draft:'Lecturer entry',pending:'Submitted for review',rejected:'Changes requested',approved:'Approved — awaiting publication',published:'Published'}[s]||s.replace(/_/g,' '));
 function set(id,v){const n=$(id);if(n)n.textContent=v;}
 function render(){
  const states=rows.map(status),pending=states.filter(s=>s==='pending').length,approved=states.filter(s=>s==='approved').length,published=states.filter(s=>s==='published').length;
  set('nckj-total',rows.length);set('nckj-pending',pending);set('nckj-approved',approved);set('nckj-published',published);
  const max=rows.length?Math.max(...rows.map(r=>({draft:1,pending:2,approved:4,published:5,rejected:1}[status(r)]||1))):0;
  const steps=$('nckj-journey-steps');if(steps)steps.innerHTML=['Lecturer entry','Submitted','Review','Approved','Published'].map((x,i)=>'<div class="nckj-step '+(i<max?'done':'')+'">'+x+'</div>').join('');
  set('nckj-progress-copy',rows.length?published+' of '+rows.length+' score sheet(s) published. '+(pending+approved)+' still moving through review and approval.':'No NCK score sheets have been recorded for your account yet.');
  const visible=rows.filter(r=>r.published===true);
  const nums=[];visible.forEach(r=>{const cols=String(r.sheet_type||'').toUpperCase().includes('ASSESS')?ASSESS:XY;cols.forEach(k=>{const v=Number(r[k]);if(r[k]!==null&&r[k]!==''&&Number.isFinite(v))nums.push(v);});});
  const avg=nums.length?nums.reduce((a,b)=>a+b,0)/nums.length:null;
  set('nckj-items',nums.length);set('nckj-average',avg===null?'—':avg.toFixed(1));set('nckj-high',nums.length?Math.max(...nums):'—');set('nckj-attention',nums.filter(n=>n<60).length);
  const host=$('nckj-sheets');if(!host)return;
  if(!rows.length){host.innerHTML='<div class="nckj-empty">Your NCK clinical score sheets will appear here once your lecturer starts recording them.</div>';return;}
  host.innerHTML='<div class="nckj-table-wrap"><table><thead><tr><th>Score sheet</th><th>Block</th><th>Academic year</th><th>Status</th><th>Action</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><strong>'+esc(r.sheet_type||r.sheet_name||'Clinical score sheet')+'</strong><div class="nckj-muted">'+esc(r.subject_name||'NCK clinical assessment')+'</div></td><td>'+esc(r.block)+'</td><td>'+esc(r.academic_year)+'</td><td><span class="nckj-pill">'+esc(label(status(r)))+'</span></td><td><button type="button" class="secondary" data-nckj-open="'+esc(r.id)+'">View sheet</button></td></tr>').join('')+'</tbody></table></div>';
  host.querySelectorAll('[data-nckj-open]').forEach(b=>b.addEventListener('click',()=>detail(b.getAttribute('data-nckj-open'))));
  set('nckj-last-updated','Updated '+new Date().toLocaleString());
 }
 function detail(id){
  const r=rows.find(x=>String(x.id)===String(id)),box=$('nckj-detail');if(!r||!box)return;
  const cols=String(r.sheet_type||'').toUpperCase().includes('ASSESS')?ASSESS:XY;
  const published=r.published===true;
  box.hidden=false;box.innerHTML='<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><div><h3 style="margin:0 0 5px">'+esc(r.sheet_type||'NCK clinical score sheet')+'</h3><div class="nckj-muted">'+esc(r.subject_name||'')+' • '+esc(r.block)+' • '+esc(r.academic_year)+'</div></div><button type="button" class="secondary" id="nckj-close-detail">Close</button></div><p><strong>Status:</strong> '+esc(label(status(r)))+'</p>'+(published?'<div class="nckj-detail-grid">'+cols.map(k=>'<div class="nckj-score"><strong>'+esc(k)+'</strong><div style="font-size:19px;font-weight:800;margin-top:5px">'+esc(r[k]??'Not recorded')+'</div></div>').join('')+'</div>':'<div class="nckj-empty">Detailed marks become visible after the score sheet is published by your institution. You can still follow its approval progress above.</div>');
  $('nckj-close-detail').addEventListener('click',()=>{box.hidden=true;});
  box.scrollIntoView({behavior:'smooth',block:'start'});
 }
 async function load(){
  if(busy)return;busy=true;
  try{
   const client=window.supabaseClient||window.supabase||window.app?.supabase;
   const profile=window.currentUserProfile||window.app?.user||window.db?.currentUserProfile;
   const uid=window.currentUserId||profile?.user_id||profile?.id;
   const tenant=window.CURRENT_INSTITUTION_ID||profile?.institution_id;
   if(!client?.from||!uid||!tenant)throw new Error('Your authenticated student profile is still loading. Please refresh in a moment.');
   const {data,error}=await client.from('nck_marks').select('*').eq('student_id',uid).eq('institution_id',tenant).order('academic_year',{ascending:false});
   if(error)throw error;
   rows=Array.isArray(data)?data:[];
   render();
  }catch(e){console.error('[NCK Score Journey]',e);const h=$('nckj-sheets');if(h)h.innerHTML='<div class="nckj-empty">'+esc(e.message||'Unable to load your NCK journey.')+'</div>';set('nckj-last-updated','Unable to load records');}
  finally{busy=false;}
 }
 window.nckScoreJourney={load,refresh:load};
 document.addEventListener('click',e=>{const a=e.target.closest?.('[data-tab="nck-score-journey"]');if(a)setTimeout(load,160);});
 document.addEventListener('DOMContentLoaded',()=>{const b=$('nckj-refresh');if(b)b.addEventListener('click',load);});
 if(document.readyState!=='loading'){const b=$('nckj-refresh');if(b)b.addEventListener('click',load);}
})();
