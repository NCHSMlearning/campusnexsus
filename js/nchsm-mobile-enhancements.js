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
        scroll-behavior: auto !important;
      }
      /* Only real inner scrollers may hold the scroll. On a table wrapper or
         page section this stops the page scrolling while the pointer is over it. */
      .sidebar, .exam-main, .exam-main-wrap { overscroll-behavior-y: contain; }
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

  // PWA installation and service-worker registration are owned exclusively by /js/campus-nexus-pwa-install.js.

})();