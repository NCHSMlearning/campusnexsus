/* Campus Nexus — global deployment version monitor.
 * Injected into every HTML page by the Pages deployment workflow.
 * A deployment build mismatch prompts the user to reload the current page.
 */
(function () {
  'use strict';

  var currentScript = document.currentScript;
  var pageBuild = currentScript && currentScript.getAttribute('data-build');
  if (!pageBuild) return;

  var manifestUrl = '/site-version.json';
  var bannerId = 'cn-global-version-update';
  var checking = false;
  var updateAvailable = false;

  function examIsActive() {
    try {
      return !!(
        (typeof AppState !== 'undefined' &&
          (AppState.examStarted || AppState.isExamActive || AppState.isSubmitting)) ||
        document.documentElement.classList.contains('cn-exam-in-progress')
      );
    } catch (_) {
      return false;
    }
  }

  function ensureBanner() {
    var existing = document.getElementById(bannerId);
    if (existing) return existing;

    var banner = document.createElement('section');
    banner.id = bannerId;
    banner.setAttribute('role', 'alert');
    banner.setAttribute('aria-live', 'assertive');
    banner.innerHTML =
      '<div class="cn-global-update-copy">' +
        '<span class="cn-global-update-icon" aria-hidden="true">↻</span>' +
        '<span><strong>Campus Nexus has been updated</strong>' +
        '<small id="cn-global-update-message">A newer version is available. Reload this page to continue with the latest version.</small></span>' +
      '</div>' +
      '<button type="button" id="cn-global-update-reload">Reload page</button>' +
      '<button type="button" id="cn-global-update-dismiss" aria-label="Dismiss update notice">×</button>';

    var style = document.createElement('style');
    style.textContent =
      '#' + bannerId + '{position:fixed;z-index:2147483646;top:14px;left:50%;transform:translateX(-50%);width:min(680px,calc(100% - 24px));display:flex;align-items:center;gap:14px;padding:14px 15px;border:1px solid #9bc9e8;border-radius:15px;background:#f0f8ff;color:#123b59;box-shadow:0 14px 42px rgba(0,25,50,.24);font:600 13px/1.45 Inter,Arial,sans-serif;box-sizing:border-box}' +
      '#' + bannerId + ' *{box-sizing:border-box}' +
      '#' + bannerId + ' .cn-global-update-copy{display:flex;align-items:center;gap:11px;flex:1;min-width:0}' +
      '#' + bannerId + ' .cn-global-update-icon{width:36px;height:36px;flex:0 0 36px;display:grid;place-items:center;border-radius:11px;background:#dcefff;color:#0879d1;font-size:23px;font-weight:800}' +
      '#' + bannerId + ' strong{display:block;font-size:13px}' +
      '#' + bannerId + ' small{display:block;margin-top:3px;color:#46627a;font-size:11px;font-weight:500}' +
      '#' + bannerId + ' button{border:0;border-radius:9px;padding:10px 13px;background:#0879d1;color:#fff;font:800 12px Inter,Arial,sans-serif;white-space:nowrap;cursor:pointer}' +
      '#' + bannerId + ' button:disabled{opacity:.55;cursor:not-allowed}' +
      '#' + bannerId + ' #cn-global-update-dismiss{padding:5px 8px;background:transparent;color:#52718b;font-size:21px}' +
      '@media(max-width:520px){#' + bannerId + '{align-items:flex-start;flex-wrap:wrap;gap:9px;padding:12px}#' + bannerId + ' .cn-global-update-copy{flex-basis:100%}#' + bannerId + ' #cn-global-update-reload{flex:1}#' + bannerId + ' #cn-global-update-dismiss{position:absolute;right:8px;top:7px}}';
    document.head.appendChild(style);
    (document.body || document.documentElement).appendChild(banner);

    banner.querySelector('#cn-global-update-reload').addEventListener('click', function () {
      if (examIsActive()) {
        var message = banner.querySelector('#cn-global-update-message');
        message.textContent = 'For exam safety, finish or submit your current examination before reloading.';
        return;
      }
      window.location.reload();
    });
    banner.querySelector('#cn-global-update-dismiss').addEventListener('click', function () {
      banner.remove();
    });
    return banner;
  }

  function announceUpdate(latestBuild) {
    if (!latestBuild || latestBuild === pageBuild) return;
    updateAvailable = true;
    var banner = ensureBanner();
    var message = banner.querySelector('#cn-global-update-message');
    var reload = banner.querySelector('#cn-global-update-reload');
    if (examIsActive()) {
      message.textContent = 'A newer version is ready. Finish or submit your current examination before reloading.';
      reload.textContent = 'Reload after exam';
    } else {
      message.textContent = 'A newer version is available. Reload this page to use the latest Campus Nexus release.';
      reload.textContent = 'Reload page';
    }
  }

  async function checkForUpdate() {
    if (checking || document.visibilityState === 'hidden') return;
    checking = true;
    try {
      var response = await fetch(manifestUrl + '?check=' + Date.now(), {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'Cache-Control': 'no-cache' }
      });
      if (!response.ok) return;
      var manifest = await response.json();
      announceUpdate(manifest && manifest.build);
    } catch (error) {
      console.warn('[Campus Nexus] Global version check unavailable:', error);
    } finally {
      checking = false;
    }
  }

  function start() {
    checkForUpdate();
    window.setInterval(checkForUpdate, 60000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') checkForUpdate();
    });
    window.addEventListener('focus', checkForUpdate);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        checkForUpdate();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
