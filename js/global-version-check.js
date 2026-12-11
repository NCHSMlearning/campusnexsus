/* Campus Nexus — deployment version gate.
 * Mandatory before a new exam sitting; never automatically reload an active sitting.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var pageBuild = script && script.getAttribute('data-build');
  if (!pageBuild) {
    var stamped = document.querySelector('script[data-build][src*="global-version-check.js"]');
    pageBuild = stamped && stamped.getAttribute('data-build');
  }
  if (!pageBuild) {
    console.warn('[Campus Nexus] Version gate has no embedded page build ID.');
    return;
  }
  var manifestUrl = '/site-version.json';
  var bannerId = 'cn-global-version-update';
  var checking = false;
  var latestBuild = null;
  var mismatch = false;
  var dismissedNoticeKey = null;
  var noticeKeyPrefix = 'cn-update-notice-dismissed:';
  var isExamPage = /\/(?:exam(?:\.html)?\/?)$/.test(window.location.pathname);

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
      '<span><strong>Campus Nexus has been updated</strong><small id="cn-global-update-message"></small></span></div>' +
      '<button type="button" id="cn-global-update-reload">Reload page</button>' +
      '<button type="button" id="cn-global-update-dismiss" aria-label="Dismiss update notice">×</button>';
    var style = document.createElement('style');
    style.textContent =
      '#' + bannerId + '{position:fixed;z-index:2147483646;top:14px;left:50%;transform:translateX(-50%);width:min(680px,calc(100% - 24px));display:flex;align-items:center;gap:14px;padding:14px 15px;border:1px solid #9bc9e8;border-radius:15px;background:#f0f8ff;color:#123b59;box-shadow:0 14px 42px rgba(0,25,50,.24);font:600 13px/1.45 Inter,Arial,sans-serif;box-sizing:border-box}' +
      '#' + bannerId + ' *{box-sizing:border-box}#' + bannerId + ' .cn-global-update-copy{display:flex;align-items:center;gap:11px;flex:1;min-width:0}' +
      '#' + bannerId + ' .cn-global-update-icon{width:36px;height:36px;flex:0 0 36px;display:grid;place-items:center;border-radius:11px;background:#dcefff;color:#0879d1;font-size:23px;font-weight:800}' +
      '#' + bannerId + ' strong{display:block;font-size:13px}#' + bannerId + ' small{display:block;margin-top:3px;color:#46627a;font-size:11px;font-weight:500}' +
      '#' + bannerId + ' button{border:0;border-radius:9px;padding:10px 13px;background:#0879d1;color:#fff;font:800 12px Inter,Arial,sans-serif;white-space:nowrap;cursor:pointer}' +
      '#' + bannerId + ' button:disabled{opacity:.55;cursor:not-allowed}#' + bannerId + ' #cn-global-update-dismiss{padding:5px 8px;background:transparent;color:#52718b;font-size:21px}' +
      '@media(max-width:520px){#' + bannerId + '{align-items:flex-start;flex-wrap:wrap;gap:9px;padding:12px}#' + bannerId + ' .cn-global-update-copy{flex-basis:100%}#' + bannerId + ' #cn-global-update-reload{flex:1}#' + bannerId + ' #cn-global-update-dismiss{position:absolute;right:8px;top:7px}}';
    document.head.appendChild(style);
    (document.body || document.documentElement).appendChild(banner);
    banner.querySelector('#cn-global-update-reload').addEventListener('click', function () {
      if (examIsActive()) {
        banner.querySelector('#cn-global-update-message').textContent =
          'For exam safety, finish or submit your current examination before reloading.';
        return;
      }
      forceReload(latestBuild || 'latest', true);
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

  function forceReload(build, allowRetry) {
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
    var target = new URL(window.location.href);
    target.searchParams.set('cn_force_update', String(build));
    target.searchParams.set('cn_reload_at', String(Date.now()));
    window.location.replace(target.toString());
    return false;
  }

  function announceUpdate(build) {
    // Never announce an empty/invalid manifest or a build that matches this page.
    if (typeof build !== 'string' || !build.trim()) return;
    build = build.trim();
    if (build === pageBuild) {
      mismatch = false;
      latestBuild = build;
      return;
    }
    latestBuild = build;
    mismatch = true;

    // Ordinary pages show one notice per genuinely new deployment. Dismissing
    // it suppresses repeats across polling cycles, reloads, and browser sessions.
    // Exam pages retain their mandatory pre-sitting version gate.
    var dismissedKey = noticeKeyPrefix + pageBuild + ':' + build;
    if (!isExamPage) {
      try {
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
      message.textContent = 'A newer version is available. Reload this page to use the latest Campus Nexus release.';
      reload.textContent = 'Reload page';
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
      return false;
    } finally { checking = false; }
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
    // Check immediately, then poll infrequently. Focus/visibility events provide
    // an immediate check when a user returns to an open tab.
    checkForUpdate();
    window.setInterval(checkForUpdate, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') checkForUpdate();
    });
    window.addEventListener('focus', checkForUpdate);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', checkForUpdate);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else { start(); }
})();
