/* Theme picker, mobile menu and current-page marker for the shared header. */
(function () {
  var root = document.documentElement;
  var picker = document.querySelector('.cns-theme');
  var menu = document.querySelector('.cns-menu');
  var drawer = document.getElementById('cnsDrawer');
  if (!picker || !menu || !drawer) return;

  function mark(name) {
    picker.querySelectorAll('[data-set]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-set') === name));
    });
  }
  picker.addEventListener('click', function (e) {
    var b = e.target.closest('[data-set]');
    if (!b) return;
    var name = b.getAttribute('data-set');
    root.setAttribute('data-palette', name);
    root.setAttribute('data-theme', name === 'midnight' ? 'dark' : 'light');
    try {
      localStorage.setItem('campusnexus-palette', name);
      localStorage.setItem('campusnexus-theme', name === 'midnight' ? 'dark' : 'light');
    } catch (err) {}
    mark(name);
    picker.open = false;
  });

  function setMenu(open) {
    drawer.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }
  menu.addEventListener('click', function () { setMenu(!drawer.classList.contains('open')); });
  document.addEventListener('click', function (e) {
    if (!picker.contains(e.target)) picker.open = false;
    if (!menu.contains(e.target) && !drawer.contains(e.target)) setMenu(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { picker.open = false; setMenu(false); }
  });

  function clean(path) { return path.replace(/(index)?\.html$/, '').replace(/\/$/, '') || '/'; }
  var here = clean(location.pathname);
  document.querySelectorAll('.cns-links a, .cns-drawer a').forEach(function (a) {
    if (!a.classList.contains('cns-book') && clean(a.pathname) === here && !a.hash) a.setAttribute('aria-current', 'page');
  });
  mark(root.getAttribute('data-palette') || 'white');
})();
