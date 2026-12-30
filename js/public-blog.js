/* Published student posts on the public website (home page and /blog). */
(function () {
  'use strict';
  const URL_BASE = 'https://irahplkvocaakjxuisto.supabase.co/rest/v1/rpc/public_blog_posts';
  const KEY = 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const day = v => v ? new Date(v).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const image = p => /^https:\/\//i.test(p.featured_image || '')
    ? '<img src="' + esc(p.featured_image) + '" alt="" loading="lazy" style="width:100%;height:180px;object-fit:cover;border-radius:12px;margin-bottom:12px">' : '';
  const byline = p => [p.author_name, p.institution_name, day(p.published_at)].filter(Boolean).map(esc).join(' · ');

  async function fetchPosts(body) {
    const response = await fetch(URL_BASE, {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error('Posts unavailable (' + response.status + ')');
    return response.json();
  }

  const card = p => '<article class="article" style="background:var(--card,#fff);color:inherit;border:1px solid rgba(120,140,165,.28);border-radius:18px;padding:20px">' +
    image(p) + '<span class="tag">' + esc(p.category) + '</span>' +
    '<h3 style="margin:10px 0 8px"><a href="/blog?post=' + encodeURIComponent(p.slug) + '">' + esc(p.title) + '</a></h3>' +
    '<p>' + esc(p.excerpt) + '…</p><div class="meta" style="font-size:12px;opacity:.75">' + byline(p) + '</div>' +
    '<a class="read" href="/blog?post=' + encodeURIComponent(p.slug) + '">Read the story →</a></article>';

  async function start() {
    const list = document.getElementById('studentPosts');
    if (!list) return;
    const slug = list.dataset.reader === 'true' ? new URLSearchParams(location.search).get('post') : null;
    const limit = Number(list.dataset.limit || 12);
    try {
      const posts = await fetchPosts({ p_slug: slug, p_limit: limit });
      if (slug) {
        const post = posts[0];
        list.style.display = 'block';
        list.innerHTML = post
          ? '<article class="article" style="max-width:760px;margin:0 auto;padding:28px"><a class="read" href="/blog">← All posts</a>' +
            '<h2 style="margin:14px 0 6px">' + esc(post.title) + '</h2><div class="meta" style="font-size:13px;opacity:.75;margin-bottom:16px">' + byline(post) + '</div>' +
            image(post) + '<div style="white-space:pre-wrap;line-height:1.8;overflow-wrap:anywhere">' + esc(post.content) + '</div></article>'
          : '<p>This post is not available. <a href="/blog">See all posts</a>.</p>';
        if (post) document.title = post.title + ' | Campus Nexus Journal';
        list.scrollIntoView();
      } else if (posts.length) {
        list.innerHTML = posts.map(card).join('');
      }
    } catch (error) {
      console.warn('[Student blog]', error.message);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
