/* Campus Nexus global clean-URL enforcement.
 * Canonical browser URLs omit .html. Legacy links remain supported and are
 * redirected to their generated directory/index.html route with query/hash kept.
 */
(function () {
  'use strict';

  var path = window.location.pathname || '/';
  if (/\.html$/i.test(path)) {
    var cleanPath = /\/index\.html$/i.test(path)
      ? path.replace(/index\.html$/i, '')
      : path.replace(/\.html$/i, '/') ;
    if (!cleanPath) cleanPath = '/';
    if (!cleanPath.startsWith('/')) cleanPath = '/' + cleanPath;
    window.location.replace(cleanPath + window.location.search + window.location.hash);
    return;
  }

  function cleanInternalHref(anchor) {
    if (!anchor || !anchor.getAttribute) return;
    var raw = anchor.getAttribute('href');
    if (!raw || raw.charAt(0) === '#' || raw.charAt(0) === '?' ||
        /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) return;
    try {
      var target = new URL(raw, window.location.href);
      if (target.origin !== window.location.origin ||
          !/\.html$/i.test(target.pathname)) return;
      var clean = /\/index\.html$/i.test(target.pathname)
        ? target.pathname.replace(/index\.html$/i, '')
        : target.pathname.replace(/\.html$/i, '/') ;
      anchor.setAttribute('href', clean + target.search + target.hash);
    } catch (_) {}
  }

  function normalizeLinks(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('a[href]').forEach(cleanInternalHref);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      normalizeLinks(document);
    }, { once: true });
  } else {
    normalizeLinks(document);
  }

  // Also normalize links added later by dashboards and dynamically rendered menus.
  if (typeof MutationObserver !== 'undefined' && document.documentElement) {
    var observer = new MutationObserver(function (records) {
      records.forEach(function (record) {
        record.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) {
            if (node.matches && node.matches('a[href]')) cleanInternalHref(node);
            normalizeLinks(node);
          }
        });
      });
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();

// Build marker: 2026-12-02 global clean URL rollout, including index.html paths.

// Cache generation: global clean URL enforcement v3.
