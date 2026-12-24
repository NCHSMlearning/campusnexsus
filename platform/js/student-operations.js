(() => {
'use strict';
if (window.__CN_STUDENT_OPERATIONS_V1__) return;
window.__CN_STUDENT_OPERATIONS_V1__ = true;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = v => v ? new Date(v).toLocaleDateString('en-KE',{day:'numeric',month:'short',year:'numeric'}) : '—';
const status = v => String(v || 'pending').replace(/_/g,' ');
let db, institutionId, student, profile;
function styles(){
 if(document.getElementById('cn-student-operations-style')) return;
 const s=document.createElement('style');s.id='cn-student-operations-style';s.textContent=`
 #cnStudentOperations{margin:22px 0;padding:20px;border:1px solid #dbe5ef;border-radius:20px;background:#fff;box-shadow:0 12px 34px rgba(15,23,42,.06);color:#14243a}
 #cnStudentOperations .cnso-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:15px}
 #cnStudentOperations h2{font-size:19px;margin:0;color:#10243a}#cnStudentOperations .cnso-sub{font-size:13px;color:#64748b;margin-top:4px}
 #cnStudentOperations .cnso-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 #cnStudentOperations .cnso-card{border:1px solid #e2e8f0;border-radius:14px;padding:14px;min-width:0;background:linear-gradient(145deg,#fff,#f8fbff)}
 #cnStudentOperations .cnso-card h3{font-size:14px;margin:0 0 10px;color:#1e3a5f;display:flex;align-items:center;gap:8px}
 #cnStudentOperations .cnso-item{padding:10px 0;border-top:1px solid #edf1f5;font-size:13px;line-height:1.45}
 #cnStudentOperations .cnso-item:first-of-type{border-top:0;padding-top:0}
 #cnStudentOperations .cnso-item strong{display:block;color:#1e293b;font-size:13px}
 #cnStudentOperations .cnso-meta{color:#64748b;margin-top:3px}
 #cnStudentOperations .cnso-pill{display:inline-block;padding:3px 8px;border-radius:999px;background:#eaf2ff;color:#1d4ed8;font-size:11px;font-weight:700;text-transform:capitalize}
 #cnStudentOperations button{border:0;border-radius:9px;padding:9px 12px;background:#0f766e;color:#fff;font-weight:700;cursor:pointer}
 #cnStudentOperations button:disabled{opacity:.55;cursor:not-allowed}
 #cnStudentOperations .cnso-empty,#cnStudentOperations .cnso-error{padding:10px;border-radius:10px;background:#f8fafc;color:#64748b;font-size:12px}
 #cnStudentOperations .cnso-error{background:#fff1f2;color:#9f1239}
 #cnStudentOperations .cnso-career{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
 @media(max-width:650px){#cnStudentOperations{padding:14px;border-radius:15px}#cnStudentOperations .cnso-grid{grid-template-columns:1fr}#cnStudentOperations .cnso-career{display:block}#cnStudentOperations .cnso-career button{margin-top:8px;width:100%}}
 `;document.head.append(s);
}
function card(title,items,empty){
 return '<section class="cnso-card"><h3>'+title+'</h3>'+(items.length?items.join(''):'<div class="cnso-empty">'+empty+'</div>')+'</section>';
}
function item(title,meta,st){
 return '<div class="cnso-item"><strong>'+esc(title)+'</strong><div class="cnso-meta">'+esc(meta||'')+'</div>'+(st?'<span class="cnso-pill">'+esc(status(st))+'</span>':'')+'</div>';
}
async function query(table,select,extra){
 let q=db.from(table).select(select).eq('institution_id',institutionId);
 if(extra) q=extra(q);
 const r=await q.limit(100);if(r.error)throw r.error;return r.data||[];
}
async function load(){
 const [loans,hostels,rides,opps,apps]=await Promise.all([
  query('cn_library_loans','id,item_id,issued_at,due_at,returned_at,status,borrower_name',q=>q.eq('student_id',student.id).order('issued_at',{ascending:false})),
  query('cn_hostel_allocations','id,room_id,start_date,end_date,status,notes',q=>q.eq('student_id',student.id).order('created_at',{ascending:false})),
  query('cn_transport_assignments','id,route_id,effective_from,effective_to,status',q=>q.eq('student_id',student.id).order('created_at',{ascending:false})),
  query('cn_career_opportunities','id,title,opportunity_type,description,programme,location,application_deadline,slots,status',q=>q.eq('status','open').order('application_deadline',{ascending:true})),
  query('cn_career_applications','id,opportunity_id,applied_at,status,outcome_notes',q=>q.eq('student_id',student.id).order('applied_at',{ascending:false}))
 ]);
 const itemIds=[...new Set(loans.map(x=>x.item_id).filter(Boolean))],roomIds=[...new Set(hostels.map(x=>x.room_id).filter(Boolean))],routeIds=[...new Set(rides.map(x=>x.route_id).filter(Boolean))];
 const [items,rooms,routes]=await Promise.all([
  itemIds.length?query('cn_library_items','id,title,author,shelf_location',q=>q.in('id',itemIds)):[],
  roomIds.length?query('cn_hostel_rooms','id,hostel_name,block,room_number,room_type',q=>q.in('id',roomIds)):[],
  routeIds.length?query('cn_transport_routes','id,route_name,origin,destination,departure_time,return_time',q=>q.in('id',routeIds)):[]
 ]);
 const itemMap=new Map(items.map(x=>[x.id,x])),roomMap=new Map(rooms.map(x=>[x.id,x])),routeMap=new Map(routes.map(x=>[x.id,x])),appMap=new Map(apps.map(x=>[x.opportunity_id,x]));
 const loanHtml=loans.map(x=>{const b=itemMap.get(x.item_id);return item(b?.title||'Library item',[(b?.author||''),('Due '+date(x.due_at)),(b?.shelf_location?'Shelf '+b.shelf_location:'')].filter(Boolean).join(' · '),x.status+(x.due_at&&!x.returned_at&&new Date(x.due_at)<new Date()?' · overdue':''));});
 const hostelHtml=hostels.map(x=>{const b=roomMap.get(x.room_id);return item((b?.hostel_name||'Hostel')+' · Room '+(b?.room_number||'—'),[b?.block,b?.room_type,date(x.start_date)+' – '+date(x.end_date)].filter(Boolean).join(' · '),x.status);});
 const rideHtml=rides.map(x=>{const b=routeMap.get(x.route_id);return item(b?.route_name||'Transport route',[(b?.origin||'')+' → '+(b?.destination||''),b?.departure_time?'Departure '+b.departure_time.slice(0,5):'',date(x.effective_from)+' – '+date(x.effective_to)].filter(Boolean).join(' · '),x.status);});
 const careerHtml=opps.filter(x=>!appMap.has(x.id)).slice(0,8).map(x=>'<div class="cnso-item cnso-career"><div><strong>'+esc(x.title)+'</strong><div class="cnso-meta">'+esc([x.opportunity_type,x.location,x.programme,'Deadline '+date(x.application_deadline)].filter(Boolean).join(' · '))+'</div></div><button type="button" data-cnso-apply="'+esc(x.id)+'">Apply</button></div>');
 const appliedHtml=apps.map(x=>{const o=opps.find(y=>y.id===x.opportunity_id);return item(o?.title||'Career application','Applied '+date(x.applied_at),x.status);});
 const host=document.getElementById('cnStudentOperations');if(!host)return;
 host.innerHTML='<div class="cnso-head"><div><h2>My Campus Services</h2><div class="cnso-sub">Your personal library, accommodation, transport and career services.</div></div><button type="button" id="cnsoRefresh">Refresh</button></div><div class="cnso-grid">'+
 card('📚 Library loans',loanHtml,'You have no library loans.')+
 card('🏠 Hostel allocation',hostelHtml,'No hostel allocation is recorded.')+
 card('🚌 Transport',rideHtml,'No active transport assignment is recorded.')+
 card('💼 Career opportunities',careerHtml,'There are no open opportunities at the moment.')+
 card('📨 My career applications',appliedHtml,'You have not applied for an opportunity yet.')+'</div>';
 host.querySelector('#cnsoRefresh')?.addEventListener('click',()=>load().catch(showError));
 host.querySelectorAll('[data-cnso-apply]').forEach(btn=>btn.addEventListener('click',async()=>{
  btn.disabled=true;btn.textContent='Submitting…';
  try{
   const opportunityId=btn.dataset.cnsoApply;
   const result=await db.from('cn_career_applications').insert({institution_id:institutionId,opportunity_id:opportunityId,student_id:student.id,student_name:student.full_name||profile.full_name||'Student',admission_number:student.admission_number||profile.admission_number||null,status:'submitted'}).select('id');
   if(result.error)throw result.error;
   await load();
  }catch(e){btn.disabled=false;btn.textContent='Apply';alert('Application could not be submitted: '+e.message);}
 }));
}
function showError(e){const host=document.getElementById('cnStudentOperations');if(host)host.innerHTML='<div class="cnso-error">Campus services could not load: '+esc(e.message)+'<br>Refresh the page or contact your institution administrator if this continues.</div>';}
async function start(){
 if(window.__CN_STUDENT_OPS_STARTED__)return;
 const sdb=window.db?.supabase||window.supabase||window.supabaseClient;
 const userId=window.currentUserId||window.db?.currentUser?.id||window.app?.user?.user_id;
 profile=window.currentUserProfile||window.db?.currentUserProfile||window.app?.user||{};
 institutionId=profile.institution_id||window.db?.institutionId||window.currentInstitutionId;
 if(!sdb||!userId||!institutionId)return;
 db=sdb;
 const sr=await db.from('students').select('id,user_id,institution_id,full_name,admission_number,status').eq('user_id',userId).eq('institution_id',institutionId).limit(1).maybeSingle();
 if(sr.error)throw sr.error;if(!sr.data)return;
 student=sr.data;window.__CN_STUDENT_OPS_STARTED__=true;
 styles();
 const dashboard=document.getElementById('dashboard');
 if(!dashboard)return;
 let host=document.getElementById('cnStudentOperations');
 if(!host){host=document.createElement('section');host.id='cnStudentOperations';dashboard.append(host);}
 await load();
}
function boot(){let tries=0;const run=()=>{start().catch(showError);};document.addEventListener('appReady',run);window.addEventListener('appReady',run);const timer=setInterval(()=>{tries++;if(window.currentUserId&& (window.currentUserProfile||window.db?.currentUserProfile)){clearInterval(timer);run();}if(tries>40)clearInterval(timer);},250);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();