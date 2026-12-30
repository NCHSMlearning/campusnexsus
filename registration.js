// Shared script for the public admission (/admissions) and registration (/register) forms.
// The database assigns new admission numbers when the account is created.

if (window.location.pathname.endsWith('.html')) {
    window.history.replaceState({}, '', window.location.pathname.replace(/\.html$/, '') + window.location.search + window.location.hash);
}

const SUPABASE_URL = 'https://irahplkvocaakjxuisto.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const IS_ADMISSIONS = document.body.dataset.form === 'admissions';
const DRAFT_KEY = IS_ADMISSIONS ? 'admissions_draft' : 'registration_draft';
const DOCUMENT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const DOC_LABELS = {
    kcse: 'KCSE Certificate or Result Slip', id: 'ID / Passport / Birth Certificate', lecturer_id: 'National ID / Passport',
    kra_pin: 'KRA PIN Certificate', university_cert: 'University Certificate', cv: 'CV / Resume',
    profile_photo: 'Passport photo'
};

let currentStep = 1;
let institution = null;
let academic = null;            // { structure_type, period_label, periods: [{value,label}] }
let academicRequest = 0;
let pendingUploads = null;      // Uploads still to send once the account exists.
const uploadedDocs = {};

const $ = id => document.getElementById(id);
const valueOf = id => ($(id)?.value || '').trim();
const role = () => valueOf('role');
const studentType = () => valueOf('student_type_hidden') || 'new';

