// ============================================================
// ENROLLMENT MODULE - Change of Program & Readmission & Session Reporting
// STUDENT DASHBOARD VERSION - FULLY FIXED
// ============================================================

// ============================================================
// STATE
// ============================================================
const ENR_STATE = {
    initialized: false,
    initializing: null,
    identity: null,
    programs: [],
    listenersBound: false,
    requests: [],
    history: [],
    reports: [],
    currentStudentId: null,
    currentStudentProgram: null,
    currentStudentName: null,
    currentBlock: null,
    currentYear: null,
    currentTerm: null,
    academicStructure: null,
    programType: null,
    stats: {
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
        pendingReports: 0
    }
};

// ============================================================
// CONSTANTS
// ============================================================


// ============================================================
// SAFE DOM HELPERS
// ============================================================
function safeGetElement(id) {
    const el = document.getElementById(id);
    if (!el) {
        console.warn(`⚠️ Element not found: #${id}`);
    }
    return el;
}

function safeSetText(id, text) {
    const el = safeGetElement(id);
    if (el) {
        el.textContent = text;
        return true;
    }
    return false;
}

function safeSetHTML(id, html) {
    const el = safeGetElement(id);
    if (el) {
        el.innerHTML = html;
        return true;
    }
    return false;
}

// ============================================================
// GET SUPABASE CLIENT
// ============================================================
function getSupabaseClient() {
    if (typeof window.sb !== 'undefined' && window.sb) return window.sb;
    if (typeof window.supabase !== 'undefined' && window.supabase) return window.supabase;
    if (window.db && window.db.supabase) return window.db.supabase;
    return null;
}

// ============================================================
// INITIALIZATION
// ============================================================
async function initEnrollment() {
    if (ENR_STATE.initialized) return;
    if (ENR_STATE.initializing) return ENR_STATE.initializing;
    ENR_STATE.initializing = (async () => {
        const sb = getSupabaseClient();
        if (!sb) throw new Error('Supabase client not available');
        try {
            await loadStudentInfo();
            if (!ENR_STATE.currentStudentId || !ENR_STATE.identity?.institution_id) throw new Error('Student profile or institution could not be verified.');
            await Promise.all([loadEnrollmentRequests(), loadEnrollmentHistory(), loadSessionReports(), loadInstitutionPrograms()]);
            await initializeSessionReporting();
            updateEnrollmentStats();
            updateReportBadge();
            setupEnrollmentEventListeners();
            ENR_STATE.initialized = true;
        } catch (error) {
            console.error('Enrollment initialization failed:', error);
            if (typeof showNotification === 'function') showNotification(error.message || 'Could not initialize Enrollment.', 'error');
            throw error;
        } finally { ENR_STATE.initializing = null; }
    })();
    return ENR_STATE.initializing;
}
// ============================================================
// LOAD STUDENT INFO
// ============================================================
async function loadStudentInfo() {
    const sb = getSupabaseClient();
    if (!sb?.auth?.getUser) throw new Error('Authentication service is unavailable.');
    const { data: authData, error: authError } = await sb.auth.getUser();
    if (authError || !authData?.user?.id) throw new Error('Please sign in again to access Enrollment.');
    const authUser = authData.user;
    let profile = [window.currentUserProfile, window.db?.currentUserProfile, window.currentUser]
        .find(p => p && (p.user_id === authUser.id || p.id === authUser.id));
    if (!profile) {
        const { data, error } = await sb.from('consolidated_user_profiles_table').select('*')
            .eq('user_id', authUser.id).eq('role', 'student').maybeSingle();
        if (error) throw error;
        profile = data;
    }
    if (!profile || (profile.user_id && profile.user_id !== authUser.id) || (profile.role && profile.role !== 'student')) throw new Error('Signed-in account is not linked to a student profile.');
    if (!profile.institution_id) throw new Error('Student institution is missing. Contact your administrator.');
    ENR_STATE.identity = { user_id: authUser.id, student_id: String(profile.student_id || profile.id || authUser.id), institution_id: profile.institution_id };
    ENR_STATE.currentStudentId = ENR_STATE.identity.student_id;
    ENR_STATE.currentStudentProgram = profile.program || profile.program_code || 'N/A';
    ENR_STATE.currentStudentName = profile.full_name || profile.name || 'Student';
    ENR_STATE.currentBlock = profile.current_block || profile.block || null;
    ENR_STATE.currentYear = profile.current_year || profile.year || null;
    ENR_STATE.currentTerm = profile.current_term || profile.term || null;
    ENR_STATE.programType = profile.program_type || null;
    window.currentUserProfile = profile;
    safeSetText('enrollmentStudentName', ENR_STATE.currentStudentName);
    safeSetText('enrollmentStudentId', ENR_STATE.currentStudentId);
    safeSetText('enrollmentProgram', ENR_STATE.currentStudentProgram);
    const current = safeGetElement('enrCurrentProgramDisplay'); if (current) current.value = ENR_STATE.currentStudentProgram;
    const previous = safeGetElement('enrPreviousProgramDisplay'); if (previous) previous.value = ENR_STATE.currentStudentProgram;
}
// ============================================================
// DETECT PROGRAM TYPE
// ============================================================
function detectProgramType(programCode) { return ENR_STATE.academicStructure?.program_type || ENR_STATE.programType || 'Configured'; }

// ============================================================
// GET PROGRAM DISPLAY NAME
// ============================================================
function getProgramDisplayName(programCode) {
    const map = {
        'KRCHN': 'KRCHN - Kenya Registered Community Health Nursing',
        'DCHN': 'DCHN - Diploma in Community Health Nursing',
        'DPOTT': 'Diploma in Perioperative Theatre Technology',
        'DCH': 'Diploma in Community Health',
        'DHRIT': 'Diploma in Health Records and IT',
        'DSL': 'Diploma in Science Lab',
        'DSW': 'Diploma in Social Work & Community Development',
        'DCJS': 'Diploma in Criminal Justice',
        'DHSS': 'Diploma in Health Support Services',
        'DICT': 'Diploma in ICT',
        'DME': 'Diploma in Medical Engineering',
        'CPOTT': 'Certificate in Perioperative Theatre Technology',
        'CCH': 'Certificate in Community Health',
        'CHRIT': 'Certificate in Health Records and IT',
        'CPC': 'Certificate in Patient Care',
        'CSL': 'Certificate in Science Lab',
        'CSW': 'Certificate in Social Work & Community Development',
        'CCJS': 'Certificate in Criminal Justice',
        'CAG': 'Certificate in Agriculture',
        'CHSS': 'Certificate in Health Support Services',
        'CICT': 'Certificate in ICT',
        'CCG': 'Certificate in Caregiver',
        'COMT': 'Certificate in Orthopedic Trauma Medicine',
        'ACH': 'Artisan in Community Health',
        'AAG': 'Artisan in Agriculture',
        'ASW': 'Artisan in Social Work & Community Development',
        'CCA': 'Certificate in Computer Applications',
        'PTE': 'TVET/CDACC (PTE)'
    };
    return map[programCode] || programCode;
}

