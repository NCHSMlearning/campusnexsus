/* NCHSM cross-device performance and refresh controls */
(function () {
  'use strict';
  if (window.__nchsmPerformanceReady) return;
  window.__nchsmPerformanceReady = true;
  const isNativeCampusApp = (function () {
    try {
      const cap = window.Capacitor;
      const native = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
      const appMode = localStorage.getItem('cn_android_app_mode') === '1' || /(?:^|;\\s*)cn_android_app_mode=1(?:;|$)/.test(document.cookie || '');
      const standalone = !!(window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches)) || window.navigator.standalone === true;
      const appLaunch = new URLSearchParams(window.location.search).get('source') === 'android-app';
      return native || appMode || standalone || appLaunch;
    } catch (_) { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); }
  })();

  const style = document.createElement('style');
  style.id = 'nchsm-performance-style';
  style.textContent = `
    html { scroll-behavior: auto !important; -webkit-text-size-adjust: 100%; }
    body { overscroll-behavior-y: contain; -webkit-tap-highlight-color: transparent; }
    @media (max-width: 900px) {
      .main, #main-content, .tab-content, .table-responsive, .table-container,
      .sidebar, .exam-main, .exam-main-wrap {
        -webkit-overflow-scrolling: touch;
        overscroll-behavior-y: contain;
        scroll-behavior: auto !important;
      }
    }
    img { height: auto; }
    .nchsm-refresh-indicator {
      position: fixed; z-index: 2147483000; top: max(10px, env(safe-area-inset-top));
      left: 50%; transform: translate(-50%, -150%); opacity: 0;
      display: flex; align-items: center; gap: 9px; padding: 10px 15px;
      border: 1px solid rgba(7,59,92,.12); border-radius: 999px;
      background: rgba(255,255,255,.97); color: #073b5c;
      box-shadow: 0 8px 28px rgba(7,35,55,.16); font: 600 12px system-ui,sans-serif;
      transition: transform .18s ease, opacity .18s ease; pointer-events: none;
      backdrop-filter: blur(12px);
    }
    .nchsm-refresh-indicator.visible { transform: translate(-50%, 0); opacity: 1; }
    .nchsm-refresh-spinner {
      width: 15px; height: 15px; border: 2px solid #dce8ef;
      border-top-color: #087f8c; border-radius: 50%; animation: nchsmRefreshSpin .7s linear infinite;
    }
    @keyframes nchsmRefreshSpin { to { transform: rotate(360deg); } }
    .nchsm-refresh-button {
      position: fixed !important; z-index: 2147483646 !important; right: max(16px, env(safe-area-inset-right)) !important;
      bottom: calc(max(16px, env(safe-area-inset-bottom)) + 88px) !important; width: 48px; height: 48px;
      display: grid; place-items: center; border: 1px solid rgba(7,59,92,.12);
      border-radius: 50%; background: #073b5c; color: #fff;
      box-shadow: 0 6px 22px rgba(7,35,55,.28); cursor: pointer;
      font: 700 25px system-ui,sans-serif; transition: transform .15s ease, box-shadow .15s ease;
    }
    .nchsm-refresh-button:hover { transform: translateY(-2px); box-shadow: 0 8px 24px rgba(7,35,55,.2); }
    .nchsm-refresh-button:active { transform: scale(.94); }
    html.cn-native-app .nchsm-refresh-button,html.cn-native-app .nchsm-refresh-indicator{display:none!important;}
    @media print { .nchsm-refresh-indicator, .nchsm-refresh-button { display:none!important; } }
    @media (prefers-reduced-motion: reduce) {
      html { scroll-behavior: auto; }
      .nchsm-refresh-indicator, .nchsm-refresh-button { transition: none; }
      .nchsm-refresh-spinner { animation-duration: 1.5s; }
    }
  `;
  document.documentElement.classList.toggle('cn-native-app', isNativeCampusApp);
  (document.head || document.documentElement).appendChild(style);

  const indicator = document.createElement('div');
  indicator.className = 'nchsm-refresh-indicator';
  indicator.setAttribute('role', 'status');
  indicator.setAttribute('aria-live', 'polite');
  indicator.innerHTML = '<span class="nchsm-refresh-spinner" aria-hidden="true"></span><span>Release to refresh</span>';
  if (!isNativeCampusApp) document.body.appendChild(indicator);

  const refreshButton = document.createElement('button');
  refreshButton.className = 'nchsm-refresh-button';
  refreshButton.type = 'button';
  refreshButton.title = 'Refresh this page';
  refreshButton.setAttribute('data-nchsm-control', 'refresh');
  refreshButton.setAttribute('aria-label', 'Refresh this page');
  refreshButton.innerHTML = '&#8635;';
  refreshButton.addEventListener('click', function () {
    refreshButton.disabled = true;
    refreshButton.innerHTML = '<span class="nchsm-refresh-spinner" aria-hidden="true"></span>';
    window.location.reload();
  });
  if (!isNativeCampusApp) document.body.appendChild(refreshButton);

  let startY = 0, startX = 0, pulling = false, armed = false, activeTarget = null;
  const threshold = 86;
  const isEditable = (node) => !!(node && node.closest && node.closest('input,textarea,select,button,[contenteditable="true"],video,audio,[role="dialog"],.modal,.modal-overlay,.sidebar,.drawer'));
  const canPullRefresh = (target) => {
    const root = document.scrollingElement || document.documentElement;
    if ((window.scrollY || root.scrollTop || document.body.scrollTop || 0) > 2) return false;
    // #main-content is the student portal's primary scroll surface. A nested
    // table, tab, drawer or card must scroll normally and must never refresh
    // the entire page while it is being scrolled.
    for (let node = target && (target.nodeType === 1 ? target : target.parentElement); node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      const css = window.getComputedStyle(node);
      const scrollable = /(auto|scroll|overlay)/.test(css.overflowY) && node.scrollHeight > node.clientHeight + 1;
      if (scrollable && node.scrollTop > 2) return false;
    }
    return true;
  };

  document.addEventListener('touchstart', function (event) {
    activeTarget = event.target;
    if (isNativeCampusApp || event.touches.length !== 1 || !canPullRefresh(activeTarget) || isEditable(activeTarget)) {
      pulling = false; armed = false; return;
    }
    startY = event.touches[0].clientY;
    startX = event.touches[0].clientX;
    pulling = startY < 100;
    armed = false;
  }, { passive: true });

  document.addEventListener('touchmove', function (event) {
    if (!pulling || event.touches.length !== 1 || !canPullRefresh(activeTarget)) return;
    const dy = event.touches[0].clientY - startY;
    const dx = event.touches[0].clientX - startX;
    if (dy <= 0 || Math.abs(dx) > Math.abs(dy) * .8) { indicator.classList.remove('visible'); return; }
    if (dy > 12) indicator.classList.add('visible');
    armed = dy >= threshold;
    const label = indicator.querySelector('span:last-child');
    if (label) label.textContent = armed ? 'Release to refresh' : 'Pull down to refresh';
  }, { passive: true });

  document.addEventListener('touchend', function () {
    if (pulling && armed && canPullRefresh(activeTarget)) {
      const label = indicator.querySelector('span:last-child');
      if (label) label.textContent = 'Refreshing…';
      indicator.classList.add('visible');
      window.setTimeout(function () { window.location.reload(); }, 120);
    } else {
      indicator.classList.remove('visible');
    }
    pulling = false; armed = false; activeTarget = null;
  }, { passive: true });
  document.addEventListener('touchcancel', function () {
    pulling = false; armed = false; indicator.classList.remove('visible');
  }, { passive: true });

  // Defer image decoding and native lazy-loading for below-the-fold content.
  const optimizeImages = function () {
    const images = document.images;
    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      if (!img.hasAttribute('loading') && img.getBoundingClientRect().top > window.innerHeight * 1.25) img.loading = 'lazy';
      if (!img.hasAttribute('decoding')) img.decoding = 'async';
    }
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(optimizeImages, { timeout: 1800 });
  else window.setTimeout(optimizeImages, 500);

  // Keep browser-native keyboard refresh and make back/forward restoration reliable.
  window.addEventListener('pageshow', function () {
    refreshButton.disabled = false;
    refreshButton.innerHTML = '&#8635;';
    indicator.classList.remove('visible');
  });

  // Progressive Web App: compact, platform-aware installation prompt.
  (function initNchsmPwa() {
    if (!('serviceWorker' in navigator)) return;

    if (!document.querySelector('link[rel="manifest"]')) {
      const manifest = document.createElement('link');
      manifest.rel = 'manifest';
      manifest.href = '/manifest.json?v=6';
      document.head.appendChild(manifest);
    }

    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /android/i.test(navigator.userAgent || '');
    const isMobileInstallBrowser = isIOS || isAndroid;
    const isDesktopInstallBrowser = !isMobileInstallBrowser && /chrome|chromium|edg\//i.test(navigator.userAgent || '');
    const INSTALL_FLAG = 'nchsm_pwa_installed_v1';
    const DISMISS_FLAG = 'nchsm_pwa_install_dismissed_until';
    const isStandalone = () =>
      isNativeCampusApp ||
      !!(window.matchMedia && (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches
      )) || window.navigator.standalone === true;
    const wasInstalled = () => {
      try { return isNativeCampusApp || localStorage.getItem(INSTALL_FLAG) === '1'; }
      catch (_) { return isNativeCampusApp; }
    };
    const isDismissed = () => {
      try { return Number(localStorage.getItem(DISMISS_FLAG) || 0) > Date.now(); }
      catch (_) { return false; }
    };
    const institutionName = () => {
      const institution = window.CURRENT_INSTITUTION || {};
      return String(institution.short_code || institution.name || 'Campus Nexus').trim();
    };
    const label = () => 'Install ' + institutionName();

    if ((!isMobileInstallBrowser && !isDesktopInstallBrowser) || isStandalone() || wasInstalled() || isDismissed()) return;

    const style = document.createElement('style');
    style.id = 'cn-pwa-install-styles';
    style.textContent = `
      #cn-pwa-install-card{position:fixed;z-index:2147483000;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(440px,calc(100vw - 28px));box-sizing:border-box;display:flex;align-items:center;gap:11px;padding:11px 12px;border:1px solid rgba(255,255,255,.15);border-radius:16px;background:rgba(5,43,72,.97);color:#fff;box-shadow:0 12px 34px rgba(4,25,45,.28);font-family:Inter,system-ui,sans-serif;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
      #cn-pwa-install-card[hidden],#cn-pwa-install-help[hidden]{display:none!important}
      #cn-pwa-install-card .cn-pwa-icon{width:38px;height:38px;flex:0 0 38px;display:grid;place-items:center;border-radius:12px;background:rgba(255,255,255,.13);font-size:19px}
      #cn-pwa-install-card .cn-pwa-copy{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}
      #cn-pwa-install-card strong{font-size:12px;line-height:1.25}
      #cn-pwa-install-card small{font-size:10px;line-height:1.35;color:#d4e5f3}
      #cn-pwa-install-card .cn-pwa-install-btn{border:0;border-radius:10px;background:#f8c52b;color:#082f4e;padding:10px 13px;font:800 11px Inter,system-ui,sans-serif;white-space:nowrap;cursor:pointer}
      #cn-pwa-install-card .cn-pwa-dismiss{width:28px;height:32px;flex:0 0 28px;border:0;background:transparent;color:#dce9f4;font-size:21px;cursor:pointer}
      #cn-pwa-install-help{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:end center;padding:18px 14px calc(18px + env(safe-area-inset-bottom));background:rgba(3,15,29,.58);font-family:Inter,system-ui,sans-serif}
      #cn-pwa-install-help .cn-pwa-sheet{width:min(460px,100%);box-sizing:border-box;padding:22px;border-radius:22px;background:#fff;color:#102a43;box-shadow:0 20px 60px rgba(0,0,0,.25)}
      #cn-pwa-install-help .cn-pwa-sheet-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
      #cn-pwa-install-help h2{margin:0;font-size:18px}
      #cn-pwa-install-help p{font-size:13px;line-height:1.55;color:#526579}
      #cn-pwa-install-help ol{padding-left:22px;margin:15px 0}
      #cn-pwa-install-help li{padding:5px 0;font-size:13px;line-height:1.45}
      #cn-pwa-install-help .cn-pwa-sheet-close{border:0;background:#eef3f8;border-radius:9px;width:34px;height:34px;font-size:20px;color:#173b59}
      #cn-pwa-install-help .cn-pwa-done{width:100%;border:0;border-radius:11px;background:#073b5c;color:#fff;padding:13px;font-weight:800}
      @media(min-width:768px){#cn-pwa-install-card{left:auto;right:22px;bottom:22px;transform:none}}
      @media(prefers-reduced-motion:no-preference){#cn-pwa-install-card{animation:cnPwaIn .22s ease-out}@keyframes cnPwaIn{from{opacity:0;transform:translate(-50%,12px)}to{opacity:1;transform:translate(-50%,0)}}}
    `;
    document.head.appendChild(style);

    const card = document.createElement('aside');
    card.id = 'cn-pwa-install-card';
    card.hidden = isDesktopInstallBrowser;
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'Install student portal');
    card.innerHTML = '<span class="cn-pwa-icon" aria-hidden="true">↥</span><span class="cn-pwa-copy"><strong>' + (isDesktopInstallBrowser ? 'Install Campus Nexus on this computer' : 'Get the app on your phone') + '</strong><small>Install ' +
      institutionName().replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])) +
      ' for quicker access.</small></span><button type="button" class="cn-pwa-install-btn">Install</button><button type="button" class="cn-pwa-dismiss" aria-label="Dismiss install prompt">×</button>';
    document.body.appendChild(card);

    const help = document.createElement('div');
    help.id = 'cn-pwa-install-help';
    help.hidden = true;
    help.setAttribute('role', 'dialog');
    help.setAttribute('aria-modal', 'true');
    help.setAttribute('aria-labelledby', 'cn-pwa-help-title');
    const helpSteps = isIOS ? '<p>Add this portal to your iPhone Home Screen.</p><ol><li>Tap the <strong>Share</strong> icon in Safari.</li><li>Choose <strong>Add to Home Screen</strong>.</li><li>Tap <strong>Add</strong> to finish.</li></ol>' : '<p>Install Campus Nexus from your browser menu.</p><ol><li>Open the browser menu (⋮).</li><li>Choose <strong>Install Campus Nexus</strong> or <strong>Install page as app</strong>.</li><li>Confirm by selecting <strong>Install</strong>.</li></ol>';
    help.innerHTML = '<section class="cn-pwa-sheet"><div class="cn-pwa-sheet-head"><h2 id="cn-pwa-help-title">Install your student app</h2><button type="button" class="cn-pwa-sheet-close" aria-label="Close">×</button></div>' + helpSteps + '<button type="button" class="cn-pwa-done">Got it</button></section>';
    document.body.appendChild(help);

    let deferredInstallPrompt = null;
    const hideCard = () => { card.hidden = true; };
    const closeHelp = () => { help.hidden = true; };
    const dismiss = () => {
      try { localStorage.setItem(DISMISS_FLAG, String(Date.now() + 7 * 24 * 60 * 60 * 1000)); } catch (_) {}
      hideCard();
      closeHelp();
    };
    card.querySelector('.cn-pwa-dismiss').addEventListener('click', dismiss);
    help.querySelectorAll('.cn-pwa-sheet-close,.cn-pwa-done').forEach(button => button.addEventListener('click', closeHelp));
    help.addEventListener('click', event => { if (event.target === help) closeHelp(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeHelp(); });

    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      deferredInstallPrompt = event;
      if (!isStandalone() && !wasInstalled() && !isDismissed()) card.hidden = false;
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      try { localStorage.setItem(INSTALL_FLAG, '1'); } catch (_) {}
      hideCard();
      closeHelp();
    });
    card.querySelector('.cn-pwa-install-btn').addEventListener('click', async () => {
      if (isStandalone() || wasInstalled()) { hideCard(); return; }
      if (deferredInstallPrompt) {
        const promptEvent = deferredInstallPrompt;
        deferredInstallPrompt = null;
        const button = card.querySelector('.cn-pwa-install-btn');
        button.disabled = true;
        button.textContent = 'Opening…';
        try {
          await promptEvent.prompt();
          const choice = await promptEvent.userChoice;
          if (choice && choice.outcome === 'accepted') {
            try { localStorage.setItem(INSTALL_FLAG, '1'); } catch (_) {}
            hideCard();
          }
        } catch (error) {
          console.warn('Campus Nexus installation prompt failed:', error);
        } finally {
          button.disabled = false;
          button.textContent = 'Install';
        }
        return;
      }
      if (isIOS || isDesktopInstallBrowser) help.hidden = false;
      else window.alert('To install the student app, open your browser menu and choose “Install app” or “Add to Home screen”.');
    });

    // Single shared update manager. Only a newly installed worker can trigger a notice.
    if (!window.__cnServiceWorkerUpdateManager) {
      window.__cnServiceWorkerUpdateManager = true;
      let updatePromptOpen = false;
      let reloadInProgress = false;
      const examIsActive = () => {
        try {
          return !!((window.AppState && (AppState.isExamActive || AppState.examStarted || AppState.isSubmitting)) ||
            document.documentElement.classList.contains('cn-exam-in-progress'));
        } catch (_) { return false; }
      };
      const getReleaseLabel = async worker => {
        try {
          const response = await fetch(worker.scriptURL + '?release_check=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' });
          if (!response.ok) throw new Error('Release metadata unavailable');
          const source = await response.text();
          const match = source.match(/CACHE_NAME\s*=\s*['"]([^'"]+)['"]/);
          return match ? match[1] : 'Latest Campus Nexus release';
        } catch (_) { return 'Latest Campus Nexus release'; }
      };
      const offerUpdate = async worker => {
        if (updatePromptOpen || reloadInProgress) return;
        updatePromptOpen = true;
        const release = await getReleaseLabel(worker);
        const message = 'A new release (' + release + ') has been installed and is ready. Reload to use the latest improvements.';
        if (window.Swal && typeof window.Swal.fire === 'function') {
          const result = await window.Swal.fire({
            title: 'Campus Nexus update available', text: message, icon: 'info',
            confirmButtonText: 'Reload now', cancelButtonText: 'Later',
            showCancelButton: true, confirmButtonColor: '#073b5c',
            allowOutsideClick: true, allowEscapeKey: true
          });
          updatePromptOpen = false;
          if (result.isConfirmed) {
            if (examIsActive()) {
              window.Swal.fire({ title: 'Finish your examination first',
                text: 'Campus Nexus will not reload while an examination is active. Update after submitting.',
                icon: 'warning', confirmButtonText: 'Understood' });
              return;
            }
            reloadInProgress = true;
            window.location.reload();
          }
        } else {
          updatePromptOpen = false;
          if (window.confirm(message + '\n\nReload now?')) {
            if (examIsActive()) { window.alert('Finish or submit your examination before updating Campus Nexus.'); return; }
            reloadInProgress = true;
            window.location.reload();
          }
        }
      };
      window.CNServiceWorker = window.CNServiceWorker || {};
      window.CNServiceWorker.register = window.CNServiceWorker.register || function(){
        if (window.__cnServiceWorkerRegistrationPromise) return window.__cnServiceWorkerRegistrationPromise;
        window.__cnServiceWorkerRegistrationPromise = navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
          .then(registration => { window.__cnServiceWorkerRegistration = registration; return registration; })
          .catch(error => { window.__cnServiceWorkerRegistrationPromise = null; throw error; });
        return window.__cnServiceWorkerRegistrationPromise;
      };
      window.CNServiceWorker.register().then(registration => {
        if (!registration) return;
        // register() performs the initial update check. Avoid duplicate network
        // checks on launch, focus and visibility changes; still surface a worker
        // that is already waiting so the user can install it when safe.
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
          });
        });
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && registration.waiting && navigator.serviceWorker.controller) {
            offerUpdate(registration.waiting);
          }
        });
      }).catch(error => console.warn('[Campus Nexus] Service worker registration failed:', error));
    }
  })();;

})();