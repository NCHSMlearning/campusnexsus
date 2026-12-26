/* Student NCK results — published XY FORMS and ASSESSMENT marks only. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const XY=['MED1','MED2','MED3','MCH1','MCH2','MCH3','MAT1','MAT2','MAT3','PEAD1','PEAD2','SURG1','SURG2','SURG3','OPD','NBU1','NBU2','THEATRE','PSYCHIATRY','RURALS','DISTRICT','SPECIAL'];
 const ASSESS=['ANC WARD','IMMUNIZATION ASSESSMENT','FAMILY PLANNING','POSTNATAL WARD','LABOUR WARD','THEATRE','PAEDIATRIC WARD','MEDICAL WARD','SURGICAL WARD','COMMUNITY','MENTAL HEALTH','OPD'];
 let rows=[],busy=false;
 const sheet=r=>String(r.sheet_type||r.sheet_name||'').toUpperCase().includes('ASSESS')?'ASSESSMENT':'XY_FORMS';
 function renderGroup(type,hostId,cols){
  const host=$(hostId);if(!host)return;
  const list=rows.filter(r=>sheet(r)===type);
  if(!list.length){host.innerHTML='<div class="nckj-empty">No published '+(type==='XY_FORMS'?'XY FORMS':'assessment')+' marks are available yet.</div>';return;}
  host.innerHTML=list.map((r,i)=>'<article class="nckj-sheet-card"><header><div><strong>'+(type==='XY_FORMS'?'XY FORMS':'ASSESSMENT')+' • '+esc(r.subject_name||'Clinical assessment')+'</strong><small>'+esc(r.block||'')+' '+(r.academic_year?'• '+esc(r.academic_year):'')+'</small></div><button type="button" class="secondary" data-open="'+type+'-'+i+'">View full marks</button></header><div class="nckj-mini">'+cols.filter(k=>r[k]!==null&&r[k]!==undefined&&r[k]!=='').slice(0,4).map(k=>'<span><small>'+esc(k)+'</small><b>'+esc(r[k])+'</b></span>').join('')+'</div><div class="nckj-full" id="nckj-'+type+'-'+i+'" hidden><div class="nckj-detail-grid">'+cols.map(k=>'<div class="nckj-score"><strong>'+esc(k)+'</strong><b>'+esc(r[k]??'—')+'</b></div>').join('')+'</div></div></article>').join('');
  list.forEach((r,i)=>{const b=host.querySelector('[data-open="'+type+'-'+i+'"]');if(b)b.addEventListener('click',()=>{const d=$('nckj-'+type+'-'+i);d.hidden=!d.hidden;b.textContent=d.hidden?'View full marks':'Hide full marks';});});
 }
 function render(){
  renderGroup('XY_FORMS','nckj-xy',XY);renderGroup('ASSESSMENT','nckj-assessment',ASSESS);
  const nums=[];rows.forEach(r=>(sheet(r)==='ASSESSMENT'?ASSESS:XY).forEach(k=>{const n=Number(r[k]);if(r[k]!==null&&r[k]!==undefined&&r[k]!==''&&Number.isFinite(n))nums.push(n);}));
  const mean=nums.length?nums.reduce((a,b)=>a+b,0)/nums.length:null;
  const xy=rows.filter(r=>sheet(r)==='XY_FORMS').length,ass=rows.filter(r=>sheet(r)==='ASSESSMENT').length;
  const set=(id,v)=>{if($(id))$(id).textContent=v;};
  set('nckj-xy-count',xy);set('nckj-assessment-count',ass);set('nckj-total',rows.length);
  set('nckj-items',nums.length);set('nckj-average',mean===null?'—':mean.toFixed(2));set('nckj-high',nums.length?Math.max(...nums).toFixed(1):'—');set('nckj-low',nums.length?Math.min(...nums).toFixed(1):'—');
  const pct=mean===null?0:Math.max(0,Math.min(100,mean));
  set('nckj-average',mean===null?'—':mean.toFixed(2)+'%');
  set('nckj-journey-percent',mean===null?'—':pct.toFixed(1)+'%');
  const bar=$('nckj-journey-bar');if(bar)bar.style.width=pct+'%';
  set('nckj-journey-caption',mean===null?'No published numeric marks are available yet.':'Your current mean is '+mean.toFixed(2)+'% across '+nums.length+' published assessment marks.');

  set('nckj-last-updated','Your published NCK results • Updated '+new Date().toLocaleString());
 }
 async function load(){
  if(busy)return;busy=true;
  try{
   const client=window.supabaseClient||window.supabase||window.app?.supabase;
   const p=window.currentUserProfile||window.app?.user||window.db?.currentUserProfile;
   const uid=window.currentUserId||p?.user_id||p?.id,tenant=window.CURRENT_INSTITUTION_ID||p?.institution_id;
   if(!client?.from||!uid||!tenant)throw new Error('Your student account is still loading. Please refresh.');
   const {data,error}=await client.from('nck_marks').select('*').eq('student_id',uid).eq('institution_id',tenant).eq('published',true).order('academic_year',{ascending:false});
   if(error)throw error;rows=Array.isArray(data)?data:[];render();
  }catch(e){console.error('[Student NCK results]',e);['nck-xy','nck-assessment'].forEach(id=>{if($(id))$(id).innerHTML='<div class="nckj-empty">'+esc(e.message||'Unable to load published NCK marks.')+'</div>';});}
  finally{busy=false;}
 }
 window.nckScoreJourney={load,refresh:load};
 document.addEventListener('click',e=>{if(e.target.closest?.('[data-tab="nck-score-journey"]'))setTimeout(load,180);});
 function bind(){const b=$('nckj-refresh');if(b)b.addEventListener('click',load);}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
})();
