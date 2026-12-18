/* Campus Nexus shared dashboard utility — theme, fullscreen and profile */
(function(){
 "use strict";
 if(window.__CN_DASHBOARD_UTILITY__)return;window.__CN_DASHBOARD_UTILITY__=true;
 const root=document.documentElement,KEY="campusnexus-dashboard-theme";
 const $=(s)=>document.querySelector(s);
 const clean=(v)=>String(v||"").replace(/\s+/g," ").trim();
 function firstText(selectors){for(const s of selectors){const el=$(s);if(el){const t=clean(el.textContent);if(t&&t.length<100)return t;}}return"";}
 function firstImage(selectors){for(const s of selectors){const el=$(s);if(el){const src=el.currentSrc||el.src;if(src&&el.complete!==false)return src;}}return"";}
 function pageRole(){
  const p=location.pathname.toLowerCase();
  if(p.includes("superadmin"))return"Platform Administrator";
  if(p.includes("institution-admin"))return"Institution Administrator";
  if(p.includes("lecturer"))return"Lecturer";
  if(p.includes("student"))return"Student";
  if(p.includes("/finance"))return"Finance Officer";
  return"Campus Nexus User";
 }
 function userName(){
  const candidates=[
   firstText(["#userName","#user-name","#profileName","#profile-name",".user-name",".profile-name",".nchsm-header-user-name",".lecturer-user-name","#profileNameDisplay","#iaMyProfileName"]),
   firstText(["#welcomeName","#welcome-name",".welcome-user strong",".user-info strong"]),
   (window.CURRENT_USER&& (window.CURRENT_USER.full_name||window.CURRENT_USER.name)),
   (window.CampusNexusFinance?.user?.user_metadata?.full_name||window.CampusNexusFinance?.user?.user_metadata?.name),
   (window.CampusNexusFinance?.user?.email||"").split("@")[0],
   (window.currentUser&&(window.currentUser.full_name||window.currentUser.name)),
   (window.currentUserProfile&&window.currentUserProfile.full_name),
   (window.currentUserProfile&&(window.currentUserProfile.full_name||window.currentUserProfile.name))
  ];
  const value=candidates.map(clean).find(x=>x&&x.length<80&&!/^(welcome back|dashboard|finance dashboard|loading\.\.\.)$/i.test(x));
  return value||"Welcome back";
 }
 function userEmail(){const v=window.CURRENT_USER?.email||window.currentUser?.email||window.currentUserProfile?.email||$("#iaMyProfileEmail")?.textContent;return clean(v);}
 function initials(name){return clean(name).split(" ").filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"CN";}
 const theme=()=>{try{return localStorage.getItem(KEY)||"light"}catch(e){return"light"}};
 function applyTheme(v){
  const mode=v==="dark"?"dark":"light";root.setAttribute("data-cn-dashboard-theme",mode);root.style.colorScheme=mode;
  try{localStorage.setItem(KEY,mode)}catch(e){}
  const b=$("#cnDuTheme");if(b){b.innerHTML=mode==="dark"?"<i class='fas fa-sun' aria-hidden='true'></i>":"<i class='fas fa-moon' aria-hidden='true'></i>";b.title=mode==="dark"?"Switch to light mode":"Switch to dark mode";b.setAttribute("aria-label",b.title);}
  paintCharts(mode);
 }
 function paintCharts(mode){
  const chart=window.Chart;if(!chart||!chart.instances)return;
  const fg=mode==="dark"?"#dbe6f4":"#475569",grid=mode==="dark"?"rgba(148,163,184,.18)":"rgba(148,163,184,.15)";
  Object.values(chart.instances).forEach(c=>{try{c.options.color=fg;if(c.options.plugins&&c.options.plugins.legend&&c.options.plugins.legend.labels)c.options.plugins.legend.labels.color=fg;if(c.options.scales)Object.values(c.options.scales).forEach(s=>{if(s.ticks)s.ticks.color=fg;if(s.grid)s.grid.color=grid;if(s.title)s.title.color=fg;});c.update("none");}catch(e){}});
 }
 function fullscreen(){return !!document.fullscreenElement;}
 function render(){
  /* Institution Admin already owns a designed topbar: reuse its theme and account controls. */
  const iaActions=$(".ia-topbar .ia-top-actions"),iaRoot=$("#iaApp"),iaTheme=$("#iaThemeToggle");
  if(iaActions){
   if(!$("#cnDuFullscreen")){
    const fsButton=document.createElement("button");fsButton.type="button";fsButton.id="cnDuFullscreen";fsButton.className="ia-icon-btn";fsButton.title="Enter fullscreen";fsButton.setAttribute("aria-label","Enter fullscreen");
    fsButton.innerHTML="<i class='fa-solid fa-expand' aria-hidden='true'></i>";
    const account=iaActions.querySelector("#iaAccountMenu");
    iaActions.insertBefore(fsButton,account||null);
    function paintIAFullscreen(){const active=!!document.fullscreenElement;fsButton.innerHTML=active?"<i class='fa-solid fa-compress' aria-hidden='true'></i>":"<i class='fa-solid fa-expand' aria-hidden='true'></i>";fsButton.title=active?"Exit fullscreen":"Enter fullscreen";fsButton.setAttribute("aria-label",fsButton.title);}
    fsButton.addEventListener("click",async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch(e){fsButton.title="Fullscreen is not available in this browser";}});
    document.addEventListener("fullscreenchange",paintIAFullscreen);paintIAFullscreen();
   }
   const syncIATheme=()=>{const mode=iaRoot?.getAttribute("data-theme")==="light"?"light":"dark";root.setAttribute("data-cn-dashboard-theme",mode);root.style.colorScheme=mode;try{localStorage.setItem(KEY,mode)}catch(e){}paintCharts(mode);};
   syncIATheme();
   if(iaRoot&&window.MutationObserver){const observer=new MutationObserver(syncIATheme);observer.observe(iaRoot,{attributes:true,attributeFilter:["data-theme"]});}
   /* The existing account menu and theme button remain the sole controls on this dashboard. */
   return;
  }
  if($("#cnDashboardUtility"))return;
  const name=userName(),role=pageRole(),photo=firstImage(["#userAvatar img","#profileAvatar img","#sidebar-avatar",".user-avatar img",".profile-avatar img",".nchsm-header-avatar img",".lecturer-avatar img"]);
  const bar=document.createElement("div");bar.id="cnDashboardUtility";bar.setAttribute("aria-label","Dashboard utilities");
  bar.innerHTML='<button type="button" id="cnDuTheme" aria-label="Switch theme" title="Switch theme"><i class="fas fa-moon" aria-hidden="true"></i></button><button type="button" id="cnDuFullscreen" aria-label="Enter fullscreen" title="Fullscreen"><i class="fas fa-expand" aria-hidden="true"></i></button><button type="button" class="cn-du-profile" id="cnDuProfile" aria-expanded="false" aria-label="Open user profile"><span class="cn-du-avatar" id="cnDuAvatar">'+(photo?'<img alt="" src="'+photo.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'">':initials(name))+'</span><span class="cn-du-welcome"><strong id="cnDuName"></strong><small id="cnDuRole"></small></span></button><div class="cn-du-menu" id="cnDuMenu" aria-hidden="true"><strong id="cnDuMenuName"></strong><small id="cnDuMenuRole"></small><small id="cnDuMenuEmail"></small><button type="button" id="cnDuClose"><i class="fas fa-user-circle" aria-hidden="true"></i> Close</button></div>';
  document.body.appendChild(bar);$("#cnDuName").textContent=name;$("#cnDuRole").textContent=role;$("#cnDuMenuName").textContent=name;$("#cnDuMenuRole").textContent=role;$("#cnDuMenuEmail").textContent=userEmail();
  applyTheme(theme());
  $("#cnDuTheme").addEventListener("click",()=>applyTheme(root.getAttribute("data-cn-dashboard-theme")==="dark"?"light":"dark"));
  const fs=$("#cnDuFullscreen");function paintFs(){fs.innerHTML=fullscreen()?"<i class='fas fa-compress' aria-hidden='true'></i>":"<i class='fas fa-expand' aria-hidden='true'></i>";fs.title=fullscreen()?"Exit fullscreen":"Enter fullscreen";fs.setAttribute("aria-label",fs.title);}
  fs.addEventListener("click",async()=>{try{if(fullscreen())await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch(e){fs.title="Fullscreen is not available in this browser";}});document.addEventListener("fullscreenchange",paintFs);paintFs();
  const profile=$("#cnDuProfile"),menu=$("#cnDuMenu");function toggle(){const open=menu.getAttribute("aria-hidden")==="true";menu.setAttribute("aria-hidden",String(!open));profile.setAttribute("aria-expanded",String(open));}
  profile.addEventListener("click",toggle);$("#cnDuClose").addEventListener("click",()=>{menu.setAttribute("aria-hidden","true");profile.setAttribute("aria-expanded","false");});
  document.addEventListener("click",e=>{if(!bar.contains(e.target)){menu.setAttribute("aria-hidden","true");profile.setAttribute("aria-expanded","false");}});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"){menu.setAttribute("aria-hidden","true");profile.setAttribute("aria-expanded","false");}});
 }
 window.addEventListener("campusnexus:finance-ready",()=>{const n=userName();if($("#cnDuName"))$("#cnDuName").textContent=n;if($("#cnDuMenuName"))$("#cnDuMenuName").textContent=n;const email=userEmail();if($("#cnDuMenuEmail"))$("#cnDuMenuEmail").textContent=email;});
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",render,{once:true});else render();
})();