// Remove markup and control characters only; apostrophes belong in names.
function cleanText(value, max = 255) {
    return String(value ?? '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max);
}

function showFeedback(message, type = 'success') {
    const node = $('message');
    if (!node) return;
    node.textContent = message;
    node.className = `message ${type} show`;
    clearTimeout(showFeedback.timer);
    // Errors stay on screen until the next message.
    if (type !== 'error') showFeedback.timer = setTimeout(() => node.classList.remove('show'), 6000);
    else node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ---------------------------------------------------------------- Institution
function normalizeSchoolCode(value) {
    return String(value || '').trim().replace(/[\s-]+/g, '');
}

async function resolveInstitution(code, host) {
    const { data, error } = await sb.rpc('resolve_institution_registration_context', { p_code: code || null, p_host: host || null });
    if (error) throw error;
    if (!data?.institution_id || !data.school_code) {
        throw new Error('School code not recognised, institution inactive, or registration is currently closed.');
    }
    return data;
}

function renderBanner(context) {
    const masthead = $('campus-nexus-registration-brand');
    if (!masthead) return;
    const name = context.institution_name || 'Your institution';
    const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback;
    const supplied = Array.isArray(context.brand_colors) ? context.brand_colors : [];
    const primary = color(context.primary_color, color(supplied[0], '#082f49'));
    const secondary = color(context.secondary_color, color(supplied[1], '#0f766e'));
    const accent = color(supplied[2], '#d4a017');

    const root = document.documentElement;
    root.style.setProperty('--primary-900', primary);
    root.style.setProperty('--primary-800', primary);
    root.style.setProperty('--primary-700', primary);
    root.style.setProperty('--success-700', secondary);
    root.style.setProperty('--success-600', secondary);
    root.style.setProperty('--institution-primary', primary);
    root.style.setProperty('--institution-secondary', secondary);
    root.dataset.institutionName = name;
    root.dataset.schoolCode = context.school_code;
    root.dataset.institutionId = context.institution_id;
    document.title = name + (IS_ADMISSIONS ? ' | Admissions' : ' | Registration');

    const theme = document.createElement('style');
    theme.textContent = `.register-container .institution-name{color:${primary}}
      .register-container .institution-portal-label{background:linear-gradient(120deg,${primary},${secondary})}
      .register-container .progress-step.active{background:linear-gradient(135deg,${primary},${secondary})}
      .register-container label i{color:${secondary}}
      .register-container input:focus,.register-container select:focus{border-color:${accent};box-shadow:0 0 0 4px ${accent}22}`;
    document.head.appendChild(theme);

    const make = (tag, className, text) => {
        const node = document.createElement(tag);
        node.className = className;
        if (text) node.textContent = text;
        return node;
    };
    const identity = make('div', 'institution-identity');
    const frame = make('div', 'institution-logo-frame');
    frame.style.borderColor = accent;
    const monogram = () => {
        const mark = make('span', '', name.split(/\s+/).slice(0, 2).map(p => p.charAt(0)).join('').toUpperCase());
        mark.style.cssText = `display:grid;place-items:center;width:100%;height:100%;border-radius:12px;background:${primary};color:#fff;font-size:25px;font-weight:800;`;
        frame.replaceChildren(mark);
    };
    if (/^https:\/\//i.test(context.logo_url || '')) {
        const logo = document.createElement('img');
        logo.src = context.logo_url;
        logo.alt = name + ' logo';
        logo.referrerPolicy = 'no-referrer';
        logo.onerror = monogram;
        frame.appendChild(logo);
    } else monogram();
    identity.append(frame, make('h1', 'institution-name', name), make('small', 'institution-school-code', 'School Code: ' + context.school_code));

    masthead.replaceChildren(
        identity,
        make('div', 'institution-portal-label', IS_ADMISSIONS ? 'Official Student Admissions Portal' : 'Official Student & Lecturer Registration Portal'),
        make('div', 'campus-nexus-credit', 'Powered by Campus Nexus'));
}

async function loadPrograms() {
    const select = $('program_type');
    const hint = $('programDescription');
    select.replaceChildren(new Option('Loading institution programmes…', ''));
    select.disabled = true;
    const { data, error } = await sb.rpc('get_public_institution_programs', { p_institution_id: institution.institution_id });
    const programs = (data || []).filter(p => p?.program_code && p.program_name);
    if (error || !programs.length) {
        select.replaceChildren(new Option('-- Programme list unavailable --', ''));
        hint.textContent = error
            ? 'We could not load the programme list. Check your connection and refresh the page.'
            : 'This institution has not configured any active programmes yet. Please contact its administrator.';
        return;
    }
    select.replaceChildren(new Option('-- Select Your Program --', ''));
    programs.forEach(program => {
        const option = new Option(program.program_name, program.program_code);
        option.dataset.desc = program.description || program.program_name;
        select.add(option);
    });
    select.disabled = false;
    hint.textContent = 'Select a programme to see its academic structure.';
}

// Offers only the years the chosen programme lasts (1 to 6 if its length is not recorded).
async function loadStudyYears() {
    const select = $('year_of_study');
    if (select?.tagName !== 'SELECT') return;
    const program = valueOf('program_type');
    let months = 0;
    if (program) {
        const { data } = await sb.from('programs').select('duration_months')
            .eq('institution_id', institution.institution_id).eq('program_code', program).limit(1);
        if (program !== valueOf('program_type')) return;
        months = Number(data?.[0]?.duration_months) || 0;
    }
    const chosen = select.value;
    const years = months > 0 ? Math.ceil(months / 12) : 6;
    select.replaceChildren(new Option('-- Select Year of Study --', ''));
    for (let year = 1; year <= years; year++) select.add(new Option(`Year ${year}`, String(year)));
    // New applicants join in the first year; they can still change it.
    select.value = chosen && Number(chosen) <= years ? chosen : (IS_ADMISSIONS && program ? '1' : '');
}

// ---------------------------------------------------------- Academic structure
async function loadAcademicStructure() {
    const program = valueOf('program_type');
    const select = $('academic_period');
    const request = ++academicRequest;
    loadStudyYears();
    academic = null;
    $('academic-period-field').hidden = true;
    select.replaceChildren();
    $('programDescription').textContent = $('program_type').selectedOptions[0]?.dataset.desc || 'Select a programme to see its academic structure.';
    updateIntakePreview();
    if (!program) return;

    const { data, error } = await sb.rpc('get_public_program_academic_periods', {
        p_institution_id: institution.institution_id, p_program_code: program
    });
    if (request !== academicRequest) return;
    if (error || !data) {
        console.error('Academic structure could not be loaded:', error);
        showFeedback('Could not load the academic structure for this programme. Refresh and try again, or contact your institution.', 'error');
        return;
    }
    academic = data;
    const label = data.period_label || data.structure_type;
    if (!data.periods.length) { updateIntakePreview(); return; }
    select.add(new Option(`-- Select ${label} --`, ''));
    data.periods.forEach(period => select.add(new Option(period.label, period.value)));
    // New applicants normally start at the first period.
    if (studentType() === 'new' && role() === 'student') select.value = data.periods[0].value;
    $('academicPeriodLabel').textContent = label;
    $('academicPeriodHelp').textContent = `${institution.institution_name} runs this programme by ${data.structure_type.toLowerCase()}.`;
    $('academic-period-field').hidden = false;
    updateIntakePreview();
}

function intakeText() {
    const month = $('intake_month')?.selectedOptions[0];
    const year = valueOf('intake_year');
    if (!year || !month?.value) return '';
    const period = $('academic_period').selectedOptions[0];
    return `${month.textContent} ${year}` + (period?.value ? ` · ${period.textContent}` : '');
}

function updateIntakePreview() {
    const node = $('intakeDisplay');
    if (node) node.textContent = intakeText() || 'Choose your intake month and year';
}

function fillIntakeYears() {
    const select = $('intake_year');
    const thisYear = new Date().getFullYear();
    const first = IS_ADMISSIONS ? thisYear - 1 : thisYear - 7;
    select.replaceChildren(new Option('-- Select Intake Year --', ''));
    for (let year = thisYear + 2; year >= first; year--) select.add(new Option(year, year));
}

// ----------------------------------------------------------------- Student type
function selectStudentType(type) {
    if (IS_ADMISSIONS) type = 'new';
    $('student_type_hidden').value = type;
    document.querySelectorAll('.student-type-card').forEach(card => {
        const active = card.dataset.type === type;
        card.classList.toggle('selected', active);
        card.setAttribute('aria-pressed', String(active));
    });
    const continuing = type === 'continuing';
    $('studentIdGroup').hidden = !continuing;
    $('newNumberNote').hidden = continuing;
    if (!continuing) {
        $('student_id_number').value = '';
        $('student-id-status').textContent = '';
    }
}

// ------------------------------------------------------------------ Validation
function phoneValid(value) {
    return /^\+?\d{9,15}$/.test(value.replace(/[\s()-]/g, ''));
}

function emailProblem(email) {
    if (!email) return 'Please enter your email address.';
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) return 'Enter a valid email address.';
    return '';
}

function ageOn(dob) {
    return (Date.now() - new Date(dob + 'T00:00:00').getTime()) / (365.25 * 24 * 3600 * 1000);
}

function normalizeStudentId(value) {
    return String(value || '').trim().toUpperCase().replace(/[\s-]+/g, '/').replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '');
}

