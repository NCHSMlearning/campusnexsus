// Institutional Admin analytics parity release: 2026-12-12 — tenant readiness and data integrity fixes
// ============================================================
// USE THE AUTHENTICATED INSTITUTION ADMIN SUPABASE CLIENT
// ============================================================
window.getInstitutionAnalyticsClient = function() {
    const client = window.CampusInstitutionAdmin?.db ||
        (typeof window.sb !== 'undefined' && window.sb ? window.sb : null) ||
        (typeof sb !== 'undefined' && sb ? sb : null);
    if (client) window.sb = client;
    return client;
};

(function ensureInstitutionClient() {
    const client = window.getInstitutionAnalyticsClient();
    if (client) console.log('[Institution Reports] Authenticated institution database client ready.');
    else console.info('[Institution Reports] Waiting for authenticated institution context; reports will resolve the client when opened.');
})();

// ============================================================
// SUPER ADMIN ANALYTICS MODULE - COMPLETE
// ============================================================

console.log('[Institution Reports] Loading tenant-scoped academic analytics...');

// ============================================================
// GLOBAL VARIABLES
// ============================================================

window.analyticsChartInstances = {
    gradeChart: null,
    subjectChart: null,
    blockChart: null,
    programChart: null,
    genderChart: null,
    examTypeChart: null,
    gradeByExamChart: null,
    unitRankingChart: null
};

// ============================================================
// GRADING SYSTEM - NCHSM EXACT CONFIGURATION
// ============================================================

window.getGradeInfo = function(score) {
    const n = parseFloat(score);
    if (!Number.isFinite(n) || n < 0 || n > 100) return { grade: 'N/A', points: 0, label: 'PENDING', color: '#94a3b8' };
    const band = window.CampusGrading.band(n, false);
    return { grade: band.points > 0 ? band.grade : 'FAIL', points: band.points, label: band.remark.toUpperCase(),
        color: band.points >= 4 ? '#10b981' : band.points >= 3 ? '#3b82f6' : band.points > 0 ? '#f59e0b' : '#ef4444' };
};

window.calculateGrade = function(score) {
    const value = Number(score);
    if (score === null || score === undefined || String(score).trim() === '' || !Number.isFinite(value) || value < 0) return 'N/A';
    return window.getGradeInfo(value).grade;
};

window.calculateGradePoints = function(grade) {
    return window.CampusGrading.points(grade, false);
};

// Canonical analytics score: a passed retake replaces the original score.
// A numeric zero is a real failure; null/blank means pending.
window.getAnalyticsEffectiveScore = function(mark) {
    if (!mark) return null;
    const status = String(mark.retake_status || '').trim().toUpperCase();
    const passedRetake = ['PASS', 'PASSED', 'COMPETENT', 'COMPETENT/PASS'].includes(status);
    if (passedRetake && mark.retake_score !== null && mark.retake_score !== undefined && String(mark.retake_score).trim() !== '') {
        const retake = Number(mark.retake_score);
        if (Number.isFinite(retake)) return retake;
    }
    const raw = mark.final_score ?? mark.final_grade ?? mark.score;
    if (raw === null || raw === undefined || String(raw).trim() === '') return null;
    const score = Number(raw);
    return Number.isFinite(score) ? score : null;
};

window.getAnalyticsStudentIdentifiers = function(record) {
    if (!record) return [];
    const isMarkRecord = record.subject_name !== undefined || record.academic_year !== undefined ||
        record.final_score !== undefined || record.final_grade !== undefined;
    const values = [
        record.admission_number, record.student_id, record.student_uuid,
        record.student_id_number, record.user_id, isMarkRecord ? null : record.id
    ];
    return [...new Set(values
        .filter(v => v !== null && v !== undefined && String(v).trim() !== '')
        .map(v => String(v).trim().toLowerCase()))];
};

window.isAnalyticsMarkEligible = function(mark) {
    if (!mark) return false;
    if (mark.published === false || mark.is_published === false) return false;
    const approval = String(mark.approval_status || '').trim().toLowerCase();
    if (approval && !['approved', 'published'].includes(approval)) return false;
    return true;
};

window.escapeHtml = function(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

window.getProgramDisplayName = function(programCode) {
    const names = {
        'KRCHN': 'KRCHN Nursing',
        'DPOTT': 'Diploma in Perioperative Theatre Technology',
        'DCH': 'Diploma in Community Health',
        'DHRIT': 'Diploma in Health Records and IT',
        'DSL': 'Diploma in Science Lab',
        'DSW': 'Diploma in Social Work',
        'DCJS': 'Diploma in Criminal Justice',
        'DHSS': 'Diploma in Health Support Services',
        'DICT': 'Diploma in ICT',
        'DME': 'Diploma in Medical Engineering',
        'CPOTT': 'Certificate in Perioperative Theatre Technology',
        'CCH': 'Certificate in Community Health',
        'CHRIT': 'Certificate in Health Records and IT',
        'CPC': 'Certificate in Patient Care',
        'CSL': 'Certificate in Science Lab',
        'CSW': 'Certificate in Social Work',
        'CCJS': 'Certificate in Criminal Justice',
        'CAG': 'Certificate in Agriculture',
        'CHSS': 'Certificate in Health Support Services',
        'CICT': 'Certificate in ICT',
        'ACH': 'Artisan in Community Health',
        'AAG': 'Artisan in Agriculture',
        'ASW': 'Artisan in Social Work',
        'CCA': 'Certificate in Computer Applications',
        'PTE': 'TVET/CDACC (PTE)'
    };
    return names[programCode] || programCode;
};

// ============================================================
// SCROLL TO SECTION - SMOOTH SCROLLING
// ============================================================

window.scrollToSection = function(sectionId) {
    const targetId = String(sectionId || '').replace(/^#/, '').trim();
    const element = targetId ? document.getElementById(targetId) : null;
    const reportsView = document.getElementById('view-reports');
    if (!element || !reportsView || !reportsView.contains(element)) {
        console.warn('[Institution Reports] Jump target was not found inside Academic Intelligence:', targetId);
        return false;
    }

    // scrollIntoView scrolls the nearest scrollable ancestor, not only window.
    // This supports desktop, tablet and mobile layouts where the workspace has
    // its own scrolling container.
    element.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
    return true;
};

// ============================================================
// TERMINOLOGY SWITCHER - TVET vs KRCHN
// ============================================================

// Resolve filters from the same canonical academic records used by Institutional Academic.
window._institutionAcademicFilterCache = { programs: [], intakes: [], periods: [], unitYears: [] };
window.loadInstitutionAcademicFilterOptions = async function() {
    const client = window.getInstitutionAnalyticsClient?.();
    const institutionId = String(window.CampusInstitutionAdmin?.institutionId || '').trim();
    if (!client || !institutionId) throw new Error('Institution academic context is not ready.');
    const programSelect = document.getElementById('analytics_program_select');
    const intakeSelect = document.getElementById('analytics_intake_select');
    const periodSelect = document.getElementById('analytics_block_select');
    const selectedProgram = programSelect?.value || 'all';
    const selectedIntake = intakeSelect?.value || 'all';
    const selectedPeriod = periodSelect?.value || 'all';
    const yearSelect = document.getElementById('analytics_year_select');
    const selectedYear = yearSelect?.value || '';
    const [programResult, intakeResult, marksYearResult] = await Promise.all([
        client.from('programs').select('id,program_code,program_name,category,structure_type,status')
            .eq('institution_id', institutionId).eq('status','active').order('program_code'),
        client.from('program_intakes').select('id,program_id,intake_name,intake_month,intake_year,status')
            .eq('institution_id', institutionId).eq('status','active').order('intake_year',{ascending:false}),
        client.from('student_marks').select('academic_year').eq('institution_id', institutionId).not('academic_year','is',null).limit(5000)
    ]);
    if (programResult.error) throw programResult.error;
    if (intakeResult.error) throw intakeResult.error;
    if (marksYearResult.error) throw marksYearResult.error;
    const programs = programResult.data || [];
    const intakes = intakeResult.data || [];
    if (yearSelect) {
        // Show the actual number of saved mark rows beside each year so admins
        // can distinguish a genuinely populated year from a year with only a stray record.
        const yearCounts = new Map();
        (marksYearResult.data || []).forEach(row => {
            const value = String(row.academic_year || '').trim();
            if (value) yearCounts.set(value, (yearCounts.get(value) || 0) + 1);
        });
        const choices = [...yearCounts.keys()].sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
        yearSelect.replaceChildren();
        const allMarksYears=document.createElement('option');
        allMarksYears.value='all';
        allMarksYears.textContent='All marks years (' + [...yearCounts.values()].reduce((sum,count)=>sum+count,0) + ' records)';
        yearSelect.append(allMarksYears);
        choices.forEach(value=>{
            const count=yearCounts.get(value);
            const option=document.createElement('option');
            option.value=value;
            option.textContent=value + ' · ' + count + (count===1?' record':' records');
            yearSelect.append(option);
        });
        // Keep a valid deliberate selection; otherwise default to the newest year with marks.
        yearSelect.value=choices.includes(selectedYear)?selectedYear:(choices[0]||'all');
    }
    const selectedProgramRow=programs.find(p=>p.program_code===selectedProgram);
    let unitQuery=client.from('units_catalog').select('program,unit_name,unit_code,block,year')
        .eq('institution_id',institutionId).eq('status','active').not('year','is',null);
    if(selectedProgramRow)unitQuery=unitQuery.eq('program',selectedProgramRow.program_code);
    else if(selectedProgram==='TVET')unitQuery=unitQuery.neq('program','KRCHN');
    const unitYearResult=await unitQuery.limit(10000);
    if(unitYearResult.error)throw unitYearResult.error;
    const unitYears=unitYearResult.data||[];
    window._institutionAcademicFilterCache.unitYears=unitYears;
    const studyYearSelect=document.getElementById('analytics_study_year_select');
    if(studyYearSelect){
        const selectedStudyYear=studyYearSelect.value||'all';
        const studyYears=[...new Set(unitYears.map(row=>Number(row.year)).filter(value=>Number.isInteger(value)&&value>0))].sort((a,b)=>a-b);
        studyYearSelect.replaceChildren();
        const allStudyYears=document.createElement('option');allStudyYears.value='all';allStudyYears.textContent='All years of study';studyYearSelect.append(allStudyYears);
        studyYears.forEach(value=>{const option=document.createElement('option');option.value=String(value);option.textContent='Year '+value;studyYearSelect.append(option);});
        studyYearSelect.value=studyYears.map(String).includes(selectedStudyYear)?selectedStudyYear:'all';
    }
    window._institutionAcademicFilterCache.programs = programs;
    window._institutionAcademicFilterCache.intakes = intakes;
    if (programSelect) {
        programSelect.replaceChildren();
        const all = document.createElement('option'); all.value='all'; all.textContent='All programmes'; programSelect.append(all);
        // Retain the TVET quick-filter as a supported category selector while
        // individual programmes continue to come from the academic catalogue.
        const tvet = document.createElement('option'); tvet.value='TVET'; tvet.textContent='All TVET programmes'; programSelect.append(tvet);
        programs.forEach(p => {
            const option=document.createElement('option');
            option.value=p.program_code;
            option.textContent=(p.program_code ? p.program_code+' — ' : '')+p.program_name;
            programSelect.append(option);
        });
        if ([...programSelect.options].some(o=>o.value===selectedProgram)) programSelect.value=selectedProgram;
        else programSelect.value='all';
    }
    const activeProgram = programs.find(p=>p.program_code===programSelect?.value);
    let periods=[];
    if (activeProgram) {
        const result=await client.from('program_blocks').select('block_name,block_sequence')
            .eq('institution_id',institutionId).eq('program_id',activeProgram.id).eq('status','active')
            .order('block_sequence',{ascending:true});
        if(result.error) throw result.error;
        periods=result.data||[];
    } else {
        const activeIds=programs.map(p=>p.id);
        if(activeIds.length) {
            const result=await client.from('program_blocks').select('program_id,block_name,block_sequence')
                .eq('institution_id',institutionId).eq('status','active').order('block_sequence',{ascending:true});
            if(result.error) throw result.error;
            periods=result.data||[];
        }
    }
    window._institutionAcademicFilterCache.periods=periods;
    if(periodSelect) {
        periodSelect.replaceChildren();
        const all=document.createElement('option'); all.value='all'; all.textContent='All academic periods'; periodSelect.append(all);
        [...new Set(periods.map(p=>String(p.block_name||'').trim()).filter(Boolean))].forEach(name=>{
            const option=document.createElement('option');option.value=name;option.textContent=name;periodSelect.append(option);
        });
        if([...periodSelect.options].some(o=>o.value===selectedPeriod))periodSelect.value=selectedPeriod;
    }
    if(intakeSelect) {
        intakeSelect.replaceChildren();
        const all=document.createElement('option');all.value='all';all.textContent='All intakes';intakeSelect.append(all);
        const scopedIntakes=intakes.filter(item=>!activeProgram||item.program_id===activeProgram.id);
        const monthCode=value=>{
            const raw=String(value||'').trim().toLowerCase();
            const months={january:'01',jan:'01',february:'02',feb:'02',march:'03',mar:'03',april:'04',apr:'04',may:'05',june:'06',jun:'06',july:'07',jul:'07',august:'08',aug:'08',september:'09',sep:'09',sept:'09',october:'10',oct:'10',november:'11',nov:'11',december:'12',dec:'12'};
            return months[raw]||(/^\d{1,2}$/.test(raw)?raw.padStart(2,'0'):'');
        };
        scopedIntakes.forEach(item=>{
            const year=String(item.intake_year||'').trim(),month=monthCode(item.intake_month);
            if(!year)return;
            const option=document.createElement('option');
            option.value=month?year+'-'+month:year+'-00';
            const label=String(item.intake_name||item.intake_month||'Intake').trim();
            option.textContent=new RegExp('(^|\\\\D)'+year+'($|\\\\D)').test(label)?label:label+' '+year;
            intakeSelect.append(option);
        });
        if([...intakeSelect.options].some(o=>o.value===selectedIntake))intakeSelect.value=selectedIntake;
    }
    const structureType=activeProgram?.structure_type||'Academic period';
    const label=document.getElementById('periodLabel');
    if(label)label.textContent=structureType;
    const plural=structureType.toLowerCase()==='semester'?'Semesters':structureType.toLowerCase()==='term'?'Terms':'Blocks';
    const singular=structureType.toLowerCase()==='semester'?'Semester':structureType.toLowerCase()==='term'?'Term':'Block';
    ['periodChartLabel','periodOverviewLabel','periodTableLabel','periodSummaryLabel','periodTableHeader','examPeriodLabel','improvementPeriodLabel','improvementPeriodLabel2'].forEach(id=>{const el=document.getElementById(id);if(el)el.textContent=singular;});
    const progression=document.getElementById('progressionPeriodLabel');if(progression)progression.textContent=plural.toLowerCase();
    const terminology=document.getElementById('terminologyLabel');if(terminology)terminology.textContent='Using: '+plural+' ('+(activeProgram?.program_code||'All programmes')+')';
    return window._institutionAcademicFilterCache;
};
window.updateTerminology = async function() {
    try { return await window.loadInstitutionAcademicFilterOptions(); }
    catch(error) { console.error('[Institution Reports] Academic filter configuration failed:',error); return null; }
};

// ============================================================
// SHOW ANALYTICS LOADING
// ============================================================

window.showAnalyticsLoading = function(isLoading) {
    const placeholder = document.getElementById('analyticsPlaceholder');
    const dynamicContent = document.getElementById('analyticsDynamicContent');
    
    if (isLoading) {
        if (placeholder) {
            placeholder.style.display = 'block';
            placeholder.innerHTML = `
                <div style="text-align: center; padding: 60px 20px;">
                    <div class="loading-spinner" style="display: inline-block; width: 50px; height: 50px; border: 4px solid #e5e7eb; border-top-color: #ec4899; border-radius: 50%; animation: spin 1s linear infinite;"></div>
                    <h3 style="color: #1e293b; margin-top: 16px;">Loading Analytics...</h3>
                    <p style="color: #94a3b8;">Please wait while we fetch the data</p>
                </div>
            `;
        }
        if (dynamicContent) dynamicContent.style.display = 'none';
    } else {
        if (placeholder) {
            placeholder.innerHTML = `
                <i class="fas fa-chart-line" style="font-size: 48px; color: #94a3b8; margin-bottom: 16px; display: block;"></i>
                <h3 style="color: #1e293b;">Select filters and click "Load Analytics"</h3>
                <p style="color: #94a3b8;">Choose program, block, and year to view analytics</p>
            `;
        }
    }
};

window.populateAnalyticsIntakes = function() { return window.loadInstitutionAcademicFilterOptions?.(); };
window.fetchAllAnalyticsPages = async function(queryFactory, pageSize = 1000) {
    const rows = [];
    for (let from = 0; ; from += pageSize) {
        const { data, error } = await queryFactory().order('id', { ascending: true }).range(from, from + pageSize - 1);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < pageSize) break;
    }
    return rows;
};
// Isolate optional analytics panels so one secondary query/chart cannot blank
// the entire Academic Intelligence workspace. Core tenant-scoped KPIs remain visible.
window.runInstitutionAnalyticsPanel = async function(label, task) {
    try { return await task(); }
    catch (error) {
        console.error('[Institution Reports] ' + label + ' panel failed:', error);
        const targets = {
            'Subject table':'analyticsSubjectTableBody', 'Lecturer table':'analyticsLecturerTableBody',
            'Trend table':'analyticsTrendsTableBody', 'Exam details':'analyticsExamDetailsBody',
            'Progression table':'analyticsProgressionTableBody'
        };
        const target = document.getElementById(targets[label] || '');
        if (target) target.innerHTML = '<tr><td colspan="12" class="ia-empty">' + window.escapeHtml(error?.message || 'Data unavailable') + '</td></tr>';
        return null;
    }
};

// ============================================================
// LOAD ANALYTICS DATA - MAIN FUNCTION
// ============================================================

// Bound every analytics startup/data wait so a slow optional filter query or
// Supabase request cannot leave the marksheet spinner running indefinitely.
window.withInstitutionAnalyticsTimeout = function(task, timeoutMs, label) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error((label || 'Analytics request') + ' timed out after ' + Math.round(timeoutMs / 1000) + ' seconds. Please retry.')), timeoutMs);
    });
    return Promise.race([Promise.resolve().then(task), timeout]).finally(() => clearTimeout(timer));
};

