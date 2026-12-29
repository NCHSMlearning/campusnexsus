/* Institution admin: online admission applications.
   Review the applicant and documents, check the grades read from the result slip,
   issue the admission number, approve, and manage the files sent with the approval email. */
(() => {
  'use strict';
  if (window.__cnAdmissionsReady) return;
  window.__cnAdmissionsReady = true;

  const PENDING = ['pending', 'pending_application', 'submitted', 'awaiting_approval'];
  const STATUSES = { pending: PENDING, approved: ['approved', 'active'], rejected: ['rejected'] };
  const PHOTO_BUCKET = 'user-documents';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const state = { tab: 'pending', rows: [], reviews: new Map(), programs: [], query: '', busy: false };

  const api = () => window.CampusInstitutionAdmin;
  const db = () => api().db;
  const institutionId = () => api().institutionId;

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class') node.className = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (value !== undefined && value !== null && value !== false) node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
    return node;
  }
  const programName = code => state.programs.find(p => p.program_code?.toUpperCase() === String(code || '').toUpperCase())?.program_name || code || '—';
  const intake = row => [MONTHS[Number(row.intake_month) - 1], row.intake_year].filter(Boolean).join(' ') || '—';
  const resultsOf = review => review?.verified || review?.extracted || null;

  function message(text, isError = false) {
    const node = document.querySelector('#cnAdmDialog[open] .cn-adm-msg') || document.getElementById('cnAdmMessage');
    if (!node) return;
    node.textContent = text || '';
    node.classList.toggle('is-error', isError);
  }

  async function signedUrl(path) {
    if (!path) return null;
    const { data } = await db().storage.from(PHOTO_BUCKET).createSignedUrl(path, 3600);
    return data?.signedUrl || null;
  }

  async function invoke(name, body) {
    const { data, error } = await db().functions.invoke(name, { body });
    if (error) {
      const detail = await error.context?.json?.().catch(() => null);
      throw new Error(detail?.error || error.message);
    }
    if (data && data.success === false) throw new Error(data.error || 'The request failed.');
    return data;
  }

  // ------------------------------------------------------------------- List
  // The list has its own status line so reloading it never hides a message in an open review.
  function listStatus(text, isError = false) {
    const node = document.getElementById('cnAdmCount');
    if (!node) return;
    node.textContent = text;
    node.classList.toggle('is-error', isError);
  }

  async function load() {
    if (!api()?.institutionId) return;
    listStatus('Loading applications…');
    try {
      const [apps, programs] = await Promise.all([
        db().from('consolidated_user_profiles_table')
          .select('user_id,full_name,email,phone,alt_phone,program,status,student_type,student_id,admission_number,intake_year,intake_month,semester,current_block,date_of_birth,gender,national_id,address,guardian_name,guardian_phone,parent_email,profile_photo_url,created_at')
          .eq('institution_id', institutionId()).eq('role', 'student').ilike('student_type', 'new')
          .in('status', STATUSES[state.tab]).order('created_at', { ascending: state.tab === 'pending' }).limit(500),
        db().from('programs').select('program_code,program_name').eq('institution_id', institutionId())
      ]);
      if (apps.error) throw apps.error;
      state.rows = apps.data || [];
      state.programs = programs.data || [];
      state.reviews = new Map();
      if (state.rows.length) {
        const reviews = await db().from('admission_reviews').select('*').in('user_id', state.rows.map(r => r.user_id));
        if (reviews.error) throw reviews.error;
        (reviews.data || []).forEach(r => state.reviews.set(r.user_id, r));
      }
      draw();
      listStatus(`${state.rows.length} ${state.tab} application(s).`);
    } catch (error) {
      console.error('[Admissions]', error);
      state.rows = [];
      draw();
      listStatus(error.message || 'Applications could not be loaded.', true);
    }
  }

  function draw() {
    const body = document.getElementById('cnAdmRows');
    if (!body) return;
    const q = state.query.toLowerCase();
    const rows = state.rows.filter(r => [r.full_name, r.email, r.program, r.admission_number].join(' ').toLowerCase().includes(q));
    if (!rows.length) {
      body.replaceChildren(el('tr', {}, el('td', { colspan: 6, class: 'ia-empty' }, 'No applications here.')));
      return;
    }
    body.replaceChildren(...rows.map(row => {
      const results = resultsOf(state.reviews.get(row.user_id));
      return el('tr', {},
        el('td', {}, el('strong', {}, row.full_name || '—'), el('div', { class: 'cn-adm-sub' }, row.email || '')),
        el('td', {}, programName(row.program)),
        el('td', {}, intake(row)),
        el('td', {}, results?.mean_grade || '—'),
        el('td', {}, new Date(row.created_at).toLocaleDateString('en-KE')),
        el('td', {}, el('button', { type: 'button', class: 'ia-primary-btn', onclick: () => open(row) }, state.tab === 'pending' ? 'Review' : 'View')));
    }));
  }

  // ----------------------------------------------------------------- Review
  function dialog() {
    let node = document.getElementById('cnAdmDialog');
    if (!node) {
      node = el('dialog', { id: 'cnAdmDialog', class: 'cn-adm-dialog' });
      document.body.append(node);
    }
    return node;
  }

  function fact(label, value) {
    return el('div', {}, el('small', {}, label), el('span', {}, value || '—'));
  }

  async function open(row) {
    const box = dialog();
    const pending = PENDING.includes(String(row.status).toLowerCase());
    const photo = el('div', { class: 'cn-adm-photo' }, 'No photo');
    const docs = el('div', { class: 'cn-adm-docs' }, 'Loading documents…');
    const results = el('div', { class: 'cn-adm-results' });

    box.replaceChildren(
      el('div', { class: 'cn-adm-head' },
        photo,
        el('div', {}, el('h2', {}, row.full_name || 'Applicant'), el('p', {}, `${programName(row.program)} · ${intake(row)} · ${row.status}`)),
        el('button', { type: 'button', class: 'ia-secondary-btn', onclick: () => box.close() }, 'Close')),
      el('div', { class: 'cn-adm-facts' },
        fact('Email', row.email), fact('Phone', row.phone), fact('Alternative phone', row.alt_phone),
        fact('Date of birth', row.date_of_birth), fact('Gender', row.gender), fact('National ID / Passport', row.national_id),
        fact('Address', row.address), fact('Guardian', row.guardian_name), fact('Guardian phone', row.guardian_phone),
        fact('Guardian email', row.parent_email), fact('Semester / block', row.semester ? `Semester ${row.semester}` : row.current_block)),
      el('h3', {}, 'Documents'), docs,
      el('h3', {}, 'Examination results'), results,
      el('p', { class: 'cn-adm-msg', role: 'status' }),
      pending ? decisionPanel(row) : approvedPanel(row));
    box.showModal();

    signedUrl(row.profile_photo_url).then(url => { if (url) photo.replaceChildren(el('img', { src: url, alt: 'Applicant photo' })); });
    drawDocuments(row, docs);
    drawResults(row, results);
    // Applications uploaded before automatic reading (or a failed upload hook) are read on first open.
    if (pending && !state.reviews.get(row.user_id)) readResults(row, results, false);
  }

  async function drawDocuments(row, host) {
    const { data, error } = await db().from('user_documents').select('document_type,file_path,file_name').eq('user_id', row.user_id);
    if (error) { host.textContent = 'Documents could not be loaded: ' + error.message; return; }
    if (!data?.length) { host.textContent = 'No documents were uploaded.'; return; }
    const labels = { kcse: 'KCSE certificate / result slip', id: 'ID / Passport / Birth certificate' };
    const cards = await Promise.all(data.map(async doc => {
      const url = await signedUrl(doc.file_path);
      const title = labels[doc.document_type] || doc.document_type;
      if (!url) return el('figure', {}, el('figcaption', {}, `${title}: file unavailable`));
      const preview = /\.pdf$/i.test(doc.file_path)
        ? el('iframe', { src: url, title })
        : el('img', { src: url, alt: title });
      return el('figure', {}, preview,
        el('figcaption', {}, el('a', { href: url, target: '_blank', rel: 'noopener' }, `${title} — open full size`)));
    }));
    host.replaceChildren(...cards);
  }

  function nameDiffers(applicant, onDocument) {
    const words = v => String(v || '').toUpperCase().replace(/[^A-Z\s]/g, '').split(/\s+/).filter(w => w.length > 1);
    const theirs = words(onDocument);
    return theirs.length > 0 && words(applicant).filter(w => theirs.includes(w)).length < 2;
  }

  function drawResults(row, host) {
    const review = state.reviews.get(row.user_id);
    const data = resultsOf(review);
    const reread = el('button', { type: 'button', class: 'ia-secondary-btn', onclick: () => readResults(row, host, true) },
      data ? 'Read document again' : 'Read results from document');
    if (!data) {
      host.replaceChildren(
        el('p', {}, review?.extraction_status === 'failed' ? `Could not read the document: ${review.extraction_error}` : 'No results have been read yet.'),
        reread);
      return;
    }
    const input = (name, value) => el('input', { 'data-field': name, value: value || '' });
    const subjectRow = s => el('tr', { class: 'cn-adm-subject' },
      el('td', {}, input('name', s.name)), el('td', {}, input('grade', s.grade)),
      el('td', {}, el('button', { type: 'button', class: 'ia-secondary-btn', 'aria-label': 'Remove subject', onclick: e => e.target.closest('tr').remove() }, '×')));
    const table = el('tbody', {}, (data.subjects || []).map(subjectRow));
    const warnings = [...(data.warnings || [])];
    if (data.is_exam_result === false) warnings.unshift(`This does not look like an exam result (${data.document_type || 'unknown document'}).`);
    if (nameDiffers(row.full_name, data.candidate_name)) warnings.unshift(`Name on document "${data.candidate_name}" differs from the applicant's name.`);

    host.replaceChildren(
      el('p', { class: 'cn-adm-note' }, review.verified
        ? 'Checked and saved by an administrator.'
        : 'Read automatically. Compare every grade with the document before approving.'),
      warnings.length ? el('ul', { class: 'cn-adm-warn' }, warnings.map(w => el('li', {}, w))) : null,
      el('div', { class: 'cn-adm-facts' },
        ...[['candidate_name', 'Candidate name'], ['index_number', 'Index number'], ['exam_year', 'Year'], ['school', 'School'], ['mean_grade', 'Mean grade'], ['mean_points', 'Mean points']]
          .map(([key, label]) => el('label', {}, el('small', {}, label), input(key, data[key])))),
      el('table', { class: 'cn-adm-subjects' }, el('thead', {}, el('tr', {}, el('th', {}, 'Subject'), el('th', {}, 'Grade'), el('th', {}))), table),
      el('div', { class: 'cn-adm-actions' },
        el('button', { type: 'button', class: 'ia-secondary-btn', onclick: () => table.append(subjectRow({})) }, 'Add subject'),
        el('button', { type: 'button', class: 'ia-primary-btn', onclick: () => saveResults(row, host) }, 'Save checked results'),
        reread));
  }

  async function readResults(row, host, force) {
    host.replaceChildren(el('p', {}, 'Reading the document… this can take up to a minute.'));
    try {
      const data = await invoke('extract-admission-results', { user_id: row.user_id, force });
      state.reviews.set(row.user_id, data.review);
    } catch (error) {
      state.reviews.set(row.user_id, { extraction_status: 'failed', extraction_error: error.message });
    }
    drawResults(row, host);
    draw();
  }

  async function saveResults(row, host) {
    const review = state.reviews.get(row.user_id);
    const verified = { ...resultsOf(review), warnings: [] };
    host.querySelectorAll('.cn-adm-facts [data-field]').forEach(i => { verified[i.dataset.field] = i.value.trim(); });
    verified.subjects = [...host.querySelectorAll('.cn-adm-subject')]
      .map(tr => ({ name: tr.querySelector('[data-field=name]').value.trim(), grade: tr.querySelector('[data-field=grade]').value.trim().toUpperCase() }))
      .filter(s => s.name || s.grade);
    const { data: auth } = await db().auth.getUser();
    const { data, error } = await db().from('admission_reviews')
      .update({ verified, verified_by: auth?.user?.id, verified_at: new Date().toISOString() })
      .eq('user_id', row.user_id).select('*').single();
    if (error) { message(error.message, true); return; }
    state.reviews.set(row.user_id, data);
    drawResults(row, host);
    draw();
    message('Results saved.');
  }

  // --------------------------------------------------------------- Decision
  function decisionPanel(row) {
    const number = el('input', { id: 'cnAdmNumber', value: row.admission_number || row.student_id || '', placeholder: 'Admission number', autocomplete: 'off' });
    const generate = el('button', { type: 'button', class: 'ia-secondary-btn', onclick: async () => {
      const { data, error } = await db().rpc('suggest_admission_number', { p_user_id: row.user_id });
      if (error) return message(error.message, true);
      if (!data) return message('No admission prefix is set for this institution. Type the number instead.', true);
      number.value = data;
      message('Suggested number. You can edit it before approving.');
    } }, 'Generate');
    const approve = el('button', { type: 'button', class: 'ia-primary-btn', onclick: () => decide(row, 'approve', number.value, approve) }, 'Approve and email student');
    const reject = el('button', { type: 'button', class: 'ia-secondary-btn', onclick: () => decide(row, 'reject', '', reject) }, 'Reject');
    return el('div', { class: 'cn-adm-decision' },
      el('label', {}, el('small', {}, 'Admission number'), number), generate, approve, reject);
  }

  function approvedPanel(row) {
    if (!STATUSES.approved.includes(String(row.status).toLowerCase())) return el('div');
    return el('div', { class: 'cn-adm-decision' },
      fact('Admission number', row.admission_number || row.student_id),
      el('button', { type: 'button', class: 'ia-secondary-btn', onclick: () => sendApproval(row, true) }, 'Resend approval email'));
  }

  async function sendApproval(row, resend) {
    message('Sending the approval email…');
    try {
      await invoke('registration-approved-email', { user_id: row.user_id, resend });
      message('Approval email sent to ' + row.email + '.');
      return true;
    } catch (error) {
      message('The email was not sent: ' + error.message, true);
      return false;
    }
  }

  async function decide(row, decision, number, button) {
    if (state.busy) return;
    number = number.trim().toUpperCase();
    let reason = '';
    if (decision === 'approve') {
      if (!number) return message('Generate or type the admission number first.', true);
      if (!window.confirm(`Approve ${row.full_name} with admission number ${number}? They will be able to sign in and will be emailed.`)) return;
    } else {
      reason = window.prompt(`Reject ${row.full_name}? Enter a reason (optional):`);
      if (reason === null) return;
    }
    state.busy = true;
    button.disabled = true;
    try {
      const { error } = decision === 'approve'
        ? await db().rpc('approve_admission', { p_user_id: row.user_id, p_admission_number: number })
        : await db().rpc('review_institution_registration', { p_user_id: row.user_id, p_decision: 'reject', p_reason: reason });
      if (error) throw error;
      const decided = { ...row, status: decision === 'approve' ? 'approved' : 'rejected', admission_number: number || row.admission_number };
      const box = dialog();
      box.querySelector('.cn-adm-decision')?.replaceWith(approvedPanel(decided));
      if (decision === 'approve') {
        if (await sendApproval(decided, false)) message(`Approved as ${number}. The approval email has been sent.`);
      } else message('Application rejected.');
      await load();
    } catch (error) {
      message(error.message || 'The application could not be reviewed.', true);
      button.disabled = false;
    } finally {
      state.busy = false;
    }
  }

  // ------------------------------------------------- Admission number structure
  const exampleOf = format => String(format || '').toUpperCase()
    .replaceAll('{PROG}', 'NUR').replaceAll('{YYYY}', String(new Date().getFullYear()))
    .replaceAll('{YY}', String(new Date().getFullYear()).slice(2)).replaceAll('{TERM}', 'S')
    .replace(/#+/, marks => '1'.padStart(marks.length, '0'));

  function showExample(format) {
    const node = document.getElementById('cnAdmFormatExample');
    if (node) node.textContent = format ? 'Example: ' + exampleOf(format) : 'Not set yet.';
  }

  async function loadFormat() {
    const input = document.getElementById('cnAdmFormat');
    if (!input) return;
    const { data, error } = await db().rpc('get_admission_number_format', { p_institution_id: institutionId() });
    if (error) { document.getElementById('cnAdmFormatExample').textContent = error.message; return; }
    input.value = data || '';
    showExample(data);
  }

  async function saveFormat(event) {
    event.preventDefault();
    const input = event.target.elements.format;
    const { data, error } = await db().rpc('set_admission_number_format', { p_institution_id: institutionId(), p_format: input.value });
    if (error) return message(error.message, true);
    input.value = data;
    showExample(data);
    message('Admission number structure saved.');
  }

  // ---------------------------------------------------------- Admission pack
  async function loadPack() {
    const list = document.getElementById('cnAdmPackList');
    const select = document.getElementById('cnAdmPackProgram');
    if (!list) return;
    const [files, programs] = await Promise.all([
      db().from('institution_admission_pack').select('*').eq('institution_id', institutionId()).order('created_at'),
      db().from('programs').select('program_code,program_name').eq('institution_id', institutionId())
    ]);
    state.programs = programs.data || state.programs;
    select.replaceChildren(el('option', { value: '' }, 'All programmes'),
      ...state.programs.map(p => el('option', { value: p.program_code }, p.program_name)));
    if (files.error) { list.textContent = files.error.message; return; }
    if (!files.data.length) {
      list.replaceChildren(el('p', { class: 'cn-adm-warn' }, 'No files yet. Approval emails will be sent without a fee structure or admission forms.'));
      return;
    }
    list.replaceChildren(...files.data.map(file => el('div', { class: 'cn-adm-file' },
      el('span', {}, el('strong', {}, file.title), el('small', {}, ` ${file.file_name} · ${file.program_code ? programName(file.program_code) : 'All programmes'} · ${(file.file_size / 1024).toFixed(0)} KB`)),
      el('button', { type: 'button', class: 'ia-secondary-btn', onclick: async () => {
        if (!window.confirm(`Remove "${file.title}" from the admission pack?`)) return;
        const removed = await db().from('institution_admission_pack').delete().eq('id', file.id);
        if (removed.error) return message(removed.error.message, true);
        await db().storage.from('admission-pack').remove([file.file_path]);
        loadPack();
      } }, 'Remove'))));
  }

  async function uploadPack(event) {
    event.preventDefault();
    const form = event.target;
    const file = form.elements.file.files[0];
    const title = form.elements.title.value.trim();
    if (!file || !title) return message('Give the file a title and choose it.', true);
    if (file.size > 5 * 1024 * 1024) return message('Each file must be 5 MB or smaller.', true);
    const path = `${institutionId()}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
    message('Uploading…');
    const uploaded = await db().storage.from('admission-pack').upload(path, file, { contentType: file.type });
    if (uploaded.error) return message(uploaded.error.message, true);
    const saved = await db().from('institution_admission_pack').insert({
      institution_id: institutionId(), program_code: form.elements.program.value || null, title,
      file_path: path, file_name: file.name, file_size: file.size
    });
    if (saved.error) {
      await db().storage.from('admission-pack').remove([path]);
      return message(saved.error.message, true);
    }
    form.reset();
    message('File added to the admission pack.');
    loadPack();
  }

  // ------------------------------------------------------------------ Mount
  function mount() {
    const view = document.getElementById('view-admissions');
    if (!view || document.getElementById('cnAdmPanel')) return;
    const tabs = el('div', { class: 'cn-adm-tabs' }, ['pending', 'approved', 'rejected'].map(tab =>
      el('button', { type: 'button', class: tab === state.tab ? 'is-active' : '', onclick: event => {
        state.tab = tab;
        tabs.querySelectorAll('button').forEach(b => b.classList.toggle('is-active', b === event.target));
        load();
      } }, tab[0].toUpperCase() + tab.slice(1))));
    const panel = el('div', { id: 'cnAdmPanel' },
      el('div', { class: 'ia-panel ia-table-panel' },
        el('div', { class: 'cn-adm-toolbar' },
          el('h2', {}, 'Online applications'), tabs,
          el('input', { type: 'search', placeholder: 'Search applicants…', 'aria-label': 'Search applicants', oninput: e => { state.query = e.target.value; draw(); } }),
          el('button', { type: 'button', class: 'ia-secondary-btn', onclick: () => { load(); loadPack(); loadFormat(); } }, 'Refresh')),
        el('p', { id: 'cnAdmCount', class: 'cn-adm-msg', role: 'status' }),
        el('p', { id: 'cnAdmMessage', class: 'cn-adm-msg', role: 'status' }),
        el('div', { class: 'ia-table-scroll' }, el('table', {},
          el('thead', {}, el('tr', {}, ['Applicant', 'Programme', 'Intake', 'Mean grade', 'Applied', ''].map(h => el('th', {}, h)))),
          el('tbody', { id: 'cnAdmRows' })))),
      el('div', { class: 'ia-panel cn-adm-pack' },
        el('h2', {}, 'Admission number structure'),
        el('p', {}, 'Generate continues from the last number already issued in the same series. Use {PROG} for the programme, {YY} or {YYYY} for the intake year, {TERM} for M or S, and ### for the running number.'),
        el('form', { onsubmit: saveFormat },
          el('input', { id: 'cnAdmFormat', name: 'format', placeholder: 'e.g. ABC/{PROG}/S{YY}/###', 'aria-label': 'Admission number structure', maxlength: 60, autocomplete: 'off', oninput: e => showExample(e.target.value) }),
          el('button', { type: 'submit', class: 'ia-primary-btn' }, 'Save structure')),
        el('p', { id: 'cnAdmFormatExample', class: 'cn-adm-sub' })),
      el('div', { class: 'ia-panel cn-adm-pack' },
        el('h2', {}, 'Admission pack'),
        el('p', {}, 'These files are sent to each student with the approval email: fee structure, admission form and anything else they need.'),
        el('div', { id: 'cnAdmPackList' }),
        el('form', { onsubmit: uploadPack },
          el('input', { name: 'title', placeholder: 'Title, e.g. Fee structure 2027', 'aria-label': 'File title', maxlength: 120 }),
          el('select', { name: 'program', id: 'cnAdmPackProgram', 'aria-label': 'Programme' }),
          el('input', { name: 'file', type: 'file', accept: '.pdf,.doc,.docx,.jpg,.jpeg,.png', 'aria-label': 'File' }),
          el('button', { type: 'submit', class: 'ia-primary-btn' }, 'Add file'))),
      el('h2', { class: 'cn-adm-manual' }, 'Manual applicant records'));
    view.querySelector('.ia-page-heading').after(panel);
  }

  function show() {
    if (!api()?.institutionId) return;
    mount();
    load();
    loadPack();
    loadFormat();
  }

  document.addEventListener('click', event => {
    if (event.target.closest('[data-view="admissions"],[data-open-view="admissions"]')) setTimeout(show, 0);
  });
  // The dashboard may restore the Admissions view on load, before any click.
  let tries = 0;
  const timer = setInterval(() => {
    if (api()?.institutionId && document.getElementById('view-admissions')?.classList.contains('active')) { show(); clearInterval(timer); }
    else if (++tries > 40) clearInterval(timer);
  }, 500);
})();
