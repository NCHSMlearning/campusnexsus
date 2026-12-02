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
    button.style.cssText = "position:fixed;right:22px;top:88px;z-index:9998;display:inline-flex;align-items:center;gap:9px;padding:12px 18px;border:0;border-radius:12px;background:#155eef;color:#fff;font:700 14px Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(21,94,239,.28);cursor:pointer";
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
