/* Responsive horizontal scrolling for wide Super Admin data tables. */
(function () {
  'use strict';
  if (window.__cnSuperAdminMobileTablesReady) return;
  window.__cnSuperAdminMobileTablesReady = true;

  const selector = '#main-content table, main table, .tab-content table, .content-section table';
  function enhance(root) {
    const tables = [];
    if (root?.matches?.('table')) tables.push(root);
    root?.querySelectorAll?.(selector).forEach(table => tables.push(table));
    tables.forEach(table => {
      if (!table.isConnected || table.closest('[data-cn-mobile-table-scroll]')) return;
      const parent = table.parentElement;
      if (!parent) return;
      if (parent.scrollWidth > parent.clientWidth + 8) {
        parent.style.maxWidth = '100%';
        parent.style.overflowX = 'auto';
        parent.style.webkitOverflowScrolling = 'touch';
        parent.style.overscrollBehaviorX = 'contain';
      } else {
        const wrap = document.createElement('div');
        wrap.dataset.cnMobileTableScroll = 'true';
        wrap.style.cssText = 'display:block;width:100%;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;';
        table.parentNode.insertBefore(wrap, table);
        wrap.appendChild(table);
      }
      table.style.minWidth = table.style.minWidth || '640px';
      table.style.width = table.style.width || '100%';
    });
  }
  function run() { enhance(document); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else run();
  const observer = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
    if (node.nodeType === 1) enhance(node);
  })));
  observer.observe(document.documentElement, { childList: true, subtree: true });
  console.info('[Campus Nexus] Super Admin mobile table scrolling ready.');
})();