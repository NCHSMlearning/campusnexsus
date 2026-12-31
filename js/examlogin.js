(function(){
'use strict';
// Heads of department teach and mark as well, so they use the lecturer examination dashboard.
const HOD_ROLES=['hod','nursing_hod','tvet_hod','head_of_department'];
const LECTURER_ROLES=['lecturer','instructor','teacher',...HOD_ROLES];
const $=id=>document.getElementById(id);
const form=$('examLoginForm'),email=$('email'),password=$('password'),schoolCode=$('schoolCode'),button=$('submitBtn'),loadButton=$('loadSchoolBtn'),message=$('message'),schoolStatus=$('schoolStatus');
let selectedInstitution=null;
const credentialsPanel=$('loginCredentialsPanel');
const schoolCodeField=$('schoolCodeField');
let examTurnstileWidgetId=null;
let examTurnstileToken='';
// If Cloudflare cannot load or fails, offer the same server-checked sum as the main login page.
let examArithmetic=null;
let examFallbackTimer=null;
async function showExamArithmetic(replace){
 const panel=$('arithmeticFallback'),question=$('arithmeticQuestion'),answer=$('arithmeticAnswer'),note=$('arithmeticNote');
 if(!panel||examTurnstileToken)return;
 // Keep the question the visitor is already answering.
 if(!replace&&!panel.hidden&&(examArithmetic||question.dataset.loading))return;
 panel.hidden=false;
 note.textContent='Cloudflare is taking too long. Solve this question to continue, or wait for its tick.';
 examArithmetic=null;question.dataset.loading='1';question.textContent='Loading question…';answer.value='';
 try{
  const {data,error}=await clientReady().functions.invoke('login-arithmetic-challenge',{body:{action:'challenge'}});
  if(error||!data?.success||!data.challenge||!data.signature)throw new Error('unavailable');
  examArithmetic={challenge:data.challenge,signature:data.signature};
  question.textContent=data.a+' + '+data.b+' = ?';
 }catch(_){
  question.textContent='Security check unavailable';
  note.textContent='Please check your connection and refresh the page.';
 }
 delete question.dataset.loading;
}
function hideExamArithmetic(){
 const panel=$('arithmeticFallback');if(panel)panel.hidden=true;
 examArithmetic=null;clearTimeout(examFallbackTimer);
}
function watchExamTurnstile(){
 clearTimeout(examFallbackTimer);
 examFallbackTimer=setTimeout(()=>{if(!examTurnstileToken)showExamArithmetic()},2000);
}
document.addEventListener('cn:turnstile-unavailable',()=>showExamArithmetic());
window.onExamTurnstileLoad=function(){renderExamTurnstile();};
function renderExamTurnstile(){
 const host=$('examTurnstileWidget');
 if(!host||!window.turnstile||examTurnstileWidgetId!==null)return;
 examTurnstileWidgetId=window.turnstile.render(host,{
  sitekey:'0x4AAAAAAGspBRW7fb7D3u9X',
  theme:'light',
  size:'flexible',
  callback:token=>{examTurnstileToken=String(token||'');hideExamArithmetic()},
  'expired-callback':()=>{examTurnstileToken=''},
  'error-callback':()=>{examTurnstileToken='';showExamArithmetic()},
  'timeout-callback':()=>{examTurnstileToken='';showExamArithmetic()}
 });
}
async function verifyExamTurnstile(){
 const token=examTurnstileToken||document.querySelector('#examLoginForm [name="cf-turnstile-response"]')?.value?.trim()||'';
 if(token)return token;
 if(!examArithmetic)throw new Error('Please complete the security verification before signing in.');
 const answer=$('arithmeticAnswer').value.trim();
 if(!answer)throw new Error('Answer the security question before signing in.');
 const {data,error}=await clientReady().functions.invoke('login-arithmetic-challenge',{body:{action:'verify',...examArithmetic,answer}});
 if(error||data?.verified!==true)throw new Error('Incorrect or expired security answer. Please try the new question.');
 examArithmetic=null;
 return null;
}

credentialsPanel.hidden=true;
form.style.display='block';
const show=(text,type='error')=>{message.textContent=text;message.className='message '+type};
const nextPath=(role)=>{
 const params=new URLSearchParams(location.search),p=params.get('redirect'),examId=params.get('exam_id');
 // Student examination sign-in must land on the actual student exam workspace.
 // Preserve a valid same-origin launch destination and its exam_id across authentication.
 if(role==='student'&&p&&p.startsWith('/')&&!p.startsWith('//')&&!p.includes('\\\\')){
  try{
   const target=new URL(p,location.origin);
   if(target.origin===location.origin&&['/studentexam.html','/studentexam','/studentexam/','/exam.html','/exam','/exam/'].includes(target.pathname)){
    if(examId&&!target.searchParams.has('exam_id'))target.searchParams.set('exam_id',examId);
    return target.pathname+target.search;
   }
  }catch(_){}
 }
 if(role==='student'){
  const target=new URL('/studentexam',location.origin);
  if(examId)target.searchParams.set('exam_id',examId);
  return target.pathname+target.search;
 }
 // Heads of department start where exams are approved; their lecturer workspace is one click away.
 if(HOD_ROLES.includes(role))return p&&/^\/(platform\/)?lecturerexams/.test(p)?'/platform/lecturerexams.html':'/adminexams';
 if(LECTURER_ROLES.includes(role))return '/platform/lecturerexams.html';
 // Institution and platform administrators use the existing Admin Exams dashboard.
 return '/adminexams';
};
function clientReady(){const c=window.examSupabase;if(c&&typeof c.auth?.signInWithPassword==='function')return c;throw new Error(window.__EXAM_CONFIG_ERROR__||'The examination sign-in service is unavailable. Refresh and try again.')}
function initials(name){return String(name||'School').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'SC'}
function setInstitutionFavicon(institution,name){
 const logoUrl=String(institution?.logo_url||institution?.logo||institution?.logo_path||'').trim();
 const validLogo=/^https:\/\//i.test(logoUrl)?logoUrl:'';
 const iconUrl=validLogo||'/images/logo-icon.png?v=12';
 ['icon','shortcut icon','apple-touch-icon'].forEach(rel=>{
  let link=document.querySelector('link[rel="'+rel+'"]');
  if(!link){link=document.createElement('link');link.rel=rel;document.head.appendChild(link)}
  link.href=iconUrl;
  if(rel==='icon'||rel==='shortcut icon')link.type=validLogo?(iconUrl.toLowerCase().endsWith('.svg')?'image/svg+xml':'image/webp'):'image/png';
  else link.removeAttribute('type');
 });
 if(institution&&validLogo)document.documentElement.dataset.institutionLogin='true';
 else delete document.documentElement.dataset.institutionLogin;
 document.title=(name||'Campus Nexus')+' | Examination Login';
}
function paintInstitution(institution){
 selectedInstitution=institution;
 const name=String(institution.institution_name||institution.name||institution.school_name||'Your Institution');
 setInstitutionFavicon(institution,name);
 $('schoolName').textContent=name;
 $('schoolPortalLabel').textContent='Institutional Examination Portal';
 $('schoolCodeBadge').textContent='SCHOOL CODE: '+(institution.school_code||institution.short_code||schoolCode.value.trim().toUpperCase());
 const heroLogo=document.getElementById('examVisualInstitutionLogo');
 const heroName=document.getElementById('examVisualInstitutionName');
 const heroSubtitle=document.getElementById('examVisualInstitutionSubtitle');
 if(heroName)heroName.textContent=name;
 if(heroSubtitle)heroSubtitle.textContent='Secure Institutional Examination Portal';
 if(heroLogo){const safeHeroLogo=/^https:\/\//i.test(String(institution.logo_url||''))?String(institution.logo_url):'/images/campus-nexus-original-logo.webp';heroLogo.src=safeHeroLogo;heroLogo.alt=name+' logo';heroLogo.onerror=()=>{heroLogo.onerror=null;heroLogo.style.display='none';};}
 const greeting=document.getElementById('examGreeting');if(greeting)greeting.textContent=name.toUpperCase()+' · SECURE EXAM ACCESS';
 $('schoolCodeBadge').hidden=false;
 const logo=$('schoolLogo');
 logo.replaceChildren();
 const institutionLogo=String(institution.logo_url||institution.logo||institution.logo_path||'').trim();
 if(/^https:\/\//i.test(institutionLogo)){
  const img=document.createElement('img');img.src=institutionLogo;img.alt=name+' logo';
  img.onerror=()=>{logo.textContent=initials(name);setInstitutionFavicon({},name)};logo.appendChild(img);
 }else{logo.textContent=initials(name)}
 const source=institution.brand_colors&&typeof institution.brand_colors==='object'?institution.brand_colors:[];
 const named=!Array.isArray(source)?source:{};
 const values=Array.isArray(source)?source:[named.primary,named.secondary,named.accent1||named.accent||named.gold||named.tertiary,named.accent2,named.accent3,named.accent4];
 const defaults=['#082f49','#0f766e','#d4a017','#2563eb','#7c3aed','#db2777'];
 const colors=defaults.map((fallback,index)=>{let value=index===0?(institution.primary_color||values[index]):index===1?(institution.secondary_color||values[index]):values[index];if(typeof value!=='string')return fallback;if(/^#[0-9a-f]{3}$/i.test(value))value='#'+value.slice(1).split('').map(ch=>ch+ch).join('');return /^#[0-9a-f]{6}$/i.test(value)?value:fallback;});
 colors.forEach((color,index)=>document.documentElement.style.setProperty('--cn-institution-color-'+(index+1),color));
 document.documentElement.style.setProperty('--navy',colors[0]);document.documentElement.style.setProperty('--teal',colors[1]);document.documentElement.style.setProperty('--gold',colors[2]);
 document.documentElement.style.setProperty('--cn-brand-primary',colors[0]);document.documentElement.style.setProperty('--cn-brand-secondary',colors[1]);document.documentElement.style.setProperty('--cn-brand-accent',colors[2]);document.documentElement.style.setProperty('--cn-brand-accent-2',colors[3]);document.documentElement.style.setProperty('--cn-brand-accent-3',colors[4]);document.documentElement.style.setProperty('--cn-brand-accent-4',colors[5]);
 let theme=document.getElementById('cn-exam-login-institution-theme');if(!theme){theme=document.createElement('style');theme.id='cn-exam-login-institution-theme';document.head.appendChild(theme);}
 theme.textContent=
  ':root{--navy:'+colors[0]+';--teal:'+colors[1]+';--gold:'+colors[3]+';--cn-login-primary:'+colors[0]+';--cn-login-secondary:'+colors[1]+';--cn-login-accent:'+colors[2]+';--cn-login-accent-2:'+colors[3]+';--cn-login-accent-3:'+colors[4]+';--cn-login-accent-4:'+colors[5]+'}'+
  'body{background:linear-gradient(145deg,'+colors[0]+' 0%,#f5f8fb 54%,'+colors[4]+' 100%)!important}'+
  '.exam-login-visual{background:linear-gradient(145deg,'+colors[0]+' 0%,'+colors[1]+' 58%,'+colors[0]+' 100%)!important}'+
  '.exam-visual-mark{background:'+colors[3]+'!important;color:'+colors[0]+'!important}'+
  '.exam-visual-kicker,.exam-visual-copy h2 em{color:'+colors[3]+'!important}'+
  '.exam-visual-features span{border-color:'+colors[5]+'88!important}'+
  '.exam-visual-features i,.login-topline-dot,.login-step.active{background:'+colors[1]+'!important}'+
  '.exam-shield{border-color:'+colors[3]+'!important;color:'+colors[3]+'!important}'+
  '.brand-mark{background:#fff!important;border-color:'+colors[3]+'!important;color:'+colors[0]+'!important}'+
  '.brand h1{color:'+colors[0]+'!important}.brand p{color:#52677b!important}'+
  '.brand .school-code{background:'+colors[4]+'!important;color:'+colors[0]+'!important;border-color:'+colors[3]+'88!important}'+
  '.submit,#loadSchoolBtn,.school-lookup button{background:linear-gradient(135deg,'+colors[1]+','+colors[0]+')!important}'+
  '.card{border-top:4px solid '+colors[3]+'!important}'+
  '.login-eyebrow,.login-options a,.foot a{color:'+colors[1]+'!important}'+
  '.field input:focus{border-color:'+colors[3]+'!important;box-shadow:0 0 0 3px '+colors[3]+'33!important}'+
  '.verified-account-banner{background:'+colors[4]+'!important;border-color:'+colors[1]+'55!important;color:'+colors[0]+'!important}'+
  '.verified-account-icon{background:'+colors[1]+'!important;color:#fff!important}'+
  '.exam-visual-footer b{color:'+colors[3]+'!important}'+
  '.login-step.active span{color:'+colors[0]+'!important}'+
  '.login-wrap .submit{background:linear-gradient(105deg,'+colors[1]+','+colors[0]+')!important}';
 document.title=name+' Examination Login';
 schoolStatus.textContent='Verified: '+name+'. Your institution is ready. Sign in below.';
 schoolStatus.style.color='#14745f';
 schoolCodeField.classList.add('is-verified');
 schoolCode.readOnly=true;
 loadButton.disabled=true;loadButton.textContent='School loaded';
 credentialsPanel.hidden=false;
 renderExamTurnstile();
 $('examLoginTitle').textContent='Welcome back';
 $('examLoginIntro').textContent='Sign in with your registered Campus Nexus account. You will be directed to the correct examination dashboard for your role.';
 email.focus();
}
async function loadSchool(){
 const code=schoolCode.value.trim().toUpperCase();
 selectedInstitution=null;
 if(!/^[A-Z0-9_-]{3,30}$/.test(code)){schoolStatus.textContent='Enter a valid school code (letters and numbers).';schoolStatus.style.color='#a52b2b';return}
 loadButton.disabled=true;loadButton.textContent='Connecting…';schoolStatus.textContent='Securely connecting to Campus Nexus…';schoolStatus.style.color='#718096';
 try{
  const client=clientReady();
  let result;
  // A transient mobile-network interruption should not immediately fail the
  // institution lookup. This RPC is read-only, so one bounded retry is safe.
  for(let attempt=0;attempt<2;attempt++){
   try{
    result=await client.rpc('lookup_exam_institution_branding',{p_school_code:code});
    break;
   }catch(networkError){
    const message=String(networkError?.message||networkError||'');
    const isNetworkFailure=networkError instanceof TypeError || /failed to fetch|networkerror|load failed|fetch failed/i.test(message);
    if(!isNetworkFailure||attempt===1)throw networkError;
    schoolStatus.textContent='Connection interrupted. Retrying securely…';
    await new Promise(resolve=>setTimeout(resolve,850));
   }
  }
  if(result?.error)throw result.error;
  const rows=result?.data||[];
  if(!rows.length)throw new Error('No institution was found for that school code. Check the code and try again.');
  if(rows.length>1)throw new Error('This code matches more than one institution. Contact Campus Nexus support.');
  const institution=rows[0];
  if(String(institution.status||'').toLowerCase()==='suspended')throw new Error('This institution portal is currently suspended. Contact your institution administrator.');
  const {data:portalAccess,error:portalAccessError}=await client.rpc('check_institution_portal_login',{p_school_code:code,p_product:'exams'});
  if(portalAccessError)throw new Error('Examination login availability could not be verified. Please try again.');
  if(!portalAccess?.enabled)throw new Error(portalAccess?.message||'Examination login is currently disabled for this institution. Use the LMS Login if it is enabled, or contact your institution administrator.');
  paintInstitution(institution);
 }catch(error){
  const detail=String(error?.message||error||'');
  const networkFailure=error instanceof TypeError || /failed to fetch|networkerror|load failed|fetch failed/i.test(detail);
  schoolStatus.textContent=networkFailure
   ? 'Campus Nexus could not be reached. Check your internet connection, disable any data-saving/VPN blocker temporarily, then tap Continue to retry. Your school code is still saved.'
   : (detail||'Unable to load institution. Please try again.');
  schoolStatus.style.color='#a52b2b';
  if(!networkFailure)console.error('[Exam Login] Institution lookup failed:',error);
 }finally{
  loadButton.disabled=false;
  loadButton.textContent='Continue';
 }
}
$('togglePassword').addEventListener('click',()=>{const visible=password.type==='password';password.type=visible?'text':'password';$('togglePassword').textContent=visible?'Hide':'Show'});
window.cnLoadExamInstitution=function(){
 try{
  if(!schoolCode||!loadButton||!schoolStatus){alert('The institution verification form did not finish loading. Refresh the page.');return;}
  schoolStatus.textContent='Connecting to Campus Nexus…';
  schoolStatus.style.color='#718096';
  loadSchool();
 }catch(error){
  console.error('[Exam Login] Verify button error:',error);
  schoolStatus.textContent=error?.message||'Unable to start institution verification. Refresh and try again.';
  schoolStatus.style.color='#a52b2b';
 }
};
loadButton.addEventListener('click',function(event){event.preventDefault();window.cnLoadExamInstitution();},{capture:true});
const suppliedCode=new URLSearchParams(location.search).get('school_code');
if(suppliedCode){schoolCode.value=suppliedCode;loadSchool();}else{schoolCode.focus();}
schoolCode.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();loadSchool()}});
schoolCode.addEventListener('input',()=>{
 if(selectedInstitution){
  selectedInstitution=null;
  setInstitutionFavicon({},'Campus Nexus');
  schoolCode.readOnly=false;
  loadButton.disabled=false;loadButton.textContent='Continue';
  schoolCodeField.classList.remove('is-verified');
  credentialsPanel.hidden=true;
  $('examLoginTitle').textContent='Welcome to your examination portal';
  $('examLoginIntro').textContent='Enter your institution school code to securely load your school identity and continue to the correct examination sign-in.';
  schoolStatus.textContent='Load the school again after changing its code.';
  schoolStatus.style.color='#a52b2b';
 }
});
form.addEventListener('submit',async e=>{
 e.preventDefault();message.className='message';
 if(!selectedInstitution){show('Enter your school code and select Load school before signing in.');return}
 button.disabled=true;button.textContent='Verifying…';
 try{
  const captchaToken=await verifyExamTurnstile();
  button.textContent='Signing in…';
  const client=clientReady();
  // Supabase Auth expects CAPTCHA inside gotrue_meta_security on the password-grant
  // request. Passing {captchaToken} as a second SDK argument is ignored by supabase-js
  // and causes "no captcha_token found" when project CAPTCHA protection is enabled.
  const authBase=String(client.supabaseUrl||window.EXAM_SUPABASE_CONFIG?.url||'').replace(/\/+$/,'');
  const publicKey=String(window.EXAM_SUPABASE_CONFIG?.publishableKey||'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX');
  if(!authBase||!publicKey)throw new Error('The examination sign-in service is not configured. Refresh and try again.');
  const response=await fetch(authBase+'/auth/v1/token?grant_type=password',{
   method:'POST',
   headers:{'Content-Type':'application/json','apikey':publicKey},
   body:JSON.stringify({email:email.value.trim(),password:password.value,...(captchaToken?{gotrue_meta_security:{captcha_token:captchaToken}}:{})})
  });
  const authPayload=await response.json().catch(()=>({}));
  if(!response.ok||!authPayload.access_token||!authPayload.refresh_token||!authPayload.user?.id){
   throw new Error(authPayload.msg||authPayload.message||authPayload.error_description||authPayload.error||'Sign-in failed. Check your details and try again.');
  }
  const {data:sessionData,error:sessionError}=await client.auth.setSession({
   access_token:authPayload.access_token,
   refresh_token:authPayload.refresh_token
  });
  if(sessionError)throw sessionError;
  const user=authPayload.user;
  if(!user?.id)throw new Error('Sign-in could not be completed. Please try again.');
  localStorage.setItem('currentUserId',user.id);
  localStorage.setItem('studentEmail',email.value.trim());
  const [{data:profile,error:profileError},{data:memberships,error:membershipError},{data:isSuper,error:superError}]=await Promise.all([
   client.from('consolidated_user_profiles_table').select('role,status,login_enabled,institution_id,full_name,email').eq('user_id',user.id).maybeSingle(),
   client.from('institution_users').select('institution_id,role,status').eq('user_id',user.id).eq('role','institution_admin').eq('status','active'),
   client.rpc('is_current_user_superadmin')
  ]);
  if(profileError)throw profileError;
  // Membership lookup is an additional verification path; an RLS denial must not
  // block an institution_admin whose active profile is already linked to this school.
  if(!profile)throw new Error('No account profile is linked to this login. Contact your institution administrator.');
  const accountRole=String(profile.role||'').trim().toLowerCase();
  const accountStatus=String(profile.status||'').trim().toLowerCase();
  if(!['approved','active'].includes(accountStatus)||profile.login_enabled===false)throw new Error('Your account is awaiting approval or has been disabled.');
  const isInstitutionAdmin=(memberships||[]).some(m=>String(m.institution_id)===String(selectedInstitution.id)) || (accountRole==='institution_admin' && String(profile.institution_id)===String(selectedInstitution.id));
  const isPlatformAdmin=isSuper===true || ['superadmin','super_admin','platform_admin'].includes(accountRole);
  if(accountRole==='student'){
   if(String(profile.institution_id)!==String(selectedInstitution.id))throw new Error('This student account does not belong to '+selectedInstitution.name+'. Check the school code.');
   show('Sign-in successful. Opening your examinations…','info');
   location.replace(nextPath('student'));
   return;
  }
  // A head of department who also administers the institution keeps the admin dashboard.
  if(LECTURER_ROLES.includes(accountRole)&&!(HOD_ROLES.includes(accountRole)&&(isInstitutionAdmin||isPlatformAdmin))){
   if(String(profile.institution_id)!==String(selectedInstitution.id))throw new Error('This lecturer account does not belong to '+selectedInstitution.name+'. Check the school code.');
   const lecturerVerification={user_id:user.id,role:accountRole,institution_id:profile.institution_id,full_name:profile.full_name||user.user_metadata?.full_name||'',email:profile.email||user.email||'',institution_name:selectedInstitution.name||'',school_code:selectedInstitution.school_code||selectedInstitution.short_code||'',verified_at:Date.now()};
   sessionStorage.setItem('campusNexusExamLecturerAuth',JSON.stringify(lecturerVerification));
   localStorage.setItem('campusNexusExamLecturerAuth',JSON.stringify(lecturerVerification));
   if(HOD_ROLES.includes(accountRole)){
    const hodVerification={...lecturerVerification};
    sessionStorage.setItem('campusNexusExamAdminAuth',JSON.stringify(hodVerification));
    localStorage.setItem('campusNexusExamAdminAuth',JSON.stringify(hodVerification));
   }
   show(HOD_ROLES.includes(accountRole)?'Head of department verified. Opening your examination dashboard…':'Lecturer verified. Opening the lecturer examination dashboard…','info');
   location.replace(nextPath(accountRole));
   return;
  }
  if(isInstitutionAdmin||isPlatformAdmin){
   // Carry the role verification into this tab so the dashboard does not
   // repeat profile/membership reads that may be blocked by dashboard RLS.
   const matchedMembership=(memberships||[]).find(m=>String(m.institution_id)===String(selectedInstitution.id));
   const adminVerification={user_id:user.id,role:isPlatformAdmin?'superadmin':'institution_admin',institution_id:isInstitutionAdmin?(matchedMembership?.institution_id||profile.institution_id||selectedInstitution.id):(profile.institution_id||null),full_name:profile.full_name||user.user_metadata?.full_name||'',email:profile.email||user.email||'',institution_name:selectedInstitution.name||'',school_code:selectedInstitution.school_code||selectedInstitution.short_code||'',verified_at:Date.now()};
   // Keep the verified hand-off available if the browser opens /adminexams/ in a fresh tab.
   sessionStorage.setItem('campusNexusExamAdminAuth',JSON.stringify(adminVerification));
   localStorage.setItem('campusNexusExamAdminAuth',JSON.stringify(adminVerification));
   show('Administrator verified. Opening the examination dashboard…','info');
   location.replace('/adminexams');
   return;
  }
  throw new Error('This account is not authorised for the examination portal. Use your institution administrator or student login.');
 }catch(error){show(error?.message||'Unable to sign in. Check your details and try again.');try{if(window.turnstile&&examTurnstileWidgetId!==null)window.turnstile.reset(examTurnstileWidgetId)}catch(_){}examTurnstileToken='';if(!$('arithmeticFallback')?.hidden)showExamArithmetic(true);watchExamTurnstile();button.disabled=false;button.textContent='Sign in to examinations'}
});
// Start the security check as soon as the page opens.
renderExamTurnstile();
watchExamTurnstile();
})();