window.showConsolidatedMarksheetError = function(message) {
    const loading = document.getElementById('consolidatedLoading');
    const table = document.getElementById('consolidatedMarksheetTable');
    const summary = document.getElementById('consolidatedSummary');
    if (table) table.style.display = 'none';
    if (summary) summary.style.display = 'none';
    if (!loading) return;
    loading.style.display = 'block';
    loading.replaceChildren();
    const wrap = document.createElement('div');
    wrap.style.cssText = 'padding:24px;text-align:center;color:#9f1239';
    const icon = document.createElement('i');
    icon.className = 'fa-solid fa-triangle-exclamation';
    icon.style.fontSize = '26px';
    const detail = document.createElement('p');
    detail.textContent = 'Consolidated marksheet could not load: ' + String(message || 'Unknown data error');
    detail.style.margin = '10px 0';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn-action';
    retry.textContent = 'Retry marksheet';
    retry.addEventListener('click', () => window.loadAnalyticsData?.());
    wrap.append(icon, detail, retry);
    loading.append(wrap);
};
window.waitForInstitutionAnalyticsContext = async function(timeoutMs = 15000) {
    const started = Date.now();
    while (!window.CampusInstitutionAdmin?.db || !String(window.CampusInstitutionAdmin?.institutionId || '').trim()) {
        if (Date.now() - started >= timeoutMs) {
            throw new Error('Institution database session is not ready. Please retry after the dashboard finishes loading.');
        }
        await new Promise(resolve => setTimeout(resolve, 150));
    }
    return window.CampusInstitutionAdmin;
};

window.loadAnalyticsData = async function() {
    const requestId = (window._analyticsLoadRequestId || 0) + 1;
    console.info('[IA Academic Analytics] loadAnalyticsData START', {requestId, institutionId:window.CampusInstitutionAdmin?.institutionId||null, clientAvailable:!!window.getInstitutionAnalyticsClient?.()});
    window._analyticsLoadRequestId = requestId;
    console.log('📊 Loading analytics data...');
    let analyticsLoadFailed = false;
    
    window.showAnalyticsLoading(true);
    try {
        // Wait for the verified institution-scoped Supabase client before
        // initializing filters. The previous early-return path could leave the
        // consolidated marksheet spinner on screen forever when navigation raced
        // the asynchronous institution bootstrap.
        await window.withInstitutionAnalyticsTimeout(
            () => window.waitForInstitutionAnalyticsContext(15000),
            16000,
            'Institution session initialization'
        );
        await window.withInstitutionAnalyticsTimeout(
            () => window.loadInstitutionAcademicFilterOptions(),
            12000,
            'Academic filter initialization'
        );
    } catch (filterError) {
        console.error('[Institution Reports] Could not initialize institution context / academic filters:', filterError);
        if (!window.getInstitutionAnalyticsClient?.() || !window.CampusInstitutionAdmin?.institutionId) {
            if (requestId === window._analyticsLoadRequestId) {
                window.showAnalyticsLoading(false);
                window.showConsolidatedMarksheetError(filterError?.message || 'Institution session is not ready.');
            }
            return;
        }
    }

    const program = document.getElementById('analytics_program_select')?.value || 'all';
    const year = document.getElementById('analytics_year_select')?.value || 'all';
    const studyYear = document.getElementById('analytics_study_year_select')?.value || 'all';
    const intake = document.getElementById('analytics_intake_select')?.value || 'all';
    const block = document.getElementById('analytics_block_select')?.value || 'all';
    const metric = document.getElementById('analytics_metric_select')?.value || 'overview';
    
const client = window.CampusInstitutionAdmin?.db || window.getInstitutionAnalyticsClient?.();
    if (!client || !window.CampusInstitutionAdmin?.institutionId) {
        const message = 'The verified institution database session is unavailable. Please retry.';
        console.error('[Institution Reports] ' + message);
        window.showAnalyticsLoading(false);
        window.showConsolidatedMarksheetError(message);
        return;
    }
    
    try {
        // 1. GET STUDENTS
        const selectedInstitutionId = String(window.CampusInstitutionAdmin?.institutionId || '').trim();
        // Fail closed: Institutional Admin analytics must never run without a verified tenant UUID.
        if (!selectedInstitutionId) throw new Error('Institution context is not ready. Please refresh and sign in again.');
        const buildStudentQuery = () => {
            let query = client.from('consolidated_user_profiles_table')
                .select('*').eq('role', 'student').in('status', ['approved', 'active'])
                .eq('institution_id', selectedInstitutionId);
            if (program !== 'all') {
                if (program === 'TVET') query = query.neq('program', 'KRCHN');
                else query = query.eq('program', program);
            }
            return query;
        };
        // Do not filter profiles by their CURRENT block or intake year.
        // Those fields can change as students progress; historical marks must
        // be selected by the academic year and block recorded on the marks.
        window.__iaAnalyticsLog?.('Fetching learner profiles',{institutionId:selectedInstitutionId,programme:program,intake,academicYear:year});
        const allStudents = await window.withInstitutionAnalyticsTimeout(
            () => window.fetchAllAnalyticsPages(buildStudentQuery),
            20000,
            'Learner records query'
        );
        window.__iaAnalyticsLog?.('Learner query completed',{rows:allStudents?.length||0,firstRowFields:allStudents?.[0]?Object.keys(allStudents[0]):[]});
        if (requestId !== window._analyticsLoadRequestId) return;
        // Intake is separate from academic year. Current block is never used to
        // decide which historical marks belong to a learner.
        const students = (allStudents || []).filter(student => {
            const monthRaw = String(student.intake_month || '').trim().toLowerCase();
            const monthAliases = {
                '01': 'january', 'jan': 'january', '1': 'january',
                '02': 'february', 'feb': 'february', '2': 'february',
                '03': 'march', 'mar': 'march', '3': 'march',
                '04': 'april', 'apr': 'april', '4': 'april',
                '05': 'may', '5': 'may',
                '06': 'june', 'jun': 'june', '6': 'june',
                '07': 'july', 'jul': 'july', '7': 'july',
                '08': 'august', 'aug': 'august', '8': 'august',
                '09': 'september', 'sep': 'september', 'sept': 'september', '9': 'september',
                '10': 'october', 'oct': 'october',
                '11': 'november', 'nov': 'november',
                '12': 'december', 'dec': 'december'
            };
            const month = monthAliases[monthRaw] || monthRaw;
            const intakeYearRaw = String(student.intake_year || '').trim();
            const intakeYearMatch = intakeYearRaw.match(/(?:19|20)\d{2}/);
            const intakeYear = intakeYearMatch ? intakeYearMatch[0] : intakeYearRaw;
            // Academic year selects the year of the MARKS, not the learner's
            // admission cohort. With "All intakes", retain every approved learner
            // in this institution/programme, including learners admitted after the
            // selected marks year. Only apply cohort filtering when an intake is
            // explicitly selected below.
            if (intake === 'all') return true;
            const [wantedYear, wantedMonthCode] = intake.split('-');
            if (wantedMonthCode === '00') return intakeYear === wantedYear;
            const wantedMonth = monthAliases[wantedMonthCode] || wantedMonthCode;
            return intakeYear === wantedYear && month === wantedMonth;
        });
        console.log(`👥 Found ${students.length} student profiles for programme/intake filters`);

        // 2. GET MARKS by recorded academic year and block.
        // Do not require a match against the student's current profile first:
        // doing so hides valid marks when a student's profile block/intake changes.
        const buildMarksQuery = () => {
            let query = client.from('student_marks').select('*')
                .eq('institution_id', selectedInstitutionId);
            if(year!=='all') query=query.eq('academic_year',year);
            if (block !== 'all') query = query.eq('block', block);
            if (program !== 'all' && program !== 'TVET') query = query.eq('program', program);
            if (program === 'TVET') query = query.neq('program', 'KRCHN');
            return query;
        };
        window.__iaAnalyticsLog?.('Fetching marks',{institutionId:selectedInstitutionId,academicYear:year,programme:program,block,intake});
        const marks = await window.withInstitutionAnalyticsTimeout(
            () => window.fetchAllAnalyticsPages(buildMarksQuery),
            25000,
            'Student marks query'
        );
        window.__iaAnalyticsLog?.('Marks query completed',{rows:marks?.length||0,firstRowFields:marks?.[0]?Object.keys(marks[0]):[]});
        if (requestId !== window._analyticsLoadRequestId) return;
        const eligibleMarks = (marks || []).filter(window.isAnalyticsMarkEligible);
        const cohortIdentifiers = new Set((students || []).flatMap(window.getAnalyticsStudentIdentifiers));
        const unitYearRows=window._institutionAcademicFilterCache?.unitYears||[];
        const normalizeUnit=value=>String(value||'').trim().toLowerCase();
        const unitYearMap=new Map();
        unitYearRows.forEach(unit=>{
            const key=[normalizeUnit(unit.program),normalizeUnit(unit.block),normalizeUnit(unit.unit_name)].join('|');
            if(unit.year!==null&&unit.year!==undefined)unitYearMap.set(key,Number(unit.year));
            if(unit.unit_code){const codeKey=[normalizeUnit(unit.program),normalizeUnit(unit.block),normalizeUnit(unit.unit_code)].join('|');if(unit.year!==null&&unit.year!==undefined)unitYearMap.set(codeKey,Number(unit.year));}
        });
        console.log(`📊 Found ${marks?.length || 0} marks records before cohort matching for academic year ${year}, block ${block}`);

        // 3. PROCESS DATA
        const filteredMarks = eligibleMarks.filter(mark => {
            // With All Intakes, the institution + programme + marks-year + period
            // filters are authoritative. Do not discard legitimate marks just
            // because a legacy learner profile uses a different identifier.
            if(intake!=='all'&&!window.getAnalyticsStudentIdentifiers(mark).some(id => cohortIdentifiers.has(id)))return false;
            if(studyYear==='all')return true;
            const key=[normalizeUnit(mark.program),normalizeUnit(mark.block),normalizeUnit(mark.subject_name)].join('|');
            return unitYearMap.get(key)===Number(studyYear);
        });
        // Match Super Admin's Academic Intelligence population: KPI totals and
        // performance charts represent learners with eligible marks in the selected
        // filters. Keep the complete approved cohort separately for pending/progression
        // views so learners without results are not lost from institutional follow-up.
        const markedStudentIdentifiers = new Set(filteredMarks.flatMap(mark => window.getAnalyticsStudentIdentifiers(mark)));
        const filteredStudents = (students || []).filter(student =>
            window.getAnalyticsStudentIdentifiers(student).some(id => markedStudentIdentifiers.has(id))
        );

        // Render the consolidated marksheet immediately after the two core datasets
        // are ready. Optional charts, historical panels and secondary tables must
        // never keep the marksheet spinner running if one of those panels is slow.
        window._analyticsStudents = students || [];
        window._analyticsMarks = filteredMarks || [];
        try {
            if (typeof window.renderConsolidatedMarksheet === 'function') {
                window.renderConsolidatedMarksheet();
            } else {
                throw new Error('Consolidated marksheet renderer is not available.');
            }
        } catch (marksheetError) {
            console.error('[Institution Reports] Consolidated marksheet render failed:', marksheetError);
            const marksheetLoading = document.getElementById('consolidatedLoading');
            if (marksheetLoading) {
                marksheetLoading.style.display = 'block';
                marksheetLoading.textContent = 'The consolidated marksheet could not be rendered: ' + (marksheetError?.message || 'Unknown error');
            }
        }
        const totalStudents = new Set(filteredMarks.map(mark =>
            String(mark.admission_number || mark.student_id || window.getAnalyticsStudentIdentifiers(mark)[0] || '').trim()
        ).filter(Boolean)).size;
        
        const totalSubjects = [...new Set(filteredMarks?.map(m => m.subject_name) || [])].length;
        
        // 4. CALCULATE STATISTICS — use the same mark-level pass/at-risk definitions
        // as Super Admin so both dashboards report comparable percentages and counts.
        let totalScore = 0, scoredCount = 0, passedCount = 0, atRiskCount = 0;
        let totalPoints = 0, aCount = 0, bCount = 0, cCount = 0, failCount = 0;
        filteredMarks.forEach(mark => {
            const score = window.getAnalyticsEffectiveScore(mark);
            if (score === null) return;
            const gradeInfo = window.getGradeInfo(score);
            totalScore += score; scoredCount++; totalPoints += gradeInfo.points;
            if (score>=window.CampusGrading.passMark(false)) passedCount++;
            else atRiskCount++;
            if (score>=window.CampusGrading.min(0,false)) aCount++; else if (score>=window.CampusGrading.min(1,false)) bCount++; else if (score>=window.CampusGrading.passMark(false)) cCount++; else failCount++;
        });
        
        const avgScore = scoredCount > 0 ? Math.round((totalScore / scoredCount) * 10) / 10 : null;
        const passRate = scoredCount > 0 ? Math.round((passedCount / scoredCount) * 100) : null;
        const avgPoints = scoredCount > 0 ? Math.round((totalPoints / scoredCount) * 10) / 10 : null;
        
        // 5. UPDATE STATS CARDS
        document.getElementById('analytics_total_students').textContent = totalStudents;
        document.getElementById('analytics_pass_rate').textContent = passRate === null ? '—' : passRate + '%';
        document.getElementById('analytics_avg_score').textContent = avgScore === null ? '—' : avgScore + '%';
        document.getElementById('analytics_active_subjects').textContent = totalSubjects;
        document.getElementById('analytics_at_risk').textContent = scoredCount === 0 ? '—' : atRiskCount;
        // A struggling unit is defined by the dashboard label: fewer than
        // 50% of its recorded, eligible scores meet the 60% pass threshold.
        const unitPerformance = new Map();
        filteredMarks.forEach(mark => {
            const score = window.getAnalyticsEffectiveScore(mark);
            if (score === null) return;
            const key = [String(mark.program || ''), String(mark.block || ''), String(mark.subject_name || '').trim().toLowerCase()].join('|');
            if (!unitPerformance.has(key)) unitPerformance.set(key, { count:0, passed:0 });
            const item = unitPerformance.get(key);
            item.count++;
            if (score>=window.CampusGrading.passMark(false)) item.passed++;
        });
        const failingUnits = [...unitPerformance.values()].filter(item => item.count && (item.passed / item.count) < 0.5).length;
        document.getElementById('analytics_failing_units').textContent = unitPerformance.size === 0 ? '—' : failingUnits;
        const blockPerformance = new Map();
        filteredMarks.forEach(mark => {
            const score = window.getAnalyticsEffectiveScore(mark);
            if (score === null || !mark.block) return;
            if (!blockPerformance.has(mark.block)) blockPerformance.set(mark.block, { total:0, count:0 });
            const item = blockPerformance.get(mark.block); item.total += score; item.count++;
        });
        const blockOrder = value => {
            const label = String(value || '').toLowerCase();
            if (label.includes('intro')) return 0;
            if (label.includes('final')) return 99;
            const match = label.match(/(?:block|term)\s*(\d+)/);
            return match ? Number(match[1]) : 50;
        };
        const orderedBlockAverages = [...blockPerformance.entries()].filter(([,item])=>item.count)
            .sort((a,b)=>blockOrder(a[0])-blockOrder(b[0])).map(([,item])=>item.total/item.count);
        const improvement = block === 'all' && program !== 'all' && orderedBlockAverages.length > 1
            ? orderedBlockAverages[orderedBlockAverages.length-1] - orderedBlockAverages[0] : null;
        document.getElementById('analytics_improvement').textContent = improvement === null
            ? '—' : (improvement > 0 ? '+' : '') + improvement.toFixed(1) + ' pp';
        
        // Calculate gender ratio
        const normalizeGender = value => {
            const gender = String(value || '').trim().toLowerCase();
            if (['female','f','woman','women'].includes(gender)) return 'female';
            if (['male','m','man','men'].includes(gender)) return 'male';
            return 'unknown';
        };
        const females = filteredStudents.filter(s => normalizeGender(s.gender) === 'female').length;
        const males = filteredStudents.filter(s => normalizeGender(s.gender) === 'male').length;
        const knownGenderCount = females + males;
        document.getElementById('analytics_gender_ratio').textContent = knownGenderCount
            ? `${females} : ${males}` : '—';
        
        // 6. UPDATE PROGRAM BADGE
        const programLabel = document.getElementById('analytics_program_label');
        if (programLabel) {
            if (program === 'all') programLabel.textContent = 'All Programs';
            else if (program === 'TVET') programLabel.textContent = 'TVET Programs';
            else programLabel.textContent = window.getProgramDisplayName(program) || program;
        }
        
        // 7. UPDATE TABLE HEADERS
        document.getElementById('analytics_student_count').textContent = totalStudents;
        document.getElementById('analytics_program_display').textContent = programLabel?.textContent || 'All Programs';
        document.getElementById('analytics_block_year_display').textContent = `${year} - ${block === 'all' ? 'All Blocks' : block}`;
        
        // 8. RENDER CHARTS
        await window.runInstitutionAnalyticsPanel('Grade distribution', () => window.renderGradeDistributionChart(filteredMarks));
        await window.runInstitutionAnalyticsPanel('Subject performance', () => window.renderSubjectPerformanceChart(filteredMarks));
        await window.runInstitutionAnalyticsPanel('Block performance', () => window.renderBlockPerformanceChart(filteredStudents, filteredMarks));
        await window.runInstitutionAnalyticsPanel('Programme comparison', () => window.renderProgramComparisonChart(filteredStudents, filteredMarks));
        await window.runInstitutionAnalyticsPanel('Unit ranking', () => window.renderUnitRankingChart(filteredMarks));
        await window.runInstitutionAnalyticsPanel('Gender distribution', () => window.renderGenderChart(filteredStudents, filteredMarks));
        await window.runInstitutionAnalyticsPanel('Exam type', () => window.renderExamTypeChart(filteredMarks));
        await window.runInstitutionAnalyticsPanel('Grade by exam', () => window.renderGradeByExamChart(filteredMarks));
        
        // 9. RENDER TABLES
        await window.runInstitutionAnalyticsPanel('Subject table', () => window.renderAnalyticsSubjectTable(filteredMarks, filteredStudents, program, block));
        await window.runInstitutionAnalyticsPanel('Lecturer table', () => window.renderAnalyticsLecturerTable(filteredMarks, program, block, year, selectedInstitutionId));
        if (requestId !== window._analyticsLoadRequestId) return;
        window.renderAnalyticsStudentTable(filteredStudents, filteredMarks);
        window.renderAnalyticsBlockTable(filteredStudents, filteredMarks, block);
        window.renderAnalyticsProgramTable(filteredStudents, filteredMarks);
        // Trend panel uses historical academic years for this same institution/cohort.
        // The main dashboard cards remain scoped to the selected academic year.
        const buildTrendMarksQuery = () => {
            let query = client.from('student_marks').select('*').eq('institution_id', selectedInstitutionId);
            if (block !== 'all') query = query.eq('block', block);
            if (program !== 'all' && program !== 'TVET') query = query.eq('program', program);
            if (program === 'TVET') query = query.neq('program', 'KRCHN');
            return query;
        };
        let trendRows = [];
        await window.runInstitutionAnalyticsPanel('Trend table', async () => {
            const allTrendMarks = await window.fetchAllAnalyticsPages(buildTrendMarksQuery);
            if (requestId !== window._analyticsLoadRequestId) return;
            trendRows = allTrendMarks.filter(window.isAnalyticsMarkEligible).filter(mark => {
                if (!window.getAnalyticsStudentIdentifiers(mark).some(id => cohortIdentifiers.has(id))) return false;
                const match = String(mark.academic_year || '').match(/(?:19|20)\d{2}/);
                return !match || Number(match[0]) <= Number(year);
            });
            window.renderAnalyticsTrendsTable(filteredStudents, trendRows);
        });
        await window.runInstitutionAnalyticsPanel('Exam details', () => window.renderAnalyticsExamDetails(filteredMarks, filteredStudents));
        
        // 10. RENDER NEW SECTIONS
        await window.runInstitutionAnalyticsPanel('Unit rankings', () => window.renderUnitRankings(filteredMarks, filteredStudents, program, block));
        await window.runInstitutionAnalyticsPanel('Top learners', () => window.renderTopStudents(filteredStudents, filteredMarks));
        await window.runInstitutionAnalyticsPanel('Learner support', () => window.renderWeakStudents(filteredStudents, filteredMarks));
        await window.runInstitutionAnalyticsPanel('Block summary', () => window.renderBlockFilterStats(filteredStudents, filteredMarks, block));
        await window.runInstitutionAnalyticsPanel('Assessment heatmap', () => window.renderDifficultyHeatmap(filteredMarks));
        // Progression must use all blocks for the selected academic year.
        // The selected block filter is for the other analytics panels only.
        // Fetch every page: Supabase commonly caps a single select response at 1,000 rows.
        // A single-page query can silently omit later learners' Block 4 results.
        await window.runInstitutionAnalyticsPanel('Progression table', async () => {
    const progressionMarks = [];
    const progressionPageSize = 1000;
    for (let from = 0; ; from += progressionPageSize) {
        let progressionQuery = client
            .from('student_marks')
            .select('*')
            .eq('academic_year', year)
            .eq('institution_id', selectedInstitutionId);
        if (program !== 'all' && program !== 'TVET') progressionQuery = progressionQuery.eq('program', program);
        if (program === 'TVET') progressionQuery = progressionQuery.neq('program', 'KRCHN');

        const { data: progressionPage, error: progressionError } = await progressionQuery
            .order('id', { ascending: true })
            .range(from, from + progressionPageSize - 1);
        if (progressionError) throw progressionError;
        if (requestId !== window._analyticsLoadRequestId) return;
        progressionMarks.push(...(progressionPage || []));
        if (!progressionPage || progressionPage.length < progressionPageSize) break;
    }

    const normalizeProgressionId = value => String(value ?? '').trim().toLowerCase();
    const progressionCohortIdentifiers = new Set((students || []).flatMap(student =>
        [student.admission_number, student.student_id, student.student_uuid, student.id]
            .map(normalizeProgressionId).filter(Boolean)
    ));
    const progressionRows = progressionMarks
        .filter(window.isAnalyticsMarkEligible)
        .filter(mark =>
            window.getAnalyticsStudentIdentifiers(mark).some(id => progressionCohortIdentifiers.has(id))
        );
    // Learner Progress should be limited to learners in the currently selected
    // analytics class/cohort (programme + intake + academic year/block filters).
    // Keep all-block marks only for calculating each learner's progression trend.
    // Pass the full selected programme/intake cohort, not only learners
    // who already have marks; learners without results must still be listed.
    await window.runInstitutionAnalyticsPanel('Progression table', () => window.renderProgressionTable(students || [], progressionRows));
    
        });
        // The consolidated marksheet was rendered as soon as the core cohort and marks finished loading.
        
        // 13. SHOW CONTENT
        const placeholder = document.getElementById('analyticsPlaceholder');
        const dynamicContent = document.getElementById('analyticsDynamicContent');
        if (placeholder) placeholder.style.display = 'none';
        if (dynamicContent) dynamicContent.style.display = 'block';
        window.applyAnalyticsMetricView(metric);
        
        window.__iaAnalyticsLog?.('LOAD SUCCESS',{requestId,institutionId:selectedInstitutionId,learnerCount:totalStudents,marksRows:filteredMarks.length,scoredCount,totalSubjects,passRate,avgScore});
        console.log('✅ Analytics loaded successfully');
        
    } catch (error) {
        if (requestId !== window._analyticsLoadRequestId) return;
        analyticsLoadFailed = true;
        window.__iaAnalyticsLog?.('LOAD FAILED',{requestId,message:error?.message,code:error?.code,details:error?.details,hint:error?.hint,institutionId:window.CampusInstitutionAdmin?.institutionId||null});
        console.error('❌ Error loading analytics:', error);
        const placeholder = document.getElementById('analyticsPlaceholder');
        const dynamicContent = document.getElementById('analyticsDynamicContent');
        if (dynamicContent) dynamicContent.style.display = 'none';
        if (placeholder) {
            placeholder.style.display = 'block';
            placeholder.innerHTML = '<div style="padding:34px 20px;text-align:center;color:#b91c1c"><h3>Analytics could not be loaded</h3><p>' + window.escapeHtml(error && error.message ? error.message : 'An unexpected data error occurred.') + '</p><button type="button" class="btn-action" onclick="refreshAnalytics()">Try again</button></div>';
        }
        const marksheetLoading = document.getElementById('consolidatedLoading');
        if (marksheetLoading && marksheetLoading.textContent.includes('Loading consolidated')) {
            window.showConsolidatedMarksheetError(error?.message || 'Please refresh and try again.');
        }
        if (typeof window.showNotification === 'function') window.showNotification('Error loading analytics: ' + error.message, 'error');
    } finally {
        if (requestId === window._analyticsLoadRequestId) {
            window.showAnalyticsLoading(false);
            // If the core loader failed before reaching the renderer, always
            // replace the endless spinner with a recoverable, actionable state.
            const marksheetLoading = document.getElementById('consolidatedLoading');
            if (analyticsLoadFailed && marksheetLoading && marksheetLoading.textContent.includes('Loading consolidated')) {
                window.showConsolidatedMarksheetError('Check the analytics error above, then retry.');
            }
        }
    }
};