function stepErrors(step) {
    const errors = [];
    const fail = (id, field, message) => errors.push({ id, field, message });

    if (step === 1) {
        if (!role()) fail('role', 'Register As', 'Please choose your account type.');
        if (!valueOf('full_name')) fail('full_name', 'Full Name', 'Please enter your full name.');
        const problem = emailProblem(valueOf('email'));
        if (problem) fail('email', 'Email Address', problem);
        if (!phoneValid(valueOf('phone'))) fail('phone', 'Phone Number', 'Enter a phone number with 9 to 15 digits.');
        if (valueOf('alt_phone') && !phoneValid(valueOf('alt_phone'))) fail('alt_phone', 'Alternative Phone', 'Enter a valid phone number or leave it blank.');
        const dob = valueOf('dob');
        if (!dob) fail('dob', 'Date of Birth', 'Please select your date of birth.');
        else if (!(ageOn(dob) >= 10 && ageOn(dob) <= 100)) fail('dob', 'Date of Birth', 'Check the year of your date of birth.');
        if (!valueOf('gender')) fail('gender', 'Gender', 'Please select your gender.');
        const photo = uploadedDocs.profile_photo;
        if (photo && photo.size > MAX_PHOTO_BYTES) fail('profile_photo', 'Passport photo', 'The photo must be 2 MB or smaller.');
    }

    if (step === 2 && role() === 'student') {
        if (!valueOf('program_type')) fail('program_type', 'Program', 'Please select your programme.');
        if (!valueOf('intake_year')) fail('intake_year', 'Intake Year', 'Please select your intake year.');
        if (!valueOf('intake_month')) fail('intake_month', 'Intake Month', 'Please select your intake month.');
        if (valueOf('program_type') && !academic) fail('program_type', 'Academic structure', 'It has not loaded yet. Reselect your programme.');
        if (academic?.periods.length && !valueOf('academic_period')) fail('academic_period', academic.period_label, `Please select your ${academic.period_label.toLowerCase()}.`);
        if ($('year_of_study')?.tagName === 'SELECT' && !valueOf('year_of_study')) fail('year_of_study', 'Year of Study', 'Please select your year of study.');
        const guardian = valueOf('guardian_email');
        if (guardian && emailProblem(guardian)) fail('guardian_email', 'Guardian Email', 'Enter a valid email or leave it blank.');
        if (valueOf('guardian_phone') && !phoneValid(valueOf('guardian_phone'))) fail('guardian_phone', 'Guardian Phone', 'Enter a valid phone number or leave it blank.');
        if (studentType() === 'continuing') {
            const id = normalizeStudentId(valueOf('student_id_number'));
            if (!/^[A-Z0-9]+(?:\/[A-Z0-9]+){0,5}$/.test(id) || id.length < 3 || id.length > 48) {
                fail('student_id_number', 'Registration Number', 'Enter your existing registration number.');
            } else if ($('student-id-status').classList.contains('invalid')) {
                fail('student_id_number', 'Registration Number', 'This number is already registered.');
            }
        }
    }
    if (step === 2 && role() === 'lecturer' && !valueOf('department')) fail('department', 'Department', 'Please enter your department.');

    if (step === 3 && IS_ADMISSIONS) {
        ['kcse', 'id'].forEach(type => {
            if (!uploadedDocs[type]) fail(`doc_${type}_input`, DOC_LABELS[type], 'Please upload this document.');
        });
    }
    return errors;
}

