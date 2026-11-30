/* Campus Nexus global dashboard interaction guard.
 * Convenience deterrent only; never rely on client-side code to protect secrets.
 * Append ?debug=true to enable normal browser debugging for this page.
 */
(function () {
  'use strict';
  // Load the shared inactivity controller on every page using this global guard.\n  // It initializes only after a Supabase-authenticated session is detected.\n  if (!document.querySelector('script[data-cn-inactivity-timeout]')) {\n    const idleScript = document.createElement('script');\n    idleScript.src = '/js/campus-nexus-inactivity-timeout.js?v=20261130-idle-5m-v1';\n    idleScript.async = true;\n    idleScript.dataset.cnInactivityTimeout = 'true';\n    document.head.appendChild(idleScript);\n  }\n  const params = new URLSearchParams(window.location.search);
  const debugEnabled = params.get('debug') === 'true';
  if (debugEnabled) {
    document.documentElement.dataset.cnDebug = 'true';
    console.info('[Campus Nexus] Debug mode enabled. Dashboard protections are bypassed.');
    return;
  }
  document.documentElement.dataset.cnGuard = 'active';
  const asElement = target => target instanceof Element ? target : (target && target.parentElement instanceof Element ? target.parentElement : null);
  const editable = target => { const el = asElement(target); return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)); };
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
    const devtools = key === 'f12' || (ctrl && event.shiftKey && ['i','j','c'].includes(key));
    const sourceOrSave = ctrl && ['u','s'].includes(key);
    if (devtools || sourceOrSave) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  // Do not intercept clicks: help (?) controls, menus, forms and accessibility
  // interactions must continue to work normally.
})();