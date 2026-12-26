// Deployment trigger: login page and login-script updates must publish with this gate.
/* Mandatory school-code gate for Campus Nexus shared login. */
(function () {
  "use strict";
  // Prevent duplicate gate instances and duplicate institution-code RPCs
  // when the login shell or native app injects this script more than once.
  if (window.__campusNexusInstitutionLoginGateLoaded) return;
  window.__campusNexusInstitutionLoginGateLoaded = true;
  const SUPABASE_URL = "https://irahplkvocaakjxuisto.supabase.co";
  const KEY = "sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX";
  const $ = id => document.getElementById(id);
  let selected = null, busy = false, autoContinueAfterVerify = false, autoContinueProduct = "academic";

  function mount() {
    if ($("cnSchoolGate")) return;
    const css = document.createElement("style");
    css.id = "cnSchoolGateStyles";
    css.textContent = `
      #cnSchoolGate{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;overflow:auto;padding:28px 22px;background:radial-gradient(ellipse at 14% 16%,rgba(39,190,220,.25),transparent 36%),radial-gradient(ellipse at 86% 84%,rgba(22,125,166,.24),transparent 38%),linear-gradient(135deg,#061a32 0%,#0a3153 55%,#07566a 100%);font-family:Inter,system-ui,sans-serif}
      #cnSchoolGate:before{content:"";position:absolute;inset:0;background:linear-gradient(135deg,rgba(13,28,91,.16),rgba(99,45,198,.18));backdrop-filter:blur(2px);pointer-events:none}
      #cnSchoolGate:after{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;background-image:url("/images/campus-nexus-original-logo.webp?v=1");background-repeat:no-repeat;background-position:center;background-size:min(76vw,680px) auto;opacity:.105;filter:drop-shadow(0 12px 35px rgba(0,0,0,.16))}
      #cnSchoolGate *{box-sizing:border-box}
      #cnSchoolGate .shell{position:relative;z-index:1;width:min(100%,1000px);display:flex;flex-direction:column;align-items:center}
      #cnSchoolGate .brand{display:flex;align-items:center;justify-content:center;gap:15px;margin:0 0 28px;color:#fff;text-shadow:0 2px 18px rgba(0,0,0,.2)}
      #cnSchoolGate .brand img{width:76px;height:76px;object-fit:contain;filter:drop-shadow(0 5px 12px #182b6a33)}
      #cnSchoolGate .brand-name{font-size:clamp(25px,4vw,40px);font-weight:850;letter-spacing:-1.5px;line-height:1}
      #cnSchoolGate .brand-name span{color:#66d9e7}
      #cnSchoolGate .brand small{display:block;margin-top:7px;font-size:10px;letter-spacing:3px;font-weight:750;text-transform:uppercase;color:#c6e4ef}
      #cnSchoolGate .layout{width:100%;display:grid;grid-template-columns:minmax(0,1fr) 230px;gap:20px;align-items:center}
      #cnSchoolGate .card{width:100%;padding:clamp(26px,5vw,54px);border:1px solid rgba(255,255,255,.8);border-radius:34px;background:linear-gradient(135deg,rgba(255,255,255,.78),rgba(255,255,255,.57));box-shadow:0 24px 80px rgba(16,35,100,.25),inset 0 1px 0 #fff;backdrop-filter:blur(24px);text-align:center}
      #cnSchoolGate h1{margin:0 0 9px;color:#0b1c43;font-size:clamp(27px,4.2vw,43px);font-weight:850;letter-spacing:-1.4px}
      #cnSchoolGate h1 span{color:#5620bd}
      #cnSchoolGate .intro{margin:0 0 34px;color:#385078;font-size:clamp(14px,2vw,19px)}
      #cnSchoolGate label{display:block;position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
      #cnSchoolGate .entry{display:flex;align-items:center;gap:15px;width:100%;height:66px;padding:0 22px;border:2px solid #6c38ed;border-radius:22px;background:rgba(255,255,255,.65);box-shadow:0 0 0 4px rgba(117,75,246,.08),0 8px 28px rgba(83,53,196,.13)}
      #cnSchoolGate .entry .building{font-size:25px;color:#142e7a}
      #cnSchoolGate .entry input{width:100%;height:100%;min-width:0;border:0;outline:0;background:transparent;color:#12234b;font:650 18px Inter,system-ui,sans-serif;letter-spacing:.12em}
      #cnSchoolGate .entry input::placeholder{color:#64769b;letter-spacing:0;font-weight:500}
      #cnSchoolGate button{width:100%;min-height:62px;margin-top:24px;border:0;border-radius:20px;background:linear-gradient(100deg,#078cf3 0%,#3336e8 50%,#a000e8 100%);color:#fff;font:800 19px Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 10px 26px rgba(80,47,220,.28);transition:transform .2s,filter .2s}
      #cnSchoolGate button:hover{transform:translateY(-2px);filter:brightness(1.06)}
      #cnSchoolGate button:disabled{opacity:.72;cursor:wait;transform:none}
      #cnSchoolGate .status{min-height:20px;margin:13px 0 0;color:#465b80;font-size:12px;line-height:1.5}
      #cnSchoolGate .status.error{color:#b42318}
      #cnSchoolGate .school{display:none;align-items:center;gap:12px;margin-top:18px;padding:13px;border:1px solid #dce7ef;border-radius:13px;text-align:left;background:rgba(255,255,255,.7)}
      #cnSchoolGate .school.show{display:flex}
      #cnSchoolGate .school img,#cnSchoolGate .school .monogram{width:48px;height:48px;flex:0 0 48px;border-radius:10px;object-fit:contain;background:#fff;padding:4px}
      #cnSchoolGate .school strong{display:block;color:#102a43;font-size:13px;line-height:1.35}
      #cnSchoolGate .school small{display:block;margin-top:4px;color:#64748b;font-size:10px}
      #cnSchoolGate .portal-options{display:none;margin-top:24px;text-align:left}
      #cnSchoolGate .portal-options.show{display:block}
      #cnSchoolGate .portal-heading{margin:0;color:#102a43;font-size:18px;font-weight:850;letter-spacing:-.4px}
      #cnSchoolGate .portal-subheading{margin:5px 0 14px;color:#64748b;font-size:12px}
      #cnSchoolGate .portal-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
      #cnSchoolGate .portal-choice{min-width:0;padding:17px;border:1px solid #dce6ef;border-radius:17px;background:#fff;box-shadow:0 8px 22px rgba(15,35,65,.06)}
      #cnSchoolGate .portal-choice-icon{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:#eaf4fb;color:#0b4965;font-size:23px;font-weight:800}
      #cnSchoolGate .portal-choice h3{margin:12px 0 6px;color:#102a43;font-size:15px;font-weight:850}
      #cnSchoolGate .portal-choice p{min-height:52px;margin:0;color:#64748b;font-size:11px;line-height:1.6}
      #cnSchoolGate .portal-action{min-height:44px;margin-top:14px;padding:9px 12px;border-radius:11px;background:linear-gradient(135deg,var(--cn-gate-primary,#0b4965),var(--cn-gate-secondary,#0f766e));font-size:11px;font-weight:800;box-shadow:none}
      #cnSchoolGate .portal-action:disabled{opacity:.65}
      #cnSchoolGate .loader.verified .spinner{display:none}
      #cnSchoolGate .loader.verified .loader-mark{color:#12805c}
      @media(max-width:900px){#cnSchoolGate .portal-grid{grid-template-columns:1fr}#cnSchoolGate .portal-choice p{min-height:0}}
      #cnSchoolGate .roles{display:grid;grid-template-columns:repeat(4,1fr);margin-top:34px;padding-top:26px;border-top:1px solid rgba(70,88,145,.18)}
      #cnSchoolGate .role{padding:0 8px;color:#182e79;font-size:12px;font-weight:700}
      #cnSchoolGate .role+.role{border-left:1px solid rgba(70,88,145,.2)}
      #cnSchoolGate .role b{display:block;margin-bottom:8px;font-size:24px;font-weight:500}
      #cnSchoolGate .loader{padding:25px 18px;border:1px solid rgba(255,255,255,.9);border-radius:25px;background:linear-gradient(145deg,rgba(255,255,255,.82),rgba(255,255,255,.58));box-shadow:0 15px 45px rgba(20,25,95,.2),0 0 24px rgba(173,85,255,.22);backdrop-filter:blur(20px);text-align:center;color:#14234b}
      #cnSchoolGate .loader-mark{font-size:35px;margin-bottom:12px}
      #cnSchoolGate .loader strong{display:block;font-size:14px}
      #cnSchoolGate .spinner{width:48px;height:48px;margin:17px auto 10px;border:6px solid rgba(116,79,226,.2);border-top-color:#165bea;border-right-color:#a02be7;border-radius:50%;animation:cnGateSpin .85s linear infinite}
      #cnSchoolGate .loader small{color:#596a8e}
      #cnSchoolGate .loader .loader-copy{font-size:12px;color:#596a8e;margin-top:5px}
      #cnSchoolGate .loader.busy{animation:cnGatePulse 1.8s ease-in-out infinite}
      #cnSchoolGate .powered{margin:27px 0 0;color:#10254c;font-size:14px;text-shadow:0 1px 12px #fff}
      #cnSchoolGate .powered strong{font-weight:850}
      @keyframes cnGateSpin{to{transform:rotate(360deg)}}
      @keyframes cnGatePulse{50%{box-shadow:0 15px 50px rgba(20,25,95,.25),0 0 34px rgba(173,85,255,.42)}}
      @media(max-width:700px){
        #cnSchoolGate{padding:max(28px,calc(env(safe-area-inset-top) + 28px)) 14px max(22px,env(safe-area-inset-bottom));align-content:center;background:linear-gradient(160deg,var(--cn-gate-primary,#0b4965),var(--cn-gate-secondary,#0f766e))!important}
        #cnSchoolGate:before{background:linear-gradient(145deg,rgba(0,0,0,.08),rgba(0,0,0,.22))}
        #cnSchoolGate:after{background-size:88vw auto;opacity:.07}
        #cnSchoolGate .shell{width:100%;max-width:480px;gap:0}
        #cnSchoolGate .brand{margin-bottom:24px}
        #cnSchoolGate .brand img{width:58px;height:58px}
        #cnSchoolGate .brand-name{font-size:27px;letter-spacing:-.8px}
        #cnSchoolGate .card{padding:30px 22px 27px;border-radius:26px;border-color:rgba(255,255,255,.92);box-shadow:0 22px 55px rgba(2,27,48,.24),0 2px 8px rgba(255,255,255,.12) inset}
        #cnSchoolGate h1{max-width:440px;margin:0 auto 10px;font-size:clamp(25px,6.6vw,32px);line-height:1.12;letter-spacing:-.9px}
        #cnSchoolGate .intro{margin:0 auto 22px;max-width:320px;font-size:13px;line-height:1.55}
        #cnSchoolGate label{position:static;display:block;width:auto;height:auto;overflow:visible;clip:auto;margin:0 0 8px;text-align:left;color:#334b61;font-size:12px;font-weight:750}
        #cnSchoolGate .entry{height:60px;padding:0 17px;border-radius:14px}
        #cnSchoolGate .entry .building{font-size:22px}
        #cnSchoolGate .entry input{font-size:18px;letter-spacing:.18em}
        #cnSchoolGate button{min-height:56px;margin-top:15px;border-radius:14px;font-size:15px}
        #cnSchoolGate .powered{margin-top:19px;font-size:11px;letter-spacing:.01em}
        #cnSchoolGate .brand{width:100%;justify-content:flex-start;margin:0 0 20px;color:#fff;text-shadow:none}
        #cnSchoolGate .brand img{width:52px;height:52px;filter:drop-shadow(0 5px 12px #0003)}
        #cnSchoolGate .brand-name{font-size:25px;color:#fff}
        #cnSchoolGate .brand-name span{color:#fff}
        #cnSchoolGate .brand small{color:#ffffffc9;font-size:8px;letter-spacing:2px}
        #cnSchoolGate .layout{grid-template-columns:1fr;gap:0}
        #cnSchoolGate .loader{display:none}
        #cnSchoolGate .card{border-radius:28px;padding:28px 21px;background:#fff;box-shadow:0 18px 50px rgba(0,0,0,.2);backdrop-filter:none}
        #cnSchoolGate h1{font-size:27px;color:#102a43;letter-spacing:-.7px}
        #cnSchoolGate h1 span{color:var(--cn-gate-primary,#0b4965)}
        #cnSchoolGate .intro{margin-bottom:25px;font-size:13px;color:#64748b}
        #cnSchoolGate .entry{height:58px;border:1px solid #dbe4ec;border-radius:15px;background:#f8fafc;box-shadow:none}
        #cnSchoolGate .entry:focus-within{border-color:var(--cn-gate-primary,#0b4965);box-shadow:0 0 0 3px color-mix(in srgb,var(--cn-gate-primary,#0b4965) 14%,transparent)}
        #cnSchoolGate .entry input{font-size:17px}
        #cnSchoolGate button{min-height:54px;margin-top:16px;border-radius:15px;background:linear-gradient(135deg,var(--cn-gate-secondary,#0f766e),var(--cn-gate-primary,#0b4965));font-size:15px;box-shadow:0 9px 22px color-mix(in srgb,var(--cn-gate-primary,#0b4965) 25%,transparent)}
        #cnSchoolGate .school{border-radius:15px;background:#f8fafc}
        #cnSchoolGate .roles{margin-top:24px;padding-top:18px}
        #cnSchoolGate .role{font-size:9px;color:#52657a;padding:0 3px}
        #cnSchoolGate .role b{font-size:19px;color:var(--cn-gate-primary,#0b4965)}
        #cnSchoolGate .powered{margin-top:17px;color:#ffffffd9;font-size:11px;text-shadow:none}
      }
      @media(prefers-reduced-motion:reduce){#cnSchoolGate .spinner{animation:none}#cnSchoolGate .loader.busy{animation:none}}
    `;
    document.head.append(css);
    const gate = document.createElement("section");
    gate.id = "cnSchoolGate";
    gate.setAttribute("role","dialog");gate.setAttribute("aria-modal","true");gate.setAttribute("aria-labelledby","cnGateTitle");
    gate.innerHTML = '<div class="shell"><div class="brand"><img src="/images/campus-nexus-original-logo.webp?v=1" alt="Campus Nexus"><div><div class="brand-name">Campus <span>Nexus</span></div><small>Academic Management Platform</small></div></div><div class="layout"><div class="card"><h1 id="cnGateTitle">Your campus. <span>One secure login.</span></h1><p class="intro">Enter your 3-digit institution code to continue.</p><form id="cnGateForm" novalidate><label for="cnGateCode">3-digit institution code</label><div class="entry"><span class="building" aria-hidden="true">⌂</span><input id="cnGateCode" name="school_code" type="text" inputmode="numeric" autocomplete="off" maxlength="3" pattern="[0-9]{3}" placeholder="Enter 3-digit school code" aria-describedby="cnGateStatus" required></div><button id="cnGateVerify" type="submit">Continue <span aria-hidden="true">→</span></button></form><div class="school" id="cnGateSchool"><div id="cnGateLogo"></div><div><strong id="cnGateName"></strong><small id="cnGateCodeLabel"></small></div></div><p class="status" id="cnGateStatus" role="status" aria-live="polite"></p><div class="portal-options" id="cnGatePortalPicker"><h2 class="portal-heading">Where would you like to go?</h2><p class="portal-subheading">Choose the service you want to access.</p><div class="portal-grid"><article class="portal-choice"><div class="portal-choice-icon">▤</div><h3>Learning Management System</h3><p>Access your courses, learning materials, assignments, lecturer tools and academic services.</p><button type="button" class="portal-action" data-portal="academic">Open LMS <span aria-hidden="true">→</span></button></article><article class="portal-choice"><div class="portal-choice-icon">✓</div><h3>Examinations</h3><p>Access secure online examinations, assessments and examination services.</p><button type="button" class="portal-action" data-portal="exams">Open Examinations <span aria-hidden="true">→</span></button></article><article class="portal-choice"><div class="portal-choice-icon">✎</div><h3>Admissions</h3><p>Apply to join this institution and submit your admission documents.</p><button type="button" class="portal-action" data-portal="admissions">Apply for Admission <span aria-hidden="true">→</span></button></article></div></div></div><aside class="loader" id="cnGateLoader"><div class="loader-mark" id="cnGateLoaderMark">🎓</div><strong id="cnGateLoaderTitle">Your campus, one secure portal</strong><div class="spinner"></div><small id="cnGateLoaderText">Ready when you are</small><div class="loader-copy">Protected institutional access</div></aside></div><div class="powered">Powered by <strong>Campus Nexus</strong></div></div>';
    document.body.append(gate);
    document.body.style.overflow="hidden";
    $("cnGateCode").addEventListener("input",()=>{
      $("cnGateCode").value=$("cnGateCode").value.replace(/\D/g,"").slice(0,3);
      selected=null;
      delete document.documentElement.dataset.institutionLogin;
      delete document.documentElement.dataset.institutionId;
      delete document.documentElement.dataset.institutionName;
      setFavicon();
      $("cnGateSchool").classList.remove("show");
      $("cnGatePortalPicker").classList.remove("show");
      $("cnGateLoader").classList.remove("verified","busy");
      $("cnGateLoaderMark").textContent="🎓";
      $("cnGateLoaderTitle").textContent="Your campus, one secure portal";
      $("cnGateLoaderText").textContent="Ready when you are";
      $("cnGateVerify").disabled=false;
      $("cnGateVerify").textContent="Continue →";
      say("");
    });
    $("cnGateForm").addEventListener("submit",verify);
    gate.querySelectorAll("[data-portal]").forEach(button=>button.addEventListener("click",()=>continueLogin(button.dataset.portal)));
  }
  function say(message,error){const el=$("cnGateStatus");el.textContent=message||"";el.classList.toggle("error",!!error);}
  function setFavicon(logoUrl){
    const fallback="/images/logo-icon.png?v=12";
    const supplied=String(logoUrl||"").trim();
    const iconUrl=/^https:\/\//i.test(supplied)?supplied:fallback;
    const definitions=[
      {rel:"icon",type:iconUrl===fallback?"image/png":""},
      {rel:"shortcut icon",type:iconUrl===fallback?"image/png":""},
      {rel:"apple-touch-icon",type:""}
    ];
    definitions.forEach(definition=>{
      let link=document.querySelector('link[rel="'+definition.rel+'"]');
      if(!link){link=document.createElement("link");link.rel=definition.rel;document.head.appendChild(link);}
      link.href=iconUrl;
      if(definition.type)link.type=definition.type;else link.removeAttribute("type");
    });
  }
  async function verify(event){
    event?.preventDefault();if(busy)return;
    const code=$("cnGateCode").value.trim();
    if(!/^\d{3}$/.test(code)){say("Enter the 3-digit school code provided by your institution.",true);$("cnGateCode").focus();return;}
    busy=true;const button=$("cnGateVerify");button.disabled=true;button.textContent="Verifying…";$("cnGateLoader").classList.add("busy");$("cnGateLoaderTitle").textContent="Verifying institution…";$("cnGateLoaderText").textContent="Please wait while we securely check your school code.";say("");
    try{
      if(!window.supabase?.createClient)throw new Error("Secure school lookup is unavailable. Refresh and try again.");
      const client=window.cnSchoolGateClient||(window.cnSchoolGateClient=window.supabase.createClient(SUPABASE_URL,KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"cn-school-code-gate"}}));
      // Resolve institution through the deployed Edge Function. The previous
      // database RPC path was intermittently failing for institution login.
      // Keep a bounded timeout and require a positive server response.
      let verificationTimer;
      let verificationResult;
      try {
        verificationResult = await Promise.race([
          client.functions.invoke("resolve-institution",{body:{school_code:code}}),
          new Promise((_,reject)=>{verificationTimer=setTimeout(()=>reject(new Error("Institution verification is taking too long. Check your connection and try again.")),15000);})
        ]);
      } finally {
        if(verificationTimer)clearTimeout(verificationTimer);
      }
      const {data,error}=verificationResult;
      if(error)throw new Error("Institution verification is temporarily unavailable. Please try again.");
      const found=data?.institution||null;
      if(!data?.success||!found?.institution_id||!found?.school_code)throw new Error(data?.error||"That school code was not recognised or the institution is inactive. Check the code with your school.");
      selected=found;const name=String(found.institution_name||"Your Institution");
      document.documentElement.dataset.institutionLogin="true";
      document.documentElement.dataset.institutionId=String(found.institution_id);
      document.documentElement.dataset.institutionName=name;
      setFavicon(found.logo_url);
      $("cnGateName").textContent=name;$("cnGateCodeLabel").textContent="School code: "+found.school_code;
      const logo=$("cnGateLogo");
      if(!logo) throw new Error("The institution confirmation panel could not be loaded. Refresh the page and try again.");
      logo.replaceChildren();
      if(found.logo_url&&/^https:\/\//i.test(found.logo_url)){
        const img=document.createElement("img");img.src=found.logo_url;img.alt=name+" logo";logo.append(img);
      } else {
        const initials=name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"IN";
        const mark=document.createElement("span");mark.className="monogram";mark.textContent=initials;
        mark.style.cssText="display:grid;place-items:center;background:#0b4965;color:#fff;font-weight:800";
        logo.append(mark);
      }
      const colorsSource=found.brand_colors&&typeof found.brand_colors==="object"?found.brand_colors:[];
      const namedColors=Array.isArray(colorsSource)?{}:colorsSource;
      const colorValues=Array.isArray(colorsSource)?colorsSource:[namedColors.primary,namedColors.secondary,namedColors.accent1||namedColors.accent||namedColors.gold,namedColors.accent2,namedColors.accent3,namedColors.accent4];
      const defaults=["#0b4965","#0f766e","#d4a017","#2563eb","#7c3aed","#db2777"];
      const validColor=(value,fallback)=>typeof value==="string"&&/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value)?value:fallback;
      const colors=defaults.map((fallback,index)=>validColor(index===0?(found.primary_color||colorValues[index]):index===1?(found.secondary_color||colorValues[index]):colorValues[index],fallback));
      const [primary,secondary]=colors;
      colors.forEach((color,index)=>document.documentElement.style.setProperty("--cn-institution-color-"+(index+1),color));
      document.documentElement.style.setProperty("--cn-gate-primary",primary);
      document.documentElement.style.setProperty("--cn-gate-secondary",secondary);
      document.documentElement.style.setProperty("--nchsm-navy",primary);
      document.documentElement.style.setProperty("--institution-primary",primary);
      document.documentElement.style.setProperty("--institution-secondary",secondary);
      $("cnSchoolGate").style.background="linear-gradient(135deg,"+primary+"ed,"+secondary+"e8)";
      $("cnSchoolGate").style.setProperty("--cn-gate-primary",primary);
      $("cnSchoolGate").style.setProperty("--cn-gate-secondary",secondary);
      $("cnGateSchool").classList.add("show");$("cnGatePortalPicker").classList.add("show");button.textContent="Verified";$("cnGateLoader").classList.remove("busy");$("cnGateLoader").classList.add("verified");$("cnGateLoaderMark").textContent="✓";$("cnGateLoaderTitle").textContent="Institution verified";$("cnGateLoaderText").textContent="Choose your portal to continue.";say("");
    }catch(error){selected=null;delete document.documentElement.dataset.institutionLogin;delete document.documentElement.dataset.institutionId;delete document.documentElement.dataset.institutionName;setFavicon();$("cnGateSchool").classList.remove("show");$("cnGatePortalPicker").classList.remove("show");button.textContent="Continue →";$("cnGateLoader").classList.remove("busy","verified");$("cnGateLoaderMark").textContent="🎓";$("cnGateLoaderTitle").textContent="Ready when you are";$("cnGateLoaderText").textContent="Check the code and try again.";say(error?.message||"School code verification failed.",true);}
    finally{busy=false;button.disabled=false;if(autoContinueAfterVerify&&selected){autoContinueAfterVerify=false;continueLogin(autoContinueProduct);}}
  }
  async function continueLogin(product){
    if(!selected){say("Enter a valid school code first.",true);return;}
    if(!["academic","exams","admissions"].includes(product)){say("Choose LMS, Examinations or Admissions.",true);return;}
    const code=String(selected.school_code||$("cnGateCode").value).trim();
    const buttons=[...$("cnGatePortalPicker").querySelectorAll("[data-portal]")];
    buttons.forEach(button=>{button.disabled=true;if(button.dataset.portal===product)button.textContent="Checking access…";});
    try{
      if(product!=="admissions"){
      const client=window.cnSchoolGateClient;
      const productKey=product==="exams"?"exams":"lms";
      const {data:portalAccess,error:portalAccessError}=await client.rpc("check_institution_portal_login",{p_school_code:code,p_product:productKey});
      if(portalAccessError)throw new Error("Portal availability could not be verified. Please try again.");
      if(!portalAccess?.enabled)throw new Error(portalAccess?.message||(product==="exams"?"Examination login is not enabled for this institution.":"LMS access is not enabled for this institution."));
      }
    }catch(error){
      say(error?.message||"Portal access could not be verified.",true);
      buttons.forEach(button=>{button.disabled=false;button.innerHTML=button.dataset.portal==="academic"?"Open LMS <span aria-hidden=\"true\">→</span>":button.dataset.portal==="exams"?"Open Examinations <span aria-hidden=\"true\">→</span>":"Apply for Admission <span aria-hidden=\"true\">→</span>";});
      return;
    }
    try{
      sessionStorage.setItem("campus_nexus_school_code",code);
      // Reuse the institution record already verified by the school-code gate.
      // This prevents login and branding from issuing duplicate institution lookups.
      sessionStorage.setItem("campus_nexus_institution_context",JSON.stringify({
        ...selected,
        institution_id:selected.institution_id,
        institution_name:selected.institution_name,
        school_code:code
      }));
    }catch(_){}
    try{sessionStorage.removeItem("campus_nexus_login_portal");}catch(_){}
    if(product==="admissions"){
      const admissionsUrl=new URL("/admissions",window.location.origin);
      admissionsUrl.searchParams.set("school_code",code);
      window.location.assign(admissionsUrl.toString());
      return;
    }
    if(product==="exams"){
      const examUrl=new URL("/examlogin",window.location.origin);
      examUrl.searchParams.set("school_code",code);
      const incoming=new URLSearchParams(window.location.search);
      ["exam_id","activation_key","source"].forEach(key=>{
        const value=incoming.get(key);
        if(value)examUrl.searchParams.set(key,value);
      });
      const redirect=incoming.get("redirect");
      if(redirect&&redirect.startsWith("/")&&!redirect.startsWith("//"))examUrl.searchParams.set("redirect",redirect);
      window.location.replace(examUrl.toString());
      return;
    }
    // The Academic Portal is one shared login. The user's role is resolved
    // after authentication, then the existing login controller routes the user.
    const gate=$("cnSchoolGate");
    if(gate)gate.remove();
    const gateStyles=$("cnSchoolGateStyles");
    if(gateStyles)gateStyles.remove();
    document.body.style.overflow="";
    const loginForm=$("loginForm");
    const loginCard=loginForm?.closest(".login-card");
    const mainContent=loginForm?.closest(".main-content");
    [loginForm,loginCard,mainContent].filter(Boolean).forEach(el=>{
      el.hidden=false;
      el.removeAttribute("aria-hidden");
      el.style.removeProperty("display");
      el.style.removeProperty("visibility");
      el.style.removeProperty("opacity");
    });
    const field=$("email");
    if(field)setTimeout(()=>field.focus(),120);
    const branding=document.createElement("script");
    branding.src="/platform/js/institution-login-branding.js?v=20261226-light-header-v4";
    branding.async=true;
    document.head.appendChild(branding);
    dispatchEvent(new CustomEvent("campusnexus:school-selected",{detail:{institutionId:selected.institution_id,schoolCode:code}}));
  }
  function init(){
    mount();
    document.addEventListener("submit",event=>{if(event.target?.id==="loginForm"&&!selected){event.preventDefault();event.stopImmediatePropagation();say("Enter your school code to continue.",true);}},true);
    const params=new URLSearchParams(location.search);
    const urlCode=(params.get("school_code")||params.get("institution_code")||"").trim();
    let savedCode="";
    try{savedCode=sessionStorage.getItem("campus_nexus_school_code")||"";}catch(_){}
    const code=/^\d{3}$/.test(urlCode)?urlCode:(/^\d{3}$/.test(savedCode)?savedCode:"");
    if(code)$("cnGateCode").value=code;
    // The native app has already shown institution confirmation and portal choice.
    // Silently validate LMS entitlement, then reveal sign-in without a second code screen.
    const nativeAppLaunch=params.get("source")==="android-app";
    if(nativeAppLaunch&&/^\d{3}$/.test(urlCode)){
      // Native app LMS launch defaults to the student login path; role is checked after authentication.
      autoContinueProduct="academic";
      autoContinueAfterVerify=true;
      const gate=$("cnSchoolGate");if(gate)gate.style.visibility="hidden";
      verify();
    } else if(/^\d{3}$/.test(urlCode)){verify();}
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();