let validationErrors = [];

function showValidationModal(errors) {
    validationErrors = errors;
    const list = $('validationErrorList');
    list.replaceChildren(...errors.map(error => {
        const item = document.createElement('li');
        const field = document.createElement('span');
        field.className = 'error-field';
        field.textContent = error.field + ': ';
        item.append(field, document.createTextNode(error.message));
        item.tabIndex = 0;
        item.setAttribute('role', 'button');
        item.onclick = () => fixValidationError(error);
        item.onkeydown = event => { if (event.key === 'Enter') fixValidationError(error); };
        return item;
    }));
    $('validationModal').classList.add('show');
}

function closeValidationModal() {
    $('validationModal').classList.remove('show');
}

// The part of a field the applicant can see: file inputs are hidden inside a card.
function fieldBox(id) {
    const node = $(id);
    return node?.closest('.doc-card, .photo-upload-container, .form-group') || node;
}

function clearFieldError(event) {
    event.target.closest('.field-error')?.classList.remove('field-error');
}

// Closes the popup, marks every problem and takes the applicant to the chosen one.
function fixValidationError(chosen = validationErrors[0]) {
    closeValidationModal();
    validationErrors.forEach(error => fieldBox(error.id)?.classList.add('field-error'));
    const box = chosen && fieldBox(chosen.id);
    if (!box) return;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    let target = $(chosen.id);
    if (target.type === 'file' || !target.getClientRects().length) {
        target = box;
        box.tabIndex = -1;
    }
    target.focus({ preventScroll: true });
}

function showStep(step) {
    currentStep = step;
    document.querySelectorAll('.form-section').forEach(section => {
        section.style.display = Number(section.dataset.section) === step ? 'block' : 'none';
    });
    document.querySelectorAll('.progress-step').forEach(node => {
        const number = Number(node.dataset.step);
        node.classList.toggle('active', number === step);
        node.classList.toggle('completed', number < step);
    });
    if (step === 4) requestAnimationFrame(() => window.renderRegistrationTurnstile?.());
}

// Moving forward validates every earlier step.
function goToStep(step) {
    for (let earlier = 1; earlier < step; earlier++) {
        const errors = stepErrors(earlier);
        if (errors.length) {
            showStep(earlier);
            showValidationModal(errors);
            return false;
        }
    }
    showStep(step);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
}

// ----------------------------------------------------------------------- Files
async function copyFile(file) {
    const bytes = await file.arrayBuffer();
    if (!bytes.byteLength) throw new Error('The selected file is empty or could not be read.');
    return new File([bytes], file.name || 'upload', { type: file.type });
}

// Camera photos are usually well over 2 MB, so shrink them before upload.
async function shrinkPhoto(file) {
    if (file.size <= MAX_PHOTO_BYTES) return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob || blob.size > MAX_PHOTO_BYTES) throw new Error('This photo is too large. Please choose one under 2 MB.');
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
}

async function handlePhotoUpload(event) {
    const input = event.target;
    const selected = input.files?.[0];
    if (!selected) return;
    try {
        if (!PHOTO_TYPES.includes(selected.type)) throw new Error('The passport photo must be a JPEG, PNG or WebP image.');
        const file = await shrinkPhoto(await copyFile(selected));
        uploadedDocs.profile_photo = file;
        const preview = $('photoPreview');
        preview.querySelector('img')?.remove();
        preview.querySelectorAll('.placeholder-icon,.placeholder-text').forEach(node => { node.style.display = 'none'; });
        const image = document.createElement('img');
        image.src = URL.createObjectURL(file);
        image.alt = 'Profile photo';
        preview.prepend(image);
        $('photoStatus').textContent = `📸 ${file.name} (${(file.size / 1024).toFixed(0)} KB)`;
        $('photoStatus').className = 'photo-status uploaded';
    } catch (error) {
        delete uploadedDocs.profile_photo;
        input.value = '';
        showFeedback(error.message || 'Could not read the selected photo.', 'error');
    }
}

async function handleDocumentUpload(event, type) {
    const input = event.target;
    const selected = input.files?.[0];
    if (!selected) return;
    try {
        if (!DOCUMENT_TYPES.includes(selected.type)) throw new Error('Documents must be PDF, JPG or PNG.');
        if (selected.size > MAX_DOCUMENT_BYTES) throw new Error('Each document must be 5 MB or smaller.');
        const file = await copyFile(selected);
        uploadedDocs[type] = file;
        $(`doc_${type}`).classList.add('uploaded');
        $(`doc_${type}_status`).textContent = '✅ Ready to upload';
        $(`doc_${type}_filename`).textContent = `${file.name} (${(file.size / 1024).toFixed(0)} KB)`;
    } catch (error) {
        removeDocument(type);
        showFeedback(error.message || 'The selected document could not be read.', 'error');
    }
}

