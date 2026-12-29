/* Campus Nexus unified scrolling repair v3.
 * Mobile document is the sole primary vertical scroller. Fixed navigation drawers
 * and deliberate horizontal data grids keep their own independent scrolling.
 */
(function () {
  'use strict';
  if (window.__CN_SCROLL_REPAIR_V3__) return;
  window.__CN_SCROLL_REPAIR_V3__ = true;

  var style = document.createElement('style');
  style.id = 'cn-unified-scroll-repair-v3';
  style.textContent = `
    @media (max-width: 1023px) {
      html.cn-modal-scroll-locked { overflow-y: hidden !important; }
      html {
        width: 100% !important;
        max-width: 100% !important;
        min-height: 100% !important;
        height: auto !important;
        overflow-x: hidden !important;
        overflow-y: auto !important;
        overscroll-behavior-y: auto !important;
        -webkit-overflow-scrolling: touch !important;
        touch-action: pan-y !important;
      }
      body {
        width: 100% !important;
        max-width: 100% !important;
        min-height: 100dvh !important;
        height: auto !important;
        max-height: none !important;
        margin-bottom: 0 !important;
        overflow-x: hidden !important;
        overflow-y: visible !important;
        position: relative !important;
        overscroll-behavior-y: auto !important;
        touch-action: pan-y !important;
      }

      /* Main document flow: do not create nested fixed-height vertical scrollers. */
      .container, .main, #mainContent, #main-content, #app-content,
      .ia-app, .ia-main, .ia-content, .ia-view, [data-view-panel],
      .tab-content.active, main, .content, .content-wrapper,
      .dashboard-content, .dashboard-main, .page-content,
      .main-content, .main-container, #content, #contentArea {
        box-sizing: border-box !important;
        height: auto !important;
        min-height: 0 !important;
        max-height: none !important;
        overflow: visible !important;
        overflow-x: visible !important;
        overflow-y: visible !important;
        position: relative !important;
        inset: auto !important;
        touch-action: pan-y !important;
      }
      .container, #app-content, .ia-app, main { min-height: 100dvh !important; }
      /* Long dashboards must grow with their full content, not trap the gesture
         inside a viewport-sized wrapper or clip the final cards/actions. */
      .dashboard-content, .dashboard-main, .page-content, .main-content,
      .main-container, .content-wrapper, #content, #contentArea {
        height: auto !important;
        min-height: 0 !important;
        max-height: none !important;
        overflow: visible !important;
        contain: none !important;
        -webkit-overflow-scrolling: auto !important;
      }
      body > * { max-height: none; }
      #app, #root, #dashboard, #dashboardRoot {
        height: auto !important;
        min-height: 100dvh !important;
        max-height: none !important;
        overflow: visible !important;
      }
      #main-content.main, #mainContent.main, .main, .ia-main {
        width: 100% !important;
        max-width: 100% !important;
        margin-left: 0 !important;
        padding-bottom: max(52px, env(safe-area-inset-bottom)) !important;
      }
      .tab-content.active { min-height: 0 !important; }

      /* Fixed drawers are the only vertical scroll containers besides the document. */
      .sidebar, #sidebar, .sidebar-premium, .ia-sidebar, #iaSidebar,
      #exam-sidebar {
        position: fixed !important;
        max-height: 100dvh !important;
        min-height: 0 !important;
        overflow-x: hidden !important;
        overflow-y: auto !important;
        -webkit-overflow-scrolling: touch !important;
        overscroll-behavior-y: contain !important;
        touch-action: pan-y !important;
      }

      /* Scroll the actual navigation list, not just its fixed parent.
         Do not override each dashboard's own top offset or drawer height. */
      .sidebar nav, .sidebar .nav, #mainNav, #sidebar #mainNav,
      .sidebar-nav-premium, #sidebar .sidebar-nav-premium,
      .ia-sidebar nav, .ia-nav, #iaNav, #exam-sidebar .exam-nav {
        display: block !important;
        flex: 1 1 auto !important;
        min-height: 0 !important;
        height: auto !important;
        max-height: 100% !important;
        overflow-x: hidden !important;
        overflow-y: auto !important;
        -webkit-overflow-scrolling: touch !important;
        overscroll-behavior-y: contain !important;
        touch-action: pan-y !important;
        scrollbar-width: thin;
      }
      .sidebar, #sidebar, .sidebar-premium, .ia-sidebar, #iaSidebar,
      #exam-sidebar {
        display: flex !important;
        flex-direction: column !important;
        min-height: 0 !important;
      }
      .sidebar-header, .sidebar-header-premium,
      .sidebar-footer-premium, .ia-sidebar-search, .ia-sidebar-bottom {
        flex: 0 0 auto !important;
      }

      /* Keep data grids horizontally scrollable while allowing vertical page gestures. */
      .table-responsive, .table-scroll, .assessments-table-container,
      [data-horizontal-scroll], .nchsm-exam-table-scroll, .niq-table-wrap {
        display: block;
        max-width: 100% !important;
        overflow-x: auto !important;
        -webkit-overflow-scrolling: touch !important;
        overscroll-behavior-x: contain !important;
        touch-action: pan-x pan-y !important;
      }
      input, select, textarea { font-size: 16px !important; }
      #cn-native-tabbar {
        padding-bottom: calc(7px + env(safe-area-inset-bottom)) !important;
      }
    }
  `;
  (document.head || document.documentElement).appendChild(style);

  function syncDrawerState() {
    var selectors = '#iaSidebar, .ia-sidebar, #sidebar, .sidebar-premium, #exam-sidebar';
    var sidebar = document.querySelector(selectors);
    var drawerOpen = !!(sidebar && (
      sidebar.classList.contains('active') ||
      sidebar.classList.contains('open') ||
      sidebar.classList.contains('mobile-open') ||
      sidebar.classList.contains('cn-app-open') ||
      sidebar.classList.contains('show')
    ));
    var scrim = document.querySelector(
      '#overlay.active, .overlay.active, #cn-native-menu-scrim.show, .mobile-scrim.show'
    );
    var bodyStyle = document.body.getAttribute('style') || '';
    var modalLocked = document.body.style.overflow === 'hidden' || /(?:^|;)\\s*overflow-y?\\s*:\\s*hidden/i.test(bodyStyle);
    document.documentElement.classList.toggle('cn-modal-scroll-locked', modalLocked);
    if (!drawerOpen && !scrim) {
      // Remove only what is there. classList.remove() rewrites the class
      // attribute even when nothing changes, which would wake the observer
      // below again and loop on every frame.
      ['mobile-sidebar-open', 'nchsm-nav-open'].forEach(function (name) {
        if (document.body.classList.contains(name)) document.body.classList.remove(name);
      });
    }
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    if (target.closest('#overlay, .overlay, #cn-native-menu-scrim, [data-close-sidebar], .mobile-nav-toggle, #mobile-menu-toggle, #mobileNavToggle, .mobile-toggle, .sidebar a, #sidebar a, .ia-sidebar a, #iaSidebar a, #exam-sidebar a')) {
      window.setTimeout(syncDrawerState, 80);
      window.setTimeout(syncDrawerState, 260);
    }
  }, true);
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') window.setTimeout(syncDrawerState, 60);
  });
  if (window.MutationObserver && document.body) {
    var observer = new MutationObserver(function () {
      window.requestAnimationFrame(syncDrawerState);
    });
    observer.observe(document.body, {subtree:true, attributes:true, attributeFilter:['class','style']});
  }
  window.addEventListener('pageshow', syncDrawerState);
  window.addEventListener('orientationchange', function () {
    window.setTimeout(syncDrawerState, 180);
  });
  syncDrawerState();
})();
