/* Campus Nexus PWA installation and service-worker bootstrap. */
(function () {
  'use strict';
  if (window.__campusNexusPwaReady) return;
  window.__campusNexusPwaReady = true;

  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /android/i.test(navigator.userAgent || '');
  var isChromeEdge = /chrome|chromium|edg\//i.test(navigator.userAgent || '');
  var isNativeApp = function () {
    try {
      var cap = window.Capacitor;
      return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) ||
        new URLSearchParams(window.location.search).get('source') === 'android-app' ||
        localStorage.getItem('cn_android_app_mode') === '1';
    } catch (_) { return false; }
  };
  var isStandalone = function () {
    return isNativeApp() || !!(window.matchMedia && (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches
    )) || navigator.standalone === true;
  };
  var dismissed = false;
  try { dismissed = Number(localStorage.getItem('cn_pwa_install_dismissed_until') || 0) > Date.now(); } catch (_) {}

  if (!document.querySelector('link[rel="manifest"]')) {
    var manifestLink = document.createElement('link');
    manifestLink.rel = 'manifest';
    manifestLink.href = '/manifest.json?v=12';
    document.head.appendChild(manifestLink);
  }

  var installEvent = null;
  var card = null;
  var help = null;

  // Remember an install so that the browser version stops asking too.
  var INSTALLED_KEY = 'cn_pwa_installed';
  var installed = false;
  try { installed = localStorage.getItem(INSTALLED_KEY) === '1'; } catch (_) {}
  function markInstalled() {
    installed = true;
    try { localStorage.setItem(INSTALLED_KEY, '1'); } catch (_) {}
    if (card) card.hidden = true;
    if (help) help.hidden = true;
  }
  if (!isNativeApp() && isStandalone()) markInstalled();
  if (navigator.getInstalledRelatedApps) {
    navigator.getInstalledRelatedApps().then(function (apps) { if (apps.length) markInstalled(); }).catch(function () {});
  }

  function buildPrompt() {
    // Outside iOS, ask only when the browser says the app can be installed: it stays silent once it is.
    if (card || isStandalone() || dismissed || installed || (!isIOS && !installEvent)) return;
    var style = document.createElement('style');
    style.textContent = [
      '#cn-pwa-install-card{position:fixed;z-index:2147483000;right:18px;bottom:18px;width:min(390px,calc(100vw - 28px));display:flex;align-items:center;gap:11px;padding:12px;border:1px solid rgba(255,255,255,.16);border-radius:16px;background:#082f55;color:#fff;box-shadow:0 12px 34px rgba(4,25,45,.28);font-family:Inter,system-ui,sans-serif}',
      '#cn-pwa-install-card[hidden],#cn-pwa-install-help[hidden]{display:none!important}',
      '#cn-pwa-install-card .cn-pwa-mark{width:38px;height:38px;flex:0 0 38px;border-radius:11px;object-fit:cover;background:#fff}',
      '#cn-pwa-install-card .cn-pwa-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}',
      '#cn-pwa-install-card strong{font-size:12px}#cn-pwa-install-card small{font-size:10px;color:#d4e5f3;line-height:1.35}',
      '#cn-pwa-install-card button{border:0;border-radius:9px;padding:10px 12px;font:800 11px Inter,system-ui,sans-serif;cursor:pointer}',
      '#cn-pwa-install-card .cn-pwa-go{background:#ffc52f;color:#082f55;white-space:nowrap}',
      '#cn-pwa-install-card .cn-pwa-close{padding:4px 7px;background:transparent;color:#fff;font-size:20px}',
      '#cn-pwa-install-help{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:end center;padding:18px 14px calc(18px + env(safe-area-inset-bottom));background:rgba(3,15,29,.58);font-family:Inter,system-ui,sans-serif}',
      '#cn-pwa-install-help .sheet{width:min(460px,100%);box-sizing:border-box;padding:22px;border-radius:22px;background:#fff;color:#102a43;box-shadow:0 20px 60px rgba(0,0,0,.25)}',
      '#cn-pwa-install-help h2{margin:0 0 10px;font-size:18px}#cn-pwa-install-help p,#cn-pwa-install-help li{font-size:13px;line-height:1.55;color:#526579}',
      '#cn-pwa-install-help button{width:100%;border:0;border-radius:11px;background:#073b5c;color:#fff;padding:13px;font-weight:800;margin-top:12px}',
      '@media(max-width:767px){#cn-pwa-install-card{left:14px;right:14px;bottom:calc(14px + env(safe-area-inset-bottom));width:auto}}'
    ].join('');
    document.head.appendChild(style);

    card = document.createElement('aside');
    card.id = 'cn-pwa-install-card';
    card.hidden = false;
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'Install Campus Nexus');
    card.innerHTML = '<img class="cn-pwa-mark" src="/images/logo-mark.png?v=12" alt=""><span class="cn-pwa-copy"><strong>Install Campus Nexus</strong><small>Quick access to your campus portal from your device.</small></span><button class="cn-pwa-go" type="button">Install</button><button class="cn-pwa-close" type="button" aria-label="Dismiss">×</button>';
    document.body.appendChild(card);

    help = document.createElement('div');
    help.id = 'cn-pwa-install-help';
    help.hidden = true;
    help.setAttribute('role', 'dialog');
    help.setAttribute('aria-modal', 'true');
    var steps = isIOS
      ? '<p>Install Campus Nexus on your iPhone or iPad:</p><ol><li>Tap the <strong>Share</strong> icon in Safari.</li><li>Choose <strong>Add to Home Screen</strong>.</li><li>Tap <strong>Add</strong> to finish.</li></ol>'
      : '<p>Install Campus Nexus from your browser:</p><ol><li>Open the browser menu.</li><li>Choose <strong>Install Campus Nexus</strong> or <strong>Install app</strong>.</li><li>Confirm the installation.</li></ol>';
    help.innerHTML = '<section class="sheet"><h2>Install Campus Nexus</h2>' + steps + '<button type="button">Got it</button></section>';
    document.body.appendChild(help);

    function closeHelp(){ help.hidden = true; }
    function snooze(days){
      try { localStorage.setItem('cn_pwa_install_dismissed_until', String(Date.now() + days*24*60*60*1000)); } catch (_) {}
      card.hidden = true; closeHelp();
    }
    function dismiss(){ snooze(7); }
    card.querySelector('.cn-pwa-close').addEventListener('click', dismiss);
    card.querySelector('.cn-pwa-go').addEventListener('click', async function(){
      if (installEvent) {
        var prompt = installEvent; installEvent = null;
        try {
          await prompt.prompt();
          var choice = await prompt.userChoice;
          if (choice && choice.outcome === 'accepted') { markInstalled(); return; }
        } catch (error) { console.warn('PWA install prompt failed', error); }
      }
      if (isIOS || isChromeEdge || isAndroid) help.hidden = false;
    });
    // Safari cannot tell us whether the app was added, so after showing the steps stay quiet for 90 days.
    help.querySelector('button').addEventListener('click', function(){ if (isIOS) snooze(90); else closeHelp(); });
    help.addEventListener('click', function(event){ if(event.target === help) closeHelp(); });
    document.addEventListener('keydown', function(event){ if(event.key === 'Escape') closeHelp(); });
  }

  window.addEventListener('beforeinstallprompt', function(event){
    event.preventDefault();
    installEvent = event;
    // The browser only offers this when the app is not installed (for example after removing it).
    installed = false;
    try { localStorage.removeItem(INSTALLED_KEY); } catch (_) {}
    buildPrompt();
    if (card && !isStandalone()) card.hidden = false;
  });
  window.addEventListener('appinstalled', function(){
    installEvent = null;
    markInstalled();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildPrompt, {once:true});
  else buildPrompt();

  // Shared singleton: all Campus Nexus pages and feature bundles reuse one registration promise.
  window.CNServiceWorker = window.CNServiceWorker || {};
  window.CNServiceWorker.register = window.CNServiceWorker.register || function(){
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return Promise.resolve(null);
    if (window.__cnServiceWorkerRegistrationPromise) return window.__cnServiceWorkerRegistrationPromise;
    window.__cnServiceWorkerRegistrationPromise = navigator.serviceWorker.register('/sw.js', {scope:'/', updateViaCache:'none'})
      .then(function(registration){ window.__cnServiceWorkerRegistration = registration; return registration; })
      .catch(function(error){ window.__cnServiceWorkerRegistrationPromise = null; console.warn('Campus Nexus PWA service worker registration failed:', error); return null; });
    return window.__cnServiceWorkerRegistrationPromise;
  };
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', function(){ window.CNServiceWorker.register(); }, {once:true});
  }
})();
