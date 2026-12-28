/* Light/dark switch for the sign-in pages. The choice is shared with the main
   login page through the same saved setting (nchsm_theme). */
(function () {
  'use strict';
  var KEY = 'nchsm_theme';
  var root = document.documentElement;
  var mainToggle = document.getElementById('themeToggle');

  function isDark() {
    return mainToggle ? document.body.classList.contains('dark-theme') : root.classList.contains('lp-dark');
  }
  function addSwitch(parent) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'lp-theme';
    function paint() {
      var dark = isDark();
      button.classList.toggle('is-dark', dark);
      button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      button.title = button.getAttribute('aria-label');
    }
    button.addEventListener('click', function () {
      if (mainToggle) {
        mainToggle.click();
      } else {
        var dark = !isDark();
        root.classList.toggle('lp-dark', dark);
        try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch (error) { /* private browsing */ }
      }
      paint();
    });
    paint();
    parent.appendChild(button);
  }

  function start() {
    // The main login form has its own switch; its school code screen covers it.
    var parent = mainToggle ? document.getElementById('cnSchoolGate') : document.body;
    if (parent) addSwitch(parent);
  }
  // The school code screen is added on DOMContentLoaded, so wait for load.
  if (mainToggle && document.readyState !== 'complete') window.addEventListener('load', start);
  else start();
})();
