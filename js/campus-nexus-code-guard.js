/* Campus Nexus global dashboard interaction guard.
 * Convenience deterrent only; never rely on client-side code to protect secrets.
 * Append ?debug=true to enable normal browser debugging for this page.
 */
(function campusNexusGlobalGuard() {
  'use strict';
  const search = (window.location && window.location.search) || '';
  const debugEnabled = new URLSearchParams(search).get('debug') === 'true';
  if (debugEnabled) {
    document.documentElement.dataset.cnDebug = 'true';
    console.info('[Campus Nexus] Debug mode enabled. Dashboard protections are bypassed.');
    return;
  }
  document.documentElement.dataset.cnGuard = 'active';
  if (!document.querySelector('script[data-cn-inactivity-timeout]')) {
    const idleScript = document.createElement('script');
    idleScript.src = '/js/campus-nexus-inactivity-timeout.js?v=20261215-institution-login-route-v4';
    idleScript.async = true;
    idleScript.dataset.cnInactivityTimeout = 'true';
    (document.head || document.documentElement).appendChild(idleScript);
  }
  const asElement = target => target instanceof Element ? target :
    (target && target.parentElement instanceof Element ? target.parentElement : null);
  const editable = target => {
    const el = asElement(target);
    return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  };
  document.addEventListener('contextmenu', event => {
    if (!editable(event.target)) event.preventDefault();
  }, true);
  document.addEventListener('dragstart', event => {
    if (!editable(event.target)) event.preventDefault();
  }, true);
  document.addEventListener('selectstart', event => {
    const target = asElement(event.target);
    if (!editable(target) && !(target && target.closest('[data-allow-select],.allow-text-selection'))) event.preventDefault();
  }, true);
  document.addEventListener('keydown', event => {
    if (editable(event.target)) return;
    const key = String(event.key || '').toLowerCase();
    const ctrl = event.ctrlKey || event.metaKey;
    const devtools = key === 'f12' || (ctrl && event.shiftKey && ['i', 'j', 'c'].includes(key));
    const sourceOrSave = ctrl && ['u', 's'].includes(key);
    if (devtools || sourceOrSave) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
})();
