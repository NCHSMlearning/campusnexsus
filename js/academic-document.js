// The official document layout, PDF export and QR code, shared by the institution admin and student pages.
(function(){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tvetProgram=p=>!/^(KRCHN|DCHN|NURSING)$/i.test(String(p||'KRCHN').trim());
async function ensureLib(name,url,globalName){if(window[globalName])return true;if(window['__'+name])return window['__'+name];const pending=new Promise(resolve=>{const x=document.createElement('script');x.src=url;x.async=true;x.onload=()=>resolve(!!window[globalName]);x.onerror=()=>resolve(false);document.head.append(x);});window['__'+name]=pending;const ok=await pending;if(!ok)delete window['__'+name];return ok;}
async function qrUrl(d){
 const target=location.origin+'/platform/verify-credential?number='+encodeURIComponent(d.document_number);
 if(window.QRCode&&typeof window.QRCode.toDataURL==='function')return window.QRCode.toDataURL(target,{width:180,margin:1,errorCorrectionLevel:'M'});
 if(typeof window.QRCode!=='function'&&!await ensureLib('qrjs','https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js','QRCode'))throw new Error('QR code library could not be loaded.');
 if(typeof window.QRCode!=='function')throw new Error('QR code generator is unavailable.');
 const host=document.createElement('div');host.style.cssText='position:fixed;left:-10000px;top:0;width:180px;height:180px;background:#fff';document.body.appendChild(host);
 try{new window.QRCode(host,{text:target,width:180,height:180,colorDark:'#111827',colorLight:'#ffffff',correctLevel:window.QRCode.CorrectLevel?.M??0});const canvas=host.querySelector('canvas');if(canvas)return canvas.toDataURL('image/png');const img=host.querySelector('img');if(img){if(!img.complete)await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('QR image rendering failed.'));});if(img.naturalWidth)return img.src;}throw new Error('QR generator returned no image.');}finally{host.remove();}
}
// Number segments grow in size towards the end, like the serial on a banknote.
function serialHtml(d){
 const parts=String(d.document_number||'').split('/');
 if(parts.length<2)return esc(d.document_number||(d.unofficial?'NOT YET ISSUED':d.preview?'PREVIEW — NOT ISSUED':'—'));
 return parts.map((part,i)=>'<em class="n'+Math.max(0,3-(parts.length-1-i))+'">'+esc(part)+'</em>').join('/');
}
function docHtml(d,{institution:school,settings={},blackWhite=false,academicYear='',design={}}={}){
 const s=d.snapshot||{},units=s.units||[],isCert=d.document_type==='certificate',isProvisional=d.document_type==='provisional_transcript';
 const isExamStatement=d.document_type==='examination_statement';
 const isSemesterReport=d.document_type==='semester_report';
 const title=isCert?'CERTIFICATE OF GRADUATION':isExamStatement?'EXAMINATION RESULTS STATEMENT':isSemesterReport?'SEMESTER ACADEMIC REPORT':isProvisional?'PROVISIONAL ACADEMIC TRANSCRIPT':'ACADEMIC TRANSCRIPT';
 const institution=applyDesign(school||{},design||{}),
 signatures=signatureList(design),institutionName=institution.name||institution.institution_name||'Institution';
 const logo=institution.logo_url&&/^https?:\/\//i.test(institution.logo_url)?institution.logo_url:'';
 const motto=institution.motto||institution.tagline||'';
 const primary=/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(institution.primary_color||'')?institution.primary_color:'#1E559B';
 const credits=units.reduce((n,m)=>n+Number(m.credits||3),0);
 const passed=units.filter(m=>Number(m.points)>0).length,passRate=units.length?Math.round(passed/units.length*100):0;
 const grouped=new Map();units.forEach(m=>{const key=m.block||'General';if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(m);});
 const periods=[...new Set(units.map(m=>String(m.block||'').trim()).filter(Boolean))].sort((x,y)=>x.localeCompare(y,undefined,{numeric:true}));
 const period=periods[periods.length-1]||'—',year=s.results_year||academicYear||'—';
 const scale=Array.isArray(s.grading)&&s.grading.length?s.grading:window.CampusGrading.scale(tvetProgram(s.program));
 const classify=m=>String(scale.find(g=>g[0]===m.grade)?.[3]||(Number(m.points)>0?'Pass':'Fail')).toUpperCase();
 const rows=[...grouped.entries()].map(([block,items])=>'<tr class="section-row"><td colspan="7">'+esc(block)+'</td></tr>'+items.map((m,i)=>'<tr><td class="center">'+(i+1)+'</td><td class="code">'+esc(m.unit_code||'—')+'</td><td class="unit-name"><strong>'+esc(m.subject_name||m.unit_name||'—')+'</strong>'+(m.retake?' <b title="Repeat unit (retake)">★</b>':'')+'</td><td class="center">'+Number(m.credits||3)+'</td><td class="center grade">'+esc(m.grade||'—')+'</td><td class="center">'+(Number(m.points)||0).toFixed(1)+'</td><td class="center">'+(m.score===null||m.score===undefined||m.score===''?'PENDING':esc(classify(m)))+'</td></tr>').join('')).join('');
 if(isCert){
  const code=String(s.program_code||s.programCode||s.course_code||'').toUpperCase();
  const program=String(s.program||d.program||'').trim();
  const qualification=String(s.qualification||s.award_title||(/^(D|DIP)/.test(code)?'DIPLOMA':/^(C|CERT)/.test(code)?'CERTIFICATE':/^(A|ART)/.test(code)?'ARTISAN CERTIFICATE':'DIPLOMA')).toUpperCase();
  const level=String(s.level||s.nqf_level||s.qualification_level||'').trim();
  const issueDate=new Date(d.issued_at||settings.graduation_date||Date.now()).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  const seal=institution.seal_url||institution.official_seal_url||institution.stamp_url||'';
  const draftQr='<div class="nchsm-qr" id="docQr"></div>';
  return `<style>
  *{box-sizing:border-box}.nchsm-certificate{width:100%;max-width:820px;min-height:1120px;margin:0 auto;padding:48px 54px 38px;background:#fff;color:#17233f;position:relative;overflow:hidden;text-align:center;font-family:Georgia,'Times New Roman',serif;border:1px solid #e8dfc9}
  .nchsm-certificate:before{content:"";position:absolute;inset:13px;border:1px solid #d8c28a;pointer-events:none}
  .nchsm-cert-top{display:grid;grid-template-columns:115px 1fr 150px;align-items:start;gap:12px;position:relative;z-index:1;min-height:175px}
  .nchsm-qr-wrap{font:10px Arial,sans-serif;color:#29324a;text-transform:uppercase;letter-spacing:.5px}.nchsm-qr img{width:92px;height:92px;object-fit:contain}.nchsm-qr-wrap small{display:block;margin-top:8px}
  .nchsm-crest{width:180px;height:170px;object-fit:contain;margin:0 auto}.nchsm-cert-meta{text-align:center;font:10px/1.6 Georgia,serif;color:#263047}.nchsm-cert-meta strong{display:block;border-bottom:1px dotted #9c8b66;padding:4px 0 8px;margin-bottom:12px;overflow-wrap:anywhere}
  .nchsm-school-name{font:bold 31px/1.18 Georgia,serif;text-transform:uppercase;color:#101e45;margin:0 auto 18px;max-width:720px;position:relative;z-index:1}
  .nchsm-ornament{height:16px;max-width:470px;margin:0 auto 20px;border-top:2px solid #c5a65b;position:relative}.nchsm-ornament:after{content:"❖";position:absolute;top:-12px;left:calc(50% - 15px);width:30px;background:#fff;color:#b08b3f;font-size:19px}
  .nchsm-awarding{font:16px/1.55 Georgia,serif;color:#29324a;margin:0 auto 22px;max-width:560px}
  .nchsm-recipient{font:italic 44px/1.2 'Brush Script MT','Segoe Script',cursive;color:#6e2637;margin:10px auto 14px;padding:0 10px;overflow-wrap:anywhere}
  .nchsm-the{font:18px Georgia,serif;margin:10px auto;color:#263047}
  .nchsm-qualification{font:bold 44px/1.1 Georgia,serif;letter-spacing:2px;color:#6b1822;margin:12px auto 8px}
  .nchsm-in{font:18px Georgia,serif;margin:8px auto}
  .nchsm-programme{font:bold 25px/1.3 Georgia,serif;text-transform:uppercase;color:#101e45;margin:8px auto 4px;max-width:680px}
  .nchsm-level{font:bold 19px Georgia,serif;color:#762b35;margin:4px auto 14px}
  .nchsm-award-copy{font:15px/1.55 Georgia,serif;color:#30384a;max-width:650px;margin:8px auto}
  .nchsm-date{font:15px Georgia,serif;margin:22px auto 10px}
  .nchsm-cert-bottom{display:grid;grid-template-columns:1fr 160px 1fr;gap:16px;align-items:end;margin:12px 12px 0;position:relative;z-index:1}
  .nchsm-signature{font:11px Arial,sans-serif;text-transform:uppercase;color:#29324a}.nchsm-signature .line{height:34px;border-bottom:1px solid #1f2937;margin-bottom:10px}
  .nchsm-seal{width:150px;height:150px;object-fit:contain;justify-self:center}.nchsm-seal-placeholder{width:150px;height:150px;border:5px double #8b2635;border-radius:50%;display:grid;place-content:center;justify-self:center;color:#8b2635;font:bold 11px Georgia,serif;text-align:center;padding:14px;line-height:1.4}
  .nchsm-cert-watermark{position:absolute;left:0;right:0;top:48%;transform:rotate(-25deg);font:bold 58px Arial;color:rgba(145,110,48,.07);letter-spacing:7px;pointer-events:none}
  @media(max-width:650px){.nchsm-certificate{min-height:0;padding:30px 22px}.nchsm-cert-top{grid-template-columns:75px 1fr 100px;gap:5px;min-height:130px}.nchsm-crest{width:110px;height:115px}.nchsm-qr img{width:65px;height:65px}.nchsm-cert-meta{font-size:8px}.nchsm-school-name{font-size:22px}.nchsm-recipient{font-size:32px}.nchsm-qualification{font-size:34px}.nchsm-programme{font-size:19px}.nchsm-cert-bottom{grid-template-columns:1fr 90px 1fr;gap:8px;margin-left:0;margin-right:0}.nchsm-seal,.nchsm-seal-placeholder{width:85px;height:85px}.nchsm-signature{font-size:8px}}
  @media print{@page{size:A4 portrait;margin:0}html,body{margin:0!important;padding:0!important;background:#fff!important}.nchsm-certificate{width:210mm;min-height:297mm;max-width:none;margin:0;padding:13mm 14mm 10mm;border:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}.nchsm-certificate:before{inset:5mm}.no-print{display:none!important}}
  </style><main class="nchsm-certificate">${d.preview?'<div class="nchsm-cert-watermark">DRAFT PREVIEW</div>':''}
  <header class="nchsm-cert-top"><div class="nchsm-qr-wrap">${draftQr}<small>SCAN TO VERIFY</small></div><div>${logo?'<img class="nchsm-crest" src="'+esc(logo)+'" alt="Institution crest">':'<div class="nchsm-crest"></div>'}</div><div class="nchsm-cert-meta">CERTIFICATE NO.<strong>${esc(d.document_number||(d.unofficial?'NOT YET ISSUED':d.preview?'PREVIEW — NOT ISSUED':'—'))}</strong>DATE OF ISSUE<strong>${esc(issueDate)}</strong></div></header>
  <h1 class="nchsm-school-name">${esc(institutionName)}</h1><div class="nchsm-ornament"></div>
  <p class="nchsm-awarding">The Academic Board, in accordance with the authority<br>of the Council, hereby awards</p>
  <div class="nchsm-recipient">${esc(s.student_name||d.student_name||'Recipient Name')}</div>
  <div class="nchsm-the">— &nbsp; the &nbsp; —</div><div class="nchsm-qualification">${esc(qualification)}</div><div class="nchsm-in">in</div>
  <div class="nchsm-programme">${esc(program||'Programme Name')}</div>${level?'<div class="nchsm-level">('+esc(level.toUpperCase())+')</div>':''}
  <p class="nchsm-award-copy">with all the honours, rights and privileges thereto pertaining,<br>in witness whereof, the Seal of the College is affixed.</p>
  <div class="nchsm-date">Dated this <b>${esc(issueDate)}</b></div>
  <footer class="nchsm-cert-bottom"><div class="nchsm-signature"><div class="line"></div><b>Academic Registrar</b></div>${seal?'<img class="nchsm-seal" src="'+esc(seal)+'" alt="Official institution seal">':'<div class="nchsm-seal-placeholder">'+esc(institutionName)+'<br>OFFICIAL SEAL</div>'}<div class="nchsm-signature"><div class="line"></div><b>Director</b></div></footer>
  </main>`;
 }
 const grading=scale;
 return `<style>
 *{box-sizing:border-box}.cn-transcript{--brand:${primary};font:10px/1.35 Georgia,'Times New Roman',serif;color:#172033;background:#fff;max-width:980px;margin:0 auto;padding:22px;border:2px solid var(--brand);border-top:5px solid var(--brand);position:relative;overflow:hidden}
 .cn-head{display:grid;grid-template-columns:66px minmax(0,1fr) 145px;gap:12px;align-items:center;padding-bottom:12px;border-bottom:3px double var(--brand)}.cn-credential{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-width:0}.cn-logo{width:64px;height:64px;object-fit:contain}.cn-school{text-align:center}.cn-school h2{margin:0;color:var(--brand);font:bold 17px Georgia,serif}.cn-motto{font:italic 9px Arial;color:#64748b;margin-top:4px}.cn-title{font:bold 16px Georgia,serif;letter-spacing:1.4px;color:var(--brand);text-align:center;margin:12px 0 5px;padding:7px;border-bottom:2px solid var(--brand)}.cn-serial{text-align:center;font:8px Arial;color:#64748b;overflow-wrap:anywhere}.cn-serial b{display:block;color:#172033;font-size:10px;margin-top:3px}.cn-meta{display:flex;justify-content:space-between;margin:8px 0;color:#64748b;font:8px Arial}
 .cn-student{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px 14px;padding:12px;background:#f1f6fb;border:1px solid #cbdbea;border-left:5px solid #0f766e;margin:10px 0}.cn-field small{display:block;font:bold 8px Arial;text-transform:uppercase;color:#52677a}.cn-field b{display:block;font:bold 11px Arial;color:var(--brand);margin-top:3px;overflow-wrap:anywhere}
 .cn-section{font:bold 10px Arial;color:var(--brand);text-transform:uppercase;margin:12px 0 0;padding:6px 8px;border-left:4px solid #0f766e;border-bottom:1px solid #cbdbea}.cn-results{width:100%;border-collapse:collapse;table-layout:fixed;font:8px Arial}.cn-results th,.cn-results td{border:1px solid #cbd5e1;padding:6px 4px;overflow-wrap:anywhere}.cn-results th{background:#f7f9fc;color:var(--brand);text-transform:uppercase}.cn-results .section-row td{background:#eaf1f8;color:var(--brand);font-weight:bold;text-transform:uppercase}.center{text-align:center}.code,.grade{font-weight:900;color:#111}.cn-lower{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}.cn-panel{border:1px solid #cbdbea;border-radius:5px;padding:9px}.cn-panel h3{text-align:center;font:bold 10px Arial;margin:0 0 7px}.cn-scale{width:100%;border-collapse:collapse;font:8px Arial}.cn-scale th,.cn-scale td{border:1px solid #d1d5db;padding:4px;text-align:center}.cn-summary{display:grid;grid-template-columns:1fr 1fr;gap:6px}.cn-stat{background:#f5f8fb;border:1px solid #dbe5ef;border-top:3px solid var(--brand);padding:8px 4px;text-align:center}.cn-stat strong{display:block;font:bold 17px Arial;color:var(--brand)}.cn-stat small{font:bold 7px Arial;color:#52677a;text-transform:uppercase}.cn-completion{text-align:center;margin:42px 10px 48px;padding:22px 18px;border-top:3px double var(--brand);border-bottom:3px double var(--brand);font:bold 16px/1.8 Georgia;color:var(--brand)}.cn-completion .cert-intro{font:italic 14px Georgia;color:#475569}.cn-completion .cert-name{display:block;font:bold 27px/1.25 Georgia,serif;letter-spacing:1px;text-transform:uppercase;margin:16px 0 12px;padding:0 8px}.cn-completion .cert-award{font:bold 18px Georgia,serif;margin:10px 0}.cn-completion .cert-program{display:block;font:bold 16px Georgia,serif;margin:8px 0}.cn-completion .cert-copy{font:12px/1.7 Georgia,serif;color:#334155;max-width:680px;margin:10px auto}.cn-signatures{display:grid;grid-template-columns:1fr 1fr;gap:34px;margin:24px 10px 10px}.cn-sign{text-align:center;font:8px Arial}.cn-line{height:28px;border-bottom:1px solid #334155;margin-bottom:5px}.cn-sign b{display:block;text-transform:uppercase}.cn-qr-bottom{display:flex;justify-content:flex-end;align-items:flex-end;min-height:0;width:100%;margin:14px 0 4px;padding-right:2px}.cn-qr-bottom .cn-qr{width:88px;height:auto;min-height:0;margin:0;text-align:center}.cn-qr-bottom .cn-qr img{display:block;width:88px;height:88px;object-fit:contain;margin:0}.cn-credential .cn-serial{font:8px Arial;letter-spacing:1px}.cn-credential .cn-serial b{font-size:11px;letter-spacing:0}.cn-footer{text-align:center;border-top:1px solid var(--brand);padding-top:7px;margin-top:5px;font:8px Arial;color:#64748b}.cn-watermark{position:absolute;top:45%;left:10%;right:10%;text-align:center;transform:rotate(-24deg);font:bold 48px Arial;letter-spacing:5px;color:rgba(180,35,24,.08);pointer-events:none}
 .cn-head{grid-template-columns:150px minmax(0,1fr) 150px;padding-bottom:14px}.cn-logo{width:100px;height:100px;justify-self:center}.cn-school h2{font-size:23px;line-height:1.25;text-transform:uppercase}.cn-address{font:15px/1.35 Georgia,serif;color:#111827;margin-top:5px}.cn-motto:empty{display:none}.cn-serial{font-size:11px}.cn-serial b{font-size:14px}.cn-title{font-size:22px;letter-spacing:2px;margin:12px 0 8px;padding:10px}.cn-meta{font-size:11px}.cn-student{padding:14px 16px;gap:10px 16px;border-left-width:7px}.cn-field small{font-size:9.5px}.cn-field b{font-size:14px}.cn-section{font-size:13px;border-left-width:7px}.cn-results{font-size:11px}.cn-results th{font-size:10px}.cn-results .section-row td{font-size:11px}.cn-results td.unit-name{text-transform:uppercase}.cn-repeat{margin:6px 0 0;font:10px Arial;color:#172033}.cn-panel h3{font-size:12.5px}.cn-scale{font-size:10px}.cn-stat strong{font-size:22px}.cn-stat small{font-size:9px}.cn-signatures{margin-top:44px;gap:48px}.cn-sign{font-size:10px}.cn-sign span{display:block;margin-top:3px}.cn-footer{font-size:9px}
.cn-transcript{border:4px double var(--brand)}.cn-mono{--brand:#000}.cn-mono,.cn-mono *{color:#000!important;border-color:#222!important}.cn-mono .cn-logo{filter:grayscale(1) contrast(1.2)}.cn-mono .cn-student,.cn-mono .cn-results th,.cn-mono .cn-results .section-row td,.cn-mono .cn-stat{background:#f1f1f1!important}.cn-mono .cn-watermark{color:rgba(0,0,0,.09)!important}
.cn-head{grid-template-columns:120px minmax(0,1fr) 182px}.cn-serial small{display:block;font:8px Arial;letter-spacing:1.4px;color:#64748b;margin-bottom:3px}.cn-serial b{margin:0;white-space:nowrap;font:400 10px Arial,Helvetica,sans-serif;color:#3b1f28;line-height:1}.cn-serial em{font-style:normal}.cn-serial .n0{font-size:9px}.cn-serial .n1{font-size:11px}.cn-serial .n2{font-size:13.5px}.cn-serial .n3{font-size:18px}.cn-logo-mark{position:absolute;left:50%;top:52%;width:58%;max-width:430px;transform:translate(-50%,-50%);opacity:.07;pointer-events:none;z-index:2}.cn-mono .cn-logo-mark{filter:grayscale(1)}
.cn-student{grid-template-columns:repeat(4,minmax(0,1fr))}.cn-qr-bottom{flex-direction:column;align-items:flex-end}.cn-scan{display:block;width:88px;text-align:center;font:bold 8px Arial;letter-spacing:.8px;text-transform:uppercase;color:#64748b}.cn-contacts{margin-top:3px}
.cn-sign .cn-signer{font:italic 11px Georgia,serif;margin:0 0 2px}
 @media(max-width:650px){.cn-transcript{padding:12px}.cn-head{grid-template-columns:52px minmax(0,1fr) 108px;gap:6px}.cn-logo{width:50px;height:50px}.cn-school h2{font-size:13px}.cn-address{font-size:10px}.cn-title{font-size:15px}.cn-serial .n0{font-size:7px}.cn-serial .n1{font-size:8px}.cn-serial .n2{font-size:9.5px}.cn-serial .n3{font-size:12px}.cn-student{grid-template-columns:1fr 1fr}.cn-student{gap:8px}.cn-lower{grid-template-columns:1fr}.cn-results th,.cn-results td{padding:4px 2px;font-size:7px}}
 @media print{@page{size:A4 portrait;margin:7mm}html,body{margin:0!important;padding:0!important;background:#fff!important}.cn-transcript{width:100%;max-width:none;margin:0;padding:10px;border:4px double var(--brand);break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}.no-print{display:none!important}.cn-results tr{break-inside:avoid}.cn-results td.unit-name{font-weight:700;text-transform:uppercase;letter-spacing:.025em}.cn-results td.unit-name strong{font-weight:800}}
 </style><main class="cn-transcript${blackWhite?' cn-mono':''}">${isProvisional?'<div class="cn-watermark">PROVISIONAL</div>':d.unofficial?'<div class="cn-watermark">UNOFFICIAL COPY</div>':d.preview?'<div class="cn-watermark">DRAFT PREVIEW</div>':''}${logo&&design?.watermark!==false?'<img class="cn-logo-mark" src="'+esc(logo)+'" alt="Watermark">':''}
 <header class="cn-head">${logo?'<img class="cn-logo" src="'+esc(logo)+'" alt="Institution logo">':'<div class="cn-logo"></div>'}<div class="cn-school"><h2>${esc(institutionName)}</h2>${[institution.postal_address,String(institution.physical_address||'').replace(/\s*,\s*/g,' – ')].map(v=>String(v||'').trim()).filter(Boolean).map(v=>'<div class="cn-address">'+esc(v)+'</div>').join('')}<div class="cn-motto">${esc(motto)}</div></div><div class="cn-credential"><div class="cn-serial"><small>${isCert?'CERTIFICATE NO.':isExamStatement?'STATEMENT NO.':isSemesterReport?'REPORT NO.':'TRANSCRIPT NO.'}</small><b>${serialHtml(d)}</b></div></div></header>
 <div class="cn-title">${title}</div><div class="cn-meta"><span>Generated: ${new Date(d.issued_at||Date.now()).toLocaleDateString('en-KE')}</span><span>Status: ${esc(String(d.unofficial?'not issued':d.status||'issued').toUpperCase())}</span></div>
 <section class="cn-student"><div class="cn-field"><small>Student name</small><b>${esc(s.student_name||d.student_name)}</b></div><div class="cn-field"><small>Admission number</small><b>${esc(s.admission_number||d.admission_number)}</b></div><div class="cn-field"><small>Programme</small><b>${esc(s.program||d.program)}</b></div><div class="cn-field"><small>Intake year</small><b>${esc(s.intake_year||d.intake_year||'—')}</b></div><div class="cn-field"><small>Academic year</small><b>${esc(year)}</b></div><div class="cn-field"><small>${/^sem/i.test(period)?'Current semester':'Current period'}</small><b>${esc(period)}</b></div><div class="cn-field"><small>Units reported</small><b>${units.length}</b></div><div class="cn-field"><small>Credits reported</small><b>${credits}</b></div></section>
 ${isCert?'<div class="cn-completion"><span class="cert-intro">This is to certify that</span><strong class="cert-name">'+esc(s.student_name||d.student_name)+'</strong><span class="cert-copy">having fulfilled the prescribed requirements and successfully completed the approved course of study, is hereby awarded</span><div class="cert-award">THE</div><span class="cert-program">'+esc(s.program||d.program)+'</span><span class="cert-copy">in recognition of the successful completion of the programme requirements.</span></div>':'<div class="cn-section">'+esc(periods.length===1?'End of '+periods[0]+' results':'Academic results')+'</div><table class="cn-results"><colgroup><col style="width:4%"><col style="width:13%"><col style="width:31%"><col style="width:10%"><col style="width:12%"><col style="width:10%"><col style="width:12%"></colgroup><thead><tr><th>#</th><th>Unit code</th><th>Unit name</th><th>Cr.</th><th>Grade</th><th>Points</th><th>Status</th></tr></thead><tbody>'+(rows||'<tr><td colspan="7" class="center">No approved and published results.</td></tr>')+'</tbody></table>'+(units.some(m=>m.retake)?'<p class="cn-repeat">★ Repeat unit (retake)</p>':'')+'<div class="cn-lower"><section class="cn-panel"><h3>Grading scale</h3><table class="cn-scale"><thead><tr><th>Grade</th><th>Mark range</th><th>Points</th><th>Classification</th></tr></thead><tbody>'+grading.map(g=>'<tr>'+g.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></section><section class="cn-panel"><h3>Academic summary</h3><div class="cn-summary"><div class="cn-stat"><strong>'+Number(s.gpa||0).toFixed(2)+'</strong><small>GPA</small></div><div class="cn-stat"><strong>'+esc(s.grade||'—')+'</strong><small>Overall grade</small></div><div class="cn-stat"><strong>'+units.length+'</strong><small>Units reported</small></div><div class="cn-stat"><strong>'+passRate+'%</strong><small>Pass rate</small></div></div></section></div>'}
 <div class="cn-signatures" style="grid-template-columns:repeat(${signatures.length},minmax(0,1fr));gap:${signatures.length>2?18:48}px">${signatures.map(x=>'<div class="cn-sign"><div class="cn-line"></div>'+(x.name?'<span class="cn-signer">'+esc(x.name)+'</span>':'')+'<b>'+esc(x.title)+'</b><span>Date: ______________</span></div>').join('')}</div><div class="cn-qr-bottom"><div class="cn-qr" id="docQr"></div>${d.document_number?'<small class="cn-scan">Scan to verify</small>':''}</div><footer class="cn-footer">${esc(institutionName)} · Official academic record · Verify using the QR code and document number.${[institution.contact_phone?'Tel: '+institution.contact_phone:'',institution.contact_email?'Email: '+institution.contact_email:''].filter(Boolean).length?'<div class="cn-contacts">'+esc([institution.contact_phone?'Tel: '+institution.contact_phone:'',institution.contact_email?'Email: '+institution.contact_email:''].filter(Boolean).join(' · '))+'</div>':''}${design?.footer?'<div class="cn-contacts">'+esc(design.footer)+'</div>':''}</footer></main>`;
}
async function inlineImageForPdf(img){
 const box=img.getBoundingClientRect(),abort=new AbortController(),timer=setTimeout(()=>abort.abort(),10000);
 try{
  const response=await fetch(img.src,{signal:abort.signal});if(!response.ok)throw new Error('HTTP '+response.status);
  const url=URL.createObjectURL(await response.blob());
  try{
   const source=new Image();source.src=url;await source.decode();
   const k=4,canvas=document.createElement('canvas');canvas.width=Math.round(box.width*k);canvas.height=Math.round(box.height*k);
   const fit=Math.min(canvas.width/source.naturalWidth,canvas.height/source.naturalHeight),w=source.naturalWidth*fit,h=source.naturalHeight*fit;
   canvas.getContext('2d').drawImage(source,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
   img.src=canvas.toDataURL('image/png');await img.decode();return true;
  }finally{URL.revokeObjectURL(url);}
 }catch(err){console.error('[Institution documents] PDF image failed:',img.alt,err);return false;}
 finally{clearTimeout(timer);}
}
function pdfFileName(d){
 const label={certificate:'Certificate',provisional_transcript:'Provisional-Transcript',semester_report:'Semester-Report',examination_statement:'Examination-Statement'}[d?.document_type]||'Transcript';
 const clean=v=>String(v||'').trim().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'');
 return [label,clean(d?.student_name),clean(d?.document_number)||'DRAFT'].filter(Boolean).join('_')+'.pdf';
}
async function downloadPdf(button,d,getHtml,onSaved){
 if(button.disabled)return;
 const label=button.textContent;button.disabled=true;button.textContent='Preparing PDF…';
 const frame=document.createElement('iframe');
 try{
  const libs=await Promise.all([ensureLib('html2canvas','https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js','html2canvas'),ensureLib('jspdf','https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','jspdf')]);
  if(!libs.every(Boolean))throw new Error('The PDF library could not be loaded. Check your internet connection and try again.');
  const isCert=d.document_type==='certificate',margin=isCert?0:7,widthMm=210-margin*2,heightMm=297-margin*2,widthPx=Math.round(widthMm*96/25.4);
  frame.setAttribute('aria-hidden','true');frame.style.cssText='position:fixed;left:-10000px;top:0;border:0;background:#fff;width:'+widthPx+'px;height:1123px';
  document.body.append(frame);
  // Apply the print rules on screen so the file matches Print / Save PDF.
  const doc=frame.contentDocument,markup=(await getHtml()).replace(/@media print/g,'@media all');
  doc.open();doc.write('<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head><body>'+markup+'</body></html>');doc.close();
  const images=[...doc.images],ready=await Promise.all(images.map(inlineImageForPdf)),missing=images.filter((_,i)=>!ready[i]).map(i=>i.alt||'image');
  if(missing.length&&!confirm('These items did not load and will be missing from the PDF: '+missing.join(', ')+'. Download anyway?'))return;
  await Promise.race([doc.fonts.ready,new Promise(resolve=>setTimeout(resolve,3000))]);
  const main=doc.querySelector('main'),top=main.getBoundingClientRect().top,height=main.getBoundingClientRect().height;
  // Pages may only end after a result row or a whole section, never through one.
  const ends=[...main.querySelectorAll('.cn-results tbody tr:not(.section-row)'),...main.children].filter(e=>doc.defaultView.getComputedStyle(e).position!=='absolute').map(e=>e.getBoundingClientRect().bottom-top).sort((a,b)=>a-b);
  const scale=3,canvas=await window.html2canvas(main,{scale,backgroundColor:'#ffffff',logging:false,windowWidth:widthPx});
  if(main.classList.contains('cn-mono')){const g=canvas.getContext('2d'),img=g.getImageData(0,0,canvas.width,canvas.height),px=img.data;for(let i=0;i<px.length;i+=4)px[i]=px[i+1]=px[i+2]=.299*px[i]+.587*px[i+1]+.114*px[i+2];g.putImageData(img,0,0);}
  const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4',compress:true}),pagePx=heightMm*widthPx/widthMm;
  pdf.setProperties({title:pdfFileName(d).replace(/\.pdf$/,'')});
  if(isCert){
   const fit=Math.min(1,pagePx/height);
   pdf.addImage(canvas.toDataURL('image/jpeg',.95),'JPEG',(210-widthMm*fit)/2,0,widthMm*fit,height*fit*widthMm/widthPx);
  }else for(let start=0,first=true;start<height-1;first=false){
   const limit=start+pagePx,end=height<=limit+1?height:(ends.filter(y=>y>start+1&&y<=limit).pop()||limit);
   const slice=document.createElement('canvas');slice.width=canvas.width;slice.height=Math.max(1,Math.round((end-start)*scale));
   const g=slice.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,slice.width,slice.height);g.drawImage(canvas,0,-Math.round(start*scale));
   if(!first)pdf.addPage();
   pdf.addImage(slice.toDataURL('image/jpeg',.95),'JPEG',margin,margin,widthMm,(end-start)*widthMm/widthPx);
   start=end;
  }
  pdf.save(pdfFileName(d));
  if(typeof onSaved==='function')onSaved();
 }catch(err){
  console.error('[Institution documents] PDF download failed:',err);
  alert('Could not create the PDF: '+err.message);
 }finally{frame.remove();button.disabled=false;button.textContent=label;}
}
// Anything the school leaves blank falls back to its institution record.
function applyDesign(school,design){
 const text=v=>String(v||'').trim(),out={...school};
 if(text(design.color))out.primary_color=text(design.color);
 if(text(design.motto))out.motto=text(design.motto);
 if(text(design.phone))out.contact_phone=text(design.phone);
 if(text(design.email))out.contact_email=text(design.email);
 if(text(design.address)){const lines=text(design.address).split(/\n+/);out.postal_address=lines[0];out.physical_address=lines.slice(1).join(' – ');}
 return out;
}
const DEFAULT_SIGNATURES=[{title:'Registrar / Academic Registrar',name:''},{title:'Principal / Director',name:''}];
function signatureList(design){
 const list=(Array.isArray(design?.signatures)?design.signatures:[]).filter(x=>String(x?.title||'').trim()).slice(0,4);
 return list.length?list:DEFAULT_SIGNATURES;
}
async function loadDesign(db,institutionId){
 const {data,error}=await db.from('institution_document_designs').select('design').eq('institution_id',institutionId).maybeSingle();
 if(error)throw error;
 return data?.design||{};
}
window.CampusDocument={html:docHtml,loadDesign,signatureList,ensureLib,qrUrl,downloadPdf,pdfFileName,imageReady:img=>img.decode().catch(()=>{})};
})();