// ============================================================
// RENDER GRADE DISTRIBUTION CHART
// ============================================================

window.renderGradeDistributionChart = function(marks) {
    const canvas = document.getElementById('analyticsGradeChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    if (window.analyticsChartInstances.gradeChart) {
        window.analyticsChartInstances.gradeChart.destroy();
        window.analyticsChartInstances.gradeChart = null;
    }
    
    const grades = { 'A': 0, 'B': 0, 'C': 0, 'FAIL': 0 };
    marks?.forEach(m => {
        const score = window.getAnalyticsEffectiveScore(m);
        if (score !== null) {
            if (score>=window.CampusGrading.min(0,false)) grades.A++;
            else if (score>=window.CampusGrading.min(1,false)) grades.B++;
            else if (score>=window.CampusGrading.passMark(false)) grades.C++;
            else grades.FAIL++;
        }
    });
    
    window.analyticsChartInstances.gradeChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['A (75-100)', 'B (65-74)', 'C (60-64)', 'FAIL (0-59)'],
            datasets: [{
                data: [grades.A, grades.B, grades.C, grades.FAIL],
                backgroundColor: ['#10b981', '#3b82f6', '#f59e0b', '#ef4444'],
                borderWidth: 2,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { padding: 10, usePointStyle: true } }
            }
        }
    });
};

// ============================================================
// RENDER SUBJECT PERFORMANCE CHART
// ============================================================

window.renderSubjectPerformanceChart = function(marks) {
    const canvas = document.getElementById('analyticsSubjectChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    if (window.analyticsChartInstances.subjectChart) {
        window.analyticsChartInstances.subjectChart.destroy();
        window.analyticsChartInstances.subjectChart = null;
    }
    
    const subjectData = {};
    marks?.forEach(m => {
        const subject = m.subject_name || 'Unknown';
        const score = window.getAnalyticsEffectiveScore(m);
        if (!subjectData[subject]) subjectData[subject] = { total: 0, count: 0, pass: 0 };
        if (score !== null) {
            subjectData[subject].total += score;
            subjectData[subject].count++;
            if (score>=window.CampusGrading.passMark(false)) subjectData[subject].pass++;
        }
    });
    
    const sorted = Object.keys(subjectData).sort();
    const labels = sorted.map(s => s.length > 15 ? s.substring(0, 15) + '...' : s);
    const avgScores = sorted.map(s => subjectData[s].count > 0 ? Math.round(subjectData[s].total / subjectData[s].count) : 0);
    const passRates = sorted.map(s => subjectData[s].count > 0 ? Math.round((subjectData[s].pass / subjectData[s].count) * 100) : 0);
    
    window.analyticsChartInstances.subjectChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                { label: 'Avg Score (%)', data: avgScores, backgroundColor: 'rgba(99,102,241,0.7)', borderColor: '#6366f1', borderWidth: 1, borderRadius: 4 },
                { label: 'Pass Rate (%)', data: passRates, backgroundColor: 'rgba(16,185,129,0.7)', borderColor: '#10b981', borderWidth: 1, borderRadius: 4 }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { padding: 10, usePointStyle: true } } },
            scales: { y: { beginAtZero: true, max: 100, ticks: { callback: v => v + '%' } } }
        }
    });
};

// ============================================================
// RENDER BLOCK PERFORMANCE CHART
// ============================================================

window.renderBlockPerformanceChart = function(students, marks) {
    const canvas = document.getElementById('analyticsBlockChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (window.analyticsChartInstances.blockChart) { window.analyticsChartInstances.blockChart.destroy(); window.analyticsChartInstances.blockChart = null; }
    const blockData = new Map();
    (marks || []).forEach(mark => {
        const block = String(mark.block || 'Unknown').trim();
        const score = window.getAnalyticsEffectiveScore(mark);
        if (score === null) return;
        if (!blockData.has(block)) blockData.set(block,{total:0,count:0,pass:0,learners:new Set()});
        const item=blockData.get(block); item.total+=score; item.count++; if(score>=window.CampusGrading.passMark(false))item.pass++;
        const learner=window.getAnalyticsStudentIdentifiers(mark)[0]; if(learner)item.learners.add(learner);
    });
    const order = value => { const label=String(value||'').toLowerCase(); if(label.includes('intro'))return 0; if(label.includes('final'))return 99; const match=label.match(/(?:block|term)\s*(\d+)/); return match?Number(match[1]):50; };
    const labels=[...blockData.keys()].sort((a,b)=>order(a)-order(b)||a.localeCompare(b));
    const avgScores=labels.map(label=>{const item=blockData.get(label);return item.count?Math.round(item.total/item.count):null;});
    const passRates=labels.map(label=>{const item=blockData.get(label);return item.count?Math.round(item.pass/item.count*100):null;});
    window.analyticsChartInstances.blockChart = new Chart(ctx,{type:'bar',data:{labels,datasets:[
        {label:'Avg Score (%)',data:avgScores,backgroundColor:'rgba(245,158,11,0.7)',borderColor:'#f59e0b',borderWidth:1,borderRadius:4},
        {label:'Pass Rate (%)',data:passRates,backgroundColor:'rgba(16,185,129,0.7)',borderColor:'#10b981',borderWidth:1,borderRadius:4}
    ]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{padding:10,usePointStyle:true}}},scales:{y:{beginAtZero:true,max:100,ticks:{callback:v=>v+'%'}}}}});
};
// ============================================================
// RENDER PROGRAM COMPARISON CHART
// ============================================================

window.renderProgramComparisonChart = function(students, marks) {
    const canvas = document.getElementById('analyticsProgramChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    if (window.analyticsChartInstances.programChart) {
        window.analyticsChartInstances.programChart.destroy();
        window.analyticsChartInstances.programChart = null;
    }
    
    const programData = {};
    students?.forEach(s => {
        const program = s.program || 'Unknown';
        if (!programData[program]) programData[program] = { total: 0, count: 0, pass: 0, students: 0 };
        programData[program].students++;
    });
    
    marks?.forEach(m => {
        const program = m.program || m.program_type || 'Unknown';
        const score = window.getAnalyticsEffectiveScore(m);
        if (programData[program] && score !== null) {
            programData[program].total += score;
            programData[program].count++;
            if (score>=window.CampusGrading.passMark(false)) programData[program].pass++;
        }
    });
    
    const sorted = Object.keys(programData).sort((a, b) => programData[b].students - programData[a].students).slice(0, 8);
    const labels = sorted.map(p => window.getProgramDisplayName(p) || p);
    const avgScores = sorted.map(p => programData[p].count > 0 ? Math.round(programData[p].total / programData[p].count) : null);
    const passRates = sorted.map(p => programData[p].count > 0 ? Math.round((programData[p].pass / programData[p].count) * 100) : null);
    
    window.analyticsChartInstances.programChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                { label: 'Avg Score (%)', data: avgScores, backgroundColor: 'rgba(139,92,246,0.7)', borderColor: '#8b5cf6', borderWidth: 1, borderRadius: 4 },
                { label: 'Pass Rate (%)', data: passRates, backgroundColor: 'rgba(16,185,129,0.7)', borderColor: '#10b981', borderWidth: 1, borderRadius: 4 }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { padding: 10, usePointStyle: true } } },
            scales: { y: { beginAtZero: true, max: 100, ticks: { callback: v => v + '%' } } }
        }
    });
};

// ============================================================
// RENDER UNIT RANKING CHART
// ============================================================

window.renderUnitRankingChart = function(marks) {
    const canvas = document.getElementById('analyticsUnitRankingChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (window.analyticsChartInstances.unitRankingChart) { window.analyticsChartInstances.unitRankingChart.destroy(); window.analyticsChartInstances.unitRankingChart = null; }
    const unitData = new Map();
    (marks || []).forEach(mark => {
        const name=String(mark.subject_name||'Unknown').trim(),program=String(mark.program||mark.program_type||'').trim(),block=String(mark.block||'').trim();
        const score=window.getAnalyticsEffectiveScore(mark); if(score===null)return;
        const key=[program.toLowerCase(),block.toLowerCase(),name.toLowerCase()].join('|');
        if(!unitData.has(key))unitData.set(key,{name,program,block,total:0,count:0,pass:0,learners:new Set()});
        const item=unitData.get(key);item.total+=score;item.count++;if(score>=window.CampusGrading.passMark(false))item.pass++;
        const learner=window.getAnalyticsStudentIdentifiers(mark)[0];if(learner)item.learners.add(learner);
    });
    const sorted=[...unitData.values()].map(item=>({...item,avg:Math.round(item.total/item.count),passRate:Math.round(item.pass/item.count*100)}))
        .sort((a,b)=>b.avg-a.avg||a.name.localeCompare(b.name)).slice(0,15);
    const labels=sorted.map(item=>{const label=[item.name,item.program,item.block].filter(Boolean).join(' · ');return label.length>28?label.slice(0,25)+'…':label;});
    const avgData=sorted.map(item=>item.avg),passData=sorted.map(item=>item.passRate);
    const colors=avgData.map(avg=>avg>=window.CampusGrading.min(0,false)?'rgba(16,185,129,0.8)':avg>=window.CampusGrading.min(1,false)?'rgba(59,130,246,0.8)':avg>=window.CampusGrading.passMark(false)?'rgba(245,158,11,0.8)':'rgba(239,68,68,0.8)');
    window.analyticsChartInstances.unitRankingChart=new Chart(ctx,{type:'bar',data:{labels,datasets:[
        {label:'Average Score (%)',data:avgData,backgroundColor:colors,borderColor:colors.map(color=>color.replace('0.8','1')),borderWidth:1,borderRadius:4},
        {label:'Pass Rate (%)',data:passData,backgroundColor:'rgba(139,92,246,0.5)',borderColor:'#8b5cf6',borderWidth:1,borderRadius:4}
    ]},options:{responsive:true,maintainAspectRatio:false,indexAxis:'y',plugins:{legend:{position:'top',labels:{padding:10,usePointStyle:true}}},scales:{x:{beginAtZero:true,max:100,ticks:{callback:value=>value+'%'}}}}});
};
// ============================================================
// RENDER GENDER CHART
// ============================================================

window.renderGenderChart = function(students, marks) {
    const canvas = document.getElementById('analyticsGenderChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (window.analyticsChartInstances.genderChart) { window.analyticsChartInstances.genderChart.destroy(); window.analyticsChartInstances.genderChart = null; }
    const totals={Male:0,Female:0},counts={Male:0,Female:0};
    (students||[]).forEach(student=>{
        const gender=String(student.gender||'').trim(); if(!Object.prototype.hasOwnProperty.call(totals,gender))return;
        const ids=new Set(window.getAnalyticsStudentIdentifiers(student));
        (marks||[]).filter(mark=>window.getAnalyticsStudentIdentifiers(mark).some(id=>ids.has(id))).forEach(mark=>{
            const score=window.getAnalyticsEffectiveScore(mark); if(score===null)return;
            totals[gender]+=score;counts[gender]++;
        });
    });
    const maleAvg=counts.Male?Math.round(totals.Male/counts.Male):null;
    const femaleAvg=counts.Female?Math.round(totals.Female/counts.Female):null;
    const gap=maleAvg===null||femaleAvg===null?null:Math.abs(maleAvg-femaleAvg);
    document.getElementById('genderFemaleAvg').textContent=femaleAvg===null?'—':femaleAvg+'%';
    document.getElementById('genderMaleAvg').textContent=maleAvg===null?'—':maleAvg+'%';
    document.getElementById('genderGap').textContent=gap===null?'—':gap+'%';
    window.analyticsChartInstances.genderChart=new Chart(ctx,{type:'bar',data:{labels:['Female','Male'],datasets:[{label:'Average Score (%)',data:[femaleAvg,maleAvg],backgroundColor:['rgba(236,72,153,0.7)','rgba(59,130,246,0.7)'],borderColor:['#ec4899','#3b82f6'],borderWidth:2,borderRadius:6}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,max:100,ticks:{callback:v=>v+'%'}}}}});
};
// ============================================================
// RENDER CAT VS EXAM CHART
// ============================================================

window.renderExamTypeChart = function(marks) {
    const canvas = document.getElementById('analyticsExamTypeChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    if (window.analyticsChartInstances.examTypeChart) {
        window.analyticsChartInstances.examTypeChart.destroy();
        window.analyticsChartInstances.examTypeChart = null;
    }
    
    let cat1Total = 0, cat1Count = 0, cat2Total = 0, cat2Count = 0, examTotal = 0, examCount = 0;
    const validAssessmentScore = value => value !== null && value !== undefined && String(value).trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
    marks?.forEach(m => {
        if (validAssessmentScore(m.cat1_score)) { cat1Total += Number(m.cat1_score); cat1Count++; }
        if (validAssessmentScore(m.cat2_score)) { cat2Total += Number(m.cat2_score); cat2Count++; }
        if (validAssessmentScore(m.exam_score)) { examTotal += Number(m.exam_score); examCount++; }
    });
    
    const cat1Avg = cat1Count > 0 ? Math.round(cat1Total / cat1Count) : null;
    const cat2Avg = cat2Count > 0 ? Math.round(cat2Total / cat2Count) : null;
    const examAvg = examCount > 0 ? Math.round(examTotal / examCount) : null;
    
    document.getElementById('analytics_cat_avg').textContent = cat1Avg === null ? '—' : cat1Avg + '%';
    document.getElementById('analytics_exam_avg').textContent = examAvg === null ? '—' : examAvg + '%';
    
    window.analyticsChartInstances.examTypeChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['CAT 1', 'CAT 2', 'Final Exam'],
            datasets: [{
                label: 'Average Score (%)',
                data: [cat1Avg, cat2Avg, examAvg],
                backgroundColor: ['rgba(245,158,11,0.7)', 'rgba(245,158,11,0.5)', 'rgba(139,92,246,0.7)'],
                borderColor: ['#f59e0b', '#f59e0b', '#8b5cf6'],
                borderWidth: 2,
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, max: 100, ticks: { callback: v => v + '%' } } }
        }
    });
};

