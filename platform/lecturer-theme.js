/* Lecturer Portal theme: turns the institution's brand colour into a readable
   palette, and hides sidebar counters while they are zero. */
(function () {
  'use strict';
  const root = document.documentElement;

  const toRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const toHex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const luminance = rgb => rgb
    .map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

  /* Darken until white text on the colour (and the colour on white) is easy to read. */
  function readable(hex) {
    let rgb = toRgb(hex);
    while (1.05 / (luminance(rgb) + 0.05) < 5.5) rgb = rgb.map(v => v * 0.94);
    return toHex(rgb);
  }

  let last = '';
  function paint() {
    const brand = root.style.getPropertyValue('--cn-institution-primary').trim();
    if (brand === last || !/^#[0-9a-f]{6}$/i.test(brand)) return;
    last = brand;
    root.style.setProperty('--lt-brand', readable(brand));
  }
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['style'] });
  paint();

  document.querySelectorAll('#sidebar .nav-badge').forEach(badge => {
    const sync = () => { badge.hidden = !Number(badge.textContent); };
    new MutationObserver(sync).observe(badge, { childList: true, characterData: true, subtree: true });
    sync();
  });
})();
