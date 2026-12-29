// Students see the document the institution issued: same layout, number and QR code.
// Until one is issued they get a clearly marked unofficial copy without a number or QR code.
(function(){
'use strict';
const client=()=>window.db?.supabase||window.supabaseClient;
function unofficial(type,marks,user){
 const units=(marks||[]).map(m=>({unit_code:m.unit_code||'',subject_name:m.subject_name||'',block:m.block||'',score:m.final_score??null,grade:m.grade||'',points:Number(m.points)||0,credits:Number(m.credits)||3,retake:Boolean(m.hasRetake)}));
 const credits=units.reduce((n,u)=>n+u.credits,0),gpa=credits?units.reduce((n,u)=>n+u.points*u.credits,0)/credits:0;
 const scored=units.filter(u=>u.score!==null&&Number.isFinite(Number(u.score)));
 const average=scored.length?scored.reduce((n,u)=>n+Number(u.score),0)/scored.length:null;
 const tvet=!/^(KRCHN|DCHN|NURSING)$/i.test(String(user.program||'KRCHN').trim());
 const snapshot={student_name:user.full_name,admission_number:user.admission_number||user.student_id,program:user.program,intake_year:user.intake_year,units,gpa,grade:average===null?'—':window.CampusGrading.letter(average,tvet),grading:window.CampusGrading.scale(tvet)};
 return {document_type:type,document_number:'',status:'preview',unofficial:true,issued_at:new Date().toISOString(),student_name:snapshot.student_name,admission_number:snapshot.admission_number,program:snapshot.program,intake_year:snapshot.intake_year,snapshot};
}
async function find(type,user){
 const db=client();
 const {data:auth}=await db.auth.getUser();
 const [docs,school]=await Promise.all([
  db.from('institution_academic_documents').select('*').eq('institution_id',user.institution_id).eq('student_user_id',auth?.user?.id).eq('status','issued').in('document_type',['transcript','provisional_transcript']).order('issued_at',{ascending:false}),
  db.from('institutions').select('name,logo_url,primary_color,postal_address,physical_address,contact_phone,contact_email').eq('id',user.institution_id).maybeSingle()
 ]);
 if(docs.error)throw docs.error;
 if(school.error)throw school.error;
 if(!school.data)throw new Error('Your institution details could not be read.');
 const list=docs.data||[];
 const design=await window.CampusDocument.loadDesign(db,user.institution_id);
 return {issued:list.find(d=>d.document_type===type)||list[0]||null,school:school.data,design};
}
async function open(type,marks,mode){
 const user=window.currentUserProfile||window.db?.currentUserProfile||{};
 try{
  await window.CampusGrading.load();
  const {issued,school,design}=await find(type,user);
  const d=issued||unofficial(type,marks,user);
  if(!issued&&!d.snapshot.units.length)return alert('No published results yet.');
  document.getElementById('cnStudentDocument')?.remove();
  const dialog=document.createElement('dialog');dialog.id='cnStudentDocument';
  dialog.style.cssText='width:min(860px,96vw);max-height:94vh;padding:0;border:0;border-radius:12px;background:#e8edf5;overflow:hidden';
  const bar=document.createElement('div');bar.style.cssText='display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap;padding:10px;background:#122c49;color:#fff';
  const note=document.createElement('strong');note.style.cssText='margin-right:auto;color:#fff;font-size:14px';note.textContent=issued?d.document_number:'Unofficial copy: not yet issued by the registrar';
  const button=text=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.style.cssText='padding:8px 14px;border-radius:8px;border:1px solid #fff;background:#fff;color:#122c49;font-weight:700;cursor:pointer';return b;};
  const download=button('Download PDF'),print=button('Print'),style=button(''),close=button('Close');
  bar.append(note,style,download,print,close);
  const body=document.createElement('div');body.style.cssText='overflow:auto;max-height:calc(94vh - 60px);padding:10px';
  dialog.append(bar,body);document.body.append(dialog);
  const root=body.attachShadow({mode:'open'});
  let bw=!!design.blackWhite;try{const v=localStorage.getItem('cnDocumentStyle');if(v)bw=v==='bw';}catch(_){}
  let qr='';
  if(d.document_number){try{qr=await window.CampusDocument.qrUrl(d);}catch(err){console.error('[Documents] QR failed:',err);}}
  const render=()=>{
   const academicYear=(marks||[]).map(m=>String(m.academic_year||'').trim()).filter(Boolean).sort().pop()||'';
   root.innerHTML=window.CampusDocument.html(d,{institution:school,blackWhite:bw,academicYear,design});
   const host=root.querySelector('#docQr');
   if(host&&qr){const img=document.createElement('img');img.src=qr;img.alt='Scan to verify credential';img.style.cssText='display:block;width:88px;height:88px;margin:8px auto';host.append(img);}
   style.textContent=bw?'Use colour':'Use black & white';
  };
  render();
  style.onclick=()=>{bw=!bw;try{localStorage.setItem('cnDocumentStyle',bw?'bw':'colour');}catch(_){}render();};
  download.onclick=()=>window.CampusDocument.downloadPdf(download,d,()=>root.innerHTML);
  print.onclick=async()=>{
   const w=window.open('','_blank');if(!w)return alert('Allow pop-ups to print.');
   w.document.write('<html><head><title>Academic document</title><style>@page{size:A4;margin:7mm}body{margin:0}</style></head><body>'+root.innerHTML+'</body></html>');w.document.close();
   await Promise.all([...w.document.images].map(window.CampusDocument.imageReady));
   if(!w.closed){w.focus();w.print();}
  };
  close.onclick=()=>dialog.close();
  dialog.showModal();
  if(mode==='print')print.click();
 }catch(err){
  console.error('[Documents] Could not open the transcript:',err);
  alert('Could not open your transcript: '+(err.message||'please try again.'));
 }
}
window.CampusStudentDocuments={open};
})();