// ============================================================
// RENDER GRADE BY EXAM CHART
// ============================================================

window.renderGradeByExamChart = function(marks) {
    const canvas = document.getElementById('analyticsGradeByExamChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    if (window.analyticsChartInstances.gradeByExamChart) {
        window.analyticsChartInstances.gradeByExamChart.destroy();
        window.analyticsChartInstances.gradeByExamChart = null;
    }
    
    const grades = { 'CAT1': { 'A': 0, 'B': 0, 'C': 0, 'FAIL': 0 }, 'CAT2': { 'A': 0, 'B': 0, 'C': 0, 'FAIL': 0 }, 'EXAM': { 'A': 0, 'B': 0, 'C': 0, 'FAIL': 0 } };
    
    marks?.forEach(m => {
        ['cat1_score', 'cat2_score', 'exam_score'].forEach((field, idx) => {
            const score = m[field] || 0;
            const key = ['CAT1', 'CAT2', 'EXAM'][idx];
            if (score !== null) {
                if (score>=window.CampusGrading.min(0,false)) grades[key].A++;
                else if (score>=window.CampusGrading.min(1,false)) grades[key].B++;
                else if (score>=window.CampusGrading.passMark(false)) grades[key].C++;
                else grades[key].FAIL++;
            }
        });
    });
    
    window.analyticsChartInstances.gradeByExamChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['A (75-100)', 'B (65-74)', 'C (60-64)', 'FAIL (0-59)'],
            datasets: [
                { label: 'CAT 1', data: [grades.CAT1.A, grades.CAT1.B, grades.CAT1.C, grades.CAT1.FAIL], backgroundColor: 'rgba(245,158,11,0.7)' },
                { label: 'CAT 2', data: [grades.CAT2.A, grades.CAT2.B, grades.CAT2.C, grades.CAT2.FAIL], backgroundColor: 'rgba(59,130,246,0.7)' },
                { label: 'Exam', data: [grades.EXAM.A, grades.EXAM.B, grades.EXAM.C, grades.EXAM.FAIL], backgroundColor: 'rgba(139,92,246,0.7)' }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { padding: 10, usePointStyle: true } } },
            scales: { y: { beginAtZero: true } }
        }
    });
};

// ============================================================
// RENDER DIFFICULTY HEATMAP
// ============================================================

window.renderDifficultyHeatmap = function(marks) {
    const container = document.getElementById('analytics_difficulty_heatmap');
    if (!container) return;
    
    const subjectData = {};
    marks?.forEach(m => {
        const subject = m.subject_name || 'Unknown';
        const score = window.getAnalyticsEffectiveScore(m);
        if (!subjectData[subject]) subjectData[subject] = { total: 0, count: 0 };
        if (score !== null) {
            subjectData[subject].total += score;
            subjectData[subject].count++;
        }
    });
    
    const sorted = Object.keys(subjectData)
        .map(s => ({
            name: s,
            avg: subjectData[s].count > 0 ? Math.round(subjectData[s].total / subjectData[s].count) : 0,
            count: subjectData[s].count
        }))
        .sort((a, b) => a.avg - b.avg);
    
    if (sorted.length === 0) {
        container.innerHTML = '<p style="color: #94a3b8; text-align: center; padding: 20px; grid-column: 1 / -1;">No data available</p>';
        return;
    }
    
    let html = '';
    sorted.forEach(item => {
        let color, label;
        if (item.avg>=window.CampusGrading.min(0,false)) { color = '#dcfce7'; label = '🟢 Easy'; }
        else if (item.avg>=window.CampusGrading.min(1,false)) { color = '#fef3c7'; label = '🟡 Medium'; }
        else if (item.avg>=window.CampusGrading.passMark(false)) { color = '#fed7aa'; label = '🟠 Moderate'; }
        else { color = '#fee2e2'; label = '🔴 Hard'; }
        
        const textColor = item.avg>=window.CampusGrading.min(0,false) ? '#166534' : item.avg>=window.CampusGrading.min(1,false) ? '#92400e' : item.avg>=window.CampusGrading.passMark(false) ? '#9a3412' : '#991b1b';
        
        html += `
            <div style="background: ${color}; border-radius: 8px; padding: 12px 16px; text-align: center; border: 1px solid ${textColor}33;">
                <div style="font-weight: 600; font-size: 13px; color: ${textColor};">${window.escapeHtml(item.name)}</div>
                <div style="font-size: 20px; font-weight: 700; color: ${textColor};">${item.avg}%</div>
                <div style="font-size: 11px; color: ${textColor}80;">${item.count} students • ${label}</div>
            </div>
        `;
    });
    
    container.innerHTML = html;
};

// ============================================================
// RENDER PROGRESSION TABLE
// ============================================================

window.renderProgressionTable = function(students, marks) {
    const tbody = document.getElementById('analytics_progression_body');
    if (!tbody) return;

    const normalizeIdentifier = value => String(value ?? '').trim().toLowerCase();
    const normalizeBlock = value => {
        const raw = String(value ?? '').trim().toLowerCase().normalize('NFKC')
            .replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (['introductory', 'introduction', 'intro'].includes(raw)) return 'Introductory';
        if (/^(fqe|final qualifying examination|final qualifying exam)$/.test(raw)) return 'FQE';
        if (/^(final|final block|final exam)$/.test(raw)) return 'FQE';
        const match = raw.match(/^(?:block\s*)?(\d+)$/);
        if (match) return 'Block ' + match[1];
        return String(value ?? '').trim();
    };
    const blockRank = value => {
        if (value === 'Introductory') return 0;
        if (value === 'FQE' || /^final$/i.test(value)) return 100;
        const match = String(value).match(/^Block (\d+)$/);
        return match ? Number(match[1]) : 50;
    };

    // Index every result row once by its possible learner identifiers. Keeping
    // row indices lets us match admission number/student ID without double-counting
    // the same result when a profile contains both identifiers.
    const records = [];
    const rowsByIdentifier = new Map();
    (marks || []).forEach(mark => {
        if (!mark || !window.isAnalyticsMarkEligible(mark)) return;
        const rawScore = window.getAnalyticsEffectiveScore(mark);
        // Null/blank means no result yet; numeric 0 is a real failing result and
        // must remain in the average denominator.
        if (rawScore === null || rawScore === undefined || String(rawScore).trim() === '') return;
        const score = Number(rawScore);
        if (!Number.isFinite(score) || score < 0 || score > 100) return;
        const block = normalizeBlock(mark.block);
        if (!block) return;
        const recordIndex = records.length;
        records.push({ score, block });
        const identifiers = [...new Set([
            mark.admission_number, mark.student_id, mark.student_uuid, mark.student_id_number
        ].map(normalizeIdentifier).filter(Boolean))];
        identifiers.forEach(identifier => {
            if (!rowsByIdentifier.has(identifier)) rowsByIdentifier.set(identifier, []);
            rowsByIdentifier.get(identifier).push(recordIndex);
        });
    });

    const learners = (students || []).filter(Boolean);
    const learnerData = learners.map(student => {
        const identifiers = [...new Set([
            student.admission_number, student.student_id, student.student_uuid, student.id
        ].map(normalizeIdentifier).filter(Boolean))];
        const recordIndices = new Set();
        identifiers.forEach(identifier => (rowsByIdentifier.get(identifier) || []).forEach(index => recordIndices.add(index)));
        const byBlock = new Map();
        let total = 0;
        let count = 0;
        recordIndices.forEach(index => {
            const record = records[index];
            if (!byBlock.has(record.block)) byBlock.set(record.block, { total: 0, count: 0 });
            const bucket = byBlock.get(record.block);
            bucket.total += record.score;
            bucket.count += 1;
            total += record.score;
            count += 1;
        });
        return { student, byBlock, average: count ? total / count : null, resultCount: count };
    });

    // Include all blocks present in the selected academic year, including Block 5,
    // Block 6 and FQE, rather than silently omitting later progression periods.
    const blockNames = [...new Set(records.map(record => record.block))]
        .sort((a, b) => blockRank(a) - blockRank(b) || a.localeCompare(b));
    const preferred = ['Introductory', 'Block 1', 'Block 2', 'Block 3', 'Block 4', 'Block 5', 'Block 6', 'FQE'];
    const orderedBlocks = [
        ...preferred.filter(block => blockNames.includes(block)),
        ...blockNames.filter(block => !preferred.includes(block))
    ];

    // Keep the header aligned with the dynamic block columns + overall average.
    const table = tbody.closest('table');
    const headerRow = table?.querySelector('thead tr');
    if (headerRow) {
        const nameHeader = headerRow.querySelector('th');
        const nameText = nameHeader?.textContent?.trim() || 'Learner';
        headerRow.innerHTML = '<th style="padding:10px 12px;text-align:left;">' + window.escapeHtml(nameText) + '</th>' +
            orderedBlocks.map(block => '<th style="padding:10px 12px;text-align:center;">' + window.escapeHtml(block) + ' Avg (%)</th>').join('') +
            '<th style="padding:10px 12px;text-align:center;">Overall Average (%)</th>' +
            '<th style="padding:10px 12px;text-align:center;">Trend</th>';
    }

    if (!learnerData.length) {
        const colCount = orderedBlocks.length + 3;
        tbody.innerHTML = '<tr><td colspan="' + colCount + '" style="padding:30px;text-align:center;color:#64748b;">No learners match the selected class filters.</td></tr>';
        return;
    }

    tbody.innerHTML = learnerData.map(({ student, byBlock, average, resultCount }) => {
        const blockAverages = orderedBlocks.map(block => {
            const entry = byBlock.get(block);
            return entry && entry.count ? entry.total / entry.count : null;
        });
        const observed = blockAverages.filter(value => value !== null);
        let trend = '—', trendColor = '#94a3b8';
        if (observed.length >= 2) {
            if (observed[observed.length - 1] > observed[0]) { trend = '↗ Improving'; trendColor = '#059669'; }
            else if (observed[observed.length - 1] < observed[0]) { trend = '↘ Declining'; trendColor = '#dc2626'; }
            else { trend = '→ Stable'; trendColor = '#b45309'; }
        }
        const blockCells = blockAverages.map(value => {
            if (value === null) return '<td style="padding:9px 10px;text-align:center;color:#94a3b8;">—</td>';
            const rounded = Math.round(value * 10) / 10;
            const color = rounded>=window.CampusGrading.passMark(false) ? '#059669' : '#dc2626';
            return '<td style="padding:9px 10px;text-align:center;font-weight:600;color:' + color + ';">' + rounded.toFixed(1) + '</td>';
        }).join('');
        const overall = average === null ? 'No published results' : (Math.round(average * 10) / 10).toFixed(1) + '%';
        const overallColor = average === null ? '#64748b' : average>=window.CampusGrading.passMark(false) ? '#059669' : '#dc2626';
        return '<tr style="border-bottom:1px solid #e5e7eb;">' +
            '<td style="padding:9px 10px;font-weight:500;">' + window.escapeHtml(student.full_name || student.name || student.admission_number || student.student_id || 'Unknown') + '</td>' +
            blockCells +
            '<td title="' + resultCount + ' published/approved result(s)" style="padding:9px 10px;text-align:center;font-weight:700;color:' + overallColor + ';">' + overall + '</td>' +
            '<td style="padding:9px 10px;text-align:center;font-weight:600;color:' + trendColor + ';">' + trend + '</td>' +
            '</tr>';
    }).join('');
};

// ============================================================
window.renderAnalyticsLecturerTable = async function(marks, program, block, year, institutionId) {
    const tbody = document.getElementById('analytics_lecturer_table_body');
    if (!tbody) return;
    const empty = message => { tbody.innerHTML = '<tr><td colspan="6" style="padding:30px;text-align:center;color:#64748b;">' + window.escapeHtml(message) + '</td></tr>'; };
    try {
        const client = window.getInstitutionAnalyticsClient?.();
        if (!client || !institutionId) throw new Error('Institution context is unavailable.');
        const buildAssignmentQuery = () => {
            let query = client.from('lecturer_subject_assignments')
                .select('id,lecturer_id,lecturer_name,subject_name,subject_code,block,program,academic_year,institution_id')
                .eq('institution_id', institutionId).eq('academic_year', String(year));
            if (program !== 'all' && program !== 'TVET') query = query.eq('program', program);
            if (program === 'TVET') query = query.neq('program', 'KRCHN');
            if (block !== 'all') query = query.eq('block', block);
            return query;
        };
        const assignments = await window.fetchAllAnalyticsPages(buildAssignmentQuery);
        const unique = [...new Map((assignments || []).filter(a=>a.lecturer_id&&a.subject_name).map(a=>[[String(a.lecturer_id),String(a.program||''),String(a.block||''),String(a.subject_name).trim().toLowerCase()].join('|'),a])).values()];
        if (!unique.length) { empty('No lecturer assignments were found for the selected academic filters.'); return; }
        const staffIds=[...new Set(unique.map(a=>String(a.lecturer_id)))];
        const {data: staff,error: staffError}=await client.from('staff_records').select('id,first_name,other_names,email,institution_id').eq('institution_id',institutionId).in('id',staffIds);
        if (staffError) console.warn('[Institution reports] Lecturer names could not be resolved:',staffError.message);
        const staffMap=new Map((staff||[]).map(person=>[String(person.id),person]));
        const norm=value=>String(value||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
        const aggregate=new Map();
        unique.forEach(assignment=>{
            const id=String(assignment.lecturer_id);
            if(!aggregate.has(id))aggregate.set(id,{name:'',units:new Set(),learnerScores:new Map()});
            const item=aggregate.get(id),person=staffMap.get(id);
            item.name=person?[person.first_name,person.other_names].filter(Boolean).join(' ').trim():(assignment.lecturer_name||item.name||'Lecturer');
            const unitKey=[norm(assignment.program),norm(assignment.block),norm(assignment.subject_name)].join('|');
            item.units.add(unitKey);
            const unitMarks=(marks||[]).filter(mark=>norm(mark.program||mark.program_type)===norm(assignment.program)&&norm(mark.block)===norm(assignment.block)&&norm(mark.subject_name)===norm(assignment.subject_name));
            const perLearner=new Map();
            unitMarks.forEach(mark=>{
                const score=window.getAnalyticsEffectiveScore(mark); if(score===null)return;
                const learner=window.getAnalyticsStudentIdentifiers(mark)[0]||norm(mark.student_name); if(!learner)return;
                if(!perLearner.has(learner))perLearner.set(learner,[]); perLearner.get(learner).push(score);
            });
            perLearner.forEach((scores,learner)=>{
                const average=scores.reduce((sum,value)=>sum+value,0)/scores.length;
                item.learnerScores.set(unitKey+'|'+learner,average);
            });
        });
        const rows=[...aggregate.values()].map(item=>{
            const scores=[...item.learnerScores.values()];
            const avg=scores.length?scores.reduce((sum,value)=>sum+value,0)/scores.length:null;
            const pass=scores.length?scores.filter(value=>value>=window.CampusGrading.passMark(false)).length/scores.length*100:null;
            const learners=new Set([...item.learnerScores.keys()].map(key=>key.slice(key.lastIndexOf('|')+1))).size;
            return {...item,avg,pass,learners};
        }).sort((a,b)=>(b.avg===null?-1:b.avg)-(a.avg===null?-1:a.avg)||a.name.localeCompare(b.name));
        tbody.innerHTML=rows.map(item=>{
            const color=item.avg===null?'#94a3b8':item.avg>=window.CampusGrading.min(0,false)?'#059669':item.avg>=window.CampusGrading.passMark(false)?'#2563eb':'#dc2626';
            const label=item.avg===null?'No published marks':item.avg>=window.CampusGrading.min(0,false)?'Strong':item.avg>=window.CampusGrading.passMark(false)?'Satisfactory':'Needs review';
            return '<tr style="border-bottom:1px solid #e5e7eb;">' +
                '<td style="padding:10px 12px;font-weight:600;">'+window.escapeHtml(item.name)+'</td>' +
                '<td style="padding:10px 12px;text-align:center;">'+item.units.size+'</td>' +
                '<td style="padding:10px 12px;text-align:center;">'+item.learners+'</td>' +
                '<td style="padding:10px 12px;text-align:center;font-weight:700;color:'+color+';">'+(item.avg===null?'—':item.avg.toFixed(1)+'%')+'</td>' +
                '<td style="padding:10px 12px;text-align:center;">'+(item.pass===null?'—':Math.round(item.pass)+'%')+'</td>' +
                '<td style="padding:10px 12px;text-align:center;color:'+color+';font-weight:600;">'+label+'</td></tr>';
        }).join('');
    } catch(error) {
        console.error('[Institution reports] Lecturer performance unavailable:',error);
        empty('Lecturer performance could not be loaded: '+(error.message||'Check lecturer assignments and permissions.'));
    }
};
// ============================================================
// RENDER ANALYTICS SUBJECT TABLE
// ============================================================

window.renderAnalyticsSubjectTable = async function(marks, students, program, block) {
    const tbody = document.getElementById('analytics_subject_table_body');
    if (!tbody) return;

    // Resolve display codes/names from the authoritative unit catalog.
    // Keep historical performance grouped by the block stored on the marks.
    const client = window.getInstitutionAnalyticsClient?.();
    const institutionId = String(window.CampusInstitutionAdmin?.institutionId || '').trim();
    let catalog = [];
    if (client && institutionId) {
        const { data, error } = await client
            .from('units_catalog')
            .select('unit_code, unit_name, program, block, status')
            .eq('institution_id', institutionId)
            .eq('status', 'active').limit(5000);
        if (error) console.warn('Could not load unit catalog for analytics:', error.message);
        else catalog = data || [];
    }

    const normalize = value => String(value || '')
        .normalize('NFKC')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/[‐‑‒–—]/g, '-');

    const subjects = new Map();
    (marks || []).forEach(m => {
        const subjectName = String(m.subject_name || '').trim();
        const key = [normalize(subjectName), normalize(m.program), normalize(m.block)].join('|');
        if (!subjects.has(key)) {
            subjects.set(key, {
                rawName: subjectName || 'Unknown unit',
                program: m.program || '',
                block: m.block || '',
                total: 0, scoredCount: 0, passCount: 0, learners: new Set(),
                aCount: 0, bCount: 0, cCount: 0, failCount: 0
            });
        }
        const item = subjects.get(key);
        // Marks may contain multiple assessment rows per learner; count each
        // learner once for the learner figure, while averages use scored rows.
        const learnerKey = m.admission_number || m.student_id || m.student_name;
        if (learnerKey) item.learners.add(String(learnerKey));
        const score = window.getAnalyticsEffectiveScore(m);
        if (score === null) return;
        item.total += score;
        item.scoredCount++;
        if (score>=window.CampusGrading.passMark(false)) item.passCount++;
        if (score>=window.CampusGrading.min(0,false)) item.aCount++;
        else if (score>=window.CampusGrading.min(1,false)) item.bCount++;
        else if (score>=window.CampusGrading.passMark(false)) item.cCount++;
        else item.failCount++;
    });

    const rows = [...subjects.values()].map(item => {
        // Match on normalized name and programme first; prefer a catalog row
        // whose block matches this historical mark group to avoid wrong codes
        // when a similar unit name exists in another block.
        const matches = catalog.filter(unit =>
            normalize(unit.unit_name) === normalize(item.rawName) &&
            (!item.program || !unit.program || normalize(unit.program) === normalize(item.program))
        );
        matches.sort((a, b) =>
            Number(normalize(b.block) === normalize(item.block)) -
            Number(normalize(a.block) === normalize(item.block))
        );
        const unit = matches[0];
        const avg = item.scoredCount ? Math.round(item.total / item.scoredCount * 10) / 10 : 0;
        const gradeInfo = window.getGradeInfo(item.scoredCount ? avg : null);
        return {
            code: unit?.unit_code || '—',
            name: unit?.unit_name || item.rawName,
            avg,
            learners: item.learners.size,
            scoredCount: item.scoredCount,
            passRate: item.scoredCount ? Math.round(item.passCount / item.scoredCount * 100) : 0,
            grade: gradeInfo.grade,
            points: gradeInfo.points,
            color: gradeInfo.color,
            status: item.scoredCount === 0 ? '⏳ No Scores' : avg>=window.CampusGrading.passMark(false) ? '✅ Passing' : '⚠️ At Risk',
            statusColor: item.scoredCount === 0 ? '#94a3b8' : avg>=window.CampusGrading.passMark(false) ? '#10b981' : '#ef4444',
            difficulty: item.scoredCount === 0 ? '—' : avg>=window.CampusGrading.min(0,false) ? '🟢 Easy' : avg>=window.CampusGrading.min(1,false) ? '🟡 Medium' : avg>=window.CampusGrading.passMark(false) ? '🟠 Moderate' : '🔴 Hard',
            block: item.block
        };
    }).sort((a, b) => b.avg - a.avg || a.name.localeCompare(b.name));

    if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="8" style="padding:40px;text-align:center;color:#94a3b8;">No unit data available for the selected filters</td></tr>';
        return;
    }

    tbody.innerHTML = rows.map(row => `
        <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:12px;font-weight:600;white-space:nowrap;">${window.escapeHtml(row.code)}</td>
            <td style="padding:12px;min-width:240px;">${window.escapeHtml(row.name)}</td>
            <td style="padding:12px;text-align:center;white-space:nowrap;">${row.learners} / ${row.scoredCount}</td>
            <td style="padding:12px;text-align:center;font-weight:600;">${row.scoredCount ? row.avg + '%' : '—'}</td>
            <td style="padding:12px;text-align:center;">${row.scoredCount ? row.passRate + '%' : '—'}</td>
            <td style="padding:12px;text-align:center;font-weight:700;color:${row.color};">${window.escapeHtml(row.grade)}</td>
            <td style="padding:12px;text-align:center;color:${row.statusColor};white-space:nowrap;">${row.status}</td>
            <td style="padding:12px;text-align:center;white-space:nowrap;">${row.difficulty}</td>
        </tr>
    `).join('');
};