function removeDocument(type) {
    delete uploadedDocs[type];
    $(`doc_${type}`)?.classList.remove('uploaded');
    if ($(`doc_${type}_status`)) $(`doc_${type}_status`).textContent = 'Not uploaded';
    if ($(`doc_${type}_filename`)) $(`doc_${type}_filename`).textContent = '';
    if ($(`doc_${type}_input`)) $(`doc_${type}_input`).value = '';
}

function toDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read ' + file.name));
        reader.readAsDataURL(file);
    });
}

async function sendPendingUploads() {
    const { userId, token, files } = pendingUploads;
    while (files.length) {
        const { type, file } = files[0];
        showFeedback(`Uploading ${DOC_LABELS[type]}…`, 'warning');
        const response = await fetch(SUPABASE_URL + '/functions/v1/registration-profile-photo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY },
            body: JSON.stringify({
                user_id: userId, token, file_type: type, file_name: file.name, content_type: file.type,
                data_url: await toDataUrl(file), finalize: files.length === 1
            })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) throw new Error(result.error || `Could not save ${DOC_LABELS[type]}.`);
        files.shift();
    }
    pendingUploads = null;
}

// The account exists but a file failed: offer a retry instead of registering again.
function showUploadRetry(error, onDone) {
    const box = $('upload-retry');
    box.hidden = false;
    $('uploadRetryText').textContent =
        `Your application was received, but ${pendingUploads.files.map(f => DOC_LABELS[f.type]).join(', ')} did not upload (${error.message}). ` +
        `Do not register again. Retry below, or give your institution this reference: ${pendingUploads.userId}`;
    $('register-btn').hidden = true;
    $('uploadRetryButton').onclick = async () => {
        $('uploadRetryButton').disabled = true;
        try {
            await sendPendingUploads();
            box.hidden = true;
            onDone();
        } catch (retryError) {
            showUploadRetry(retryError, onDone);
        } finally {
            $('uploadRetryButton').disabled = false;
        }
    };
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ----------------------------------------------------------------------- Modals
function togglePasswordVisibility(inputId, button) {
    const input = $(inputId);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? '🙈' : '👁️';
    button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
}

function openTermsModal(event) {
    event?.preventDefault();
    $('termsModal').classList.add('show');
}

function closeTermsModal() {
    $('termsModal').classList.remove('show');
}

function acceptTerms() {
    $('terms').checked = true;
    closeTermsModal();
}

// ------------------------------------------------------------------------ Draft
const draftFields = () => [...$('register-form').querySelectorAll('input[id],select[id],textarea[id]')]
    .filter(el => !['file', 'password', 'checkbox', 'hidden'].includes(el.type));

function saveDraft(options = {}) {
    const draft = { type: studentType(), fields: Object.fromEntries(draftFields().map(el => [el.id, el.value])) };
    try {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        if (!options.silent) showFeedback('Draft saved. Files and passwords are not saved.');
    } catch (error) {
        if (!options.silent) showFeedback('Could not save this draft.', 'error');
    }
}

async function loadDraft(options = {}) {
    let draft;
    try { draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY)); } catch (_) {}
    if (!draft?.fields) {
        if (!options.silent) showFeedback('No saved draft found.', 'warning');
        return;
    }
    const set = id => { if ($(id) && draft.fields[id] !== undefined) $(id).value = draft.fields[id]; };
    draftFields().forEach(el => set(el.id));
    if ($('role')) { if (IS_ADMISSIONS) $('role').value = 'student'; applyRole(); }
    selectStudentType(draft.type);
    set('student_id_number');
    await loadAcademicStructure();
    set('academic_period');
    await loadStudyYears();
    set('year_of_study');
    updateIntakePreview();
    if (!options.silent) showFeedback('Your saved details have been restored.');
}

