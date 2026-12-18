/* Campus Nexus — 60-minute idle session timeout.
 * Local-session sign-out only. Active student exam runtime is deliberately exempt.
 * Supabase token refresh remains enabled; human activity resets the idle timer.
 * Background polling/heartbeats never count as human activity.
 */
(function () {
  'use strict';
  if (window.__CN_IDLE_TIMEOUT_STARTED) return;
  window.__CN_IDLE_TIMEOUT_STARTED = true;

  const IDLE_MS = 60 * 60 * 1000;
  const WARNING_MS = 30 * 1000;
  const ACTIVITY_KEY = 'cn_last_human_activity_v1';
  const path = (location.pathname || '').toLowerCase();

  // Do not interrupt a student who is inside the live examination runtime.
  if (/\/(?:exam(?:\.html)?|secure-exam-browser)(?:\/|$)/.test(path) ||
      document.documentElement.dataset.cnExamInProgress === 'true') return;

  // Login, registration and password recovery pages are not authenticated workspaces.
  if (/\/(login|examlogin|admin-login|register|registration|forgot-password)(?:\.html|\/|$)/.test(path)) return;

  let lastActivity = Date.now();
  let lastBroadcast = 0;
  let warningRoot = null;
  let warningInterval = null;
  let signingOut = false;
  let authClient = null;
  let authReady = false;

  function findAuthClient() {
    const candidates = [
      window.sb,
      window.supabaseClient,
      window.NCHSMLogin && window.NCHSMLogin.supabase,
      window.examSupabase
    ];
    return candidates.find(c => c && c.auth &&
      typeof c.auth.getSession === 'function' &&
      typeof c.auth.signOut === 'function') || null;
  }

  function getLoginTarget() {
    let target = '/login?reason=inactivity';
    if (/\/institution-admin(?:\.html|\/|$)/.test(path)) target = '/platform/login?expired=1&redirect=%2Fplatform%2Finstitution-admin';
    else if (/\/superadmin(?:\.html|\/|$)/.test(path) || /\/superadminlogin/.test(path)) target = '/platform/superadminlogin?reason=inactivity';
    else if (/\/(?:lecturerexams|adminexams|examinations\/source\/adminexams)(?:\.html|\/|$)/.test(path)) target = '/examlogin?reason=inactivity';
    const params = new URLSearchParams(location.search);
    const schoolCode = params.get('school_code') ||
      localStorage.getItem('school_code') ||
      localStorage.getItem('cn_school_code') ||
      localStorage.getItem('institution_code');
    if (schoolCode) target += '&school_code=' + encodeURIComponent(schoolCode);
    return target;
  }

  function clearWarning() {
    if (warningInterval) {
      clearInterval(warningInterval);
      warningInterval = null;
    }
    if (warningRoot) {
      warningRoot.remove();
      warningRoot = null;
    }
  }

  function resetActivity(broadcast) {
    if (signingOut) return;
    lastActivity = Date.now();
    clearWarning();
    if (broadcast && Date.now() - lastBroadcast > 1000) {
      lastBroadcast = Date.now();
      try { localStorage.setItem(ACTIVITY_KEY, String(lastActivity)); } catch (_) {}
    }
  }

  function showWarning() {
    if (warningRoot || signingOut) return;
    warningRoot = document.createElement('div');
    warningRoot.id = 'cn-idle-timeout-warning';
    warningRoot.setAttribute('role', 'alertdialog');
    warningRoot.setAttribute('aria-modal', 'true');
    warningRoot.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(10,18,32,.62);display:flex;align-items:center;justify-content:center;padding:18px;font-family:system-ui,-apple-system,Segoe UI,sans-serif';
    const panel = document.createElement('div');
    panel.style.cssText = 'width:min(440px,100%);background:#fff;color:#172033;border-radius:16px;padding:24px;box-shadow:0 24px 80px rgba(0,0,0,.3)';
    panel.innerHTML = '<div style="font-size:24px;margin-bottom:8px">⏱️</div><h2 style="font-size:20px;margin:0 0 8px">Still working?</h2><p style="margin:0 0 12px;line-height:1.5;color:#475569">For your security, your session will expire after 60 minutes of inactivity.</p><p style="font-weight:700;margin:0 0 18px">Signing out in <span id="cn-idle-countdown">30</span> seconds.</p>';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Continue working';
    button.style.cssText = 'width:100%;border:0;border-radius:10px;background:#123c63;color:#fff;padding:12px 16px;font-weight:700;font-size:15px;cursor:pointer';
    button.addEventListener('click', () => resetActivity(true));
    panel.appendChild(button);
    warningRoot.appendChild(panel);
    document.body.appendChild(warningRoot);
    const countdown = panel.querySelector('#cn-idle-countdown');
    warningInterval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((IDLE_MS - (Date.now() - lastActivity)) / 1000));
      if (countdown) countdown.textContent = String(remaining);
      if (remaining <= 0) {
        clearWarning();
        performLogout();
      }
    }, 500);
  }

  async function performLogout() {
    if (signingOut) return;
    signingOut = true;
    clearWarning();
    try {
      const client = authClient || findAuthClient();
      if (client) await client.auth.signOut({ scope: 'local' });
    } catch (error) {
      console.warn('[Campus Nexus] Idle sign-out request failed; clearing this browser session.', error);
    } finally {
      ['userProfile','currentUserId','session_id','session_expires','userEmail'].forEach(key => {
        try { localStorage.removeItem(key); } catch (_) {}
      });
      try { sessionStorage.removeItem('userProfile'); } catch (_) {}
      location.replace(getLoginTarget());
    }
  }

  const humanEvents = ['pointerdown','pointermove','mousemove','keydown','touchstart','wheel','scroll','click'];
  humanEvents.forEach(type => document.addEventListener(type, () => resetActivity(true), { passive: true, capture: true }));
  window.addEventListener('storage', event => {
    if (event.key !== ACTIVITY_KEY || !event.newValue) return;
    const timestamp = Number(event.newValue);
    if (Number.isFinite(timestamp) && timestamp > lastActivity) {
      lastActivity = timestamp;
      clearWarning();
    }
  });
  window.addEventListener('pageshow', () => {
    // A restored page starts a fresh idle window.
    resetActivity(false);
  });

  // Wait for the page's canonical Supabase client to finish initialization.
  let attempts = 0;
  const clientWait = setInterval(async () => {
    attempts += 1;
    authClient = findAuthClient();
    if (authClient && !authReady) {
      try {
        const { data, error } = await authClient.auth.getSession();
        if (!error && data && data.session) {
          authReady = true;
          resetActivity(false);
          clearInterval(clientWait);
          console.info('[Campus Nexus] 60-minute inactivity policy active.');
          return;
        }
      } catch (_) {}
    }
    if (attempts >= 30) clearInterval(clientWait);
  }, 500);

  const monitor = setInterval(() => {
    if (!authReady || signingOut) return;
    const idleFor = Date.now() - lastActivity;
    if (idleFor >= IDLE_MS) {
      clearInterval(monitor);
      performLogout();
    } else if (idleFor >= IDLE_MS - WARNING_MS) {
      showWarning();
    }
  }, 1000);
})();
