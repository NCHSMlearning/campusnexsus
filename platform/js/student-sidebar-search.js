// CAMPUS NEXUS STUDENT SIDEBAR SEARCH — mobile-safe, non-blocking navigation
(function () {
  'use strict';
  function initSidebarSearch() {
    var input = document.getElementById('sidebarPortalSearch');
    var clear = document.getElementById('sidebarSearchClear');
    var results = document.getElementById('sidebarSearchResults');
    var empty = document.getElementById('sidebarSearchEmpty');
    var nav = document.querySelector('.sidebar-nav-premium');
    if (!input || !clear || !results || !empty || !nav || input.dataset.cnSearchBound === '1') return;
    input.dataset.cnSearchBound = '1';

    var cachedItems = [];
    var debounceId = 0;
    function refreshItems() {
      cachedItems = Array.from(nav.querySelectorAll('a[data-tab]')).map(function (a) {
        var labelNode = a.querySelector('.nav-text');
        var label = (labelNode ? labelNode.textContent : a.textContent || '').replace(/\\s+/g, ' ').trim();
        return { element: a, label: label, tab: a.getAttribute('data-tab'), parent: a.closest('li') };
      }).filter(function (item) {
        return item.label && item.tab && !item.element.hidden &&
          item.element.dataset.cnEntitlementHidden !== 'true' &&
          item.element.getAttribute('aria-hidden') !== 'true' &&
          !(item.parent && (item.parent.hidden || item.parent.getAttribute('aria-hidden') === 'true'));
      });
    }
    function closeResults() {
      results.hidden = true;
      results.replaceChildren();
      empty.hidden = true;
    }
    function renderResults() {
      var query = input.value.trim().toLocaleLowerCase();
      clear.style.display = query ? 'grid' : 'none';
      if (!query) { closeResults(); return; }
      var matches = cachedItems.filter(function (item) {
        return item.label.toLocaleLowerCase().indexOf(query) !== -1;
      }).slice(0, 8);
      results.replaceChildren();
      empty.hidden = matches.length > 0;
      if (!matches.length) { results.hidden = true; return; }
      var fragment = document.createDocumentFragment();
      matches.forEach(function (item) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'sidebar-search-result';
        button.setAttribute('role', 'option');
        button.dataset.cnSearchTab = item.tab;
        button.textContent = item.label;
        fragment.appendChild(button);
      });
      results.appendChild(fragment);
      results.hidden = false;
    }
    function scheduleRender() {
      window.clearTimeout(debounceId);
      debounceId = window.setTimeout(renderResults, 80);
    }
    input.addEventListener('focus', function () {
      if (input.value.trim()) scheduleRender();
    });
    input.addEventListener('input', scheduleRender);
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        input.value = '';
        closeResults();
        input.blur();
      } else if (event.key === 'Enter') {
        var first = results.querySelector('[data-cn-search-tab]');
        if (first) { event.preventDefault(); first.click(); }
      }
    });
    results.addEventListener('click', function (event) {
      var button = event.target.closest('[data-cn-search-tab]');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      var tab = button.dataset.cnSearchTab;
      input.value = '';
      closeResults();
      input.blur();
      // Use the single navigation controller, then close the custom mobile drawer.
      if (typeof window.nchsmNavigateToTab === 'function') {
        window.nchsmNavigateToTab(tab);
      } else if (typeof window.showTab === 'function') {
        window.showTab(tab);
      } else {
        var link = cachedItems.find(function (item) { return item.tab === tab; });
        if (link) link.element.click();
      }
      if (typeof window.cnStudentCloseMenu === 'function') {
        window.cnStudentCloseMenu();
      }
    });
    clear.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      window.clearTimeout(debounceId);
      input.value = '';
      closeResults();
      input.focus();
    });
    document.addEventListener('click', function (event) {
      if (!event.target.closest('#sidebarSearchWrap')) closeResults();
    });
    refreshItems();
    if (window.MutationObserver) {
      var observer = new MutationObserver(function () {
        refreshItems();
        if (input.value.trim()) scheduleRender();
      });
      observer.observe(nav, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['hidden', 'aria-hidden', 'data-cn-entitlement-hidden']
      });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initSidebarSearch, { once: true });
  else initSidebarSearch();
  document.addEventListener('appReady', initSidebarSearch);
})();

