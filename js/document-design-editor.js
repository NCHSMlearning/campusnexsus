// Institution admins set how their transcripts and statements look, with a live preview.
(function(){
'use strict';
const TABLE='institution_document_designs';
const ID='cnDesignDialog';
const X='html:not(#_#_#_#_) body #'+ID;
const CSS='#'+ID+'{width:min(1160px,97vw);height:min(92vh,900px);border:0;border-radius:14px;padding:0;background:#fff;color:#172033;overflow:hidden}#'+ID+'::backdrop{background:#0f172a99}'
 +'#'+ID+' .cn-wrap{display:grid;grid-template-columns:minmax(300px,390px) minmax(0,1fr);height:100%}#'+ID+' .cn-form{overflow:auto;padding:20px}#'+ID+' .cn-preview{overflow:auto;background:#e8edf5;padding:14px}'
 +'@media(max-width:800px){#'+ID+' .cn-wrap{grid-template-columns:1fr;overflow:auto}#'+ID+' .cn-form,#'+ID+' .cn-preview{overflow:visible}}'
 +X+' h2{margin:0 0 4px!important;font-size:20px!important;color:#172033!important}'+X+' h3{margin:16px 0 6px!important;font-size:14px!important;color:#172033!important}'
 +X+' p{margin:0!important;font-size:12.5px!important;color:#475569!important}'+X+' label{display:block!important;margin:10px 0 0!important;font-size:12px!important;font-weight:700!important;color:#334155!important}'
 +X+' input,'+X+' textarea{display:block!important;width:100%!important;min-width:0!important;min-height:0!important;box-sizing:border-box!important;margin-top:4px!important;padding:8px!important;font-size:14px!important;background:#fff!important;color:#172033!important;border:1px solid #cbd5e1!important;border-radius:7px!important}'
 +X+' input[type=checkbox]{display:inline-block!important;width:auto!important;margin:0 6px 0 0!important}'+X+' input[type=color]{height:38px!important;padding:3px!important}'
 +X+' button{border:1px solid #cbd5e1!important;background:#fff!important;color:#172033!important;border-radius:8px!important;padding:8px 14px!important;font-weight:700!important;cursor:pointer;min-width:0!important}'
 +X+' button.cn-save{background:#7a113e!important;border-color:#7a113e!important;color:#fff!important}'
 +'#'+ID+' .cn-sig{display:grid;grid-template-columns:1fr 1fr auto;gap:6px;align-items:end;margin-top:6px}#'+ID+' .cn-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:18px;flex-wrap:wrap}'+X+' .cn-error{color:#b42318!important;font-weight:700!important;margin-top:10px!important}';
function sample(school){
 const nursing=/nurs|health|medic/i.test((school.name||'')+' '+(school.institution_type||''));
 const unit=(code,name,score,retake)=>{const b=window.CampusGrading.band(score,!nursing);return {unit_code:code,subject_name:name,block:'Semester 2',score,grade:b.grade,points:b.points,credits:3,retake};};
 const units=[unit('ABC 101','Sample unit one',82),unit('ABC 102','Sample unit two',68),unit('ABC 103','Sample repeated unit',61,true)];
 return {document_type:'transcript',document_number:'SAMPLE/TR/2026/00001',status:'preview',issued_at:new Date().toISOString(),snapshot:{student_name:'Sample Student',admission_number:'SAMPLE/0001',program:nursing?'KRCHN':'Programme',intake_year:2025,gpa:3,grade:'B',units,grading:window.CampusGrading.scale(!nursing)}};
}
async function open(){
 const api=window.CampusInstitutionAdmin||{},db=api.db,id=api.institutionId,school=api.institution||{};
 if(!db||!id)return alert('The page is still loading. Try again in a moment.');
 let saved;
 try{await window.CampusGrading.load();saved=await window.CampusDocument.loadDesign(db,id);}catch(err){return alert('The document design could not be read: '+err.message);}
 document.getElementById(ID)?.remove();
 const dialog=document.createElement('dialog');dialog.id=ID;
 dialog.innerHTML='<style>'+CSS+'</style><div class="cn-wrap"><form class="cn-form" novalidate><h2>Document design</h2><p>Used on your transcripts and statements. Leave a box empty to use your institution details.</p>'
  +'<h3>Signature lines (up to 4)</h3><div data-signatures></div><button type="button" data-add style="margin-top:8px">+ Add signature line</button>'
  +'<h3>Heading</h3><label>School motto<input name="motto" maxlength="120"></label><label>Address (one line each)<textarea name="address" rows="2" maxlength="200"></textarea></label><label>Accent colour<input name="color" type="color"></label>'
  +'<h3>Footer</h3><label>Phone<input name="phone" maxlength="60"></label><label>Email<input name="email" maxlength="120"></label><label>Extra line, for example accreditation<input name="footer" maxlength="160"></label>'
  +'<h3>Options</h3><label><input type="checkbox" name="watermark">Show the crest watermark</label><label><input type="checkbox" name="blackWhite">Black and white by default</label>'
  +'<p class="cn-error" role="alert"></p><div class="cn-actions"><button type="button" data-close>Close</button><button type="submit" class="cn-save">Save design</button></div></form><div class="cn-preview"></div></div>';
 document.body.append(dialog);
 const form=dialog.querySelector('form'),list=dialog.querySelector('[data-signatures]'),error=dialog.querySelector('.cn-error');
 const root=dialog.querySelector('.cn-preview').attachShadow({mode:'open'});
 const address=[school.postal_address,school.physical_address].filter(Boolean).join('\n');
 form.motto.value=saved.motto||'';form.address.value=saved.address||'';form.address.placeholder=address;
 form.color.value=/^#[0-9a-f]{6}$/i.test(saved.color||'')?saved.color:/^#[0-9a-f]{6}$/i.test(school.primary_color||'')?school.primary_color:'#1e559b';
 let colourChosen=!!saved.color;
 form.phone.value=saved.phone||'';form.phone.placeholder=school.contact_phone||'';
 form.email.value=saved.email||'';form.email.placeholder=school.contact_email||'';
 form.footer.value=saved.footer||'';form.watermark.checked=saved.watermark!==false;form.blackWhite.checked=!!saved.blackWhite;
 let signatures=window.CampusDocument.signatureList(saved).map(x=>({title:x.title,name:x.name||''}));
 const read=()=>({signatures:signatures.map(x=>({title:x.title.trim(),name:x.name.trim()})),motto:form.motto.value.trim(),address:form.address.value.trim(),color:colourChosen?form.color.value:'',phone:form.phone.value.trim(),email:form.email.value.trim(),footer:form.footer.value.trim(),watermark:form.watermark.checked,blackWhite:form.blackWhite.checked});
 const preview=()=>{const design=read();root.innerHTML=window.CampusDocument.html(sample(school),{institution:school,design,blackWhite:design.blackWhite,academicYear:'2026'});};
 const renderSignatures=()=>{
  list.textContent='';
  signatures.forEach((signature,index)=>{
   const row=document.createElement('div');row.className='cn-sig';
   [['title','Position'],['name','Name (optional)']].forEach(([key,label])=>{
    const wrap=document.createElement('label'),input=document.createElement('input');wrap.textContent=label;input.maxLength=60;input.value=signature[key];
    input.addEventListener('input',()=>{signature[key]=input.value;preview();});wrap.append(input);row.append(wrap);
   });
   const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.title='Remove this line';remove.disabled=signatures.length===1;
   remove.onclick=()=>{signatures.splice(index,1);renderSignatures();preview();};row.append(remove);list.append(row);
  });
  dialog.querySelector('[data-add]').disabled=signatures.length>=4;
 };
 dialog.querySelector('[data-add]').onclick=()=>{signatures.push({title:'',name:''});renderSignatures();preview();};
 form.addEventListener('input',event=>{if(event.target.name==='color')colourChosen=true;if(event.target.name)preview();});
 form.addEventListener('change',preview);
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const design=read(),button=dialog.querySelector('.cn-save');
  if(design.signatures.some(x=>!x.title)){error.textContent='Every signature line needs a position, or remove the line.';return;}
  button.disabled=true;error.textContent='';
  const {data:auth}=await db.auth.getUser();
  const {data,error:failed}=await db.from(TABLE).upsert({institution_id:id,design,updated_by:auth?.user?.id||null,updated_at:new Date().toISOString()},{onConflict:'institution_id'}).select('institution_id');
  if(failed||!data?.length){button.disabled=false;error.textContent=failed?.message||'Not saved. Only the institution administrator can change the design.';return;}
  alert('Design saved. The page will reload to apply it.');
  location.reload();
 });
 renderSignatures();preview();
 dialog.showModal();
}
window.CampusDocumentDesign={open};
document.addEventListener('click',event=>{if(event.target.closest?.('#iaDocumentDesignBtn'))open();});
})();
