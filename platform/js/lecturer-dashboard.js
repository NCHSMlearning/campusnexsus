// ============================================
// js/lecturer-dashboard.js - COMPLETE UPGRADED VERSION WITH TVET SUPPORT
// ============================================
// NCHSM Lecturer Dashboard Module
// Features: Metrics, Charts, Top Students, Alerts, Progress, Activity, 
// Clinical Hours, Early Warning System, Attendance Deep Dive, Auto-refresh
// Supports both Nursing (KRCHN) and TVET programs
// ============================================

const LecturerDashboard = {
    // ─── STATE ───
    metrics: {
        totalStudents: 0,
        totalCourses: 0,
        atRiskStudents: 0,
        pendingAttendance: 0,
        examsDue: 0,
        unreadMessages: 0,
        avgPerformance: 0
    },
    attendanceMetrics: {
        today: 0,
        week: 0,
        month: 0,
        overall: 0,
        present: 0,
        absent: 0,
        pending: 0,
        lectureCount: 0,
        clinicalCount: 0,
        labCount: 0,
        campusCount: 0,
        hospitalCount: 0
    },
    clinicalMetrics: {
        percent: 0,
        completed: 0,
        required: 1500,
        onTrack: 0,
        atRisk: 0,
        critical: 0
    },
    riskMetrics: {
        high: 0,
        medium: 0,
        low: 0,
        students: []
    },
    chartInstances: {
        performance: null,
        distribution: null,
        trend: null
    },
    lecturerAssignmentId: null,
    lecturerUuid: null,
    assignedUnits: [],
    assignedStudents: [],
    isRefreshing: false,
    refreshInterval: null,
    currentProgram: null,
    isTVET: false,
    _chartsLoading: false,
    _initialized: false,

    // Student-dashboard-inspired reliability layer
    CACHE_DURATION: 120000,
    CACHE_MAX_AGE: 86400000,
    cacheKey: null,
    _assignedUnitsLoaded: false,
    _assignedStudentsLoaded: false,
    totalAssignedEnrollments: null,
    _refreshInProgress: false,
    liveClockInterval: null,

    // ─── SHARED DASHBOARD RELIABILITY HELPERS ───
    getAssignedStudentIdentifierMap() {
        const identifiers = new Map();
        (Array.isArray(this.assignedStudents) ? this.assignedStudents : []).forEach(student => {
            const canonical = String(student.user_id || student.id || student.student_id || student.admission_number || '').trim();
            if (!canonical) return;
            [student.user_id, student.id, student.student_id, student.admission_number]
                .map(value => String(value || '').trim())
                .filter(Boolean)
                .forEach(identifier => {
                    if (!identifiers.has(identifier)) identifiers.set(identifier, canonical);
                });
        });
        return identifiers;
    },

    // A mark can be keyed by Auth UUID or by the student's admission number.
    isMarkForAssignedRegistration(mark) {
        // Match the same key format used when assignedEnrollmentKeys are built.
        // Do not strip Roman numerals: units such as "Clinical Pharmacology II"
        // must keep matching their own registrations.
        const norm = value => String(value || '').trim().toLowerCase();
        const unitKey = norm(mark?.subject_name) + '|' + norm(mark?.block);
        const registered = this.assignedEnrollmentKeys || new Set();
        return [mark?.student_id, mark?.admission_number]
            .map(value => String(value || '').trim())
            .filter(Boolean)
            .some(id => registered.has(id + '|' + unitKey));
    },

    getSupabaseClient() {
        const candidates = [
            window.lecturerDB?.supabase,
            window.sb,
            window.supabaseClient,
            window.db?.supabase,
            window.NCHSMLogin?.supabase,
            window.supabase
        ];

        return candidates.find(client =>
            client &&
            typeof client.from === 'function' &&
            client.auth &&
            typeof client.auth.getSession === 'function'
        ) || null;
    },

    async withTimeout(promise, timeoutMs = 12000, label = 'Dashboard request') {
        let timeoutId;
        try {
            return await Promise.race([
                Promise.resolve(promise),
                new Promise((_, reject) => {
                    timeoutId = setTimeout(() => reject(new Error(label + ' timed out after ' + timeoutMs + 'ms')), timeoutMs);
                })
            ]);
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
        }
    },

    async runDashboardTask(task, timeoutMs = 10000, label = 'Dashboard section') {
        try {
            return await this.withTimeout(task(), timeoutMs, label);
        } catch (error) {
            console.warn('⚠️ ' + label + ' did not finish; continuing with the remaining dashboard sections:', error?.message || error);
            return null;
        }
    },

    async ensureSupabaseSession() {
        const client = this.getSupabaseClient();
        if (!client) throw new Error('Lecturer dashboard Supabase client is unavailable.');

        let lastError = null;
        for (let attempt = 0; attempt < 6; attempt++) {
            try {
                const result = await this.withTimeout(client.auth.getSession(), 8000, 'Supabase session check');
                if (result?.error) throw result.error;
                if (result?.data?.session?.user?.id) {
                    return { client, session: result.data.session };
                }
            } catch (error) {
                lastError = error;
            }
            await new Promise(resolve => setTimeout(resolve, 250));
        }

        throw lastError || new Error('No authenticated lecturer session is available.');
    },

    getKenyaNow() {
        return new Date(new Date().toLocaleString('en-US', {
            timeZone: 'Africa/Nairobi'
        }));
    },

    formatKenyaDate(date) {
        if (!date) return 'N/A';
        return new Date(date).toLocaleDateString('en-KE', {
            timeZone: 'Africa/Nairobi',
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric'
        });
    },

    formatKenyaTime(date, seconds = true) {
        return new Date(date || this.getKenyaNow()).toLocaleTimeString('en-KE', {
            timeZone: 'Africa/Nairobi',
            hour: '2-digit',
            minute: '2-digit',
            ...(seconds ? { second: '2-digit' } : {}),
            hour12: true
        });
    },

    updateTimeGreeting() {
        const now = new Date();
        // Determine the greeting using Kenya local time, independent of the
        // lecturer's device timezone.
        const hour = Number(new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Africa/Nairobi',
            hour: '2-digit',
            hourCycle: 'h23'
        }).format(now));

        let greeting = 'Good Morning';
        let emoji = '☀️';

        if (hour >= 12 && hour < 17) {
            greeting = 'Good Afternoon';
            emoji = '🌤️';
        } else if (hour >= 17 && hour < 21) {
            greeting = 'Good Evening';
            emoji = '🌅';
        } else if (hour >= 21 || hour < 5) {
            greeting = 'Good Night';
            emoji = '🌙';
        }

        const greetingEl = document.getElementById('lecturerGreetingText');
        const emojiEl = document.getElementById('lecturerGreetingEmoji');
        const daypartEl = document.getElementById('nrdDaypart');
        const clockEl = document.getElementById('nrdClock');
        const dateEl = document.getElementById('currentDateTime');
        const nameEl = document.getElementById('lecturerHeroName');

        if (greetingEl) greetingEl.textContent = greeting;
        if (emojiEl) emojiEl.textContent = '👋';
        if (daypartEl) daypartEl.textContent = emoji;
        if (clockEl) clockEl.textContent = this.formatKenyaTime(now, false);
        if (dateEl) {
            dateEl.textContent = now.toLocaleDateString('en-KE', {
                timeZone: 'Africa/Nairobi',
                weekday: 'long',
                day: 'numeric',
                month: 'short',
                year: 'numeric'
            });
        }

        const profile = window.lecturerDB?.getCurrentUserProfile?.();
        if (nameEl && profile?.full_name) nameEl.textContent = profile.full_name;

        return { greeting, emoji, now };
    },

    setCacheKey() {
        const profile = window.lecturerDB?.getCurrentUserProfile?.();
        const userId = profile?.user_id || this.lecturerUuid || this.lecturerAssignmentId;
        if (userId) this.cacheKey = `lecturer_dashboard_${userId}`;
        return this.cacheKey;
    },

    loadCachedSnapshot() {
        this.setCacheKey();
        if (!this.cacheKey) return false;

        try {
            const raw = localStorage.getItem(this.cacheKey);
            if (!raw) return false;
            const parsed = JSON.parse(raw);
            const age = Date.now() - Number(parsed.timestamp || 0);
            if (!parsed?.data || !Number.isFinite(age) || age < 0 || age > this.CACHE_MAX_AGE) return false;
            if (parsed.program && String(parsed.program).toLowerCase() !== String(this.getCurrentProgram()).toLowerCase()) return false;

            const data = parsed.data;
            if (data.metrics) this.metrics = { ...this.metrics, ...data.metrics };
            if (data.attendanceMetrics) this.attendanceMetrics = { ...this.attendanceMetrics, ...data.attendanceMetrics };
            if (data.clinicalMetrics) this.clinicalMetrics = { ...this.clinicalMetrics, ...data.clinicalMetrics };
            if (data.riskMetrics) this.riskMetrics = { ...this.riskMetrics, ...data.riskMetrics };
            if (Array.isArray(data.assignedUnits)) {
                this.assignedUnits = data.assignedUnits;
                this._assignedUnitsLoaded = data.assignedUnitsLoaded !== false;
            }
            if (Array.isArray(data.assignedStudents)) {
                this.assignedStudents = data.assignedStudents;
                this._assignedStudentsLoaded = data.assignedStudentsLoaded !== false;
            }
            if (data.totalAssignedEnrollments !== null && data.totalAssignedEnrollments !== undefined && Number.isFinite(Number(data.totalAssignedEnrollments))) this.totalAssignedEnrollments = Number(data.totalAssignedEnrollments);
            this.updateMetricCards();
            this.updateAttendanceMetricsUI();
            this.updateClinicalUI(this.clinicalMetrics.percent, this.clinicalMetrics.completed, this.clinicalMetrics.onTrack, this.clinicalMetrics.atRisk, this.clinicalMetrics.critical);
            this.updateRiskUI();
            this.updateWelcomeBanner();
            this.loadQuickStats();
            console.log('⚡ Cached lecturer dashboard displayed; live data is refreshing.');
            return true;
        } catch (error) {
            console.warn('Ignoring invalid lecturer dashboard cache:', error);
            return false;
        }
    },

    saveToCache() {
        this.setCacheKey();
        if (!this.cacheKey) return;

        try {
            localStorage.setItem(this.cacheKey, JSON.stringify({
                timestamp: Date.now(),
                program: this.getCurrentProgram(),
                data: {
                    metrics: this.metrics,
                    attendanceMetrics: this.attendanceMetrics,
                    clinicalMetrics: this.clinicalMetrics,
                    riskMetrics: this.riskMetrics,
                    assignedUnits: this.assignedUnits,
                    assignedStudents: this.assignedStudents,
                    assignedUnitsLoaded: this._assignedUnitsLoaded,
                    assignedStudentsLoaded: this._assignedStudentsLoaded,
                    totalAssignedEnrollments: this.totalAssignedEnrollments
                }
            }));
        } catch (error) {
            console.debug('Lecturer dashboard cache save skipped:', error.message);
        }
    },

    clearCache() {
        this.setCacheKey();
        if (this.cacheKey) localStorage.removeItem(this.cacheKey);
    },

    // ─── GET CURRENT PROGRAM ───
    getCurrentProgram() {
        try {
            const normalize = value => String(value || '').trim();
            const canonicalProgram = value => {
                const code = normalize(value);
                const key = code.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
                if (key === 'nursing' || key === 'nursing program' || key === 'nursing programme' ||
                    key === 'krchn nursing' || key === 'kenya registered community health nursing' ||
                    key === 'kenya registered community health nurse') return 'KRCHN';
                return code;
            };
            const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};

            if (window.CURRENT_PROGRAM) {
                this.currentProgram = canonicalProgram(window.CURRENT_PROGRAM);
                this.isTVET = this.currentProgram.toUpperCase() !== 'KRCHN';
            } else if (profile.program) {
                this.currentProgram = canonicalProgram(profile.program);
                this.isTVET = this.currentProgram.toUpperCase() !== 'KRCHN';
            } else if (this.currentProgram && this.currentProgram.toUpperCase() !== 'NURSING') {
                this.currentProgram = canonicalProgram(this.currentProgram);
                this.isTVET = this.currentProgram.toUpperCase() !== 'KRCHN';
            } else {
                const department = normalize(profile.department).toLowerCase();
                const stored = canonicalProgram(localStorage.getItem('lecturerProgram'));
                if (department === 'nursing' || department.includes('nursing')) {
                    this.currentProgram = 'KRCHN';
                    this.isTVET = false;
                } else if (stored && stored.toUpperCase() !== 'NURSING') {
                    this.currentProgram = stored;
                    this.isTVET = this.currentProgram.toUpperCase() !== 'KRCHN';
                } else if (department.includes('tvet')) {
                    this.currentProgram = stored || 'TVET';
                    this.isTVET = true;
                } else {
                    this.currentProgram = 'KRCHN';
                    this.isTVET = false;
                }
            }

            localStorage.setItem('lecturerProgram', this.currentProgram);
            localStorage.setItem('isTVET', JSON.stringify(this.isTVET));
            return this.currentProgram;
        } catch (error) {
            console.warn('[Lecturer Dashboard] Programme resolution failed:', error);
            this.currentProgram = 'KRCHN';
            this.isTVET = false;
            return 'KRCHN';
        }
    },

    // ─── GET PASSING THRESHOLD ───
    getPassingThreshold() {
        return this.isTVET ? 50 : 60;
    },

    // ─── GET GRADE FOR SCORE ───
    getGrade(score) {
        if (this.isTVET) {
            if (score >= 80) return { grade: 'A', points: 4.0, remarks: 'MASTERY', color: '#065f46' };
            if (score >= 65) return { grade: 'B', points: 3.0, remarks: 'PROFICIENT', color: '#1e40af' };
            if (score >= 50) return { grade: 'C', points: 2.0, remarks: 'COMPETENT', color: '#92400e' };
            return { grade: 'E', points: 0.0, remarks: 'NOT YET COMPETENT', color: '#991b1b' };
        } else {
            if (score >= 75) return { grade: 'A', points: 4.0, remarks: 'Distinction', color: '#065f46' };
            if (score >= 65) return { grade: 'B', points: 3.0, remarks: 'Credit', color: '#1e40af' };
            if (score >= 60) return { grade: 'C', points: 2.0, remarks: 'Pass', color: '#92400e' };
            return { grade: 'D', points: 0.0, remarks: 'Fail', color: '#991b1b' };
        }
    },

    // ─── GET GRADING REFERENCE ───
    getGradingReference() {
        if (this.isTVET) {
            return {
                name: 'TVET Competency-Based Grading',
                icon: '🔧',
                color: '#8b5cf6',
                passingScore: 50,
                grades: [
                    { grade: 'A', range: '80-100%', points: 4.0, remarks: 'MASTERY' },
                    { grade: 'B', range: '65-79%', points: 3.0, remarks: 'PROFICIENT' },
                    { grade: 'C', range: '50-64%', points: 2.0, remarks: 'COMPETENT' },
                    { grade: 'E', range: '0-49%', points: 0.0, remarks: 'NOT YET COMPETENT' }
                ]
            };
        } else {
            return {
                name: 'Nursing Grading System',
                icon: '🎓',
                color: '#4C1D95',
                passingScore: 60,
                grades: [
                    { grade: 'A', range: '75-100%', points: 4.0, remarks: 'Distinction' },
                    { grade: 'B', range: '65-74%', points: 3.0, remarks: 'Credit' },
                    { grade: 'C', range: '60-64%', points: 2.0, remarks: 'Pass' },
                    { grade: 'D', range: '0-59%', points: 0.0, remarks: 'Fail' }
                ]
            };
        }
    },

    // ─── NEXT CLASS / NEXT EXAM (STUDENT DASHBOARD-STYLE LOGIC) ───
    normalizePersonName(value) {
        return String(value || '')
            .toLowerCase()
            .replace(/\b(mr|mrs|ms|miss|dr|prof|madam|md|sir)\.?\b/g, ' ')
            .replace(/[^a-z0-9]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    },

    lecturerNameMatches(a, b) {
        const left = this.normalizePersonName(a);
        const right = this.normalizePersonName(b);
        if (!left || !right) return false;
        if (left === right || left.includes(right) || right.includes(left)) return true;

        const leftTokens = new Set(left.split(' ').filter(Boolean));
        const rightTokens = new Set(right.split(' ').filter(Boolean));
        const shared = [...leftTokens].filter(token => rightTokens.has(token));
        const meaningfulLeft = [...leftTokens].filter(t => t.length > 2);
        const meaningfulRight = [...rightTokens].filter(t => t.length > 2);

        // Handles records such as "Mr. Kevin Matoka" vs "Kevin matoka Tiong'i".
        return shared.length >= 2 ||
            (meaningfulLeft.length === 1 && meaningfulRight.includes(meaningfulLeft[0]));
    },

    normalizeUnitName(value) {
        return String(value || '')
            .toLowerCase()
            .replace(/&/g, ' and ')
            .replace(/[^a-z0-9]+/g, ' ')
            .replace(/\b(ii|iii|iv|v|vi|i)\b/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    },

    unitNamesMatch(a, b) {
        const left = this.normalizeUnitName(a);
        const right = this.normalizeUnitName(b);
        if (!left || !right) return false;
        if (left === right || left.includes(right) || right.includes(left)) return true;

        const leftTokens = left.split(' ').filter(t => t.length > 2);
        const rightTokens = new Set(right.split(' ').filter(t => t.length > 2));
        const shared = leftTokens.filter(t => rightTokens.has(t));
        const ratio = shared.length / Math.max(1, Math.min(leftTokens.length, rightTokens.size));
        return shared.length >= 2 && ratio >= 0.6;
    },

    async loadNextClassAndExam() {
        const supabase = this.getSupabaseClient();
        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value == null || value === '' ? '—' : String(value);
        };
        const setHidden = (id, hidden) => {
            const el = document.getElementById(id);
            if (el) el.hidden = !!hidden;
        };
        if (!supabase) {
            setText('nrdNextClassName', 'Timetable unavailable');
            setText('nrdNextClassUnit', 'The database connection is not ready. Refresh to retry.');
            setText('nrdNextExamName', 'Examination data unavailable');
            setText('nrdNextExamMeta', 'The database connection is not ready. Refresh to retry.');
            return;
        }

        const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
        const lecturerName = profile.full_name || profile.name || '';
        const lecturerId = String(this.lecturerAssignmentId || '').trim();
        const authId = String(this.lecturerUuid || '').trim();
        const institutionId = String(profile.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
        const program = String(this.getCurrentProgram() || profile.program || profile.department || '').trim();
        const assignedUnits = Array.isArray(this.assignedUnits) ? this.assignedUnits : [];
        const now = this.getKenyaNow();
        const normalize = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const normalizeProgram = value => normalize(value).replace(/[^a-z0-9]+/g, ' ').trim();
        const programAliases = new Set(['krchn', 'nursing', 'nursing program', 'nursing programme', 'krchn nursing', 'kenya registered community health nursing']);
        const isUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || '').trim());
        const programIdentifiers = new Set([normalizeProgram(program)]);
        // The institution timetable stores programme UUIDs, while lecturer
        // assignments and exams generally store programme codes (e.g. KRCHN).
        // Resolve the UUID once so both representations refer to the same programme.
        if (isUuid(program)) {
            try {
                const { data: programRow, error: programError } = await supabase
                    .from('programs')
                    .select('id, program_code, program_name')
                    .eq('id', program)
                    .eq('institution_id', institutionId)
                    .maybeSingle();
                if (programError) throw programError;
                [programRow?.id, programRow?.program_code, programRow?.program_name]
                    .filter(Boolean).forEach(value => programIdentifiers.add(normalizeProgram(value)));
            } catch (error) {
                console.warn('[Lecturer Dashboard] Programme UUID lookup failed; matching using available programme values:', error.message || error);
            }
        } else {
            try {
                const { data: programRows, error: programError } = await supabase
                    .from('programs')
                    .select('id, program_code, program_name')
                    .eq('institution_id', institutionId);
                if (programError) throw programError;
                (programRows || []).forEach(row => {
                    const values = [row.id, row.program_code, row.program_name].filter(Boolean).map(normalizeProgram);
                    if (values.includes(normalizeProgram(program)) || values.some(value => value && programAliases.has(value))) {
                        values.forEach(value => programIdentifiers.add(value));
                    }
                });
            } catch (error) {
                console.warn('[Lecturer Dashboard] Programme aliases could not be loaded:', error.message || error);
            }
        }
        const programMatches = value => {
            const candidate = normalizeProgram(value);
            if (!candidate) return true;
            if (programIdentifiers.has(candidate)) return true;
            if (programIdentifiers.has('krchn') && programAliases.has(candidate)) return true;
            return [...programIdentifiers].some(expected => expected && (candidate.includes(expected) || expected.includes(candidate)));
        };
        // Resolve assignment rows to the institution's catalogue IDs. The exam
        // creation workflow stores units_catalog.id in exams.unit_catalog_id;
        // matching only course_name/course_code misses valid catalogue-linked exams.
        const assignedUnitCatalogIds = new Set();
        if (institutionId && assignedUnits.length) {
            for (const unit of assignedUnits) {
                try {
                    let unitQuery = supabase.from('units_catalog')
                        .select('id,unit_code,unit_name,program,block')
                        .eq('institution_id', institutionId)
                        .eq('status', 'active')
                        .eq('unit_code', unit.subject_code)
                        .eq('block', unit.block);
                    const unitResult = await unitQuery;
                    if (unitResult.error) throw unitResult.error;
                    (unitResult.data || []).filter(row =>
                        normalizeProgram(row.program) === normalizeProgram(unit.program) &&
                        normalize(row.unit_name) === normalize(unit.subject_name)
                    ).forEach(row => assignedUnitCatalogIds.add(String(row.id)));
                } catch (catalogError) {
                    console.warn('[Lecturer Dashboard] Could not resolve assigned unit catalogue ID:', unit.subject_code, catalogError.message || catalogError);
                }
            }
        }

        const unitMatches = row => {
            if (!assignedUnits.length) return false;
            const rowBlock = normalize(row.block || row.block_term || row.target_block || row.class_block);
            const rowCodes = [row.subject_code, row.unit_code, row.course_code].map(normalize).filter(Boolean);
            const rowNames = [row.unit_name, row.subject_name, row.course_name, row.session_name, row.session_title, row.title, row.exam_name].map(normalize).filter(Boolean);
            const catalogueId = row.unit_catalog_id == null ? '' : String(row.unit_catalog_id);
            return assignedUnits.some(unit => {
                const unitBlock = normalize(unit.block);
                if (rowBlock && unitBlock && rowBlock !== unitBlock) return false;
                // Prefer the exact catalogue relationship whenever the exam has one.
                if (catalogueId) return assignedUnitCatalogIds.has(catalogueId);
                const unitCode = normalize(unit.subject_code);
                if (unitCode && rowCodes.includes(unitCode)) return true;
                const unitName = normalize(unit.subject_name);
                return !!unitName && rowNames.some(name => name === unitName || name.includes(unitName) || unitName.includes(name));
            });
        };
        const isOwnSession = row => {
            const rowIds = [row.lecturer_id, row.lecturer_staff_id, row.staff_id].map(v => String(v || '').trim()).filter(Boolean);
            if (rowIds.length) return rowIds.includes(authId) || rowIds.includes(lecturerId);
            const rowName = row.lecturer_name || row.lecturer || row.instructor_name || '';
            if (rowName && lecturerName) return this.lecturerNameMatches(rowName, lecturerName);
            // Institution administrators may create a scheduled session on a
            // lecturer's behalf. created_by identifies the author, not teacher;
            // the authenticated tenant plus exact assigned unit/block is used.
            return unitMatches(row);
        };
        const datePart = value => {
            const raw = String(value || '').trim();
            if (!raw) return '';
            if (raw.includes('T')) {
                const parsed = new Date(raw);
                if (!Number.isNaN(parsed.getTime())) return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(parsed);
            }
            return raw.slice(0, 10);
        };
        const timePart = value => {
            const raw = String(value || '').trim();
            const match = raw.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
            if (!match) return '';
            return String(match[1]).padStart(2, '0') + ':' + match[2] + ':' + (match[3] || '00');
        };
        const atNairobi = (date, time) => {
            const raw = String(time || '').trim();
            if (raw.includes('T')) return new Date(raw);
            return new Date(date + 'T' + (timePart(raw) || '00:00:00') + '+03:00');
        };
        const displayTime = (value, fallbackDate) => {
            const raw = String(value || '').trim();
            if (raw.includes('T')) {
                const parsed = new Date(raw);
                if (!Number.isNaN(parsed.getTime())) return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(parsed);
            }
            return timePart(raw).slice(0, 5) || 'TBA';
        };
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

        // NEXT CLASS: the current timetable source is scheduled_sessions.
        // The institution timetable table and legacy timetables table remain
        // read fallbacks for existing institutions during migration.
        try {
            if (!institutionId) throw new Error('The signed-in lecturer profile has no institution_id. Refusing to query cross-institution timetable data.');
            if (!assignedUnits.length) throw new Error('No teaching units are currently assigned to this lecturer.');

            const candidates = [];
            const sourceErrors = [];
            const loadRows = async (table, dateColumn) => {
                try {
                    let query = supabase.from(table).select('*').eq('institution_id', institutionId).gte(dateColumn, table === 'scheduled_sessions' ? new Date(now.getTime() - 86400000).toISOString() : today).order(dateColumn, { ascending: true }).limit(250);
                    const result = await query;
                    if (result.error) throw result.error;
                    (result.data || []).forEach(row => candidates.push({ ...row, __source: table }));
                } catch (error) {
                    sourceErrors.push(table + ': ' + (error.message || String(error)));
                }
            };
            await loadRows('scheduled_sessions', 'session_date');
            await loadRows('institution_timetable_entries', 'session_date');
            await loadRows('timetables', 'class_date');

            const sessions = candidates.filter(row => {
                if (row.is_cancelled === true || row.is_holiday === true || row.is_self_study === true || row.is_exam === true) return false;
                const status = normalize(row.approval_status || row.publication_status || row.status);
                if (status && ['rejected', 'cancelled', 'draft', 'pending', 'unpublished'].includes(status)) return false;
                const rowProgram = row.target_program || row.programme || row.program || row.course_program;
                if (!programMatches(rowProgram)) return false;
                if (!unitMatches(row)) return false;
                if (!isOwnSession(row)) return false;
                const date = datePart(row.session_date || row.class_date || row.scheduled_date || row.date);
                const time = row.session_time || row.start_time || row.class_time || row.start;
                if (!date || !time) return false;
                const startAt = atNairobi(date, time);
                const endAt = atNairobi(date, row.session_end_time || row.end_time || row.end);
                return endAt > now || startAt > now;
            }).sort((a, b) => {
                const dateA = datePart(a.session_date || a.class_date || a.scheduled_date || a.date);
                const dateB = datePart(b.session_date || b.class_date || b.scheduled_date || b.date);
                const timeA = a.session_time || a.start_time || a.class_time || a.start;
                const timeB = b.session_time || b.start_time || b.class_time || b.start;
                return atNairobi(dateA, timeA) - atNairobi(dateB, timeB);
            });
            const nextClass = sessions[0] || null;
            if (!nextClass) {
                this._nextClassStartAt = null;
                setText('nrdNextClassTime', '--:--');
                setText('nrdNextClassDuration', 'No upcoming assigned class');
                setText('nrdNextClassName', 'No Upcoming Class');
                setText('nrdNextClassUnit', sourceErrors.length === 3
                    ? 'Timetable sources could not be read. Check lecturer timetable permissions and database policies.'
                    : 'No future published session matches your assigned units and institution.');
                setText('nrdNextClassVenue', '—');
                setText('nrdNextClassLecturer', lecturerName || '—');
                console.info('[Lecturer Dashboard] Next class lookup:', { institutionId, lecturerId, authId, program, assignedUnits: assignedUnits.length, records: candidates.length, sourceErrors });
            } else {
                const date = datePart(nextClass.session_date || nextClass.class_date || nextClass.scheduled_date || nextClass.date);
                const start = nextClass.session_time || nextClass.start_time || nextClass.class_time || nextClass.start;
                const end = nextClass.session_end_time || nextClass.end_time || nextClass.end;
                const classDate = atNairobi(date, '00:00');
                const classStartAt = atNairobi(date, start || '00:00');
                this._nextClassStartAt = classStartAt.getTime();
                const sameDay = date === today;
                setText('nrdNextClassTime', displayTime(start, date) + (end ? ' – ' + displayTime(end, date) : ''));
                setText('nrdNextClassDuration', sameDay ? 'TODAY' : this.formatKenyaDate(classDate));
                setText('nrdNextClassName', nextClass.session_title || nextClass.session_name || nextClass.title || nextClass.course_name || nextClass.subject_name || 'Scheduled Class');
                setText('nrdNextClassUnit', nextClass.course_name || nextClass.unit_name || nextClass.subject_name || nextClass.session_title || nextClass.block || 'Teaching session');
                setText('nrdNextClassVenue', nextClass.venue || nextClass.location_name || nextClass.room || nextClass.classroom || 'Venue TBA');
                setText('nrdNextClassLecturer', nextClass.lecturer_name || nextClass.lecturer || lecturerName || 'TBA');
            }
        } catch (error) {
            console.error('[Lecturer Dashboard] Next class database lookup failed:', error);
            setText('nrdNextClassTime', '--:--');
            setText('nrdNextClassDuration', 'Timetable not verified');
            setText('nrdNextClassName', 'Unable to load next class');
            setText('nrdNextClassUnit', error.message || 'Check timetable access and assigned teaching units.');
        }

        // NEXT EXAM: fetch only this tenant's exams, then match programme,
        // assigned unit code/name and block in JavaScript to handle legacy values.
        try {
            if (!institutionId) throw new Error('The signed-in lecturer profile has no institution_id. Refusing to query cross-institution exam data.');
            if (!assignedUnits.length) throw new Error('No teaching units are currently assigned to this lecturer.');
            const { data: examRows, error } = await supabase.from('exams')
                .select('id,title,exam_name,exam_type,exam_date,exam_start_time,start_time,end_time,course_id,unit_catalog_id,course_code,course_name,target_program,program_type,block,block_term,status,approval_status,is_published,is_active,location_label,created_by,created_by_actor')
                .eq('institution_id', institutionId)
                .gte('exam_date', today)
                .order('exam_date', { ascending: true })
                .limit(300);
            if (error) throw error;

            const futureExams = (examRows || []).filter(exam => {
                if (!exam.exam_date || exam.is_active === false || exam.is_published === false) return false;
                if (!programMatches(exam.target_program || exam.program_type)) return false;
                // Include exams matching an assigned teaching unit OR created by this lecturer.
                // Tenant, programme, publication, approval and date checks still apply below.
                const createdByLecturer = [exam.created_by, exam.created_by_actor]
                    .some(id => id && String(id).trim() === authId);
                const matchesAssignedUnit = unitMatches(exam);
                if (!matchesAssignedUnit && !createdByLecturer) return false;
                const status = normalize(exam.status);
                const approval = normalize(exam.approval_status);
                if (['cancelled', 'rejected', 'draft', 'archived'].includes(status)) return false;
                if (approval && ['pending', 'rejected'].includes(approval)) return false;
                const published = exam.is_published === true || ['published', 'scheduled', 'upcoming', 'approved'].includes(status) || approval === 'approved';
                if (!published) return false;
                const date = datePart(exam.exam_date);
                const time = exam.exam_start_time || exam.start_time || '00:00';
                return atNairobi(date, time) > now;
            }).sort((a, b) => atNairobi(datePart(a.exam_date), a.exam_start_time || a.start_time || '00:00') -
                              atNairobi(datePart(b.exam_date), b.exam_start_time || b.start_time || '00:00'));

            const exam = futureExams[0] || null;
            const dateBox = document.querySelector('#next-exam-details .lec-exam-date');
            const meta = document.getElementById('lecExamMeta');
            const countdown = document.getElementById('lecExamCountdown');
            const empty = document.getElementById('lecExamEmpty');
            const status = document.getElementById('dashboard-exam-status');
            if (!exam) {
                this._nextExamStartAt = null;
                setText('nrdNextExamName', 'No upcoming exams');
                setText('nrdNextExamMeta', 'No published upcoming assessment matches your assigned units in this institution.');
                setHidden('lecExamMeta', true);
                setHidden('lecExamCountdown', true);
                setHidden('lecExamEmpty', false);
                if (dateBox) dateBox.hidden = true;
                if (meta) meta.hidden = true;
                if (countdown) countdown.hidden = true;
                if (empty) empty.hidden = false;
                if (status) status.textContent = 'No Exams';
                this.metrics.nextExam = null;
            } else {
                const examDateText = datePart(exam.exam_date);
                const examDate = atNairobi(examDateText, '00:00');
                const examTime = exam.exam_start_time || exam.start_time || 'TBA';
                const examEnd = exam.exam_end_time || exam.end_time || '';
                const startAt = atNairobi(examDateText, examTime);
                this._nextExamStartAt = startAt.getTime();
                const msLeft = Math.max(0, startAt.getTime() - now.getTime());
                const totalMinutes = Math.floor(msLeft / 60000);
                const daysLeft = Math.floor(totalMinutes / 1440);
                const hoursLeft = Math.floor((totalMinutes % 1440) / 60);
                const minutesLeft = totalMinutes % 60;
                const title = exam.exam_name || exam.title || exam.course_name || exam.course_code || 'Scheduled Assessment';
                const code = exam.course_code || exam.unit_code || exam.subject_code || exam.exam_code || 'ASSESSMENT';
                const type = exam.exam_type || 'EXAM';
                const block = exam.block || exam.block_term || exam.target_block || '';
                const venue = exam.venue || exam.exam_venue || exam.room || 'Venue TBA';
                const dayLabel = examDateText === today ? 'Today' : this.formatKenyaDate(examDate);

                setText('nrdNextExamName', title);
                setText('nrdNextExamMeta', String(type).toUpperCase() + ' • ' + dayLabel + (block ? ' • ' + block : ''));
                setText('lecExamMonth', examDate.toLocaleDateString('en-GB', { month: 'short', timeZone: 'Africa/Nairobi' }).toUpperCase());
                setText('lecExamDay', examDate.toLocaleDateString('en-GB', { day: 'numeric', timeZone: 'Africa/Nairobi' }));
                setText('lecExamWeekday', examDate.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'Africa/Nairobi' }));
                setText('lecExamCode', code);
                setText('lecExamType', type);
                setText('lecExamTime', displayTime(examTime, examDateText) + (examEnd ? '–' + displayTime(examEnd, examDateText) : ''));
                setText('lecExamVenue', venue);
                setText('lecExamBlock', block || 'All blocks');
                setText('lecExamDays', daysLeft);
                setText('lecExamHours', hoursLeft);
                setText('lecExamMinutes', minutesLeft);
                setHidden('lecExamMeta', false);
                setHidden('lecExamCountdown', msLeft <= 0);
                setHidden('lecExamEmpty', true);
                if (dateBox) dateBox.hidden = false;
                if (meta) meta.hidden = false;
                if (countdown) countdown.hidden = msLeft <= 0;
                if (empty) empty.hidden = true;
                if (status) status.textContent = msLeft <= 0 ? 'In progress' : daysLeft === 0 ? 'Today' : daysLeft === 1 ? 'Tomorrow' : 'In ' + daysLeft + ' days';
                this.metrics.nextExam = exam;
            }
        } catch (error) {
            console.error('[Lecturer Dashboard] Next exam database lookup failed:', error);
            setText('nrdNextExamName', 'Unable to load exam');
            setText('nrdNextExamMeta', error.message || 'Check examination access and institution settings.');
            setText('dashboard-exam-status', 'Data unavailable');
        }
    },

    updateLiveCountdowns() {
        const render = (target, prefix) => {
            const el = document.getElementById(target);
            if (!el) return;
            const timestamp = this[prefix];
            if (!Number.isFinite(timestamp)) { el.textContent = 'Countdown unavailable'; return; }
            const diff = timestamp - Date.now();
            if (diff <= 0) { el.textContent = 'Starting now'; return; }
            const total = Math.floor(diff / 1000);
            const days = Math.floor(total / 86400);
            const hours = Math.floor((total % 86400) / 3600);
            const minutes = Math.floor((total % 3600) / 60);
            const seconds = total % 60;
            el.textContent = (days ? days + 'd ' : '') +
                String(hours).padStart(2,'0') + ':' +
                String(minutes).padStart(2,'0') + ':' +
                String(seconds).padStart(2,'0');
        };
        render('nrdNextClassCountdown', '_nextClassStartAt');
        render('lecExamSecondsCountdown', '_nextExamStartAt');
    },

    // ─── INIT ───
    async init() {
        if (this._initialized || this._initializing) return;
        this._initializing = true;
        console.log('📊 Initializing Lecturer Dashboard...');
        this.getCurrentProgram();

        try {
            this.updateTimeGreeting();
            if (!this._countdownInterval) {
                this.updateLiveCountdowns();
                this._countdownInterval = window.setInterval(() => this.updateLiveCountdowns(), 1000);
            }

            // Resolve the authenticated identity first so the cache is keyed to
            // the correct lecturer even when the profile module hydrates late.
            const auth = await this.withTimeout(this.ensureSupabaseSession(), 10000, 'Lecturer session initialization');
            this.lecturerUuid = auth.session.user.id;

            let profile = window.lecturerDB?.getCurrentUserProfile?.();
            const profileWaitStarted = Date.now();
            while (!profile && Date.now() - profileWaitStarted < 8000) {
                await new Promise(resolve => setTimeout(resolve, 150));
                profile = window.lecturerDB?.getCurrentUserProfile?.();
            }
            if (!profile) throw new Error('Lecturer profile was not ready after authentication.');

            // Render the lecturer's own cached shell immediately. Academic allocations
            // are optional and their RPC must never hold the dashboard hostage.
            this.setCacheKey();
            this.loadCachedSnapshot();
            this.updateWelcomeBanner();
            this.loadQuickStats();
            this.setupEventListeners();
            this.startLiveClock();
            this.startAutoRefresh();
            this.updateLastUpdated();
            this.updateProgramBadge();
            this.updateDashboardGradingInfo();
            this._initialized = true;

            // Resolve assignment identity in the background, then hydrate only
            // data scoped to this authenticated lecturer. No default data is used.
            this.resolveLecturerId().then(async lecturerId => {
                if (!lecturerId) {
                    console.warn('[Lecturer Dashboard] Teaching allocation not available; showing empty assignment sections.');
                    return;
                }
                await this.runDashboardTask(() => this.loadAssignedUnits(), 10000, 'Assigned units loading');
                await Promise.all([
                    this.runDashboardTask(() => this.loadNextClassAndExam(), 10000, 'Next class and exam loading'),
                    this.runDashboardTask(() => this.loadAssignedStudents(), 10000, 'Assigned students loading')
                ]);
                // Keep the first paint responsive: hydrate only the headline metrics
                // immediately. The secondary analytics panels are loaded in small batches
                // after the dashboard is usable, avoiding a burst of 11 concurrent queries.
                await Promise.all([
                    this.runDashboardTask(() => this.loadMetrics(), 10000, 'Dashboard metrics loading'),
                    this.runDashboardTask(() => this.loadAttendanceMetrics(), 10000, 'Attendance metrics loading'),
                    this.runDashboardTask(() => this.loadClinicalHours(), 10000, 'Clinical hours loading')
                ]);
                this.saveToCache();
                console.log('[Lecturer Dashboard] Primary data hydration complete.');

                const secondaryTasks = [
                    ['Student risk data loading', () => this.loadRiskData()],
                    ['Student course progress loading', () => this.loadCourseProgress()],
                    ['Top students loading', () => this.loadTopStudents()],
                    ['Attendance alerts loading', () => this.loadAttendanceAlerts()],
                    ['Intelligent alerts loading', () => this.loadIntelligentAlerts()],
                    ['Recent activity loading', () => this.loadRecentActivity()],
                    ['Dashboard charts loading', () => this.loadCharts()],
                    ['Workload insights loading', () => this.loadWorkloadInsights()]
                ];
                window.setTimeout(async () => {
                    for (const [label, task] of secondaryTasks) {
                        if (document.hidden) {
                            await new Promise(resolve => {
                                const resume = () => { document.removeEventListener('visibilitychange', resume); resolve(); };
                                document.addEventListener('visibilitychange', resume, { once: true });
                            });
                        }
                        await this.runDashboardTask(task, 12000, label);
                    }
                    this.saveToCache();
                    console.log('[Lecturer Dashboard] Deferred analytics hydration complete.');
                }, 350);
            }).catch(error => console.error('[Lecturer Dashboard] Background data hydration failed:', error));
        } catch (error) {
            console.error('❌ Dashboard initialization error:', error);
        } finally {
            this._initializing = false;
        }
    },

    // ─── UPDATE DASHBOARD GRADING INFO ───
    updateDashboardGradingInfo() {
        const gradingInfo = document.getElementById('gradingSystemInfo');
        if (gradingInfo) {
            if (this.isTVET) {
                gradingInfo.innerHTML = `
                    <span style="background: #8b5cf6; color: white; padding: 4px 14px; border-radius: 20px; font-size: 13.5px; font-weight: 600;">
                        🔧 TVET Grading: A(80%) B(65%) C(50%) E(0%)
                    </span>
                `;
                gradingInfo.style.display = 'inline-block';
            } else {
                gradingInfo.innerHTML = `
                    <span style="background: #4C1D95; color: white; padding: 4px 14px; border-radius: 20px; font-size: 13.5px; font-weight: 600;">
                        🎓 Nursing Grading: A(75%) B(65%) C(60%) D(0%)
                    </span>
                `;
                gradingInfo.style.display = 'inline-block';
            }
        }

        const threshold = this.getPassingThreshold();
        document.querySelectorAll('[id="passingThresholdDisplay"]').forEach(element => {
            element.textContent = `Passing: ≥${threshold}%`;
        });
    },

    // ─── UPDATE PROGRAM BADGE ───
    updateProgramBadge() {
        const program = this.getCurrentProgram();
        const typeLabel = this.isTVET ? 'TVET' : 'Nursing';
        const emoji = this.isTVET ? '🔧' : '🎓';
        const displayText = `${emoji} ${program} (${typeLabel})`;

        const badge = document.getElementById('userProgramBadge');
        if (badge) {
            badge.textContent = displayText;
            badge.style.background = this.isTVET ? 'rgba(139,92,246,0.3)' : 'rgba(76,29,149,0.3)';
            badge.style.border = this.isTVET ? '1px solid #8b5cf6' : '1px solid #4C1D95';
        }

        document.querySelectorAll('[id="programDisplayName"], [data-program-display-name]').forEach(element => {
            element.textContent = `${program} (${typeLabel})`;
        });

        const subtitle = document.getElementById('programSubtitle');
        if (subtitle) {
            subtitle.textContent = `${emoji} Program: ${program} (${typeLabel})`;
        }

        const programBadge = document.querySelector('.program-badge');
        if (programBadge) {
            programBadge.textContent = displayText;
            programBadge.style.background = this.isTVET ? '#8b5cf6' : '#4C1D95';
        }

        document.querySelectorAll('[id="programTypeBadge"]').forEach(element => {
            element.textContent = typeLabel;
            element.style.background = this.isTVET ? 'rgba(139,92,246,0.3)' : 'rgba(76,29,149,0.3)';
        });

        window.lecturerProgram = program;
        window.IS_TVET = this.isTVET;
        localStorage.setItem('lecturerProgram', program);
        localStorage.setItem('isTVET', JSON.stringify(this.isTVET));
    },

    // ─── RESOLVE LECTURER ID ───
    // Institution Admin assigns lecturer_subject_assignments.lecturer_id using the
    // lecturer's authenticated user UUID (lecturers.user_id / profile.user_id).
    async resolveLecturerId() {
        try {
            const supabase = this.getSupabaseClient();
            if (!supabase) throw new Error('Supabase client is unavailable.');

            const auth = await supabase.auth.getUser();
            if (auth.error) throw auth.error;
            const user = auth.data?.user;
            if (!user?.id || !user.email) throw new Error('The authenticated lecturer identity is incomplete.');

            // staff_records is protected by the Human Resources module entitlement.
            // Resolve only this lecturer's own assignment identity through a narrowly
            // scoped SECURITY DEFINER RPC instead of requiring HR module access.
            const { data: staff, error: identityError } = await supabase.rpc('current_lecturer_staff_assignment_identity');
            if (identityError) throw identityError;
            if (!staff?.id || String(staff.id) !== String(user.id)) throw new Error('Your lecturer account identity could not be verified against the authenticated session.');

            const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
            this.lecturerUuid = user.id;
            // Assignment is optional. Keep it null until the institution allocates units.
            this.currentProgram = String(window.CURRENT_PROGRAM || profile.program || staff.program || this.currentProgram || 'KRCHN').trim();
            if (this.currentProgram) {
                this.isTVET = this.currentProgram.toUpperCase() !== 'KRCHN';
            } else if (String(staff.department || '').toLowerCase().includes('nursing')) {
                this.currentProgram = 'KRCHN';
                this.isTVET = false;
            }

            this.lecturerAssignmentId = String(user.id).trim();
            window.CORRECT_LECTURER_ID = this.lecturerAssignmentId;
            console.log('[Lecturer Dashboard] Verified lecturer account identity; teaching assignment:', this.lecturerAssignmentId || 'not yet allocated');
            return this.lecturerUuid;
        } catch (error) {
            console.error('[Lecturer Dashboard] Lecturer identity resolution failed:', error);
            this.lecturerAssignmentId = null;
            return null;
        }
    },

    // ─── LOAD ASSIGNED UNITS ───
    async loadAssignedUnits() {
        try {
            const supabase = this.getSupabaseClient();
            if (!supabase) throw new Error('Supabase client is unavailable.');

            const lecturerId = String(this.lecturerAssignmentId || '').trim();
            const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
            const institutionId = String(await window.lecturerDB?.ensureCurrentInstitutionContext?.() || profile.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
            if (!lecturerId || !institutionId) {
                this.assignedUnits = [];
                this._assignedUnitsLoaded = false;
                this.assignedStudents = [];
                this.loadQuickStats();
                if (!institutionId) console.error('[Lecturer Dashboard] Refusing to load teaching assignments without a verified institution_id.');
                return [];
            }

            const { data: assignments, error } = await supabase
                .from('lecturer_subject_assignments')
                .select('id, subject_name, subject_code, block, program, academic_year, lecturer_id, institution_id')
                .eq('lecturer_id', lecturerId)
                .eq('institution_id', institutionId);

            if (error) throw error;

            const normalize = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\\s+/g, ' ').trim();
            const program = normalize(this.getCurrentProgram());
            const programMatches = value => {
                const candidate = normalize(value);
                if (!program || !candidate) return true;
                if (candidate === program || candidate.includes(program) || program.includes(candidate)) return true;
                const nursingAliases = new Set(['krchn','nursing','nursing program','nursing programme','krchn nursing','kenya registered community health nursing']);
                return program === 'krchn' ? nursingAliases.has(candidate) : false;
            };
            const ownRows = (assignments || []).filter(row =>
                String(row.lecturer_id || '') === lecturerId &&
                programMatches(row.program)
            );
            const uniqueUnits = new Map();
            ownRows.forEach(unit => {
                const key = normalize(unit.subject_code || unit.subject_name) + '|' + normalize(unit.block);
                if (!uniqueUnits.has(key)) uniqueUnits.set(key, unit);
            });
            this.assignedUnits = [...uniqueUnits.values()];
            this._assignedUnitsLoaded = true;
            this.metrics.totalCourses = this.assignedUnits.length;
            this.updateMetricCards();

            console.log('[Lecturer Dashboard] Loaded assigned units:', this.assignedUnits.length, {
                lecturerId, program: this.getCurrentProgram()
            });
        } catch (error) {
            console.error('[Lecturer Dashboard] Failed to load assigned units; retaining last valid snapshot:', error);
            this._assignedUnitsLoaded = false;
        }
    },

    // ─── LOAD ASSIGNED STUDENTS ───
    async loadAssignedStudents() {
        try {
            const supabase = this.getSupabaseClient();
            if (!supabase) throw new Error('Supabase client is unavailable.');
            const program = String(this.getCurrentProgram() || '').trim();
            const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
            const institutionId = String(profile.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
            if (!institutionId) throw new Error('Missing verified institution scope; refusing to load lecturer roster.');
            const norm = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const units = Array.isArray(this.assignedUnits) ? this.assignedUnits : [];
            if (!this._assignedUnitsLoaded) throw new Error('Assigned units have not finished loading.');
            if (!units.length) {
                this.assignedStudents = []; this.assignedEnrollmentKeys = new Set(); this.totalAssignedEnrollments = 0;
                this._assignedStudentsLoaded = true; this.metrics.totalStudents = 0; this.syncAssignedStudentCounts(); this.updateMetricCards(); this.loadQuickStats(); return;
            }
            // PostgREST defaults to 1,000 rows. Paginate registrations to avoid silently undercounting.
            const fetchAll = async build => {
                const rows = [];
                for (let from = 0; ; from += 1000) {
                    const { data, error } = await build().range(from, from + 999);
                    if (error) throw error;
                    rows.push(...(data || []));
                    if (!data || data.length < 1000) break;
                }
                return rows;
            };
            // Fetch only this institution's approved/completed registrations, then
            // intersect with the lecturer's exact assigned unit + block. Avoid a
            // brittle programme text filter: some legacy rows use programme UUIDs.
            const registrationRows = await fetchAll(() => supabase.from('student_unit_registrations')
                .select('student_id, admission_number, unit_code, unit_name, block, status, program, institution_id')
                .eq('institution_id', institutionId)
                .in('status', ['approved', 'completed']));
            const matchesUnit = row => units.some(unit => {
                if (norm(unit.block) !== norm(row.block)) return false;
                const codeMatch = norm(unit.subject_code) && norm(row.unit_code) && norm(unit.subject_code) === norm(row.unit_code);
                const nameMatch = norm(unit.subject_name) && norm(row.unit_name) && norm(unit.subject_name) === norm(row.unit_name);
                const assignedProgram = norm(unit.program);
                const registrationProgram = norm(row.program);
                const programMatch = !assignedProgram || !registrationProgram ||
                    assignedProgram === registrationProgram ||
                    assignedProgram.includes(registrationProgram) || registrationProgram.includes(assignedProgram);
                return programMatch && Boolean(codeMatch || nameMatch);
            });
            const deduped = new Map();
            registrationRows.filter(row => row.student_id && matchesUnit(row)).forEach(row => {
                const key = [String(row.student_id), norm(row.unit_code || row.unit_name), norm(row.block)].join('|');
                if (!deduped.has(key)) deduped.set(key, row);
            });
            const enrollments = [...deduped.values()];
            this.totalAssignedEnrollments = enrollments.length;
            const studentIds = [...new Set(enrollments.map(row => String(row.student_id).trim()).filter(Boolean))];
            this.assignedEnrollmentKeys = new Set();
            if (!studentIds.length) {
                this.assignedStudents = []; this._assignedStudentsLoaded = true; this.metrics.totalStudents = 0; this.syncAssignedStudentCounts(); this.updateMetricCards(); this.loadQuickStats(); return;
            }
            const profiles = await fetchAll(() => supabase.from('consolidated_user_profiles_table')
                .select('user_id, student_id, admission_number, full_name, program, block, intake_year, email, phone, gender, status')
                .in('user_id', studentIds).eq('role', 'student').eq('institution_id', institutionId));
            const profileMap = new Map((profiles || []).map(student => [String(student.user_id), student]));
            const roster = new Map();
            enrollments.forEach(reg => {
                const id = String(reg.student_id).trim();
                const profile = profileMap.get(id) || { user_id: id, student_id: reg.admission_number || '', admission_number: reg.admission_number || '', full_name: 'Student profile unavailable', program, block: reg.block || '', status: 'unknown' };
                if (!roster.has(id)) roster.set(id, { ...profile, units_enrolled: [], enrolled_blocks: [], unit_count: 0 });
                const student = roster.get(id), unitName = String(reg.unit_name || '').trim(), block = String(reg.block || '').trim();
                if (unitName && !student.units_enrolled.includes(unitName)) student.units_enrolled.push(unitName);
                if (block && !student.enrolled_blocks.includes(block)) student.enrolled_blocks.push(block);
                [id, profile.student_id, profile.admission_number, reg.admission_number].filter(Boolean).forEach(value => this.assignedEnrollmentKeys.add(String(value).trim() + '|' + norm(reg.unit_name) + '|' + norm(reg.block)));
            });
            this.assignedStudents = [...roster.values()].map(student => ({ ...student, unit_count: student.units_enrolled.length }))
                .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
            this._assignedStudentsLoaded = true;
            this.metrics.totalStudents = this.assignedStudents.length;
            this.syncAssignedStudentCounts();
            this.updateMetricCards();
            this.loadQuickStats();
            console.log('[Lecturer Dashboard] Complete assigned roster loaded:', { students: this.assignedStudents.length, registrations: enrollments.length, units: units.length, program });
        } catch (error) {
            console.error('[Lecturer Dashboard] Assigned student roster failed; previous count retained:', error);
            this._assignedStudentsLoaded = false;
            if (!this.assignedStudents.length) this.metrics.totalStudents = null;
            this.syncAssignedStudentCounts();
            this.updateMetricCards();
            this.loadQuickStats();
        }
    },

    // Keep all visible lecturer roster counters in sync with the same
    // tenant- and assignment-scoped roster used by My Students.
    syncAssignedStudentCounts() {
        const count = this._assignedStudentsLoaded ? this.assignedStudents.length : '—';
        ['totalStudentsCount', 'totalStudentsCount2', 'totalStudentsStat',
         'lecTotalStudents', 'lecturerNCKTotalStudents', 'studentCountBadge']
            .forEach(id => {
                const el = document.getElementById(id);
                if (el) el.textContent = String(count);
            });
        document.querySelectorAll('[id="studentCountDisplay"]').forEach(el => {
            el.textContent = String(this._assignedStudentsLoaded ? this.assignedStudents.length : '—') + ' Students';
        });
    },

    // ─── LOAD METRICS ───
    async loadMetrics() {
        const supabase = this.getSupabaseClient();
        const students = Array.isArray(this.assignedStudents) ? this.assignedStudents : [];
        const units = Array.isArray(this.assignedUnits) ? this.assignedUnits : [];
        const program = this.getCurrentProgram();
        const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
        const institutionId = String(await window.lecturerDB?.ensureCurrentInstitutionContext?.() || profile.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
        if (!institutionId) { console.error('[Lecturer Dashboard] Metrics blocked: missing institution_id.'); return; }
        const studentIds = [...new Set(students.map(s => String(s.user_id || '').trim()).filter(Boolean))];
        const identifierMap = this.getAssignedStudentIdentifierMap();
        const attendanceIds = [...identifierMap.keys()];
        const unitNames = [...new Set(units.map(u => String(u.subject_name || '').trim()).filter(Boolean))];
        const unitKeys = new Set(units.map(u => String(u.subject_name || '').trim().toLowerCase() + '|' + String(u.block || '').trim().toLowerCase()));
        const norm = value => String(value || '').trim().toLowerCase();

        if (this._assignedStudentsLoaded) this.metrics.totalStudents = students.length;
        else if (!students.length) this.metrics.totalStudents = null;
        if (this._assignedUnitsLoaded) this.metrics.totalCourses = units.length;
        else if (!units.length) this.metrics.totalCourses = null;
        if (!supabase) {
            console.error('[Lecturer Dashboard] Supabase client unavailable; showing cached metrics.');
            this.updateMetricCards();
            return;
        }

        // Use the Africa/Nairobi calendar day for attendance and exam cut-offs.
        const dateParts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit'
        }).formatToParts(new Date()).reduce((acc, part) => {
            if (part.type !== 'literal') acc[part.type] = part.value;
            return acc;
        }, {});
        const localDate = dateParts.year + '-' + dateParts.month + '-' + dateParts.day;
        const startOfDay = new Date(localDate + 'T00:00:00+03:00').toISOString();
        const endOfDay = new Date(new Date(localDate + 'T00:00:00+03:00').getTime() + 86400000).toISOString();

        const requests = [
            attendanceIds.length && unitNames.length
                ? supabase.from('geo_attendance_logs').select('student_id,unit_name,target_name,location_name,block,attendance_status,status,institution_id').eq('institution_id', institutionId).in('student_id', attendanceIds).eq('program', program)
                : Promise.resolve({ data: [], error: null }),
            attendanceIds.length && unitNames.length
                ? supabase.from('geo_attendance_logs').select('student_id,unit_name,target_name,location_name,block,attendance_status,status,check_in_time,institution_id').eq('institution_id', institutionId).in('student_id', attendanceIds).eq('program', program).gte('check_in_time', startOfDay).lt('check_in_time', endOfDay)
                : Promise.resolve({ data: [], error: null }),
            unitNames.length
                ? supabase.from('exams').select('id,title,exam_name,course_name,course_code,block,target_program,status,exam_date,is_published,institution_id').eq('institution_id', institutionId).eq('target_program', program).gte('exam_date', localDate)
                : Promise.resolve({ data: [], error: null }),
            unitNames.length
                ? supabase.from('student_marks').select('student_id,admission_number,subject_name,block,final_score,published,approval_status,program,updated_at,created_at,institution_id').eq('institution_id', institutionId).in('subject_name', unitNames).eq('program', program).eq('published', true).eq('approval_status', 'approved')
                : Promise.resolve({ data: [], error: null }),
            this.lecturerUuid
                ? supabase.from('messages').select('id').eq('institution_id', institutionId).eq('receiver_id', this.lecturerUuid).eq('is_read', false)
                : Promise.resolve({ data: null, error: null })
        ];

        const results = await Promise.allSettled(requests);
        const getRows = (index, label) => {
            const result = results[index];
            if (result.status !== 'fulfilled' || result.value?.error) {
                console.warn('[Lecturer Dashboard] ' + label + ' query failed; keeping cached value.', result.status === 'rejected' ? result.reason : result.value?.error);
                return null;
            }
            return result.value?.data || [];
        };

        const attendance = this._assignedStudentsLoaded ? getRows(0, 'At-risk attendance') : null;
        if (attendance) {
            const absenceCounts = new Map();
            attendance.forEach(log => {
                const key = norm(log.unit_name || log.target_name || log.location_name) + '|' + norm(log.block);
                const studentKey = String(log.student_id || '').trim() + '|' + key;
                if (!unitKeys.has(key) || !(this.assignedEnrollmentKeys || new Set()).has(studentKey)) return;
                if (norm(log.attendance_status || log.status) === 'absent') {
                    const id = identifierMap.get(String(log.student_id || '').trim()) || String(log.student_id || '').trim();
                    absenceCounts.set(id, (absenceCounts.get(id) || 0) + 1);
                }
            });
            this.metrics.atRiskStudents = [...absenceCounts.values()].filter(count => count > 5).length;
        }

        const todayAttendance = this._assignedStudentsLoaded ? getRows(1, 'Pending attendance') : null;
        if (todayAttendance) {
            const pendingIds = new Set();
            todayAttendance.forEach(log => {
                const key = norm(log.unit_name || log.target_name || log.location_name) + '|' + norm(log.block);
                const id = String(log.student_id || '').trim();
                if (unitKeys.has(key) && (this.assignedEnrollmentKeys || new Set()).has(id + '|' + key) &&
                    norm(log.attendance_status || log.status) === 'pending') {
                    pendingIds.add(identifierMap.get(id) || id);
                }
            });
            this.metrics.pendingAttendance = pendingIds.size;
        }

        const exams = this._assignedUnitsLoaded ? getRows(2, 'Exams due') : null;
        if (exams) {
            const active = new Set(['published', 'upcoming', 'scheduled']);
            this.metrics.examsDue = exams.filter(exam => {
                const key = norm(exam.course_name || exam.exam_name || exam.title) + '|' + norm(exam.block);
                return unitKeys.has(key) && (active.has(norm(exam.status)) || exam.is_published === true);
            }).length;
        }

        const marks = this._assignedUnitsLoaded ? getRows(3, 'Published marks') : null;
        if (marks) {
            const latestByStudentUnit = new Map();
            marks.forEach(mark => {
                const key = norm(mark.subject_name) + '|' + norm(mark.block);
                const score = Number(mark.final_score);
                if (!unitKeys.has(key) || !this.isMarkForAssignedRegistration(mark) ||
                    !Number.isFinite(score) || score < 0 || score > 100) return;
                const rowKey = String(mark.admission_number || mark.student_id || '').trim() + '|' + key;
                const old = latestByStudentUnit.get(rowKey);
                if (!old || new Date(mark.updated_at || mark.created_at || 0) > new Date(old.updated_at || old.created_at || 0)) {
                    latestByStudentUnit.set(rowKey, mark);
                }
            });
            const scores = [...latestByStudentUnit.values()].map(mark => Number(mark.final_score));
            this.metrics.avgPerformance = scores.length
                ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
                : 0;
        }

        const messages = getRows(4, 'Unread messages');
        if (messages) this.metrics.unreadMessages = messages.length;

        this.updateMetricCards();
        this.loadQuickStats();
        console.log('[Lecturer Dashboard] Live KPI refresh complete:', {
            students: this.metrics.totalStudents,
            units: this.metrics.totalCourses,
            atRisk: this.metrics.atRiskStudents,
            pendingAttendance: this.metrics.pendingAttendance,
            examsDue: this.metrics.examsDue,
            averagePerformance: this.metrics.avgPerformance,
            unreadMessages: this.metrics.unreadMessages
        });
    },

    // ─── LECTURER WORKLOAD & ACADEMIC INSIGHTS ───
    async loadWorkloadInsights() {
        const supabase = this.getSupabaseClient();
        const students = this.assignedStudents || [];
        const units = this.assignedUnits || [];
        const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
        const authId = this.lecturerUuid || profile.user_id || window.currentUser?.id;
        const lecturerName = String(profile.full_name || profile.name || '').trim();
        const lecturerId = String(this.lecturerAssignmentId || '');
        const program = this.getCurrentProgram();
        const studentIds = [...new Set(students.map(s => String(s.user_id || '').trim()).filter(Boolean))];
        const assignmentIds = [...new Set(units.map(u => String(u.id || '').trim()).filter(Boolean))];
        const norm = v => String(v || '').trim().toLowerCase();
        const unitKey = u => norm(u.subject_name) + '|' + norm(u.block);
        const assignedKeys = new Set(units.map(unitKey));
        const unitNames = [...new Set(units.map(u => String(u.subject_name || '').trim()).filter(Boolean))];
        const root = document.getElementById('lecturerWorkloadInsights');
        if (!root) return;
        const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
        const safe = async (query, label) => {
            try { const result = await query; if (result.error) throw result.error; return result.data || []; }
            catch (error) { console.warn('[Lecturer insights] ' + label + ' unavailable:', error.message); return null; }
        };
        if (!supabase) return;

        const [registrations, marks, attendanceRecords, assignments, assignmentSubmissions, exams, schemes, lessons, nurseAttempts, research, reports] = await Promise.all([
            safe(supabase.from('student_unit_registrations').select('student_id,unit_name,block,status,program').in('student_id', studentIds).eq('program', program), 'unit registrations'),
            safe(supabase.from('student_marks').select('student_id,admission_number,subject_name,block,final_score,published,approval_status,program,updated_at,created_at').in('subject_name', unitNames).eq('program', program), 'marks'),
            safe(supabase.from('geo_attendance_logs').select('student_id,unit_name,block,attendance_status,status,program').in('student_id', [...this.getAssignedStudentIdentifierMap().keys()]).eq('program', program), 'attendance rate'),
            authId ? safe(supabase.from('online_assignments').select('id,title,unit_code,unit_name,program,block,published,due_at,created_by').eq('created_by', authId).eq('program', program), 'online assignments') : Promise.resolve(null),
            studentIds.length ? safe(supabase.from('online_submissions').select('id,assignment_id,student_id,status,submitted_at').in('student_id', studentIds), 'assignment submissions') : Promise.resolve([]),
            safe(supabase.from('exams').select('id,title,exam_name,course_name,block,status,exam_date,target_program,is_published').eq('target_program', program), 'assigned examinations'),
            assignmentIds.length ? safe(supabase.from('schemes_of_work').select('id,lecturer_subject_assignment_id,status,hod_approved').in('lecturer_subject_assignment_id', assignmentIds), 'schemes of work') : Promise.resolve([]),
            assignmentIds.length ? safe(supabase.from('lesson_plans').select('id,lecturer_subject_assignment_id,status,hod_approved').in('lecturer_subject_assignment_id', assignmentIds), 'lesson plans') : Promise.resolve([]),
            studentIds.length ? safe(supabase.from('nurseiq_attempts').select('id,student_id,score,total_questions,completed_at').in('student_id', studentIds), 'NurseIQ attempts') : Promise.resolve([]),
            lecturerName ? safe(supabase.from('research_submissions').select('id,student_id,title,status,submission_type,submitted_at,supervisor_name').ilike('supervisor_name', lecturerName), 'research supervision') : Promise.resolve(null),
            authId ? safe(supabase.from('lecturer_report_submissions').select('id,status,document_type,report_type').eq('lecturer_user_id', authId), 'teaching documents') : Promise.resolve(null)
        ]);

        const unitRows = units.map(unit => {
            const key = unitKey(unit);
            const regs = (registrations || []).filter(r => unitKey({subject_name:r.unit_name,block:r.block}) === key && ['approved','completed'].includes(norm(r.status)));
            const unitMarks = (marks || []).filter(m => unitKey({subject_name:m.subject_name,block:m.block}) === key && this.isMarkForAssignedRegistration(m) && m.published === true && norm(m.approval_status) === 'approved');
            const publishedByStudent = new Map();
            unitMarks.forEach(m => {
                const id=String(m.admission_number||m.student_id||'').trim(); if(!id)return;
                const old=publishedByStudent.get(id);
                if(!old || new Date(m.updated_at||m.created_at||0)>new Date(old.updated_at||old.created_at||0)) publishedByStudent.set(id,m);
            });
            const published = [...publishedByStudent.values()].filter(m=>Number.isFinite(Number(m.final_score))&&Number(m.final_score)>=0&&Number(m.final_score)<=100);
            const avg = published.length ? Math.round(published.reduce((sum,m)=>sum+Number(m.final_score),0)/published.length) : null;
            const passThreshold = this.getPassingThreshold();
            const passRate = published.length ? Math.round(published.filter(m => Number(m.final_score) >= passThreshold).length / published.length * 100) : null;
            return {name:unit.subject_name,block:unit.block,students:new Set(regs.map(r=>r.student_id)).size,marked:published.length,avg,scoreTotal:published.reduce((sum,m)=>sum+Number(m.final_score),0),passRate};
        });
        const expected = unitRows.reduce((sum,u)=>sum+u.students,0);
        const marked = unitRows.reduce((sum,u)=>sum+u.marked,0);
        const markPct = expected ? Math.round(marked/expected*100) : 0;
        set('liMarksProgress', registrations === null || marks === null ? '—' : markPct + '%');
        set('liMarksDetail', registrations === null || marks === null ? 'Data unavailable' : marked + ' of ' + expected + ' unit registrations have published marks');
        const assignedExams = exams === null ? null : exams.filter(exam => assignedKeys.has(norm(exam.course_name || exam.exam_name || exam.title) + '|' + norm(exam.block)) && (exam.is_published === true || ['published','upcoming','scheduled','completed'].includes(norm(exam.status))));
        const completedExams = assignedExams === null ? 0 : assignedExams.filter(exam => norm(exam.status) === 'completed').length;
        set('liExamProgress', assignedExams === null ? '—' : (assignedExams.length ? Math.round(completedExams / assignedExams.length * 100) : 0) + '%');
        set('liExamDetail', assignedExams === null ? 'Data unavailable' : completedExams + ' completed of ' + assignedExams.length + ' published/scheduled exams');
        const scopedAttendance = attendanceRecords === null ? null : attendanceRecords.filter(log => assignedKeys.has(norm(log.unit_name)+'|'+norm(log.block)) && (this.assignedEnrollmentKeys||new Set()).has(String(log.student_id||'')+'|'+norm(log.unit_name)+'|'+norm(log.block)));
        const presentCount = scopedAttendance ? scopedAttendance.filter(log => ['present','verified'].includes(norm(log.attendance_status || log.status))).length : 0;
        const absentCount = scopedAttendance ? scopedAttendance.filter(log => norm(log.attendance_status || log.status) === 'absent').length : 0;
        const attendanceDenominator = presentCount + absentCount;
        set('liAttendanceRate', scopedAttendance === null ? '—' : (attendanceDenominator ? Math.round(presentCount / attendanceDenominator * 100) : 0) + '%');
        set('liAttendanceDetail', scopedAttendance === null ? 'Data unavailable' : presentCount + ' present / ' + absentCount + ' absent records');
        const assignedBlocks = new Set(units.map(u=>norm(u.block)));
        const assignedCodes = new Set(units.map(u=>norm(u.subject_code)).filter(Boolean));
        const scopedAssignments = assignments === null ? null : assignments.filter(a => {
            const blockMatch = assignedBlocks.has(norm(a.block));
            const codeMatch = norm(a.unit_code) && assignedCodes.has(norm(a.unit_code));
            const unitMatch = assignedKeys.has(norm(a.unit_name)+'|'+norm(a.block));
            return unitMatch || codeMatch || blockMatch;
        });
        const assignmentCount = scopedAssignments === null ? null : scopedAssignments.length;
        set('liAssignments', assignmentCount === null ? '—' : String(assignmentCount));
        const scopedAssignmentRows = scopedAssignments || [];
        const scopedAssignmentIds = scopedAssignmentRows.map(a=>a.id);
        const scopedSubmissions = assignmentSubmissions === null ? null : assignmentSubmissions.filter(s=>scopedAssignmentIds.includes(s.assignment_id));
        const submittedPairs = scopedSubmissions === null ? 0 : new Set(scopedSubmissions.map(s=>String(s.assignment_id)+'|'+String(s.student_id))).size;
        const assignmentExpected = scopedAssignmentRows.reduce((sum,a)=>sum + students.filter(student => units.some(unit => norm(unit.block) === norm(a.block))).length,0);
        const submissionRate = scopedAssignments !== null && scopedSubmissions !== null && assignmentExpected > 0
            ? Math.min(100, Math.round(submittedPairs / assignmentExpected * 100))
            : null;
        set('liAssignmentDetail', assignments === null || assignmentSubmissions === null ? 'Submission data unavailable' : assignmentCount + ' assignments · ' + scopedSubmissions.length + ' submissions (' + submissionRate + '% participation estimate)');
        set('liNurseIq', nurseAttempts === null ? '—' : String(nurseAttempts.length));
        set('liNurseIqDetail', nurseAttempts === null ? 'Data unavailable' : new Set(nurseAttempts.map(a=>a.student_id)).size + ' participating students');
        set('liResearch', research === null ? '—' : String(research.length));
        set('liResearchDetail', research === null ? 'Supervisor records unavailable' : research.filter(r=>['pending','submitted','under_review','resubmitted'].includes(norm(r.status))).length + ' submissions awaiting review');
        const schemeCount = schemes === null ? null : schemes.length;
        const lessonCount = lessons === null ? null : lessons.length;
        const reportCount = reports === null ? null : reports.length;
        set('liTeachingDocs', schemeCount === null || lessonCount === null || reportCount === null ? '—' : String(schemeCount + lessonCount + reportCount));
        set('liTeachingDocsDetail', [schemeCount===null?'Schemes unavailable':schemeCount+' schemes',lessonCount===null?'lesson plans unavailable':lessonCount+' lesson plans',reportCount===null?'reports unavailable':reportCount+' reports'].join(' · '));
        const markedUnitRows = unitRows.filter(u => u.marked > 0 && Number.isFinite(u.scoreTotal));
        const overallUnitAverage = markedUnitRows.length
            ? Math.round(markedUnitRows.reduce((sum,u)=>sum+u.scoreTotal,0)/markedUnitRows.reduce((sum,u)=>sum+u.marked,0))
            : null;
        set('liUnitAverage', overallUnitAverage === null ? '—' : overallUnitAverage + '%');
        set('nrdPerformanceAverage', overallUnitAverage === null ? '—' : overallUnitAverage + '%');

        const table = document.getElementById('liUnitPerformanceRows');
        if (table && (registrations === null || marks === null)) {
            table.innerHTML = '<tr><td colspan="6">Unit performance data is unavailable. Check lecturer data permissions.</td></tr>';
        } else if (table) {
            table.innerHTML = unitRows.map((u,index) => {
                const status = u.avg === null ? 'Pending' : (u.avg >= this.getPassingThreshold() ? 'Good' : 'Review');
                const statusClass = status === 'Good' ? 'nrd-status-good' : (status === 'Review' ? 'nrd-status-review' : 'nrd-status-pending');
                return '<tr><td>'+(index+1)+'</td><td><strong>'+String(u.name).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</strong><small>'+String(u.block||'')+'</small></td><td>'+u.students+'</td><td>'+(u.avg===null?'—':u.avg+'%')+'</td><td>'+(u.passRate===null?'—':u.passRate+'%')+'</td><td><span class="'+statusClass+'">'+status+'</span></td></tr>';
            }).join('') || '<tr><td colspan="6">No assigned units available.</td></tr>';
        }
        set('liUnitSummary', units.length + ' assigned units · ' + (registrations === null ? 'registration data unavailable' : expected + ' unit registrations'));
        console.log('[Lecturer insights] workload data loaded', {units:units.length,markPct,assignments:assignmentCount,nurseIq:nurseAttempts?.length,research:research?.length});
    },

    // ─── UPDATE METRIC CARDS ───
    updateMetricCards() {
        const elements = {
            'totalStudentsCount': this.metrics.totalStudents,
            'totalCoursesCount': this.metrics.totalCourses,
            'studentsAtRiskCount': this.metrics.atRiskStudents,
            'pendingAttendanceCount': this.metrics.pendingAttendance,
            'examsDueCount': this.metrics.examsDue,
            'unreadMessagesCount': this.metrics.unreadMessages,
            'avgPerformance': this.metrics.avgPerformance === null || this.metrics.avgPerformance === undefined ? null : this.metrics.avgPerformance + '%'
        };

        Object.keys(elements).forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.textContent = elements[id] === null || elements[id] === undefined ? '—' : elements[id];
            }
        });
    },

    // ─── LOAD QUICK STATS ───
    loadQuickStats() {
        const container = document.getElementById('quickStatsContainer');
        if (!container) return;

        const unitsKnown = this._assignedUnitsLoaded;
        const studentsKnown = this._assignedStudentsLoaded;
        const totalStudents = studentsKnown ? this.assignedStudents.length : (this.assignedStudents.length || '—');
        const totalUnits = unitsKnown ? this.assignedUnits.length : (this.assignedUnits.length || '—');
        const enrollmentsKnown = Number.isFinite(this.totalAssignedEnrollments);
        const totalEnrollments = enrollmentsKnown ? this.totalAssignedEnrollments : '—';
        const avgStudentsPerUnit = enrollmentsKnown && unitsKnown && this.assignedUnits.length
            ? (this.totalAssignedEnrollments / this.assignedUnits.length).toFixed(1)
            : '—';
        const typeLabel = this.isTVET ? 'TVET' : 'Nursing';
        const emoji = this.isTVET ? '🔧' : '🎓';

        container.innerHTML = `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;background:#f8fafc;border-radius:12px;padding:15px 20px;border:1px solid #e5e7eb;">
                <div style="text-align:center;">
                    <div style="font-size:13.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;">Program</div>
                    <div style="font-size:20px;font-weight:700;color:${this.isTVET ? '#7c3aed' : '#4C1D95'};">${emoji} ${typeLabel}</div>
                </div>
                <div style="text-align:center;">
                    <div style="font-size:13.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;">Avg. Enrolments / Unit</div>
                    <div style="font-size:20px;font-weight:700;color:#0A3D62;">${avgStudentsPerUnit}</div>
                </div>
                <div style="text-align:center;">
                    <div style="font-size:13.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;">Actual Unit Enrolments</div>
                    <div style="font-size:20px;font-weight:700;color:#0A3D62;">${totalEnrollments}</div>
                </div>
                <div style="text-align:center;">
                    <div style="font-size:13.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;">Unique Students</div>
                    <div style="font-size:20px;font-weight:700;color:#0A3D62;">${totalStudents}</div>
                </div>
                <div style="text-align:center;">
                    <div style="font-size:13.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;">Assigned Units</div>
                    <div style="font-size:20px;font-weight:700;color:#0A3D62;">${totalUnits}</div>
                </div>
                <div style="text-align:center;">
                    <div style="font-size:13.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;">Passing</div>
                    <div style="font-size:20px;font-weight:700;color:${this.isTVET ? '#8b5cf6' : '#10b981'};">≥${this.getPassingThreshold()}%</div>
                </div>
            </div>
        `;
    },

    // ─── LOAD ATTENDANCE METRICS ───
    async loadAttendanceMetrics() {
        const supabase=this.getSupabaseClient(),students=this.assignedStudents||[],units=this.assignedUnits||[];
        const identifierMap=this.getAssignedStudentIdentifierMap(),ids=[...identifierMap.keys()];
        const names=[...new Set(units.map(u=>String(u.subject_name||'').trim()).filter(Boolean))];
        const norm=v=>String(v||'').trim().toLowerCase(),keys=new Set(units.map(u=>norm(u.subject_name)+'|'+norm(u.block)));
        const empty={today:0,week:0,month:0,overall:0,present:0,absent:0,pending:students.length,lectureCount:0,clinicalCount:0,labCount:0,campusCount:0,hospitalCount:0};
        if(!supabase||!ids.length||!names.length){this.attendanceMetrics=empty;this.updateAttendanceMetricsUI();return;}
        try{
            // Fetch the complete assigned-unit history in PostgREST-safe pages.
            const rows=[];
            for(let from=0;;from+=1000){
                const {data,error}=await supabase.from('geo_attendance_logs')
                    .select('student_id,unit_name,block,program,check_in_time,attendance_status,status,session_type,location_name,location_address,location_friendly_name')
                    .in('student_id',ids).in('unit_name',names).eq('program',this.getCurrentProgram())
                    .order('check_in_time',{ascending:false}).range(from,from+999);
                if(error)throw error;
                rows.push(...(data||[]));if(!data||data.length<1000)break;
            }
            const enrollmentKeys=this.assignedEnrollmentKeys||new Set();
            const logs=rows.filter(x=>keys.has(norm(x.unit_name)+'|'+norm(x.block))&&enrollmentKeys.has(String(x.student_id)+'|'+norm(x.unit_name)+'|'+norm(x.block)));
            const kenyaDate=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
            const status=x=>norm(x.attendance_status||x.status);
            const now=new Date(),parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
            const part=t=>parts.find(x=>x.type===t)?.value,todayStr=part('year')+'-'+part('month')+'-'+part('day');
            const monthStart=todayStr.slice(0,7)+'-01',todayLogs=logs.filter(x=>x.check_in_time&&kenyaDate(x.check_in_time)===todayStr);
            const canonicalId=value=>identifierMap.get(String(value||''))||String(value||'');
            const uniqueByStatus=(list,allowed)=>new Set(list.filter(x=>allowed.includes(status(x))).map(x=>canonicalId(x.student_id)));
            const presentToday=uniqueByStatus(todayLogs,['present','verified']),absentToday=uniqueByStatus(todayLogs,['absent']);
            const checkedToday=new Set(todayLogs.map(x=>canonicalId(x.student_id)));
            this.attendanceMetrics.today=checkedToday.size;
            this.attendanceMetrics.present=presentToday.size;
            this.attendanceMetrics.absent=absentToday.size;
            // Pending means assigned students with no confirmed present/absent mark today,
            // not merely rows whose stored status happens to be "pending".
            this.attendanceMetrics.pending=Math.max(students.length-new Set([...presentToday,...absentToday]).size,0);
            this.attendanceMetrics.lectureCount=todayLogs.filter(x=>['lecture','class'].includes(norm(x.session_type))).length;
            this.attendanceMetrics.clinicalCount=todayLogs.filter(x=>norm(x.session_type)==='clinical').length;
            this.attendanceMetrics.labCount=todayLogs.filter(x=>norm(x.session_type)==='lab').length;
            this.attendanceMetrics.campusCount=todayLogs.filter(x=>norm(x.location_name||x.location_friendly_name||x.location_address).includes('kiamunyi')).length;
            this.attendanceMetrics.hospitalCount=todayLogs.filter(x=>norm(x.location_name||x.location_friendly_name||x.location_address).includes('hospital')).length;
            const weekStart=new Date(now);weekStart.setHours(0,0,0,0);const dow=(weekStart.getDay()+6)%7;weekStart.setDate(weekStart.getDate()-dow);
            const weekStartKey=kenyaDate(weekStart);
            this.attendanceMetrics.week=logs.filter(x=>x.check_in_time&&kenyaDate(x.check_in_time)>=weekStartKey).length;
            const monthLogs=logs.filter(x=>x.check_in_time&&kenyaDate(x.check_in_time)>=monthStart);
            const monthPresent=monthLogs.filter(x=>['present','verified'].includes(status(x))).length;
            const monthAbsent=monthLogs.filter(x=>status(x)==='absent').length;
            this.attendanceMetrics.month=monthPresent+monthAbsent?Math.round(monthPresent/(monthPresent+monthAbsent)*100):0;
            this.attendanceMetrics.overall=logs.length;
            this.updateAttendanceMetricsUI();
        }catch(error){console.error('[Lecturer Dashboard] Assigned-unit attendance metrics failed:',error);}
    },

    getWeekRange() {
        const today = new Date();
        const day = today.getDay();
        const diff = today.getDate() - day + (day === 0 ? -6 : 1);
        const start = new Date(today);
        start.setDate(diff);
        start.setHours(0, 0, 0, 0);
        const end = new Date(today);
        end.setDate(diff + 6);
        end.setHours(23, 59, 59, 999);
        return { start, end };
    },

    updateAttendanceMetricsUI() {
        const elements = {
            'todayAttendanceTotal': this.attendanceMetrics.today,
            'todayAttendanceTotal2': this.attendanceMetrics.today,
            'weeklyAttendanceTotal': this.attendanceMetrics.week,
            'monthlyAttendanceRate': this.attendanceMetrics.month + '%',
            'overallAttendanceTotal': this.attendanceMetrics.overall,
            'todayPresent': this.attendanceMetrics.present,
            'todayAbsent': this.attendanceMetrics.absent,
            'todayPending': this.attendanceMetrics.pending,
            'lectureAttendance': this.attendanceMetrics.lectureCount,
            'clinicalAttendance': this.attendanceMetrics.clinicalCount,
            'labAttendance': this.attendanceMetrics.labCount
        };

        Object.keys(elements).forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.textContent = elements[id];
            }
        });

        const locationEl = document.getElementById('locationBreakdown');
        if (locationEl) {
            locationEl.textContent = `🏫 ${this.attendanceMetrics.campusCount} · 🏥 ${this.attendanceMetrics.hospitalCount}`;
        }

        const dateDisplay = document.getElementById('todayDateDisplay');
        if (dateDisplay) {
            dateDisplay.textContent = new Date().toLocaleDateString('en-GB', {
                weekday: 'short',
                day: 'numeric',
                month: 'short'
            });
        }
    },

    // ─── LOAD CLINICAL HOURS ───
    async loadClinicalHours() {
        const supabase = this.getSupabaseClient();
        const students = this.assignedStudents || [];
        const studentIds = [...new Set(students.map(s => String(s.user_id || '').trim()).filter(Boolean))];
        if (!supabase || !studentIds.length) {
            this.clinicalMetrics = {percent:0,completed:0,required:0,onTrack:0,atRisk:0,critical:0};
            this.updateClinicalUI(0,0,0,0,0);
            const requiredEl=document.getElementById('clinicalHoursRequired');
            if(requiredEl) requiredEl.textContent='0';
            return;
        }
        try {
            const {data:logs,error}=await supabase.from('clinical_hours_logs')
                .select('student_id,hours_completed,hours_required,verified')
                .in('student_id',studentIds).eq('program',this.getCurrentProgram()).eq('verified',true);
            if(error) throw error;
            const hoursByStudent=new Map(studentIds.map(id=>[id,0]));
            const requiredByStudent=new Map(studentIds.map(id=>[id,1500]));
            (logs||[]).forEach(log=>{
                const id=String(log.student_id||'');
                if(!hoursByStudent.has(id))return;
                hoursByStudent.set(id,hoursByStudent.get(id)+Math.max(0,Number(log.hours_completed)||0));
                const required=Math.max(0,Number(log.hours_required)||1500);
                requiredByStudent.set(id,Math.max(requiredByStudent.get(id),required));
            });
            const totalHours=[...hoursByStudent.values()].reduce((a,b)=>a+b,0);
            const totalRequired=[...requiredByStudent.values()].reduce((a,b)=>a+b,0);
            const percent=totalRequired?Math.min(100,Math.round(totalHours/totalRequired*100)):0;
            let onTrack=0,atRisk=0,critical=0;
            hoursByStudent.forEach((hours,id)=>{
                const target=requiredByStudent.get(id)||1500;
                const pct=target?hours/target*100:0;
                if(pct>=80)onTrack++;else if(pct>=60)atRisk++;else critical++;
            });
            this.clinicalMetrics={percent,completed:totalHours,required:totalRequired,onTrack,atRisk,critical};
            this.updateClinicalUI(percent,Math.round(totalHours),onTrack,atRisk,critical);
            const requiredEl=document.getElementById('clinicalHoursRequired');
            if(requiredEl)requiredEl.textContent=totalRequired.toLocaleString();
        } catch(error) {
            console.error('[Lecturer Dashboard] Verified clinical hours failed:',error);
            const pctEl=document.getElementById('clinicalHoursPercent');
            if(pctEl)pctEl.textContent='—';
        }
    },

    updateClinicalUI(percent, completed, onTrack, atRisk, critical) {
        const elements = {
            'clinicalHoursPercent': percent + '%',
            'clinicalHoursCompleted': completed,
            'clinicalOnTrack': onTrack,
            'clinicalAtRisk': atRisk,
            'clinicalCritical': critical
        };

        Object.keys(elements).forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.textContent = elements[id];
            }
        });

        const ring = document.getElementById('clinicalRing');
        if (ring) {
            const circumference = 314;
            const offset = circumference - (percent / 100) * circumference;
            ring.style.strokeDashoffset = offset;
        }

        const bar = document.getElementById('clinicalHoursBar');
        if (bar) {
            bar.style.width = Math.min(percent, 100) + '%';
        }
    },

    // ─── LOAD RISK DATA ───
    async loadRiskData() {
        const supabase=this.getSupabaseClient();
        const students=this.assignedStudents||[];
        const units=this.assignedUnits||[];
        const studentIds=[...new Set(students.map(s=>String(s.user_id||'').trim()).filter(Boolean))];
        const attendanceStudentIds=[...this.getAssignedStudentIdentifierMap().keys()];
        const unitNames=[...new Set(units.map(u=>String(u.subject_name||'').trim()).filter(Boolean))];
        const norm=v=>String(v||'').trim().toLowerCase();
        const unitKeys=new Set(units.map(u=>norm(u.subject_name)+'|'+norm(u.block)));
        if(!supabase||!studentIds.length||!units.length){this.riskMetrics={high:0,medium:0,low:0,students:[]};this.updateRiskUI([],0,0,0);return;}
        try{
            const [attendanceResult,marksResult]=await Promise.all([
                supabase.from('geo_attendance_logs').select('student_id,unit_name,block,attendance_status,status').in('student_id',attendanceStudentIds).in('unit_name',unitNames).eq('program',this.getCurrentProgram()),
                supabase.from('student_marks').select('student_id,admission_number,subject_name,block,final_score,published,approval_status,updated_at,created_at').in('subject_name',unitNames).eq('program',this.getCurrentProgram()).eq('published',true).eq('approval_status','approved')
            ]);
            if(attendanceResult.error)throw attendanceResult.error;
            if(marksResult.error)throw marksResult.error;
            const enrollmentKeys=this.assignedEnrollmentKeys||new Set();
            const attendance=(attendanceResult.data||[]).filter(a=>unitKeys.has(norm(a.unit_name)+'|'+norm(a.block))&&enrollmentKeys.has(String(a.student_id)+'|'+norm(a.unit_name)+'|'+norm(a.block)));
            const marks=(marksResult.data||[]).filter(m=>unitKeys.has(norm(m.subject_name)+'|'+norm(m.block))&&this.isMarkForAssignedRegistration(m)&&Number.isFinite(Number(m.final_score)));
            const latestMarks=new Map();
            marks.forEach(m=>{
                const key=String(m.admission_number||m.student_id||'')+'|'+norm(m.subject_name)+'|'+norm(m.block);
                const old=latestMarks.get(key);
                if(!old||new Date(m.updated_at||m.created_at||0)>new Date(old.updated_at||old.created_at||0))latestMarks.set(key,m);
            });
            const rows=studentIds.map(id=>{
                const student=students.find(s=>String(s.user_id)===id);
                const studentIdentifiers=[id,student?.student_id,student?.admission_number].map(v=>String(v||'').trim()).filter(Boolean);
                const absences=attendance.filter(a=>studentIdentifiers.includes(String(a.student_id||'').trim())&&norm(a.attendance_status||a.status)==='absent').length;
                const studentAdmission=String(student?.student_id||student?.admission_number||'').trim();
                const studentMarks=[...latestMarks.values()].filter(m=>String(m.student_id||'')===id||String(m.admission_number||'').trim()===studentAdmission);
                const avg=studentMarks.length?studentMarks.reduce((sum,m)=>sum+Number(m.final_score),0)/studentMarks.length:null;
                const expected=Math.max(1,Number(student?.unit_count)||1);
                const coverage=Math.min(100,studentMarks.length/expected*100);
                const missingPenalty=(100-coverage)*0.3;
                const scorePenalty=avg===null?20:Math.max((this.getPassingThreshold()-avg)*1.2,0);
                const riskScore=Math.round(Math.min(100,Math.min(absences*10,50)+scorePenalty+missingPenalty));
                return {id,name:student?.full_name||'Unknown',absences,avgScore:avg===null?null:Math.round(avg),submissionRate:Math.round(coverage),riskScore,riskLevel:riskScore>50?'high':riskScore>25?'medium':'low',isPassing:avg!==null&&avg>=this.getPassingThreshold(),hasMarks:avg!==null};
            });
            this.riskMetrics.high=rows.filter(x=>x.riskLevel==='high').length;
            this.riskMetrics.medium=rows.filter(x=>x.riskLevel==='medium').length;
            this.riskMetrics.low=rows.filter(x=>x.riskLevel==='low').length;
            this.riskMetrics.students=rows.sort((a,b)=>b.riskScore-a.riskScore);
            this.updateRiskUI(rows,this.riskMetrics.high,this.riskMetrics.medium,this.riskMetrics.low);
        }catch(error){console.error('[Lecturer Dashboard] Assigned-unit risk calculation failed:',error);const el=document.getElementById('studentsAtRiskCountPanel');if(el)el.textContent='—';}
    },

    updateRiskUI(students, high, medium, low) {
        const elements = {
            'highRiskCount': high,
            'mediumRiskCount': medium,
            'lowRiskCount': low
        };

        Object.keys(elements).forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.textContent = elements[id];
            }
        });
        const interventionCount = document.getElementById('studentsAtRiskCountPanel');
        if (interventionCount) interventionCount.textContent = Number(high || 0) + Number(medium || 0);

        const container = document.getElementById('riskStudentList');
        if (!container) return;

        if (students.length === 0) {
            container.innerHTML = '<p style="color: #94a3b8; text-align: center; padding: 10px;">No risk data available.</p>';
            return;
        }

        const topRisk = students.filter(s => s.riskLevel !== 'low').slice(0, 5);

        if (topRisk.length === 0) {
            container.innerHTML = `
                <div style="text-align: center; padding: 10px; color: #10b981;">
                    <i class="fas fa-check-circle"></i> All students are low risk!
                </div>
            `;
            return;
        }

        container.innerHTML = topRisk.map(s => {
            const colors = {
                high: { bg: '#fef2f2', border: '#dc2626', text: '#dc2626', label: '🔴 HIGH' },
                medium: { bg: '#fffbeb', border: '#f59e0b', text: '#d97706', label: '🟡 MEDIUM' }
            };
            const c = colors[s.riskLevel] || colors.medium;
            const passingEmoji = s.isPassing ? '✅' : '❌';

            return `
                <div style="display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: ${c.bg}; border-radius: 8px; margin-bottom: 6px; border-left: 3px solid ${c.border};">
                    <span style="font-weight: 600; color: ${c.text}; font-size: 13.5px;">${c.label}</span>
                    <span style="flex: 1; font-size: 15px; color: #1e293b; font-weight: 500;">${s.name}</span>
                    <span style="font-size: 14.5px; color: #64748b;">${s.absences} absences</span>
                    <span style="font-size: 13.5px; font-weight: 600; color: ${s.hasMarks ? (s.isPassing ? '#10b981' : '#ef4444') : '#64748b'};">${s.hasMarks ? s.avgScore + '% ' + passingEmoji : 'No published marks'}</span>
                </div>
            `;
        }).join('');
    },

    // ─── UPDATE WELCOME BANNER ───
    updateWelcomeBanner() {
        const profile = window.lecturerDB?.getCurrentUserProfile();
        const program = this.getCurrentProgram();
        const typeLabel = this.isTVET ? 'TVET' : 'Nursing';
        const emoji = this.isTVET ? '🔧' : '🎓';
        const threshold = this.getPassingThreshold();

        // Dynamic lecturer greeting used by the reference dashboard.
        const now = new Date();
        const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', hourCycle: 'h23' }).format(now));
        let greeting = 'Good Morning';
        let greetingEmoji = '☀️';
        if (hour >= 12 && hour < 17) { greeting = 'Good Afternoon'; greetingEmoji = '☀️'; }
        else if (hour >= 17 && hour < 21) { greeting = 'Good Evening'; greetingEmoji = '🌆'; }
        else if (hour >= 21 || hour < 5) { greeting = 'Good Night'; greetingEmoji = '🌙'; }

        const lecturerName = profile?.full_name || 'Lecturer';
        const greetingEl = document.getElementById('lecturerGreetingText');
        const greetingEmojiEl = document.getElementById('lecturerGreetingEmoji');
        const heroNameEl = document.getElementById('lecturerHeroName');
        const clockEl = document.getElementById('nrdClock');
        const daypartEl = document.getElementById('nrdDaypart');
        if (greetingEl) greetingEl.textContent = greeting;
        if (greetingEmojiEl) greetingEmojiEl.textContent = greetingEmoji;
        if (heroNameEl) heroNameEl.textContent = lecturerName;
        if (clockEl) clockEl.textContent = now.toLocaleTimeString('en-GB', {hour:'2-digit', minute:'2-digit'});
        if (daypartEl) daypartEl.textContent = greetingEmoji;

        const welcomeHeader = document.getElementById('welcomeHeader');
        const welcomeBannerText = document.getElementById('welcomeBannerText');
        const studentCountDisplays = document.querySelectorAll('[id="studentCountDisplay"]');
        const unitCountDisplay = document.getElementById('unitCountDisplay');

        if (welcomeHeader) {
            welcomeHeader.textContent = profile?.full_name || 'Lecturer';
        }

        if (welcomeBannerText) {
            const totalStudents = this.assignedStudents.length || 0;
            const totalUnits = this.assignedUnits.length || 0;
            const atRisk = this.riskMetrics.high || 0;
            const riskMsg = atRisk > 0 ? `⚠️ ${atRisk} at-risk students need attention.` : '✅ All students on track!';
            welcomeBannerText.textContent =
                `${emoji} Welcome back! You have ${totalUnits} assigned units with ${totalStudents} students. ${riskMsg} (${typeLabel} - Passing: ≥${threshold}%)`;
        }

        studentCountDisplays.forEach(element => {
            element.textContent = this.assignedStudents.length || 0;
        });
        if (unitCountDisplay) {
            unitCountDisplay.textContent = this.assignedUnits.length || 0;
        }

        const currentDateTime = document.getElementById('currentDateTime');
        if (currentDateTime) {
            const now = this.getKenyaNow();
            currentDateTime.textContent = now.toLocaleDateString('en-KE', {
                timeZone: 'Africa/Nairobi',
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric'
            }) + ' · ' + this.formatKenyaTime(now, false);
        }

        const subtitle = document.getElementById('programSubtitle');
        if (subtitle) {
            subtitle.textContent = `${emoji} Program: ${program} (${typeLabel}) · Passing: ≥${threshold}%`;
        }

        const programDisplay = document.getElementById('programDisplayName');
        if (programDisplay) {
            const friendly = this.isTVET ? `${program} TVET Program` : `${program} Nursing Program`;
            programDisplay.textContent = friendly;
        }
    },

    // ─── LOAD COURSE PROGRESS ───
    async loadCourseProgress() {
        const container=document.getElementById('courseProgressList');
        if(!container)return;
        const supabase=this.getSupabaseClient();
        const students=this.assignedStudents||[];
        const units=this.assignedUnits||[];
        const ids=[...new Set(students.map(s=>String(s.user_id||'').trim()).filter(Boolean))];
        if(!supabase||!ids.length||!units.length){container.innerHTML='<p class="nrd-empty">No assigned-unit results available.</p>';return;}
        const norm=v=>String(v||'').trim().toLowerCase();
        const threshold=this.getPassingThreshold();
        try{
            // Fetch registrations and published marks once for all assigned units.
            // The previous per-unit Promise.all generated 2N requests on every refresh.
            const unitNames=[...new Set(units.map(unit=>String(unit.subject_name||'').trim()).filter(Boolean))];
            const blocks=[...new Set(units.map(unit=>String(unit.block||'').trim()).filter(Boolean))];
            const [regResult,markResult]=await Promise.all([
                supabase.from('student_unit_registrations').select('student_id,unit_name,block').in('student_id',ids).eq('program',this.getCurrentProgram()).in('unit_name',unitNames).in('block',blocks).in('status',['approved','completed']),
                supabase.from('student_marks').select('student_id,admission_number,subject_name,block,final_score,published,approval_status,updated_at,created_at').eq('program',this.getCurrentProgram()).in('subject_name',unitNames).in('block',blocks).eq('published',true).eq('approval_status','approved')
            ]);
            if(regResult.error)throw regResult.error;if(markResult.error)throw markResult.error;
            const rows=units.map(unit=>{
                const unitName=String(unit.subject_name||'').trim(),unitBlock=String(unit.block||'').trim();
                const enrolled=new Set((regResult.data||[]).filter(x=>String(x.unit_name||'').trim()===unitName&&String(x.block||'').trim()===unitBlock).map(x=>String(x.student_id)));
                const latest=new Map();
                (markResult.data||[]).filter(m=>String(m.subject_name||'').trim()===unitName&&String(m.block||'').trim()===unitBlock).forEach(m=>{
                    const score=Number(m.final_score);if(!Number.isFinite(score)||score<0||score>100||!this.isMarkForAssignedRegistration(m))return;
                    const id=String(m.admission_number||m.student_id||'').trim(),old=latest.get(id);
                    if(!old||new Date(m.updated_at||m.created_at||0)>new Date(old.updated_at||old.created_at||0))latest.set(id,m);
                });
                const scores=[...latest.values()].map(x=>Number(x.final_score));
                return {unit:unit.subject_name,avg:scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length):null,students:enrolled.size,marked:scores.length,completion:enrolled.size?Math.round(scores.length/enrolled.size*100):0,passRate:scores.length?Math.round(scores.filter(x=>x>=threshold).length/scores.length*100):null};
            });
            container.innerHTML=rows.map(p=>{
                const color=p.avg===null?'#94a3b8':p.avg>=threshold?'#16a34a':'#d97706';
                const status=p.avg===null?'Pending':p.avg>=threshold?'On track':'Needs review';
                return '<div class="nrd-course-progress-row" style="margin-bottom:10px;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:14.5px;margin-bottom:6px"><strong>'+String(p.unit).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</strong><b style="color:'+color+'">'+(p.avg===null?'No published marks':p.avg+'% · '+status)+'</b></div><div style="height:7px;background:#e5e7eb;border-radius:8px;overflow:hidden"><div style="height:100%;width:'+p.completion+'%;background:'+color+'"></div></div><div style="display:flex;justify-content:space-between;font-size:12.5px;color:#64748b;margin-top:5px"><span>'+p.marked+'/'+p.students+' marked</span><span>'+(p.passRate===null?'—':p.passRate+'% passing')+'</span></div></div>';
            }).join('');
        }catch(error){console.error('[Lecturer Dashboard] Unit progress query failed:',error);container.innerHTML='<p class="nrd-empty">Unable to load unit performance.</p>';}
    },

    // ─── LOAD TOP STUDENTS ───
    async loadTopStudents() {
        const container=document.getElementById('topStudentsList');
        if(!container)return;
        const supabase=this.getSupabaseClient(),students=this.assignedStudents||[],units=this.assignedUnits||[];
        const ids=[...new Set(students.map(s=>String(s.user_id||'').trim()).filter(Boolean))];
        const names=[...new Set(units.map(u=>String(u.subject_name||'').trim()).filter(Boolean))];
        const norm=v=>String(v||'').trim().toLowerCase(),keys=new Set(units.map(u=>norm(u.subject_name)+'|'+norm(u.block)));
        if(!supabase||!ids.length||!names.length){container.innerHTML='<div class="nrd-empty">No assigned students yet.</div>';return;}
        try{
            const {data,error}=await supabase.from('student_marks').select('student_id,admission_number,student_name,subject_name,block,final_score,published,approval_status,updated_at,created_at').in('subject_name',names).eq('program',this.getCurrentProgram()).eq('published',true).eq('approval_status','approved');
            if(error)throw error;
            const latest=new Map();
            (data||[]).forEach(m=>{
                const score=Number(m.final_score),key=String(m.admission_number||m.student_id||'')+'|'+norm(m.subject_name)+'|'+norm(m.block);
                if(!keys.has(norm(m.subject_name)+'|'+norm(m.block))||!this.isMarkForAssignedRegistration(m)||!Number.isFinite(score)||score<0||score>100)return;
                const old=latest.get(key);if(!old||new Date(m.updated_at||m.created_at||0)>new Date(old.updated_at||old.created_at||0))latest.set(key,m);
            });
            const aggregate=new Map();
            latest.forEach(m=>{const id=String(m.admission_number||m.student_id||'').trim(),matchedStudent=students.find(s=>String(s.user_id)===id||String(s.student_id||'').trim()===id||String(s.admission_number||'').trim()===id),entry=aggregate.get(id)||{name:m.student_name||matchedStudent?.full_name||'Student',scores:[]};entry.scores.push(Number(m.final_score));aggregate.set(id,entry);});
            const top=[...aggregate.values()].map(x=>({...x,avg:x.scores.reduce((a,b)=>a+b,0)/x.scores.length,units:x.scores.length})).sort((a,b)=>b.avg-a.avg).slice(0,5);
            container.innerHTML=top.length?top.map((x,i)=>'<div style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid #eef1f5"><b style="width:20px">'+(['🥇','🥈','🥉'][i]||String(i+1))+'</b><div style="flex:1;min-width:0"><strong style="font-size:13px">'+x.name+'</strong><div style="font-size:12px;color:#667085">'+x.units+' assigned units with published results</div></div><b style="font-size:15px;color:#15803d">'+Math.round(x.avg)+'%</b></div>').join(''):'<div class="nrd-empty">No approved and published marks yet.</div>';
        }catch(error){console.error('[Lecturer Dashboard] Top students failed:',error);container.innerHTML='<div class="nrd-empty">Unable to load top performers.</div>';}
    },

    // ─── LOAD ATTENDANCE ALERTS ───
    async loadAttendanceAlerts() {
        const container=document.getElementById('attendanceAlerts');if(!container)return;
        const supabase=this.getSupabaseClient(),students=this.assignedStudents||[],units=this.assignedUnits||[];
        const identifierMap=this.getAssignedStudentIdentifierMap(),ids=[...identifierMap.keys()];
        const names=[...new Set(units.map(u=>String(u.subject_name||'').trim()).filter(Boolean))];
        const norm=v=>String(v||'').trim().toLowerCase(),keys=new Set(units.map(u=>norm(u.subject_name)+'|'+norm(u.block)));
        if(!supabase||!ids.length||!names.length){container.innerHTML='<p class="nrd-empty">No assigned students.</p>';return;}
        try{
            const since=new Date(Date.now()-7*86400000).toISOString(),rows=[];
            for(let from=0;;from+=1000){
                const {data,error}=await supabase.from('geo_attendance_logs')
                    .select('student_id,student_name,unit_name,block,attendance_status,status,check_in_time')
                    .in('student_id',ids).in('unit_name',names).eq('program',this.getCurrentProgram())
                    .gte('check_in_time',since).order('check_in_time',{ascending:false}).range(from,from+999);
                if(error)throw error;rows.push(...(data||[]));if(!data||data.length<1000)break;
            }
            const counts=new Map(),enrollments=this.assignedEnrollmentKeys||new Set();
            rows.forEach(row=>{
                const key=norm(row.unit_name)+'|'+norm(row.block),rawId=String(row.student_id||'').trim();
                if(!keys.has(key)||!enrollments.has(rawId+'|'+key)||norm(row.attendance_status||row.status)!=='absent')return;
                const id=identifierMap.get(rawId)||rawId,student=students.find(s=>String(s.user_id||s.student_id||'')===id);
                const current=counts.get(id)||{name:row.student_name||student?.full_name||'Student',count:0};
                current.count++;counts.set(id,current);
            });
            const alerts=[...counts.entries()].filter(([,x])=>x.count>2).sort((a,b)=>b[1].count-a[1].count).slice(0,5);
            container.innerHTML=alerts.length?alerts.map(([,x])=>'<div style="display:flex;align-items:center;gap:8px;padding:7px 9px;background:#fff1f1;border-radius:8px;margin-bottom:6px"><strong style="flex:1;font-size:13px">'+String(x.name).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))+'</strong><b style="font-size:12.5px;color:#b42318">'+x.count+' absences / 7 days</b></div>').join(''):'<div class="nrd-empty">No repeated absences in assigned units this week.</div>';
        }catch(error){console.error('[Lecturer Dashboard] Attendance alerts failed:',error);container.innerHTML='<div class="nrd-empty">Attendance alerts unavailable.</div>';}
    },

    // ─── LOAD INTELLIGENT ALERTS ───
    async loadIntelligentAlerts() {
        try {
            const container = document.getElementById('intelligentAlerts');
            if (!container) return;

            const threshold = this.getPassingThreshold();
            const typeLabel = this.isTVET ? 'TVET' : 'Nursing';
            const emoji = this.isTVET ? '🔧' : '🎓';

            const alerts = [];

            if (this.clinicalMetrics.critical > 0) {
                alerts.push({
                    type: 'critical',
                    icon: '🚨',
                    message: `${this.clinicalMetrics.critical} students are critically below clinical hours requirement (${this.clinicalMetrics.percent}% completion)`
                });
            }

            if (this.riskMetrics.high > 0) {
                alerts.push({
                    type: 'warning',
                    icon: '⚠️',
                    message: `${this.riskMetrics.high} students are at HIGH risk - immediate intervention recommended (${typeLabel} passing: ≥${threshold}%)`
                });
            }

            if (this.metrics.pendingAttendance > 20) {
                alerts.push({
                    type: 'warning',
                    icon: '📌',
                    message: `${this.metrics.pendingAttendance} students have not checked in today - attendance pending`
                });
            }

            if (this.metrics.examsDue > 0) {
                alerts.push({
                    type: 'info',
                    icon: '📝',
                    message: `${this.metrics.examsDue} exams/CATs are scheduled and awaiting grading`
                });
            }

            const unitNames = this.assignedUnits.map(u => u.subject_name);
            if (unitNames.length > 0) {
                alerts.push({
                    type: 'success',
                    icon: '✅',
                    message: `${unitNames.length} units assigned - all courses are active (${typeLabel} grading)`
                });
            }

            if (alerts.length === 0) {
                alerts.push({
                    type: 'success',
                    icon: '🎉',
                    message: `${emoji} All systems clear! Your ${typeLabel} dashboard is up to date.`
                });
            }

            container.innerHTML = alerts.slice(0, 5).map(a => {
                const classes = {
                    critical: 'alert-critical',
                    warning: 'alert-warning',
                    info: 'alert-info',
                    success: 'alert-success'
                };
                return `
                    <div class="alert-modern ${classes[a.type] || 'alert-info'}" style="padding: 10px 14px; border-radius: 10px; margin-bottom: 6px; display: flex; align-items: center; gap: 12px; border-left: 4px solid transparent;">
                        <span style="font-size: 18px;">${a.icon}</span>
                        <span style="font-size: 15px; color: #1e293b;">${a.message}</span>
                    </div>
                `;
            }).join('');

        } catch (error) {
            console.error('Failed to load intelligent alerts:', error);
            const container = document.getElementById('intelligentAlerts');
            if (container) {
                container.innerHTML = '<p style="color: #94a3b8; text-align: center; padding: 20px;">No alerts available</p>';
            }
        }
    },

    // ─── LOAD RECENT ACTIVITY ───
    async loadRecentActivity() {
        const container=document.getElementById('recentActivityList');
        if(!container)return;
        const supabase=this.getSupabaseClient(),students=this.assignedStudents||[],units=this.assignedUnits||[];
        const ids=[...this.getAssignedStudentIdentifierMap().keys()];
        const names=[...new Set(units.map(u=>String(u.subject_name||'').trim()).filter(Boolean))];
        const norm=v=>String(v||'').trim().toLowerCase(),keys=new Set(units.map(u=>norm(u.subject_name)+'|'+norm(u.block)));
        if(!supabase||!ids.length||!units.length){container.innerHTML='<div class="nrd-empty">No assigned-unit activity available.</div>';return;}
        try{
            const program=this.getCurrentProgram();
            const [att,exams,sessions,assignments]=await Promise.all([
                supabase.from('geo_attendance_logs').select('student_id,student_name,unit_name,block,session_type,check_in_time').in('student_id',ids).in('unit_name',names).eq('program',program).order('check_in_time',{ascending:false}).limit(20),
                supabase.from('exams').select('exam_name,title,course_name,course_code,block,created_at,target_program').eq('target_program',program).order('created_at',{ascending:false}).limit(20),
                supabase.from('scheduled_sessions').select('*').eq('target_program',program).order('created_at',{ascending:false}).limit(20),
                supabase.from('online_assignments').select('title,unit_name,unit_code,block,created_at,program,created_by').eq('created_by',this.lecturerUuid).eq('program',program).order('created_at',{ascending:false}).limit(10)
            ]);
            const activities=[];
            if(!att.error)(att.data||[]).filter(x=>keys.has(norm(x.unit_name)+'|'+norm(x.block))&&(this.assignedEnrollmentKeys||new Set()).has(String(x.student_id)+'|'+norm(x.unit_name)+'|'+norm(x.block))).forEach(x=>activities.push({icon:'fa-clipboard-check',color:'#10b981',message:(x.student_name||'Student')+' checked in · '+x.unit_name,time:x.check_in_time}));
            if(!exams.error)(exams.data||[]).filter(x=>keys.has(norm(x.course_name||x.exam_name||x.title)+'|'+norm(x.block))).forEach(x=>activities.push({icon:'fa-file-alt',color:'#8b5cf6',message:'Exam created · '+(x.exam_name||x.title||x.course_name),time:x.created_at}));
            if(!sessions.error)(sessions.data||[]).filter(x=>keys.has(norm(x.unit_name||x.course_name)+'|'+norm(x.block))).forEach(x=>activities.push({icon:'fa-calendar-plus',color:'#f59e0b',message:'Teaching session scheduled · '+(x.session_title||x.title||x.unit_name),time:x.created_at}));
            if(!assignments.error)(assignments.data||[]).forEach(x=>activities.push({icon:'fa-file-lines',color:'#0875ee',message:'Assignment created · '+x.title,time:x.created_at}));
            activities.sort((a,b)=>new Date(b.time||0)-new Date(a.time||0));
            container.innerHTML=activities.length?activities.slice(0,6).map(x=>'<div style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid #eef1f5"><span style="width:27px;height:27px;display:grid;place-items:center;border-radius:8px;background:'+x.color+'18;color:'+x.color+'"><i class="fas '+x.icon+'"></i></span><div style="flex:1;min-width:0"><div style="font-size:12.5px;color:#344054">'+x.message+'</div><small style="font-size:12px;color:#98a2b3">'+(x.time?this.timeAgo(new Date(x.time)):'')+'</small></div></div>').join(''):'<div class="nrd-empty">No recent activity in your assigned units.</div>';
        }catch(error){console.error('[Lecturer Dashboard] Scoped recent activity failed:',error);container.innerHTML='<div class="nrd-empty">Activity feed unavailable.</div>';}
    },

    // ─── TIME AGO HELPER ───
    timeAgo(date) {
        const now = new Date();
        const diff = Math.floor((now - date) / 1000);

        if (diff < 60) return 'Just now';
        if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
        if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
        if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
        return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    },

    // ─── UPDATE LAST UPDATED ───
    updateLastUpdated() {
        const el = document.getElementById('lastUpdatedTime');
        if (el) {
            el.textContent = `Last updated: ${this.formatKenyaTime(this.getKenyaNow(), true)}`;
        }

        const status = document.getElementById('nrdLiveStatus');
        if (status) {
            status.innerHTML = '<i class="fas fa-circle"></i> Live';
            status.classList.remove('refreshing');
        }
    },

    // ─── LIVE CLOCK ───
    startLiveClock() {
        if (this.liveClockInterval) clearInterval(this.liveClockInterval);
        this.updateTimeGreeting();

        this.liveClockInterval = setInterval(() => {
            this.updateTimeGreeting();
        }, 30000);
    },

    // ─── START AUTO REFRESH ───
    startAutoRefresh() {
        if (this.refreshInterval) clearInterval(this.refreshInterval);
        this.refreshInterval = setInterval(async () => {
            const dashboard = document.getElementById('dashboard-content');
            const visible = !!dashboard && dashboard.classList.contains('active') &&
                getComputedStyle(dashboard).display !== 'none';
            if (document.hidden || !visible || this._refreshInProgress || this.isRefreshing) return;
            // refresh() owns the in-flight lock; do not set it here or it will
            // reject its own refresh call.
            await this.refresh({ silent: true });
        }, Math.max(this.CACHE_DURATION, 120000));
        console.log('🔄 Lecturer dashboard auto-refresh enabled (2-minute minimum, visible tab only).');
    },

    // ─── CHARTS ───
    async loadCharts() {
        if (this._chartsLoading) {
            console.log('⏭️ loadCharts already running, skipping');
            return;
        }
        this._chartsLoading = true;

        console.log('📊 Loading lecturer charts...');

        this.getCurrentProgram();

        try {
            const supabase = this.getSupabaseClient();
            if (!supabase) return;

            const program = this.getCurrentProgram();
            const typeLabel = this.isTVET ? 'TVET' : 'Nursing';
            const emoji = this.isTVET ? '🔧' : '🎓';

            // Lecturer analytics must be scoped to students assigned to this lecturer,
            // just as the main student metrics are scoped through approved unit registrations.
            const students = this.assignedStudents || [];

            // ─── 1. GENDER DISTRIBUTION CHART ───
            const maleCount = students?.filter(s => s.gender === 'Male' || s.gender === 'M').length || 0;
            const femaleCount = students?.filter(s => s.gender === 'Female' || s.gender === 'F').length || 0;
            const otherCount = students?.filter(s => s.gender && !['Male', 'M', 'Female', 'F'].includes(s.gender)).length || 0;

            const ctx2 = document.getElementById('studentDistributionChart');
            if (ctx2) {
                const existing = Chart.getChart(ctx2);
                if (existing) existing.destroy();
                if (this.chartInstances.distribution) {
                    this.chartInstances.distribution.destroy();
                    this.chartInstances.distribution = null;
                }
                this.chartInstances.distribution = new Chart(ctx2, {
                    type: 'doughnut',
                    data: {
                        labels: ['Male', 'Female', 'Other'],
                        datasets: [{
                            data: [maleCount, femaleCount, otherCount],
                            backgroundColor: this.isTVET ? ['#7c3aed', '#8b5cf6', '#a78bfa'] : ['#4C1D95', '#FDB913', '#94a3b8'],
                            borderWidth: 0
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                position: 'bottom',
                                labels: { padding: 15, font: { size: 12, weight: '500' } }
                            },
                            title: {
                                display: true,
                                text: `${emoji} Gender Distribution - ${program} (${typeLabel})`,
                                font: { size: 14, weight: '700' },
                                padding: { bottom: 10 },
                                color: '#0F172A'
                            }
                        }
                    }
                });
                console.log('✅ Gender distribution chart updated');
            }

            // ─── 2. PERFORMANCE CHART ───
            const studentIds = students?.map(s => s.user_id) || [];
            let marksData = [];
            if (studentIds.length > 0) {
                const { data: marks } = await supabase
                    .from('student_marks')
                    .select('student_id,admission_number,subject_name,block,final_score,published,approval_status,updated_at,created_at')
                    .in('subject_name', [...new Set((this.assignedUnits || []).map(u => String(u.subject_name || '').trim()).filter(Boolean))])
                    .eq('program', program);
                marksData = marks || [];
            }

            const normChart = value => String(value || '').trim().toLowerCase();
            const assignedUnitKeys = new Set((this.assignedUnits || []).map(u =>
                normChart(u.subject_name) + '|' + normChart(u.block)
            ));
            const latestPublished = new Map();
            marksData.forEach(m => {
                const score=Number(m.final_score ?? m.score);
                const key=normChart(m.subject_name)+'|'+normChart(m.block);
                if(m.published!==true||normChart(m.approval_status)!=='approved'||!assignedUnitKeys.has(key)||!this.isMarkForAssignedRegistration(m)||!Number.isFinite(score)||score<0||score>100)return;
                const rowKey=String(m.admission_number||m.student_id||'')+'|'+key,old=latestPublished.get(rowKey);
                if(!old||new Date(m.updated_at||m.created_at||0)>new Date(old.updated_at||old.created_at||0))latestPublished.set(rowKey,m);
            });
            const validPublishedMarks=[...latestPublished.values()];
            const scores=validPublishedMarks.map(m=>Number(m.final_score ?? m.score));
            const gradeBands=this.isTVET?[80,65,50]:[75,65,60];
            const gradeBuckets=[
                scores.filter(score=>score>=gradeBands[0]).length,
                scores.filter(score=>score>=gradeBands[1]&&score<gradeBands[0]).length,
                scores.filter(score=>score>=gradeBands[2]&&score<gradeBands[1]).length,
                scores.filter(score=>score<gradeBands[2]).length
            ];
            const averageScore=scores.length?Math.round(scores.reduce((sum,score)=>sum+score,0)/scores.length):null;
            const legendValues=['nrdGradeDistinction','nrdGradeCredit','nrdGradePass','nrdGradeFail'];
            legendValues.forEach((id,index)=>{const el=document.getElementById(id);if(el)el.textContent=gradeBuckets[index];});
            const legendLabels=this.isTVET?['Distinction (≥80%)','Credit (65–79%)','Pass (50–64%)','Below 50%']:['Distinction (≥75%)','Credit (65–74%)','Pass (60–64%)','Below 60%'];
            document.querySelectorAll('#nrdGradeLegend .nrd-grade-label').forEach((el,index)=>{if(legendLabels[index])el.textContent=legendLabels[index];});
            const totalEl=document.getElementById('nrdGradeTotal');
            if(totalEl)totalEl.textContent=scores.length?'Approved & published results: '+scores.length:'No approved and published marks yet';
            const averageEl=document.getElementById('nrdPerformanceAverage');
            if(averageEl)averageEl.textContent=averageScore===null?'—':averageScore+'%';
            const unitAverageEl=document.getElementById('liUnitAverage');
            if(unitAverageEl)unitAverageEl.textContent=averageScore===null?'—':averageScore+'%';

            const ctx1 = document.getElementById('performanceChart');
            if (ctx1) {
                const existing = Chart.getChart(ctx1);
                if (existing) existing.destroy();
                if (this.chartInstances.performance) {
                    this.chartInstances.performance.destroy();
                    this.chartInstances.performance = null;
                }
                this.chartInstances.performance = new Chart(ctx1, {
                    type: 'doughnut',
                    data: {
                        labels: ['Distinction (≥75%)', 'Credit (65–74%)', 'Pass (50–64%)', 'Below 50%'],
                        datasets: [{
                            data: scores.length ? gradeBuckets : [1,0,0,0],
                            backgroundColor: ['#22a447','#1685ed','#f2b900','#ef4444'],
                            borderWidth: 0,
                            hoverOffset: 4
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        cutout: '70%',
                        plugins: {
                            legend: { display: false },
                            tooltip: { enabled: scores.length > 0 },
                            title: { display: false }
                        }
                    }
                });
                console.log('✅ Published grade distribution updated:', {count:scores.length,average:averageScore,buckets:gradeBuckets});
            }

            // ─── 3. ATTENDANCE TREND CHART ───
            const ctx3 = document.getElementById('attendanceTrendChart');
            if (ctx3) {
                const existing = Chart.getChart(ctx3);
                if (existing) existing.destroy();
                if (this.chartInstances.trend) {
                    this.chartInstances.trend.destroy();
                    this.chartInstances.trend = null;
                }

                const normAttendance=value=>String(value||'').trim().toLowerCase();
                const attendanceIdentifierMap=this.getAssignedStudentIdentifierMap();
                const assignedStudentIds=[...attendanceIdentifierMap.keys()];
                const assignedNames=[...new Set((this.assignedUnits||[]).map(u=>String(u.subject_name||'').trim()).filter(Boolean))];
                const assignedKeys=new Set((this.assignedUnits||[]).map(u=>normAttendance(u.subject_name)+'|'+normAttendance(u.block)));
                const chartDays=[];
                for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);d.setHours(0,0,0,0);chartDays.push(d);}
                const weekDays=chartDays.map(d=>d.toLocaleDateString('en-KE',{weekday:'short',timeZone:'Africa/Nairobi'}));
                const attendanceResults=await Promise.all(chartDays.map(async day=>{
                    const start=day.toISOString(),end=new Date(day.getTime()+86400000).toISOString();
                    if(!assignedStudentIds.length||!assignedNames.length)return {count:0};
                    const {data,error}=await supabase.from('geo_attendance_logs')
                        .select('student_id,unit_name,block,attendance_status,status,check_in_time')
                        .in('student_id',assignedStudentIds).in('unit_name',assignedNames).eq('program',program)
                        .gte('check_in_time',start).lt('check_in_time',end);
                    if(error)throw error;
                    const enrollmentKeys=this.assignedEnrollmentKeys||new Set();
                    const present=new Set((data||[]).filter(row=>assignedKeys.has(normAttendance(row.unit_name)+'|'+normAttendance(row.block))&&enrollmentKeys.has(String(row.student_id)+'|'+normAttendance(row.unit_name)+'|'+normAttendance(row.block))&&['present','verified'].includes(normAttendance(row.attendance_status||row.status))).map(row=>attendanceIdentifierMap.get(String(row.student_id||''))||String(row.student_id||'')));
                    return {count:present.size};
                }));
                const attendanceData=attendanceResults.map(x=>x.count);

                this.chartInstances.trend = new Chart(ctx3, {
                    type: 'line',
                    data: {
                        labels: weekDays,
                        datasets: [{
                            label: `Attendance - ${typeLabel}`,
                            data: attendanceData,
                            borderColor: this.isTVET ? '#8b5cf6' : '#4C1D95',
                            backgroundColor: this.isTVET ? 'rgba(139,92,246,0.1)' : 'rgba(76, 29, 149, 0.1)',
                            fill: true,
                            tension: 0.4,
                            pointBackgroundColor: this.isTVET ? '#8b5cf6' : '#4C1D95',
                            pointBorderColor: this.isTVET ? '#8b5cf6' : '#4C1D95',
                            pointRadius: 4
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { display: false },
                            title: {
                                display: true,
                                text: `${emoji} Attendance Trend - ${program} (${typeLabel})`,
                                font: { size: 14, weight: '700' },
                                padding: { bottom: 10 },
                                color: '#0F172A'
                            }
                        },
                        scales: {
                            y: {
                                beginAtZero: true,
                                title: {
                                    display: true,
                                    text: 'Students Present',
                                    font: { weight: '500' }
                                }
                            }
                        }
                    }
                });
                console.log('✅ Attendance trend chart updated');
            }

            console.log(`✅ All charts updated for ${program} (${typeLabel})`);

        } catch (error) {
            console.error('❌ Error loading charts:', error);
        } finally {
            this._chartsLoading = false;
        }
    },

    // ─── SETUP EVENT LISTENERS ───
    setupEventListeners() {
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'r') {
                e.preventDefault();
                this.refresh();
            }
        });

        // Refresh immediately when the lecturer returns to the dashboard
        // after the browser tab has been hidden for a while.
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && this._initialized) {
                this.updateTimeGreeting();
            }
        });

        console.log('✅ Event listeners setup complete');
    },

    // ─── REFRESH ───
    async refresh(options = {}) {
        const silent = options.silent === true;
        if (this.isRefreshing || this._refreshInProgress) return;
        if (!this._initialized && !this._initializing && !silent) return;

        this.isRefreshing = true;
        this._refreshInProgress = true;
        const status = document.getElementById('nrdLiveStatus');
        if (status) {
            status.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Updating';
            status.classList.add('refreshing');
        }

        try {
            const auth = await this.ensureSupabaseSession();
            this.lecturerUuid = auth.session.user.id;
            this.getCurrentProgram();
            const resolvedLecturerId = await this.resolveLecturerId();
            if (!this.lecturerUuid) throw new Error('Your authenticated lecturer identity could not be verified. Refresh stopped to prevent showing default lecturer data.');
            this.setCacheKey();

            await Promise.all([
                this.runDashboardTask(() => this.loadAssignedUnits(), 8000, 'Assigned units refresh'),
                this.runDashboardTask(() => this.loadNextClassAndExam(), 8000, 'Timetable refresh')
            ]);
            await this.loadAssignedStudents();

            this.updateWelcomeBanner();
            this.loadQuickStats();
            // Refresh headline values together, then refresh secondary panels one at a
            // time so a manual/automatic refresh cannot recreate the original query burst.
            await Promise.all([
                this.runDashboardTask(() => this.loadMetrics(), 10000, 'Metrics refresh'),
                this.runDashboardTask(() => this.loadAttendanceMetrics(), 10000, 'Attendance refresh'),
                this.runDashboardTask(() => this.loadClinicalHours(), 10000, 'Clinical hours refresh')
            ]);
            const refreshTasks = [
                ['Risk refresh', () => this.loadRiskData()],
                ['Course progress refresh', () => this.loadCourseProgress()],
                ['Top students refresh', () => this.loadTopStudents()],
                ['Attendance alerts refresh', () => this.loadAttendanceAlerts()],
                ['Intelligent alerts refresh', () => this.loadIntelligentAlerts()],
                ['Recent activity refresh', () => this.loadRecentActivity()],
                ['Charts refresh', () => this.loadCharts()],
                ['Workload insights refresh', () => this.loadWorkloadInsights()]
            ];
            for (const [label, task] of refreshTasks) {
                await this.runDashboardTask(task, 12000, label);
            }

            this.updateTimeGreeting();
            this.updateLastUpdated();
            this.updateProgramBadge();
            this.updateDashboardGradingInfo();
            this.saveToCache();

            if (status) {
                status.innerHTML = '<i class="fas fa-circle"></i> Live';
                status.classList.remove('refreshing');
            }
            if (!silent && window.LecturerUI) {
                window.LecturerUI.showNotification('Dashboard refreshed successfully!', 'success');
            }
        } catch (error) {
            console.error('❌ Lecturer dashboard refresh failed; cached values retained:', error);
            if (status) {
                status.innerHTML = '<i class="fas fa-exclamation-circle"></i> Showing last saved data';
                status.classList.remove('refreshing');
            }
            if (!silent && window.LecturerUI) {
                window.LecturerUI.showNotification('Could not refresh live data. Last saved dashboard values are still shown.', 'warning');
            }
        } finally {
            this.isRefreshing = false;
            this._refreshInProgress = false;
        }
    },

    // ─── DESTROY ───
    destroy() {
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
            this.refreshInterval = null;
        }

        Object.keys(this.chartInstances).forEach(key => {
            if (this.chartInstances[key]) {
                this.chartInstances[key].destroy();
                this.chartInstances[key] = null;
            }
        });

        console.log('🗑️ Dashboard destroyed');
    }
};

// ─── INITIALIZE ───
document.addEventListener('DOMContentLoaded', function() {
    setTimeout(() => LecturerDashboard.init(), 500);
});

// ─── GLOBAL EXPOSURE ───
window.LecturerDashboard = LecturerDashboard;
window.refreshDashboard = () => LecturerDashboard.refresh();

console.log('✅ LecturerDashboard module loaded - Complete upgraded version');
console.log('📊 Features:');
console.log('   • Metrics & Stats Cards');
console.log('   • Clinical Hours Tracker');
console.log('   • Attendance Deep Dive (Present/Absent/Pending/Location)');
console.log('   • Early Warning System (Risk Monitoring)');
console.log('   • Course Progress with Visual Bars');
console.log('   • Top Students Ranking');
console.log('   • Intelligent Alerts');
console.log('   • Attendance Alerts');
console.log('   • Recent Activity Feed');
console.log('   • Charts (Performance, Distribution, Trend)');
console.log('   • Auto-refresh every 30 seconds');
console.log('   • Keyboard shortcut: Ctrl+R to refresh');
console.log('   • TVET/Nursing Support: ✅ Enabled');
