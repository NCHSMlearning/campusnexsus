/* =========================================================
   LECTURER RESOURCES - MOBILE TABLE FIX
   ========================================================= */
(function injectLecturerResourcesResponsiveCSS(){
    if (document.getElementById('lecturer-resources-responsive-fix')) return;
    const style = document.createElement('style');
    style.id = 'lecturer-resources-responsive-fix';
    style.textContent = `
        .table-responsive {
            width: 100%;
            max-width: 100%;
            overflow-x: auto !important;
            overflow-y: hidden;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: thin;
            position: relative;
        }
        .table-responsive table {
            width: 100%;
            min-width: 1080px;
            border-collapse: separate !important;
            border-spacing: 0;
        }
        .table-responsive th,
        .table-responsive td {
            vertical-align: middle;
        }
        .lecturer-resource-actions {
            display: flex;
            align-items: center;
            justify-content: flex-start;
            gap: 8px;
            flex-wrap: nowrap;
            white-space: nowrap;
        }
        .lecturer-resource-action {
            height: 36px;
            min-width: 76px;
            padding: 0 12px;
            border: 0;
            border-radius: 8px;
            cursor: pointer;
            font-size: 12px;
            font-weight: 700;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            text-decoration: none;
            white-space: nowrap;
            box-sizing: border-box;
        }
        .lecturer-resource-delete {
            width: 38px;
            min-width: 38px;
            padding: 0;
        }
        @media (max-width: 700px) {
            .table-responsive {
                border-radius: 14px !important;
            }
            .table-responsive table {
                min-width: 1080px !important;
                font-size: 13px !important;
            }
            .table-responsive thead th:last-child {
                position: sticky !important;
                right: 0 !important;
                z-index: 20 !important;
                background: #f8fafc !important;
                box-shadow: -7px 0 14px rgba(15,23,42,.10);
            }
            .table-responsive tbody td:last-child {
                position: sticky !important;
                right: 0 !important;
                z-index: 10 !important;
                background: #fff !important;
                box-shadow: -7px 0 14px rgba(15,23,42,.08);
            }
            .lecturer-resource-action {
                height: 34px;
                min-width: 70px;
                padding: 0 10px;
                font-size: 11px;
            }
            .lecturer-resource-delete {
                width: 36px;
                min-width: 36px;
            }
        }
        @media (min-width: 701px) {
            .table-responsive tbody td:last-child,
            .table-responsive thead th:last-child {
                position: static !important;
                box-shadow: none !important;
            }
        }
        @media (max-width: 600px) {
            .toolbar {
                display: grid !important;
                grid-template-columns: 1fr !important;
            }
            .toolbar > * {
                width: 100% !important;
                min-width: 0 !important;
                box-sizing: border-box !important;
            }
        }
    `;
    document.head.appendChild(style);
})();