// ============================================================
// ============================================================
// RENDER ANALYTICS STUDENT TABLE
// ============================================================

window.renderAnalyticsStudentTable = function(students, marks) {
    const tbody = document.getElementById('analytics_student_table_body');
    if (!tbody) return;
    
    if (!students || students.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="padding:40px;text-align:center;color:#94a3b8;">No learner data available</td></tr>';
        return;
    }
    
    const studentMarks = {};
    marks?.forEach(m => {
        const score = window.getAnalyticsEffectiveScore(m);
        if (score === null) return;
        window.getAnalyticsStudentIdentifiers(m).forEach(admission => {
            if (!studentMarks[admission]) studentMarks[admission] = { total: 0, count: 0 };
            studentMarks[admission].total += score;
            studentMarks[admission].count++;
        });
    });
    
    let html = '';
    students.forEach(student => {
        const marksData = window.getAnalyticsStudentIdentifiers(student).map(id => studentMarks[id]).find(Boolean) || { total: 0, count: 0 };
        const hasScores = marksData.count > 0;
        const avg = hasScores ? Math.round((marksData.total / marksData.count) * 10) / 10 : null;
        const gradeInfo = window.getGradeInfo(avg);
        const status = !hasScores ? '⏳ No Data' : avg>=window.CampusGrading.passMark(false) ? '✅ Passing' : '⚠️ At Risk';
        const statusColor = !hasScores ? '#94a3b8' : avg>=window.CampusGrading.passMark(false) ? '#10b981' : '#ef4444';
        const riskLevel = !hasScores ? '⚪ N/A' : avg>=window.CampusGrading.passMark(false) ? '🟢 Low' : avg >= 50 ? '🟡 Medium' : '🔴 High';
        const riskColor = !hasScores ? '#94a3b8' : avg>=window.CampusGrading.passMark(false) ? '#10b981' : avg >= 50 ? '#f59e0b' : '#ef4444';
        
        html += `
            <tr style="border-bottom:1px solid #e5e7eb;">
                <td style="padding:10px 12px;font-weight:500;">${window.escapeHtml(student.full_name || 'Unknown')}</td>
                <td style="padding:10px 12px;text-align:center;">${window.escapeHtml(student.admission_number || student.student_id || 'N/A')}</td>
                <td style="padding:10px 12px;text-align:center;">${window.escapeHtml(student.program || 'N/A')}</td>
                <td style="padding:10px 12px;text-align:center;">${window.escapeHtml(student.block || 'N/A')}</td>
                <td style="padding:10px 12px;text-align:center;font-weight:600;"> ${avg === null ? '—' : avg + '%'} </td>
                <td style="padding:10px 12px;text-align:center;font-weight:700;color:${gradeInfo.color};">${gradeInfo.grade}</td>
                <td style="padding:10px 12px;text-align:center;color:${statusColor};">${status}</td>
                <td style="padding:10px 12px;text-align:center;color:${riskColor};font-weight:600;">${riskLevel}</td>
            </tr>
        `;
    });
    
    tbody.innerHTML = html;
};

// ============================================================
// RENDER ANALYTICS BLOCK TABLE
// ============================================================

window.renderAnalyticsBlockTable = function(students, marks, selectedBlock) {
    const tbody = document.getElementById('analytics_block_table_body');
    if (!tbody) return;
    const data = new Map();
    (marks || []).forEach(mark => {
        const block = String(mark.block || 'Unknown').trim();
        const score = window.getAnalyticsEffectiveScore(mark);
        if (score === null) return;
        if (!data.has(block)) data.set(block, { learners:new Set(), total:0, count:0, passed:0, atRisk:0, topScore:-Infinity, topStudent:'N/A' });
        const item = data.get(block);
        const learner = window.getAnalyticsStudentIdentifiers(mark)[0] || String(mark.student_name || '').trim().toLowerCase();
        if (learner) item.learners.add(learner);
        item.total += score; item.count++;
        if (score>=window.CampusGrading.passMark(false)) item.passed++; else item.atRisk++;
        if (score > item.topScore) { item.topScore = score; item.topStudent = mark.student_name || mark.admission_number || mark.student_id || 'N/A'; }
    });
    const order = value => {
        const label = String(value || '').toLowerCase();
        if (label.includes('intro')) return 0;
        if (label.includes('final')) return 99;
        const match = label.match(/(?:block|term)\s*(\d+)/);
        return match ? Number(match[1]) : 50;
    };
    const rows = [...data.entries()].sort((a,b)=>order(a[0])-order(b[0]) || a[0].localeCompare(b[0]));
    if (!rows.length) { tbody.innerHTML = '<tr><td colspan="6" style="padding:40px;text-align:center;color:#94a3b8;">No scored results for the selected filters</td></tr>'; return; }
    tbody.innerHTML = rows.map(([block,item]) => {
        const avg = item.count ? Math.round(item.total/item.count*10)/10 : 0;
        const passRate = item.count ? Math.round(item.passed/item.count*100) : 0;
        return '<tr style="border-bottom:1px solid #e5e7eb;">' +
            '<td style="padding:10px 12px;font-weight:600;">'+window.escapeHtml(block)+'</td>' +
            '<td style="padding:10px 12px;text-align:center;">'+item.learners.size+'</td>' +
            '<td style="padding:10px 12px;text-align:center;font-weight:600;">'+avg+'%</td>' +
            '<td style="padding:10px 12px;text-align:center;font-weight:600;">'+passRate+'%</td>' +
            '<td style="padding:10px 12px;text-align:center;">'+window.escapeHtml(item.topStudent)+'</td>' +
            '<td style="padding:10px 12px;text-align:center;color:'+(item.atRisk?'#dc2626':'#10b981')+';">'+item.atRisk+'</td></tr>';
    }).join('');
};
// ============================================================
// RENDER ANALYTICS PROGRAM TABLE
// ============================================================

window.renderAnalyticsProgramTable = function(students, marks) {
    const tbody = document.getElementById('analytics_program_table_body');
    if (!tbody) return;
    
    const programData = {};
    students?.forEach(s => {
        const program = s.program || 'Unknown';
        if (!programData[program]) programData[program] = { total: 0, count: 0, pass: 0, students: 0 };
        programData[program].students++;
    });
    
    marks?.forEach(m => {
        const program = m.program || m.program_type || 'Unknown';
        const score = window.getAnalyticsEffectiveScore(m);
        if (programData[program] && score !== null) {
            programData[program].total += score;
            programData[program].count++;
            if (score>=window.CampusGrading.passMark(false)) programData[program].pass++;
        }
    });
    
    const sorted = Object.keys(programData).sort((a, b) => programData[b].students - programData[a].students);
    if (sorted.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="padding:40px;text-align:center;color:#94a3b8;">No programme data available</td></tr>';
        return;
    }
    
    let html = '';
    sorted.forEach(program => {
        const data = programData[program];
        const avg = data.count > 0 ? Math.round((data.total / data.count) * 10) / 10 : null;
        const passRate = data.count > 0 ? Math.round((data.pass / data.count) * 100) : null;
        const programType = program === 'KRCHN' ? 'KRCHN' : 'TVET';
        const level = program.startsWith('D') ? 'Diploma' : program.startsWith('C') ? 'Certificate' : program.startsWith('A') ? 'Artisan' : 'Other';
        const perfColor = avg === null ? '#94a3b8' : avg>=window.CampusGrading.passMark(false) ? '#10b981' : '#ef4444';
        
        html += `
            <tr style="border-bottom:1px solid #e5e7eb;">
                <td style="padding:10px 12px;font-weight:500;">${window.escapeHtml(window.getProgramDisplayName(program))}</td>
                <td style="padding:10px 12px;text-align:center;"><span style="background:${programType === 'KRCHN' ? '#dbeafe' : '#fef3c7'};padding:2px 10px;border-radius:12px;font-size:11px;">${programType}</span></td>
                <td style="padding:10px 12px;text-align:center;">${level}</td>
                <td style="padding:10px 12px;text-align:center;">${data.students}</td>
                <td style="padding:10px 12px;text-align:center;font-weight:600;color:${perfColor};" >${avg === null ? '—' : avg + '%'}</td>
                <td style="padding:10px 12px;text-align:center;font-weight:600;color:${perfColor};">${passRate === null ? '—' : passRate + '%'}</td>
                <td style="padding:10px 12px;text-align:center;">
                    <div style="height:6px;background:#e5e7eb;border-radius:4px;overflow:hidden;max-width:100px;margin:0 auto;">
                        <div style="width:${passRate === null ? 0 : passRate}%;height:100%;background:${perfColor};border-radius:4px;"></div>
                    </div>
                </td>
            </tr>
        `;
    });
    
    tbody.innerHTML = html;
};

// ============================================================
// RENDER ANALYTICS TRENDS TABLE
// ============================================================

window.renderAnalyticsTrendsTable = function(students, marks) {
    const tbody = document.getElementById('analytics_trends_table_body');
    if (!tbody) return;
    const yearData = new Map();
    (marks || []).forEach(mark => {
        const year = String(mark.academic_year || '').trim();
        const score = window.getAnalyticsEffectiveScore(mark);
        if (!year || score === null) return;
        if (!yearData.has(year)) yearData.set(year,{total:0,count:0,passed:0,learners:new Set()});
        const item=yearData.get(year); item.total+=score; item.count++; if(score>=window.CampusGrading.passMark(false))item.passed++;
        const learner=window.getAnalyticsStudentIdentifiers(mark)[0]; if(learner)item.learners.add(learner);
    });
        const yearNumber=value=>Number((String(value).match(/(?:19|20)\d{2}/)||[])[0]||0);
    const years=[...yearData.keys()].sort((a,b)=>yearNumber(a)-yearNumber(b));
    if(!years.length){tbody.innerHTML='<tr><td colspan="6" style="padding:40px;text-align:center;color:#94a3b8;">No scored academic-year data available</td></tr>';return;}
    let previous=null;
    tbody.innerHTML=years.map(year=>{
        const item=yearData.get(year),avg=item.total/item.count,pass=item.passed/item.count*100;
        const change=previous===null?null:avg-previous;
        const trend=change===null?'—':change>0?'↗ Improving':change<0?'↘ Declining':'→ Stable';
        const color=change===null?'#94a3b8':change>0?'#059669':change<0?'#dc2626':'#b45309';
        previous=avg;
        return '<tr style="border-bottom:1px solid #e5e7eb;">' +
          '<td style="padding:10px 12px;font-weight:600;">'+window.escapeHtml(year)+'</td>' +
          '<td style="padding:10px 12px;text-align:center;">'+item.learners.size+'</td>' +
          '<td style="padding:10px 12px;text-align:center;">'+item.count+'</td>' +
          '<td style="padding:10px 12px;text-align:center;font-weight:700;">'+avg.toFixed(1)+'%</td>' +
          '<td style="padding:10px 12px;text-align:center;">'+Math.round(pass)+'%</td>' +
          '<td style="padding:10px 12px;text-align:center;color:'+color+';font-weight:600;">'+trend+'</td></tr>';
    }).join('');
};
// ============================================================
// RENDER ANALYTICS EXAM DETAILS
// ============================================================

window.renderAnalyticsExamDetails = function(marks, students) {
    const tbody = document.getElementById('analytics_exam_details_body');
    if (!tbody) return;
    
    if (!marks || marks.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="padding:40px;text-align:center;color:#94a3b8;">No assessment data available</td></tr>';
        return;
    }
    
    let html = '';
    marks.slice(0, 20).forEach((m, index) => {
        const total = window.getAnalyticsEffectiveScore(m);
        const hasScore = total !== null;
        const gradeInfo = window.getGradeInfo(total);
        const status = !hasScore ? '⏳ Pending' : total>=window.CampusGrading.passMark(false) ? '✅ Pass' : '❌ Fail';
        const statusColor = !hasScore ? '#f59e0b' : total>=window.CampusGrading.passMark(false) ? '#10b981' : '#ef4444';
        html += `
            <tr style="border-bottom:1px solid #e5e7eb;">
                <td style="padding:10px 12px;">${index + 1}</td>
                <td style="padding:10px 12px;">${window.escapeHtml(m.subject_name || 'N/A')}</td>
                <td style="padding:10px 12px;">${window.escapeHtml(m.student_name || 'Unknown')}</td>
                <td style="padding:10px 12px;text-align:center;">${window.escapeHtml(m.block || 'N/A')}</td>
                <td style="padding:10px 12px;text-align:center;">${m.cat1_score ?? '-'}</td>
                <td style="padding:10px 12px;text-align:center;">${m.cat2_score ?? '-'}</td>
                <td style="padding:10px 12px;text-align:center;">${m.exam_score ?? '-'}</td>
                <td style="padding:10px 12px;text-align:center;font-weight:700;color:${statusColor};">${total === null ? '—' : total}</td>
                <td style="padding:10px 12px;text-align:center;font-weight:700;color:${gradeInfo.color};">${gradeInfo.grade}</td>
                <td style="padding:10px 12px;text-align:center;color:${statusColor};">${status}</td>
            </tr>
        `;
    });
    
    if (marks.length > 20) {
        html += `<tr><td colspan="10" style="padding:10px;text-align:center;color:#94a3b8;">... and ${marks.length - 20} more records</td></tr>`;
    }
    
    tbody.innerHTML = html;
};

// ============================================================
// RENDER UNIT RANKINGS TABLE
// ============================================================

