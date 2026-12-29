// The student and staff profile window in the institution admin portal.
// It draws in a shadow root so the portal theme cannot restyle it.
(function(){
'use strict';
const ID='cnProfileWindow';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title=v=>String(v||'').replace(/[_-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const has=v=>v!==null&&v!==undefined&&String(v).trim()!=='';
const day=v=>{const d=new Date(v);return has(v)&&!Number.isNaN(d.getTime())?d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'';};
const when=v=>{const d=new Date(v);return has(v)&&!Number.isNaN(d.getTime())?d.toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';};
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const intake=u=>{const raw=String(u.intake_month||'').trim();const i=/^\d{1,2}$/.test(raw)?Number(raw)-1:MONTHS.findIndex(m=>raw&&m.toLowerCase().startsWith(raw.slice(0,3).toLowerCase()));return [MONTHS[i]||raw,u.intake_year].filter(Boolean).join(' ');};
const isStaff=u=>String(u.role||u.role_id||'').toLowerCase()!=='student'&&!u.admission_number;
const CSS=`
:host{--brand:#7a113e;--bg:#f4f6fb;--card:#fff;--ink:#101828;--mute:#667085;--line:#e6e9f2;--soft:#f8f9fd;display:block;height:100%;font:14px/1.45 Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink)}
:host(.dark){--bg:#0b1220;--card:#121b2e;--ink:#eef2fb;--mute:#9aa8c2;--line:#24314c;--soft:#17223a}
*{box-sizing:border-box}
.win{display:flex;flex-direction:column;height:100%;background:var(--bg)}
.scroll{flex:1;overflow:auto;overscroll-behavior:contain}
.hero{position:relative;padding:22px 24px 58px;color:#fff;background:radial-gradient(120% 160% at 100% 0,rgba(255,255,255,.22),transparent 55%),linear-gradient(120deg,var(--brand),color-mix(in srgb,var(--brand) 45%,#0b1b3a))}
.close{position:absolute;top:14px;right:14px;width:36px;height:36px;border-radius:50%;border:0;background:rgba(255,255,255,.18);color:#fff;font-size:20px;cursor:pointer}
.close:hover{background:rgba(255,255,255,.32)}
.who{display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding-right:44px}
.avatar{width:92px;height:92px;border-radius:28px;background:#fff;color:var(--brand);display:grid;place-items:center;font-size:30px;font-weight:800;overflow:hidden;flex:none;box-shadow:0 0 0 4px rgba(255,255,255,.28),0 12px 30px rgba(0,0,0,.25)}
.avatar img{width:100%;height:100%;object-fit:cover;cursor:zoom-in}
.who h2{margin:0;font-size:25px;letter-spacing:-.02em;color:#fff}
.sub{opacity:.85;margin-top:2px;overflow-wrap:anywhere}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.chip{padding:4px 11px;border-radius:99px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.24);font-size:12px;font-weight:700}
.chip.ok{background:#12b76a;border-color:#12b76a}.chip.warn{background:#f79009;border-color:#f79009}.chip.bad{background:#f04438;border-color:#f04438}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
.actions a,.actions button{display:inline-flex;align-items:center;gap:6px;padding:9px 15px;border-radius:11px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;font:700 13px inherit;text-decoration:none;cursor:pointer}
.actions .primary{background:#fff;color:var(--brand);border-color:#fff}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;margin:-38px 24px 0;position:relative}
.stat{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;box-shadow:0 8px 24px rgba(16,24,40,.08)}
.stat b{display:block;font-size:24px;letter-spacing:-.02em}.stat span{color:var(--mute);font-size:12px;font-weight:600}
.tabs{position:sticky;top:0;z-index:2;display:flex;gap:4px;margin:16px 24px 0;padding:5px;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow-x:auto}
.tabs button{flex:1;white-space:nowrap;border:0;background:transparent;color:var(--mute);padding:10px 14px;border-radius:10px;font:700 13px inherit;cursor:pointer}
.tabs button[aria-selected=true]{background:var(--brand);color:#fff;box-shadow:0 6px 14px color-mix(in srgb,var(--brand) 35%,transparent)}
.panel{padding:16px 24px 28px;display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(330px,100%),1fr));align-items:start}
.panel[hidden]{display:none}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;min-width:0}
.card.wide{grid-column:1/-1}
.card h3{margin:0 0 12px;font-size:14px;display:flex;justify-content:space-between;gap:8px;align-items:center}
.card h3 small{color:var(--mute);font-weight:600}
dl{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;margin:0}
dt{color:var(--mute);font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
dd{margin:2px 0 0;font-weight:600;overflow-wrap:anywhere}
.table{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;color:var(--mute);font-size:11px;text-transform:uppercase;letter-spacing:.06em;padding:8px 10px;border-bottom:1px solid var(--line)}
td{padding:10px;border-bottom:1px solid var(--line);vertical-align:top}
tr.group td{background:var(--soft);font-weight:800;color:var(--brand)}
:host(.dark) tr.group td{color:var(--ink)}
.pill{display:inline-block;padding:2px 9px;border-radius:99px;font-size:11px;font-weight:800;background:var(--soft);border:1px solid var(--line);white-space:nowrap}
.pill.ok{background:#dcfae6;border-color:#abefc6;color:#067647}.pill.warn{background:#fef0c7;border-color:#fedf89;color:#93370d}
.bar{height:8px;border-radius:9px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;background:linear-gradient(90deg,var(--brand),#12b76a)}
.missing{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}
.files{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}
.file{border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--soft);display:flex;flex-direction:column;gap:8px;min-width:0}
.file .thumb{height:96px;border-radius:10px;background:var(--card);display:grid;place-items:center;overflow:hidden;font-size:30px}
.file .thumb img{width:100%;height:100%;object-fit:cover}
.file strong{font-size:13px}.file small{color:var(--mute);overflow-wrap:anywhere}
.file button{margin-top:auto;border:0;border-radius:9px;padding:8px;background:var(--brand);color:#fff;font:700 12px inherit;cursor:pointer}
.empty{color:var(--mute);padding:6px 0}
@media(max-width:560px){.hero{padding:18px 16px 54px}.stats,.tabs{margin-left:12px;margin-right:12px}.panel{padding:12px}.avatar{width:72px;height:72px;border-radius:20px}.who h2{font-size:20px}}`;
const fields=pairs=>{const list=pairs.filter(p=>has(p[1]));return list.length?'<dl>'+list.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>':'<div class="empty">Nothing recorded yet.</div>';};
const card=(heading,body,note,wide)=>'<section class="card'+(wide?' wide':'')+'"><h3>'+esc(heading)+(note?'<small>'+esc(note)+'</small>':'')+'</h3>'+body+'</section>';
const table=(head,rows)=>rows.length?'<div class="table"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':'<div class="empty">No records yet.</div>';
const tr=cells=>'<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>';
function fileTarget(path){
 let bucket='user-documents',p=String(path||'');
 const m=p.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?.*)?$/);
 if(m){bucket=decodeURIComponent(m[1]);p=decodeURIComponent(m[2]);}else if(p.startsWith('user-documents/'))p=p.slice(15);else if(p.startsWith('passports/')){bucket='passports';p=p.slice(10);}
 return {bucket,path:p,direct:/^https?:\/\//i.test(path||'')&&!m?path:null};
}
async function studentData(db,iid,u){
 const adm=u.admission_number,none=Promise.resolve({data:[]});
 const [marks,retakes,regs,attendance]=await Promise.all([
  adm?db.from('student_marks').select('subject_name,block,final_score,final_grade,grade,published,approval_status').eq('institution_id',iid).eq('admission_number',adm).order('block').limit(300):none,
  adm?db.from('student_retakes').select('subject_name,block,total_score,grade,attempt_number').eq('institution_id',iid).eq('admission_number',adm).limit(300):none,
  u.user_id?db.from('student_unit_registrations').select('unit_code,unit_name,status,reg_type,submitted_date').eq('student_id',u.user_id).order('submitted_date',{ascending:false}).limit(100):none,
  u.user_id?db.from('geo_attendance_logs').select('check_in_time,session_type,target_name,is_verified').eq('student_id',u.user_id).order('check_in_time',{ascending:false}).limit(30):none
 ]);
 return {marks,retakes,regs,attendance};
}
async function staffData(db,iid,u){
 const ids=new Set([u.staff_record_id,u.staff_id,u.user_id].filter(Boolean).map(String)),name=String(u.full_name||'').trim().toLowerCase();
 const [assignments,documents]=await Promise.all([
  db.from('lecturer_subject_assignments').select('lecturer_id,lecturer_name,program,block,subject_name,subject_code,academic_year').eq('institution_id',iid),
  u.user_id?db.rpc('institution_admin_list_staff_documents',{p_user_id:u.user_id}):Promise.resolve({data:[]})
 ]);
 const seen=new Set();
 const units=(assignments.data||[]).filter(a=>ids.has(String(a.lecturer_id))||(name&&String(a.lecturer_name||'').trim().toLowerCase()===name))
  .filter(a=>{const key=[a.subject_code,a.subject_name,a.program,a.block,a.academic_year].join('|');return seen.has(key)?false:seen.add(key);});
 return {units,unitsError:assignments.error,documents:Array.isArray(documents.data)?documents.data:[],documentsError:documents.error};
}
async function uploads(db,iid,u){
 if(!u.user_id)return [];
 const files=[];
 const saved=await db.from('user_documents').select('document_type,file_path,file_name,file_url,status').eq('user_id',u.user_id).eq('institution_id',iid);
 (saved.data||[]).forEach(x=>files.push({type:x.document_type||'Document',name:x.file_name||'Uploaded document',path:x.file_path||x.file_url,status:x.status||'Uploaded'}));
 const listed=await db.storage.from('user-documents').list('documents/'+u.user_id,{limit:100});
 (listed.data||[]).filter(x=>x?.name&&!x.name.startsWith('.')).forEach(x=>{const path='documents/'+u.user_id+'/'+x.name;if(!files.some(f=>f.path===path))files.push({type:x.name.split('.')[0],name:x.name,path,status:'Stored securely'});});
 if(u.passport_url&&u.passport_url!==u.profile_photo_url&&!files.some(f=>f.path===u.passport_url))files.push({type:'Passport / ID',name:'Passport or ID document',path:u.passport_url,status:'Uploaded'});
 return files;
}
function fileCard(file,onView){
 const el=document.createElement('article');el.className='file';
 const image=/\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name+' '+(file.path||''));
 el.innerHTML='<div class="thumb">'+(image?'🖼️':'📄')+'</div><strong>'+esc(title(file.type))+'</strong><small>'+esc(file.name)+(file.status?' · '+esc(file.status):'')+'</small><button type="button">View</button>';
 const button=el.querySelector('button');
 button.addEventListener('click',async()=>{button.disabled=true;try{await onView(el);}catch(err){alert('Unable to open the document: '+(err.message||'Please try again.'));}finally{button.disabled=false;}});
 return {el,image};
}
async function open(u,options={}){
 const api=window.CampusInstitutionAdmin||{},db=api.db,iid=api.institutionId,school=api.institution||{};
 const staff=isStaff(u),name=u.full_name||u.email||'Name unavailable';
 const initials=name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
 const code=u.admission_number||u.student_id||u.staff_id||u.staff_record_id||'';
 document.getElementById(ID)?.remove();
 const dialog=document.createElement('dialog');dialog.id=ID;dialog.setAttribute('aria-label','Profile of '+name);
 dialog.style.cssText='width:min(1040px,96vw)!important;height:min(920px,94vh)!important;max-width:96vw!important;max-height:94vh!important;padding:0!important;border:0!important;border-radius:22px!important;overflow:hidden!important;background:transparent!important;box-shadow:0 30px 90px rgba(5,15,35,.45)!important';
 const host=document.createElement('div');dialog.append(host);host.style.height='100%';
 const root=host.attachShadow({mode:'open'});
 if(document.getElementById('iaApp')?.dataset.theme==='dark')host.classList.add('dark');
 if(/^#[0-9a-f]{3,6}$/i.test(school.primary_color||''))host.style.setProperty('--brand',school.primary_color);
 const status=String(u.status||'').toLowerCase();
 const chips=[[title(u.role||u.role_id||'user'),''],[title(u.status||'pending'),['approved','active'].includes(status)?'ok':/pend|await|submit/.test(status)?'warn':'bad'],[u.login_enabled===false?'Login off':'Login on',u.login_enabled===false?'bad':''],[u.program||u.department,''],[staff?u.designation:intake(u),'']].filter(c=>has(c[0]));
 const required=staff?[['Phone','phone'],['Gender','gender'],['Date of birth','date_of_birth'],['National ID','national_id'],['Address','address'],['Department','department'],['Employment date','employment_date'],['Qualifications','qualifications'],['Photo','profile_photo_url']]
  :[['Phone','phone'],['Gender','gender'],['Date of birth','date_of_birth'],['National ID','national_id'],['Address','address'],['Guardian name','guardian_name'],['Guardian phone','guardian_phone'],['Admission number','admission_number'],['Photo','profile_photo_url']];
 const missing=required.filter(([,k])=>!has(u[k])&&!(k==='profile_photo_url'&&has(u.passport_url))).map(x=>x[0]);
 const complete=Math.round((required.length-missing.length)/required.length*100);
 const tabs=[['overview','Overview'],['work',staff?'Teaching':'Academics'],['files','Documents'],['account','Account']];
 const completeness=card('Profile completeness','<div class="bar"><i style="width:'+complete+'%"></i></div>'+(missing.length?'<div class="missing">'+missing.map(m=>'<span class="pill warn">'+esc(m)+' missing</span>').join('')+'</div>':'<div class="empty">All key details are recorded.</div>'),complete+'%',true);
 const overview=completeness
  +card('Personal',fields([['Full name',u.full_name],['Gender',title(u.gender)],['Date of birth',day(u.date_of_birth)],['National ID',u.national_id],['Address',u.address]]))
  +card('Contact',fields([['Email',u.email],['Phone',u.phone],['Alternative phone',u.alt_phone]]))
  +(staff?card('Employment',fields([['Staff ID',u.staff_id||u.staff_record_id],['Designation',u.designation],['Department',u.department],['Programme',u.program],['Employed since',day(u.employment_date)],['Qualifications',u.qualifications],['Specialisation',u.specialization],['About',u.professional_bio]]))
   :card('Guardian',fields([['Name',u.guardian_name],['Phone',u.guardian_phone],['Email',u.parent_email],['Address',u.parent_address]]))+card('Enrolment',fields([['Admission number',u.admission_number],['Programme',u.program],['Intake',intake(u)],['Current period',u.current_block||u.block||u.current_semester||u.semester],['Year of study',u.year_of_study||u.current_year],['Admitted',day(u.admission_date)]]),'',true));
 const account=card('Access',fields([['Account status',title(u.status)],['Login access',u.login_enabled===false?'Disabled':'Enabled'],['Username',u.username],['Two-factor',u.two_factor_enabled?'Enabled':'Not enabled'],['Login count',u.login_count]]))
  +card('Activity',fields([['Last login',when(u.last_login)],['Last activity',when(u.last_activity)],['Registered',when(u.created_at)],['Last updated',when(u.updated_at)]]))
  +card('Record IDs',fields([['User ID',u.user_id],['Profile ID',u.id]]),'',true);
 root.innerHTML='<style>'+CSS+'</style><div class="win"><div class="scroll"><header class="hero"><button class="close" type="button" aria-label="Close">×</button><div class="who"><div class="avatar">'+esc(initials)+'</div><div><h2>'+esc(name)+'</h2><div class="sub">'+esc([code,u.email].filter(Boolean).join(' · '))+'</div><div class="chips">'+chips.map(c=>'<span class="chip '+c[1]+'">'+esc(c[0])+'</span>').join('')+'</div></div></div><div class="actions">'
  +(options.onEdit?'<button type="button" class="primary" data-edit>Edit details</button>':'')+(u.email?'<a href="mailto:'+esc(u.email)+'">Email</a>':'')+(u.phone?'<a href="tel:'+esc(String(u.phone).replace(/[^+\d]/g,''))+'">Call</a>':'')+(code?'<button type="button" data-copy>Copy '+(staff?'staff ID':'admission no.')+'</button>':'')+'</div></header>'
  +'<div class="stats"></div><nav class="tabs" role="tablist">'+tabs.map((t,i)=>'<button type="button" role="tab" data-tab="'+t[0]+'" aria-selected="'+!i+'">'+t[1]+'</button>').join('')+'</nav>'
  +'<div class="panel" data-panel="overview">'+overview+'</div><div class="panel" data-panel="work" hidden><div class="empty">Loading…</div></div><div class="panel" data-panel="files" hidden><div class="empty">Loading…</div></div><div class="panel" data-panel="account" hidden>'+account+'</div></div></div>';
 document.body.append(dialog);
 const $=s=>root.querySelector(s),panel=k=>$('[data-panel="'+k+'"]');
 const stats=list=>{$('.stats').innerHTML=list.map(([v,k])=>'<div class="stat"><b>'+esc(v)+'</b><span>'+esc(k)+'</span></div>').join('');};
 stats([[complete+'%','Profile complete'],['…',staff?'Assigned units':'Released average'],['…',staff?'Staff documents':'Units registered'],[day(u.last_login)||'Never','Last login']]);
 root.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{root.querySelectorAll('[data-tab]').forEach(x=>x.setAttribute('aria-selected',String(x===b)));tabs.forEach(t=>{panel(t[0]).hidden=t[0]!==b.dataset.tab;});}));
 $('.close').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 $('[data-edit]')?.addEventListener('click',()=>{dialog.close();options.onEdit();});
 $('[data-copy]')?.addEventListener('click',async e=>{try{await navigator.clipboard.writeText(code);e.target.textContent='Copied';}catch(_){e.target.textContent=code;}});
 dialog.showModal();
 options.photo?.().then(url=>{if(!url||!dialog.isConnected)return;const img=document.createElement('img');img.alt='Profile photo';img.referrerPolicy='no-referrer';img.src=url;img.onclick=()=>window.CampusViewer?.open(url,name);img.onerror=()=>{$('.avatar').textContent=initials;};$('.avatar').replaceChildren(img);}).catch(()=>{});
 if(!db){panel('work').innerHTML=panel('files').innerHTML='<div class="empty">The page is still loading. Close and try again.</div>';return;}
 let staffDocs=[];
 try{
  if(staff){
   const d=await staffData(db,iid,u);staffDocs=d.documents;
   panel('work').innerHTML=card('Assigned units',d.unitsError?'<div class="empty">Not available with your permissions.</div>':table(['Code','Unit','Programme','Period','Year'],d.units.map(a=>tr([esc(a.subject_code),esc(a.subject_name),esc(a.program),esc(a.block),esc(a.academic_year)]))),String(d.units.length),true);
   stats([[complete+'%','Profile complete'],[d.units.length,'Assigned units'],[staffDocs.length,'Staff documents'],[day(u.last_login)||'Never','Last login']]);
  }else{
   const d=await studentData(db,iid,u),marks=d.marks.data||[],retakes=d.retakes.data||[];
   const retakeOf=m=>retakes.filter(r=>r.subject_name===m.subject_name&&r.block===m.block&&has(r.total_score)).sort((a,b)=>Number(b.attempt_number||0)-Number(a.attempt_number||0))[0];
   const released=m=>m.published&&m.approval_status==='approved';
   const scores=marks.filter(released).map(m=>{const r=retakeOf(m);return r?Number(r.total_score):has(m.final_score)?Number(m.final_score):null;}).filter(Number.isFinite);
   const average=scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length*10)/10+'%':'—';
   let block=null;const rows=[];
   marks.forEach(m=>{if(m.block!==block){block=m.block;rows.push('<tr class="group"><td colspan="4">'+esc(block||'No period')+'</td></tr>');}const r=retakeOf(m);rows.push(tr([esc(m.subject_name),(has(m.final_score)?esc(m.final_score)+'% · '+esc(m.final_grade||m.grade||''):'<span class="empty">No score</span>'),r?'<span class="pill ok">★ '+esc(r.total_score)+'% '+esc(r.grade||'')+'</span>':'',released(m)?'<span class="pill ok">Released</span>':'<span class="pill warn">Not released</span>']));});
   const regs=d.regs.data||[],attended=d.attendance.data||[];
   panel('work').innerHTML=card('Examination marks',d.marks.error?'<div class="empty">Not available with your permissions.</div>':table(['Unit','Score','Retake','Status'],rows),String(marks.length),true)
    +card('Registered units',table(['Code','Unit','Status'],regs.map(r=>tr([esc(r.unit_code),esc(r.unit_name),'<span class="pill">'+esc(title(r.status))+'</span>']))),String(regs.length),true)
    +card('Recent attendance',table(['When','Session','Verified'],attended.map(a=>tr([esc(when(a.check_in_time)),esc(a.target_name||title(a.session_type)),a.is_verified?'<span class="pill ok">Yes</span>':'<span class="pill warn">No</span>']))),String(attended.length),true);
   stats([[complete+'%','Profile complete'],[average,'Released average'],[regs.length,'Units registered'],[retakes.length,'Retakes']]);
  }
 }catch(err){panel('work').innerHTML='<div class="empty">Could not load: '+esc(err.message)+'</div>';}
 try{
  const files=await uploads(db,iid,u);
  panel('files').innerHTML=(staff?card('Staff documents','<div class="files" data-staff></div>',String(staffDocs.length),true):'')+card('Uploaded files','<div class="files" data-files></div>',String(files.length),true);
  const staffHost=$('[data-staff]'),fileHost=$('[data-files]');
  if(staffHost){
   if(!staffDocs.length)staffHost.outerHTML='<div class="empty">No staff documents have been uploaded.</div>';
   else staffDocs.forEach(doc=>staffHost.append(fileCard({type:doc.document_type||'Document',name:doc.file_name||'File',path:doc.storage_path,status:day(doc.uploaded_at)},async()=>{
    const audit=await db.rpc('staff_profile_log_document_access',{p_document_id:doc.id,p_action:'view'});if(audit.error)throw audit.error;
    const signed=await db.storage.from('staff-profile-vault').createSignedUrl(doc.storage_path,300);if(signed.error)throw signed.error;
    window.CampusViewer.open(signed.data.signedUrl,doc.file_name||'Staff document');
   }).el));
  }
  if(!files.length)fileHost.outerHTML='<div class="empty">No files have been uploaded.</div>';
  else files.forEach(file=>{
   const target=fileTarget(file.path);
   const link=async()=>{if(target.direct)return target.direct;const s=await db.storage.from(target.bucket).createSignedUrl(target.path,3600);if(s.error)throw s.error;return s.data.signedUrl;};
   const made=fileCard(file,async()=>window.CampusViewer.open(await link(),file.name));fileHost.append(made.el);
   if(made.image)link().then(url=>{const img=document.createElement('img');img.alt='';img.loading='lazy';img.src=url;made.el.querySelector('.thumb').replaceChildren(img);}).catch(()=>{});
  });
 }catch(err){panel('files').innerHTML='<div class="empty">Could not load documents: '+esc(err.message)+'</div>';}
}
window.CampusProfileWindow={open};
})();