const LecturerResources = {

// State

resources: [],

currentFilter: 'all',

isUploading: false,

editingResourceId: null,

lecturerAssignmentId: null,

lecturerProfile: null,

assignedPrograms: [],

dashboardUrl: 'https://nchsm.co.ke/student',

resolvedLecturerId: null,
lecturerIdIsValid: false,

academicStructures: {},

configuredIntakes: {},

// ==========================================
// CANONICAL PROGRAM NORMALIZATION
// ==========================================
// Nursing is the department/display name, but KRCHN is the
// canonical program code used by the resources table and storage.
// This is applied at every entry point so Nursing cannot leak into
// program_type, target_program, storage paths, podcasts, or emails.
normalizeProgram(program) {
    const raw = String(program ?? '').trim();
    if (!raw) return '';

    const key = raw
        .replace(/\s+/g, ' ')
        .toUpperCase();

    const nursingAliases = new Set([
        'NURSING',
        'NURSING DEPARTMENT',
        'SCHOOL OF NURSING',
        'KRCHN',
        'KRCHN NURSING',
        'KENYA REGISTERED COMMUNITY HEALTH NURSING',
        'KENYA REGISTERED COMMUNITY HEALTH NURSE'
    ]);

    if (nursingAliases.has(key)) return 'KRCHN';

    // Preserve all other program codes in canonical uppercase form.
    return key;
},

normalizePrograms(programs) {
    const values = Array.isArray(programs) ? programs : [programs];
    return [...new Set(
        values
            .map(program => this.normalizeProgram(program))
            .filter(Boolean)
    )];
},

getCanonicalSelectedProgram(elementId, fallback = 'KRCHN') {
    const raw = document.getElementById(elementId)?.value || fallback;
    return this.normalizeProgram(raw) || fallback;
},

// Resolve the exact structure configured by this institution for this programme.
// Semester selectors use the configured periods_per_year (e.g. Semester 1 and 2
// within each study year), never the full-programme semester sequence.
async loadConfiguredAcademicScope(formPrefix, selected = {}) {
    const programId = formPrefix === 'edit_' ? 'edit_lecturer_program' : 'lecturer_program';
    const intakeId = formPrefix === 'edit_' ? 'edit_lecturer_intake' : 'lecturer_intake';
    const blockId = formPrefix === 'edit_' ? 'edit_lecturer_block' : 'lecturer_block';
    const yearId = formPrefix === 'edit_' ? 'edit_lecturer_year_of_study' : 'lecturer_year_of_study';
    const program = this.getCanonicalSelectedProgram(programId, '');
    const institutionId = String(this.lecturerProfile?.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
    const supabase = window.lecturerDB?.supabase;
    const programSelect = document.getElementById(programId);
    const intakeSelect = document.getElementById(intakeId);
    const periodSelect = document.getElementById(blockId);
    const yearSelect = this.ensureStudyYearSelect(formPrefix);
    if (!program || !institutionId || !supabase) return null;

    [intakeSelect, periodSelect, yearSelect].forEach(el => { if (el) el.disabled = true; });
    try {
        let structure;
        if (window.CampusAcademicStructure?.resolve) {
            structure = await window.CampusAcademicStructure.resolve(supabase, institutionId, program, { refresh: true });
        } else {
            throw new Error('Institution academic structure resolver is unavailable.');
        }
        if (!structure?.program || !Array.isArray(structure.periods)) {
            throw new Error('No active academic structure is configured for this programme.');
        }
        this.academicStructures[formPrefix] = structure;

        // Intake choices come only from the institution's configured programme intakes.
        const { data: intakes, error: intakeError } = await supabase
            .from('program_intakes')
            .select('intake_year,intake_month,start_date,status')
            .eq('institution_id', institutionId)
            .eq('program_id', structure.program.id)
            .order('start_date', { ascending: true });
        if (intakeError) throw intakeError;
        const activeIntakes = (intakes || []).filter(row =>
            !['cancelled', 'inactive'].includes(String(row.status || '').toLowerCase())
        );
        this.configuredIntakes[formPrefix] = activeIntakes;
        if (intakeSelect) {
            const previous = String(selected.intake ?? intakeSelect.value ?? '');
            intakeSelect.replaceChildren(new Option('-- Select configured intake --', ''));
            activeIntakes.forEach(row => {
                const value = String(row.intake_year || (row.start_date ? new Date(row.start_date + 'T00:00:00').getFullYear() : ''));
                if (!value) return;
                const month = row.intake_month ? ' · ' + row.intake_month : '';
                intakeSelect.add(new Option(value + month, value));
            });
            intakeSelect.value = [...intakeSelect.options].some(o => o.value === previous) ? previous : '';
            intakeSelect.disabled = activeIntakes.length === 0;
            intakeSelect.title = activeIntakes.length ? '' : 'No intakes configured for this programme by the institution.';
        }

        // Academic years are derived from the configured total_years.
        const configuredYears = Number(structure.config?.total_years || 0);
        const durationMonths = Number(structure.program.duration_months || 0);
        const totalYears = configuredYears > 0 ? configuredYears : (durationMonths > 0 ? Math.ceil(durationMonths / 12) : 0);
        if (yearSelect) {
            const previous = String(selected.yearOfStudy ?? yearSelect.value ?? '');
            yearSelect.replaceChildren(new Option('-- Select year of study --', ''));
            for (let year = 1; year <= totalYears; year++) {
                yearSelect.add(new Option('Year ' + year, 'Year ' + year));
            }
            yearSelect.value = [...yearSelect.options].some(o => o.value === previous) ? previous : '';
            yearSelect.required = totalYears > 0;
            yearSelect.disabled = totalYears < 1;
        }

        // Period options are read from CampusAcademicStructure, which respects
        // program_blocks and program_config.periods_per_year for this tenant.
        if (periodSelect) {
            const previous = String(selected.period ?? periodSelect.value ?? '');
            const label = structure.singular || 'Academic Period';
            periodSelect.replaceChildren(new Option('-- Select ' + label.toLowerCase() + ' --', ''));
            (structure.periods || []).forEach(period => {
                periodSelect.add(new Option(period.name, period.name));
            });
            periodSelect.value = [...periodSelect.options].some(o => o.value === previous) ? previous : '';
            periodSelect.disabled = !(structure.periods || []).length;
            const labelNode = periodSelect.parentElement?.querySelector('label');
            if (labelNode) labelNode.textContent = label + ' *';
        }
        [intakeSelect, periodSelect, yearSelect].forEach(el => { if (el && el.options.length > 1) el.disabled = false; });
        return structure;
    } catch (error) {
        console.error('[Lecturer Resources] Could not load institution academic scope:', error);
        [intakeSelect, periodSelect, yearSelect].forEach(el => {
            if (!el) return;
            el.replaceChildren(new Option('Academic configuration unavailable', ''));
            el.disabled = true;
        });
        window.showNotification?.('Academic options could not be loaded from your institution settings: ' + error.message, 'error');
        return null;
    }
},

ensureStudyYearSelect(formPrefix) {
    const id = formPrefix === 'edit_' ? 'edit_lecturer_year_of_study' : 'lecturer_year_of_study';
    let select = document.getElementById(id);
    if (select) return select;
    const blockId = formPrefix === 'edit_' ? 'edit_lecturer_block' : 'lecturer_block';
    const block = document.getElementById(blockId);
    if (!block?.parentElement) return null;
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'margin-top:12px;min-width:0;';
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = 'Year of Study *';
    label.style.cssText = 'display:block;font-weight:600;font-size:13px;color:#475569;margin-bottom:6px;';
    select = document.createElement('select');
    select.id = id;
    select.required = true;
    select.style.cssText = 'width:100%;padding:10px 14px;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;background:#fff;';
    select.add(new Option('-- Select year of study --', ''));
    wrapper.append(label, select);
    block.parentElement.insertAdjacentElement('afterend', wrapper);
    return select;
},

// ==========================================

// INITIALIZE

// ==========================================

async init() {

console.log('📁 Initializing Lecturer Resources...');

await this.loadLecturerProfile();

await this.loadAllResources();

await this.populateFormOptions();

this.setupEventListeners();

this.updateUI();

console.log('✅ Lecturer Resources initialized');

},

// ==========================================

// LOAD LECTURER PROFILE

// ==========================================

async loadLecturerProfile() {

try {

const supabase = window.lecturerDB?.supabase;

if (!supabase) {

console.warn('Supabase not available');

return this.loadFromSession();

}

const profile = window.lecturerDB?.getCurrentUserProfile();

if (!profile) {

console.warn('No lecturer profile found');

return this.loadFromSession();

}

this.lecturerProfile = profile;

// Get assigned programs from profile or assignments table

if (profile.assigned_programs && profile.assigned_programs.length > 0) {

this.assignedPrograms = this.normalizePrograms(profile.assigned_programs);

} else if (profile.program || profile.department) {

// Prefer the actual program field over department. A Nursing
// department value is normalized to the canonical KRCHN code.
this.assignedPrograms = this.normalizePrograms([
    profile.program || profile.department
]);

} else {

// Try to fetch from lecturer_subject_assignments

await this.fetchAssignedPrograms(profile.user_id);

}

// Get lecturer assignment ID

await this.resolveLecturerAssignmentId(profile);

// Load the exact teaching units assigned to this authenticated lecturer.
await this.loadAssignedUnitAssignments();

// Update UI with department info

this.updateDepartmentDisplay();

} catch (error) {

console.error('Error loading lecturer profile:', error);

this.loadFromSession();

}

},

// ==========================================

// FETCH ASSIGNED PROGRAMS FROM DB

// ==========================================


// ==========================================
// RESOLVE LECTURER ASSIGNMENT ID
// ==========================================

async resolveLecturerAssignmentId(profile) {
    const supabase = window.lecturerDB?.supabase;
    try {
        if (!supabase) throw new Error('Supabase client is unavailable.');
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        const authId = authData?.user?.id;
        if (!authId) throw new Error('Authenticated lecturer session is unavailable.');
        const { data: identity, error } = await supabase.rpc('current_lecturer_staff_assignment_identity');
        if (error) throw error;
        if (!identity?.id || String(identity.id) !== String(authId) || !identity.assignment_id) throw new Error('Lecturer assignment mapping is missing or ambiguous.');
        this.lecturerAssignmentId = String(identity.assignment_id);
        this.resolvedLecturerId = String(identity.assignment_id);
        this.lecturerIdIsValid = true;
        this.lecturerUuid = authId;
        return this.lecturerAssignmentId;
    } catch (error) {
        console.error('[Lecturer Resources] Secure identity resolution failed:', error);
        this.lecturerAssignmentId = null;
        this.resolvedLecturerId = null;
        this.lecturerIdIsValid = false;
        return null;
    }
},

async loadAssignedUnitAssignments() {
    const supabase = window.lecturerDB?.supabase;
    const institutionId = String(this.lecturerProfile?.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
    const lecturerId = String(this.lecturerAssignmentId || '').trim();
    const blockSelect = document.getElementById('lecturer_block');
    if (!supabase || !institutionId || !lecturerId || !blockSelect) return;
    const host = blockSelect.closest('div')?.parentElement || blockSelect.parentElement;
    if (!host) return;
    let field = document.getElementById('lecturer_assigned_unit');
    if (!field) {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'margin:0 0 12px 0;max-width:100%;';
        wrapper.innerHTML = '<label for="lecturer_assigned_unit" style="display:block;font-weight:600;font-size:13px;color:#475569;margin-bottom:5px;">Assigned teaching unit *</label><select id="lecturer_assigned_unit" required style="width:100%;padding:10px 14px;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;background:#fff;"><option value="">Loading your assigned units…</option></select><small id="lecturer_assigned_unit_hint" style="display:block;color:#64748b;font-size:11px;margin-top:4px;">Select a unit assigned to you. Submissions are tracked against this assignment.</small>';
        host.insertAdjacentElement('afterend', wrapper);
        field = wrapper.querySelector('select');
    }
    field.disabled = true;
    field.innerHTML = '<option value="">Loading your assigned units…</option>';
    const { data, error } = await supabase.from('lecturer_subject_assignments')
        .select('id,lecturer_id,lecturer_name,program,block,subject_name,subject_code,academic_year,institution_id')
        .eq('institution_id', institutionId)
        .eq('lecturer_id', lecturerId)
        .order('subject_name', { ascending: true })
        .limit(250);
    if (error) throw error;
    this.assignedUnitAssignments = (data || []).filter(x =>
        String(x.institution_id) === institutionId &&
        String(x.lecturer_id) === lecturerId &&
        x.id && x.subject_name
    );
    field.replaceChildren(new Option(this.assignedUnitAssignments.length ? 'Select an assigned unit' : 'No units assigned — contact your administrator', ''));
    this.assignedUnitAssignments.forEach(unit => {
        const label = [unit.subject_code, unit.subject_name, unit.program, unit.block].filter(Boolean).join(' · ');
        field.add(new Option(label, String(unit.id)));
    });
    field.disabled = !this.assignedUnitAssignments.length;
    if (!this.assignedUnitAssignments.length) {
        const hint = document.getElementById('lecturer_assigned_unit_hint');
        if (hint) hint.textContent = 'Uploads are disabled until the institution assigns you a teaching unit.';
    }
},

async fetchAssignedPrograms(userId) {

try {

const supabase = window.lecturerDB?.supabase;

if (!supabase) return;

const { data, error } = await supabase

.from('lecturer_subject_assignments')

.select('program')

.eq('lecturer_id', String(userId));

if (error) throw error;

const programs = this.normalizePrograms((data || []).map(d => d.program));

this.assignedPrograms = programs.length > 0 ? programs : ['KRCHN'];

} catch (error) {

console.error('Error fetching assigned programs:', error);

this.assignedPrograms = ['KRCHN']; // Fallback

}

},

// ==========================================

// LOAD FROM SESSION (Fallback)

// ==========================================

loadFromSession() {

try {

const stored = sessionStorage.getItem('lecturerData');

if (stored) {

const data = JSON.parse(stored);

this.lecturerProfile = data;

this.assignedPrograms = this.normalizePrograms(
    data.assignedPrograms || [data.program || data.department || 'KRCHN']
);

this.lecturerAssignmentId = data.lecturer_assignment_id || data.lecturer_id || data.user_id || data.id;
this.resolvedLecturerId = this.lecturerAssignmentId;

this.updateDepartmentDisplay();

} else {

// Ultimate fallback

this.assignedPrograms = ['KRCHN'];

this.lecturerAssignmentId = null;
this.resolvedLecturerId = null;
this.lecturerIdIsValid = false;

}

} catch {

this.assignedPrograms = ['KRCHN'];

this.lecturerAssignmentId = null;
this.resolvedLecturerId = null;
this.lecturerIdIsValid = false;

}

},

// ==========================================

// UPDATE DEPARTMENT DISPLAY

// ==========================================

updateDepartmentDisplay() {
    const deptName = this.getProgramDisplayName(this.assignedPrograms[0] || 'KRCHN');
    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value ?? '';
    };

    setText('lecturer-dept-name', deptName);
    setText('lecturer-dept-display', this.assignedPrograms[0] || 'KRCHN');
    setText(
        'lecturer-current-block-display',
        this.lecturerProfile?.current_block || this.lecturerProfile?.block || 'Not Assigned'
    );
},

// ==========================================

// GET PROGRAM DISPLAY NAME

// ==========================================

getProgramDisplayName(code) {

const programs = {

'KRCHN': 'KRCHN Nursing',

'DPOTT': 'DPOTT - Perioperative Theatre Technology',

'DCH': 'DCH - Community Health',

'DHRIT': 'DHRIT - Health Records and IT',

'DSL': 'DSL - Science Lab',

'DSW': 'DSW - Social Work & Community Development',

'DCJS': 'DCJS - Criminal Justice',

'DHSS': 'DHSS - Health Support Services',

'DICT': 'DICT - ICT',

'DME': 'DME - Medical Engineering',

'CPOTT': 'CPOTT - Certificate Perioperative Theatre Technology',

'CCH': 'CCH - Certificate Community Health',

'CHRIT': 'CHRIT - Certificate Health Records and IT',

'CPC': 'CPC - Certificate Patient Care',

'CSL': 'CSL - Certificate Science Lab',

'CSW': 'CSW - Certificate Social Work',

'CCJS': 'CCJS - Certificate Criminal Justice',

'CAG': 'CAG - Certificate Agriculture',

'CHSS': 'CHSS - Certificate Health Support Services',

'CICT': 'CICT - Certificate ICT',

'ACH': 'ACH - Artisan Community Health',

'AAG': 'AAG - Artisan Agriculture',

'ASW': 'ASW - Artisan Social Work',

'CCA': 'CCA - Certificate Computer Applications',

'PTE': 'PTE - TVET/CDACC'

};

return programs[code] || code;

},

// ==========================================

// POPULATE FORM OPTIONS

// ==========================================

async populateFormOptions() {
    this.populateProgramDropdown();
    this.populatePastPaperYears();
    this.ensureStudyYearSelect('');
    this.ensureStudyYearSelect('edit_');
    const programs = this.normalizePrograms(this.assignedPrograms);
    if (programs.length) {
        await this.loadConfiguredAcademicScope('', {});
        await this.loadConfiguredAcademicScope('edit_', {});
    }
    this.populateFilterOptions();
},

// ==========================================

// POPULATE PROGRAM DROPDOWN

// ==========================================

populateProgramDropdown() {

const selects = ['lecturer_program', 'edit_lecturer_program'];

selects.forEach(id => {

const select = document.getElementById(id);

if (!select) return;

select.innerHTML = '';

if (!this.assignedPrograms || this.assignedPrograms.length === 0) {

select.innerHTML = '<option value="">No programs assigned</option>';

return;

}

this.normalizePrograms(this.assignedPrograms).forEach(program => {

const option = document.createElement('option');

option.value = program;

option.textContent = this.getProgramDisplayName(program);

select.appendChild(option);

});

select.value = this.normalizeProgram(this.assignedPrograms[0]) || 'KRCHN';

});

},

// ==========================================

// POPULATE INTAKE OPTIONS

// ==========================================

populateIntakeOptions() { return this.loadConfiguredAcademicScope('', {}); },

// ==========================================

// POPULATE BLOCK OPTIONS

// ==========================================

populateBlockOptions() { return this.loadConfiguredAcademicScope('', {}); },

// ==========================================

// POPULATE PAST PAPER YEARS

// ==========================================

populatePastPaperYears() {

const currentYear = new Date().getFullYear();

const selects = ['lecturer_pastpaper_year', 'edit_lecturer_pastpaper_year'];

selects.forEach(id => {

const select = document.getElementById(id);

if (!select) return;

select.innerHTML = '<option value="">Select Year</option>';

for (let year = currentYear - 10; year <= currentYear; year++) {

const option = document.createElement('option');

option.value = year;

option.textContent = year;

select.appendChild(option);

}

});

},

// ==========================================

// POPULATE FILTER OPTIONS

// ==========================================

populateFilterOptions() {

// Block filter

const blockFilter = document.getElementById('lecturer-block-filter');

if (blockFilter) {

const structure = this.academicStructures[''] || this.academicStructures['edit_'];
const periods = (structure?.periods || []).map(period => period.name);
const periodLabel = structure?.plural || 'Academic Periods';
blockFilter.innerHTML = '<option value="all">All ' + periodLabel + '</option>';

periods.forEach(block => {

const option = document.createElement('option');

option.value = block;

option.textContent = block;

blockFilter.appendChild(option);

});

}

// Year filter

const yearFilter = document.getElementById('lecturer-year-filter');

if (yearFilter) {

const configuredYears = [...new Set([
    ...(this.configuredIntakes[''] || []).map(row => String(row.intake_year || (row.start_date ? new Date(row.start_date + 'T00:00:00').getFullYear() : '')).trim()),
    ...(this.resources || []).map(row => String(row.intake || row.pastpaper_year || '').trim())
].filter(Boolean))].sort((a, b) => Number(a) - Number(b));
yearFilter.innerHTML = '<option value="all">All Intake / Exam Years</option>';
configuredYears.forEach(year => {
    const option = document.createElement('option');
    option.value = year;
    option.textContent = year;
    yearFilter.appendChild(option);
});

}

},

// ==========================================

// LOAD ALL RESOURCES

// ==========================================

async loadAllResources() {

try {

const supabase = window.lecturerDB?.supabase;

if (!supabase) {

console.warn('Supabase not available');

this.resources = [];

this.renderTable();

return;

}

const userId = this.lecturerAssignmentId || this.resolvedLecturerId;
const institutionId = String(this.lecturerProfile?.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
if (!institutionId) {
    console.warn('⚠️ Skipping resources query: lecturer institution context is unavailable.');
    this.resources = [];
    this.updateCounts();
    this.renderTable();
    return;
}

// uploaded_by is a UUID column. Never send an invalid placeholder/string.
if (!userId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(userId).trim())) {
    console.warn('⚠️ Skipping resources query: no valid lecturer UUID resolved.', userId);
    this.resources = [];
    this.updateCounts();
    this.renderTable();
    return;
}

// Build query - only show resources for lecturer's assigned programs
let query = supabase
    .from('resources')
    .select('*')
    .eq('institution_id', institutionId)
    .eq('uploaded_by', userId)
    .order('created_at', { ascending: false });

// If lecturer has specific programs, filter by them

const canonicalAssignedPrograms = this.normalizePrograms(this.assignedPrograms);

if (canonicalAssignedPrograms.length > 0) {

query = query.in('target_program', canonicalAssignedPrograms);

}

const { data, error } = await query;

if (error) throw error;

this.resources = data || [];

this.updateCounts();

this.renderTable();

console.log(
    `✅ Loaded ${this.resources.length} resources for ${this.normalizePrograms(this.assignedPrograms).join(', ')}`
);

} catch (error) {

console.error('Failed to load resources:', error);

this.resources = [];

this.renderTable();

}

},

// ==========================================

// UPDATE COUNTS

// ==========================================

updateCounts() {
    const total = this.resources.length;
    const materials = this.resources.filter(r => ['material','general'].includes(r.resource_type) || !r.resource_type);
    const pastPapers = this.resources.filter(r => r.resource_type === 'pastpaper');
    const examResources = this.resources.filter(r => r.resource_type === 'exam');

    const setCount = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(value);
    };

    setCount('lecturer-all-count', total);
    setCount('lecturer-material-count', materials.length);
    setCount('lecturer-pastpaper-count', pastPapers.length);
    setCount('lecturer-exam-count', examResources.length);
},

// ==========================================

// RENDER TABLE

// ==========================================

renderTable() {

const tbody = document.getElementById('lecturer-resources-list');
if (!tbody) return;

const table = tbody.closest('table');
if (table) {
    table.style.minWidth = '980px';
    table.style.width = '100%';
}

let filtered = this.getFilteredResources();

if (filtered.length === 0) {
    tbody.innerHTML = `
        <tr>
            <td colspan="9" style="padding:50px 20px;text-align:center;color:#94a3b8;">
                <i class="fas fa-file-upload" style="font-size:48px;display:block;margin-bottom:15px;color:#e2e8f0;"></i>
                <h3 style="color:#475569;margin:0 0 8px 0;">No Resources Found</h3>
                <p style="margin:0;font-size:14px;">Upload your first resource using the form above.</p>
            </td>
        </tr>`;
    return;
}


// Keep the action column usable on phones while the rest of the table scrolls.
const actionCellStyle = 'padding:10px 12px;min-width:245px;width:245px;background:#fff;';

// Repair/standardize the table wrapper for horizontal mobile scrolling.
const wrapper = table?.parentElement;
if (wrapper) {
    wrapper.style.overflowX = 'auto';
    wrapper.style.overflowY = 'hidden';
    wrapper.style.webkitOverflowScrolling = 'touch';
}

// Responsive CSS controls the Actions column: normal on desktop,
// sticky on phones while the rest of the table scrolls horizontally.
const actionHeader = table?.querySelector('thead tr th:last-child');
if (actionHeader) {
    actionHeader.style.minWidth = '245px';
    actionHeader.style.width = '245px';
}

tbody.innerHTML = filtered.map(r => {
    const isOwner = this.isResourceOwner(r);
    const typeIcon = this.getResourceTypeIcon(r.resource_type);
    const typeLabel = this.getResourceTypeLabel(r.resource_type);

    const viewButton = r.file_url && r.file_url !== '#'
        ? `<a href="${this.escapeHtml(r.file_url)}" target="_blank" rel="noopener noreferrer"
              class="lecturer-resource-action" style="background:#4C1D95;color:#fff;"
              aria-label="View ${this.escapeHtml(r.title || 'resource')}">
                <i class="fas fa-eye"></i><span>View</span>
           </a>`
        : '';

    const editButton = isOwner
        ? `<button type="button" onclick="LecturerResources.editResource('${String(r.id).replace(/'/g, "\\'")}')"
              class="lecturer-resource-action" style="background:#dbeafe;color:#1e40af;"
              aria-label="Edit ${this.escapeHtml(r.title || 'resource')}">
                <i class="fas fa-edit"></i><span>Edit</span>
           </button>`
        : '';

    const deleteButton = isOwner
        ? `<button type="button" onclick="LecturerResources.deleteResource('${String(r.id).replace(/'/g, "\\'")}')"
              class="lecturer-resource-action lecturer-resource-delete" style="background:#fee2e2;color:#dc2626;"
              aria-label="Delete ${this.escapeHtml(r.title || 'resource')}">
                <i class="fas fa-trash"></i>
           </button>`
        : '';

    return `
        <tr style="border-bottom:1px solid #f1f5f9;transition:background .2s;">
            <td style="padding:12px 16px;min-width:180px;">
                <span style="display:flex;align-items:center;gap:7px;min-width:0;">
                    ${typeIcon}
                    <span style="font-weight:600;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:190px;">
                        ${this.escapeHtml(r.title || 'Untitled')}
                    </span>
                </span>
            </td>

            <td style="padding:12px 16px;color:#64748b;min-width:180px;max-width:220px;">
                <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    ${this.escapeHtml(r.description || '—')}
                </div>
            </td>

            <td style="padding:12px 16px;white-space:nowrap;">
                <span style="background:${this.getTypeColor(r.resource_type)};color:white;padding:5px 12px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;">
                    ${typeLabel}
                </span>
            </td>

            <td style="padding:12px 16px;font-size:13px;color:#475569;white-space:nowrap;">
                ${this.escapeHtml(
                    this.getProgramDisplayName(
                        this.normalizeProgram(r.target_program || r.program_type || 'KRCHN') || 'KRCHN'
                    )
                )}
            </td>

            <td style="padding:12px 16px;font-size:13px;color:#475569;white-space:nowrap;">
                ${this.escapeHtml([r.year_of_study, r.block || r.block_term].filter(Boolean).join(' / ') || 'N/A')}
            </td>

            <td style="padding:12px 16px;font-size:13px;color:#475569;white-space:nowrap;">
                ${this.formatDate(r.created_at)}
            </td>

            <td style="padding:12px 16px;white-space:nowrap;">
                <span style="background:#d1fae5;color:#065f46;padding:5px 12px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;">
                    <i class="fas fa-check-circle" style="font-size:11px;"></i> Published
                </span>
            </td>

            <td style="padding:12px 16px;white-space:nowrap;">
                ${r.podcast_url
                    ? `<span style="display:inline-flex;align-items:center;gap:5px;background:#f3e8ff;color:#6d28d9;padding:5px 10px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;"><i class="fas fa-podcast"></i> Audio</span>`
                    : `<span style="color:#94a3b8;font-size:11px;white-space:nowrap;">No audio</span>`}
            </td>

            <!-- IMPORTANT: Actions are now inside a proper TD. -->
            <td style="${actionCellStyle}">
                <div class="lecturer-resource-actions">
                    ${viewButton}
                    ${editButton}
                    ${deleteButton}
                </div>
            </td>
        </tr>`;
}).join('');

},

// ==========================================

// GET FILTERED RESOURCES

// ==========================================

getFilteredResources() {

let filtered = [...this.resources];

// Filter by type

if (this.currentFilter === 'material') {

filtered = filtered.filter(r => ['material','general'].includes(r.resource_type) || !r.resource_type);

} else if (this.currentFilter === 'pastpaper') {

filtered = filtered.filter(r => r.resource_type === 'pastpaper');

} else if (this.currentFilter === 'exam') {

filtered = filtered.filter(r => r.resource_type === 'exam');

}

// Filter by block

const blockFilter = document.getElementById('lecturer-block-filter');

if (blockFilter && blockFilter.value !== 'all') {

filtered = filtered.filter(r => (r.block || r.block_term) === blockFilter.value);

}

// Filter by year

const yearFilter = document.getElementById('lecturer-year-filter');

if (yearFilter && yearFilter.value !== 'all') {

filtered = filtered.filter(r => {

const year = r.intake || r.pastpaper_year;

return String(year) === yearFilter.value;

});

}

// Filter by search

const searchInput = document.getElementById('lecturer-resource-search');

if (searchInput && searchInput.value.trim()) {

const query = searchInput.value.toLowerCase().trim();

filtered = filtered.filter(r => {

return (r.title || '').toLowerCase().includes(query) ||

(r.description || '').toLowerCase().includes(query) ||

(r.unit_name || '').toLowerCase().includes(query) ||

(r.course_name || '').toLowerCase().includes(query);

});

}

return filtered;

},

// ==========================================

// FILTER TYPE

// ==========================================

filterType(type) {

this.currentFilter = type;

// Update button styles

document.querySelectorAll('.resource-type-btn').forEach(btn => {

btn.className = 'resource-type-btn';

btn.style.background = '#e5e7eb';

btn.style.color = '#374151';

});

const activeBtn = document.getElementById(`lecturer-type-${type}`);

if (activeBtn) {

activeBtn.className = 'resource-type-btn active';

activeBtn.style.background = '#4C1D95';

activeBtn.style.color = 'white';

}

this.renderTable();

},

// ==========================================

// FILTER TABLE (Search)

// ==========================================

filterTable() {

this.renderTable();

},

searchTable() {

this.renderTable();

},

// ==========================================

// TOGGLE PAST PAPER FIELDS

// ==========================================

togglePastPaperFields() {

const checkbox = document.getElementById('lecturer_is_pastpaper');

const fields = document.getElementById('lecturer-pastpaper-fields');

if (checkbox && fields) {

fields.style.display = checkbox.checked ? 'block' : 'none';

}

},

// Audio is uploaded in its original browser-selected format. Do not transcode
// on the lecturer's device: M4A decoding/re-encoding can block iPhones for minutes.
async uploadAudioDirect(supabase, file, path) {
    const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
    if (!file) throw new Error('No audio file was selected.');
    if (file.size > MAX_AUDIO_BYTES) {
        throw new Error('Audio exceeds the 50 MB upload limit. Please choose a smaller recording.');
    }
    return supabase.storage.from('resources').upload(path, file, {
        upsert: false,
        contentType: file.type || undefined,
        cacheControl: '3600'
    });
},

// ==========================================

// UPLOAD RESOURCE - UNIFIED

// ==========================================

async handleUpload(event) {

if (event) event.preventDefault();

if (this.isUploading) return;

this.isUploading = true;

const btn = document.getElementById('lecturer-form-submit-btn');

const originalText = btn?.innerHTML || 'Upload Resource';

if (btn) {

btn.disabled = true;

btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Publishing...';

}

try {

const supabase = window.lecturerDB?.supabase;

if (!supabase) throw new Error('Database connection not available');

// Get form values

const selectedProgram = document.getElementById('lecturer_program')?.value;
const program = this.normalizeProgram(selectedProgram) || 'KRCHN';

const intake = document.getElementById('lecturer_intake')?.value;

const yearOfStudy = document.getElementById('lecturer_year_of_study')?.value;

const block = document.getElementById('lecturer_block')?.value;

const title = document.getElementById('lecturer_resource_title')?.value.trim();

const description = document.getElementById('lecturer_resource_description')?.value?.trim();

const fileInput = document.getElementById('lecturer_resource_file');

const isPastPaper = document.getElementById('lecturer_is_pastpaper')?.checked || false;
const assignedUnitId = document.getElementById('lecturer_assigned_unit')?.value || '';
const assignedUnit = (this.assignedUnitAssignments || []).find(x => String(x.id) === String(assignedUnitId));
const normalizeUnitScope = value => String(value ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ').split(/\s+/).join(' ');
const assignedUnitMatchesScope = !!assignedUnit && this.normalizeProgram(assignedUnit.program) === program && normalizeUnitScope(assignedUnit.block) === normalizeUnitScope(block);

// Validate

const yearSelect = document.getElementById('lecturer_year_of_study');
if (!assignedUnitMatchesScope || !program || !intake || (yearSelect && !yearSelect.disabled && !yearOfStudy) || !block || !title || !fileInput?.files?.length) {

window.showNotification?.('Select a teaching unit assigned to the selected programme and block, then complete the configured intake, year of study, academic period and resource details.', 'error') ||

alert('Please fill all required fields.');

return;

}

const file = fileInput.files[0];
const institutionId = String(this.lecturerProfile?.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
if (!institutionId) throw new Error('Your institution could not be identified. Please sign in again before publishing resources.');
let uploadedMainPath = null;
let uploadedPodcastPath = null;

// Determine resource type

let resourceType = 'material';

let category = 'Academic';

if (isPastPaper) {

resourceType = 'pastpaper';

category = 'Past Paper';

}

// Upload file to storage

const fileExt = file.name.split('.').pop();

const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`;

const filePath = `resources/${program}/${intake}/${block}/${fileName}`;

const { error: uploadError } = await supabase.storage

.from('resources')

.upload(filePath, file);

if (!uploadError) uploadedMainPath = filePath;
if (uploadError) throw new Error('Failed to upload file: ' + uploadError.message);

const { data: urlData } = supabase.storage.from('resources').getPublicUrl(filePath);

const fileUrl = urlData?.publicUrl || '';

        // Optional pre-recorded podcast/audio
        let uploadedPodcast = null;
        const podcastInput = document.getElementById('lecturer_podcast_file');
        const podcastFile = podcastInput?.files?.[0];

        if (podcastFile) {
            const podcastExt = podcastFile.name.split('.').pop()?.toLowerCase() || 'mp3';
            const podcastName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${podcastExt}`;
            const podcastPath = `podcasts/${program}/${intake}/${String(block).toLowerCase().replace(/\s+/g,'-')}/${podcastName}`;

            // Upload the original audio directly; no browser-side compression/transcoding.
            const { error: podcastUploadError } = await this.uploadAudioDirect(supabase, podcastFile, podcastPath);

            if (!podcastUploadError) uploadedPodcastPath = podcastPath;
            if (podcastUploadError) throw new Error('Failed to upload podcast: ' + podcastUploadError.message);

            const { data: podcastUrlData } = supabase.storage
                .from('resources')
                .getPublicUrl(podcastPath);

            uploadedPodcast = {
                path: podcastPath,
                url: podcastUrlData?.publicUrl || ''
            };
        }

// Build resource data

const resourceData = {

institution_id: institutionId,
lecturer_subject_assignment_id: assignedUnit.id,
unit_name: assignedUnit.subject_name,
unit_code: assignedUnit.subject_code || null,
course_name: assignedUnit.subject_name,
course_id: null,

title: title,

description: description || '',

category: category,

resource_type: resourceType,

program_type: program,

target_program: program,

intake: intake,

year_of_study: yearOfStudy,

block: block,

block_term: block,

file_url: fileUrl,

file_path: filePath,

file_name: file.name,

file_size: file.size,

file_type: file.type || fileExt,

            podcast_url: uploadedPodcast?.url || null,
            podcast_path: uploadedPodcast?.path || null,

uploaded_by: this.lecturerAssignmentId || this.lecturerProfile?.user_id,

uploaded_by_name: this.lecturerProfile?.full_name || 'Lecturer',

approval_status: 'pending',

allow_download: false,

created_at: new Date().toISOString()

};

// Add past paper fields if checked

if (isPastPaper) {

const pastpaperYear = document.getElementById('lecturer_pastpaper_year')?.value;

const examType = document.getElementById('lecturer_exam_type')?.value;

const courseName = document.getElementById('lecturer_course_name')?.value.trim();

if (!pastpaperYear || !examType || !courseName) {

window.showNotification?.('Please fill all past paper fields.', 'error') ||

alert('Please fill all past paper fields.');

return;

}

resourceData.pastpaper_year = parseInt(pastpaperYear);

resourceData.exam_type = examType;

resourceData.unit_name = courseName;

resourceData.course_name = courseName;

}

// Final canonical-program safety check.
// Even if the UI/dropdown/session supplied "Nursing", only KRCHN
// reaches the resources table and storage namespace.
resourceData.program_type = this.normalizeProgram(resourceData.program_type) || 'KRCHN';
resourceData.target_program = this.normalizeProgram(resourceData.target_program) || 'KRCHN';

if (resourceData.program_type === 'NURSING' || resourceData.target_program === 'NURSING') {
    throw new Error('Program normalization failed: Nursing cannot be stored as a resources program. Expected KRCHN.');
}

// Insert into database

const { data, error: dbError } = await supabase

.from('resources')

.insert(resourceData)

.select();

if (dbError) throw new Error('Failed to save resource: ' + dbError.message);

        if (data?.[0] && resourceType === 'material' && data[0].approval_status === 'approved') {
            await this.notifyStudentsAboutNewResource(data[0]);
        }

// Show success

window.showNotification?.('✅ Resource submitted successfully. It is now awaiting Institutional Admin approval.', 'success') ||

alert('✅ Resource published successfully!');

// Reset form

this.resetForm();

// Reload resources

await this.loadAllResources();

} catch (error) {

console.error('Upload error:', error);

const cleanupPaths = [uploadedMainPath, uploadedPodcastPath].filter(Boolean);
if (cleanupPaths.length) {
    try {
        await supabase.storage.from('resources').remove(cleanupPaths);
    } catch (cleanupError) {
        console.warn('⚠️ Upload cleanup failed:', cleanupError);
    }
}

window.showNotification?.('❌ ' + error.message, 'error') ||

alert('❌ ' + error.message);

} finally {

this.isUploading = false;

if (btn) {

btn.disabled = false;

btn.innerHTML = originalText;

}

}

},

// ==========================================

// RESET FORM

// ==========================================

resetForm() {
    // Reset the form itself if it exists.
    const form = document.getElementById('lecturer-upload-form');
    if (form) form.reset();

    // IMPORTANT: every element lookup below is optional.
    // Some portal layouts do not include the optional helper labels/buttons.
    // A missing element must NEVER make a successful upload look like a failed upload.
    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };
    const setDisplay = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.style.display = value;
    };

    setText('lecturer_file_name', 'No file selected');
    setDisplay('lecturer-pastpaper-fields', 'none');

    const pastPaper = document.getElementById('lecturer_is_pastpaper');
    if (pastPaper) pastPaper.checked = false;

    setDisplay('lecturer_file_edit_info', 'none');
    setText('lecturer_podcast_file_name', 'No audio selected');
    setDisplay('lecturer_podcast_edit_info', 'none');
    setDisplay('lecturer-form-cancel-btn', 'none');
    setText('lecturer-submit-btn-text', 'Upload Resource');
    // Hidden inputs use .value rather than textContent.
    const editId = document.getElementById('lecturer_edit_id');
    if (editId) editId.value = '';

    this.editingResourceId = null;
},