// NCHSM SIDEBAR FOOTER CONTROLS — surgical HTML enhancement
(function () {
  'use strict';

  function getSupabaseClient() {
    const candidates = [
      window.sb,
      window.supabaseClient,
      window.db && window.db.supabase,
      window.NCHSMLogin && window.NCHSMLogin.supabase
    ];
    return candidates.find(c => c && typeof c.from === 'function' && c.auth && typeof c.auth.signOut === 'function') || null;
  }

  const applyPortalTheme = window.setTheme || function (theme) {
    const dark = theme === 'dark' || theme === 'dark-mode';
    document.body.classList.toggle('dark-mode', dark);
    document.body.setAttribute('data-theme', dark ? 'dark' : 'purple');
    try { localStorage.setItem('nchsm_theme', dark ? 'dark' : 'purple'); } catch (_) {}
  };

  function initSidebarFooterControls() {
    const refresh = document.getElementById('sidebarRefreshBtn');
    const theme = document.getElementById('sidebarThemeBtn');
    const logout = document.getElementById('sidebarLogoutBtn');
    if (!refresh || !theme || !logout || refresh.dataset.nchsmBound === '1') return;

    refresh.dataset.nchsmBound = '1';
    theme.dataset.nchsmBound = '1';
    logout.dataset.nchsmBound = '1';

    theme.addEventListener('click', function (e) {
      e.preventDefault();
      applyPortalTheme(document.body.classList.contains('dark-mode') ? 'purple' : 'dark');
    });

    refresh.addEventListener('click', async function (e) {
      e.preventDefault();
      const old = refresh.innerHTML;
      refresh.disabled = true;
      refresh.innerHTML = '<i class="fas fa-sync-alt fa-spin" aria-hidden="true"></i>';
      try {
        if (typeof window.refreshDashboard === 'function') {
          await window.refreshDashboard(true);
        } else if (window.dashboardModule && typeof window.dashboardModule.refreshAll === 'function') {
          await window.dashboardModule.refreshAll();
        } else {
          window.location.reload();
          return;
        }
      } catch (err) {
        console.warn('Dashboard refresh failed:', err);
        window.location.reload();
        return;
      } finally {
        refresh.disabled = false;
        refresh.innerHTML = old;
      }
    });

    logout.addEventListener('click', async function (e) {
      e.preventDefault();
      const proceed = async function () {
        logout.disabled = true;
        const candidates = [
          getSupabaseClient(), window.db && window.db.supabase,
          window.NCHSMLogin && window.NCHSMLogin.supabase,
          window.sb, window.supabaseClient,
          window.supabase && typeof window.supabase.from === 'function' ? window.supabase : null
        ];
        const client = candidates.find(candidate => candidate && candidate.auth &&
          typeof candidate.auth.signOut === 'function') || null;
        try {
          if (client && typeof window.CampusNexusSecureLogout === 'function') {
            await window.CampusNexusSecureLogout(client);
          } else if (client) {
            const result = await client.auth.signOut({ scope: 'local' });
            if (result && result.error) throw result.error;
          } else {
            console.warn('Logout: no active Supabase client; clearing persisted WebView auth state.');
          }
        } catch (err) {
          console.error('Secure logout failed; using local sign-out fallback:', err);
          try {
            if (client) {
              const result = await client.auth.signOut({ scope: 'local' });
              if (result && result.error) console.error('Local sign-out failed:', result.error);
            }
          } catch (fallbackError) { console.error('Local sign-out fallback failed:', fallbackError); }
        } finally {
          try {
            const institutionContext = sessionStorage.getItem('campus_nexus_institution_context');
            sessionStorage.clear();
            if (institutionContext) sessionStorage.setItem('campus_nexus_institution_context', institutionContext);
            Object.keys(localStorage).filter(key => /^sb-.+-auth-token$/.test(key))
              .forEach(key => localStorage.removeItem(key));
            ['currentUserId','currentUserProfile','userProfile','staffSession','session_id','session_expires']
              .forEach(key => localStorage.removeItem(key));
          } catch (_) {}
          window.location.replace('/login');
        }
      };
      if (window.Swal) {
        const result = await Swal.fire({
          icon: 'question', title: 'Sign out?', text: 'You will be returned to the login page.',
          showCancelButton: true, confirmButtonText: 'Logout', cancelButtonText: 'Stay',
          confirmButtonColor: '#4C1D95'
        });
        if (result.isConfirmed) await proceed();
      } else if (confirm('Are you sure you want to logout?')) {
        await proceed();
      }
    });

    let saved = 'purple';
    try { saved = localStorage.getItem('nchsm_theme') || 'purple'; } catch (_) {}
    applyPortalTheme(saved === 'dark' ? 'dark' : 'purple');
  }

  window.nchsmApplyTheme = applyPortalTheme;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initSidebarFooterControls);
  else initSidebarFooterControls();
  document.addEventListener('appReady', initSidebarFooterControls);
  new MutationObserver(initSidebarFooterControls).observe(document.body, { childList:true, subtree:true });
})();