// -------------------------------------------------------------------- Turnstile
(function () {
    let widgetId = null;
    let token = '';
    const status = message => { if ($('registration-turnstile-status')) $('registration-turnstile-status').textContent = message; };
    // Arithmetic fallback for when Cloudflare will not load or finish, as on the login page.
    // The question is signed and checked by the login-arithmetic-challenge function.
    let challenge = null, panel = null, fallbackTimer = 0, expiryTimer = 0;
    const onStep4 = () => document.querySelector('.form-section[data-section="4"]')?.style.display !== 'none';
    const askArithmetic = body => sb.functions.invoke('login-arithmetic-challenge', { body });

    async function newQuestion(message) {
        if (!panel) {
            panel = document.createElement('div');
            panel.className = 'arithmetic-fallback';
            panel.innerHTML = '<label for="arithmeticAnswer">Alternative security check</label>' +
                '<p class="arithmetic-question" aria-live="polite"></p>' +
                '<input id="arithmeticAnswer" type="number" inputmode="numeric" autocomplete="off" placeholder="Your answer">' +
                '<button type="button">New question</button>';
            panel.querySelector('button').onclick = () => newQuestion();
            $('registration-turnstile-status').after(panel);
        }
        panel.hidden = false;
        challenge = null;
        clearTimeout(expiryTimer);
        const question = panel.querySelector('.arithmetic-question');
        question.textContent = 'Loading question…';
        $('arithmeticAnswer').value = '';
        status(message || 'Cloudflare verification is unavailable. Answer the question below instead.');
        const { data, error } = await askArithmetic({ action: 'challenge' });
        if (error || !data?.challenge) {
            question.textContent = 'Security check unavailable';
            status('Security verification is unavailable. Check your connection and tap "New question".');
            return;
        }
        challenge = { challenge: data.challenge, signature: data.signature };
        question.textContent = `${data.a} + ${data.b} = ?`;
        // Questions last two minutes.
        expiryTimer = setTimeout(() => { if (!token) newQuestion('That question expired. Here is a new one.'); }, 115000);
    }

    function hideFallback() {
        clearTimeout(expiryTimer);
        challenge = null;
        if (panel) panel.hidden = true;
    }

    window.verifyRegistrationArithmetic = async () => {
        const answer = $('arithmeticAnswer')?.value.trim();
        if (!challenge || !answer) throw new Error('Please complete the security verification.');
        const { data, error } = await askArithmetic({ action: 'verify', ...challenge, answer });
        if (error || data?.verified !== true) throw new Error('Incorrect or expired security answer. Please try the new question.');
    };

    function render() {
        const node = $('registration-turnstile');
        if (onStep4() && !token && !fallbackTimer) {
            fallbackTimer = setTimeout(() => { if (!token && !challenge) newQuestion(); }, 12000);
        }
        const section = document.querySelector('.form-section[data-section="4"]');
        if (!node || !section || section.style.display === 'none' || !window.turnstile || widgetId !== null) return;
        widgetId = window.turnstile.render(node, {
            sitekey: node.dataset.sitekey, theme: 'auto', size: 'flexible', action: 'registration',
            callback: value => { token = value; hideFallback(); status('Security verification complete.'); },
            'expired-callback': () => { token = ''; status('Security verification expired. Please verify again.'); },
            'error-callback': () => { token = ''; if (!challenge) newQuestion(); return true; },
            'timeout-callback': () => { token = ''; if (!challenge) newQuestion(); }
        });
    }
    window.cnRegistrationTurnstileOnload = render;
    window.renderRegistrationTurnstile = render;
    window.getRegistrationTurnstileToken = () => token;
    window.resetRegistrationTurnstile = () => {
        token = '';
        if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
        if (challenge) newQuestion();
    };
})();

// ------------------------------------------------------------------- Submission
function loginUrl() {
    const url = new URL('/platform/login', window.location.origin);
    url.searchParams.set('school_code', normalizeSchoolCode(institution.school_code));
    return url.toString();
}

function showSuccess(isNewStudent) {
    $('successIntakeText').textContent = role() === 'student' ? intakeText() : 'Not applicable';
    $('successIntake').hidden = role() !== 'student';
    $('successNumberNote').hidden = !isNewStudent;
    $('successOverlay').classList.add('show');
    sessionStorage.removeItem(DRAFT_KEY);
    const go = () => window.location.replace(loginUrl());
    $('success-login-btn').onclick = go;
    // Applicants cannot sign in until approved, so admissions does not redirect.
    if (IS_ADMISSIONS) {
        $('successCountdown').parentElement.hidden = true;
        return;
    }
    let seconds = 10;
    const tick = () => {
        $('successCountdown').textContent = seconds;
        if (seconds-- <= 0) go(); else setTimeout(tick, 1000);
    };
    tick();
}

async function checkExists(rpc, args) {
    const { data, error } = await sb.rpc(rpc, args);
    if (error) throw new Error(/too many/i.test(error.message) ? error.message : 'We could not check our records. Please try again.');
    return data === true;
}

