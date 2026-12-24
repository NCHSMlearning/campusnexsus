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
    if (isNyanchwa() && /^#[0-9a-f]{6}$/i.test(brand)) root.style.setProperty('--lt-brand', readable(brand));
    else if (root.style.getPropertyValue('--lt-brand')) root.style.removeProperty('--lt-brand');
  }
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['style', 'data-institution-code', 'data-institution-name'] });
  paint();
  // Power/sign-out controls are owned by the institution-admin shell; this theme file only paints colours.
})();
