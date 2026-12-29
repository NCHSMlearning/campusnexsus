// Institution admins set how suggested admission numbers look. The database function
// suggest_admission_number follows the saved format; this screen previews the same rules.
(function(){
'use strict';
const TABLE='institution_admission_formats',ID='cnAdmissionFormat';
const X='html:not(#_#_#_#_) body #'+ID;
const CSS='#'+ID+'{width:min(640px,96vw);max-height:92vh;border:0;border-radius:14px;padding:0;background:#fff;color:#172033;overflow:hidden}#'+ID+'::backdrop{background:#0f172a99}'
 +'#'+ID+' form{max-height:92vh;overflow:auto;padding:20px;box-sizing:border-box}#'+ID+' .cn-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}'
 +X+' h2{margin:0 0 4px!important;font-size:20px!important;color:#172033!important}'+X+' h3{margin:16px 0 4px!important;font-size:14px!important;color:#172033!important}'
 +X+' p{margin:0!important;font-size:12.5px!important;color:#475569!important}'+X+' label{display:block!important;margin:10px 0 0!important;font-size:12px!important;font-weight:700!important;color:#334155!important}'
 +X+' input,'+X+' select{display:block!important;width:100%!important;min-width:0!important;box-sizing:border-box!important;margin-top:4px!important;padding:8px!important;font-size:14px!important;background:#fff!important;color:#172033!important;border:1px solid #cbd5e1!important;border-radius:7px!important}'
 +X+' button{border:1px solid #cbd5e1!important;background:#fff!important;color:#172033!important;border-radius:8px!important;padding:7px 12px!important;font-weight:700!important;cursor:pointer;min-width:0!important}'
 +X+' button.cn-save{background:#7a113e!important;border-color:#7a113e!important;color:#fff!important}'
 +'#'+ID+' .cn-parts{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}#'+ID+' .cn-preview{margin-top:14px;padding:12px;border-radius:10px;background:#eef3fa}'
 +X+' .cn-preview div{display:flex!important;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:6px;font-size:13px!important;color:#334155!important}'+X+' .cn-preview b{font-family:ui-monospace,Consolas,monospace;font-size:15px!important;color:#172033!important}'
 +'#'+ID+' .cn-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}'+X+' .cn-error{color:#b42318!important;font-weight:700!important;margin-top:10px!important}';
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const nursing=p=>/(nurs|krchn)/i.test(p.category||'')||/^(DCHN|KRCHN)$/i.test(p.program_code||'');
const clean=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function nextNumber(f,code,late,year,existing){
 if((f.pattern.split('{NUMBER}').length-1)!==1)throw new Error('The format needs {NUMBER} exactly once.');
 if(f.pattern.includes('{PREFIX}')&&!f.prefix)throw new Error('Enter a school prefix, or remove {PREFIX} from the format.');
 const intake=(late?f.late:f.early)+String(year).slice(-2);
 const text=f.pattern.replaceAll('{PREFIX}',f.prefix).replaceAll('{PROGRAMME}',code).replaceAll('{INTAKE}',intake).replaceAll('{YEAR}',String(year)).replaceAll('{YY}',String(year).slice(-2));
 if(!/^[A-Z0-9]+([/.-][A-Z0-9]+){0,6}$/.test(text.replace('{NUMBER}','1')))throw new Error('Use only letters, numbers and the separators / . - between the parts.');
 const match=new RegExp('^'+text.replace(/\./g,'\\.').replace('{NUMBER}','([0-9]{1,7})')+'$');
 const used=existing.reduce((max,n)=>{const m=match.exec(n);return m?Math.max(max,Number(m[1])):max;},0);
 const serial=String(Math.max(used+1,f.start)),result=text.replace('{NUMBER}',serial.padStart(f.digits,'0'));
 if(result.length<3||result.length>48)throw new Error('The admission number must be 3 to 48 characters.');
 return result;
}
async function open(){
 const api=window.CampusInstitutionAdmin||{},db=api.db,id=api.institutionId;
 if(!db||!id)return alert('The page is still loading. Try again in a moment.');
 let saved,school,programmes,existing;
 try{
  const [format,institution,programs,profiles,students]=await Promise.all([
   db.from(TABLE).select('format').eq('institution_id',id).maybeSingle(),
   db.from('institutions').select('admission_prefix').eq('id',id).maybeSingle(),
   db.from('programs').select('program_code,program_name,category').eq('institution_id',id),
   db.from('consolidated_user_profiles_table').select('admission_number').eq('institution_id',id).not('admission_number','is',null).limit(5000),
   db.from('students').select('admission_number').eq('institution_id',id).not('admission_number','is',null).limit(5000)
  ]);
  const failed=format.error||institution.error||programs.error||profiles.error;
  if(failed)throw failed;
  saved=format.data?.format||{};school=institution.data||{};programmes=programs.data||[];
  existing=[...(profiles.data||[]),...(students.data||[])].map(x=>String(x.admission_number).toUpperCase());
 }catch(err){return alert('The admission number settings could not be read: '+err.message);}
 document.getElementById(ID)?.remove();
 const dialog=document.createElement('dialog');dialog.id=ID;
 const field=(label,name,extra)=>'<label>'+label+'<input name="'+name+'" '+(extra||'')+'></label>';
 const monthOptions=MONTHS.map((m,i)=>'<option value="'+(i+1)+'">'+m+'</option>').join('');
 dialog.innerHTML='<style>'+CSS+'</style><form novalidate><h2>Admission number format</h2><p>Used for the number suggested when you approve an admission. Existing numbers do not change.</p>'
  +field('Format','pattern','maxlength="90" spellcheck="false"')
  +'<div class="cn-parts">'+[['{PREFIX}','School prefix'],['{PROGRAMME}','Programme'],['{INTAKE}','Intake (S26)'],['{YEAR}','Year (2026)'],['{NUMBER}','Number']].map(x=>'<button type="button" data-part="'+x[0]+'">+ '+x[1]+'</button>').join('')+'</div>'
  +'<div class="cn-two">'+field('School prefix','prefix','maxlength="16"')+field('Number length','digits','type="number" min="1" max="7"')+field('Start numbering at','start','type="number" min="1" max="999999"')+'</div>'
  +(programmes.length?'<h3>Programme codes</h3><div class="cn-two">'+programmes.map(p=>'<label>'+esc(p.program_code)+(p.program_name?' – '+esc(p.program_name):'')+'<input data-code="'+esc(String(p.program_code).toUpperCase())+'" maxlength="12"></label>').join('')+'</div>':'')
  +'<h3>Intakes</h3><div class="cn-two">'+field('Letter for earlier intake','early','maxlength="4"')+field('Letter for later intake','late','maxlength="4"')+'<label>Later intake starts in<select name="lateFrom">'+monthOptions+'</select></label></div>'
  +'<div class="cn-preview" aria-live="polite"></div><p class="cn-error" role="alert"></p>'
  +'<div class="cn-actions"><button type="button" data-close>Close</button><button type="submit" class="cn-save">Save format</button></div></form>';
 document.body.append(dialog);
 const form=dialog.querySelector('form'),preview=dialog.querySelector('.cn-preview'),error=dialog.querySelector('.cn-error'),save=dialog.querySelector('.cn-save');
 const e=form.elements;
 e.pattern.value=saved.pattern||'{PREFIX}/{PROGRAMME}/{INTAKE}/{NUMBER}';
 e.prefix.value=saved.prefix||school.admission_prefix||'';
 e.digits.value=saved.digits||3;e.start.value=saved.start||1;
 e.early.value=saved.early||'M';e.late.value=saved.late||'S';e.lateFrom.value=saved.lateFrom||7;
 const codes=[...form.querySelectorAll('[data-code]')];
 codes.forEach(input=>{const p=programmes.find(x=>String(x.program_code).toUpperCase()===input.dataset.code);input.value=saved.codes?.[input.dataset.code]||(nursing(p)?'NUR':clean(p.program_code));});
 const read=()=>({pattern:e.pattern.value.trim().toUpperCase(),prefix:clean(e.prefix.value),digits:Math.min(7,Math.max(1,parseInt(e.digits.value,10)||3)),start:Math.min(999999,Math.max(1,parseInt(e.start.value,10)||1)),early:clean(e.early.value)||'M',late:clean(e.late.value)||'S',lateFrom:Number(e.lateFrom.value)||7,codes:Object.fromEntries(codes.map(i=>[i.dataset.code,clean(i.value)||i.dataset.code]))});
 const update=()=>{
  const f=read(),year=new Date().getFullYear();
  try{
   const rows=(codes.length?codes.map(i=>i.dataset.code):['COURSE']).flatMap(programme=>[false,true].map(late=>'<div><span>'+esc(programme)+', '+(late?'later':'earlier')+' intake '+year+'</span><b>'+esc(nextNumber(f,f.codes[programme]||programme,late,year,existing))+'</b></div>'));
   preview.innerHTML='<strong>Next numbers</strong>'+rows.join('');error.textContent='';save.disabled=false;
  }catch(err){preview.innerHTML='';error.textContent=err.message;save.disabled=true;}
 };
 dialog.querySelectorAll('[data-part]').forEach(button=>button.onclick=()=>{
  const input=e.pattern,at=input.selectionStart??input.value.length;
  input.value=input.value.slice(0,at)+button.dataset.part+input.value.slice(input.selectionEnd??at);
  input.focus();input.setSelectionRange(at+button.dataset.part.length,at+button.dataset.part.length);update();
 });
 form.addEventListener('input',update);form.addEventListener('change',update);
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(save.disabled)return;
  save.disabled=true;
  const {data:auth}=await db.auth.getUser();
  const {data,error:failed}=await db.from(TABLE).upsert({institution_id:id,format:read(),updated_by:auth?.user?.id||null,updated_at:new Date().toISOString()},{onConflict:'institution_id'}).select('institution_id');
  if(failed||!data?.length){save.disabled=false;error.textContent=failed?.message||'Not saved. Only the institution administrator can change the format.';return;}
  dialog.close();alert('Admission number format saved.');
 });
 update();dialog.showModal();
}
window.CampusAdmissionFormat={open,nextNumber};
document.addEventListener('click',event=>{if(event.target.closest?.('#iaAdmissionFormatBtn'))open();});
})();
