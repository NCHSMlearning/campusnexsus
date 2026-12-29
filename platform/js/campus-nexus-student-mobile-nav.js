(function () {
  'use strict';
  function init() {
    // Do not mount dashboard navigation over the authentication/loading screen.
    // The portal shell is present before authentication, so wait until the app
    // content is visible and the welcome loader has fully closed.
    var appRoot = document.getElementById('app-content');
    var loadingRoot = document.getElementById('loading-screen');
    function portalIsReady() {
      if (!appRoot || !document.body) return false;
      var appVisible = window.getComputedStyle(appRoot).display !== 'none' &&
        appRoot.getAttribute('aria-hidden') !== 'true';
      var loaderHidden = !loadingRoot ||
        window.getComputedStyle(loadingRoot).display === 'none' ||
        loadingRoot.hidden;
      return appVisible && loaderHidden;
    }
    if (!portalIsReady()) {
      var pendingNav = document.getElementById('cn-student-bottom-nav');
      if (pendingNav) pendingNav.remove();
      if (!window.__cnStudentNavReadyObserver && document.body) {
        var readyObserver = new MutationObserver(function () {
          if (!portalIsReady()) return;
          readyObserver.disconnect();
          window.__cnStudentNavReadyObserver = null;
          init();
        });
        window.__cnStudentNavReadyObserver = readyObserver;
        // Watch only what portalIsReady() reads. Watching the whole page forced a
        // full style recalculation on every change and froze the portal.
        [document.body, appRoot, loadingRoot].forEach(function (node) {
          if (node) readyObserver.observe(node, {attributes:true, attributeFilter:['style','class','hidden','aria-hidden']});
        });
      }
      return;
    }
    // This script is included only by the Student Portal. Avoid pathname
    // gating: redirects and trailing-slash aliases must not suppress mobile nav.
    var existingNav = document.getElementById('cn-student-bottom-nav');
    if (existingNav) existingNav.remove();
    var existingStyle = document.getElementById('cn-student-bottom-nav-style');
    if (existingStyle) existingStyle.remove();

    // Mobile dashboard presentation: preserve desktop styles and all existing data hooks.
    if (!document.getElementById('cn-student-mobile-dashboard-fix')) {
      var mobileStyle = document.createElement('style');
      mobileStyle.id = 'cn-student-mobile-dashboard-fix';
      mobileStyle.textContent = `
        @media (max-width: 767px) {
          html, body { max-width:100%; overflow-x:hidden; }
          #app-content, #main-content, .main, #dashboard, #dashboard .nchsm-dashboard {
            width:100%!important; max-width:100%!important; min-width:0!important;
            box-sizing:border-box!important;
          }
          #main-header {
            position:sticky!important; top:0!important; z-index:1100!important;
            display:flex!important; align-items:center!important; gap:8px!important;
            min-height:68px!important; padding:8px 10px!important;
            box-sizing:border-box!important;
          }
          #main-header .nchsm-header-left { flex:1 1 auto!important; min-width:0!important; gap:8px!important; }
          #main-header .nchsm-header-brand { display:flex!important; align-items:center!important; gap:8px!important; min-width:0!important; }
          #main-header .nchsm-header-logo { width:40px!important; height:40px!important; flex:0 0 40px!important; object-fit:contain!important; }
          #main-header .nchsm-header-brand>div { min-width:0!important; }
          #main-header .nchsm-header-title {
            display:block!important; max-width:min(48vw,260px)!important; overflow:hidden!important;
            text-overflow:ellipsis!important; white-space:nowrap!important;
            font-size:clamp(14px,4vw,19px)!important; line-height:1.15!important;
          }
          #main-header .nchsm-header-subtitle {
            display:block!important; max-width:min(48vw,260px)!important; overflow:hidden!important;
            text-overflow:ellipsis!important; white-space:nowrap!important; font-size:11px!important;
          }
          #main-header .nchsm-header-search { display:none!important; }
          #main-header .nchsm-header-right { display:flex!important; flex:0 0 auto!important; gap:5px!important; }
          #main-header .nchsm-header-icon { width:42px!important; height:42px!important; min-width:42px!important; }
          #dashboard { padding:12px 12px 190px!important; overflow-x:hidden!important; }
          #dashboard .nchsm-dashboard { margin:0!important; padding:0!important; }
          #dashboard .nchsm-hero {
            display:block!important; position:relative!important; min-height:0!important;
            padding:22px 18px!important; margin:0 0 12px!important; border-radius:20px!important;
            overflow:hidden!important; box-sizing:border-box!important;
          }
          #dashboard .nchsm-hero-content { display:block!important; width:100%!important; min-width:0!important; }
          #dashboard .nchsm-hero-copy { width:100%!important; min-width:0!important; }
          #dashboard .nchsm-hero-copy h1 {
            margin:0 0 9px!important; font-size:clamp(23px,6vw,31px)!important;
            line-height:1.2!important; overflow-wrap:anywhere!important;
          }
          #dashboard .nchsm-hero-copy p { margin:0!important; font-size:15px!important; line-height:1.45!important; }
          #dashboard .nchsm-hero-tagline { margin-top:12px!important; font-size:12px!important; line-height:1.4!important; }
          #dashboard .nchsm-hero-right { display:none!important; }
          #dashboard .nchsm-metrics {
            display:grid!important; grid-template-columns:repeat(2,minmax(0,1fr))!important;
            grid-auto-flow:row!important; gap:10px!important; margin:12px 0!important;
            width:100%!important; min-width:0!important;
          }
          #dashboard .nchsm-metric {
            display:flex!important; align-items:center!important; gap:9px!important;
            width:100%!important; min-width:0!important; min-height:112px!important;
            padding:12px!important; border-radius:18px!important; box-sizing:border-box!important;
          }
          #dashboard .nchsm-metric.metric-login { grid-column:1/-1!important; min-height:92px!important; }
          #dashboard .nchsm-metric-icon { width:38px!important; height:38px!important; flex:0 0 38px!important; }
          #dashboard .nchsm-metric-body { flex:1 1 auto!important; min-width:0!important; }
          #dashboard .nchsm-metric-label { white-space:normal!important; overflow-wrap:anywhere!important; font-size:14px!important; line-height:1.35!important; }
          #dashboard .nchsm-metric-label strong { display:block!important; font-size:17px!important; line-height:1.3!important; }
          #dashboard .nchsm-metric-sub { white-space:normal!important; font-size:13px!important; line-height:1.4!important; margin-top:5px!important; }
          #dashboard .nchsm-announcement { width:100%!important; min-width:0!important; box-sizing:border-box!important; }
          #cn-student-bottom-nav { z-index:2147482000!important; padding-bottom:env(safe-area-inset-bottom)!important; }
          #cn-pwa-install-card {
            bottom:calc(78px + env(safe-area-inset-bottom))!important;
            width:calc(100vw - 28px)!important; max-width:440px!important;
          }
          #cn-student-quick-actions { max-height:calc(100dvh - 110px - env(safe-area-inset-top))!important; overflow:auto!important; }
        }
        @media (max-width:380px) {
          #main-header .nchsm-header-logo { width:34px!important; height:34px!important; flex-basis:34px!important; }
          #main-header .nchsm-header-title { max-width:42vw!important; font-size:13px!important; }
          #main-header .nchsm-header-subtitle { max-width:42vw!important; font-size:10px!important; }
          #main-header .nchsm-header-icon { width:36px!important; min-width:36px!important; height:38px!important; }
          #dashboard { padding-left:9px!important; padding-right:9px!important; }
          #dashboard .nchsm-metrics { gap:8px!important; }
          #dashboard .nchsm-metric { padding:9px!important; min-height:104px!important; }
          #dashboard .nchsm-metric-icon { width:32px!important; height:32px!important; flex-basis:32px!important; }
        }
        @media (min-width:768px) { #cn-student-mobile-dashboard-fix { display:none!important; } }
      `;
      document.head.appendChild(mobileStyle);
    }
    var sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    // Single navigation instance: the reference-style tab bar is built below.
    var sidebarOriginalStyle = sidebar.getAttribute('style');
    var sidebarNavElement = sidebar.querySelector('.sidebar-nav-premium');
    var sidebarNavOriginalStyle = sidebarNavElement ? sidebarNavElement.getAttribute('style') : null;
    function restoreDesktopSidebar() {
      if (sidebarOriginalStyle === null) sidebar.removeAttribute('style');
      else sidebar.setAttribute('style', sidebarOriginalStyle);
      // A mobile drawer can leave an inline translateX(-105%) behind.
      // Explicitly reassert the original desktop sidebar geometry after every
      // mobile-to-desktop transition instead of relying on the drawer's state.
      [
        ['position','fixed'],['left','0'],['right','auto'],['top','70px'],
        ['bottom','0'],['width','260px'],['min-width','260px'],
        ['max-width','260px'],['height','auto'],['max-height','none'],
        ['transform','translateX(0)'],['visibility','visible'],['opacity','1'],
        ['display','flex'],['flex-direction','column'],['overflow','hidden'],
        ['z-index','1001']
      ].forEach(function (pair) { sidebar.style.setProperty(pair[0], pair[1], 'important'); });
      if (sidebarNavElement) {
        if (sidebarNavOriginalStyle === null) sidebarNavElement.removeAttribute('style');
        else sidebarNavElement.setAttribute('style', sidebarNavOriginalStyle);
        sidebarNavElement.style.setProperty('flex','1 1 auto','important');
        sidebarNavElement.style.setProperty('min-height','0','important');
        sidebarNavElement.style.setProperty('height','auto','important');
        sidebarNavElement.style.setProperty('max-height','none','important');
        sidebarNavElement.style.setProperty('overflow-y','auto','important');
        sidebarNavElement.style.setProperty('overflow-x','hidden','important');
      }
      sidebar.classList.remove('active', 'cn-app-open');
      document.body.classList.remove('nchsm-nav-open');
    }
    var isMobile = function () { return window.matchMedia('(max-width: 1023px), (pointer: coarse)').matches; };
    var sidebarOriginalParent = sidebar.parentNode;
    var sidebarPlaceholder = document.createComment('Campus Nexus student sidebar position');
    sidebarOriginalParent.insertBefore(sidebarPlaceholder, sidebar);
    function placeSidebarForViewport() {
      if (isMobile()) {
        if (sidebar.parentNode !== document.body) document.body.appendChild(sidebar);
      } else {
        if (sidebarPlaceholder.parentNode && sidebar.parentNode !== sidebarOriginalParent) {
          sidebarPlaceholder.parentNode.insertBefore(sidebar, sidebarPlaceholder.nextSibling);
        }
        restoreDesktopSidebar();
      }
    }
    placeSidebarForViewport();
    var overlay = document.getElementById('overlay');
    if (overlay) {
      overlay.classList.remove('active');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.style.setProperty('display', 'none', 'important');
      overlay.style.setProperty('pointer-events', 'none', 'important');
    }
    var sourceLinks = Array.from(sidebar.querySelectorAll('a[data-tab]'));
    function linkFor(tab) { return sourceLinks.find(function (a) { return a.dataset.tab === tab; }) || null; }
    function activate(tab) {
      var link = linkFor(tab);
      if (link) link.click();
    }
    function closeMenu() {
      sidebar.classList.remove('active', 'cn-app-open');
      if (overlay) { overlay.classList.remove('active'); overlay.style.setProperty('display', 'none', 'important'); }
      document.body.classList.remove('nchsm-nav-open');
      scrim.classList.remove('show');
      if (isMobile()) {
        sidebar.style.setProperty('transform','translateX(105%)','important');
        sidebar.style.setProperty('visibility','hidden','important');
      } else {
        restoreDesktopSidebar();
      }
      menuButton.setAttribute('aria-expanded', 'false');
    }
    // Selecting a destination should navigate first, then dismiss the drawer.
    // This runs after the existing portal tab handler so the selected view is not blocked.
    sidebar.addEventListener('click', function (event) {
      var destination = event.target && event.target.closest ? event.target.closest('a[data-tab]') : null;
      if (!destination || !sidebar.contains(destination)) return;
      var tabId = destination.getAttribute('data-tab');
      // Several legacy navigation handlers are registered on this page. On
      // mobile, normalize the final state after they have all run so exactly
      // one portal section is visible (never the dashboard plus a module).
      window.setTimeout(function () {
        var target = tabId && document.getElementById(tabId);
        if (target && target.classList.contains('tab-content')) {
          if (typeof window.showTab === 'function') {
            try { window.showTab(tabId); } catch (error) { console.warn('[Campus Nexus] Tab normalization failed', error); }
          }
          document.querySelectorAll('#main-content .tab-content').forEach(function (panel) {
            var selected = panel === target;
            panel.classList.toggle('active', selected);
            if (selected) {
              panel.removeAttribute('hidden');
              panel.style.setProperty('display', 'block', 'important');
              panel.setAttribute('aria-hidden', 'false');
            } else {
              panel.setAttribute('hidden', '');
              panel.style.setProperty('display', 'none', 'important');
              panel.setAttribute('aria-hidden', 'true');
            }
          });
        }
        closeMenu();
        closeQuickActions();
      }, 90);
    });
    window.cnStudentCloseMenu = closeMenu;
    function openMenu() {
      if (!isMobile()) return;
      sidebar.classList.add('active', 'cn-app-open');
      if (overlay) { overlay.classList.remove('active'); overlay.style.setProperty('display', 'none', 'important'); }
      document.body.classList.add('nchsm-nav-open');
      // Reassert full-viewport geometry at the moment of opening, after legacy
      // dashboard handlers and styles have had a chance to run.
      sidebar.style.setProperty('top','0','important');
      sidebar.style.setProperty('height','100dvh','important');
      sidebar.style.setProperty('max-height','100dvh','important');
      sidebar.style.setProperty('z-index','2147483647','important');
      sidebar.style.setProperty('transform','translateX(0)','important');
      sidebar.style.setProperty('visibility','visible','important');
      sidebar.style.setProperty('opacity','1','important');
      scrim.style.setProperty('z-index','2147483646','important');
      scrim.style.setProperty('background','rgba(5,16,34,.72)','important');
      scrim.style.setProperty('backdrop-filter','blur(9px)','important');
      scrim.style.setProperty('-webkit-backdrop-filter','blur(9px)','important');
      enforceCrispDrawerContent();
      scrim.classList.add('show');
      menuButton.setAttribute('aria-expanded', 'true');
      if (closeButton) closeButton.focus();
    }

    var style = document.createElement('style');
    style.id = 'cn-student-bottom-nav-style';
    style.textContent = [
      '@media(max-width:1023px){',
      'html{scroll-padding-bottom:calc(124px + env(safe-area-inset-bottom))!important}',
      'body{padding-bottom:calc(124px + env(safe-area-inset-bottom))!important}',
      '#main-content{padding-bottom:calc(108px + env(safe-area-inset-bottom))!important;scroll-margin-bottom:calc(124px + env(safe-area-inset-bottom))!important}',
      '#main-header #mobile-menu-toggle,#mobile-menu-toggle,.mobile-menu-toggle,#mobileNavToggle,.mobile-nav-toggle,.nchsm-header-menu{display:none!important;visibility:hidden!important;pointer-events:none!important}',
      '#cn-student-bottom-nav{position:fixed!important;z-index:2147483000!important;left:0!important;right:0!important;bottom:0!important;display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;align-items:end!important;gap:3px!important;padding:8px 9px calc(8px + env(safe-area-inset-bottom))!important;background:rgba(255,255,255,.97)!important;border-top:1px solid #e5eaf1!important;box-shadow:0 -8px 30px rgba(15,35,65,.12)!important;backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);font-family:Inter,system-ui,sans-serif!important}',
      '#cn-student-bottom-nav .cn-student-nav-item{position:relative!important;display:flex!important;min-width:0!important;min-height:54px!important;align-items:center!important;justify-content:center!important;flex-direction:column!important;gap:4px!important;border:0!important;border-radius:14px!important;background:transparent!important;color:#64748b!important;font:750 11px Inter,system-ui,sans-serif!important;cursor:pointer!important;padding:3px 1px!important;-webkit-tap-highlight-color:transparent!important}',
      '#cn-student-bottom-nav .cn-student-nav-item svg{width:23px!important;height:23px!important;fill:none!important;stroke:currentColor!important;stroke-width:1.9!important;stroke-linecap:round!important;stroke-linejoin:round!important}',
      '#cn-student-bottom-nav .cn-student-nav-item.is-active{color:#c21868!important;background:#fce7f3!important}',
      '#cn-student-bottom-nav .cn-student-nav-item span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#cn-student-bottom-nav .cn-student-nav-new{margin-top:-29px!important;gap:3px!important;color:#c21868!important}',
      '#cn-student-bottom-nav .cn-student-nav-new svg{width:66px!important;height:66px!important;padding:17px!important;box-sizing:border-box!important;border:5px solid #fff!important;border-radius:50%!important;background:linear-gradient(145deg,#e85a98,#b51b69)!important;color:#fff!important;stroke:#fff!important;box-shadow:0 8px 25px rgba(72,5,39,.36)!important}',
      '#cn-student-bottom-nav .cn-student-nav-primary{margin-top:-30px!important;gap:3px!important;color:#fff!important;font-size:11px!important;font-weight:850!important}',
      '#cn-student-bottom-nav .cn-student-nav-primary svg{width:70px!important;height:70px!important;padding:17px!important;box-sizing:border-box!important;border:6px solid #fff!important;border-radius:50%!important;background:linear-gradient(145deg,#e85a98,#b51b69)!important;color:#fff!important;stroke:#fff!important;box-shadow:0 8px 25px rgba(72,5,39,.36)!important}',
      '#cn-student-bottom-nav .cn-student-nav-primary span{font-size:11px!important;font-weight:850!important;color:#fff!important}',
      '#cn-student-menu-scrim{position:fixed!important;z-index:2147483645!important;inset:0!important;display:none!important;background:rgba(5,16,34,.72)!important;backdrop-filter:blur(9px)!important;-webkit-backdrop-filter:blur(9px)!important;filter:none!important;touch-action:pan-y!important}',
      'body.nchsm-nav-open #cn-student-bottom-nav{display:none!important}',
      'body.nchsm-nav-open #cn-student-menu-scrim{display:block!important}',
      'body.nchsm-nav-open #sidebar.sidebar-premium{z-index:2147483647!important;opacity:1!important;filter:none!important;visibility:visible!important;pointer-events:auto!important}',
      '@media(max-width:1023px){',
      '#sidebar.sidebar-premium{display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto minmax(0,1fr) auto!important;align-content:stretch!important}',
      '#sidebar .sidebar-header-premium{grid-row:1!important;min-height:0!important}',
      '#sidebar .sidebar-search-premium{grid-row:2!important;min-height:0!important}',
      '#sidebar .sidebar-nav-premium{grid-row:3!important;min-height:0!important;height:100%!important;max-height:none!important;overflow-y:scroll!important;overflow-x:hidden!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important;touch-action:pan-y!important;contain:layout paint!important}',
      '#sidebar .sidebar-footer-premium{grid-row:4!important;min-height:0!important;position:relative!important;z-index:4!important}',
      '#cn-student-menu-scrim.show{display:block!important}',
      'html body #overlay,html body .overlay#overlay{display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
      'html body #sidebar.sidebar-premium,html body #sidebar.sidebar-premium *{filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
      'html body #sidebar.sidebar-premium,html body #sidebar.sidebar-premium *{text-shadow:none!important}',
      'html body #sidebar.sidebar-premium .sidebar-nav-premium{background:#fff!important;opacity:1!important}',
      'html body #sidebar.sidebar-premium .sidebar-nav-premium .nav-premium,html body #sidebar.sidebar-premium .sidebar-nav-premium .nav-premium>li{background:#fff!important}',
      'html body #sidebar.sidebar-premium .nav-section-label,html body #sidebar.sidebar-premium .nav-section-label span{color:#64748b!important;text-shadow:none!important;opacity:1!important}',
      'html body #sidebar.sidebar-premium .nav-premium>li>a,html body #sidebar.sidebar-premium .nav-premium>li>a .nav-text{color:#253247!important;text-shadow:none!important;opacity:1!important}',
      'html body #sidebar.sidebar-premium .nav-premium>li>a .nav-icon-wrapper{box-shadow:none!important;text-shadow:none!important}',
      'html body #sidebar.sidebar-premium .nav-premium>li>a .nav-icon-wrapper{display:grid!important;place-items:center!important;color:#52647b!important;background:#f0f4fa!important;opacity:1!important}',
      'html body #sidebar.sidebar-premium .nav-premium>li>a .nav-icon-wrapper i,html body #sidebar.sidebar-premium .nav-premium>li>a .nav-icon-wrapper svg{display:inline-block!important;visibility:visible!important;opacity:1!important;color:#52647b!important;fill:currentColor!important;position:relative!important;z-index:2!important;font-size:19px!important;text-shadow:none!important}',
      'html body #sidebar.sidebar-premium .nav-premium>li>a .nav-icon-wrapper .nav-icon-bg{display:none!important}',
      'html body #sidebar.sidebar-premium .sidebar-search-premium,html body #sidebar.sidebar-premium .sidebar-footer-premium{background:#fff!important;opacity:1!important}',
      '#cn-student-menu-scrim{background:rgba(5,16,34,.72)!important;backdrop-filter:blur(9px)!important;-webkit-backdrop-filter:blur(9px)!important}',
      'html body #sidebar.sidebar-premium .nav-section-label,html body #sidebar.sidebar-premium .nav-section-label span{color:#64748b!important;text-shadow:none!important;filter:none!important;-webkit-filter:none!important;opacity:1!important}',
      'html body #sidebar.sidebar-premium .nav-premium>li>a,html body #sidebar.sidebar-premium .nav-premium>li>a *,html body #sidebar.sidebar-premium .sidebar-footer-premium *{text-shadow:none!important;filter:none!important;-webkit-filter:none!important}',
      'html body #sidebar.sidebar-premium .nav-premium>li>a .nav-icon-wrapper,html body #sidebar.sidebar-premium .nav-premium>li>a .nav-icon-wrapper *{box-shadow:none!important;text-shadow:none!important;filter:none!important;-webkit-filter:none!important}',
      'html body #sidebar.sidebar-premium{opacity:1!important;visibility:visible!important;background:#fff!important}',
      'html body #sidebar.sidebar-premium .sidebar-header-premium,html body #sidebar.sidebar-premium .sidebar-search-premium,html body #sidebar.sidebar-premium .sidebar-nav-premium,html body #sidebar.sidebar-premium .sidebar-footer-premium{opacity:1!important;filter:none!important}',
      '#sidebar .cn-sidebar-institution-brand{display:flex!important;align-items:center!important;gap:11px!important;width:100%!important;max-width:calc(100% - 52px)!important;margin:0 0 17px!important;padding:0 0 13px!important;border-bottom:1px solid rgba(255,255,255,.24)!important;overflow:hidden!important}',
      '#sidebar .cn-sidebar-institution-brand .nchsm-header-logo{display:block!important;width:48px!important;height:48px!important;min-width:48px!important;max-width:48px!important;object-fit:contain!important;flex:0 0 48px!important;background:#fff!important;border-radius:11px!important;padding:4px!important;box-sizing:border-box!important}',
      '#sidebar .cn-sidebar-institution-brand>div{min-width:0!important;overflow:hidden!important}',
      '#sidebar .cn-sidebar-institution-brand .nchsm-header-title{display:block!important;color:#fff!important;font-size:13px!important;font-weight:850!important;line-height:1.2!important;white-space:normal!important;overflow-wrap:anywhere!important}',
      '#sidebar .cn-sidebar-institution-brand .nchsm-header-subtitle{display:block!important;color:rgba(255,255,255,.84)!important;font-size:10px!important;line-height:1.25!important;white-space:normal!important}',
      '#sidebar .sidebar-header-premium .user-profile-mini{margin-top:0!important}',
      '#sidebar.sidebar-premium,html body #sidebar.sidebar-premium{position:fixed!important;left:auto!important;right:0!important;top:0!important;bottom:0!important;width:min(90vw,420px)!important;min-width:0!important;max-width:420px!important;height:100dvh!important;max-height:100dvh!important;margin:0!important;padding:0!important;border-radius:0 0 0 24px!important;overflow:hidden!important;display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto minmax(0,1fr) auto!important;z-index:2147483647!important;background:#fff!important;color:#253247!important;opacity:1!important;filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;isolation:isolate!important;box-shadow:-18px 0 48px rgba(5,20,45,.22)!important;transform:translateX(105%)!important;transition:transform .28s cubic-bezier(.2,.75,.25,1)!important;visibility:hidden!important}',
      'html body #sidebar.sidebar-premium.active,html body #sidebar.sidebar-premium.cn-app-open{left:auto!important;right:0!important;transform:translateX(0)!important;visibility:visible!important;pointer-events:auto!important}',
      '#sidebar .nchsm-mobile-close{display:grid!important;place-items:center!important;position:absolute!important;right:18px!important;top:calc(env(safe-area-inset-top) + 18px)!important;width:42px!important;height:42px!important;border-radius:50%!important;background:rgba(255,255,255,.18)!important;color:#fff!important;border:1px solid rgba(255,255,255,.25)!important;z-index:8!important}',
      '#sidebar .sidebar-header-premium{flex:0 0 auto!important;padding:calc(env(safe-area-inset-top) + 22px) 18px 18px!important;background:linear-gradient(125deg,var(--cn-institution-primary,var(--institution-primary,#183e9b)) 0%,var(--cn-institution-secondary,var(--institution-secondary,#2454d8)) 100%)!important;color:#fff!important;border:0!important}',
      '#sidebar .user-profile-mini{align-items:center!important;gap:14px!important}',
      '#sidebar .user-avatar-wrapper{width:68px!important;height:68px!important;flex:0 0 68px!important;border:3px solid rgba(255,255,255,.9)!important;border-radius:50%!important;padding:3px!important}',
      '#sidebar .user-avatar{width:100%!important;height:100%!important;border-radius:50%!important;object-fit:cover!important}',
      '#sidebar .user-name{color:#fff!important;font-size:21px!important;font-weight:800!important}',
      '#sidebar .user-program{display:inline-flex!important;margin-top:5px!important;padding:5px 11px!important;border-radius:999px!important;background:rgba(255,255,255,.17)!important;color:#eaf2ff!important;font-size:10px!important;font-weight:800!important;letter-spacing:1px!important}',
      '#sidebar .sidebar-last-login,#sidebar .xp-mini-premium{display:none!important}',
      '#sidebar .sidebar-search-premium{flex:0 0 auto!important;padding:12px 18px!important;background:#fff!important}',
      '#sidebar #sidebarPortalSearch{background:#f4f7fb!important;color:#1e293b!important;border:1px solid #e5eaf1!important}',
      '#sidebar #sidebarPortalSearch::placeholder{color:#8390a3!important}',
      '#sidebar .sidebar-nav-premium{position:relative!important;display:block!important;flex:1 1 0!important;flex-basis:0!important;height:auto!important;min-height:0!important;max-height:none!important;overflow-x:hidden!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-y:contain!important;touch-action:pan-y!important;pointer-events:auto!important;padding:12px 14px 18px!important;background:#fff!important}',
      '#sidebar .nav-section-label{padding:17px 10px 8px!important;color:#64748b!important;font-size:11px!important;font-weight:850!important;letter-spacing:1.3px!important}',
      '#sidebar .nav-premium>li>a{min-height:54px!important;margin:4px 0!important;padding:10px 14px!important;border-radius:15px!important;color:#253247!important;font-size:15px!important;font-weight:650!important}',
      '#sidebar .nav-premium>li>a .nav-icon-wrapper{width:42px!important;height:42px!important;display:grid!important;place-items:center!important;border-radius:13px!important;background:#f0f4fa!important;color:#64748b!important}',
      '#sidebar .nav-premium>li>a.active{background:#edf4ff!important;color:#2454d8!important;border-left:4px solid #2454d8!important}',
      '#sidebar .nav-premium>li>a.active .nav-icon-wrapper{background:#dceaff!important;color:#2454d8!important}',
      '#sidebar .sidebar-footer-premium{flex:0 0 auto!important;padding:14px 14px calc(14px + env(safe-area-inset-bottom))!important;border-top:1px solid #e5eaf1!important;background:#f8fafc!important}',
      '#sidebar .footer-actions{display:grid!important;grid-template-columns:1fr 1fr 1fr!important;gap:8px!important}',
      '#sidebar .footer-btn{width:auto!important;height:54px!important;min-height:54px!important;flex:1 1 auto!important;gap:7px!important;border-radius:14px!important;background:#e8eef7!important;color:#263449!important;font-size:12px!important;font-weight:800!important}',
      '#sidebar #sidebarRefreshBtn{display:none!important}',
      '#sidebar #sidebarThemeBtn{color:#3474c9!important;background:#edf4ff!important}',
      '#sidebar #sidebarLogoutBtn{color:#d52f35!important;background:#fde8e8!important}',
      '#sidebar .footer-version{display:none!important}',
      '#cn-student-quick-actions{position:fixed!important;z-index:2147483001!important;left:12px!important;right:12px!important;bottom:calc(84px + env(safe-area-inset-bottom))!important;padding:17px!important;border:1px solid #e4eaf2!important;border-radius:22px!important;background:#fff!important;box-shadow:0 16px 45px rgba(8,27,56,.2)!important;display:none!important}',
      '#cn-student-quick-actions.show{display:block!important}',
      '#cn-student-quick-actions h3{margin:0 0 12px!important;color:#17243a!important;font:800 15px Inter,sans-serif!important}',
      '#cn-student-quick-actions .cn-quick-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:9px!important}',
      '#cn-student-quick-actions button{min-height:48px!important;border:0!important;border-radius:13px!important;background:#f0f5ff!important;color:#2454d8!important;font:750 12px Inter,sans-serif!important}',
      '}',
      '}',
      '@media(min-width:1024px){#cn-student-bottom-nav,#cn-student-menu-scrim,#cn-student-quick-actions,#cn-student-core-menu{display:none!important}}',
      '@media(prefers-reduced-motion:reduce){#sidebar.sidebar-premium{transition:none!important}}'
    ].join('');

    /* Premium, colorful student navigation and readable Learning Hub submenu. */
    style.textContent += '@media(max-width:1023px){' + [
      '#sidebar .sidebar-nav-premium{background:linear-gradient(180deg,#f7faff 0%,#eef4ff 100%)!important}',
      '#sidebar .nav-premium>li{background:transparent!important}',
      '#sidebar .nav-premium>li>a{border:1px solid rgba(148,163,184,.13)!important;background:linear-gradient(110deg,#fff 0%,#f8fbff 100%)!important;color:#172b4d!important;box-shadow:0 3px 12px rgba(29,59,105,.055)!important;transition:transform .18s ease,box-shadow .18s ease,background .18s ease!important}',
      '#sidebar .nav-premium>li>a:hover{transform:translateX(3px)!important;background:linear-gradient(110deg,#fff 0%,#edf4ff 100%)!important;box-shadow:0 7px 18px rgba(37,84,216,.12)!important}',
      '#sidebar .nav-premium>li>a .nav-icon-wrapper{width:42px!important;height:42px!important;border-radius:14px!important;border:1px solid rgba(255,255,255,.85)!important;box-shadow:0 4px 10px rgba(15,23,42,.08)!important}',
      '#sidebar .nav-premium>li:nth-child(8n+1)>a .nav-icon-wrapper{background:linear-gradient(145deg,#dbeafe,#bfdbfe)!important;color:#1d4ed8!important}',
      '#sidebar .nav-premium>li:nth-child(8n+2)>a .nav-icon-wrapper{background:linear-gradient(145deg,#dcfce7,#bbf7d0)!important;color:#15803d!important}',
      '#sidebar .nav-premium>li:nth-child(8n+3)>a .nav-icon-wrapper{background:linear-gradient(145deg,#fef3c7,#fde68a)!important;color:#b45309!important}',
      '#sidebar .nav-premium>li:nth-child(8n+4)>a .nav-icon-wrapper{background:linear-gradient(145deg,#f3e8ff,#e9d5ff)!important;color:#7e22ce!important}',
      '#sidebar .nav-premium>li:nth-child(8n+5)>a .nav-icon-wrapper{background:linear-gradient(145deg,#cffafe,#a5f3fc)!important;color:#0e7490!important}',
      '#sidebar .nav-premium>li:nth-child(8n+6)>a .nav-icon-wrapper{background:linear-gradient(145deg,#ffe4e6,#fecdd3)!important;color:#be123c!important}',
      '#sidebar .nav-premium>li:nth-child(8n+7)>a .nav-icon-wrapper{background:linear-gradient(145deg,#e0e7ff,#c7d2fe)!important;color:#4338ca!important}',
      '#sidebar .nav-premium>li:nth-child(8n)>a .nav-icon-wrapper{background:linear-gradient(145deg,#ccfbf1,#99f6e4)!important;color:#0f766e!important}',
      '#sidebar .nav-premium>li>a.active{background:linear-gradient(105deg,#e8f1ff,#f0eaff)!important;color:#1d4ed8!important;border:1px solid rgba(37,84,216,.22)!important;border-left:4px solid #2454d8!important;box-shadow:0 6px 16px rgba(37,84,216,.10)!important}',
      '#sidebar .nav-premium>li>a.active .nav-icon-wrapper{background:linear-gradient(145deg,#2454d8,#4f7df0)!important;color:#fff!important}',
      '#sidebar .nav-premium>li.has-dropdown.open>.dropdown-toggle-premium{background:linear-gradient(105deg,#eaf2ff,#f5efff)!important;border-color:rgba(79,70,229,.22)!important;color:#243b75!important}',
      '#sidebar .nav-premium>li.has-dropdown>.dropdown-toggle-premium .dropdown-arrow-premium{color:#64748b!important}',
      '#sidebar .nav-premium .dropdown-submenu.dropdown-submenu-premium{display:none!important;position:static!important;width:auto!important;max-width:none!important;margin:7px 4px 12px 18px!important;padding:8px!important;overflow:visible!important;background:linear-gradient(145deg,#e9f1ff 0%,#f4edff 55%,#e9f9ff 100%)!important;border:1px solid #d7e3f6!important;border-left:3px solid #5577df!important;border-radius:15px!important;box-shadow:0 8px 20px rgba(38,67,120,.10)!important}',
      '#sidebar .nav-premium>li.has-dropdown.open>.dropdown-submenu.dropdown-submenu-premium{display:block!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium li{display:block!important;background:transparent!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium a{display:flex!important;align-items:center!important;gap:10px!important;min-height:42px!important;margin:3px 0!important;padding:9px 11px!important;border:1px solid transparent!important;border-radius:11px!important;background:rgba(255,255,255,.88)!important;color:#263b5c!important;font-size:13px!important;font-weight:700!important;line-height:1.25!important;white-space:normal!important;opacity:1!important;visibility:visible!important;box-shadow:0 2px 6px rgba(35,57,96,.045)!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium a:hover{background:#fff!important;border-color:#c7d8f6!important;color:#1d4ed8!important;transform:translateX(2px)!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium a.active{background:linear-gradient(100deg,#dbeafe,#ede9fe)!important;border-color:#b8cdf4!important;color:#1d4ed8!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium a .cn-menu-icon{flex:0 0 20px!important;width:20px!important;height:20px!important;margin:0!important;color:#4266c9!important;stroke:currentColor!important;fill:none!important;opacity:1!important;visibility:visible!important}',
      '#sidebar .nav-premium .dropdown-divider-premium{height:1px!important;margin:7px 5px!important;background:linear-gradient(90deg,transparent,#b8c9e5,transparent)!important}',
      '#sidebar .nav-section-label{color:#60738f!important}'
    ].join('') + '}';
    style.textContent += '@media(max-width:1023px){' + [
      '#sidebar .sidebar-nav-premium{background:linear-gradient(180deg,#f7faff 0%,#edf3ff 55%,#f7f9ff 100%)!important}',
      '#sidebar .nav-premium>li>a .nav-icon-wrapper{display:grid!important;place-items:center!important;width:42px!important;height:42px!important;border-radius:14px!important;border:1px solid rgba(255,255,255,.95)!important;box-shadow:0 5px 13px rgba(24,48,88,.10)!important}',
      '#sidebar .nav-premium>li:nth-child(8n+1)>a .nav-icon-wrapper{background:linear-gradient(145deg,#dbeafe,#bfdbfe)!important;color:#1d4ed8!important}',
      '#sidebar .nav-premium>li:nth-child(8n+2)>a .nav-icon-wrapper{background:linear-gradient(145deg,#dcfce7,#bbf7d0)!important;color:#15803d!important}',
      '#sidebar .nav-premium>li:nth-child(8n+3)>a .nav-icon-wrapper{background:linear-gradient(145deg,#fef3c7,#fde68a)!important;color:#b45309!important}',
      '#sidebar .nav-premium>li:nth-child(8n+4)>a .nav-icon-wrapper{background:linear-gradient(145deg,#f3e8ff,#e9d5ff)!important;color:#7e22ce!important}',
      '#sidebar .nav-premium>li:nth-child(8n+5)>a .nav-icon-wrapper{background:linear-gradient(145deg,#cffafe,#a5f3fc)!important;color:#0e7490!important}',
      '#sidebar .nav-premium>li:nth-child(8n+6)>a .nav-icon-wrapper{background:linear-gradient(145deg,#ffe4e6,#fecdd3)!important;color:#be123c!important}',
      '#sidebar .nav-premium>li:nth-child(8n+7)>a .nav-icon-wrapper{background:linear-gradient(145deg,#e0e7ff,#c7d2fe)!important;color:#4338ca!important}',
      '#sidebar .nav-premium>li:nth-child(8n)>a .nav-icon-wrapper{background:linear-gradient(145deg,#ccfbf1,#99f6e4)!important;color:#0f766e!important}',
      '#sidebar .nav-premium>li>a .nav-icon-wrapper svg,#sidebar .nav-premium>li>a .nav-icon-wrapper i{color:inherit!important;stroke:currentColor!important;fill:none!important;opacity:1!important;visibility:visible!important}',
      '#sidebar .nav-premium .dropdown-submenu.dropdown-submenu-premium{display:none!important;position:static!important;float:none!important;width:auto!important;min-width:0!important;max-width:calc(100% - 24px)!important;height:auto!important;max-height:none!important;overflow:visible!important;margin:8px 8px 12px 18px!important;padding:9px!important;background:linear-gradient(145deg,#e8f1ff 0%,#f1eaff 52%,#e4f8ff 100%)!important;border:1px solid #d4e2f7!important;border-left:4px solid #5278e5!important;border-radius:15px!important;box-shadow:0 9px 22px rgba(34,61,112,.13)!important;opacity:1!important;visibility:visible!important;filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
      '#sidebar .nav-premium>li.has-dropdown.open>.dropdown-submenu.dropdown-submenu-premium{display:block!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium li{display:block!important;background:transparent!important;opacity:1!important;visibility:visible!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium a{display:flex!important;align-items:center!important;gap:10px!important;min-height:42px!important;margin:3px 0!important;padding:9px 11px!important;border:1px solid rgba(124,151,201,.16)!important;border-radius:11px!important;background:rgba(255,255,255,.96)!important;color:#253b5b!important;font-size:13px!important;font-weight:700!important;line-height:1.25!important;white-space:normal!important;opacity:1!important;visibility:visible!important;filter:none!important;box-shadow:0 2px 7px rgba(35,57,96,.06)!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium a:hover{background:#fff!important;border-color:#b9cef3!important;color:#1d4ed8!important;transform:translateX(2px)!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium a.active{background:linear-gradient(100deg,#dbeafe,#ede9fe)!important;border-color:#a9c2f2!important;color:#1d4ed8!important}',
      '#sidebar .nav-premium .dropdown-submenu-premium a .cn-menu-icon{flex:0 0 20px!important;width:20px!important;height:20px!important;margin:0!important;color:#4266c9!important;stroke:currentColor!important;fill:none!important;opacity:1!important;visibility:visible!important}',
      '#sidebar .nav-premium .dropdown-divider-premium{height:1px!important;margin:7px 5px!important;background:linear-gradient(90deg,transparent,#b8c9e5,transparent)!important}',
      '#sidebar .nav-premium>li>a{color:#172b4d!important;background:linear-gradient(110deg,#fff,#f8fbff)!important;border:1px solid rgba(148,163,184,.16)!important;border-radius:15px!important;box-shadow:0 3px 12px rgba(29,59,105,.06)!important}',
      '#sidebar .nav-premium>li>a.active{background:linear-gradient(105deg,#e6f0ff,#f1eaff)!important;color:#1d4ed8!important;border-left:4px solid #2454d8!important}'
    ].join('') + '}';

    /* Unified student-portal theme layer.
       This is appended after the mobile drawer's legacy light-first rules so
       theme selection controls surfaces and text without replacing institution
       identity colours or branded hero gradients. */
    style.textContent += [
      '@media(max-width:1023px){',
      'html body #sidebar .nav-premium>li>a .nav-text{display:block!important;background:transparent!important;color:inherit!important;box-shadow:none!important;text-shadow:none!important}',
      'html body #sidebar .nav-premium>li>a .dropdown-arrow-premium{background:transparent!important;color:inherit!important}',
      'html body #sidebar .nav-premium>li>a:not(.active){color:#253247!important}',
      'html body #sidebar .nav-premium>li>a:not(.active) .nav-text{color:#253247!important}',
      'html body #sidebar .nav-premium>li>a.active,html body #sidebar .nav-premium>li>a.active .nav-text{color:#fff!important;background:linear-gradient(105deg,var(--cn-institution-primary,var(--institution-primary,#2454d8)),var(--cn-institution-secondary,var(--institution-secondary,#4f7df0)))!important}',
      'html body #sidebar .nav-premium>li>a.active .nav-icon-wrapper{background:rgba(255,255,255,.18)!important;color:#fff!important}',
      '}',
      'html body.dark-mode{background:#0b1220!important;color:#e6edf7!important;color-scheme:dark}',
      'html body.dark-mode #app-content,html body.dark-mode #main-content,html body.dark-mode #main-content.main,html body.dark-mode main.main,html body.dark-mode #dashboard.tab-content,html body.dark-mode .nchsm-dashboard{background:#0b1220!important;color:#e6edf7!important}',
      'html body.dark-mode #main-content .tab-content,html body.dark-mode #main-content .tab-pane,html body.dark-mode #main-content .dashboard-container{background:transparent!important;color:#e6edf7!important}',
      'html body.dark-mode #main-content :is(.card,.panel,.panel_s,.stat-card,.dashboard-card,.section-card,.content-section,.quick-snapshot-card,.progress-card,.nchsm-card,.nchsm-panel,.mini-card,.attendance-card,.dashboard-metric-grid>div,.dashboard-announcement,.dashboard-streak-card,.enh-card,.enh-stats>div,.help-item,.pending-item,.date-row,.clinical-row){background:#172338!important;color:#e6edf7!important;border-color:#33445b!important;box-shadow:0 8px 24px rgba(0,0,0,.18)!important}',
      'html body.dark-mode #main-content :is(h1,h2,h3,h4,h5,h6,.card-title,.section-title,.mini-card-title,.data,.mini-card-value,.stat-value,strong){color:#f1f5f9!important}',
      'html body.dark-mode #main-content :is(p,small,label,.text-muted,.muted,.stat-label,.description,.helper-text){color:#b7c5d7!important}',
      'html body.dark-mode #main-content :is(a:not(.btn),.link){color:#9fc5ff}',
      'html body.dark-mode #main-content :is(input,select,textarea,.form-control,.form-select){background:#101c2e!important;color:#edf4fb!important;border-color:#3a4b63!important;box-shadow:none!important}',
      'html body.dark-mode #main-content :is(input,textarea)::placeholder{color:#91a2b8!important}',
      'html body.dark-mode #main-content :is(table,.table){background:transparent!important;color:#e5edf7!important}',
      'html body.dark-mode #main-content :is(th,.table th){background:#142238!important;color:#dce7f4!important;border-color:#34445b!important}',
      'html body.dark-mode #main-content :is(td,.table td){background:transparent!important;color:#d5e0ed!important;border-color:#34445b!important}',
      'html body.dark-mode #main-content :is(.modal-content,.dropdown-menu,.popover,.offcanvas){background:#172338!important;color:#e5edf7!important;border-color:#34445b!important}',
      'html body.dark-mode #main-content :is(.btn-light,.btn-default,.btn-outline-secondary){background:#26364d!important;color:#e5edf7!important;border-color:#455872!important}',
      'html body.dark-mode #main-content :is(.alert,.notice,.empty-state){background:#1b2b43!important;color:#dce7f4!important;border-color:#3b4d66!important}',
      'html body.dark-mode #main-content :is(.nd-hero,.nchsm-hero,.dashboard-hero,.enh-hero){color:#fff!important}',
      '@media(max-width:1023px){',
      'html body #sidebar.sidebar-premium{background:#fff!important;color:#253247!important}',
      'html body #sidebar .sidebar-nav-premium,html body #sidebar .sidebar-nav-premium .nav-premium,html body #sidebar .sidebar-nav-premium .nav-premium>li{background:#f7faff!important}',
      'html body #sidebar .nav-premium>li>a:not(.active){background:linear-gradient(110deg,#fff 0%,#f8fbff 100%)!important;color:#253247!important}',
      'html body #sidebar .nav-premium>li>a .nav-text{background:transparent!important;color:inherit!important}',
      'html body #sidebar .sidebar-search-premium,html body #sidebar .sidebar-footer-premium{background:#fff!important}',
      'html body.dark-mode #sidebar.sidebar-premium{background:#101a2b!important;color:#e5edf7!important}',
      'html body.dark-mode #sidebar .sidebar-search-premium,html body.dark-mode #sidebar .sidebar-footer-premium,html body.dark-mode #sidebar .sidebar-nav-premium,html body.dark-mode #sidebar .sidebar-nav-premium .nav-premium,html body.dark-mode #sidebar .sidebar-nav-premium .nav-premium>li{background:#101a2b!important;color:#e5edf7!important}',
      'html body.dark-mode #sidebar #sidebarPortalSearch{background:#172338!important;color:#f1f5f9!important;border-color:#3a4b63!important}',
      'html body.dark-mode #sidebar #sidebarPortalSearch::placeholder{color:#a7b6c9!important}',
      'html body.dark-mode #sidebar .nav-section-label,html body.dark-mode #sidebar .nav-section-label span{color:#aebed1!important}',
      'html body.dark-mode #sidebar .nav-premium>li>a:not(.active){background:#172338!important;color:#e5edf7!important;border-color:#34445b!important}',
      'html body.dark-mode #sidebar .nav-premium>li>a .nav-text{background:transparent!important;color:inherit!important}',
      'html body.dark-mode #sidebar .nav-premium>li>a .nav-icon-wrapper{background:#24354d!important;border-color:#3b4d66!important;color:#c8d8eb!important}',
      'html body.dark-mode #sidebar .nav-premium .dropdown-submenu-premium{background:#142238!important;border-color:#344760!important}',
      'html body.dark-mode #sidebar .nav-premium .dropdown-submenu-premium a{background:#1b2b43!important;color:#e5edf7!important;border-color:#344760!important}',
      'html body.dark-mode #sidebar .sidebar-footer-premium{border-top-color:#34445b!important}',
      'html body.dark-mode #sidebar .footer-btn{background:#1b2b43!important;color:#e5edf7!important;border:1px solid #344760!important}',
      'html body.dark-mode #sidebar #sidebarThemeBtn{color:#f8d66d!important;background:#26354a!important}',
      'html body.dark-mode #sidebar #sidebarLogoutBtn{color:#ff9a9f!important;background:#42252f!important}',
      'html body.dark-mode #cn-student-quick-actions{background:#172338!important;border-color:#344760!important}',
      'html body.dark-mode #cn-student-quick-actions h3{color:#f1f5f9!important}',
      'html body.dark-mode #cn-student-quick-actions button{background:#24354d!important;color:#e5edf7!important}',
      '}'
    ].join('');
    document.head.appendChild(style);

    style.textContent += '@media(max-width:1023px){' + [
      '#cn-student-bottom-nav{left:12px!important;right:12px!important;bottom:0!important;height:calc(88px + env(safe-area-inset-bottom))!important;min-height:calc(88px + env(safe-area-inset-bottom))!important;box-sizing:border-box!important;padding:6px 8px calc(6px + env(safe-area-inset-bottom))!important;display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;align-items:center!important;gap:4px!important;border:1px solid rgba(255,255,255,.35)!important;border-bottom:0!important;border-radius:26px 26px 0 0!important;background:linear-gradient(110deg,#d20d5d 0%,#c20d62 58%,#a51b70 100%)!important;box-shadow:0 8px 24px rgba(92,8,48,.24)!important;backdrop-filter:blur(18px)!important;-webkit-backdrop-filter:blur(18px)!important}',
      '#cn-student-bottom-nav .cn-student-nav-item{height:70px!important;min-height:70px!important;max-height:70px!important;padding:3px 2px!important;gap:3px!important;border-radius:16px!important;color:rgba(255,255,255,.86)!important;font:700 11px Inter,Arial,sans-serif!important;align-self:center!important;overflow:visible!important}',
      '#cn-student-bottom-nav .cn-student-nav-item svg{width:22px!important;height:22px!important;flex:0 0 22px!important}',
      '#cn-student-bottom-nav .cn-student-nav-item.is-active:not(.cn-student-nav-primary){background:rgba(255,255,255,.13)!important;color:#fff!important}',
      '#cn-student-bottom-nav .cn-student-nav-item.is-active:not(.cn-student-nav-primary):before{content:""!important;position:absolute!important;top:2px!important;width:22px!important;height:3px!important;border-radius:9px!important;background:var(--cn-institution-color-3,#27c985)!important}',
      '#cn-student-bottom-nav .cn-student-nav-primary{height:70px!important;min-height:70px!important;max-height:70px!important;justify-content:center!important;gap:2px!important;color:#fff!important;transform:none!important;font-size:10px!important;overflow:visible!important}',
      '#cn-student-bottom-nav .cn-student-nav-primary svg{width:44px!important;height:44px!important;flex:0 0 44px!important;box-sizing:border-box!important;padding:9px!important;border:3px solid #13213a!important;border-radius:50%!important;background:linear-gradient(145deg,#ec8bad,#a6ddc3)!important;box-shadow:0 4px 12px rgba(0,0,0,.22),0 0 0 1px rgba(255,255,255,.85)!important;color:#fff!important;stroke:#fff!important}',
      '#cn-student-bottom-nav .cn-student-nav-primary.is-active svg{background:linear-gradient(145deg,var(--cn-institution-color-3,#35d68b),var(--cn-institution-secondary,#168b91))!important;color:var(--cn-institution-primary,#082f55)!important}',
      '#cn-student-core-menu{position:fixed!important;z-index:2147483001!important;left:50%!important;bottom:calc(96px + env(safe-area-inset-bottom))!important;transform:translateX(-50%) translateY(10px)!important;width:min(390px,calc(100vw - 28px))!important;max-height:min(62dvh,520px)!important;overflow-y:auto!important;padding:12px!important;border:1px solid rgba(148,163,184,.24)!important;border-radius:20px!important;background:var(--cn-surface,#fff)!important;color:var(--cn-text,#243247)!important;box-shadow:0 14px 38px rgba(15,35,65,.20)!important;opacity:0!important;visibility:hidden!important;pointer-events:none!important;transition:opacity .18s ease,transform .18s ease!important}#cn-student-core-menu.show{opacity:1!important;visibility:visible!important;pointer-events:auto!important;transform:translateX(-50%) translateY(0)!important}#cn-student-core-menu .cn-core-menu-grid{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:7px!important}#cn-student-core-menu .cn-core-menu-item{min-width:0!important;min-height:64px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:5px!important;padding:7px 3px!important;border:1px solid var(--cn-border,#e5eaf1)!important;border-radius:12px!important;background:var(--cn-card,#f8fafc)!important;color:var(--cn-institution-primary,var(--institution-primary,#2454d8))!important;font:700 10px Inter,system-ui,sans-serif!important;cursor:pointer!important}#cn-student-core-menu .cn-core-menu-icon{display:flex!important;align-items:center!important;justify-content:center!important;width:27px!important;height:27px!important;border-radius:9px!important;background:color-mix(in srgb,var(--cn-institution-secondary,var(--institution-secondary,#2454d8)) 12%,white)!important;color:var(--cn-institution-primary,var(--institution-primary,#2454d8))!important;font-size:17px!important}#cn-student-core-menu .cn-core-menu-label{display:block!important;max-width:100%!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important}#cn-student-core-menu .cn-core-menu-item:disabled{display:none!important}html body.dark-mode #cn-student-core-menu{background:#172338!important;color:#e6edf7!important;border-color:#344760!important}html body.dark-mode #cn-student-core-menu .cn-core-menu-item{background:#24354d!important;color:#e6edf7!important;border-color:#3b4d66!important}html body.dark-mode #cn-student-core-menu .cn-core-menu-icon{background:#30445f!important;color:#b9d2ff!important}#cn-student-quick-actions{left:0!important;right:0!important;bottom:0!important;max-height:min(82dvh,760px)!important;overflow-y:auto!important;padding:22px 18px calc(22px + env(safe-area-inset-bottom))!important;border:1px solid rgba(180,204,230,.16)!important;border-bottom:0!important;border-radius:30px 30px 0 0!important;background:#14233e!important;color:#f5f8ff!important;box-shadow:0 -18px 55px rgba(0,0,0,.3)!important}',
      '#cn-student-quick-actions h3{color:#f5f8ff!important;font-size:17px!important}',
      '#cn-student-quick-actions button{min-height:48px!important;background:rgba(255,255,255,.08)!important;color:#f5f8ff!important;border:1px solid rgba(255,255,255,.1)!important}',
      '#cn-student-quick-actions .cn-quick-all-menu{grid-column:1/-1!important;background:linear-gradient(145deg,var(--cn-institution-secondary,#168b91),var(--cn-institution-primary,#082f55))!important}',
      '#cn-student-quick-actions .cn-quick-action{display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:12px!important;min-height:68px!important;padding:12px 14px!important;text-align:left!important;font-size:13px!important;font-weight:800!important}',
      '#cn-student-quick-actions .cn-quick-action svg{width:26px!important;height:26px!important;flex:0 0 26px!important;fill:none!important;stroke:var(--cn-institution-color-3,#48d6b0)!important;stroke-width:1.8!important;stroke-linecap:round!important;stroke-linejoin:round!important}',
      '#cn-student-quick-actions .cn-quick-action span{display:block!important;min-width:0!important}',
      '#cn-student-quick-actions .cn-quick-all-menu{min-height:48px!important;justify-content:center!important;text-align:center!important}',
      '#cn-student-quick-actions .cn-more-handle{width:58px!important;height:5px!important;margin:0 auto 18px!important;border-radius:9px!important;background:#64799b!important}',
      '#cn-student-quick-actions .cn-more-close{position:absolute!important;right:16px!important;top:14px!important;width:42px!important;height:42px!important;min-height:42px!important;border-radius:14px!important;background:#c02b75!important;color:#fff!important;font-size:28px!important}',
      '#cn-student-quick-actions .cn-more-profile{display:flex!important;align-items:center!important;gap:14px!important;min-height:96px!important;margin:0 0 24px!important;padding:14px 16px!important;border-radius:24px!important;background:linear-gradient(110deg,#c32c78,#9bd9bb)!important;color:#fff!important}',
      '#cn-student-quick-actions .cn-more-avatar{width:66px!important;height:66px!important;flex:0 0 66px!important;display:grid!important;place-items:center!important;overflow:hidden!important;border:4px solid #254d84!important;border-radius:50%!important;background:#082f68!important;color:#e91e78!important;font-size:22px!important;font-weight:900!important}',
      '#cn-student-quick-actions .cn-more-avatar img{width:100%!important;height:100%!important;object-fit:cover!important}',
      '#cn-student-quick-actions .cn-more-identity{display:flex!important;flex:1!important;min-width:0!important;flex-direction:column!important;gap:5px!important}',
      '#cn-student-quick-actions .cn-more-identity strong{overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important;color:#fff!important;font-size:17px!important}',
      '#cn-student-quick-actions .cn-more-identity small{color:#d9e5f4!important;font-size:13px!important}',
      '#cn-student-quick-actions .cn-more-settings{color:#082f68!important;font-size:28px!important}',
      '#cn-student-quick-actions .cn-more-section-title{margin:22px 0 14px!important;color:#8299bd!important;font-size:12px!important;font-weight:900!important;letter-spacing:1.5px!important}',
      '#cn-student-quick-actions .cn-more-workspace{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:12px!important}',
      '#cn-student-quick-actions .cn-more-account{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:12px!important}',
      '#cn-student-quick-actions .cn-more-workspace .cn-quick-action,#cn-student-quick-actions .cn-more-account .cn-quick-action{min-height:104px!important;padding:10px 5px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:9px!important;text-align:center!important;border-radius:17px!important;background:#bd286f!important;color:#fff!important;font-size:11px!important}',
      '#cn-student-quick-actions .cn-quick-action .cn-quick-action-icon{width:54px!important;height:54px!important;display:grid!important;place-items:center!important;border-radius:16px!important;background:#bd286f!important;color:#082f68!important}',
      '#cn-student-quick-actions .cn-quick-action .cn-quick-action-icon i{font-size:23px!important}',
      '#cn-student-quick-actions .cn-more-logout{grid-column:1/-1!important;width:100%!important;min-height:58px!important;margin-top:24px!important;border-radius:17px!important;background:#bd286f!important;color:#fff!important;font-size:17px!important;font-weight:900!important}',
      '@media(max-width:390px){#cn-student-quick-actions .cn-more-workspace{grid-template-columns:repeat(2,minmax(0,1fr))!important}#cn-student-quick-actions .cn-more-account{grid-template-columns:repeat(3,minmax(0,1fr))!important}}',
      '#cn-student-bottom-nav .cn-student-nav-primary{margin-top:0!important;color:#fff!important}',
      '}'
    ].join('');
    // Clear legacy glow effects directly on the live drawer nodes as well as
    // through CSS; the original dashboard stylesheet applies shadows to icons.
    function enforceCrispDrawerContent() {
      if (!sidebar) return;
      sidebar.querySelectorAll('.nav-section-label, .nav-section-label *, .nav-premium a, .nav-premium a *, .sidebar-footer-premium, .sidebar-footer-premium *').forEach(function (node) {
        node.style.setProperty('text-shadow','none','important');
        node.style.setProperty('filter','none','important');
        node.style.setProperty('-webkit-filter','none','important');
      });
      sidebar.querySelectorAll('.nav-premium .nav-icon-wrapper').forEach(function (node) {
        // Keep icon tile colours controlled by the premium CSS palette below.
        node.style.setProperty('opacity','1','important');
      });
      sidebar.querySelectorAll('.nav-premium .nav-icon-wrapper i, .nav-premium .nav-icon-wrapper svg').forEach(function (node) {
        node.style.setProperty('color','inherit','important');
        node.style.setProperty('fill','none','important');
        node.style.setProperty('opacity','1','important');
        node.style.setProperty('visibility','visible','important');
        node.style.setProperty('position','relative','important');
        node.style.setProperty('z-index','2','important');
        node.style.setProperty('font-size','19px','important');
      });
      sidebar.querySelectorAll('.nav-premium .nav-icon-bg').forEach(function (node) {
        node.style.setProperty('display','none','important');
      });
      // Let the theme stylesheet control the surface; do not pin the drawer to light mode.
    }
    enforceCrispDrawerContent();
    // Re-apply drawer contrast whenever the user switches portal theme.
    var drawerThemeObserver = new MutationObserver(function () { enforceCrispDrawerContent(); });
    drawerThemeObserver.observe(document.body, {attributes:true, attributeFilter:['class']});

    // Make the Learning Hub disclosure deterministic on touch and desktop.
    // Capture the toggle before legacy handlers can cancel or mis-handle it.
    sidebar.addEventListener('click', function (event) {
      var toggle = event.target && event.target.closest ? event.target.closest('.dropdown-toggle-premium') : null;
      if (!toggle || !sidebar.contains(toggle)) return;
      var parent = toggle.closest('.has-dropdown-premium');
      if (!parent) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.stopImmediatePropagation) event.stopImmediatePropagation();
      var willOpen = !parent.classList.contains('open');
      sidebar.querySelectorAll('.has-dropdown-premium.open').forEach(function (item) {
        if (item !== parent) {
          item.classList.remove('open');
          var otherToggle = item.querySelector(':scope > .dropdown-toggle-premium');
          if (otherToggle) otherToggle.setAttribute('aria-expanded', 'false');
        }
      });
      parent.classList.toggle('open', willOpen);
      toggle.setAttribute('aria-expanded', String(willOpen));
      var submenu = parent.querySelector(':scope > .dropdown-submenu-premium');
      if (submenu) {
        var darkTheme = document.body.classList.contains('dark-mode');
        submenu.style.setProperty('display', willOpen ? 'block' : 'none', 'important');
        submenu.style.setProperty('position', 'static', 'important');
        submenu.style.setProperty('height', 'auto', 'important');
        submenu.style.setProperty('max-height', 'none', 'important');
        submenu.style.setProperty('overflow', 'visible', 'important');
        submenu.style.setProperty('visibility', willOpen ? 'visible' : 'hidden', 'important');
        submenu.style.setProperty('opacity', willOpen ? '1' : '0', 'important');
        submenu.style.setProperty('background', darkTheme ? '#142238' : 'linear-gradient(145deg,#e8f1ff 0%,#f2eaff 55%,#e5f8ff 100%)', 'important');
        submenu.style.setProperty('border', darkTheme ? '1px solid #344760' : '1px solid #cbdaf2', 'important');
        submenu.style.setProperty('border-left', '4px solid var(--cn-institution-primary,var(--institution-primary,#4f72df))', 'important');
        submenu.style.setProperty('border-radius', '14px', 'important');
        submenu.style.setProperty('padding', '8px', 'important');
        submenu.style.setProperty('box-shadow', '0 8px 22px rgba(34,65,125,.12)', 'important');
        submenu.querySelectorAll('a').forEach(function (item) {
          item.style.setProperty('display', 'flex', 'important');
          item.style.setProperty('align-items', 'center', 'important');
          item.style.setProperty('gap', '10px', 'important');
          item.style.setProperty('min-height', '42px', 'important');
          item.style.setProperty('padding', '9px 11px', 'important');
          item.style.setProperty('margin', '3px 0', 'important');
          item.style.setProperty('border-radius', '10px', 'important');
          item.style.setProperty('background', darkTheme ? '#1b2b43' : 'rgba(255,255,255,.96)', 'important');
          item.style.setProperty('color', darkTheme ? '#e5edf7' : '#263b5c', 'important');
          item.style.setProperty('font-size', '13px', 'important');
          item.style.setProperty('font-weight', '700', 'important');
          item.style.setProperty('visibility', 'visible', 'important');
          item.style.setProperty('opacity', '1', 'important');
          item.style.setProperty('filter', 'none', 'important');
        });
        submenu.setAttribute('aria-hidden', String(!willOpen));
      }
      if (willOpen && submenu) {
        // Keep disclosure scrolling inside the fixed drawer. scrollIntoView()
        // can scroll the document behind the drawer on mobile Safari, making
        // the dashboard appear to jump to the content underneath the menu.
        window.setTimeout(function () {
          var navScroller = sidebar.querySelector('.sidebar-nav-premium');
          if (!navScroller) return;
          var itemTop = parent.offsetTop;
          var itemBottom = itemTop + parent.offsetHeight;
          var viewTop = navScroller.scrollTop;
          var viewBottom = viewTop + navScroller.clientHeight;
          if (itemBottom > viewBottom) {
            navScroller.scrollTo({top: itemBottom - navScroller.clientHeight + 12, behavior:'smooth'});
          } else if (itemTop < viewTop) {
            navScroller.scrollTo({top: Math.max(0, itemTop - 12), behavior:'smooth'});
          }
        }, 80);
      }
    }, true);

    var scrim = document.createElement('div');
    scrim.id = 'cn-student-menu-scrim';
    document.body.appendChild(scrim);

    var closeButton = document.getElementById('nchsmMobileClose');
    if (!closeButton) {
      closeButton = document.createElement('button');
      closeButton.id = 'nchsmMobileClose';
      closeButton.className = 'nchsm-mobile-close';
      closeButton.type = 'button';
      closeButton.setAttribute('aria-label', 'Close menu');
      closeButton.innerHTML = '<i class="fas fa-times" aria-hidden="true"></i>';
      sidebar.insertBefore(closeButton, sidebar.firstChild);
    }
    closeButton.addEventListener('click', closeMenu);
    scrim.addEventListener('click', function () { closeMenu(); closeQuickActions(); });

    // The institution logo and name already appear in the main portal header.
    // Do not clone them into the mobile drawer; keep the student profile as its header.
    var duplicateInstitutionBrand = sidebar.querySelector('.cn-sidebar-institution-brand');
    if (duplicateInstitutionBrand) duplicateInstitutionBrand.remove();


    var footer = sidebar.querySelector('.sidebar-footer-premium');
    // Keep the drawer crisp and independently scrollable above its dimming layer.
    // Apply important inline layout overrides: legacy student.html has more-specific
    // active-sidebar rules (top:60px / z-index:10020) that otherwise keep this
    // drawer trapped below the header and beneath the dimming layer.
    if (isMobile()) [
      ['position','fixed'],['top','0'],['right','0'],['bottom','0'],['left','auto'],
      ['width','min(88vw, 420px)'],['height','100dvh'],['max-height','100dvh'],
      ['z-index','2147483647'],['display','grid'],
      ['grid-template-columns','minmax(0, 1fr)'],
      ['grid-template-rows','auto auto minmax(0, 1fr) auto'],
      ['overflow','hidden'],['transform','translateX(105%)'],
      ['opacity','1'],['visibility','hidden'],['filter','none'],
      ['backdrop-filter','none'],['-webkit-backdrop-filter','none']
    ].forEach(function (pair) { sidebar.style.setProperty(pair[0], pair[1], 'important'); });
    scrim.style.setProperty('position','fixed','important');
    scrim.style.setProperty('inset','0','important');
    scrim.style.setProperty('z-index','2147483646','important');
    scrim.style.setProperty('background','rgba(5,16,34,.72)','important');
    scrim.style.setProperty('backdrop-filter','blur(9px)','important');
    scrim.style.setProperty('-webkit-backdrop-filter','blur(9px)','important');
    var drawerScroll = sidebar.querySelector('.sidebar-nav-premium');
    if (drawerScroll && isMobile()) {
      drawerScroll.style.setProperty('display', 'block', 'important');
      drawerScroll.style.setProperty('grid-row', '3', 'important');
      drawerScroll.style.setProperty('flex', 'none', 'important');
      drawerScroll.style.setProperty('flex-basis', 'auto', 'important');
      drawerScroll.style.setProperty('height', '100%', 'important');
      drawerScroll.style.setProperty('min-height', '0', 'important');
      drawerScroll.style.setProperty('max-height', 'none', 'important');
      drawerScroll.style.setProperty('overflow-y', 'scroll', 'important');
      drawerScroll.style.setProperty('overflow-x', 'hidden', 'important');
      drawerScroll.style.setProperty('-webkit-overflow-scrolling', 'touch', 'important');
      drawerScroll.style.setProperty('touch-action', 'pan-y', 'important');
      drawerScroll.style.setProperty('overscroll-behavior-y', 'contain', 'important');
      drawerScroll.style.setProperty('pointer-events', 'auto', 'important');
      drawerScroll.style.setProperty('contain', 'layout paint', 'important');
      drawerScroll.style.setProperty('position', 'relative', 'important');
      drawerScroll.style.setProperty('z-index', '2', 'important');
    }
    var profileLink = linkFor('profile');
    var profileButton = footer && footer.querySelector('[data-cn-profile-action]');
    if (footer && !profileButton) {
      profileButton = document.createElement('button');
      profileButton.type = 'button';
      profileButton.className = 'footer-btn';
      profileButton.setAttribute('data-cn-profile-action', 'true');
      profileButton.innerHTML = '<i class="fas fa-user" aria-hidden="true"></i><span>Profile</span>';
      profileButton.addEventListener('click', function () { if (profileLink) profileLink.click(); closeMenu(); });
      var actions = footer.querySelector('.footer-actions');
      if (actions) actions.insertBefore(profileButton, actions.children[1] || null);
    }
    var logoutLabel = footer && footer.querySelector('#sidebarLogoutBtn span');
    if (logoutLabel) logoutLabel.textContent = 'Sign Out';

    var nav = document.createElement('nav');
    nav.id = 'cn-student-bottom-nav';
    nav.setAttribute('aria-label', 'Student dashboard navigation');
    var icon = {
      home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>',
      learning: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21zM4 5.5v13A2.5 2.5 0 0 1 6.5 16H20"/></svg>',
      plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
      bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>',
      menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>'
    };
    function makeButton(label, svg, cls, action) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'cn-student-nav-item' + (cls ? ' ' + cls : '');
      b.innerHTML = svg + '<span></span>';
      b.querySelector('span').textContent = label;
      b.addEventListener('click', action);
      nav.appendChild(b);
      return b;
    }
    var homeButton = makeButton('Home', icon.home, '', function () { activate('dashboard'); closeMenu(); closeQuickActions(); });
    var timetableButton = makeButton('Timetable', '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3"/></svg>', '', function () { activate('hub-timetable'); closeMenu(); closeQuickActions(); });
    // Raised centre action matches the Student Examination Centre.
    var hubButton = makeButton('More', '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>', 'cn-student-nav-primary', function (event) { if(event){event.preventDefault();event.stopPropagation();} closeMenu(); closeQuickActions(); if(corePanel.classList.contains('show')) closeCoreMenu(); else openCoreMenu(); });
    var financeButton = makeButton('Finance', '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 9h19M16 14h2"/></svg>', '', function () { activate('finance'); closeMenu(); closeQuickActions(); closeCoreMenu(); });
    var menuButton = makeButton('Menu', icon.menu, '', function (event) {
      if (event) { event.preventDefault(); event.stopPropagation(); }
      closeCoreMenu();
      closeQuickActions();
      if (sidebar.classList.contains('active')) closeMenu();
      else openMenu();
    });
    menuButton.setAttribute('aria-expanded', 'false');

    var corePanel = document.createElement('section');
    corePanel.id = 'cn-student-core-menu';
    corePanel.setAttribute('aria-label', 'Student quick access');
    corePanel.innerHTML = '<div class="cn-core-menu-heading"><strong>Quick access</strong><span>Frequently used services</span></div><div class="cn-core-menu-grid"></div><button type="button" class="cn-core-view-all">View all services <i class="fas fa-arrow-right" aria-hidden="true"></i></button>';
    var coreGrid = corePanel.querySelector('.cn-core-menu-grid');
    var coreActionButtons = [];
    var coreActionSeen = Object.create(null);
    var corePinned = [
      {label:'Exams',tab:'cats',icon:'fa-file-pen'},
      {label:'Results',tab:'academic-reports',icon:'fa-chart-column'},
      {label:'NurseIQ',tab:'nurseiq',icon:'fa-brain'},
      {label:'Resources',tab:'resources',icon:'fa-folder-open'},
      {label:'Register Units',tab:'hub-register',icon:'fa-clipboard-check'}
    ];
    function addCoreAction(item) {
      if (!item || !item.tab || coreActionSeen[item.tab]) return;
      var source = linkFor(item.tab);
      if (!source) return;
      coreActionSeen[item.tab] = true;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'cn-core-menu-item';
      button.setAttribute('data-cn-tab', item.tab);
      var iconColor = /exam|assessment|test/i.test(item.tab + ' ' + item.label) ? 'violet' :
        /result|mark|grade|transcript/i.test(item.tab + ' ' + item.label) ? 'blue' :
        /nurseiq|clinical|rotation|placement|health/i.test(item.tab + ' ' + item.label) ? 'rose' :
        /resource|learning|course|library/i.test(item.tab + ' ' + item.label) ? 'teal' :
        /register|unit|enrol/i.test(item.tab + ' ' + item.label) ? 'amber' :
        /calendar|timetable|schedule|attendance/i.test(item.tab + ' ' + item.label) ? 'indigo' :
        /profile|account/i.test(item.tab + ' ' + item.label) ? 'emerald' :
        /support|help|ticket/i.test(item.tab + ' ' + item.label) ? 'cyan' :
        /message|notice|announcement|news/i.test(item.tab + ' ' + item.label) ? 'orange' : 'slate';
      button.setAttribute('data-cn-icon-color', iconColor);
      button.innerHTML = '<span class="cn-core-menu-icon" aria-hidden="true"><i class="fas ' + item.icon + '"></i></span><span class="cn-core-menu-label"></span>';
      button.querySelector('.cn-core-menu-label').textContent = item.label;
      button.addEventListener('click', function () {
        if (button.disabled) return;
        closeCoreMenu();
        activate(item.tab);
        closeMenu();
        closeQuickActions();
      });
      coreGrid.appendChild(button);
      coreActionButtons.push({button:button,source:source,tab:item.tab});
    }
    corePinned.forEach(addCoreAction);
    sourceLinks.forEach(function (source) {
      if (coreActionButtons.length >= 8) return;
      var tab = source.getAttribute('data-tab');
      if (!tab || ['dashboard','hub-timetable','hub-courses','finance'].indexOf(tab) !== -1 || coreActionSeen[tab]) return;
      var labelNode = source.querySelector('.nav-text,[data-nav-label],span');
      var label = (labelNode ? labelNode.textContent : source.textContent || '').replace(/\\s+/g,' ').trim();
      if (!label) label = tab.replace(/[-_]+/g,' ').replace(/\\b\\w/g,function (m) { return m.toUpperCase(); });
      var iconClass = /timetable|calendar|schedule/i.test(tab + ' ' + label) ? 'fa-calendar-days' :
        /announcement|notice|news/i.test(tab + ' ' + label) ? 'fa-bullhorn' :
        /notification|alert/i.test(tab + ' ' + label) ? 'fa-bell' :
        /document|resource|file/i.test(tab + ' ' + label) ? 'fa-folder-open' :
        /profile|account/i.test(tab + ' ' + label) ? 'fa-user' :
        /security|proctor|integrity/i.test(tab + ' ' + label) ? 'fa-shield-halved' :
        /support|help|ticket/i.test(tab + ' ' + label) ? 'fa-headset' :
        /result|mark|grade|transcript/i.test(tab + ' ' + label) ? 'fa-chart-column' :
        /exam|assessment|test/i.test(tab + ' ' + label) ? 'fa-file-pen' :
        /resource|learning|course/i.test(tab + ' ' + label) ? 'fa-book-open' :
        /clinical|rotation|placement/i.test(tab + ' ' + label) ? 'fa-stethoscope' :
        /attendance/i.test(tab + ' ' + label) ? 'fa-calendar-check' : 'fa-layer-group';
      addCoreAction({label:label,tab:tab,icon:iconClass});
    });
    corePanel.querySelector('.cn-core-view-all').addEventListener('click', function () {
      closeCoreMenu();
      closeQuickActions();
      openMenu();
    });
    document.body.appendChild(corePanel);
    var compactMoreStyle = document.createElement('style');
    compactMoreStyle.id = 'cn-student-more-menu-compact-v2';
    compactMoreStyle.textContent = [
      '#cn-student-core-menu{width:min(360px,calc(100vw - 32px))!important;height:auto!important;max-height:min(34dvh,300px)!important;padding:10px!important;border-radius:20px!important;bottom:calc(88px + env(safe-area-inset-bottom))!important;overflow-y:auto!important;overscroll-behavior:contain!important}',
      '#cn-student-core-menu .cn-core-menu-heading{display:flex!important;flex-direction:column!important;gap:1px!important;margin:0 2px 7px!important}',
      '#cn-student-core-menu .cn-core-menu-heading strong{font-size:14px!important;font-weight:800!important;color:var(--cn-text,#243247)!important}',
      '#cn-student-core-menu .cn-core-menu-heading span{font-size:10px!important;color:var(--cn-muted,#718096)!important}',
      '#cn-student-core-menu .cn-core-menu-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:5px!important}',
      '#cn-student-core-menu .cn-core-menu-item{min-height:48px!important;padding:4px 2px!important;gap:3px!important;border-radius:10px!important}',
      '#cn-student-core-menu .cn-core-menu-icon{width:21px!important;height:21px!important;font-size:13px!important}',
      '#cn-student-core-menu .cn-core-menu-label{font-size:9px!important;line-height:1.1!important}',
      '#cn-student-core-menu .cn-core-view-all{display:flex!important;align-items:center!important;justify-content:center!important;gap:7px!important;width:100%!important;min-height:34px!important;margin-top:7px!important;padding:6px 10px!important;border:0!important;border-radius:10px!important;background:var(--cn-institution-primary,var(--institution-primary,#2454d8))!important;color:#fff!important;font:700 11px Inter,system-ui,sans-serif!important}',
      'body:has(#cn-student-core-menu.show) #sidebarRefreshBtn{visibility:hidden!important;pointer-events:none!important}'
    ].join('');
    compactMoreStyle.textContent += [
      '#cn-student-core-menu .cn-core-menu-icon{width:32px!important;height:32px!important;min-width:32px!important;border-radius:11px!important;font-size:17px!important;box-shadow:inset 0 0 0 1px currentColor!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="violet"] .cn-core-menu-icon{color:#7c3aed!important;background:#f1eafe!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="blue"] .cn-core-menu-icon{color:#2563eb!important;background:#eaf1ff!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="rose"] .cn-core-menu-icon{color:#db2777!important;background:#fdebf3!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="teal"] .cn-core-menu-icon{color:#0f8b83!important;background:#e4f7f4!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="amber"] .cn-core-menu-icon{color:#c47a08!important;background:#fff4dc!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="indigo"] .cn-core-menu-icon{color:#4f46e5!important;background:#eeedff!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="emerald"] .cn-core-menu-icon{color:#059669!important;background:#e5f8ef!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="cyan"] .cn-core-menu-icon{color:#0891b2!important;background:#e4f7fc!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="orange"] .cn-core-menu-icon{color:#ea580c!important;background:#fff0e5!important}',
      '#cn-student-core-menu .cn-core-menu-item[data-cn-icon-color="slate"] .cn-core-menu-icon{color:#475569!important;background:#edf1f5!important}',
      '#cn-student-core-menu .cn-core-menu-label{font-weight:700!important;color:var(--cn-text,#243247)!important}'
    ].join('');
    document.head.appendChild(compactMoreStyle);
    function openCoreMenu(){ corePanel.classList.add('show'); hubButton.classList.add('is-active'); hubButton.setAttribute('aria-expanded','true'); }
    function closeCoreMenu(){ corePanel.classList.remove('show'); hubButton.classList.remove('is-active'); hubButton.setAttribute('aria-expanded','false'); }
    hubButton.setAttribute('aria-expanded','false');
    document.addEventListener('click', function(event){
      if(corePanel.classList.contains('show') && !corePanel.contains(event.target) && !hubButton.contains(event.target) && !menuButton.contains(event.target)) closeCoreMenu();
    });

    var quickPanel = document.createElement('section');
    quickPanel.id = 'cn-student-quick-actions';
    quickPanel.setAttribute('aria-label', 'Quick actions');
    quickPanel.innerHTML =
      '<div class="cn-more-handle" aria-hidden="true"></div>' +
      '<button type="button" class="cn-more-close" aria-label="Close More menu">×</button>' +
      '<div class="cn-more-profile"><div class="cn-more-avatar">ST</div><div class="cn-more-identity"><strong>Student</strong><small>Campus Nexus Student Portal</small></div><span class="cn-more-settings" aria-hidden="true">⚙</span></div>' +
      '<h3 class="cn-more-section-title">STUDENT WORKSPACE</h3><div class="cn-quick-grid cn-more-workspace"></div>' +
      '<h3 class="cn-more-section-title">ACCOUNT &amp; SUPPORT</h3><div class="cn-quick-grid cn-more-account"></div>' +
      '<button type="button" class="cn-more-logout"><span aria-hidden="true">⇥</span> Sign out</button>';
    var workspaceGrid = quickPanel.querySelector('.cn-more-workspace');
    var accountGrid = quickPanel.querySelector('.cn-more-account');
    // Build the grouped More sheet from real sidebar links so module
    // entitlements and existing tab handlers remain authoritative.
    var quickActionButtons = [];
    var quickActionSeen = Object.create(null);
    sourceLinks.forEach(function (source) {
      var tab = source.getAttribute('data-tab');
      if (!tab || quickActionSeen[tab] || ['dashboard','hub-courses','cats','finance','academic-reports','nurseiq','resources'].indexOf(tab) !== -1) return;
      quickActionSeen[tab] = true;
      var labelNode = source.querySelector('.nav-text,[data-nav-label],span');
      var label = (labelNode ? labelNode.textContent : source.textContent || '').replace(/\\s+/g,' ').trim();
      if (!label) label = tab.replace(/[-_]+/g,' ').replace(/\\b\\w/g,function (m) { return m.toUpperCase(); });
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'cn-quick-action';
      button.setAttribute('data-cn-tab', tab);
      var iconClass = /timetable|calendar|schedule/i.test(tab + ' ' + label) ? 'fa-calendar-days' :
        /announcement|notice|news/i.test(tab + ' ' + label) ? 'fa-bullhorn' :
        /notification|alert/i.test(tab + ' ' + label) ? 'fa-bell' :
        /document|resource|file/i.test(tab + ' ' + label) ? 'fa-folder-open' :
        /profile|account/i.test(tab + ' ' + label) ? 'fa-user' :
        /security|proctor|integrity/i.test(tab + ' ' + label) ? 'fa-shield-halved' :
        /support|help|ticket/i.test(tab + ' ' + label) ? 'fa-headset' :
        /result|mark|grade|transcript/i.test(tab + ' ' + label) ? 'fa-chart-column' :
        /exam|assessment|test/i.test(tab + ' ' + label) ? 'fa-file-pen' :
        /resource|learning|course/i.test(tab + ' ' + label) ? 'fa-book-open' : 'fa-arrow-right';
      button.innerHTML = '<span class="cn-quick-action-icon" aria-hidden="true"><i class="fas ' + iconClass + '"></i></span><span></span>';
      button.querySelector('span:last-child').textContent = label;
      button.addEventListener('click', function () {
        closeQuickActions();
        activate(tab);
      });
      var group = /profile|security|support|account|setting|logout/i.test(tab + ' ' + label) ? accountGrid : workspaceGrid;
      group.appendChild(button);
      quickActionButtons.push({button:button,source:source,tab:tab});
    });
    // Reuse the portal's real account controls; never create a second sign-out flow.
    var headerName = document.getElementById('header-user-name');
    var headerAdmission = document.getElementById('my_marks_admission');
    if (headerName && headerName.textContent.trim()) {
      quickPanel.querySelector('.cn-more-identity strong').textContent = headerName.textContent.trim();
    }
    if (headerAdmission && headerAdmission.textContent.trim() && headerAdmission.textContent.trim() !== '-') {
      quickPanel.querySelector('.cn-more-identity small').textContent = headerAdmission.textContent.trim();
    }
    var avatarSource = document.getElementById('header-profile-photo');
    if (avatarSource && avatarSource.src) {
      var avatar = quickPanel.querySelector('.cn-more-avatar');
      avatar.innerHTML = '';
      var avatarImage = document.createElement('img');
      avatarImage.src = avatarSource.src;
      avatarImage.alt = '';
      avatar.appendChild(avatarImage);
    }
    quickPanel.querySelector('.cn-more-close').addEventListener('click', closeQuickActions);
    quickPanel.querySelector('.cn-more-logout').addEventListener('click', function () {
      closeQuickActions();
      var logout = sidebar.querySelector('#sidebarLogoutBtn,[id*="logout"],button[aria-label*="Sign out"],button[title*="Sign out"]');
      if (logout) logout.click();
    });
    document.body.appendChild(quickPanel);
    var allMenuButton = document.createElement('button');
    allMenuButton.type = 'button';
    allMenuButton.className = 'cn-quick-all-menu';
    allMenuButton.textContent = 'View all services';
    allMenuButton.addEventListener('click', function () { closeQuickActions(); openMenu(); });
    workspaceGrid.appendChild(allMenuButton);
    function closeQuickActions() { quickPanel.classList.remove('show'); menuButton.setAttribute('aria-expanded', 'false'); }
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { closeMenu(); closeQuickActions(); closeCoreMenu(); }
    });
    document.addEventListener('click', function (event) {
      if (quickPanel.classList.contains('show') && !quickPanel.contains(event.target) && !menuButton.contains(event.target)) closeQuickActions();
    });

    // The app shell may already have injected its older native tab bar; replace it
    // with this shared Student Dashboard navigation in both browser and app modes.
    var oldBar = document.getElementById('cn-native-tabbar');
    if (oldBar) oldBar.remove();
    var earlyBar = document.getElementById('cn-student-bottom-nav');
    if (earlyBar && earlyBar !== nav) earlyBar.remove();
    // Remove bootstrap-only styling so it cannot override the consolidated
    // Examination Centre-style navigation bar.
    var earlyStyleCleanup = document.getElementById('cn-student-early-nav-style');
    if (earlyStyleCleanup) earlyStyleCleanup.remove();
    document.body.appendChild(nav);

    // Hide the bottom navigation while scrolling down; reveal it on upward scroll.
    var navScrollStyle = document.createElement('style');
    navScrollStyle.id = 'cn-student-nav-scroll-hide-v1';
    navScrollStyle.textContent = [
      '#cn-student-bottom-nav{transform:translate3d(0,0,0)!important;opacity:1!important;visibility:visible!important;transition:transform .24s ease,opacity .2s ease,visibility .24s ease!important;will-change:transform}',
      '#cn-student-bottom-nav.cn-nav-scroll-hidden{transform:translate3d(0,115%,0)!important;opacity:0!important;visibility:hidden!important;pointer-events:none!important}',
      '#cn-student-bottom-nav.cn-nav-scroll-hidden:focus-within{transform:translate3d(0,0,0)!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important}',
      '@media(prefers-reduced-motion:reduce){#cn-student-bottom-nav{transition:none!important}}'
    ].join('');
    document.head.appendChild(navScrollStyle);
    var navLastScrollTop = 0;
    var navScrollDirection = 0;
    var navScrollDistance = 0;
    var navScrollFramePending = false;
    function navPanelIsOpen(){
      return (corePanel && corePanel.classList.contains('show')) ||
        (quickPanel && quickPanel.classList.contains('show')) ||
        (sidebar && sidebar.classList.contains('active'));
    }
    function navSetVisible(visible){
      if(visible) nav.classList.remove('cn-nav-scroll-hidden');
      else if(!navPanelIsOpen()) nav.classList.add('cn-nav-scroll-hidden');
    }
    function navHandleScroll(event){
      if(navScrollFramePending) return;
      navScrollFramePending = true;
      window.requestAnimationFrame(function(){
        navScrollFramePending = false;
        var target = event && event.target;
        var top = target === document ? (window.scrollY || document.documentElement.scrollTop || 0) :
          (target && typeof target.scrollTop === 'number' ? target.scrollTop : (window.scrollY || 0));
        if(!isFinite(top)) top = 0;
        var delta = top - navLastScrollTop;
        if(top <= 24){
          navSetVisible(true);
          navScrollDistance = 0;
          navScrollDirection = 0;
        } else if(Math.abs(delta) >= 5){
          var direction = delta > 0 ? 1 : -1;
          if(direction !== navScrollDirection){ navScrollDirection = direction; navScrollDistance = 0; }
          navScrollDistance += Math.abs(delta);
          if(navScrollDistance >= 18){
            if(direction > 0) navSetVisible(false);
            else navSetVisible(true);
            navScrollDistance = 0;
          }
        }
        navLastScrollTop = top;
      });
    }
    window.addEventListener('scroll', navHandleScroll, {passive:true});
    var navMainScroll = document.getElementById('main-content');
    if(navMainScroll) navMainScroll.addEventListener('scroll', navHandleScroll, {passive:true});
    [hubButton,menuButton].forEach(function(button){
      button.addEventListener('click', function(){ navSetVisible(true); });
    });

    function syncActive() {
      var active = sidebar.querySelector('a[data-tab].active');
      var tab = active && active.dataset.tab;
      homeButton.classList.toggle('is-active', !tab || tab === 'dashboard');
      timetableButton.classList.toggle('is-active', tab === 'hub-timetable');
      hubButton.classList.toggle('is-active', corePanel.classList.contains('show'));
      menuButton.classList.toggle('is-active', quickPanel.classList.contains('show'));
      financeButton.classList.toggle('is-active', tab === 'finance');
      hubButton.setAttribute('aria-expanded', String(corePanel.classList.contains('show')));
      coreActionButtons.forEach(function (item) {
        var source = item.source;
        var ancestors = source ? source.parentElement : null;
        var allowed = !!source && !source.hidden &&
          source.getAttribute('aria-hidden') !== 'true' &&
          source.getAttribute('data-cn-entitlement-hidden') !== 'true';
        while (allowed && ancestors && ancestors !== sidebar) {
          if (ancestors.hidden || ancestors.getAttribute('aria-hidden') === 'true' ||
              ancestors.getAttribute('data-cn-entitlement-hidden') === 'true') allowed = false;
          ancestors = ancestors.parentElement;
        }
        item.button.hidden = !allowed;
        item.button.disabled = !allowed;
      });
      // Respect institution module entitlements and any dynamically hidden
      // destinations when rebuilding the mobile More experience.
      quickActionButtons.forEach(function (item) {
        var source = item.source;
        var ancestors = source ? source.parentElement : null;
        var allowed = !!source && !source.hidden &&
          source.getAttribute('aria-hidden') !== 'true' &&
          source.getAttribute('data-cn-entitlement-hidden') !== 'true';
        while (allowed && ancestors && ancestors !== sidebar) {
          if (ancestors.hidden || ancestors.getAttribute('aria-hidden') === 'true' ||
              ancestors.getAttribute('data-cn-entitlement-hidden') === 'true') allowed = false;
          ancestors = ancestors.parentElement;
        }
        item.button.hidden = !allowed;
        item.button.disabled = !allowed;
      });
    }
    var observer = new MutationObserver(syncActive);
    observer.observe(sidebar, {subtree:true, attributes:true, attributeFilter:['class','hidden','aria-hidden','data-cn-entitlement-hidden']});
    syncActive();

    // Remove the legacy header trigger from the mobile interaction path.
    var oldToggle = document.getElementById('mobile-menu-toggle');
    if (oldToggle && isMobile()) {
      // The bottom navigation is the single mobile navigation entry point.
      // Remove the legacy header hamburger so users do not see two Menu controls.
      oldToggle.setAttribute('aria-hidden', 'true');
      oldToggle.setAttribute('tabindex', '-1');
      oldToggle.remove();
    }
    window.addEventListener('resize', function () {
      placeSidebarForViewport();
      if (!isMobile()) { closeMenu(); closeQuickActions(); }
    });
  }
  if (document.readyState !== 'complete') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
  window.addEventListener('appReady', init);
})();