async function submitForm(event) {
    event.preventDefault();
    if (!goToStep(4)) return;
    const button = $('register-btn');
    const label = $('button-text');
    button.disabled = true;
    label.textContent = 'Submitting…';
    showFeedback('Submitting your application…', 'warning');

    try {
        const email = valueOf('email').toLowerCase();
        const password = $('password').value;
        if (password.length < 6 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
            throw new Error('Password needs at least 6 characters with both letters and numbers.');
        }
        if (password !== $('confirm_password').value) throw new Error('Passwords do not match.');
        if (!$('terms').checked) throw new Error('Please agree to the Terms & Conditions.');
        const captchaToken = window.getRegistrationTurnstileToken();
        if (!captchaToken) await window.verifyRegistrationArithmetic();

        const isStudent = role() === 'student';
        const type = isStudent ? studentType() : null;
        if (await checkExists('check_registration_email_exists', { p_email: email })) {
            throw new Error('This email is already registered. Use a different email or sign in.');
        }
        const studentId = type === 'continuing' ? normalizeStudentId(valueOf('student_id_number')) : '';
        if (studentId && await checkExists('check_registration_number_exists', { p_student_number: studentId })) {
            throw new Error('This registration number already exists. Contact your institution if you think this is wrong.');
        }

        const files = Object.entries(uploadedDocs)
            .filter(([name]) => name === 'profile_photo' || (isStudent ? ['kcse', 'id'] : ['lecturer_id', 'kra_pin', 'university_cert', 'cv']).includes(name))
            .map(([name, file]) => ({ type: name, file }));
        const token = files.length
            ? Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')
            : null;
        const code = normalizeSchoolCode(institution.school_code);
        const text = (id, max) => cleanText($(id)?.value, max);

        let metadata = {
            full_name: text('full_name', 100), role: role(), phone: text('phone', 20), alt_phone: text('alt_phone', 20),
            national_id: text('national_id', 30), date_of_birth: valueOf('dob'), gender: valueOf('gender'),
            address: text('address'), status: 'pending', registration_photo_token: token,
            school_code: code, institution_code: code, registration_source: 'campus_nexus_school_registration'
        };
        if (isStudent) {
            const period = valueOf('academic_period');
            const semester = academic?.structure_type === 'Semester' ? period : '';
            const block = academic?.structure_type !== 'Semester' && period ? period : 'Introductory';
            metadata = {
                ...metadata, student_type: type, is_new_student: type === 'new',
                program: valueOf('program_type'), intake_year: valueOf('intake_year'), intake_month: valueOf('intake_month'),
                semester: semester || null, current_semester: semester || null, block, current_block: block,
                guardian_name: text('guardian_name', 100), guardian_phone: text('guardian_phone', 20),
                guardian_email: valueOf('guardian_email').toLowerCase(), guardian_address: text('guardian_address'),
                year_of_study: valueOf('year_of_study') || null,
                admission_date: new Date().toISOString().slice(0, 10), admission_year: String(new Date().getFullYear()),
                doc_kcse: 'pending', doc_id: 'pending'
            };
            if (studentId) metadata.student_id = studentId;
        } else {
            metadata = {
                ...metadata, department: text('department'), employment_date: valueOf('employment_date'),
                professional_bio: text('professional_bio', 3000), qualifications: text('qualifications', 2000),
                specialization: text('specialization', 2000), staff_id: 'AUTO_GENERATED'
            };
        }

        const { data, error } = await sb.auth.signUp({
            email, password, options: { captchaToken: captchaToken || undefined, data: metadata, emailRedirectTo: loginUrl() }
        });
        if (error) {
            if (/already registered/i.test(error.message)) throw new Error('This email is already registered. Use a different email or sign in.');
            if (/database error/i.test(error.message)) throw new Error('Your institution could not accept these details. Check your programme and registration number, or contact the institution.');
            throw error;
        }
        const userId = data.user.id;
        const finish = () => showSuccess(type === 'new');

        const sendEmail = () => sb.functions.invoke('registration-email-notification', { body: { user_id: userId } })
            .catch(emailError => console.warn('Registration email was not sent:', emailError));

        if (files.length) {
            pendingUploads = { userId, token, files };
            try {
                await sendPendingUploads();
            } catch (uploadError) {
                await sendEmail();
                showUploadRetry(uploadError, finish);
                return;
            }
        }
        await sendEmail();
        showFeedback('Application submitted. It is pending approval by your institution.');
        finish();
    } catch (error) {
        console.error('Registration error:', error);
        window.resetRegistrationTurnstile();
        showFeedback(error.message || 'Something went wrong. Please try again.', 'error');
        button.disabled = false;
        label.textContent = IS_ADMISSIONS ? 'Submit Application' : 'Create Account';
    }
}

// --------------------------------------------------------------- Initialisation
function applyRole() {
    const isStudent = role() !== 'lecturer';
    $('student-fields').style.display = isStudent ? 'block' : 'none';
    if ($('lecturer-fields')) $('lecturer-fields').style.display = isStudent ? 'none' : 'block';
    $('student-docs').style.display = isStudent ? 'grid' : 'none';
}

