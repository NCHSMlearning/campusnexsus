/* Campus Nexus global dashboard interaction guard.
 * Convenience deterrent only; never rely on client-side code to protect secrets.
 * Append ?debug=true to enable normal browser debugging for this page.
 */
(function campusNexusGlobalGuard() {
  'use strict';
  const search = (window.location && window.location.search) || '';
  const debugEnabled = ['true', 'truematoka'].includes(new URLSearchParams(search).get('debug'));
  if (debugEnabled) {
    document.documentElement.dataset.cnDebug = 'true';
    console.info('[Campus Nexus] Debug mode enabled. Dashboard protections are bypassed.');
    return;
  }
  document.documentElement.dataset.cnGuard = 'active';
  if (!document.querySelector('script[data-cn-inactivity-timeout]')) {
    const idleScript = document.createElement('script');
    idleScript.src = '/js/campus-nexus-inactivity-timeout.js?v=20261218-idle-60m-v1';
    idleScript.async = true;
    idleScript.dataset.cnInactivityTimeout = 'true';
    (document.head || document.documentElement).appendChild(idleScript);
  }
  function showDangerZone() {
    if (document.getElementById('cnGlobalDangerZone')) return;
    const overlay = document.createElement('div');
    overlay.id = 'cnGlobalDangerZone';
    overlay.setAttribute('role', 'alert');
    overlay.setAttribute('aria-live', 'assertive');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;background:#b00020;color:#fff;font-family:Inter,Arial,sans-serif;text-align:center;';
    const heading = document.createElement('div');
    heading.textContent = 'DANGER ZONE';
    heading.style.cssText = 'font-size:clamp(36px,9vw,68px);font-weight:900;letter-spacing:.08em;';
    overlay.appendChild(heading);
    (document.body || document.documentElement).appendChild(overlay);
    document.documentElement.style.overflow = 'hidden';
    if (document.body) document.body.style.overflow = 'hidden';
    document.title = 'DANGER ZONE | Campus Nexus';
    try {
      const events = window.__CN_PAGE_SECURITY_EVENTS__ || [];
      events.push({event:'restricted_inspection_attempt',at:new Date().toISOString()});
      window.__CN_PAGE_SECURITY_EVENTS__ = events.slice(-20);
    } catch (_) {}
  }
  const asElement = target => target instanceof Element ? target :
    (target && target.parentElement instanceof Element ? target.parentElement : null);
  const editable = target => {
    const el = asElement(target);
    return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  };
  document.addEventListener('contextmenu', event => {
    if (!editable(event.target)) { event.preventDefault(); }
  }, true);
  document.addEventListener('dragstart', event => {
    if (!editable(event.target)) event.preventDefault();
  }, true);
  document.addEventListener('selectstart', event => {
    const target = asElement(event.target);
    if (!editable(target) && !(target && target.closest('[data-allow-select],.allow-text-selection'))) event.preventDefault();
  }, true);
  ['copy', 'cut'].forEach(type => {
    document.addEventListener(type, event => {
      if (editable(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      showDangerZone();
    }, true);
  });
  document.addEventListener('keydown', event => {
    if (editable(event.target)) return;
    const key = String(event.key || '').toLowerCase();
    const ctrl = event.ctrlKey || event.metaKey;
    const devtools = key === 'f12' || (ctrl && event.shiftKey && ['i', 'j', 'c'].includes(key));
    const copyOrCut = ctrl && ['c', 'x'].includes(key);
    const sourceOrSave = ctrl && ['u', 's'].includes(key);
    if (devtools || copyOrCut || sourceOrSave) {
      event.preventDefault();
      event.stopImmediatePropagation();
      showDangerZone();
    }
  }, true);
})();
