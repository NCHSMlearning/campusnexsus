/* Campus Nexus — Institution Admin unified timetable enhancements.
 * Enhances the scheduled_sessions manager without creating a second data store.
 */
(function(){
 "use strict";
 const $=id=>document.getElementById(id);
 const statusOf=row=>String(row?.querySelector("td:nth-child(5)")?.textContent||"scheduled").trim().toLowerCase();
 const dateOf=row=>String(row?.querySelector("td:nth-child(4)")?.textContent||"").trim();
 const textOf=row=>String(row?.textContent||"").toLowerCase();
 function applyFilters(){
  const body=$("iaOperationalSessionRows");if(!body)return;
  const query=String($("iaSessionsSearch")?.value||"").trim().toLowerCase();
  const status=String($("iaSessionsStatusFilter")?.value||"all").toLowerCase();
  const date=String($("iaSessionsDateFilter")?.value||"");
  [...body.querySelectorAll("tr")].forEach(row=>{
   if(!row.querySelector("td:nth-child(2)")){row.hidden=false;return;}
   row.hidden=!((status==="all"||statusOf(row).includes(status))&&(!date||dateOf(row).includes(date))&&(!query||textOf(row).includes(query)));
  });
 }
 function updateStats(){
  const body=$("iaOperationalSessionRows");if(!body)return;
  const rows=[...body.querySelectorAll("tr")].filter(row=>row.querySelector("td:nth-child(2)"));
  const today=new Date();today.setHours(0,0,0,0);
  const upcoming=rows.filter(row=>{const raw=dateOf(row).match(/\d{4}-\d{2}-\d{2}/)?.[0];return raw&&new Date(raw+"T00:00:00")>=today&&statusOf(row)!=="cancelled";}).length;
  const countStatus=value=>rows.filter(row=>statusOf(row).includes(value)).length;
  [["iaTimetableTotal",rows.length],["iaTimetableUpcoming",upcoming],["iaTimetableOpen",countStatus("open")+countStatus("active")],["iaTimetableCompleted",countStatus("closed")],["iaTimetableCancelled",countStatus("cancelled")]].forEach(([id,value])=>{const el=$(id);if(el)el.textContent=Number(value).toLocaleString("en-KE");});
 }
 function init(){
  ["iaSessionsSearch","iaSessionsStatusFilter","iaSessionsDateFilter"].forEach(id=>$(id)?.addEventListener(id==="iaSessionsSearch"?"input":"change",applyFilters));
  const repeat=$("iaSessionRepeat"),weeks=$("iaSessionRepeatWeeks");
  const syncRepeat=()=>{if(weeks)weeks.disabled=repeat?.value!=="weekly";};
  repeat?.addEventListener("change",syncRepeat);syncRepeat();
  const body=$("iaOperationalSessionRows");
  if(body){new MutationObserver(()=>{updateStats();applyFilters();}).observe(body,{childList:true,subtree:true});updateStats();applyFilters();}
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
 window.CampusInstitutionTimetable={refresh(){updateStats();applyFilters();}};
})();

