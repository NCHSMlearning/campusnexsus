/* ================================================================
   LECTURER REPORTS — MARKS-INTEGRATED MODULE
   Version: 2026-12-25-final1
   Source of marks: student_marks
   Student/class source: consolidated_user_profiles_table
   Assignment source: lecturer_subject_assignments

   FINAL AUDIT (2026-12-25):
   - lecturer_subject_assignments.lecturer_id stores the STAFF RECORD id
     (09b84122-...), NOT the auth UUID (9f1452e8-...).
   - Identity is resolved asynchronously with fallbacks.
   - submissionPayloadFromForm is ASYNC and resolves the auth UUID
     directly from supabase.auth.getUser() when window.currentUser is
     empty — this satisfies the RLS policy
     WITH CHECK (auth.uid() = lecturer_user_id).
   - Payload sends BOTH column names:
       title/document_title, block/class_block
     so the DB works whether or not you ran the ALTER TABLE.
   - attachment_* columns are NOT sent on update; only attachment_count.
   - Reader functions (renderSubmittedReports, editReturnedReport) read
     title/block with fallbacks to document_title/class_block.
   - openSubmissionAttachment accepts a submission id and lists the
     storage folder to find the file.
   - Bootstrap listens on DOCUMENT for 'lecturerMainReady'
     (matches lecturer-main.js which uses document.dispatchEvent).
================================================================ */

