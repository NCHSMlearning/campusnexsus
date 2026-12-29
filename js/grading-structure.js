// One grading structure per institution, used by marks entry, results, transcripts and student records.
// Edited by the institution admin (Academics → Grading structure); the values below apply until then.
(function () {
  'use strict';
  const TABLE = 'institution_grading_structures';
  const DEFAULTS = {
    nursing: [
      { grade: 'A', min: 75, points: 4, remark: 'Distinction' },
      { grade: 'B', min: 65, points: 3, remark: 'Credit' },
      { grade: 'C', min: 60, points: 2, remark: 'Pass' },
      { grade: 'D', min: 0, points: 0, remark: 'Fail' }
    ],
    tvet: [
      { grade: 'A', min: 80, points: 4, remark: 'Mastery' },
      { grade: 'B', min: 65, points: 3, remark: 'Proficient' },
      { grade: 'C', min: 50, points: 2, remark: 'Competent' },
      { grade: 'E', min: 0, points: 0, remark: 'Not yet competent' }
    ]
  };
  let current = { nursing: DEFAULTS.nursing, tvet: DEFAULTS.tvet };
  let pending = null, loaded = false;

  const clone = bands => bands.map(b => ({ ...b }));
  const tidy = bands => bands.map(b => ({ grade: String(b.grade).trim().toUpperCase(), min: Number(b.min), points: Number(b.points), remark: String(b.remark || '').trim() }))
    .sort((a, b) => b.min - a.min);
  const bands = tvet => current[tvet ? 'tvet' : 'nursing'];
  const band = (score, tvet) => { const n = Number(score), list = bands(tvet); return list.find(b => n >= b.min) || list[list.length - 1]; };
  const byLetter = (letter, tvet) => bands(tvet).find(b => b.grade === String(letter || '').trim().toUpperCase());
  const passMark = tvet => Math.min(...bands(tvet).filter(b => b.points > 0).map(b => b.min));
  const upper = (list, i) => i === 0 ? 100 : Math.round((list[i - 1].min - 0.01) * 100) / 100;

  function client() {
    return [window.CampusInstitutionAdmin?.db, window.db?.supabase, window.supabaseClient, window.sb, window.supabase]
      .find(c => c && typeof c.from === 'function' && c.auth);
  }
  function institutionId() {
    return window.CampusInstitutionAdmin?.institutionId || window.currentUserProfile?.institution_id || window.db?.currentUserProfile?.institution_id
      || window.currentUser?.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || null;
  }
  // Resolves once the institution's structure has been read. A failed read is retried on the next call.
  function load(force) {
    if (loaded && !force) return Promise.resolve(true);
    if (pending) return pending;
    pending = (async () => {
      const db = client(), id = institutionId();
      if (!db) return false;
      const { data: auth } = await db.auth.getSession();
      if (!auth?.session) return false;
      let query = db.from(TABLE).select('institution_id,scheme,bands');
      if (id) query = query.eq('institution_id', id);
      const { data, error } = await query;
      if (error) { console.warn('[Grading] Could not read the grading structure:', error.message); return false; }
      // Without a known institution, only accept rows that all belong to one.
      const rows = id || new Set((data || []).map(r => r.institution_id)).size < 2 ? data || [] : [];
      current = { nursing: DEFAULTS.nursing, tvet: DEFAULTS.tvet };
      rows.forEach(r => { if (current[r.scheme] && Array.isArray(r.bands) && r.bands.length) current[r.scheme] = tidy(r.bands); });
      loaded = Boolean(id);
      window.dispatchEvent(new CustomEvent('campus:grading-loaded'));
      return true;
    })().catch(err => { console.warn('[Grading]', err); return false; }).finally(() => { pending = null; });
    return pending;
  }

  function problem(list) {
    if (list.length < 2) return 'Keep at least two grades.';
    if (list.some(b => !b.grade || !b.remark)) return 'Every row needs a grade and a remark.';
    if (list.some(b => !Number.isFinite(b.min) || b.min < 0 || b.min > 100)) return 'Lowest marks must be between 0 and 100.';
    if (list.some(b => !Number.isFinite(b.points) || b.points < 0 || b.points > 5)) return 'Points must be between 0 and 5.';
    if (new Set(list.map(b => b.grade)).size !== list.length) return 'Each grade can appear only once.';
    if (new Set(list.map(b => b.min)).size !== list.length) return 'Two grades cannot start at the same mark.';
    if (list[list.length - 1].min !== 0) return 'The lowest grade must start at 0.';
    if (list[list.length - 1].points !== 0) return 'The lowest grade is the fail grade, so it needs 0 points.';
    if (!list.some(b => b.points > 0)) return 'At least one grade must be a pass (more than 0 points).';
    if (list.some((b, i) => i && b.points > list[i - 1].points)) return 'A lower grade cannot earn more points than a higher one.';
    return '';
  }

  async function openEditor() {
    if (!(await load(true))) return alert('The grading structure could not be read. Check your connection and try again.');
    const db = client(), id = institutionId();
    document.getElementById('cnGradingDialog')?.remove();
    const dialog = document.createElement('dialog');
    dialog.id = 'cnGradingDialog';
    dialog.innerHTML = '<style>#cnGradingDialog{width:min(680px,96vw);border:0;border-radius:14px;padding:22px;background:#fff;color:#172033;box-shadow:0 24px 70px #0006}#cnGradingDialog::backdrop{background:#0f172a99}#cnGradingDialog h2{margin:0 0 4px;font-size:20px;color:#172033}#cnGradingDialog p{margin:0 0 12px;font-size:13px;color:#475569}#cnGradingDialog button{border:1px solid #cbd5e1;background:#fff;color:#172033;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer}#cnGradingDialog button[aria-pressed=true],#cnGradingDialog .cn-save{background:#7a113e;border-color:#7a113e;color:#fff}#cnGradingDialog table{width:100%;border-collapse:collapse;margin:12px 0}#cnGradingDialog th{text-align:left;font-size:12px;color:#475569;background:transparent;padding:4px}#cnGradingDialog td{padding:4px}#cnGradingDialog input{width:100%;box-sizing:border-box;padding:8px;border:1px solid #cbd5e1;border-radius:7px;background:#fff;color:#172033}#cnGradingDialog .cn-row{display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap}#cnGradingDialog .cn-error{color:#b42318;font-weight:700;min-height:18px}html:not(#_#_#_#_) body #cnGradingDialog table{table-layout:fixed!important;min-width:0!important;width:100%!important}html:not(#_#_#_#_) body #cnGradingDialog input{background:#fff!important;color:#172033!important;border:1px solid #cbd5e1!important;min-width:0!important;width:100%!important;min-height:0!important;padding:8px!important;font-size:14px!important}html:not(#_#_#_#_) body #cnGradingDialog th{background:transparent!important;color:#475569!important;border:0!important;padding:4px!important;font-size:11px!important;text-transform:none!important}html:not(#_#_#_#_) body #cnGradingDialog td{padding:4px 3px!important;border:0!important;background:transparent!important}html:not(#_#_#_#_) body #cnGradingDialog [data-remove]{padding:6px 10px!important;min-width:0!important}</style>'
      + '<h2>Grading structure</h2><p>Used by marks entry, published results, transcripts and student records. A grade with 0 points is a fail.</p>'
      + '<div class="cn-row" style="justify-content:flex-start"><button type="button" data-scheme="nursing">Nursing (KRCHN)</button><button type="button" data-scheme="tvet">TVET programmes</button></div>'
      + '<table><thead><tr><th style="width:16%">Grade</th><th style="width:18%">Lowest mark</th><th style="width:16%">Points</th><th>Remark</th><th style="width:44px"></th></tr></thead><tbody></tbody></table>'
      + '<p class="cn-pass"></p><p class="cn-error" role="alert"></p>'
      + '<div class="cn-row"><button type="button" data-add>+ Add grade</button><span><button type="button" data-close>Close</button> <button type="button" class="cn-save">Save</button></span></div>';
    document.body.append(dialog);
    const body = dialog.querySelector('tbody'), error = dialog.querySelector('.cn-error');
    let scheme = 'nursing', draft = clone(current.nursing);
    const read = () => [...body.rows].map(tr => Object.fromEntries([...tr.querySelectorAll('input')].map(i => [i.dataset.key, i.value])));
    const passLine = () => {
      const passing = read().filter(b => Number(b.points) > 0).map(b => Number(b.min));
      dialog.querySelector('.cn-pass').textContent = passing.length ? 'Pass mark: ' + Math.min(...passing) + '%' : '';
    };
    const render = () => {
      body.textContent = '';
      draft.forEach((b, index) => {
        const tr = body.insertRow();
        [['grade', 'text'], ['min', 'number'], ['points', 'number'], ['remark', 'text']].forEach(([key, type]) => {
          const input = document.createElement('input');
          input.type = type; input.value = b[key]; input.dataset.key = key; input.setAttribute('aria-label', key);
          if (type === 'number') input.step = '0.01';
          tr.insertCell().append(input);
        });
        const remove = document.createElement('button');
        remove.type = 'button'; remove.dataset.remove = ''; remove.textContent = '×'; remove.title = 'Remove grade';
        remove.onclick = () => { draft = read(); draft.splice(index, 1); render(); };
        tr.insertCell().append(remove);
      });
      dialog.querySelectorAll('[data-scheme]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scheme === scheme)));
      passLine();
    };
    body.addEventListener('input', passLine);
    dialog.querySelectorAll('[data-scheme]').forEach(button => button.onclick = () => {
      if (button.dataset.scheme === scheme) return;
      if (JSON.stringify(tidy(read())) !== JSON.stringify(current[scheme]) && !confirm('Discard the unsaved changes?')) return;
      scheme = button.dataset.scheme; draft = clone(current[scheme]); error.textContent = ''; render();
    });
    dialog.querySelector('[data-add]').onclick = () => { draft = read(); if (draft.length < 10) draft.push({ grade: '', min: '', points: '', remark: '' }); render(); };
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.querySelector('.cn-save').onclick = async event => {
      const rows = read();
      if (rows.some(b => String(b.min).trim() === '' || String(b.points).trim() === '')) { error.textContent = 'Fill in the lowest mark and points on every row.'; return; }
      const next = tidy(rows);
      error.textContent = problem(next);
      if (error.textContent) return;
      if (!id) { error.textContent = 'Your institution could not be identified.'; return; }
      if (!confirm('Save this grading structure?\n\nGrades, GPA and pass or fail across results will be worked out with it. Documents already issued keep their grades until you update them.')) return;
      event.target.disabled = true;
      const { data: auth } = await db.auth.getUser();
      const { data, error: failed } = await db.from(TABLE).upsert({ institution_id: id, scheme, bands: next, updated_by: auth?.user?.id || null, updated_at: new Date().toISOString() }, { onConflict: 'institution_id,scheme' }).select('scheme');
      if (failed || !data?.length) { event.target.disabled = false; error.textContent = failed?.message || 'Not saved. Only the institution administrator can change grading.'; return; }
      alert('Grading structure saved. The page will reload to apply it.');
      location.reload();
    };
    render();
    dialog.showModal();
  }

  function fillInfoCard() {
    const card = document.getElementById('grading-info-card');
    if (!card) return;
    const program = String((window.currentUserProfile || window.db?.currentUserProfile || {}).program || 'KRCHN').trim().toUpperCase();
    const tvet = program !== 'KRCHN' && program !== 'NURSING';
    card.querySelectorAll('.grade-row').forEach(row => row.remove());
    bands(tvet).forEach((b, i, list) => {
      const row = document.createElement('div');
      row.className = 'grade-row';
      const name = document.createElement('span');
      name.className = 'grade-name ' + (b.points >= 4 ? 'dist' : b.points >= 3 ? 'cred' : b.points > 0 ? 'pass' : 'fail');
      name.textContent = b.remark;
      const range = document.createElement('span');
      range.textContent = i === 0 ? b.min + '%+' : b.min + '–' + upper(list, i) + '%';
      const grade = document.createElement('span');
      grade.textContent = 'Grade ' + b.grade;
      row.append(name, range, grade);
      card.append(row);
    });
  }
  // The scale shown under My Performance follows the same structure.
  function fillLegends() {
    [['my_marks_nursing_scale', false], ['my_marks_tvet_scale', true]].forEach(([id, tvet]) => {
      const rows = document.querySelectorAll('#' + id + ' > div[style*="flex-wrap"]');
      if (rows.length < 2) return;
      const list = bands(tvet);
      const tones = b => b.points >= 4 ? ['#d1fae5', '#065f46', '#10b981'] : b.points >= 3 ? ['#dbeafe', '#1e40af', '#3b82f6'] : b.points > 0 ? ['#fef3c7', '#92400e', '#f59e0b'] : ['#fee2e2', '#991b1b', '#ef4444'];
      const pill = (text, style) => { const span = document.createElement('span'); span.style.cssText = 'padding:3px 13px;border-radius:20px;font-weight:700;font-size:13px;' + style; span.textContent = text; return span; };
      rows[0].replaceChildren(...list.map((b, i) => pill(b.grade + ' (' + b.min + '–' + upper(list, i) + '%) → ' + b.points.toFixed(1), 'background:' + tones(b)[0] + ';color:' + tones(b)[1])));
      rows[1].replaceChildren(...list.map(b => pill(b.remark.toUpperCase(), 'background:' + tones(b)[2] + ';color:#fff')), pill('PENDING', 'background:#94a3b8;color:#fff'), pill('Min Pass: ' + passMark(tvet) + '%', 'color:#94a3b8'));
    });
  }
  window.addEventListener('campus:grading-loaded', () => { fillInfoCard(); fillLegends(); });

  window.CampusGrading = {
    DEFAULTS, load, openEditor, bands, band, passMark, problem,
    letter: (score, tvet) => band(score, tvet).grade,
    points: (letter, tvet) => byLetter(letter, tvet)?.points ?? 0,
    remark: (letter, tvet) => byLetter(letter, tvet)?.remark || '',
    scoreRemark: (score, tvet) => band(score, tvet).remark,
    min: (index, tvet) => { const list = bands(tvet); return list[Math.min(index, list.length - 1)].min; },
    scale: tvet => bands(tvet).map((b, i, list) => [b.grade, b.min + '–' + upper(list, i), b.points.toFixed(1), b.remark])
  };

  document.addEventListener('click', event => { if (event.target.closest?.('#iaGradingStructureBtn')) openEditor(); });
  let tries = 0;
  const timer = setInterval(async () => { if (++tries > 60 || (await load() && loaded)) clearInterval(timer); }, 500);
})();
