/* Header bell for students: alerts when a result or an academic document is released.
 * Read-only: it uses records the signed-in student can already see. Which alerts
 * have been opened is remembered on this device.
 */
(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const client = () => window.db?.supabase || window.supabaseClient || null;
  const profile = () => window.currentUserProfile || window.db?.currentUserProfile || {};
  const userId = () => String(window.currentUserId || window.db?.currentUserId || profile().user_id || '').trim();
  const RECENT_MS = 60 * 24 * 60 * 60 * 1000;
  const ICONS = { result: 'fa-square-poll-vertical', document: 'fa-file-circle-check', notice: 'fa-bullhorn' };

  let alerts = [], lastLoad = 0, loading = false;

  const seenKey = () => 'cn-seen-alerts:' + userId();
  function seen() {
    try { return new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]')); } catch (_) { return new Set(); }
  }
  function markSeen() {
    try { localStorage.setItem(seenKey(), JSON.stringify(alerts.map(a => a.id))); } catch (_) {}
  }

  // One alert per released item; marks themselves are never shown here.
  function buildAlerts(marks, retakes, documents, notices, now) {
    const list = new Map();
    const add = (id, kind, title, text, date, tab) => {
      const time = new Date(date || 0).getTime();
      if (!time || now - time > RECENT_MS || list.has(id)) return;
      list.set(id, { id, kind, title, text, time, tab });
    };
    marks.forEach(m => add('mark:' + m.id + ':' + (m.published_at || ''), 'result', 'Result released',
      m.subject_name || 'A unit result', m.published_at, 'academic-reports'));
    retakes.forEach(r => add('retake:' + r.id, 'result', 'Retake result recorded',
      r.subject_name || 'A retake result', r.created_at, 'academic-reports'));
    documents.filter(d => String(d.status || 'issued').toLowerCase() !== 'revoked').forEach(d =>
      add('doc:' + (d.id || d.document_number), 'document', 'Document issued',
        String(d.document_type || 'Academic document').replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        d.issued_at, 'graduation-documents'));
    notices.forEach(n => add('notice:' + n.id, 'notice', n.title || n.subject || 'Notice',
      n.message || n.message_content || '', n.created_at, 'messages'));
    return [...list.values()].sort((a, b) => b.time - a.time).slice(0, 12);
  }

  function render() {
    const bell = byId('notificationToggle');
    const panel = byId('nchsm-notification-panel');
    if (!bell || !panel) return;
    const opened = seen();
    const unread = alerts.filter(a => !opened.has(a.id)).length;

    const badge = bell.querySelector('.nchsm-notification-count');
    if (badge) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.style.setProperty('display', unread ? '' : 'none', unread ? '' : 'important');
    }
    bell.setAttribute('aria-label', unread ? 'Notifications, ' + unread + ' new' : 'Notifications');

    const body = panel.querySelector('.nchsm-notification-panel-body');
    if (!body) return;
    let host = byId('cnReleaseAlerts');
    if (!host) {
      host = document.createElement('div');
      host.id = 'cnReleaseAlerts';
      host.style.cssText = 'max-height:46vh;overflow-y:auto;border-bottom:1px solid #e8eef5;margin-bottom:6px';
      body.prepend(host);
    }
    host.innerHTML = alerts.length ? alerts.map(a =>
      '<button type="button" class="nchsm-notification-link" data-alert-tab="' + a.tab + '">' +
        '<i class="fas ' + ICONS[a.kind] + '"></i><span><strong>' + esc(a.title) +
        (opened.has(a.id) ? '' : ' <em style="font-style:normal;font-size:10px;font-weight:800;color:#fff;background:#dc2626;border-radius:8px;padding:1px 6px">NEW</em>') +
        '</strong><small>' + esc(a.text.slice(0, 90)) + ' · ' +
        new Date(a.time).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }) + '</small></span></button>'
    ).join('') : '<p style="margin:0;padding:12px;font-size:13px;color:#64748b">No new results or documents yet. We will show them here.</p>';
  }

  async function load() {
    const sb = client(), id = userId(), p = profile();
    if (!sb || !id || !p.institution_id || loading) return;
    loading = true;
    try {
      const admissions = [...new Set([p.admission_number, p.student_id].filter(Boolean).map(String))];
      const since = new Date(Date.now() - RECENT_MS).toISOString();
      const none = Promise.resolve({ data: [] });
      const [marks, retakes, documents, notices] = await Promise.all([
        admissions.length ? sb.from('student_marks').select('id,subject_name,published_at')
          .in('admission_number', admissions).eq('published', true).eq('approval_status', 'approved')
          .gte('published_at', since).order('published_at', { ascending: false }).limit(20) : none,
        admissions.length ? sb.from('student_retakes').select('id,subject_name,created_at')
          .in('admission_number', admissions).gte('created_at', since).limit(20) : none,
        sb.rpc('get_my_graduation_documents_status'),
        sb.from('notifications').select('id,title,subject,message,message_content,created_at')
          .or('user_id.eq.' + id + ',recipient_id.eq.' + id)
          .gte('created_at', since).order('created_at', { ascending: false }).limit(10)
      ]);
      [marks, retakes, documents, notices].forEach(result => {
        if (result.error) console.warn('[Release alerts]', result.error.message);
      });
      alerts = buildAlerts(marks.data || [], retakes.data || [], documents.data?.documents || [], notices.data || [], Date.now());
      lastLoad = Date.now();
      render();
    } catch (error) {
      console.warn('[Release alerts] could not load:', error.message);
    } finally {
      loading = false;
    }
  }

  function start() {
    const badge = document.querySelector('#notificationToggle .nchsm-notification-count');
    if (badge && !lastLoad) badge.style.setProperty('display', 'none', 'important');
    // The student context arrives after sign-in; try until it does.
    let tries = 0;
    const wait = setInterval(() => {
      if (lastLoad || ++tries > 60) return clearInterval(wait);
      load();
    }, 1000);
    // Opening the bell shows what is new, then counts it as seen.
    document.addEventListener('click', event => {
      const panel = byId('nchsm-notification-panel');
      const item = event.target.closest?.('[data-alert-tab]');
      if (item) {
        const tab = item.getAttribute('data-alert-tab');
        if (panel) panel.hidden = true;
        const nav = document.querySelector('a[data-tab="' + tab + '"]');
        if (nav) nav.click(); else location.hash = tab;
        return;
      }
      if (event.target.closest?.('#notificationToggle') && alerts.length) {
        render();
        markSeen();
        const count = document.querySelector('#notificationToggle .nchsm-notification-count');
        if (count) count.style.setProperty('display', 'none', 'important');
      }
    }, true);
    const refresh = () => { if (!document.hidden && Date.now() - lastLoad > 60000) load(); };
    document.addEventListener('visibilitychange', refresh);
    setInterval(refresh, 5 * 60000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
