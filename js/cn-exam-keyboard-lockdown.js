/* Campus Nexus exam keyboard lockdown.
 * Browser-side deterrent only. Native OS-reserved shortcuts require Windows
 * Assigned Access / Shell Launcher policy and cannot be intercepted by a page.
 */
(function campusNexusExamKeyboardLockdown() {
  'use strict';
  if (window.__CN_EXAM_KEYBOARD_LOCKDOWN__) return;
  window.__CN_EXAM_KEYBOARD_LOCKDOWN__ = true;

  const STORAGE_KEY = 'cn_exam_keyboard_incidents_v1';
  const blockedCtrl = new Set([
    'a','c','d','e','f','g','h','j','l','n','o','p','r','s','t','u','v','w','x',
    '+','=','-','0','insert','delete','home','end','pageup','pagedown'
  ]);
  const blockedFunction = new Set(['f1','f3','f5','f6','f10','f11','f12','printscreen']);
  let active = false;
  let lastIncidentAt = 0;

  function examIsActive() {
    try {
      return !!((window.AppState && (AppState.isExamActive || AppState.isSubmitting ||
        (AppState.examStarted && !AppState.examAutoSubmitted))) ||
        document.documentElement.classList.contains('cn-exam-in-progress'));
    } catch (_) { return document.documentElement.classList.contains('cn-exam-in-progress'); }
  }
  function record(type, detail) {
    const now = Date.now();
    if (now - lastIncidentAt < 700 && type === 'keyboard_shortcut_blocked') return;
    lastIncidentAt = now;
    const entry = { type, detail: detail || {}, at: new Date(now).toISOString(),
      examId: window.AppState && AppState.examId ? String(AppState.examId) : null };
    try {
      const rows = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      rows.push(entry);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rows.slice(-100)));
    } catch (_) {}
    document.dispatchEvent(new CustomEvent('cnseb:keyboard-violation', { detail: entry }));
    console.warn('[Campus Nexus Exam Security]', entry);
  }
  function syncState() {
    const next = examIsActive();
    if (next === active) return;
    active = next;
    document.documentElement.classList.toggle('cn-exam-in-progress', active);
    if (active) record('keyboard_lockdown_activated');
    else record('keyboard_lockdown_released');
  }
  function onKeyDown(event) {
    syncState();
    if (!active) return;
    const key = String(event.key || '').toLowerCase();
    const ctrlOrMeta = event.ctrlKey || event.metaKey;
    const windowsKey = key === 'meta' || key === 'os' || key === 'super' ||
      event.code === 'MetaLeft' || event.code === 'MetaRight' ||
      event.keyCode === 91 || event.keyCode === 92 ||
      (typeof event.getModifierState === 'function' && event.getModifierState('OS'));
    const blocked = windowsKey ||
      (ctrlOrMeta && blockedCtrl.has(key)) ||
      (ctrlOrMeta && event.shiftKey && ['i','j','c','k','n','escape','tab'].includes(key)) ||
      (event.altKey && ['f4','tab','escape','space','arrowleft','arrowright','arrowup','arrowdown','f'].includes(key)) ||
      (event.metaKey && ['tab','escape','d','e','l','r','m','i','s','x','p','arrowleft','arrowright','arrowup','arrowdown','home','b','f','space'].includes(key)) ||
      blockedFunction.has(key) || (event.shiftKey && key === 'f10');
    if (!blocked) return; // Ordinary answer typing and navigation between fields remain usable.
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    record('keyboard_shortcut_blocked', {
      key, ctrl: !!event.ctrlKey, alt: !!event.altKey,
      shift: !!event.shiftKey, meta: !!event.metaKey
    });
  }
  document.addEventListener('keydown', onKeyDown, true);
  // Chromium/Edge may expose the Windows key as Meta, OS, Super, MetaLeft/
  // MetaRight, or legacy key codes 91/92. Suppress it whenever the event
  // reaches this page. Windows may consume it before the page receives it.
  document.addEventListener('keyup', function onMetaKeyUp(event) {
    syncState();
    if (!active) return;
    const key = String(event.key || '').toLowerCase();
    const windowsKey = key === 'meta' || key === 'os' || key === 'super' ||
      event.code === 'MetaLeft' || event.code === 'MetaRight' ||
      event.keyCode === 91 || event.keyCode === 92;
    if (!windowsKey) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    record('windows_key_attempt', { code: event.code || null, key });
  }, true);
  document.addEventListener('visibilitychange', () => {
    syncState();
    if (active && document.hidden) record('exam_tab_hidden');
  }, true);
  window.addEventListener('blur', () => {
    syncState();
    if (active) record('exam_window_blur');
  }, true);
  document.addEventListener('fullscreenchange', () => {
    syncState();
    if (active && !document.fullscreenElement) record('exam_fullscreen_exited');
  }, true);
  document.addEventListener('webkitfullscreenchange', () => {
    syncState();
    if (active && !document.webkitFullscreenElement) record('exam_fullscreen_exited');
  }, true);
  window.setInterval(syncState, 300);
  syncState();
})();