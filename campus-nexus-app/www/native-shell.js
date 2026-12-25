/* Campus Nexus native app experience layer.
 * Uses Capacitor's native plugins when running in the packaged app and
 * gracefully leaves browser/PWA behavior unchanged.
 */
(function () {
  'use strict';
  const cap = window.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform()) return;
  const plugins = cap.Plugins || {};
  const app = plugins.App;
  const statusBar = plugins.StatusBar;
  const keyboard = plugins.Keyboard;
  const haptics = plugins.Haptics;
  const splash = plugins.SplashScreen;
  const network = plugins.Network;

  document.documentElement.classList.add('cn-native-runtime');
  document.body.classList.add('cn-native-runtime');

  // Show a small, accessible connection banner instead of leaving users
  // wondering why login, timetable or learning content cannot refresh.
  // This reports connectivity only; it never claims an operation was saved offline.
  const connectionBanner = document.createElement('div');
  connectionBanner.id = 'cn-native-connection-status';
  connectionBanner.setAttribute('role', 'status');
  connectionBanner.setAttribute('aria-live', 'polite');
  connectionBanner.hidden = true;
  connectionBanner.innerHTML = '<span class="cn-connection-dot" aria-hidden="true"></span><span class="cn-connection-message"></span>';
  document.body.appendChild(connectionBanner);
  let connectionWasLost = false;
  let connectionHideTimer = null;
  function renderConnectionStatus(connected) {
    if (connectionHideTimer) {
      window.clearTimeout(connectionHideTimer);
      connectionHideTimer = null;
    }
    if (!connected) {
      connectionWasLost = true;
      connectionBanner.hidden = false;
      connectionBanner.classList.add('is-offline');
      connectionBanner.querySelector('.cn-connection-message').textContent =
        'No network connection. Reconnect to access campus services.';
      return;
    }
    if (connectionWasLost) {
      connectionWasLost = false;
      connectionBanner.hidden = false;
      connectionBanner.classList.remove('is-offline');
      connectionBanner.querySelector('.cn-connection-message').textContent =
        'Network connection restored. Campus Nexus is reconnecting.';
      connectionHideTimer = window.setTimeout(function () {
        connectionBanner.hidden = true;
      }, 3600);
    } else {
      connectionBanner.hidden = true;
    }
  }
  const connectionStyle = document.createElement('style');
  connectionStyle.id = 'cn-native-connection-style';
  connectionStyle.textContent = [
    '#cn-native-connection-status{position:fixed;z-index:2147483000;top:calc(env(safe-area-inset-top) + 8px);left:50%;transform:translateX(-50%);width:min( calc(100% - 28px), 520px);min-height:42px;padding:10px 14px;display:flex;align-items:center;gap:10px;border:1px solid #38bdf855;border-radius:13px;background:#0b3855;color:#e8f6ff;box-shadow:0 10px 30px #00152b55;font:700 12px/1.4 Inter,system-ui,sans-serif;transition:opacity .18s ease}',
    '#cn-native-connection-status[hidden]{display:none!important}',
    '#cn-native-connection-status .cn-connection-dot{width:8px;height:8px;flex:0 0 8px;border-radius:50%;background:#43d5bd;box-shadow:0 0 0 4px #43d5bd22}',
    '#cn-native-connection-status.is-offline{border-color:#f5b85a88;background:#513814;color:#fff4dc}',
    '#cn-native-connection-status.is-offline .cn-connection-dot{background:#ffc15a;box-shadow:0 0 0 4px #ffc15a22}'
  ].join('');
  document.head.appendChild(connectionStyle);
  function applyConnectionStatus(status) {
    if (status && typeof status.connected === 'boolean') renderConnectionStatus(status.connected);
  }
  if (network) {
    network.getStatus().then(applyConnectionStatus).catch(function () {});
    network.addListener('networkStatusChange', applyConnectionStatus).catch(function () {});
  } else {
    renderConnectionStatus(navigator.onLine !== false);
    window.addEventListener('offline', function () { renderConnectionStatus(false); });
    window.addEventListener('online', function () { renderConnectionStatus(true); });
  }

  // Native status/navigation chrome and splash hand-off.
  Promise.resolve().then(async function () {
    try {
      if (statusBar) {
        await statusBar.setBackgroundColor({ color: '#071F3B' });
        await statusBar.setStyle({ style: 'DARK' });
        await statusBar.show();
      }
    } catch (error) { console.debug('[Campus Nexus] Status bar setup:', error); }
    try { if (splash) await splash.hide(); } catch (_) {}
  });

  // Native keyboard resizing: keep focused inputs visible and prevent the
  // keyboard from covering login fields or dashboard actions.
  if (keyboard) {
    try { keyboard.setResizeMode({ mode: 'native' }); } catch (_) {}
    keyboard.addListener('keyboardWillShow', function () {
      document.body.classList.add('cn-native-keyboard-open');
    });
    keyboard.addListener('keyboardWillHide', function () {
      document.body.classList.remove('cn-native-keyboard-open');
    });
  }

  // Tactile feedback for deliberate actions, never for every scroll/touch.
  let lastHapticAt = 0;
  document.addEventListener('click', function (event) {
    const target = event.target && event.target.closest &&
      event.target.closest('button,[role="button"],.nav-link,.sidebar-link');
    if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
    const now = Date.now();
    if (now - lastHapticAt < 90) return;
    lastHapticAt = now;
    if (haptics && haptics.selectionChanged) {
      haptics.selectionChanged().catch(function () {});
    }
  }, true);

  // Android system Back should close transient UI first, then navigate the
  // active portal's history, and only exit from the Campus Nexus home screen.
  let backBusy = false;
  function closeTransientUi() {
    const openDialog = document.querySelector('dialog[open]');
    if (openDialog) { openDialog.close(); return true; }
    const closeButton = document.querySelector(
      '.modal.show [data-bs-dismiss="modal"],.modal.show .btn-close,' +
      '.offcanvas.show [data-bs-dismiss="offcanvas"],.mobile-menu.open .close-menu'
    );
    if (closeButton) { closeButton.click(); return true; }
    const expanded = document.querySelector('[aria-expanded="true"][data-bs-toggle="collapse"]');
    if (expanded) { expanded.click(); return true; }
    return false;
  }
  async function handleBack() {
    if (backBusy) return;
    backBusy = true;
    try {
      if (closeTransientUi()) return;
      const frame = document.getElementById('cn-portal-frame');
      if (frame && document.body.classList.contains('cn-portal-open')) {
        try {
          frame.contentWindow.postMessage({ type: 'CN_NATIVE_BACK_REQUEST' }, 'https://campusnexus.co.ke');
        } catch (_) {}
        return;
      }
      if (window.history.length > 1) { window.history.back(); return; }
      if (app && app.exitApp) await app.exitApp();
    } finally {
      window.setTimeout(function () { backBusy = false; }, 350);
    }
  }
  if (app && app.addListener) {
    app.addListener('backButton', handleBack);
    app.addListener('appStateChange', function (state) {
      document.body.classList.toggle('cn-native-backgrounded', !state.isActive);
    });
  }


  // Remove website-only install promotions from inside the installed Android app.
  // These banners advertise the same app the learner is already using and can
  // cover dashboard content on smaller screens.
  function cleanEmbeddedPortal(frame) {
    try {
      const doc = frame && frame.contentDocument;
      if (!doc || !doc.body) return;
      if (!doc.getElementById('cn-native-portal-polish')) {
        const polish = doc.createElement('style');
        polish.id = 'cn-native-portal-polish';
        polish.textContent = [
          'html.cn-native-portal,body.cn-native-portal{overscroll-behavior-y:contain;-webkit-tap-highlight-color:transparent}',
          'body.cn-native-portal{padding-bottom:env(safe-area-inset-bottom)!important}',
          'body.cn-native-portal input,body.cn-native-portal select,body.cn-native-portal textarea{font-size:16px}',
          'body.cn-native-portal a,body.cn-native-portal button{-webkit-touch-callout:none}',
          '@media(max-width:600px){body.cn-native-portal .app-download-banner,body.cn-native-portal .android-app-promo,body.cn-native-portal [data-app-promotion]{display:none!important}}'
        ].join('');
        doc.head.appendChild(polish);
      }
      doc.documentElement.classList.add('cn-native-portal');
      doc.body.classList.add('cn-native-portal');

      // Text-based fallback handles legacy banner markup without hiding unrelated
      // finance, timetable or academic cards.
      const candidates = Array.from(doc.querySelectorAll('body *')).filter(el => {
        if (el.children.length > 5) return false;
        const text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
        return text.length < 220 && /Campus Nexus App/i.test(text) &&
          /Access your portal from the Android app/i.test(text) && /Get App/i.test(text);
      });
      candidates.forEach(el => {
        let node = el;
        for (let depth = 0; depth < 5 && node.parentElement; depth++, node = node.parentElement) {
          const rect = node.getBoundingClientRect();
          if (rect.width > 220 && rect.height > 45 && rect.height < 260) {
            node.style.setProperty('display', 'none', 'important');
            node.setAttribute('data-cn-native-hidden-promo', '1');
            break;
          }
        }
      });
    } catch (error) {
      console.debug('[Campus Nexus] Embedded portal polish unavailable:', error);
    }
  }

  const portalFrame = document.getElementById('cn-portal-frame');
  if (portalFrame) {
    portalFrame.addEventListener('load', function () {
      cleanEmbeddedPortal(portalFrame);
      // Some portal widgets render after the initial document load.
      window.setTimeout(function () { cleanEmbeddedPortal(portalFrame); }, 900);
      window.setTimeout(function () { cleanEmbeddedPortal(portalFrame); }, 2600);
    });
    if (portalFrame.contentDocument && portalFrame.contentDocument.readyState === 'complete') {
      cleanEmbeddedPortal(portalFrame);
    }
  }

  // Make native viewport/safe areas predictable across Android cut-outs.
  const style = document.createElement('style');
  style.id = 'cn-native-runtime-style';
  style.textContent = [
    'html.cn-native-runtime{height:100%;overscroll-behavior-y:none;-webkit-text-size-adjust:100%}',
    'body.cn-native-runtime{min-height:100dvh;padding-bottom:env(safe-area-inset-bottom);overscroll-behavior-y:contain;-webkit-tap-highlight-color:transparent}',
    'body.cn-native-runtime input,body.cn-native-runtime textarea,body.cn-native-runtime select{font-size:16px}',
    'body.cn-native-runtime button,body.cn-native-runtime [role=button],body.cn-native-runtime a{-webkit-touch-callout:none}',
    'body.cn-native-runtime.cn-native-keyboard-open{scroll-padding-bottom:38vh}',
    'body.cn-native-runtime :focus-visible{outline:2px solid #38bdf8;outline-offset:2px}',
    '@media(prefers-reduced-motion:reduce){body.cn-native-runtime *{scroll-behavior:auto!important;animation-duration:.01ms!important;transition-duration:.01ms!important}}'
  ].join('');
  document.head.appendChild(style);
})();
