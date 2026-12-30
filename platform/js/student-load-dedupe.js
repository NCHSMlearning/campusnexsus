/* While the portal is starting, many sections ask the database for the same
 * record at once. Identical reads now share one request. This applies only to
 * the first 30 seconds, and any save clears what was shared.
 */
(function () {
  'use strict';
  if (!window.fetch || window.__cnLoadDedupe) return;
  window.__cnLoadDedupe = true;

  const native = window.fetch.bind(window);
  const WINDOW_MS = 30000, KEEP_MS = 10000;
  const started = Date.now();
  const shared = new Map();

  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : '';
    if (!url || url.indexOf('.supabase.co/') === -1 || Date.now() - started > WINDOW_MS) {
      return native(input, init);
    }
    const method = String(init?.method || 'GET').toUpperCase();
    if (method !== 'GET') {
      // A table write or a sign-in change: read everything afresh afterwards.
      const isWrite = (url.includes('/rest/v1/') && !url.includes('/rest/v1/rpc/')) ||
        url.includes('/auth/v1/logout') || url.includes('/auth/v1/token');
      if (isWrite) shared.clear();
      return native(input, init);
    }
    if (init?.signal || !(url.includes('/rest/v1/') || url.includes('/auth/v1/user'))) {
      return native(input, init);
    }

    const headers = new Headers(init?.headers || {});
    const key = [url, ...['authorization', 'apikey', 'accept', 'accept-profile', 'range', 'prefer']
      .map(name => headers.get(name) || '')].join('\n');

    let entry = shared.get(key);
    if (!entry || (entry.done && Date.now() - entry.done > KEEP_MS)) {
      entry = { done: 0, response: native(input, init) };
      shared.set(key, entry);
      entry.response.then(
        response => { entry.done = Date.now(); if (!response.ok && shared.get(key) === entry) shared.delete(key); },
        () => { if (shared.get(key) === entry) shared.delete(key); }
      );
    }
    // The original is never read, so every caller can take its own copy.
    return entry.response.then(response => response.clone());
  };
})();
