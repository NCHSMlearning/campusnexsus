/* Adds a "Head of Department" menu item for active HOD-role profiles (lecturer portal),
   and "Heads of Department" for Institution Administrators. */
(function () {
  'use strict';
  const URL_BASE = 'https://irahplkvocaakjxuisto.supabase.co';
  const KEY = 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';
  let tries = 0;

  function token() {
    try {
      const s = JSON.parse(localStorage.getItem('sb-irahplkvocaakjxuisto-auth-token') || 'null');
      return s && s.access_token && s.expires_at * 1000 > Date.now() ? s.access_token : null;
    } catch (e) { return null; }
  }

  function go(el) {
    el.addEventListener('click', event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      location.href = '/platform/hod';
    }, true);
    return el;
  }

  function addLink(me) {
    if (document.getElementById('hodLink')) return;
    const lecturerNav = document.getElementById('mainNav');
    const adminNav = document.getElementById('iaNav');
    if (lecturerNav && me.hod) {
      const item = document.createElement('li');
      const list = lecturerNav.matches('ul') ? lecturerNav : lecturerNav.querySelector('ul') || lecturerNav;
      item.innerHTML = '<a href="/platform/hod" id="hodLink"><i class="fas fa-user-tie"></i> <span>Head of Department</span></a>';
      go(item.firstChild);
      list.append(item);
    } else if (adminNav && me.admin) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'hodLink';
      button.className = 'ia-nav-item';
      button.innerHTML = '<i class="fas fa-user-tie"></i><span>Heads of Department</span>';
      const staff = adminNav.querySelector('[data-view="staff"]');
      if (staff) staff.after(go(button)); else adminNav.append(go(button));
    }
  }

  async function check() {
    const access = token();
    if (!access) { if (++tries < 20) setTimeout(check, 1500); return; }
    try {
      const response = await fetch(URL_BASE + '/rest/v1/rpc/hod_me', {
        method: 'POST',
        headers: { apikey: KEY, Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
        body: '{}'
      });
      if (response.ok) addLink(await response.json());
    } catch (e) { /* The menu item is optional; the portal carries on without it. */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check);
  else check();
})();