// ==========================================

// DELETE RESOURCE

// ==========================================


// ==========================================
// RESOURCE OWNER CHECK
// ==========================================

isResourceOwner(resource) {
    if (!resource) return false;
    const ids = [
        this.lecturerAssignmentId,
        this.resolvedLecturerId,
        this.lecturerProfile?.user_id,
        this.lecturerProfile?.id
    ].filter(Boolean).map(v => String(v).trim());

    return ids.includes(String(resource.uploaded_by || '').trim());
},

async deleteResource(resourceId) {

const resource = this.resources.find(r => r.id === resourceId);

if (!resource) {

window.showNotification?.('Resource not found.', 'error');

return;

}

const userId = this.lecturerAssignmentId || this.lecturerProfile?.user_id;

if (resource.uploaded_by !== userId) {

window.showNotification?.('You can only delete resources you uploaded.', 'warning');

return;

}

if (!confirm(`Delete "${resource.title}"? This action cannot be undone.`)) return;

try {

const supabase = window.lecturerDB?.supabase;

if (!supabase) throw new Error('Database not available');

// Delete file from storage

const storagePaths = [resource.file_path, resource.podcast_path].filter(Boolean);
if (storagePaths.length) {
    await supabase.storage.from('resources').remove(storagePaths);
}

// Delete from database

const { error } = await supabase

.from('resources')

.delete()

.eq('id', resourceId)

.eq('uploaded_by', userId);

if (error) throw new Error('Failed to delete: ' + error.message);

this.resources = this.resources.filter(r => r.id !== resourceId);

this.updateCounts();

this.renderTable();

window.showNotification?.('✅ Resource deleted successfully!', 'success');

} catch (error) {

console.error('Delete error:', error);

window.showNotification?.('❌ ' + error.message, 'error');

}

},

