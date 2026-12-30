/* Review student blog posts, for institution admins and the platform super admin.
 * Opens from any element with [data-blog-review]. The database decides which
 * posts each administrator may see and publish.
 */
(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const client = () => [window.sb, window.db?.supabase, window.supabaseClient, window.supabase]
    .find(c => c && typeof c.rpc === 'function') || null;
  const day = v => v ? new Date(v).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const LABELS = { pending: 'Waiting for review', approved: 'Published', rejected: 'Declined' };

  let posts = [], filter = 'pending';

  const CSS = '#cnBlogReview{position:fixed;inset:0;z-index:100000;background:rgba(8,20,38,.62);display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:24px 12px}' +
    '#cnBlogReview .br-box{width:min(820px,100%);background:#fff;color:#172d49;border-radius:18px;padding:20px;box-shadow:0 24px 60px rgba(0,0,0,.35)}' +
    '#cnBlogReview h2{margin:0;font-size:20px}#cnBlogReview .br-head{display:flex;justify-content:space-between;gap:12px;align-items:center}' +
    '#cnBlogReview button{border:1px solid #cfdbe8;background:#fff;color:#172d49;border-radius:10px;padding:8px 14px;font-weight:700;cursor:pointer}' +
    '#cnBlogReview button[aria-pressed="true"]{background:#0a3f8f;border-color:#0a3f8f;color:#fff}' +
    '#cnBlogReview button.br-publish{background:#0f7b4f;border-color:#0f7b4f;color:#fff}#cnBlogReview button.br-decline{color:#b42318;border-color:#f1b8b2}' +
    '#cnBlogReview .br-row{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}' +
    '#cnBlogReview article{border:1px solid #e2eaf3;border-radius:14px;padding:16px;margin-top:12px}' +
    '#cnBlogReview article h3{margin:0 0 4px;font-size:17px}#cnBlogReview .br-meta{font-size:12px;color:#61748c}' +
    '#cnBlogReview .br-text{white-space:pre-wrap;line-height:1.6;font-size:14px;max-height:260px;overflow-y:auto;margin:10px 0;overflow-wrap:anywhere}' +
    '#cnBlogReview img{max-width:100%;max-height:200px;border-radius:10px;margin-top:10px}';

  function render(message) {
    const host = byId('cnBlogReview');
    if (!host) return;
    const count = status => posts.filter(p => p.status === status).length;
    const shown = posts.filter(p => p.status === filter);
    host.querySelector('.br-tabs').innerHTML = Object.keys(LABELS).map(s =>
      '<button type="button" data-br-filter="' + s + '" aria-pressed="' + (s === filter) + '">' + LABELS[s] + ' (' + count(s) + ')</button>').join('');
    host.querySelector('.br-list').innerHTML = message ? '<p>' + esc(message) + '</p>' : shown.length ? shown.map(p =>
      '<article><h3>' + esc(p.title) + '</h3><div class="br-meta">' +
        [p.author_name, p.institution_name, p.category, day(p.created_at)].filter(Boolean).map(esc).join(' · ') + '</div>' +
        (/^https:\/\//i.test(p.featured_image || '') ? '<img alt="" src="' + esc(p.featured_image) + '">' : '') +
        '<div class="br-text">' + esc(p.content) + '</div>' +
        (p.rejection_reason ? '<div class="br-meta">Reason given: ' + esc(p.rejection_reason) + '</div>' : '') +
        '<div class="br-row">' +
          (p.status !== 'approved' ? '<button type="button" class="br-publish" data-br-id="' + esc(p.id) + '" data-br-decide="approved">Publish on website</button>' : '') +
          (p.status !== 'rejected' ? '<button type="button" class="br-decline" data-br-id="' + esc(p.id) + '" data-br-decide="rejected">' +
            (p.status === 'approved' ? 'Take down' : 'Decline') + '</button>' : '') +
        '</div></article>').join('') : '<p>No posts here.</p>';
  }

  async function load() {
    const sb = client();
    if (!sb) return render('The portal is still loading. Close this and try again.');
    render('Loading posts…');
    const { data, error } = await sb.rpc('blog_posts_for_review');
    if (error) return render('Posts could not be loaded: ' + error.message);
    posts = data || [];
    render();
  }

  function open() {
    if (byId('cnBlogReview')) return;
    if (!byId('cnBlogReviewStyle')) {
      const style = document.createElement('style');
      style.id = 'cnBlogReviewStyle';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    const host = document.createElement('div');
    host.id = 'cnBlogReview';
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-label', 'Student blog review');
    host.innerHTML = '<div class="br-box"><div class="br-head"><h2>Student blog review</h2>' +
      '<button type="button" data-br-close>Close</button></div>' +
      '<p class="br-meta">Published posts appear on the public Campus Nexus website with the student\'s name and institution.</p>' +
      '<div class="br-row br-tabs"></div><div class="br-list"></div></div>';
    document.body.appendChild(host);
    load();
  }

  async function decide(id, decision) {
    let reason = null;
    if (decision === 'rejected') {
      reason = window.prompt('Why is this post not being published? The student will see this.');
      if (reason === null) return;
    } else if (!window.confirm('Publish this post on the public website?')) return;
    const { error } = await client().rpc('review_blog_post', { p_id: id, p_decision: decision, p_reason: reason });
    if (error) return window.alert('Could not save: ' + error.message);
    await load();
  }

  document.addEventListener('click', event => {
    const target = event.target;
    if (!target.closest) return;
    if (target.closest('[data-blog-review]')) {
      // Kept away from the portal's own menu handlers, which expect a page to switch to.
      event.preventDefault();
      event.stopPropagation();
      return open();
    }
    const host = target.closest('#cnBlogReview');
    if (!host) return;
    event.stopPropagation();
    const tab = target.closest('[data-br-filter]');
    const action = target.closest('[data-br-decide]');
    if (target.closest('[data-br-close]') || target === host) host.remove();
    else if (tab) { filter = tab.getAttribute('data-br-filter'); render(); }
    else if (action) decide(action.getAttribute('data-br-id'), action.getAttribute('data-br-decide'));
  }, true);
})();
