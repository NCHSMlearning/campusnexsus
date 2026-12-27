(function () {
  'use strict';
  const db = window.supabase.createClient('https://irahplkvocaakjxuisto.supabase.co',
    'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX',
    { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const $ = id => document.getElementById(id);
  const view = $('view');
  let me = null, current = '', renderVersion = 0;

  /* Builds elements with text content only, so record values can never run as code. */
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
    });
    children.flat().forEach(c => { if (c != null) node.append(c.nodeType ? c : String(c)); });
    return node;
  }
  function notice(text, bad) {
    const n = $('notice');
    n.hidden = !text; n.textContent = text || ''; n.className = bad ? 'bad' : 'ok';
  }
  async function rpc(name, args) {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(error.message);
    return data;
  }
  const list = area => rpc('hod_list', { p_area: area });
  const act = (area, action, id, p) => rpc('hod_act', { p_area: area, p_action: action, p_id: id == null ? null : String(id), p: p || {} });

  async function run(work, done) {
    const target = current;
    notice('');
    try {
      const result = await work();
      if (current === target) await show(target);
      if (done) {
        const message = typeof done === 'function' ? done(result) : done;
        if (message && typeof message === 'object') notice(message.text || '', !!message.bad);
        else notice(message);
      }
      return result;
    } catch (e) { notice(e.message || 'The action could not be completed.', true); throw e; }
  }
  const button = (text, primary, onclick) => {
    let node;
    node = el('button', { type: 'button', class: 'btn ' + (primary ? 'btn-primary' : 'btn-secondary'), onclick: async e => {
      if (node.disabled) return;
      let result;
      try { result = onclick?.(e); }
      catch (error) { notice(error.message || 'The action could not be completed.', true); return; }
      if (!result || typeof result.then !== 'function') return result;
      const label = String(text);
      node.disabled = true; node.setAttribute('aria-busy', 'true'); node.textContent = 'Working…';
      try { return await result; }
      catch (error) { notice(error.message || 'The action could not be completed.', true); }
      finally { if (node.isConnected) { node.disabled = false; node.removeAttribute('aria-busy'); node.textContent = label; } }
    } }, text);
    return node;
  };
  const card = (title, ...content) => el('section', { class: 'card' }, el('h2', {}, title), ...content);
  const field = (text, control) => el('label', {}, text, control);
  const select = (options, placeholder) => el('select', { required: true },
    el('option', { value: '' }, placeholder || 'Choose…'),
    (options || []).map(o => Array.isArray(o) ? el('option', { value: o[0] }, o[1]) : el('option', { value: o }, o)));
  const input = (type, attrs) => el('input', Object.assign({ type: type || 'text' }, attrs || {}));

  function table(columns, rows, actions, selection) {
    const data = Array.isArray(rows) ? rows : [];
    let page = 1, query = '';
    const wrap = el('div', { class: 'hod-table-wrap' });
    const search = input('search', { placeholder: 'Search records…', 'aria-label': 'Search records', oninput: () => { query = search.value.trim().toLowerCase(); page = 1; render(); } });
    const statusValues = [...new Set(data.map(row => String(row.status || '').trim()).filter(Boolean))].sort();
    const statusFilter = statusValues.length ? el('select', { 'aria-label': 'Filter by status', onchange: () => { page = 1; render(); } },
      el('option', { value: '' }, 'All statuses'),
      statusValues.map(value => el('option', { value }, value.replace(/_/g, ' ')))
    ) : null;
    const pageSizeSelect = el('select', { 'aria-label': 'Rows per page', onchange: () => { page = 1; render(); } },
      [10, 25, 50].map(value => el('option', { value: String(value) }, value + ' per page'))
    );
    const count = el('span', { class: 'hod-table-count', 'aria-live': 'polite' });
    const body = el('tbody');
    const selected = new Set();
    let currentPageRows = [];
    const selectAll = selection ? input('checkbox', { 'aria-label': 'Select all rows on this page', onchange: () => {
      currentPageRows.forEach(row => selectAll.checked ? selected.add(String(row.id)) : selected.delete(String(row.id)));
      selection.onSelectionChange?.([...selected]);
      render();
    } }) : null;
    const tableNode = el('table', { class: actions ? 'has-row-actions' : '' }, el('thead', {}, el('tr', {},
      selection ? el('th', {}, selectAll) : null,
      columns.map(c => el('th', {}, c[1])), actions ? el('th', {}, 'Actions') : null)), body);

    const prev = button('Previous', false, () => { page = Math.max(1, page - 1); render(); });
    const next = button('Next', false, () => { page += 1; render(); });
    const pageLabel = el('span', { class: 'hod-table-page', 'aria-live': 'polite' });
    const pager = el('div', { class: 'hod-table-pager' }, prev, pageLabel, next);
    function render() {
      const status = statusFilter?.value || '';
      const size = Number(pageSizeSelect.value || 10);
      const filtered = data.filter(row => (!status || String(row.status || '') === status) &&
        (!query || columns.some(c => String(row[c[0]] ?? '').toLowerCase().includes(query)) || String(row.status || '').toLowerCase().includes(query)));
      const pages = Math.max(1, Math.ceil(filtered.length / size));
      page = Math.min(page, pages);
      const shown = filtered.slice((page - 1) * size, page * size);
      currentPageRows = shown;
      body.replaceChildren();
      if (!shown.length) {
        body.append(el('tr', {}, el('td', { colspan: String(columns.length + (actions ? 1 : 0) + (selection ? 1 : 0)), class: 'hod-table-empty' }, query ? 'No matching records. Try a different search.' : 'Nothing to show yet.')));
      } else {
        shown.forEach(row => body.append(el('tr', {},
          selection ? el('td', {}, input('checkbox', { checked: selected.has(String(row.id)), 'aria-label': 'Select record ' + row.id, onchange: e => {
            if (e.target.checked) selected.add(String(row.id)); else selected.delete(String(row.id));
            selection.onSelectionChange?.([...selected]);
            if (selectAll) { const ids = shown.map(x => String(x.id)); selectAll.checked = ids.length > 0 && ids.every(id => selected.has(id)); selectAll.indeterminate = ids.some(id => selected.has(id)) && !selectAll.checked; }
          } })) : null,
          columns.map(c => el('td', {}, row[c[0]] == null || row[c[0]] === '' ? '—' : row[c[0]])),
          actions ? el('td', { class: 'actions' }, actions(row)) : null
        )));
      }
      if (selectAll) { const ids = shown.map(x => String(x.id)); selectAll.checked = ids.length > 0 && ids.every(id => selected.has(id)); selectAll.indeterminate = ids.some(id => selected.has(id)) && !selectAll.checked; }
      count.textContent = filtered.length + (filtered.length === 1 ? ' record' : ' records');
      pageLabel.textContent = 'Page ' + page + ' of ' + pages;
      prev.disabled = page <= 1;
      next.disabled = page >= pages;
      pager.hidden = filtered.length <= size;
    }
    render();
    const filters = el('div', { class: 'hod-table-filters' }, statusFilter, pageSizeSelect);
    wrap.append(selection?.toolbar || null, el('div', { class: 'hod-table-toolbar' }, el('div', { class: 'hod-table-search-group' }, search, filters), count), el('div', { class: 'hod-table-scroll' }, tableNode), pager);
    return wrap;
  }
  function form(fields, submitText, onsubmit) {
    let busy = false, submit;
    const node = el('form', { class: 'grid', onsubmit: async e => {
      e.preventDefault();
      if (busy || !node.reportValidity()) return;
      busy = true; node.setAttribute('aria-busy', 'true'); submit.disabled = true; submit.setAttribute('aria-busy', 'true'); submit.textContent = 'Working…';
      try { await onsubmit(); }
      catch (error) { notice(error.message || 'Please check the form and try again.', true); }
      finally {
        node.removeAttribute('aria-busy');
        if (submit.isConnected) { submit.disabled = false; submit.removeAttribute('aria-busy'); submit.textContent = submitText; }
        busy = false;
      }
    } }, fields);
    submit = el('button', { type: 'submit', class: 'btn btn-primary' }, submitText);
    node.append(submit);
    return node;
  }
  /* Approve / reject buttons shared by several screens. Rejecting can ask for a reason. */
  function review(area, row, options) {
    const status = String(row.status || '').toLowerCase();
    const allowed = {
      registration: ['', 'pending'],
      sessions: ['', 'pending'],
      admissions: ['', 'pending', 'submitted', 'reviewing'],
      topic: ['', 'pending', 'submitted', 'under_review', 'revision_required'],
      submission: ['', 'pending', 'submitted', 'under_review', 'revision_required']
    };
    const isOpen = (allowed[area] || []).includes(status);
    if (!isOpen) return null;
    return options.map(([action, text, needsReason]) => button(text, action === 'approved', async () => {
      let comment = '';
      if (needsReason) { const result = await window.CNDialogs?.form({title: text + ' — reason',description:'Enter the reason to record with this decision.',fields:[{name:'reason',label:'Reason',type:'textarea',required:true}],submitLabel:text}); if (!result || !result.reason.trim()) return; comment = result.reason.trim(); }
      else if (!(await window.CNDialogs?.confirm({title:text+' record?',message:'This decision will be saved to the record.',confirmLabel:text}))) return;
      return run(async () => {
        await act(area, action, row.id, { comment });
        if (area === 'sessions' && db.functions?.invoke) {
          const result = await db.functions.invoke('session-report-notification', { body: { report_id: row.id, decision: action } });
          if (result.error || !result.data?.success) return { warning: 'Session report ' + action + ', but notification email was not sent: ' + (result.error?.message || result.data?.error || 'Notification service unavailable.') };
          return { message: 'Session report ' + action + ' and notification email sent.' };
        }
        return null;
      }, result => result?.warning ? { text: result.warning, bad: true } : (result?.message || 'Saved.'));
    }));
  }
  const RESEARCH = [['approved', 'Approve'], ['revision_required', 'Return', true], ['rejected', 'Reject', true]];

  function instNameText() {
    return String(me?.institution?.name || 'Campus Nexus');
  }
  const SCREENS = {
    dashboard: ['Department Dashboard', 'fa-gauge-high', async () => {
      const areas = ['allocation', 'timetable', 'registration', 'research', 'hostel', 'admissions', 'sessions'];
      const results = await Promise.all(areas.map(async area => {
        try { return [area, await list(area), null]; }
        catch (error) { return [area, null, error.message]; }
      }));
      const data = Object.fromEntries(results.map(([area, value, error]) => [area, { value, error }]));
      const rows = (area, key) => data[area].value?.[key] || [];
      const openStatuses = ['', 'pending', 'submitted', 'under_review', 'reviewing', 'revision_required'];
      const pending = items => items.filter(row => openStatuses.includes(String(row.status || '').toLowerCase())).length;
      const safeCount = (area, key) => data[area].value ? rows(area, key).length : '—';
      const reviewCount = (area, key) => data[area].value ? pending(rows(area, key)) : '—';
      const researchPending = data.research.value
        ? pending(rows('research','topics')) + pending(rows('research','submissions')) : '—';
      const pendingItems = [
        ['Unit registrations', reviewCount('registration','rows'), 'registration', 'fa-clipboard-check'],
        ['Research reviews', researchPending, 'research', 'fa-flask'],
        ['Session reports', reviewCount('sessions','rows'), 'sessions', 'fa-calendar-check'],
        ['Applications', reviewCount('admissions','rows'), 'admissions', 'fa-user-plus']
      ];
      const totalPending = pendingItems.reduce((sum, item) => sum + (typeof item[1] === 'number' ? item[1] : 0), 0);
      const firstPending = pendingItems.find(item => typeof item[1] === 'number' && item[1] > 0);
      const failed = results.filter(result => result[2]);
      const firstName = String(me.full_name || 'there').trim().split(/\s+/)[0];
      const hero = el('section', { class: 'hod-hero' },
        el('div', { class: 'hod-hero-copy' },
          el('span', { class: 'hod-eyebrow' }, 'DEPARTMENT WORKSPACE'),
          el('h2', {}, 'Good day, ' + firstName),
          el('p', {}, 'Here is your department at a glance. Review outstanding work, coordinate teaching and keep your programme running smoothly.'),
          el('div', { class: 'hod-hero-meta' },
            el('span', {}, el('i', { class: 'fas fa-building' }), instNameText()),
            el('span', {}, el('i', { class: 'fas fa-sitemap' }), me.department || 'Department'),
            el('span', {}, el('i', { class: 'fas fa-graduation-cap' }), (me.programmes || []).map(x => x.toUpperCase()).join(' · ') || 'Assigned programmes')
          )
        ),
        el('div', { class: 'hod-hero-aside' },
          el('span', { class: 'hod-hero-aside-label' }, 'OPEN ITEMS'),
          el('strong', {}, failed.length ? '—' : String(totalPending)),
          el('span', {}, failed.length ? 'Some sections need a retry' : 'Items requiring your attention'),
          button(firstPending ? 'Review ' + firstPending[0] : 'Open department tasks', true, () => show(firstPending ? firstPending[2] : 'timetable'))
        )
      );
      const stats = [
        ['Unit allocations', safeCount('allocation','rows'), 'fa-book-open', 'allocation', 'Teaching assignments'],
        ['Teaching units', safeCount('allocation','catalogue'), 'fa-book', 'allocation', 'Full department unit catalogue'],
        ['Lecturers', safeCount('allocation','lecturers'), 'fa-chalkboard-user', 'allocation', 'Department teaching team'],
        ['Published timetable entries', safeCount('timetable','published'), 'fa-calendar-days', 'timetable', 'Institution-approved sessions']
      ];
      const statGrid = el('div', { class: 'hod-stat-grid' }, stats.map(([label,value,icon,key,hint]) =>
        el('button', { type:'button', class:'hod-stat-card', onclick:() => show(key) },
          el('span', { class:'hod-stat-icon' }, el('i',{class:'fas '+icon})),
          el('span', { class:'hod-stat-value' }, String(value)),
          el('span', { class:'hod-stat-label' }, label),
          el('span', { class:'hod-stat-hint' }, hint),
          el('span', { class:'hod-stat-arrow' }, el('i',{class:'fas fa-arrow-up-right-from-square'}))
        )
      ));
      const workGrid = el('div', { class:'hod-work-grid' }, pendingItems.map(([label,value,key,icon]) =>
        el('button', { type:'button', class:'hod-work-item', onclick:() => show(key) },
          el('span',{class:'hod-work-icon'},el('i',{class:'fas '+icon})),
          el('span',{class:'hod-work-copy'},el('strong',{},label),el('small',{},'Open review queue')),
          el('strong',{class:'hod-work-count'},String(value)),
          el('i',{class:'fas fa-chevron-right hod-work-chevron'})
        )
      ));
      const quickItems = [
        ['Unit allocation','Assign teaching units','fa-book-open','allocation'],
        ['Timetable','Prepare teaching schedules','fa-calendar-days','timetable'],
        ['Research','Review student research','fa-flask','research'],
        ['Hostel','Manage room allocations','fa-bed','hostel'],
        ['Admissions','Track programme applicants','fa-user-plus','admissions'],
        ['Session reports','Review academic progression','fa-calendar-check','sessions']
      ];
      const quick = el('div',{class:'hod-quick-grid'},quickItems.map(([label,hint,icon,key]) =>
        el('button',{type:'button',class:'hod-quick-card',onclick:() => show(key)},
          el('span',{class:'hod-quick-icon'},el('i',{class:'fas '+icon})),
          el('strong',{},label),el('small',{},hint),el('i',{class:'fas fa-arrow-right hod-quick-arrow'})
        )
      ));
      const status = failed.length
        ? el('div',{class:'hod-sync-state warning'},el('i',{class:'fas fa-triangle-exclamation'}),failed.length+' section(s) could not load. Open the section to retry.')
        : el('div',{class:'hod-sync-state'},el('i',{class:'fas fa-circle-check'}),'Department data refreshed successfully.');
      return [
        hero,
        el('section',{class:'hod-dashboard-section'},
          el('div',{class:'hod-section-heading'},el('div',{},el('h2',{},'Department snapshot'),el('p',{},'Live information from your department workspace.')),status),
          statGrid
        ),
        el('section',{class:'hod-dashboard-section'},
          el('div',{class:'hod-section-heading'},el('div',{},el('h2',{},'Needs your attention'),el('p',{},'Review queues are counted from outstanding records.'))),
          workGrid
        ),
        el('section',{class:'hod-dashboard-section'},
          el('div',{class:'hod-section-heading'},el('div',{},el('h2',{},'Quick access'),el('p',{},'Jump straight into a department task.'))),
          quick
        )
      ];
    }],
    allocation: ['Unit allocation', 'fa-chalkboard-teacher', async () => {
      const d = await list('allocation');
      const unit = select(d.units.map(u => [u.id, [u.program, u.block, u.code, u.name].filter(Boolean).join(' · ')]));
      const lecturer = select(d.lecturers.map(l => [l.user_id, l.full_name]));
      const year = input('text', { value: String(new Date().getFullYear()), required: true });
      return [
        card('Allocate a unit', form([field('Unit', unit), field('Lecturer', lecturer), field('Academic year', year)], 'Allocate unit',
          () => run(() => act('allocation', 'add', null, { unit: unit.value, lecturer: lecturer.value, year: year.value }), 'Unit allocated.'))),
        card('Department unit catalogue', table([['code', 'Unit code'], ['name', 'Unit name'], ['program', 'Programme'], ['block', 'Block / semester'], ['status', 'Catalogue status']], d.catalogue || [])),
        card('Current allocations', table([['lecturer', 'Lecturer'], ['unit', 'Unit'], ['code', 'Code'], ['program', 'Programme'], ['block', 'Block'], ['year', 'Year']], d.rows,
          r => button('Remove', false, () => confirm('Remove this allocation?') && run(() => act('allocation', 'remove', r.id), 'Allocation removed.'))))
      ];
    }],

    timetable: ['Timetable', 'fa-calendar-alt', timetableScreen],

    registration: ['Unit registration', 'fa-clipboard-check', async () => {
      const d = await list('registration');
      const selected = new Set();
      const approve = button('Approve selected', true, () => bulkDecision('approved'));
      const reject = button('Reject selected', false, () => bulkDecision('rejected'));
      approve.disabled = reject.disabled = true;
      const toolbar = el('div', { class: 'hod-bulk-actions' }, approve, reject);
      async function bulkDecision(action) {
        const rows = d.rows.filter(row => selected.has(String(row.id)) && ['','pending'].includes(String(row.status || '').toLowerCase()));
        if (!rows.length) { notice('Select pending registrations first.', true); return; }
        let comment = '';
        if (action === 'rejected') { const result = await window.CNDialogs?.form({title:'Reason for rejection',description:'This reason will be recorded for all selected registrations.',fields:[{name:'reason',label:'Reason',type:'textarea',required:true}],submitLabel:'Continue'}); if (!result || !result.reason.trim()) return; comment = result.reason.trim(); }
        if (!(await window.CNDialogs?.confirm({title:(action === 'approved' ? 'Approve ' : 'Reject ') + rows.length + ' registrations?',message:'This decision will be applied to every selected pending registration.',confirmLabel:action === 'approved' ? 'Approve selected' : 'Reject selected',danger:action==='rejected'}))) return;
        approve.disabled = reject.disabled = true;
        const results = [];
        for (const row of rows) {
          try { await act('registration', action, row.id, { comment }); results.push(null); }
          catch (error) { results.push(error.message || 'Update failed'); }
        }
        if (current === 'registration') await show('registration');
        const failed = results.filter(Boolean);
        notice(failed.length ? (results.length - failed.length) + ' updated; ' + failed.length + ' failed. ' + failed[0] : rows.length + ' registrations ' + action + '.', failed.length > 0);
      }
      return [card('Student unit registrations', table([['student', 'Student'], ['admission', 'Admission no.'], ['program', 'Programme'], ['code', 'Code'], ['unit', 'Unit'], ['block', 'Block'], ['year', 'Academic year'], ['term', 'Term'], ['intake', 'Intake'], ['type', 'Registration type'], ['status', 'Status']], d.rows,
        r => review('registration', r, [['approved', 'Approve'], ['rejected', 'Reject', true]]),
        { toolbar, onSelectionChange: ids => { selected.clear(); ids.forEach(id => selected.add(id)); const pending = d.rows.some(row => selected.has(String(row.id)) && ['','pending'].includes(String(row.status || '').toLowerCase())); approve.disabled = reject.disabled = !pending; } }))];
    }],

    research: ['Research approvals', 'fa-flask', async () => {
      const [d, allocation] = await Promise.all([list('research'), list('allocation')]);
      const lecturerOptions = (allocation.lecturers || []).map(l => [l.user_id, l.full_name]);
      const topicCols = [['student', 'Student'], ['program', 'Programme'], ['title', 'Research topic'], ['objectives', 'Objectives'], ['rationale', 'Rationale'], ['supervisor', 'Supervisor'], ['status', 'Status'], ['comment', 'Review comments']];
      const submissionCols = [['student', 'Student'], ['title', 'Title'], ['type', 'Submission type'], ['version', 'Version'], ['abstract', 'Abstract'], ['supervisor', 'Supervisor'], ['document', 'File'], ['status', 'Status'], ['comment', 'Feedback']];
      const openDocument = row => button('View document', false, async () => {
        if (!row.document_path) throw new Error('No document is attached to this submission.');
        const tab = window.open('about:blank', '_blank');
        if (!tab) throw new Error('Allow pop-ups to open the research document.');
        try {
          const signed = await db.storage.from('research-papers').createSignedUrl(row.document_path, 1800);
          if (signed.error) throw signed.error;
          tab.opener = null;
          tab.location.href = signed.data.signedUrl;
        } catch (error) { tab.close(); throw error; }
      });
      const submissionActions = row => {
        const supervisor = select(lecturerOptions, 'Choose supervisor');
        const assign = button(row.supervisor ? 'Change supervisor' : 'Assign supervisor', false, () => {
          if (!supervisor.value) throw new Error('Choose a lecturer to supervise this student.');
          if (!confirm('Assign the selected lecturer as supervisor for ' + row.student + '?')) return;
          return run(() => act('submission', 'assign_supervisor', row.id, { lecturer: supervisor.value }), 'Research supervisor assigned.');
        });
        assign.disabled = lecturerOptions.length === 0;
        return el('div', { class: 'hod-row-actions' },
          row.document_path ? openDocument(row) : null,
          field('Assign / change supervisor', supervisor),
          assign,
          ...review('submission', row, RESEARCH)
        );
      };
      return [
        card('Research topics', table(topicCols, d.topics, r => review('topic', r, RESEARCH))),
        card('Research submissions', table(submissionCols, d.submissions, submissionActions))
      ];
    }],

    hostel: ['Hostel allocation', 'fa-bed', async () => {
      const d = await list('hostel');
      const student = select(d.students.map(s => [s.user_id, s.full_name + (s.admission ? ' (' + s.admission + ')' : '')]), 'Select students');
      student.multiple = true;
      student.size = 8;
      student.remove(0);
      const studentSearch = input('search', { placeholder: 'Search by student name or admission number…', 'aria-label': 'Find students by name or admission number', oninput: () => {
        const q = studentSearch.value.trim().toLowerCase();
        Array.from(student.options).forEach(option => {
          const person = d.students.find(x => String(x.user_id) === String(option.value));
          option.hidden = !!q && ![person?.full_name, person?.admission].some(v => String(v || '').toLowerCase().includes(q));
        });
      } });
      const room = select((d.rooms || []).map(r => [r.id, r.label + ' · ' + r.available + ' bed(s) available']), 'Select available room');
      const from = input('date', { required: true });
      const to = input('date');
      const comment = input('text', { placeholder: 'Optional allocation note' });
      async function allocateSelected() {
        const studentIds = Array.from(student.selectedOptions).map(o => o.value);
        const selectedRoom = (d.rooms || []).find(r => String(r.id) === String(room.value));
        if (!studentIds.length || !selectedRoom) throw new Error('Select at least one student and an available room.');
        if (studentIds.length > Number(selectedRoom.available || 0)) throw new Error('This room has only ' + selectedRoom.available + ' available bed(s). Reduce the selection or choose another room.');
        if (!from.value) throw new Error('Choose a check-in date.');
        if (to.value && to.value < from.value) throw new Error('Expected check-out must be on or after check-in.');
        if (!confirm('Allocate ' + studentIds.length + ' student(s) to ' + selectedRoom.label + '?')) return;
        let saved = 0; const failures = [];
        for (const id of studentIds) {
          try { await act('hostel', 'allocate', null, { student: id, room: room.value, from: from.value, to: to.value, comment: comment.value }); saved++; }
          catch (error) { failures.push(error.message || 'Allocation failed'); }
        }
        if (current === 'hostel') await show('hostel');
        if (failures.length && saved) notice(saved + ' allocation(s) saved; ' + failures.length + ' failed. ' + failures[0], true);
        else if (failures.length) throw new Error(failures.length + ' allocation(s) failed. ' + failures[0]);
        else notice(saved + ' hostel allocation(s) saved.');
      }
      return [
        card('Allocate rooms', form([field('Find students', studentSearch), field('Select one or more students', student),
          field('Available room / bed', room), field('Check-in', from), field('Expected check-out', to),
          field('Notes', comment)], 'Allocate selected students', allocateSelected)),
        card('Current and previous allocations', table([['student', 'Student'], ['admission', 'Admission no.'], ['room', 'Room'], ['from', 'Check-in'], ['to', 'Check-out'], ['program', 'Programme'], ['status', 'Status']], d.rows,
          r => String(r.status).toLowerCase() !== 'active' ? null : button('Vacate', false, () => confirm('Vacate this student from the allocated room?') && run(() => act('hostel', 'vacate', r.id), 'Hostel allocation vacated.'))))
      ];
    }],

    admissions: ['Admissions', 'fa-user-plus', async () => {
      const d = await list('admissions');
      const f = { name: input('text', { required: true, maxLength: 160 }), programme: select(d.programmes, 'Select programme'), intake: input('text', { required: true, placeholder: 'e.g. September 2027', maxLength: 80 }), number: input('text', { maxLength: 80 }), email: input('email', { maxLength: 254 }), phone: input('tel', { maxLength: 40 }) };
      return [
        card('Add an applicant', form([field('Full name', f.name), field('Programme', f.programme), field('Intake', f.intake),
          field('Application number', f.number), field('Email', f.email), field('Phone', f.phone)], 'Add applicant',
          () => run(() => act('admissions', 'add', null, Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value]))), 'Applicant added.'))),
        card('Applications', table([['name', 'Applicant'], ['number', 'Application no.'], ['programme', 'Programme'], ['intake', 'Intake'], ['phone', 'Phone'], ['status', 'Status']], d.rows,
          r => review('admissions', r, [['approved', 'Approve'], ['reviewing', 'Mark reviewing'], ['rejected', 'Reject']])))
      ];
    }],

    sessions: ['Session reporting', 'fa-calendar-check', async () => {
      const d = await list('sessions');
      const selected = new Set();
      const approve = button('Approve selected reports', true, async () => {
        const rows = d.rows.filter(row => selected.has(String(row.id)) && ['','pending'].includes(String(row.status || '').toLowerCase()));
        if (!rows.length) throw new Error('Select pending session reports first.');
        if (!confirm('Approve ' + rows.length + ' selected session report(s)?')) return;
        let approved = 0, issues = [];
        for (const row of rows) {
          try {
            await act('sessions', 'approved', row.id, {});
            approved++;
            if (db.functions?.invoke) {
              const email = await db.functions.invoke('session-report-notification', { body: { report_id: row.id, decision: 'approved' } });
              if (email.error || !email.data?.success) issues.push(row.student + ': ' + (email.error?.message || email.data?.error || 'Email was not sent'));
            } else issues.push(row.student + ': notification service unavailable');
          } catch (error) { issues.push(row.student + ': ' + (error.message || 'Approval failed')); }
        }
        if (current === 'sessions') await show('sessions');
        if (issues.length) notice(approved + ' report(s) approved; ' + issues.length + ' approval/notification issue(s). ' + issues[0], true);
        else notice(approved + ' session report(s) approved and notification emails sent.');
      });
      approve.disabled = true;
      const toolbar = el('div', { class: 'hod-bulk-actions' }, approve);
      return [card('Student session reports', table([['student', 'Student'], ['admission', 'Admission no.'], ['program', 'Programme'], ['session', 'Reported for'], ['report_status', 'Student status'], ['submitted', 'Submitted'], ['status', 'Approval status'], ['remarks', 'Remarks']], d.rows,
        r => review('sessions', r, [['approved', 'Approve'], ['rejected', 'Reject']]),
        { toolbar, onSelectionChange: ids => {
          selected.clear(); ids.forEach(id => selected.add(id));
          approve.disabled = !d.rows.some(row => selected.has(String(row.id)) && ['','pending'].includes(String(row.status || '').toLowerCase()));
        } }))];
    }]
  };

  /* ---------- Timetable: type sessions or upload a file, then send for approval ---------- */
  const COLS = [['session_title', 'Activity Title'], ['programme', 'Programme'], ['intake_year', 'Intake Year'], ['year_of_study', 'Year of Study'],
    ['block', 'Block / Semester'], ['course_name', 'Unit / Course'], ['lecturer_name', 'Lecturer'], ['session_type', 'Session Type'],
    ['session_date', 'Date (YYYY-MM-DD)'], ['start_time', 'Start Time (HH:MM)'], ['end_time', 'End Time (HH:MM)'], ['venue', 'Venue']];
  let pending = [], fileName = '';

  function csvRows(text) {
    const rows = [[]]; let value = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c === '"' && text[i + 1] === '"') { value += '"'; i++; } else if (c === '"') quoted = false; else value += c; }
      else if (c === '"') quoted = true;
      else if (c === ',') { rows[rows.length - 1].push(value); value = ''; }
      else if (c === '\n') { rows[rows.length - 1].push(value.replace(/\r$/, '')); rows.push([]); value = ''; }
      else value += c;
    }
    rows[rows.length - 1].push(value.replace(/\r$/, ''));
    return rows;
  }
  function cellText(v, key) {
    if (v && typeof v === 'object' && !(v instanceof Date)) v = v.result ?? v.text ?? (v.richText || []).map(t => t.text).join('');
    if (key.endsWith('_time')) {
      if (typeof v === 'number') v = new Date(Math.round(v * 86400000));
      if (v instanceof Date) return v.toISOString().slice(11, 16);
      const m = String(v ?? '').trim().match(/^(\d{1,2}):(\d{2})/);
      return m ? m[1].padStart(2, '0') + ':' + m[2] : String(v ?? '').trim();
    }
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    return String(v ?? '').trim();
  }
  async function readFile(file) {
    let rows;
    if (/\.csv$/i.test(file.name)) rows = csvRows((await file.text()).replace(/^\uFEFF/, ''));
    else {
      if (!window.ExcelJS) await new Promise((ok, fail) => document.head.append(el('script', {
        src: 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js', onload: ok, onerror: () => fail(new Error('Could not load the Excel reader. Save the file as CSV instead.')) })));
      const book = new window.ExcelJS.Workbook();
      await book.xlsx.load(await file.arrayBuffer());
      rows = [];
      const sheet = book.getWorksheet('Timetable') || book.worksheets[0];
      if (!sheet) throw new Error('The Excel workbook does not contain a timetable worksheet.');
      sheet.eachRow(r => rows.push(r.values.slice(1)));
    }
    const headers = Array.from(rows[0] || [], h => String(h ?? '').trim().toLowerCase());
    const index = COLS.map(c => headers.indexOf(c[1].toLowerCase()));
    if (index.includes(-1)) throw new Error('The column headings do not match. Download the template and use its headings.');
    return rows.slice(1).filter(r => Array.from(r).some(v => String(v ?? '').trim()))
      .map(r => Object.fromEntries(COLS.map((c, i) => [c[0], cellText(r[index[i]], c[0])])));
  }

  function validateTimetableEntries(entries) {
    if (!Array.isArray(entries) || entries.length < 1 || entries.length > 500) throw new Error('Add between 1 and 500 sessions.');
    entries.forEach((row, index) => {
      const n = index + 1;
      for (const key of ['session_title','programme','intake_year','year_of_study','block','course_name','lecturer_name','session_type','session_date','start_time','end_time','venue']) {
        if (!String(row[key] || '').trim()) throw new Error('Row ' + n + ': complete every timetable field.');
      }
      if (!/^20[0-9]{2}$/.test(String(row.intake_year)) || !/^[1-9][0-9]*$/.test(String(row.year_of_study))) {
        throw new Error('Row ' + n + ': enter a valid intake year and year of study.');
      }
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(row.session_date) || Number.isNaN(Date.parse(row.session_date + 'T00:00:00'))) {
        throw new Error('Row ' + n + ': enter a valid session date.');
      }
      if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(row.start_time) || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(row.end_time) || row.end_time <= row.start_time) {
        throw new Error('Row ' + n + ': end time must be later than start time.');
      }
      const date = new Date(row.session_date + 'T00:00:00');
      if (date.getFullYear() < 2000 || date.getFullYear() > 2100) throw new Error('Row ' + n + ': check the session year.');
    });
  }

  async function timetableScreen() {
    const d = await list('timetable');
    const programme = select((d.programmes || []).map(p => [p.code, p.name]), 'Select programme');
    const course = select([], 'Select programme first');
    const block = input('text', { required: true, placeholder: 'Selected unit block / semester' });
    const f = {
      session_title: input('text', { required: true }), programme,
      intake_year: input('number', { min: 2000, max: 2100, step: 1, required: true }),
      year_of_study: input('number', { min: 1, max: 10, step: 1, required: true }),
      block, course_name: course,
      lecturer_name: select((d.lecturers || []).map(l => [l.full_name, l.full_name]), 'Select lecturer'),
      session_type: select(['lecture', 'tutorial', 'practical', 'clinical', 'exam', 'other']),
      session_date: input('date', { required: true }), start_time: input('time', { required: true }), end_time: input('time', { required: true }),
      venue: input('text', { required: true })
    };
    const refreshCourseOptions = () => {
      const available = (d.units || []).filter(unit => String(unit.program || '').toLowerCase() === String(programme.value || '').toLowerCase());
      course.replaceChildren(el('option', { value: '' }, available.length ? 'Select unit' : 'No active units for this programme'),
        ...available.map(unit => el('option', { value: unit.name }, [unit.code, unit.name, unit.block].filter(Boolean).join(' · '))));
      block.value = '';
    };
    programme.addEventListener('change', refreshCourseOptions);
    course.addEventListener('change', () => {
      const unit = (d.units || []).find(item => String(item.name) === String(course.value) && String(item.program).toLowerCase() === String(programme.value).toLowerCase());
      if (unit?.block) block.value = unit.block;
    });
    const title = input('text', { placeholder: 'e.g. Nursing, week 2' });
    const preview = el('div');
    const draw = () => preview.replaceChildren(table(COLS.map(c => [c[0], c[1].replace(/ \(.*/, '')]), pending,
      row => button('Remove', false, () => { pending.splice(pending.indexOf(row), 1); draw(); })));
    draw();
    const upload = input('file', { accept: '.csv,.xlsx', 'aria-label': 'Upload timetable in Excel or CSV format', onchange: async e => {
      const file = e.target.files[0];
      if (!file) return;
      upload.disabled = true; notice('');
      try {
        const rows = await readFile(file);
        if (pending.length + rows.length > 500) throw new Error('A timetable can contain no more than 500 sessions. Remove some rows before adding this file.');
        validateTimetableEntries(rows);
        fileName = file.name; pending = pending.concat(rows); draw();
        notice(rows.length + ' valid sessions read. Review the preview before sending for approval.');
      } catch (err) { notice(err.message, true); }
      finally { upload.disabled = false; e.target.value = ''; }
    } });
    const template = button('Download template', false, () => {
      const blob = new Blob([COLS.map(c => '"' + c[1] + '"').join(',') + '\r\n'], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob), anchor = el('a', { href: url, download: 'timetable-template.csv' });
      document.body.append(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    return [
      card('Add a session', form(COLS.map(c => field(c[1].replace(/ \(.*/, ''), f[c[0]])), 'Add to list', () => {
        const row = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value])); validateTimetableEntries([row]); pending.push(row); draw();
      })),
      card('Or upload a file', el('div', { class: 'grid' }, field('Excel or CSV file', upload), template)),
      card('Ready to send', preview, el('div', { class: 'grid' }, field('Timetable name', title),
        button('Send for approval', true, () => run(async () => {
          validateTimetableEntries(pending); await act('timetable', 'submit', null, { title: title.value, filename: fileName, entries: pending });
          pending = []; fileName = '';
        }, 'Sent to the Institution Admin for approval.')))),
      card('Published institutional timetable', table([['date', 'Date'], ['start', 'Start'], ['end', 'End'], ['title', 'Activity'], ['programme', 'Programme'], ['course', 'Unit'], ['lecturer', 'Lecturer'], ['venue', 'Venue'], ['type', 'Type'], ['status', 'Publication']], d.published || [])),
      card('My timetable submissions', table([['title', 'Timetable'], ['entries', 'Sessions'], ['status', 'Status'], ['notes', 'Admin notes'], ['submitted', 'Submitted'], ['filename', 'Source file']], d.rows))
    ];
  }

  /* ---------- Institution Admin: appoint Heads of Department ---------- */
  async function appointScreen() {
    const d = await rpc('hod_admin_data');
    const lecturer = select(d.lecturers.map(l => [l.user_id, l.full_name + (l.department ? ' · ' + l.department : '')]));
    const department = input('text', { required: true });
    const boxes = d.programmes.map(p => el('input', { type: 'checkbox', value: p.code || p.name }));
    lecturer.addEventListener('change', () => { department.value = (d.lecturers.find(l => l.user_id === lecturer.value) || {}).department || ''; });
    const rows = d.heads.map(h => Object.assign({}, h, { programmes_text: h.programmes.join(', '), state: h.is_active ? 'Active' : 'Removed' }));
    return [
      card('Appoint a Head of Department',
        form([
          el('div', { class: 'grid' }, field('Lecturer', lecturer), field('Department (as on lecturer profiles)', department)),
          el('div', { class: 'checks', role: 'group', 'aria-label': 'Programmes assigned to this department' },
            d.programmes.map((p, i) => el('label', {}, boxes[i], p.name || p.code)))
        ], 'Save appointment', () => {
          const programmes = boxes.filter(b => b.checked).map(b => b.value);
          if (!lecturer.value) throw new Error('Choose a lecturer.');
          if (!department.value.trim()) throw new Error('Enter the department exactly as recorded on the lecturer profile.');
          if (!programmes.length) throw new Error('Select at least one programme.');
          return run(() => rpc('hod_admin_save', { p_user: lecturer.value, p_department: department.value.trim(), p_programmes: programmes, p_active: true }), 'Head of Department saved.');
        })),
      card('Heads of Department', table([['full_name', 'Lecturer'], ['department', 'Department'], ['programmes_text', 'Programmes'], ['state', 'State']], rows,
        r => r.is_active ? button('Remove', false, () => confirm('Remove this appointment?') &&
          run(() => rpc('hod_admin_save', { p_user: r.user_id, p_department: r.department, p_programmes: [], p_active: false }), 'Appointment removed.')) : null))
    ];
  }
  const APPOINT = ['Heads of Department', 'fa-user-tie', appointScreen];

  async function show(key) {
    current = key;
    const version = ++renderVersion;
    const screen = key === 'appoint' ? APPOINT : SCREENS[key];
    if (!screen) { notice('This section is not available for your current role.', true); return; }
    $('title').textContent = screen[0];
    $('subtitle').textContent = key === 'appoint' ? 'Choose who heads each department.' : me.department + ' department';
    document.querySelectorAll('#mainNav a[data-key]').forEach(a => {
      const active = a.dataset.key === key;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const refresh = $('refreshView');
    if (refresh) { refresh.disabled = true; refresh.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Loading'; }
    view.setAttribute('aria-busy', 'true');
    view.replaceChildren(el('div', { class: 'hod-loading-state', role: 'status' }, 'Loading ' + screen[0].toLowerCase() + '…'));
    try {
      const content = await screen[2]();
      if (version !== renderVersion) return;
      view.replaceChildren(...content);
      view.setAttribute('aria-busy', 'false');
      notice('');
    } catch (e) {
      if (version !== renderVersion) return;
      view.setAttribute('aria-busy', 'false');
      view.replaceChildren(el('section', { class: 'card hod-error-state', role: 'alert' },
        el('h2', {}, 'This section could not be loaded'),
        el('p', {}, e.message || 'Please try again.'),
        button('Retry', true, () => show(key))
      ));
      notice(e.message, true);
    } finally {
      if (version === renderVersion) {
        view.setAttribute('aria-busy', 'false');
        if (refresh) { refresh.disabled = false; refresh.innerHTML = '<i class="fas fa-rotate" aria-hidden="true"></i> Refresh'; }
      }
    }
  }

  async function start() {
    const sidebar = $('sidebar'), navToggle = $('mobileNavToggle'), backdrop = $('hodNavBackdrop');
    const closeNav = () => {
      sidebar.classList.remove('mobile-open'); backdrop.classList.remove('visible'); backdrop.setAttribute('aria-hidden', 'true');
      navToggle.setAttribute('aria-expanded', 'false'); navToggle.setAttribute('aria-label', 'Open navigation');
    };
    const openNav = () => {
      sidebar.classList.add('mobile-open'); backdrop.classList.add('visible'); backdrop.setAttribute('aria-hidden', 'false');
      navToggle.setAttribute('aria-expanded', 'true'); navToggle.setAttribute('aria-label', 'Close navigation');
    };
    navToggle.addEventListener('click', () => sidebar.classList.contains('mobile-open') ? closeNav() : openNav());
    backdrop.addEventListener('click', closeNav);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeNav(); });
    window.addEventListener('resize', () => { if (window.innerWidth > 768) closeNav(); });
    $('refreshView')?.addEventListener('click', () => show(current));
    $('logoutBtn').addEventListener('click', async e => {
      e.preventDefault();
      const link = e.currentTarget;
      if (link.dataset.busy === 'true') return;
      link.dataset.busy = 'true'; link.setAttribute('aria-disabled', 'true');
      try {
        const { error } = await db.auth.signOut();
        if (error) throw error;
        location.href = '/platform/login.html';
      } catch (error) {
        link.dataset.busy = 'false'; link.removeAttribute('aria-disabled');
        notice('Could not sign out: ' + (error.message || 'Please try again.'), true);
      }
    });
    const { data, error: sessionError } = await db.auth.getSession();
    if (sessionError) throw sessionError;
    if (!data.session) { location.href = '/platform/login.html'; return; }
    try { me = await rpc('hod_me'); }
    catch (e) { $('who').textContent = ''; return notice('Could not check your access: ' + e.message, true); }
    if (!me.hod && !me.admin) { $('who').textContent = ''; return notice('This page is for Heads of Department and Institution Administrators.', true); }

    const inst = me.institution || {}, root = document.documentElement;
    root.dataset.institutionName = inst.name || '';
    root.dataset.institutionCode = inst.school_code || '';
    if (inst.primary_color) root.style.setProperty('--cn-institution-primary', inst.primary_color);
    $('instName').textContent = inst.name || 'Campus Nexus';
    $('who').textContent = me.full_name || '';

    const keys = [...(me.hod ? Object.keys(SCREENS) : []), ...(me.admin ? ['appoint'] : [])];
    const link = (href, icon, text, key, onclick) => el('li', {}, el('a', { href, 'data-key': key, onclick }, el('i', { class: 'fas ' + icon, 'aria-hidden': 'true' }), el('span', {}, text)));
    const lecturerLink = $('lecturerPortalLink');
    if (lecturerLink) lecturerLink.hidden = !me.hod;
    const navItems = keys.map(key => {
      const s = key === 'appoint' ? APPOINT : SCREENS[key];
      return link('#' + key, s[1], s[0], key, e => { e.preventDefault(); notice(''); view.textContent = ''; show(key); if (window.innerWidth <= 768) closeNav(); });
    });
    if (me.admin) navItems.push(link('/platform/institution-admin', 'fa-arrow-left', 'Institution Admin portal'));
    $('mainNav').append(...navItems);
    show(keys[0]);
  }
  start().catch(error => notice('The HOD workspace could not start: ' + (error.message || 'Please refresh and try again.'), true));
})();