// ==========================================

// EDIT RESOURCE

// ==========================================

async editResource(resourceId) {
    const resource = this.resources.find(r => String(r.id) === String(resourceId));

    if (!resource) {
        window.showNotification?.('Resource not found.', 'error');
        return;
    }

    if (!this.isResourceOwner(resource)) {
        console.error('❌ Edit denied:', {
            resourceOwner: resource.uploaded_by,
            assignmentId: this.lecturerAssignmentId,
            resolvedLecturerId: this.resolvedLecturerId,
            authId: this.lecturerProfile?.user_id
        });
        window.showNotification?.('You can only edit resources you uploaded.', 'warning');
        return;
    }

    this.populateProgramDropdown();
    this.populatePastPaperYears();

    const setValue = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.value = value == null ? '' : String(value);
    };

    setValue('edit_resource_id', resource.id);
    setValue(
        'edit_lecturer_program',
        this.normalizeProgram(resource.target_program || resource.program_type || 'KRCHN')
    );
    setValue('edit_lecturer_intake', resource.intake || '');
    await this.loadConfiguredAcademicScope('edit_', { intake: resource.intake || '', yearOfStudy: resource.year_of_study || '', period: resource.block || resource.block_term || '' });
    setValue('edit_lecturer_year_of_study', resource.year_of_study || '');
    setValue('edit_lecturer_block', resource.block || resource.block_term || '');
    setValue('edit_lecturer_title', resource.title || '');
    setValue('edit_lecturer_description', resource.description || '');
    setValue('edit_lecturer_pastpaper_year', resource.pastpaper_year || '');
    setValue('edit_lecturer_exam_type', resource.exam_type || '');
    setValue('edit_lecturer_course_name', resource.unit_name || resource.course_name || '');

    const formatAttachmentSize = bytes => {
        const size = Number(bytes || 0);
        if (!size) return '';
        const units = ['B', 'KB', 'MB', 'GB'];
        const index = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1);
        return (size / Math.pow(1024, index)).toFixed(index ? 1 : 0) + ' ' + units[index];
    };
    const fileInfo = document.getElementById('edit_lecturer_file_info');
    if (fileInfo) {
        const fileName = resource.file_name || (resource.file_path ? resource.file_path.split('/').pop() : '');
        fileInfo.textContent = fileName
            ? 'Current: ' + fileName + (resource.file_size ? ' · ' + formatAttachmentSize(resource.file_size) : '') + ' · retained'
            : 'No document currently attached';
    }

    const editPodcastInfo = document.getElementById('edit_lecturer_podcast_info');
    if (editPodcastInfo) {
        const audioName = resource.podcast_name || resource.podcast_file_name || (resource.podcast_path ? resource.podcast_path.split('/').pop() : '');
        editPodcastInfo.textContent = resource.podcast_url
            ? 'Current: ' + (audioName || 'Audio recording attached') + (resource.podcast_size ? ' · ' + formatAttachmentSize(resource.podcast_size) : '') + ' · retained'
            : 'No audio currently attached';
    }

    const editFile = document.getElementById('edit_lecturer_resource_file');
    const editPodcast = document.getElementById('edit_lecturer_podcast_file');
    if (editFile) editFile.value = '';
    if (editPodcast) editPodcast.value = '';

    const modal = document.getElementById('lecturer-edit-modal');
    if (!modal) {
        window.showNotification?.('Edit modal is missing from the Lecturer Resources HTML.', 'error');
        return;
    }

    modal.style.display = 'flex';
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';

    setTimeout(() => document.getElementById('edit_lecturer_title')?.focus(), 100);
},

