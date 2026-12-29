/* Applies the homepage's saved colour theme before the page paints. Load in <head>. */
(function () {
  var p = 'white';
  try {
    var s = localStorage.getItem('campusnexus-palette');
    if (['white', 'forest', 'ocean', 'burgundy', 'midnight'].indexOf(s) > -1) p = s;
  } catch (e) {}
  document.documentElement.setAttribute('data-palette', p);
  document.documentElement.setAttribute('data-theme', p === 'midnight' ? 'dark' : 'light');
})();
