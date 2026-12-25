/* Student portal, phone view only: new icons and colours for the menu tiles.
   Include after campus-nexus-student-mobile-nav.js. Desktop is not affected. */
(function () {
  'use strict';

  const ICONS = {
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>',
    timetable: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    register: '<path d="M9 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3"/><rect x="9" y="2.5" width="6" height="4" rx="1"/><path d="M12 11v6M9 14h6"/>',
    lecture: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v3M8 21l4-2 4 2M7 8h7M7 12h4"/>',
    exam: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5M14 3l5 5M14 3v5h5v2"/><path d="m13 19.5.6-3 5-5a1.6 1.6 0 0 1 2.300 2.300l-5 5z"/>',
    graduation: '<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.500 2.700 3 6 3s6-1.500 6-3v-4.500M22 9v5"/>',
    learning: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="m10 8 5 2.500-5 2.500zM2 20h20"/>',
    attendance: '<circle cx="9" cy="8" r="4"/><path d="M2.500 21c.8-4 3.300-6 6.500-6 1.500 0 2.800.4 3.900 1.200M15 17l2 2 4-4.500"/>',
    enrollment: '<circle cx="10" cy="8" r="4"/><path d="M3 21c.8-4 3.500-6 7-6 1 0 2 .2 2.800.5M18 14v6M15 17h6"/>',
    hostel: '<path d="M3 19V5M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11" r="2"/>',
    reviews: '<path d="m12 3 2.700 5.600 6.100.8-4.500 4.200 1.200 6-5.500-3-5.500 3 1.200-6-4.500-4.200 6.100-.8z"/>',
    messages: '<path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/><path d="M8 10.500h.01M12 10.500h.01M16 10.500h.01"/>',
    blog: '<path d="M4 20h16M5 16l-.5 3.500L8 19 19 8a2.100 2.100 0 0 0-3-3zM14 7l3 3"/>',
    newsletter: '<path d="M3 10v4a1 1 0 0 0 1 1h3l9 5V4L7 9H4a1 1 0 0 0-1 1zM19 9a4 4 0 0 1 0 6M7 15l1.500 5h3"/>',
    portfolio: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M12 10.500v6M9 13.500h6"/>',
    placement: '<path d="M12 21s7-6.200 7-11.500a7 7 0 0 0-14 0C5 14.800 12 21 12 21z"/><path d="M12 6.500v6M9 9.500h6"/>',
    help: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13" width="4" height="6" rx="1.500"/><rect x="17" y="13" width="4" height="6" rx="1.500"/><path d="M19 19c0 1.500-2 2.500-5 2.500"/>',
    dates: '<path d="M6 9a6 6 0 0 1 12 0c0 7 2.500 8 2.500 8h-17S6 16 6 9M10 20.500a2.200 2.200 0 0 0 4 0"/>',
    finance: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2M6 6l10-3 1 3"/>',
    reports: '<path d="M4 3v18h17M8 17v-5M13 17V8M18 17v-7"/>',
    resources: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    profile: '<circle cx="12" cy="8" r="4.500"/><path d="M4 21c1-4.500 4-6.500 8-6.500s7 2 8 6.500"/>',
    home: '<path d="m3 11 9-8 9 8M5 9.500V21h5v-6h4v6h5V9.500"/>'
  };

  /* Colour by purpose, so related tiles are easy to find. */
  const BLUE = ['#3b82f6', '#1d4ed8'], VIOLET = ['#8b5cf6', '#6d28d9'], TEAL = ['#14b8a6', '#0f766e'],
        ORANGE = ['#fb923c', '#ea580c'], ROSE = ['#fb7185', '#e11d48'], GREEN = ['#34d399', '#059669'];

  /* First match wins: [words in the tile's name, icon, colour]. */
  const TILES = [
    [/timetable/, 'timetable', BLUE], [/important|dates/, 'dates', ORANGE], [/calendar/, 'calendar', BLUE],
    [/register|registration/, 'register', VIOLET], [/lecture/, 'lecture', VIOLET], [/exam|cats?\b/, 'exam', VIOLET],
    [/graduation|document/, 'graduation', BLUE], [/learning|course/, 'learning', BLUE], [/attendance/, 'attendance', GREEN],
    [/enrol/, 'enrollment', TEAL], [/hostel|accommodation/, 'hostel', TEAL], [/review/, 'reviews', ORANGE],
    [/message/, 'messages', ORANGE], [/blog/, 'blog', ORANGE], [/news/, 'newsletter', ORANGE],
    [/portfolio/, 'portfolio', ROSE], [/placement/, 'placement', ROSE], [/help|support|ticket/, 'help', GREEN],
    [/finance|fee/, 'finance', TEAL], [/report|result/, 'reports', VIOLET], [/resource|library/, 'resources', BLUE],
    [/profile/, 'profile', TEAL], [/dashboard|home/, 'home', BLUE], [/nurse/, 'learning', ROSE]
  ];

  const CSS = `
    .cn-mi{display:none}
    @media (max-width:1023px){
      html body .cn-tile.cn-tile{background:#fff!important;background-image:none!important;border:0!important;border-radius:18px!important;color:#15233b!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:9px!important;padding:12px 4px!important;box-shadow:0 6px 16px rgba(3,10,25,.28)!important;transition:transform .15s ease}
      html body .cn-tile.cn-tile:active{transform:scale(.95)}
      html body .cn-tile.cn-tile>:not(.cn-mi){color:#15233b!important;-webkit-text-fill-color:#15233b!important;background:transparent!important;text-align:center!important}
      html body .cn-tile.cn-tile svg:not(.cn-mi svg),html body .cn-tile.cn-tile i,html body .cn-tile.cn-tile .nav-icon-wrapper,html body .cn-tile.cn-tile .dropdown-arrow-premium{display:none!important}
      html body .cn-tile.cn-tile::before,html body .cn-tile.cn-tile::after{content:none!important}
      html body .cn-tile.cn-tile .cn-mi{display:grid!important;place-items:center;flex:0 0 auto;width:48px;height:48px;border-radius:15px;background:linear-gradient(145deg,var(--cn-a),var(--cn-b))!important;box-shadow:0 5px 12px color-mix(in srgb,var(--cn-b) 38%,transparent)}
      html body .cn-tile.cn-tile .cn-mi svg{display:block!important;width:26px!important;height:26px!important;fill:none!important;stroke:#fff!important;stroke-width:1.9!important;stroke-linecap:round;stroke-linejoin:round;opacity:1!important;visibility:visible!important}
      html body .cn-tile.cn-tile.active{outline:3px solid #fbbf24!important;outline-offset:0}
    }`;

  /* A menu tile is a small, upright button outside the page content and bottom bar. */
  function isTile(node) {
    if (node.closest('#main-content, #cn-student-bottom-nav, #main-header')) return false;
    const w = node.offsetWidth, h = node.offsetHeight;
    return w >= 55 && w <= 220 && h >= 64 && h <= 220 && h >= w * 0.7;
  }

  function run() {
    if (!window.matchMedia('(max-width: 1023px)').matches) return;
    document.querySelectorAll('a, button, [role="button"], [data-tab]').forEach(node => {
      if (node.querySelector(':scope > .cn-mi')) return;
      const name = node.textContent.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!name || name.length > 40) return;
      const match = TILES.find(t => t[0].test(name));
      if (!match || !isTile(node)) return;
      const icon = document.createElement('span');
      icon.className = 'cn-mi';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[match[1]] + '</svg>';
      icon.style.setProperty('--cn-a', match[2][0]);
      icon.style.setProperty('--cn-b', match[2][1]);
      node.classList.add('cn-tile');
      node.prepend(icon);
    });
  }

  let timer = 0;
  function later() { clearTimeout(timer); timer = setTimeout(run, 120); }

  function start() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    document.addEventListener('click', later, true);
    window.addEventListener('resize', later);
    later();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