window.renderUnitRankings = function(marks, students, program, block) {
    const container = document.getElementById('analytics_unit_rankings');
    if (!container) return;
    const unitData = new Map();
    (marks || []).forEach(mark => {
        const name=String(mark.subject_name||'Unknown').trim(),programCode=String(mark.program||mark.program_type||'').trim(),period=String(mark.block||'').trim();
        const score=window.getAnalyticsEffectiveScore(mark);if(score===null)return;
        const key=[programCode.toLowerCase(),period.toLowerCase(),name.toLowerCase()].join('|');
        if(!unitData.has(key))unitData.set(key,{name,program:programCode,block:period,total:0,count:0,pass:0,learners:new Set(),scores:[]});
        const item=unitData.get(key);item.total+=score;item.count++;item.scores.push(score);if(score>=window.CampusGrading.passMark(false))item.pass++;
        const learner=window.getAnalyticsStudentIdentifiers(mark)[0];if(learner)item.learners.add(learner);
    });
    const sorted=[...unitData.values()].map(item=>({...item,avg:Math.round(item.total/item.count*10)/10,passRate:Math.round(item.pass/item.count*100),highest:Math.max(...item.scores),lowest:Math.min(...item.scores)}))
        .sort((a,b)=>b.avg-a.avg||a.name.localeCompare(b.name));
    if(!sorted.length){container.innerHTML='<p style="color:#94a3b8;text-align:center;padding:20px;">No scored unit results are available for the selected filters.</p>';return;}
    let html='<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:13px;"><thead><tr style="background:linear-gradient(135deg,#4C1D95,#7c3aed);color:white;">' +
        '<th style="padding:10px 12px;text-align:left;">Rank</th><th style="padding:10px 12px;text-align:left;">Unit / Programme / Block</th><th style="padding:10px 12px;text-align:center;">Learners</th><th style="padding:10px 12px;text-align:center;">Avg Score</th><th style="padding:10px 12px;text-align:center;">Pass Rate</th><th style="padding:10px 12px;text-align:center;">Highest</th><th style="padding:10px 12px;text-align:center;">Lowest</th><th style="padding:10px 12px;text-align:center;">Performance</th></tr></thead><tbody>';
    sorted.slice(0,15).forEach((item,index)=>{
        const rank=index+1,medal=rank===1?'🥇':rank===2?'🥈':rank===3?'🥉':'#'+rank;
        const color=item.avg>=window.CampusGrading.min(0,false)?'#10b981':item.avg>=window.CampusGrading.min(1,false)?'#3b82f6':item.avg>=window.CampusGrading.passMark(false)?'#f59e0b':'#ef4444';
        const metadata=[item.program,item.block].filter(Boolean).join(' · ');
        const performance=item.avg>=window.CampusGrading.min(0,false)?'Distinction':item.avg>=window.CampusGrading.min(1,false)?'Credit':item.avg>=window.CampusGrading.passMark(false)?'Pass':'Fail';
        html+='<tr style="border-bottom:1px solid #e5e7eb;'+(index%2===0?'background:#f8fafc;':'')+'">' +
            '<td style="padding:10px 12px;font-weight:700;text-align:center;">'+medal+'</td>' +
            '<td style="padding:10px 12px;font-weight:500;">'+window.escapeHtml(item.name)+'<small style="display:block;color:#64748b;margin-top:3px;">'+window.escapeHtml(metadata)+'</small></td>' +
            '<td style="padding:10px 12px;text-align:center;">'+item.learners.size+'</td>' +
            '<td style="padding:10px 12px;text-align:center;font-weight:700;color:'+color+';">'+item.avg+'%</td>' +
            '<td style="padding:10px 12px;text-align:center;font-weight:600;">'+item.passRate+'%</td>' +
            '<td style="padding:10px 12px;text-align:center;color:#10b981;">'+item.highest+'%</td>' +
            '<td style="padding:10px 12px;text-align:center;color:#ef4444;">'+item.lowest+'%</td>' +
            '<td style="padding:10px 12px;text-align:center;color:'+color+';font-weight:600;">'+performance+'</td></tr>';
    });
    container.innerHTML=html+'</tbody></table></div>';
};
// ============================================================
// RENDER TOP STUDENTS
// ============================================================

window.renderTopStudents = function(students, marks, rankingMode) {
    const container = document.getElementById('analytics_top_students');
    if (!container) return;
    const mode = rankingMode || window._analyticsTopRankingMode || 'gpa';
    window._analyticsTopRankingMode = mode;

    // Build a shared aggregate under every known identifier, while each learner
    // reads only one aggregate. Pending marks are omitted; numeric zero is a failure.
    const studentAverages = {};
    (marks || []).filter(window.isAnalyticsMarkEligible).forEach(mark => {
        const score = window.getAnalyticsEffectiveScore(mark);
        if (score === null) return;
        const points = window.getGradeInfo(score).points;
        window.getAnalyticsStudentIdentifiers(mark).forEach(id => {
            if (!studentAverages[id]) studentAverages[id] = { total: 0, count: 0, scores: [], points: 0 };
            studentAverages[id].total += score;
            studentAverages[id].count += 1;
            studentAverages[id].scores.push(score);
            studentAverages[id].points += points;
        });
    });

    const seenStudents = new Set();
    const studentData = [];
    (students || []).forEach(student => {
        const ids = window.getAnalyticsStudentIdentifiers(student);
        const stableId = ids[0] || String(student.full_name || '');
        if (seenStudents.has(stableId)) return;
        seenStudents.add(stableId);
        const data = ids.map(id => studentAverages[id]).find(Boolean);
        if (!data || data.count === 0) return;
        const avg = Math.round((data.total / data.count) * 10) / 10;
        const avgPoints = Math.round((data.points / data.count) * 100) / 100;
        studentData.push({
            student, avg, avgPoints, count: data.count,
            highest: Math.max(...data.scores), lowest: Math.min(...data.scores)
        });
    });

    const ranked = [...studentData].sort((a, b) =>
        mode === 'average'
            ? b.avg - a.avg || b.avgPoints - a.avgPoints
            : b.avgPoints - a.avgPoints || b.avg - a.avg
    );
    const topStudents = ranked.slice(0, 10);
    const modeLabel = mode === 'average' ? 'Average Marks (%)' : 'Average Grade Points';
    const metricLabel = mode === 'average' ? 'Average' : 'Avg Points';
    if (topStudents.length === 0) {
        container.innerHTML = '<p style="color:#94a3b8;text-align:center;padding:20px;">No eligible published learner marks available</p>';
        return;
    }

    let html = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
        <button type="button" onclick="window.renderTopStudents(window._analyticsStudents || [], window._analyticsMarks || [], 'gpa')"
          aria-pressed="${mode === 'gpa'}"
          style="padding:9px 14px;border-radius:8px;border:1px solid ${mode === 'gpa' ? '#4f46e5' : '#cbd5e1'};background:${mode === 'gpa' ? '#4f46e5' : '#fff'};color:${mode === 'gpa' ? '#fff' : '#334155'};font-weight:600;cursor:pointer;">Rank by Grade Points</button>
        <button type="button" onclick="window.renderTopStudents(window._analyticsStudents || [], window._analyticsMarks || [], 'average')"
          aria-pressed="${mode === 'average'}"
          style="padding:9px 14px;border-radius:8px;border:1px solid ${mode === 'average' ? '#4f46e5' : '#cbd5e1'};background:${mode === 'average' ? '#4f46e5' : '#fff'};color:${mode === 'average' ? '#fff' : '#334155'};font-weight:600;cursor:pointer;">Rank by Average Marks</button>
        <span style="font-size:12px;color:#64748b;">Current ranking: ${modeLabel}</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;">`;
    topStudents.forEach((data, index) => {
        const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : String(index + 1);
        const scoreGrade = window.getGradeInfo(data.avg);
        const statusColor = scoreGrade.grade === 'A' ? '#10b981' : scoreGrade.grade === 'B' ? '#3b82f6' : scoreGrade.grade === 'C' ? '#f59e0b' : '#ef4444';
        const bgColor = index === 0 ? '#fef3c7' : index === 1 ? '#f0fdf4' : index === 2 ? '#eff6ff' : '#f8fafc';
        const borderColor = index === 0 ? '#f59e0b' : index === 1 ? '#10b981' : index === 2 ? '#3b82f6' : '#e5e7eb';
        const rankMetric = mode === 'average' ? `${data.avg}%` : data.avgPoints.toFixed(2);
        html += `
          <div style="background:${bgColor};border:2px solid ${borderColor};border-radius:12px;padding:16px;text-align:center;">
            <div style="font-size:28px;margin-bottom:8px;">${medal}</div>
            <div style="font-weight:700;font-size:15px;color:#1e293b;">${window.escapeHtml(data.student.full_name || 'Unknown')}</div>
            <div style="font-size:12px;color:#64748b;">${window.escapeHtml(data.student.admission_number || data.student.student_id || 'N/A')}</div>
            <div style="font-size:12px;color:#64748b;">${window.escapeHtml(data.student.program || 'N/A')}</div>
            <div style="margin-top:10px;display:flex;justify-content:center;gap:15px;flex-wrap:wrap;">
              <div><div style="font-size:11px;color:#94a3b8;">${metricLabel}</div><div style="font-size:20px;font-weight:700;color:${statusColor};">${rankMetric}</div></div>
              <div><div style="font-size:11px;color:#94a3b8;">Average Marks</div><div style="font-size:20px;font-weight:700;color:${statusColor};">${data.avg}%</div></div>
              <div><div style="font-size:11px;color:#94a3b8;">Grade</div><div style="font-size:20px;font-weight:700;color:${statusColor};">${scoreGrade.grade}</div></div>
            </div>
            <div style="font-size:11px;color:#94a3b8;margin-top:5px;">${data.count} marked units • Highest: ${data.highest}% • Lowest: ${data.lowest}%</div>
          </div>`;
    });
    html += '</div>';
    container.innerHTML = html;
};

// ============================================================
// RENDER WEAK STUDENTS
// ============================================================

window.renderWeakStudents = function(students, marks) {
    const container = document.getElementById('analytics_weak_students');
    if (!container) return;
    
    const studentAverages = {};
    marks?.forEach(m => {
        const score = window.getAnalyticsEffectiveScore(m);
        if (score === null) return;
        window.getAnalyticsStudentIdentifiers(m).forEach(admission => {
            if (!studentAverages[admission]) studentAverages[admission] = { total: 0, count: 0, scores: [] };
            studentAverages[admission].total += score;
            studentAverages[admission].count++;
            studentAverages[admission].scores.push(score);
        });
    });
    
    const studentData = [];
    students?.forEach(s => {
        const data = window.getAnalyticsStudentIdentifiers(s).map(id => studentAverages[id]).find(Boolean);
        if (data && data.count > 0) {
            const avg = Math.round((data.total / data.count) * 10) / 10;
            if (avg<window.CampusGrading.passMark(false)) {
                studentData.push({
                    student: s,
                    avg: avg,
                    count: data.count,
                    highest: data.scores.length > 0 ? Math.max(...data.scores) : 0,
                    lowest: data.scores.length > 0 ? Math.min(...data.scores) : 0
                });
            }
        }
    });
    
    const weakStudents = studentData.sort((a, b) => a.avg - b.avg);
    if (weakStudents.length === 0) {
        const hasPublishedScores = (marks || []).some(mark => window.getAnalyticsEffectiveScore(mark) !== null);
        container.innerHTML = hasPublishedScores
            ? '<div style="text-align:center;padding:20px;color:#10b981;"><i class="fas fa-check-circle" style="font-size:32px;display:block;margin-bottom:10px;"></i>No learners currently fall below the pass threshold in the published marks shown.</div>'
            : '<div style="text-align:center;padding:20px;color:#64748b;">No eligible published marks are available to assess learner risk.</div>';
        return;
    }
    
    let html = `
        <div style="overflow-x:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead>
                    <tr style="background:#dc2626;color:white;">
                        <th style="padding:10px 12px;text-align:left;">#</th>
                        <th style="padding:10px 12px;text-align:left;">Learner</th>
                        <th style="padding:10px 12px;text-align:left;">Admission</th>
                        <th style="padding:10px 12px;text-align:left;">Programme</th>
                        <th style="padding:10px 12px;text-align:center;">Avg Score</th>
                        <th style="padding:10px 12px;text-align:center;">Units</th>
                        <th style="padding:10px 12px;text-align:center;">Highest</th>
                        <th style="padding:10px 12px;text-align:center;">Lowest</th>
                        <th style="padding:10px 12px;text-align:center;">Status</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    weakStudents.slice(0, 20).forEach((data, index) => {
        const status = data.avg >= 50 ? '⚠️ At Risk' : '❌ Critical';
        const statusColor = data.avg >= 50 ? '#f59e0b' : '#dc2626';
        html += `
            <tr style="border-bottom:1px solid #e5e7eb;${index % 2 === 0 ? 'background:#fef2f2;' : ''}">
                <td style="padding:10px 12px;text-align:center;">${index + 1}</td>
                <td style="padding:10px 12px;font-weight:500;">${window.escapeHtml(data.student.full_name || 'Unknown')}</td>
                <td style="padding:10px 12px;">${window.escapeHtml(data.student.admission_number || data.student.student_id || 'N/A')}</td>
                <td style="padding:10px 12px;">${window.escapeHtml(data.student.program || 'N/A')}</td>
                <td style="padding:10px 12px;text-align:center;font-weight:700;color:${statusColor};">${data.avg}%</td>
                <td style="padding:10px 12px;text-align:center;">${data.count}</td>
                <td style="padding:10px 12px;text-align:center;color:#10b981;">${data.highest}%</td>
                <td style="padding:10px 12px;text-align:center;color:#dc2626;">${data.lowest}%</td>
                <td style="padding:10px 12px;text-align:center;color:${statusColor};font-weight:600;">${status}</td>
            </tr>
        `;
    });
    
    if (weakStudents.length > 20) {
        html += `<tr><td colspan="9" style="padding:10px;text-align:center;color:#94a3b8;">... and ${weakStudents.length - 20} more learners</td></tr>`;
    }
    
    html += `
                </tbody>
            </table>
        </div>
        <div style="margin-top:10px;font-size:12px;color:#94a3b8;text-align:right;">${weakStudents.length} learners need intervention</div>
    `;
    
    container.innerHTML = html;
};

// ============================================================
// RENDER BLOCK FILTER STATS
// ============================================================

window.renderBlockFilterStats = function(students, marks, selectedBlock) {
    const container = document.getElementById('analytics_block_filter_stats');
    if (!container) return;
    
    const blockStats = {};
    const blockOrder = ['Introductory', 'Block 1', 'Block 2', 'Block 3', 'Block 4', 'Block 5', 'Final'];
    blockOrder.forEach(b => blockStats[b] = { total: 0, avg: 0, pass: 0, fail: 0, pending: 0, totalScore: 0, scoredCount: 0 });
    
    students?.forEach(s => {
        const block = s.block || 'Unknown';
        if (blockStats[block]) blockStats[block].total++;
        else blockStats[block] = { total: 1, avg: 0, pass: 0, fail: 0, pending: 0, totalScore: 0, scoredCount: 0 };
    });
    
    marks?.forEach(m => {
        const block = m.block || 'Unknown';
        const score = window.getAnalyticsEffectiveScore(m);
        if (blockStats[block]) {
            if (score !== null) {
                blockStats[block].totalScore += score;
                blockStats[block].scoredCount++;
                if (score>=window.CampusGrading.passMark(false)) blockStats[block].pass++;
                else blockStats[block].fail++;
            } else {
                blockStats[block].pending++;
            }
        }
    });
    
    Object.keys(blockStats).forEach(block => {
        const data = blockStats[block];
        data.avg = data.scoredCount > 0 ? Math.round((data.totalScore / data.scoredCount) * 10) / 10 : 0;
    });
    
    const displayBlocks = selectedBlock !== 'all' ? [selectedBlock] : Object.keys(blockStats).filter(b => blockStats[b].total > 0);
    if (displayBlocks.length === 0) {
        container.innerHTML = '<p style="color:#94a3b8;text-align:center;padding:20px;">No stage data available</p>';
        return;
    }
    
    let html = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;">`;
    displayBlocks.forEach(block => {
        const data = blockStats[block];
        const statusColor = data.avg>=window.CampusGrading.passMark(false) ? '#10b981' : (data.avg > 0 ? '#dc2626' : '#f59e0b');
        const passRate = data.scoredCount > 0 ? Math.round((data.pass / data.scoredCount) * 100) : 0;
        html += `
            <div style="background:${data.avg>=window.CampusGrading.passMark(false) ? '#f0fdf4' : data.avg > 0 ? '#fef2f2' : '#fefce8'};border:2px solid ${statusColor};border-radius:12px;padding:16px;text-align:center;">
                <div style="font-weight:700;font-size:14px;color:#1e293b;">${block}</div>
                <div style="font-size:11px;color:#64748b;">${data.total} learners</div>
                <div style="font-size:24px;font-weight:700;color:${statusColor};margin:8px 0;">${data.avg}%</div>
                <div style="display:flex;justify-content:center;gap:15px;font-size:12px;">
                    <div><span style="color:#10b981;">✅ ${data.pass}</span></div>
                    <div><span style="color:#dc2626;">❌ ${data.fail}</span></div>
                    <div><span style="color:#f59e0b;">⏳ ${data.pending}</span></div>
                </div>
                <div style="font-size:11px;color:#94a3b8;margin-top:5px;">Pass Rate: ${passRate}%</div>
            </div>
        `;
    });
    html += '</div>';
    container.innerHTML = html;
};

// ============================================================
// TABLE SEARCH & FILTER
// ============================================================

window.filterAnalyticsTable = function() {
    const searchTerm = document.getElementById('analytics_table_search')?.value?.toLowerCase() || '';
    const statusFilter = document.getElementById('analytics_table_status_filter')?.value || 'all';
    
    // Filter subject table
    const subjectRows = document.querySelectorAll('#analytics_subject_table_body tr');
    let visibleCount = 0;
    subjectRows.forEach(row => {
        const text = row.textContent.toLowerCase();
        let show = true;
        if (searchTerm && !text.includes(searchTerm)) show = false;
        if (show && statusFilter !== 'all') {
            const statusCell = row.querySelector('td:nth-child(7)');
            if (statusCell) {
                const statusText = statusCell.textContent.toLowerCase();
                if (statusFilter === 'pass' && !statusText.includes('pass')) show = false;
                if (statusFilter === 'fail' && !statusText.includes('risk') && !statusText.includes('fail')) show = false;
                if (statusFilter === 'pending' && !statusText.includes('no data') && !statusText.includes('no scores') && !statusText.includes('pending')) show = false;
            }
        }
        row.style.display = show ? '' : 'none';
        if (show) visibleCount++;
    });
    
    document.getElementById('analytics_table_visible_count').textContent = visibleCount;
    
    // Also filter student table
    const studentRows = document.querySelectorAll('#analytics_student_table_body tr');
    studentRows.forEach(row => {
        const text = row.textContent.toLowerCase();
        let show = true;
        if (searchTerm && !text.includes(searchTerm)) show = false;
        if (show && statusFilter !== 'all') {
            const statusCell = row.querySelector('td:nth-child(7)');
            if (statusCell) {
                const statusText = statusCell.textContent.toLowerCase();
                if (statusFilter === 'pass' && !statusText.includes('pass')) show = false;
                if (statusFilter === 'fail' && !statusText.includes('risk') && !statusText.includes('fail')) show = false;
                if (statusFilter === 'pending' && !statusText.includes('no data') && !statusText.includes('no scores') && !statusText.includes('pending')) show = false;
            }
        }
        row.style.display = show ? '' : 'none';
    });
};

// ============================================================
// CONSOLIDATED MARKSHEET - RENDER (USES "UNITS" TERMINOLOGY)
// ============================================================

