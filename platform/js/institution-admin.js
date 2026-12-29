(() => {
"use strict";
const URL="https://irahplkvocaakjxuisto.supabase.co";
const KEY="sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX";
const $=id=>document.getElementById(id), state={db:null,user:null,profile:null,institution:null,institutionId:null,modules:new Set(),rows:{},isHod:false,department:null};
const MODULES={marks_entry:"Marks entry",marks_approval:"Marks approval",mark_entry_control:"Mark entry control",published_marks:"Published marks",student_management:"Student management",lecturer_portal:"Staff & lecturers",academic_management:"Academic management",admin_exams:"Examinations",examinations:"Examinations",attendance:"Attendance",learning_management:"Learning management",analytics_reports:"Analytics & reports",administrator_portal:"Institution settings",proctoring:"Exam proctoring",transcripts_certificates:"Transcripts & certificates",admissions:"Admissions",timetable:"Timetabling & sessions",clinical_placements:"Clinical placements",research_management:"Research management",quality_assurance:"Quality assurance",student_welfare:"Student welfare & discipline",library:"Library management",hostel_management:"Accommodation & hostels",transport_management:"Transport management",career_services:"Career services & alumni",events:"Events & calendar",human_resources:"Human resources",timetable:"Timetabling",clinical_placements:"Clinical placements",research_management:"Research management",student_welfare:"Student welfare & discipline",finance:"Finance & payments",inventory:"Inventory & procurement",asset_management:"Asset management",document_management:"Records & document management",communication:"Communication & notifications",helpdesk:"Helpdesk & support",};
function message(text,error=false){const el=$("iaNotice");if(!el)return;el.hidden=!text;el.textContent=text||"";el.style.background=error?"#fff0ef":"#eaf8f2";el.style.color=error?"#a12b2b":"#16634a";}
// A notice belongs to the section it was raised on; clear it when moving on.
document.addEventListener("click",e=>{if(e.target.closest?.("#iaNav [data-view]"))message("");},true);
function setText(id,value){const el=$(id);if(el)el.textContent=value==null?"":String(value);return el;}
function bootStage(text){setText("iaBootMessage",text);}
function withTimeout(promise,label,ms=12000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+" timed out. Check your internet connection and sign in again.")),ms);})]).finally(()=>clearTimeout(timer));}
function loadSupabaseSdk(){
 if(window.supabase?.createClient)return Promise.resolve();
 const urls=["https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2","https://unpkg.com/@supabase/supabase-js@2"];
 return new Promise((resolve,reject)=>{
  let index=0,active=null,finished=false;
  const attempt=()=>{
   if(window.supabase?.createClient){finished=true;resolve();return;}
   if(index>=urls.length){finished=true;reject(new Error("Secure database service could not be loaded from either approved CDN. Check your connection and retry."));return;}
   const script=document.createElement("script");active=script;script.src=urls[index++];script.async=true;
   const timer=setTimeout(()=>{if(finished)return;script.remove();attempt();},6500);
   script.onload=()=>{clearTimeout(timer);if(window.supabase?.createClient){finished=true;resolve();}else attempt();};
   script.onerror=()=>{clearTimeout(timer);script.remove();attempt();};
   document.head.append(script);
  };
  attempt();
 });
}
function fail(text){const boot=$("iaBoot");if(!boot)return;setText("iaBootMessage",text);const spinner=boot.querySelector(".ia-spinner");if(spinner)spinner.hidden=true;const card=boot.querySelector(".ia-boot-card");if(card){const old=card.querySelector(".ia-error");if(old)old.remove();const p=document.createElement("p");p.className="ia-error";p.setAttribute("role","alert");p.textContent=text;card.append(p);}}
function initials(v){return String(v||"IA").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"IA";}
function cell(tr,value,bold=false){const td=document.createElement("td");if(bold){const b=document.createElement("strong");b.textContent=value??"—";td.append(b);}else td.textContent=value??"—";tr.append(td);}
function empty(id,cols,text){const body=$(id);if(body)body.innerHTML='<tr><td class="ia-empty" colspan="'+cols+'">'+text+'</td></tr>';}
function rows(id,data,cols,mapper,emptyText="No records found."){const body=$(id);if(!body)return;body.replaceChildren();if(!data?.length){empty(id,cols,emptyText);return;}data.forEach(item=>{const tr=document.createElement("tr");mapper(tr,item);body.append(tr);});}
function statusLabel(v){return String(v||"pending").replace(/_/g," ").replace(/\b\w/g,x=>x.toUpperCase());}
// New admission applicants belong to Admissions only, until they are approved and
// issued a number. Every other list and count leaves them out with these two helpers.
const APPLICANT_STATUSES=["pending","pending_application","submitted","awaiting_approval","rejected"];
window.cnNotApplicant="role.neq.student,student_type.is.null,student_type.not.ilike.new,status.is.null,status.not.in.("+APPLICANT_STATUSES.join(",")+")";
// The "students" table has no student_type, so it is filtered by applicant account instead.
window.cnWithoutApplicants=async(db,institutionId,query)=>{
 const r=await db.from("consolidated_user_profiles_table").select("user_id").eq("institution_id",institutionId).eq("role","student").ilike("student_type","new").in("status",APPLICANT_STATUSES).limit(1000);
 if(r.error)throw r.error;
 const ids=(r.data||[]).map(x=>x.user_id).filter(Boolean);
 // Wrapped so that awaiting this helper does not run the query early.
 return {query:ids.length?query.or("user_id.is.null,user_id.not.in.("+ids.join(",")+")"):query};
};
async function count(table,filters={}){const students=table==="students",source=students?"consolidated_user_profiles_table":table;let q=state.db.from(source).select(students?"user_id":"id",{count:"exact",head:true}).eq("institution_id",state.institutionId);if(students)q=q.eq("role","student");Object.entries(filters).forEach(([k,v])=>{q=v===null?q.is(k,null):q.eq(k,v);});if(source==="consolidated_user_profiles_table")q=q.or(window.cnNotApplicant);const r=await q;if(r.error)throw r.error;return r.count||0;}
async function loadRows(table,select,limit=100,order="created_at"){let q=state.db.from(table).select(select).eq("institution_id",state.institutionId);if(order)q=q.order(order,{ascending:false}).limit(limit);else q=q.limit(limit);const r=await q;if(r.error)throw r.error;return r.data||[];}
async function verifyAccess(){
 bootStage("Checking your sign-in session…");
 const auth=await withTimeout(state.db.auth.getUser(),"Session verification");
 if(auth.error||!auth.data?.user)throw new Error("Your session has expired. Please sign in again.");
 state.user=auth.data.user;
 bootStage("Loading your administrator profile…");
 // Use the authenticated self-profile RPC (SECURITY DEFINER) so profile lookup is not blocked by table RLS.
 const p=await withTimeout(state.db.rpc("get_my_login_profile"),"Administrator profile lookup");
 if(p.error)throw new Error("Your administrator profile could not be loaded: "+p.error.message);
 const ownProfile=Array.isArray(p.data)?p.data[0]:p.data;
 if(!ownProfile||ownProfile.user_id!==state.user.id)throw new Error("Your signed-in account has no matching Campus Nexus administrator profile. Check that you are using the correct registered email account.");
 state.profile=ownProfile;
 const role=String(state.profile.role||"").toLowerCase();
 const hodRoles=["hod","head_of_department","nursing_hod","tvet_hod"];state.isHod=hodRoles.includes(role);if(!state.isHod&&!["institution_admin","admin"].includes(role))throw new Error("This workspace is available to Institutional Administrators and assigned HOD accounts.");
 if(!["active","approved"].includes(String(state.profile.status||"").toLowerCase())||state.profile.login_enabled===false)throw new Error("Your administrator account is not active. Contact the Platform Superadmin.");
 bootStage("Checking your institution assignment…");
 const m=await withTimeout(state.db.from("institution_users").select("institution_id,role,status").eq("user_id",state.user.id).eq("status","active"),"Institution membership lookup");
 if(m.error)throw m.error;
 const memberships=(m.data||[]).filter(x=>(state.isHod?hodRoles.includes(String(x.role||"").toLowerCase()):x.role==="institution_admin")&&(!state.profile.institution_id||x.institution_id===state.profile.institution_id));
 if(memberships.length!==1)throw new Error("This account must have exactly one active institution assignment.");
 state.institutionId=memberships[0].institution_id;
 state.department=String(state.profile.department||"").trim()||null;
 if(state.isHod&&!state.department)throw new Error("Your HOD account has no department assignment. Ask the Institutional Administrator to assign your department before submitting timetables.");
 if(state.profile.institution_id&&state.profile.institution_id!==state.institutionId)throw new Error("Your profile and institution membership do not match. Contact platform support.");
 bootStage("Loading your institution code…");
 const i=await withTimeout(state.db.from("institutions").select("id,name,school_code,short_code,institution_type,logo_url,primary_color,secondary_color,brand_colors,status,admin_email,contact_email,contact_phone,website_url,postal_address,physical_address").eq("id",state.institutionId).single(),"Institution details lookup");
 if(i.error)throw i.error;state.institution=i.data;
 // Apply tenant identity to the boot card as soon as institution details arrive.
 // Do not wait for module-entitlement lookup to finish before showing the institution logo.
 const bootTitle=$("iaBootTitle"),bootLogo=$("iaBootLogo");
 if(bootTitle)bootTitle.textContent=i.data.name||"Your Institution";
 if(bootLogo){
  const bootLogoUrl=i.data.logo_url&&/^https:\/\//i.test(i.data.logo_url)?i.data.logo_url:"";
  if(bootLogoUrl){
   const image=document.createElement("img");
   image.src=bootLogoUrl;image.alt=(i.data.name||"Institution")+" logo";
   image.loading="eager";image.decoding="async";image.referrerPolicy="no-referrer";
   image.style.cssText="display:block;width:100%;height:100%;object-fit:contain;border-radius:inherit";
   image.onerror=()=>{bootLogo.textContent=initials(i.data.name);};
   bootLogo.replaceChildren(image);
  }else bootLogo.textContent=initials(i.data.name);
 }
 const bootCode=i.data.school_code||i.data.short_code||"";
 if(bootCode){const codeEl=$("iaBootInstitutionCode");if(codeEl){codeEl.textContent="Institution code: "+bootCode;codeEl.hidden=false;}}
 const institutionCode=i.data.school_code||i.data.short_code||"";
 if(institutionCode){const codeEl=$("iaBootInstitutionCode");if(codeEl){codeEl.textContent="Institution code: "+institutionCode;codeEl.hidden=false;}}
 bootStage("Loading your enabled academic modules…");
 const ent=await withTimeout(state.db.rpc("current_user_module_entitlements"),"Module permissions lookup");
 if(!ent.error&&Array.isArray(ent.data))state.modules=new Set(ent.data.map(x=>String(x).toLowerCase()));
 else {const mods=await withTimeout(state.db.from("institution_modules").select("module_key").eq("institution_id",state.institutionId).eq("enabled",true),"Institution modules lookup");if(mods.error)throw mods.error;state.modules=new Set((mods.data||[]).map(x=>String(x.module_key).toLowerCase()));}
}
function applyIdentity(){
 const i=state.institution||{},p=state.profile||{},meta=state.user?.user_metadata||{},name=i.name||"Your Institution",code=i.school_code||i.short_code||"";
 const adminName=String(p.full_name||p.name||meta.full_name||meta.name||meta.display_name||state.user?.email||"Administrator").split("@")[0].replace(/[._-]+/g," ").trim();
 const adminRole=String(p.role||"institution_admin").replace(/_/g," ").replace(/\\b\\w/g,x=>x.toUpperCase());
 document.title=name+" | Institution Admin";
 setText("iaTenantName",name);setText("iaSchoolCode",code?"School code "+code:"Institution workspace");
 setText("iaTopInstitution",name);setText("iaTopCode",code?"School code "+code:"");
 setText("iaTopInstitutionName",name);setText("iaDropdownInstitutionName",name);
 setText("iaDropdownAdminName",adminName);
 setText("iaTopInstitutionRole",adminRole);
 setText("iaMyProfileName",adminName);setText("iaMyProfileEmail",p.email||state.user?.email||"—");
 setText("iaMyProfileRole",String(p.role||"institution_admin").replace(/_/g," ").replace(/\b\w/g,x=>x.toUpperCase()));
 setText("iaMyProfileStatus",statusLabel(p.status));setText("iaMyProfileInstitution",name);
 setText("iaMyProfileAvatar",initials(adminName));
 setText("iaWelcomeName",(p.full_name||"Administrator").split(/\s+/)[0]);
 const updateWelcomeDaypart=()=>{
  const hour=Number(new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",hourCycle:"h23"}).format(new Date()));
  const greeting=hour>=5&&hour<12?"Good morning":hour>=12&&hour<17?"Good afternoon":hour>=17&&hour<21?"Good evening":"Good night";
  setText("iaWelcomeDaypart",greeting);
 };
 updateWelcomeDaypart();
 if(!window.__iaWelcomeGreetingBound){
  window.addEventListener("focus",updateWelcomeDaypart);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)updateWelcomeDaypart();});
  window.__iaWelcomeGreetingBound=true;
 }
 // The old iaAvatar selector was removed when the account menu was redesigned.
 // Keep this optional so a missing legacy avatar can never stop the entire portal boot.
 setText("iaAvatar",initials(p.full_name||p.email));
 setText("iaToday",new Intl.DateTimeFormat("en-KE",{weekday:"short",day:"numeric",month:"short",year:"numeric"}).format(new Date()));
 setText("iaProfileName",name);setText("iaProfileType",i.institution_type||"Institution");setText("iaProfileEmail",i.contact_email||i.admin_email||"");
 setText("iaProfileCode",code||"—");setText("iaProfileStatus",statusLabel(i.status));setText("iaProfileModules",state.modules.size+" enabled");
 setText("iaSettingsName",name);setText("iaSettingsType",i.institution_type||"Institution");
 setText("setCode",code||"—");setText("setAdminEmail",i.admin_email||"—");setText("setContactEmail",i.contact_email||"—");setText("setPhone",i.contact_phone||"—");setText("setWebsite",i.website_url||"—");setText("setStatus",statusLabel(i.status));
 const logo=i.logo_url&&/^https:\/\//i.test(i.logo_url)?i.logo_url:"";
 const validColor=(value,fallback)=>typeof value==="string"&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)?value:fallback;
 const palette=Array.isArray(i.brand_colors)?i.brand_colors:[];
 const primary=validColor(i.primary_color||palette[0],"#0c1445");
 const secondary=validColor(i.secondary_color||palette[1],"#0f766e");
 const gold=validColor(palette[2]||i.accent_color,"#fdb913");
 const accentColors=[primary,secondary,gold,validColor(palette[3],"#2563eb"),validColor(palette[4],"#7c3aed"),validColor(palette[5],"#db2777")];
 setText("iaBrandPreviewName",name);
 setText("iaPrimaryColour",primary);setText("iaSecondaryColour",secondary);
 const previewColours=[primary,secondary,gold,accentColors[3],accentColors[4],accentColors[5]];
 previewColours.forEach((color,index)=>{
  const n=index+1,swatch=$("ia"+(n<=2?(n===1?"Primary":"Secondary"):"Accent")+"Swatch"+(n<=2?"":n));
  const label=$("ia"+(n<=2?(n===1?"Primary":"Secondary"):"Accent")+"Colour"+(n<=2?"":n));
  if(swatch)swatch.style.backgroundColor=color;
  if(label)label.textContent=color.toUpperCase();
 });
 setText("iaLogoUrl",logo||"No institution logo configured");

 const root=document.documentElement;
 root.dataset.institutionId=String(i.id||"");
 root.dataset.institutionName=name;
 root.dataset.institutionCode=code;
 root.style.setProperty("--navy",primary);
 root.style.setProperty("--teal",secondary);
 root.style.setProperty("--gold",gold);
 root.style.setProperty("--ia-super-navy",primary);
 root.style.setProperty("--ia-super-indigo",secondary);
 root.style.setProperty("--ia-super-gold",gold);
 accentColors.forEach((color,index)=>root.style.setProperty("--cn-institution-color-"+(index+1),color));
 root.style.setProperty("--cn-institution-primary",primary);
 root.style.setProperty("--cn-institution-secondary",secondary);
 root.style.setProperty("--cn-institution-gold",gold);
 // Mirror the verified tenant palette onto the application root so local
 // component defaults cannot shadow inherited document-level brand tokens.
 const app=$("iaApp");
 const menuColours={navy:"#092b45",primary,secondary,accent1:gold,accent2:accentColors[3],accent3:accentColors[4],accent4:accentColors[5]};
 const menuPreferenceKey="cn:institution-menu-colour:"+String(i.id||"");
 const applyMenuColour=(choice)=>{
  const key=Object.prototype.hasOwnProperty.call(menuColours,choice)?choice:"navy";
  const colour=menuColours[key];
  if(app){
   app.style.setProperty("--cn-sidebar-menu-colour",colour);
   const menu=$("iaSidebar");
   /* The menu keeps the light Campus Nexus portal look. */
  }
  const picker=$("iaSidebarColourChoice");if(picker&&picker.value!==key)picker.value=key;
 };
 let savedMenuColour="navy";try{savedMenuColour=localStorage.getItem(menuPreferenceKey)||"navy";}catch(_){}
 applyMenuColour(savedMenuColour);
 const menuPicker=$("iaSidebarColourChoice");
 if(menuPicker&&!menuPicker.dataset.bound){
  menuPicker.dataset.bound="true";
  menuPicker.value=Object.prototype.hasOwnProperty.call(menuColours,savedMenuColour)?savedMenuColour:"navy";
  menuPicker.addEventListener("change",()=>{const choice=menuPicker.value;applyMenuColour(choice);try{localStorage.setItem(menuPreferenceKey,choice);}catch(error){console.warn("[Institution Admin] Menu colour preference could not be saved.",error);}});
 }
 if(app){
  ["--cn-institution-primary","--cn-institution-secondary","--cn-institution-gold"].forEach((key,index)=>app.style.setProperty(key,[primary,secondary,gold][index]));
  accentColors.forEach((color,index)=>app.style.setProperty("--cn-institution-color-"+(index+1),color));
  ["--ia-brand-primary","--ia-brand-secondary","--ia-brand-accent-1","--ia-brand-accent-2","--ia-brand-accent-3","--ia-brand-accent-4"].forEach((key,index)=>app.style.setProperty(key,[primary,secondary,gold,accentColors[3],accentColors[4],accentColors[5]][index]));
  // Core brand surfaces are applied inline to resist late-loaded module CSS.
  const sidebar=$("iaSidebar"),welcome=app.querySelector(".ia-welcome");
  if(sidebar){
   /* Sidebar colours come from portal-theme.css. */
  }
  if(welcome){welcome.style.setProperty("background","linear-gradient(112deg,"+primary+" 0%,"+secondary+" 100%)","important");welcome.style.setProperty("border-color",gold,"important");}
  app.querySelectorAll(".ia-stat-icon").forEach((el,index)=>{
   const color=accentColors[index%6];
   el.style.setProperty("background","color-mix(in srgb,"+color+" 24%,#fff)","important");
   el.style.setProperty("color",color,"important");
   el.style.setProperty("border","1px solid color-mix(in srgb,"+color+" 38%,#fff)","important");
   el.style.setProperty("box-shadow","0 5px 14px color-mix(in srgb,"+color+" 16%,transparent)","important");
  });
  app.querySelectorAll(".ia-stat-card").forEach((el,index)=>{
   const color=accentColors[index%6];
   el.style.setProperty("border-color","color-mix(in srgb,"+color+" 34%,#e2eaf0)","important");
   el.style.setProperty("border-top","3px solid "+color,"important");
  });
  app.querySelectorAll(".ia-panel,.ia-content-card,.ia-table-panel,.ia-chart-card,.ia-section-card").forEach(el=>{
   el.style.setProperty("border-color","color-mix(in srgb,"+primary+" 20%,#e2eaf0)","important");
  });
 }
 window.CURRENT_INSTITUTION=i;
 window.CURRENT_INSTITUTION_ID=String(i.id||"");
 window.CURRENT_INSTITUTION_CODE=code;
 let brandStyle=$("iaInstitutionBrandTheme");
 if(!brandStyle){brandStyle=document.createElement("style");brandStyle.id="iaInstitutionBrandTheme";document.head.append(brandStyle);}
 brandStyle.textContent=[
  ".ia-sidebar{background:linear-gradient(145deg,"+primary+" 0%,"+secondary+" 100%)!important}",
  ".ia-nav-item.active{background:linear-gradient(100deg,"+gold+"22,"+secondary+"22)!important;border-color:"+gold+"55!important;box-shadow:inset 3px 0 "+gold+"!important}",
  ".ia-nav-item i,.ia-support i{color:"+gold+"!important}",
  ".ia-sidebar .ia-nav-item.active span{color:#fff!important}",
  ".ia-sidebar .ia-institution-logo{background:#fff!important;border-color:"+gold+"!important}",
  ".ia-sidebar .ia-institution-brand-copy b{color:#fff!important}",
  ".ia-sidebar .ia-institution-brand-copy small{color:#dce8f5!important}",
  ".ia-logo,.ia-brand-mark,.ia-profile-logo,.ia-avatar{background:"+primary+"!important;color:#fff!important}",
  ".ia-brand-mark img,.ia-logo img,.ia-profile-logo img,.ia-avatar img,.ia-account-logo img{display:block;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;border-radius:inherit}",
  ".ia-primary-btn{background:"+secondary+"!important}",
  ".ia-welcome{background:linear-gradient(120deg,"+primary+" 0%,"+secondary+" 100%)!important}",
  ".ia-eyebrow{color:"+secondary+"!important}",
  ".ia-welcome .ia-eyebrow{color:#fff!important}",
  ".ia-status{border-color:"+gold+"55}",
  ".ia-boot{background:linear-gradient(135deg,"+primary+","+secondary+")!important}",
  ".ia-boot .ia-brand-mark{background:"+gold+"!important;color:"+primary+"!important}",
  ".ia-tenant small,.ia-brand small{color:#fff!important}",
  "#iaApp #iaSidebar{background:linear-gradient(155deg,#071629 0%,#0a2039 54%,#071a30 100%)!important;border-top:3px solid var(--cn-institution-gold)!important}",
  "#iaApp #iaSidebar .ia-tenant.ia-institution-brand{background:linear-gradient(115deg,color-mix(in srgb,var(--cn-institution-primary) 18%,#102844),color-mix(in srgb,var(--cn-institution-secondary) 22%,#102844))!important;border:1px solid color-mix(in srgb,var(--cn-institution-gold) 72%,transparent)!important;box-shadow:0 8px 22px rgba(0,0,0,.13)!important}",
  "#iaApp #iaSidebar .ia-institution-logo{border:2px solid var(--cn-institution-gold)!important;box-shadow:0 3px 12px rgba(0,0,0,.16)!important}",
  "#iaApp #iaSidebar .ia-nav-item{border-radius:10px!important;transition:background .18s ease,border-color .18s ease,transform .18s ease!important}",
  "#iaApp #iaSidebar .ia-nav-item.active{background:linear-gradient(105deg,color-mix(in srgb,var(--cn-institution-primary) 82%,#071b35),color-mix(in srgb,var(--cn-institution-secondary) 76%,#071b35))!important;border:1px solid color-mix(in srgb,var(--cn-institution-gold) 70%,transparent)!important;border-left:4px solid var(--cn-institution-gold)!important;box-shadow:0 7px 18px color-mix(in srgb,var(--cn-institution-primary) 22%,transparent)!important}",
  "#iaApp #iaSidebar .ia-nav-group-toggle{color:var(--cn-institution-gold)!important;letter-spacing:.09em!important}",
  "#iaApp #iaSidebar .ia-nav-group-toggle>i{color:var(--cn-institution-secondary)!important}",
  "#iaApp #iaSidebar .ia-nav-item>i,#iaApp #iaSidebar .ia-support>i{color:var(--cn-institution-secondary)!important}",
  "#iaApp #iaSidebar .ia-nav-item.active>i{color:#fff!important}",
  "#iaApp #iaSidebar .ia-nav-item em{background:color-mix(in srgb,var(--cn-institution-primary) 28%,#102844)!important;border:1px solid color-mix(in srgb,var(--cn-institution-gold) 35%,transparent)!important;color:#fff!important}",
  "#iaApp #iaSidebar .ia-support{border-color:color-mix(in srgb,var(--cn-institution-gold) 55%,transparent)!important;background:linear-gradient(120deg,rgba(255,255,255,.08),color-mix(in srgb,var(--cn-institution-secondary) 12%,transparent))!important}",
  "#iaApp #iaSidebar .ia-logout{border-color:color-mix(in srgb,var(--cn-institution-primary) 76%,#fff)!important;background:color-mix(in srgb,var(--cn-institution-primary) 14%,#102844)!important;color:#fff!important}",
  "#iaApp #iaSidebar .ia-nav-group{border-bottom-color:rgba(205,222,240,.16)!important}",
  "#iaApp #iaSidebar{background:linear-gradient(155deg,color-mix(in srgb,"+primary+" 78%,#071629),color-mix(in srgb,"+secondary+" 48%,#071629))!important;border-top:3px solid "+gold+"!important}",
  "#iaApp #iaSidebar .ia-tenant.ia-institution-brand{background:linear-gradient(115deg,color-mix(in srgb,"+primary+" 25%,#102844),color-mix(in srgb,"+secondary+" 28%,#102844))!important;border:1px solid "+gold+"!important}",
  "#iaApp #iaSidebar .ia-nav-item.active{background:linear-gradient(100deg,"+primary+","+secondary+")!important;border:1px solid "+gold+"!important;border-left:4px solid "+gold+"!important;box-shadow:0 7px 18px color-mix(in srgb,"+primary+" 25%,transparent)!important}",
  "#iaApp #iaSidebar .ia-nav-group-toggle{color:"+gold+"!important}",
  "#iaApp #iaSidebar .ia-nav-group-toggle>i,#iaApp #iaSidebar .ia-nav-item>i,#iaApp #iaSidebar .ia-support>i{color:"+secondary+"!important}",
  "#iaApp #iaSidebar .ia-nav-item.active>i{color:#fff!important}",
  "#iaApp #iaSidebar .ia-nav-item em{background:color-mix(in srgb,"+primary+" 30%,#102844)!important;border:1px solid color-mix(in srgb,"+gold+" 60%,transparent)!important;color:#fff!important}",
  "#iaApp #iaSidebar .ia-support{border-color:"+gold+"!important;background:linear-gradient(120deg,rgba(255,255,255,.07),color-mix(in srgb,"+secondary+" 15%,transparent))!important}",
  "#iaApp #iaSidebar .ia-logout{border-color:"+gold+"!important;background:linear-gradient(100deg,color-mix(in srgb,"+primary+" 30%,#102844),color-mix(in srgb,"+secondary+" 18%,#102844))!important;color:#fff!important}",
  "#iaApp{--ia-brand-primary:"+primary+";--ia-brand-secondary:"+secondary+";--ia-brand-accent-1:"+gold+";--ia-brand-accent-2:"+accentColors[3]+";--ia-brand-accent-3:"+accentColors[4]+";--ia-brand-accent-4:"+accentColors[5]+";--ia-brand-soft:color-mix(in srgb,"+primary+" 5%,#fff);--ia-brand-border:color-mix(in srgb,"+primary+" 17%,#e2eaf0)}",
  "#iaApp .ia-sidebar{background:linear-gradient(165deg,"+primary+" 0%,"+primary+" 58%,"+secondary+" 120%)!important;border-right:1px solid color-mix(in srgb,"+gold+" 35%,transparent)!important}",
  "#iaApp .ia-tenant.ia-institution-brand{background:linear-gradient(115deg,color-mix(in srgb,"+primary+" 72%,#fff 8%),color-mix(in srgb,"+secondary+" 55%,"+primary+"))!important;border:1px solid color-mix(in srgb,"+gold+" 55%,transparent)!important}",
  "#iaApp .ia-nav-label,#iaApp .ia-nav-group-toggle{color:color-mix(in srgb,"+gold+" 72%,#fff)!important}",
  "#iaApp .ia-nav-item{border:1px solid transparent!important;color:#f4f8fc!important}",
  "#iaApp .ia-nav-item>i{color:"+gold+"!important}",
  "#iaApp .ia-nav-item.active{background:linear-gradient(105deg,"+secondary+","+primary+")!important;border:1px solid color-mix(in srgb,"+gold+" 72%,transparent)!important;border-left:4px solid "+gold+"!important;color:#fff!important}",
  "#iaApp .ia-nav-item.active>i{color:#fff!important}",
  "#iaApp .ia-nav-item:hover:not(.active){background:color-mix(in srgb,"+secondary+" 28%,transparent)!important;border-color:color-mix(in srgb,"+gold+" 30%,transparent)!important}",
  "#iaApp .ia-topbar{background:#fff!important;border-bottom:3px solid color-mix(in srgb,"+primary+" 20%,#fff)!important;box-shadow:0 4px 18px color-mix(in srgb,"+primary+" 7%,transparent)!important}",
  "#iaApp .ia-top-title{color:"+primary+"!important}",
  "#iaApp .ia-avatar{background:color-mix(in srgb,"+secondary+" 13%,#fff)!important;color:"+primary+"!important;border:1px solid color-mix(in srgb,"+secondary+" 28%,#fff)!important}",
  "#iaApp .ia-content{background:color-mix(in srgb,"+primary+" 3%,#f3f7fa)!important}",
  "#iaApp .ia-welcome{background:linear-gradient(112deg,"+primary+" 0%,"+secondary+" 100%)!important;border:1px solid color-mix(in srgb,"+gold+" 58%,transparent)!important;color:#fff!important}",
  "#iaApp .ia-welcome h1,#iaApp .ia-welcome p,#iaApp .ia-welcome .ia-eyebrow{color:#fff!important}",
  "#iaApp .ia-page-heading h1,#iaApp .ia-panel-head h2,#iaApp .ia-stat-card strong{color:"+primary+"!important}",
  "#iaApp .ia-eyebrow,#iaApp .ia-text-btn{color:"+secondary+"!important}",
  "#iaApp .ia-panel,#iaApp .ia-stat-card,#iaApp .ia-content-card,#iaApp .ia-table-panel{background:#fff!important;border-color:var(--ia-brand-border)!important}",
  "#iaApp .ia-stat-icon.blue{background:color-mix(in srgb,"+accentColors[3]+" 12%,#fff)!important;color:"+accentColors[3]+"!important}",
  "#iaApp .ia-stat-icon.green{background:color-mix(in srgb,"+secondary+" 15%,#fff)!important;color:"+secondary+"!important}",
  "#iaApp .ia-stat-icon.rose{background:color-mix(in srgb,"+accentColors[5]+" 12%,#fff)!important;color:"+accentColors[5]+"!important}",
  "#iaApp .ia-stat-icon.teal{background:color-mix(in srgb,"+secondary+" 12%,#fff)!important;color:"+secondary+"!important}",
  "#iaApp .ia-stat-icon.violet{background:color-mix(in srgb,"+accentColors[4]+" 12%,#fff)!important;color:"+accentColors[4]+"!important}",
  "#iaApp .ia-stat-icon.amber{background:color-mix(in srgb,"+gold+" 15%,#fff)!important;color:"+primary+"!important}",
  "#iaApp .ia-stat-icon.rose{background:color-mix(in srgb,"+accentColors[5]+" 12%,#fff)!important;color:"+accentColors[5]+"!important}",
  "#iaApp .ia-primary-btn,#iaApp .ia-primary-button,#iaApp button.ia-primary-btn{background:"+primary+"!important;border-color:"+primary+"!important;color:#fff!important}",
  "#iaApp .ia-primary-btn:hover,#iaApp .ia-primary-button:hover{background:"+secondary+"!important;border-color:"+secondary+"!important}",
  "#iaApp .ia-secondary-btn,#iaApp .ia-outline-btn{border-color:"+secondary+"!important;color:"+secondary+"!important;background:#fff!important}",
  "#iaApp .ia-tab.active,#iaApp [role=tab][aria-selected=true],#iaApp .ia-segment.active{background:color-mix(in srgb,"+secondary+" 10%,#fff)!important;border-color:"+secondary+"!important;color:"+primary+"!important}",
  "#iaApp .ia-table-panel th,#iaApp .ia-table-scroll thead th{background:color-mix(in srgb,"+primary+" 8%,#fff)!important;color:"+primary+"!important;border-color:var(--ia-brand-border)!important}",
  "#iaApp input:focus,#iaApp select:focus,#iaApp textarea:focus{border-color:"+secondary+"!important;box-shadow:0 0 0 3px color-mix(in srgb,"+secondary+" 17%,transparent)!important;outline:none!important}",
  "#iaApp input[type=checkbox],#iaApp input[type=radio],#iaApp progress{accent-color:"+secondary+"!important}",
  "#iaApp .ia-progress-bar,#iaApp .ia-progress-fill{background:"+secondary+"!important}",
  "#iaApp .ia-icon-btn,#iaApp .ia-menu-toggle{color:"+primary+"!important;border-color:var(--ia-brand-border)!important}",
  "#iaApp .ia-status{border-color:color-mix(in srgb,"+gold+" 48%,#fff)!important}",
  "#iaApp .ia-sidebar-bottom .ia-support{border-color:color-mix(in srgb,"+gold+" 50%,transparent)!important}",
  "#iaApp .ia-logout{border-color:color-mix(in srgb,"+gold+" 50%,transparent)!important}",
  "#iaApp a:not(.ia-nav-item){color:"+secondary+"}",
  "#iaApp .ia-footer{border-top:1px solid var(--ia-brand-border)!important;color:#64748b!important}",
  "#iaApp .ia-finance-overview,#iaApp .ia-health-pulse,#iaApp .ia-briefing-card{border-color:var(--ia-brand-border)!important;background:#fff!important}",
  "#iaApp #iaHealthPulse,#iaApp #iaFinanceSnapshot{position:relative;overflow:hidden;border:1px solid var(--ia-brand-border)!important;border-top:4px solid "+primary+"!important;border-radius:22px!important;background:linear-gradient(145deg,#fff 0%,color-mix(in srgb,"+primary+" 2.5%,#fff) 100%)!important;box-shadow:0 14px 34px color-mix(in srgb,"+primary+" 8%,transparent)!important}",
  "#iaApp #iaHealthPulse:before,#iaApp #iaFinanceSnapshot:before{content:\"\";position:absolute;inset:0 0 auto;height:3px;background:linear-gradient(90deg,"+primary+" 0%,"+secondary+" 28%,"+gold+" 48%,"+accentColors[3]+" 66%,"+accentColors[4]+" 83%,"+accentColors[5]+" 100%);pointer-events:none}",
  "#iaApp #iaHealthPulse .ia-panel-head,#iaApp #iaFinanceSnapshot .ia-finance-feature-head{padding-bottom:18px;border-bottom:1px solid var(--ia-brand-border)!important}",
  "#iaApp #iaHealthPulse .ia-health-pulse-brand,#iaApp #iaFinanceSnapshot .ia-eyebrow{color:"+secondary+"!important;letter-spacing:.14em!important}",
  "#iaApp #iaHealthPulse .ia-panel-head h2,#iaApp #iaFinanceSnapshot h2{color:"+primary+"!important;font-weight:800!important}",
  "#iaApp #iaHealthPulse .ia-count{background:color-mix(in srgb,"+accentColors[3]+" 10%,#fff)!important;border:1px solid color-mix(in srgb,"+accentColors[3]+" 22%,#fff)!important;color:"+primary+"!important}",
  "#iaApp #iaHealthPulse .ia-health-tabs{background:color-mix(in srgb,"+primary+" 5%,#f1f5f9)!important;border:1px solid var(--ia-brand-border)!important;border-radius:15px!important;padding:7px!important}",
  "#iaApp #iaHealthPulse .ia-health-tab{border:1px solid transparent!important;border-radius:11px!important;color:#536579!important;background:transparent!important;font-weight:700!important}",
  "#iaApp #iaHealthPulse .ia-health-tab:nth-child(1):not(.active){box-shadow:inset 0 -2px "+secondary+"!important}",
  "#iaApp #iaHealthPulse .ia-health-tab:nth-child(2):not(.active){box-shadow:inset 0 -2px "+accentColors[3]+"!important}",
  "#iaApp #iaHealthPulse .ia-health-tab:nth-child(3):not(.active){box-shadow:inset 0 -2px "+accentColors[4]+"!important}",
  "#iaApp #iaHealthPulse .ia-health-tab:nth-child(4):not(.active){box-shadow:inset 0 -2px "+gold+"!important}",
  "#iaApp #iaHealthPulse .ia-health-tab:nth-child(5):not(.active){box-shadow:inset 0 -2px "+accentColors[5]+"!important}",
  "#iaApp #iaHealthPulse .ia-health-tab.active{background:linear-gradient(110deg,"+primary+","+secondary+")!important;color:#fff!important;border-color:"+gold+"!important;box-shadow:0 5px 14px color-mix(in srgb,"+primary+" 18%,transparent)!important}",
  "#iaApp #iaHealthPulse .ia-health-pulse-card{border:1px solid var(--ia-brand-border)!important;border-radius:16px!important;background:linear-gradient(145deg,#fff,color-mix(in srgb,"+primary+" 2%,#fff))!important;box-shadow:0 5px 16px color-mix(in srgb,"+primary+" 5%,transparent)!important}",
  "#iaApp #iaHealthPulse .ia-health-pulse-card .ia-health-pulse-icon{background:color-mix(in srgb,"+secondary+" 12%,#fff)!important;color:"+secondary+"!important;border:1px solid color-mix(in srgb,"+secondary+" 18%,#fff)!important}",
  "#iaApp #iaHealthPulse .ia-health-pulse-card.amber .ia-health-pulse-icon{background:color-mix(in srgb,"+gold+" 16%,#fff)!important;color:"+primary+"!important}",
  "#iaApp #iaHealthPulse .ia-health-pulse-card.blue .ia-health-pulse-icon{background:color-mix(in srgb,"+accentColors[3]+" 12%,#fff)!important;color:"+accentColors[3]+"!important}",
  "#iaApp #iaHealthPulse .ia-health-pulse-card.violet .ia-health-pulse-icon{background:color-mix(in srgb,"+accentColors[4]+" 12%,#fff)!important;color:"+accentColors[4]+"!important}",
  "#iaApp #iaHealthPulse .ia-health-pulse-card.rose .ia-health-pulse-icon{background:color-mix(in srgb,"+accentColors[5]+" 12%,#fff)!important;color:"+accentColors[5]+"!important}",
  "#iaApp #iaHealthPulse .ia-health-pulse-note{border-left:3px solid "+secondary+"!important;background:color-mix(in srgb,"+secondary+" 5%,#fff)!important;padding:10px 12px!important;border-radius:0 9px 9px 0!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-open{background:linear-gradient(110deg,"+primary+","+secondary+")!important;border:1px solid "+gold+"!important;color:#fff!important;border-radius:12px!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-feature-total strong{color:"+primary+"!important;font-variant-numeric:tabular-nums!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-gauge{background:conic-gradient("+secondary+" var(--collection),color-mix(in srgb,"+primary+" 10%,#e8eef3) 0)!important;border:5px solid color-mix(in srgb,"+secondary+" 12%,#fff)!important;color:"+primary+"!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-progress{background:color-mix(in srgb,"+primary+" 10%,#e8eef3)!important;border-radius:99px!important;overflow:hidden!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-progress>span{background:linear-gradient(90deg,"+secondary+","+accentColors[3]+")!important;border-radius:99px!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-legend i.collected{background:"+secondary+"!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-legend i.assessed{background:"+accentColors[3]+"!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-subhead{color:"+primary+"!important;border-bottom-color:var(--ia-brand-border)!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-latest [class*=payment],#iaApp #iaFinanceSnapshot .ia-finance-latest [class*=row]{border-color:var(--ia-brand-border)!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-actions button:first-child{background:linear-gradient(110deg,"+primary+","+secondary+")!important;border:1px solid "+gold+"!important;color:#fff!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-actions button:not(:first-child){background:#fff!important;border:1px solid color-mix(in srgb,"+secondary+" 35%,#dbe4ee)!important;color:"+primary+"!important}",
  "#iaApp #iaFinanceSnapshot .ia-finance-actions button:hover{transform:translateY(-1px);box-shadow:0 7px 16px color-mix(in srgb,"+primary+" 12%,transparent)!important}",
  "@media(max-width:760px){#iaApp #iaHealthPulse,#iaApp #iaFinanceSnapshot{border-radius:16px!important}#iaApp #iaHealthPulse .ia-health-tabs{display:flex;overflow-x:auto;flex-wrap:nowrap}#iaApp #iaHealthPulse .ia-health-tab{flex:0 0 auto;white-space:nowrap}}",
  "#iaApp .ia-fee-reminder-dialog .ia-eyebrow{color:"+secondary+"!important}",
  "@media(max-width:760px){#iaApp .ia-sidebar{box-shadow:8px 0 30px color-mix(in srgb,"+primary+" 22%,transparent)!important}#iaApp .ia-topbar{border-bottom-width:2px!important}}",
 "#iaApp{color:var(--ia-brand-text,#203247)!important;background:var(--ia-brand-canvas,#f4f7fb)!important;--ia-brand-accent-2:"+accentColors[3]+";--ia-brand-accent-3:"+accentColors[4]+";--ia-brand-accent-4:"+accentColors[5]+";--ia-brand-text:#203247;--ia-brand-muted:#64748b;--ia-brand-canvas:color-mix(in srgb,"+primary+" 3%,#f4f7fb)}",
 "#iaApp .ia-content,#iaApp main.ia-content,#iaApp .ia-view{background:var(--ia-brand-canvas)!important}",
 "#iaApp .ia-view .ia-panel,#iaApp .ia-view .ia-stat-card,#iaApp .ia-view .ia-content-card,#iaApp .ia-view .ia-table-panel,#iaApp .ia-view .ia-chart-card,#iaApp .ia-view .ia-reg-section,#iaApp .ia-view .ia-section-card,#iaApp .ia-view .ia-card,#iaApp .ia-view [class*=\"-card\"]{background-color:#fff!important;border-color:var(--ia-brand-border)!important;box-shadow:0 5px 20px color-mix(in srgb,"+primary+" 6%,transparent)!important}",
 "#iaApp .ia-view .ia-panel,.ia-view .ia-panel{border-top-color:color-mix(in srgb,"+primary+" 22%,var(--ia-brand-border))!important}",
 "#iaApp .ia-view .ia-stat-card{position:relative;overflow:hidden;border:1px solid var(--ia-brand-border)!important;border-top:3px solid "+secondary+"!important;border-radius:16px!important}",
 "#iaApp .ia-view .ia-stat-card:nth-child(6n+1){border-top-color:"+primary+"!important}#iaApp .ia-view .ia-stat-card:nth-child(6n+2){border-top-color:"+secondary+"!important}#iaApp .ia-view .ia-stat-card:nth-child(6n+3){border-top-color:"+gold+"!important}#iaApp .ia-view .ia-stat-card:nth-child(6n+4){border-top-color:"+accentColors[3]+"!important}#iaApp .ia-view .ia-stat-card:nth-child(6n+5){border-top-color:"+accentColors[4]+"!important}#iaApp .ia-view .ia-stat-card:nth-child(6n){border-top-color:"+accentColors[5]+"!important}",
 "#iaApp .ia-view .ia-stat-icon{border:1px solid color-mix(in srgb,currentColor 18%,#fff)!important}",
 "#iaApp .ia-view h1,#iaApp .ia-view h2,#iaApp .ia-view h3,#iaApp .ia-view h4,#iaApp .ia-view .ia-panel-head h2,#iaApp .ia-view .ia-section-title{color:"+primary+"!important}",
 "#iaApp .ia-view .ia-eyebrow,#iaApp .ia-view .ia-section-kicker,#iaApp .ia-view .ia-reg-section-kicker{color:"+secondary+"!important}",
 "#iaApp .ia-view .ia-panel-head p,#iaApp .ia-view .ia-muted,#iaApp .ia-view .ia-help-text,#iaApp .ia-view .ia-stat-card small,#iaApp .ia-view .ia-stat-card span{color:#64748b!important}",
 "#iaApp .ia-view button:not(.ia-nav-item):not(.ia-menu-toggle),#iaApp .ia-view .btn{border-radius:10px}",
 "#iaApp .ia-view button.ia-primary-btn,#iaApp .ia-view .ia-primary-btn,#iaApp .ia-view .btn-primary,#iaApp .ia-view [data-variant=primary]{background:linear-gradient(110deg,"+primary+","+secondary+")!important;border-color:"+primary+"!important;color:#fff!important}",
 "#iaApp .ia-view button.ia-secondary-btn,#iaApp .ia-view .ia-secondary-btn,#iaApp .ia-view .btn-secondary{background:#fff!important;border:1px solid color-mix(in srgb,"+secondary+" 42%,#dbe4ee)!important;color:"+primary+"!important}",
 "#iaApp .ia-view .ia-tab.active,#iaApp .ia-view [role=tab][aria-selected=true],#iaApp .ia-view .ia-segment.active,#iaApp .ia-view .ia-reg-status-tabs button.active{background:linear-gradient(110deg,"+primary+","+secondary+")!important;border-color:"+gold+"!important;color:#fff!important}",
 "#iaApp .ia-view table thead th,#iaApp .ia-view .ia-table thead th{background:color-mix(in srgb,"+primary+" 8%,#fff)!important;color:"+primary+"!important;border-color:var(--ia-brand-border)!important}",
 "#iaApp .ia-view table tbody tr:hover td{background:color-mix(in srgb,"+secondary+" 5%,#fff)!important}",
 "#iaApp .ia-view input:focus,#iaApp .ia-view select:focus,#iaApp .ia-view textarea:focus{border-color:"+secondary+"!important;box-shadow:0 0 0 3px color-mix(in srgb,"+secondary+" 17%,transparent)!important}",
 "#iaApp .ia-view input[type=checkbox],#iaApp .ia-view input[type=radio],#iaApp .ia-view progress{accent-color:"+secondary+"!important}",
 "#iaApp .ia-view .progress>span,#iaApp .ia-view .progress-bar,#iaApp .ia-view .ia-progress-fill{background:linear-gradient(90deg,"+secondary+","+accentColors[3]+")!important}",
 "#iaApp .ia-view .badge-primary,#iaApp .ia-view .status-primary{background:color-mix(in srgb,"+primary+" 10%,#fff)!important;color:"+primary+"!important;border-color:color-mix(in srgb,"+primary+" 24%,#fff)!important}",
 "#iaApp .ia-view .ia-empty,#iaApp .ia-view .empty-state{border-color:var(--ia-brand-border)!important;color:#64748b!important}",
 "#iaApp .ia-view .ia-chart-card canvas{max-width:100%}",
 "#iaApp .ia-view [style*=\"background:#f8fafc\"],#iaApp .ia-view [style*=\"background: #f8fafc\"],#iaApp .ia-view [style*=\"background:#f1f5f9\"],#iaApp .ia-view [style*=\"background: #f1f5f9\"]{background:color-mix(in srgb,"+primary+" 3%,#fff)!important}",
 "#iaApp .ia-view [style*=\"border-color:#e2e8f0\"],#iaApp .ia-view [style*=\"border:1px solid #e2e8f0\"]{border-color:var(--ia-brand-border)!important}",
 "#iaApp .ia-view .ia-reg-stats .ia-stat-card{border-top-color:"+secondary+"!important;background:#fff!important}",
 "@media(prefers-reduced-motion:reduce){#iaApp .ia-view *,#iaApp #iaSidebar *{transition:none!important;animation:none!important}}",
  "#iaApp #iaSidebar .ia-nav-group-toggle:focus-visible,#iaApp #iaSidebar .ia-nav-item:focus-visible{outline-color:var(--cn-institution-gold)!important}",
  "#iaApp #iaSidebar{background:linear-gradient(160deg,"+primary+" 0%,"+primary+" 58%,"+secondary+" 125%)!important;border-right:1px solid color-mix(in srgb,"+gold+" 35%,transparent)!important;border-top:0!important}",,
  "#iaApp #iaSidebar .ia-nav{background:transparent!important;background-color:transparent!important}",,
  "#iaApp #iaSidebar .ia-brand{border-bottom:1px solid color-mix(in srgb,"+gold+" 40%,transparent)!important}",,
  "#iaApp #iaSidebar .ia-nav-item{background:transparent!important;color:#ffffffd9!important;border:1px solid transparent!important}",,
  "#iaApp #iaSidebar .ia-nav-item>i,#iaApp #iaSidebar .ia-nav-label i,#iaApp #iaSidebar .ia-support>i{color:"+gold+"!important}",,
  "#iaApp #iaSidebar .ia-nav-label,#iaApp #iaSidebar .ia-nav-group-toggle{color:#ffffffc9!important}",,
  "#iaApp #iaSidebar .ia-nav-item:hover:not(.active){background:color-mix(in srgb,"+secondary+" 45%,transparent)!important;border-color:color-mix(in srgb,"+gold+" 35%,transparent)!important}",,
  "#iaApp #iaSidebar .ia-nav-item.active{background:linear-gradient(105deg,"+secondary+","+primary+")!important;border:1px solid color-mix(in srgb,"+gold+" 70%,transparent)!important;border-left:4px solid "+gold+"!important;color:#fff!important;box-shadow:0 7px 18px color-mix(in srgb,"+primary+" 25%,transparent)!important}",,
  "#iaApp #iaSidebar .ia-nav-item.active>i{color:#fff!important}",,
  "#iaApp #iaSidebar .ia-tenant.ia-institution-brand{background:linear-gradient(110deg,color-mix(in srgb,"+primary+" 76%,#fff 8%),color-mix(in srgb,"+secondary+" 58%,"+primary+"))!important;border:1px solid color-mix(in srgb,"+gold+" 58%,transparent)!important}",,
  "#iaApp #iaSidebar .ia-institution-logo{background:#fff!important;border:2px solid "+gold+"!important}",,
  "#iaApp #iaSidebar .ia-nav-group{border-bottom:1px solid rgba(255,255,255,.14)!important}",,
  "#iaApp #iaSidebar .ia-sidebar-bottom{background:linear-gradient(180deg,transparent 0%,color-mix(in srgb,"+primary+" 92%,#071629) 22%)!important;border-top:1px solid color-mix(in srgb,"+gold+" 35%,transparent)!important}",,
  "#iaApp #iaSidebar .ia-support{background:color-mix(in srgb,"+secondary+" 20%,transparent)!important;border:1px solid color-mix(in srgb,"+gold+" 40%,transparent)!important;color:#fff!important}",,
  "#iaApp #iaSidebar .ia-logout{background:linear-gradient(105deg,color-mix(in srgb,"+primary+" 65%,#071629),color-mix(in srgb,"+secondary+" 35%,#071629))!important;border:1px solid color-mix(in srgb,"+gold+" 45%,transparent)!important;color:#fff!important}",,
  "@media(max-width:760px){#iaApp #iaSidebar{background:linear-gradient(160deg,"+primary+" 0%,"+primary+" 58%,"+secondary+" 125%)!important;border-right:1px solid color-mix(in srgb,"+gold+" 35%,transparent)!important;border-top:0!important}#iaApp #iaSidebar .ia-nav{background:transparent!important}}"
 ].join("\n");
 const setImage=(el,alt)=>{if(!el)return;if(logo){const img=document.createElement("img");img.src=logo;img.alt=alt;img.loading="eager";img.referrerPolicy="no-referrer";img.decoding="async";img.style.cssText="display:block;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;border-radius:inherit";img.onerror=()=>{el.textContent=initials(name);};el.replaceChildren(img);}else el.textContent=initials(name);};
 ["iaLogo","iaProfileLogo","iaSettingsLogo","iaSettingsBrandLogo","iaBootLogo"].forEach(id=>setImage($(id),name+" logo"));
 const topLogo=$("iaTopInstitutionLogo");setImage(topLogo,name+" logo");
 window.dispatchEvent(new Event("appReady"));
 const bootTitle=$("iaBootTitle");if(bootTitle)bootTitle.textContent=name;
 const bootMark=$("iaBoot")?.querySelector(".ia-brand-mark");if(bootMark&&!logo)bootMark.textContent=initials(name);
 const footer=document.querySelector(".ia-footer");if(footer)footer.textContent=name+" · Powered by Campus Nexus";
 let favicon=document.querySelector('link[rel="icon"]');if(!favicon){favicon=document.createElement("link");favicon.rel="icon";document.head.append(favicon);}if(logo)favicon.href=logo;
 const themeMeta=document.querySelector('meta[name="theme-color"]');if(themeMeta)themeMeta.content=primary;
 const list=$("iaModuleList");if(list){list.replaceChildren();const keys=[...state.modules].filter(k=>MODULES[k]);if(!keys.length){const s=document.createElement("p");s.className="ia-empty";s.textContent="No module entitlements were returned.";list.append(s);}keys.forEach(k=>{const row=document.createElement("div");row.className="ia-module-row";const ic=document.createElement("i");ic.className="fa-solid fa-circle-check";const label=document.createElement("b");label.textContent=MODULES[k];const stateEl=document.createElement("span");stateEl.className="ia-module-state";stateEl.textContent="Enabled";row.append(ic,label,stateEl);list.append(row);});}
 document.querySelectorAll("[data-module]").forEach(el=>{const key=el.dataset.module;const allowed=key==="administrator_portal"||key==="helpdesk"||state.modules.has(key)||(key==="admin_exams"&&state.modules.has("examinations"));el.hidden=!allowed;});
}
function openNavGroup(group){
 // Keep one menu group open at a time so the sidebar stays short.
 document.querySelectorAll("#iaNav .ia-nav-group").forEach(other=>{
  const open=other===group;
  other.classList.toggle("open",open);
  other.dataset.userOpened=String(open);
  other.dataset.userCollapsed=String(!open);
  other.querySelector(".ia-nav-group-toggle")?.setAttribute("aria-expanded",String(open));
 });
}
function activate(view,navKey){if(view==="admissions"){view="students";navKey="";setTimeout(()=>window.showSMSubTab?.("admissions"));}const navItem=[...document.querySelectorAll("#iaNav .ia-nav-item[data-view]")].find(el=>el.dataset.view===view);const required=navItem?.dataset.module;const allowed=!required||required==="helpdesk"||state.modules.has(required)||(required==="admin_exams"&&state.modules.has("examinations"));if(!allowed){message("This module is not enabled for your institution.",true);view="overview";}if(!$("view-"+view))return;try{const nextHash="#"+encodeURIComponent(view);if(location.hash!==nextHash)history.replaceState(null,"",location.pathname+location.search+nextHash);}catch(error){console.warn("[Institution Admin] Active section could not be stored.",error);}document.querySelectorAll(".ia-view").forEach(x=>{const isActive=x.id==="view-"+view;x.classList.toggle("active",isActive);x.hidden=!isActive;});document.querySelectorAll(".ia-nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===view&&(navKey?x.dataset.navKey===navKey:!x.dataset.navKey)));const selected=navKey?document.querySelector("#iaNav [data-nav-key=\""+navKey+"\"]"):document.querySelector("#iaNav [data-view=\""+view+"\"]:not([data-nav-key])");const group=selected?.closest(".ia-nav-group");if(group)openNavGroup(group);const navBox=$("iaNav");if(selected&&navBox){const a=selected.getBoundingClientRect(),b=navBox.getBoundingClientRect();if(a.top<b.top+8)navBox.scrollTop-=b.top+48-a.top;else if(a.bottom>b.bottom-8)navBox.scrollTop+=a.bottom-b.bottom+48;} $("iaSidebar")?.classList.remove("open");$("iaScrim")?.classList.remove("show");}
const studentCharts={};
function chartEmpty(id,text){const canvas=$(id);if(!canvas)return;const wrap=canvas.parentElement;canvas.style.display="none";let empty=wrap.querySelector(".ia-chart-empty");if(!empty){empty=document.createElement("div");empty.className="ia-chart-empty";wrap.append(empty);}empty.textContent=text;}
function drawStudentChart(id,type,labels,data,label){const canvas=$(id);if(!canvas||!window.Chart)return;canvas.style.display="block";canvas.parentElement.querySelector(".ia-chart-empty")?.remove();if(studentCharts[id])studentCharts[id].destroy();const colors=['#2563eb','#0d9488','#f59e0b','#8b5cf6','#ec4899','#0891b2','#65a30d','#ea580c','#64748b','#be123c'];studentCharts[id]=new Chart(canvas,{type,data:{labels,datasets:[{label,data,backgroundColor:type==='line'?'rgba(13,148,136,.14)':colors,borderColor:type==='line'?'#0d9488':colors,borderWidth:type==='line'?3:1,fill:type==='line',tension:.35,pointRadius:type==='line'?3:0,pointHoverRadius:5}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:type==='doughnut',position:'bottom',labels:{usePointStyle:true,boxWidth:8,padding:14}},tooltip:{enabled:true}},scales:type==='doughnut'?{}:{y:{beginAtZero:true,ticks:{precision:0},grid:{color:'rgba(148,163,184,.16)'}},x:{grid:{display:false}}}}});}
let studentAnalyticsRows=[];
function renderStudentAnalytics(){
 const programmeFilter=$("iaAnalyticsProgramme")?.value||"all",intakeFilter=$("iaAnalyticsIntake")?.value||"all",months=Math.max(3,Math.min(12,Number($("iaAnalyticsRange")?.value)||12));
 const filtered=studentAnalyticsRows.filter(s=>(programmeFilter==="all"||String(s.course||"Unassigned programme")===programmeFilter)&&(intakeFilter==="all"||String(s.intake_year??"Not recorded")===intakeFilter));
 const aggregate=(key,fallback)=>{const counts=new Map();filtered.forEach(s=>{const v=String(s[key]??"").trim()||fallback;counts.set(v,(counts.get(v)||0)+1);});return [...counts.entries()].sort((a,b)=>b[1]-a[1]);};
 if(!filtered.length){["iaStudentsByProgramme","iaStudentTrend","iaStudentStatus","iaStudentIntake"].forEach(id=>chartEmpty(id,"No student records match these filters."));setText("iaAnalyticsUpdated","0 matching records");return;}
 const programmes=aggregate("course","Unassigned programme").slice(0,10);drawStudentChart("iaStudentsByProgramme","doughnut",programmes.map(x=>x[0]),programmes.map(x=>x[1]),"Students");
 const statuses=aggregate("status","Unspecified status");drawStudentChart("iaStudentStatus","bar",statuses.map(x=>x[0].replace(/_/g," ")),statuses.map(x=>x[1]),"Students");
 const intakes=aggregate("intake_year","Not recorded").sort((a,b)=>String(a[0]).localeCompare(String(b[0])));drawStudentChart("iaStudentIntake","bar",intakes.map(x=>x[0]),intakes.map(x=>x[1]),"Students");
 const monthCounts=new Map(),now=new Date();for(let i=months-1;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);monthCounts.set(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"),0);}
 filtered.forEach(s=>{if(!s.created_at)return;const d=new Date(s.created_at);if(Number.isNaN(d.getTime()))return;const key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");if(monthCounts.has(key))monthCounts.set(key,monthCounts.get(key)+1);});
 const trend=[...monthCounts.entries()];drawStudentChart("iaStudentTrend","line",trend.map(x=>new Date(x[0]+"-01T00:00:00").toLocaleDateString("en-KE",{month:"short",year:"2-digit"})),trend.map(x=>x[1]),"New registrations");
 setText("iaAnalyticsUpdated",filtered.length.toLocaleString("en-KE")+" matching students · "+months+" month trend");
}
async function loadStudentAnalytics(){
 const stamp=$("iaAnalyticsUpdated");
 try{
  studentAnalyticsRows=[];const pageSize=1000;
  for(let offset=0;;offset+=pageSize){
   const result=await (await window.cnWithoutApplicants(state.db,state.institutionId,state.db.from("students").select("id,user_id,course,status,intake_year,created_at").eq("institution_id",state.institutionId).range(offset,offset+pageSize-1))).query;
   if(result.error)throw result.error;
   const page=result.data||[];studentAnalyticsRows.push(...page);if(page.length<pageSize)break;
  }
  // Leave out student records that have no account.
  const accounts=new Set();
  for(let offset=0;;offset+=pageSize){
   const found=await state.db.from("consolidated_user_profiles_table").select("user_id").eq("institution_id",state.institutionId).eq("role","student").range(offset,offset+pageSize-1);
   if(found.error)throw found.error;
   (found.data||[]).forEach(a=>accounts.add(a.user_id));if((found.data||[]).length<pageSize)break;
  }
  studentAnalyticsRows=studentAnalyticsRows.filter(r=>accounts.has(r.user_id));
  const programme=$("iaAnalyticsProgramme"),intake=$("iaAnalyticsIntake");
  if(programme){const current=programme.value;programme.replaceChildren(new Option("All programmes","all"));[...new Set(studentAnalyticsRows.map(s=>String(s.course||"Unassigned programme")))].sort().forEach(v=>programme.add(new Option(v,v)));programme.value=[...programme.options].some(o=>o.value===current)?current:"all";programme.onchange=renderStudentAnalytics;}
  if(intake){const current=intake.value;intake.replaceChildren(new Option("All intakes","all"));[...new Set(studentAnalyticsRows.map(s=>String(s.intake_year??"Not recorded")))].sort().reverse().forEach(v=>intake.add(new Option(v,v)));intake.value=[...intake.options].some(o=>o.value===current)?current:"all";intake.onchange=renderStudentAnalytics;}
  const range=$("iaAnalyticsRange");if(range)range.onchange=renderStudentAnalytics;
  if(!studentAnalyticsRows.length){["iaStudentsByProgramme","iaStudentTrend","iaStudentStatus","iaStudentIntake"].forEach(id=>chartEmpty(id,"No student records are available yet."));if(stamp)stamp.textContent="No student data";return;}
  renderStudentAnalytics();
 }catch(error){console.warn("Student analytics unavailable",error);["iaStudentsByProgramme","iaStudentTrend","iaStudentStatus","iaStudentIntake"].forEach(id=>chartEmpty(id,"Student analytics could not be loaded: "+error.message));if(stamp)stamp.textContent="Analytics unavailable";}
}
async function loadWorkspaceDashboardStats(){
 const stamp=$("iaWorkspaceStatsUpdated");
 const keys=["proctoring","transcripts_certificates","quality_assurance","library","hostel_management","transport_management","career_services","events","inventory","asset_management","document_management","communication","helpdesk"];
 document.querySelectorAll("[data-workspace-stat]").forEach(card=>{card.hidden=!state.modules.has(card.dataset.workspaceStat);});
 const visible=keys.filter(k=>state.modules.has(k));
 if(!visible.length){if(stamp)stamp.textContent="No additional modules enabled";return;}
 try{
  const [rowsResult,totalResults]=await Promise.all([
   state.db.from("institution_workspace_records").select("module_key,status").eq("institution_id",state.institutionId).in("module_key",visible).limit(10000),
   Promise.all(visible.map(async key=>{
    const r=await state.db.from("institution_workspace_records").select("id",{count:"exact",head:true}).eq("institution_id",state.institutionId).eq("module_key",key);
    return {key,count:r.count,error:r.error};
   }))
  ]);
  if(rowsResult.error)throw rowsResult.error;
  const grouped=new Map(visible.map(k=>[k,{active:0,done:0,attention:0}]));
  (rowsResult.data||[]).forEach(row=>{
   const item=grouped.get(String(row.module_key||"").toLowerCase());if(!item)return;
   const status=String(row.status||"").toLowerCase().replace(/[ -]+/g,"_");
   if(["completed","resolved","closed","approved","issued","delivered"].includes(status))item.done++;
   else if(["rejected","overdue","urgent","high_priority","revision_required","needs_attention","escalated"].includes(status))item.attention++;
   else if(["active","open","in_progress","pending","planned","allocated","under_review","submitted","referred"].includes(status))item.active++;
  });
  totalResults.forEach(({key,count,error})=>{
   const total=$("wsDash-"+key),detail=$("wsDash-"+key+"-detail"),status=grouped.get(key);
   if(total)total.textContent=error?"—":Number(count||0).toLocaleString("en-KE");
   if(detail)detail.textContent=error?"Statistics unavailable":status.active+" active · "+status.done+" completed · "+status.attention+" attention";
  });
  // Helpdesk metrics must reflect real student support tickets, not generic workspace placeholders.
  if(visible.includes("helpdesk")){
   const ticketResult=await state.db.from("support_tickets").select("id,status,priority").eq("institution_id",state.institutionId).limit(10000);
   if(ticketResult.error)throw ticketResult.error;
   const tickets=ticketResult.data||[],open=tickets.filter(t=>!["resolved","closed"].includes(String(t.status||"open").toLowerCase())).length;
   const done=tickets.length-open,attention=tickets.filter(t=>["urgent","high"].includes(String(t.priority||"").toLowerCase())&&!["resolved","closed"].includes(String(t.status||"open").toLowerCase())).length;
   const total=$("wsDash-helpdesk"),detail=$("wsDash-helpdesk-detail");
   if(total)total.textContent=tickets.length.toLocaleString("en-KE");
   if(detail)detail.textContent=open+" open · "+done+" resolved/closed · "+attention+" priority";
  }
  if(stamp)stamp.textContent="Updated just now · "+visible.length+" enabled modules";
 }catch(error){
  console.warn("Additional module statistics unavailable",error);
  visible.forEach(k=>{const total=$("wsDash-"+k),detail=$("wsDash-"+k+"-detail");if(total)total.textContent="—";if(detail)detail.textContent="Statistics unavailable";});
  if(stamp)stamp.textContent="Module statistics unavailable";
 }
}
async function countIn(table,column,values,filters={}){let q=state.db.from(table).select("id",{count:"exact",head:true}).eq("institution_id",state.institutionId).in(column,values);Object.entries(filters).forEach(([k,v])=>q=q.eq(k,v));const r=await q;if(r.error)throw r.error;return r.count||0;}

function dashMoney(value){return "KES "+Number(value||0).toLocaleString("en-KE",{minimumFractionDigits:0,maximumFractionDigits:2});}
function dashboardTimestamp(){return new Date().toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short"});}
function exportInstitutionDashboard(){
 const rows=[["Institutional Dashboard Export",""],["Institution",state.institution?.name||"Institution"],["Institution ID",state.institutionId||""],["Exported at",dashboardTimestamp()],["Metric","Value"]];
 [["Students","statStudents"],["Active students","statActiveStudents"],["Pending student approvals","statPendingStudents"],["Graduated students","statGraduatedStudents"],["Staff and lecturers","statStaff"],["Programmes","statPrograms"],["Examinations","statExams"],["Attendance records","statAttendance"],["Published results","statResults"],["Applicants","statAdmissions"],["HR records","statHR"],["Timetable sessions","statTimetable"],["Clinical placements","statPlacements"],["Research projects","statResearch"],["Welfare cases","statWelfare"],["Fees assessed","iaDashFeesDue"],["Fees collected","iaDashFeesPaid"],["Outstanding fees","iaDashFeesBalance"],["Accounts with balances","iaDashFeesAccounts"],["Marks records","iaDashMarksTotal"],["Published marks","iaDashMarksPublished"],["Marks awaiting publication","iaDashMarksPending"],["Examination records","iaDashExamTotal"]].forEach(([label,id])=>rows.push([label,$(id)?.textContent?.trim()||"Unavailable"]));
 const csv=rows.map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="campus-nexus-institution-dashboard-"+new Date().toISOString().slice(0,10)+".csv";document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
}

function dashNode(tag,className,text){const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=String(text);return n;}
function dashLinkRow(container,icon,title,detail,count,view,tone="blue"){
 const button=dashNode("button","ia-action-item");button.type="button";button.dataset.openView=view;
 const badge=dashNode("span","ia-action-icon "+tone);badge.append(dashNode("i","fa-solid "+icon));
 const copy=dashNode("span");copy.append(dashNode("b","",title),dashNode("small","",detail));
 button.append(badge,copy,dashNode("strong","",Number(count||0).toLocaleString("en-KE")));container.append(button);
}
async function loadOverviewCommandCentre(){
 const actionUpdated=$("iaActionUpdated");
 document.querySelectorAll("[data-action-module]").forEach(el=>{const key=el.dataset.actionModule;el.hidden=!!key&&!state.modules.has(key);});
 const safeCount=async(table,filters={})=>{try{return await count(table,filters);}catch(e){console.warn("[Dashboard action count]",table,e.message);return null;}};
 const [pendingStudents,pendingAdmissions]=await Promise.all([
  safeCount("consolidated_user_profiles_table",{role:"student",status:"pending"}),
  (async()=>{try{const manual=await countIn("institution_admissions","status",["pending","submitted","under_review","awaiting_review","in_review"]);const online=await state.db.from("consolidated_user_profiles_table").select("id",{count:"exact",head:true}).eq("institution_id",state.institutionId).eq("role","student").ilike("student_type","new").in("status",APPLICANT_STATUSES.filter(x=>x!=="rejected"));if(online.error)throw online.error;return manual+(online.count||0);}catch(e){console.warn("[Dashboard admissions]",e.message);return null;}})()
 ]);
 const setMetric=(id,value)=>{const el=$(id);if(el)el.textContent=value===null?"Unavailable":Number(value).toLocaleString("en-KE");};
 setMetric("iaActionStudentsCount",pendingStudents);setMetric("iaActionAdmissionsCount",pendingAdmissions);
 setText("iaActionStudents",pendingStudents===null?"Approval count unavailable":pendingStudents+" accounts awaiting approval");
 setText("iaActionAdmissions",pendingAdmissions===null?"Review count unavailable":pendingAdmissions+" applications awaiting review");
 if(state.modules.has("finance")){
  const finance=$("iaFinanceSnapshot");if(finance)finance.hidden=false;
  try{
   const rows=[];const pageSize=1000;
   for(let offset=0;;offset+=pageSize){
    const r=await state.db.from("finance_student_accounts").select("student_id,student_name,program,total_due,total_fees_due,total_paid,balance,outstanding").eq("institution_id",state.institutionId).range(offset,offset+pageSize-1);
    if(r.error)throw r.error;
    const page=r.data||[];rows.push(...page);if(page.length<pageSize)break;
   }
   const amounts=x=>{const due=Number(x.total_fees_due)>0?Number(x.total_fees_due):Number(x.total_due)||0,paid=Number(x.total_paid)||0,raw=x.balance??x.outstanding,bal=raw!==null&&raw!==undefined&&Number.isFinite(Number(raw))?Math.max(Number(raw),0):Math.max(due-paid,0);return{due,paid,balance:bal};};
   const totals=rows.reduce((o,x)=>{const a=amounts(x);o.due+=a.due;o.paid+=a.paid;o.balance+=a.balance;if(a.balance>0)o.accounts++;return o;},{due:0,paid:0,balance:0,accounts:0});
   setText("iaDashFeesDue",dashMoney(totals.due));setText("iaDashFeesPaid",dashMoney(totals.paid));setText("iaDashFeesBalance",dashMoney(totals.balance));
   const rate=totals.due>0?Math.max(0,Math.min(100,totals.paid/totals.due*100)):0;
   setText("iaFinanceCollectionRate",totals.due>0?rate.toFixed(1)+"%":"—");
   const gauge=$("iaFinanceGauge"),progress=$("iaFinanceProgress");if(gauge)gauge.style.setProperty("--collection",(rate*3.6)+"deg");if(progress)progress.style.width=rate+"%";
   setText("iaFinanceAccountsLabel",rows.length+" fee accounts · "+totals.accounts+" with a balance");
   const programMap=new Map();rows.forEach(x=>{const key=x.program||"Unassigned";const a=amounts(x),v=programMap.get(key)||{count:0,due:0,paid:0,balance:0};v.count++;v.due+=a.due;v.paid+=a.paid;v.balance+=a.balance;programMap.set(key,v);});
   const programHost=$("iaFinanceProgrammeRows");if(programHost){programHost.replaceChildren();[...programMap.entries()].sort((a,b)=>b[1].balance-a[1].balance).slice(0,4).forEach(([name,v])=>{const row=document.createElement("div");row.className="ia-finance-program-row";const label=document.createElement("b");label.textContent=name+" · "+v.count;const owing=document.createElement("strong");owing.textContent=dashMoney(v.balance);const collected=document.createElement("span");const bar=document.createElement("i");bar.style.width=(v.due>0?Math.max(0,Math.min(100,v.paid/v.due*100)):0)+"%";const pct=document.createElement("small");pct.textContent=(v.due>0?v.paid/v.due*100:0).toFixed(1)+"%";collected.append(bar,pct);row.append(label,owing,collected);programHost.append(row);});if(!programMap.size)programHost.textContent="No programme finance accounts available.";}
   const payHost=$("iaFinanceLatestPayments");if(payHost){payHost.replaceChildren();const ids=[...new Set(rows.map(x=>x.student_id).filter(Boolean))];if(ids.length){const pay=await state.db.from("finance_payments").select("id,student_id,student_name,amount,payment_date,created_at,receipt_number,reference_number,period,status").eq("institution_id",state.institutionId).in("student_id",ids).order("payment_date",{ascending:false}).limit(3);if(pay.error)throw pay.error;(pay.data||[]).forEach(x=>{const row=document.createElement("div");row.className="ia-finance-payment-row";const icon=document.createElement("span");icon.className="ia-finance-payment-icon";icon.innerHTML='<i class="fa-solid fa-wallet"></i>';const copy=document.createElement("span");const name=document.createElement("b");name.textContent=x.student_name||rows.find(a=>String(a.student_id)===String(x.student_id))?.student_name||"Student";const meta=document.createElement("small");meta.textContent=[x.receipt_number||x.reference_number,x.period,x.payment_date||x.created_at].filter(Boolean).join(" · ");copy.append(name,meta);const amount=document.createElement("strong");amount.textContent="+"+dashMoney(Number(x.amount)||0);row.append(icon,copy,amount);payHost.append(row);});}if(!payHost.children.length)payHost.textContent="No recent payment records available.";}
   setText("iaFinanceSnapshotStatus","Live institution-scoped finance records · updated "+dashboardTimestamp());
  }catch(e){console.warn("[Dashboard finance snapshot]",e);setText("iaFinanceSnapshotStatus","Finance summary unavailable: "+e.message);}
 }else{const finance=$("iaFinanceSnapshot");if(finance)finance.hidden=true;}
 const marksBase=()=>state.db.from("student_marks").select("id",{count:"exact",head:true}).eq("institution_id",state.institutionId);
 const [marksTotalResult,publishedResult,approvalResult,pendingMarksResult,incompleteResult,queueResult]=await Promise.all([
  marksBase(),
  marksBase().eq("published",true).ilike("approval_status","approved"),
  marksBase().eq("published",false).in("approval_status",["pending","submitted","awaiting_approval","Pending"]),
  marksBase().eq("published",false).ilike("approval_status","approved").not("final_score","is",null).not("grade","is",null).not("subject_name","ilike","Select course / unit"),
  marksBase().eq("published",false).ilike("approval_status","approved").or("final_score.is.null,grade.is.null,subject_name.ilike.Select course / unit"),
  state.db.from("student_marks").select("subject_name,assessment_type,approval_status,published,program,academic_year,final_score,grade").eq("institution_id",state.institutionId).eq("published",false).order("created_at",{ascending:false}).limit(5000)
 ]);
 const marksTotal=marksTotalResult.error?null:(marksTotalResult.count||0),published=publishedResult.error?null:(publishedResult.count||0);
 const awaitingApproval=approvalResult.error?null:(approvalResult.count||0),pendingMarks=pendingMarksResult.error?null:(pendingMarksResult.count||0),incompleteMarks=incompleteResult.error?null:(incompleteResult.count||0);
 setMetric("iaDashMarksTotal",marksTotal);setMetric("iaDashMarksPublished",published);setMetric("iaDashMarksAwaitingApproval",awaitingApproval);setMetric("iaDashMarksPending",pendingMarks);setMetric("iaDashMarksIncomplete",incompleteMarks);
 const notPublished=marksTotal===null||published===null?null:Math.max(0,marksTotal-published);
 const pct=marksTotal>0&&published!==null?Math.min(100,Math.max(0,published/marksTotal*100)):0;
 setText("iaDashPublicationPercent",marksTotal===null||published===null?"—":pct.toFixed(1)+"%");
 setText("iaDashPublicationCaption",marksTotal===null||published===null?"Publication data is unavailable":published+" of "+marksTotal+" marks records published");
 setText("iaDashPublicationPublished",published===null?"—":published.toLocaleString("en-KE"));
 setText("iaDashPublicationWaiting",notPublished===null?"—":notPublished.toLocaleString("en-KE"));
 const bar=$("iaDashPublicationBar"),track=$("iaDashPublicationTrack");if(bar)bar.style.width=pct+"%";if(track)track.setAttribute("aria-valuenow",String(Math.round(pct)));
 const queue=$("iaDashAssessmentRows");
 if(queue){
  queue.replaceChildren();
  if(queueResult.error){queue.append(dashNode("div","ia-empty","Assessment breakdown is unavailable: "+queueResult.error.message));}
  else{
   const groups=new Map();
   (queueResult.data||[]).forEach(row=>{
    const name=String(row.subject_name||row.assessment_type||"Unspecified assessment").trim()||"Unspecified assessment";
    const item=groups.get(name)||{name,total:0,approval:0,ready:0,incomplete:0};
    item.total++;
    const status=String(row.approval_status||"").trim().toLowerCase();
    const complete=row.final_score!==null&&row.final_score!==undefined&&String(row.grade||"").trim()!==""&&!["select course / unit","select unit","select subject"].includes(name.toLowerCase());
    if(["pending","submitted","awaiting_approval"].includes(status))item.approval++;
    else if(status==="approved"&&complete)item.ready++;
    else item.incomplete++;
    groups.set(name,item);
   });
   const ranked=[...groups.values()].sort((x,y)=>(y.approval+y.ready)-(x.approval+x.ready)).slice(0,5);
   if(!ranked.length)queue.append(dashNode("div","ia-empty","No unpublished assessment marks are currently recorded."));
   ranked.forEach(item=>{
    const row=dashNode("div","ia-assessment-row"),copy=dashNode("div","ia-assessment-copy");
    copy.append(dashNode("b","",item.name),dashNode("small","",item.approval+" awaiting approval · "+item.ready+" ready for publication · "+item.incomplete+" incomplete / review"));
    const count=dashNode("strong","ia-assessment-count",String(item.total));
    const action=dashNode("button","ia-assessment-review","Review");action.type="button";action.dataset.openView="marks-approval";action.dataset.assessmentName=item.name;action.setAttribute("aria-label","Review marks for "+item.name);
    row.append(copy,count,action);queue.append(row);
   });
  }
 }
 const academicErrors=[marksTotalResult.error,publishedResult.error,approvalResult.error,pendingMarksResult.error,incompleteResult.error].filter(Boolean);
 setText("iaAcademicPulseStatus",academicErrors.length?"Some academic metrics are unavailable: "+academicErrors.map(e=>e.message).join(" · "):"Live institution-scoped marks and publication records · "+(incompleteMarks||0)+" approved record(s) require completion/review · updated "+dashboardTimestamp());
 if(actionUpdated)actionUpdated.textContent="Updated "+dashboardTimestamp();
}
async function loadOverviewUpcoming(){
 const list=$("iaUpcomingList");if(!list)return;list.replaceChildren();
 const today=new Date();today.setHours(0,0,0,0);const items=[];
 try{
  const r=await state.db.from("exams").select("id,title,exam_name,course_name,target_program,program_type,block,exam_date,approval_status,status,is_published").eq("institution_id",state.institutionId).not("exam_date","is",null).order("exam_date",{ascending:true}).limit(100);
  if(r.error)throw r.error;
  (r.data||[]).forEach(x=>{const d=new Date(x.exam_date);if(!Number.isNaN(d.getTime())&&d>=today)items.push({date:d,title:x.title||x.exam_name||x.course_name||"Examination",detail:[x.target_program||x.program_type,x.block,x.status||x.approval_status].filter(Boolean).join(" · "),view:"exams",kind:"Examination"});});
 }catch(e){console.warn("[Dashboard upcoming exams]",e.message);}
 if(state.modules.has("timetable")){
  try{
   const r=await state.db.from("institution_timetable_entries").select("id,session_title,session_date,start_time,end_time,programme,block,course_name,lecturer_name,venue").eq("institution_id",state.institutionId).eq("publication_status","published").gte("session_date",today.toISOString().slice(0,10)).order("session_date",{ascending:true}).order("start_time",{ascending:true}).limit(500);
   if(r.error)throw r.error;
   (r.data||[]).forEach(x=>{const raw=x.session_date;if(!raw)return;const d=new Date(raw);if(Number.isNaN(d.getTime())||d<today)return;items.push({date:d,title:x.course_name||x.session_title||"Timetable class",detail:[x.programme,x.block,(x.start_time||"").slice(0,5),x.venue].filter(Boolean).join(" · "),view:"timetable",kind:"Upcoming class"});});
  }catch(e){console.warn("[Dashboard upcoming timetable]",e.message);}
 }
 items.sort((a,b)=>a.date-b.date);
 items.slice(0,6).forEach(item=>{const row=dashNode("button","ia-upcoming-row");row.type="button";row.dataset.openView=item.view;const date=dashNode("span","ia-upcoming-date");date.append(dashNode("b","",item.date.toLocaleDateString("en-KE",{day:"2-digit"})),dashNode("small","",item.date.toLocaleDateString("en-KE",{month:"short"})));const copy=dashNode("span");copy.append(dashNode("b","",item.title),dashNode("small","",item.detail||item.kind));row.append(date,copy,dashNode("em","",item.kind));list.append(row);});
 if(!items.length)list.append(dashNode("div","ia-empty","No future examinations or timetable sessions were found in the available schedule records."));
 setText("iaUpcomingUpdated",items.length+" scheduled items");
}
async function loadOverviewRecentActivity(){
 const list=$("iaDashRecentActivity");if(!list)return;list.replaceChildren();
 try{
  const [p,a]=await Promise.all([
   state.db.from("platform_audit_logs").select("id,actor_user_id,action,entity_type,entity_id,details,created_at").eq("institution_id",state.institutionId).order("created_at",{ascending:false}).limit(20),
   state.db.from("audit_logs").select("id,action_type,module,target_table,target_id,description,details,user_email,actor_name,user_role,source,request_id,old_data,new_data,created_at").eq("institution_id",state.institutionId).order("created_at",{ascending:false}).limit(100)
  ]);
  if(p.error&&a.error)throw new Error(p.error.message+"; "+a.error.message);
  const raw=[...(p.data||[]),...(a.data||[])],groups=new Map(),standalone=[];
  raw.forEach(x=>{
   if(x.request_id&&x.source==="database_trigger"){if(!groups.has(x.request_id))groups.set(x.request_id,[]);groups.get(x.request_id).push(x);}
   else standalone.push(x);
  });
  const human=v=>String(v||"Institutional action").replace(/[_-]+/g," ").replace(/\\b\\w/g,ch=>ch.toUpperCase());
  const events=[...standalone,...[...groups.values()].map(rows=>{
   const tables=[...new Set(rows.map(x=>x.target_table||x.module).filter(Boolean))];
   const report=rows.find(x=>x.target_table==="session_reports");
   const primary=report||rows.find(x=>x.new_data?.student_name||x.old_data?.student_name)||rows[0];
   let action=human(primary.action||primary.action_type||primary.description);
   if(report){const before=String(report.old_data?.approval_status||"").toLowerCase(),after=String(report.new_data?.approval_status||"").toLowerCase();action=after==="approved"&&before!=="approved"?"Session report approved":after==="reversed"?"Session report reversed":after==="rejected"?"Session report rejected":"Session report updated";}
   const data=primary.new_data||primary.old_data||{},subject=data.student_name||data.full_name||data.email||"";
   const position=[data.academic_year,data.year_of_study,data.session||data.current_block].filter(Boolean).join(" · ");
   const changes=rows.flatMap(x=>{const old=x.old_data||{},next=x.new_data||{};return Object.keys(next).filter(k=>!["id","updated_at","created_at","institution_id","user_id","student_id"].includes(k)&&JSON.stringify(old[k])!==JSON.stringify(next[k])).slice(0,4).map(k=>human(k)+": "+String(old[k]??"—")+" → "+String(next[k]??"—"));}).slice(0,5);
   return {...primary,action,entity_type:tables.join(", "),entity_id:rows.length+" related updates",_summary:[subject,position,changes.join("; ")].filter(Boolean).join(" · "),_count:rows.length};
  })].sort((x,y)=>new Date(y.created_at)-new Date(x.created_at)).slice(0,10);
  events.forEach(x=>{
   const d=x.details&&typeof x.details==="object"?x.details:{};
   const action=x.action||human(x.action_type||x.description);
   const context=x._summary||[d.student_name||d.full_name||d.applicant_name||d.email||d.user_email||d.staff_name||d.institution_name||d.program_name||d.unit_name||d.title,d.role?"Role: "+d.role:d.role,d.decision?"Decision: "+human(d.decision):null,d.status?"Status: "+human(d.status):null,x.entity_type||x.target_table||x.module,x.entity_id||x.target_id?"Record "+String(x.entity_id||x.target_id).slice(0,8):null,x.actor_name||x.user_email].filter(Boolean).join(" · ");
   const row=dashNode("div","ia-recent-activity-row"),icon=dashNode("span","ia-activity-dot");icon.append(dashNode("i","fa-solid fa-clock-rotate-left"));
   const copy=dashNode("span");copy.append(dashNode("b","",action),dashNode("small","",context||"Institutional record updated"));
   const time=dashNode("time","",x.created_at?new Date(x.created_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short"}):"");
   row.append(icon,copy,time);list.append(row);
  });
  if(!events.length)list.append(dashNode("div","ia-empty","No institutional audit activity has been recorded yet."));
 }catch(e){console.warn("[Dashboard recent activity]",e.message);list.append(dashNode("div","ia-empty","Recent activity is unavailable. Open Institution Activity to inspect the audit log."));}
}

function renderInstitutionBriefing(){
 const host=$("iaAdminBriefingList");if(!host)return;
 host.replaceChildren();
 const read=id=>{const el=$(id);return el?String(el.textContent||"").trim():"";};
 const known=value=>value&&value!=="—"&&!value.includes("—")&&value!=="Unavailable"&&!/unavailable|loading/i.test(value);
 const add=(tone,icon,title,detail,view,label)=>{
  const item=dashNode("article","ia-briefing-item "+tone);
  const mark=dashNode("span","ia-briefing-icon");mark.append(dashNode("i","fa-solid "+icon));
  const copy=dashNode("div","ia-briefing-copy");copy.append(dashNode("b","",title),dashNode("p","",detail));
  const action=dashNode("button","ia-briefing-link",label||"Open");action.type="button";action.dataset.openView=view;
  item.append(mark,copy,action);host.append(item);
 };
 let generated=0;
 const approvals=read("iaActionStudentsCount");
 if(known(approvals)){const n=Number(approvals.replace(/,/g,""));add(n>0?"warning":"positive","fa-user-clock",n>0?n.toLocaleString("en-KE")+" student approvals pending":"Student approvals up to date",n>0?"Student accounts are waiting for institutional review.":"No pending student approvals are currently reported.","user-management","Review students");generated++;}
 const admissions=read("iaActionAdmissionsCount");
 if(known(admissions)){const n=Number(admissions.replace(/,/g,""));add(n>0?"warning":"positive","fa-file-circle-question",n>0?n.toLocaleString("en-KE")+" admissions to review":"Admissions queue clear",n>0?"Applications are awaiting an admissions decision.":"No applications are currently awaiting review.","admissions","Open admissions");generated++;}
 const marks=read("iaDashMarksPending");
 if(known(marks)){const n=Number(marks.replace(/,/g,""));add(n>0?"warning":"positive","fa-clipboard-check",n>0?n.toLocaleString("en-KE")+" marks awaiting publication":"Marks publication up to date",n>0?"Unpublished marks records may be holding back student results.":"No unpublished marks are currently reported.","marks-approval","Review marks");generated++;}
 const balance=read("iaDashFeesBalance"),accounts=read("iaDashFeesAccounts");
 if(known(balance)&&known(accounts)){const amount=Number(balance.replace(/[^0-9.-]/g,""))||0,n=Number(accounts.replace(/,/g,""))||0;add(amount>0?"warning":"positive","fa-wallet",amount>0?"Outstanding fees: "+balance:"Fee balances clear",amount>0?n.toLocaleString("en-KE")+" student accounts have outstanding balances.":"No outstanding student account balances are currently reported.","fee-governance","Open finance");generated++;}
 const upcoming=$("iaUpcomingList");
 const firstUpcoming=upcoming?.querySelector(".ia-upcoming-row");
 if(firstUpcoming){const title=firstUpcoming.querySelector("b")?.textContent||"Upcoming scheduled activity",detail=firstUpcoming.querySelector("small")?.textContent||"See the institutional schedule";add("info","fa-calendar-check","Next on the schedule: "+title,detail,"timetable","View schedule");generated++;}
 if(!generated)host.append(dashNode("div","ia-empty","Institutional insights are not available yet. Check the dashboard data connection and refresh."));
 const stamp=$("iaBriefingUpdated");if(stamp)stamp.textContent="Updated "+dashboardTimestamp();
}


function pulseCard(label,value,detail,icon,tone,view){
 const card=dashNode("button","ia-health-pulse-card "+tone);card.type="button";
 card.dataset.openView=view;
 card.setAttribute("aria-label",label+". "+(value===null||value===undefined?"Data unavailable":Number(value).toLocaleString("en-KE"))+". Open "+String(view||"")+" section");
 /* These cards are inserted after the dashboard's initial data-open-view
    listeners are bound, so each generated card needs its own click handler. */
 card.addEventListener("click",()=>{
  const target=String(card.dataset.openView||"").trim();
  if(!target||!$("view-"+target)){console.warn("[Institution dashboard] Pulse destination is unavailable:",target);return;}
  activate(target);closeMenu();loadView(target);
 });
 const mark=dashNode("span","ia-health-pulse-icon");mark.setAttribute("aria-hidden","true");mark.append(dashNode("i","fa-solid "+icon));
 const copy=dashNode("span","ia-health-pulse-copy");copy.append(dashNode("small","",label),dashNode("strong","",value===null||value===undefined?"—":Number(value).toLocaleString("en-KE")),dashNode("em","",detail));
 const arrow=dashNode("span","ia-health-pulse-arrow");arrow.setAttribute("aria-hidden","true");arrow.append(dashNode("i","fa-solid fa-arrow-up-right-from-square"));
 card.append(mark,copy,arrow);return card;
}
function renderHealthPulseTab(id,items,emptyText){
 const grid=$(id);if(!grid)return;grid.replaceChildren();
 if(!items.length){grid.append(dashNode("div","ia-empty",emptyText));return;}
 items.forEach(item=>grid.append(pulseCard(item.label,item.value,item.detail,item.icon,item.tone,item.view)));
}
async function loadHealthSchoolPulse(){
 const stamp=$("iaHealthPulseUpdated");
 const safeCount=async(table,filters={})=>{let q=state.db.from(table).select("id",{count:"exact",head:true}).eq("institution_id",state.institutionId);Object.entries(filters).forEach(([k,v])=>{q=v===null?q.is(k,null):Array.isArray(v)?q.in(k,v):q.eq(k,v);});const r=await q;if(r.error)throw r.error;return r.count||0;};
 const jobs=await Promise.allSettled([
  safeCount("institution_clinical_placements"),
  safeCount("clinical_hours_logs",{verified:true,deleted_at:null}),
  safeCount("clinical_supervision"),
  safeCount("clinical_supervision",{follow_up_required:true}),
  safeCount("student_marks",{published:false,approval_status:"approved"}),
  safeCount("student_marks",{published:true}),
  safeCount("institution_welfare_cases",{status:"open"}),
  safeCount("geo_attendance_logs",{session_type:"clinical"})
 ]);
 const val=i=>jobs[i].status==="fulfilled"?jobs[i].value:null;
 const clinical=[];
 if(state.modules.has("clinical_placements")){
  clinical.push({label:"Clinical placement records",value:val(0),detail:"Placement allocations on file",icon:"fa-hospital",tone:"teal",view:"placements"});
  clinical.push({label:"Verified clinical hour logs",value:val(1),detail:"Verified clinical learning records",icon:"fa-clock",tone:"blue",view:"placements"});
  clinical.push({label:"Clinical attendance check-ins",value:val(7),detail:"Clinical session attendance records",icon:"fa-calendar-check",tone:"green",view:"attendance"});
 }
 renderHealthPulseTab("iaPulseClinicalGrid",clinical,"Clinical placement module is not enabled or no placement data source is available.");
 const supervision=[];
 if(state.modules.has("clinical_placements")){
  supervision.push({label:"Clinical supervision records",value:val(2),detail:"Supervisor observations recorded",icon:"fa-user-doctor",tone:"violet",view:"placements"});
  supervision.push({label:"Supervision follow-ups",value:val(3),detail:"Records flagged for follow-up",icon:"fa-clipboard-check",tone:"amber",view:"placements"});
 }
 renderHealthPulseTab("iaPulseSupervisionGrid",supervision,"Clinical supervision module is not enabled.");
 const skills=$("iaPulseSkillsGrid");if(skills){skills.replaceChildren();skills.append(dashNode("div","ia-empty","No institution-scoped practical skills or competency assessment register is connected yet. This tab is reserved for OSCE, clinical skills checklists and competency sign-offs; no figures are fabricated."));}
 const academic=[];
 if(state.modules.has("marks_approval")||state.modules.has("published_marks")){
  academic.push({label:"Approved marks awaiting publication",value:val(4),detail:"Approved records not yet published",icon:"fa-hourglass-half",tone:"amber",view:"marks-approval"});
  academic.push({label:"Published marks records",value:val(5),detail:"Results already published",icon:"fa-check-circle",tone:"green",view:"published-marks"});
 }
 renderHealthPulseTab("iaPulseAcademicGrid",academic,"Marks workflow modules are not enabled.");
 const support=[];
 if(state.modules.has("student_welfare"))support.push({label:"Open student welfare cases",value:val(6),detail:"Cases with open status",icon:"fa-heart-pulse",tone:"rose",view:"welfare"});
 if(state.modules.has("attendance"))support.push({label:"Attendance records",value:$("statAttendance")?.textContent==="—"?null:Number(($("statAttendance")?.textContent||"").replace(/,/g,"")),detail:"Attendance activity records; not a risk rate",icon:"fa-calendar-check",tone:"blue",view:"attendance"});
 renderHealthPulseTab("iaPulseSupportGrid",support,"Student support and attendance modules are not enabled.");
 const failures=jobs.filter(x=>x.status==="rejected").length;
 if(stamp)stamp.textContent="Updated "+dashboardTimestamp()+(failures?" · "+failures+" data sources unavailable":"");
}
function bindHealthPulseTabs(){
 document.querySelectorAll("[data-pulse-tab]").forEach(button=>{
  if(button.dataset.bound==="true")return;button.dataset.bound="true";
  button.addEventListener("click",()=>{
   const target=button.dataset.pulseTab;
   document.querySelectorAll("[data-pulse-tab]").forEach(b=>{const active=b===button;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active));});
   document.querySelectorAll("[data-pulse-panel]").forEach(panel=>{const active=panel.dataset.pulsePanel===target;panel.hidden=!active;panel.classList.toggle("active",active);});
  });
 });
}

async function loadDashboard(){
 // Render each core metric as soon as its own tenant-scoped query resolves.
 // Secondary analytics must never hold the primary dashboard cards hostage.
 const tasks=[
  ["students",()=>count("students")],["activeStudents",()=>countIn("students","status",["active","approved"])],
  ["pendingStudents",()=>count("consolidated_user_profiles_table",{role:"student",status:"pending"})],
  ["graduatedStudents",()=>count("students",{status:"graduated"})],["staff",()=>count("lecturers")],
  ["programs",()=>count("programs")],["exams",()=>count("exams")],["attendance",async()=>{const [legacy,geo]=await Promise.all([count("attendance"),count("geo_attendance_logs")]);return legacy+geo;}],
  ["results",()=>count("student_marks",{published:true})],["admissions",()=>count("institution_admissions")],
  ["hr",()=>count("institution_hr_records")],["timetable",()=>count("institution_timetable_entries")],
  ["placements",()=>count("institution_clinical_placements")],["research",()=>count("institution_research_projects")],
  ["welfare",()=>count("institution_welfare_cases")]
 ];
 const ids={students:"statStudents",activeStudents:"statActiveStudents",pendingStudents:"statPendingStudents",graduatedStudents:"statGraduatedStudents",staff:"statStaff",programs:"statPrograms",exams:"statExams",attendance:"statAttendance",results:"statResults",admissions:"statAdmissions",hr:"statHR",timetable:"statTimetable",placements:"statPlacements",research:"statResearch",welfare:"statWelfare"};
 const reportIds={students:"repStudents",activeStudents:null,pendingStudents:null,graduatedStudents:null,staff:"repStaff",programs:"repPrograms",exams:"repExams",attendance:"repAttendance",results:"repResults",admissions:"repAdmissions",hr:"repHR",timetable:"repTimetable",placements:"repPlacements",research:"repResearch",welfare:"repWelfare"};
 const dashboardPulseValues={};
 const metricJobs=tasks.map(async([key,query])=>{
  let value=null;
  try{value=await query();}catch(error){console.warn("[Institution dashboard] Metric unavailable:",key,error.message);}
  dashboardPulseValues[key]=value;
  const formatted=value===null?"—":Number(value).toLocaleString("en-KE");
  if($(ids[key]))$(ids[key]).textContent=formatted;
  if(reportIds[key]&&$(reportIds[key]))$(reportIds[key]).textContent=formatted;
  if(key==="students"&&$("iaStudentNavCount"))$("iaStudentNavCount").textContent=formatted;
 });
 const recentExamsJob=(async()=>{
  let exams=[];
  try{exams=await loadRows("exams","id,title,exam_name,course_name,target_program,program_type,block,exam_date,approval_status,is_published,status,created_at",6);}
  catch(error){console.warn("[Institution dashboard] Recent examinations unavailable:",error.message);}
  const recent=$("iaRecentExams");if(!recent)return;
  recent.replaceChildren();
  if(!exams.length){const emptyNode=document.createElement("div");emptyNode.className="ia-empty";emptyNode.textContent="No examination records are available yet.";recent.append(emptyNode);return;}
  exams.forEach(item=>{
   const box=document.createElement("div");box.className="ia-list-row";
   const left=document.createElement("div"),title=document.createElement("b"),detail=document.createElement("small");
   title.textContent=item.title||item.exam_name||item.course_name||"Examination";
   detail.textContent=[item.target_program||item.program_type,item.exam_date].filter(Boolean).join(" · ");
   left.append(title,detail);
   const tag=document.createElement("span");tag.className="ia-status";
   tag.textContent=item.is_published?"Published":statusLabel(item.approval_status||item.status);
   box.append(left,tag);recent.append(box);
  });
 })();
 const secondaryJobs=[
  ["student analytics",()=>loadStudentAnalytics()],
  ["health sciences pulse",()=>loadHealthSchoolPulse()],
  ["overview command centre",()=>loadOverviewCommandCentre()],
  ["upcoming schedule",()=>loadOverviewUpcoming()],
  ["recent activity",()=>loadOverviewRecentActivity()]
 ].map(async([label,job])=>{try{await job();}catch(error){console.warn("[Institution dashboard] "+label+" delayed:",error.message);}});
 bindHealthPulseTabs();
 // Secondary panels hydrate in the background and never delay dashboard completion.
 const secondaryReady=Promise.allSettled(secondaryJobs);
 await Promise.allSettled([...metricJobs,recentExamsJob]);
 // Health Sciences Pulse renders its own tenant-scoped panels in loadHealthSchoolPulse().
 // Do not call the removed renderHealthSchoolPulse() controller here.
 void secondaryReady.then(()=>renderInstitutionBriefing());
}
// Student directory is owned by User Management > Students; no duplicate loader here.
async function loadStaff(){
 // Bind controls before any network request so Refresh remains usable even if
 // the first directory request fails.
 if(!state.staffDirectoryBound){
  ["staffDirectorySearch","staffDirectoryDepartment","staffDirectoryProgram","staffDirectoryStatus"].forEach(id=>$(id)?.addEventListener(id==="staffDirectorySearch"?"input":"change",renderStaff));
  $("staffDirectoryRefresh")?.addEventListener("click",async()=>{
   const button=$("staffDirectoryRefresh");
   if(button){button.disabled=true;button.dataset.originalText=button.innerHTML;button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Refreshing…';}
   try{await loadStaff();message("Staff directory refreshed.");}
   catch(e){console.error("Staff directory refresh failed:",e);message("Unable to refresh staff: "+(e.message||"Please try again."),true);}
   finally{if(button){button.disabled=false;button.innerHTML=button.dataset.originalText||'<i class="fas fa-rotate"></i> Refresh';}}
  });
  $("staffDirectoryExport")?.addEventListener("click",exportStaffCsv);
  $("staffDirectoryAdd")?.addEventListener("click",openStaffAddModal);
  $("staffDirectoryClose")?.addEventListener("click",closeStaffAddModal);
  $("staffDirectoryCancel")?.addEventListener("click",closeStaffAddModal);
  $("staffDirectoryModal")?.addEventListener("click",event=>{if(event.target.id==="staffDirectoryModal")closeStaffAddModal();});
  $("staffDirectoryAddForm")?.addEventListener("submit",saveNewStaff);
  $("staffDirectoryEditClose")?.addEventListener("click",closeStaffEditModal);
  $("staffDirectoryEditCancel")?.addEventListener("click",closeStaffEditModal);
  $("staffDirectoryEditForm")?.addEventListener("submit",saveStaffEdit);
  $("staffDirectorySendReset")?.addEventListener("click",async()=>{
   const form=$("staffDirectoryEditForm"),button=$("staffDirectorySendReset"),status=$("staffDirectoryResetMessage");
   const userId=form?.dataset.userId||"",email=String(form?.elements.email?.value||"").trim();
   if(!userId){if(status)status.textContent="No linked Campus Nexus account. Invite or link an account before sending a reset.";return;}
   if(!email){if(status)status.textContent="Add an email address first.";return;}
   button.disabled=true;button.textContent="Sending…";if(status)status.textContent="";
   try{
    const result=await state.db.auth.resetPasswordForEmail(email,{redirectTo:"https://campusnexus.co.ke/admin-reset-password.html"});
    if(result.error)throw result.error;
    if(status)status.textContent="Password reset link accepted for delivery to "+email+".";
    button.textContent="Reset link sent";
   }catch(error){if(status)status.textContent=error.message||"Unable to send password reset link.";button.disabled=false;button.textContent="Send password reset link";}
  });
  $("staffDirectoryDocsClose")?.addEventListener("click",closeStaffDocsModal);
  state.staffDirectoryBound=true;
 }
 const result=await state.db.rpc("institution_admin_list_staff",{p_institution_id:state.institutionId});
 if(result.error)throw result.error;
 state.rows.staff=(Array.isArray(result.data)?result.data:[]).map(row=>({
  ...row,
  portalProfile:row.portal_user_id?{
   user_id:row.portal_user_id,
   role:row.portal_role,
   role_id:row.portal_role_id,
   status:row.portal_status,
   login_enabled:row.portal_login_enabled,
   institution_id:row.portal_institution_id
  }:null
 }));
 renderStaff();
}

async function openStaffEditModal(person){
 const modal=$("staffDirectoryEditModal"),form=$("staffDirectoryEditForm"),note=$("staffDirectoryEditMessage");
 if(!modal||!form)return;
 form.reset();if(note)note.textContent="";
 let profile={...(person.portalProfile||{})};
 if(profile.user_id){
  if(note)note.textContent="Loading linked user profile…";
  const lookup=await state.db.from("consolidated_user_profiles_table")
   .select("user_id,full_name,email,phone,alt_phone,gender,date_of_birth,national_id,address,guardian_name,guardian_phone,parent_email,parent_address,staff_id,program,program_type,department,employment_date,doc_id,qualifications,specialization,professional_bio,role,status,login_enabled")
   .eq("user_id",profile.user_id).eq("institution_id",state.institutionId).maybeSingle();
  if(lookup.error){if(note)note.textContent="Unable to load the linked user profile: "+lookup.error.message;return;}
  profile={...profile,...(lookup.data||{})};
 }
 if(note)note.textContent="";
 const nameParts=String(profile.full_name||[person.first_name,person.other_names].filter(Boolean).join(" ")).trim().split(/\s+/);
 const fields={
  staff_id:person.id,staff_id_display:person.id,title:person.title||"",first_name:person.first_name||nameParts[0]||"",
  other_names:person.other_names||nameParts.slice(1).join(" "),department:person.department||profile.department||"",
  designation:person.designation||"",email:person.email||profile.email||"",phone:person.phone||profile.phone||"",
  program:person.program||profile.program||"",status:person.status||"active",employment_date:profile.employment_date||"",
  alt_phone:profile.alt_phone||"",gender:profile.gender||"",date_of_birth:profile.date_of_birth||"",
  national_id:profile.national_id||"",address:profile.address||"",guardian_name:profile.guardian_name||"",
  guardian_phone:profile.guardian_phone||"",parent_email:profile.parent_email||"",parent_address:profile.parent_address||"",
  program_type:profile.program_type||"",specialization:profile.specialization||"",qualifications:profile.qualifications||"",
  doc_id:profile.doc_id||"",professional_bio:profile.professional_bio||"",
  login_enabled:profile.login_enabled===false?"false":"true",portal_role_display:profile.role||profile.role_id||"No linked account"
 };
 Object.entries(fields).forEach(([key,value])=>{const control=form.elements[key];if(control)control.value=control.type==="date"&&value?String(value).slice(0,10):String(value??"");});
 const editSections=[...form.querySelectorAll(".staff-edit-section")];
 let tabNav=form.querySelector(".staff-edit-tabs");
 if(tabNav)tabNav.remove();
 tabNav=document.createElement("nav");tabNav.className="staff-edit-tabs";tabNav.setAttribute("aria-label","Staff profile sections");
 const tabNames=["Employment","Personal & Contact","Guardian","Professional","Login Access"];
 editSections.forEach((panel,index)=>{
  panel.hidden=index!==0;
  const tab=document.createElement("button");tab.type="button";tab.className="staff-edit-tab";
  tab.textContent=tabNames[index]||("Section "+(index+1));tab.setAttribute("aria-selected",String(index===0));
  tab.addEventListener("click",()=>{
   editSections.forEach((item,i)=>item.hidden=i!==index);
   tabNav.querySelectorAll(".staff-edit-tab").forEach((item,i)=>item.setAttribute("aria-selected",String(i===index)));
  });
  tabNav.append(tab);
 });
 editSections[0]?.before(tabNav);
 form.dataset.userId=profile.user_id||"";
 form.dataset.originalEmail=String(person.email||profile.email||"").trim().toLowerCase();
 const portalNote=$("staffEditPortalNotice");
 if(portalNote)portalNote.textContent=profile.user_id
  ?"Extended personal, professional and login access settings will be saved to this linked Campus Nexus user profile."
  :"This staff record has no linked Campus Nexus account. Only employment information can be saved here; invite or link an account to manage login access."; 
 const resetButton=$("staffDirectorySendReset");if(resetButton)resetButton.disabled=!profile.user_id;
 modal.hidden=false;modal.style.display="flex";
}
function closeStaffEditModal(){const modal=$("staffDirectoryEditModal");if(modal){modal.hidden=true;modal.style.display="none";}}
async function saveStaffEdit(event){
 event.preventDefault();
 const form=event.currentTarget,button=$("staffDirectoryEditSave"),note=$("staffDirectoryEditMessage");
 const v=Object.fromEntries(new FormData(form).entries());
 if(!v.first_name?.trim()||!v.department?.trim()||!v.email?.trim()||!v.phone?.trim()){if(note)note.textContent="Complete all required fields.";return;}
 button.disabled=true;button.textContent="Saving…";if(note)note.textContent="";
 try{
  const userId=form.dataset.userId||"";
  const result=await state.db.rpc("institution_admin_update_staff",{
   p_staff_id:v.staff_id,p_user_id:userId||null,p_title:v.title||null,
   p_first_name:v.first_name.trim(),p_other_names:v.other_names||null,p_department:v.department.trim(),
   p_designation:v.designation||null,p_email:v.email.trim().toLowerCase(),p_phone:v.phone.trim(),
   p_program:v.program||null,p_status:v.status||"active"
  });
  if(result.error)throw result.error;
  if(!result.data?.success)throw new Error("The server did not confirm the employment record update.");
  let profileNotice="";
  if(userId){
   const profilePayload={
    full_name:[v.first_name,v.other_names].filter(Boolean).join(" ").trim(),
    phone:v.phone.trim(),alt_phone:v.alt_phone||null,gender:v.gender||null,
    date_of_birth:v.date_of_birth||null,national_id:v.national_id||null,address:v.address||null,
    guardian_name:v.guardian_name||null,guardian_phone:v.guardian_phone||null,
    parent_email:v.parent_email||null,parent_address:v.parent_address||null,
    staff_id:v.staff_id,program:v.program||null,program_type:v.program_type||null,
    department:v.department.trim(),employment_date:v.employment_date||null,
    doc_id:v.doc_id||null,qualifications:v.qualifications||null,
    specialization:v.specialization||null,professional_bio:v.professional_bio||null,
    login_enabled:v.login_enabled==="true",
    updated_at:new Date().toISOString()
   };
   const update=await state.db.from("consolidated_user_profiles_table").update(profilePayload)
    .eq("user_id",userId).eq("institution_id",state.institutionId).select("user_id");
   if(update.error)throw update.error;
   if(!update.data?.length)throw new Error("Employment details were saved, but the linked Campus Nexus profile update was not confirmed. Refresh and check the account permissions.");
   const oldEmail=String(form.dataset.originalEmail||"").trim().toLowerCase();
   const newEmail=String(v.email||"").trim().toLowerCase();
   if(newEmail&&oldEmail&&newEmail!==oldEmail){
    const session=await state.db.auth.getSession();
    if(session.error||!session.data?.session)throw new Error("Profile details were saved, but the login email could not be updated because the session expired.");
    const response=await fetch("https://irahplkvocaakjxuisto.supabase.co/functions/v1/admin-update-institution-user-email",{
     method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.data.session.access_token},
     body:JSON.stringify({userId,newEmail})
    });
    const emailResult=await response.json();
    if(!response.ok)profileNotice=" The staff record was saved, but the login email could not be changed: "+(emailResult.error||"email update failed")+".";
   }
  }
  closeStaffEditModal();message("Staff details updated successfully."+profileNotice,!!profileNotice);await loadStaff();
 }catch(error){console.error("Staff update failed:",error);if(note)note.textContent=error.message||"Unable to update staff details.";}
 finally{button.disabled=false;button.textContent="Save changes";}
}
function closeStaffDocsModal(){const modal=$("staffDirectoryDocsModal");if(modal){modal.hidden=true;modal.style.display="none";}}
async function openStaffDocsModal(person){
 const modal=$("staffDirectoryDocsModal"),list=$("staffDirectoryDocsList");
 if(!person.portalProfile?.user_id){message("This staff member has no linked portal account for document access.",true);return;}
 $("staffDirectoryDocsTitle").textContent="Documents · "+[person.first_name,person.other_names].filter(Boolean).join(" ");
 $("staffDirectoryDocsSubtitle").textContent=person.email||"";
 list.replaceChildren();
 const loading=document.createElement("p");loading.textContent="Loading secure documents…";list.append(loading);
 modal.hidden=false;modal.style.display="flex";
 try{
  const result=await state.db.rpc("institution_admin_list_staff_documents",{p_user_id:person.portalProfile.user_id});
  if(result.error)throw result.error;
  const docs=Array.isArray(result.data)?result.data:[];
  list.replaceChildren();
  if(!docs.length){const empty=document.createElement("p");empty.textContent="No staff documents have been uploaded.";empty.style.color="#64748b";list.append(empty);return;}
  docs.forEach(doc=>{
   const card=document.createElement("div");card.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px;border:1px solid #e2e8f0;border-radius:12px;flex-wrap:wrap";
   const info=document.createElement("div");info.style.minWidth="0";
   const title=document.createElement("strong");title.textContent=String(doc.document_type||"Document").replace(/_/g," ").replace(/\\b\\w/g,c=>c.toUpperCase());title.style.display="block";
   const meta=document.createElement("small");meta.textContent=(doc.file_name||"File")+" · "+new Date(doc.uploaded_at).toLocaleDateString()+" · "+Math.round(Number(doc.file_size||0)/1024)+" KB";meta.style.color="#64748b";
   info.append(title,meta);
   const view=document.createElement("button");view.type="button";view.className="btn-action";view.textContent="View";view.style.cssText="background:#0f766e;color:white;border:0;border-radius:8px;padding:8px 12px";
   view.addEventListener("click",()=>viewStaffDocument(doc,view));
   card.append(info,view);list.append(card);
  });
 }catch(error){console.error("Staff documents failed to load:",error);list.replaceChildren();const err=document.createElement("p");err.textContent="Unable to load documents: "+(error.message||"Unknown error");err.style.color="#b91c1c";list.append(err);}
}
async function viewStaffDocument(doc,button){
 const preview=window.open("about:blank","_blank");
 button.disabled=true;button.textContent="Opening…";
 try{
  const audit=await state.db.rpc("staff_profile_log_document_access",{p_document_id:doc.id,p_action:"view"});
  if(audit.error)throw audit.error;
  const signed=await state.db.storage.from("staff-profile-vault").createSignedUrl(doc.storage_path,90);
  if(signed.error)throw signed.error;
  if(!signed.data?.signedUrl)throw new Error("Secure document link could not be created.");
  if(preview)preview.location.href=signed.data.signedUrl;
  else{const a=document.createElement("a");a.href=signed.data.signedUrl;a.target="_blank";a.rel="noopener";a.click();}
 }catch(error){if(preview)preview.close();message("Unable to open staff document: "+(error.message||"Unknown error"),true);}
 finally{button.disabled=false;button.textContent="View";}
}
function openStaffAddModal(){
 const modal=$("staffDirectoryModal"),form=$("staffDirectoryAddForm"),note=$("staffDirectoryFormMessage");
 if(!modal||!form)return;
 form.reset();if(note)note.textContent="";
 modal.hidden=false;modal.style.display="flex";
 $("staffDirectoryAdd")?.setAttribute("aria-expanded","true");
 form.querySelector('[name="first_name"]')?.focus();
}
function closeStaffAddModal(){
 const modal=$("staffDirectoryModal");if(!modal)return;
 modal.hidden=true;modal.style.display="none";
 $("staffDirectoryAdd")?.setAttribute("aria-expanded","false");
}
async function saveNewStaff(event){
 event.preventDefault();
 const form=event.currentTarget,button=$("staffDirectorySave"),note=$("staffDirectoryFormMessage");
 if(!form||!button)return;
 const values=Object.fromEntries(new FormData(form).entries());
 const required=["first_name","department","email","phone"];
 for(const key of required){if(!String(values[key]||"").trim()){if(note)note.textContent="Please complete all required fields.";form.elements[key]?.focus();return;}}
 button.disabled=true;button.textContent="Saving…";if(note)note.textContent="";
 try{
  const {data:result,error}=await state.db.functions.invoke("institution-admin-add-staff-user",{
   body:{
    staff_id:String(values.staff_id||"").trim()||null,
    title:String(values.title||"").trim()||null,
    first_name:String(values.first_name||"").trim(),
    other_names:String(values.other_names||"").trim()||null,
    department:String(values.department||"").trim(),
    designation:String(values.designation||"").trim()||null,
    role:String(values.role||"staff").trim().toLowerCase(),
    email:String(values.email||"").trim().toLowerCase(),
    phone:String(values.phone||"").trim(),
    program:String(values.program||"").trim()||null,
    employment_date:values.employment_date||null,
    status:values.status||"active",
    alt_phone:String(values.alt_phone||"").trim()||null,
    gender:String(values.gender||"").trim()||null,
    date_of_birth:values.date_of_birth||null,
    national_id:String(values.national_id||"").trim()||null,
    address:String(values.address||"").trim()||null,
    guardian_name:String(values.guardian_name||"").trim()||null,
    guardian_phone:String(values.guardian_phone||"").trim()||null,
    parent_email:String(values.parent_email||"").trim()||null,
    parent_address:String(values.parent_address||"").trim()||null,
    program_type:String(values.program_type||"").trim()||null,
    specialization:String(values.specialization||"").trim()||null,
    qualifications:String(values.qualifications||"").trim()||null,
    professional_bio:String(values.professional_bio||"").trim()||null,
    doc_id:String(values.doc_id||"").trim()||null
   }
  });
  if(error)throw error;
  if(!result?.success)throw new Error(result?.error||"The server did not confirm staff and account creation.");
  message("Staff record created. Campus Nexus invitation sent to "+result.email+". Staff ID: "+result.staff_id+". They must accept the email invitation to set their password.");
  form.reset();closeStaffAddModal();
  await loadStaff();
 }catch(error){
  console.error("Add staff failed:",error);
  if(note)note.textContent=error.message||"Unable to save this staff record.";
  else message("Unable to add staff: "+(error.message||"Unknown error"),true);
 }finally{
  button.disabled=false;button.innerHTML='<i class="fas fa-user-plus"></i> Save Staff';
 }
}
function viewStaffProfile(x){
 if(!window.CampusUserProfile){message("The profile viewer is still loading. Try again.",true);return;}
 const profile=x.portalProfile;
 window.CampusUserProfile.open({user_id:profile?.user_id||null,staff_record_id:x.id,staff_id:x.id,full_name:[x.title,x.first_name,x.other_names].filter(Boolean).join(" "),email:x.email,phone:x.phone,department:x.department,program:x.program,designation:x.designation,role:profile?.role||profile?.role_id||"staff",status:x.status,login_enabled:profile?profile.login_enabled:false})
  .catch(error=>message("Unable to open the profile: "+(error.message||"Unknown error"),true));
}
function renderStaff(){
 const search=String($("staffDirectorySearch")?.value||"").trim().toLowerCase();
 const department=$("staffDirectoryDepartment")?.value||"all";
 const program=$("staffDirectoryProgram")?.value||"all";
 const status=$("staffDirectoryStatus")?.value||"all";
 const departments=[...new Set((state.rows.staff||[]).map(x=>x.department).filter(Boolean))].sort();
 const deptSelect=$("staffDirectoryDepartment");
 if(deptSelect){
  const current=department;deptSelect.replaceChildren(new Option("All departments","all"));
  departments.forEach(d=>deptSelect.add(new Option(d,d)));
  deptSelect.value=departments.includes(current)?current:"all";
 }
 const data=(state.rows.staff||[]).filter(x=>{
  const name=[x.title,x.first_name,x.other_names].filter(Boolean).join(" ");
  const haystack=[name,x.id,x.email,x.phone,x.department,x.designation].map(v=>String(v||"")).join(" ").toLowerCase();
  const normalizedStatus=String(x.status||"inactive").toLowerCase();
  return (!search||haystack.includes(search))&&(department==="all"||x.department===department)&&(program==="all"||(x.program||"KRCHN")===program)&&(status==="all"||(status==="active"?["active","approved"].includes(normalizedStatus):!["active","approved"].includes(normalizedStatus)));
 });
 const body=$("staffDirectoryBody");
 if(body){
  body.replaceChildren();
  if(!data.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=10;td.className="staff-directory-empty";td.textContent=(state.rows.staff||[]).length?"No staff match these filters.":"No staff records are available.";tr.append(td);body.append(tr);}
  else data.forEach(x=>{
   const tr=document.createElement("tr"),name=[x.title,x.first_name,x.other_names].filter(Boolean).join(" ")||"—";
   [name,x.id,x.department,x.designation].forEach(v=>cell(tr,v||"—"));
   const roleCell=document.createElement("td"),profile=x.portalProfile;
   if(profile?.user_id&&String(profile.institution_id)===String(state.institutionId)){
    const roleSelect=document.createElement("select");
    roleSelect.className="staff-directory-role-select";
    roleSelect.setAttribute("aria-label","Portal role for "+name);
    const currentRole=String(profile.role||profile.role_id||"staff").toLowerCase();
    const roleChoices=[["staff","Staff"],["lecturer","Lecturer"],["hod","Head of Department (HOD)"],["finance_officer","Finance Officer"],["registrar","Registrar"]];
    if(!roleChoices.some(([value])=>value===currentRole))roleChoices.push([currentRole,currentRole.replace(/[_-]/g," ")+" (current)"]);
    roleChoices.forEach(([value,title])=>{const option=document.createElement("option");option.value=value;option.textContent=title;option.selected=value===currentRole;roleSelect.append(option);});
    roleSelect.addEventListener("change",async()=>{
     const nextRole=roleSelect.value,previousRole=currentRole;
     if(nextRole===previousRole)return;
     if(!window.confirm("Change "+name+"'s Campus Nexus portal role to "+roleSelect.options[roleSelect.selectedIndex].text+"?")){roleSelect.value=previousRole;return;}
     roleSelect.disabled=true;roleSelect.classList.add("is-saving");
     try{
      const result=await state.db.from("consolidated_user_profiles_table")
       .update({role:nextRole,updated_at:new Date().toISOString()})
       .eq("user_id",profile.user_id).eq("institution_id",state.institutionId).select("user_id,role");
      if(result.error)throw result.error;
      if(!result.data?.length)throw new Error("The role change was not confirmed. Check institution permissions.");
      profile.role=nextRole;profile.role_id=nextRole;roleSelect.classList.remove("is-saving");roleSelect.classList.add("is-saved");
      message("Portal role updated for "+name+".");
      renderStaff();
     }catch(error){roleSelect.value=previousRole;roleSelect.classList.remove("is-saving");message("Unable to change portal role: "+(error.message||"Unknown error"),true);}
     finally{roleSelect.disabled=false;}
    });
    roleCell.append(roleSelect);
   }else{
    const noAccount=document.createElement("span");noAccount.className="staff-directory-status is-inactive";noAccount.textContent="No portal account";roleCell.append(noAccount);
   }
   tr.append(roleCell);
   [x.email,x.phone].forEach(v=>cell(tr,v||"—"));
   const statusCell=document.createElement("td"),badge=document.createElement("span"),active=["active","approved"].includes(String(x.status||"").toLowerCase());
   badge.className="staff-directory-status "+(active?"is-active":"is-inactive");badge.textContent=active?"Active":statusLabel(x.status);statusCell.append(badge);tr.append(statusCell);
   const accessCell=document.createElement("td"),accessBadge=document.createElement("span");
   accessBadge.className="staff-directory-status "+(profile&&profile.login_enabled!==false?"is-active":"is-inactive");
   accessBadge.textContent=profile?(profile.login_enabled===false?"Login disabled":String(profile.role||profile.role_id||"Account").replace(/[_-]/g," ")):"No portal account";
   accessCell.append(accessBadge);
   const assign=document.createElement("button");assign.type="button";assign.className="btn-action";assign.style.cssText="margin-left:8px;padding:7px 10px;background:#075985;color:#fff;border:0;border-radius:8px;font-size:11px;font-weight:700";
   assign.textContent=profile&&String(profile.role||profile.role_id)==="finance_officer"?"Finance access assigned":"Assign Finance";
   assign.disabled=!x.email||!active||!profile||!profile.user_id||profile.login_enabled===false||String(profile.role||profile.role_id)==="student"||String(profile.role||profile.role_id)==="finance_officer";
   assign.title=!x.email?"Staff record has no email":!profile?"No existing Campus Nexus account matches this email":profile.login_enabled===false?"Portal login is disabled":String(profile.role||profile.role_id)==="student"?"A student account cannot be converted here":"Assign Finance Officer access to this existing account";
   assign.addEventListener("click",()=>assignStaffFinanceAccess(x,assign));accessCell.append(assign);tr.append(accessCell);
   const actions=document.createElement("td");
   const view=document.createElement("button");view.type="button";view.className="btn-action";view.textContent="View";view.style.cssText="margin-right:6px;padding:7px 12px;background:#7a113e;color:#fff;border:0;border-radius:8px;font-size:11px;font-weight:700";
   view.addEventListener("click",()=>viewStaffProfile(x));actions.append(view);
   const edit=document.createElement("button");edit.type="button";edit.className="btn-action";edit.textContent="Edit";edit.style.cssText="padding:7px 10px;background:#334155;color:#fff;border:0;border-radius:8px;font-size:11px;font-weight:700";
   edit.addEventListener("click",()=>openStaffEditModal(x));actions.append(edit);
   const docs=document.createElement("button");docs.type="button";docs.className="btn-action";docs.textContent="Documents";docs.style.cssText="margin-left:6px;padding:7px 10px;background:#0f766e;color:#fff;border:0;border-radius:8px;font-size:11px;font-weight:700";
   docs.disabled=!profile?.user_id;docs.title=profile?.user_id?"View staff documents":"No linked portal account for document access";
   docs.addEventListener("click",()=>openStaffDocsModal(x));actions.append(docs);
   tr.append(actions);body.append(tr);
  });
 }
 const mobile=$("staffDirectoryMobileCards");
 if(mobile){
  mobile.replaceChildren();
  if(!data.length){const empty=document.createElement("div");empty.className="staff-directory-mobile-card";empty.textContent=(state.rows.staff||[]).length?"No staff match these filters.":"No staff records are available.";mobile.append(empty);}
  data.forEach(x=>{
   const profile=x.portalProfile,card=document.createElement("article");card.className="staff-directory-mobile-card";
   const heading=document.createElement("h4");heading.textContent=[x.title,x.first_name,x.other_names].filter(Boolean).join(" ")||"Staff member";card.append(heading);
   const sub=document.createElement("div");sub.className="staff-mobile-sub";sub.textContent=(x.designation||"Staff")+" · "+(x.id||"No staff ID");card.append(sub);
   const meta=document.createElement("div");meta.className="staff-directory-mobile-meta";
   [["Department",x.department],["Portal role",x.portalProfile?.role||x.portalProfile?.role_id||"No portal account"],["Email",x.email],["Phone",x.phone],["Employment",statusLabel(x.status)]].forEach(([label,value])=>{const item=document.createElement("span"),small=document.createElement("small");small.textContent=label;item.append(small,document.createTextNode(value||"—"));meta.append(item);});
   card.append(meta);
   const access=document.createElement("div");access.className="staff-directory-mobile-access";access.textContent="Portal access: "+(profile?(profile.login_enabled===false?"Login disabled":String(profile.role||profile.role_id||"Account").replace(/[_-]/g," ")):"No portal account");card.append(access);
   const actions=document.createElement("div");actions.className="staff-directory-mobile-actions";
   const view=document.createElement("button");view.type="button";view.className="btn-action";view.textContent="View profile";view.style.cssText="background:#7a113e;color:#fff;border:0;padding:10px";view.addEventListener("click",()=>viewStaffProfile(x));actions.append(view);
   const edit=document.createElement("button");edit.type="button";edit.className="btn-action";edit.textContent="Edit details";edit.style.cssText="background:#334155;color:#fff;border:0;padding:10px";edit.addEventListener("click",()=>openStaffEditModal(x));actions.append(edit);
   const docs=document.createElement("button");docs.type="button";docs.className="btn-action";docs.textContent="View documents";docs.disabled=!profile?.user_id;docs.title=profile?.user_id?"View staff documents":"No linked portal account";docs.style.cssText="background:#0f766e;color:#fff;border:0;padding:10px";docs.addEventListener("click",()=>openStaffDocsModal(x));actions.append(docs);
   const finance=document.createElement("button");finance.type="button";finance.className="btn-action staff-mobile-finance";const active=["active","approved"].includes(String(x.status||"").toLowerCase());
   finance.textContent=profile&&String(profile.role||profile.role_id)==="finance_officer"?"Finance access assigned":"Assign Finance";
   finance.disabled=!x.email||!active||!profile||!profile.user_id||profile.login_enabled===false||String(profile.role||profile.role_id)==="student"||String(profile.role||profile.role_id)==="finance_officer";
   finance.style.cssText="background:#075985;color:#fff;border:0;padding:10px";finance.addEventListener("click",()=>assignStaffFinanceAccess(x,finance));actions.append(finance);
   card.append(actions);mobile.append(card);
  });
 }
 setText("staffDirectoryTotal",(state.rows.staff||[]).length);
 setText("staffDirectoryActive",(state.rows.staff||[]).filter(x=>["active","approved"].includes(String(x.status||"").toLowerCase())).length);
 setText("staffDirectoryAcademic",(state.rows.staff||[]).filter(x=>["lecturer","tutor","clinical instructor"].includes(String(x.designation||"").toLowerCase())).length);
 setText("staffDirectoryDepartments",departments.length);
 setText("staffDirectoryResultCount",data.length+(data.length===1?" record":" records"));
 setText("staffDirectoryError","");
 setText("staffDirectoryUpdated","Updated "+new Date().toLocaleString());
}
async function assignStaffFinanceAccess(person,button){
 const email=String(person.email||"").trim().toLowerCase(),profile=person.portalProfile;
 if(!email){message("This staff record has no email address.",true);return;}
 if(!profile?.user_id){message("No existing Campus Nexus login account matches "+email+". The account must first be created through the secure account invitation workflow.",true);return;}
 if(String(profile.institution_id)!==String(state.institutionId)){message("Security check failed: this account belongs to another institution.",true);return;}
 if(String(profile.role||profile.role_id)==="student"){message("A student account cannot be converted into a staff finance account.",true);return;}
 if(profile.login_enabled===false){message("This account's login is disabled. Enable login access before assigning a role.",true);return;}
 const fullName=[person.title,person.first_name,person.other_names].filter(Boolean).join(" ").trim();
 if(!window.confirm("Assign Finance Officer access to "+fullName+" ("+email+") for this institution?"))return;
 button.disabled=true;button.textContent="Assigning…";
 try{
  const result=await state.db.rpc("institution_admin_assign_finance_officer",{p_user_id:profile.user_id});
  if(result.error)throw result.error;
  if(!result.data?.success)throw new Error("The Finance Officer assignment was not confirmed by the server.");
  profile.role="finance_officer";profile.role_id="finance_officer";profile.status="approved";profile.login_enabled=true;
  message("Finance Officer access assigned to "+email+". They can now use the shared Campus Nexus login.");renderStaff();
 }catch(error){
  console.error("Finance role assignment failed:",error);
  message("Unable to assign Finance Officer access: "+(error.message||"Unknown error"),true);
  button.disabled=false;button.textContent="Assign Finance";
 }
}
function exportStaffCsv(){
 const columns=["id","title","first_name","other_names","department","designation","email","phone","program","status","created_at"];
 const csv=[columns,...(state.rows.staff||[]).map(x=>columns.map(k=>x[k]??""))].map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="staff-directory-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(url);
}
async function loadAcademic(){const [p,c]=await Promise.all([loadRows("programs","id,program_name,program_code,category,duration_months,status",500),loadRows("courses","id,course_name,name,code,unit_code,target_program,block,status",500)]);rows("iaPrograms",p,5,(tr,x)=>{cell(tr,x.program_name,true);cell(tr,x.program_code);cell(tr,x.category||"—");cell(tr,x.duration_months?x.duration_months+" months":"—");cell(tr,statusLabel(x.status));});rows("iaCourses",c,5,(tr,x)=>{cell(tr,x.course_name||x.name,true);cell(tr,x.unit_code||x.code);cell(tr,x.target_program);cell(tr,x.block);cell(tr,statusLabel(x.status));});}
async function loadExams(){const d=await loadRows("exams","id,title,exam_name,course_name,target_program,program_type,block,exam_date,approval_status,is_published,status",500);rows("iaExams",d,6,(tr,x)=>{cell(tr,x.title||x.exam_name||x.course_name,true);cell(tr,x.target_program||x.program_type);cell(tr,x.block);cell(tr,x.exam_date);cell(tr,statusLabel(x.approval_status||x.status));cell(tr,x.is_published?"Published":"Not published");});}
function iaResourceNorm(v){return String(v??"").trim().toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ");}
function iaResourceEsc(v){return String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function iaResourceMatchesStudent(resource,student){
 const rp=iaResourceNorm(resource.target_program||resource.program_type),sp=iaResourceNorm(student.program||student.program_type);
 if(rp&&sp&&rp!==sp)return false;
 const ri=String(resource.intake_year??resource.intake??"").trim(),si=String(student.intake_year??"").trim();
 if(ri&&si&&ri!==si)return false;
 const rm=iaResourceNorm(resource.intake_month),sm=iaResourceNorm(student.intake_month);
 if(rm&&sm&&rm!==sm)return false;
 const ry=iaResourceNorm(resource.year_of_study),sy=iaResourceNorm(student.year_of_study);
 if(ry&&sy&&ry!==sy)return false;
 const rb=iaResourceNorm(resource.block||resource.block_term),sb=iaResourceNorm(student.current_block||student.current_semester||student.semester||student.current_term||student.term);
 if(rb&&sb&&rb!==sb)return false;
 return true;
}
async function loadLearning(){
 const body=$("iaResources");if(!body)return;
 body.innerHTML='<tr><td colspan="12" class="ia-empty">Loading institution resources…</td></tr>';
 try{
  const result=await state.db.from("resources").select("*").eq("institution_id",state.institutionId).order("created_at",{ascending:false}).limit(1000);
  if(result.error)throw result.error;
  const all=result.data||[];state.rows.resources=all;
  const [activityResult,studentsResult,lecturersResult]=await Promise.all([
   state.db.from("student_resource_activity").select("id,resource_id,student_user_id,student_name,admission_number,event_type,progress_seconds,duration_seconds,created_at").eq("institution_id",state.institutionId).order("created_at",{ascending:false}).limit(1500),
   state.db.from("consolidated_user_profiles_table").select("id,user_id,full_name,admission_number,student_id,program,program_type,intake_year,intake_month,year_of_study,current_block,current_semester,semester,current_term,term,role,institution_id").eq("institution_id",state.institutionId).eq("role","student").or(window.cnNotApplicant).limit(5000),
   state.db.from("consolidated_user_profiles_table").select("user_id,full_name,role,institution_id").eq("institution_id",state.institutionId).eq("role","lecturer").limit(2000)
  ]);
  const activity=activityResult.error?[]:(activityResult.data||[]);
  const students=studentsResult.error?[]:(studentsResult.data||[]);
  const lecturers=lecturersResult.error?[]:(lecturersResult.data||[]);
  if(lecturersResult.error)console.warn("[Institution Admin] Lecturer profiles unavailable:",lecturersResult.error.message);
  const lecturerIds=new Set(lecturers.map(p=>String(p.user_id)));
  if(activityResult.error)console.warn("[Institution Admin] Student resource activity unavailable:",activityResult.error.message);
  if(studentsResult.error)console.warn("[Institution Admin] Student audience counts unavailable:",studentsResult.error.message);
  const accessedByResource=new Map();
  activity.filter(a=>["view","reader_open","audio_play","audio_progress","audio_complete"].includes(a.event_type)).forEach(a=>{const key=String(a.resource_id);if(!accessedByResource.has(key))accessedByResource.set(key,new Set());accessedByResource.get(key).add(a.student_user_id);});
  const publishedCount=all.filter(x=>["approved","published"].includes(String(x.approval_status||"").toLowerCase())).length;
  const pendingCount=all.filter(x=>String(x.approval_status||"").toLowerCase()==="pending").length;
  const otherCount=all.filter(x=>!["approved","published","pending"].includes(String(x.approval_status||"").toLowerCase())).length;
  const paperCount=all.filter(x=>String(x.resource_type||"").toLowerCase()==="pastpaper").length;
  setText("iaResourceTotal",all.length.toLocaleString("en-KE"));
  setText("iaResourceApproved",publishedCount.toLocaleString("en-KE"));
  setText("iaResourcePending",pendingCount.toLocaleString("en-KE"));
  setText("iaResourceOther",otherCount.toLocaleString("en-KE"));
  setText("iaResourcePapers",paperCount.toLocaleString("en-KE"));
  setText("iaResourcePublishRate",all.length?Math.round(publishedCount/all.length*100)+"% of resources":"No resources yet");
  if(activityResult.error){
   ["iaResourceStudentsReached","iaResourceOpens","iaResourceAudioCompleted"].forEach(id=>setText(id,"Unavailable"));
  }else{
   const uniqueReached=new Set(activity.filter(a=>a.student_user_id&&["view","reader_open","audio_play","audio_progress","audio_complete"].includes(a.event_type)).map(a=>String(a.student_user_id)));
   const opens=activity.filter(a=>["view","reader_open"].includes(a.event_type)).length;
   const completed=activity.filter(a=>a.event_type==="audio_complete").length;
   setText("iaResourceStudentsReached",uniqueReached.size.toLocaleString("en-KE"));
   setText("iaResourceOpens",opens.toLocaleString("en-KE"));
   setText("iaResourceAudioCompleted",completed.toLocaleString("en-KE"));
  }
  const search=String($("iaResourceSearch")?.value||"").toLowerCase(),type=$("iaResourceTypeFilter")?.value||"all",program=$("iaResourceProgramFilter")?.value||"all",intake=$("iaResourceIntakeFilter")?.value||"all",period=String($("iaResourcePeriodFilter")?.value||"").toLowerCase(),status=$("iaResourceStatusFilter")?.value||"all";
  const data=all.filter(x=>(!search||String(x.title||"").toLowerCase().includes(search)||String(x.description||"").toLowerCase().includes(search))&&(type==="all"||String(x.resource_type||"material")===type)&&(program==="all"||String(x.target_program||x.program_type||"")===program)&&(intake==="all"||String(x.intake??x.intake_year??"")===intake)&&(!period||String(x.block||x.block_term||x.semester||"").toLowerCase().includes(period))&&(status==="all"||String(x.approval_status||"pending").toLowerCase()===status));
  setText("iaResourceResultCount",data.length+" of "+all.length+" resources");
  if(!data.length)empty("iaResources",12,all.length?"No resources match these filters.":"No resources have been uploaded for this institution.");
  else body.innerHTML=data.map(x=>{
   const assigned=students.filter(s=>iaResourceMatchesStudent(x,s)).length,accessed=accessedByResource.get(String(x.id))?.size||0;
   return '<tr><td><strong>'+iaResourceEsc(x.title||x.file_name||"Untitled")+'</strong><small style="display:block;color:var(--ia-muted,#64748b)">'+iaResourceEsc(x.file_name||"")+'</small></td><td>'+iaResourceEsc(x.resource_type==="pastpaper"?"Past paper":(x.category||"Learning material"))+'</td><td>'+iaResourceEsc(x.target_program||x.program_type||"All programmes")+'</td><td>'+iaResourceEsc(x.intake??x.intake_year??"All")+'</td><td>'+iaResourceEsc(x.block||x.block_term||x.semester||"—")+'</td><td>'+iaResourceEsc([x.unit_code,x.unit_name||x.course_name].filter(Boolean).join(" · ")||"Not linked to a unit")+'</td><td>'+assigned.toLocaleString("en-KE")+'</td><td>'+accessed.toLocaleString("en-KE")+'</td><td>'+iaResourceEsc(x.approval_status||"pending")+'</td><td>'+iaResourceEsc(x.uploaded_by_name||"—")+'</td><td>'+iaResourceEsc(x.created_at?new Date(x.created_at).toLocaleDateString("en-KE"):"—")+'</td><td><div style="display:flex;gap:5px;flex-wrap:wrap">'+(String(x.approval_status||"").toLowerCase()==="pending"?'<button type="button" class="ia-primary-btn" data-resource-approve="'+iaResourceEsc(x.id)+'">Approve</button>':"")+(x.file_url?'<a class="ia-secondary-btn" href="'+iaResourceEsc(x.file_url)+'" target="_blank" rel="noopener noreferrer">Open</a>':"")+(x.podcast_url?'<a class="ia-secondary-btn" href="'+iaResourceEsc(x.podcast_url)+'" target="_blank" rel="noopener noreferrer">Audio</a>':'')+'<button type="button" class="ia-secondary-btn" data-resource-edit="'+iaResourceEsc(x.id)+'">Edit</button><button type="button" class="ia-secondary-btn" data-resource-delete="'+iaResourceEsc(x.id)+'">Delete</button></div></td></tr>';
  }).join("");
  setText("iaResourceActivityCount",activity.length.toLocaleString("en-KE")+" activity events");
  const resourceById=new Map(all.map(x=>[String(x.id),x]));
  rows("iaResourceActivity",activity,7,(tr,a)=>{
   const r=resourceById.get(String(a.resource_id));
   cell(tr,a.student_name||"Student");cell(tr,a.admission_number||"—");cell(tr,r?.title||"Resource unavailable",true);cell(tr,[r?.unit_code,r?.unit_name||r?.course_name].filter(Boolean).join(" · ")||"—");
   cell(tr,({view:"Opened resource",reader_open:"Opened reader",audio_play:"Played audio",audio_progress:"Listening",audio_complete:"Completed audio"})[a.event_type]||a.event_type);
   cell(tr,a.event_type.startsWith("audio")&&a.duration_seconds?Math.floor((a.progress_seconds||0)/60)+" / "+Math.floor(a.duration_seconds/60)+" min":"—");
   cell(tr,a.created_at?new Date(a.created_at).toLocaleString("en-KE"):"—");
  },"No student activity has been recorded yet.");
  const lecturerGroups=new Map();
  all.filter(x=>x.uploaded_by&&lecturerIds.has(String(x.uploaded_by))).forEach(x=>{
   const key=String(x.uploaded_by)+"|"+String(x.lecturer_subject_assignment_id||x.unit_name||x.course_name||"unassigned");
   const g=lecturerGroups.get(key)||{name:x.uploaded_by_name||"Lecturer",unit:[x.unit_code,x.unit_name||x.course_name].filter(Boolean).join(" · ")||"Not linked to a unit",program:x.target_program||x.program_type||"—",total:0,published:0,pending:0,last:null};
   g.total++;if(["approved","published"].includes(String(x.approval_status||"").toLowerCase()))g.published++;else g.pending++;
   if(!g.last||new Date(x.created_at)>new Date(g.last))g.last=x.created_at;
   lecturerGroups.set(key,g);
  });
  const grouped=[...lecturerGroups.values()].sort((a,b)=>b.total-a.total);
  setText("iaLecturerSubmissionCount",lecturerIds.size.toLocaleString("en-KE")+" lecturers");
  rows("iaLecturerSubmissions",grouped,7,(tr,g)=>{cell(tr,g.name,true);cell(tr,g.unit);cell(tr,g.program);cell(tr,g.total);cell(tr,g.published);cell(tr,g.pending);cell(tr,g.last?new Date(g.last).toLocaleDateString("en-KE"):"—");},"No lecturer submissions recorded yet.");
 }catch(e){console.error("[Institution Admin Resources]",e);empty("iaResources",12,"Unable to load resources: "+String(e.message||"Database request failed"));}
}
function iaResourceNotice(text,error=false){const e=$("iaResourceNotice");if(e){e.hidden=false;e.textContent=text;e.style.color=error?"#b91c1c":"#047857";}}
function iaResourceSetType(type){const past=type==="pastpaper";$("iaResourceType").value=past?"pastpaper":"material";$("iaResourcePastPaperToggle").checked=past;$("iaResourcePastPaperFields").hidden=!past;$("iaResourcePastYear").required=past;$("iaResourceExamType").required=past;$("iaResourceCourse").required=past;}
function iaResourceUpdateTypeButtons(active="all"){const map={all:"iaResourceTypeAll",material:"iaResourceTypeMaterial",pastpaper:"iaResourceTypePastPaper"};Object.entries(map).forEach(([key,id])=>{const el=$(id);if(!el)return;el.setAttribute("aria-pressed",String(key===active));el.style.background=key===active?"#4c1d95":"transparent";el.style.color=key===active?"#fff":"var(--ia-text,#334155)";el.style.borderColor=key===active?"#4c1d95":"var(--ia-border,#cbd5e1)";});if($("iaResourceTypeFilter"))$("iaResourceTypeFilter").value=active;}
function iaResourceResetForm(){if($("iaResourceDialogHeading"))$("iaResourceDialogHeading").textContent="Add learning resource";if($("iaResourceAudiencePreview"))$("iaResourceAudiencePreview").textContent="Select a programme and intake year to preview the student email audience."; $("iaResourceForm")?.reset();$("iaResourceEditId").value="";$("iaResourceFormTitle").innerHTML="<i class='fa-solid fa-cloud-arrow-up'></i> Upload learning resource";$("iaResourceSubmit").innerHTML="<i class='fa-solid fa-cloud-arrow-up'></i> Publish resource";$("iaResourceCancel").hidden=true;$("iaResourceCurrentFile").textContent="Required for a new resource. Leave empty during edit to keep the current file.";$("iaResourceCurrentAudio").textContent="No audio attached. Leave empty during edit to keep the current audio.";iaResourceSetType("material");}
function iaResourceSetEdit(r){if(!r)return;$("iaResourceFile").value="";$("iaResourcePodcast").value="";$("iaResourceEditId").value=r.id;$("iaResourceTitle").value=r.title||"";$("iaResourceDescription").value=r.description||"";$("iaResourceCategory").value=r.category||"General";$("iaResourceProgram").value=r.target_program||r.program_type||"";iaResourceUpdateAcademicDropdowns($("iaResourceProgram").value,{intake:String(r.intake_year??r.intake??"")+"::"+String(r.intake_month||""),period:r.block||r.block_term||"",course:r.course_name||r.unit_name||""});$("iaResourceYearOfStudy").value=r.year_of_study||"";$("iaResourcePastYear").value=r.pastpaper_year||"";$("iaResourceExamType").value=r.exam_type||"";iaResourceSetType(r.resource_type||"material");$("iaResourceFormTitle").innerHTML="<i class='fa-solid fa-pen-to-square'></i> Edit learning resource";$("iaResourceSubmit").innerHTML="<i class='fa-solid fa-floppy-disk'></i> Save changes";$("iaResourceCancel").hidden=false;$("iaResourceCurrentFile").textContent=r.file_name?"Current document: "+r.file_name:"No document attached. Leave empty to keep the current file.";$("iaResourceCurrentAudio").textContent=r.podcast_path?"Current audio: "+String(r.podcast_path).split("/").pop():"No audio attached. Leave empty to keep the current audio.";iaPreviewResourceAudience();$("iaResourceDialogHeading").textContent="Edit learning resource";$("iaResourceDialog")?.showModal?.();}
function iaResourceNormalizeScope(value){return String(value??"").trim().toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ");}
function iaResourceMonthMatches(actual,selected){const months=["january","february","march","april","may","june","july","august","september","october","november","december"];const normMonth=value=>{const raw=iaResourceNormalizeScope(value);const n=Number(raw);if(/^\d{1,2}$/.test(raw)&&n>=1&&n<=12)return months[n-1];const short={jan:"january",feb:"february",mar:"march",apr:"april",jun:"june",jul:"july",aug:"august",sep:"september",sept:"september",oct:"october",nov:"november",dec:"december"};return short[raw]||raw;};return normMonth(actual)===normMonth(selected);}
let iaResourceAudiencePreviewToken=0;
async function iaPreviewResourceAudience(){
 const token=++iaResourceAudiencePreviewToken,el=$("iaResourceAudiencePreview");
 if(!el)return;
 const program=$("iaResourceProgram")?.value||"",intakeValue=$("iaResourceIntake")?.value||"",period=$("iaResourcePeriod")?.value||"",yearOfStudy=$("iaResourceYearOfStudy")?.value||"";
 const [intake,intakeMonth=""] = intakeValue.split("::");
 if(!program||!intake){el.textContent="Select a programme and intake cohort to preview the student email audience.";return;}
 el.textContent="Counting eligible students…";
 try{
  const result=await state.db.from("consolidated_user_profiles_table").select("user_id,email,program,block,current_block,current_semester,semester,current_term,term,intake_year,intake_month,year_of_study").eq("institution_id",state.institutionId).eq("role","student").in("status",["approved","active"]).limit(5000);
  if(result.error)throw result.error;
  const norm=iaResourceNormalizeScope,programme=iaResourceAcademic.programmes.find(x=>norm(x.program_code||"")===norm(program)||norm(x.program_name||"")===norm(program)),aliases=[program,programme?.program_code,programme?.program_name].filter(Boolean).map(norm);
  const matched=(result.data||[]).filter(student=>{
   if(!aliases.includes(norm(student.program)))return false;
   if(String(student.intake_year??"")!==String(intake))return false;
   if(intakeMonth&&!iaResourceMonthMatches(student.intake_month,intakeMonth))return false;
   if(yearOfStudy&&iaResourceNormalizeScope(student.year_of_study)!==iaResourceNormalizeScope(yearOfStudy))return false;
   if(period&&norm(student.current_block||student.current_semester||student.current_term||student.block||student.semester||student.term)!==norm(period))return false;
   return true;
  });
  const valid=matched.filter(s=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s.email||"")));
  const missing=matched.length-valid.length;
  if(token!==iaResourceAudiencePreviewToken)return;
  const baseCohort=(result.data||[]).filter(student=>aliases.includes(norm(student.program))&&String(student.intake_year??"")===String(intake)&&(!intakeMonth||iaResourceMonthMatches(student.intake_month,intakeMonth))&&(!period||norm(student.current_block||student.current_semester||student.semester||student.current_term||student.term)===norm(period)));
  const unclassifiedYear=yearOfStudy?baseCohort.filter(student=>!String(student.year_of_study||"").trim()).length:0;
  el.innerHTML='<strong>Notification audience preview</strong><span style="display:flex;gap:14px;flex-wrap:wrap;margin-top:5px"><span>Matching students: <b>'+matched.length+'</b></span><span>Will receive email: <b>'+valid.length+'</b></span><span>Missing/invalid email: <b>'+missing+'</b></span></span>'+(unclassifiedYear?'<p>'+unclassifiedYear+' additional cohort students have no Year of Study recorded and are excluded.</p>':'')+'<small>September intake values 09, Sep and September are treated as equivalent.</small>';
 }catch(error){if(token===iaResourceAudiencePreviewToken)el.textContent="Unable to calculate email audience: "+String(error.message||error);}
}
async function iaNotifyResourceAudience(resource,action){
 try{
  const program=resource.target_program||resource.program_type||"",intake=resource.intake??resource.intake_year??"",intakeMonth=resource.intake_month||"",period=resource.block||resource.block_term||resource.semester||"",yearOfStudy=resource.year_of_study||"";
  const result=await state.db.from("consolidated_user_profiles_table").select("user_id,email,full_name,program,block,current_block,current_semester,semester,current_term,term,intake_year,intake_month,year_of_study").eq("institution_id",state.institutionId).eq("role","student").in("status",["approved","active"]).limit(5000);
  if(result.error)return {eligible:0,sent:0,failed:0,error:"Recipient lookup failed: "+result.error.message};
  const norm=iaResourceNormalizeScope,programme=iaResourceAcademic.programmes.find(x=>norm(x.program_code||"")===norm(program)||norm(x.program_name||"")===norm(program)),programAliases=[program,programme?.program_code,programme?.program_name].filter(Boolean).map(norm);
  const audience=(result.data||[]).filter(student=>{
   if(program&& !programAliases.includes(norm(student.program)))return false;
   if(intake&&String(student.intake_year??"")!==String(intake))return false;
   if(intakeMonth&&!iaResourceMonthMatches(student.intake_month,intakeMonth))return false;
   if(yearOfStudy&&iaResourceNormalizeScope(student.year_of_study)!==iaResourceNormalizeScope(yearOfStudy))return false;
   if(period&&norm(student.current_block||student.current_semester||student.current_term||student.block||student.semester||student.term)!==norm(period))return false;
   return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(student.email||""));
  });
  const institution=state.institution?.name||"Your institution",title=String(resource.title||"Learning resource");
  const esc=value=>String(value??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  let sent=0,failed=0;
  for(const student of audience){
   const subject=action==="published"?"New learning resource: "+title:action==="updated"?"Learning resource updated: "+title:"Learning resource removed: "+title;
   const message=action==="published"?"A new learning resource is now available in your student portal.":action==="updated"?"A learning resource in your programme has been updated.":"A learning resource has been removed from your programme library.";
   const html='<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;padding:24px;color:#17324d"><div style="background:#102b46;color:#fff;padding:22px;border-radius:12px"><strong>Campus Nexus · Learning Resources</strong><h2 style="margin-bottom:0">'+esc(subject)+'</h2></div><p>Hello '+esc(student.full_name||"Student")+',</p><p>'+message+'</p><p><strong>'+esc(title)+'</strong></p><p>Programme: '+esc(program||"—")+'<br>Intake: '+esc(intake||"All")+'<br>Academic period: '+esc(period||"All")+'</p><p>Sign in to your institution student portal to view the resource library.</p><small>'+esc(institution)+' · Campus Nexus</small></div>';
   try{
    const response=await state.db.functions.invoke("send-email",{body:{to:student.email,subject,html,from:"Campus Nexus <noreply@nchsm.co.ke>"}});
    if(response.error||!response.data?.success)throw response.error||new Error(response.data?.error||"Email provider did not confirm acceptance.");
    sent++;
   }catch(error){failed++;console.warn("[Institution Admin] Resource email failed for recipient",student.user_id,error);}
  }
  return {eligible:audience.length,sent,failed};
 }catch(error){console.error("[Institution Admin] Resource notification failed",error);return {eligible:0,sent:0,failed:0,error:String(error?.message||error)};}
}
async function iaCompressAudioIfUseful(file){
 // Intentionally disabled on client devices. Decoding and re-encoding long M4A
 // recordings blocks the Institutional Admin workflow on iPhone Safari.
 // Preserve the original file and let Supabase Storage receive it directly.
 return file;
}
async function saveInstitutionResource(event){
 event?.preventDefault?.();const button=$("iaResourceSubmit"),editId=$("iaResourceEditId").value||null,old=(state.rows.resources||[]).find(x=>String(x.id)===String(editId));
 const title=$("iaResourceTitle").value.trim(),program=$("iaResourceProgram").value,intakeValue=$("iaResourceIntake").value||"",[intakeYear,intakeMonth=""]=intakeValue.split("::"),file=$("iaResourceFile").files?.[0]||null,audioSelected=$("iaResourcePodcast").files?.[0]||null;
 if(!title||!program){iaResourceNotice("Enter a title and select a programme.",true);return;}if($("iaResourceType").value==="pastpaper"&&(!$("iaResourcePastYear").value||!$("iaResourceExamType").value||!$("iaResourceCourse").value)){iaResourceNotice("Past papers require an exam year, exam type and course / unit selected from Academic Structure.",true);return;}if(!editId&&!file&&!audioSelected){iaResourceNotice("Select a document or audio file.",true);return;}
 const maxBytes=50*1024*1024;
 if([file,audioSelected].filter(Boolean).some(f=>f.size>maxBytes)){iaResourceNotice("Each document or audio file must be 50 MB or smaller.",true);return;}
 let audio=audioSelected;
 if(audio&&audio.size>10*1024*1024){
  iaResourceNotice("Uploading original audio directly ("+(audio.size/1048576).toFixed(1)+" MB). No device-side conversion required.");
 }
 const audioMimeByExt={mp3:"audio/mpeg",mpeg:"audio/mpeg",mpga:"audio/mpeg",m4a:"audio/mp4",mp4:"audio/mp4",aac:"audio/aac",wav:"audio/wav",wave:"audio/wav",ogg:"audio/ogg",oga:"audio/ogg",opus:"audio/ogg",webm:"audio/webm",flac:"audio/flac"};
 const detectedAudioType=f=>{const ext=String(f?.name||"").split(".").pop().toLowerCase(),reported=String(f?.type||"").toLowerCase();if(ext==="m4a"||reported==="audio/x-m4a"||reported==="audio/m4a")return "audio/mp4";if(ext==="mp3"&&reported==="audio/x-mp3")return "audio/mpeg";return (reported.startsWith("audio/")?reported:(audioMimeByExt[ext]||""));};
 if(audio&&!detectedAudioType(audio)){iaResourceNotice("Unsupported audio format. Use MP3, M4A, AAC, WAV, OGG, OPUS, WEBM or FLAC.",true);return;}
 button.disabled=true;button.textContent=editId?"Saving…":"Uploading…";const uploaded=[];
 try{
  const auth=await state.db.auth.getUser();const user=auth.data?.user;if(auth.error||!user)throw auth.error||new Error("Please sign in again.");
  const safe=s=>String(s||"file").replace(/[^a-zA-Z0-9._-]/g,"_"),base=state.institutionId+"/resources/"+safe(program)+"/"+safe(intakeYear||"all")+"-"+safe(intakeMonth||"all")+"/"+safe($("iaResourcePeriod").value.trim()||"all");
  const values={institution_id:state.institutionId,title,description:$("iaResourceDescription").value.trim(),category:$("iaResourceCategory").value||"General",resource_type:$("iaResourceType").value||"material",program_type:program,target_program:program,intake:intakeYear||null,intake_year:intakeYear?Number(intakeYear):null,intake_month:intakeMonth||null,year_of_study:$("iaResourceYearOfStudy").value||null,block:$("iaResourcePeriod").value.trim()||null,block_term:$("iaResourcePeriod").value.trim()||null,pastpaper_year:$("iaResourcePastYear").value?Number($("iaResourcePastYear").value):null,exam_type:$("iaResourceExamType").value||null,course_name:$("iaResourceCourse").value.trim()||null,unit_name:$("iaResourceCourse").value.trim()||null,approval_status:editId?(old?.approval_status||"approved"):"approved",allow_download:false,uploaded_by:editId?(old?.uploaded_by||user.id):user.id,uploaded_by_name:editId?(old?.uploaded_by_name||state.profile?.full_name||user.email):(state.profile?.full_name||user.email),updated_at:new Date().toISOString()};
  const bucket=state.db.storage.from("resources");
  if(file){const path=base+"/"+Date.now()+"-"+safe(file.name),contentType=file.type||"application/octet-stream",up=await bucket.upload(path,file,{upsert:false,contentType,cacheControl:"3600"});if(up.error)throw new Error("Document upload failed: "+up.error.message);uploaded.push(path);const pub=bucket.getPublicUrl(path);Object.assign(values,{file_path:path,file_url:pub.data?.publicUrl||"",file_name:file.name,file_size:file.size,file_type:contentType});}
  if(audio){const path=base+"/audio-"+Date.now()+"-"+safe(audio.name),contentType=detectedAudioType(audio),up=await bucket.upload(path,audio,{upsert:false,contentType,cacheControl:"3600"});if(up.error)throw new Error("Audio upload failed: "+up.error.message);uploaded.push(path);const pub=bucket.getPublicUrl(path);Object.assign(values,{podcast_path:path,podcast_url:pub.data?.publicUrl||""});}
  const saved=editId?await state.db.from("resources").update(values).eq("id",editId).eq("institution_id",state.institutionId).select("id").maybeSingle():await state.db.from("resources").insert(values).select("id").single();
  if(saved.error)throw saved.error;if(editId&&!saved.data)throw new Error("Resource was not updated; it may not belong to this institution.");
  const cleanup=[];if(old&&file&&old.file_path&&String(old.file_path).startsWith(String(state.institutionId)+"/"))cleanup.push(old.file_path);if(old&&audio&&old.podcast_path&&String(old.podcast_path).startsWith(String(state.institutionId)+"/"))cleanup.push(old.podcast_path);if(cleanup.length)await state.db.storage.from("resources").remove(cleanup);
  const emailResult=await iaNotifyResourceAudience(values,editId?"updated":"published");iaResourceResetForm();iaResourceNotice((editId?"Resource updated successfully.":"Resource published successfully.")+" Email notifications accepted: "+emailResult.sent+"/"+emailResult.eligible+(emailResult.failed?" ("+emailResult.failed+" failed).":"." )+(emailResult.error?" "+emailResult.error:""));await loadLearning();
 }catch(e){if(uploaded.length)await state.db.storage.from("resources").remove(uploaded);console.error("[Institution Admin] Resource save failed",e);iaResourceNotice("Unable to save resource: "+String(e.message||e),true);}
 finally{button.disabled=false;button.textContent=$("iaResourceEditId").value?"Save changes":"Publish resource";}
}
async function approveInstitutionResource(id){
 const resource=(state.rows.resources||[]).find(x=>String(x.id)===String(id));
 if(!resource||!confirm("Approve this resource for the matching student cohort?"))return;
 try{
  const auth=await state.db.auth.getUser();if(auth.error||!auth.data?.user)throw auth.error||new Error("Please sign in again.");
  const result=await state.db.from("resources").update({approval_status:"approved",approved_by:auth.data.user.id,approved_at:new Date().toISOString(),rejection_reason:null,allow_download:false,updated_at:new Date().toISOString()}).eq("id",id).eq("institution_id",state.institutionId).eq("approval_status","pending").select("id").maybeSingle();
  if(result.error)throw result.error;if(!result.data)throw new Error("Resource was not approved. It may have changed or may not belong to this institution.");
  const notification=await iaNotifyResourceAudience({...resource,approval_status:"approved"},"published");
  iaResourceNotice("Resource approved and published. Student notifications accepted: "+notification.sent+"/"+notification.eligible+(notification.failed?" ("+notification.failed+" failed).":""));
  await loadLearning();
 }catch(error){console.error("[Institution Admin] Resource approval failed",error);iaResourceNotice("Unable to approve resource: "+String(error.message||error),true);}
}
async function deleteInstitutionResource(id){const r=(state.rows.resources||[]).find(x=>String(x.id)===String(id));if(!r||!confirm("Delete this resource and its uploaded files?"))return;try{const d=await state.db.from("resources").delete().eq("id",id).eq("institution_id",state.institutionId).select("id").maybeSingle();if(d.error)throw d.error;if(!d.data)throw new Error("Resource not found in this institution.");const paths=[r.file_path,r.podcast_path].filter(p=>p&&String(p).startsWith(String(state.institutionId)+"/"));if(paths.length){const rm=await state.db.storage.from("resources").remove(paths);if(rm.error)console.warn("Storage cleanup failed",rm.error);}const emailResult=await iaNotifyResourceAudience(r,"deleted");iaResourceNotice("Resource deleted. Email notifications accepted: "+emailResult.sent+"/"+emailResult.eligible+(emailResult.failed?" ("+emailResult.failed+" failed).":"." )+(emailResult.error?" "+emailResult.error:""));await loadLearning();}catch(e){iaResourceNotice("Unable to delete resource: "+String(e.message||e),true);}}
let iaResourceAcademic={programmes:[],intakes:[],blocks:[],courses:[]};
function iaResourceEsc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function iaResourceFillSelect(id,items,placeholder,valueFn,labelFn){
 const el=$(id);if(!el)return;
 const previous=el.value;
 el.innerHTML='<option value="">'+iaResourceEsc(placeholder)+'</option>'+items.map(item=>'<option value="'+iaResourceEsc(valueFn(item))+'">'+iaResourceEsc(labelFn(item))+'</option>').join("");
 if(previous&&[...el.options].some(option=>option.value===previous))el.value=previous;
}
function iaResourceUpdateAcademicDropdowns(programValue,selected={}){
 const programme=iaResourceAcademic.programmes.find(x=>(x.program_code||x.program_name)===String(programValue||""));
 const intakes=iaResourceAcademic.intakes.filter(x=>!programme||String(x.program_id)===String(programme.id));
 const blocks=iaResourceAcademic.blocks.filter(x=>!programme||String(x.program_id)===String(programme.id));
 const courses=iaResourceAcademic.courses.filter(x=>{
  if(!programme)return false;
  const target=String(x.target_program||"").trim().toLowerCase();
  const belongs=!target||target===String(programme.program_code||"").toLowerCase()||target===String(programme.program_name||"").toLowerCase();
  const courseBlock=String(x.block||"").trim().toLowerCase(),selectedBlock=String(selected.period||"").trim().toLowerCase();
  return belongs&&(!selectedBlock||!courseBlock||courseBlock===selectedBlock);
 });
 iaResourceFillSelect("iaResourceIntake",intakes,"Select intake",x=>String(x.intake_year)+"::"+String(x.intake_name||""),x=>x.intake_name?String(x.intake_year)+" · "+x.intake_name:String(x.intake_year));
 iaResourceFillSelect("iaResourcePeriod",blocks,"Select academic period",x=>x.block_name,x=>x.block_name);
 iaResourceFillSelect("iaResourceCourse",courses,"Select course / unit",x=>x.course_name||x.name||x.unit_code||x.code,x=>[x.unit_code||x.code,x.course_name||x.name].filter(Boolean).join(" · "));
 if(selected.intake!=null) $("iaResourceIntake").value=String(selected.intake);
 if(selected.period) $("iaResourcePeriod").value=String(selected.period);
 if(selected.course) $("iaResourceCourse").value=String(selected.course);
}
async function loadInstitutionResourceOptions(){
 const queries=await Promise.all([
  state.db.from("programs").select("id,program_code,program_name").eq("institution_id",state.institutionId).order("program_name").limit(500),
  state.db.from("program_intakes").select("program_id,intake_year,intake_name").eq("institution_id",state.institutionId).order("intake_year",{ascending:false}).limit(1000),
  state.db.from("program_blocks").select("program_id,block_name,block_sequence").eq("institution_id",state.institutionId).eq("status","active").order("block_sequence").limit(1000),
  state.db.from("courses").select("id,course_name,name,code,unit_code,target_program,block").eq("institution_id",state.institutionId).order("course_name").limit(2000),
  state.db.from("consolidated_user_profiles_table").select("year_of_study").eq("institution_id",state.institutionId).eq("role","student").not("year_of_study","is",null).limit(5000)
 ]);
 for(const result of queries)if(result.error)throw result.error;
 iaResourceAcademic={programmes:queries[0].data||[],intakes:queries[1].data||[],blocks:queries[2].data||[],courses:queries[3].data||[]};
 const studyYears=[...new Set((queries[4].data||[]).map(x=>String(x.year_of_study||"").trim()).filter(Boolean))].sort((x,y)=>Number(x.replace(/[^0-9.]/g,""))-Number(y.replace(/[^0-9.]/g,""))||x.localeCompare(y));
 const yearSelect=$("iaResourceYearOfStudy");if(yearSelect)yearSelect.innerHTML='<option value="">All years of study</option>'+studyYears.map(y=>'<option value="'+iaResourceEsc(y)+'">'+iaResourceEsc(y)+'</option>').join("");
 const programmes=iaResourceAcademic.programmes;
 const programmeOptions=programmes.map(x=>({value:x.program_code||x.program_name,label:x.program_name||x.program_code})).filter(x=>x.value);
 const programmeEl=$("iaResourceProgram");
 if(programmeEl)programmeEl.innerHTML='<option value="">Select programme</option>'+programmeOptions.map(x=>'<option value="'+iaResourceEsc(x.value)+'">'+iaResourceEsc(x.label)+'</option>').join("");
 const filter=$("iaResourceProgramFilter");
 if(filter)filter.innerHTML='<option value="all">All programmes</option>'+programmeOptions.map(x=>'<option value="'+iaResourceEsc(x.value)+'">'+iaResourceEsc(x.label)+'</option>').join("");
 const years=[...new Set(iaResourceAcademic.intakes.map(x=>String(x.intake_year)).filter(Boolean))].sort((a,b)=>Number(b)-Number(a));
 const intakeFilter=$("iaResourceIntakeFilter");
 if(intakeFilter)intakeFilter.innerHTML='<option value="all">All intakes</option>'+years.map(y=>'<option value="'+iaResourceEsc(y)+'">'+iaResourceEsc(y)+'</option>').join("");
 iaResourceUpdateAcademicDropdowns(programmeEl?.value||"");
 if(!window.__iaResourceAcademicDropdownsBound){
  programmeEl?.addEventListener("change",()=>iaResourceUpdateAcademicDropdowns(programmeEl.value));
  $("iaResourcePeriod")?.addEventListener("change",()=>iaResourceUpdateAcademicDropdowns(programmeEl?.value||"",{intake:$("iaResourceIntake")?.value||"",period:$("iaResourcePeriod")?.value||""}));
  ["iaResourceProgram","iaResourceIntake","iaResourcePeriod"].forEach(id=>$(id)?.addEventListener("change",iaPreviewResourceAudience));
  $("iaResourceType")?.addEventListener("change",()=>{const paper=$("iaResourceType").value==="pastpaper";["iaResourcePastYear","iaResourceExamType","iaResourceCourse"].forEach(id=>{const el=$(id);if(el)el.required=paper;});});
  window.__iaResourceAcademicDropdownsBound=true;
 }
}
function exportInstitutionResources(){const rows=state.rows.resources||[],cols=["title","resource_type","category","target_program","intake","block","pastpaper_year","exam_type","course_name","approval_status","uploaded_by_name","created_at","file_url"];const csv=[cols.join(","),...rows.map(r=>cols.map(k=>'"'+String(r[k]??"").replace(/"/g,'""')+'"').join(","))].join("\r\n");const url=window.URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="institution-resources-"+new Date().toISOString().slice(0,10)+".csv";a.click();window.URL.revokeObjectURL(url);}
async function loadAttendance(){const d=await loadRows("attendance","id,student_id,date,timestamp,course_or_rotation,status,marked_by",200);const ids=[...new Set(d.map(x=>x.student_id).filter(Boolean))];let names={};if(ids.length){const s=await state.db.from("students").select("id,full_name,admission_number").eq("institution_id",state.institutionId).in("id",ids);if(!s.error)(s.data||[]).forEach(x=>names[x.id]=x.full_name||x.admission_number||x.id);}rows("iaAttendance",d,5,(tr,x)=>{cell(tr,x.date||x.timestamp);cell(tr,names[x.student_id]||x.student_id);cell(tr,x.course_or_rotation);cell(tr,statusLabel(x.status));cell(tr,x.marked_by);});}
async function loadCNSEBInstitutionMonitor(){
 const body=$("iaCnsebSessions");if(body)body.innerHTML='<tr><td colspan="5" class="ia-empty">Loading secure exam sessions…</td></tr>';
 try{
  const result=await state.db.rpc("get_cnseb_institution_monitor",{p_institution_id:state.institutionId});
  if(result.error)throw result.error;
  const data=result.data||{},rows=data.sessions||[];
  setText("iaCnsebActive",Number(data.active_sessions||0).toLocaleString("en-KE"));
  setText("iaCnsebStale",Number(data.stale_sessions||0).toLocaleString("en-KE"));
  setText("iaCnsebAlerts",Number(data.proctoring_alerts_24h||0).toLocaleString("en-KE"));
  const esc=value=>String(value??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  if(body)body.innerHTML=rows.map(row=>{
   const version=String(row.user_agent||"").match(/CampusNexus-SEB\/([^ |]+)/)?.[1]||"Browser / unknown";
   const last=row.last_heartbeat?new Date(row.last_heartbeat).toLocaleString():"Unknown";
   const examTitle=esc(row.exam_title||("Exam "+row.exam_id)),studentLabel=esc(String(row.student_id||"").slice(0,8))+'…';
   const watch=row.is_active&&row.student_id&&row.exam_id?'<button type="button" data-ia-cnseb-watch="'+esc(row.student_id)+'" data-ia-cnseb-exam="'+Number(row.exam_id)+'" data-ia-cnseb-student-label="'+studentLabel+'" data-ia-cnseb-exam-label="'+examTitle+'" class="ia-secondary-btn" style="padding:6px 9px">Watch live</button>':'—';
   return '<tr><td><b style="color:'+(row.is_active?'#168154':'#b45309')+'">'+(row.is_active?'Active':'Stale')+'</b></td><td>'+examTitle+'</td><td style="font-family:monospace">'+studentLabel+'</td><td>'+esc(version)+'</td><td>'+esc(last)+'</td><td>'+watch+'</td></tr>';
  }).join("")||'<tr><td colspan="5" class="ia-empty">No Secure Exam Browser sessions found.</td></tr>';
  body?.querySelectorAll("[data-ia-cnseb-watch]")?.forEach(button=>button.addEventListener("click",async()=>{
   try{
    if(!window.CNSEBLiveViewer)throw new Error("Live camera viewer is not loaded. Refresh the page and try again.");
    await window.CNSEBLiveViewer.open({client:state.db,studentId:button.dataset.iaCnsebWatch,examId:Number(button.dataset.iaCnsebExam),studentName:button.dataset.iaCnsebStudentLabel,examName:button.dataset.iaCnsebExamLabel});
   }catch(error){message(error.message||"Live camera could not be opened.",true);}
  }));
  const updated=$("iaCnsebUpdated");if(updated)updated.textContent="Updated "+new Date(data.generated_at||Date.now()).toLocaleString()+" · scoped to "+(state.institution?.name||"this institution");
 }catch(error){
  console.warn("[CN-SEB institution monitor]",error);
  if(body)body.innerHTML='<tr><td colspan="5" class="ia-empty">Unable to load sessions: '+String(error.message||"Access unavailable").replace(/[&<>"]/g," ")+'</td></tr>';
 }
}

// SHARED OPERATIONAL SESSION MANAGER — Institution Admin
const IA_SESSION_CAMPUS_LOCATIONS={"lecture hall 6":{lat:-0.261366,lng:36.011125,radius:100}};
function resolveIASessionGeo(location){
 const key=String(location||"").trim().toLowerCase();
 for(const [name,coords] of Object.entries(IA_SESSION_CAMPUS_LOCATIONS)){if(key===name||key.includes(name)||name.includes(key))return coords;}
 return null;
}
const iaSessionState={rows:[],lecturers:[],programmes:[],courses:[],intakes:[],periods:[],configs:[],units:[],venues:[],busy:false};
const iaSessionEsc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function iaSessionNotice(text,isError=false){const el=$("iaSessionStatus");if(el){el.textContent=text;el.style.color=isError?"#dc2626":"var(--ia-muted,#64748b)";}}


function populateSessionIntakes(){
 const program=iaSessionState.programmes.find(p=>String(p.id)===$("iaSessionProgram")?.value);
 const select=$("iaSessionIntake"),rows=program?iaSessionState.intakes.filter(x=>String(x.program_id)===String(program.id)&&!["inactive","cancelled"].includes(String(x.status||"").toLowerCase())):[];
 const years=[...new Set(rows.map(x=>String(x.intake_year||"").trim()).filter(Boolean))].sort((a,b)=>Number(b)-Number(a));
 if(select){const old=select.value;select.innerHTML='<option value="">Select intake year</option>'+years.map(y=>'<option value="'+iaSessionEsc(y)+'">'+iaSessionEsc(y)+'</option>').join("");select.disabled=!years.length;if(years.includes(old))select.value=old;}
}
function selectedSessionProgram(){return iaSessionState.programmes.find(p=>String(p.id)===$("iaSessionProgram")?.value)||null;}
function selectedSessionConfig(){const p=selectedSessionProgram();if(!p)return null;const type=String(p.program_type||p.category||"").trim().toLowerCase();return iaSessionState.configs.find(c=>String(c.program_type||c.program_level||"").trim().toLowerCase()===type)|| (iaSessionState.configs.length===1?iaSessionState.configs[0]:null);}
function updateSessionAcademicYear(){const intakeValue=$("iaSessionIntake")?.value,studyValue=$("iaSessionStudyYear")?.value,el=$("iaSessionAcademicYear");if(!el)return;const intake=Number(intakeValue),study=Number(studyValue);el.value=intakeValue&&studyValue&&Number.isFinite(intake)&&Number.isFinite(study)&&intake>0&&study>0?`${intake+study-1}/${String(intake+study).slice(-2)}`:"";}
function populateSessionAcademicDropdowns(){
 const config=selectedSessionConfig(),yearSelect=$("iaSessionStudyYear"),semesterSelect=$("iaSessionBlock");
 const periodLabelEl=$("iaSessionPeriodLabel");if(periodLabelEl)periodLabelEl.textContent=String(config?.period_label||"Academic period");
 const totalYears=Number(config?.total_years)||0,periodsPerYear=Number(config?.periods_per_year)||Math.max(1,iaSessionState.periods.length);
 const oldYear=yearSelect?.value;
 if(yearSelect){yearSelect.innerHTML='<option value="">Select year of study</option>'+Array.from({length:totalYears},(_,i)=>'<option value="'+(i+1)+'">Year '+(i+1)+'</option>').join("");yearSelect.disabled=!config;if(oldYear&&Number(oldYear)<=totalYears)yearSelect.value=oldYear;}
 const oldSemester=semesterSelect?.value,year=Number(yearSelect?.value)||0;
 if(semesterSelect){semesterSelect.innerHTML='<option value="">Select academic period</option>'+Array.from({length:periodsPerYear},(_,i)=>'<option value="'+(i+1)+'">'+iaSessionEsc(String(config?.period_label||"Period"))+' '+(i+1)+'</option>').join("");semesterSelect.disabled=!year||!config;if(oldSemester&&Number(oldSemester)<=periodsPerYear)semesterSelect.value=oldSemester;}
 updateSessionAcademicYear();
}
async function loadSessionUnits(){
 const program=selectedSessionProgram(),year=Number($("iaSessionStudyYear")?.value),semesterInYear=Number($("iaSessionBlock")?.value),config=selectedSessionConfig(),sel=$("iaSessionUnit");
 if(!sel)return;sel.disabled=true;sel.innerHTML='<option value="">Loading units…</option>';
 if(!program||!year||!semesterInYear||!config){sel.innerHTML='<option value="">Select programme, intake, year and academic period first</option>';return;}
 const periodLabel=String(config.period_label||"").trim();const globalPeriod=(year-1)*Number(config.periods_per_year)+semesterInYear;const term=periodLabel+" "+globalPeriod;
 try{
  const filters=[program.program_code,program.program_name].filter(Boolean);let data=[],lastError=null;
  for(const value of filters){
   const result=await state.db.from("units_catalog").select("id,unit_code,unit_name,program,block,term,year,status").eq("institution_id",state.institutionId).eq("program",value).eq("year",year).eq("term",term).eq("status","active").order("unit_code",{ascending:true});
   if(result.error){lastError=result.error;continue;}data=result.data||[];if(data.length)break;
  }
  if(lastError&&!data.length)throw lastError;
  iaSessionState.units=data;
  sel.innerHTML='<option value="">Select unit</option>'+data.map(u=>'<option value="'+iaSessionEsc(u.unit_name)+'" data-unit-code="'+iaSessionEsc(u.unit_code)+'" data-unit-id="'+iaSessionEsc(u.id)+'">'+iaSessionEsc(u.unit_code?u.unit_code+" · "+u.unit_name:u.unit_name)+'</option>').join("");
  sel.disabled=!data.length;if(!data.length)sel.innerHTML='<option value="">No active units found for Year '+year+', '+term+'</option>';
  iaSessionNotice(data.length?data.length+" units available · Year "+year+" · "+term:"No active units match this academic period.",!data.length);
 }catch(error){console.error("[Institution Admin Sessions] Unit lookup failed",error);sel.innerHTML='<option value="">Unable to load units</option>';iaSessionNotice("Unit lookup failed: "+error.message,true);}
}
function populateSessionVenues(){
 const select=$("iaSessionVenue");if(!select)return;
 const previous=select.value;
 const values=new Map();
 [...select.options].forEach(option=>{if(option.value)values.set(option.value,{name:option.value,label:option.textContent});});
 iaSessionState.venues.filter(v=>v.is_active!==false).forEach(v=>values.set(v.venue_name,{name:v.venue_name,label:v.venue_name}));
 select.innerHTML=[...values.values()].map(v=>'<option value="'+iaSessionEsc(v.name)+'">'+iaSessionEsc(v.label)+'</option>').join("");
 if(previous&&values.has(previous))select.value=previous;
}
async function addInstitutionVenue(){
 const name=prompt("New venue name");if(!name||!name.trim())return;
 const capacityRaw=prompt("Venue capacity (0 if not specified)","0");if(capacityRaw===null)return;
 const capacity=Math.floor(Math.max(0,Number(capacityRaw)||0));
 const latitudeRaw=prompt("Venue GPS latitude (leave blank if unavailable)","");
 if(latitudeRaw===null)return;
 const longitudeRaw=prompt("Venue GPS longitude (leave blank if unavailable)","");
 if(longitudeRaw===null)return;
 const latitude=latitudeRaw.trim()===""?null:Number(latitudeRaw),longitude=longitudeRaw.trim()===""?null:Number(longitudeRaw);
 if((latitude===null)!==(longitude===null)||(latitude!==null&&(!Number.isFinite(latitude)||latitude < -90||latitude>90))||(longitude!==null&&(!Number.isFinite(longitude)||longitude < -180||longitude>180))){iaSessionNotice("Enter valid paired GPS coordinates or leave both blank.",true);return;}
 try{
  const {error}=await state.db.from("institution_venues").insert({institution_id:state.institutionId,venue_name:name.trim(),capacity,latitude,longitude,geofence_radius:Number($("iaSessionRadius")?.value||100),created_by:state.user.id});
  if(error)throw error;await loadOperationalSessions();$("iaSessionVenue").value=name.trim();iaSessionNotice("Venue added to this institution's venue directory.");
 }catch(error){iaSessionNotice("Venue could not be added: "+error.message,true);}
}
async function editInstitutionVenue(){
 const venue=iaSessionState.venues.find(v=>v.venue_name===$("iaSessionVenue")?.value);if(!venue){iaSessionNotice("Select a venue from the institution venue directory first.",true);return;}
 const name=prompt("Venue name",venue.venue_name);if(name===null||!name.trim())return;
 const capacityRaw=prompt("Venue capacity",String(venue.capacity||0));if(capacityRaw===null)return;
 const capacity=Math.floor(Math.max(0,Number(capacityRaw)||0));
 try{
  const {error}=await state.db.from("institution_venues").update({venue_name:name.trim(),capacity,updated_at:new Date().toISOString()}).eq("id",venue.id).eq("institution_id",state.institutionId);
  if(error)throw error;await loadOperationalSessions();$("iaSessionVenue").value=name.trim();iaSessionNotice("Venue details updated.");
 }catch(error){iaSessionNotice("Venue could not be updated: "+error.message,true);}
}
async function deactivateInstitutionVenue(){
 const venue=iaSessionState.venues.find(v=>v.venue_name===$("iaSessionVenue")?.value);if(!venue){iaSessionNotice("Select a managed venue first.",true);return;}
 if(!confirm("Deactivate venue "+venue.venue_name+"? Existing sessions and attendance history will remain unchanged."))return;
 try{
  const {error}=await state.db.from("institution_venues").update({is_active:false,updated_at:new Date().toISOString()}).eq("id",venue.id).eq("institution_id",state.institutionId);
  if(error)throw error;await loadOperationalSessions();iaSessionNotice("Venue deactivated. Existing timetable records were preserved.");
 }catch(error){iaSessionNotice("Venue could not be deactivated: "+error.message,true);}
}
const iaSessionAttendanceCounts=new Map();
async function showSessionAttendance(sessionId){
 const session=iaSessionState.rows.find(x=>String(x.id)===String(sessionId));
 if(!session||String(session.institution_id)!==String(state.institutionId)){iaSessionNotice("Session is not available in this institution.",true);return;}
 let dialog=document.getElementById("iaSessionAttendanceDialog");
 if(!dialog){
  dialog=document.createElement("dialog");dialog.id="iaSessionAttendanceDialog";
  dialog.style.cssText="width:min(980px,calc(100vw - 24px));max-width:980px;max-height:88dvh;padding:0;border:1px solid #dbe3ee;border-radius:20px;box-shadow:0 24px 80px rgba(2,12,27,.3);color:#17324d;overflow:auto";
  dialog.innerHTML='<header style="position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:20px;background:#fff;border-bottom:1px solid #e2e8f0"><div><small style="color:#64748b;font-weight:800">SESSION ATTENDANCE</small><h2 id="iaSessionAttendanceTitle" style="margin:5px 0">Checked-in students</h2><p id="iaSessionAttendanceMeta" style="margin:0;color:#64748b;font-size:13px"></p></div><button type="button" id="iaSessionAttendanceClose" aria-label="Close" style="width:42px;height:42px;border:1px solid #dbe3ee;border-radius:12px;background:#f8fafc;font-size:24px">×</button></header><div style="padding:18px"><div id="iaSessionAttendanceStats" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:16px"></div><div style="overflow:auto;border:1px solid #e2e8f0;border-radius:13px"><table style="width:100%;border-collapse:collapse;min-width:650px"><thead style="background:#eef4fa"><tr><th style="padding:12px;text-align:left">Student photo</th><th style="padding:12px;text-align:left">Student</th><th style="padding:12px;text-align:left">Admission No.</th><th style="padding:12px;text-align:left">Programme</th><th style="padding:12px;text-align:left">Check-in time</th><th style="padding:12px;text-align:left">Distance</th><th style="padding:12px;text-align:left">Status</th></tr></thead><tbody id="iaSessionAttendanceRows"><tr><td colspan="6" style="padding:24px;text-align:center">Loading…</td></tr></tbody></table></div><p id="iaSessionAttendanceFoot" style="color:#64748b;font-size:12px"></p></div>';
  document.body.append(dialog);dialog.querySelector("#iaSessionAttendanceClose").addEventListener("click",()=>dialog.close());
 }
 const esc=iaTimetableEsc;
 dialog.querySelector("#iaSessionAttendanceTitle").textContent=session.session_title||session.title||"Session attendance";
 dialog.querySelector("#iaSessionAttendanceMeta").textContent=[session.session_date,session.session_time,session.location_name].filter(Boolean).join(" · ");
 dialog.querySelector("#iaSessionAttendanceRows").innerHTML='<tr><td colspan="7" style="padding:24px;text-align:center">Loading check-ins…</td></tr>';
 if(!dialog.open)dialog.showModal();
 try{
  const {data,error}=await state.db.from("geo_attendance_logs").select("id,session_id,user_id,student_id,student_name,registration_number,program,check_in_time,attendance_status,status,is_verified,distance_meters").eq("institution_id",state.institutionId).eq("session_id",sessionId).order("check_in_time",{ascending:false});
  if(error)throw error;const rows=data||[];
  const profileByUser=new Map();
  const userIds=[...new Set(rows.map(r=>r.user_id).filter(Boolean).map(String))];
  if(userIds.length){
   const profiles=await state.db.from("consolidated_user_profiles_table").select("user_id,full_name,profile_photo_url,passport_url,student_id,admission_number").eq("institution_id",state.institutionId).in("user_id",userIds);
   if(profiles.error)console.warn("[Institution Admin Sessions] Student profile photos unavailable:",profiles.error.message);
   (profiles.data||[]).forEach(p=>profileByUser.set(String(p.user_id),p));
  }
  const photoUrlFor=async value=>{
   if(!value)return null;const v=String(value);
   if(/^https?:\/\//i.test(v)&&!/\/storage\/v1\/object\/(?:public|sign|authenticated)\//i.test(v))return v;
   let bucket="user-documents",path=v;
   const match=v.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?.*)?$/);
   if(match){bucket=decodeURIComponent(match[1]);path=decodeURIComponent(match[2]);}
   else if(v.startsWith("user-documents/"))path=v.slice("user-documents/".length);
   else if(v.startsWith("passports/")){bucket="passports";path=v.slice("passports/".length);}
   const result=await state.db.storage.from(bucket).createSignedUrl(path,3600);
   if(result.error){console.warn("[Institution Admin Sessions] Cannot sign student photo:",result.error.message);return null;}
   return result.data?.signedUrl||null;
  };
  await Promise.all(rows.map(async r=>{const p=profileByUser.get(String(r.user_id||""));r._profile=p||null;r._photoUrl=await photoUrlFor(p?.profile_photo_url||p?.passport_url||"");}));
  const present=rows.filter(r=>r.is_verified===true||String(r.attendance_status||r.status||"").toLowerCase()==="present").length;
  const pending=rows.filter(r=>String(r.attendance_status||r.status||"").toLowerCase()==="pending").length;
  dialog.querySelector("#iaSessionAttendanceStats").innerHTML=[["Checked in",rows.length,"#0f766e"],["Present",present,"#059669"],["Pending",pending,"#d97706"]].map(([n,v,c])=>'<div style="padding:14px;border:1px solid #e2e8f0;border-radius:13px;background:#f8fafc"><small>'+n+'</small><strong style="display:block;font-size:26px;color:'+c+'">'+v+'</strong></div>').join("");
  dialog.querySelector("#iaSessionAttendanceRows").innerHTML=rows.length?rows.map(r=>{const status=String(r.attendance_status||r.status||(r.is_verified?"Present":"Pending"));const displayName=r._profile?.full_name||r.student_name||"Student";const initials=displayName.trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"S";const photo=r._photoUrl?'<img src="'+esc(r._photoUrl)+'" alt="'+esc(displayName)+' profile photo" loading="lazy" style="width:46px;height:46px;border-radius:50%;object-fit:cover;border:2px solid #dbeafe" onerror="this.style.display=\'none\';this.parentElement.querySelector(\'span\').hidden=false">':'';
   return '<tr style="border-top:1px solid #e2e8f0"><td style="padding:10px;text-align:center"><div style="position:relative;width:46px;height:46px;margin:auto">'+photo+'<span '+(r._photoUrl?'hidden':'')+' style="width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:#e0e7ff;color:#3730a3;font-weight:800">'+esc(initials)+'</span></div></td><td style="padding:12px;font-weight:700">'+esc(displayName)+'</td><td style="padding:12px">'+esc(r.registration_number||r.student_id||r._profile?.admission_number||r._profile?.student_id||"—")+'</td><td style="padding:12px">'+esc(r.program||"—")+'</td><td style="padding:12px">'+esc(r.check_in_time?new Date(r.check_in_time).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short"}):"—")+'</td><td style="padding:12px">'+esc(r.distance_meters==null?"—":Math.round(Number(r.distance_meters))+" m")+'</td><td style="padding:12px">'+esc(status)+'</td></tr>';}).join(""):'<tr><td colspan="7" style="padding:28px;text-align:center;color:#64748b">No students have checked in to this session yet.</td></tr>';
  dialog.querySelector("#iaSessionAttendanceFoot").textContent=rows.length+" attendance records for this session.";
  iaSessionAttendanceCounts.set(String(sessionId),rows.length);
 }catch(error){dialog.querySelector("#iaSessionAttendanceRows").innerHTML='<tr><td colspan="7" style="padding:24px;color:#b91c1c">Could not load attendance: '+esc(error.message)+'</td></tr>';}
}
async function loadOperationalSessions(){
 const body=$("iaOperationalSessionRows");if(!body||!state.db||!state.institutionId)return;
 body.innerHTML='<tr><td colspan="6" class="ia-empty">Loading sessions…</td></tr>';
 try{
  const [sessions,staff,programmes,configs,intakes,periods,venues]=await Promise.all([
   state.db.from("scheduled_sessions").select("id,session_title,title,session_date,session_time,session_end_time,target_program,program_type,block_term,target_block,year_of_study,semester_in_year,semester_number,academic_year,intake_year,unit_name,unit_code,unit_catalog_id,session_type,lecturer_id,status,is_active,approval_status,location_name,attendance_mode,capacity,target_latitude,target_longitude,target_radius,institution_id,created_by,opened_at,closed_at").eq("institution_id",state.institutionId).order("session_date",{ascending:false}).limit(300),
   loadStaff().then(()=>({data:(state.rows.staff||[]).filter(x=>x.portal_user_id).map(x=>({user_id:x.portal_user_id,full_name:x.full_name||[x.first_name,x.other_names].filter(Boolean).join(" "),program:x.program||"",portal_role:x.portal_role||x.portal_role_id||"",portal_status:x.portal_status||x.status||"",portal_login_enabled:x.portal_login_enabled!==false})),error:null})),
   loadRows("programs","id,program_name,program_code,program_type,category,status",500),
   state.db.from("program_config").select("program_type,program_level,total_periods,total_years,periods_per_year,period_label,academic_year_start_month,period_start_months").eq("institution_id",state.institutionId).eq("is_active",true),
   state.db.from("program_intakes").select("program_id,intake_year,intake_month,intake_name,status").eq("institution_id",state.institutionId).order("intake_year",{ascending:false}),
   state.db.from("program_blocks").select("program_id,block_name,block_sequence,status").eq("institution_id",state.institutionId).eq("status","active").order("block_sequence",{ascending:true}),
   state.db.from("institution_venues").select("id,venue_name,capacity,latitude,longitude,geofence_radius,is_active").eq("institution_id",state.institutionId).eq("is_active",true).order("venue_name",{ascending:true})
  ]);
  if(sessions.error)throw sessions.error;
  iaSessionAttendanceCounts.clear();
  const sessionIds=(sessions.data||[]).map(x=>x.id).filter(Boolean);
  if(sessionIds.length){try{const {data,error}=await state.db.from("geo_attendance_logs").select("session_id").eq("institution_id",state.institutionId).in("session_id",sessionIds);if(error)throw error;(data||[]).forEach(x=>{const k=String(x.session_id);iaSessionAttendanceCounts.set(k,(iaSessionAttendanceCounts.get(k)||0)+1);});}catch(e){console.warn("[Institution Admin Sessions] Attendance counts unavailable:",e.message);}}
  if(intakes.error)throw intakes.error;if(periods.error)throw periods.error;if(configs.error)throw configs.error;
  if(venues.error){console.warn("[Institution Admin Sessions] Venue directory unavailable; continuing without managed venues.",venues.error);iaSessionState.venues=[];const geoStatus=$("iaSessionGeoStatus");if(geoStatus)geoStatus.textContent="Venue directory is unavailable. You can still schedule sessions and capture or enter GPS coordinates; managed venue saving will be available after the venue directory is restored.";}
  iaSessionState.intakes=intakes.data||[];iaSessionState.periods=periods.data||[];iaSessionState.configs=configs.data||[];iaSessionState.venues=venues.data||[];populateSessionVenues();
  if(staff.error)throw staff.error;
  iaSessionState.programmes=(programmes||[]).filter(x=>!x.status||["active","approved"].includes(String(x.status).toLowerCase()));
  const ps=$("iaSessionProgram"),oldProgram=ps?.value;
  if(ps)ps.innerHTML='<option value="">Select programme</option>'+iaSessionState.programmes.map(x=>{const v=x.program_name||x.program_code;return '<option value="'+iaSessionEsc(x.id)+'">'+iaSessionEsc(v)+(x.program_code&&x.program_name?' (' +iaSessionEsc(x.program_code)+')':'')+'</option>';}).join("");
  if(oldProgram&&ps?.querySelector('option[value="'+CSS.escape(oldProgram)+'"]'))ps.value=oldProgram;
  populateSessionIntakes();populateSessionAcademicDropdowns();await loadSessionUnits();
  iaSessionState.rows=sessions.data||[];
  iaSessionState.lecturers=(staff.data||[]).filter(x=>x.user_id&&String(x.portal_role||"").toLowerCase()==="lecturer"&&["active","approved"].includes(String(x.portal_status||"").toLowerCase())&&x.portal_login_enabled!==false);
  const lecturerSelect=$("iaSessionLecturer"),old=lecturerSelect?.value;
  if(lecturerSelect)lecturerSelect.innerHTML='<option value="">Select lecturer</option>'+iaSessionState.lecturers.map(x=>'<option value="'+iaSessionEsc(x.user_id)+'">'+iaSessionEsc(x.full_name||"Lecturer")+(x.program?" · "+iaSessionEsc(x.program):"")+'</option>').join("");
  if(old&&lecturerSelect?.querySelector('option[value="'+CSS.escape(old)+'"]'))lecturerSelect.value=old;
  body.innerHTML=iaSessionState.rows.length?iaSessionState.rows.map(s=>{
   const open=s.status==="active"||s.is_active===true;
   const title=s.session_title||s.title||"Teaching session";
   return '<tr><td><b>'+iaSessionEsc(title)+'</b><small style="display:block;color:var(--ia-muted,#64748b)">'+iaSessionEsc(s.session_type||"Class")+' · '+iaSessionEsc(s.location_name||"Venue not set")+'</small></td><td>'+iaSessionEsc(iaSessionState.lecturers.find(l=>l.user_id===s.lecturer_id)?.full_name||"Unassigned")+'</td><td>'+iaSessionEsc(s.target_program||s.program_type||"—")+'<small style="display:block;color:var(--ia-muted,#64748b)">'+iaSessionEsc((s.year_of_study?"Year "+s.year_of_study+" · ":"")+(s.academic_year?s.academic_year+" · ":"")+(s.target_block||s.block_term||""))+'</small></td><td>'+iaSessionEsc(s.session_date||"—")+' '+iaSessionEsc(String(s.session_time||"").slice(0,5)+(s.session_end_time?" – "+String(s.session_end_time).slice(0,5):""))+'</td><td><button type="button" class="ia-session-action" data-session-action="attendance" data-session-id="'+iaSessionEsc(s.id)+'">'+(iaSessionAttendanceCounts.get(String(s.id))||0)+' checked in · View</button><div style="margin-top:5px"><span class="ia-status">'+(open?"Open":iaSessionEsc(s.status||"Scheduled"))+'</span></div></td><td>'+(open?'<button class="ia-session-action ia-session-close" data-session-action="close" data-session-id="'+iaSessionEsc(s.id)+'">Close</button>':'<button class="ia-session-action ia-session-open" data-session-action="open" data-session-id="'+iaSessionEsc(s.id)+'">Open</button>')+' <button class="ia-session-action" data-session-action="'+(String(s.approval_status||"approved").toLowerCase()==="approved"?"draft":"publish")+'" data-session-id="'+iaSessionEsc(s.id)+'">'+(String(s.approval_status||"approved").toLowerCase()==="approved"?"Return to draft":"Publish")+'</button> <button class="ia-session-action" data-session-action="edit" data-session-id="'+iaSessionEsc(s.id)+'">Edit</button> <button class="ia-session-action" style="color:#b91c1c;border-color:#fecaca" data-session-action="delete" data-session-id="'+iaSessionEsc(s.id)+'">Delete</button></td></tr>';
  }).join(""):'<tr><td colspan="6" class="ia-empty">No operational sessions have been scheduled for this institution.</td></tr>';
  iaSessionNotice(iaSessionState.rows.length+" institution sessions · "+iaSessionState.rows.filter(s=>s.status==="active"||s.is_active===true).length+" open");
 }catch(error){console.error("[Institution Admin Sessions]",error);body.innerHTML='<tr><td colspan="6" class="ia-empty">Could not load sessions: '+iaSessionEsc(error.message)+'</td></tr>';iaSessionNotice("Session loading failed: "+error.message,true);}
}
function resetOperationalSessionForm(){
 closeSessionEditorDialog();
 iaSessionState.editingId=null;
 $("iaSessionEditingId").value="";
 $("iaSessionForm")?.reset();
 $("iaSessionTime").value="09:00";
 $("iaSessionEndTime").value="10:00";
 $("iaSessionCapacity").value="0";
 $("iaSessionMode").value="static";
 $("iaSessionStatusField").value="scheduled";
 $("iaSessionRadius").value="100";
 $("iaSessionSubmit").innerHTML='<i class="fa-solid fa-calendar-plus"></i> Schedule session';
 $("iaSessionCancelEdit").hidden=true;
 iaSessionNotice("Ready to schedule a new session.");
}
function ensureSessionEditorDialog(){
 const form=$("iaSessionForm");if(!form)return null;
 if(window.__iaSessionEditorDialog)return window.__iaSessionEditorDialog;
 const marker=document.createComment("Sessions editor form position");
 form.parentNode.insertBefore(marker,form);
 const dialog=document.createElement("dialog");dialog.id="iaSessionEditorDialog";dialog.className="ia-session-editor-dialog";
 const style=document.createElement("style");style.textContent=`
 #iaSessionEditorDialog{width:min(1040px,calc(100vw - 32px));max-width:1040px;max-height:calc(100dvh - 32px);padding:0;border:1px solid var(--ia-border,#dbe3ee);border-radius:20px;background:var(--ia-card,#fff);color:var(--ia-text,#172b4d);box-shadow:0 24px 80px rgba(2,12,27,.32);overflow:auto}
 #iaSessionEditorDialog::backdrop{background:rgba(8,20,40,.62);backdrop-filter:blur(5px)}
 #iaSessionEditorDialog .ia-session-editor-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 24px;background:var(--ia-card,#fff);border-bottom:1px solid var(--ia-border,#dbe3ee)}
 #iaSessionEditorDialog .ia-session-editor-head h2{margin:0;font-size:20px;font-weight:800}
 #iaSessionEditorDialog .ia-session-editor-head p{margin:5px 0 0;color:var(--ia-muted,#64748b);font-size:13px}
 #iaSessionEditorDialog .ia-session-editor-close{width:38px;height:38px;border:1px solid var(--ia-border,#dbe3ee);border-radius:11px;background:transparent;color:inherit;font-size:22px;cursor:pointer}
 #iaSessionEditorDialog .ia-session-editor-content{padding:18px 24px 24px}
 #iaSessionEditorDialog #iaSessionForm{display:grid!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent}
 #iaSessionEditorDialog #iaSessionForm>label{display:flex;flex-direction:column;gap:7px;font-size:13px;font-weight:700;color:var(--ia-text,#334155);min-width:0}
 #iaSessionEditorDialog #iaSessionForm input,#iaSessionEditorDialog #iaSessionForm select{box-sizing:border-box;width:100%;min-height:43px;padding:9px 11px;border:1px solid var(--ia-border,#cbd5e1);border-radius:10px;background:var(--ia-input-bg,#fff);color:var(--ia-text,#172b4d);font:inherit}
 #iaSessionEditorDialog #iaSessionForm input:focus,#iaSessionEditorDialog #iaSessionForm select:focus{outline:3px solid color-mix(in srgb,var(--cn-institution-secondary,#0d9488) 22%,transparent);border-color:var(--cn-institution-secondary,#0d9488)}
 @media(max-width:640px){#iaSessionEditorDialog{width:calc(100vw - 16px);max-height:calc(100dvh - 16px);border-radius:14px}#iaSessionEditorDialog .ia-session-editor-head{padding:16px}#iaSessionEditorDialog .ia-session-editor-content{padding:14px 16px 18px}}
 `;
 const head=document.createElement("div");head.className="ia-session-editor-head";
 const copy=document.createElement("div");const title=document.createElement("h2");title.id="iaSessionEditorTitle";title.textContent="Edit scheduled session";const desc=document.createElement("p");desc.textContent="Update this individual teaching session. Changes are saved to the session register and connected portals.";copy.append(title,desc);
 const close=document.createElement("button");close.type="button";close.className="ia-session-editor-close";close.setAttribute("aria-label","Close editor");close.textContent="×";close.addEventListener("click",()=>resetOperationalSessionForm());head.append(copy,close);
 const content=document.createElement("div");content.className="ia-session-editor-content";dialog.append(style,head,content);document.body.append(dialog);
 dialog.addEventListener("cancel",event=>{event.preventDefault();resetOperationalSessionForm();});
 content.append(form);
 window.__iaSessionEditorDialog={dialog,form,marker,title};
 return window.__iaSessionEditorDialog;
}
function openSessionEditorDialog(session){
 const editor=ensureSessionEditorDialog();if(!editor)return;
 editor.title.textContent="Edit scheduled session";
 const desc=editor.dialog.querySelector(".ia-session-editor-head p");
 if(desc)desc.textContent="Editing: "+(session.session_title||session.title||"Scheduled session")+" · Update the session details and save your changes.";
 if(!editor.dialog.open)editor.dialog.showModal();
}
function closeSessionEditorDialog(){
 const editor=window.__iaSessionEditorDialog;if(!editor)return;
 if(editor.marker?.parentNode)editor.marker.parentNode.insertBefore(editor.form,editor.marker.nextSibling);
 if(editor.dialog.open)editor.dialog.close();
}
async function beginEditOperationalSession(id){
 const session=iaSessionState.rows.find(x=>String(x.id)===String(id));
 if(!session||String(session.institution_id)!==String(state.institutionId))throw new Error("Session is not available in this institution.");
 const program=iaSessionState.programmes.find(p=>{
  const norm=v=>String(v||"").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
  return [p.program_code,p.program_name].some(v=>norm(v)===norm(session.program_type)||norm(v)===norm(session.target_program));
 });
 if(!program)throw new Error("The session programme is no longer active or cannot be matched. Restore the programme before editing.");
 $("iaSessionProgram").value=String(program.id);
 populateSessionIntakes();
 $("iaSessionIntake").value=String(session.intake_year||"");
 populateSessionAcademicDropdowns();
 const localPeriod=Number(session.semester_in_year)||Number(session.semester_number)>0
  ? (Number(session.semester_in_year)||((Number(session.semester_number)-1)%Number(selectedSessionConfig()?.periods_per_year||1))+1)
  : Number(String(session.block_term||session.target_block||"").match(/[0-9]+/)?.[0])||"";
 $("iaSessionStudyYear").value=String(session.year_of_study||"");
 populateSessionAcademicDropdowns();
 $("iaSessionBlock").value=String(localPeriod||"");
 updateSessionAcademicYear();
 await loadSessionUnits();
 $("iaSessionUnit").value=String(session.unit_name||"");
 $("iaSessionLecturer").value=String(session.lecturer_id||"");
 $("iaSessionTitle").value=String(session.session_title||session.title||"");
 $("iaSessionType").value=String(session.session_type||"Class");
 $("iaSessionDate").value=String(session.session_date||"").slice(0,10);
 $("iaSessionTime").value=String(session.session_time||"09:00").slice(0,5);
 $("iaSessionEndTime").value=String(session.session_end_time||"10:00").slice(0,5);
 const venue=String(session.location_name||"Lecture Hall");
 if(!$("iaSessionVenue").querySelector('option[value="'+CSS.escape(venue)+'"]')){
  const option=document.createElement("option");option.value=venue;option.textContent=venue;$("iaSessionVenue").append(option);
 }
 $("iaSessionVenue").value=venue;
 $("iaSessionCapacity").value=String(session.capacity??0);
 $("iaSessionMode").value=String(session.attendance_mode||"static");
 $("iaSessionStatusField").value=String(session.status||"scheduled").toLowerCase();
 $("iaSessionRadius").value=String(session.target_radius||100);
 $("iaSessionLatitude").value=session.target_latitude??"";
 $("iaSessionLongitude").value=session.target_longitude??"";
 iaSessionState.editingId=String(session.id);
 $("iaSessionEditingId").value=String(session.id);
 $("iaSessionPublication").value=String(session.approval_status||"approved").toLowerCase();
 $("iaSessionSubmit").innerHTML='<i class="fa-solid fa-floppy-disk"></i> Save session changes';
 $("iaSessionCancelEdit").hidden=false;
 iaSessionNotice("Editing "+(session.session_title||session.title||"session")+". Review the fields and save your changes.");
 openSessionEditorDialog(session);
 $("iaSessionTitle").focus({preventScroll:true});
}
async function checkOperationalSessionConflict(payload,excludeId){
 const {data,error}=await state.db.from("scheduled_sessions").select("id,session_title,title,session_time,session_end_time,session_date,lecturer_id,location_name,target_program,intake_year,year_of_study,semester_in_year,status").eq("institution_id",state.institutionId).eq("session_date",payload.session_date);
 if(error)throw error;
 const minutes=value=>{const [h,m]=String(value||"").slice(0,5).split(":").map(Number);return Number.isFinite(h)&&Number.isFinite(m)?h*60+m:null;};
 const start=minutes(payload.session_time),end=minutes(payload.session_end_time)||((start??0)+60);
 const cohort=s=>String(s.target_program||"").toLowerCase()===String(payload.target_program||"").toLowerCase()&&String(s.intake_year||"")===String(payload.intake_year||"")&&Number(s.year_of_study||0)===Number(payload.year_of_study||0)&&Number(s.semester_in_year||0)===Number(payload.semester_in_year||0);
 for(const existing of data||[]){
  if(String(existing.id)===String(excludeId||"")||String(existing.status||"").toLowerCase()==="cancelled")continue;
  const otherStart=minutes(existing.session_time),otherEnd=minutes(existing.session_end_time)||((otherStart??0)+60);
  if(start===null||otherStart===null||!(start<otherEnd&&otherStart<end))continue;
  if(payload.lecturer_id&&existing.lecturer_id===payload.lecturer_id)return "Lecturer clash: this lecturer already has a session at "+String(payload.session_time).slice(0,5)+".";
  if(payload.location_name&&String(existing.location_name||"").trim().toLowerCase()===String(payload.location_name).trim().toLowerCase())return "Venue clash: "+payload.location_name+" is already allocated at this time.";
  if(cohort(existing))return "Cohort clash: this programme, intake, year and academic period already have a session at this time.";
 }
 return null;
}
async function saveOperationalSession(event){
 event.preventDefault();if(iaSessionState.busy)return;
 const editingId=iaSessionState.editingId||$("iaSessionEditingId")?.value||null;
 const lecturer=iaSessionState.lecturers.find(x=>x.user_id===$("iaSessionLecturer")?.value);
 if(!lecturer){iaSessionNotice("Select a lecturer assigned to this institution.",true);return;}
 const userId=state.user?.id;if(!userId){iaSessionNotice("Your administrator session has expired. Sign in again.",true);return;}
 const requiredFields=[["iaSessionTitle","Enter a session title."],["iaSessionProgram","Select a programme."],["iaSessionIntake","Select an intake year."],["iaSessionStudyYear","Select a year of study."],["iaSessionBlock","Select an academic period."],["iaSessionUnit","Select a unit."],["iaSessionLecturer","Select a lecturer."],["iaSessionDate","Select the session date."],["iaSessionTime","Enter a start time."],["iaSessionEndTime","Enter an end time."]];
 for(const [fieldId,hint] of requiredFields){const field=$(fieldId);if(!field||!String(field.value||"").trim()){iaSessionNotice(hint,true);field?.focus();field?.scrollIntoView({behavior:"smooth",block:"center"});return;}}

 const selectedProgram=selectedSessionProgram(),selectedConfig=selectedSessionConfig();
 const studyYear=Number($("iaSessionStudyYear").value),periodInYear=Number($("iaSessionBlock").value);
 const periodsPerYear=Number(selectedConfig?.periods_per_year),periodLabel=String(selectedConfig?.period_label||"").trim();
 if(!selectedProgram||!selectedConfig||!Number.isInteger(studyYear)||studyYear<1||!Number.isInteger(periodInYear)||periodInYear<1||periodInYear>periodsPerYear||!periodLabel){iaSessionNotice("Select a valid programme, intake, year and institutional academic period.",true);return;}
 const globalPeriodSequence=(studyYear-1)*periodsPerYear+periodInYear,localPeriodLabel=periodLabel+" "+periodInYear;
 const venue=$("iaSessionVenue").value.trim()||"Lecture Hall",isFlexibleVenue=/^(flexible|remote)/i.test(venue),venueRecord=iaSessionState.venues.find(v=>v.venue_name===venue),geo=resolveIASessionGeo(venue)||(venueRecord&&venueRecord.latitude!=null&&venueRecord.longitude!=null?{lat:Number(venueRecord.latitude),lng:Number(venueRecord.longitude),radius:Number(venueRecord.geofence_radius||100)}:null);
 const latitude=$("iaSessionLatitude").value===""?geo?.lat??null:Number($("iaSessionLatitude").value);
 const longitude=$("iaSessionLongitude").value===""?geo?.lng??null:Number($("iaSessionLongitude").value);
 if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test($("iaSessionEndTime").value)||$("iaSessionEndTime").value<=$("iaSessionTime").value){iaSessionNotice("End time must be later than the start time.",true);return;}
 if((!isFlexibleVenue&&$("iaSessionMode").value!=="flexible"&&(latitude===null)!==(longitude===null))||(latitude!==null&&(!Number.isFinite(latitude)||latitude < -90||latitude>90))||(longitude!==null&&(!Number.isFinite(longitude)||longitude < -180||longitude>180)) ){iaSessionNotice("Enter valid GPS coordinates, or leave both blank to use the venue defaults.",true);return;}
 const nextStatus=String($("iaSessionStatusField").value||"scheduled").toLowerCase();
 const publication=String($("iaSessionPublication")?.value||"draft").toLowerCase();
 if(nextStatus==="active"&&publication!=="approved"){iaSessionNotice("You selected Active / Open. Change Publication to “Publish to portals” before saving, or change Session status to Scheduled.",true);$("iaSessionPublication")?.focus();return;}
 const isActive=nextStatus==="active";
 const payload={session_title:$("iaSessionTitle").value.trim(),title:$("iaSessionTitle").value.trim(),session_date:$("iaSessionDate").value,session_time:$("iaSessionTime").value,session_end_time:$("iaSessionEndTime").value,intake_year:String($("iaSessionIntake").value),year_of_study:studyYear,semester_in_year:periodInYear,semester_number:globalPeriodSequence,academic_year:$("iaSessionAcademicYear").value,unit_catalog_id:$("iaSessionUnit").selectedOptions?.[0]?.dataset.unitId||null,target_program:selectedProgram.program_name||selectedProgram.program_code||"",program_type:selectedProgram.program_code||selectedProgram.program_type||"",block_term:localPeriodLabel,target_block:localPeriodLabel,unit_name:$("iaSessionUnit").value.trim()||null,unit_code:$("iaSessionUnit").selectedOptions?.[0]?.dataset.unitCode||null,session_type:$("iaSessionType").value,location_name:venue,lecturer_id:lecturer.user_id,institution_id:state.institutionId,attendance_mode:(isFlexibleVenue?"flexible":$("iaSessionMode").value||"static"),capacity:Number($("iaSessionCapacity")?.value||0),target_latitude:latitude,target_longitude:longitude,target_radius:Number($("iaSessionRadius")?.value||100),status:nextStatus,approval_status:publication,is_active:isActive};
 const repeatWeekly=!editingId&&$("iaSessionRepeat")?.value==="weekly";
 const repeatWeeks=repeatWeekly?Math.min(20,Math.max(2,Number($("iaSessionRepeatWeeks")?.value)||2)):1;
 const occurrences=Array.from({length:repeatWeeks},(_,index)=>({...payload,session_date:(()=>{const d=new Date(payload.session_date+"T12:00:00");d.setDate(d.getDate()+index*7);return d.toISOString().slice(0,10);})()}));
 try{
  for(const occurrence of occurrences){
   const conflict=await checkOperationalSessionConflict(occurrence,editingId);
   if(conflict){iaSessionNotice(conflict+" Conflicting sessions were not saved.",true);return;}
  }
 }catch(conflictError){iaSessionNotice("Conflict check could not be completed: "+conflictError.message,true);return;}
 iaSessionState.busy=true;const btn=$("iaSessionSubmit");if(btn)btn.disabled=true;
 try{
  let result;
  if(editingId){
   const original=iaSessionState.rows.find(row=>String(row.id)===String(editingId));
   if(!original||String(original.institution_id)!==String(state.institutionId))throw new Error("Session is outside this institution.");
   const {count,error:historyError}=await state.db.from("geo_attendance_logs").select("id",{count:"exact",head:true}).eq("session_id",editingId).neq("role","lecturer");
   if(historyError)throw historyError;
   const dateChanged=String(payload.session_date)!==String(original.session_date||"").slice(0,10);
   const timeChanged=String(payload.session_time).slice(0,5)!==String(original.session_time||"").slice(0,5);
   if(Number(count||0)>0&&(dateChanged||timeChanged)){
    const {error}=await state.db.from("scheduled_sessions").insert({...payload,created_by:original.created_by||userId,approval_status:payload.approval_status||original.approval_status||"approved",status:"scheduled",is_active:false,opened_at:null,closed_at:null,created_at:new Date().toISOString()});
    if(error)throw error;
    iaSessionNotice("A new session occurrence was created for the revised date/time. The original attendance register remains unchanged.");
   }else{
    result=await state.db.from("scheduled_sessions").update(payload).eq("id",editingId).eq("institution_id",state.institutionId).select("id");
    if(result.error)throw result.error;if(!result.data?.length)throw new Error("No session was updated. Check institutional permissions.");
    iaSessionNotice("All session fields updated successfully.");
   }
  }else{
   const rows=occurrences.map(occurrence=>({...occurrence,created_by:userId,approval_status:payload.approval_status,created_at:new Date().toISOString()}));
   result=await state.db.from("scheduled_sessions").insert(rows);
   if(result.error)throw result.error;
   iaSessionNotice(repeatWeekly?rows.length+" weekly session occurrences scheduled and assigned.":"Session scheduled and assigned to the lecturer.");
  }
  resetOperationalSessionForm();await loadOperationalSessions();
 }catch(error){console.error("[Institution Admin Sessions] Save failed",error);iaSessionNotice("Unable to save session: "+error.message,true);}
 finally{iaSessionState.busy=false;if(btn)btn.disabled=false;}
}
async function deleteOperationalSession(id){
 if(iaSessionState.busy)return;
 const session=iaSessionState.rows.find(x=>String(x.id)===String(id));
 if(!session||String(session.institution_id)!==String(state.institutionId)){iaSessionNotice("Session is not available in this institution.",true);return;}
 if(!confirm("Delete session '"+(session.session_title||session.title||"Teaching session")+"'? This is allowed only when no student attendance history is attached."))return;
 iaSessionState.busy=true;
 try{
  const {count,error:countError}=await state.db.from("geo_attendance_logs").select("id",{count:"exact",head:true}).eq("session_id",id).neq("role","lecturer");
  if(countError)throw countError;
  if(Number(count||0)>0)throw new Error("This session has attendance history. It cannot be deleted; close or cancel it to preserve the register.");
  const {data,error}=await state.db.from("scheduled_sessions").delete().eq("id",id).eq("institution_id",state.institutionId).select("id");
  if(error)throw error;if(!data?.length)throw new Error("No session was deleted. Check institutional permissions.");
  iaSessionNotice("Session deleted. No student attendance history was removed.");await loadOperationalSessions();
 }catch(error){iaSessionNotice("Unable to delete session: "+error.message,true);}
 finally{iaSessionState.busy=false;}
}
async function actOperationalSession(id,action){
 if(iaSessionState.busy)return;
 const session=iaSessionState.rows.find(x=>x.id===id);if(!session)return;
 if(action==="publish"||action==="draft"){const approval_status=action==="publish"?"approved":"draft";try{const {data,error}=await state.db.from("scheduled_sessions").update({approval_status}).eq("id",id).eq("institution_id",state.institutionId).select("id");if(error)throw error;if(!data?.length)throw new Error("No session publication state was changed.");iaSessionNotice(approval_status==="approved"?"Timetable session published.":"Session returned to draft.");await loadOperationalSessions();}catch(error){iaSessionNotice("Publication update failed: "+error.message,true);}return;}
 if(action==="edit"){try{await beginEditOperationalSession(id);}catch(error){iaSessionNotice("Unable to open editor: "+error.message,true);}return;}
 if(action==="delete"){await deleteOperationalSession(id);return;}
 const opening=action==="open";if(opening&&session.approval_status&&String(session.approval_status).toLowerCase()!=="approved"){iaSessionNotice("Publish this timetable entry before opening attendance.",true);return;}if(opening&&String(session.session_date||"").slice(0,10)!==new Date().toLocaleDateString("en-CA",{timeZone:"Africa/Nairobi"})){iaSessionNotice("Attendance can only be opened on the scheduled date. Reschedule to create a new occurrence.",true);return;}if(!confirm((opening?"Open":"Close")+" attendance for "+(session.session_title||session.title||"this session")+"?"))return;
 iaSessionState.busy=true;
 try{
  const update=opening?{status:"active",is_active:true,opened_at:new Date().toISOString(),closed_at:null}:{status:"closed",is_active:false,closed_at:new Date().toISOString()};
  const {data,error}=await state.db.from("scheduled_sessions").update(update).eq("id",id).eq("institution_id",state.institutionId).select("id");
  if(error)throw error;if(!data?.length)throw new Error("No session was updated. Check your permissions.");
  iaSessionNotice(opening?"Attendance is open for this session.":"Attendance is closed. Existing records are retained.");await loadOperationalSessions();
 }catch(error){iaSessionNotice("Unable to update attendance session: "+error.message,true);}
 finally{iaSessionState.busy=false;}
}

function fill(id,rows,placeholder,labelFn){
 const el=$(id);if(!el)return;const previous=el.value,values=Array.isArray(rows)?rows:[];
 el.innerHTML='<option value="">Select '+iaTimetableEsc(placeholder||'option')+'</option>'+values.map(row=>{
  const label=typeof labelFn==='function'?labelFn(row):row?.name||row?.label||row?.venue_name||row?.program_name||row?.course_name||String(row??'');
  const value=row&&typeof row==='object'?(row.id??row.user_id??row.venue_name??label):label;
  return '<option value="'+iaTimetableEsc(value)+'">'+iaTimetableEsc(label)+'</option>';
 }).join('');
 if(previous&&[...el.options].some(o=>o.value===previous))el.value=previous;
}
let iaTimetableEntries=[];
async function syncInstitutionTimetablePortalRows(rows){
 const requested=(rows||[]).filter(x=>x?.institution_timetable_entry_id);
 if(!requested.length)return;
 const ids=requested.map(x=>x.institution_timetable_entry_id);
 const canonical=await state.db.from("institution_timetable_entries").select("id,publication_status").eq("institution_id",state.institutionId).in("id",ids);
 if(canonical.error)throw canonical.error;
 const published=new Set((canonical.data||[]).filter(x=>x.publication_status==="published").map(x=>String(x.id)));
 const hiddenIds=ids.filter(id=>!published.has(String(id)));
 if(hiddenIds.length){const removed=await state.db.from("timetables").delete().eq("institution_id",state.institutionId).in("institution_timetable_entry_id",hiddenIds);if(removed.error)throw removed.error;}
 const payloads=requested.filter(x=>published.has(String(x.institution_timetable_entry_id)));
 if(!payloads.length)return;
 const found=await state.db.from("timetables").select("id,institution_timetable_entry_id").eq("institution_id",state.institutionId).in("institution_timetable_entry_id",ids);
 if(found.error)throw found.error;
 const existing=new Map((found.data||[]).map(x=>[String(x.institution_timetable_entry_id),x.id]));
 const inserts=[];
 for(const row of payloads){
  const id=existing.get(String(row.institution_timetable_entry_id));
  if(!id){inserts.push(row);continue;}
  const updated=await state.db.from("timetables").update(row).eq("id",id).eq("institution_id",state.institutionId);
  if(updated.error)throw updated.error;
 }
 if(inserts.length){const inserted=await state.db.from("timetables").insert(inserts);if(inserted.error)throw inserted.error;}
}
function iaTimetableDateValue(d){return String(d||"").slice(0,10);}
function iaTimetableMinutes(value){const p=String(value||"").slice(0,5).split(":").map(Number);return p.length===2&&p.every(Number.isFinite)?p[0]*60+p[1]:NaN;}
function iaTimetableFindConflicts(candidates,existing=[],excludeIds=[]){
 const all=[...(existing||[]).filter(x=>!excludeIds.includes(String(x.id))),...(candidates||[]).map((x,i)=>({...x,__candidateIndex:i}))],out=[];
 const same=(a,b)=>String(a||"").trim().toLowerCase()===String(b||"").trim().toLowerCase();
 for(let i=0;i<all.length;i++){const a=all[i],as=iaTimetableMinutes(a.start_time),ae=iaTimetableMinutes(a.end_time);if(!Number.isFinite(as)||!Number.isFinite(ae)||ae<=as)continue;
  for(let j=i+1;j<all.length;j++){const b=all[j];if(iaTimetableDateValue(a.session_date)!==iaTimetableDateValue(b.session_date))continue;const bs=iaTimetableMinutes(b.start_time),be=iaTimetableMinutes(b.end_time);if(!Number.isFinite(bs)||!Number.isFinite(be)||Math.max(as,bs)>=Math.min(ae,be))continue;
   const reasons=[];if(a.lecturer_name&&b.lecturer_name&&same(a.lecturer_name,b.lecturer_name))reasons.push("lecturer");if(a.venue&&b.venue&&!/^flexible \/ remote$/i.test(a.venue)&&same(a.venue,b.venue))reasons.push("venue");if(a.programme&&same(a.programme,b.programme)&&same(a.intake_year,b.intake_year)&&same(a.year_of_study,b.year_of_study))reasons.push("same class");if(reasons.length)out.push({a,b,reasons});
  }
 }
 return out;
}
async function iaTimetableValidateConflicts(rows,excludeIds=[]){
 const dates=[...new Set((rows||[]).map(x=>iaTimetableDateValue(x.session_date)).filter(Boolean))];if(!dates.length)return [];
 const r=await state.db.from("institution_timetable_entries").select("id,session_date,start_time,end_time,lecturer_name,venue,programme,intake_year,year_of_study,session_title,course_name").eq("institution_id",state.institutionId).in("session_date",dates);if(r.error)throw r.error;return iaTimetableFindConflicts(rows,r.data||[],excludeIds);
}
function iaTimetableFormatConflicts(items){return items.slice(0,12).map(c=>c.a.session_date+" "+String(c.a.start_time).slice(0,5)+"–"+String(c.a.end_time).slice(0,5)+": "+c.reasons.join(", ")+" clash ("+(c.a.session_title||c.a.course_name||"Session")+" / "+(c.b.session_title||c.b.course_name||"Session")+")").join("\n")+(items.length>12?"\n…and "+(items.length-12)+" more.":"");}
function iaTimetableWeekStart(value){const d=new Date((value||new Date().toISOString().slice(0,10))+"T12:00:00");const day=(d.getDay()+6)%7;d.setDate(d.getDate()-day);return d.toISOString().slice(0,10);}
function iaTimetableEsc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

let iaTimetableLookups={programmes:[],courses:[],lecturers:[],intakes:[],venues:[],blocks:[],configs:[]};
function iaTimetableNorm(value){return String(value??"").trim().toLowerCase().replace(/\\s+/g," ");}
function iaTimetableSelectedProgram(){const value=$("iaTimetableProgramme")?.value||"";return iaTimetableLookups.programmes.find(x=>String(x.id)===value||(x.program_name||x.program_code)===value)||null;}
function iaTimetableUnitsFor(program,block){
 const programName=iaTimetableNorm(program?.program_name),programCode=iaTimetableNorm(program?.program_code),programId=String(program?.id||"");
 return iaTimetableLookups.courses.filter(course=>{
  const target=iaTimetableNorm(course.target_program);
  const belongs=!target||target===programName||target===programCode||target===programId||programName.includes(target)||target.includes(programName)||programCode.includes(target)||target.includes(programCode);
  const courseBlock=iaTimetableNorm(course.block);
  const period=!block||!courseBlock||courseBlock===iaTimetableNorm(block);
  return belongs&&period;
 });
}
function refreshTimetableUnitOptions(preserve){
 const el=$("iaTimetableCourse");if(!el)return;
 const previous=preserve?el.value:"",program=iaTimetableSelectedProgram(),block=$("iaTimetableBlock")?.value||"";
 const units=program?iaTimetableUnitsFor(program,block):[];
 fill("iaTimetableCourse",units,"unit",x=>x.course_name||x.name||x.unit_code||x.code);
 if(previous&&[...el.options].some(option=>option.value===previous))el.value=previous;
 if(!units.length&&program){el.innerHTML='<option value="">No units found for this programme / period</option>';}
}
async function loadTimetableLookups(){
 const queries=await Promise.all([
  state.db.from("programs").select("id,program_name,program_code,program_type,duration_months").eq("institution_id",state.institutionId).order("program_name"),
  state.db.from("courses").select("id,course_name,name,code,unit_code,target_program,block").eq("institution_id",state.institutionId).order("course_name"),
  loadStaff().then(()=>({data:(state.rows.staff||[]).filter(x=>x.portal_user_id).map(x=>({user_id:x.portal_user_id,full_name:x.full_name||[x.first_name,x.other_names].filter(Boolean).join(" "),portal_role:x.portal_role||"",portal_status:x.portal_status||x.status||""})),error:null})),
  state.db.from("institution_venues").select("venue_name").eq("institution_id",state.institutionId).eq("is_active",true).order("venue_name"),
  state.db.from("program_intakes").select("program_id,intake_year,intake_name").eq("institution_id",state.institutionId).order("intake_year",{ascending:false}),
  state.db.from("program_blocks").select("program_id,block_name,block_sequence").eq("institution_id",state.institutionId).eq("status","active").order("block_sequence"),
  state.db.from("program_config").select("program_type,program_level,total_years,total_periods,periods_per_year").eq("institution_id",state.institutionId)
 ]);
 for(const [index,result] of queries.entries())if(result?.error){if([0,1,4,5,6].includes(index))throw new Error("Required timetable lookup "+index+" failed: "+result.error.message);console.warn("[Institution timetable] Optional lookup "+index+" failed:",result.error.message);}
 iaTimetableLookups.programmes=queries[0].data||[];iaTimetableLookups.courses=queries[1].data||[];
 iaTimetableLookups.lecturers=(queries[2].data||[]).filter(x=>String(x.portal_role||"").toLowerCase()==="lecturer"&&["active","approved"].includes(String(x.portal_status||"active").toLowerCase()));
 iaTimetableLookups.venues=(queries[3].data||[]).map(x=>x.venue_name).filter(Boolean);iaTimetableLookups.intakes=queries[4].data||[];iaTimetableLookups.blocks=queries[5].data||[];iaTimetableLookups.configs=queries[6]?.data||[];
 const intake=$("iaTimetableIntake");if(intake)intake.innerHTML='<option value="">Select intake</option>'+[...new Set(iaTimetableLookups.intakes.map(x=>String(x.intake_year)))].map(y=>'<option>'+iaTimetableEsc(y)+'</option>').join("");
 const study=$("iaTimetableYear");if(study)study.innerHTML='<option value="">Select programme first</option>';
 const period=$("iaTimetableBlock");if(period)period.innerHTML='<option value="">Select period</option>'+[...new Set(iaTimetableLookups.blocks.map(x=>x.block_name).filter(Boolean))].map(x=>'<option>'+iaTimetableEsc(x)+'</option>').join("");
 fill("iaTimetableProgramme",iaTimetableLookups.programmes,"programme",x=>x.program_name||x.program_code);
 fill("iaTimetableLecturer",iaTimetableLookups.lecturers,"lecturer",x=>x.full_name||x.name||x.staff_name||x.email);
 fill("iaTimetableVenue",iaTimetableLookups.venues,"venue",x=>x);
 const populateTimetableStudyYears=program=>{
  const study=$("iaTimetableYear");if(!study)return;
  const type=String(program?.program_type||"").trim().toLowerCase();
  const config=iaTimetableLookups.configs.find(x=>String(x.program_type||x.program_level||"").trim().toLowerCase()===type);
  const configured=Number(config?.total_years)||0,months=Number(program?.duration_months)||0;
  const years=configured>0?Math.ceil(configured):months>0?Math.ceil(months/12):0,previous=study.value;
  study.innerHTML=years?'<option value="">Select year</option>'+Array.from({length:years},(_,i)=>'<option value="'+(i+1)+'">Year '+(i+1)+'</option>').join(""):'<option value="">Programme duration not configured</option>';
  if(previous&&Number(previous)<=years)study.value=previous;
  study.disabled=!years;
 };
 $("iaTimetableProgramme").onchange=()=>{
  const selected=iaTimetableSelectedProgram();populateTimetableStudyYears(selected);
  const intakeOptions=iaTimetableLookups.intakes.filter(x=>!selected||String(x.program_id)===String(selected.id));
  const intakeEl=$("iaTimetableIntake");if(intakeEl)intakeEl.innerHTML='<option value="">Select intake</option>'+[...new Set(intakeOptions.map(x=>String(x.intake_year)))].map(y=>'<option>'+iaTimetableEsc(y)+'</option>').join("");
  const blockOptions=iaTimetableLookups.blocks.filter(x=>!selected||String(x.program_id)===String(selected.id));
  const blockEl=$("iaTimetableBlock");if(blockEl)blockEl.innerHTML='<option value="">Select period</option>'+blockOptions.map(x=>'<option>'+iaTimetableEsc(x.block_name)+'</option>').join("");
  refreshTimetableUnitOptions(false);updateTimetableEntryPreview();
 };
 $("iaTimetableBlock").onchange=()=>{refreshTimetableUnitOptions(false);renderInstitutionTimetable();updateTimetableEntryPreview();};
 populateTimetableStudyYears(iaTimetableSelectedProgram());
}
function updateTimetableEntryPreview(){
 const ids=["iaTimetableTitle","iaTimetableProgramme","iaTimetableIntake","iaTimetableYear","iaTimetableBlock","iaTimetableCourse","iaTimetableLecturer","iaTimetableDate","iaTimetableStart","iaTimetableEnd","iaTimetableVenue"];
 const v=id=>$(id)?.selectedOptions?.[0]?.textContent||$(id)?.value||"";
 const d=$("iaTimetableDate")?.value?new Date($("iaTimetableDate").value+"T12:00:00").toLocaleDateString("en-KE",{weekday:"long",day:"numeric",month:"long",year:"numeric"}):"Date not selected";
 $("iaTimetableEntryPreviewText").textContent=[v("iaTimetableTitle")||"Class",v("iaTimetableProgramme"),v("iaTimetableBlock"),v("iaTimetableCourse"),v("iaTimetableLecturer"),d,(v("iaTimetableStart")+"–"+v("iaTimetableEnd")),v("iaTimetableVenue")].filter(Boolean).join(" · ");
}
function exportInstitutionTimetable(){
 const start=iaTimetableWeekStart($("iaTimetableWeek")?.value),duration=Math.max(1,Math.min(14,Number($("iaTimetableDuration")?.value)||4)),endDate=new Date(start+"T12:00:00");endDate.setDate(endDate.getDate()+duration*7-1);const end=endDate.toISOString().slice(0,10);
 const program=$("iaTimetableProgrammeFilter")?.value||"",intake=$("iaTimetableIntakeFilter")?.value||"",year=$("iaTimetableYearFilter")?.value||"",block=$("iaTimetableBlockFilter")?.value||"";
 const entries=iaTimetableEntries.filter(x=>(!program||x.programme===program)&&(!intake||String(x.intake_year||"")===intake)&&(!year||String(x.year_of_study||"")===year)&&(!block||x.block===block)&&iaTimetableDateValue(x.session_date)>=start&&iaTimetableDateValue(x.session_date)<=end);
 if(!entries.length){message("There are no timetable entries for the selected class and "+duration+"-week period.",true);return;}
 const w=window.open("","_blank");if(!w){message("Allow pop-ups to export the timetable.",true);return;}
 const esc=iaTimetableEsc,inst=state.institution||{},name=inst.name||"Institutional Academic Timetable";
 const logo=inst.logo_url&&/^https:\/\//i.test(inst.logo_url)?'<img class="brand-logo" src="'+esc(inst.logo_url)+'" alt="Institution logo">':"";
 const programLabel=program?iaTimetableProgramLabel(program):"All programmes";
 const classLine=[programLabel,intake?("Intake "+intake):"",year?(/^year/i.test(year)?year:"Year "+year):"",block].filter(Boolean).join(" · ");
 const first=new Date(start+"T12:00:00"),last=new Date(end+"T12:00:00");
 const dateRange=first.toLocaleDateString("en-KE",{day:"numeric",month:"short",year:"numeric"})+" – "+last.toLocaleDateString("en-KE",{day:"numeric",month:"short",year:"numeric"});
 const lecturers=[...new Set(entries.map(x=>x.lecturer_name||"Unassigned"))].sort();
 const legend=lecturers.map(person=>'<span class="key"><i style="background:'+timetableLecturerColour(person)+'"></i>'+esc(person)+'</span>').join("");
 const days=["MON","TUE","WED","THU","FRI"];
 const weeks=Array.from({length:duration},(_,wi)=>{
  const ws=new Date(start+"T12:00:00");ws.setDate(ws.getDate()+wi*7);
  const daysHtml=Array.from({length:5},(_,di)=>{
   const d=new Date(ws);d.setDate(d.getDate()+di);const key=d.toISOString().slice(0,10);
   const cells=[0,1,2].map(slot=>{
    const items=entries.filter(x=>iaTimetableDateValue(x.session_date)===key&&timetableSlotFor(x)===slot).sort((a,b)=>String(a.start_time).localeCompare(String(b.start_time)));
    return items.map(x=>'<article class="lesson" style="background:'+timetableLecturerColour(x.lecturer_name)+'"><b>'+esc(x.course_name||x.session_title||"Class")+'</b>'+(x.session_title&&x.course_name&&x.session_title!==x.course_name?'<em>'+esc(x.session_title)+'</em>':"")+'<strong>■ '+esc(x.lecturer_name||"Lecturer TBA")+'</strong><small>'+esc(x.venue||"Venue TBA")+'</small><small>'+esc(String(x.start_time||"").slice(0,5))+' – '+esc(String(x.end_time||"").slice(0,5))+'</small></article>').join("")||'<span class="empty">—</span>';
   });
   const label=d.toLocaleDateString("en-KE",{day:"2-digit",month:"short"}).toUpperCase();
   return '<tr><th class="day">'+days[di]+'<small>'+label+'</small></th><td>'+cells[0]+'</td><td class="pause">BREAK</td><td>'+cells[1]+'</td><td class="pause">LUNCH</td><td>'+cells[2]+'</td></tr>';
  }).join("");
  return '<section class="week"><h2>WEEK '+(wi+1)+'</h2><table><colgroup><col style="width:9%"><col style="width:25%"><col style="width:5%"><col style="width:25%"><col style="width:5%"><col style="width:31%"></colgroup><thead><tr><th>DAY</th><th>8:00 – 10:30 AM</th><th></th><th>11:00 AM – 1:00 PM</th><th></th><th>2:00 – 5:00 PM</th></tr></thead><tbody>'+daysHtml+'</tbody></table></section>';
 }).join("");
 const hoursFor=x=>{const a=String(x.start_time||"").split(":").map(Number),b=String(x.end_time||"").split(":").map(Number);return a.length>1&&b.length>1?Math.max(0,((b[0]*60+b[1])-(a[0]*60+a[1]))/60):0;};
 const summaries=new Map();entries.forEach(x=>{const key=(x.course_name||x.session_title||"Unspecified unit")+"||"+(x.lecturer_name||"Unassigned");const old=summaries.get(key)||{unit:x.course_name||x.session_title||"Unspecified unit",lecturer:x.lecturer_name||"Unassigned",hours:0,sessions:0};old.hours+=hoursFor(x);old.sessions++;summaries.set(key,old);});
 const summaryRows=[...summaries.values()].sort((a,b)=>a.unit.localeCompare(b.unit)).map(x=>'<tr><td>'+esc(x.unit)+'</td><td>'+esc(x.lecturer)+'</td><td>'+x.sessions+'</td><td>'+x.hours.toFixed(1)+' hrs</td></tr>').join("");
 const totalHours=[...summaries.values()].reduce((sum,x)=>sum+x.hours,0);
 const examRows=entries.filter(x=>String(x.session_type||"").toLowerCase()==="exam"||/exam/i.test(String(x.session_title||""))).sort((a,b)=>String(a.session_date).localeCompare(String(b.session_date))||String(a.start_time).localeCompare(String(b.start_time)));
 const additionalRows=entries.filter(x=>timetableSlotFor(x)<0||[0,6].includes(new Date(iaTimetableDateValue(x.session_date)+"T12:00:00").getDay())).sort((a,b)=>String(a.session_date).localeCompare(String(b.session_date))||String(a.start_time).localeCompare(String(b.start_time)));
 const additionalSection=additionalRows.length?'<section class="exam-page"><h2>ADDITIONAL / WEEKEND SESSIONS</h2><table class="summary"><thead><tr><th>DATE</th><th>TIME</th><th>UNIT / ACTIVITY</th><th>LECTURER</th><th>VENUE</th></tr></thead><tbody>'+additionalRows.map(x=>'<tr><td>'+esc(iaTimetableDateValue(x.session_date))+'</td><td>'+esc(String(x.start_time||"").slice(0,5))+' – '+esc(String(x.end_time||"").slice(0,5))+'</td><td>'+esc(x.course_name||x.session_title||"Session")+'</td><td>'+esc(x.lecturer_name||"Lecturer TBA")+'</td><td>'+esc(x.venue||"—")+'</td></tr>').join("")+'</tbody></table></section>':"";
 const examSection=examRows.length?'<section class="exam-page"><h2>EXAMINATION TIMETABLE</h2><p class="exam-intro">'+esc(classLine)+' · '+esc(dateRange)+'</p><table class="summary"><thead><tr><th>DATE</th><th>TIME</th><th>PAPER / ACTIVITY</th><th>INVIGILATOR / LECTURER</th><th>VENUE</th></tr></thead><tbody>'+examRows.map(x=>'<tr><td>'+esc(iaTimetableDateValue(x.session_date))+'</td><td>'+esc(String(x.start_time||"").slice(0,5))+' – '+esc(String(x.end_time||"").slice(0,5))+'</td><td>'+esc(x.session_title||x.course_name||"Examination")+'</td><td>'+esc(x.lecturer_name||"All Trainers")+'</td><td>'+esc(x.venue||"—")+'</td></tr>').join("")+'</tbody></table></section>':"";
 w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(name)+' — Timetable</title><style>@page{size:A4 landscape;margin:9mm}*{box-sizing:border-box}body{font:10px Arial,sans-serif;color:#14243f;margin:0}.masthead{text-align:center;margin:0 0 7px}.brand-logo{display:block;width:auto;height:42px;max-width:100px;object-fit:contain;margin:0 auto 5px}.institution{font-size:17px;font-weight:800;letter-spacing:.3px;color:#192b4b;text-transform:uppercase}.class-title{font-size:14px;font-weight:800;color:#9b3037;margin:7px 0 3px;text-transform:uppercase}.meta{font-size:9px;color:#26364d;margin:2px 0}.keyline{font-size:9px;margin-top:5px}.legend{display:flex;justify-content:center;gap:5px;flex-wrap:wrap;margin:8px 0 12px}.key{display:inline-flex;align-items:center;gap:5px;padding:4px 8px;background:#f4f6f8;border:1px solid #d9e0e8}.key i{width:10px;height:10px;display:inline-block}.week{break-after:page;page-break-after:always}.week:last-of-type{break-after:auto;page-break-after:auto}h2{background:#192b4b;color:#fff;font-size:12px;padding:6px 9px;margin:0 0 3px;text-transform:uppercase}table{width:100%;border-collapse:collapse;table-layout:fixed}thead th{background:#192b4b;color:#fff;border:1px solid #fff;padding:8px 4px;font-size:9px}td{border:1px solid #fff;text-align:center;vertical-align:middle;padding:4px;background:#f7f8fa}.day{background:#192b4b;color:#fff;font-weight:800}.day small{display:block;margin-top:4px;font-size:8px}.pause{background:#e9ebee;color:#6c7480;font-weight:800;font-size:8px;letter-spacing:.04em;writing-mode:vertical-rl;width:5%;padding:3px 1px}.lesson{padding:8px 4px;margin:1px;min-height:60px;color:#152238;display:flex;flex-direction:column;justify-content:center;gap:3px}.lesson b{font-size:10px;line-height:1.2;text-transform:uppercase}.lesson em{font-size:9px;font-style:normal}.lesson strong{font-size:9px}.lesson small{font-size:8px;line-height:1.2}.empty{color:#98a2af}.exam-page{break-before:page;page-break-before:always}.exam-intro{text-align:center;margin:8px 0 16px}.summary th,.summary td{border:1px solid #b9c4d0;padding:8px;text-align:left}.summary th{background:#192b4b;color:#fff}.summary td{background:#fff}.total{font-weight:800;background:#e8edf3!important}.footnote{font-size:9px;color:#4b5563;margin-top:10px}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><header class="masthead">'+logo+'<div class="institution">'+esc(name)+'</div><div class="class-title">'+esc(classLine||"Institutional Timetable")+' TIMETABLE</div><div class="meta">Teaching period: '+esc(dateRange)+'</div><div class="meta">Prepared from the published institutional timetable</div></header><div class="keyline" style="text-align:center">COLOUR KEY — BY LECTURER</div><div class="legend">'+legend+'</div>'+weeks+additionalSection+examSection+'<section class="exam-page"><h2>UNIT HOURS & LECTURER ALLOCATION</h2><p class="exam-intro">'+esc(classLine)+' · Scheduled teaching hours calculated from published session times</p><table class="summary"><thead><tr><th>UNIT / ACTIVITY</th><th>LECTURER</th><th>SESSIONS</th><th>SCHEDULED HOURS</th></tr></thead><tbody>'+summaryRows+'<tr class="total"><td colspan="3">GRAND TOTAL</td><td>'+totalHours.toFixed(1)+' hrs</td></tr></tbody></table><p class="footnote">Scheduled hours are calculated from the start and end times of published timetable entries. Curriculum-hour requirements are not inferred where they are not stored in the timetable records.</p></section></body></html>');
 w.document.close();setTimeout(()=>w.print(),500);
}
async function ensureTimetableExcelJS(){
 if(window.ExcelJS)return window.ExcelJS;
 await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";script.async=true;script.onload=resolve;script.onerror=()=>reject(new Error("Excel library failed to load. Check network/CSP."));document.head.append(script);});
 if(!window.ExcelJS)throw new Error("Excel library unavailable.");return window.ExcelJS;
}
async function downloadTimetableExcelTemplate(){
 const status=$("iaTimetableBulkStatus");try{
  if(!iaTimetableLookups.programmes.length||!iaTimetableLookups.courses.length)await loadTimetableLookups();
  const ExcelJS=await ensureTimetableExcelJS(),wb=new ExcelJS.Workbook(),ws=wb.addWorksheet("Timetable");
  ws.columns=[["Activity Title",32],["Programme",34],["Intake Year",14],["Year of Study",15],["Block / Semester",20],["Unit / Course",34],["Lecturer",28],["Session Type",16],["Date (YYYY-MM-DD)",20],["Start Time (HH:MM)",20],["End Time (HH:MM)",20],["Venue",24]].map(([header,width])=>({header,width}));
  ws.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};ws.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF164E78"}};ws.views=[{state:"frozen",ySplit:1}];ws.autoFilter={from:"A1",to:"L1"};
  const clean=values=>[...new Set(values.map(v=>String(v??"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const programNames=clean(iaTimetableLookups.programmes.map(x=>x.program_name||x.program_code));
  const intakes=clean(iaTimetableLookups.intakes.map(x=>x.intake_year));
  const years=["Year 1","Year 2","Year 3","Year 4","Year 5","Year 6"];
  const blocks=clean(iaTimetableLookups.blocks.map(x=>x.block_name));
  const units=clean(iaTimetableLookups.courses.map(x=>x.course_name||x.name||x.unit_code||x.code));
  const lecturers=clean(iaTimetableLookups.lecturers.map(x=>x.full_name||x.name||x.staff_name||x.email));
  const types=["lecture","tutorial","practical","clinical","exam","other"];
  const venues=clean([...iaTimetableLookups.venues,"Flexible / Remote"]);
  const lists=wb.addWorksheet("Lists");lists.state="hidden";
  const listData=[["Programmes",programNames],["Intakes",intakes],["StudyYears",years],["Blocks",blocks],["Units",units],["Lecturers",lecturers],["SessionTypes",types],["Venues",venues]];
  listData.forEach(([name,values],idx)=>{const col=idx+1;lists.getCell(1,col).value=name;values.forEach((v,i)=>lists.getCell(i+2,col).value=v);if(values.length)wb.definedNames.add("'Lists'!$"+String.fromCharCode(65+idx)+"$2:$"+String.fromCharCode(65+idx)+"$"+(values.length+1),"CN_"+name);});
  const validation=[["B","CN_Programmes"],["C","CN_Intakes"],["D","CN_StudyYears"],["E","CN_Blocks"],["F","CN_Units"],["G","CN_Lecturers"],["H","CN_SessionTypes"],["L","CN_Venues"]];
  validation.forEach(([col,name])=>{const values=listData.find(x=>"CN_"+x[0]===name)?.[1]||[];if(values.length)for(let row=2;row<=501;row++)ws.getCell(col+row).dataValidation={type:"list",allowBlank:true,formulae:[name],showErrorMessage:true,errorTitle:"Choose a listed value",error:"Select a value from the dropdown list on this sheet."};});
  for(let row=2;row<=501;row++){ws.getCell("I"+row).numFmt="yyyy-mm-dd";ws.getCell("J"+row).numFmt="hh:mm";ws.getCell("K"+row).numFmt="hh:mm";}
  const guide=wb.addWorksheet("Instructions");["CAMPUS NEXUS — SMART BULK TIMETABLE TEMPLATE","Use the Timetable sheet for your actual entries; one session per row.","Blue dropdown columns contain values configured for this institution.","Choose exact Programme, Intake, Year, Block, Unit, Lecturer, Session Type and Venue values.","The dropdown lists are institution-specific and are loaded when you download the template.","Unit dropdown contains all institution units; choose a unit belonging to the selected programme and block.","Date: YYYY-MM-DD. Time: 24-hour HH:MM (08:00, 10:00).","The Example sheet is for guidance only. Do NOT copy demo rows into Timetable.","Do not rename or change the Timetable column headings. All rows are validated before saving."].forEach(x=>guide.addRow([x]));guide.getColumn(1).width=110;guide.getColumn(1).eachCell(cell=>cell.alignment={vertical:"middle",wrapText:true});guide.getRow(1).font={bold:true,size:14,color:{argb:"FF164E78"}};guide.getRow(1).height=28;
  const example=wb.addWorksheet("Example");example.columns=ws.columns.map(col=>({...col}));example.addRow(["Medical-Surgical Nursing",programNames[0]||"Example Programme",intakes[0]||"2025","Year 2",blocks[0]||"Semester 2",units[0]||"Example Unit",lecturers[0]||"Example Lecturer","lecture","2027-02-08","08:00","10:00",venues[0]||"Lecture Hall"]);example.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};example.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF164E78"}};example.getRow(2).font={italic:true,color:{argb:"FF64748B"}};example.views=[{state:"frozen",ySplit:1}];example.addRow(["DEMO ONLY — do not upload this row. Replace with your institution's actual data."]);example.mergeCells("A3:L3");example.getCell("A3").font={bold:true,color:{argb:"FFB45309"}};example.getCell("A3").alignment={wrapText:true};
  const blob=new Blob([await wb.xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const filename="Campus_Nexus_Smart_Timetable_Template.xlsx";
  const URLApi=window.URL||window.webkitURL;
  const triggerDownload=(href)=>{const a=document.createElement("a");a.href=href;a.download=filename;a.rel="noopener";a.style.display="none";document.body.appendChild(a);a.click();a.remove();};
  if(URLApi&&typeof URLApi.createObjectURL==="function"){
   const objectUrl=URLApi.createObjectURL(blob);triggerDownload(objectUrl);
   setTimeout(()=>{if(typeof URLApi.revokeObjectURL==="function")URLApi.revokeObjectURL(objectUrl);},1500);
  }else{
   const reader=new FileReader();
   const dataUrl=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error||new Error("Could not prepare the Excel file for download."));reader.readAsDataURL(blob);});
   triggerDownload(dataUrl);
  }
  if(status)status.textContent="Smart Excel template is ready. If iPhone opens a preview, use Share > Save to Files.";
 }catch(e){if(status)status.textContent=e.message;message("Template download failed: "+e.message,true);}
}
function timetableExcelDate(v){if(v instanceof Date)return v.toISOString().slice(0,10);if(typeof v==="number")return new Date(Date.UTC(1899,11,30)+v*86400000).toISOString().slice(0,10);const s=String(v??"").trim();if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const d=new Date(s);return Number.isNaN(d.getTime())?"":d.toISOString().slice(0,10);}
function timetableExcelTime(v){if(v instanceof Date)return v.toTimeString().slice(0,5);if(typeof v==="number"){const m=Math.round(v*1440);return String(Math.floor(m/60)%24).padStart(2,"0")+":"+String(m%60).padStart(2,"0");}const m=String(v??"").trim().match(/^(\d{1,2}):(\d{2})/);return m?m[1].padStart(2,"0")+":"+m[2]:"";}
function parseTimetableCSV(source){
 const rows=[];let row=[],field="",quoted=false;
 for(let i=0;i<source.length;i++){const ch=source[i],next=source[i+1];
  if(quoted){if(ch==='"'&&next==='"'){field+='"';i++;}else if(ch==='"')quoted=false;else field+=ch;}
  else if(ch==='"')quoted=true;
  else if(ch===","){row.push(field);field="";}
  else if(ch==="\n"){row.push(field.replace(/\r$/,""));rows.push(row);row=[];field="";}
  else field+=ch;
 }
 if(field.length||row.length){row.push(field.replace(/\r$/,""));rows.push(row);}
 return rows.filter(r=>r.some(v=>String(v??"").trim()!==""));
}
async function uploadInstitutionTimetableExcel(file){
 const status=$("iaTimetableBulkStatus");if(!file)return;iaPendingTimetableFileName=file.name;iaActiveTimetableImportId=null;if($("iaTimetableImportPublish"))$("iaTimetableImportPublish").disabled=true;if($("iaTimetableImportUnpublish"))$("iaTimetableImportUnpublish").hidden=true;
 try{const ExcelJS=await ensureTimetableExcelJS();if(!iaTimetableLookups.programmes.length)await loadTimetableLookups();const wb=new ExcelJS.Workbook();let ws;if(/\.csv$/i.test(file.name)){const rows=parseTimetableCSV(await file.text());if(!rows.length)throw new Error("CSV file is empty.");ws=wb.addWorksheet("Timetable");rows.forEach(row=>ws.addRow(row));}else{await wb.xlsx.load(await file.arrayBuffer());ws=wb.getWorksheet("Timetable")||wb.worksheets[0];}if(!ws||ws.rowCount<2)throw new Error("Workbook contains no timetable rows.");
 const headers=(ws.getRow(1).values||[]).slice(1).map(v=>iaTimetableNorm(v)),expected=["activity title","programme","intake year","year of study","block / semester","unit / course","lecturer","session type","date (yyyy-mm-dd)","start time (hh:mm)","end time (hh:mm)","venue"],ix=expected.map(x=>headers.indexOf(x));if(ix.some(x=>x<0))throw new Error("Column headings do not match. Download the official template.");
 const errors=[],payloads=[];
 for(let n=2;n<=ws.rowCount;n++){const vals=ix.map(i=>ws.getRow(n).getCell(i+1).value);if(vals.every(v=>v==null||String(v).trim()===""))continue;
 const [title,programName,intake,year,block,unit,lecturer,type,date,start,end,venue]=vals,txt=v=>String(v??"").trim(),norm=v=>iaTimetableNorm(v);
 const p=iaTimetableLookups.programmes.find(x=>norm(x.program_name||x.program_code)===norm(programName));
 const u=p?iaTimetableUnitsFor(p,txt(block)).find(x=>[x.course_name,x.name,x.unit_code,x.code].some(v=>norm(v)===norm(unit))):null;
 const l=iaTimetableLookups.lecturers.find(x=>norm(x.full_name||x.name||x.staff_name||x.email)===norm(lecturer)),d=timetableExcelDate(date),s=timetableExcelTime(start),e=timetableExcelTime(end),missing=[];
 if(!txt(title))missing.push("Activity Title");if(!p)missing.push("Programme");if(!["lecture","tutorial","practical","clinical","exam","other"].includes(norm(type)||"lecture"))missing.push("Session Type");if(!txt(intake))missing.push("Intake Year");if(!txt(year))missing.push("Year of Study");if(!txt(block))missing.push("Block / Semester");if(!u)missing.push("Unit / Course");if(!l)missing.push("Lecturer");if(!d)missing.push("Date");if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(e)||e<=s)missing.push("Start/End Time (valid 24-hour HH:MM)");if(!txt(venue))missing.push("Venue");
 if(missing.length){errors.push("Row "+n+": "+missing.join(", "));continue;}
 if(!iaTimetableLookups.intakes.some(x=>String(x.program_id)===String(p.id)&&String(x.intake_year)===txt(intake))){errors.push("Row "+n+": Intake is not configured for "+(p.program_name||p.program_code));continue;}
 payloads.push({institution_id:state.institutionId,session_title:txt(title),programme:p.program_name||p.program_code,intake_year:txt(intake),year_of_study:txt(year),block:txt(block),course_name:u.course_name||u.name||u.unit_code||u.code,lecturer_name:l.full_name||l.name||l.staff_name||l.email,session_type:norm(type)||"lecture",session_date:d,start_time:s,end_time:e,venue:txt(venue),created_by:state.user?.id,updated_at:new Date().toISOString()});
 }
 if(errors.length)throw new Error("No rows uploaded. Correct these errors first:\n"+errors.slice(0,15).join("\n")+(errors.length>15?"\n…and "+(errors.length-15)+" more.":""));if(!payloads.length)throw new Error("No populated rows found.");
 const clashes=await iaTimetableValidateConflicts(payloads);if(clashes.length)throw new Error("Resolve timetable clashes before saving:\n"+iaTimetableFormatConflicts(clashes));
 iaPendingTimetableImport=payloads;
 renderTimetableImportPreview(payloads);
 if(status)status.textContent="Preview ready: "+payloads.length+" entries extracted. Nothing has been saved or published yet. Review the rows, then save a draft.";

 }catch(e){if(status)status.textContent=e.message;message("Bulk timetable upload failed: "+e.message,true);}finally{if($("iaTimetableBulkFile"))$("iaTimetableBulkFile").value="";}
}

let iaPendingTimetableImport=null,iaActiveTimetableImportId=null,iaPendingTimetableFileName="";
function renderTimetableImportPreview(rows){
 const host=$("iaTimetableImportPreview");if(!host)return;
 const actions=$("iaTimetableImportActions");if(actions)actions.hidden=!rows?.length;
 host.innerHTML="";
 if(!rows?.length)return;
 const box=document.createElement("div");box.style.cssText="overflow:auto;border:1px solid var(--ia-border,#dbe3ee);border-radius:12px;background:var(--ia-card,#fff)";
 const table=document.createElement("table");table.style.cssText="width:100%;min-width:920px;border-collapse:collapse;font-size:12px";
 const head=document.createElement("thead"),hr=document.createElement("tr");
 ["Date","Time","Activity","Programme","Intake","Year","Block","Unit","Lecturer","Venue"].forEach(label=>{const th=document.createElement("th");th.textContent=label;th.style.cssText="padding:9px;background:#234477;color:#fff;text-align:left";hr.append(th);});head.append(hr);table.append(head);
 const body=document.createElement("tbody");rows.forEach((r,i)=>{const tr=document.createElement("tr");[r.session_date,r.start_time+" – "+r.end_time,r.session_title,r.programme,r.intake_year,r.year_of_study,r.block,r.course_name,r.lecturer_name,r.venue].forEach(v=>{const td=document.createElement("td");td.textContent=v||"—";td.style.cssText="padding:8px;border-top:1px solid var(--ia-border,#e5edf4)";tr.append(td);});body.append(tr);});table.append(body);box.append(table);host.append(box);
}
async function loadTimetableImportDrafts(){
 const host=$("iaTimetableDraftList");if(!host)return;host.textContent="Loading saved drafts…";
 let query=state.db.from("institution_timetable_imports").select("id,title,source_filename,status,created_at,updated_at,entries,department,created_by").eq("institution_id",state.institutionId);if(state.isHod)query=query.eq("created_by",state.user.id).eq("department",state.department);const result=await query.order("updated_at",{ascending:false}).limit(50);
 if(result.error){host.textContent="Could not load drafts: "+result.error.message;return;}
 host.replaceChildren();
 if(!result.data?.length){host.textContent="No saved timetable imports yet.";return;}
 result.data.forEach(draft=>{const row=document.createElement("div");row.style.cssText="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:9px 0;border-top:1px solid var(--ia-border,#e5edf4)";
 const info=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("small");title.textContent=draft.title||"Untitled timetable";meta.textContent=" · "+(draft.status||"draft")+(draft.department?" · "+draft.department:"")+" · "+(Array.isArray(draft.entries)?draft.entries.length:0)+" rows · "+(draft.source_filename||"Manual");info.append(title,meta);
 const actions=document.createElement("div"),open=document.createElement("button");open.type="button";open.className="ia-secondary-btn";open.textContent=draft.status==="draft"?"Reopen draft":"View import";open.addEventListener("click",()=>openSavedTimetableDraft(draft.id));actions.append(open);
 if(!state.isHod&&["submitted","approved"].includes(draft.status)){const approve=document.createElement("button");approve.type="button";approve.className="ia-primary-btn";approve.textContent=draft.status==="approved"?"Retry publish":"Approve & publish";approve.addEventListener("click",()=>approveAndPublishTimetable(draft.id).catch(e=>message("Approval failed: "+e.message,true)));actions.append(approve);}
 if(draft.status==="draft"&&!state.isHod){const reconcile=document.createElement("button");reconcile.type="button";reconcile.className="ia-secondary-btn";reconcile.textContent="Check publish status";reconcile.addEventListener("click",()=>reconcileTimetableImport(draft.id).catch(e=>message("Reconciliation failed: "+e.message,true)));actions.append(reconcile);}
 row.append(info,actions);host.append(row);});
}
async function openSavedTimetableDraft(id){
 const result=await state.db.from("institution_timetable_imports").select("id,title,source_filename,status,entries").eq("id",id).eq("institution_id",state.institutionId).single();if(result.error)throw result.error;
 const draft=result.data;iaActiveTimetableImportId=draft.id;iaPendingTimetableImport=Array.isArray(draft.entries)?draft.entries:[];
 $("iaTimetableImportTitle").value=draft.title||"";iaPendingTimetableFileName=draft.source_filename||"";
 renderTimetableImportPreview(iaPendingTimetableImport);
 const actions=$("iaTimetableImportActions");if(actions)actions.hidden=!iaPendingTimetableImport.length;
 const published=draft.status==="published";
 if($("iaTimetableImportPublish"))$("iaTimetableImportPublish").disabled=state.isHod||published||!["draft","approved"].includes(draft.status);
 if($("iaTimetableImportSubmit")){$("iaTimetableImportSubmit").hidden=!state.isHod;$("iaTimetableImportSubmit").disabled=draft.status!=="draft";}
 if($("iaTimetableImportUnpublish"))$("iaTimetableImportUnpublish").hidden=!published;
 $("iaTimetableBulkStatus").textContent="Loaded "+(draft.title||"saved timetable")+" · "+draft.status+".";
}
async function reconcileTimetableImport(id){
 const draft=await state.db.from("institution_timetable_imports").select("id,status").eq("id",id).eq("institution_id",state.institutionId).single();if(draft.error)throw draft.error;
 const restore=await state.db.from("institution_timetable_entries").update({publication_status:"published",updated_at:new Date().toISOString()}).eq("institution_id",state.institutionId).eq("import_id",id);if(restore.error)throw restore.error;
 const found=await state.db.from("institution_timetable_entries").select("id,session_date,start_time,end_time,session_title,course_name,lecturer_name,venue,programme,block").eq("institution_id",state.institutionId).eq("import_id",id);if(found.error)throw found.error;
 if(!found.data?.length){message("No published timetable entries were found for this draft. It remains available to edit and publish.");return;}
 const ids=found.data.map(x=>x.id);
 const portal=found.data.map(r=>{const d=new Date(r.session_date+"T12:00:00"),week=Math.ceil((((d-new Date(d.getFullYear(),0,1))/86400000)+new Date(d.getFullYear(),0,1).getDay()+1)/7);return {institution_timetable_entry_id:r.id,institution_id:state.institutionId,day_of_week:d.toLocaleDateString("en-US",{weekday:"long"}),week_number:week,start_time:r.start_time,end_time:r.end_time,session_name:r.session_title,course_name:r.course_name,lecturer_name:r.lecturer_name,venue:r.venue,program:r.programme,block:r.block,academic_year:r.session_date.slice(0,4),semester:r.block,class_date:r.session_date};});
 await syncInstitutionTimetablePortalRows(portal);
 const update=await state.db.from("institution_timetable_imports").update({status:"published",published_session_ids:ids,published_by:state.user?.id,published_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id).eq("institution_id",state.institutionId);if(update.error)throw update.error;
 await loadTimetableImportDrafts();message("Recovered publication state and synchronized "+ids.length+" timetable entries.");
}
async function saveTimetableImportDraft(){
 const rows=iaPendingTimetableImport, status=$("iaTimetableBulkStatus");if(!rows?.length)return;
 const result=await state.db.from("institution_timetable_imports").insert({institution_id:state.institutionId,title:$("iaTimetableImportTitle")?.value?.trim()||"Imported timetable draft",source_filename:iaPendingTimetableFileName||null,department:state.department||null,status:"draft",entries:rows,created_by:state.user?.id}).select("id").single();
 if(result.error){if(status)status.textContent="Draft save failed: "+result.error.message;message("Draft save failed: "+result.error.message,true);return;}
 iaActiveTimetableImportId=result.data.id; if(status)status.textContent="Draft saved privately. It is not visible to students or lecturers.";
 if($("iaTimetableImportPublish"))$("iaTimetableImportPublish").disabled=state.isHod;
 if($("iaTimetableImportSubmit"))$("iaTimetableImportSubmit").hidden=!state.isHod;
 message(state.isHod?"Timetable draft saved. Submit it to your Institutional Administrator for review.":"Timetable draft saved. Review and publish it when ready.");
}
async function submitTimetableImportForReview(){
 if(!state.isHod)throw new Error("Only HOD accounts submit timetables for review.");
 if(!iaActiveTimetableImportId)throw new Error("Save the timetable as a draft first.");
 const result=await state.db.from("institution_timetable_imports").update({status:"submitted",submitted_by:state.user.id,submitted_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",iaActiveTimetableImportId).eq("institution_id",state.institutionId).eq("created_by",state.user.id).eq("department",state.department).eq("status","draft");
 if(result.error)throw result.error;
 if($("iaTimetableBulkStatus"))$("iaTimetableBulkStatus").textContent="Submitted to the Institutional Administrator for review.";
 if($("iaTimetableImportSubmit"))$("iaTimetableImportSubmit").disabled=true;
 if($("iaTimetableImportSave"))$("iaTimetableImportSave").disabled=true;
 await loadTimetableImportDrafts();message("Timetable submitted for institutional approval.");
}
async function approveAndPublishTimetable(id){
 if(state.isHod)throw new Error("HOD accounts cannot approve or publish timetables.");
 const current=await state.db.from("institution_timetable_imports").select("status").eq("id",id).eq("institution_id",state.institutionId).single();if(current.error)throw current.error;
 if(current.data.status==="submitted"){const approved=await state.db.from("institution_timetable_imports").update({status:"approved",reviewed_by:state.user.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id).eq("institution_id",state.institutionId).eq("status","submitted");if(approved.error)throw approved.error;}else if(current.data.status!=="approved")throw new Error("This submission is no longer awaiting approval.");
 iaActiveTimetableImportId=id;await publishTimetableImportDraft();await loadTimetableImportDrafts();
}
async function publishTimetableImportDraft(){
 const status=$("iaTimetableBulkStatus");if(!iaActiveTimetableImportId){if(status)status.textContent="Save this preview as a draft first.";return;}
 const draft=await state.db.from("institution_timetable_imports").select("entries,status,department").eq("id",iaActiveTimetableImportId).eq("institution_id",state.institutionId).single();
 if(draft.error)throw draft.error;if(!["draft","approved"].includes(draft.data.status))throw new Error("Only a saved draft approved for publication can be published.");
 const rows=Array.isArray(draft.data.entries)?draft.data.entries:[];if(!rows.length)throw new Error("Draft contains no timetable entries.");
 const clashes=await iaTimetableValidateConflicts(rows);if(clashes.length)throw new Error("Publishing blocked. Resolve timetable clashes first:\n"+iaTimetableFormatConflicts(clashes));
 const already=await state.db.from("institution_timetable_entries").select("id").eq("institution_id",state.institutionId).eq("import_id",iaActiveTimetableImportId).limit(1);if(already.error)throw already.error;if(already.data?.length)throw new Error("This draft has already created timetable entries. Refresh instead of publishing it again.");
 if(!confirm("Publish "+rows.length+" timetable entries to the student timetable?"))return;
 const payloads=rows.map(r=>({...r,institution_id:state.institutionId,import_id:iaActiveTimetableImportId,publication_status:"published",department:draft.data.department||null,created_by:state.user?.id,updated_at:new Date().toISOString()}));
 const inserted=await state.db.from("institution_timetable_entries").insert(payloads).select("id,session_date,start_time,end_time,session_title,course_name,lecturer_name,venue,programme,block");
 if(inserted.error)throw inserted.error;
 const portal=(inserted.data||[]).map(r=>{const d=new Date(r.session_date+"T12:00:00"),week=Math.ceil((((d-new Date(d.getFullYear(),0,1))/86400000)+new Date(d.getFullYear(),0,1).getDay()+1)/7);return {institution_timetable_entry_id:r.id,institution_id:state.institutionId,day_of_week:d.toLocaleDateString("en-US",{weekday:"long"}),week_number:week,start_time:r.start_time,end_time:r.end_time,session_name:r.session_title,course_name:r.course_name,lecturer_name:r.lecturer_name,venue:r.venue,program:r.programme,block:r.block,academic_year:r.session_date.slice(0,4),semester:r.block,class_date:r.session_date};});
 try{await syncInstitutionTimetablePortalRows(portal);}catch(e){await state.db.from("institution_timetable_entries").update({publication_status:"unpublished"}).eq("institution_id",state.institutionId).eq("import_id",iaActiveTimetableImportId);throw new Error("Entries were inserted but student sync failed; they have been marked unpublished. "+e.message);}
 const ids=(inserted.data||[]).map(x=>x.id),updated=await state.db.from("institution_timetable_imports").update({status:"published",published_session_ids:ids,published_by:state.user?.id,published_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",iaActiveTimetableImportId).eq("institution_id",state.institutionId);
 if(updated.error)throw updated.error;
 if(status)status.textContent="Published "+ids.length+" timetable entries and synchronized the student timetable.";
 await loadInstitutionTimetable();message("Published "+ids.length+" timetable entries.");
 if($("iaTimetableImportUnpublish"))$("iaTimetableImportUnpublish").hidden=false;
}
async function unpublishTimetableImportDraft(){
 if(!iaActiveTimetableImportId)return;
 if(!confirm("Unpublish this timetable? Entries will be retained in the admin register but removed from the student timetable."))return;
 const found=await state.db.from("institution_timetable_entries").select("id").eq("institution_id",state.institutionId).eq("import_id",iaActiveTimetableImportId);
 if(found.error)throw found.error;const ids=(found.data||[]).map(x=>x.id);
 const hidden=await state.db.from("institution_timetable_entries").update({publication_status:"unpublished",updated_at:new Date().toISOString()}).eq("institution_id",state.institutionId).eq("import_id",iaActiveTimetableImportId);
 if(hidden.error)throw hidden.error;
 if(ids.length){const mirror=await state.db.from("timetables").delete().eq("institution_id",state.institutionId).in("institution_timetable_entry_id",ids);if(mirror.error)throw mirror.error;}
 const updated=await state.db.from("institution_timetable_imports").update({status:"unpublished",unpublished_by:state.user?.id,unpublished_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",iaActiveTimetableImportId).eq("institution_id",state.institutionId);
 if(updated.error)throw updated.error;
 if($("iaTimetableBulkStatus"))$("iaTimetableBulkStatus").textContent="Unpublished. Existing timetable entries were retained; student timetable mirror rows were withdrawn.";
 await loadInstitutionTimetable();message("Timetable unpublished without deleting its administrative records.");
}
let iaManagedVenues=[];
function resetInstitutionVenueForm(){const f=$("iaVenueForm");if(f)f.reset();$("iaVenueId").value="";$("iaVenueCapacity").value="0";$("iaVenueRadius").value="100";$("iaVenueSave").textContent="Save venue";$("iaVenueFormStatus").textContent="";}
function renderInstitutionVenueRows(){const body=$("iaVenueRows");if(!body)return;body.replaceChildren();$("iaVenueCount").textContent=iaManagedVenues.length+" venues";if(!iaManagedVenues.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=6;td.className="ia-empty";td.textContent="No venues registered yet. Add your first venue above.";tr.append(td);body.append(tr);return;}iaManagedVenues.forEach(v=>{const tr=document.createElement("tr");[v.venue_name||"—",Number(v.capacity)>0?String(v.capacity):"Not specified",v.latitude!=null&&v.longitude!=null?Number(v.latitude).toFixed(5)+", "+Number(v.longitude).toFixed(5):"Not captured",(v.geofence_radius||100)+" m",v.is_active===false?"Inactive":"Active"].forEach(x=>{const td=document.createElement("td");td.textContent=x;tr.append(td);});const td=document.createElement("td"),e=document.createElement("button"),t=document.createElement("button");e.type=t.type="button";e.className=t.className="ia-secondary-btn";e.textContent="Edit";e.dataset.venueEdit=v.id;t.textContent=v.is_active===false?"Activate":"Deactivate";t.dataset.venueToggle=v.id;td.append(e,document.createTextNode(" "),t);tr.append(td);body.append(tr);});}
function refreshInstitutionTimetableVenueSelect(){const s=$("iaTimetableVenue");if(!s)return;const old=s.value;s.innerHTML='<option value="">Select venue</option>'+iaManagedVenues.filter(v=>v.is_active!==false).map(v=>'<option value="'+iaTimetableEsc(v.venue_name)+'">'+iaTimetableEsc(v.venue_name)+'</option>').join("")+'<option value="Flexible / Remote">Flexible / Remote</option>';if(old&&[...s.options].some(o=>o.value===old))s.value=old;}
async function loadInstitutionVenueDirectory(){if(!state.db||!state.institutionId)return;const body=$("iaVenueRows");if(body)body.innerHTML='<tr><td colspan="6" class="ia-empty">Loading institution venues…</td></tr>';const {data,error}=await state.db.from("institution_venues").select("id,venue_name,capacity,latitude,longitude,geofence_radius,is_active").eq("institution_id",state.institutionId).order("venue_name",{ascending:true});if(error)throw error;iaManagedVenues=data||[];renderInstitutionVenueRows();refreshInstitutionTimetableVenueSelect();}
async function saveInstitutionVenue(event){event.preventDefault();const status=$("iaVenueFormStatus"),id=$("iaVenueId").value,name=$("iaVenueName").value.trim(),capacity=Math.floor(Number($("iaVenueCapacity").value)||0),lr=$("iaVenueLatitude").value.trim(),gr=$("iaVenueLongitude").value.trim(),latitude=lr===""?null:Number(lr),longitude=gr===""?null:Number(gr);if(!name){status.textContent="Enter a venue name.";return;}if((latitude===null)!==(longitude===null)||(latitude!==null&&(!Number.isFinite(latitude)||latitude < -90||latitude>90))||(longitude!==null&&(!Number.isFinite(longitude)||longitude < -180||longitude>180))){status.textContent="Enter valid latitude and longitude together, or leave both blank.";return;}if(capacity<0||!Number.isFinite(capacity)){status.textContent="Capacity must be zero or greater.";return;}if(iaManagedVenues.some(v=>String(v.id)!==id&&String(v.venue_name).toLowerCase()===name.toLowerCase())){status.textContent="A venue with this name already exists.";return;}const payload={venue_name:name,capacity,latitude,longitude,geofence_radius:Number($("iaVenueRadius").value)||100,updated_at:new Date().toISOString()},button=$("iaVenueSave");button.disabled=true;status.textContent="Saving venue…";try{const r=id?await state.db.from("institution_venues").update(payload).eq("id",id).eq("institution_id",state.institutionId).select("id"):await state.db.from("institution_venues").insert({...payload,institution_id:state.institutionId,created_by:state.user?.id}).select("id");if(r.error)throw r.error;if(!r.data?.length)throw new Error("No venue was saved. Check institution permissions.");resetInstitutionVenueForm();await loadInstitutionVenueDirectory();try{await loadOperationalSessions();}catch(e){console.warn("[Venue management] Session refresh:",e.message);}status.textContent="Venue saved and venue dropdowns refreshed.";}catch(e){status.textContent="Could not save venue: "+e.message;}finally{button.disabled=false;}}
function editInstitutionVenueRecord(id){const v=iaManagedVenues.find(x=>String(x.id)===String(id));if(!v)return;$("iaVenueId").value=v.id;$("iaVenueName").value=v.venue_name||"";$("iaVenueCapacity").value=v.capacity??0;$("iaVenueLatitude").value=v.latitude??"";$("iaVenueLongitude").value=v.longitude??"";$("iaVenueRadius").value=String(v.geofence_radius||100);$("iaVenueSave").textContent="Update venue";$("iaVenueFormStatus").textContent="Editing "+v.venue_name;$("iaVenueName").focus();}
async function toggleInstitutionVenue(id){const v=iaManagedVenues.find(x=>String(x.id)===String(id));if(!v)return;const active=v.is_active===false;if(!active&&!confirm("Deactivate "+v.venue_name+"? Existing timetable and attendance history will be preserved."))return;try{const {error}=await state.db.from("institution_venues").update({is_active:active,updated_at:new Date().toISOString()}).eq("id",id).eq("institution_id",state.institutionId);if(error)throw error;await loadInstitutionVenueDirectory();try{await loadOperationalSessions();}catch(e){console.warn(e.message);}}catch(e){$("iaVenueFormStatus").textContent="Could not change venue status: "+e.message;}}
function iaTimetableProgramLabel(value){const raw=String(value||"").trim();const match=iaTimetableLookups.programmes.find(p=>String(p.id)===raw||String(p.program_code||"").toLowerCase()===raw.toLowerCase()||String(p.program_name||"").toLowerCase()===raw.toLowerCase());return match?(match.program_name||match.program_code||raw):raw;}
async function loadInstitutionTimetable(){
 const body=$("iaTimetableRows");if(!body)return;
 body.innerHTML='<tr><td colspan="7" class="ia-empty">Loading timetable…</td></tr>';
 try{
  await loadTimetableLookups();
  const data=[];for(let offset=0;offset<50000;offset+=1000){let pageQuery=state.db.from("institution_timetable_entries").select("*").eq("institution_id",state.institutionId);if(state.isHod)pageQuery=pageQuery.eq("department",state.department);const page=await pageQuery.order("session_date",{ascending:true}).order("start_time",{ascending:true}).range(offset,offset+999);if(page.error)throw page.error;data.push(...(page.data||[]));if(!page.data||page.data.length<1000)break;}
  iaTimetableEntries=data;
  const programs=[...new Set(iaTimetableEntries.map(x=>x.programme).filter(Boolean))].sort((a,b)=>iaTimetableProgramLabel(a).localeCompare(iaTimetableProgramLabel(b)));
  const pf=$("iaTimetableProgrammeFilter"),old=pf.value;pf.innerHTML='<option value="">All programmes</option>'+programs.map(x=>'<option value="'+iaTimetableEsc(x)+'">'+iaTimetableEsc(iaTimetableProgramLabel(x))+'</option>').join("");pf.value=programs.includes(old)?old:"";
  const blocks=[...new Set(iaTimetableEntries.map(x=>x.block).filter(Boolean))].sort();const bf=$("iaTimetableBlockFilter"),oldb=bf.value;bf.innerHTML='<option value="">All periods</option>'+blocks.map(x=>'<option>'+iaTimetableEsc(x)+'</option>').join("");bf.value=blocks.includes(oldb)?oldb:"";
  const intakeValues=[...new Set(iaTimetableEntries.map(x=>String(x.intake_year||"").trim()).filter(Boolean))].sort((a,b)=>b.localeCompare(a));const inf=$("iaTimetableIntakeFilter"),oldIntake=inf?.value||"";if(inf){inf.innerHTML='<option value="">All intakes</option>'+intakeValues.map(x=>'<option value="'+iaTimetableEsc(x)+'">'+iaTimetableEsc(x)+'</option>').join("");inf.value=intakeValues.includes(oldIntake)?oldIntake:"";}
  const yearValues=[...new Set(iaTimetableEntries.map(x=>String(x.year_of_study||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));const yf=$("iaTimetableYearFilter"),oldYear=yf?.value||"";if(yf){yf.innerHTML='<option value="">All years</option>'+yearValues.map(x=>'<option value="'+iaTimetableEsc(x)+'">'+iaTimetableEsc(/^year/i.test(x)?x:"Year "+x)+'</option>').join("");yf.value=yearValues.includes(oldYear)?oldYear:"";}
  const week=$("iaTimetableWeek");if(!week.value)week.value=iaTimetableWeekStart(new Date().toISOString().slice(0,10));
  renderInstitutionTimetable();
 }catch(error){body.innerHTML='<tr><td colspan="7" class="ia-empty">Timetable loading failed: '+iaTimetableEsc(error.message)+'</td></tr>';message("Unable to load institutional timetable: "+error.message,true);}
}
function timetableLecturerColour(name){
 const palette=["#cfeee8","#e7d8eb","#f8f2d9","#f5d9b1","#dce2e6","#d9e9fb","#e3f2e3","#f6d9dc"];
 let hash=0;for(const ch of String(name||"Unassigned"))hash=(hash*31+ch.charCodeAt(0))>>>0;
 return palette[hash%palette.length];
}
function timetableSlotFor(entry){
 const s=String(entry.start_time||"").slice(0,5);
 if(s>="07:00"&&s<"10:45")return 0;
 if(s>="10:45"&&s<"13:15")return 1;
 if(s>="13:15"&&s<="18:00")return 2;
 return -1;
}
function renderInstitutionTimetable(){
 const start=iaTimetableWeekStart($("iaTimetableWeek")?.value),program=$("iaTimetableProgrammeFilter")?.value||"",block=$("iaTimetableBlockFilter")?.value||"";
 const duration=Math.max(1,Math.min(14,Number($("iaTimetableDuration")?.value)||4));
 const endDate=new Date(start+"T12:00:00");endDate.setDate(endDate.getDate()+duration*7-1);const end=endDate.toISOString().slice(0,10);
 const intake=$("iaTimetableIntakeFilter")?.value||"",year=$("iaTimetableYearFilter")?.value||"";
 const filtered=iaTimetableEntries.filter(x=>(!program||x.programme===program)&&(!intake||String(x.intake_year||"")===intake)&&(!year||String(x.year_of_study||"")===year)&&(!block||x.block===block)&&iaTimetableDateValue(x.session_date)>=start&&iaTimetableDateValue(x.session_date)<=end);
 const body=$("iaTimetableRows");body.replaceChildren();
 const first=new Date(start+"T12:00:00"),last=new Date(end+"T12:00:00");
 $("iaTimetableWeekLabel").textContent=duration+"-week timetable · "+first.toLocaleDateString("en-KE",{day:"numeric",month:"short"})+" – "+last.toLocaleDateString("en-KE",{day:"numeric",month:"long",year:"numeric"});
 const grid=$("iaTimetableCalendarGrid");grid.replaceChildren();
 const lecturers=[...new Set(filtered.map(x=>x.lecturer_name||"Unassigned"))].sort();
 const legend=document.createElement("div");legend.style.cssText="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px;grid-column:1/-1";
 lecturers.forEach(name=>{const item=document.createElement("span");item.style.cssText="display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border:1px solid #dbe3ee;border-radius:7px;background:"+timetableLecturerColour(name)+";font-size:11px;color:#17324d;font-weight:700";item.textContent=name;legend.append(item);});
 grid.style.cssText="display:grid;grid-template-columns:minmax(0,1fr);gap:18px;overflow:visible";
 if(legend.childNodes.length)grid.append(legend);
 for(let w=0;w<duration;w++){
  const ws=new Date(first);ws.setDate(ws.getDate()+w*7);const we=new Date(ws);we.setDate(we.getDate()+4);
  const section=document.createElement("section");section.style.cssText="min-width:0;border:1px solid var(--ia-border,#dbe3ee);border-radius:12px;overflow:hidden;background:var(--ia-card,#fff)";
  const banner=document.createElement("div");banner.style.cssText="padding:10px 14px;background:#234477;color:#fff;font-weight:800;font-size:12px;letter-spacing:.04em";banner.textContent="WEEK "+(w+1)+" · "+ws.toLocaleDateString("en-KE",{day:"numeric",month:"short"})+" – "+we.toLocaleDateString("en-KE",{day:"numeric",month:"short",year:"numeric"});section.append(banner);
  const table=document.createElement("table");table.style.cssText="width:100%;min-width:760px;border-collapse:collapse;table-layout:fixed;font-size:11px";
  const thead=document.createElement("thead"),hr=document.createElement("tr");
  ["DAY","8:00 – 10:30 AM","BREAK","11:00 AM – 1:00 PM","LUNCH","2:00 – 5:00 PM"].forEach((label,i)=>{const th=document.createElement("th");th.textContent=label;th.style.cssText="padding:9px 6px;background:#234477;color:#fff;border:1px solid #fff;"+([0,2,4].includes(i)?"width:8%":"width:25%");hr.append(th);});thead.append(hr);table.append(thead);
  const tb=document.createElement("tbody");
  for(let dayIndex=0;dayIndex<5;dayIndex++){
   const day=new Date(ws);day.setDate(day.getDate()+dayIndex);const key=day.toISOString().slice(0,10),tr=document.createElement("tr");
   const dayCell=document.createElement("th");dayCell.textContent=["MON","TUE","WED","THU","FRI"][dayIndex];dayCell.style.cssText="background:#234477;color:#fff;border:1px solid #fff;padding:12px 5px;vertical-align:middle";tr.append(dayCell);
   for(let slot=0;slot<3;slot++){
    if(slot===1||slot===2){const pause=document.createElement("td");pause.textContent=slot===1?"BREAK":"LUNCH";pause.style.cssText="background:#e4e7eb;color:#c05a68;font-style:italic;font-weight:800;text-align:center;vertical-align:middle;border:1px solid #fff;writing-mode:vertical-rl;";pause.rowSpan=1;tr.append(pause);}
    const cell=document.createElement("td");cell.style.cssText="padding:6px;vertical-align:middle;border:1px solid #fff;background:#f8fafc;min-height:62px";
    const items=filtered.filter(x=>iaTimetableDateValue(x.session_date)===key&&timetableSlotFor(x)===slot).sort((a,b)=>String(a.start_time).localeCompare(String(b.start_time)));
    items.forEach(x=>{const card=document.createElement("div");card.style.cssText="padding:8px 6px;margin:2px 0;background:"+timetableLecturerColour(x.lecturer_name)+";color:#203348;text-align:center;border:1px solid rgba(255,255,255,.9);min-height:55px";
     const title=document.createElement("strong");title.textContent=x.course_name||x.session_title||"Class";title.style.cssText="display:block;font-size:11px;line-height:1.25";
     const topic=document.createElement("em");topic.textContent=x.session_title&&x.course_name&&x.session_title!==x.course_name?x.session_title:"";topic.style.cssText="display:block;font-size:10px;margin-top:2px";
     const lecturer=document.createElement("b");lecturer.textContent=x.lecturer_name||"Lecturer TBA";lecturer.style.cssText="display:block;margin-top:4px;font-size:10px";
     const venue=document.createElement("small");venue.textContent=x.venue||"Venue TBA";venue.style.cssText="display:block;margin-top:3px;font-size:9px;color:#526477";
     const time=document.createElement("small");time.textContent=String(x.start_time||"").slice(0,5)+" – "+String(x.end_time||"").slice(0,5);time.style.cssText="display:block;font-size:9px";
     card.append(title,topic,lecturer,venue,time);cell.append(card);
    });
    if(!items.length){cell.textContent="—";cell.style.color="#94a3b8";cell.style.textAlign="center";}
    tr.append(cell);
   }
   tb.append(tr);
  }
  table.append(tb);const wrap=document.createElement("div");wrap.style.cssText="width:100%;overflow-x:auto";wrap.append(table);section.append(wrap);grid.append(section);
 }
 const additional=filtered.filter(x=>timetableSlotFor(x)<0||[0,6].includes(new Date(iaTimetableDateValue(x.session_date)+"T12:00:00").getDay()));
 if(additional.length){const panel=document.createElement("section");panel.style.cssText="padding:14px;border:1px solid var(--ia-border,#dbe3ee);border-radius:12px;background:var(--ia-card,#fff)";const heading=document.createElement("h3");heading.textContent="Additional sessions · outside standard weekday periods";heading.style.cssText="margin:0 0 10px;font-size:13px";panel.append(heading);additional.forEach(x=>{const item=document.createElement("p");item.style.cssText="margin:6px 0;padding:8px;border-radius:8px;background:"+timetableLecturerColour(x.lecturer_name);item.textContent=iaTimetableDateValue(x.session_date)+" · "+String(x.start_time||"").slice(0,5)+"–"+String(x.end_time||"").slice(0,5)+" · "+(x.course_name||x.session_title||"Session")+" · "+(x.lecturer_name||"Lecturer TBA")+" · "+(x.venue||"Venue TBA");panel.append(item);});grid.append(panel);}
 if(!filtered.length){const note=document.createElement("p");note.textContent="No entries found in this "+duration+"-week period. Change the display duration or date range, upload an Excel/CSV timetable, or add entries manually.";note.style.cssText="padding:16px;color:var(--ia-muted,#64748b)";grid.append(note);}
 const list=filtered.slice().sort((a,b)=>String(a.session_date).localeCompare(String(b.session_date))||String(a.start_time).localeCompare(String(b.start_time)));
 list.forEach(x=>{const tr=document.createElement("tr");const day=new Date(x.session_date+"T12:00:00").toLocaleDateString("en-KE",{weekday:"short",day:"2-digit",month:"short"});[day,(String(x.start_time||"").slice(0,5)+" – "+String(x.end_time||"").slice(0,5)),x.course_name||x.session_title,(iaTimetableProgramLabel(x.programme)||"—")+(x.block?" / "+x.block:""),x.lecturer_name||"—",x.venue||"—"].forEach(v=>{const td=document.createElement("td");td.textContent=v||"—";tr.append(td);});const td=document.createElement("td");td.innerHTML='<button type="button" class="ia-secondary-btn" data-timetable-edit="'+iaTimetableEsc(x.id)+'">Edit</button> <button type="button" class="ia-secondary-btn" data-timetable-delete="'+iaTimetableEsc(x.id)+'">Delete</button>';tr.append(td);body.append(tr);});
 const todayKey=new Date().toISOString().slice(0,10),weekStart=iaTimetableWeekStart(todayKey),weekEndDate=new Date(weekStart+"T12:00:00");weekEndDate.setDate(weekEndDate.getDate()+6);const weekEnd=weekEndDate.toISOString().slice(0,10);const weekEntries=iaTimetableEntries.filter(x=>(!program||x.programme===program)&&(!block||x.block===block)&&iaTimetableDateValue(x.session_date)>=weekStart&&iaTimetableDateValue(x.session_date)<=weekEnd);const attention=filtered.filter(x=>!String(x.lecturer_name||"").trim()||/^(select lecturer|lecturer tba|unassigned)$/i.test(String(x.lecturer_name||"").trim())||!String(x.venue||"").trim()).length;$("iaTimetableEntryCount").textContent=iaTimetableEntries.length.toLocaleString("en-KE");$("iaTimetableWeekCount").textContent=weekEntries.length.toLocaleString("en-KE");$("iaTimetableProgrammeCount").textContent=new Set(filtered.map(x=>iaTimetableProgramLabel(x.programme)).filter(Boolean)).size.toLocaleString("en-KE");$("iaTimetableDayCount").textContent=new Set(filtered.map(x=>iaTimetableDateValue(x.session_date)).filter(Boolean)).size.toLocaleString("en-KE");$("iaTimetableAttentionCount").textContent=attention.toLocaleString("en-KE");
}
function openTimetableEntry(entry){
 const form=$("iaTimetableEntryForm");form.reset();$("iaTimetableEntryId").value=entry?.id||"";
 $("iaTimetableDialogTitle").textContent=entry?"Edit timetable entry":"Add timetable entry";
 $("iaTimetableTitle").value=entry?.session_title||"";$("iaTimetableProgramme").value=entry?.programme||"";$("iaTimetableProgramme").dispatchEvent(new Event("change"));$("iaTimetableIntake").value=entry?.intake_year||"";$("iaTimetableYear").value=entry?.year_of_study||"";$("iaTimetableBlock").value=entry?.block||"";$("iaTimetableCourse").value=entry?.course_name||"";$("iaTimetableLecturer").value=entry?.lecturer_name||"";$("iaTimetableType").value=entry?.session_type||"lecture";$("iaTimetableDate").value=iaTimetableDateValue(entry?.session_date)||new Date().toISOString().slice(0,10);$("iaTimetableStart").value=String(entry?.start_time||"08:00").slice(0,5);$("iaTimetableEnd").value=String(entry?.end_time||"10:00").slice(0,5);$("iaTimetableVenue").value=entry?.venue||"";$("iaTimetableRepeat").value="none";$("iaTimetableRepeatWeeks").value="4";$("iaTimetableRepeatWeeks").disabled=!!entry;$("iaTimetableFormStatus").textContent="";
 if(!$("iaTimetableProgramme").value)$("iaTimetableProgramme").value=entry?.programme||"";if(!$("iaTimetableCourse").value)$("iaTimetableCourse").value=entry?.course_name||"";if(!$("iaTimetableLecturer").value)$("iaTimetableLecturer").value=entry?.lecturer_name||"";if(!$("iaTimetableVenue").value)$("iaTimetableVenue").value=entry?.venue||"";updateTimetableEntryPreview();
 $("iaTimetableEntryDialog").showModal();
}
async function saveInstitutionTimetableEntry(event){
 event.preventDefault();const id=$("iaTimetableEntryId").value,start=$("iaTimetableStart").value,end=$("iaTimetableEnd").value;
 if(end<=start){$("iaTimetableFormStatus").textContent="End time must be later than start time.";return;}
 const payload={institution_id:state.institutionId,session_title:$("iaTimetableTitle").value.trim(),programme:$("iaTimetableProgramme").value.trim(),intake_year:$("iaTimetableIntake").value||null,year_of_study:$("iaTimetableYear").value||null,block:$("iaTimetableBlock").value.trim()||null,course_name:$("iaTimetableCourse").selectedOptions?.[0]?.textContent||$("iaTimetableCourse").value.trim()||null,lecturer_name:$("iaTimetableLecturer").selectedOptions?.[0]?.textContent||$("iaTimetableLecturer").value.trim()||null,session_type:$("iaTimetableType").value,session_date:$("iaTimetableDate").value,start_time:start,end_time:end,venue:$("iaTimetableVenue").value.trim()||null,updated_at:new Date().toISOString()};
 const btn=$("iaTimetableSave");btn.disabled=true;$("iaTimetableFormStatus").textContent="Saving…";
 try{
 const clashes=await iaTimetableValidateConflicts([payload],id?[id]:[]);if(clashes.length)throw new Error("Cannot save because this session conflicts with another entry:\n"+iaTimetableFormatConflicts(clashes));
 let result,created=[];
 if(id){
  result=await state.db.from("institution_timetable_entries").update(payload).eq("id",id).eq("institution_id",state.institutionId).select("id");
  if(result.error)throw result.error;if(!result.data?.length)throw new Error("No timetable entry was updated. Check your permissions.");
  const current=await state.db.from("institution_timetable_entries").select("publication_status").eq("id",id).eq("institution_id",state.institutionId).single();if(current.error)throw current.error;
  const d=new Date(payload.session_date+"T12:00:00"),week=Math.ceil((((d-new Date(d.getFullYear(),0,1))/86400000)+new Date(d.getFullYear(),0,1).getDay()+1)/7);
  const portalRow={institution_timetable_entry_id:id,institution_id:state.institutionId,day_of_week:d.toLocaleDateString("en-US",{weekday:"long"}),week_number:week,start_time:start,end_time:end,session_name:payload.session_title,course_name:payload.course_name,lecturer_name:payload.lecturer_name,venue:payload.venue,program:payload.programme,block:payload.block,academic_year:payload.session_date.slice(0,4),semester:payload.block,class_date:payload.session_date};
  if(current.data.publication_status==="published"){const synced=await state.db.from("timetables").upsert(portalRow,{onConflict:"institution_timetable_entry_id"});if(synced.error)throw new Error("Timetable saved, but Student Portal sync failed: "+synced.error.message);}else{const removed=await state.db.from("timetables").delete().eq("institution_id",state.institutionId).eq("institution_timetable_entry_id",id);if(removed.error)throw new Error("Entry saved as unpublished, but portal mirror cleanup failed: "+removed.error.message);}
 }else{
  const weeks=$("iaTimetableRepeat").value==="weekly"?Math.max(2,Math.min(20,Number($("iaTimetableRepeatWeeks").value)||4)):1;
  const entries=Array.from({length:weeks},(_,i)=>{const d=new Date(payload.session_date+"T12:00:00");d.setDate(d.getDate()+i*7);return {...payload,session_date:d.toISOString().slice(0,10),created_by:state.user?.id};});
  result=await state.db.from("institution_timetable_entries").insert(entries).select("id,session_date");
  if(result.error)throw result.error;if(!result.data?.length)throw new Error("No timetable entry was saved. Check your permissions.");
  created=result.data;
  const portalRows=created.map(row=>{const d=new Date(row.session_date+"T12:00:00");const week=Math.ceil((((d-new Date(d.getFullYear(),0,1))/86400000)+new Date(d.getFullYear(),0,1).getDay()+1)/7);return {institution_timetable_entry_id:row.id,institution_id:state.institutionId,day_of_week:d.toLocaleDateString("en-US",{weekday:"long"}),week_number:week,start_time:start,end_time:end,session_name:payload.session_title,course_name:payload.course_name,lecturer_name:payload.lecturer_name,venue:payload.venue,program:payload.programme,block:payload.block,academic_year:row.session_date.slice(0,4),semester:payload.block,class_date:row.session_date};});
  await syncInstitutionTimetablePortalRows(portalRows);
 }
 $("iaTimetableEntryDialog").close();await loadInstitutionTimetable();message(id?"Timetable entry updated and synced to Student Portal.":(created.length>1?created.length+" weekly entries published to Student Portal.":"Timetable entry saved and synced to Student Portal."));
}
 catch(error){$("iaTimetableFormStatus").textContent="Could not save: "+error.message;}
 finally{btn.disabled=false;}
}
async function deleteInstitutionTimetableEntry(id){const entry=iaTimetableEntries.find(x=>String(x.id)===String(id));if(!entry||!confirm("Delete timetable entry "+(entry.session_title||"this entry")+"?"))return;const linked=await state.db.from("timetables").delete().eq("institution_id",state.institutionId).eq("institution_timetable_entry_id",id);if(linked.error){message("Could not remove the linked Student Portal timetable row: "+linked.error.message,true);return;}const {error}=await state.db.from("institution_timetable_entries").delete().eq("id",id).eq("institution_id",state.institutionId);if(error){message("Student Portal link removed, but timetable entry could not be deleted: "+error.message,true);return;}await loadInstitutionTimetable();message("Timetable entry deleted.");}

// Clinical site directory: academic choices come from the institution's own programme, intake and period configuration.
let iaClinicalSites=[],iaClinicalPrograms=[],iaClinicalIntakes=[],iaClinicalStructure=null;
function iaClinicalSetOptions(select,placeholder,items,selected){
 if(!select)return;const keep=String(selected??select.value??"");
 select.replaceChildren();const first=document.createElement("option");first.value="";first.textContent=placeholder;select.append(first);
 (items||[]).forEach(item=>{const option=document.createElement("option");option.value=String(item.value);option.textContent=String(item.label);select.append(option);});
 if(keep&&[...select.options].some(option=>option.value===keep))select.value=keep;
}
async function loadClinicalPrograms(selected){
 const select=$("iaClinicalSiteProgram");if(!select)return;
 // Preserve a programme restored by the browser/edit flow before replacing options.
 const requested=String(selected??select.value??"").trim();
 const previousIntake=$("iaClinicalSiteIntake")?.value||"";
 select.disabled=true;iaClinicalSetOptions(select,"Loading programmes…",[]);
 try{
  if(!state.institutionId)throw new Error("Institution context is unavailable.");
  const result=await withTimeout(state.db.from("programs").select("*").eq("institution_id",state.institutionId).order("program_code",{ascending:true}),"Clinical programme list",15000);
  if(result.error)throw result.error;
  iaClinicalPrograms=(result.data||[]).filter(p=>String(p.status||"active").toLowerCase()==="active"&&p.program_code);
  iaClinicalSetOptions(select,iaClinicalPrograms.length?"Select programme":"No active programmes configured for this institution",iaClinicalPrograms.map(p=>({value:p.program_code,label:(p.program_name||p.program_code)+(p.program_code?" ("+p.program_code+")":"")})),requested);
  select.disabled=!iaClinicalPrograms.length;
  // Always initialise dependent dropdowns when a programme is already selected
  // (browser form restoration does not dispatch a change event).
  const activeProgram=String(select.value||"").trim();
  if(activeProgram)await loadClinicalIntakes(activeProgram,previousIntake);
  else{
   resetClinicalFormAcademicFields();
   const status=$("iaClinicalSiteStatus");if(status)status.textContent=iaClinicalPrograms.length?"Programmes loaded. Select a programme to load its intakes, year of study and academic period.":"No active programmes are configured. Add or activate a programme in Programme Management.";
  }
 }catch(error){
  console.error("[Clinical sites] Programme dropdown failed:",error);
  iaClinicalSetOptions(select,"Programme list unavailable — retry",[]);select.disabled=false;
  const status=$("iaClinicalSiteStatus");if(status)status.textContent="Could not load programmes: "+error.message+" Use Refresh sites to retry.";
 }
}
async function loadClinicalIntakes(programCode,selected){
 const intakeSelect=$("iaClinicalSiteIntake"),yearSelect=$("iaClinicalSiteYear"),periodSelect=$("iaClinicalSiteBlock");
 const previousYear=yearSelect?.value||"";
 const previousPeriod=periodSelect?.value||"";
 iaClinicalSetOptions(intakeSelect,"Loading intakes…",[]);intakeSelect.disabled=true;
 iaClinicalSetOptions(yearSelect,"Loading years of study…",[]);yearSelect.disabled=true;iaClinicalSetOptions(periodSelect,"Loading academic structure…",[]);periodSelect.disabled=true;iaClinicalStructure=null;
 const program=iaClinicalPrograms.find(p=>String(p.program_code).toLowerCase()===String(programCode).toLowerCase());
 if(!program)return;
 try{
  const [intakeResult,structure]=await Promise.all([
   state.db.from("program_intakes").select("intake_year,intake_month,start_date,status").eq("institution_id",state.institutionId).eq("program_id",program.id).order("start_date",{ascending:true}),
   window.CampusAcademicStructure?.resolve(state.db,state.institutionId,program.program_code,{refresh:true})
  ]);
  if(intakeResult.error)throw intakeResult.error;
  iaClinicalIntakes=(intakeResult.data||[]).filter(x=>!["cancelled","inactive"].includes(String(x.status||"").toLowerCase()));
  const years=[...new Set(iaClinicalIntakes.map(x=>Number(x.intake_year)||(x.start_date?new Date(x.start_date+"T00:00:00").getFullYear():null)).filter(Boolean))].sort((a,b)=>a-b);
  iaClinicalSetOptions(intakeSelect,years.length?"Select intake year":"No intakes configured",years.map(year=>({value:year,label:String(year)})),selected);
  intakeSelect.disabled=!years.length;
  iaClinicalStructure=structure||null;
  // Prefer the configured duration; fall back to the programme catalogue duration.
  // Some older programme records have duration_months but no program_config.total_years.
  const configuredYears=Number(iaClinicalStructure?.config?.total_years)||0;
  const durationMonths=Number(program.duration_months)||0;
  const totalYears=configuredYears>0?configuredYears:(durationMonths>0?Math.ceil(durationMonths/12):0);
  iaClinicalSetOptions(yearSelect,totalYears?"Select year of study":"Programme duration not configured",Array.from({length:totalYears},(_,i)=>({value:i+1,label:"Year "+(i+1)})),previousYear);
  yearSelect.disabled=!totalYears;
  const label=$("[data-clinical-period-label]");if(label)label.textContent=(iaClinicalStructure?.singular||"Academic period")+" *";
  const periods=(iaClinicalStructure?.periods||[]).map(p=>({value:p.name,label:p.name}));
  iaClinicalSetOptions(periodSelect,periods.length?"Select "+(iaClinicalStructure?.lower||"period"):"No academic periods configured",periods,previousPeriod);
  periodSelect.disabled=!periods.length;
  if(!structure)throw new Error("Configure this programme's blocks, semesters or terms before registering clinical sites.");
  const status=$("iaClinicalSiteStatus");if(status)status.textContent="Programme, intake, year of study and academic periods loaded.";
 }catch(error){
  iaClinicalSetOptions(intakeSelect,"Unable to load intakes",[]);intakeSelect.disabled=true;
  iaClinicalSetOptions(yearSelect,"Academic structure unavailable",[]);yearSelect.disabled=true;iaClinicalSetOptions(periodSelect,"Academic structure unavailable",[]);periodSelect.disabled=true;
  const status=$("iaClinicalSiteStatus");if(status)status.textContent="Could not load this programme's academic structure: "+error.message;
 }
}
function resetClinicalFormAcademicFields(){
 iaClinicalSetOptions($("iaClinicalSiteProgram"),"Select programme",iaClinicalPrograms.map(p=>({value:p.program_code,label:(p.program_name||p.program_code)+" ("+p.program_code+")"})));
 iaClinicalSetOptions($("iaClinicalSiteIntake"),"Select programme first",[]);$("iaClinicalSiteIntake").disabled=true;
 iaClinicalSetOptions($("iaClinicalSiteYear"),"Select programme first",[]);$("iaClinicalSiteYear").disabled=true;
 iaClinicalSetOptions($("iaClinicalSiteBlock"),"Select programme first",[]);$("iaClinicalSiteBlock").disabled=true;
 const label=$("[data-clinical-period-label]");if(label)label.textContent="Academic period *";
}
function resetClinicalSiteForm(){
 ["iaClinicalSiteId","iaClinicalSiteName","iaClinicalSiteLat","iaClinicalSiteLon"].forEach(id=>{if($(id))$(id).value="";});
 resetClinicalFormAcademicFields();
 if($("iaClinicalSiteRadius"))$("iaClinicalSiteRadius").value="200";
 if($("iaClinicalSiteSave"))$("iaClinicalSiteSave").innerHTML='<i class="fa-solid fa-plus"></i> Save clinical site';
 if($("iaClinicalSiteStatus"))$("iaClinicalSiteStatus").textContent="";
}
async function loadClinicalSites(){
 await loadClinicalPrograms();
 const body=$("iaClinicalSiteRows");if(!body)return;
 body.innerHTML='<tr><td colspan="8" class="ia-empty">Loading clinical sites…</td></tr>';
 try{
  if(!state.institutionId)throw new Error("Institution context is unavailable; no site query was made.");
  const {data,error}=await state.db.from("clinical_names")
   .select("id,clinical_area_name,latitude,longitude,radius_meters,program,intake_year,year_of_study,block_term")
   .eq("institution_id",state.institutionId)
   .order("clinical_area_name",{ascending:true}).limit(1000);
  if(error)throw error;
  iaClinicalSites=data||[];
  if(!iaClinicalSites.length){body.innerHTML='<tr><td colspan="8" class="ia-empty">No clinical sites registered yet. Add the first approved facility above.</td></tr>';}
  else body.innerHTML=iaClinicalSites.map(site=>'<tr><td>'+iaClinicalEsc(site.clinical_area_name)+'</td><td>'+iaClinicalEsc(site.program)+'</td><td>'+iaClinicalEsc(site.intake_year)+'</td><td>'+iaClinicalEsc(site.year_of_study?("Year "+site.year_of_study):"—") +'</td><td>'+iaClinicalEsc(site.block_term)+'</td><td>'+iaClinicalEsc(site.latitude)+', '+iaClinicalEsc(site.longitude)+'</td><td>'+iaClinicalEsc(site.radius_meters||200)+' m</td><td><button type="button" class="ia-secondary-btn" data-clinical-site-edit="'+iaClinicalEsc(site.id)+'">Edit</button></td></tr>').join("");
  const facility=$("iaClinicalPlacementFacility");if(facility)iaClinicalOptions(facility,iaClinicalSites.length?"Select facility":"Register a facility first",iaClinicalSites.map(site=>({value:site.clinical_area_name,label:site.clinical_area_name+" · "+site.program+" · "+site.block_term})));
 }catch(error){body.innerHTML='<tr><td colspan="8" class="ia-empty">Could not load clinical sites: '+iaClinicalEsc(error.message)+'</td></tr>';throw error;}
}
function iaClinicalEsc(value){return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));}

let iaClinicalPlacements=[],iaClinicalStudents=[],iaClinicalHours=[];
function iaClinicalOptions(select,placeholder,items){if(!select)return;select.replaceChildren();const first=document.createElement("option");first.value="";first.textContent=placeholder;select.append(first);items.forEach(item=>{const o=document.createElement("option");o.value=String(item.value);o.textContent=item.label;select.append(o);});}
async function loadClinicalPlacementStudents(){const select=$("iaClinicalPlacementStudent");if(!select)return;const {data,error}=await state.db.from("students").select("id,full_name,admission_number,course,intake_year,current_block,current_semester,current_year,status").eq("institution_id",state.institutionId).order("full_name").limit(3000);if(error)throw error;iaClinicalStudents=(data||[]).filter(s=>!["withdrawn","deleted","rejected","inactive","suspended"].includes(String(s.status||"").toLowerCase()));iaClinicalOptions(select,iaClinicalStudents.length?"Select student":"No institution students found",iaClinicalStudents.map(s=>({value:s.id,label:(s.full_name||"Unnamed student")+" · "+(s.admission_number||"No admission no.")+" · "+(s.course||"Programme not set")+" · Intake "+(s.intake_year||"not set")+" · "+(s.current_block||s.current_semester||"Period not set")})));const cohort=$("iaClinicalBulkCohort");if(cohort){const keys=[...new Set(iaClinicalStudents.map(s=>[String(s.course||"Unspecified programme"),String(s.intake_year||"Unspecified intake"),String(s.current_block||s.current_semester||"Unspecified block")].join("||")))];iaClinicalOptions(cohort,"Select programme / intake / block",keys.map(k=>({value:k,label:k.split("||").join(" · ")})));}renderClinicalBulkStudents();await loadClinicalPlacementRotations();}
function renderClinicalBulkStudents(){const cohort=$("iaClinicalBulkCohort"),multi=$("iaClinicalBulkStudents");if(!multi)return;const key=cohort?.value||"";const filtered=key?iaClinicalStudents.filter(s=>[String(s.course||"Unspecified programme"),String(s.intake_year||"Unspecified intake"),String(s.current_block||s.current_semester||"Unspecified block")].join("||")===key):[];multi.replaceChildren();filtered.forEach(s=>{const o=document.createElement("option");o.value=s.id;o.textContent=(s.full_name||"Unnamed student")+" · "+(s.admission_number||"No admission no.");multi.append(o);});}
async function loadClinicalPlacementRotations(){
 const select=$("iaClinicalPlacementRotation");
 if(!select)return;
 select.disabled=true;
 iaClinicalOptions(select,"Loading rotations…",[]);
 let students=[];
 const bulkSelect=$("iaClinicalBulkStudents");
 const bulkIds=bulkSelect?[...bulkSelect.selectedOptions].map(o=>String(o.value)):[];
 if(bulkIds.length){
  students=bulkIds.map(id=>iaClinicalStudents.find(s=>String(s.id)===id)).filter(Boolean);
 }else{
  const sid=$("iaClinicalPlacementStudent")?.value||"";
  const selected=iaClinicalStudents.find(s=>String(s.id)===String(sid));
  if(selected)students=[selected];
  else{
   const key=$("iaClinicalBulkCohort")?.value||"";
   if(key){
    const parts=key.split("||");
    const intake=parts[1]==="Unspecified intake"?"":(parts[1]||"");
    const block=parts[2]==="Unspecified block"?"":(parts[2]||"");
    students=[{course:parts[0]||"",intake_year:intake,current_block:block}];
   }
  }
 }
 if(!students.length){
  iaClinicalOptions(select,"Select a student or cohort first",[]);
  return;
 }
 const cohort=students[0];
 const sameCohort=students.every(s=>
  String(s.course||"").trim().toLowerCase()===String(cohort.course||"").trim().toLowerCase()&&
  String(s.intake_year||"").trim()===String(cohort.intake_year||"").trim()
 );
 if(!sameCohort){
  iaClinicalOptions(select,"Select students from one programme and intake",[]);
  return;
 }
 try{
  const result=await state.db.from("clinical_rotation_objectives")
   .select("program,intake_year,block,rotation_name")
   .eq("institution_id",state.institutionId)
   .eq("is_active",true)
   .limit(2000);
  if(result.error)throw result.error;
  const norm=value=>String(value||"").trim().toLowerCase();
  const program=norm(cohort.course);
  const intake=String(cohort.intake_year||"").trim();
  const block=norm(cohort.current_block||cohort.current_semester);
  const candidates=(result.data||[]).filter(objective=>{
   const programMatches=norm(objective.program)===program;
   const intakeMatches=!objective.intake_year||String(objective.intake_year).trim()===intake;
   const objectiveBlock=norm(objective.block);
   const blockMatches=!objectiveBlock||!block||block.includes(objectiveBlock)||objectiveBlock.includes(block);
   return programMatches&&intakeMatches&&blockMatches;
  }).map(objective=>String(objective.rotation_name||"").trim()).filter(Boolean);
  const names=Array.from(new Set(candidates)).sort((a,b)=>a.localeCompare(b));
  iaClinicalOptions(select,names.length?"Select published rotation":"No objectives for this programme / intake / block",names.map(name=>({value:name,label:name})));
  select.disabled=!names.length;
  if(!names.length)message("No active clinical objectives match this student's programme, intake and academic period. Publish the objectives first.",true);
 }catch(error){
  iaClinicalOptions(select,"Could not load rotations",[]);
  message("Could not load published rotations: "+error.message,true);
 }
}
async function loadClinicalDepartments(){const select=$("iaClinicalPlacementDepartment");if(!select)return;const {data,error}=await state.db.from("clinical_departments").select("id,name").order("name");if(error)throw error;const names=[...new Set((data||[]).map(x=>String(x.name||"").trim()).filter(Boolean))];iaClinicalOptions(select,"Select ward / department",names.map(name=>({value:name,label:name})).concat([{value:"__other__",label:"Other — enter manually"}]));}
async function ensureClinicalMap(){const host=$("iaClinicalMapPicker");if(!host||host.dataset.ready==="1")return;const css=()=>new Promise(resolve=>{if(document.querySelector('link[data-clinical-leaflet]'))return resolve();const link=document.createElement("link");link.rel="stylesheet";link.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";link.dataset.clinicalLeaflet="1";link.onload=resolve;link.onerror=resolve;document.head.append(link);});const script=()=>new Promise((resolve,reject)=>{if(window.L)return resolve();const el=document.createElement("script");el.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";el.onload=resolve;el.onerror=()=>reject(new Error("Map library could not load"));document.head.append(el);});try{await css();await script();host.replaceChildren();host.style.height="300px";const node=document.createElement("div");node.style.cssText="height:100%;width:100%";host.append(node);const a=Number($("iaClinicalSiteLat").value),b=Number($("iaClinicalSiteLon").value),valid=$("iaClinicalSiteLat").value!==""&&$("iaClinicalSiteLon").value!==""&&Number.isFinite(a)&&Math.abs(a)<=90&&Number.isFinite(b)&&Math.abs(b)<=180,center=valid?[a,b]:[-1.286389,36.817223];const map=window.L.map(node).setView(center,valid?15:6);window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map);let marker=null;const setPoint=(lat,lon)=>{$("iaClinicalSiteLat").value=Number(lat).toFixed(7);$("iaClinicalSiteLon").value=Number(lon).toFixed(7);if(marker)marker.setLatLng([lat,lon]);else marker=window.L.marker([lat,lon]).addTo(map);$("iaClinicalSiteStatus").textContent="Map location selected: "+Number(lat).toFixed(6)+", "+Number(lon).toFixed(6);};if(valid)setPoint(a,b);map.on("click",e=>setPoint(e.latlng.lat,e.latlng.lng));host.dataset.ready="1";host._clinicalMap=map;host._clinicalMapSetPoint=setPoint;setTimeout(()=>map.invalidateSize(),150);}catch(error){host.textContent="Map picker unavailable. Enter coordinates or use current GPS. "+error.message;}}

async function loadClinicalPlacements(){const body=$("iaPlacements");if(!body)return;body.innerHTML='<tr><td colspan="12" class="ia-empty">Loading allocations…</td></tr>';const {data,error}=await state.db.from("institution_clinical_placements").select("id,student_id,student_name,admission_number,programme,intake_year,academic_period,facility_name,rotation_name,department,supervisor_name,start_date,end_date,required_hours,status,notes").eq("institution_id",state.institutionId).order("start_date",{ascending:false}).limit(1500);if(error)throw error;iaClinicalPlacements=data||[];if(!iaClinicalPlacements.length){body.innerHTML='<tr><td colspan="12" class="ia-empty">No student placements allocated yet.</td></tr>';return;}body.innerHTML=iaClinicalPlacements.map(p=>'<tr><td>'+iaClinicalEsc(p.student_name)+'</td><td>'+iaClinicalEsc(p.admission_number)+'</td><td>'+iaClinicalEsc([p.programme,p.intake_year?'Intake '+p.intake_year:''].filter(Boolean).join(' · '))+'</td><td>'+iaClinicalEsc(p.academic_period)+'</td><td>'+iaClinicalEsc(p.facility_name)+'</td><td>'+iaClinicalEsc(p.rotation_name||p.department)+'</td><td>'+iaClinicalEsc(p.department)+'</td><td>'+iaClinicalEsc(p.supervisor_name)+'</td><td>'+iaClinicalEsc(p.start_date)+' – '+iaClinicalEsc(p.end_date)+'</td><td>'+iaClinicalEsc(p.required_hours)+'</td><td>'+iaClinicalEsc(p.status)+'</td><td><button type="button" class="ia-secondary-btn" data-clinical-placement-edit="'+iaClinicalEsc(p.id)+'">Edit</button></td></tr>').join("");}
async function loadClinicalSupervision(){
 const body=$("iaClinicalSupervisionRows");if(!body)return;
 body.innerHTML='<tr><td colspan="7" class="ia-empty">Loading supervision reviews…</td></tr>';
 const {data,error}=await state.db.from("clinical_supervision").select("id,student_id,lecturer_id,supervision_date,clinical_area,supervision_type,performance_notes,follow_up_required,follow_up_date,supervisor_signature,student_signature").eq("institution_id",state.institutionId).order("supervision_date",{ascending:false}).limit(1500);
 if(error)throw error;const rows=data||[];
 if(!rows.length){body.innerHTML='<tr><td colspan="7" class="ia-empty">No clinical supervision reviews have been recorded.</td></tr>';return;}
 body.innerHTML=rows.map(r=>'<tr><td>'+iaClinicalEsc(r.student_id)+'</td><td>'+iaClinicalEsc(r.lecturer_id)+'</td><td>'+iaClinicalEsc(r.clinical_area)+'</td><td>'+iaClinicalEsc(r.supervision_date)+'</td><td>'+iaClinicalEsc(r.performance_notes||r.supervision_type||"—")+'</td><td>'+(r.follow_up_required?"Required · "+iaClinicalEsc(r.follow_up_date||"Date not set"):"Not required")+'</td><td>'+(r.supervisor_signature?"Supervisor ✓":"Supervisor pending")+" / "+(r.student_signature?"Student ✓":"Student pending")+'</td></tr>').join("");
}
async function loadClinicalHours(){const body=$("iaClinicalHoursRows");if(!body)return;body.innerHTML='<tr><td colspan="8" class="ia-empty">Loading clinical hours…</td></tr>';const {data,error}=await state.db.from("clinical_hours_logs").select("id,student_name,admission_number,clinical_area,log_date,hours_completed,supervisor_name,verified,notes").eq("institution_id",state.institutionId).is("deleted_at",null).order("log_date",{ascending:false}).limit(1500);if(error)throw error;iaClinicalHours=data||[];if(!iaClinicalHours.length){body.innerHTML='<tr><td colspan="8" class="ia-empty">No clinical hour logs have been submitted.</td></tr>';return;}body.innerHTML=iaClinicalHours.map(h=>'<tr><td>'+iaClinicalEsc(h.student_name)+'</td><td>'+iaClinicalEsc(h.admission_number)+'</td><td>'+iaClinicalEsc(h.clinical_area)+'</td><td>'+iaClinicalEsc(h.log_date)+'</td><td>'+iaClinicalEsc(h.hours_completed)+'</td><td>'+iaClinicalEsc(h.supervisor_name)+'</td><td>'+(h.verified?"Verified":"Pending verification")+'</td><td>'+(h.verified?"—":'<button type="button" class="ia-primary-btn" data-clinical-hour-verify="'+iaClinicalEsc(h.id)+'">Verify</button>')+'</td></tr>').join("");}
function resetClinicalPlacementForm(){["iaClinicalPlacementId","iaClinicalPlacementRotation","iaClinicalPlacementDepartment","iaClinicalPlacementSupervisor","iaClinicalPlacementStart","iaClinicalPlacementEnd","iaClinicalPlacementNotes"].forEach(id=>{if($(id))$(id).value="";});if($("iaClinicalPlacementHours"))$("iaClinicalPlacementHours").value="160";if($("iaClinicalPlacementStatus"))$("iaClinicalPlacementStatus").value="allocated";if($("iaClinicalPlacementSave"))$("iaClinicalPlacementSave").textContent="Save placement";if($("iaClinicalPlacementStatusText"))$("iaClinicalPlacementStatusText").textContent="";}
async function editClinicalPlacement(id){
 const p=iaClinicalPlacements.find(x=>String(x.id)===String(id));if(!p)return;
 $("iaClinicalPlacementId").value=p.id;
 $("iaClinicalPlacementStudent").value=p.student_id||"";
 await loadClinicalPlacementRotations();
 const rotationSelect=$("iaClinicalPlacementRotation");
 if(p.rotation_name&&rotationSelect&&!Array.from(rotationSelect.options).some(o=>o.value===p.rotation_name)){
  const option=document.createElement("option");option.value=p.rotation_name;option.textContent=p.rotation_name;rotationSelect.append(option);
 }
 $("iaClinicalPlacementRotation").value=p.rotation_name||"";
 $("iaClinicalPlacementFacility").value=p.facility_name||"";
 $("iaClinicalPlacementDepartment").value=p.department||"";
 $("iaClinicalPlacementSupervisor").value=p.supervisor_name||"";
 $("iaClinicalPlacementStart").value=p.start_date||"";
 $("iaClinicalPlacementEnd").value=p.end_date||"";
 $("iaClinicalPlacementHours").value=p.required_hours||160;
 $("iaClinicalPlacementStatus").value=p.status||"allocated";
 $("iaClinicalPlacementNotes").value=p.notes||"";
 $("iaClinicalPlacementSave").textContent="Update placement";
 $("iaClinicalPlacementStatusText").textContent="Editing placement for "+p.student_name+" · "+(p.programme||"")+(p.intake_year?" · Intake "+p.intake_year:"")+".";
}
async function saveClinicalPlacement(event){event.preventDefault();const status=$("iaClinicalPlacementStatusText"),button=$("iaClinicalPlacementSave"),bulk=[...($("iaClinicalBulkStudents")?.selectedOptions||[])].map(o=>o.value),facility=$("iaClinicalPlacementFacility").value,start=$("iaClinicalPlacementStart").value,end=$("iaClinicalPlacementEnd").value,hours=Number($("iaClinicalPlacementHours").value),rotation=$("iaClinicalPlacementRotation").value.trim(),departmentValue=$("iaClinicalPlacementDepartment").value,department=departmentValue==="__other__"?$("iaClinicalPlacementOtherDepartment").value.trim():departmentValue,supervisor=$("iaClinicalPlacementSupervisor").value.trim();if(!facility||!rotation||!department||!supervisor||!start||!end||end<start||!Number.isFinite(hours)||hours<=0){status.textContent="Select a published rotation, facility and ward, enter supervisor and valid dates, and required hours.";return;}const base={institution_id:state.institutionId,facility_name:facility,rotation_name:rotation,department,supervisor_name:supervisor,start_date:start,end_date:end,required_hours:hours,status:$("iaClinicalPlacementStatus").value,notes:$("iaClinicalPlacementNotes").value.trim(),updated_at:new Date().toISOString()};const id=$("iaClinicalPlacementId").value;button.disabled=true;try{if(bulk.length){if(id)throw new Error("Clear the single-student edit before bulk assignment.");const students=bulk.map(sid=>iaClinicalStudents.find(s=>String(s.id)===sid)).filter(Boolean);if(students.length!==bulk.length)throw new Error("Refresh the student register and reselect students.");const overlap=iaClinicalPlacements.filter(p=>bulk.includes(String(p.student_id))&&!["cancelled","rejected"].includes(String(p.status||"").toLowerCase())&&p.start_date<=end&&p.end_date>=start);if(overlap.length)throw new Error(overlap.length+" selected student(s) already have overlapping placements. Review or change the dates before saving.");status.textContent="Creating "+students.length+" allocations…";const payload=students.map(s=>({...base,student_id:s.id,student_name:s.full_name,admission_number:s.admission_number,programme:s.course,intake_year:s.intake_year,academic_period:s.current_block||s.current_semester||null,year_of_study:Number.parseInt(s.current_year,10)||null,created_by:state.user?.id||null}));const result=await state.db.from("institution_clinical_placements").insert(payload);if(result.error)throw result.error;message("Successfully assigned "+students.length+" students to "+facility+" · "+department+".");$("iaClinicalBulkStudents").selectedIndex=-1;}else{const student=iaClinicalStudents.find(s=>String(s.id)===$("iaClinicalPlacementStudent").value);if(!student)throw new Error("Select one student or choose multiple students for bulk assignment.");const overlap=iaClinicalPlacements.some(p=>String(p.student_id)===String(student.id)&&String(p.id)!==String(id||"")&&!["cancelled","rejected"].includes(String(p.status||"").toLowerCase())&&p.start_date<=end&&p.end_date>=start);if(overlap)throw new Error("This student already has an overlapping clinical placement. Change the dates or update the existing allocation.");const payload={...base,student_id:student.id,student_name:student.full_name,admission_number:student.admission_number,programme:student.course,intake_year:student.intake_year,academic_period:student.current_block||student.current_semester||null,year_of_study:Number.parseInt(student.current_year,10)||null};const result=id?await state.db.from("institution_clinical_placements").update(payload).eq("id",id).eq("institution_id",state.institutionId):await state.db.from("institution_clinical_placements").insert({...payload,created_by:state.user?.id||null});if(result.error)throw result.error;message("Clinical placement saved.");}resetClinicalPlacementForm();await loadClinicalPlacements();}catch(error){status.textContent="Could not save placement: "+error.message;message("Placement allocation failed: "+error.message,true);}finally{button.disabled=false;}}
async function verifyClinicalHour(id){const row=iaClinicalHours.find(x=>String(x.id)===String(id));if(!row||row.verified)return;const confirmation=window.Swal?.fire?await window.Swal.fire({icon:"question",title:"Verify clinical hours?",text:"Verify "+row.hours_completed+" clinical hours for "+row.student_name+"?",showCancelButton:true,confirmButtonText:"Verify hours",cancelButtonText:"Cancel"}):null;if(!confirmation?.isConfirmed){if(!confirmation)message("Secure confirmation is unavailable. No clinical hours were changed.",true);return;}const {error}=await state.db.from("clinical_hours_logs").update({verified:true,verified_by:state.user?.id||null,verified_by_name:state.user?.user_metadata?.full_name||state.user?.email||"Institution administrator",verified_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id).eq("institution_id",state.institutionId).eq("verified",false);if(error){message("Could not verify clinical hours: "+error.message,true);return;}await loadClinicalHours();message("Clinical hours verified.");}
function editClinicalSite(id){
 const site=iaClinicalSites.find(x=>String(x.id)===String(id));if(!site)return;
 $("iaClinicalSiteId").value=site.id;$("iaClinicalSiteName").value=site.clinical_area_name||"";
 $("iaClinicalSiteProgram").value=site.program||"";
 $("iaClinicalSiteLat").value=site.latitude??"";
 $("iaClinicalSiteLon").value=site.longitude??"";$("iaClinicalSiteRadius").value=site.radius_meters||200;
 $("iaClinicalSiteSave").innerHTML='<i class="fa-solid fa-floppy-disk"></i> Update clinical site';
 $("iaClinicalSiteStatus").textContent="Editing "+site.clinical_area_name+".";
 $("iaClinicalSiteName").focus();
 loadClinicalIntakes(site.program,site.intake_year).then(()=>{if($("iaClinicalSiteYear"))$("iaClinicalSiteYear").value=String(site.year_of_study||"");if($("iaClinicalSiteBlock"))$("iaClinicalSiteBlock").value=site.block_term||"";});
}
async function saveClinicalSite(event){
 event.preventDefault();
 const status=$("iaClinicalSiteStatus"),button=$("iaClinicalSiteSave");
 const institutionId=state.institutionId;
 const name=$("iaClinicalSiteName").value.trim(),program=$("iaClinicalSiteProgram").value;
 const intake=$("iaClinicalSiteIntake").value,yearOfStudy=$("iaClinicalSiteYear").value,block=$("iaClinicalSiteBlock").value;
 const latitude=Number($("iaClinicalSiteLat").value),longitude=Number($("iaClinicalSiteLon").value),radius=Number($("iaClinicalSiteRadius").value);
 if(!institutionId){status.textContent="Institution context missing. Site was not saved.";return;}
 if(!name||!program||!intake||!yearOfStudy||!block||!Number.isFinite(latitude)||latitude < -90||latitude>90||!Number.isFinite(longitude)||longitude < -180||longitude>180||!Number.isInteger(radius)||radius<25||radius>5000){status.textContent="Complete all fields with valid coordinates and a radius between 25 and 5,000 metres.";return;}
 const id=$("iaClinicalSiteId").value;
 const payload={institution_id:institutionId,clinical_area_name:name,program,intake_year:intake,year_of_study:Number(yearOfStudy),block_term:block,latitude,longitude,radius_meters:radius};
 button.disabled=true;status.textContent="Saving clinical site…";
 try{
  const result=id
   ?await state.db.from("clinical_names").update(payload).eq("id",id).eq("institution_id",institutionId)
   :await state.db.from("clinical_names").insert(payload);
  if(result.error)throw result.error;
  resetClinicalSiteForm();status.textContent="Clinical site saved. It is now available to eligible students in attendance.";
  await loadClinicalSites();message("Clinical site saved.");
 }catch(error){status.textContent="Could not save clinical site: "+error.message;message("Clinical site save failed: "+error.message,true);}
 finally{button.disabled=false;}
}

async function loadView(view){
 const run=async(label,job)=>{try{await job();}catch(error){console.error("[Institution Admin] "+label+" failed:",error);message("Unable to load "+label+": "+(error?.message||"Please refresh and try again."),true);}};
 const external=async(name,job)=>{if(typeof job==="function")await run(name,job);};
 try{
  switch(view){
   case "staff":if(!state.rows.staff)await loadStaff();break;
   case "placements":await loadClinicalSites();await Promise.all([loadClinicalPlacementStudents(),loadClinicalDepartments(),loadClinicalPlacements(),loadClinicalHours(),loadClinicalSupervision()]);await ensureClinicalMap();break;
   case "academic":await loadAcademic();break;
   case "exams":await loadExams();break;
   case "proctoring":await loadCNSEBInstitutionMonitor();break;
   case "timetable":await Promise.all([loadInstitutionTimetable(),loadInstitutionVenueDirectory()]);break;
   case "sessions":await loadOperationalSessions();break;
   case "learning":await loadLearning();break;
   case "attendance":await external("attendance records",()=>window.InstitutionAdminAttendance?.refresh?.());break;
   case "marks-entry":case "marks-approval":case "published-marks":
    await external("marks workflow",()=>window.InstitutionAdminResults?.refresh?.());break;
   case "nck-management":await external("NCK clinical score sheets",()=>window.InstitutionAdminNCK?.refresh?.());break;
   case "entry-control":break;
   case "reports":await external("institution reports",()=>window.loadAnalyticsData?.());break;
   case "programs":await external("programmes",()=>window.loadAllPrograms?.());break;
   default:break;
  }
 }catch(error){console.error("[Institution Admin] View load failed:",view,error);message("Unable to load "+view+": "+(error?.message||"Please refresh and try again."),true);}
}
function bind(){
 $("iaClinicalSiteForm")?.addEventListener("submit",saveClinicalSite);
 $("iaClinicalPlacementForm")?.addEventListener("submit",saveClinicalPlacement);
 $("iaClinicalBulkCohort")?.addEventListener("change",()=>{renderClinicalBulkStudents();loadClinicalPlacementRotations();});
 $("iaClinicalPlacementStudent")?.addEventListener("change",()=>loadClinicalPlacementRotations());
 $("iaClinicalBulkStudents")?.addEventListener("change",()=>loadClinicalPlacementRotations());
 $("iaClinicalPlacementDepartment")?.addEventListener("change",()=>{const other=$("iaClinicalPlacementDepartment").value==="__other__";$("iaClinicalPlacementOtherDepartmentWrap").hidden=!other;$("iaClinicalPlacementOtherDepartment").required=other;});
 $("iaClinicalPlacementReset")?.addEventListener("click",resetClinicalPlacementForm);
 $("iaClinicalPlacementRefresh")?.addEventListener("click",()=>loadClinicalPlacements().catch(e=>message(e.message,true)));
 $("iaClinicalHoursRefresh")?.addEventListener("click",()=>loadClinicalHours().catch(e=>message(e.message,true)));
 $("iaClinicalSupervisionRefresh")?.addEventListener("click",()=>loadClinicalSupervision().catch(e=>message(e.message,true)));
 $("iaPlacements")?.addEventListener("click",event=>{const b=event.target.closest("[data-clinical-placement-edit]");if(b)editClinicalPlacement(b.dataset.clinicalPlacementEdit);});
 $("iaClinicalHoursRows")?.addEventListener("click",event=>{const b=event.target.closest("[data-clinical-hour-verify]");if(b)verifyClinicalHour(b.dataset.clinicalHourVerify);});
 $("iaClinicalSiteProgram")?.addEventListener("change",event=>loadClinicalIntakes(event.target.value));
 $("iaClinicalSiteReset")?.addEventListener("click",resetClinicalSiteForm);
 $("iaClinicalSiteRefresh")?.addEventListener("click",()=>loadClinicalSites().then(()=>message("Clinical sites refreshed.")).catch(e=>message(e.message,true)));
 $("iaClinicalSiteRows")?.addEventListener("click",event=>{const button=event.target.closest("[data-clinical-site-edit]");if(button)editClinicalSite(button.dataset.clinicalSiteEdit);});
 $("iaClinicalSiteGps")?.addEventListener("click",()=>{const status=$("iaClinicalSiteStatus");if(!navigator.geolocation){status.textContent="Geolocation is not available on this device.";return;}status.textContent="Capturing current GPS…";navigator.geolocation.getCurrentPosition(position=>{$("iaClinicalSiteLat").value=position.coords.latitude.toFixed(7);$("iaClinicalSiteLon").value=position.coords.longitude.toFixed(7);const map=$("iaClinicalMapPicker");if(map?._clinicalMapSetPoint){map._clinicalMap.setView([position.coords.latitude,position.coords.longitude],16);map._clinicalMapSetPoint(position.coords.latitude,position.coords.longitude);}status.textContent="GPS captured (accuracy approximately "+Math.round(position.coords.accuracy)+" metres).";},error=>{status.textContent="GPS capture failed: "+error.message;},{enableHighAccuracy:true,timeout:20000,maximumAge:0});});

 $("iaTimetableEntryForm")?.addEventListener("submit",saveInstitutionTimetableEntry);
 $("iaVenueForm")?.addEventListener("submit",saveInstitutionVenue);
 $("iaVenueReset")?.addEventListener("click",resetInstitutionVenueForm);
 $("iaVenueRows")?.addEventListener("click",event=>{const e=event.target.closest("[data-venue-edit]"),t=event.target.closest("[data-venue-toggle]");if(e)editInstitutionVenueRecord(e.dataset.venueEdit);if(t)toggleInstitutionVenue(t.dataset.venueToggle);});
 $("iaVenueCapture")?.addEventListener("click",()=>{const status=$("iaVenueFormStatus");if(!navigator.geolocation){status.textContent="Geolocation unavailable.";return;}status.textContent="Capturing GPS…";navigator.geolocation.getCurrentPosition(p=>{$("iaVenueLatitude").value=p.coords.latitude.toFixed(7);$("iaVenueLongitude").value=p.coords.longitude.toFixed(7);status.textContent="GPS captured (accuracy about "+Math.round(p.coords.accuracy)+" metres).";},e=>{status.textContent="GPS capture failed: "+e.message;},{enableHighAccuracy:true,timeout:20000,maximumAge:0});});

 $("iaTimetableTemplate")?.addEventListener("click",downloadTimetableExcelTemplate);
 $("iaTimetableBulkFile")?.addEventListener("change",event=>uploadInstitutionTimetableExcel(event.target.files?.[0]));
 $("iaTimetableImportSave")?.addEventListener("click",()=>saveTimetableImportDraft().catch(e=>message("Draft save failed: "+e.message,true)));
 $("iaTimetableDraftRefresh")?.addEventListener("click",()=>loadTimetableImportDrafts());
 $("iaTimetableImportSubmit")?.addEventListener("click",()=>submitTimetableImportForReview().catch(e=>message("Submission failed: "+e.message,true)));
 loadTimetableImportDrafts().catch(e=>console.warn("[Timetable drafts]",e.message));
 $("iaTimetableImportPublish")?.addEventListener("click",()=>publishTimetableImportDraft().catch(e=>message("Publish failed: "+e.message,true)));
 
 $("iaTimetableImportUnpublish")?.addEventListener("click",()=>unpublishTimetableImportDraft().catch(e=>message("Unpublish failed: "+e.message,true)));
 $("iaTimetableRepeat")?.addEventListener("change",()=>{$("iaTimetableRepeatWeeks").disabled=$("iaTimetableRepeat").value!=="weekly";});
 $("iaAddTimetableEntry")?.addEventListener("click",()=>openTimetableEntry(null));
 $("iaTimetableDialogClose")?.addEventListener("click",()=>$("iaTimetableEntryDialog").close());
 $("iaTimetableCancel")?.addEventListener("click",()=>$("iaTimetableEntryDialog").close());
 $("iaTimetableDuration")?.addEventListener("change",renderInstitutionTimetable);
 $("iaTimetableRefresh")?.addEventListener("click",loadInstitutionTimetable);
 $("iaTimetablePrev")?.addEventListener("click",()=>{const d=new Date($("iaTimetableWeek").value+"T12:00:00");d.setDate(d.getDate()-7*(Number($("iaTimetableDuration")?.value)||4));$("iaTimetableWeek").value=d.toISOString().slice(0,10);renderInstitutionTimetable();});
 $("iaTimetableNext")?.addEventListener("click",()=>{const d=new Date($("iaTimetableWeek").value+"T12:00:00");d.setDate(d.getDate()+7*(Number($("iaTimetableDuration")?.value)||4));$("iaTimetableWeek").value=d.toISOString().slice(0,10);renderInstitutionTimetable();});
 $("iaTimetableExport")?.addEventListener("click",exportInstitutionTimetable);
 ["iaTimetableTitle","iaTimetableProgramme","iaTimetableIntake","iaTimetableYear","iaTimetableBlock","iaTimetableCourse","iaTimetableLecturer","iaTimetableDate","iaTimetableStart","iaTimetableEnd","iaTimetableVenue"].forEach(id=>$(id)?.addEventListener("input",updateTimetableEntryPreview));

 $("iaTimetableToday")?.addEventListener("click",()=>{$("iaTimetableWeek").value=iaTimetableWeekStart(new Date().toISOString().slice(0,10));renderInstitutionTimetable();});
 ["iaTimetableWeek","iaTimetableProgrammeFilter","iaTimetableIntakeFilter","iaTimetableYearFilter","iaTimetableBlockFilter"].forEach(id=>$(id)?.addEventListener("change",renderInstitutionTimetable));
 $("iaTimetableRows")?.addEventListener("click",event=>{const edit=event.target.closest("[data-timetable-edit]"),del=event.target.closest("[data-timetable-delete]");if(edit)openTimetableEntry(iaTimetableEntries.find(x=>String(x.id)===edit.dataset.timetableEdit));if(del)deleteInstitutionTimetableEntry(del.dataset.timetableDelete);});
 $("iaSessionForm")?.addEventListener("submit",saveOperationalSession);
 $("iaAddSession")?.addEventListener("click",()=>{
  resetOperationalSessionForm();
  const editor=ensureSessionEditorDialog();if(!editor)return;
  editor.title.textContent="Add teaching session";
  const desc=editor.dialog.querySelector(".ia-session-editor-head p");
  if(desc)desc.textContent="Create an individual teaching session. Select the programme, cohort, unit, lecturer, venue and attendance settings.";
  if(!editor.dialog.open)editor.dialog.showModal();
  $("iaSessionTitle")?.focus();
 });
 $("iaSessionCancelEdit")?.addEventListener("click",resetOperationalSessionForm);
 $("iaVenueAdd")?.addEventListener("click",addInstitutionVenue);
 $("iaVenueEdit")?.addEventListener("click",editInstitutionVenue);
 $("iaVenueDeactivate")?.addEventListener("click",deactivateInstitutionVenue);
 $("iaSessionUseCurrentLocation")?.addEventListener("click",()=>{
  const status=$("iaSessionGeoStatus"),button=$("iaSessionUseCurrentLocation");
  if(!navigator.geolocation){if(status)status.textContent="Geolocation is not supported by this browser.";return;}
  if(button){button.disabled=true;button.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> Locating…';}
  if(status)status.textContent="Requesting device location permission…";
  navigator.geolocation.getCurrentPosition(position=>{
   $("iaSessionLatitude").value=position.coords.latitude.toFixed(7);
   $("iaSessionLongitude").value=position.coords.longitude.toFixed(7);
   if(status)status.textContent="GPS captured accurately to approximately "+Math.round(position.coords.accuracy)+" metres. Review the coordinates before saving.";
   if(button){button.disabled=false;button.innerHTML='<i class="fa-solid fa-location-crosshairs"></i> Use my current location';}
  },error=>{
   const messages={1:"Location permission was denied. Allow location access in your browser, then try again.",2:"Your device could not determine its location. Try again outdoors or enter coordinates manually.",3:"Location request timed out. Try again."};
   if(status)status.textContent=messages[error.code]||error.message;
   if(button){button.disabled=false;button.innerHTML='<i class="fa-solid fa-location-crosshairs"></i> Use my current location';}
  },{enableHighAccuracy:true,timeout:20000,maximumAge:0});
 });
 $("iaSessionClearLocation")?.addEventListener("click",()=>{$("iaSessionLatitude").value="";$("iaSessionLongitude").value="";const status=$("iaSessionGeoStatus");if(status)status.textContent="Coordinates cleared. The selected venue's saved GPS will be used when available.";});
 $("iaSessionVenue")?.addEventListener("change",()=>{
  const venue=$("iaSessionVenue").value,flex=/^(flexible|remote)/i.test(venue);
  if(flex){$("iaSessionMode").value="flexible";$("iaSessionLatitude").value="";$("iaSessionLongitude").value="";const status=$("iaSessionGeoStatus");if(status)status.textContent="Flexible / Remote selected. GPS coordinates are optional and venue geofencing will not be required.";}
  else if($("iaSessionMode").value==="flexible")$("iaSessionMode").value="static";
 });
 $("iaSessionProgram")?.addEventListener("change",async()=>{populateSessionIntakes();populateSessionAcademicDropdowns();await loadSessionUnits();});
 $("iaSessionStudyYear")?.addEventListener("change",()=>{populateSessionAcademicDropdowns();loadSessionUnits();});
 $("iaSessionBlock")?.addEventListener("change",loadSessionUnits);
 $("iaSessionIntake")?.addEventListener("change",()=>{populateSessionAcademicDropdowns();loadSessionUnits();});
 
 $("iaSessionsRefresh")?.addEventListener("click",async()=>{
  const button=$("iaSessionsRefresh"),original=button?.innerHTML;
  if(button){button.disabled=true;button.setAttribute("aria-busy","true");button.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> Refreshing…';}
  try{await loadOperationalSessions();}
  finally{if(button){button.disabled=false;button.removeAttribute("aria-busy");button.innerHTML=original||'<i class="fa-solid fa-rotate"></i> Refresh';}}
 });
 $("iaOperationalSessionRows")?.addEventListener("click",event=>{const btn=event.target.closest("[data-session-action]");if(!btn)return;if(btn.dataset.sessionAction==="attendance"){showSessionAttendance(btn.dataset.sessionId);return;}actOperationalSession(btn.dataset.sessionId,btn.dataset.sessionAction);});
 $("iaCnsebRefresh")?.addEventListener("click",loadCNSEBInstitutionMonitor);
 const menuSearch=$("iaSidebarSearch"),sidebar=$("iaSidebar"),scrim=$("iaScrim"),menuToggle=$("iaMenuToggle"),nav=$("iaNav");
 const closeMenu=()=>{sidebar?.classList.remove("open");scrim?.classList.remove("show");menuToggle?.setAttribute("aria-expanded","false");};
 let empty=$("iaSearchEmpty");
 if(!empty&&nav){empty=document.createElement("div");empty.id="iaSearchEmpty";empty.className="ia-search-empty";empty.setAttribute("role","status");empty.setAttribute("aria-live","polite");empty.textContent="No matching menu items. Try another keyword.";nav.append(empty);}
 const entitlementHidden=new WeakMap();
 const getSearchable=()=>[...document.querySelectorAll("#iaNav [data-view]")];
 const aliases={
  overview:"home dashboard summary",students:"learners enrolment admissions register",
  staff:"lecturers teachers employees personnel",academic:"curriculum programme courses units", "unit-catalog":"curriculum unit catalogue units", "unit-registration":"curriculum unit registration approvals students", programs:"curriculum programmes intakes academic structure blocks semesters terms",
  exams:"exam examination assessment test paper","marks-entry":"marks grades scores results capture",
  "marks-approval":"approve marks verify grades","entry-control":"lock unlock marks entry",
  "published-marks":"released marks results grades",attendance:"register presence absent sessions",
  learning:"lms e-learning lessons resources",reports:"analytics statistics performance",
  admissions:"applicants applications intake",hr:"human resources payroll staff",
  timetable:"schedule calendar classes",sessions:"teaching attendance session schedule lecturer",placements:"clinical hospital attachment rotation",
  research:"projects proposals studies",welfare:"student support counselling discipline",
  settings:"configuration institution profile",proctoring:"exam monitoring invigilation integrity",
  "transcripts-certificates":"transcript certificate graduation","quality-assurance":"qa compliance audit standards",
  library:"books borrowing catalogue","hostel-management":"hostel accommodation residence",
  "transport-management":"bus transport","career-services":"careers alumni jobs",
  events:"calendar activities",inventory:"procurement stock supplies",
  "asset-management":"equipment assets","document-management":"records files documents",
  communication:"announcements messages notifications",helpdesk:"support tickets assistance"
 };
 const runMenuSearch=()=>{
  const searchable=getSearchable();
  searchable.forEach(item=>{if(!entitlementHidden.has(item))entitlementHidden.set(item,!!item.hidden);});
  const q=(menuSearch?.value||"").trim().toLocaleLowerCase(),terms=q.split(/\s+/).filter(Boolean);
  const scoreItem=item=>{
   const key=item.dataset.view||"",module=item.dataset.module||"";
   const label=(item.querySelector("span")?.textContent||item.textContent||"").trim().toLocaleLowerCase();
   const normalizedKey=key.replace(/-/g," ").toLocaleLowerCase();
   const aliasesText=(aliases[key]||"").toLocaleLowerCase();
   const haystack=(label+" "+normalizedKey+" "+module.replace(/_/g," ")+" "+aliasesText).toLocaleLowerCase();
   if(!terms.length)return 0;
   if(terms.every(t=>label===t||normalizedKey===t||key===t.replace(/\s+/g,"-")))return 1000;
   if(terms.every(t=>label.startsWith(t)))return 900;
   if(terms.every(t=>normalizedKey.startsWith(t)))return 850;
   if(terms.every(t=>label.includes(t)))return 800;
   if(terms.every(t=>normalizedKey.includes(t)))return 750;
   if(terms.every(t=>haystack.includes(t)))return 500;
   return -1;
  };
  const eligible=searchable.filter(item=>!entitlementHidden.get(item));
  const matches=new Set(terms.length?eligible.filter(item=>scoreItem(item)>=0):eligible);
  let count=0;
  searchable.forEach(item=>{
   const show=matches.has(item)&&!entitlementHidden.get(item);
   item.hidden=!show;
   if(show)count++;
  });
  const hodLink=$("hodLink");if(hodLink)hodLink.hidden=terms.length>0&&!terms.every(t=>"heads of department hod people".includes(t));
  document.querySelectorAll("#iaNav .ia-nav-group").forEach(group=>{
   const visible=[...group.querySelectorAll(".ia-nav-item")].some(item=>!item.hidden);
   group.hidden=!visible;
   if(terms.length&&visible)group.classList.add("open");
   if(!terms.length){const shouldOpen=group.dataset.userCollapsed==="true"?false:group.dataset.userOpened==="true"?true:group.dataset.defaultOpen==="true";group.classList.toggle("open",shouldOpen);}
   group.querySelector(".ia-nav-group-toggle")?.setAttribute("aria-expanded",String(group.classList.contains("open")));
  });
  if(empty){empty.classList.toggle("show",!!terms.length&&count===0&&!(hodLink&&!hodLink.hidden));empty.hidden=!empty.classList.contains("show");}
  if(menuSearch)menuSearch.setAttribute("aria-label",count+" menu item"+(count===1?"":"s")+" match");
 };
 document.querySelectorAll("#iaNav .ia-nav-group-toggle").forEach(toggle=>{
  toggle.addEventListener("click",()=>{
   const group=toggle.closest(".ia-nav-group"),opening=!group.classList.contains("open");
   if(opening){openNavGroup(group);return;}
   group.classList.toggle("open",opening);
   group.dataset.userCollapsed=opening?"false":"true";
   group.dataset.userOpened=opening?"true":"false";
   toggle.setAttribute("aria-expanded",String(opening));
  });
 });
 menuSearch?.addEventListener("input",runMenuSearch);
 document.querySelectorAll("[data-view]").forEach(el=>el.addEventListener("click",()=>{activate(el.dataset.view,el.dataset.navKey||"");closeMenu();loadView(el.dataset.view);}));
 window.addEventListener("popstate",()=>{const candidate=decodeURIComponent(location.hash.replace(/^#/, ""));if(candidate&&$("view-"+candidate)){activate(candidate);loadView(candidate);}});
 
  // Delegate navigation clicks so buttons rendered later (e.g. live assessment queue rows) work too.
  document.addEventListener("click",event=>{
   const trigger=event.target.closest("[data-open-view]");
   if(!trigger||trigger.disabled||trigger.hidden)return;
   const view=trigger.dataset.openView;
   if(!view)return;
   if(view==="finance"){document.querySelector('#iaNav [data-view="finance"]')?.click();return;}
   if(view==="marks-approval"&&trigger.dataset.assessmentName){
    const search=$("iaMASearch");
    if(search)search.value=trigger.dataset.assessmentName;
    ["iaMASubjectFilter","iaMABlockFilter","iaMAYearFilter","iaMAProgramFilter","iaMAIntakeFilter"].forEach(id=>{const field=$(id);if(field)field.value="all";});
   }
   activate(view);closeMenu();loadView(view);
  });
 document.querySelectorAll(".ia-stat-card-clickable[data-open-view]").forEach(el=>el.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();el.click();}}));
 document.querySelectorAll("[data-action-module]").forEach(el=>{const key=el.dataset.actionModule;el.hidden=!!key&&!state.modules.has(key);});
$("iaStaffSearch")?.addEventListener("input",renderStaff);
 $("iaResourceAdd")?.addEventListener("click",()=>{iaResourceResetForm();$("iaResourceDialogHeading").textContent="Add learning resource";$("iaResourceDialog")?.showModal?.();});
 $("iaResourceDialogClose")?.addEventListener("click",()=>{$("iaResourceDialog")?.close?.();});
 $("iaResourceDialog")?.addEventListener("click",event=>{if(event.target===$("iaResourceDialog"))$("iaResourceDialog").close();});
 $("iaResourceDialog")?.addEventListener("close",()=>{if(!$("iaResourceEditId")?.value)iaResourceResetForm();});
 $("iaResourceForm")?.addEventListener("submit",saveInstitutionResource);
 $("iaResourcePastPaperToggle")?.addEventListener("change",event=>iaResourceSetType(event.target.checked?"pastpaper":"material"));
 $("iaResourceTypeAll")?.addEventListener("click",()=>{iaResourceUpdateTypeButtons("all");loadLearning();});
 $("iaResourceTypeMaterial")?.addEventListener("click",()=>{iaResourceUpdateTypeButtons("material");loadLearning();});
 $("iaResourceTypePastPaper")?.addEventListener("click",()=>{iaResourceUpdateTypeButtons("pastpaper");loadLearning();});
 $("iaResourceCancel")?.addEventListener("click",()=>{iaResourceResetForm();$("iaResourceDialog")?.close?.();});

 $("iaResourceRefresh")?.addEventListener("click",loadLearning);$("iaResourceExport")?.addEventListener("click",exportInstitutionResources);
 ["iaResourceSearch","iaResourceTypeFilter","iaResourceProgramFilter","iaResourceIntakeFilter","iaResourcePeriodFilter","iaResourceStatusFilter"].forEach(id=>$(id)?.addEventListener(id==="iaResourceSearch"||id==="iaResourcePeriodFilter"?"input":"change",loadLearning));
 $("iaResources")?.addEventListener("click",event=>{const e=event.target.closest("[data-resource-edit]"),d=event.target.closest("[data-resource-delete]"),a=event.target.closest("[data-resource-approve]");if(e)iaResourceSetEdit((state.rows.resources||[]).find(x=>String(x.id)===e.dataset.resourceEdit));if(d)deleteInstitutionResource(d.dataset.resourceDelete);if(a)approveInstitutionResource(a.dataset.resourceApprove);});
 iaResourceSetType("material");iaResourceUpdateTypeButtons("all");

 menuToggle?.addEventListener("click",()=>{const opening=!sidebar.classList.contains("open");sidebar.classList.toggle("open",opening);scrim?.classList.toggle("show",opening);menuToggle.setAttribute("aria-expanded",String(opening));});
 scrim?.addEventListener("click",closeMenu);
 document.addEventListener("keydown",event=>{
  if((event.key==="k"||event.key==="K")&&(event.metaKey||event.ctrlKey)){event.preventDefault();menuSearch?.focus();return;}
  if(event.key==="Escape"){
   if(document.activeElement===menuSearch&&menuSearch.value){menuSearch.value="";runMenuSearch();menuSearch.blur();return;}
   closeMenu();
  }
 });
 $("iaRefresh")?.addEventListener("click",()=>refresh());
  $("iaDashboardExport")?.addEventListener("click",exportInstitutionDashboard);
 const themeToggle=$("iaThemeToggle"),themeRoot=$("iaApp");
 const applyTheme=theme=>{
  const next=theme==="light"?"light":"dark";
  themeRoot?.setAttribute("data-theme",next);
  if(themeToggle){const light=next==="light";themeToggle.innerHTML='<i class="fa-solid '+(light?'fa-moon':'fa-sun')+'" aria-hidden="true"></i>';themeToggle.title=light?"Switch to dark mode":"Switch to light mode";themeToggle.setAttribute("aria-label",themeToggle.title);themeToggle.setAttribute("aria-pressed",String(!light));}
  try{localStorage.setItem("cn-institution-admin-theme-v2",next);}catch(error){console.warn("[Institution Admin] Theme preference could not be saved.",error);}
 };
 let savedTheme="dark";try{savedTheme=localStorage.getItem("cn-institution-admin-theme-v2")||"light";}catch(error){}
 applyTheme(savedTheme);
 themeToggle?.addEventListener("click",()=>applyTheme(themeRoot?.getAttribute("data-theme")==="dark"?"light":"dark"));
 const accountTrigger=$("iaAccountTrigger"),accountDropdown=$("iaAccountDropdown"),profileDialog=$("iaMyProfileDialog");
 const closeAccountMenu=()=>{if(accountDropdown)accountDropdown.hidden=true;accountTrigger?.setAttribute("aria-expanded","false");};
 accountTrigger?.addEventListener("click",event=>{event.stopPropagation();const opening=accountDropdown.hidden;accountDropdown.hidden=!opening;accountTrigger.setAttribute("aria-expanded",String(opening));});
 document.addEventListener("click",event=>{if(!event.target.closest("#iaAccountMenu"))closeAccountMenu();});
 $("iaOpenMyProfile")?.addEventListener("click",()=>{closeAccountMenu();if(profileDialog?.showModal)profileDialog.showModal();});
 $("iaCloseMyProfile")?.addEventListener("click",()=>profileDialog?.close());
 profileDialog?.addEventListener("click",event=>{if(event.target===profileDialog)profileDialog.close();});
 $("iaOpenInstitutionProfile")?.addEventListener("click",()=>{closeAccountMenu();activate("settings");loadView("settings");});
 accountDropdown?.addEventListener("click",event=>{if(event.target.closest("[data-open-view]"))closeAccountMenu();});
 const signOut=async()=>{closeAccountMenu();await state.db.auth.signOut();localStorage.removeItem("userProfile");location.replace("/platform/login?redirect=%2Fplatform%2Finstitution-admin");};
 $("iaLogout")?.addEventListener("click",signOut);$("iaTopLogout")?.addEventListener("click",signOut);
 document.addEventListener("keydown",event=>{if(event.key==="Escape")closeAccountMenu();});
}
async function refresh(){message("");try{state.rows={};await loadDashboard();const active=document.querySelector(".ia-view.active")?.id?.replace("view-","");if(active&&active!=="overview")await loadView(active);message("Institution data refreshed.");}catch(e){message(e.message,true);}}
async function start(){try{bootStage("Preparing secure connection…");await withTimeout(loadSupabaseSdk(),"Secure database client startup",14500);bootStage("Connecting securely to Campus Nexus…");state.db=window.supabase.createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});await verifyAccess();window.CampusInstitutionAdmin={db:state.db,user:state.user,profile:state.profile,institution:state.institution,institutionId:state.institutionId,modules:state.modules,refresh};window.dispatchEvent(new CustomEvent("campus:institution-context-ready",{detail:{institutionId:state.institutionId}}));bootStage("Opening your institution workspace…");applyIdentity();bind();

 // Authentication and tenant verification are the only prerequisites for showing
 // the workspace. Dashboard analytics and optional module metrics must never hold
 // the entire application behind the boot screen on reload or a slow connection.
 const boot=$("iaBoot"),app=$("iaApp");if(app)app.hidden=false;if(boot)boot.hidden=true;
 const requestedView=decodeURIComponent(location.hash.replace(/^#/, ""));const initialView=state.isHod?"timetable":(requestedView&&$("view-"+requestedView)?requestedView:"overview");if(state.isHod){const addEntry=$("iaAddTimetableEntry"),venuePanel=$("iaVenueManagementPanel"),publishButton=$("iaTimetableImportPublish");if(addEntry)addEntry.hidden=true;if(venuePanel)venuePanel.hidden=true;if(publishButton)publishButton.hidden=true;document.querySelectorAll("#iaNav [data-view]").forEach(el=>{el.hidden=el.dataset.view!=="timetable";});document.querySelectorAll("#iaNav .ia-nav-group").forEach(group=>{const has=[...group.querySelectorAll("[data-view]")].some(el=>!el.hidden);group.hidden=!has;group.classList.toggle("open",has);});document.querySelectorAll(".ia-view").forEach(el=>{el.hidden=el.id!=="view-timetable";});}activate(initialView);requestAnimationFrame(()=>{const jobs=[];if(!state.isHod){loadInstitutionResourceOptions().catch(error=>console.warn("[Institution Admin] Resource filters could not be initialized:",error));jobs.push(withTimeout(loadDashboard(),"Dashboard data loading",15000).catch(error=>{console.warn("[Institution Admin] Workspace opened; dashboard data is delayed:",error);message("Your workspace is open, but some dashboard data is taking longer than expected. Use Refresh to try again.",true);}));}if(initialView!=="overview")jobs.push(loadView(initialView));Promise.allSettled(jobs);});
 }catch(e){console.error("[Institution Admin]",e);fail(e.message);if(/session|sign in|administrator profile/i.test(e.message))setTimeout(()=>location.replace("/platform/login?expired=1&redirect=%2Fplatform%2Finstitution-admin"),2800);}}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