(function () {
    'use strict';

    const LecturerReports = window.LecturerReports || {};

    LecturerReports.reports = Array.isArray(LecturerReports.reports)
        ? LecturerReports.reports
        : [];

    LecturerReports.currentFilters = LecturerReports.currentFilters || {
        search: '',
        type: 'all',
        unit: 'all',
        date: 'all'
    };

    LecturerReports.currentReport = null;
    LecturerReports.submittedRows = Array.isArray(LecturerReports.submittedRows) ? LecturerReports.submittedRows : [];
    LecturerReports.submittedFilters = LecturerReports.submittedFilters || { search: '', documentType: '', status: '' };
    LecturerReports._cache = LecturerReports._cache || {};
    LecturerReports._initialized = false;
    LecturerReports._submissionInFlight = false;

    /* ============================================================
       DATABASE
    ============================================================ */

    function db() {
        // The lecturer portal's canonical Supabase client is owned by LecturerDatabase.
        // Prefer it first; window.supabase may be the CDN namespace, not a client.
        const candidates = [
            window.lecturerDB?.supabase,
            window.supabaseClient,
            window._supabase,
            window.db?.supabase,
            window.db,
            window.sb,
            window.supabase
        ];
        return candidates.find(candidate =>
            candidate && typeof candidate.from === 'function' &&
            candidate.auth && typeof candidate.auth.getUser === 'function'
        ) || null;
    }

    function esc(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function currentProgram() {
        return window.CURRENT_PROGRAM || window.currentProgram || 'KRCHN';
    }

    function currentProgramType() {
        if (typeof window.getProgramType === 'function') {
            try { return window.getProgramType(); } catch (_) {}
        }
        return window.CURRENT_PROGRAM_TYPE || 'KRCHN';
    }

    function currentAcademicYear() {
        return String(document.getElementById('reportAcademicYear')?.value || new Date().getFullYear()).trim();
    }

    function currentSubmissionAcademicYear() {
        return String(document.getElementById('submissionAcademicYear')?.value || currentAcademicYear()).trim();
    }

    let _institutionContextPromise = null;

    async function currentInstitutionId() {
        const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
        const existing = String(
            profile.institution_id || window.CURRENT_INSTITUTION_ID ||
            window.currentInstitutionId || ''
        ).trim();
        if (existing) return existing;

        // Share one context-resolution request across simultaneous report loaders.
        // Multiple dashboard auto-init hooks can request the same context together.
        if (!_institutionContextPromise) {
            _institutionContextPromise = (async () => {
                let resolved = '';
                try {
                    resolved = String(await window.lecturerDB?.ensureCurrentInstitutionContext?.() || '').trim();
                } catch (error) {
                    console.warn('[Reports] lecturerDB institution resolver did not complete; checking authenticated profile:', error);
                }
                if (resolved) return resolved;

                // Authenticated, institution-scoped fallback. Never trust a school code
                // or browser-supplied institution id as a database tenant identifier.
                const client = db();
                if (!client) return '';
                const { data: authData, error: authError } = await client.auth.getUser();
                if (authError || !authData?.user?.id) return '';
                const { data: row, error: profileError } = await client
                    .from('consolidated_user_profiles_table')
                    .select('user_id, role, institution_id, program, department, full_name')
                    .eq('user_id', authData.user.id)
                    .maybeSingle();
                if (profileError) throw profileError;
                const role = String(row?.role || '').toLowerCase();
                if (!row?.institution_id || !['lecturer', 'hod', 'instructor', 'teacher'].includes(role)) return '';
                if (window.lecturerDB) window.lecturerDB.currentUserProfile = { ...(window.lecturerDB.currentUserProfile || {}), ...row };
                window.CURRENT_INSTITUTION_ID = String(row.institution_id);
                window.currentInstitutionId = String(row.institution_id);
                return String(row.institution_id);
            })().finally(() => { _institutionContextPromise = null; });
        }
        const id = String(await _institutionContextPromise || '').trim();
        if (!id) throw new Error('Your institution could not be verified from your authenticated lecturer profile. Reports will not load without institution scope.');
        return id;
    }

    function normalizeProgram(value) {
        return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    function programsMatch(left, right) {
        const a = normalizeProgram(left), b = normalizeProgram(right);
        if (!a || !b || a === b || a.includes(b) || b.includes(a)) return true;
        const aliases = new Set(['krchn','nursing','nursingprogram','nursingprogramme','krchnnursing','kenyaregisteredcommunityhealthnursing']);
        return (a === 'krchn' && aliases.has(b)) || (b === 'krchn' && aliases.has(a));
    }

    /* ============================================================
       LECTURER IDENTITY RESOLUTION
    ============================================================ */

    const _identityCache = {
        authUuid: null,
        staffId: null,
        email: null,
        name: null,
        resolved: false,
        promise: null
    };

    function currentLecturerEmailSync() {
        const u = window.currentUser || {};
        const lecturer = window.me_currentLecturer || {};

        const direct = (
            u.email ||
            lecturer?.staff?.email ||
            lecturer?.profile?.email ||
            ''
        );
        if (direct) return direct;

        try {
            const s = JSON.parse(
                localStorage.getItem('lecturerSession') ||
                sessionStorage.getItem('lecturerSession') ||
                '{}'
            );
            return s.email || '';
        } catch (_) {
            return '';
        }
    }

    function currentLecturerIdSync() {
        const u = window.currentUser || {};
        const lecturer = window.me_currentLecturer || {};

        const staffId =
            lecturer?.staff?.id ||
            window.CORRECT_LECTURER_ID ||
            _identityCache.staffId ||
            '';

        if (staffId) return String(staffId);

        if (u.staff_id) return String(u.staff_id);
        if (u.id) return String(u.id);
        if (lecturer?.profile?.id) return String(lecturer.profile.id);

        return '';
    }

    async function resolveLecturerIdentity() {
        if (_identityCache.resolved) return _identityCache;
        if (_identityCache.promise) return _identityCache.promise;

        _identityCache.promise = (async () => {
            const supabase = db();
            if (!supabase) throw new Error('Reports could not connect to the lecturer database.');
            const { data: authData, error: authError } = await supabase.auth.getUser();
            if (authError) throw authError;
            const user = authData?.user;
            if (!user?.id) throw new Error('Lecturer sign-in session is unavailable.');

            const { data: identity, error } = await supabase.rpc('current_lecturer_staff_assignment_identity');
            if (error) throw error;
            if (!identity?.id || String(identity.id) !== String(user.id) || !identity.assignment_id) {
                throw new Error('Lecturer assignment mapping is missing or ambiguous. Ask the institution administrator to reconcile your assignments.');
            }

            _identityCache.authUuid = user.id;
            _identityCache.staffId = String(identity.assignment_id);
            _identityCache.email = user.email || currentLecturerEmailSync();
            _identityCache.name = window.lecturerDB?.getCurrentUserProfile?.()?.full_name || user.user_metadata?.full_name || '';
            _identityCache.program = identity.program || '';
            _identityCache.resolved = true;
            window.CORRECT_LECTURER_ID = String(identity.assignment_id);
            return _identityCache;
        })().catch(error => {
            _identityCache.resolved = false;
            _identityCache.staffId = null;
            console.error('[Reports] secure lecturer identity resolution failed:', error);
            throw error;
        }).finally(() => {
            _identityCache.promise = null;
        });
        return _identityCache.promise;
    }

    /* ============================================================
       GRADING
    ============================================================ */

    function grading(score, programType) {
        const n = Number(score) || 0;
        const type = programType || currentProgramType();

        if (type === 'TVET') {
            if (n >= 80) return { grade: 'A', rating: 'MASTERY', points: 4.0 };
            if (n >= 65) return { grade: 'B', rating: 'PROFICIENT', points: 3.0 };
            if (n >= 50) return { grade: 'C', rating: 'COMPETENT', points: 2.0 };
            return { grade: 'E', rating: 'NOT YET COMPETENT', points: 0.0 };
        }

        if (n >= 75) return { grade: 'A', rating: 'Distinction', points: 4.0 };
        if (n >= 65) return { grade: 'B', rating: 'Credit', points: 3.0 };
        if (n >= 60) return { grade: 'C', rating: 'Pass', points: 2.0 };
        return { grade: 'D', rating: 'Fail', points: 0.0 };
    }

    function passingThreshold(programType) {
        return (programType || currentProgramType()) === 'TVET' ? 50 : 60;
    }

    function calculateTotal(cat1, cat2, exam, type) {
        const c1 = Math.max(0, Math.min(Number(cat1) || 0, 30));
        const c2 = Math.max(0, Math.min(Number(cat2) || 0, 30));
        const ex = Math.max(0, Math.min(Number(exam) || 0, 70));

        let total = 0;

        switch (type || 'full') {
            case 'single_cat':
                total = c1 + ex;
                break;
            case 'exam_only':
                total = Math.max(0, Math.min(Number(exam) || 0, 100));
                break;
            case 'cats_only':
                total = ((c1 + c2) / 60) * 100;
                break;
            case 'cat_only':
                total = (c1 / 30) * 100;
                break;
            case 'full':
            default:
                total = (((c1 + c2) / 60) * 30) + ex;
                break;
        }

        return Math.round(total * 10) / 10;
    }

    function normalizeMark(row) {
        const assessmentType = row.assessment_type || 'full';

        const cat1 = Math.max(0, Math.min(Number(row.cat1_score) || 0, 30));
        const cat2 = Math.max(0, Math.min(Number(row.cat2_score) || 0, 30));
        const exam = Math.max(0, Math.min(Number(row.exam_score) || 0, 70));

        const storedFinal = Number(row.final_score);
        const total = Number.isFinite(storedFinal)
            ? Math.max(0, Math.min(storedFinal, 100))
            : calculateTotal(cat1, cat2, exam, assessmentType);

        const gradeInfo = grading(total, currentProgramType());

        return {
            id: row.id,
            admission: row.admission_number || '',
            name: row.student_name || 'Unknown',
            block: row.block || '',
            unit: row.subject_name || '',
            academicYear: row.academic_year || '',
            assessmentType,

            cat1,
            cat2,
            exam,
            total,

            grade: row.grade || gradeInfo.grade,
            rating: gradeInfo.rating,
            points: gradeInfo.points,

            approvalStatus: row.approval_status || 'draft',
            published: row.published === true,

            retakeScore: row.retake_score != null
                ? Math.max(0, Math.min(Number(row.retake_score) || 0, 100))
                : null,
            retakeCount: Number(row.retake_count) || 0,
            retakeStatus: row.retake_status || '',

            createdAt: row.created_at || null,
            updatedAt: row.updated_at || null
        };
    }

    /* ============================================================
       LOAD ASSIGNMENTS
    ============================================================ */

    async function loadAssignedUnits(options = {}) {
        const supabase = db();
        if (!supabase) {
            throw new Error('Reports could not connect to the database. Check the lecturer database session.');
        }

        // The main portal can dispatch its ready event before the lecturer identity
        // has finished resolving. Retry briefly instead of permanently rendering empty selects.
        let identity = null;
        let lecturerId = '';
        const attempts = options.retryIdentity === false ? 1 : 6;
        for (let attempt = 0; attempt < attempts; attempt++) {
            identity = await resolveLecturerIdentity();
            lecturerId = String(identity?.staffId || currentLecturerIdSync() || '').trim();
            if (lecturerId) break;
            if (attempt < attempts - 1) {
                _identityCache.resolved = false;
                _identityCache.promise = null;
                await new Promise(resolve => setTimeout(resolve, 300));
            }
        }

        if (!lecturerId) {
            throw new Error('Your lecturer/staff ID is not ready. Reopen Reports after the lecturer portal finishes loading.');
        }

        const institutionId = await currentInstitutionId();

        const sessionsId = String(window.LecturerSessions?.lecturerAssignmentId || '').trim();
        if (sessionsId && sessionsId !== lecturerId) {
            console.warn('[Reports] Sessions identity differs from the authenticated staff assignment; using the verified lecturer assignment.');
        }

        const key = `assignments:${institutionId}:${lecturerId}`;
        if (Array.isArray(LecturerReports._cache[key])) {
            return LecturerReports._cache[key];
        }

        const { data: rowsData, error: assignmentError } = await supabase
            .from('lecturer_subject_assignments')
            .select('id, subject_name, subject_code, block, program, academic_year, lecturer_id, lecturer_name, institution_id')
            .eq('lecturer_id', lecturerId)
            .eq('institution_id', institutionId);
        if (assignmentError) throw assignmentError;
        const rows = (rowsData || []).filter(a =>
            String(a.lecturer_id || '') === lecturerId &&
            String(a.institution_id || '') === institutionId &&
            (a.subject_name || a.subject_code) &&
            !/^(select|choose)\s+(course|unit)/i.test(String(a.subject_name || a.subject_code || '').trim())
        );

        LecturerReports._cache[key] = rows;
        console.log(`📚 [Reports] loaded ${rows.length} institution-scoped assigned unit(s) for lecturer ${lecturerId}`);
        return rows;
    }

    function assignmentMatches(mark, assignments) {
        if (!assignments.length) return false;

        return assignments.some(a => {
            const unitMatch =
                a.subject_name === mark.unit ||
                a.subject_code === mark.unit;

            if (!unitMatch) return false;

            const blockMatch =
                !a.block ||
                !mark.block ||
                a.block === mark.block;

            const programMatch = programsMatch(a.program, currentProgram());

            // Assignment academic_year is the allocation/intake context, not a
            // historical restriction on which academic year's marks this lecturer may report.
            // The selected report year is already applied to the student_marks query.
            return blockMatch && programMatch;
        });
    }

    /* ============================================================
       LOAD MARKS
    ============================================================ */

    async function loadMarks(options = {}) {
        const supabase = db();
        if (!supabase) throw new Error('Supabase/database connection unavailable.');

        const assignments = await loadAssignedUnits();

        if (!assignments.length) {
            return { marks: [], assignments: [], students: [] };
        }

        const year = String(options.year || currentAcademicYear());
        const institutionId = await currentInstitutionId();

        const unitNames = [
            ...new Set(
                assignments
                    .map(a => a.subject_name)
                    .filter(Boolean)
            )
        ];

        if (!unitNames.length) {
            return { marks: [], assignments, students: [] };
        }

        let markQuery = supabase
            .from('student_marks')
            .select(`
                id,
                admission_number,
                student_name,
                block,
                subject_name,
                academic_year,
                assessment_type,
                cat1_score,
                cat2_score,
                exam_score,
                final_score,
                grade,
                approval_status,
                published,
                retake_score,
                retake_count,
                retake_status,
                created_at,
                updated_at,
                program,
                institution_id
            `)
            .in('subject_name', unitNames)
            .eq('institution_id', institutionId);
        if (/^\d{4}(?:\/\d{4})?$/.test(year)) {
            // A calendar-year filter must also include academic-year values such as 2026/2027.
            markQuery = markQuery.ilike('academic_year', year.slice(0, 4) + '%');
        } else {
            markQuery = markQuery.eq('academic_year', year);
        }
        const { data: markRows, error: markError } = await markQuery;
        if (markError) throw markError;

        let marks = (markRows || []).map(normalizeMark);

        marks = marks.filter(m => assignmentMatches(m, assignments) && programsMatch(m.program, currentProgram()));

        if (options.unit) {
            marks = marks.filter(m => m.unit === options.unit);
        }

        if (options.block && options.block !== 'all') {
            marks = marks.filter(m => m.block === options.block);
        }

        const admissions = [...new Set(
            marks.map(m => m.admission).filter(Boolean)
        )];

        let students = [];

        // Consolidated marksheets need the complete class roster, not only learners
        // who already have a mark row. Otherwise an assigned unit with no published
        // results incorrectly appears as "0 learners · 0 units".
        if (options.includeRoster === true || admissions.length) {
            let studentQuery = supabase
                .from('consolidated_user_profiles_table')
                .select('student_id, full_name, block, intake_year, program, institution_id')
                .eq('role', 'student')
                .eq('institution_id', institutionId);
            if (options.includeRoster !== true && admissions.length) {
                studentQuery = studentQuery.in('student_id', admissions);
            }
            const { data: studentRows, error: studentError } = await studentQuery;
            if (studentError) {
                console.warn('LecturerReports: student profile lookup failed', studentError);
                if (options.includeRoster === true) throw studentError;
            }
            students = studentRows || [];
        }

        const studentMap = {};
        students.forEach(s => {
            studentMap[s.student_id] = s;
        });

        marks = marks.map(m => {
            const s = studentMap[m.admission];
            return {
                ...m,
                studentName: s?.full_name || m.name,
                intakeYear: s?.intake_year || '',
                studentProgram: s?.program || currentProgram()
            };
        });

        return { marks, assignments, students };
    }

    /* ============================================================
       STATISTICS
    ============================================================ */

    function average(values) {
        const nums = values.map(Number).filter(Number.isFinite);
        if (!nums.length) return 0;
        return nums.reduce((a, b) => a + b, 0) / nums.length;
    }

    function median(values) {
        const nums = values
            .map(Number)
            .filter(Number.isFinite)
            .sort((a, b) => a - b);

        if (!nums.length) return 0;

        const middle = Math.floor(nums.length / 2);

        return nums.length % 2
            ? nums[middle]
            : (nums[middle - 1] + nums[middle]) / 2;
    }

    function distribution(marks) {
        const out = {};
        marks.forEach(m => {
            const g = m.grade || grading(m.total).grade;
            out[g] = (out[g] || 0) + 1;
        });
        return out;
    }

    function calculateStatistics(marks) {
        const threshold = passingThreshold();

        const scored = marks.filter(m =>
            Number.isFinite(Number(m.total)) &&
            Number(m.total) > 0
        );

        const totals = scored.map(m => Number(m.total));

        const passed = scored.filter(m => m.total >= threshold);
        const failed = scored.filter(m => m.total < threshold);

        return {
            totalStudents: marks.length,
            studentsWithMarks: scored.length,
            studentsWithoutMarks: marks.length - scored.length,

            mean: average(totals),
            median: median(totals),
            highest: totals.length ? Math.max(...totals) : 0,
            lowest: totals.length ? Math.min(...totals) : 0,

            passCount: passed.length,
            failCount: failed.length,

            passRate: scored.length ? (passed.length / scored.length) * 100 : 0,
            failRate: scored.length ? (failed.length / scored.length) * 100 : 0,

            gradeDistribution: distribution(scored),

            approval: {
                draft: marks.filter(m => m.approvalStatus === 'draft').length,
                pending: marks.filter(m => m.approvalStatus === 'pending').length,
                approved: marks.filter(m => m.approvalStatus === 'approved').length,
                rejected: marks.filter(m => m.approvalStatus === 'rejected').length
            },

            retakes: marks.filter(m => m.retakeCount > 0).length,
            published: marks.filter(m => m.published).length,

            attendance: null
        };
    }

    /* ============================================================
       REPORT BUILDERS
    ============================================================ */

    function reportTitle(type) {
        const names = {
            AttendanceSummary: 'Attendance Summary',
            CourseGradeBook: 'Grade Book',
            AssessmentSummary: 'Assessment Summary',
            PerformanceAnalysis: 'Performance Analysis',
            EnrollmentList: 'Class List',
            UnitProgress: 'Unit Progress',
            AtRiskStudents: 'Students Requiring Attention',
            ExamPerformance: 'Exam Performance',
            AssignmentPerformance: 'Assignment Performance',
            ComprehensiveUnitReport: 'Comprehensive Unit Report',
            WeeklyReport: 'Weekly Lecturer Report',
            TeachingLearningReport: 'Teaching & Learning Report',
            AssessmentReport: 'Assessment / Examination Report',
            AttendanceReport: 'Attendance Report',
            ClinicalPracticalReport: 'Clinical / Practical Report',
            StudentPerformanceReport: 'Student Performance Report',
            UnitProgressReport: 'Unit Progress Report',
            EndOfSemesterReport: 'End-of-Semester Report',
            OtherReport: 'Other Report'
        };
        return names[type] || type || 'Academic Report';
    }

    function getReportBranding() {
        const institution = window.CURRENT_INSTITUTION || {};
        const root = document.documentElement;
        const expectedId = String(root?.dataset?.institutionId || window.CURRENT_INSTITUTION_ID || '').trim();
        const actualId = String(institution.id || '').trim();
        const verified = !!(expectedId && actualId && expectedId === actualId);
        const computed = window.getComputedStyle ? window.getComputedStyle(root) : null;
        const readColor = (name, fallback) => String(computed?.getPropertyValue(name) || root.style.getPropertyValue(name) || '').trim() || fallback;
        let logoUrl = verified ? String(institution.logo_url || '').trim() : '';
        if (!logoUrl) {
            const img = document.querySelector('[data-cn-institution-logo],.nchsm-header-logo img,[data-institution-logo] img,#institutionLogo img');
            logoUrl = String(img?.currentSrc || img?.src || '').trim();
        }
        if (logoUrl && !(/^(https:\/\/|\/|data:image\/)/i.test(logoUrl))) logoUrl = '';
        return {
            name: verified ? String(institution.name || '').trim() : String(root.dataset.institutionName || '').trim(),
            code: verified ? String(institution.school_code || institution.short_code || '').trim() : String(root.dataset.institutionCode || '').trim(),
            logoUrl,
            primary: readColor('--cn-institution-primary', readColor('--institution-primary', readColor('--lt-brand', '#0f766e'))),
            secondary: readColor('--cn-institution-secondary', readColor('--institution-secondary', '#0f766e')),
            accent: readColor('--cn-institution-gold', readColor('--institution-gold', '#d4a017'))
        };
    }

    function reportColorRgb(value, fallback = [15, 118, 110]) {
        const input = String(value || '').trim();
        const hex = input.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (hex) {
            const h = hex[1].length === 3 ? hex[1].split('').map(ch => ch + ch).join('') : hex[1];
            return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
        }
        const rgb = input.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : fallback;
    }

    async function reportLogoDataUrl() {
        const url = getReportBranding().logoUrl;
        if (!url) return null;
        return new Promise(resolve => {
            const image = new Image();
            if (/^https:\/\//i.test(url)) image.crossOrigin = 'anonymous';
            image.onload = () => {
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = image.naturalWidth || 256;
                    canvas.height = image.naturalHeight || 256;
                    canvas.getContext('2d').drawImage(image, 0, 0);
                    resolve(canvas.toDataURL('image/png'));
                } catch (error) {
                    console.warn('[Reports] Institution logo could not be embedded in PDF:', error);
                    resolve(null);
                }
            };
            image.onerror = () => resolve(null);
            image.src = url;
        });
    }

    function selectedFormData() {
        const scope = document.getElementById('reportScope')?.value || 'Unit';
        return {
            unit: ['AllAssigned','Program','Class'].includes(scope) ? '' : (document.getElementById('reportUnit')?.value || ''),
            block: document.getElementById('reportClass')?.value || 'all',
            scope,
            academicYear: document.getElementById('reportAcademicYear')?.value || currentAcademicYear(),
            studentStatus: document.getElementById('reportStudentStatus')?.value || 'all',
            studentSearch: document.getElementById('reportSearchStudent')?.value || '',
            type: document.getElementById('reportType')?.value || '',
            period: document.getElementById('reportPeriod')?.value || 'current',
            format: document.getElementById('reportFormat')?.value || 'PDF',
            startDate: document.getElementById('reportStartDate')?.value || '',
            endDate: document.getElementById('reportEndDate')?.value || '',
            includeAttendance: !!document.getElementById('includeAttendance')?.checked,
            includeGrades: !!document.getElementById('includeGrades')?.checked,
            includeComments: !!document.getElementById('includeComments')?.checked,
            includeRanking: !!document.getElementById('includeRanking')?.checked,
            includeStats: !!document.getElementById('includeStats')?.checked,
            includeCharts: !!document.getElementById('includeCharts')?.checked
        };
    }

    function validateReportForm(form) {
        const scope = form.scope || 'Unit';
        if (scope === 'Unit' && !form.unit) {
            showReportNotice('Select an assigned unit first, or choose All My Assigned Units.', 'warning');
            return false;
        }
        if (scope === 'Class' && (!form.block || form.block === 'all')) {
            showReportNotice('Select a class/block for a class-scope report.', 'warning');
            return false;
        }
        if (form.period === 'custom' && (!form.startDate || !form.endDate || form.endDate < form.startDate)) {
            showReportNotice('Choose a valid custom reporting date range.', 'warning');
            return false;
        }
        if (form.studentStatus === 'without_marks' && form.type !== 'EnrollmentList') {
            showReportNotice('Choose Enrollment List to report students who have no marks.', 'warning');
            return false;
        }
        if (!form.type) {
            showReportNotice('Select a report type.', 'warning');
            return false;
        }
        return true;
    }

    function periodLabel(form) {
        const map = {
            current: 'Current Term / Semester',
            month: 'Current Month',
            week: 'Current Week',
            all: 'All Available Data',
            custom: `${form.startDate || '—'} to ${form.endDate || '—'}`
        };
        if (form.type === 'EndOfSemesterReport') return `Academic Year ${form.academicYear || currentAcademicYear()} · Full-year records`;
        return map[form.period] || form.period;
    }

    function buildRows(marks, type) {
        if (type === 'EnrollmentList') {
            return marks.map((m, i) => ({
                '#': i + 1,
                Admission: m.admission,
                Student: m.studentName || m.name,
                Class: m.block,
                Unit: m.unit
            }));
        }

        if (type === 'ExamPerformance') {
            return marks.map((m, i) => ({
                '#': i + 1,
                Admission: m.admission,
                Student: m.studentName || m.name,
                CAT1: m.cat1 || '',
                CAT2: m.cat2 || '',
                Exam: m.exam || '',
                Total: m.total || '',
                Grade: m.grade || '',
                Status: m.total >= passingThreshold() ? 'PASS' : 'FAIL'
            }));
        }

        if (type === 'AssignmentPerformance') {
            return marks.map((m, i) => ({
                '#': i + 1,
                Admission: m.admission,
                Student: m.studentName || m.name,
                CAT1: m.cat1 || '',
                CAT2: m.cat2 || '',
                Total: m.total || '',
                Grade: m.grade || ''
            }));
        }

        return marks.map((m, i) => ({
            '#': i + 1,
            Admission: m.admission,
            Student: m.studentName || m.name,
            CAT1: m.cat1 || '',
            CAT2: m.cat2 || '',
            Exam: m.exam || '',
            Total: m.total || '',
            Grade: m.grade || '',
            Points: m.points,
            Rating: m.rating,
            Status: m.total > 0
                ? (m.total >= passingThreshold() ? 'PASS' : 'FAIL')
                : 'N/A',
            Approval: m.approvalStatus
        }));
    }

    function reportDateRange(form) {
        const now = new Date();
        const start = form.startDate ? new Date(form.startDate + 'T00:00:00') : null;
        const end = form.endDate ? new Date(form.endDate + 'T23:59:59.999') : null;
        if (form.period === 'custom') return { start, end };
        if (form.period === 'week') {
            const day = now.getDay();
            const mondayOffset = day === 0 ? -6 : 1 - day;
            const from = new Date(now);
            from.setDate(now.getDate() + mondayOffset);
            from.setHours(0,0,0,0);
            const to = new Date(from);
            to.setDate(from.getDate() + 7);
            to.setMilliseconds(-1);
            return { start: from, end: to };
        }
        if (form.period === 'month') {
            return {
                start: new Date(now.getFullYear(), now.getMonth(), 1),
                end: new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, -1)
            };
        }
        if (form.type === 'EndOfSemesterReport' || form.period === 'current') {
            const parsedYear = Number.parseInt(String(form.academicYear || currentAcademicYear()).slice(0, 4), 10);
            const year = Number.isFinite(parsedYear) ? parsedYear : now.getFullYear();
            return { start: new Date(year, 0, 1), end: new Date(year, 11, 31, 23, 59, 59, 999) };
        }
        return { start: null, end: null };
    }

    function inReportRange(value, range) {
        if (!value) return !range.start && !range.end;
        const date = new Date(value);
        if (!Number.isFinite(date.getTime())) return false;
        return (!range.start || date >= range.start) && (!range.end || date <= range.end);
    }

    async function buildSmartAttendanceReport(form) {
        const supabase = db();
        if (!supabase) throw new Error('Database connection unavailable.');
        const range = reportDateRange(form);
        const institutionId = await currentInstitutionId();
        let query = supabase.from('geo_attendance_logs').select('*')
            .eq('institution_id', institutionId)
            .order('check_in_time', { ascending: false });
        if (range.start) query = query.gte('check_in_time', range.start.toISOString());
        if (range.end) query = query.lte('check_in_time', range.end.toISOString());
        const { data, error } = await query;
        if (error) throw new Error('Could not load attendance data: ' + error.message);

        const assignments = await loadAssignedUnits();
        const assignedBlocks = [...new Set(assignments.map(a => String(a.block || '').trim()).filter(Boolean))];
        const assignedUnitKeys = new Set(assignments.flatMap(a => [a.subject_name, a.subject_code]).map(value => normalizeProgram(value)).filter(Boolean));
        const selectedBlock = String(form.block || 'all').trim();
        let logs = (data || []).filter(log => {
            const logProgram = String(log.program || log.student_program || '').trim();
            if (logProgram && !programsMatch(logProgram, currentProgram())) return false;
            const role = String(log.user_role || log.role || '').trim().toLowerCase();
            if (role && role !== 'student') return false;
            const block = String(log.block || log.class_block || log.student_block || '').trim();
            const unit = String(log.unit_name || log.uunit_name || log.subject_name || log.unit_code || '').trim();
            const unitKey = normalizeProgram(unit);
            if (!block && !unit) return false;
            if (block && assignedBlocks.length && !assignedBlocks.includes(block)) return false;
            if (unit && !assignedUnitKeys.has(unitKey)) return false;
            if (form.unit && (!unit || unitKey !== normalizeProgram(form.unit))) return false;
            if (selectedBlock !== 'all' && (!block || block !== selectedBlock)) return false;
            const belongsToAssignment = assignments.some(assignment => {
                const assignedUnit = normalizeProgram(assignment.subject_name || assignment.subject_code);
                const assignedCode = normalizeProgram(assignment.subject_code);
                const blockMatches = !assignment.block || !block || String(assignment.block).trim() === block;
                const unitMatches = unit ? (unitKey === assignedUnit || (assignedCode && unitKey === assignedCode)) : !!block;
                return blockMatches && unitMatches;
            });
            if (!belongsToAssignment) return false;
            return inReportRange(log.check_in_time || log.attendance_date || log.session_date || log.created_at, range);
        });

        const unique = new Map();
        logs.forEach(log => {
            const key = [
                log.user_id || log.student_id || log.registration_number || log.student_name || 'unknown',
                log.session_id || '',
                String(log.check_in_time || log.attendance_date || log.session_date || '').slice(0,10)
            ].join('|');
            const old = unique.get(key);
            if (!old || String(log.check_in_time || '') > String(old.check_in_time || '')) unique.set(key, log);
        });
        logs = [...unique.values()];
        const countStatus = status => logs.filter(log =>
            String(log.attendance_status || log.status || '').toLowerCase() === status ||
            (status === 'present' && log.is_verified === true)
        ).length;
        const rows = logs.map((log, i) => ({
            '#': i + 1,
            Date: log.check_in_time || log.attendance_date || log.session_date || log.created_at || '',
            Student: log.student_name || log.full_name || log.name || '',
            Admission: log.registration_number || log.student_id || log.admission_number || '',
            Program: log.program || log.student_program || currentProgram(),
            Block: log.block || log.class_block || log.student_block || '',
            Unit: log.unit_name || log.subject_name || log.session_title || '',
            Status: log.attendance_status || log.status || (log.is_verified ? 'Present' : 'Pending'),
            Verified: log.is_verified === true ? 'Yes' : 'No',
            'Check-in': log.check_in_time || '',
            'Check-out': log.check_out_time || ''
        }));
        return {
            marks: [],
            rows,
            statistics: {
                totalRecords: logs.length,
                present: countStatus('present') + countStatus('verified'),
                late: countStatus('late'),
                absent: countStatus('absent'),
                pending: countStatus('pending'),
                verified: logs.filter(log => log.is_verified === true).length
            },
            source: 'geo_attendance_logs'
        };
    }

    async function buildSmartEnrollmentReport(form) {
        const supabase = db();
        if (!supabase) throw new Error('Database connection unavailable.');
        const assignments = await loadAssignedUnits();
        if (!assignments.length) throw new Error('No assigned units/classes were found for your lecturer account.');

        const assignedBlocks = [...new Set(assignments.map(a => String(a.block || '').trim()).filter(Boolean))];
        const selectedBlock = String(form.block || 'all').trim();
        const allowedBlocks = selectedBlock === 'all' ? assignedBlocks : [selectedBlock];
        if (selectedBlock !== 'all' && assignedBlocks.length && !assignedBlocks.includes(selectedBlock)) {
            throw new Error('The selected block is not assigned to your lecturer account.');
        }

        const institutionId = await currentInstitutionId();
        const { data: profiles, error: profileError } = await supabase
            .from('consolidated_user_profiles_table')
            .select('user_id, student_id, full_name, email, phone, block, intake_year, program, department, role, status, institution_id')
            .eq('role', 'student')
            .eq('institution_id', institutionId);
        if (profileError) throw new Error('Could not load student enrolments: ' + profileError.message);

        const normalize = value => String(value || '').trim().toLowerCase();
        let students = (profiles || []).filter(student => {
            const program = student.program || student.department || '';
            if (program && !programsMatch(program, currentProgram())) return false;
            const block = String(student.block || '').trim();
            if (allowedBlocks.length && block && !allowedBlocks.includes(block)) return false;
            if (selectedBlock !== 'all' && block && block !== selectedBlock) return false;
            return true;
        });

        // Registration.student_id is a UUID FK to the student's user_id, not admission number.
        const ids = [...new Set(students.map(s => String(s.user_id || '').trim()).filter(Boolean))];
        let registrations = [];
        let registrationLookupSucceeded = false;
        if (ids.length) {
            let registrationQuery = supabase.from('student_unit_registrations').select('*')
                .eq('institution_id', institutionId)
                .in('student_id', ids);
            const registrationYear = Number.parseInt(String(form.academicYear || '').slice(0, 4), 10);
            if (Number.isFinite(registrationYear)) registrationQuery = registrationQuery.eq('academic_year', registrationYear);
            const { data, error } = await registrationQuery;
            if (error) {
                console.warn('[Reports] Unit registrations unavailable; exporting assigned-block student roster only:', error);
            } else {
                registrationLookupSucceeded = true;
                registrations = data || [];
            }
        }

        const assignedUnits = assignments.filter(a =>
            selectedBlock === 'all' || String(a.block || '').trim() === selectedBlock
        );
        const selectedUnit = String(form.unit || '').trim();
        const filteredRegistrations = registrations.filter(reg => {
            const regUnit = String(reg.subject_name || reg.unit_name || reg.unit || reg.subject_code || '').trim();
            const regBlock = String(reg.block || reg.class_block || '').trim();
            if (selectedUnit && regUnit && normalize(regUnit) !== normalize(selectedUnit)) return false;
            if (selectedBlock !== 'all' && regBlock && regBlock !== selectedBlock) return false;
            return true;
        });
        const registeredUserIds = new Set(filteredRegistrations.map(reg => String(reg.student_id || '').trim()));
        if (registrationLookupSucceeded && (selectedUnit || form.academicYear || selectedBlock !== 'all')) {
            students = students.filter(student => registeredUserIds.has(String(student.user_id || '').trim()));
        }
        if (form.studentStatus === 'with_marks' || form.studentStatus === 'without_marks' || form.studentStatus === 'at_risk') {
            const markResult = await loadMarks({ unit: selectedUnit || null, block: selectedBlock, year: form.academicYear || currentAcademicYear() });
            const marked = new Set(markResult.marks.map(mark => String(mark.admission || '').trim()));
            if (form.studentStatus === 'with_marks') students = students.filter(student => marked.has(String(student.student_id || '').trim()));
            if (form.studentStatus === 'without_marks') students = students.filter(student => !marked.has(String(student.student_id || '').trim()));
            if (form.studentStatus === 'at_risk') {
                const atRisk = new Set(markResult.marks.filter(mark => Number(mark.total) < passingThreshold()).map(mark => String(mark.admission || '').trim()));
                students = students.filter(student => atRisk.has(String(student.student_id || '').trim()));
            }
        }
        if (form.studentSearch) {
            const q = String(form.studentSearch).trim().toLowerCase();
            students = students.filter(student => [student.full_name, student.student_id, student.email].join(' ').toLowerCase().includes(q));
        }

        const rows = students.map((student, i) => {
            const admission = String(student.student_id || '').trim();
            const regs = filteredRegistrations.filter(reg => String(reg.student_id || '').trim() === String(student.user_id || '').trim());
            const regUnits = [...new Set(regs.map(reg => reg.subject_name || reg.unit_name || reg.unit || reg.subject_code).filter(Boolean))];
            return {
                '#': i + 1,
                Student: student.full_name || '',
                Admission: admission,
                Email: student.email || '',
                Phone: student.phone || '',
                Program: student.program || student.department || currentProgram(),
                Block: student.block || '',
                Intake: student.intake_year || '',
                'Registered Units': regUnits.join('; ') || (selectedUnit || assignedUnits.map(a => a.subject_name || a.subject_code).filter(Boolean).join('; ')),
                'Registration Count': regs.length,
                Status: student.status || 'Active'
            };
        });
        return {
            marks: [],
            rows,
            statistics: {
                totalStudents: students.length,
                totalUnitRegistrations: filteredRegistrations.length,
                assignedUnits: [...new Set(assignedUnits.map(a => a.subject_name || a.subject_code).filter(Boolean))].length,
                block: selectedBlock === 'all' ? 'All Assigned Blocks' : selectedBlock
            },
            source: 'consolidated_user_profiles_table + student_unit_registrations'
        };
    }

    async function buildSmartWeeklyReport(form) {
        const supabase = db();
        if (!supabase) throw new Error('Database connection unavailable.');
        const assignments = await loadAssignedUnits();
        const assignmentIds = assignments.map(a => a.id).filter(Boolean);
        if (!assignmentIds.length) throw new Error('No assigned units are available for weekly teaching reports.');
        const range = reportDateRange(form);
        let query = supabase.from('teaching_logs').select('*')
            .in('lecturer_subject_assignment_id', assignmentIds)
            .order('log_date', { ascending: false });
        if (range.start) query = query.gte('log_date', range.start.toISOString().slice(0,10));
        if (range.end) query = query.lte('log_date', range.end.toISOString().slice(0,10));
        const { data, error } = await query;
        if (error) throw new Error('Could not load teaching logs: ' + error.message);
        const assignmentById = new Map(assignments.map(a => [String(a.id), a]));
        let logs = (data || []).filter(log => {
            const assignment = assignmentById.get(String(log.lecturer_subject_assignment_id));
            if (!assignment) return false;
            if (form.unit && assignment.subject_name !== form.unit && assignment.subject_code !== form.unit) return false;
            if (form.block && form.block !== 'all' && String(assignment.block || '') !== String(form.block)) return false;
            return inReportRange(log.log_date || log.created_at, range);
        });
        const rows = logs.map((log,index) => {
            const assignment = assignmentById.get(String(log.lecturer_subject_assignment_id)) || {};
            return {
                '#': index + 1,
                Date: log.log_date || log.created_at || '',
                Unit: assignment.subject_name || assignment.subject_code || '',
                Block: assignment.block || '',
                Topic: log.session_topic || '',
                'Session Type': log.session_type || '',
                Duration: Number(log.duration_minutes || 0),
                Venue: log.venue || '',
                Activities: log.activities_covered || '',
                'Key Points': log.key_points || '',
                'Students Reached': Number(log.total_students || 0),
                Present: Number(log.students_present || 0),
                Absent: Number(log.students_absent || 0),
                'Attendance Rate': log.attendance_rate == null ? '' : Number(log.attendance_rate),
                Challenges: log.challenges || '',
                Reflections: log.reflections || ''
            };
        });
        const totalStudents = logs.reduce((sum,log) => sum + Number(log.total_students || 0),0);
        const present = logs.reduce((sum,log) => sum + Number(log.students_present || 0),0);
        const absent = logs.reduce((sum,log) => sum + Number(log.students_absent || 0),0);
        return {
            marks: [], rows,
            statistics: {
                totalRecords: rows.length, totalSessions: rows.length,
                totalMinutes: logs.reduce((sum,log) => sum + Number(log.duration_minutes || 0),0),
                totalStudents, present, absent,
                averageAttendanceRate: totalStudents ? Math.round((present / totalStudents) * 1000) / 10 : 0
            },
            source: 'teaching_logs + lecturer_subject_assignments'
        };
    }

    async function buildSmartClinicalReport(form) {
        const supabase = db();
        if (!supabase) throw new Error('Database connection unavailable.');
        const assignments = await loadAssignedUnits();
        const assignmentIds = assignments.map(a => a.id).filter(Boolean);
        if (!assignmentIds.length) throw new Error('No assigned units are available for clinical supervision reports.');
        const institutionId = await currentInstitutionId();
        const range = reportDateRange(form);
        let query = supabase.from('clinical_supervision').select('*')
            .eq('institution_id', institutionId)
            .in('lecturer_subject_assignment_id', assignmentIds)
            .order('supervision_date', { ascending: false });
        if (range.start) query = query.gte('supervision_date', range.start.toISOString().slice(0,10));
        if (range.end) query = query.lte('supervision_date', range.end.toISOString().slice(0,10));
        const { data, error } = await query;
        if (error) throw new Error('Could not load clinical supervision records: ' + error.message);
        const assignmentById = new Map(assignments.map(a => [String(a.id), a]));
        const ids = [...new Set((data || []).map(row => String(row.student_id || '')).filter(Boolean))];
        let studentMap = {};
        if (ids.length) {
            const { data: profiles, error: profileError } = await supabase
                .from('consolidated_user_profiles_table')
                .select('user_id, full_name, student_id')
                .eq('institution_id', institutionId)
                .in('user_id', ids);
            if (!profileError) (profiles || []).forEach(p => { studentMap[String(p.user_id)] = p; });
        }
        const records = (data || []).filter(row => {
            const assignment = assignmentById.get(String(row.lecturer_subject_assignment_id));
            if (!assignment) return false;
            if (form.unit && assignment.subject_name !== form.unit && assignment.subject_code !== form.unit) return false;
            if (form.block && form.block !== 'all' && String(assignment.block || '') !== String(form.block)) return false;
            return true;
        });
        const rows = records.map((row,index) => {
            const assignment = assignmentById.get(String(row.lecturer_subject_assignment_id)) || {};
            const student = studentMap[String(row.student_id)] || {};
            return {
                '#': index + 1,
                Date: row.supervision_date || row.created_at || '',
                Student: student.full_name || '',
                Admission: student.student_id || '',
                Unit: assignment.subject_name || assignment.subject_code || '',
                Block: assignment.block || '',
                'Clinical Area': row.clinical_area || '',
                'Supervision Type': row.supervision_type || '',
                'Skills Observed': row.skills_observed || '',
                Performance: row.performance_notes || '',
                Strengths: row.strengths || '',
                'Areas for Development': row.areas_for_development || '',
                'Action Plan': row.action_plan || '',
                'Follow-up Required': row.follow_up_required ? 'Yes' : 'No',
                'Follow-up Date': row.follow_up_date || ''
            };
        });
        return {
            marks: [], rows,
            statistics: {
                totalRecords: rows.length, totalSupervisions: rows.length,
                followUps: records.filter(row => row.follow_up_required).length,
                clinicalAreas: new Set(records.map(row => row.clinical_area).filter(Boolean)).size
            },
            source: 'clinical_supervision + lecturer_subject_assignments'
        };
    }

    async function buildSmartUnitProgressReport(form) {
        const supabase = db();
        if (!supabase) throw new Error('Database connection unavailable.');
        const assignments = await loadAssignedUnits();
        const assignmentIds = assignments.map(a => a.id).filter(Boolean);
        if (!assignmentIds.length) throw new Error('No assigned units are available for unit-progress reports.');
        const { data, error } = await supabase.from('schemes_of_work').select('*')
            .in('lecturer_subject_assignment_id', assignmentIds)
            .order('created_at', { ascending: false });
        if (error) throw new Error('Could not load schemes of work: ' + error.message);
        const assignmentById = new Map(assignments.map(a => [String(a.id), a]));
        const selectedYear = String(form.academicYear || currentAcademicYear()).slice(0,4);
        let schemes = (data || []).filter(scheme => {
            const assignment = assignmentById.get(String(scheme.lecturer_subject_assignment_id));
            if (!assignment) return false;
            if (form.unit && assignment.subject_name !== form.unit && assignment.subject_code !== form.unit) return false;
            if (form.block && form.block !== 'all' && String(assignment.block || '') !== String(form.block)) return false;
            return !scheme.academic_year || String(scheme.academic_year).startsWith(selectedYear);
        });
        const schemeIds = schemes.map(scheme => scheme.id).filter(Boolean);
        let weeks = [];
        if (schemeIds.length) {
            const { data: weekRows, error: weekError } = await supabase
                .from('scheme_weeks').select('*').in('scheme_id', schemeIds).order('week_number');
            if (weekError) console.warn('[Reports] Scheme-week detail unavailable:', weekError);
            else weeks = weekRows || [];
        }
        const weekCountByScheme = new Map();
        weeks.forEach(week => weekCountByScheme.set(String(week.scheme_id),(weekCountByScheme.get(String(week.scheme_id)) || 0) + 1));
        const rows = schemes.map((scheme,index) => {
            const assignment = assignmentById.get(String(scheme.lecturer_subject_assignment_id)) || {};
            return {
                '#': index + 1,
                Unit: assignment.subject_name || assignment.subject_code || '',
                Block: assignment.block || '',
                'Academic Year': scheme.academic_year || '',
                Semester: scheme.semester || '',
                'Planned Weeks': Number(scheme.total_weeks || 0),
                'Weeks Documented': weekCountByScheme.get(String(scheme.id)) || 0,
                Status: scheme.status || 'Draft',
                'HOD Approved': scheme.hod_approved ? 'Yes' : 'No',
                'HOD Comments': scheme.hod_comments || '',
                Created: scheme.created_at || ''
            };
        });
        return {
            marks: [], rows,
            statistics: {
                totalRecords: rows.length, totalSchemes: rows.length,
                plannedWeeks: schemes.reduce((sum,scheme) => sum + Number(scheme.total_weeks || 0),0),
                weeksDocumented: weeks.length,
                approvedSchemes: schemes.filter(scheme => scheme.hod_approved).length
            },
            source: 'schemes_of_work + scheme_weeks + lecturer_subject_assignments'
        };
    }

    async function buildSmartExamReport(form) {
        const supabase = db();
        if (!supabase) throw new Error('Database connection unavailable.');
        const examRange = reportDateRange(form);
        let examQuery = supabase.from('exams').select('*')
            .eq('institution_id', await currentInstitutionId())
            .order('exam_date', { ascending: false });
        if (examRange.start) examQuery = examQuery.gte('exam_date', examRange.start.toISOString().slice(0,10));
        if (examRange.end) examQuery = examQuery.lte('exam_date', examRange.end.toISOString().slice(0,10));
        const [marksResult, examResult] = await Promise.all([
            loadMarks({ unit: form.unit || null, block: form.block || 'all', year: form.academicYear || currentAcademicYear() }),
            examQuery
        ]);
        if (examResult.error) {
            console.warn('[Reports] Exam catalogue query failed; using marked exam records only:', examResult.error);
        }
        const normalize = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        const assignments = await loadAssignedUnits();
        let exams = (examResult.data || []).filter(exam => {
            const program = exam.target_program || exam.program || '';
            if (program && !programsMatch(program, currentProgram())) return false;
            const unit = String(exam.subject_name || exam.unit_name || exam.subject_code || exam.course_name || '').trim();
            const unitKey = normalize(unit);
            if (!unitKey) return false;
            const block = String(exam.block || exam.class_block || '').trim();
            if (form.unit && unitKey !== normalize(form.unit) && normalize(exam.subject_code) !== normalize(form.unit)) return false;
            if (form.block && form.block !== 'all' && block && block !== form.block) return false;
            if (form.block && form.block !== 'all' && !block && !assignments.some(a => String(a.block || '').trim() === form.block && [a.subject_name,a.subject_code].some(v => normalize(v) === unitKey))) return false;
            const belongsToAssignment = assignments.some(assignment => {
                const nameMatches = normalize(assignment.subject_name) === unitKey;
                const codeMatches = normalize(assignment.subject_code) && normalize(assignment.subject_code) === normalize(exam.subject_code || unit);
                const blockMatches = !assignment.block || !block || String(assignment.block).trim() === block;
                return (nameMatches || codeMatches) && blockMatches;
            });
            return belongsToAssignment;
        });
        const marks = marksResult.marks.filter(mark => {
            const assessment = normalize(mark.assessmentType);
            return !assessment || assessment.includes('exam') || Number(mark.exam) > 0;
        });
        let rows = buildRows(marks, 'ExamPerformance');
        if (!rows.length) {
            rows = exams.map((exam, index) => ({
                '#': index + 1,
                Exam: exam.title || exam.exam_name || exam.name || 'Examination',
                Unit: exam.subject_name || exam.unit_name || exam.subject_code || form.unit || '',
                Program: exam.target_program || exam.program || currentProgram(),
                Block: exam.block || exam.class_block || form.block || '',
                Date: exam.exam_date || exam.start_time || '',
                Status: exam.approval_status || (exam.is_published ? 'Published' : 'Not published')
            }));
        } else {
            rows = rows.map(row => ({
                ...row,
                'Exam Catalogue Count': exams.length
            }));
        }
        return {
            marks,
            rows,
            statistics: { ...calculateStatistics(marks), examCatalogueCount: exams.length },
            source: 'exams + student_marks'
        };
    }

    async function buildSmartCATReport(form) {
        const result = await loadMarks({
            unit: form.unit || null,
            block: form.block || 'all',
            year: form.academicYear || currentAcademicYear()
        });
        const marks = result.marks.filter(mark => {
            const type = String(mark.assessmentType || '').toLowerCase();
            if (form.type === 'AssignmentPerformance') {
                return type.includes('assignment') || type.includes('coursework');
            }
            return type.includes('cat') || Number(mark.cat1) > 0 || Number(mark.cat2) > 0;
        });
        return {
            marks,
            rows: marks.map((mark, index) => ({
                '#': index + 1,
                Admission: mark.admission,
                Student: mark.studentName || mark.name,
                Block: mark.block,
                Unit: mark.unit,
                CAT1: mark.cat1 || '',
                CAT2: mark.cat2 || '',
                Total: Number(mark.cat1 || 0) + Number(mark.cat2 || 0),
                Grade: mark.grade || '',
                Status: mark.approvalStatus || ''
            })),
            statistics: { ...calculateStatistics(marks), catRecords: marks.length },
            source: 'student_marks'
        };
    }

    async function buildReport(form = selectedFormData()) {
        const type = String(form.type || '');
        let result;
        let marks = [];
        let rows;
        let stats;

        if (['AttendanceSummary', 'AttendanceReport'].includes(type)) {
            result = await buildSmartAttendanceReport(form);
            rows = result.rows;
            stats = result.statistics;
        } else if (type === 'ExamPerformance') {
            result = await buildSmartExamReport(form);
            marks = result.marks;
            rows = result.rows;
            stats = result.statistics;
        } else if (type === 'AssessmentSummary' || type === 'AssignmentPerformance') {
            result = await buildSmartCATReport(form);
            marks = result.marks;
            rows = result.rows;
            stats = result.statistics;
        } else if (type === 'EnrollmentList') {
            result = await buildSmartEnrollmentReport(form);
            rows = result.rows;
            stats = result.statistics;
        } else if (type === 'WeeklyReport') {
            result = await buildSmartWeeklyReport(form);
            rows = result.rows;
            stats = result.statistics;
        } else if (type === 'ClinicalPracticalReport') {
            result = await buildSmartClinicalReport(form);
            rows = result.rows;
            stats = result.statistics;
        } else if (type === 'UnitProgress') {
            result = await buildSmartUnitProgressReport(form);
            rows = result.rows;
            stats = result.statistics;
        } else {
            result = await loadMarks({
                unit: form.unit || null,
                block: form.block || 'all',
                year: form.academicYear || currentAcademicYear()
            });
            marks = result.marks;
            const range = reportDateRange(form);
            if (range.start || range.end) marks = marks.filter(mark => inReportRange(mark.createdAt || mark.updatedAt, range));
            const search = String(form.studentSearch || '').trim().toLowerCase();
            if (search) marks = marks.filter(mark => [mark.studentName, mark.name, mark.admission, mark.unit].join(' ').toLowerCase().includes(search));
            if (form.studentStatus === 'at_risk' || type === 'AtRiskStudents') marks = marks.filter(mark => mark.total < passingThreshold());
            stats = calculateStatistics(marks);
            rows = buildRows(marks, type);
            if (form.includeRanking) {
                const ranked = [...marks].sort((a,b) => Number(b.total || 0) - Number(a.total || 0));
                const ranks = new Map(ranked.map((mark,index) => [String(mark.id), index + 1]));
                rows = rows.map((row,index) => ({ ...row, Rank: ranks.get(String(marks[index]?.id)) || '' }));
            }
            if (!form.includeGrades) rows = rows.map(({ Grade, Points, Rating, Status, ...row }) => row);
            if (!form.includeComments) rows = rows.map(({ Approval, ...row }) => row);
        }

        if (form.includeAttendance && !['AttendanceSummary','AttendanceReport'].includes(type)) {
            try {
                const attendance = await buildSmartAttendanceReport(form);
                stats = { ...stats, attendanceSummary: attendance.statistics };
                result.attendanceRows = attendance.rows;
            } catch (attendanceError) {
                console.warn('[Reports] Attendance section omitted:', attendanceError);
            }
        }

        const branding = getReportBranding();
        return {
            id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
            title: reportTitle(type),
            institution: { name: branding.name || 'Institution', code: branding.code || '', logoUrl: branding.logoUrl, primary: branding.primary, secondary: branding.secondary, accent: branding.accent },
            type,
            unit: form.unit || 'All Assigned Units',
            block: form.block === 'all' ? 'All Assigned Classes' : form.block,
            program: currentProgram(),
            programType: currentProgramType(),
            academicYear: form.academicYear || currentAcademicYear(),
            period: periodLabel(form),
            generatedAt: new Date().toISOString(),
            lecturer: {
                id: currentLecturerIdSync(),
                email: currentLecturerEmailSync(),
                name: window.currentUser?.full_name ||
                    window.currentUser?.name ||
                    window.me_currentLecturer?.profile?.full_name ||
                    window.me_currentLecturer?.staff?.full_name ||
                    'Lecturer'
            },
            statistics: stats,
            rows,
            marks,
            source: result.source || 'student_marks',
            grading: {
                passingThreshold: passingThreshold(),
                system: currentProgramType() === 'TVET' ? 'TVET Competency-Based Grading' : 'Nursing Grading System'
            },
            options: form
        };
    }

    /* ============================================================
       FORM / SELECTS
    ============================================================ */

    async function populateReportSelectors() {
        let assignments;
        try {
            assignments = await loadAssignedUnits();
        } catch (error) {
            console.error('[Reports] unit selector population failed:', error);
            const unitSelect = document.getElementById('reportUnit');
            if (unitSelect) {
                unitSelect.innerHTML = '<option value="">Assigned units unavailable — use Refresh</option>';
                unitSelect.disabled = false;
                unitSelect.title = error.message || 'Could not load assigned units';
            }
            const submissionSelect = document.getElementById('submissionReportUnit');
            if (submissionSelect) {
                submissionSelect.innerHTML = '<option value="">Assigned units unavailable — use Refresh</option>';
                submissionSelect.disabled = false;
                submissionSelect.title = error.message || 'Could not load assigned units';
            }
            showReportNotice('Could not load assigned units: ' + (error.message || error), 'error');
            throw error;
        }

        const unitSelect = document.getElementById('reportUnit');
        const unitFilter = document.getElementById('reportUnitFilter');
        const classSelect = document.getElementById('reportClass');
        const yearSelect = document.getElementById('reportAcademicYear');

        const units = [
            ...new Map(
                assignments.map(a => [
                    a.subject_name || a.subject_code,
                    a
                ])
            ).values()
        ];

        if (unitSelect) {
            const current = unitSelect.value;
            unitSelect.innerHTML =
                '<option value="">-- Select Assigned Unit --</option>';

            units.forEach(u => {
                const option = document.createElement('option');
                option.value = u.subject_name || u.subject_code;
                option.dataset.code = u.subject_code || '';
                option.textContent =
                    `${u.subject_code ? u.subject_code + ' - ' : ''}${u.subject_name || u.subject_code}`;
                unitSelect.appendChild(option);
            });

            if (current) unitSelect.value = current;
        }

        if (unitFilter) {
            const current = unitFilter.value;
            unitFilter.innerHTML = '<option value="all">All My Units</option>';

            units.forEach(u => {
                const option = document.createElement('option');
                option.value = u.subject_name || u.subject_code;
                option.textContent = u.subject_name || u.subject_code;
                unitFilter.appendChild(option);
            });

            if (current) unitFilter.value = current;
        }

        if (yearSelect) {
            const current = yearSelect.value;
            const calendarYear = String(new Date().getFullYear());
            const years = [...new Set([calendarYear, ...assignments.map(a => String(a.academic_year || '').trim()).filter(Boolean)])]
                .sort((a,b) => b.localeCompare(a, undefined, { numeric: true }));
            yearSelect.innerHTML = '<option value="">Choose Academic Year</option>' +
                years.map(year => '<option value="' + esc(year) + '">' + esc(year) + '</option>').join('');
            const preferred = current || years.find(year => year.includes(calendarYear)) || years[0] || calendarYear;
            yearSelect.value = preferred;
        }

        if (classSelect) {
            const current = classSelect.value;
            const blocks = [
                ...new Set(
                    assignments.map(a => a.block).filter(Boolean)
                )
            ];

            classSelect.innerHTML = '<option value="all">All My Classes</option>';

            blocks.forEach(block => {
                const option = document.createElement('option');
                option.value = block;
                option.textContent = block.replace(/_/g, ' ');
                classSelect.appendChild(option);
            });

            if (current) classSelect.value = current;
        }
    }

    /* ============================================================
       GENERATE
    ============================================================ */

    LecturerReports.generateReport = async function () {
        const form = selectedFormData();
        if (!validateReportForm(form)) return;

        try {
            setReportBusy(true, 'Generating report from marks...');
            const report = await buildReport(form);
            try {
                await persistGeneratedReport(report);
            } catch (saveError) {
                console.warn('[Reports] Report generated but could not be saved to the shared report library:', saveError);
                showReportNotice('Report generated, but shared history could not be saved. It remains in this browser.', 'warning');
            }
            LecturerReports.currentReport = report;

            LecturerReports.reports.unshift({
                ...report,
                generatedAt: report.generatedAt
            });

            saveLocalReports();
            renderReports(LecturerReports.reports);
            updateSummary(report.marks, report.statistics);
            updateAnalytics(LecturerReports.reports);

            if (form.format === 'PDF') {
                await LecturerReports.exportToPDF(report);
            } else if (form.format === 'Excel') {
                await LecturerReports.exportToExcel(report);
            } else if (form.format === 'CSV') {
                exportCurrentCSV(report);
            } else {
                await LecturerReports.previewReport();
            }

            showReportNotice(
                `Report generated: ${report.rows.length} row(s) from ${report.source}.`,
                'success'
            );
        } catch (error) {
            console.error('LecturerReports.generateReport:', error);
            showReportNotice(
                'Could not generate report: ' + error.message,
                'error'
            );
        } finally {
            setReportBusy(false);
        }
    };

    LecturerReports.quickReport = async function (type) {
        const typeEl = document.getElementById('reportType');
        if (typeEl) typeEl.value = type;

        const unitEl = document.getElementById('reportUnit');

        if (unitEl && !unitEl.value) {
            const assignments = await loadAssignedUnits();
            const first = assignments.find(a => a.subject_name);
            if (first) unitEl.value = first.subject_name;
        }

        await LecturerReports.generateReport();
    };

    /* ============================================================
       PREVIEW
    ============================================================ */

    LecturerReports.previewReport = async function () {
        try {
            let report = LecturerReports.currentReport;
            if (!report) {
                const form = selectedFormData();
                if (!validateReportForm(form)) return;
                report = await buildReport(form);
                LecturerReports.currentReport = report;
            }

            const modal = document.getElementById('reportPreviewModal');
            const content = document.getElementById('reportPreviewContent');
            if (!modal || !content) return;

            content.innerHTML = renderPreview(report);
            modal.style.display = 'flex';
        } catch (error) {
            console.error(error);
            showReportNotice(
                'Unable to preview report: ' + error.message,
                'error'
            );
        }
    };

    LecturerReports.closePreview = function () {
        const modal = document.getElementById('reportPreviewModal');
        if (modal) modal.style.display = 'none';
    };

    function renderPreview(report) {
        const stats = report.statistics || {};
        const branding = getReportBranding();
        const primary = report.institution?.primary || branding.primary;
        const institutionName = report.institution?.name || branding.name || 'Institution';
        const institutionLogo = report.institution?.logoUrl || branding.logoUrl;
        const rows = Array.isArray(report.rows) ? report.rows : [];
        const headers = rows.length ? Object.keys(rows[0]) : [];
        const hasMarks = Number(stats.studentsWithMarks || 0) > 0;
        const hasGradeDistribution = Object.keys(stats.gradeDistribution || {}).length > 0;

        const statsHtml = report.options?.includeStats === false ? '' : `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:18px 0;">
                ${metricBox('Students / Records', stats.totalStudents ?? stats.totalRecords ?? rows.length)}
                ${metricBox('Mean', hasMarks ? Number(stats.mean).toFixed(1) + '%' : '—')}
                ${metricBox('Pass Rate', hasMarks ? Number(stats.passRate).toFixed(1) + '%' : '—')}
                ${metricBox('Highest', hasMarks ? Number(stats.highest).toFixed(1) + '%' : '—')}
            </div>`;

        const chartHtml = report.options?.includeCharts && hasGradeDistribution ? `
            <section style="padding:16px 18px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;margin:0 0 16px;break-inside:avoid;">
                <div style="font-size:14px;font-weight:800;color:#1e293b;margin-bottom:12px;">Grade distribution</div>
                ${hasGradeDistribution ? `
                    <div style="display:grid;gap:10px;">
                        ${Object.entries(stats.gradeDistribution).map(([grade,count]) => {
                            const total = Math.max(1, Number(stats.studentsWithMarks || rows.length || 1));
                            const pct = Math.max(0, Math.min(100, Number(count || 0) / total * 100));
                            return `<div style="display:grid;grid-template-columns:44px minmax(60px,1fr) 48px;gap:10px;align-items:center;font-size:13px;">
                                <strong>${esc(grade)}</strong>
                                <div style="height:10px;border-radius:20px;background:#edf2f7;overflow:hidden;"><span style="display:block;width:${pct}%;height:100%;background:${esc(primary)};border-radius:20px;"></span></div>
                                <span style="text-align:right;color:#475569;">${Number(count || 0)} <small>(${pct.toFixed(0)}%)</small></span>
                            </div>`;
                        }).join('')}
                    </div>` : '<div style="color:#64748b;font-size:13px;">No graded records are available for this selection.</div>'}
            </section>` : '';

        const tableHead = headers.map(header =>
            `<th style="padding:11px 12px;text-align:left;background:#f1f5f9;color:#334155;font-size:12px;text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid #dbe3ec;white-space:nowrap;">${esc(header)}</th>`
        ).join('');
        const tableBody = rows.map(row =>
            `<tr>${headers.map(header =>
                `<td style="padding:10px 12px;border-bottom:1px solid #edf2f7;font-size:12.5px;color:#334155;white-space:nowrap;">${esc(row[header])}</td>`
            ).join('')}</tr>`
        ).join('');

        return `
            <article id="lecturerReportPrintable" style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;background:#f8fafc;padding:22px;max-width:1200px;margin:0 auto;">
                <header style="display:flex;align-items:center;gap:16px;background:#fff;padding:20px 22px;border:1px solid #e2e8f0;border-top:5px solid ${esc(primary)};border-radius:13px;margin-bottom:16px;">
                    ${institutionLogo ? `<img src="${esc(institutionLogo)}" alt="${esc(institutionName)} logo" style="width:66px;height:66px;object-fit:contain;flex:0 0 66px;">` : ''}
                    <div style="min-width:0;flex:1;">
                        <div style="font-size:13px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:${esc(primary)};">${esc(institutionName)}</div>
                        <h2 style="margin:5px 0 8px;color:#172033;font-size:23px;line-height:1.2;">${esc(report.title)}</h2>
                        <div style="font-size:13px;line-height:1.8;color:#64748b;">
                            <strong style="color:#334155;">${esc(report.program)}</strong> · ${esc(report.block)} · Academic Year ${esc(report.academicYear)}
                            <br>Unit: <strong style="color:#334155;">${esc(report.unit)}</strong> · ${esc(report.period)}
                            <br>Generated ${esc(new Date(report.generatedAt).toLocaleString())}
                        </div>
                    </div>
                </header>

                ${statsHtml}
                ${chartHtml}

                ${hasMarks ? `<section style="background:#fff;border:1px solid #e2e8f0;border-radius:11px;padding:13px 16px;margin-bottom:15px;font-size:13px;color:#475569;">
                    <strong style="color:#1e293b;">Grading:</strong> ${esc(report.grading?.system || 'Institution grading system')}
                    <span style="margin:0 7px;color:#cbd5e1;">|</span>
                    Passing threshold: <strong style="color:#1e293b;">${Number(report.grading?.passingThreshold ?? 0)}%</strong>
                </section>` : ''}

                ${stats.attendanceSummary ? `<section style="background:#fff;border:1px solid #d1fae5;border-radius:11px;padding:14px 16px;margin-bottom:15px;font-size:13px;color:#334155;">
                    <strong>Attendance summary</strong><div style="margin-top:6px;color:#64748b;">${Number(stats.attendanceSummary.totalRecords || 0)} records · Present ${Number(stats.attendanceSummary.present || 0)} · Late ${Number(stats.attendanceSummary.late || 0)} · Absent ${Number(stats.attendanceSummary.absent || 0)}</div>
                </section>` : ''}

                ${rows.length ? '' : `<section style="padding:16px 18px;margin:0 0 15px;background:#fff7ed;border:1px solid #fed7aa;border-left:4px solid #ea580c;border-radius:10px;color:#9a3412;font-size:13px;line-height:1.6;">
                    <strong style="display:block;margin-bottom:3px;">No matching records found</strong>
                    No marks match the selected unit, class, programme and academic year. Confirm the reporting year and unit with the academic records before using this as a completed performance report.
                </section>`}

                <section style="background:#fff;border:1px solid #e2e8f0;border-radius:11px;overflow:hidden;">
                    <div style="padding:14px 16px;border-bottom:1px solid #e2e8f0;font-size:14px;font-weight:800;color:#1e293b;">Report records <span style="font-weight:500;color:#64748b;">(${rows.length})</span></div>
                    <div style="overflow:auto;">
                        <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
                            <thead><tr>${tableHead}</tr></thead>
                            <tbody>${tableBody || `<tr><td colspan="1" style="padding:28px 16px;text-align:center;color:#64748b;">There are no matching records to display.</td></tr>`}</tbody>
                        </table>
                    </div>
                </section>
                <footer style="padding:14px 3px 0;text-align:right;color:#94a3b8;font-size:11px;">Generated by Campus Nexus · ${esc(institutionName)}</footer>
            </article>
        `;
    }

        function metricBox(label, value) {
        return `
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:9px;text-align:center;">
                <div style="font-size:12.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;">${label}</div>
                <strong style="display:block;font-size:16px;color:#0A3D62;margin-top:2px;">${value}</strong>
            </div>
        `;
    }

    /* ============================================================
       CSV / EXCEL
    ============================================================ */

    function exportCurrentCSV(report) {
        if (!report) return;
        const rows = report.rows || [];

        if (!rows.length) {
            showReportNotice('No data available to export.', 'warning');
            return;
        }

        const headers = Object.keys(rows[0]);
        const csv = [
            headers.map(csvCell).join(','),
            ...rows.map(row => headers.map(h => csvCell(row[h])).join(','))
        ].join('\n');

        downloadBlob(
            csv,
            safeFilename(`${report.title}_${report.unit}`) + '.csv',
            'text/csv;charset=utf-8;'
        );

        showReportNotice('CSV report downloaded.', 'success');
    }

    function csvCell(value) {
        return `"${String(value ?? '').replace(/"/g, '""')}"`;
    }

    LecturerReports.exportToCSV = async function (reportOverride) {
        try {
            let report = reportOverride || null;
            if (!report) {
                const form = selectedFormData();
                if (!validateReportForm(form)) return;
                report = await buildReport(form);
                LecturerReports.currentReport = report;
            }
            exportCurrentCSV(report);
        } catch (error) {
            console.error('[Reports] CSV export failed:', error);
            showReportNotice('CSV export failed: ' + (error.message || error), 'error');
        }
    };

    LecturerReports.exportToExcel = async function (reportOverride) {
        let report = reportOverride || null;
        try {
            if (!report) {
                const form = selectedFormData();
                if (!validateReportForm(form)) return;
                report = await buildReport(form);
                LecturerReports.currentReport = report;
            }

        if (window.XLSX) {
            const rows = report.rows || [];
            const ws = XLSX.utils.json_to_sheet(rows);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Report');
            XLSX.writeFile(
                wb,
                safeFilename(`${report.title}_${report.unit}`) + '.xlsx'
            );
        } else {
            const html = excelCompatibleHTML(report);
            downloadBlob(
                html,
                safeFilename(`${report.title}_${report.unit}`) + '.xls',
                'application/vnd.ms-excel'
            );
        }

        showReportNotice('Excel report downloaded.', 'success');
        } catch (error) {
            console.error('[Reports] Excel export failed:', error);
            showReportNotice('Excel export failed: ' + (error.message || error), 'error');
        }
    };

    function excelCompatibleHTML(report) {
        const rows = report.rows || [];
        const headers = rows.length ? Object.keys(rows[0]) : [];
        const branding = getReportBranding();
        const primary = report.institution?.primary || branding.primary;
        const institutionName = report.institution?.name || branding.name || 'Institution';
        const logo = report.institution?.logoUrl || branding.logoUrl;
        return `
            <html>
            <head><meta charset="UTF-8"><style>
                body{font-family:Arial,sans-serif;color:#263445}
                .brand{border-bottom:4px solid ${esc(primary)};padding:12px 0 15px;margin-bottom:16px}
                .brand img{width:64px;height:64px;object-fit:contain;vertical-align:middle;margin-right:14px}
                .brand strong{display:inline-block;vertical-align:middle;color:${esc(primary)};font-size:18px}
                h2{color:${esc(primary)};margin:10px 0 5px}
                table{border-collapse:collapse;width:100%}
                th{background:${esc(primary)};color:#fff;font-weight:bold}
                th,td{border:1px solid #dbe2ea;padding:7px;text-align:left}
                tr:nth-child(even){background:#f5f8fa}
            </style></head>
            <body>
                <div class="brand">${logo ? `<img src="${esc(logo)}" alt="${esc(institutionName)} logo">` : ''}<strong>${esc(institutionName)}</strong></div>
                <h2>${esc(report.title)}</h2>
                <p>${esc(report.program)} | ${esc(report.unit)} — ${esc(report.block)} | Academic Year ${esc(report.academicYear)}</p>
                <p>Reporting period: ${esc(report.period)} · Generated: ${esc(new Date(report.generatedAt).toLocaleString())}</p>
                <table>
                    <tr>${headers.map(header => `<th>${esc(header)}</th>`).join('')}</tr>
                    ${rows.map(row => `<tr>${headers.map(header => `<td>${esc(row[header])}</td>`).join('')}</tr>`).join('')}
                </table>
            </body>
            </html>
        `;
    }

    /* ============================================================
       PDF
    ============================================================ */

    LecturerReports.exportToPDF = async function (reportOverride) {
        try {
            let report = reportOverride || null;
            if (!report) {
                const form = selectedFormData();
                if (!validateReportForm(form)) return;
                report = await buildReport(form);
                LecturerReports.currentReport = report;
            }
            if (window.jspdf?.jsPDF) {
                const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
                const branding = getReportBranding();
                const primary = reportColorRgb(report.institution?.primary || branding.primary);
                const secondary = reportColorRgb(report.institution?.secondary || branding.secondary, [15,118,110]);
                const accent = reportColorRgb(report.institution?.accent || branding.accent, [212,160,23]);
                const logo = await reportLogoDataUrl();
                if (logo) { try { doc.addImage(logo, 'PNG', 14, 8, 19, 19, undefined, 'FAST'); } catch (_) {} }
                const left = logo ? 37 : 14;
                doc.setFillColor(...primary); doc.rect(0, 0, 297, 3, 'F');
                doc.setTextColor(...primary); doc.setFontSize(16);
                doc.text(report.institution?.name || branding.name || 'Institution', left, 14);
                doc.setTextColor(35,45,58); doc.setFontSize(13); doc.text(report.title, left, 21);
                doc.setFontSize(8);
                doc.text(`${report.program} | ${report.unit} | ${report.block}`, 14, 31);
                doc.text(`Academic Year: ${report.academicYear} | Period: ${report.period} | Generated: ${new Date(report.generatedAt).toLocaleString()}`, 14, 36);
                const stats = report.statistics || {};
                let tableStartY = 46;
                if (report.options?.includeStats !== false) {
                    const hasMarks = Number(stats.studentsWithMarks || 0) > 0;
                    const cards = [
                        ['STUDENTS / RECORDS', String(stats.totalStudents ?? stats.totalRecords ?? report.rows?.length ?? 0)],
                        ['MEAN', hasMarks ? Number(stats.mean).toFixed(1) + '%' : '—'],
                        ['PASS RATE', hasMarks ? Number(stats.passRate).toFixed(1) + '%' : '—'],
                        ['HIGHEST', hasMarks ? Number(stats.highest).toFixed(1) + '%' : '—']
                    ];
                    const cardY = 42, cardH = 19, gap = 5, cardW = (269 - gap * 3) / 4;
                    cards.forEach(([label,value], index) => {
                        const x = 14 + index * (cardW + gap);
                        doc.setDrawColor(220,228,237);
                        doc.setFillColor(248,250,252);
                        doc.roundedRect(x, cardY, cardW, cardH, 2, 2, 'FD');
                        doc.setFontSize(6.5); doc.setTextColor(100,116,139);
                        doc.text(label, x + 4, cardY + 6);
                        doc.setFontSize(12); doc.setTextColor(...primary);
                        doc.text(value, x + 4, cardY + 14.5);
                    });
                    tableStartY = cardY + cardH + 7;
                }

                if (report.options?.includeCharts && Object.keys(stats.gradeDistribution || {}).length) {
                    doc.setFontSize(9); doc.setTextColor(35,45,58);
                    doc.text('Grade distribution', 14, tableStartY);
                    tableStartY += 5;
                    const distribution = Object.entries(stats.gradeDistribution);
                    const total = Math.max(1, Number(stats.studentsWithMarks || report.rows?.length || 1));
                    distribution.forEach(([grade,count]) => {
                        const pct = Math.max(0, Math.min(100, Number(count || 0) / total * 100));
                        doc.setFontSize(7); doc.setTextColor(71,85,105);
                        doc.text(String(grade), 14, tableStartY + 3);
                        doc.setFillColor(226,232,240); doc.roundedRect(28, tableStartY, 75, 3, 1, 1, 'F');
                        doc.setFillColor(...primary); doc.roundedRect(28, tableStartY, 75 * pct / 100, 3, 1, 1, 'F');
                        doc.text(String(count) + ' (' + pct.toFixed(0) + '%)', 107, tableStartY + 3);
                        tableStartY += 6;
                    });
                    tableStartY += 4;
                }

                if (stats.attendanceSummary) {
                    doc.setFontSize(8); doc.setTextColor(...secondary);
                    doc.text(`Attendance: ${stats.attendanceSummary.totalRecords || 0} records · Present ${stats.attendanceSummary.present || 0} · Late ${stats.attendanceSummary.late || 0} · Absent ${stats.attendanceSummary.absent || 0}`, 14, tableStartY);
                    tableStartY += 8;
                }

                const rows = report.rows || [];
                if (rows.length && typeof doc.autoTable === 'function') {
                    const headers = Object.keys(rows[0]);
                    doc.autoTable({
                        startY: tableStartY, head: [headers],
                        body: rows.map(row => headers.map(header => row[header] ?? '')),
                        styles: { fontSize: 7, textColor: [35,45,58], cellPadding: 2 },
                        headStyles: { fillColor: primary, textColor: [255,255,255], fontStyle: 'bold' },
                        alternateRowStyles: { fillColor: [248,250,252] },
                        didDrawPage: () => {
                            const pageHeight = doc.internal.pageSize.getHeight();
                            doc.setDrawColor(...accent); doc.line(14, pageHeight - 12, 283, pageHeight - 12);
                            doc.setFontSize(7); doc.setTextColor(100,116,139);
                            doc.text(report.institution?.name || branding.name || 'Institution', 14, pageHeight - 7);
                            doc.text(`Page ${doc.internal.getNumberOfPages()}`, 283, pageHeight - 7, { align: 'right' });
                        }
                    });
                } else if (!rows.length) {
                    doc.setFontSize(10); doc.setTextColor(154,52,18);
                    doc.text('No matching records found for the selected unit, class, programme and academic year.', 14, tableStartY + 5, { maxWidth: 265 });
                    doc.setFontSize(8); doc.setTextColor(100,116,139);
                    doc.text('Confirm the academic year and unit before treating this as a completed performance report.', 14, tableStartY + 11, { maxWidth: 265 });
                } else {
                    doc.setFontSize(9); doc.setTextColor(100,116,139);
                    doc.text('PDF table library is unavailable. Use Print → Save as PDF for the full report.', 14, tableStartY + 5);
                }
                const pdfBlob = doc.output('blob');
                downloadBlob(pdfBlob, safeFilename(`${report.title}_${report.unit}`) + '.pdf', 'application/pdf');
                showReportNotice('PDF is ready. On iPhone/iPad, use Share → Save to Files if it opens in the PDF viewer.', 'success');
                return;
            }
            await LecturerReports.previewReport();
            showReportNotice('PDF library is unavailable. Use Print → Save as PDF in the report preview.', 'warning');
        } catch (error) {
            console.error('[Reports] PDF export failed:', error);
            showReportNotice('PDF export failed: ' + (error.message || error), 'error');
        }
    };

    LecturerReports.exportPreviewToPDF = function () {
        if (!LecturerReports.currentReport) {
            showReportNotice('Generate or preview a report before downloading it.', 'warning');
            return;
        }
        return LecturerReports.exportToPDF(LecturerReports.currentReport);
    };

    LecturerReports.printPreview = function () {
        const report = LecturerReports.currentReport;
        if (!report) return;

        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            showReportNotice('Please allow pop-ups to print the report.', 'warning');
            return;
        }

        printWindow.document.write(`
            <!doctype html>
            <html>
            <head>
                <title>${esc(report.title)}</title>
                <style>
                    @page { size: landscape; margin: 10mm; }
                    body { font-family: Arial, sans-serif; margin: 0; }
                    table { page-break-inside: auto; }
                    tr { page-break-inside: avoid; }
                </style>
            </head>
            <body>
                ${renderPreview(report)}
                <script>
                    window.onload = function(){
                        setTimeout(function(){ window.print(); }, 300);
                    };
                <\/script>
            </body>
            </html>
        `);

        printWindow.document.close();
    };

    /* ============================================================
       REPORT LIST / LOCAL STORAGE
    ============================================================ */

    function storageKey() {
        return `lecturer_reports_${currentLecturerIdSync() || currentLecturerEmailSync() || 'unknown'}`;
    }

    function saveLocalReports() {
        try {
            const compact = LecturerReports.reports.slice(0, 50).map(r => ({
                id: r.id,
                title: r.title,
                type: r.type,
                unit: r.unit,
                block: r.block,
                program: r.program,
                academicYear: r.academicYear,
                period: r.period,
                generatedAt: r.generatedAt,
                statistics: r.statistics
            }));

            localStorage.setItem(storageKey(), JSON.stringify(compact));
        } catch (e) {
            console.warn('Could not save report history:', e);
        }
    }

    function loadLocalReports() {
        try {
            const raw = localStorage.getItem(storageKey());
            if (!raw) return [];
            const data = JSON.parse(raw);
            return Array.isArray(data) ? data : [];
        } catch (_) {
            return [];
        }
    }

    async function persistGeneratedReport(report) {
        const supabase = db();
        if (!supabase) throw new Error('Database connection unavailable.');
        const identity = await resolveLecturerIdentity();
        const institutionId = await currentInstitutionId();
        const lecturerName = [
            report.lecturer?.name,
            identity.name
        ].map(value => String(value || '').trim())
            .find(value => value && !/^lecturer$/i.test(value));
        if (!lecturerName) {
            throw new Error('Your lecturer name could not be verified from your Nyanchwa account. Refresh your profile before generating this report.');
        }
        const payload = {
            institution_id: institutionId,
            lecturer_user_id: identity.authUuid,
            lecturer_id: identity.staffId,
            lecturer_name: lecturerName,
            program: report.program || currentProgram(),
            unit_name: report.unit || 'All Assigned Units',
            block: report.block || 'All Assigned Classes',
            report_type: report.type,
            academic_year: String(report.academicYear || currentAcademicYear()),
            period: report.period || '',
            statistics: report.statistics || {},
            rows: Array.isArray(report.rows) ? report.rows : [],
            source: report.source || '',
            options: report.options || {},
            generated_at: report.generatedAt || new Date().toISOString()
        };
        const { data, error } = await supabase
            .from('lecturer_generated_reports')
            .insert(payload)
            .select('id, generated_at')
            .single();
        if (error) throw error;
        report.id = data.id;
        report.generatedAt = data.generated_at || report.generatedAt;
        return report;
    }

    async function loadSavedReports() {
        const supabase = db();
        if (!supabase) throw new Error('Database connection unavailable.');
        const identity = await resolveLecturerIdentity();
        const institutionId = await currentInstitutionId();
        const { data, error } = await supabase
            .from('lecturer_generated_reports')
            .select('id, lecturer_user_id, lecturer_id, lecturer_name, program, unit_name, block, report_type, academic_year, period, statistics, rows, source, options, generated_at')
            .eq('institution_id', institutionId)
            .eq('lecturer_user_id', identity.authUuid)
            .order('generated_at', { ascending: false })
            .limit(100);
        if (error) throw error;
        return (data || []).map(row => ({
            id: row.id,
            title: reportTitle(row.report_type),
            type: row.report_type,
            unit: row.unit_name || 'All Assigned Units',
            block: row.block || 'All Assigned Classes',
            program: row.program || currentProgram(),
            academicYear: row.academic_year || currentAcademicYear(),
            period: row.period || '',
            generatedAt: row.generated_at,
            lecturer: { id: row.lecturer_id, name: row.lecturer_name || 'Lecturer' },
            statistics: row.statistics || {},
            rows: Array.isArray(row.rows) ? row.rows : [],
            marks: [],
            source: row.source || 'Saved report snapshot',
            options: row.options || {},
            grading: {
                passingThreshold: passingThreshold(),
                system: currentProgramType() === 'TVET' ? 'TVET Competency-Based Grading' : 'Nursing Grading System'
            }
        }));
    }

    function mergeReportHistory(saved, local) {
        const byId = new Map();
        [...(local || []), ...(saved || [])].forEach(report => {
            if (report?.id) byId.set(String(report.id), report);
        });
        return [...byId.values()].sort((a,b) =>
            new Date(b.generatedAt || 0) - new Date(a.generatedAt || 0)
        ).slice(0,100);
    }

    function renderReports(reports) {
        const tbody = document.getElementById('reportsTable');
        const countEl = document.getElementById('reportCountDisplay');
        const filterEl = document.getElementById('reportFilterCount');

        if (!tbody) return;

        const list = filterReports(reports || []);

        if (countEl) countEl.textContent = list.length;
        if (filterEl) {
            filterEl.textContent =
                `Showing ${list.length} of ${(reports || []).length} reports`;
        }

        if (!list.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="9" style="padding:45px;text-align:center;color:#94a3b8;">
                        <i class="fas fa-file-circle-xmark" style="font-size:32px;margin-bottom:10px;"></i>
                        <div style="font-weight:700;color:#64748b;">No reports found</div>
                        <small>Generate a report from your assigned unit and marks.</small>
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = list.map((r, index) => `
            <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:11px 15px;">
                    <strong style="color:#334155;">${esc(r.title)}</strong>
                    <div style="font-size:13px;color:#94a3b8;">
                        ${esc(r.program || '')}
                    </div>
                </td>
                <td style="padding:11px 15px;color:#475569;">${esc(r.unit)}</td>
                <td style="padding:11px 15px;color:#475569;">${esc(r.block)}</td>
                <td style="padding:11px 15px;">
                    <span style="background:#ede9fe;color:#5b21b6;padding:4px 7px;border-radius:10px;font-size:13px;">
                        ${esc(reportTitle(r.type))}
                    </span>
                </td>
                <td style="padding:11px 15px;color:#64748b;text-align:center;">${Number(r.statistics?.totalStudents ?? r.statistics?.totalRecords ?? r.rows?.length ?? 0)}</td>
                <td style="padding:11px 15px;color:#64748b;text-align:center;">${Number.isFinite(Number(r.statistics?.mean)) ? Number(r.statistics.mean).toFixed(1) + '%' : '—'}</td>
                <td style="padding:11px 15px;color:#64748b;text-align:center;">${Number.isFinite(Number(r.statistics?.passRate)) ? Number(r.statistics.passRate).toFixed(1) + '%' : '—'}</td>
                <td style="padding:11px 15px;color:#64748b;">
                    ${r.generatedAt ? new Date(r.generatedAt).toLocaleString() : '—'}
                </td>
                <td style="padding:11px 15px;text-align:center;white-space:nowrap;">
                    <button type="button"
                        onclick="LecturerReports.openHistoryReport(${index})"
                        title="Preview"
                        style="border:0;background:#ede9fe;color:#5b21b6;padding:6px 8px;border-radius:6px;cursor:pointer;">
                        <i class="fas fa-eye"></i>
                    </button>
                </td>
            </tr>
        `).join('');
    }

    function filterReports(reports) {
        const f = LecturerReports.currentFilters;

        return (reports || []).filter(r => {
            const search = String(f.search || '').trim().toLowerCase();

            const searchMatch = !search ||
                `${r.title} ${r.unit} ${r.block} ${r.type}`
                    .toLowerCase()
                    .includes(search);

            const typeMatch =
                !f.type || f.type === 'all' || r.type === f.type;

            const unitMatch =
                !f.unit || f.unit === 'all' || r.unit === f.unit;

            let dateMatch = true;

            if (f.date && f.date !== 'all' && r.generatedAt) {
                const d = new Date(r.generatedAt);
                const now = new Date();

                if (f.date === 'today') {
                    dateMatch = d.toDateString() === now.toDateString();
                } else if (f.date === 'week') {
                    const weekAgo = new Date(now);
                    weekAgo.setDate(now.getDate() - 7);
                    dateMatch = d >= weekAgo;
                } else if (f.date === 'month') {
                    dateMatch =
                        d.getMonth() === now.getMonth() &&
                        d.getFullYear() === now.getFullYear();
                }
            }

            return searchMatch && typeMatch && unitMatch && dateMatch;
        });
    }

    LecturerReports.openHistoryReport = async function (index) {
        const list = filterReports(LecturerReports.reports);
        const item = list[index];
        if (!item) return;

        try {
            setReportBusy(true, 'Opening saved report snapshot...');
            if (Array.isArray(item.rows) && item.rows.length) {
                LecturerReports.currentReport = {
                    ...item,
                    marks: item.marks || [],
                    grading: item.grading || {
                        passingThreshold: passingThreshold(),
                        system: currentProgramType() === 'TVET' ? 'TVET Competency-Based Grading' : 'Nursing Grading System'
                    }
                };
                await LecturerReports.previewReport();
                return;
            }

            const report = await buildReport({
                unit: item.unit !== 'All Assigned Units' ? item.unit : '',
                block: item.block === 'All Assigned Classes' ? 'all' : item.block,
                type: item.type,
                period: 'all',
                format: 'HTML',
                includeAttendance: true,
                includeGrades: true,
                includeAssessments: true,
                includeExams: true,
                includeAssignments: true,
                includeComments: false,
                includeCharts: true
            });

            LecturerReports.currentReport = report;
            await LecturerReports.previewReport();
        } catch (error) {
            showReportNotice(
                'Could not reopen report: ' + error.message,
                'error'
            );
        } finally {
            setReportBusy(false);
        }
    };

    LecturerReports.applyFilters = function () {
        LecturerReports.currentFilters = {
            search: document.getElementById('reportSearch')?.value || '',
            type: document.getElementById('reportTypeFilter')?.value || 'all',
            unit: document.getElementById('reportUnitFilter')?.value || 'all',
            date: document.getElementById('reportDateFilter')?.value || 'all'
        };
        renderReports(LecturerReports.reports);
    };

    LecturerReports.clearFilters = function () {
        LecturerReports.currentFilters = {
            search: '',
            type: 'all',
            unit: 'all',
            date: 'all'
        };

        const ids = {
            reportSearch: '',
            reportTypeFilter: 'all',
            reportUnitFilter: 'all',
            reportDateFilter: 'all'
        };

        Object.entries(ids).forEach(([id, value]) => {
            const el = document.getElementById(id);
            if (el) el.value = value;
        });

        renderReports(LecturerReports.reports);
    };

    LecturerReports.refresh = async function () {
        try {
            setReportBusy(true, 'Refreshing marks and reports...');

            _identityCache.resolved = false;
            _identityCache.promise = null;
            LecturerReports._cache = {};

            const assignments = await loadAssignedUnits();

            const units = [
                ...new Set(
                    assignments.map(a => a.subject_name).filter(Boolean)
                )
            ];

            const savedReports = await loadSavedReports();
            LecturerReports.reports = mergeReportHistory(savedReports, LecturerReports.reports);
            saveLocalReports();

            if (LecturerReports.currentReport) {
                const old = LecturerReports.currentReport;

                LecturerReports.currentReport = await buildReport({
                    unit: old.unit !== 'All Assigned Units' ? old.unit : '',
                    block: old.block === 'All Classes' ? 'all' : old.block,
                    type: old.type,
                    period: 'all',
                    format: 'HTML',
                    includeAttendance: true,
                    includeGrades: true,
                    includeAssessments: true,
                    includeExams: true,
                    includeAssignments: true,
                    includeComments: false,
                    includeCharts: true
                });
            }

            await populateReportSelectors();

            renderReports(LecturerReports.reports);
            updateAnalytics(LecturerReports.reports);

            showReportNotice(
                `Reports refreshed. ${units.length} assigned unit(s) available.`,
                'success'
            );
        } catch (error) {
            console.error(error);
            showReportNotice('Refresh failed: ' + error.message, 'error');
        } finally {
            setReportBusy(false);
        }
    };

    /* ============================================================
       EXPORT ALL / JSON / PRINT
    ============================================================ */

    LecturerReports.exportAllReports = function () {
        if (!LecturerReports.reports.length) {
            showReportNotice('No reports available.', 'warning');
            return;
        }

        const rows = LecturerReports.reports.map(r => ({
            Report: r.title,
            Unit: r.unit,
            Class: r.block,
            Type: r.type,
            Period: r.period,
            Students: r.statistics?.totalStudents || 0,
            Mean: r.statistics?.mean?.toFixed?.(1) || '',
            PassRate: r.statistics?.passRate?.toFixed?.(1) || '',
            Generated: r.generatedAt ? new Date(r.generatedAt).toLocaleString() : ''
        }));

        const headers = Object.keys(rows[0]);
        const csv = [
            headers.map(csvCell).join(','),
            ...rows.map(row => headers.map(h => csvCell(row[h])).join(','))
        ].join('\n');

        downloadBlob(
            csv,
            `lecturer_reports_${currentAcademicYear()}.csv`,
            'text/csv;charset=utf-8;'
        );

        showReportNotice('All reports exported.', 'success');
    };

    LecturerReports.exportAllToPDF = async function () {
        if (!LecturerReports.reports.length) {
            showReportNotice('No reports available.', 'warning');
            return;
        }

        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            showReportNotice('Please allow pop-ups to export all reports.', 'warning');
            return;
        }

        const content = LecturerReports.reports.map(r =>
            renderPreview(r)
        ).join('<div style="page-break-after:always;"></div>');

        printWindow.document.write(`
            <!doctype html>
            <html>
            <head>
                <title>Lecturer Academic Reports</title>
                <style>
                    @page { size: landscape; margin: 10mm; }
                    body { font-family:Arial,sans-serif; }
                </style>
            </head>
            <body>
                ${content}
                <script>
                    window.onload = function(){
                        setTimeout(function(){ window.print(); }, 300);
                    };
                <\/script>
            </body>
            </html>
        `);

        printWindow.document.close();
    };

    LecturerReports.exportJSON = function () {
        if (!LecturerReports.reports.length) {
            showReportNotice('No reports available.', 'warning');
            return;
        }

        const json = JSON.stringify(LecturerReports.reports, null, 2);
        downloadBlob(
            json,
            `lecturer_reports_${currentAcademicYear()}.json`,
            'application/json;charset=utf-8;'
        );

        showReportNotice('JSON export downloaded.', 'success');
    };

    LecturerReports.printReportTable = function () {
        const table = document.querySelector('#reportsTable');
        if (!table) return;

        const win = window.open('', '_blank');
        if (!win) {
            showReportNotice('Please allow pop-ups to print.', 'warning');
            return;
        }

        win.document.write(`
            <!doctype html>
            <html>
            <head>
                <title>Lecturer Reports</title>
                <style>
                    body { font-family:Arial,sans-serif;padding:20px; }
                    table { width:100%;border-collapse:collapse; }
                    th,td { border:1px solid #ddd;padding:8px;font-size:13.5px; }
                    th { background:#f3f4f6; }
                </style>
            </head>
            <body>
                <h2>Lecturer Reports</h2>
                <table>
                    ${table.closest('table')?.querySelector('thead')?.outerHTML || ''}
                    <tbody>${table.innerHTML}</tbody>
                </table>
                <script>
                    window.onload = function(){
                        setTimeout(function(){ window.print(); }, 250);
                    };
                <\/script>
            </body>
            </html>
        `);

        win.document.close();
    };

    LecturerReports.downloadAllReports = LecturerReports.exportAllReports;

    /* ============================================================
       ANALYTICS
    ============================================================ */

    function updateSummary(marks, stats) {
        const set = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value;
        };

        set('totalReportsCount', LecturerReports.reports.length);
        set('unitReportsCount', new Set(marks.map(m => m.unit)).size);
        set('studentReportsCount', new Set(marks.map(m => m.admission)).size);
        set(
            'performanceReportsCount',
            LecturerReports.reports.filter(
                r => r.type === 'PerformanceAnalysis'
            ).length
        );
        set(
            'reportEngagementRate',
            marks.length
                ? `${((marks.filter(m => m.total > 0).length / marks.length) * 100).toFixed(1)}%`
                : '—'
        );
        set(
            'reportPassRate',
            Number.isFinite(Number(stats?.passRate)) ? `${Number(stats.passRate).toFixed(1)}%` : '—'
        );
    }

    const reportAnalyticsCharts = Object.create(null);

    function drawReportAnalyticsChart(key, canvasId, config) {
        const canvas = document.getElementById(canvasId);
        if (!canvas || typeof window.Chart !== 'function') return;
        try {
            if (reportAnalyticsCharts[key]) reportAnalyticsCharts[key].destroy();
            reportAnalyticsCharts[key] = new window.Chart(canvas.getContext('2d'), config);
        } catch (error) {
            console.warn('[Reports analytics] Chart render failed:', key, error);
        }
    }

    function updateAnalytics(reports) {
        const set = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value;
        };
        const safeReports = Array.isArray(reports) ? reports : [];
        const types = {};
        const units = {};
        const formats = {};
        const months = {};
        const statusCounts = { approved: 0, under_review: 0, returned: 0, draft: 0, submitted: 0 };

        safeReports.forEach(report => {
            const type = reportTitle(report.type || 'Other');
            const unit = String(report.unit || 'Unassigned unit').trim() || 'Unassigned unit';
            types[type] = (types[type] || 0) + 1;
            units[unit] = (units[unit] || 0) + 1;
            const format = report.options?.format || 'Report';
            formats[format] = (formats[format] || 0) + 1;
            const date = new Date(report.generatedAt || report.generated_at || '');
            if (!Number.isNaN(date.getTime())) {
                const key = date.toLocaleString(undefined, { month: 'short', year: '2-digit' });
                months[key] = (months[key] || 0) + 1;
            }
        });

        const submitted = Array.isArray(LecturerReports.submittedRows) ? LecturerReports.submittedRows : [];
        submitted.forEach(row => {
            const raw = String(row.status || 'submitted').toLowerCase();
            const key = raw === 'resubmitted' ? 'submitted' :
                (['approved','under_review','returned','draft','submitted'].includes(raw) ? raw : 'submitted');
            statusCounts[key] += 1;
        });

        const typeEntries = Object.entries(types).sort((a,b) => b[1]-a[1]);
        const unitEntries = Object.entries(units).sort((a,b) => b[1]-a[1]);
        const formatEntries = Object.entries(formats).sort((a,b) => b[1]-a[1]);
        set('mostGeneratedType', typeEntries[0]?.[0] || '—');
        set('mostActiveUnit', unitEntries[0]?.[0] || '—');
        set('reportPopularFormat', formatEntries[0]?.[0] || '—');
        const meta = document.getElementById('reportPopularFormatMeta');
        if (meta) meta.textContent = formatEntries[0] ? formatEntries[0][1] + ' generated' : 'No generated reports yet';
        set('reportAvgGenerationTime', 'Not tracked');

        const palette = ['#0f766e','#2563eb','#d97706','#7c3aed','#db2777','#0891b2','#65a30d','#ea580c'];
        const chartBase = {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { labels: { usePointStyle: true, boxWidth: 8, padding: 16 } } }
        };
        drawReportAnalyticsChart('units', 'reportAnalyticsUnitsChart', {
            type: 'bar',
            data: { labels: unitEntries.slice(0,8).map(x => x[0]), datasets: [{ label: 'Reports generated', data: unitEntries.slice(0,8).map(x => x[1]), backgroundColor: palette, borderRadius: 7, maxBarThickness: 42 }] },
            options: { ...chartBase, plugins: { ...chartBase.plugins, legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } }
        });
        drawReportAnalyticsChart('types', 'reportAnalyticsTypesChart', {
            type: 'doughnut',
            data: { labels: typeEntries.map(x => x[0]), datasets: [{ data: typeEntries.map(x => x[1]), backgroundColor: palette, borderWidth: 2, borderColor: '#fff', hoverOffset: 6 }] },
            options: { ...chartBase, cutout: '66%' }
        });
        const monthKeys = Object.keys(months);
        const sortedMonths = monthKeys.sort((a,b) => {
            const parse = v => new Date('1 ' + v);
            return parse(a) - parse(b);
        }).slice(-6);
        drawReportAnalyticsChart('trend', 'reportAnalyticsTrendChart', {
            type: 'line',
            data: { labels: sortedMonths, datasets: [{ label: 'Reports generated', data: sortedMonths.map(k => months[k]), borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,.12)', fill: true, tension: .35, pointRadius: 4, pointBackgroundColor: '#2563eb' }] },
            options: { ...chartBase, plugins: { ...chartBase.plugins, legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } }
        });
        const statusEntries = Object.entries(statusCounts).filter(x => x[1] > 0);
        drawReportAnalyticsChart('status', 'reportAnalyticsStatusChart', {
            type: 'doughnut',
            data: { labels: statusEntries.map(x => x[0].replace('_',' ').replace(/\b\w/g, c => c.toUpperCase())), datasets: [{ data: statusEntries.map(x => x[1]), backgroundColor: ['#16a34a','#f59e0b','#dc2626','#94a3b8','#2563eb'], borderWidth: 2, borderColor: '#fff' }] },
            options: { ...chartBase, cutout: '66%' }
        });

        const tbody = document.getElementById('reportAnalyticsTableBody');
        if (tbody) {
            if (!unitEntries.length) {
                tbody.innerHTML = '<tr><td colspan="3" class="lr-empty">No generated report data available yet.</td></tr>';
            } else {
                tbody.innerHTML = unitEntries.map(([unit,count]) => {
                    const latest = safeReports.filter(r => String(r.unit || 'Unassigned unit') === unit)
                        .map(r => new Date(r.generatedAt || r.generated_at || '').getTime())
                        .filter(Number.isFinite).sort((a,b) => b-a)[0];
                    const dateLabel = latest ? new Date(latest).toLocaleDateString() : '—';
                    return '<tr><td>' + esc(unit) + '</td><td><strong>' + count + '</strong></td><td>' + esc(dateLabel) + '</td></tr>';
                }).join('');
            }
        }
        set('reportAnalyticsGeneratedTotal', safeReports.length);
        set('reportAnalyticsSubmissionTotal', submitted.length);
    }

    /* ============================================================
       UI HELPERS
    ============================================================ */

    function setReportBusy(busy, message) {
        const buttons = document.querySelectorAll('#reportGenerationForm button');
        buttons.forEach(btn => {
            if (btn.dataset.originalDisabled === undefined) btn.dataset.originalDisabled = btn.disabled ? '1' : '0';
            btn.disabled = busy || btn.dataset.originalDisabled === '1';
            btn.style.opacity = busy ? '.65' : (btn.disabled ? '.55' : '1');
            btn.setAttribute('aria-busy', busy ? 'true' : 'false');
        });

        if (message) {
            const title = document.querySelector('#reportGenerationForm h4');
            if (title && busy) {
                title.dataset.originalText ||= title.textContent;
                title.textContent = message;
            } else if (title && !busy && title.dataset.originalText) {
                title.textContent = title.dataset.originalText;
            }
        }
    }

    function showReportNotice(message, type) {
        if (typeof window.showNotification === 'function') {
            try {
                window.showNotification(message, type || 'info');
                return;
            } catch (_) {}
        }

        if (window.LecturerUI?.showNotification) {
            try {
                window.LecturerUI.showNotification(message, type || 'info');
                return;
            } catch (_) {}
        }

        console.log(`[LecturerReports:${type || 'info'}] ${message}`);
    }

    function downloadBlob(content, filename, type) {
        const blob = content instanceof Blob ? content : new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const isPdf = String(type || blob.type || '').toLowerCase().includes('pdf');

        if (isIOS && isPdf) {
            // iOS Safari frequently ignores the download attribute for generated PDFs.
            // Navigate to the Blob URL so its native PDF viewer exposes Share / Save to Files.
            window.location.assign(url);
            setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
            return;
        }

        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
    }

    function safeFilename(value) {
        return String(value || 'report')
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
            .replace(/\s+/g, '_')
            .slice(0, 150);
    }

    /* ============================================================
       REPORT SUBMISSION / WEEKLY REPORT WORKFLOW
    ============================================================ */

    const REPORT_SUBMISSION_TABLE = 'lecturer_report_submissions';
    const REPORT_STORAGE_BUCKET = 'lecturer-reports';

    const TEACHING_DOCUMENTS = [
        ['course_outline', 'Course Outline'],
        ['scheme_of_work', 'Scheme of Work'],
        ['course_objectives', 'Course Objectives'],
        ['records_of_work', 'Records of Work'],
        ['lesson_plan', 'Lesson Plan'],
        ['teaching_schedule', 'Teaching Schedule'],
        ['learning_resources', 'Learning Resources / Materials'],
        ['other_teaching_document', 'Other Teaching Document']
    ];

    const SUBMISSION_DOCUMENTS = {
        TeachingLearningReport: TEACHING_DOCUMENTS,
        AssessmentReport: [
            ['assessment_plan', 'Assessment Plan'],
            ['cat_report', 'CAT Report'],
            ['exam_report', 'Examination Report'],
            ['mark_sheet', 'Mark Sheet'],
            ['moderation_report', 'Moderation Report']
        ],
        AttendanceReport: [
            ['weekly_attendance', 'Weekly Attendance'],
            ['monthly_attendance', 'Monthly Attendance'],
            ['attendance_exception', 'Attendance Exception Report']
        ],
        ClinicalPracticalReport: [
            ['clinical_plan', 'Clinical Plan'],
            ['rotation_report', 'Clinical Rotation Report'],
            ['practical_assessment', 'Practical Assessment Report'],
            ['clinical_attendance', 'Clinical Attendance Report']
        ],
        StudentPerformanceReport: [
            ['performance_report', 'Student Performance Report'],
            ['at_risk_report', 'At-Risk Student Report'],
            ['progress_report', 'Student Progress Report']
        ],
        UnitProgressReport: [
            ['unit_progress', 'Unit Progress Report'],
            ['content_coverage', 'Content Coverage Report'],
            ['pending_topics', 'Pending Topics / Coverage Report']
        ],
        WeeklyReport: [
            ['weekly_teaching', 'Weekly Teaching Report'],
            ['weekly_clinical', 'Weekly Clinical Report'],
            ['weekly_activity', 'Weekly Activity Report']
        ],
        EndOfSemesterReport: [
            ['course_completion', 'Course Completion Report'],
            ['unit_report', 'End-of-Semester Unit Report'],
            ['assessment_summary', 'Semester Assessment Summary'],
            ['semester_report', 'End-of-Semester Report']
        ],
        OtherReport: [
            ['other', 'Other Report / Document']
        ]
    };

    function submissionEl(id) {
        return document.getElementById(id);
    }

    function submissionValue(id) {
        return submissionEl(id)?.value?.trim() || '';
    }

    function setSubmissionMessage(message, type = 'info') {
        const el = submissionEl('reportSubmissionMessage');
        if (!el) {
            showReportNotice(message, type);
            return;
        }

        const styles = {
            success: ['#ecfdf5', '#047857', '#a7f3d0'],
            error: ['#fef2f2', '#b91c1c', '#fecaca'],
            warning: ['#fffbeb', '#b45309', '#fde68a'],
            info: ['#eff6ff', '#1d4ed8', '#bfdbfe']
        };
        const s = styles[type] || styles.info;
        el.style.display = 'block';
        el.style.background = s[0];
        el.style.color = s[1];
        el.style.border = `1px solid ${s[2]}`;
        el.textContent = message;
    }

    function submissionCategoryLabel(type) {
        const map = {
            WeeklyReport: 'Weekly Lecturer Report',
            TeachingLearningReport: 'Teaching & Learning',
            AssessmentReport: 'Assessment / Examination',
            AttendanceReport: 'Attendance',
            ClinicalPracticalReport: 'Clinical / Practical',
            StudentPerformanceReport: 'Student Performance',
            UnitProgressReport: 'Unit Progress',
            EndOfSemesterReport: 'End-of-Semester',
            OtherReport: 'Other'
        };
        return map[type] || type || 'Report';
    }

    function populateSubmissionSelect(select, rows, placeholder, valueKey, labelFn) {
        if (!select) return;
        const current = select.value;
        select.innerHTML = `<option value="">${esc(placeholder)}</option>`;

        rows.forEach(row => {
            const value = typeof valueKey === 'function'
                ? valueKey(row)
                : row[valueKey];
            if (!value) return;

            const option = document.createElement('option');
            option.value = value;
            option.dataset.code = row.subject_code || '';
            option.textContent = labelFn ? labelFn(row) : value;
            select.appendChild(option);
        });

        if (current && [...select.options].some(o => o.value === current)) {
            select.value = current;
        }
    }

    async function populateSubmissionSelectors() {
        const assignments = await loadAssignedUnits();

        const units = [
            ...new Map(
                assignments.map(a => [
                    `${a.subject_code || ''}|${a.subject_name || ''}`,
                    a
                ])
            ).values()
        ];

        const yearSelect = submissionEl('submissionAcademicYear');
        if (yearSelect) {
            const selectedYear = yearSelect.value;
            const years = [...new Set([
                String(new Date().getFullYear()),
                ...assignments.map(a => String(a.academic_year || '').trim()).filter(Boolean)
            ])].sort((a,b) => b.localeCompare(a, undefined, { numeric: true }));
            yearSelect.innerHTML = '<option value="">Choose Academic Year</option>' +
                years.map(year => '<option value="' + esc(year) + '">' + esc(year) + '</option>').join('');
            const calendarYear = String(new Date().getFullYear());
            yearSelect.value = selectedYear || years.find(year => year.includes(calendarYear)) || years[0] || calendarYear;
        }

        const unitSelect = submissionEl('submissionReportUnit');
        populateSubmissionSelect(
            unitSelect,
            units,
            '-- Select Assigned Unit --',
            a => a.subject_name || a.subject_code,
            a => `${a.subject_code ? a.subject_code + ' - ' : ''}${a.subject_name || a.subject_code}`
        );

        const unitFilter = submissionEl('reportUnitFilter');
        if (unitFilter) {
            const existing = [...unitFilter.options].map(o => o.value);
            units.forEach(u => {
                const value = u.subject_name || u.subject_code;
                if (!value || existing.includes(value)) return;
                const option = document.createElement('option');
                option.value = value;
                option.textContent = u.subject_name || u.subject_code;
                unitFilter.appendChild(option);
            });
        }

        const classSelect = submissionEl('submissionReportClass');
        const blocks = [...new Set(assignments.map(a => a.block).filter(Boolean))];
        populateSubmissionSelect(
            classSelect,
            blocks.map(block => ({ block })),
            'All Assigned Classes',
            'block',
            row => String(row.block).replace(/_/g, ' ')
        );

    }

    LecturerReports.handleSubmissionTypeChange = function (type) {
        const documentField = submissionEl('submissionDocumentTypeField');
        const documentSelect = submissionEl('submissionDocumentType');
        const guide = submissionEl('submissionCategoryGuide');
        const guideText = submissionEl('submissionCategoryGuideText');

        const weeklyDetails = submissionEl('submissionWeeklyDetails');
        if (weeklyDetails) weeklyDetails.style.display = type === 'WeeklyReport' ? 'block' : 'none';

        const options = SUBMISSION_DOCUMENTS[type] || [];

        if (documentField) {
            documentField.style.display = options.length ? '' : 'none';
        }

        if (documentSelect) {
            documentSelect.innerHTML =
                '<option value="">-- Select Document --</option>';

            options.forEach(([value, label]) => {
                const option = document.createElement('option');
                option.value = value;
                option.textContent = label;
                documentSelect.appendChild(option);
            });

            documentSelect.required = options.length > 0;
        }

        const guides = {
            TeachingLearningReport:
                'Select the exact teaching document being submitted. The assigned-unit list is loaded from lecturer_subject_assignments.',
            WeeklyReport:
                'Complete the week number, period, topics, activities, challenges and action points. You may include live attendance and marks in the generated report.',
            AssessmentReport:
                'Select the assessment document and attach the supporting report or mark sheet where applicable.',
            ClinicalPracticalReport:
                'Select the clinical/practical document and attach supporting evidence where applicable.',
            AttendanceReport:
                'Select the attendance report type and use the selected assigned unit/class.',
            StudentPerformanceReport:
                'Use the live marks data for the selected assigned unit/class where applicable.',
            UnitProgressReport:
                'Document content covered, pending topics and progress for the selected assigned unit.',
            EndOfSemesterReport:
                'Select the semester document and attach the completed report where applicable.'
        };

        if (guide && guideText && guides[type]) {
            guide.style.display = 'block';
            guideText.textContent = guides[type];
        } else if (guide) {
            guide.style.display = 'none';
        }
    };

    /* ============================================================
       SUBMISSION PAYLOAD — ASYNC + RLS-SAFE
    ============================================================ */

    async function submissionPayloadFromForm(status = 'draft') {
        const type = submissionValue('submissionReportType');
        const unit = submissionValue('submissionReportUnit');
        const block = submissionValue('submissionReportClass') || 'all';
        const recipient = submissionValue('submissionRecipient');

        /* Pull subject_code from the selected unit option */
        let subjectCode = null;
        try {
            const opt = document.querySelector(
                `#submissionReportUnit option[value="${CSS.escape(unit)}"]`
            );
            subjectCode = opt?.dataset?.code || null;
        } catch (_) {}

        // Resolve the same verified identity used for assigned-unit queries and RLS.
        const identity = await resolveLecturerIdentity();
        const authUuid = identity.authUuid;
        const lecturerAssignmentId = identity.staffId;
        if (!authUuid || !lecturerAssignmentId) {
            throw new Error('Your lecturer identity is not fully verified. Refresh the lecturer portal and try again.');
        }

        console.log('[Reports] payload identity:',
            { authUuid, lecturerAssignmentId });

        const title = submissionValue('submissionTitle');
        const weeklySummary = type === 'WeeklyReport' ? [
            submissionValue('submissionWeeklyTopic') ? `Topics covered: ${submissionValue('submissionWeeklyTopic')}` : '',
            submissionValue('submissionWeeklyActivities') ? `Activities completed: ${submissionValue('submissionWeeklyActivities')}` : '',
            submissionValue('submissionWeeklyChallenges') ? `Challenges: ${submissionValue('submissionWeeklyChallenges')}` : '',
            submissionValue('submissionWeeklyActions') ? `Action points: ${submissionValue('submissionWeeklyActions')}` : '',
            submissionValue('submissionWeeklyRemarks') ? `Lecturer remarks: ${submissionValue('submissionWeeklyRemarks')}` : ''
        ].filter(Boolean).join('\\n\\n') : '';
        const enteredSummary = submissionValue('submissionSummary');
        const combinedSummary = [weeklySummary, enteredSummary].filter(Boolean).join('\\n\\n');

        const institutionId = await currentInstitutionId();

        return {
            /* tenant + identity */
            institution_id: institutionId,
            lecturer_user_id: authUuid,
            lecturer_id: lecturerAssignmentId,
            lecturer_email: identity.email || currentLecturerEmailSync(),
            lecturer_name:
                window.currentUser?.full_name ||
                window.currentUser?.name ||
                window.me_currentLecturer?.profile?.full_name ||
                window.me_currentLecturer?.staff?.full_name ||
                'Lecturer',

            /* classification */
            report_type: type,
            report_category: submissionCategoryLabel(type),
            document_type: submissionValue('submissionDocumentType') || null,

            /* DB has "title" — also send document_title for admin views */
            title: title,
            document_title: title,

            summary: combinedSummary,

            /* academic context */
            unit_name: unit,
            subject_code: subjectCode,
            program: currentProgram(),

            /* DB has "block" — also send class_block for admin views */
            block: block,
            class_block: block,

            academic_year: currentSubmissionAcademicYear(),
            week_number: Number(submissionValue('submissionWeekNumber')) || null,
            period_start: submissionValue('submissionPeriodStart') || null,
            period_end: submissionValue('submissionPeriodEnd') || null,

            /* recipient + options */
            recipient_role: recipient,
            include_attendance: !!submissionEl('submissionIncludeAttendance')?.checked,
            include_grades: !!submissionEl('submissionIncludeGrades')?.checked,
            include_activities: !!submissionEl('submissionIncludeActivities')?.checked,
            include_challenges: !!submissionEl('submissionIncludeChallenges')?.checked,

            /* lifecycle */
            status,
            submitted_at: status === 'submitted' ? new Date().toISOString() : null,
            updated_at: new Date().toISOString()
        };
    }

    function validateSubmissionPayload(payload) {
        if (!payload.lecturer_user_id) return 'Lecturer session is not ready (no auth UUID).';
        if (!payload.lecturer_id) return 'Lecturer session is not ready (no staff ID).';
        if (!payload.report_type) return 'Select a report category.';
        if (!payload.unit_name) return 'Select an assigned unit.';
        if (!payload.title) return 'Enter a report title.';
        if (!payload.recipient_role) return 'Select who should review the report.';
        if (!payload.period_start || !payload.period_end) {
            return 'Select the reporting period.';
        }

        if (payload.period_end < payload.period_start) {
            return 'The reporting period end date cannot be before the start date.';
        }

        if ((SUBMISSION_DOCUMENTS[payload.report_type] || []).length && !payload.document_type) {
            return 'Select the specific report document for this category.';
        }

        return '';
    }

    function validateSubmissionAttachment(file) {
        if (!file) return '';
        const maxBytes = 20 * 1024 * 1024;
        if (Number(file.size || 0) > maxBytes) return 'Attachments must be 20 MB or smaller.';
        const extension = String(file.name || '').split('.').pop().toLowerCase();
        const allowed = {
            pdf: ['application/pdf'],
            doc: ['application/msword'],
            docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
            xls: ['application/vnd.ms-excel'],
            xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
            ppt: ['application/vnd.ms-powerpoint'],
            pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
            txt: ['text/plain'],
            csv: ['text/csv', 'application/csv', 'text/plain'],
            jpg: ['image/jpeg'],
            jpeg: ['image/jpeg'],
            png: ['image/png']
        };
        if (!Object.prototype.hasOwnProperty.call(allowed, extension)) {
            return 'Unsupported attachment. Use PDF, Word, Excel, PowerPoint, TXT, CSV, JPG or PNG.';
        }
        const mime = String(file.type || '').toLowerCase();
        if (mime && !allowed[extension].includes(mime)) {
            return 'The selected file type does not match its file extension.';
        }
        return '';
    }

    async function uploadSubmissionAttachment(file, lecturerUserId, submissionId) {
        if (!file) return null;

        const supabase = db();
        if (!supabase) throw new Error('Supabase/database connection unavailable.');

        const validation = validateSubmissionAttachment(file);
        if (validation) throw new Error(validation);

        const safeName = String(file.name || 'document')
            .replace(/[^\w.\-]+/g, '_')
            .slice(-160);

        const extension = String(file.name || '').split('.').pop().toLowerCase();
        const mimeFallback = {
            pdf: 'application/pdf', doc: 'application/msword',
            docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            xls: 'application/vnd.ms-excel',
            xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            ppt: 'application/vnd.ms-powerpoint',
            pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            txt: 'text/plain', csv: 'text/csv', jpg: 'image/jpeg',
            jpeg: 'image/jpeg', png: 'image/png'
        };
        const contentType = file.type || mimeFallback[extension];

        const path =
            `${lecturerUserId}/${new Date().getFullYear()}/${submissionId}/${Date.now()}_${safeName}`;

        const { error } = await supabase.storage
            .from(REPORT_STORAGE_BUCKET)
            .upload(path, file, {
                upsert: false,
                contentType
            });

        if (error) throw error;

        return {
            path,
            name: file.name,
            type: file.type || '',
            size: file.size || 0
        };
    }

    async function createOrUpdateSubmissionCore(status = 'draft') {
        const supabase = db();
        if (!supabase) throw new Error('Supabase/database connection unavailable.');

        /* async resolver — this is what ensures lecturer_user_id is set */
        const payload = await submissionPayloadFromForm(status);
        const validation = validateSubmissionPayload(payload);

        if (validation) {
            setSubmissionMessage(validation, 'warning');
            return null;
        }

        const requestedStatus = status;
        const file = submissionEl('submissionAttachment')?.files?.[0] || null;
        const fileValidation = validateSubmissionAttachment(file);
        if (fileValidation) {
            setSubmissionMessage(fileValidation, 'warning');
            return null;
        }

        let submissionId =
            submissionEl('lecturerReportSubmissionForm')?.dataset.submissionId || null;

        let row;

        if (submissionId) {
            const { data: existing, error: existingError } = await supabase
                .from(REPORT_SUBMISSION_TABLE)
                .select('id,status,submitted_at')
                .eq('id', submissionId)
                .eq('institution_id', payload.institution_id)
                .eq('lecturer_id', payload.lecturer_id)
                .eq('lecturer_user_id', payload.lecturer_user_id)
                .single();
            if (existingError) throw existingError;
            const existingStatus = String(existing?.status || '').toLowerCase();
            if (!['draft','returned'].includes(existingStatus)) {
                throw new Error('Only draft or returned reports can be edited. Submitted reports are locked for administrator review.');
            }
            // Keep the current editable state until any new attachment and its version
            // metadata have been saved successfully. Final submission happens last.
            payload.status = existingStatus;
            payload.submitted_at = existing?.submitted_at || null;
            const { data, error } = await supabase
                .from(REPORT_SUBMISSION_TABLE)
                .update(payload)
                .eq('id', submissionId)
                .eq('institution_id', payload.institution_id)
                .eq('lecturer_id', payload.lecturer_id)
                .eq('lecturer_user_id', payload.lecturer_user_id)
                .select()
                .single();

            if (error) throw error;
            row = data;
        } else {
            // Create a draft first so a failed file upload never leaves an uneditable
            // submission in the review queue.
            payload.status = 'draft';
            payload.submitted_at = null;
            const { data, error } = await supabase
                .from(REPORT_SUBMISSION_TABLE)
                .insert(payload)
                .select()
                .single();

            if (error) throw error;
            row = data;
            submissionId = row.id;

            const form = submissionEl('lecturerReportSubmissionForm');
            if (form) form.dataset.submissionId = submissionId;
        }

        if (file) {
            const uploadedFile = await uploadSubmissionAttachment(file, payload.lecturer_user_id, submissionId);
            let registrationCommitted = false;
            try {
                const { data: registrationRows, error: registrationError } = await supabase.rpc(
                    'register_lecturer_report_attachment',
                    {
                        p_submission_id: submissionId,
                        p_file_name: uploadedFile.name,
                        p_storage_path: uploadedFile.path,
                        p_mime_type: uploadedFile.type || null,
                        p_file_size: uploadedFile.size || 0
                    }
                );
                if (registrationError) throw registrationError;
                const registration = Array.isArray(registrationRows) ? registrationRows[0] : registrationRows;
                if (!registration?.attachment_id || !registration?.version_id) {
                    throw new Error('The database did not confirm the attachment and version records.');
                }
                registrationCommitted = true;
            } catch (registrationError) {
                if (!registrationCommitted) {
                    try {
                        const { error: cleanupError } = await supabase.storage
                            .from(REPORT_STORAGE_BUCKET)
                            .remove([uploadedFile.path]);
                        if (cleanupError) console.warn('[Reports] Could not clean up an unregistered upload:', cleanupError);
                    } catch (cleanupError) {
                        console.warn('[Reports] Could not clean up an unregistered upload:', cleanupError);
                    }
                }
                throw new Error(
                    'The attachment could not be registered with its version history. The report remains editable. ' +
                    (registrationError.message || registrationError)
                );
            }
        }

        const finalStatus = row?.status === 'returned' && requestedStatus === 'submitted'
            ? 'resubmitted'
            : requestedStatus;
        if (finalStatus && finalStatus !== row?.status) {
            const submittedAt = ['submitted','resubmitted'].includes(finalStatus)
                ? new Date().toISOString()
                : null;
            const { data: finalized, error: finalizeError } = await supabase
                .from(REPORT_SUBMISSION_TABLE)
                .update({ status: finalStatus, submitted_at: submittedAt, updated_at: new Date().toISOString() })
                .eq('id', submissionId)
                .eq('institution_id', payload.institution_id)
                .eq('lecturer_id', payload.lecturer_id)
                .eq('lecturer_user_id', payload.lecturer_user_id)
                .select()
                .single();
            if (finalizeError) throw finalizeError;
            row = finalized;
        }

        return row;
    }

    async function createOrUpdateSubmission(status = 'draft') {
        if (LecturerReports._submissionInFlight) {
            throw new Error('A report save or submission is already in progress. Please wait.');
        }
        LecturerReports._submissionInFlight = true;
        const form = submissionEl('lecturerReportSubmissionForm');
        const buttons = Array.from(form?.querySelectorAll('button[type="button"]') || []);
        const previousDisabled = buttons.map(button => button.disabled);
        buttons.forEach(button => { button.disabled = true; });
        if (form) form.setAttribute('aria-busy', 'true');
        try {
            return await createOrUpdateSubmissionCore(status);
        } finally {
            buttons.forEach((button, index) => { button.disabled = previousDisabled[index]; });
            if (form) form.removeAttribute('aria-busy');
            LecturerReports._submissionInFlight = false;
        }
    }

    LecturerReports.saveReportDraft = async function () {
        try {
            setSubmissionMessage('Saving report draft...', 'info');
            const row = await createOrUpdateSubmission('draft');

            if (!row) return;

            setSubmissionMessage(
                'Draft saved successfully. You can continue editing before submitting.',
                'success'
            );

            await LecturerReports.refreshSubmittedReports();
        } catch (error) {
            console.error('LecturerReports.saveReportDraft:', error);
            setSubmissionMessage(
                'Could not save draft: ' + (error.message || error),
                'error'
            );
        }
    };

    LecturerReports.submitReportForReview = async function () {
        try {
            setSubmissionMessage('Submitting report for administrator review...', 'info');

            const row = await createOrUpdateSubmission('submitted');
            if (!row) return;

            setSubmissionMessage(
                'Report submitted successfully and is now awaiting administrator review.',
                'success'
            );

            await LecturerReports.refreshSubmittedReports();
        } catch (error) {
            console.error('LecturerReports.submitReportForReview:', error);
            setSubmissionMessage(
                'Could not submit report: ' + (error.message || error),
                'error'
            );
        }
    };

    LecturerReports.previewSubmission = async function () {
        const payload = await submissionPayloadFromForm('draft');
        const validation = validateSubmissionPayload(payload);

        if (validation) {
            setSubmissionMessage(validation, 'warning');
            return;
        }

        const docLabel =
            SUBMISSION_DOCUMENTS[payload.report_type]
                ?.find(([value]) => value === payload.document_type)?.[1] ||
            payload.document_type ||
            'General Report';

        const attachment = submissionEl('submissionAttachment')?.files?.[0];

        const html = `
            <div style="font-family:Arial,sans-serif;color:#1e293b;">
                <h2 style="margin-top:0;color:#0A3D62;">${esc(payload.title)}</h2>
                <p>
                    <strong>Category:</strong> ${esc(payload.report_category)}
                    ${docLabel ? ` • <strong>Document:</strong> ${esc(docLabel)}` : ''}
                </p>
                <p><strong>Unit:</strong> ${esc(payload.unit_name)}
                   • <strong>Class:</strong> ${esc(payload.block)}
                   • <strong>Academic Year:</strong> ${esc(payload.academic_year)}</p>
                <p><strong>Period:</strong> ${esc(payload.period_start)} to ${esc(payload.period_end)}</p>
                <p><strong>Submit To:</strong> ${esc(payload.recipient_role)}</p>
                ${payload.week_number ? `<p><strong>Week:</strong> ${payload.week_number}</p>` : ''}
                <div style="margin-top:14px;padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:9px;">
                    ${esc(payload.summary || 'No summary/remarks entered.')}
                </div>
                ${attachment
                    ? `<p style="margin-top:12px;"><strong>Attachment:</strong> ${esc(attachment.name)}</p>`
                    : '<p style="margin-top:12px;color:#94a3b8;">No supporting document attached.</p>'}
            </div>
        `;

        const modal = submissionPreviewModal();
        if (modal) {
            modal.querySelector('[data-preview-body]').innerHTML = html;
            modal.style.display = 'flex';
        } else {
            setSubmissionMessage('Submission details are ready for review.', 'info');
        }
    };

    function submissionPreviewModal() {
        let modal = document.getElementById('lecturerReportSubmissionPreviewModal');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'lecturerReportSubmissionPreviewModal';
        modal.style.cssText =
            'display:none;position:fixed;inset:0;background:rgba(15,23,42,.65);z-index:10050;align-items:center;justify-content:center;padding:15px;';

        modal.innerHTML = `
            <div style="width:min(850px,96vw);max-height:90vh;background:#fff;border-radius:15px;overflow:hidden;display:flex;flex-direction:column;">
                <div style="padding:14px 18px;background:#f8fafc;border-bottom:1px solid #e5e7eb;display:flex;justify-content:space-between;align-items:center;">
                    <strong style="color:#0A3D62;">Review Report Submission</strong>
                    <button type="button" data-close style="border:0;background:transparent;font-size:24px;cursor:pointer;">&times;</button>
                </div>
                <div data-preview-body style="padding:20px;overflow:auto;"></div>
                <div style="padding:12px 18px;background:#f8fafc;border-top:1px solid #e5e7eb;display:flex;justify-content:flex-end;gap:8px;">
                    <button type="button" data-close class="lr-btn lr-btn-light">Close</button>
                    <button type="button" data-submit class="lr-btn lr-btn-green">
                        <i class="fas fa-paper-plane"></i> Submit for Review
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        modal.querySelectorAll('[data-close]').forEach(btn => {
            btn.addEventListener('click', () => {
                modal.style.display = 'none';
            });
        });

        modal.querySelector('[data-submit]')?.addEventListener('click', async () => {
            modal.style.display = 'none';
            await LecturerReports.submitReportForReview();
        });

        return modal;
    }

    LecturerReports.resetSubmissionForm = function () {
        const form = submissionEl('lecturerReportSubmissionForm');
        if (form) {
            form.reset();
            delete form.dataset.submissionId;
        }

        const documentField = submissionEl('submissionDocumentTypeField');
        if (documentField) documentField.style.display = 'none';

        const guide = submissionEl('submissionCategoryGuide');
        if (guide) guide.style.display = 'none';

        setSubmissionMessage('', 'info');
        const message = submissionEl('reportSubmissionMessage');
        if (message) message.style.display = 'none';
    };

    LecturerReports.prepareWeeklyReport = function () {
        const type = submissionEl('submissionReportType');
        if (type) type.value = 'WeeklyReport';
        LecturerReports.handleSubmissionTypeChange('WeeklyReport');
        submissionEl('lecturerReportSubmissionSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    LecturerReports.copyWeeklyToSubmission = LecturerReports.prepareWeeklyReport;

    LecturerReports.refreshSubmittedReports = async function () {
        const supabase = db();
        const tbody = submissionEl('submittedReportsTable');

        if (!tbody) return [];
        if (!supabase) {
            setSubmittedReportsEmpty('Database connection unavailable. Reopen the Reports section and try Refresh.');
            return [];
        }

        try {
            // Resolve both identifiers: lecturer_id is the staff-record ID,
            // while lecturer_user_id is the authenticated Supabase UUID.
            const identity = await resolveLecturerIdentity().catch(() => _identityCache);
            let authUuid = identity?.authUuid || window.currentUser?.id || null;
            let staffId = identity?.staffId || window.CORRECT_LECTURER_ID ||
                window.me_currentLecturer?.staff?.id || null;

            try {
                const { data: authData } = await supabase.auth.getUser();
                if (authData?.user?.id) authUuid = authData.user.id;
            } catch (_) {}

            if (!staffId) {
                const candidate = currentLecturerIdSync();
                if (candidate && candidate !== authUuid) staffId = candidate;
            }

            if (!authUuid || !staffId) {
                setSubmittedReportsEmpty('Your lecturer identity is not fully verified. Refresh after the lecturer portal finishes loading.');
                return [];
            }

            const institutionId = await currentInstitutionId();
            const requests = [
                supabase.from(REPORT_SUBMISSION_TABLE).select('*')
                    .eq('institution_id', institutionId)
                    .eq('lecturer_id', String(staffId))
                    .eq('lecturer_user_id', String(authUuid))
                    .order('created_at', { ascending: false })
            ];

            const results = await Promise.all(requests);
            const errors = results.map(result => result.error).filter(Boolean);
            const rows = results.flatMap(result => result.data || []);
            const uniqueRows = [...new Map(rows.map(row => [String(row.id), row])).values()]
                .sort((a, b) => new Date(b.created_at || b.submitted_at || 0) -
                                new Date(a.created_at || a.submitted_at || 0));

            if (!uniqueRows.length && errors.length === results.length) {
                throw errors[0];
            }

            LecturerReports.submittedRows = uniqueRows;
            renderSubmittedReports(uniqueRows);
            updateAnalytics(LecturerReports.reports);
            return uniqueRows;
        } catch (error) {
            console.error('LecturerReports.refreshSubmittedReports:', error);
            setSubmittedReportsEmpty(
                'Could not load your report catalogue: ' + (error.message || error)
            );
            return [];
        }
    };

    function setSubmittedReportsEmpty(message) {
        const tbody = submissionEl('submittedReportsTable');
        if (!tbody) return;

        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="lr-empty">
                    <i class="fas fa-inbox"></i>
                    <strong>No report submissions loaded</strong>
                    ${esc(message)}
                </td>
            </tr>
        `;

        ['submittedReportsCount', 'submittedUnderReviewCount',
         'submittedReturnedCount', 'submittedApprovedCount']
            .forEach(id => {
                const el = submissionEl(id);
                if (el) el.textContent = '0';
            });
    }

    function statusBadge(status) {
        const map = {
            draft: ['Draft', '#f1f5f9', '#475569'],
            submitted: ['Submitted', '#dbeafe', '#1d4ed8'],
            under_review: ['Under Review', '#fef3c7', '#b45309'],
            returned: ['Returned for Correction', '#fee2e2', '#b91c1c'],
            resubmitted: ['Resubmitted', '#ede9fe', '#6d28d9'],
            approved: ['Approved', '#d1fae5', '#047857'],
            rejected: ['Rejected', '#fee2e2', '#b91c1c']
        };

        const [label, bg, color] = map[status] || [status || 'Unknown', '#f1f5f9', '#475569'];

        return `<span style="display:inline-flex;padding:5px 8px;border-radius:999px;background:${bg};color:${color};font-size:13px;font-weight:800;">${esc(label)}</span>`;
    }

    LecturerReports.applySubmittedReportFilters = function () {
        const search = String(submissionEl('submittedReportsSearch')?.value || '').trim().toLowerCase();
        const documentType = String(submissionEl('submittedDocumentTypeFilter')?.value || '').trim();
        const status = String(submissionEl('submittedStatusFilter')?.value || '').trim();
        const dateFrom = String(submissionEl('submittedDateFrom')?.value || '').trim();
        const dateTo = String(submissionEl('submittedDateTo')?.value || '').trim();

        LecturerReports.submittedFilters = { search, documentType, status, dateFrom, dateTo };
        const rows = (LecturerReports.submittedRows || []).filter(row => {
            const rowType = String(row.report_type || '').trim();
            if (documentType && rowType !== documentType) return false;
            if (status && String(row.status || '') !== status) return false;
            const rowDate = String(row.submitted_at || row.created_at || row.updated_at || '').slice(0, 10);
            if (dateFrom && (!rowDate || rowDate < dateFrom)) return false;
            if (dateTo && (!rowDate || rowDate > dateTo)) return false;
            if (search) {
                const text = [
                    row.title, row.document_title, row.report_type, row.report_category,
                    row.document_type, row.unit_name, row.block, row.class_block,
                    row.program, row.academic_year, row.status, row.reviewer_comments
                ].filter(Boolean).join(' ').toLowerCase();
                if (!text.includes(search)) return false;
            }
            return true;
        });

        renderSubmittedReports(rows, true);
    };

    LecturerReports.exportSubmittedReports = function () {
        const search = String(submissionEl('submittedReportsSearch')?.value || '').trim().toLowerCase();
        const documentType = String(submissionEl('submittedDocumentTypeFilter')?.value || '').trim();
        const status = String(submissionEl('submittedStatusFilter')?.value || '').trim();
        const dateFrom = String(submissionEl('submittedDateFrom')?.value || '').trim();
        const dateTo = String(submissionEl('submittedDateTo')?.value || '').trim();
        const rows = (LecturerReports.submittedRows || []).filter(row => {
            if (documentType && String(row.report_type || '').trim() !== documentType) return false;
            if (status && String(row.status || '') !== status) return false;
            const date = String(row.submitted_at || row.created_at || row.updated_at || '').slice(0, 10);
            if (dateFrom && (!date || date < dateFrom)) return false;
            if (dateTo && (!date || date > dateTo)) return false;
            if (search) {
                const haystack = [row.title,row.document_title,row.report_type,row.report_category,row.document_type,row.unit_name,row.block,row.class_block,row.program,row.academic_year,row.status,row.reviewer_comments]
                    .filter(Boolean).join(' ').toLowerCase();
                if (!haystack.includes(search)) return false;
            }
            return true;
        }).sort((a,b) => new Date(b.submitted_at || b.created_at || 0) - new Date(a.submitted_at || a.created_at || 0));

        if (!rows.length) {
            showReportNotice('There are no submitted reports matching the selected period and filters.', 'warning');
            return;
        }

        const columns = [
            ['Document', r => r.title || r.document_title || ''],
            ['Report Type', r => r.report_type || ''],
            ['Document Type', r => r.document_type || ''],
            ['Unit', r => r.unit_name || ''],
            ['Class / Block', r => r.block || r.class_block || ''],
            ['Program', r => r.program || ''],
            ['Academic Year', r => r.academic_year || ''],
            ['Period Start', r => r.period_start || ''],
            ['Period End', r => r.period_end || ''],
            ['Submitted To', r => r.recipient_role || ''],
            ['Submitted At', r => r.submitted_at || r.created_at || ''],
            ['Status', r => r.status || ''],
            ['Reviewer Comments', r => r.reviewer_comments || r.review_comments || '']
        ];
        const csvCell = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
        const csv = [columns.map(([label]) => csvCell(label)).join(',')]
            .concat(rows.map(row => columns.map(([, getter]) => csvCell(getter(row))).join(',')))
            .join('\r\n');
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'my-submitted-reports-' + (dateFrom || 'all') + '-to-' + (dateTo || 'all') + '.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showReportNotice('Exported ' + rows.length + ' report record(s) to CSV.', 'success');
    };

    function renderSubmittedReports(rows, filtered = false) {
        const tbody = submissionEl('submittedReportsTable');
        if (!tbody) return;

        const list = Array.isArray(rows) ? [...rows] : [];
        list.sort((a, b) =>
            new Date(b.submitted_at || b.created_at || b.updated_at || 0) -
            new Date(a.submitted_at || a.created_at || a.updated_at || 0)
        );

        const count = submissionEl('submittedReportsCount');
        const under = submissionEl('submittedUnderReviewCount');
        const returned = submissionEl('submittedReturnedCount');
        const approved = submissionEl('submittedApprovedCount');

        if (count) count.textContent = list.length;
        if (under) under.textContent =
            list.filter(r => ['submitted', 'under_review', 'resubmitted'].includes(r.status)).length;
        if (returned) returned.textContent =
            list.filter(r => r.status === 'returned').length;
        if (approved) approved.textContent =
            list.filter(r => r.status === 'approved').length;

        if (!list.length) {
            setSubmittedReportsEmpty(filtered
                ? 'No submissions match these filters.'
                : 'Submit a report to see its review status here.');
            return;
        }

        tbody.innerHTML = list.map(r => {
            const title = r.title || r.document_title || 'Untitled Report';
            const block = r.block || r.class_block || 'All Classes';
            const hasAttachment = Number(r.attachment_count) > 0 || !!(r.attachment_path || r.attachment_name);
            const documentLabel = r.document_type
                ? String(r.document_type).replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
                : (r.report_category || r.report_type || 'Report');

            return `
                <tr>
                    <td>
                        <strong>${esc(title)}</strong>
                        <div style="font-size:13px;color:#64748b;">${esc(documentLabel)}</div>
                    </td>
                    <td>${esc(r.report_type || '—')}</td>
                    <td>
                        ${esc(r.unit_name || '—')}
                        <div style="font-size:13px;color:#94a3b8;">${esc(block)} · ${esc(r.program || '')}</div>
                    </td>
                    <td>${esc(r.period_start || '—')} → ${esc(r.period_end || '—')}</td>
                    <td>${esc(r.recipient_role || '—')}</td>
                    <td>${r.submitted_at ? new Date(r.submitted_at).toLocaleString() : (r.created_at ? new Date(r.created_at).toLocaleString() : '—')}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td>${esc(r.reviewer_comments || r.review_comments || '—')}</td>
                    <td style="white-space:nowrap;">
                        ${hasAttachment
                            ? `<button type="button" class="lr-btn lr-btn-ghost" style="padding:6px 8px;" onclick="LecturerReports.openSubmissionAttachment('${esc(r.id)}')" title="Open submitted file"><i class="fas fa-paperclip"></i> File</button>`
                            : ''}
                        ${r.status === 'returned'
                            ? `<button type="button" class="lr-btn lr-btn-light" style="padding:6px 8px;" onclick="LecturerReports.editReturnedReport('${esc(r.id)}')"><i class="fas fa-edit"></i> Correct</button>`
                            : ''}
                    </td>
                </tr>
            `;
        }).join('');
    }

    LecturerReports.openSubmissionAttachment = async function (submissionIdOrPath) {
        const supabase = db();
        if (!supabase || !submissionIdOrPath) return;
        let paths = [];

        if (String(submissionIdOrPath).includes('/')) {
            paths = [String(submissionIdOrPath)];
        } else {
            const row = (LecturerReports.submittedRows || []).find(item => String(item.id) === String(submissionIdOrPath));
            const lecturerUserId = String(row?.lecturer_user_id || '');
            if (!lecturerUserId) {
                showReportNotice('The submission owner could not be verified for this attachment.', 'error');
                return;
            }
            if (row?.attachment_path) {
                paths = [String(row.attachment_path)];
            } else {
                const years = [...new Set([
                    new Date(row?.created_at || row?.submitted_at || Date.now()).getFullYear(),
                    new Date().getFullYear()
                ])];
                for (const year of years) {
                    const prefix = `${lecturerUserId}/${year}/${submissionIdOrPath}`;
                    const { data: files, error } = await supabase.storage.from(REPORT_STORAGE_BUCKET)
                        .list(prefix, { limit: 100, sortBy: { column: 'name', order: 'desc' } });
                    if (!error && files?.length) paths.push(...files.filter(file => file.name).map(file => `${prefix}/${file.name}`));
                }
            }
        }

        if (!paths.length) {
            showReportNotice('No attachment was found for this report. The upload may not have finished or Storage access may be restricted.', 'warning');
            return;
        }

        const signed = await Promise.all(paths.map(async path => {
            const { data, error } = await supabase.storage.from(REPORT_STORAGE_BUCKET).createSignedUrl(path, 900);
            return error || !data?.signedUrl ? null : { path, url: data.signedUrl };
        }));
        const files = signed.filter(Boolean);
        if (!files.length) {
            showReportNotice('Could not create a secure preview link. Check the lecturer-reports Storage policies.', 'error');
            return;
        }

        let modal = document.getElementById('lecturerSubmittedDocumentPreview');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'lecturerSubmittedDocumentPreview';
            modal.style.cssText = 'display:none;position:fixed;inset:0;z-index:1000000;background:rgba(15,23,42,.78);padding:12px;align-items:center;justify-content:center;';
            modal.innerHTML = `<div style="width:min(1100px,98vw);height:min(92vh,950px);background:white;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px;background:#0A3D62;color:white;">
                    <strong id="lecturerSubmittedPreviewTitle">Document Preview</strong>
                    <div style="display:flex;gap:8px;align-items:center;"><a id="lecturerSubmittedPreviewOpen" href="#" target="_blank" rel="noopener noreferrer" style="background:white;color:#0A3D62;padding:8px 10px;border-radius:7px;text-decoration:none;font-size:14.5px;font-weight:700;">Open / Download</a><button type="button" id="lecturerSubmittedPreviewClose" style="border:0;border-radius:7px;background:rgba(255,255,255,.16);color:white;padding:7px 11px;font-size:18px;">×</button></div>
                </div><div id="lecturerSubmittedPreviewBody" style="flex:1;min-height:0;overflow:auto;display:flex;align-items:center;justify-content:center;background:#f1f5f9;"></div></div>`;
            document.body.appendChild(modal);
            modal.addEventListener('click', event => { if (event.target === modal || event.target.id === 'lecturerSubmittedPreviewClose') { modal.style.display='none'; document.getElementById('lecturerSubmittedPreviewBody').innerHTML=''; } });
        }
        const row = (LecturerReports.submittedRows || []).find(item => String(item.id) === String(submissionIdOrPath));
        const path = files[0].path;
        const url = files[0].url;
        const name = path.split('/').pop().replace(/^\d+_/, '');
        const ext = name.split('.').pop().toLowerCase();
        document.getElementById('lecturerSubmittedPreviewTitle').textContent = name || row?.title || 'Document Preview';
        document.getElementById('lecturerSubmittedPreviewOpen').href = url;
        const body = document.getElementById('lecturerSubmittedPreviewBody');
        if (ext === 'pdf') {
            body.innerHTML = `<iframe title="Submitted document preview" src="${esc(url)}#toolbar=1&navpanes=0" style="width:100%;height:100%;min-height:500px;border:0;background:white;"></iframe>`;
        } else if (['png','jpg','jpeg','gif','webp','bmp'].includes(ext)) {
            body.innerHTML = `<img alt="${esc(name)}" src="${esc(url)}" style="max-width:100%;max-height:100%;object-fit:contain;">`;
        } else {
            body.innerHTML = `<div style="padding:28px;text-align:center;color:#475569;"><i class="fas fa-file-alt" style="font-size:42px;color:#0A3D62;"></i><p>Inline preview is not supported for this file type.</p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open or download ${esc(name)}</a></div>`;
        }
        modal.style.display = 'flex';
    };

    LecturerReports.editReturnedReport = async function (id) {
        const supabase = db();
        if (!supabase || !id) return;

        try {
            const identity = await resolveLecturerIdentity();
            const institutionId = await currentInstitutionId();
            const { data, error } = await supabase
                .from(REPORT_SUBMISSION_TABLE)
                .select('*')
                .eq('id', id)
                .eq('institution_id', institutionId)
                .eq('lecturer_id', identity.staffId)
                .eq('lecturer_user_id', identity.authUuid)
                .single();

            if (error) throw error;
            if (!data) return;
            if (String(data.status || '').toLowerCase() !== 'returned') {
                showReportNotice('Only reports returned by the administrator can be reopened for correction.', 'warning');
                return;
            }

            const form = submissionEl('lecturerReportSubmissionForm');
            if (form) form.dataset.submissionId = data.id;

            const set = (id2, value) => {
                const el = submissionEl(id2);
                if (el) el.value = value ?? '';
            };

            const blockValue = data.block || data.class_block;
            const titleValue = data.title || data.document_title;

            set('submissionReportType', data.report_type);
            LecturerReports.handleSubmissionTypeChange(data.report_type);
            set('submissionDocumentType', data.document_type);
            set('submissionReportUnit', data.unit_name);
            set('submissionReportClass', blockValue === 'all' ? '' : blockValue);
            set('submissionAcademicYear', data.academic_year);
            set('submissionWeekNumber', data.week_number);
            set('submissionPeriodStart', data.period_start);
            set('submissionPeriodEnd', data.period_end);
            set('submissionRecipient', data.recipient_role);
            set('submissionTitle', titleValue);
            set('submissionSummary', data.summary);

            submissionEl('lecturerReportSubmissionSection')?.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });

            setSubmissionMessage(
                'Returned report loaded for correction. Save the correction, then submit it again.',
                'warning'
            );
        } catch (error) {
            showReportNotice(
                'Could not load returned report: ' + (error.message || error),
                'error'
            );
        }
    };

    /* ============================================================
       SCHEDULE
    ============================================================ */

    LecturerReports.scheduleReport = function () {
        if (typeof window.openReportScheduleModal === 'function') {
            window.openReportScheduleModal();
            return;
        }

        showReportNotice(
            'Report scheduling UI is not connected yet. The report itself is ready for scheduled generation.',
            'info'
        );
    };

    /* ============================================================
       INITIALIZATION
    ============================================================ */

    LecturerReports.init = async function () {
        if (LecturerReports._initialized) {
            _identityCache.resolved = false;
            _identityCache.promise = null;

            await populateReportSelectors().catch(error => console.warn('[Reports] retrying unit selectors on next open:', error));
            await populateSubmissionSelectors().catch(error => console.warn('[Reports] submission selectors unavailable:', error));
            await loadSavedReports().then(saved => {
                LecturerReports.reports = mergeReportHistory(saved, LecturerReports.reports);
                saveLocalReports();
            }).catch(error => console.warn('[Reports] shared report history unavailable:', error));
            renderReports(LecturerReports.reports);
            await LecturerReports.refreshSubmittedReports().catch(() => {});
            return;
        }

        LecturerReports._initialized = true;

        LecturerReports.reports = loadLocalReports();

        await populateReportSelectors().catch(error => console.warn('[Reports] initial unit selector load failed; user can retry:', error));
        await populateSubmissionSelectors().catch(error => console.warn('[Reports] initial submission selector load failed:', error));
        await loadSavedReports().then(saved => {
            LecturerReports.reports = mergeReportHistory(saved, LecturerReports.reports);
            saveLocalReports();
        }).catch(error => console.warn('[Reports] shared report history unavailable:', error));

        renderReports(LecturerReports.reports);
        updateAnalytics(LecturerReports.reports);

        if (submissionEl('submissionReportType')) {
            LecturerReports.handleSubmissionTypeChange(
                submissionEl('submissionReportType').value
            );
        }

        LecturerReports.refreshSubmittedReports().catch(error => {
            console.warn('LecturerReports: submitted reports load skipped:', error);
        });

        const period = document.getElementById('reportPeriod');
        if (period) {
            const syncPeriod = () => {
                const box = document.getElementById('reportCustomDateRange');
                if (box) box.style.display = period.value === 'custom' ? 'grid' : 'none';
            };
            period.addEventListener('change', syncPeriod);
            syncPeriod();
        }

        const scopeSelect = document.getElementById('reportScope');
        const unitSelect = document.getElementById('reportUnit');
        const blockSelect = document.getElementById('reportClass');
        const syncScope = () => {
            const scope = scopeSelect?.value || 'Unit';
            if (unitSelect) {
                unitSelect.required = scope === 'Unit';
                unitSelect.disabled = ['AllAssigned','Program'].includes(scope);
            }
            if (blockSelect) blockSelect.required = scope === 'Class';
        };
        scopeSelect?.addEventListener('change', syncScope);
        syncScope();

        document.getElementById('reportGenerationForm')?.addEventListener('reset', () => {
            setTimeout(() => {
                if (scopeSelect) scopeSelect.value = 'Unit';
                if (unitSelect) unitSelect.disabled = false;
                if (blockSelect) blockSelect.required = false;
                if (period) period.value = 'current';
                const rangeBox = document.getElementById('reportCustomDateRange');
                if (rangeBox) rangeBox.style.display = 'none';
                LecturerReports.currentReport = null;
            }, 0);
        });

        console.log('✅ LecturerReports initialized — institution-scoped and filters wired');
    };

    // The lecturer navigation router calls loadReports when the Reports tab opens.
    // Delegate it to init so revisiting the tab refreshes institution-scoped data.
    LecturerReports.loadReports = LecturerReports.init;

    /* ============================================================
       GLOBAL EXPOSURE
    ============================================================ */

    window.LecturerReports = LecturerReports;

    window.calculateLecturerReportTotal = calculateTotal;
    window.getLecturerReportGrade = grading;

    // Specific examination exports are deliberately separate from the consolidated
    // student_marks view. Only exams matching the lecturer's assigned units/programme
    // and released/published grades from the same institution can be exported.
    async function listLecturerExportableExams() {
        const supabase = db();
        if (!supabase) throw new Error('Lecturer database connection unavailable.');
        const assignments = await loadAssignedUnits();
        const institutionId = await currentInstitutionId();
        if (!assignments.length) return [];
        const { data, error } = await supabase
            .from('exams')
            .select('id, title, exam_name, course_name, course_code, target_program, block, block_term, exam_date, intake_year, exam_type, total_marks, is_published, approval_status, created_by, created_by_actor, institution_id')
            .eq('institution_id', institutionId)
            .order('exam_date', { ascending: false })
            .limit(500);
        if (error) throw error;
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        const authUserId = String(authData?.user?.id || '');
        const norm = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        return (data || []).filter(exam => {
            const courseValues = [exam.course_name, exam.exam_name, exam.title].map(norm).filter(value => value && !value.includes('selectcourse') && !value.includes('choosecourse'));
            const code = norm(exam.course_code);
            const programOK = programsMatch(exam.target_program, currentProgram());
            const owned = !!authUserId && [exam.created_by, exam.created_by_actor].some(value => String(value || '') === authUserId);
            const placeholderCourse = !norm(exam.course_name) || norm(exam.course_name).includes('selectcourse') || norm(exam.course_name).includes('choosecourse');
            const assignmentMatch = assignments.some(a => {
                const unit = norm(a.subject_name), unitCode = norm(a.subject_code);
                const unitOK = (unit && courseValues.some(course => unit === course || course.includes(unit) || unit.includes(course))) ||
                    (unitCode && code && unitCode === code);
                const assignedBlock = norm(a.block), examBlock = norm(exam.block || exam.block_term);
                return unitOK && (!assignedBlock || !examBlock || assignedBlock === examBlock);
            });
            return programOK && (assignmentMatch || (owned && placeholderCourse));
        });
    }

    async function loadLecturerSpecificExamResults(examId) {
        const supabase = db();
        if (!supabase) throw new Error('Lecturer database connection unavailable.');
        const id = Number(examId);
        if (!Number.isInteger(id) || id <= 0) throw new Error('Select a valid examination.');
        const institutionId = await currentInstitutionId();
        const assignments = await loadAssignedUnits();
        if (!assignments.length) throw new Error('No assigned units were found for this lecturer.');
        const { data: exam, error: examError } = await supabase
            .from('exams')
            .select('id, title, exam_name, course_name, course_code, target_program, block, block_term, exam_date, intake_year, exam_type, total_marks, created_by, created_by_actor, institution_id')
            .eq('id', id)
            .eq('institution_id', institutionId)
            .maybeSingle();
        if (examError) throw examError;
        if (!exam) throw new Error('This examination is not available in your institution.');
        const norm = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        const courseValues = [exam.course_name, exam.exam_name, exam.title].map(norm).filter(value => value && !value.includes('selectcourse') && !value.includes('choosecourse'));
        const course = courseValues[0] || '', code = norm(exam.course_code);
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        const authUserId = String(authData?.user?.id || '');
        const owned = !!authUserId && [exam.created_by, exam.created_by_actor].some(value => String(value || '') === authUserId);
        const placeholderCourse = !norm(exam.course_name) || norm(exam.course_name).includes('selectcourse') || norm(exam.course_name).includes('choosecourse');
        const assigned = assignments.some(a => {
            const unit = norm(a.subject_name), unitCode = norm(a.subject_code);
            const unitOK = (unit && courseValues.some(value => unit === value || value.includes(unit) || unit.includes(value))) ||
                (unitCode && code && unitCode === code);
            const assignedBlock = norm(a.block), examBlock = norm(exam.block || exam.block_term);
            return unitOK && programsMatch(exam.target_program, a.program || currentProgram()) &&
                (!assignedBlock || !examBlock || assignedBlock === examBlock);
        });
        if (!assigned && !(owned && placeholderCourse && programsMatch(exam.target_program, currentProgram()))) {
            throw new Error('You are not assigned to this examination. Export is restricted to your assigned units.');
        }
        const { data: grades, error: gradeError } = await supabase
            .from('exam_grades')
            .select('id, student_id, question_id, score, cat_score, exam_score, total_score, total_marks, marks, percentage, grade, result_status, published, released, completed, remarks, updated_at, graded_at')
            .eq('exam_id', id)
            .eq('institution_id', institutionId)
            .eq('question_id', '00000000-0000-0000-0000-000000000000')
            .order('updated_at', { ascending: false });
        if (gradeError) throw gradeError;
        // exam_grades stores one row per question plus a sentinel summary row.
        // Export only the per-student summary to avoid duplicate/question-level rows.
        // The lecturer may export completed work for an exam they created; other
        // assigned exams expose only results already released or published.
        const rows = (grades || []).filter(row =>
            row.completed === true || row.published === true || row.released === true ||
            ['COMPLETED','PUBLISHED','RELEASED'].includes(String(row.result_status || '').toUpperCase()));
        const studentIds = [...new Set(rows.map(row => row.student_id).filter(Boolean))];
        let profiles = [];
        if (studentIds.length) {
            const { data, error } = await supabase
                .from('consolidated_user_profiles_table')
                .select('user_id, student_id, full_name, program, block, intake_year, institution_id')
                .eq('institution_id', institutionId)
                .in('user_id', studentIds);
            if (error) throw error;
            profiles = data || [];
        }
        const byUser = new Map(profiles.map(profile => [String(profile.user_id), profile]));
        return {
            exam,
            rows: rows.map(row => {
                const student = byUser.get(String(row.student_id)) || {};
                return {
                    admission: student.student_id || '',
                    name: student.full_name || 'Student',
                    program: student.program || exam.target_program || '',
                    block: student.block || exam.block || exam.block_term || '',
                    intake: student.intake_year || exam.intake_year || '',
                    score: row.total_score ?? row.percentage ?? row.score ?? row.marks ?? '',
                    catScore: row.cat_score ?? '',
                    examScore: row.exam_score ?? '',
                    totalMarks: row.total_marks ?? exam.total_marks ?? '',
                    grade: row.grade || '',
                    status: row.result_status || (row.published ? 'Published' : 'Released'),
                    remarks: row.remarks || ''
                };
            })
        };
    }

    window.listLecturerExportableExams = listLecturerExportableExams;
    window.loadLecturerSpecificExamResults = loadLecturerSpecificExamResults;

    window.loadLecturerReportMarks = loadMarks;
    LecturerReports.renderReports = renderReports;
    window.buildLecturerReport = buildReport;
    window.initLecturerReports = LecturerReports.init;

    window.resolveLecturerIdentity = resolveLecturerIdentity;

    /* ============================================================
       BOOTSTRAP
    ============================================================ */

    function startReports() {
        LecturerReports._initialized = false;
        _identityCache.resolved = false;
        _identityCache.promise = null;
        LecturerReports._cache = {};

        LecturerReports.init().catch(error => {
            console.error('LecturerReports initialization failed:', error);
        });
    }

    let _booted = false;

    function bootReports() {
        if (_booted) return;
        _booted = true;
        setTimeout(startReports, 200);
    }

    document.addEventListener('lecturerMainReady', () => {
        window.lecturerMainReady_fired = true;
        bootReports();
    }, { once: true });

    if (window.__LECTURER_MAIN_READY) {
        window.lecturerMainReady_fired = true;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootReports, { once: true });
        } else {
            bootReports();
        }
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(() => {
                if (!_booted) bootReports();
            }, 2500);
        }, { once: true });
    }

})();