// ==========================================

// SAVE EDIT

// ==========================================

async saveEdit() {
    const resourceId = document.getElementById('edit_resource_id')?.value;

    if (!resourceId) {
        window.showNotification?.('No resource selected for editing.', 'error');
        return;
    }

    const resource = this.resources.find(r => String(r.id) === String(resourceId));

    if (!resource) {
        window.showNotification?.('Resource not found.', 'error');
        return;
    }

    if (!this.isResourceOwner(resource)) {
        window.showNotification?.('You can only edit resources you uploaded.', 'warning');
        return;
    }

    const supabase = window.lecturerDB?.supabase;
    if (!supabase) {
        window.showNotification?.('Database not available.', 'error');
        return;
    }

    const saveBtn = document.querySelector('#lecturer-edit-form button[type="submit"]');
    const originalBtn = saveBtn?.innerHTML || '<i class="fas fa-save"></i> Save Changes';

    if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving document & audio...';
    }

    const oldFilePath = resource.file_path || null;
    const oldPodcastPath = resource.podcast_path || null;
    let newFilePath = null;
    let newPodcastPath = null;

    try {
        const selectedProgram = document.getElementById('edit_lecturer_program')?.value;
        const program = this.normalizeProgram(selectedProgram) || 'KRCHN';
        const intake = document.getElementById('edit_lecturer_intake')?.value;
        const yearOfStudy = document.getElementById('edit_lecturer_year_of_study')?.value;
        const block = document.getElementById('edit_lecturer_block')?.value;
        const title = document.getElementById('edit_lecturer_title')?.value.trim();
        const description = document.getElementById('edit_lecturer_description')?.value?.trim() || '';

        const yearSelect = document.getElementById('edit_lecturer_year_of_study');
        if (!program || !intake || (yearSelect && !yearSelect.disabled && !yearOfStudy) || !block || !title) {
            throw new Error('Please complete Program, configured Intake, Year of Study (when configured), Academic Period and Resource Title.');
        }

        const newFile = document.getElementById('edit_lecturer_resource_file')?.files?.[0];
        const newPodcast = document.getElementById('edit_lecturer_podcast_file')?.files?.[0];

        const institutionId = String(this.lecturerProfile?.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
        if (!institutionId) throw new Error('Your institution could not be identified. Please sign in again before editing resources.');

        const updates = {
            institution_id: institutionId,
            target_program: this.normalizeProgram(program) || 'KRCHN',
            program_type: this.normalizeProgram(program) || 'KRCHN',
            intake,
            year_of_study: yearOfStudy,
            block,
            block_term: block,
            title,
            description,
            pastpaper_year: parseInt(document.getElementById('edit_lecturer_pastpaper_year')?.value) || null,
            exam_type: document.getElementById('edit_lecturer_exam_type')?.value || null,
            unit_name: document.getElementById('edit_lecturer_course_name')?.value?.trim() || null,
            course_name: document.getElementById('edit_lecturer_course_name')?.value?.trim() || null,
            updated_at: new Date().toISOString()
        };

        // Replace document
        if (newFile) {
            const ext = newFile.name.split('.').pop()?.toLowerCase() || 'bin';
            const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${ext}`;
            newFilePath = `resources/${program}/${intake}/${block}/${fileName}`;

            const { error: uploadError } = await supabase.storage
                .from('resources')
                .upload(newFilePath, newFile, { upsert: false });

            if (uploadError) {
                throw new Error('Failed to upload replacement document: ' + uploadError.message);
            }

            const { data: newUrlData } = supabase.storage
                .from('resources')
                .getPublicUrl(newFilePath);

            updates.file_path = newFilePath;
            updates.file_url = newUrlData?.publicUrl || '';
            updates.file_name = newFile.name;
            updates.file_size = newFile.size;
            updates.file_type = newFile.type || ext;
        }

        // Replace/add podcast
        if (newPodcast) {
            const ext = newPodcast.name.split('.').pop()?.toLowerCase() || 'mp3';
            const podcastName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${ext}`;
            newPodcastPath = `podcasts/${program}/${intake}/${String(block).toLowerCase().replace(/\s+/g, '-')}/${podcastName}`;

            // Keep edit uploads fast on iPhone: send the selected original file unchanged.
            const { error: podcastUploadError } = await this.uploadAudioDirect(supabase, newPodcast, newPodcastPath);

            if (podcastUploadError) {
                throw new Error('Failed to upload replacement podcast: ' + podcastUploadError.message);
            }

            const { data: podcastUrlData } = supabase.storage
                .from('resources')
                .getPublicUrl(newPodcastPath);

            updates.podcast_path = newPodcastPath;
            updates.podcast_url = podcastUrlData?.publicUrl || '';
        }

        const ownerId = this.lecturerAssignmentId || this.resolvedLecturerId || this.lecturerProfile?.user_id;

        const { data: updatedRows, error } = await supabase
            .from('resources')
            .update(updates)
            .eq('id', resourceId)
            .eq('uploaded_by', ownerId)
            .select();

        if (error) {
            throw new Error('Failed to update resource: ' + error.message);
        }

        if (!updatedRows?.length) {
            throw new Error('Resource was not updated. Lecturer ownership could not be verified.');
        }

        // Clean old storage only after DB update succeeds.
        if (newFilePath && oldFilePath && oldFilePath !== newFilePath) {
            await supabase.storage.from('resources').remove([oldFilePath]);
        }

        if (newPodcastPath && oldPodcastPath && oldPodcastPath !== newPodcastPath) {
            await supabase.storage.from('resources').remove([oldPodcastPath]);
        }

        window.showNotification?.('✅ Document and podcast updated successfully!', 'success');
        this.closeEditModal();
        await this.loadAllResources();

    } catch (error) {
        console.error('Edit resource error:', error);

        const cleanupPaths = [newFilePath, newPodcastPath].filter(Boolean);

        if (cleanupPaths.length) {
            try {
                await supabase.storage.from('resources').remove(cleanupPaths);
            } catch (cleanupError) {
                console.warn('Replacement cleanup failed:', cleanupError);
            }
        }

        window.showNotification?.('❌ ' + error.message, 'error');
    } finally {
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML = originalBtn;
        }
    }
},