window.renderConsolidatedMarksheet = function() {
    const container = document.getElementById('consolidatedMarksheetContainer');
    const loading = document.getElementById('consolidatedLoading');
    const table = document.getElementById('consolidatedMarksheetTable');
    const tbody = document.getElementById('consolidatedMarksheetBody');
    const summary = document.getElementById('consolidatedSummary');
    
    if (!container || !tbody || !loading || !table || !summary) return;
    
    const students = Array.isArray(window._analyticsStudents) ? window._analyticsStudents : [];
    const marks = Array.isArray(window._analyticsMarks) ? window._analyticsMarks : [];
    
    // The tenant-scoped marks query is authoritative for the consolidated view.
    // Some legacy profiles carry a different student identifier than their marks;
    // retain those tenant-scoped mark rows rather than silently dropping learners.
    if (students.length === 0 && marks.length === 0) {
        loading.style.display = 'block';
        loading.innerHTML = '<div style="padding:24px;text-align:center;color:#64748b"><i class="fa-solid fa-inbox" style="font-size:26px"></i><p style="margin:10px 0 0">No approved results match these filters.</p><small>Change the programme, marks year, intake or academic period and refresh.</small></div>';
        table.style.display = 'none';
        summary.style.display = 'none';
        return;
    }
    
    // Get filter values
    const sortBy = document.getElementById('consolidated_sort')?.value || 'avg';
    const limit = document.getElementById('consolidated_limit')?.value || 'all';
    const searchTerm = document.getElementById('consolidated_search')?.value?.toLowerCase() || '';
    
    loading.style.display = 'none';
    table.style.display = 'table';
    
    // 1. Get all unique unit names - FIX DUPLICATES
    const unitSet = new Set();
    marks.forEach(m => {
        const unit = m.subject_name;
        if (unit && unit.trim() !== '') {
            const cleanUnit = unit.trim();
            unitSet.add(cleanUnit);
        }
    });
    const units = [...unitSet].sort();
    console.log('📚 Unique units found:', units.length);
    
    // 2. Build student data with all units
    const studentData = {};
    students.forEach(s => {
        const identifiers = window.getAnalyticsStudentIdentifiers(s);
        const record = identifiers.map(id => studentData[id]).find(Boolean) || {
            student: s, units: {}, total: 0, count: 0, passed: 0
        };
        identifiers.forEach(id => { studentData[id] = record; });
    });
    
    // 3. Populate marks per student; create a safe tenant-scoped fallback row
    // when a legacy profile cannot be joined by its current identifiers.
    // Apply deterministic ordering so a later corrected/retake row replaces
    // an older value for the same learner and unit.
    [...marks].sort((a,b)=>{
        const ta=Date.parse(a.updated_at||a.created_at||0)||0;
        const tb=Date.parse(b.updated_at||b.created_at||0)||0;
        return ta-tb;
    }).forEach(m => {
        const identifiers = window.getAnalyticsStudentIdentifiers(m);
        const unit = m.subject_name ? String(m.subject_name).trim() : '';
        const score = window.getAnalyticsEffectiveScore(m);
        let record = identifiers.map(id => studentData[id]).find(Boolean);
        if (!record && identifiers.length) {
            const fallbackStudent = {
                full_name: m.student_name || m.full_name || 'Learner record',
                student_id: m.student_id || '',
                admission_number: m.admission_number || '',
                program: m.program || ''
            };
            record = {student:fallbackStudent,units:{},total:0,count:0,passed:0};
            identifiers.forEach(id => { studentData[id] = record; });
        }
        if (record && unit && score !== null && unitSet.has(unit)) {
            const previous = record.units[unit];
            if (previous !== undefined) {
                record.total -= previous;
                record.count--;
                if (previous>=window.CampusGrading.passMark(false)) record.passed--;
            }
            record.units[unit] = score;
            record.total += score;
            record.count++;
            if (score>=window.CampusGrading.passMark(false)) record.passed++;
        }
    });
    
    // 4. Calculate averages and grades - FIX POINTS
    const consolidatedData = [...new Set(Object.values(studentData))].map(data => {
        const avg = data.count > 0 ? Math.round((data.total / data.count) * 10) / 10 : 0;
        const gradeInfo = window.getGradeInfo(data.count > 0 ? avg : null);
        
        // Fix: Ensure points are correct even if grade is N/A
        let points = gradeInfo.points;
        if (gradeInfo.grade === 'N/A' && avg > 0) {
            if (avg>=window.CampusGrading.min(0,false)) points = 4;
            else if (avg>=window.CampusGrading.min(1,false)) points = 3;
            else if (avg>=window.CampusGrading.passMark(false)) points = 2;
            else points = 0;
        }
        
        const passRate = data.count > 0 ? Math.round((data.passed / data.count) * 100) : 0;
        
        return {
            ...data,
            avg: avg,
            grade: gradeInfo.grade,
            points: points,
            gradeColor: gradeInfo.color,
            passRate: passRate,
            status: data.count === 0 ? '⏳ Pending' : (avg>=window.CampusGrading.passMark(false) ? '✅ Pass' : '❌ Fail'),
            statusColor: data.count === 0 ? '#f59e0b' : (avg>=window.CampusGrading.passMark(false) ? '#10b981' : '#ef4444')
        };
    });
    
    // 5. Filter by search term
    let filtered = consolidatedData;
    if (searchTerm) {
        filtered = filtered.filter(d => 
            String(d.student.full_name || d.student.name || d.student.student_name || '').toLowerCase().includes(searchTerm) ||
            String(d.student.student_id || '').toLowerCase().includes(searchTerm) ||
            String(d.student.admission_number || '').toLowerCase().includes(searchTerm)
        );
    }
    
    // 6. Sort
    filtered.sort((a, b) => {
        if (sortBy === 'name') return (a.student.full_name || '').localeCompare(b.student.full_name || '');
        if (sortBy === 'grade') return b.points - a.points;
        if (sortBy === 'points') return b.points - a.points;
        return b.avg - a.avg;
    });
    
    // 7. Apply limit
    if (limit !== 'all') {
        filtered = filtered.slice(0, parseInt(limit));
    }
    
    // 8. Build table headers with dynamic unit columns - FIXED HEADER
    const headerRow = document.querySelector('#consolidatedMarksheetTable thead tr');
    if (headerRow) {
        // STEP 1: Clear ALL columns except the first 3 (#, Adm No., Learner Name)
        while (headerRow.children.length > 3) {
            headerRow.removeChild(headerRow.lastChild);
        }
        
        // STEP 2: Add all unit columns (APPEND, not insertBefore)
        units.forEach(unit => {
            const th = document.createElement('th');
            th.style.cssText = 'padding: 4px 6px; text-align: center; background: #0a66c2; color: white; font-size: 9px; min-width: 50px; white-space: nowrap;';
            // Show full unit name with smaller font
            th.innerHTML = `${unit} <span style="font-size: 7px; opacity: 0.7;">(*/100)</span>`;
            th.title = unit;
            headerRow.appendChild(th);
        });
        
        // STEP 3: Add Total, Avg, Grade, Points, Status columns
        const fixedCols = ['Total', 'Avg', 'Grade', 'Points', 'Status'];
        fixedCols.forEach(col => {
            const th = document.createElement('th');
            th.style.cssText = 'padding: 4px 6px; text-align: center; background: #0a66c2; color: white; font-size: 10px; min-width: 50px;';
            th.textContent = col;
            headerRow.appendChild(th);
        });
    }
    
    // 9. Build table rows - FIXED to match headers
    if (filtered.length === 0) {
        const colCount = 3 + units.length + 5;
        tbody.innerHTML = '<tr><td colspan="' + colCount + '" style="padding:30px;text-align:center;color:#64748b">No learners match this search. Clear the search to see the full cohort.</td></tr>';
        summary.style.display = 'none';
        return;
    }
    
    let html = '';
    let totalAvgSum = 0;
    let scoredLearners = 0;
    let totalPassed = 0;
    let topPerformer = '-';
    let topScore = -Infinity;
    
    filtered.forEach((data, index) => {
        const student = data.student;
        const avg = data.avg;
        const grade = data.grade;
        const points = data.points;
        const status = data.status;
        const statusColor = data.statusColor;
        
        if (data.count > 0) {
            totalAvgSum += avg;
            scoredLearners++;
            if (avg > topScore) {
                topScore = avg;
                topPerformer = student.full_name || 'Unknown';
            }
            if (avg>=window.CampusGrading.passMark(false)) totalPassed++;
        }
        
        html += `<tr style="border-bottom: 1px solid #e5e7eb; ${index % 2 === 0 ? 'background: #f8fafc;' : ''}">`;
        html += `<td style="padding: 4px 6px; text-align: center; font-weight: 600; font-size: 11px;">${index + 1}</td>`;
        html += `<td style="padding: 4px 6px; text-align: center; font-size: 11px; font-weight: 500;">${window.escapeHtml(student.admission_number || student.student_id || 'N/A')}</td>`;
        html += `<td style="padding: 4px 6px; font-weight: 500; font-size: 12px; white-space: nowrap;">${window.escapeHtml(student.full_name || 'Unknown')}</td>`;
        
        // Unit scores - these now match the header order
        units.forEach(unit => {
            const score = data.units[unit];
            const displayScore = (score !== undefined && score !== null) ? score : '__';
            const isPass = score !== undefined && score !== null && score>=window.CampusGrading.passMark(false);
            const color = (score !== undefined && score !== null) ? (isPass ? '#10b981' : '#ef4444') : '#94a3b8';
            html += `<td style="padding: 4px 6px; text-align: center; font-weight: 600; color: ${color}; font-size: 12px;">${displayScore}</td>`;
        });
        
        // Total, Avg, Grade, Points, Status - these now match the header order
        html += `<td style="padding: 4px 6px; text-align: center; font-weight: 600; font-size: 12px;">${data.count ? data.total : '—'}</td>`;
        html += `<td style="padding: 4px 6px; text-align: center; font-weight: 700; color: ${data.gradeColor}; font-size: 12px;">${data.count ? avg + '%' : '—'}</td>`;
        html += `<td style="padding: 4px 6px; text-align: center; font-weight: 700; color: ${data.gradeColor}; font-size: 13px;">${grade}</td>`;
        html += `<td style="padding: 4px 6px; text-align: center; font-weight: 600; font-size: 12px;">${points}</td>`;
        html += `<td style="padding: 4px 6px; text-align: center; color: ${statusColor}; font-weight: 600; font-size: 11px;">${status}</td>`;
        html += `</tr>`;
    });
    
    tbody.innerHTML = html;
    
    // 10. Update summary
    const totalStudents = filtered.length;
    const avgAll = scoredLearners > 0 ? Math.round(totalAvgSum / scoredLearners * 10) / 10 : null;
    const passRateAll = scoredLearners > 0 ? Math.round((totalPassed / scoredLearners) * 100) : null;
    
    const totalCountEl = document.getElementById('consolidated_total_count');
    const avgScoreEl = document.getElementById('consolidated_avg_score');
    const passRateEl = document.getElementById('consolidated_pass_rate');
    const topPerformerEl = document.getElementById('consolidated_top_performer');
    if (totalCountEl) totalCountEl.textContent = totalStudents;
    if (avgScoreEl) avgScoreEl.textContent = avgAll === null ? '—' : avgAll + '%';
    if (passRateEl) passRateEl.textContent = passRateAll === null ? '—' : passRateAll + '%';
    if (topPerformerEl) topPerformerEl.textContent = topPerformer;
    summary.style.display = 'flex';
    loading.style.display = 'none';
    table.style.display = 'table';
    container.dataset.renderedAt = new Date().toISOString();
};
// ============================================================
// CONSOLIDATED MARKSHEET - EXPORT EXCEL
// ============================================================

