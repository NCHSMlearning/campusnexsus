/* Campus Nexus unified mobile scrolling repair v1.
 * Mobile pages use the document as the primary vertical scroller.
 * Drawers and deliberate horizontal data grids retain independent scrolling.
 */
(function () {
  'use strict';
  if (window.__CN_SCROLL_REPAIR_V1__) return;
  window.__CN_SCROLL_REPAIR_V1__ = true;

  var style = document.createElement('style');
  style.id = 'cn-unified-scroll-repair-v1';
  style.textContent = `
    @media (max-width: 1023px) {
      html, body {
        width: 100% !important;
        max-width: 100% !important;
        min-height: 100% !important;
        height: auto !important;
        max-height: none !important;
        overflow-x: hidden !important;
        overflow-y: auto !important;
        overscroll-behavior-y: auto !important;
        -webkit-overflow-scrolling: touch !important;
      }
      html { touch-action: pan-y !important; }
      body {
        position: relative !important;
        min-height: 100dvh !important;
        touch-action: pan-y !important;
      }
      /* Sidebar-open classes must not permanently lock the page. The drawer
         is fixed and independently scrollable, so the document can remain usable. */
      body.mobile-sidebar-open,
      body.nchsm-nav-open {
        overflow-x: hidden !important;
        overflow-y: auto !important;
        overscroll-behavior-y: auto !important;
      }
      .container, .main, #mainContent, #main-content, #main-content.main,
      #mainContent.main, #app-content, .ia-app, .ia-main, .ia-content,
      main, .tab-content.active, [data-view-panel], .ia-view {
        height: auto !important;
        min-height: 0 !important;
        max-height: none !important;
        overflow: visible !important;
        position: relative !important;
        inset: auto !important;
        overflow-y: visible !important;
        position: relative;
        touch-action: pan-y !important;
      }
      #main-content.main, #mainContent.main, .main, .ia-main {
        box-sizing: border-box !important;
        width: 100% !important;
        max-width: 100% !important;
        margin-left: 0 !important;
        padding-bottom: max(48px, env(safe-area-inset-bottom)) !important;
      }
      .sidebar, #sidebar, .sidebar-premium, .ia-sidebar, #iaSidebar,
      #exam-sidebar {
        position: fixed !important;
        top: 0 !important;
        bottom: 0 !important;
        height: 100dvh !important;
        max-height: 100dvh !important;
        overflow-x: hidden !important;
        overflow-y: auto !important;
        -webkit-overflow-scrolling: touch !important;
        overscroll-behavior: contain !important;
        touch-action: pan-y !important;
      }
      .sidebar nav, .sidebar .nav, #mainNav, .sidebar-nav-premium,
      .ia-sidebar nav, #iaNav, #exam-sidebar .exam-nav {
        min-height: 0 !important;
        max-height: 100% !important;
        overflow-x: hidden !important;
        overflow-y: auto !important;
        -webkit-overflow-scrolling: touch !important;
        overscroll-behavior: contain !important;
        touch-action: pan-y !important;
      }
      /* Preserve intentional horizontal table scrolling without swallowing
         vertical gestures on the surrounding document. */
      .table-responsive, .table-scroll, .assessments-table-container,
      [data-horizontal-scroll], .nchsm-exam-table-scroll, .niq-table-wrap {
        max-width: 100% !important;
        overflow-x: auto !important;
        -webkit-overflow-scrolling: touch !important;
        overscroll-behavior-x: contain !important;
        touch-action: pan-x pan-y !important;
      }
      input, select, textarea { font-size: 16px !important; }
      #cn-native-tabbar { padding-bottom: calc(7px + env(safe-area-inset-bottom)) !important; }
    }
  `;
  (document.head || document.documentElement).appendChild(style);

  function unlockIfDrawerClosed() {
    var path = (location.pathname || '').toLowerCase();
    var sidebar = document.querySelector('#iaSidebar, .ia-sidebar, #sidebar, .sidebar-premium, #exam-sidebar');
    var open = !!(sidebar && (
      sidebar.classList.contains('active') ||
      sidebar.classList.contains('open') ||
      sidebar.classList.contains('mobile-open') ||
      sidebar.classList.contains('cn-app-open') ||
      sidebar.classList.contains('show')
    ));
    var scrim = document.querySelector('#overlay.active, .overlay.active, #cn-native-menu-scrim.show, .mobile-scrim.show');
    if (!open && !scrim) {
      document.body.classList.remove('mobile-sidebar-open', 'nchsm-nav-open');
      if (document.body.style.overflow === 'hidden') document.body.style.removeProperty('overflow');
      if (document.body.style.overflowY === 'hidden') document.body.style.removeProperty('overflow-y');
    }
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    if (target.closest('#overlay, .overlay, #cn-native-menu-scrim, [data-close-sidebar], .mobile-nav-toggle, #mobile-menu-toggle, #mobileNavToggle, .mobile-toggle')) {
      window.setTimeout(unlockIfDrawerClosed, 80);
    }
    if (target.closest('.sidebar a, #sidebar a, .ia-sidebar a, #iaSidebar a, #exam-sidebar a')) {
      window.setTimeout(unlockIfDrawerClosed, 120);
    }
  }, true);

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') window.setTimeout(unlockIfDrawerClosed, 50);
  });

  if (window.MutationObserver && document.body) {
    var observer = new MutationObserver(function () {
      if (!document.querySelector('#overlay.active, .overlay.active, #cn-native-menu-scrim.show')) {
        unlockIfDrawerClosed();
      }
    });
    observer.observe(document.body, {subtree:true, attributes:true, attributeFilter:['class','style']});
  }
  window.addEventListener('pageshow', unlockIfDrawerClosed);
  window.addEventListener('orientationchange', function () {
    window.setTimeout(unlockIfDrawerClosed, 150);
  });
})();