// ============================================================
// SESSION REPORTING - INITIALIZATION
// ============================================================
async function initializeSessionReporting() {
    const sb = getSupabaseClient(), profile = window.currentUserProfile || {};
    const institutionId = ENR_STATE.identity?.institution_id, programCode = ENR_STATE.currentStudentProgram;
    const sessionSelect = safeGetElement('enrReportSession'), yearSelect = safeGetElement('enrReportYear');
    if (!sb || !institutionId || !programCode || !sessionSelect) throw new Error('Institution/programme context unavailable.');
    const structure = await window.CampusAcademicStructure?.resolve?.(sb, institutionId, programCode, { refresh: true });
    if (!structure || !Array.isArray(structure.periods) || !structure.periods.length) {
        ENR_STATE.academicStructure = null;
        sessionSelect.innerHTML = '<option value="">Academic periods not configured</option>';
        if (yearSelect) yearSelect.innerHTML = '<option value="">Academic year unavailable</option>';
        throw new Error('Academic structure is not configured for this programme. Session reporting is unavailable.');
    }
    ENR_STATE.academicStructure = structure;
    const label = structure.singular || structure.type || 'Academic Period';
    const now = new Date();
    // Academic-year configuration belongs to program_config (structure.config),
    // not the top-level resolver result. The old code read the wrong property
    // and then created exactly one option from the current date/profile.
    const startMonthRaw = Number(structure.config?.academic_year_start_month || structure.program?.academic_year_start_month || 1);
    const startMonth = Number.isInteger(startMonthRaw) && startMonthRaw >= 1 && startMonthRaw <= 12 ? startMonthRaw : 1;
    const currentCycleStart = now.getFullYear() - (now.getMonth() + 1 < startMonth ? 1 : 0);
    const formatAcademicYear = start => String(start) + '/' + String(start + 1);

    // Resolve the student's cohort anchor from the configured intake record
    // where possible; profile fields support older cohorts without intake rows.
    let cohort = null;
    try {
        if (window.CampusAcademicStructure?.resolveCohortProgression) {
            cohort = await window.CampusAcademicStructure.resolveCohortProgression(sb, profile, structure, now);
        }
    } catch (cohortError) {
        console.warn('[Enrollment] Cohort progression lookup unavailable; using profile intake fields.', cohortError);
    }

    // Show the student's original admission cohort and calculated programme
    // year separately from the academic year they are reporting back to.
    const intakeYearForDisplay = Number(cohort?.intakeYear || profile.intake_year || profile.year_of_intake || profile.admission_year || profile.year_of_admission);
    const intakeMonthForDisplay = cohort?.intakeMonth || profile.intake_month || profile.intakeMonth || null;
    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const intakeMonthNumber = Number(intakeMonthForDisplay);
    const intakeMonthName = Number.isInteger(intakeMonthNumber) && intakeMonthNumber >= 1 && intakeMonthNumber <= 12
        ? monthNames[intakeMonthNumber - 1]
        : (typeof intakeMonthForDisplay === 'string' ? intakeMonthForDisplay : '');
    const intakeDisplay = Number.isInteger(intakeYearForDisplay) && intakeYearForDisplay >= 1900
        ? [intakeMonthName, intakeYearForDisplay].filter(Boolean).join(' ')
        : 'Intake not recorded — contact your institution';
    const studyYearNumber = Number(cohort?.academicYear || profile.year_of_study || profile.current_year);
    const studyYearDisplay = cohort?.status === 'in_progress' && Number.isInteger(studyYearNumber) && studyYearNumber > 0
        ? 'Year ' + studyYearNumber
        : (profile.year_of_study ? String(profile.year_of_study) : 'Not yet determined');
    let cohortSummary = safeGetElement('enrCohortSummary');
    if (!cohortSummary && yearSelect?.parentElement) {
        cohortSummary = document.createElement('section');
        cohortSummary.id = 'enrCohortSummary';
        cohortSummary.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0 0 18px;padding:14px;border:1px solid #bfdbfe;border-radius:14px;background:#eff6ff;';
        cohortSummary.innerHTML = '<div><small style="display:block;color:#64748b;font-weight:700;margin-bottom:5px">YOUR INTAKE</small><strong id="enrCohortIntake" style="color:#17324d;font-size:15px"></strong></div><div><small style="display:block;color:#64748b;font-weight:700;margin-bottom:5px">YEAR OF STUDY</small><strong id="enrCohortStudyYear" style="color:#17324d;font-size:15px"></strong></div>';
        yearSelect.parentElement.insertBefore(cohortSummary, yearSelect);
    }
    if (cohortSummary) cohortSummary.style.display = 'none';

    const intakeYearRaw = Number(cohort?.intakeYear || profile.intake_year || profile.year_of_intake ||
        profile.admission_year || profile.year_of_admission || profile.intakeYear);
    const intakeMonthRaw = Number(cohort?.intakeMonth || profile.intake_month || profile.intakeMonth || startMonth);
    const validIntakeYear = Number.isInteger(intakeYearRaw) && intakeYearRaw >= 1900 && intakeYearRaw <= now.getFullYear();
    const validIntakeMonth = Number.isInteger(intakeMonthRaw) && intakeMonthRaw >= 1 && intakeMonthRaw <= 12;
    const cohortCycleStart = validIntakeYear && validIntakeMonth
        ? intakeYearRaw - (intakeMonthRaw < startMonth ? 1 : 0)
        : currentCycleStart;
    // The reporting calendar must follow the institution's configured academic
    // year and the student's own intake cohort. Never invent a cohort from today's
    // date when the student's intake is missing.
    const configuredYears = Number(structure.config?.total_years);
    const durationYears = Number(structure.program?.duration_months) > 0
        ? Math.ceil(Number(structure.program.duration_months) / 12)
        : 0;
    const programmeYearCount = Number.isInteger(configuredYears) && configuredYears > 0
        ? configuredYears
        : durationYears;
    const academicYearOptions = [];
    if (validIntakeYear && validIntakeMonth && programmeYearCount > 0) {
        for (let offset = 0; offset < Math.min(programmeYearCount, 10); offset++) {
            academicYearOptions.push(formatAcademicYear(cohortCycleStart + offset));
        }
    }
    (ENR_STATE.reports || []).forEach(report => {
        const value = String(report.academic_year || '').trim();
        const parts = value.split('/');
        if (parts.length === 2 && parts.every(part => part.length === 4 && Number.isInteger(Number(part))) && !academicYearOptions.includes(value)) {
            academicYearOptions.push(value);
        }
    });
    const storedAcademicYear = String(profile.academic_year || profile.current_academic_year || '').trim();
    const storedParts = storedAcademicYear.split('/');
    if (storedParts.length === 2 && storedParts.every(part => part.length === 4 && Number.isInteger(Number(part))) && !academicYearOptions.includes(storedAcademicYear)) {
        academicYearOptions.push(storedAcademicYear);
    }
    academicYearOptions.sort((a, b) => Number(a.slice(0, 4)) - Number(b.slice(0, 4)));
    if (yearSelect) {
        yearSelect.replaceChildren();
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = academicYearOptions.length ? '-- Select Academic Year --' : 'Intake details required';
        yearSelect.appendChild(placeholder);
        academicYearOptions.forEach(value => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value;
            yearSelect.appendChild(option);
        });
        const currentAcademicYear = formatAcademicYear(currentCycleStart);
        const cohortYears = academicYearOptions.filter(value => {
            const start = Number(value.slice(0, 4));
            return start <= currentCycleStart && currentCycleStart <= start + 1;
        });
        const preferredYear = cohortYears[cohortYears.length - 1] || '';
        yearSelect.value = preferredYear;
        yearSelect.disabled = academicYearOptions.length === 0;
    }

    const periods = structure.periods.map(p => typeof p === 'string' ? p : p.name).filter(Boolean);
    const previousYearRaw = String(profile.year_of_study || profile.current_year || '').match(/[0-9]+/)?.[0];
    const previousYear = Number(previousYearRaw || cohort?.academicYear || 0);
    const previousPeriod = profile.current_semester || profile.semester || profile.current_term || profile.term || profile.current_block || profile.block || cohort?.periodName || '';
    const previousPosition = safeGetElement('enrPreviousAcademicPosition');
    if (previousPosition) previousPosition.textContent = (previousYear > 0 ? 'Year ' + previousYear : 'Year not recorded') + (previousPeriod ? ' · ' + previousPeriod : ' · Session not recorded');
    const targetYearSelect = safeGetElement('enrReportTargetYear');
    const statusSelect = safeGetElement('enrReportStatus');
    const targetYearHelp = safeGetElement('enrReportTargetYearHelp');
    const perYear = Math.max(1, Number(structure.config?.periods_per_year) || periods.length);
    const configuredTotalYears = Number(structure.config?.total_years);
    const targetDurationYears = Number(structure.program?.duration_months) > 0 ? Math.ceil(Number(structure.program.duration_months)/12) : 0;
    const totalYears = Math.max(1, Number.isInteger(configuredTotalYears) && configuredTotalYears > 0 ? configuredTotalYears : (durationYears || 1));
    if (targetYearSelect) {
        targetYearSelect.replaceChildren();
        const placeholder = document.createElement('option'); placeholder.value=''; placeholder.textContent='-- Select reporting year --'; targetYearSelect.appendChild(placeholder);
        for(let y=1;y<=Math.min(totalYears,10);y++){const o=document.createElement('option');o.value=String(y);o.textContent='Year '+y;targetYearSelect.appendChild(o);}
        targetYearSelect.disabled = !(totalYears > 0);
        const profilePeriodIndex = Math.max(0, periods.findIndex(p => p === previousPeriod)) + (previousPeriod ? 1 : 0);
        // The saved student profile is the authoritative previous position.
        // Cohort date calculation is only a fallback for legacy profiles missing it.
        const calculatedYear = previousYear || (cohort?.status === 'in_progress' ? Number(cohort.academicYear) : 0);
        const calculatedPeriodIndex = profilePeriodIndex || (cohort?.status === 'in_progress' ? Number(cohort.periodIndex) : 0);
        let suggestedYear = calculatedYear || 1;
        let suggestedPeriodIndex = calculatedPeriodIndex || 1;
        if (suggestedPeriodIndex >= perYear) { suggestedYear = Math.min(totalYears, suggestedYear + 1); suggestedPeriodIndex = 1; }
        else { suggestedPeriodIndex = Math.max(1, suggestedPeriodIndex + 1); }
        if (statusSelect?.value === 'Repeating') { suggestedYear = previousYear || suggestedYear; suggestedPeriodIndex = Math.max(1, calculatedPeriodIndex || 1); }
        targetYearSelect.value = String(Math.min(totalYears,Math.max(1,suggestedYear)));
        if(targetYearHelp) targetYearHelp.textContent = 'Suggested next year based on your cohort. Select the year you are reporting into.';
    }
    // The only report an institution can approve is the next period (or the same one
    // when repeating), so that is what the form selects.
    const currentIndex = periods.findIndex(p => p.toLowerCase() === String(previousPeriod).trim().toLowerCase());
    const positionKnown = previousYear > 0 && currentIndex >= 0;
    // Year 1 falls in the intake's academic year, Year 2 in the next, and so on.
    ENR_STATE.academicYearForStudyYear = validIntakeYear && validIntakeMonth
        ? studyYear => formatAcademicYear(cohortCycleStart + studyYear - 1)
        : null;
    const syncAcademicYear = () => {
        const targetYear = Number(targetYearSelect?.value || 0);
        if (!yearSelect || !targetYear || !validIntakeYear || !validIntakeMonth) return;
        // A repeat happens in the academic year running now.
        const start = statusSelect?.value === 'Repeating' ? currentCycleStart : cohortCycleStart + targetYear - 1;
        const value = formatAcademicYear(start);
        if (!Array.from(yearSelect.options).some(o => o.value === value)) yearSelect.add(new Option(value, value));
        yearSelect.value = value;
        yearSelect.disabled = false;
    };
    const syncTargetPeriod = () => {
        if (!sessionSelect || !targetYearSelect) return;
        sessionSelect.replaceChildren();
        const ph = document.createElement('option'); ph.value = ''; ph.textContent = '-- Select reporting session --'; sessionSelect.appendChild(ph);
        periods.forEach(p => { const o = document.createElement('option'); o.value = p; o.textContent = p; sessionSelect.appendChild(o); });
        // Filled in from the student's record; the student may change either one.
        targetYearSelect.disabled = !(totalYears > 0);
        sessionSelect.disabled = false;
        if (!positionKnown) {
            if (targetYearHelp) targetYearHelp.textContent = 'Your current year of study or period is not recorded. Choose the one you are reporting into.';
            return;
        }
        let year = previousYear, index = currentIndex;
        if (statusSelect?.value !== 'Repeating') {
            index += 1;
            if (index >= perYear) { index = 0; year += 1; }
        }
        const finished = year > totalYears;
        targetYearSelect.value = finished ? '' : String(year);
        sessionSelect.value = finished ? '' : (periods[index] || '');
        syncAcademicYear();
        if (targetYearHelp) targetYearHelp.textContent = finished
            ? 'You are in the final period of your programme. There is no next period to report to.'
            : 'Filled in from your current position. Choose Repeating if you are repeating this period.';
    };
    if (statusSelect) statusSelect.onchange = syncTargetPeriod;
    if (targetYearSelect) targetYearSelect.onchange = syncAcademicYear;
    // The Clear button would otherwise leave the fixed fields empty.
    const reportForm = safeGetElement('enrReportForm');
    if (reportForm) reportForm.onreset = () => setTimeout(syncTargetPeriod, 0);
    syncTargetPeriod();

    // Prefer the cohort engine's calculated period; fall back to explicit
    // current-period fields only when progression cannot be established.
    const configuredCurrent = profile.current_semester || profile.semester || profile.current_term ||
        profile.term || profile.current_block || profile.block;
    // Explicit student progression maintained by the institution is authoritative.
    // Use calculated cohort progression only for legacy profiles with no current period.
    const current = configuredCurrent || (cohort?.status === 'in_progress' ? cohort.periodName : null);
    safeSetText('enrReportCurrentProgram', getProgramDisplayName(programCode));
    safeSetText('enrReportProgramType', (structure.type || label) + ' structure');
    safeSetText('enrReportSessionLabel', label + ' you are reporting for *');
    safeSetText('enrReportSessionHelpText', 'Filled in from your current position. You can change it.');
    safeSetText('enrReportInstructions', 'Report for your next ' + label.toLowerCase() + '. Unit registration follows once it is approved.');
    safeSetText('enrReportTitle', 'Report Back to ' + label);
    safeSetText('enrReportAutoDetect', current ? 'You are currently in ' + current : 'Select the ' + label.toLowerCase() + ' you are reporting for.');
}
async function loadInstitutionPrograms() {
    const sb=getSupabaseClient(), institutionId=ENR_STATE.identity?.institution_id, select=safeGetElement('enrRequestedProgram');
    if (!sb || !institutionId || !select) return;
    const {data,error}=await sb.from('programs').select('program_code, program_name, status')
        .eq('institution_id',institutionId).eq('status','active').order('program_name');
    if (error) throw error;
    ENR_STATE.programs=(data||[]).filter(p=>p.program_code);
    select.replaceChildren();
    const first=document.createElement('option'); first.value=''; first.textContent=ENR_STATE.programs.length?'-- Select Programme --':'No active programmes configured'; select.appendChild(first);
    ENR_STATE.programs.filter(p=>p.program_code!==ENR_STATE.currentStudentProgram).forEach(p=>{const o=document.createElement('option');o.value=p.program_code;o.textContent=p.program_code+' - '+p.program_name;select.appendChild(o);});
}
// ============================================================
// SUBMIT SESSION REPORT - WITH DUPLICATE CHECK
// ============================================================
async function submitSessionReport() {
    const sb = getSupabaseClient();
    if (!sb) {
        if (typeof showNotification === 'function') {
            showNotification('Supabase client not available', 'error');
        }
        return;
    }

    const year = safeGetElement('enrReportYear')?.value;
    const targetYear = Number(safeGetElement('enrReportTargetYear')?.value || 0);
    const session = safeGetElement('enrReportSession')?.value;
    const status = safeGetElement('enrReportStatus')?.value;
    const remarks = safeGetElement('enrReportRemarks')?.value;
    const feedback = safeGetElement('enrReportFeedback');

    if (!year || !targetYear || !session) {
        if (feedback) {
            feedback.style.display = 'block';
            feedback.style.background = '#fee2e2';
            feedback.style.color = '#dc2626';
            feedback.style.border = '1px solid #fecaca';
            feedback.innerHTML = '<i class="fas fa-exclamation-circle"></i> ' + (!targetYear || !session
                ? 'Please choose the reporting year of study and period.'
                : 'Please select the academic year.');
        }
        return;
    }

    let user = null;
    if (window.currentUserProfile) {
        user = window.currentUserProfile;
    } else if (window.db && window.db.currentUserProfile) {
        user = window.db.currentUserProfile;
    } else if (window.currentUser) {
        user = window.currentUser;
    }

    if (!user) {
        if (feedback) {
            feedback.style.display = 'block';
            feedback.style.background = '#fee2e2';
            feedback.style.color = '#dc2626';
            feedback.innerHTML = '<i class="fas fa-exclamation-circle"></i> Please login first.';
        }
        return;
    }

    const studentId = ENR_STATE.currentStudentId || user.student_id || user.id || user.user_id;
    const studentName = ENR_STATE.currentStudentName || user.full_name || user.name || 'Unknown';
    const program = ENR_STATE.currentStudentProgram || user.program || 'N/A';
    const programType = ENR_STATE.programType || detectProgramType(program);

    console.log('📤 Submitting session report for:', studentName);

    // Multiple session reports are allowed; each submission is retained for admin review.

    // ENR_STATE.reports is newest first: only the latest report for each period counts.
    const waiting = latestReportsByPeriod(ENR_STATE.reports)
        .find(r => String(r.approval_status || 'pending').toLowerCase() === 'pending');
    if (waiting) {
        if (feedback) {
            feedback.style.display = 'block';
            feedback.style.background = '#fef3c7';
            feedback.style.color = '#92400e';
            feedback.textContent = 'Your report for ' + (waiting.session || 'a session') + ' is still awaiting approval. You can submit another after it is reviewed.';
        }
        return;
    }

    // Lock immediately: mobile users can tap twice before the first network request completes.
    if (ENR_STATE.sessionReportSubmitting) return;
    ENR_STATE.sessionReportSubmitting = true;

    const showProblem = message => {
        if (!feedback) return;
        feedback.style.display = 'block';
        feedback.style.background = '#fef3c7';
        feedback.style.color = '#92400e';
        feedback.style.border = '1px solid #fcd34d';
        feedback.textContent = message;
    };

    let position;
    try {
        position = await readCurrentAcademicPosition(sb, user);
        const problem = checkReportTarget(position, { year, targetYear, session, status }, ENR_STATE.reports);
        if (problem) {
            showProblem(problem);
            ENR_STATE.sessionReportSubmitting = false;
            return;
        }
        if (!await reviewSessionReport(position, { year, targetYear, session, status: status || 'Continuing', remarks })) {
            ENR_STATE.sessionReportSubmitting = false;
            return;
        }
    } catch (error) {
        console.error('Could not prepare the session report:', error);
        showProblem('Your current academic position could not be checked, so nothing was submitted. Please try again.');
        ENR_STATE.sessionReportSubmitting = false;
        return;
    }

    // ✅ PROCEED WITH SUBMISSION
    if (typeof showLoading === 'function') showLoading('Submitting session report...');

    // Disable submit button to prevent double clicks
    const submitBtn = document.querySelector('#enrReportForm button[type="submit"]');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Submitting...';
    }

    try {
        const reportData = {
            student_id: studentId,
            student_name: studentName,
            program: program,
            program_type: programType,
            academic_year: year,
            session: session,
            previous_year_of_study: position.year,
            previous_session: position.period || null,
            target_year_of_study: targetYear,
            status: status || 'Continuing',
            remarks: remarks || '',
            approval_status: 'pending',
            submitted_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };

        const { data, error } = await sb
            .from('session_reports')
            .insert({ ...reportData, institution_id: ENR_STATE.identity?.institution_id })
            .select();

        if (error) {
            // Handle unique constraint violation
            if (error.code === '23505') {
                if (feedback) {
                    feedback.style.display = 'block';
                    feedback.style.background = '#fef3c7';
                    feedback.style.color = '#92400e';
                    feedback.style.border = '1px solid #fcd34d';
                    feedback.innerHTML = `
                        <i class="fas fa-exclamation-triangle"></i> 
                        <strong>⚠️ Duplicate Report!</strong><br>
                        <span style="font-size: 13px;">You already have a report for ${year} - ${session}. Please check your reports list.</span>
                    `;
                }
                if (typeof showNotification === 'function') {
                    showNotification('⚠️ Duplicate report - you already submitted this', 'warning');
                }
                return;
            }
            throw error;
        }

        if (typeof hideLoading === 'function') hideLoading();

        // Notify the student immediately; submission remains pending and does not post fees.
        const submittedReport = data?.[0];
        if (submittedReport?.id) {
            const { error: notificationError } = await sb.functions.invoke('session-report-notification', {
                body: { report_id: submittedReport.id, event: 'pending' }
            });
            if (notificationError) console.warn('Report submitted, but receipt email needs retry:', notificationError);
        }

        if (feedback) {
            feedback.style.display = 'block';
            feedback.style.background = '#d1fae5';
            feedback.style.color = '#065f46';
            feedback.style.border = '1px solid #86efac';
            feedback.innerHTML = `
                <i class="fas fa-check-circle"></i> 
                <strong>✅ Report submitted successfully!</strong><br>
                <span style="font-size: 13px;">Your session report has been submitted. Admin will review and update your profile.</span>
            `;
        }

        if (typeof showNotification === 'function') {
            showNotification('✅ Session report submitted successfully!', 'success');
        }

        // Clear form but keep the feedback
        const form = safeGetElement('enrReportForm');
        if (form) {
            // Don't reset if we want to keep values
            // form.reset();
        }

        setTimeout(() => {
            if (feedback) feedback.style.display = 'none';
        }, 8000);

        await loadSessionReports();
        updateReportBadge();
        initializeSessionReporting();

    } catch (error) {
        if (typeof hideLoading === 'function') hideLoading();
        console.error('❌ Error submitting session report:', error);

        if (feedback) {
            feedback.style.display = 'block';
            feedback.style.background = '#fee2e2';
            feedback.style.color = '#991b1b';
            feedback.style.border = '1px solid #fecaca';
            let errorMessage = error.message || 'Unknown error';
            if (errorMessage.includes('row-level security')) {
                errorMessage = 'Permission denied. Please contact admin to set up RLS policies.';
            }
            feedback.innerHTML = `
                <i class="fas fa-exclamation-circle"></i> 
                <strong>Error submitting report:</strong><br>
                <span style="font-size: 13px;">${escapeHtml(errorMessage)}</span>
            `;
        }

        if (typeof showNotification === 'function') {
            showNotification('❌ Error submitting session report', 'error');
        }
    } finally {
        ENR_STATE.sessionReportSubmitting = false;
        // Re-enable submit button
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Review & Submit';
        }
    }
}