closeEditModal() {

const modal = document.getElementById('lecturer-edit-modal');

if (modal) {

modal.style.display = 'none';
modal.classList.remove('show');
document.body.style.overflow = '';

}

document.getElementById('edit_resource_id').value = '';

},

// ==========================================

// CANCEL EDIT (Main form)

// ==========================================

cancelEdit() {

this.resetForm();

window.showNotification?.('Edit cancelled.', 'info');

},

// ==========================================

// ==========================================
// STUDENT EMAIL NOTIFICATION
// ==========================================

async notifyStudentsAboutNewResource(resourceData) {
if (!resourceData || resourceData.resource_type !== 'material') return;

const supabase = window.lecturerDB?.supabase;
const sender = window.sendEmailWithBrevo;
if (!supabase || typeof sender !== 'function') {
console.warn('📧 Student notification skipped: email sender or Supabase unavailable.');
return;
}

const program = this.normalizeProgram(
    resourceData.target_program || resourceData.program_type || 'KRCHN'
) || 'KRCHN';
const block = resourceData.block || resourceData.block_term;

try {
const { data: students, error } = await supabase
.from('consolidated_user_profiles_table')
.select('user_id, student_id, full_name, email, program, program_type, block, current_block, semester, current_semester, term, current_term, year_of_study')
.eq('institution_id', resourceData.institution_id)
.eq('role', 'student')
.eq('status', 'approved')
.or(`program.eq.${program},program_type.eq.${program}`)
.limit(500);

if (error) throw error;

const recipients = (students || []).filter(student => {
const studentYear = String(student.year_of_study || '').trim().toLowerCase();
const resourceYear = String(resourceData.year_of_study || '').trim().toLowerCase();
const yearMatches = !resourceYear || studentYear === resourceYear;
const periodMatches = String(student.current_block || student.block || student.current_semester || student.semester || student.current_term || student.term || '').trim().toLowerCase() === String(block || '').trim().toLowerCase();
return student?.email && yearMatches && periodMatches;
});

if (!recipients.length) {
console.log('📧 No approved students matched this resource.');
return;
}

const safe = value => this.escapeHtml(value ?? '');
const portalUrl = this.dashboardUrl;
const title = safe(resourceData.title || 'New Learning Material');
const programLabel = safe(program || 'N/A');
const blockLabel = safe(block || 'N/A');
const description = safe(resourceData.description || 'A new learning material has been posted for your class.');

const emailHtml = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>New Learning Material</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;background:#f1f5f9;margin:0;padding:20px;color:#334155}
.card{max-width:600px;margin:auto;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 10px 35px rgba(15,23,42,.12)}
.header{background:linear-gradient(135deg,#4C1D95,#7c3aed);color:#fff;padding:28px;text-align:center}
.body{padding:28px}.box{background:#f8fafc;border-radius:12px;padding:16px;margin:18px 0}
.label{color:#64748b;font-size:12px}.value{color:#4C1D95;font-weight:700}
.btn{display:inline-block;background:#4C1D95;color:#fff!important;text-decoration:none;padding:14px 24px;border-radius:10px;font-weight:700}
.footer{background:#f8fafc;border-top:1px solid #e2e8f0;padding:18px;text-align:center;color:#64748b;font-size:12px}
</style></head><body>
<div class="card"><div class="header"><div style="font-size:30px;">📚</div><h2 style="margin:8px 0 4px;">New Learning Material</h2><div style="opacity:.85;">Nakuru College of Health Sciences and Management</div></div>
<div class="body"><p style="font-size:16px;"><strong>Dear Student,</strong></p>
<p>A new learning material has been posted for your class. Open your Student Dashboard to access it.</p>
<div class="box">
<div class="label">RESOURCE</div><div class="value">${title}</div>
<div style="height:10px;"></div><div class="label">PROGRAM</div><div class="value">${programLabel}</div>
<div style="height:10px;"></div><div class="label">BLOCK / TERM</div><div class="value">${blockLabel}</div>
<div style="height:10px;"></div><div class="label">DESCRIPTION</div><div style="color:#475569;">${description}</div>
</div>
<div style="text-align:center;margin:24px 0;"><a href="${portalUrl}" class="btn" target="_blank" rel="noopener">Open Student Dashboard</a></div>
<p style="font-size:12px;color:#64748b;text-align:center;">The email contains no direct resource-storage or file URL. Please access the material from your authenticated Student Dashboard.</p>
</div><div class="footer">Nakuru College of Health Sciences and Management<br>© ${new Date().getFullYear()} NCHSM</div>
</div></body></html>`;

let sent = 0, failed = 0;
for (const student of recipients) {
try {
const result = await sender(student.email, `📚 New Learning Material: ${resourceData.title || 'New Note'}`, emailHtml);
if (result?.success) sent++; else failed++;
} catch (emailError) {
failed++;
console.error(`📧 Resource email failed for ${student.email}:`, emailError);
}
await new Promise(resolve => setTimeout(resolve, 200));
}

console.log(`📧 Lecturer resource notifications: ${sent} sent, ${failed} failed, ${recipients.length} total.`);
if (sent > 0) window.showNotification?.(`📧 ${sent} student notification email(s) sent.`, failed ? 'warning' : 'success');
} catch (error) {
console.error('❌ Student resource notification error:', error);
window.showNotification?.('⚠️ Resource posted, but student email notifications could not be completed.', 'warning');
}
},

// EXPORT TO CSV

// ==========================================

exportToCSV() {

const filtered = this.getFilteredResources();

if (filtered.length === 0) {

window.showNotification?.('No resources to export.', 'warning');

return;

}

const headers = ['Title', 'Description', 'Type', 'Program', 'Year of Study', 'Academic Period', 'Intake Year', 'Exam Year', 'Audio', 'Uploaded By', 'Date'];

const rows = filtered.map(r => [

r.title || '',

r.description || '',

this.getResourceTypeLabel(r.resource_type),

this.getProgramDisplayName(
    this.normalizeProgram(r.target_program || r.program_type || 'KRCHN') || 'KRCHN'
),

r.year_of_study || '',

r.block || r.block_term || '',

r.intake || '',

r.pastpaper_year || '',
r.podcast_url ? 'Yes' : 'No',
r.uploaded_by_name || '',

this.formatDate(r.created_at)

]);

const csvContent = [

headers.join(','),

            ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))

].join('\n');

const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });

const link = document.createElement('a');

link.href = URL.createObjectURL(blob);

link.download = `resources-${new Date().toISOString().slice(0, 10)}.csv`;

link.click();

URL.revokeObjectURL(link.href);

window.showNotification?.('📊 CSV exported successfully!', 'success');

},

// ==========================================

// UPDATE UI

// ==========================================

updateUI() {

// Auto-select first tab

this.filterType('all');

},

// ==========================================

// SETUP EVENT LISTENERS

// ==========================================

setupEventListeners() {

// Refresh academic selectors whenever the lecturer changes programme.
['lecturer_program', 'edit_lecturer_program'].forEach((id, index) => {
    const select = document.getElementById(id);
    if (select && !select.dataset.academicScopeBound) {
        select.addEventListener('change', async () => {
            await this.loadConfiguredAcademicScope(index ? 'edit_' : '', {});
            if (!index) this.populateFilterOptions();
        });
        select.dataset.academicScopeBound = 'true';
    }
});

// Form submission is handled by onsubmit attribute

// Past paper checkbox

const checkbox = document.getElementById('lecturer_is_pastpaper');

if (checkbox) {

checkbox.addEventListener('change', () => this.togglePastPaperFields());

}

},

// ==========================================

// UTILITY FUNCTIONS

// ==========================================

getResourceTypeIcon(type) {

const icons = {

'material': '<i class="fas fa-book" style="color: #4C1D95;"></i>',

'general': '<i class="fas fa-file-alt" style="color: #4C1D95;"></i>',

'pastpaper': '<i class="fas fa-history" style="color: #f59e0b;"></i>',

'exam': '<i class="fas fa-graduation-cap" style="color: #3b82f6;"></i>'

};

return icons[type] || icons['general'];

},

getResourceTypeLabel(type) {

const labels = {

'material': 'Material',

'general': 'Material',

'pastpaper': 'Past Paper',

'exam': 'Exam'

};

return labels[type] || 'Material';

},

getTypeColor(type) {

const colors = {

'material': '#4C1D95',

'general': '#4C1D95',

'pastpaper': '#f59e0b',

'exam': '#3b82f6'

};

return colors[type] || '#4C1D95';

},

formatDate(dateString) {

if (!dateString) return 'N/A';

try {

const date = new Date(dateString);

return date.toLocaleDateString('en-GB', {

day: 'numeric',

month: 'short',

year: 'numeric'

});

} catch {

return dateString;

}

},

escapeHtml(text) {

if (!text) return '';

const div = document.createElement('div');

div.textContent = text;

return div.innerHTML;

}

};

// ============================================

// GLOBAL FUNCTIONS (for HTML onclick)

// ============================================

function LecturerResources_filterType(type) {

LecturerResources.filterType(type);

}

function LecturerResources_handleUpload(event) {

LecturerResources.handleUpload(event);

}

function LecturerResources_deleteResource(id) {

LecturerResources.deleteResource(id);

}

function LecturerResources_editResource(id) {

LecturerResources.editResource(id);

}

function LecturerResources_closeEditModal() {

LecturerResources.closeEditModal();

}

function LecturerResources_cancelEdit() {

LecturerResources.cancelEdit();

}

function LecturerResources_exportToCSV() {

LecturerResources.exportToCSV();

}

function LecturerResources_loadAllResources() {

LecturerResources.loadAllResources();

}

function LecturerResources_togglePastPaperFields() {

LecturerResources.togglePastPaperFields();

}

// ============================================

// INITIALIZE

// ============================================

document.addEventListener('DOMContentLoaded', function() {

// Wait for lecturerDB to be ready

if (window.lecturerDB) {

setTimeout(() => LecturerResources.init(), 500);

} else {

// Poll for lecturerDB

const checkDB = setInterval(() => {

if (window.lecturerDB) {

clearInterval(checkDB);

setTimeout(() => LecturerResources.init(), 500);

}

}, 200);

// Timeout after 10 seconds

setTimeout(() => {

clearInterval(checkDB);

if (!window.lecturerDB) {

console.warn('lecturerDB not available, initializing anyway');

setTimeout(() => LecturerResources.init(), 500);

        }
    }, 10000);
    }
});
