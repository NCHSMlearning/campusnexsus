(() => {
"use strict";
const $=id=>document.getElementById(id);
const text=(id,value)=>{const el=$(id);if(el)el.textContent=value==null||value===""?"—":String(value);};
const safeUrl=value=>typeof value==="string"&&/^https:\/\//i.test(value)?value:"";
function setLogo(id,url,name){const el=$(id);if(!el)return;el.replaceChildren();if(url){const img=document.createElement("img");img.src=url;img.alt=name+" logo";img.loading="lazy";img.referrerPolicy="no-referrer";img.onerror=()=>{el.textContent=(name||"CN").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"CN";};el.append(img);}else el.textContent=(name||"CN").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"CN";}
function showSection(key){document.querySelectorAll("[data-settings-section]").forEach(btn=>{const active=btn.dataset.settingsSection===key;btn.classList.toggle("active",active);btn.setAttribute("aria-selected",String(active));});document.querySelectorAll(".ia-settings-section").forEach(panel=>{const active=panel.id==="iaSettingsSection-"+key;panel.classList.toggle("active",active);panel.hidden=!active;});}
function validHex(value,fallback){const v=String(value||"").trim();if(/^#[0-9a-f]{3}$/i.test(v))return "#"+v.slice(1).split("").map(ch=>ch+ch).join("");return /^#[0-9a-f]{6}$/i.test(v)?v:fallback;}
function getPalette(i){
 const defaults=["#082f49","#0f766e","#d4a017","#2563eb","#7c3aed","#db2777"];
 const raw=i.brand_colors;
 const values=Array.isArray(raw)?raw:(raw&&typeof raw==="object"?[raw.primary,raw.secondary,raw.accent1||raw.accent||raw.gold||raw.tertiary,raw.accent2,raw.accent3,raw.accent4]:[]);
 return defaults.map((fallback,index)=>validHex(index===0?(i.primary_color||values[0]):index===1?(i.secondary_color||values[1]):values[index],fallback));
}
function populate(api){
 const i=api.institution||{},name=i.name||"Your Institution",logo=safeUrl(i.logo_url),colors=getPalette(i);
 text("iaSettingsName",name);text("iaSettingsType",i.institution_type||"Institution");text("iaSettingsTypeDetail",i.institution_type||"Institution");text("iaSettingsId",i.id);text("setCode",i.school_code||i.short_code);text("setStatus",String(i.status||"unknown").replace(/_/g," ").replace(/\\b\\w/g,c=>c.toUpperCase()));
 text("setAdminEmail",i.admin_email);text("setContactEmail",i.contact_email);text("setPhone",i.contact_phone);text("setWebsite",i.website_url);
 text("iaBrandPreviewName",name);text("iaPrimaryColour",colors[0]);text("iaSecondaryColour",colors[1]);text("iaLogoUrl",logo);
 const ids=[["iaPrimarySwatch","iaPrimaryColour"],["iaSecondarySwatch","iaSecondaryColour"],["iaAccentSwatch3","iaAccentColour3"],["iaAccentSwatch4","iaAccentColour4"],["iaAccentSwatch5","iaAccentColour5"],["iaAccentSwatch6","iaAccentColour6"]];
 colors.forEach((color,index)=>{const swatch=$(ids[index][0]),label=$(ids[index][1]);if(swatch)swatch.style.backgroundColor=color;if(label)label.textContent=color;document.documentElement.style.setProperty("--cn-institution-color-"+(index+1),color);});
 setLogo("iaSettingsLogo",logo,name);setLogo("iaSettingsBrandLogo",logo,name);
 const list=$("iaModuleList");if(list){list.replaceChildren();const modules=[...(api.modules||[])].sort((a,b)=>a.localeCompare(b));text("iaSettingsModuleCount",modules.length);if(!modules.length){const p=document.createElement("p");p.className="ia-empty";p.textContent="No modules are currently enabled for this institution.";list.append(p);}modules.forEach(key=>{const row=document.createElement("div");row.className="ia-module-row";const icon=document.createElement("i");icon.className="fa-solid fa-circle-check";const label=document.createElement("b");label.textContent=key.replace(/_/g," ").replace(/\\b\\w/g,c=>c.toUpperCase());const status=document.createElement("span");status.className="ia-module-state";status.textContent="Enabled";row.append(icon,label,status);list.append(row);});}
}
function bind(){document.querySelectorAll("[data-settings-section]").forEach(btn=>btn.addEventListener("click",()=>showSection(btn.dataset.settingsSection)));document.addEventListener("keydown",e=>{if(e.key==="Escape")document.querySelectorAll(".ia-module-dialog[open]").forEach(d=>d.close());});}
function wait(){const api=window.CampusInstitutionAdmin;if(!api?.institution||!api?.modules){setTimeout(wait,120);return;}populate(api);bind();const observer=new MutationObserver(()=>{if(document.querySelector("#view-settings.active"))populate(window.CampusInstitutionAdmin||api);});document.querySelectorAll("#iaNav [data-view='settings']").forEach(btn=>btn.addEventListener("click",()=>{showSection(document.querySelector(".ia-settings-tab.active")?.dataset.settingsSection||"profile");populate(window.CampusInstitutionAdmin||api);}));}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",wait,{once:true});else wait();
})();