window.exportConsolidatedMarksheet = function() {
    const table = document.getElementById('consolidatedMarksheetTable');
    if (!table) return;
    
    // Build CSV
    let csv = [];
    const rows = table.querySelectorAll('tr');
    rows.forEach(row => {
        const cells = row.querySelectorAll('th, td');
        const rowData = [];
        cells.forEach(cell => {
            let text = cell.textContent.trim();
            // Prevent spreadsheet formula execution when names or values begin with formula characters.
            if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
            if (/[,"\r\n]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
            rowData.push(text);
        });
        csv.push(rowData.join(','));
    });
    
    const csvContent = csv.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `consolidated_marksheet_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// ============================================================
// CONSOLIDATED MARKSHEET - PRINT
// ============================================================

window.printConsolidatedMarksheet = function() {
    const table = document.getElementById('consolidatedMarksheetTable');
    if (!table) return;
    
    const printWindow = window.open('', '_blank', 'width=1200,height=800');
    if (!printWindow) return;
    
    const styles = `
        <style>
            body { font-family: Arial, sans-serif; font-size: 11px; padding: 20px; }
            h2 { text-align: center; color: #1e293b; margin-bottom: 5px; }
            .subtitle { text-align: center; color: #64748b; font-size: 13px; margin-top: 0; margin-bottom: 20px; }
            table { width: 100%; border-collapse: collapse; }
            th { background: #0a66c2; color: white; padding: 6px 8px; text-align: center; font-size: 10px; }
            td { padding: 4px 6px; border-bottom: 1px solid #e5e7eb; text-align: center; }
            tr:nth-child(even) { background: #f8fafc; }
            .summary { margin-top: 15px; display: flex; justify-content: space-around; font-size: 13px; font-weight: 600; }
            .footer { margin-top: 20px; text-align: center; color: #94a3b8; font-size: 11px; border-top: 1px solid #e5e7eb; padding-top: 10px; }
        </style>
    `;
    
    const tableHTML = table.outerHTML;
    const summaryHTML = document.getElementById('consolidatedSummary')?.outerHTML || '';
    const institutionName = window.CampusInstitutionAdmin?.institution?.name || document.getElementById('iaTenantName')?.textContent || 'Institution';
    const programLabel = document.getElementById('analytics_program_label')?.textContent || 'All Programs';
    const year = document.getElementById('analytics_year_select')?.value || '2026';
    const block = document.getElementById('analytics_block_select')?.value || 'All';
    
    const html = `
        <!DOCTYPE html>
        <html>
        <head><title>Consolidated Marksheet</title>${styles}</head>
        <body>
            <h2>${window.escapeHtml(institutionName)}</h2>
            <div class="subtitle">Consolidated Marksheet • ${programLabel} • ${year} • ${block}</div>
            ${tableHTML}
            ${summaryHTML}
            <div class="footer">Generated on ${new Date().toLocaleString()}</div>
        </body>
        </html>
    `;
    
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
};

// ============================================================
// Keep a private, stable reference to this module's async loader. Other admin
// scripts may expose generic analytics globals; this tenant module must call its
// own implementation and never whichever function last wrote window.loadAnalyticsData.
window.__iaAcademicAnalyticsLoad = window.loadAnalyticsData;

// REFRESH ANALYTICS DATA
// ============================================================

window.refreshAnalytics = function() {
    console.log('🔄 Refreshing analytics...');
    return window.loadAnalyticsData();
};

// ============================================================
// ============================================================
// EXPORT DETAILED ANALYTICS REPORT (DIRECT PDF DOWNLOAD)
window.exportAnalyticsReport = async function() {
    const root = document.getElementById('analyticsDynamicContent');
    if (!root || root.style.display === 'none') { alert('Please load analytics first, then export the report.'); return; }
    if (window._analyticsPdfExportRunning) return;
    window._analyticsPdfExportRunning = true;
    const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
    const read = id => document.getElementById(id)?.textContent?.trim() || 'Not available';
    const selected = id => { const el = document.getElementById(id); return el?.selectedOptions?.[0]?.textContent?.trim() || el?.value || 'All'; };
    const now = new Date(), dateStamp = now.toISOString().slice(0,10);
    const institutionName = window.CampusInstitutionAdmin?.institution?.name || document.getElementById('iaTenantName')?.textContent || 'Institution';
    const program = read('analytics_program_label'), year = selected('analytics_year_select');
    const block = selected('analytics_block_select'), intake = selected('analytics_intake_select'), metric = selected('analytics_metric_select');
    const stats = [
        ['Total learners',read('analytics_total_students'),'Learners represented in the selected analytics view.'],
        ['Overall pass rate',read('analytics_pass_rate'),'Share of recorded results at or above the pass threshold.'],
        ['Average score',read('analytics_avg_score'),'Mean of eligible, approved or published scores included in the selected view.'],
        ['At-risk learners',read('analytics_at_risk'),'Learners whose average included score is below the 60% pass threshold.'],
        ['Units / subjects',read('analytics_active_subjects'),'Units represented in this dataset.'],
        ['Gender ratio (F : M)',read('analytics_gender_ratio'),'Based on gender information recorded in learner profiles.'],
        ['Failing units',read('analytics_failing_units'),'Units flagged below the pass threshold.'],
        ['Improvement indicator',read('analytics_improvement'),'Progress indicator shown by the dashboard, where available.']
    ];
    const statsHtml = stats.map(x => '<article class="stat"><b class="label">'+safe(x[0])+'</b><strong>'+safe(x[1])+'</strong><p>'+safe(x[2])+'</p></article>').join('');
    const titleFor = canvas => {
        const p = canvas.closest('.chart-card,.analytics-chart-card,.card,section,.chart-container') || canvas.parentElement;
        const h = p?.querySelector('h2,h3,h4,.card-title,.chart-title');
        return h?.textContent?.trim() || (canvas.getAttribute('aria-label') || canvas.id || 'Analytics chart').replace(/([A-Z])/g,' $1').replace(/^analytics\s*/i,'').replace(/Chart$/,' chart').trim();
    };
    const charts = Array.from(root.querySelectorAll('canvas')).map(canvas => {
        try {
            if (!canvas.width || !canvas.height) return '';
            const title = titleFor(canvas);
            return '<section class="section chart"><h2>'+safe(title)+'</h2><img alt="'+safe(title)+'" src="'+canvas.toDataURL('image/png')+'"><p class="note">How to read this visual: compare the displayed labels and values within the selected programme, year, block and intake. An unavailable chart is not evidence of a zero result.</p></section>';
        } catch (e) { return '<section class="section"><h2>'+safe(titleFor(canvas))+'</h2><p class="note">The chart could not be captured. Consult the related data table where available.</p></section>'; }
    }).filter(Boolean).join('');
    const tables = Array.from(root.querySelectorAll('table')).map((table,i) => {
        const p = table.closest('.card,section,.table-container,.analytics-table-card') || table.parentElement;
        const h = p?.querySelector('h2,h3,h4,.card-title,.table-title');
        const title = h?.textContent?.trim() || table.getAttribute('aria-label') || table.id || ('Detailed data table '+(i+1));
        const clone = table.cloneNode(true);
        clone.querySelectorAll('button,input,select,textarea,[aria-hidden="true"]').forEach(el=>el.remove());
        clone.querySelectorAll('[style]').forEach(el=>el.removeAttribute('style'));
        return '<section class="section table-section"><h2>'+safe(title)+'</h2><div class="table-wrap">'+clone.outerHTML+'</div><p class="note">Interpretation: use the column headings to compare learners or units. A dash or blank means no value is displayed and must not automatically be treated as zero. Verify source marks and publication status before taking academic action.</p></section>';
    }).join('');
    const css = " *{box-sizing:border-box}body{margin:0;background:#fff;color:#172033;font:10pt/1.45 Arial,Helvetica,sans-serif}.cover{background:#102a43;color:#fff;padding:26px 30px;border-bottom:5px solid #c6a84a}.eyebrow{font-size:8pt;letter-spacing:2px;text-transform:uppercase;color:#e3c66d;font-weight:bold}h1{font-size:25pt;margin:8px 0;color:#fff}.subtitle{color:#e2e8f0;margin:3px 0}.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:18px}.meta div{border:1px solid #ffffff44;padding:8px;background:#ffffff0d}.meta b{display:block;color:#e3c66d;font-size:7pt;text-transform:uppercase}.meta span{display:block;margin-top:3px;font-size:9pt;font-weight:bold;overflow-wrap:anywhere}.body{padding:20px 25px}.kicker{font-size:8pt;letter-spacing:1.5px;text-transform:uppercase;color:#9a7a22;font-weight:bold;margin-bottom:4px}h2{font-size:15pt;color:#102a43;border-bottom:2px solid #c6a84a;padding-bottom:7px;margin:0 0 12px}.intro{color:#475569;margin-bottom:15px}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0 18px}.stat{border:1px solid #dbe3ec;border-left:4px solid #0f766e;padding:9px;background:#f8fafc;break-inside:avoid}.label{display:block;font-size:7pt;color:#64748b;text-transform:uppercase}.stat strong{display:block;font-size:18pt;color:#102a43;margin:4px 0}.stat p,.note{font-size:8pt;color:#475569;margin:5px 0}.callout{border:1px solid #dbe3ec;border-left:4px solid #c6a84a;background:#fffbeb;padding:11px;margin:12px 0;break-inside:avoid}.section{margin:22px 0}.chart{break-inside:avoid}.chart img{display:block;width:100%;max-width:100%;max-height:155mm;object-fit:contain;margin:8px auto}.table-wrap{width:100%;overflow:visible}table{width:100%;border-collapse:collapse;font-size:7.5pt;table-layout:auto}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}th{background:#102a43!important;color:#fff!important;text-align:left}th,td{border:1px solid #d5dde7;padding:5px 6px;vertical-align:top;overflow-wrap:anywhere}tbody tr:nth-child(even){background:#f3f6fa}.guide{display:grid;grid-template-columns:repeat(2,1fr);gap:9px}.method{border:1px solid #dbe3ec;padding:10px;break-inside:avoid}.method h3{color:#102a43;margin:0 0 5px;font-size:10pt}.method p{margin:0;font-size:8.5pt}footer{border-top:2px solid #102a43;padding-top:9px;margin-top:25px;font-size:8pt;color:#64748b;display:flex;justify-content:space-between;gap:10px}@media print{@page{size:A4 landscape;margin:12mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.table-section{break-inside:auto}}";
    const report = document.createElement('div');
    report.id = 'institutionAnalyticsPdfReport';
    report.style.cssText = 'position:fixed;left:-20000px;top:0;width:1100px;background:#fff;z-index:-1;';
    report.innerHTML = '<style>'+css+'</style><header class="cover"><div class="eyebrow">Academic performance intelligence</div><h1>Detailed Marks Analysis Report</h1><p class="subtitle">'+safe(institutionName)+'</p><div class="meta"><div><b>Programme</b><span>'+safe(program)+'</span></div><div><b>Academic year</b><span>'+safe(year)+'</span></div><div><b>Block / term</b><span>'+safe(block)+'</span></div><div><b>Intake</b><span>'+safe(intake)+'</span></div><div><b>Selected metric</b><span>'+safe(metric)+'</span></div><div><b>Generated</b><span>'+safe(now.toLocaleString())+'</span></div><div><b>Scope</b><span>Current dashboard filters</span></div><div><b>Visuals included</b><span>'+root.querySelectorAll('canvas').length+' chart(s)</span></div></div></header><main class="body"><section class="section"><div class="kicker">Executive summary</div><h2>Key indicators and what they mean</h2><p class="intro">This report summarizes the analytics currently loaded in the Institutional Admin dashboard. Figures apply only to the programme, academic year, block/term and intake shown above. Review the charts, detailed tables and data-quality notes before making progression, resit or disciplinary decisions.</p><div class="stats">'+statsHtml+'</div><div class="callout"><b>Recommended reading order:</b> review the key indicators, inspect charts for patterns, use unit tables to locate subjects needing attention, then use learner-level tables for targeted follow-up. Verify unusual zeros, blanks, duplicate/test records and approval/publication status in the source records before acting.</div></section><section class="section"><div class="kicker">Visual analysis</div><h2>Charts and performance patterns</h2>'+(charts||'<p class="note">No chart canvases were available in the current dashboard view.</p>')+'</section>'+(tables||'<section class="section"><h2>Detailed tables</h2><p class="note">No analytics tables were rendered for the current selection.</p></section>')+'<section class="section"><div class="kicker">Reference</div><h2>Grading scale and interpretation guide</h2><table><thead><tr><th>Score range</th><th>Grade</th><th>Grade points</th><th>Interpretation</th></tr></thead><tbody><tr><td>75–100%</td><td>A</td><td>4</td><td>Distinction</td></tr><tr><td>65–74.99%</td><td>B</td><td>3</td><td>Credit</td></tr><tr><td>60–64.99%</td><td>C</td><td>2</td><td>Pass</td></tr><tr><td>0–59.99%</td><td>Fail</td><td>0</td><td>Fail</td></tr></tbody></table><div class="guide"><article class="method"><h3>Average score</h3><p>Mean of available recorded scores included in the current view. Check the filters and table heading to understand the population.</p></article><article class="method"><h3>Pass rate</h3><p>Share of included results at or above 60%, consistent with the scale shown here.</p></article><article class="method"><h3>Zero versus missing</h3><p>A recorded zero is a numeric score and may count as a failure. A blank or unavailable mark may be pending; verify before interpreting.</p></article><article class="method"><h3>Approval and publication</h3><p>Before communicating results, confirm the source mark is approved and published. Dashboard inclusion alone does not confirm release to learners.</p></article><article class="method"><h3>Risk and follow-up</h3><p>Use low averages and failed units to identify learners for review, academic support and possible resit planning. Apply college policy before decisions.</p></article><article class="method"><h3>Data-quality checks</h3><p>Investigate unusual zeros, very low scores, missing blocks, duplicate identities and incomplete unit sets. Averages may be misleading when learners have different unit sets.</p></article></div><p class="note">Limitations: this report reflects data and tables rendered when export was initiated. If a dashboard panel is unavailable or does not calculate a metric, this export cannot independently infer it. Blank values are not silently converted to zero.</p></section><footer><span>Confidential academic performance report · For authorised institutional use only</span><span>Generated '+safe(now.toLocaleString())+' · A4 landscape</span></footer></main>';
    document.body.appendChild(report);
    const busy = value => document.querySelectorAll('[onclick*="exportAnalyticsReport"],[data-export-analytics]').forEach(button=>{if(!button.dataset.originalText)button.dataset.originalText=button.textContent;button.disabled=value;button.textContent=value?'Preparing PDF…':button.dataset.originalText;});
    const loadLibrary = () => new Promise((resolve,reject)=>{if(window.html2pdf)return resolve();const script=document.createElement('script');script.src='https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';script.async=true;script.onload=()=>window.html2pdf?resolve():reject(new Error('PDF library did not initialize'));script.onerror=()=>reject(new Error('Could not load PDF generator'));document.head.appendChild(script);});
    busy(true);
    try {
        await loadLibrary();
        await window.html2pdf().set({margin:[10,10,12,10],filename:'Academic_Performance_Analysis_'+dateStamp+'.pdf',image:{type:'jpeg',quality:0.96},html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff',logging:false,windowWidth:1100},jsPDF:{unit:'mm',format:'a4',orientation:'landscape',compress:true},pagebreak:{mode:['css','legacy'],avoid:['.stat','.method','.chart','tr']}}).from(report).save();
    } catch(error) {
        console.error('PDF download failed:',error);
        const preview=window.open('','_blank');
        if(preview){preview.document.open();preview.document.write('<!doctype html><html><head><meta charset="utf-8"><title>NCHSM Detailed Marks Analysis</title><style>'+css+'body{padding:12px}.cover{margin-bottom:10px}@media print{body{padding:0}}</style></head><body><div style="padding:10px;background:#102a43;color:white;margin-bottom:12px">Automatic PDF download was unavailable. Select Print, then choose “Save as PDF”. <button onclick="window.print()">Print / Save as PDF</button></div>'+report.innerHTML+'</body></html>');preview.document.close();}
        else alert('PDF generation could not load. Enable pop-ups or allow the PDF library, then use Print → Save as PDF.');
    } finally { report.remove();busy(false);window._analyticsPdfExportRunning=false; }
};

// FILTER ANALYTICS BY PROGRAM
// ============================================================

window.filterAnalytics = function(program) {
    console.log('🔍 Filtering analytics by:', program);
    const select = document.getElementById('analytics_program_select');
    if (!select) return;
    const requested = String(program || 'all').trim().toLowerCase();
    const option = Array.from(select.options).find(item => item.value.toLowerCase() === requested);
    if (!option) {
        if (typeof window.showNotification === 'function') window.showNotification('That programme filter is not available.', 'warning');
        return;
    }
    select.value = option.value;
    window.updateTerminology().then(() => window.loadAnalyticsData());
    return;
};

// ============================================================
// UPDATE ANALYTICS METRIC
// ============================================================

window.applyAnalyticsMetricView = function(metric) {
    const views = {
        overview: ['section-charts','section-lecturer','section-stage','section-units','section-learners','section-topweak','section-progression','section-stage-summary','section-programmes','section-trends','section-assessment','section-consolidated'],
        units: ['section-charts','section-stage','section-units','section-assessment'],
        students: ['section-charts','section-learners','section-topweak','section-progression'],
        periods: ['section-charts','section-stage','section-stage-summary','section-progression'],
        programs: ['section-charts','section-programmes'],
        trends: ['section-charts','section-trends','section-progression'],
        lecturers: ['section-charts','section-lecturer']
    };
    const allowed = new Set(views[metric] || views.overview);
    [...new Set(Object.values(views).flat())].forEach(id => {
        const section = document.getElementById(id);
        if (section) section.hidden = !allowed.has(id);
    });
};

window.updateAnalyticsMetric = function() {
    const metric = document.getElementById('analytics_metric_select')?.value || 'overview';
    window.applyAnalyticsMetricView(metric);
};

// ============================================================
// EXPOSE FUNCTIONS TO GLOBAL SCOPE
// ============================================================

window.loadAnalyticsData = window.__iaAcademicAnalyticsLoad;
window.refreshAnalytics = window.refreshAnalytics;
window.exportAnalyticsReport = window.exportAnalyticsReport;
window.filterAnalytics = window.filterAnalytics;
window.updateAnalyticsMetric = window.updateAnalyticsMetric;
window.filterAnalyticsTable = window.filterAnalyticsTable;
window.updateTerminology = window.updateTerminology;
window.scrollToSection = window.scrollToSection;
window.getProgramDisplayName = window.getProgramDisplayName;
window.getGradeInfo = window.getGradeInfo;
window.calculateGrade = window.calculateGrade;
window.calculateGradePoints = window.calculateGradePoints;
window.escapeHtml = window.escapeHtml;
window.renderConsolidatedMarksheet = window.renderConsolidatedMarksheet;
window.exportConsolidatedMarksheet = window.exportConsolidatedMarksheet;
window.printConsolidatedMarksheet = window.printConsolidatedMarksheet;

console.log('[Institution Reports] Tenant-scoped analytics controller loaded.');
console.log('📊 Grading System: A(75-100)→4, B(65-74)→3, C(60-64)→2, FAIL(0-59)→0');
console.log('📊 Available functions:');
console.log('   - loadAnalyticsData()');
console.log('   - refreshAnalytics()');
console.log('   - exportAnalyticsReport()');
console.log('   - filterAnalytics(program)');
console.log('   - updateAnalyticsMetric()');
console.log('   - filterAnalyticsTable()');
console.log('   - updateTerminology()');
console.log('   - scrollToSection(sectionId)');
console.log('   - renderConsolidatedMarksheet()');
console.log('   - exportConsolidatedMarksheet()');
console.log('   - printConsolidatedMarksheet()');


// Academic Intelligence diagnostics for boot, interactions and data pipeline.
(function installInstitutionAnalyticsDiagnostics() {
    if (window.__institutionAnalyticsDiagnosticsInstalled) return;
    window.__institutionAnalyticsDiagnosticsInstalled = true;
    const log = (...args) => console.info('[IA Academic Analytics]', ...args);
    window.__iaAnalyticsLog = log;
    log('Diagnostics installed', {readyState:document.readyState, reportsViewFound:!!document.getElementById('view-reports'), refreshButtonFound:!!document.getElementById('iaAcademicAnalyticsRefresh'), exportButtonFound:!!document.getElementById('iaAcademicAnalyticsExport'), clientAvailable:!!window.getInstitutionAnalyticsClient?.(), institutionId:window.CampusInstitutionAdmin?.institutionId || null});
    window.addEventListener('error', e => console.error('[IA Academic Analytics] Uncaught browser error', {message:e.message,file:e.filename,line:e.lineno,column:e.colno,error:e.error}));
    window.addEventListener('unhandledrejection', e => console.error('[IA Academic Analytics] Unhandled promise rejection', e.reason));
    document.addEventListener('click', e => {
        const t=e.target?.closest?.('#view-reports button, #view-reports a, #iaAcademicAnalyticsRefresh, #iaAcademicAnalyticsExport');
        if(t) log('Click received',{id:t.id||null,text:(t.innerText||t.getAttribute('aria-label')||'').trim().slice(0,100),disabled:!!t.disabled,onclick:t.getAttribute('onclick'),reportsActive:document.getElementById('view-reports')?.classList.contains('active')});
    },true);
    document.addEventListener('change',e=>{const t=e.target?.closest?.('#analytics_program_select,#analytics_year_select,#analytics_intake_select,#analytics_block_select,#analytics_metric_select');if(t)log('Filter changed',{id:t.id,value:t.value});},true);
})();
// Institutional Admin entry point: delegated controls remain active if the
// reports view is re-rendered or the buttons are replaced after initialization.
(function bindInstitutionAdminReports() {
    const bind = () => {
        const reportsView = document.getElementById('view-reports');
        window.__iaAnalyticsLog?.('Binding report controls', {
            reportsViewFound: !!reportsView,
            refreshButtonFound: !!document.getElementById('iaAcademicAnalyticsRefresh'),
            exportButtonFound: !!document.getElementById('iaAcademicAnalyticsExport'),
            loadFunction: typeof window.loadAnalyticsData,
            refreshFunction: typeof window.refreshAnalytics,
            exportFunction: typeof window.exportAnalyticsReport
        });
        if (!reportsView || reportsView.dataset.analyticsDelegationBound === 'true') return;
        reportsView.dataset.analyticsDelegationBound = 'true';

        reportsView.addEventListener('click', async event => {
            const button = event.target.closest('#iaAcademicAnalyticsRefresh, #iaAcademicAnalyticsExport');
            if (button && reportsView.contains(button)) {
                event.preventDefault();
                event.stopPropagation();
                if (button.disabled) return;
                const isRefresh = button.id === 'iaAcademicAnalyticsRefresh';
                const action = isRefresh ? window.__iaAcademicAnalyticsLoad : window.exportAnalyticsReport;
                window.__iaAnalyticsLog?.('Header action handler entered', {
                    action: isRefresh ? 'refresh -> loadAnalyticsData' : 'export',
                    functionType: typeof action,
                    actionName: action?.name || null,
                    isTenantLoader: isRefresh && action === window.__iaAcademicAnalyticsLoad,
                    institutionId: window.CampusInstitutionAdmin?.institutionId || null
                });
                if (typeof action !== 'function') {
                    console.error('[IA Academic Analytics] Required action is not available on window', button.id);
                    return;
                }
                const originalLabel = button.innerHTML;
                button.disabled = true;
                button.setAttribute('aria-busy', 'true');
                if (!isRefresh) button.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Preparing report…';
                try {
                    window.__iaAnalyticsLog?.('Invoking action now', {action:isRefresh?'loadAnalyticsData':'exportAnalyticsReport'});
                    const actionResult = action.call(window);
                    window.__iaAnalyticsLog?.('Action returned', {action:isRefresh?'loadAnalyticsData':'exportAnalyticsReport', isPromise:!!actionResult && typeof actionResult.then === 'function'});
                    const result = await actionResult;
                    window.__iaAnalyticsLog?.('Header action completed', {action:isRefresh?'refresh':'export', resultType:typeof result, result});
                } catch (error) {
                    console.error('[IA Academic Analytics] Header action failed', {action:isRefresh?'refresh':'export',error});
                    window.showNotification?.('Academic analytics action failed: ' + (error?.message || 'Unknown error'), 'error');
                } finally {
                    button.disabled = false;
                    button.removeAttribute('aria-busy');
                    button.innerHTML = originalLabel;
                }
                return;
            }

            const jumpLink = event.target.closest('a[href^="#section-"]');
            if (jumpLink && reportsView.contains(jumpLink)) {
                const targetId = jumpLink.getAttribute('href')?.slice(1);
                if (targetId) {
                    event.preventDefault();
                    window.scrollToSection?.(targetId);
                }
            }
        });

        window.__iaAnalyticsLog?.('Report controls delegated successfully');
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, {once:true});
    else bind();

    const initializeFilters = async () => {
        if (!window.CampusInstitutionAdmin?.db || !window.CampusInstitutionAdmin?.institutionId) return;
        const yearSelect = document.getElementById('analytics_year_select');
        const currentYear = String(new Date().getFullYear());
        if (yearSelect && [...yearSelect.options].some(option => option.value === currentYear)) yearSelect.value = currentYear;
        try {
            await window.loadInstitutionAcademicFilterOptions?.();
            console.info('[Institution Reports] Academic filters initialized for institution', window.CampusInstitutionAdmin.institutionId);
            // A page can finish tenant boot with Marks Analytics already active.
            // In that case no later navigation event will occur to trigger the first load.
            if (document.getElementById('view-reports')?.classList.contains('active')) {
                await window.__iaAcademicAnalyticsLoad?.();
            }
        } catch (error) {
            console.error('[Institution Reports] Academic filter initialization failed:', error);
        }
    };
    if (window.CampusInstitutionAdmin?.db && window.CampusInstitutionAdmin?.institutionId) initializeFilters();
})();

// Register at script evaluation time, before institution-admin.js runs its
// DOMContentLoaded boot sequence and dispatches the readiness event.
window.addEventListener('campus:institution-context-ready', async () => {
    const yearSelect = document.getElementById('analytics_year_select');
    const currentYear = String(new Date().getFullYear());
    if (yearSelect && [...yearSelect.options].some(option => option.value === currentYear)) yearSelect.value = currentYear;
    try {
        await window.loadInstitutionAcademicFilterOptions?.();
        console.info('[Institution Reports] Academic filters initialized for institution', window.CampusInstitutionAdmin?.institutionId);
        // If Institutional Admin opens directly on Marks Analytics, do not wait
        // for a navigation click that has already happened during boot.
        if (document.getElementById('view-reports')?.classList.contains('active')) {
            await window.__iaAcademicAnalyticsLoad?.();
        }
    } catch (error) {
        console.error('[Institution Reports] Academic filter initialization failed:', error);
        const placeholder = document.getElementById('analyticsPlaceholder');
        if (placeholder) {
            placeholder.style.display = 'block';
            placeholder.textContent = 'Academic filters could not be loaded: ' + (error?.message || 'Please refresh and try again.');
        }
    }
});
