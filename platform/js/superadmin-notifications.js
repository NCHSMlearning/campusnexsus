/* Campus Nexus Super Admin notifications — dependency-free toast helper. */
(function () {
  'use strict';
  if (window.__cnSuperAdminNotificationsReady) return;
  window.__cnSuperAdminNotificationsReady = true;

  const palette = {
    success: { bg: '#ecfdf5', border: '#86efac', text: '#065f46', icon: '✓' },
    error:   { bg: '#fef2f2', border: '#fca5a5', text: '#991b1b', icon: '!' },
    warning: { bg: '#fffbeb', border: '#fcd34d', text: '#92400e', icon: '!' },
    info:    { bg: '#eff6ff', border: '#93c5fd', text: '#1e40af', icon: 'i' }
  };
  let host;
  function ensureHost() {
    if (host?.isConnected) return host;
    host = document.getElementById('cnSuperAdminToastHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'cnSuperAdminToastHost';
      host.setAttribute('aria-live', 'polite');
      host.setAttribute('aria-atomic', 'false');
      host.style.cssText = 'position:fixed;top:18px;right:18px;z-index:100500;display:flex;flex-direction:column;gap:9px;width:min(390px,calc(100vw - 28px));pointer-events:none;';
      (document.body || document.documentElement).appendChild(host);
    }
    return host;
  }
  function notify(message, type) {
    const kind = palette[type] ? type : 'info';
    const p = palette[kind];
    const toast = document.createElement('div');
    toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    toast.style.cssText = 'display:flex;align-items:flex-start;gap:11px;padding:13px 15px;border:1px solid ' + p.border + ';border-radius:13px;background:' + p.bg + ';color:' + p.text + ';box-shadow:0 12px 32px rgba(15,23,42,.16);font:600 13px/1.45 system-ui,sans-serif;pointer-events:auto;opacity:0;transform:translateY(-7px);transition:opacity .18s ease,transform .18s ease;';
    const mark = document.createElement('span');
    mark.textContent = p.icon;
    mark.style.cssText = 'display:grid;place-items:center;flex:0 0 22px;width:22px;height:22px;border-radius:50%;background:rgba(15,23,42,.08);font-weight:800;';
    const text = document.createElement('span');
    text.textContent = String(message ?? '');
    text.style.cssText = 'min-width:0;overflow-wrap:anywhere;';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.style.cssText = 'margin-left:auto;padding:0 2px;border:0;background:transparent;color:inherit;font-size:20px;line-height:1;cursor:pointer;';
    toast.append(mark, text, close);
    const remove = () => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-7px)';
      setTimeout(() => toast.remove(), 200);
    };
    close.addEventListener('click', remove);
    ensureHost().appendChild(toast);
    requestAnimationFrame(() => { toast.style.opacity = '1'; toast.style.transform = 'translateY(0)'; });
    const timer = setTimeout(remove, kind === 'error' ? 6500 : 4200);
    close.addEventListener('click', () => clearTimeout(timer), { once: true });
    window.dispatchEvent(new CustomEvent('campusnexus:notification', { detail: { message: String(message ?? ''), type: kind } }));
    return toast;
  }
  window.showNotification = window.showNotification || notify;
  window.showFeedback = window.showFeedback || notify;
  window.showToast = window.showToast || notify;
  console.info('[Campus Nexus] Super Admin notification helpers ready.');
})();