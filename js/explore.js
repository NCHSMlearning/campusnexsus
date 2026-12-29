/* Interactions for the product tour: portal tabs, student journey, module finder and sample quiz. */
(function () {
  var $ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var tabs = $('[role="tab"]');
  function openTab(tab) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
  }
  tabs.forEach(function (t, i) {
    t.tabIndex = i ? -1 : 0;
    t.addEventListener('click', function () { openTab(t); });
    t.addEventListener('keydown', function (e) {
      var move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!move) return;
      var next = tabs[(i + move + tabs.length) % tabs.length];
      openTab(next);
      next.focus();
    });
  });

  var steps = $('[data-step]'), current = 0;
  function openStep(n) {
    current = n;
    steps.forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.step === n)); });
    $('[data-panel]').forEach(function (p) { p.hidden = +p.dataset.panel !== n; });
  }
  steps.forEach(function (b) { b.addEventListener('click', function () { openStep(+b.dataset.step); }); });
  document.querySelector('[data-next]').addEventListener('click', function () { openStep((current + 1) % steps.length); });

  var search = document.querySelector('.t-search input'), filters = $('[data-filter]'), group = 'all';
  function filterModules() {
    var words = search.value.trim().toLowerCase(), shown = 0;
    $('.t-mods li').forEach(function (li) {
      var on = (group === 'all' || li.dataset.group === group) && li.textContent.toLowerCase().indexOf(words) > -1;
      li.hidden = !on;
      if (on) shown++;
    });
    document.querySelector('.t-none').hidden = shown > 0;
  }
  filters.forEach(function (b) {
    b.addEventListener('click', function () {
      group = b.dataset.filter;
      filters.forEach(function (f) { f.setAttribute('aria-pressed', String(f === b)); });
      filterModules();
    });
  });
  search.addEventListener('input', filterModules);

  var questions = $('.t-q'), next = document.querySelector('[data-qnext]'), end = document.querySelector('.t-quiz-end'),
      label = document.querySelector('[data-score]'), at = 0, score = 0;
  function showQuestion() {
    questions.forEach(function (q, i) { q.hidden = i !== at; });
    end.hidden = at < questions.length;
    next.hidden = true;
    label.textContent = at < questions.length ? 'Question ' + (at + 1) + ' of ' + questions.length : '';
    if (at >= questions.length) end.querySelector('h3').textContent = 'You got ' + score + ' of ' + questions.length;
  }
  questions.forEach(function (q) {
    $('button', q).forEach(function (b) {
      b.addEventListener('click', function () {
        if (q.dataset.done) return;
        q.dataset.done = '1';
        var right = q.querySelector('[data-o="' + q.dataset.answer + '"]');
        right.classList.add('right');
        if (b === right) score++; else b.classList.add('wrong');
        q.querySelector('.t-why').hidden = false;
        next.hidden = false;
      });
    });
  });
  next.addEventListener('click', function () { at++; showQuestion(); });
  document.querySelector('[data-again]').addEventListener('click', function () {
    at = 0; score = 0;
    questions.forEach(function (q) {
      delete q.dataset.done;
      q.querySelector('.t-why').hidden = true;
      $('button', q).forEach(function (b) { b.classList.remove('right', 'wrong'); });
    });
    showQuestion();
  });
  showQuestion();

  var chips = $('.t-chips a');
  if ('IntersectionObserver' in window) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        chips.forEach(function (a) {
          var on = a.getAttribute('href') === '#' + entry.target.id;
          a.classList.toggle('on', on);
          if (on) a.parentNode.scrollTo({ left: a.offsetLeft - a.parentNode.offsetLeft - 40 });
        });
      });
    }, { rootMargin: '-30% 0px -60% 0px' });
    $('.t-sec[id]').forEach(function (s) { seen.observe(s); });
  }
})();