function liveCheck(input, status, rpc, argsFor, takenText) {
    let timer;
    let sequence = 0;
    input.addEventListener('input', () => {
        const request = ++sequence;
        clearTimeout(timer);
        status.textContent = '';
        status.className = 'help-text';
        const args = argsFor(input.value);
        if (!args) return;
        timer = setTimeout(async () => {
            try {
                const taken = await checkExists(rpc, args);
                if (request !== sequence) return;
                status.textContent = taken ? '❌ ' + takenText : '✅ Available';
                status.className = 'help-text ' + (taken ? 'invalid' : 'valid');
            } catch (error) {
                if (request === sequence) status.textContent = '⚠️ ' + error.message;
            }
        }, 600);
    });
}

async function openInstitution() {
    const form = $('register-form');
    const params = new URLSearchParams(window.location.search);
    let code = params.get('school_code') || params.get('institution_code') || params.get('institution') || '';
    const gate = $('school-code-gate');
    const message = $('school-code-message');

    const open = async (value, host) => {
        message.textContent = 'Verifying your institution…';
        try {
            institution = await resolveInstitution(normalizeSchoolCode(value), host);
            renderBanner(institution);
            const url = new URL(window.location.href);
            url.searchParams.set('school_code', institution.school_code);
            window.history.replaceState({}, '', url);
            gate.hidden = true;
            form.hidden = false;
            await loadPrograms();
            await loadDraft({ silent: true });
        } catch (error) {
            form.hidden = true;
            gate.hidden = false;
            // A failed automatic look-up by web address is not an error the visitor made.
            message.textContent = host ? '' : (error.message || 'Unable to verify this school code.');
            const loading = document.querySelector('#campus-nexus-registration-brand .institution-brand-loading');
            if (loading) loading.textContent = 'Campus Nexus';
        }
    };

    $('school-code-submit').addEventListener('click', () => open($('school-code-input').value, null));
    $('school-code-input').addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); $('school-code-submit').click(); }
    });
    form.hidden = true;
    if (code) await open(code, null);
    else if (!['localhost', '127.0.0.1'].includes(window.location.hostname)) await open('', window.location.hostname);
    else {
        gate.hidden = false;
        const loading = document.querySelector('#campus-nexus-registration-brand .institution-brand-loading');
        if (loading) loading.textContent = 'Campus Nexus';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const form = $('register-form');
    fillIntakeYears();
    if (IS_ADMISSIONS) $('role').value = 'student';
    applyRole();
    selectStudentType(IS_ADMISSIONS ? 'new' : 'continuing');
    showStep(1);

    form.addEventListener('submit', submitForm);
    let draftTimer;
    const queueDraft = () => { clearTimeout(draftTimer); draftTimer = setTimeout(() => saveDraft({ silent: true }), 500); };
    form.addEventListener('input', queueDraft);
    form.addEventListener('change', queueDraft);

    $('role').addEventListener('change', applyRole);
    $('program_type').addEventListener('change', loadAcademicStructure);
    ['intake_year', 'intake_month', 'academic_period'].forEach(id => $(id).addEventListener('change', updateIntakePreview));

    liveCheck($('email'), $('email-status'), 'check_registration_email_exists',
        value => emailProblem(value.trim()) ? null : { p_email: value.trim().toLowerCase() },
        'This email is already registered.');
    liveCheck($('student_id_number'), $('student-id-status'), 'check_registration_number_exists',
        value => normalizeStudentId(value).length < 3 ? null : { p_student_number: normalizeStudentId(value) },
        'This registration number already exists.');

    $('password').addEventListener('input', event => {
        const value = event.target.value;
        const strong = /[A-Za-z]/.test(value) && /[0-9]/.test(value) && value.length >= 6;
        $('strengthBar').className = 'strength-bar ' + (!value ? '' : !strong ? 'strength-weak' : value.length < 10 ? 'strength-good' : 'strength-strong');
        $('strengthText').textContent = !value ? 'Enter a password' : !strong ? 'Use 6+ characters with letters and numbers' : 'Good password';
        $('strengthText').className = 'strength-text ' + (value ? 'text-show' : '');
    });

    document.querySelectorAll('.student-type-card,.doc-remove,#photoPreview').forEach(node => {
        node.setAttribute('role', 'button');
        node.tabIndex = 0;
        node.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); node.click(); }
        });
    });
    document.addEventListener('input', clearFieldError);
    document.addEventListener('change', clearFieldError);
    ['termsModal', 'validationModal'].forEach(id => $(id).addEventListener('click', event => {
        if (event.target === $(id)) $(id).classList.remove('show');
    }));

    if (window.feather) feather.replace();

    const policy = document.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://challenges.cloudflare.com https://www.googletagmanager.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://irahplkvocaakjxuisto.supabase.co https://cdn.jsdelivr.net https://challenges.cloudflare.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://www.google.com https://www.googletagmanager.com;";
    document.head.appendChild(policy);

    openInstitution();
});
