/* Campus Nexus Admin Exams — prominent attendance shortcut */
(() => {
  "use strict";
  function install() {
    if (document.getElementById("cnAdminAttendanceQuickButton")) return;
    const button = document.createElement("button");
    button.id = "cnAdminAttendanceQuickButton";
    button.type = "button";
    button.innerHTML = '<i class="fas fa-clipboard-check" aria-hidden="true"></i><span>Attendance</span>';
    button.setAttribute("aria-label", "Open examination attendance");
    button.title = "Open examination attendance";
    button.style.cssText = "position:fixed;right:18px;bottom:calc(18px + env(safe-area-inset-bottom));top:auto;z-index:80;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:11px 15px;border:1px solid rgba(255,255,255,.2);border-radius:14px;background:linear-gradient(120deg,#155eef,#1747b8);color:#fff;font:700 13px Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(21,94,239,.25);cursor:pointer;";
    button.addEventListener("click", () => {
      if (typeof window.switchTab === "function") window.switchTab("attendance");
      else {
        const link = document.querySelector('[data-tab="attendance"]');
        if (link) link.click();
      }
      window.setTimeout(() => {
        if (typeof window.loadAttendanceSheet === "function") window.loadAttendanceSheet();
        const panel = document.getElementById("attendance");
        if (panel) panel.scrollIntoView({behavior:"smooth",block:"start"});
      }, 120);
    });
    document.body.appendChild(button);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install, {once:true});
  else install();
})();