// ============================================================
// SESSION REPORT CHECKS AND REVIEW
// ============================================================
function latestReportsByPeriod(reports) {
    const seen = new Set();
    return (reports || []).filter(r => {
        const key = String(r.target_year_of_study || '') + '|' + String(r.session || '').trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

// Read the saved profile again: the page may have been open since before an approval.
async function readCurrentAcademicPosition(sb, user) {
    const { data, error } = await sb.from('consolidated_user_profiles_table')
        .select('year_of_study,current_semester,semester,current_term,term,current_block,block,academic_year')
        .eq('user_id', ENR_STATE.identity?.user_id || user.user_id)
        .maybeSingle();
    if (error || !data) throw error || new Error('Student profile not found.');
    return {
        year: Number(String(data.year_of_study || '').match(/[0-9]+/)?.[0] || 0) || null,
        period: String(data.current_semester || data.semester || data.current_term ||
            data.term || data.current_block || data.block || '').trim(),
        academicYear: data.academic_year || null
    };
}

// The period the record says should come next, when it differs from the choice.
function unexpectedPeriodNote(position, target) {
    const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    const structure = ENR_STATE.academicStructure;
    const periods = (structure?.periods || []).map(p => typeof p === 'string' ? p : p.name).filter(Boolean);
    const perYear = Math.max(1, Number(structure?.config?.periods_per_year) || periods.length);
    const index = periods.findIndex(p => same(p, position.period));
    if (!position.year || index < 0) return null;
    let year = position.year, next = index;
    if (target.status !== 'Repeating') {
        next += 1;
        if (next >= perYear) { next = 0; year += 1; }
    }
    if (target.targetYear === year && same(target.session, periods[next])) return null;
    return 'Your record shows your next period as Year ' + year + ', ' + periods[next] +
        '. Your institution may not be able to approve a different one.';
}

// Returns why this report cannot be submitted, or null when it can.
function checkReportTarget(position, target, reports) {
    const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    const repeating = target.status === 'Repeating';
    const structure = ENR_STATE.academicStructure;
    if (!repeating && same(target.session, position.period) && (!position.year || position.year === target.targetYear)) {
        return 'You are already in ' + position.period + '. You cannot report for the period you are in; choose Repeating if you are repeating it.';
    }
    const existing = latestReportsByPeriod(reports).find(r =>
        Number(r.target_year_of_study) === target.targetYear && same(r.session, target.session));
    if (existing && ['pending', 'approved'].includes(String(existing.approval_status || 'pending').toLowerCase())) {
        return 'You already have a ' + String(existing.approval_status || 'pending').toLowerCase() +
            ' report for Year ' + target.targetYear + ', ' + target.session + '.';
    }
    return null;
}

// Shows what will change and resolves true only if the student confirms.
function reviewSessionReport(position, target) {
    const label = ENR_STATE.academicStructure?.singular || 'Period';
    const rows = [
        ['Year of study', position.year ? 'Year ' + position.year : 'Not recorded', 'Year ' + target.targetYear],
        [label, position.period || 'Not recorded', target.session],
        ['Academic year', (position.year && ENR_STATE.academicYearForStudyYear?.(position.year)) ||
            position.academicYear || 'Not recorded', target.year]
    ];
    // Plain grid rows: the portal's global table styles break a <table> on phones.
    const line = (cells, style) => '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:9px 0;' +
        'border-bottom:1px solid #e2e8f0;overflow-wrap:anywhere;' + style + '">' + cells + '</div>';
    const note = unexpectedPeriodNote(position, target);
    const dialog = document.createElement('dialog');
    dialog.id = 'enrReportReview';
    dialog.setAttribute('aria-labelledby', 'enrReportReviewTitle');
    dialog.style.cssText = 'position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(560px,94vw);max-width:94vw;height:fit-content;max-height:90vh;overflow-x:hidden;overflow-y:auto;padding:20px;border:0;border-radius:18px;background:#fff;color:#17324d;box-shadow:0 24px 70px rgba(0,0,0,.35);';
    dialog.innerHTML =
        '<h3 id="enrReportReviewTitle" style="margin:0 0 6px;font-size:19px;">Review your Session Report</h3>' +
        '<p style="margin:0 0 14px;font-size:13px;color:#475569;">Check the details. Nothing is sent until you confirm.</p>' +
        '<div style="font-size:14px;">' +
        line('<span>Detail</span><span>Now</span><span>After approval</span>', 'font-weight:800;') +
        rows.map(([name, now, after]) => line('<span style="font-weight:600;">' + escapeHtml(name) + '</span><span>' +
            escapeHtml(String(now)) + '</span><span style="font-weight:800;color:#047857;">' + escapeHtml(String(after)) + '</span>', '')).join('') +
        '</div>' +
        (note ? '<p style="margin:12px 0 0;padding:10px 12px;border-radius:10px;background:#fff7ed;color:#9a3412;font-size:13px;">' + escapeHtml(note) + '</p>' : '') +
        '<p style="margin:12px 0 4px;font-size:13px;"><strong>Status:</strong> ' + escapeHtml(target.status) +
        (target.remarks ? '<br><strong>Remarks:</strong> ' + escapeHtml(target.remarks) : '') + '</p>' +
        '<ul style="margin:10px 0 16px;padding-left:18px;font-size:13px;line-height:1.6;color:#475569;">' +
        '<li>The report goes to your institution for review. Your details do not change until it is approved.</li>' +
        '<li>On approval, the fee for the new period is added to your fee account.</li>' +
        '<li>Unit registration for the new period opens after approval.</li></ul>' +
        '<div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">' +
        '<button type="button" value="edit" class="enr-btn enr-btn-muted">Go back and edit</button>' +
        '<button type="button" value="send" class="enr-btn enr-btn-green">Confirm and submit</button></div>';
    document.body.appendChild(dialog);
    return new Promise(resolve => {
        dialog.addEventListener('click', event => {
            const button = event.target.closest('button[value]');
            if (button) dialog.close(button.value);
        });
        dialog.addEventListener('close', () => {
            resolve(dialog.returnValue === 'send');
            dialog.remove();
        }, { once: true });
        dialog.showModal();
        dialog.scrollTop = 0;
    });
}

// ============================================================
// LOAD SESSION REPORTS
// ============================================================
async function loadSessionReports() {
    const sb = getSupabaseClient();
    if (!sb) {
        console.error('❌ Supabase client not available');
        return;
    }

    try {
        const studentId = ENR_STATE.currentStudentId;
        if (!studentId) {
            console.warn('⚠️ No student ID found');
            const tbody = safeGetElement('enrReportsBody');
            if (tbody) {
                tbody.innerHTML = `
                    <tr><td colspan="5" style="padding: 40px; text-align: center; color: #94a3b8;">
                        <i class="fas fa-exclamation-triangle" style="font-size: 24px; display: block; margin-bottom: 10px;"></i>
                        Please login to view your reports.
                    </td></tr>
                `;
            }
            return;
        }

        console.log('📊 Fetching session reports for student:', studentId);

        const { data, error } = await sb
            .from('session_reports')
            .select('*')
            .eq('student_id', studentId)
            .eq('institution_id', ENR_STATE.identity?.institution_id)
            .order('submitted_at', { ascending: false });

        if (error) throw error;

        console.log(`✅ Found ${data?.length || 0} session reports`);

        ENR_STATE.reports = data || [];
        renderSessionReportsTable();
        updateReportBadge();

    } catch (error) {
        console.error('Error loading session reports:', error);
        const tbody = safeGetElement('enrReportsBody');
        if (tbody) {
            tbody.innerHTML = `
                <tr><td colspan="5" style="padding: 30px; text-align: center; color: #dc2626;">
                    <i class="fas fa-exclamation-circle" style="font-size: 20px; display: block; margin-bottom: 8px;"></i>
                    Error loading reports: ${escapeHtml(error.message || 'Unknown error')}
                    <br>
                    <button onclick="loadSessionReports()" style="margin-top: 8px; padding: 6px 16px; background: #4C1D95; color: white; border: none; border-radius: 4px; cursor: pointer;">
                        <i class="fas fa-sync-alt"></i> Retry
                    </button>
                </td></tr>
            `;
        }
        if (typeof showNotification === 'function') {
            showNotification('Error loading session reports', 'error');
        }
    }
}

// ============================================================
// RENDER SESSION REPORTS TABLE
// ============================================================
function renderSessionReportsTable() {
    const tbody = safeGetElement('enrReportsBody');
    if (!tbody) return;

    const reports = ENR_STATE.reports || [];

    if (!reports || reports.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="5" style="padding: 40px; text-align: center; color: #94a3b8;">
                <i class="fas fa-inbox" style="font-size: 28px; display: block; margin-bottom: 10px; color: #d1d5db;"></i>
                <p style="margin: 0;">No session reports found</p>
                <p style="margin: 4px 0 0 0; font-size: 12px; color: #cbd5e1;">Submit a report using the form above</p>
            </td></tr>
        `;
        return;
    }

    let html = '';
    reports.forEach((r, index) => {
        const statusClass = r.approval_status || 'pending';
        const statusLabel = statusClass.charAt(0).toUpperCase() + statusClass.slice(1);
        const statusColors = {
            pending: { bg: '#fef3c7', color: '#92400e', emoji: '⏳' },
            approved: { bg: '#d1fae5', color: '#065f46', emoji: '✅' },
            rejected: { bg: '#fee2e2', color: '#991b1b', emoji: '❌' },
            reversed: { bg: '#ede9fe', color: '#5b21b6', emoji: '↩️' }
        };
        const statusStyle = statusColors[statusClass] || statusColors.pending;

        const date = r.submitted_at ? new Date(r.submitted_at).toLocaleDateString() : 'N/A';
        const time = r.submitted_at ? new Date(r.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
        const sessionDisplay = r.session || 'N/A';
        const academicYear = r.academic_year || 'N/A';
        const studentStatus = r.status || 'Continuing';
        const programType = r.program_type || 'TVET';

        html += `
            <tr style="border-bottom: 1px solid #f1f5f9; ${index % 2 === 0 ? 'background: #fafafa;' : ''}">
                <td style="padding: 10px 14px;">
                    <strong style="color: #0A3D62;">${escapeHtml(academicYear)}</strong>
                </td>
                <td style="padding: 10px 14px;">
                    <span style="background: #e0f2fe; padding: 4px 12px; border-radius: 12px; font-weight: 500; font-size: 12px; color: #1e40af;">
                        ${escapeHtml(sessionDisplay)}
                    </span>
                    ${programType === 'Nursing' ? '<span style="font-size: 10px; color: #94a3b8; margin-left: 4px;">(Block)</span>' : '<span style="font-size: 10px; color: #94a3b8; margin-left: 4px;">(Year/Term)</span>'}
                </td>
                <td style="padding: 10px 14px;">
                    <span style="background: #d1fae5; padding: 4px 12px; border-radius: 12px; font-size: 12px; color: #065f46;">
                        ${escapeHtml(studentStatus)}
                    </span>
                </td>
                <td style="padding: 10px 14px; text-align: center; font-size: 12px; color: #64748b;">
                    ${date}<br><span style="font-size: 10px; color: #94a3b8;">${time}</span>
                </td>
                <td style="padding: 10px 14px; text-align: center;">
                    <span style="background: ${statusStyle.bg}; color: ${statusStyle.color}; padding: 4px 14px; border-radius: 20px; font-size: 11px; font-weight: 600; display: inline-block;">
                        ${statusStyle.emoji} ${statusLabel}
                    </span>
                    ${statusClass === 'approved' ? '<br><span style="font-size: 10px; color: #059669;">✅ Profile Updated</span>' : ''}
                    ${statusClass === 'pending' ? '<br><span style="font-size: 10px; color: #f59e0b;">⏳ Awaiting Review</span>' : ''}
                    ${statusClass === 'rejected' || statusClass === 'reversed' ? '<br><span style="font-size: 10px; color: #b91c1c;">Submit a new report</span>' : ''}
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

// ============================================================
// UPDATE REPORT BADGE
// ============================================================
function updateReportBadge() {
    const reports = ENR_STATE.reports || [];
    const pending = reports.filter(r => r.approval_status === 'pending').length;

    const badge = safeGetElement('enrReportBadge');
    if (badge) {
        badge.textContent = pending;
        badge.style.display = 'inline-block';
        badge.style.background = pending > 0 ? '#f59e0b' : '#94a3b8';
        badge.style.color = 'white';
        badge.style.padding = '0 10px';
        badge.style.borderRadius = '20px';
        badge.style.fontSize = '11px';
    }

    const statsCard = safeGetElement('enrPendingReports');
    if (statsCard) {
        statsCard.textContent = pending;
    }

    ENR_STATE.stats.pendingReports = pending;
}

// ============================================================
// ADMIN: APPROVE SESSION REPORT
// ============================================================
async function approveSessionReport(reportId) {
    const sb = getSupabaseClient();
    if (!sb) return showNotification?.('Supabase client not available', 'error');
    try {
        if (typeof showLoading === 'function') showLoading('Approving enrollment and updating student records...');
        const { data, error } = await sb.rpc('approve_student_session_report', { p_report_id: reportId });
        if (error) throw error;
        if (!data?.success) throw new Error(data?.message || 'Approval could not be completed.');
        const { error: emailError } = await sb.functions.invoke('session-report-notification', {
            body: { report_id: reportId, event: 'approved' }
        });
        if (emailError) console.warn('Approval committed; approval email needs retry:', emailError);
        if (typeof showNotification === 'function') showNotification(emailError ? 'Enrollment approved; email notification needs retry.' : 'Enrollment approved. Student academic and finance records updated.', emailError ? 'warning' : 'success');
        await Promise.all([loadSessionReports(), loadStudentInfo()]);
        await initializeSessionReporting();
        updateReportBadge();
        if (typeof window.refreshStudentDashboard === 'function') await window.refreshStudentDashboard();
        if (typeof window.loadStudentDashboard === 'function') await window.loadStudentDashboard();
    } catch (error) {
        console.error('Error approving session report:', error);
        if (typeof showNotification === 'function') showNotification('Approval failed: ' + (error.message || 'Unknown error'), 'error');
    } finally {
        if (typeof hideLoading === 'function') hideLoading();
    }
}

// ============================================================
// ADMIN: REJECT SESSION REPORT
// ============================================================
async function rejectSessionReport(reportId) {
    const sb = getSupabaseClient();
    if (!sb) {
        if (typeof showNotification === 'function') {
            showNotification('Supabase client not available', 'error');
        }
        return;
    }

    try {
        const { error } = await sb
            .from('session_reports')
            .update({
                approval_status: 'rejected',
                approved_at: new Date().toISOString(),
                approved_by: 'admin'
            })
            .eq('id', reportId);

        if (error) throw error;

        if (typeof showNotification === 'function') {
            showNotification('❌ Session report rejected', 'warning');
        }

        await loadSessionReports();
        updateReportBadge();

    } catch (error) {
        console.error('Error rejecting session report:', error);
        if (typeof showNotification === 'function') {
            showNotification('❌ Error rejecting report', 'error');
        }
    }
}

// ============================================================
// LOAD ENROLLMENT REQUESTS
// ============================================================
async function loadEnrollmentRequests() {
    const sb = getSupabaseClient();
    const tbody = safeGetElement('enrRequestsBody');
    if (!sb || !ENR_STATE.identity?.user_id || !ENR_STATE.identity?.institution_id) {
        if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="enr-empty">Please sign in again to view your requests.</td></tr>';
        return;
    }
    try {
        const { data, error } = await sb.from('student_requests').select('*')
            .eq('student_id', ENR_STATE.identity.user_id)
            .eq('institution_id', ENR_STATE.identity.institution_id)
            .order('created_at', { ascending: false });
        if (error) throw error;
        ENR_STATE.requests = data || [];
        // Keep the full dataset for accurate summary cards; filters affect only the table.
        renderEnrollmentRequestsTable();
        updateEnrollmentStats();
        updateEnrollmentBadges();
    } catch (error) {
        console.error('Error loading enrollment requests:', error);
        if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="enr-empty" style="color:#dc2626">Unable to load requests. ' + escapeHtml(error.message || 'Please retry.') + '</td></tr>';
        if (typeof showNotification === 'function') showNotification('Error loading enrollment requests', 'error');
    }
}

// ============================================================
// RENDER ENROLLMENT REQUESTS TABLE
// ============================================================
function renderEnrollmentRequestsTable() {
    const tbody = safeGetElement('enrRequestsBody');
    if (!tbody) return;
    const search = (safeGetElement('enrSearch')?.value || '').trim().toLowerCase();
    const status = safeGetElement('enrStatusFilter')?.value || 'all';
    const type = safeGetElement('enrTypeFilter')?.value || 'all';
    const requests = (ENR_STATE.requests || []).filter(r => {
        const normalizedType = ['change_program','change-program'].includes(r.request_type) ? 'change-program' : 'readmission';
        if (status !== 'all' && String(r.status || 'pending').toLowerCase() !== status) return false;
        if (type !== 'all' && normalizedType !== type) return false;
        if (search) {
            const haystack = [r.id,r.request_type,r.current_program,r.previous_program,r.requested_program,r.reason,r.status].join(' ').toLowerCase();
            if (!haystack.includes(search)) return false;
        }
        return true;
    });
    if (!requests.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="enr-empty"><i class="fas fa-inbox" style="font-size:26px;display:block;margin-bottom:8px"></i>' +
            ((ENR_STATE.requests || []).length ? 'No requests match your filters.' : 'No enrollment requests yet. Submit a new request when needed.') + '</td></tr>';
        return;
    }
    tbody.innerHTML = requests.map((r,index) => {
        const isChange = ['change_program','change-program'].includes(r.request_type);
        const label = isChange ? 'Change of Programme' : 'Readmission';
        const from = r.current_program || r.previous_program || '—';
        const to = r.requested_program || '—';
        const state = String(r.status || 'pending').toLowerCase();
        const colors = {pending:['#fef3c7','#92400e'],processing:['#dbeafe','#1e40af'],approved:['#d1fae5','#065f46'],rejected:['#fee2e2','#991b1b']};
        const color = colors[state] || colors.pending;
        const date = r.created_at ? new Date(r.created_at).toLocaleString() : '—';
        return '<tr><td><strong>' + label + '</strong></td><td>' + escapeHtml(from) + ' <i class="fas fa-arrow-right"></i> <strong>' + escapeHtml(to) + '</strong></td><td>' + escapeHtml(date) + '</td><td><span style="background:'+color[0]+';color:'+color[1]+';padding:5px 10px;border-radius:20px;font-weight:700;font-size:12px">' + escapeHtml(state.toUpperCase()) + '</span></td><td><button class="enr-icon-btn" type="button" onclick="viewEnrollmentRequest(\''+r.id+'\')"><i class="fas fa-eye"></i> View</button></td></tr>';
    }).join('');
}

// ============================================================
// VIEW ENROLLMENT REQUEST DETAILS
// ============================================================
async function viewEnrollmentRequest(requestId) {
    const sb = getSupabaseClient();
    if (!sb) {
        if (typeof showNotification === 'function') {
            showNotification('Supabase client not available', 'error');
        }
        return;
    }

    try {
        const { data, error } = await sb
            .from('student_requests')
            .select('*')
            .eq('id', requestId)
            .eq('student_id', ENR_STATE.identity?.user_id)
            .eq('institution_id', ENR_STATE.identity?.institution_id)
            .single();

        if (error) throw error;

        if (!data) {
            if (typeof showNotification === 'function') {
                showNotification('Request not found', 'error');
            }
            return;
        }

        const requestType = data.request_type === 'change_program' ? 'Change of Program' : 'Readmission';
        const fromProgram = data.current_program || data.previous_program || 'N/A';
        const toProgram = data.requested_program || 'N/A';
        const status = data.status || 'pending';
        const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
        const statusColors = { pending: '#f59e0b', approved: '#10b981', rejected: '#dc2626', processing: '#3b82f6' };
        const statusColor = statusColors[status] || '#f59e0b';
        const date = data.created_at ? new Date(data.created_at).toLocaleString() : 'N/A';
        const updated = data.updated_at ? new Date(data.updated_at).toLocaleString() : 'N/A';

        let documentMarkup = '<p style="color:#64748b">No supporting documents attached.</p>';
        const docs = Array.isArray(data.documents) ? data.documents : [];
        if (docs.length) {
            const links = await Promise.all(docs.map(async doc => {
                if (!doc?.path || doc.bucket !== 'application-documents' || !doc.path.startsWith(ENR_STATE.identity.user_id + '/')) return '';
                const { data: signed, error: signError } = await sb.storage.from('application-documents').createSignedUrl(doc.path, 300);
                if (signError || !signed?.signedUrl) return '<li>' + escapeHtml(doc.name || 'Attachment') + ' — unavailable</li>';
                return '<li><a href="' + escapeHtml(signed.signedUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(doc.name || 'View attachment') + '</a></li>';
            }));
            documentMarkup = '<ul style="padding-left:20px">' + links.filter(Boolean).join('') + '</ul>';
        }

        const modalContent = `
            <div style="max-width: 550px; width: 95%; background: white; border-radius: 16px; padding: 28px; max-height: 90vh; overflow-y: auto; box-shadow: 0 20px 60px rgba(0,0,0,0.3); position: relative;">
                <button onclick="closeEnrollmentModal()" style="position: absolute; top: 12px; right: 16px; background: none; border: none; font-size: 24px; color: #94a3b8; cursor: pointer;">
                    <i class="fas fa-times"></i>
                </button>
                <h3 style="color: #0A3D62; margin: 0 0 4px 0; font-size: 18px; display: flex; align-items: center; gap: 8px;">
                    <i class="fas fa-file-alt" style="color: #4C1D95;"></i> ${escapeHtml(requestType)} Request
                </h3>
                <p style="color: #94a3b8; font-size: 13px; margin: 0 0 20px 0;">Request ID: ${escapeHtml(data.id.substring(0, 8))}...</p>
                <div style="display: flex; justify-content: center; margin-bottom: 20px;">
                    <span style="background: ${statusColor}20; color: ${statusColor}; padding: 6px 24px; border-radius: 20px; font-size: 14px; font-weight: 700; border: 1px solid ${statusColor}40;">
                        ${statusLabel}
                    </span>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; padding: 16px; background: #f8fafc; border-radius: 10px;">
                    <div>
                        <div style="font-size: 10px; color: #94a3b8; text-transform: uppercase;">From Program</div>
                        <div style="font-size: 15px; font-weight: 600; color: #1e293b; margin-top: 2px;">${escapeHtml(fromProgram)}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: #94a3b8; text-transform: uppercase;">Requested Program</div>
                        <div style="font-size: 15px; font-weight: 600; color: #4C1D95; margin-top: 2px;">${escapeHtml(toProgram)}</div>
                    </div>
                </div>
                <div style="margin-bottom: 16px;">
                    <div style="font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 600;">Reason / Justification</div>
                    <div style="background: #f1f5f9; padding: 12px 16px; border-radius: 8px; font-size: 14px; color: #334155; line-height: 1.6; margin-top: 4px; border-left: 3px solid #4C1D95;">
                        ${escapeHtml(data.reason || 'No reason provided')}
                    </div>
                </div>
                <div style="margin-bottom:16px"><div style="font-size:11px;color:#94a3b8;text-transform:uppercase;font-weight:600">Supporting documents</div>${documentMarkup}</div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px; color: #94a3b8; border-top: 1px solid #e5e7eb; padding-top: 14px;">
                    <div><i class="fas fa-clock"></i> Submitted: ${date}</div>
                    <div><i class="fas fa-edit"></i> Updated: ${updated}</div>
                </div>
                <div style="margin-top: 18px; text-align: center;">
                    <button onclick="closeEnrollmentModal()" style="padding: 10px 40px; background: #4C1D95; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 14px;">
                        <i class="fas fa-times"></i> Close
                    </button>
                </div>
            </div>
        `;

        showEnrollmentModal(modalContent);

    } catch (error) {
        console.error('Error loading request details:', error);
        if (typeof showNotification === 'function') {
            showNotification('Error loading request details', 'error');
        }
    }
}

// ============================================================
// ENROLLMENT MODAL HELPER
// ============================================================
function showEnrollmentModal(content) {
    closeEnrollmentModal();
    const modal = document.createElement('div');
    modal.id = 'enrollmentModal';
    modal.style.cssText = `
        position: fixed; top: 0; left: 0; width: 100%; height: 100%;
        background: rgba(0,0,0,0.5); backdrop-filter: blur(4px);
        display: flex; align-items: center; justify-content: center;
        z-index: 100000; padding: 20px;
    `;
    modal.innerHTML = content;
    document.body.appendChild(modal);
    modal.addEventListener('click', function(e) {
        if (e.target === this) closeEnrollmentModal();
    });
    document.addEventListener('keydown', function handler(e) {
        if (e.key === 'Escape') {
            closeEnrollmentModal();
            document.removeEventListener('keydown', handler);
        }
    });
}

function closeEnrollmentModal() {
    const modal = document.getElementById('enrollmentModal');
    if (modal) modal.remove();
}

// ============================================================
// LOAD ENROLLMENT HISTORY
// ============================================================
async function loadEnrollmentHistory() {
    const sb = getSupabaseClient();
    if (!sb) {
        console.error('❌ Supabase client not available');
        return;
    }

    try {
        const studentId = ENR_STATE.currentStudentId;
        if (!studentId) {
            console.warn('⚠️ No student ID found');
            return;
        }

        const type = safeGetElement('enrHistoryType')?.value || 'all';
        const status = safeGetElement('enrHistoryStatus')?.value || 'all';

        let query = sb
            .from('student_requests')
            .select('*')
            .eq('student_id', ENR_STATE.identity?.user_id)
            .eq('institution_id', ENR_STATE.identity?.institution_id)
            .in('status', ['approved', 'rejected'])
            .order('updated_at', { ascending: false });

        if (type !== 'all') {
            query = query.in('request_type', type === 'change-program' ? ['change-program', 'change_program'] : ['readmission']);
        }
        if (status !== 'all') {
            query = query.eq('status', status);
        }

        const { data, error } = await query;

        if (error) throw error;

        ENR_STATE.history = data || [];
        renderEnrollmentHistoryTable();

    } catch (error) {
        console.error('Error loading enrollment history:', error);
        const tbody = safeGetElement('enrHistoryBody');
        if (tbody) {
            tbody.innerHTML = `
                <tr><td colspan="5" style="padding: 30px; text-align: center; color: #dc2626;">
                    <i class="fas fa-exclamation-circle" style="font-size: 20px; display: block; margin-bottom: 8px;"></i>
                    Error loading history: ${escapeHtml(error.message)}
                </td></tr>
            `;
        }
        if (typeof showNotification === 'function') {
            showNotification('Error loading enrollment history', 'error');
        }
    }
}

// ============================================================
// RENDER ENROLLMENT HISTORY TABLE
// ============================================================
function renderEnrollmentHistoryTable() {
    const tbody = safeGetElement('enrHistoryBody');
    if (!tbody) return;

    const history = ENR_STATE.history;

    if (!history || history.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="5" style="padding: 40px; text-align: center; color: #94a3b8;">
                <i class="fas fa-history" style="font-size: 28px; display: block; margin-bottom: 10px; color: #d1d5db;"></i>
                <p style="margin: 0;">No enrollment history found</p>
            </td></tr>
        `;
        return;
    }

    let html = '';
    history.forEach((r, index) => {
        const requestType = ['change_program', 'change-program'].includes(r.request_type) ? 'Change of Program' : 'Readmission';
        const typeIcon = r.request_type === 'change_program' ? 'fa-exchange-alt' : 'fa-undo-alt';
        const typeColor = r.request_type === 'change_program' ? '#4C1D95' : '#059669';

        const statusClass = r.status || 'approved';
        const statusLabel = statusClass.charAt(0).toUpperCase() + statusClass.slice(1);
        const statusColors = {
            approved: { bg: '#d1fae5', color: '#065f46' },
            rejected: { bg: '#fee2e2', color: '#991b1b' }
        };
        const statusStyle = statusColors[statusClass] || statusColors.approved;

        const date = r.updated_at ? new Date(r.updated_at).toLocaleDateString() : 'N/A';
        const fromProgram = r.current_program || r.previous_program || 'N/A';
        const toProgram = r.requested_program || 'N/A';
        const approvedBy = r.approved_by || r.updated_by || 'System';

        html += `
            <tr style="border-bottom: 1px solid #f1f5f9; ${index % 2 === 0 ? 'background: #fafafa;' : ''}">
                <td style="padding: 10px 14px;">
                    <span style="display: flex; align-items: center; gap: 6px;">
                        <i class="fas ${typeIcon}" style="color: ${typeColor}; font-size: 14px;"></i>
                        <span style="font-size: 13px;">${escapeHtml(requestType)}</span>
                    </span>
                </td>
                <td style="padding: 10px 14px; font-size: 13px;">
                    <span style="color: #6b7280;">${escapeHtml(fromProgram)}</span>
                    <i class="fas fa-arrow-right" style="color: #94a3b8; margin: 0 6px; font-size: 11px;"></i>
                    <span style="font-weight: 500; color: #0A3D62;">${escapeHtml(toProgram)}</span>
                </td>
                <td style="padding: 10px 14px; text-align: center; font-size: 12px; color: #64748b;">${date}</td>
                <td style="padding: 10px 14px; text-align: center;">
                    <span style="background: ${statusStyle.bg}; color: ${statusStyle.color}; padding: 4px 14px; border-radius: 20px; font-size: 11px; font-weight: 600; display: inline-block;">
                        ${statusLabel}
                    </span>
                </td>
                <td style="padding: 10px 14px; text-align: center; font-size: 12px; color: #64748b;">${escapeHtml(approvedBy)}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

// ============================================================
// UPDATE ENROLLMENT STATS (INCLUDES SESSION REPORTS)
// ============================================================
function updateEnrollmentStats() {
    const requests = ENR_STATE.requests || [];
    const reports = ENR_STATE.reports || [];

    // Enrollment requests stats
    const total = requests.length;
    const pending = requests.filter(r => r.status === 'pending').length;
    const approved = requests.filter(r => r.status === 'approved').length;
    const rejected = requests.filter(r => r.status === 'rejected').length;

    // Session reports stats
    const totalReports = reports.length;
    const pendingReports = reports.filter(r => r.approval_status === 'pending').length;
    const approvedReports = reports.filter(r => r.approval_status === 'approved').length;
    const rejectedReports = reports.filter(r => r.approval_status === 'rejected').length;

    // Combined stats for "My Requests" section
    const combinedTotal = total + totalReports;
    const combinedPending = pending + pendingReports;
    const combinedApproved = approved + approvedReports;
    const combinedRejected = rejected + rejectedReports;

    let lastRequest = '--';
    const allItems = [...requests, ...reports];
    if (allItems.length > 0) {
        const latest = allItems.reduce((a, b) => {
            const dateA = a.submitted_at || a.created_at || a.updated_at;
            const dateB = b.submitted_at || b.created_at || b.updated_at;
            return new Date(dateA) > new Date(dateB) ? a : b;
        });
        const lastDate = latest.submitted_at || latest.created_at || latest.updated_at;
        if (lastDate) {
            lastRequest = new Date(lastDate).toLocaleDateString();
        }
    }

    // Update DOM elements
    safeSetText('enrTotalRequests', combinedTotal);
    safeSetText('enrPendingCount', combinedPending);
    safeSetText('enrApprovedCount', combinedApproved);
    safeSetText('enrRejectedCount', combinedRejected);
    safeSetText('enrLastRequest', lastRequest);
    safeSetText('enrPendingReports', pendingReports);

    // Store in state
    ENR_STATE.stats = { 
        total, pending, approved, rejected,
        totalReports, pendingReports, approvedReports, rejectedReports,
        combinedTotal, combinedPending, combinedApproved, combinedRejected
    };

    // Update badges
    updateEnrollmentBadges();
    updateReportBadge();

    console.log('📊 Stats updated:', {
        'Requests': { total, pending, approved, rejected },
        'Reports': { totalReports, pendingReports, approvedReports, rejectedReports },
        'Combined': { combinedTotal, combinedPending, combinedApproved, combinedRejected }
    });
}
// ============================================================
// UPDATE ENROLLMENT BADGES (INCLUDES SESSION REPORTS)
// ============================================================
function updateEnrollmentBadges() {
    const requests = ENR_STATE.requests || [];
    const reports = ENR_STATE.reports || [];
    
    const pendingRequests = requests.filter(r => r.status === 'pending').length;
    const pendingReports = reports.filter(r => r.approval_status === 'pending').length;
    const totalPending = pendingRequests + pendingReports;
    
    const badge = safeGetElement('enrPendingBadge');
    if (badge) {
        badge.textContent = totalPending;
        badge.style.display = 'inline-block';
        badge.style.background = totalPending > 0 ? '#f59e0b' : 'rgba(255,255,255,0.2)';
    }

    // Also update individual report badge
    const reportBadge = safeGetElement('enrReportBadge');
    if (reportBadge) {
        reportBadge.textContent = pendingReports;
        reportBadge.style.display = 'inline-block';
        reportBadge.style.background = pendingReports > 0 ? '#f59e0b' : '#94a3b8';
        reportBadge.style.color = 'white';
        reportBadge.style.padding = '0 10px';
        reportBadge.style.borderRadius = '20px';
        reportBadge.style.fontSize = '11px';
    }
}

// ============================================================
// FILTER ENROLLMENT REQUESTS
// ============================================================
function filterEnrRequests() {
    renderEnrollmentRequestsTable();
}

// ============================================================
// SHOW ENROLLMENT SUB TAB
// ============================================================
function showEnrSubTab(tab) {
    document.querySelectorAll('.enr-tab-content').forEach(el => el.style.display = 'none');
    document.querySelectorAll('.enr-tab-btn').forEach(btn => { btn.classList.remove('active'); btn.setAttribute('aria-selected','false'); });

    const tabMap = {
        'my-requests': 'enrMyRequestsTab',
        'new-request': 'enrNewRequestTab',
        'session-reporting': 'enrSessionReportingTab',
        'history': 'enrHistoryTab'
    };

    const tabId = tabMap[tab];
    if (tabId) {
        const el = safeGetElement(tabId);
        if (el) el.style.display = 'block';
    }

    document.querySelectorAll('.enr-tab-btn').forEach(btn => {
        btn.style.background = 'transparent';
        btn.style.color = '#334155';
        btn.style.boxShadow = 'none';
    });

    const btnMap = {
        'my-requests': 'enrTabMyRequests',
        'new-request': 'enrTabNewRequest',
        'session-reporting': 'enrTabSessionReporting',
        'history': 'enrTabHistory'
    };

    const btnId = btnMap[tab];
    if (btnId) {
        const btn = safeGetElement(btnId);
        if (btn) {
            btn.classList.add('active');
            btn.setAttribute('aria-selected','true');
        }
    }

    if (tab === 'my-requests') {
        loadEnrollmentRequests();
    } else if (tab === 'session-reporting') {
        initializeSessionReporting().catch(error => console.error('Session reporting unavailable:', error));
        loadSessionReports();
    } else if (tab === 'history') {
        loadEnrollmentHistory();
    } else if (tab === 'new-request') {
        const form = safeGetElement('enrRequestForm');
        if (form) form.reset();
        const feedback = safeGetElement('enrFormFeedback');
        if (feedback) feedback.style.display = 'none';
        const error = safeGetElement('enrTypeError');
        if (error) error.style.display = 'none';
        document.querySelectorAll('#enrTypeChangeProgram, #enrTypeReadmission').forEach(btn => {
            btn.style.borderColor = '#e5e7eb';
            btn.style.background = 'white';
        });
        const typeInput = safeGetElement('enrRequestType');
        if (typeInput) typeInput.value = '';
        const currentSection = safeGetElement('enrCurrentProgramSection');
        const previousSection = safeGetElement('enrPreviousProgramSection');
        if (currentSection) currentSection.style.display = 'none';
        if (previousSection) previousSection.style.display = 'none';
    }
}

// ============================================================
// SELECT ENROLLMENT TYPE
// ============================================================
function selectEnrType(type) {
    const typeInput = safeGetElement('enrRequestType');
    if (typeInput) typeInput.value = type;
    
    const error = safeGetElement('enrTypeError');
    if (error) error.style.display = 'none';

    document.querySelectorAll('#enrTypeChangeProgram, #enrTypeReadmission').forEach(btn => {
        btn.style.borderColor = '#e5e7eb';
        btn.style.background = 'white';
    });

    const btn = safeGetElement(type === 'change-program' ? 'enrTypeChangeProgram' : 'enrTypeReadmission');
    if (btn) {
        btn.style.borderColor = '#4C1D95';
        btn.style.background = '#f3e8ff';
    }

    const currentSection = safeGetElement('enrCurrentProgramSection');
    const previousSection = safeGetElement('enrPreviousProgramSection');
    const currentDisplay = safeGetElement('enrCurrentProgramDisplay');
    const previousDisplay = safeGetElement('enrPreviousProgramDisplay');

    if (type === 'change-program') {
        if (currentSection) currentSection.style.display = 'block';
        if (previousSection) previousSection.style.display = 'none';
        if (currentDisplay) currentDisplay.value = ENR_STATE.currentStudentProgram || 'N/A';
    } else {
        if (currentSection) currentSection.style.display = 'none';
        if (previousSection) previousSection.style.display = 'block';
        if (previousDisplay) previousDisplay.value = ENR_STATE.currentStudentProgram || 'N/A';
    }
}

// ============================================================
// SUBMIT ENROLLMENT REQUEST
// ============================================================
async function submitEnrollmentRequest() {
    const sb = getSupabaseClient();
    if (!sb) {
        if (typeof showNotification === 'function') {
            showNotification('Supabase client not available', 'error');
        }
        return;
    }

    const requestType = safeGetElement('enrRequestType')?.value;
    const requestedProgram = safeGetElement('enrRequestedProgram')?.value;
    const reason = safeGetElement('enrReason')?.value?.trim();
    const docsInput = safeGetElement('enrSupportingDocs');

    if (!requestType) {
        const error = safeGetElement('enrTypeError');
        if (error) error.style.display = 'block';
        if (typeof showNotification === 'function') {
            showNotification('Please select a request type', 'warning');
        }
        return;
    }

    const targetProgram = requestType === 'readmission' ? ENR_STATE.currentStudentProgram : requestedProgram;
    if (!targetProgram) { if (typeof showNotification === 'function') showNotification('Select a target programme.', 'warning'); return; }
    if (requestType === 'change-program' && (!ENR_STATE.programs.some(p => p.program_code === targetProgram) || targetProgram === ENR_STATE.currentStudentProgram)) {
        if (typeof showNotification === 'function') showNotification('Choose a different active programme offered by your institution.', 'warning'); return;
    }

    if (!reason || reason.length < 10) {
        if (typeof showNotification === 'function') {
            showNotification('Please provide a detailed reason (minimum 10 characters)', 'warning');
        }
        return;
    }

    const studentId = ENR_STATE.identity?.user_id;
    if (!studentId || !ENR_STATE.identity?.institution_id) { if (typeof showNotification === 'function') showNotification('Student identity could not be verified. Please sign in again.', 'error'); return; }
    const studentName = ENR_STATE.currentStudentName || 'Unknown';
    const currentProgram = ENR_STATE.currentStudentProgram || 'N/A';

    const existingPending = (ENR_STATE.requests || []).filter(r => r.status === 'pending');
    if (existingPending.length > 0) {
        if (typeof showNotification === 'function') {
            showNotification('You already have a pending request. Please wait for it to be processed.', 'warning');
        }
        return;
    }

    if (typeof showLoading === 'function') showLoading('Submitting request...');
    let uploadedPaths = [];
    try {
        const documents = [];
        const files = Array.from(docsInput?.files || []);
        const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png']);
        if (files.length > 5) throw new Error('You can attach a maximum of 5 supporting documents.');
        for (const file of files) {
            if (!allowedTypes.has(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Each attachment must be a PDF, JPG or PNG no larger than 5 MB.');
        }
        for (const file of files) {
            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100);
            const path = studentId + '/' + Date.now() + '_' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)) + '_' + safeName;
            const { error: uploadError } = await sb.storage.from('application-documents').upload(path, file, { upsert: false, contentType: file.type });
            if (uploadError) throw uploadError;
            uploadedPaths.push(path);
            documents.push({ name: file.name, size: file.size, type: file.type, bucket: 'application-documents', path });
        }

        const requestData = {
            student_id: studentId,
            student_name: studentName,
            request_type: requestType,
            current_program: requestType === 'change-program' ? currentProgram : null,
            previous_program: requestType === 'readmission' ? currentProgram : null,
            requested_program: targetProgram,
            reason: reason,
            status: 'pending',
            documents: documents,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };

        const { data, error } = await sb
            .from('student_requests')
            .insert({ ...requestData, institution_id: ENR_STATE.identity?.institution_id })
            .select();

        if (error) {
            if (error.code === '23505') throw new Error('You already have an active enrollment request. Check My Requests before submitting another.');
            throw error;
        }

        if (typeof hideLoading === 'function') hideLoading();

        const feedback = safeGetElement('enrFormFeedback');
        if (feedback) {
            feedback.style.display = 'block';
            feedback.style.background = '#d1fae5';
            feedback.style.color = '#065f46';
            feedback.style.border = '1px solid #86efac';
            feedback.innerHTML = `
                <i class="fas fa-check-circle"></i> 
                <strong>Request submitted successfully!</strong><br>
                <span style="font-size: 13px;">Your enrollment request has been submitted. You will be notified once it's reviewed.</span>
            `;
        }

        if (typeof showNotification === 'function') {
            showNotification('✅ Enrollment request submitted successfully!', 'success');
        }

        const form = safeGetElement('enrRequestForm');
        if (form) form.reset();
        if (docsInput) docsInput.value = '';

        document.querySelectorAll('#enrTypeChangeProgram, #enrTypeReadmission').forEach(btn => {
            btn.style.borderColor = '#e5e7eb';
            btn.style.background = 'white';
        });
        const typeInput = safeGetElement('enrRequestType');
        if (typeInput) typeInput.value = '';
        const currentSection = safeGetElement('enrCurrentProgramSection');
        const previousSection = safeGetElement('enrPreviousProgramSection');
        if (currentSection) currentSection.style.display = 'none';
        if (previousSection) previousSection.style.display = 'none';

        await Promise.all([loadEnrollmentRequests(), loadEnrollmentHistory()]);
        updateEnrollmentStats();
        updateEnrollmentBadges();
        showEnrSubTab('my-requests');

    } catch (error) {
        if (uploadedPaths.length) await sb.storage.from('application-documents').remove(uploadedPaths).catch(() => {});
        if (typeof hideLoading === 'function') hideLoading();
        console.error('Error submitting request:', error);

        const feedback = safeGetElement('enrFormFeedback');
        if (feedback) {
            feedback.style.display = 'block';
            feedback.style.background = '#fee2e2';
            feedback.style.color = '#991b1b';
            feedback.style.border = '1px solid #fecaca';
            feedback.innerHTML = `
                <i class="fas fa-exclamation-circle"></i> 
                <strong>Error submitting request:</strong><br>
                <span style="font-size: 13px;">${escapeHtml(error.message)}</span>
            `;
        }

        if (typeof showNotification === 'function') {
            showNotification('❌ Error submitting request: ' + error.message, 'error');
        }
    }
}

// ============================================================
// REFRESH ENROLLMENT
// ============================================================
async function refreshEnrollment() {
    console.log('Refreshing all enrollment data...');
    ENR_STATE.initialized = false;
    await initEnrollment();
    if (typeof showNotification === 'function') {
        showNotification('🔄 Data refreshed!', 'success');
    }
}

// ============================================================
// EXPORT ENROLLMENT REQUESTS TO CSV
// ============================================================
function exportEnrollmentRequests() {
    const requests = ENR_STATE.requests || [];

    if (!requests || requests.length === 0) {
        if (typeof showNotification === 'function') {
            showNotification('No data to export', 'warning');
        }
        return;
    }

    const headers = ['Request Type', 'From Program', 'To Program', 'Status', 'Date', 'Reason'];
    const rows = requests.map(r => {
        const type = ['change_program', 'change-program'].includes(r.request_type) ? 'Change of Program' : 'Readmission';
        const fromProgram = r.current_program || r.previous_program || 'N/A';
        const toProgram = r.requested_program || 'N/A';
        const status = r.status || 'pending';
        const date = r.created_at ? new Date(r.created_at).toLocaleDateString() : 'N/A';
        return [type, fromProgram, toProgram, status, date, r.reason || ''];
    });

    let csv = headers.join(',') + '\n';
    rows.forEach(row => {
        csv += row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',') + '\n';
    });

    downloadCSV(csv, `enrollment_requests_${new Date().toISOString().split('T')[0]}.csv`);
    if (typeof showNotification === 'function') {
        showNotification('✅ Data exported!', 'success');
    }
}

// ============================================================
// DOWNLOAD CSV HELPER
// ============================================================
function downloadCSV(csv, filename) {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

// ============================================================
// ESCAPE HTML HELPER
// ============================================================
function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// ============================================================
// SETUP EVENT LISTENERS
// ============================================================
function setupEnrollmentEventListeners() {
    if (ENR_STATE.listenersBound) return;
    ENR_STATE.listenersBound = true;
    document.querySelectorAll('#enrTypeChangeProgram, #enrTypeReadmission').forEach(btn => {
        btn.addEventListener('click', function() {
            const type = this.id === 'enrTypeChangeProgram' ? 'change-program' : 'readmission';
            selectEnrType(type);
        });
    });

    const form = safeGetElement('enrRequestForm');
    if (form) {
        form.addEventListener('change', function() {
            const feedback = safeGetElement('enrFormFeedback');
            if (feedback) feedback.style.display = 'none';
        });
    }

    const reportForm = safeGetElement('enrReportForm');
    if (reportForm) {
        reportForm.addEventListener('submit', function(e) {
            e.preventDefault();
            submitSessionReport();
        });
    }
}

// ============================================================
// EXPOSE FUNCTIONS
// ============================================================
window.initEnrollment = initEnrollment;
window.loadEnrollmentRequests = loadEnrollmentRequests;
window.loadEnrollmentHistory = loadEnrollmentHistory;
window.loadSessionReports = loadSessionReports;
window.viewEnrollmentRequest = viewEnrollmentRequest;
window.showEnrSubTab = showEnrSubTab;
window.selectEnrType = selectEnrType;
window.submitEnrollmentRequest = submitEnrollmentRequest;
window.submitSessionReport = submitSessionReport;
window.filterEnrRequests = filterEnrRequests;
window.refreshEnrollment = refreshEnrollment;
window.exportEnrollmentRequests = exportEnrollmentRequests;
window.closeEnrollmentModal = closeEnrollmentModal;
window.escapeHtml = escapeHtml;
window.downloadCSV = downloadCSV;
window.initializeSessionReporting = initializeSessionReporting;
window.updateReportBadge = updateReportBadge;
window.approveSessionReport = approveSessionReport;
window.rejectSessionReport = rejectSessionReport;

console.log('✅ Enrollment Module Loaded!');
console.log('📋 Features: Session Reporting with Auto-Detection');
