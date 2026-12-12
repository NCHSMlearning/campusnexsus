/* Campus Nexus central GA4 bootstrap.
 * Tracks page/portal/institution context only. Never sends user identifiers,
 * names, emails, academic results, examination answers or financial values.
 */
(function (window, document) {
  "use strict";
  if (window.__CN_GA4_INITIALIZED) return;
  window.__CN_GA4_INITIALIZED = true;

  var measurementId = "G-S5W6SSQLZZ";
  var currentUrl = new URL(window.location.href);
  currentUrl.search = "";
  currentUrl.hash = "";
  var safeLocation = currentUrl.origin + currentUrl.pathname;

  function portalFromPath(path) {
    path = String(path || "").toLowerCase();
    if (/superadmin/.test(path)) return "superadmin";
    if (/institution-admin/.test(path)) return "institution_admin";
    if (/lecturerexams|lecturer-exams/.test(path)) return "lecturer_exams";
    if (/adminexams|examinations\\/source\\/admin/.test(path)) return "admin_exams";
    if (/lecturer/.test(path)) return "lecturer";
    if (/studentexam|secure-exam/.test(path)) return "student_exams";
    if (/student/.test(path)) return "student";
    if (/admin-login|\/admin\.html/.test(path)) return "admin";
    if (/login|register/.test(path)) return "authentication";
    return "public_website";
  }

  var portal = portalFromPath(currentUrl.pathname);
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", measurementId, {
    send_page_view: false,
    page_location: safeLocation,
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  window.gtag("event", "page_view", {
    page_title: document.title,
    page_location: safeLocation,
    page_path: currentUrl.pathname,
    portal: portal
  });

  var script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(measurementId);
  script.onerror = function () {
    window.__CN_GA4_LOAD_FAILED = true;
    if (window.console && console.warn) console.warn("[Campus Nexus Analytics] Google tag could not be loaded.");
  };
  document.head.appendChild(script);

  function readProfile() {
    var candidates = [
      window.currentUserProfile,
      window.db && window.db.currentUserProfile,
      window.lecturerDB && typeof window.lecturerDB.getCurrentUserProfile === "function"
        ? window.lecturerDB.getCurrentUserProfile() : null
    ];
    try {
      var raw = localStorage.getItem("userProfile");
      if (raw) candidates.push(JSON.parse(raw));
    } catch (_) {}
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i] && typeof candidates[i] === "object") return candidates[i];
    }
    return null;
  }

  var contextSent = false;
  function identifyContext() {
    if (contextSent) return true;
    var profile = readProfile() || {};
    var role = String(profile.role || "").toLowerCase().replace(/[\s-]+/g, "_");
    var institutionId = String(
      window.CURRENT_INSTITUTION_ID ||
      window.currentInstitutionId ||
      (window.CURRENT_INSTITUTION && window.CURRENT_INSTITUTION.id) ||
      profile.institution_id || ""
    ).trim();

    if (portal === "superadmin") {
      if (role !== "superadmin" && role !== "super_admin") return false;
      institutionId = "platform";
      role = "superadmin";
    } else if (role === "superadmin" || role === "super_admin") {
      institutionId = "platform";
      role = "superadmin";
    }
    if (!role) {
      if (portal === "student" || portal === "student_exams") role = "student";
      else if (portal === "lecturer" || portal === "lecturer_exams") role = "lecturer";
      else if (portal === "institution_admin") role = "institution_admin";
    }
    if (!institutionId && portal !== "superadmin") return false;

    var params = { portal: portal };
    if (role) params.user_role = role.slice(0, 40);
    if (institutionId && /^[a-zA-Z0-9_-]{1,64}$/.test(institutionId)) {
      params.institution_id = institutionId;
    }
    window.gtag("event", "dashboard_view", params);
    contextSent = true;
    return true;
  }

  window.CampusNexusAnalytics = {
    measurementId: measurementId,
    portal: portal,
    identifyContext: identifyContext,
    track: function (eventName, parameters) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(String(eventName || ""))) return;
      var profile = readProfile() || {};
      var institutionId = String(window.CURRENT_INSTITUTION_ID || window.currentInstitutionId ||
        (window.CURRENT_INSTITUTION && window.CURRENT_INSTITUTION.id) || profile.institution_id || "").trim();
      var safe = { portal: portal };
      if (portal === "superadmin" || /^(superadmin|super_admin)$/i.test(String(profile.role || ""))) {
        safe.institution_id = "platform";
        safe.user_role = "superadmin";
      } else {
        if (institutionId && /^[a-zA-Z0-9_-]{1,64}$/.test(institutionId)) safe.institution_id = institutionId;
        if (profile.role) safe.user_role = String(profile.role).toLowerCase().replace(/[\\s-]+/g, "_").slice(0, 40);
      }
      var allowed = ["method", "feature", "action", "status", "content_type"];
      if (parameters && typeof parameters === "object") {
        allowed.forEach(function (key) {
          var value = parameters[key];
          if (typeof value === "string" && value.length <= 60) safe[key] = value;
        });
      }
      window.gtag("event", eventName, safe);
    }
  };

  document.addEventListener("studentInstitutionReady", identifyContext);
  document.addEventListener("campusnexus:school-selected", identifyContext);
  window.addEventListener("load", identifyContext);
  var attempts = 0;
  var contextTimer = window.setInterval(function () {
    attempts += 1;
    if (identifyContext() || attempts >= 30) window.clearInterval(contextTimer);
  }, 1000);
})(window, document);
