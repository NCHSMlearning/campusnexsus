/* Campus Nexus — deployment version gate.
 * Mandatory before a new exam sitting; never automatically reload an active sitting.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var pageBuild = script && script.getAttribute('data-build');
  if (!pageBuild) {
    var stamped = document.querySelector('script[data-build][src*="global-version-check.js"]') ||
      document.querySelector('script[src*="global-version-check.js"]');
    pageBuild = stamped && stamped.getAttribute('data-build');
    // Older/generated dashboard HTML may have the build stamped only in the
    // script query string. Use it as a safe fallback instead of silently
    // disabling the global update detector on that page.
    if (!pageBuild && stamped) {
      try { pageBuild = new URL(stamped.src, window.location.href).searchParams.get('v'); } catch (_) {}
    }
  }
  if (!pageBuild) {
    console.error('[Campus Nexus] Global update detection is disabled: page build ID is missing.');
    return;
  }
  // The global website updater must compare against the deployment manifest.
  // /version.json is reserved for the Secure Examination release gate and can
  // carry a different build ID, which otherwise causes endless false updates.
  var manifestUrl = '/site-version.json';
  var bannerId = 'cn-global-version-update';
  var checking = false;
  var latestBuild = null;
  var mismatch = false;
  var dismissedNoticeKey = null;
  var noticeKeyPrefix = 'cn-update-notice-dismissed:';
  var isExamPage = /\/(?:exam(?:\.html)?\/?)$/.test(window.location.pathname);
  var isStudentPortalPage = /^\/(?:student(?:\/|$)|platform\/student(?:\.html|\/|$))/.test(window.location.pathname);

  function examIsActive() {
    try {
      return !!(
        (typeof AppState !== 'undefined' &&
          (AppState.isExamActive || AppState.examStarted || AppState.isSubmitting)) ||
        document.documentElement.classList.contains('cn-exam-in-progress')
      );
    } catch (_) { return false; }
  }

  function ensureBanner() {
    var banner = document.getElementById(bannerId);
    if (banner) return banner;
    banner = document.createElement('section');
    banner.id = bannerId;
    banner.setAttribute('role', 'alert');
    banner.setAttribute('aria-live', 'assertive');
    banner.innerHTML =
      '<div class="cn-global-update-copy"><span class="cn-global-update-icon" aria-hidden="true">↻</span>' +
      '<span class="cn-global-update-text"><strong><span class="cn-update-dot" aria-hidden="true"></span> Update available</strong><small id="cn-global-update-message"></small><button type="button" class="cn-update-details-toggle" id="cn-update-details-toggle" aria-expanded="false">What\'s new ▾</button><div id="cn-update-details" hidden></div></span></div>' +
      '<button type="button" id="cn-global-update-reload">Update now</button>' +
      '<button type="button" id="cn-global-update-dismiss" aria-label="Dismiss update notice">×</button>';
    var style = document.createElement('style');
    style.textContent =
      '#' + bannerId + '{position:fixed;z-index:2147483646;top:72px;right:16px;left:auto;transform:none;width:min(520px,calc(100% - 24px));display:flex;align-items:center;gap:9px;padding:9px 10px;border:1px solid #a9cfea;border-radius:12px;background:rgba(244,249,255,.97);color:#173d5a;box-shadow:0 8px 26px rgba(0,25,50,.16);font:600 12px/1.35 Inter,Arial,sans-serif;box-sizing:border-box;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}' +
      '#' + bannerId + ' *{box-sizing:border-box}#' + bannerId + ' .cn-global-update-copy{display:flex;align-items:center;gap:8px;flex:1;min-width:0}' +
      '#' + bannerId + ' .cn-global-update-icon{width:28px;height:28px;flex:0 0 28px;display:grid;place-items:center;border-radius:9px;background:#e2f1ff;color:#0879d1;font-size:18px;font-weight:800}' +
      '#' + bannerId + ' .cn-global-update-text{min-width:0}#' + bannerId + ' .cn-update-details-toggle{display:block;margin:5px 0 0;padding:0;background:transparent;color:#0879d1;font-size:10px;font-weight:800}#' + bannerId + ' #cn-update-details{margin-top:6px;max-height:180px;overflow:auto;color:#34536a;font-size:11px;font-weight:500}#' + bannerId + ' #cn-update-details ul{margin:4px 0 0;padding-left:16px}#' + bannerId + ' #cn-update-details li{margin:3px 0}#' + bannerId + ' strong{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800}#' + bannerId + ' small{display:block;margin-top:2px;color:#587187;font-size:10px;font-weight:500;line-height:1.35}' +
      '#' + bannerId + ' .cn-update-dot{width:7px;height:7px;display:inline-block;border-radius:50%;background:#0b9b67;box-shadow:0 0 0 3px rgba(11,155,103,.12)}' +
      '#' + bannerId + ' button{border:0;border-radius:8px;padding:8px 10px;background:#0879d1;color:#fff;font:800 11px Inter,Arial,sans-serif;white-space:nowrap;cursor:pointer}' +
      '#' + bannerId + ' button:disabled{opacity:.55;cursor:not-allowed}#' + bannerId + ' #cn-global-update-dismiss{padding:3px 5px;background:transparent;color:#668096;font-size:18px}' +
      '@media(max-width:520px){#' + bannerId + '{top:64px;right:8px;width:calc(100% - 16px);gap:7px;padding:8px}#' + bannerId + ' .cn-global-update-copy{gap:7px}#' + bannerId + ' #cn-global-update-reload{padding:8px 9px}}';
    document.head.appendChild(style);
    (document.body || document.documentElement).appendChild(banner);
    banner.querySelector('#cn-update-details-toggle').addEventListener('click', function () {
      var details = banner.querySelector('#cn-update-details');
      var opening = details.hidden;
      details.hidden = !opening;
      this.setAttribute('aria-expanded', opening ? 'true' : 'false');
      this.textContent = opening ? 'Hide release notes ▴' : "What's new ▾";
      if (opening && !details.dataset.loaded) loadReleaseNotes(details);
    });
    banner.querySelector('#cn-global-update-reload').addEventListener('click', function () {
      if (examIsActive()) {
        banner.querySelector('#cn-global-update-message').textContent =
          'For exam safety, finish or submit your current examination before reloading.';
        return;
      }
      var button = this;
      var build = latestBuild || 'latest';
      var message = banner.querySelector('#cn-global-update-message');
      // One acceptance per deployment, shared by every dashboard/module/tab.
      // A single click clears the old app caches and reloads the current page.
      try { localStorage.setItem('cn-update-accepted:' + String(build), '1'); } catch (_) {}
      button.disabled = true;
      button.textContent = 'Updating…';
      message.textContent = 'Applying this Campus Nexus update across the platform…';
      forceReload(build, true).catch(function (error) {
        console.error('[Campus Nexus] Update reload failed:', error);
        try { localStorage.removeItem('cn-update-accepted:' + String(build)); } catch (_) {}
        button.disabled = false;
        button.textContent = 'Retry update';
        message.textContent = 'The update could not be applied. Check your connection and try again.';
      });
    });
    banner.querySelector('#cn-global-update-dismiss').addEventListener('click', function () {
      if (isExamPage && mismatch && !examIsActive()) return;
      // Remember dismissal for this exact page-build -> deployed-build pair.
      // A later deployment has a different key and will still be announced.
      if (latestBuild) {
        try { localStorage.setItem(noticeKeyPrefix + pageBuild + ':' + latestBuild, '1'); } catch (_) {}
      }
      dismissedNoticeKey = noticeKeyPrefix + pageBuild + ':' + latestBuild;
      banner.remove();
    });
    return banner;
  }

  async function forceReload(build, allowRetry) {
    var key = 'cn-version-reload:' + String(build);
    try {
      if (!allowRetry && sessionStorage.getItem(key) === '1') {
        var existing = ensureBanner();
        existing.querySelector('#cn-global-update-message').textContent =
          'The latest release is not yet available from this server. Recheck your connection and try again.';
        existing.querySelector('#cn-global-update-reload').textContent = 'Retry reload';
        return false;
      }
      sessionStorage.setItem(key, '1');
    } catch (_) {}

    // Remove stale Campus Nexus CacheStorage entries before navigating to the
    // freshly deployed page. The deployment workflow also versions sw.js on
    // every commit, so the new worker activates and retires old app caches.
    try {
      if ('caches' in window) {
        var cacheNames = await caches.keys();
        await Promise.all(cacheNames
          .filter(function (name) { return /^campusnexus/i.test(name); })
          .map(function (name) { return caches.delete(name); }));
      }
    } catch (cacheError) {
      console.warn('[Campus Nexus] Could not clear an old application cache:', cacheError);
    }

    var target = new URL(window.location.href);
    target.searchParams.set('cn_force_update', String(build));
    target.searchParams.set('cn_reload_at', String(Date.now()));
    window.location.replace(target.toString());
    return false;
  }

  async function loadReleaseNotes(container) {
    container.textContent = 'Loading release notes…';
    try {
      var response = await fetch('/site-version.json?notes=' + Date.now(), {cache:'no-store',credentials:'same-origin'});
      if (!response.ok) throw new Error('Release notes unavailable');
      var data = await response.json();
      container.textContent = '';
      var meta = document.createElement('div');
      meta.textContent = 'Version ' + String(data.build || '').slice(0, 12) + (data.updated ? ' · ' + new Date(data.updated).toLocaleString() : '');
      container.appendChild(meta);
      var list = document.createElement('ul');
      (Array.isArray(data.changes) ? data.changes : []).forEach(function (change) {
        var item = document.createElement('li');
        item.textContent = change;
        list.appendChild(item);
      });
      if (!list.children.length) {
        var item = document.createElement('li');
        item.textContent = 'Platform improvements and maintenance updates.';
        list.appendChild(item);
      }
      container.appendChild(list);
      container.dataset.loaded = '1';
    } catch (error) {
      container.textContent = 'Release details could not be loaded. Please try again shortly.';
    }
  }

  function announceUpdate(build) {
    // Never announce an empty/invalid manifest or a build that matches this page.
    if (typeof build !== 'string' || !build.trim()) return;
    build = build.trim();
    if (build === pageBuild) {
      mismatch = false;
      latestBuild = build;
      // A successful version check is authoritative: never leave a stale
      // update notice visible after this page has reached the deployed build.
      var staleBanner = document.getElementById(bannerId);
      if (staleBanner) staleBanner.remove();
      dismissedNoticeKey = null;
      return;
    }
    latestBuild = build;
    mismatch = true;

    // Student portal pages update themselves when a new deployment is live.
    // Never interrupt an active examination; the existing exam gate remains in control.
    if (isStudentPortalPage && !examIsActive()) {
      forceReload(build);
      return;
    }

    // Ordinary pages show one notice per genuinely new deployment. Dismissing
    // it suppresses repeats across polling cycles, reloads, and browser sessions.
    // Exam pages retain their mandatory pre-sitting version gate.
    var dismissedKey = noticeKeyPrefix + pageBuild + ':' + build;
    if (!isExamPage) {
      try {
        // Once a user accepts a manual update, do not ask again on every
        // dashboard or feature page for this same deployment.
        if (localStorage.getItem('cn-update-accepted:' + build) === '1') {
          var acceptedBanner = document.getElementById(bannerId);
          if (acceptedBanner) acceptedBanner.remove();
          return;
        }
        if (localStorage.getItem(dismissedKey) === '1') {
          dismissedNoticeKey = dismissedKey;
          return;
        }
      } catch (_) {}
      if (dismissedNoticeKey === dismissedKey) return;
    }

    var banner = ensureBanner();
    var message = banner.querySelector('#cn-global-update-message');
    var reload = banner.querySelector('#cn-global-update-reload');
    if (examIsActive()) {
      message.textContent = 'A newer version is ready. Your current examination will not be interrupted. Finish or submit before updating.';
      reload.textContent = 'Reload after exam';
    } else if (isExamPage) {
      message.textContent = 'A newer examination page and exam script are available. Updating is required before you can start a new sitting.';
      reload.textContent = 'Update examination now';
      forceReload(latestBuild);
    } else {
      message.textContent = 'A new Campus Nexus update is ready. Refresh to load the latest dashboard and features.';
      reload.textContent = 'Update dashboard';
    }
  }

  async function readLatestBuild() {
    var response = await fetch(manifestUrl + '?check=' + Date.now(), {
      cache: 'no-store', credentials: 'same-origin',
      headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
    });
    if (!response.ok) throw new Error('Version manifest returned HTTP ' + response.status);
    var manifest = await response.json();
    if (!manifest || typeof manifest.build !== 'string' || !manifest.build.trim()) {
      throw new Error('Version manifest has no valid build identifier.');
    }
    return manifest.build.trim();
  }

  async function checkForUpdate() {
    if (checking || document.visibilityState === 'hidden') return !mismatch;
    checking = true;
    try {
      var build = await readLatestBuild();
      announceUpdate(build);
      return build === pageBuild;
    } catch (error) {
      console.warn('[Campus Nexus] Version check unavailable:', error);
      updateCheckControl('error');
      return false;
    } finally {
      checking = false;
      lastCheckedAt = new Date();
      if (latestBuild === pageBuild) updateCheckControl('current');
      else if (mismatch) updateCheckControl('available');
      else updateCheckControl('error');
    }
  }

  // A permanent manual control makes version status discoverable even
  // when the page is already current and no update banner is required.
  var checkControlId = 'cn-global-update-check-control';
  var lastCheckedAt = null;
  function updateCheckControl(state) {
    var root = document.getElementById(checkControlId);
    if (!root) return;
    var button = root.querySelector('button');
    var status = root.querySelector('[data-status]');
    if (state === 'checking') {
      button.disabled = true;
      button.textContent = '↻ Checking…';
      status.textContent = 'Checking deployment version';
    } else {
      button.disabled = false;
      button.textContent = '↻ Check for updates';
      if (state === 'current') status.textContent = 'Up to date';
      else if (state === 'available') status.textContent = 'Update available';
      else status.textContent = 'Could not check';
    }
    if (lastCheckedAt) {
      var stamp = lastCheckedAt.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
      root.title = 'Last checked: ' + stamp;
      status.setAttribute('aria-label', status.textContent + '. Last checked at ' + stamp);
    }
  }
  function ensureCheckControl() {
    if (document.getElementById(checkControlId)) return;
    var root = document.createElement('div');
    root.id = checkControlId;
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'Campus Nexus update status');
    root.innerHTML = '<button type="button">↻ Check for updates</button><span data-status aria-live="polite">Checking version…</span>';
    var style = document.createElement('style');
    style.textContent =
      '#' + checkControlId + '{position:fixed;z-index:2147483645;right:14px;bottom:14px;display:flex;align-items:center;gap:9px;padding:7px 9px;border:1px solid #cbd5e1;border-radius:999px;background:rgba(255,255,255,.97);box-shadow:0 4px 18px rgba(15,23,42,.16);font:600 11px/1.2 Inter,Arial,sans-serif;color:#334155;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}' +
      '#' + checkControlId + ' button{border:0;border-radius:999px;padding:8px 11px;background:#0b659e;color:#fff;font:800 11px Inter,Arial,sans-serif;cursor:pointer;white-space:nowrap}' +
      '#' + checkControlId + ' button:disabled{opacity:.6;cursor:wait}' +
      '#' + checkControlId + ' [data-status]{font-size:10px;color:#526579;white-space:nowrap}' +
      '@media(max-width:520px){#' + checkControlId + '{right:8px;bottom:8px;gap:6px;padding:6px}#' + checkControlId + ' button{padding:8px 9px}#' + checkControlId + ' [data-status]{max-width:95px;overflow:hidden;text-overflow:ellipsis}}';
    document.head.appendChild(style);
    (document.body || document.documentElement).appendChild(root);
    root.querySelector('button').addEventListener('click', async function () {
      updateCheckControl('checking');
      await checkForUpdate();
      if (!lastCheckedAt) updateCheckControl('error');
      else updateCheckControl(mismatch ? 'available' : (latestBuild === pageBuild ? 'current' : 'error'));
    });
  }

  async function ensureCurrent() {
    if (examIsActive()) return true;
    try {
      var build = await readLatestBuild();
      if (build === pageBuild) {
        mismatch = false;
        latestBuild = build;
        return true;
      }
      announceUpdate(build);
      return false;
    } catch (error) {
      console.error('[Campus Nexus] Cannot verify examination version:', error);
      var banner = ensureBanner();
      banner.querySelector('strong').textContent = 'Unable to verify examination version';
      banner.querySelector('#cn-global-update-message').textContent =
        'Connect to the internet and retry the version check before starting. No exam attempt has been started.';
      var retry = banner.querySelector('#cn-global-update-reload');
      retry.textContent = 'Retry version check';
      retry.onclick = async function () {
        retry.disabled = true;
        var current = await ensureCurrent();
        if (current) retry.textContent = 'Verified';
        else retry.disabled = false;
      };
      return false;
    }
  }

  window.CNVersionGate = {
    pageBuild: pageBuild,
    ensureCurrent: ensureCurrent,
    checkNow: checkForUpdate,
    hasUpdate: function () { return mismatch; },
    latestBuild: function () { return latestBuild; }
  };

  function start() {
    // Keep a permanent manual version-check control visible on every portal.
    ensureCheckControl();
    // Check immediately, then poll infrequently. Focus/visibility events provide
    // an immediate check when a user returns to an open tab.
    checkForUpdate();
    // Check frequently enough that an already-open dashboard sees a release
    // promptly, and recheck whenever the user returns to the tab or reconnects.
    window.setInterval(checkForUpdate, 60 * 1000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') checkForUpdate();
    });
    window.addEventListener('focus', checkForUpdate);
    window.addEventListener('pageshow', checkForUpdate);
    window.addEventListener('online', checkForUpdate);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', checkForUpdate);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else { start(); }
})();
