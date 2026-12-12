/* Campus Nexus GA4 bootstrap. Sends only page paths and generic events; never user-entered or academic/financial details. */
(function (window, document) {
  "use strict";
  if (window.__CN_GA4_INITIALIZED) return;
  window.__CN_GA4_INITIALIZED = true;

  var measurementId = "G-WTZRYGB8PE";
  var currentUrl = new URL(window.location.href);
  currentUrl.search = "";
  currentUrl.hash = "";
  var safeLocation = currentUrl.origin + currentUrl.pathname;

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
    page_path: currentUrl.pathname
  });

  var script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(measurementId);
  script.onerror = function () {
    window.__CN_GA4_LOAD_FAILED = true;
    if (window.console && console.warn) console.warn("[Campus Nexus Analytics] Google tag could not be loaded.");
  };
  document.head.appendChild(script);

  window.CampusNexusAnalytics = {
    track: function (eventName, parameters) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(String(eventName || ""))) return;
      var safe = {};
      var allowed = ["method", "feature", "portal", "action", "status", "content_type"];
      if (parameters && typeof parameters === "object") {
        allowed.forEach(function (key) {
          var value = parameters[key];
          if (typeof value === "string" && value.length <= 60) safe[key] = value;
        });
      }
      window.gtag("event", eventName, safe);
    }
  };
})(window, document);
