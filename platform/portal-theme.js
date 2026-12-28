/* Campus Nexus portal theme: readable institution colour and a power button for sign out. */
(function () {
  'use strict';
  const root = document.documentElement;
  const toRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const toHex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const luminance = rgb => rgb
    .map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

  function readable(hex) {
    let rgb = toRgb(hex);
    while (1.05 / (luminance(rgb) + 0.05) < 5.5) rgb = rgb.map(v => v * 0.94);
    return toHex(rgb);
  }

  /* The school colour is used for Nyanchwa only (school code 102). Every other
     institution keeps the standard Campus Nexus blue set in the stylesheet. */
  const isNyanchwa = () => root.dataset.institutionCode === '102' ||
    /nyanchwa/i.test(root.dataset.institutionName || '');

  function paint() {
    const brand = (root.style.getPropertyValue('--cn-institution-primary') ||
                   root.style.getPropertyValue('--institution-primary')).trim();
    /* Any institution's colour, dark enough for white text on it. */
    const safe = /^#[0-9a-f]{6}$/i.test(brand) ? readable(brand) : '';
    if (safe && root.style.getPropertyValue('--cn-brand-readable') !== safe) root.style.setProperty('--cn-brand-readable', safe);
    if (isNyanchwa() && /^#[0-9a-f]{6}$/i.test(brand)) root.style.setProperty('--lt-brand', readable(brand));
    else if (root.style.getPropertyValue('--lt-brand')) root.style.removeProperty('--lt-brand');
  }
  const SIGN_OUT = '#logoutBtn, .logout a, .sidebar-logout-button, #sidebarLogoutBtn, .logout-btn-sidebar, #iaLogout, #finLogout';

  /* Restyles the existing button, so the portal's own sign-out handler keeps working. */
  function powerButtons() {
    document.querySelectorAll(SIGN_OUT).forEach(button => {
      if (button.classList.contains('lt-power')) return;
      button.classList.add('lt-power');
      button.setAttribute('aria-label', 'Sign out');
      button.title = 'Sign out';
      button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 3v9M7 6.3a8 8 0 1 0 10 0"/></svg>';

      const financeFoot = button.id === 'finLogout' && document.querySelector('.fin-side-foot');
      if (financeFoot) financeFoot.replaceChildren(button);

      if (button.id === 'sidebarLogoutBtn') return; /* shares a row with Refresh and Theme */
      const label = document.createElement('span');
      label.textContent = 'Sign out';
      const row = document.createElement('div');
      row.className = 'lt-power-row';
      button.before(row);
      row.append(label, button);
    });
  }

  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['style', 'data-institution-code', 'data-institution-name'] });
  paint();
  powerButtons();
})();
