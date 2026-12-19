// js/lecturer-exams.js
// NCHSM Lecturer Exams / CATs
// Super Admin-aligned fields + Lecturer scope/permissions

(function () {
    'use strict';

    const EDGE_FUNCTION_URL =
        'https://lwhtjozfsmbyihenfunw.supabase.co/functions/v1/send-email';

const FROM_ADDRESS =
        'Campus Nexus <info@campusnexus.co.ke>';

    const STATIC_BLOCKS = [
        'Introductory',
        'Block 1', 'Block 2', 'Block 3',
        'Block 4', 'Block 5', 'Block 6',
        'Term 1', 'Term 2', 'Term 3',
        'Term 4', 'Term 5', 'Term 6',
        'Final'
    ];

    const STATIC_PROGRAMS = [
        { value: 'KRCHN', label: 'KRCHN - Nursing' },
        { value: 'DPOTT', label: 'DPOTT - Perioperative Theatre' },
        { value: 'DCH', label: 'DCH - Community Health' },
        { value: 'DHRIT', label: 'DHRIT - Health Records & IT' },
        { value: 'DSL', label: 'DSL - Science Lab' },
        { value: 'DSW', label: 'DSW - Social Work' },
        { value: 'DCJS', label: 'DCJS - Criminal Justice' },
        { value: 'DICT', label: 'DICT - ICT' },
        { value: 'DME', label: 'DME - Medical Engineering' },
        { value: 'CPOTT', label: 'CPOTT - Certificate Perioperative Theatre' },
        { value: 'CCH', label: 'CCH - Certificate Community Health' },
        { value: 'CHRIT', label: 'CHRIT - Certificate Health Records & IT' },
        { value: 'CPC', label: 'CPC - Certificate Patient Care' },
        { value: 'CSL', label: 'CSL - Certificate Science Lab' },
        { value: 'CSW', label: 'CSW - Certificate Social Work' },
        { value: 'CCJS', label: 'CCJS - Certificate Criminal Justice' },
        { value: 'CAG', label: 'CAG - Certificate Agriculture' },
        { value: 'CHSS', label: 'CHSS - Certificate Health Support Services' },
        { value: 'CICT', label: 'CICT - Certificate ICT' },
        { value: 'CCG', label: 'CCG - Certificate Caregiver' },
        { value: 'COMT', label: 'COMT - Certificate Orthopedic Trauma Medicine' },
        { value: 'ACH', label: 'ACH - Artisan Community Health' },
        { value: 'AAG', label: 'AAG - Artisan Agriculture' },
        { value: 'ASW', label: 'ASW - Artisan Social Work' },
        { value: 'CCA', label: 'CCA - Certificate Computer Applications' },
        { value: 'PTE', label: 'PTE - TVET/CDACC' }
    ];

    if (typeof window.showNotification !== 'function') {
        window.showNotification = function (msg, type) {
            const colors = {
                success: '#059669',
                error: '#dc2626',
                warning: '#d97706',
                info: '#2563eb'
            };

            const el = document.createElement('div');
            el.style.cssText =
                'position:fixed;bottom:24px;right:24px;z-index:99999;' +
                'background:' + (colors[type] || '#334155') + ';color:#fff;' +
                'padding:14px 20px;border-radius:10px;' +
                'font:600 14px Inter,system-ui,sans-serif;' +
                'box-shadow:0 10px 30px rgba(0,0,0,.25);max-width:360px;';

            el.textContent = msg;
            document.body.appendChild(el);

            setTimeout(() => el.remove(), 4200);
        };
    }

    const LecturerExams = {

        exams: [],
        filteredExams: [],
        lecturerUuid: null,
        institutionId: null,
        lecturerProfile: {},
        courses: [],
        classes: [],
        selectedStudents: [],
        selectedCourse: null,
        isProcessing: false,
        editingExamId: null,
        _bound: false,

        $(id) {
            return document.getElementById(id);
        },

        firstEl(ids) {
            for (const id of ids) {
                const el = this.$(id);
                if (el) return el;
            }
            return null;
        },

        val(id) {
            const el = this.$(id);
            return el ? (el.value ?? '') : '';
        },

        value(ids) {
            const el = this.firstEl(ids);
            return el ? (el.value ?? '') : '';
        },

        checked(id) {
            const el = this.$(id);
            return !!el?.checked;
        },

        notify(msg, type) {
            const kind = ['success', 'error', 'warning', 'info'].includes(type)
                ? type
                : 'info';

            let host = document.getElementById('lecturer-exam-toast-host');
            if (!host) {
                host = document.createElement('div');
                host.id = 'lecturer-exam-toast-host';
                host.setAttribute('aria-live', 'polite');
                host.setAttribute('aria-atomic', 'false');
                host.style.cssText =
                    'position:fixed;top:18px;right:18px;z-index:100500;' +
                    'display:flex;flex-direction:column;gap:8px;' +
                    'width:min(320px,calc(100vw - 36px));pointer-events:none;';
                document.body.appendChild(host);
            }

            const palette = {
                success: { bg: '#ecfdf5', border: '#86efac', color: '#166534', icon: '✓' },
                error:   { bg: '#fef2f2', border: '#fca5a5', color: '#b91c1c', icon: '!' },
                warning: { bg: '#fffbeb', border: '#fcd34d', color: '#92400e', icon: '!' },
                info:    { bg: '#eff6ff', border: '#93c5fd', color: '#1d4ed8', icon: 'i' }
            };
            const p = palette[kind];
            const toast = document.createElement('div');
            toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');
            toast.style.cssText =
                'display:flex;align-items:flex-start;gap:9px;padding:10px 12px;' +
                'background:' + p.bg + ';border:1px solid ' + p.border + ';' +
                'border-left:3px solid ' + p.color + ';border-radius:9px;' +
                'box-shadow:0 5px 18px rgba(15,23,42,.12);color:' + p.color + ';' +
                'font:500 12px/1.45 Inter,system-ui,sans-serif;' +
                'pointer-events:auto;opacity:0;transform:translateY(-6px);' +
                'transition:opacity .18s ease,transform .18s ease;';
            const icon = document.createElement('span');
            icon.textContent = p.icon;
            icon.style.cssText =
                'flex:0 0 17px;width:17px;height:17px;border-radius:50%;' +
                'display:inline-flex;align-items:center;justify-content:center;' +
                'font-weight:800;font-size:11px;background:' + p.color + ';color:#fff;margin-top:1px;';
            const message = document.createElement('span');
            message.textContent = String(msg || 'Operation completed.');
            message.style.cssText = 'flex:1;overflow-wrap:anywhere;';
            const close = document.createElement('button');
            close.type = 'button';
            close.textContent = '×';
            close.setAttribute('aria-label', 'Dismiss notification');
            close.style.cssText =
                'border:0;background:transparent;color:' + p.color + ';' +
                'font-size:17px;line-height:14px;padding:0 0 0 4px;cursor:pointer;';
            const dismiss = () => {
                toast.style.opacity = '0';
                toast.style.transform = 'translateY(-6px)';
                setTimeout(() => toast.remove(), 200);
            };
            close.addEventListener('click', dismiss);
            toast.append(icon, message, close);
            host.appendChild(toast);
            requestAnimationFrame(() => {
                toast.style.opacity = '1';
                toast.style.transform = 'translateY(0)';
            });
            const timeout = kind === 'error' ? 6500 : 3800;
            const timer = setTimeout(dismiss, timeout);
            close.addEventListener('click', () => clearTimeout(timer), { once: true });
        },

        esc(value) {
            if (value == null) return '';
            const d = document.createElement('div');
            d.textContent = String(value);
            return d.innerHTML;
        },

        // ✅ NEW: UUID guard
        isUuid(v) {
            return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
                .test(String(v || '').trim());
        },

        // All examination dates and times are interpreted in Kenya (Africa/Nairobi, UTC+3).
        kenyaDateInput(days = 0) {
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit'
            }).formatToParts(new Date()).reduce((out, part) => {
                if (part.type !== 'literal') out[part.type] = part.value;
                return out;
            }, {});
            const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + days, 12));
            return date.getUTCFullYear() + '-' + String(date.getUTCMonth() + 1).padStart(2, '0') + '-' + String(date.getUTCDate()).padStart(2, '0');
        },

        kenyaSchedule(date, time, duration) {
            if (!date || !time) return { start: null, end: null };
            const localStart = new Date(String(date).slice(0, 10) + 'T' + String(time).slice(0, 5) + ':00+03:00');
            if (Number.isNaN(localStart.getTime())) throw new Error('Enter a valid examination date and Kenya start time.');
            const localEnd = new Date(localStart.getTime() + Number(duration || 0) * 60000);
            return { start: localStart.toISOString(), end: localEnd.toISOString() };
        },

        normalizeExamLink(value) {
            const raw = String(value || '').trim();
            if (!raw) return null;
            let parsed;
            try { parsed = new URL(raw); } catch (_) {
                throw new Error('Enter a valid online examination project URL beginning with https:// or http://.');
            }
            if (!['https:', 'http:'].includes(parsed.protocol)) {
                throw new Error('Online examination links must use https:// or http://.');
            }
            return parsed.href;
        },

        fmtDate(value) {
            if (!value) return 'N/A';
            try {
                const raw = String(value).slice(0, 10);
                const date = new Date(raw + 'T12:00:00+03:00');
                return new Intl.DateTimeFormat('en-KE', {
                    timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric'
                }).format(date);
            } catch (_) {
                return value;
            }
        },

        sb() {
            return window.lecturerDB?.supabase ||
                   window.sb ||
                   window.supabase ||
                   window.supabaseClient ||
                   null;
        },

        profile() {
            return window.lecturerDB?.getCurrentUserProfile?.() ||
                   window.currentUserProfile ||
                   this.lecturerProfile ||
                   {};
        },

        async resolveInstitutionId() {
            const profile = this.profile() || {};
            let institutionId = profile.institution_id || profile.institutionId ||
                window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || null;

            if (!institutionId && this.lecturerUuid) {
                const client = this.sb();
                if (!client) throw new Error('Database connection unavailable.');
                const { data, error } = await client
                    .from('consolidated_user_profiles_table')
                    .select('institution_id,program,department')
                    .eq('user_id', this.lecturerUuid)
                    .maybeSingle();
                if (error) throw error;
                if (data) {
                    this.lecturerProfile = { ...this.lecturerProfile, ...data };
                    institutionId = data.institution_id || null;
                }
            }

            this.institutionId = institutionId;
            if (!institutionId) {
                this.notify('Your lecturer account is not linked to an institution. Contact the institution administrator.', 'error');
                return null;
            }
            return institutionId;
        },

        normalizeIntakeYear(value) {
            const raw = String(value || '').trim();
            const fullYear = raw.match(/20\\d{2}/);
            if (fullYear) return fullYear[0];
            const shortYear = raw.match(/\\b(\\d{2})\\b/);
            if (shortYear) return '20' + shortYear[1];
            return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
        },

        normalizeIntakeMonth(value) {
            const raw = String(value || '').trim().toLowerCase();
            if (!raw) return '';
            const months = {
                '1':'january','01':'january','jan':'january','january':'january',
                '2':'february','02':'february','feb':'february','february':'february',
                '3':'march','03':'march','mar':'march','march':'march',
                '4':'april','04':'april','apr':'april','april':'april',
                '5':'may','05':'may','may':'may',
                '6':'june','06':'june','jun':'june','june':'june',
                '7':'july','07':'july','jul':'july','july':'july',
                '8':'august','08':'august','aug':'august','august':'august',
                '9':'september','09':'september','sep':'september','sept':'september','september':'september',
                '10':'october','oct':'october','october':'october',
                '11':'november','nov':'november','november':'november',
                '12':'december','dec':'december','december':'december'
            };
            return months[raw] || raw;
        },

        normalizeStudentBlock(value) {
            const raw = String(value || '').trim().toLowerCase();
            if (!raw) return '';
            const yearTerm = raw.match(/(?:y|year)\\s*0*(\\d+)\\D+(?:t|term)\\s*0*(\\d+)/);
            if (yearTerm) return 'term ' + Number(yearTerm[2]);
            const term = raw.match(/\\bterm\\s*0*(\\d+)/) || raw.match(/^t(?:erm)?0*(\\d+)$/);
            if (term) return 'term ' + Number(term[1]);
            const block = raw.match(/\\bblock\\s*0*(\\d+)/) || raw.match(/^b(?:lock)?0*(\\d+)$/);
            if (block) return 'block ' + Number(block[1]);
            return raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        },

        async getNotificationStudents(target, exam = null) {
            const client = this.sb();
            const institutionId = this.institutionId || this.profile()?.institution_id;
            if (!client) throw new Error('Database connection unavailable.');
            if (!institutionId) throw new Error('Your lecturer account has no institution assignment.');

            const program = exam?.target_program || this.value(['exam_program', 'examProgram']);
            const intake = exam?.intake_year ?? this.value(['exam_intake', 'examIntake']);
            const month = exam?.intake_month || this.value(['exam_intake_month']) || '';
            const block = exam?.block_term || exam?.block || this.value(['exam_block_term', 'examBlockTerm']);
            if (!program) throw new Error('Select a programme before choosing a student group.');

            const ids = target === 'specific'
                ? this.selectedStudents.map(student => student.user_id).filter(Boolean)
                : [];
            if (target === 'specific' && !ids.length) return [];
            if ((target === 'all' || target === 'intake') && !intake) {
                throw new Error('Select an intake year before choosing this student group.');
            }
            if ((target === 'all' || target === 'block') && !block) {
                throw new Error('Select a block/term before choosing this student group.');
            }

            const buildQuery = () => {
                let query = client.from('consolidated_user_profiles_table')
                    .select('user_id,full_name,email,admission_number,student_id,program,block,current_block,intake_year,intake_month,institution_id')
                    .eq('institution_id', institutionId)
                    .eq('role', 'student')
                    .eq('status', 'approved')
                    .eq('program', program);
                if (ids.length) query = query.in('user_id', ids);
                return query;
            };

            let students = [];
            for (let offset = 0; offset < 10000; offset += 1000) {
                const { data, error } = await buildQuery()
                    .order('full_name', { ascending: true })
                    .range(offset, offset + 999);
                if (error) throw error;
                const page = data || [];
                students = students.concat(page);
                if (page.length < 1000) break;
            }

            if (target !== 'program' && intake) {
                const wantedYear = this.normalizeIntakeYear(intake);
                students = students.filter(student =>
                    this.normalizeIntakeYear(student.intake_year) === wantedYear
                );
            }
            if (target !== 'program' && month) {
                const wantedMonth = this.normalizeIntakeMonth(month);
                students = students.filter(student =>
                    this.normalizeIntakeMonth(student.intake_month) === wantedMonth
                );
            }
            if (target === 'all' || target === 'block' || (target === 'specific' && block)) {
                const wantedBlock = this.normalizeStudentBlock(block);
                students = students.filter(student =>
                    this.normalizeStudentBlock(student.current_block || student.block) === wantedBlock
                );
            }
            return students;
        },

        tbody() {
            return this.firstEl([
                'examsTableBody',
                'exams-table-body',
                'examsTable'
            ]);
        },

        async init() {
            console.log('📝 LecturerExams init');

            await this.resolveId();
            try { await this.resolveInstitutionId(); }
            catch (institutionError) { console.error('Lecturer institution resolution failed:', institutionError); this.notify('Could not verify your institution. Student and exam data will remain unavailable until your account is linked.', 'error'); }
            await this.populateForm();
            this.bind();

            await Promise.allSettled([
                this.loadCourses(),
                this.loadClasses()
            ]);

            await this.updateStudentCount();
            await this.loadExams();

            console.log('✅ LecturerExams ready');
        },

        async resolveId() {
            const p = this.profile();

            this.lecturerProfile = p || {};

            this.lecturerUuid =
                p.user_id ||
                p.id ||
                p.auth_user_id ||
                null;

            if (!this.lecturerUuid) {
                try {
                    const s =
                        localStorage.getItem('staffSession') ||
                        sessionStorage.getItem('staffSession');

                    if (s) {
                        const d = JSON.parse(s);

                        this.lecturerUuid =
                            d.user_id ||
                            d.id ||
                            d.auth_user_id ||
                            null;
                    }
                } catch (_) {}
            }

            console.log('👤 Lecturer UUID:', this.lecturerUuid);
        },

        // --------------------------------------------------------
        // FORM POPULATION
        // --------------------------------------------------------

        ensureSelectField(ids, placeholder) {
            let el = this.firstEl(ids);
            if (!el) return null;
            if (el.tagName === 'SELECT') return el;
            const select = document.createElement('select');
            select.id = el.id;
            select.name = el.name || el.id;
            select.className = el.className || '';
            select.required = el.required;
            select.disabled = el.disabled;
            select.style.cssText = el.style.cssText;
            select.dataset.examDynamicSelect = '1';
            select.setAttribute('aria-label', el.getAttribute('aria-label') || placeholder || el.id);
            select.innerHTML = '<option value="">' + this.esc(placeholder || 'Select') + '</option>';
            el.replaceWith(select);
            return select;
        },

        async populateForm() {
            const p = this.profile();
            const assignedProgram = p.program || p.department || '';
            const programEl = this.ensureSelectField(['exam_program', 'examProgram'], 'Select programme');
            this.ensureSelectField(['exam_intake', 'examIntake'], 'Select intake year');
            this.ensureSelectField(['exam_intake_month'], 'All months / not specified');
            this.ensureSelectField(['exam_block_term', 'examBlockTerm'], 'Select semester / block');
            const sb = this.sb();
            const institutionId = this.institutionId || p.institution_id;

            // Load programme options from this institution's live catalogue.
            if (programEl && sb && institutionId) {
                try {
                    const { data, error } = await sb.from('programs')
                        .select('program_code,program_name,status')
                        .eq('institution_id', institutionId)
                        .eq('status', 'active')
                        .order('program_code');
                    if (error) throw error;
                    const rows = data || [];
                    const current = programEl.value || assignedProgram;
                    const unique = new Map();
                    rows.forEach(row => {
                        const code = String(row.program_code || '').trim();
                        if (code && !unique.has(code)) unique.set(code, row.program_name || code);
                    });
                    if (assignedProgram && !unique.has(assignedProgram)) unique.set(assignedProgram, assignedProgram);
                    programEl.innerHTML = '<option value="">-- Select Programme --</option>' +
                        [...unique.entries()].map(([code, name]) =>
                            '<option value="' + this.esc(code) + '">' + this.esc(code + (name && name !== code ? ' — ' + name : '')) + '</option>'
                        ).join('');
                    if (current && unique.has(current)) programEl.value = current;
                    programEl.disabled = false;
                } catch (error) {
                    console.warn('[Lecturer exams] Programme catalogue lookup failed:', error.message);
                    // Keep existing configured options; do not invent programmes.
                    if (assignedProgram && !Array.from(programEl.options || []).some(o => o.value === assignedProgram)) {
                        programEl.add(new Option(assignedProgram, assignedProgram));
                    }
                }
            } else if (programEl && assignedProgram) {
                programEl.value = assignedProgram;
            }

            await this.populateIntakeYears();
            await this.populateIntakeMonths();
            await this.populateBlocks();
            this.bindDynamicProgramEvents();
            this.updateNotificationTargetVisibility();

            const dateEl = this.firstEl(['exam_date', 'examDate']);
            if (dateEl && !dateEl.value) dateEl.value = this.kenyaDateInput(7);
            const duration = this.firstEl(['exam_duration_minutes', 'examDurationMinutes']);
            if (duration && !duration.value) duration.value = '120';
            const outOf = this.$('exam_out_of');
            if (outOf && !outOf.value) outOf.value = '100';
            const pass = this.$('exam_pass_mark');
            if (pass && !pass.value) pass.value = '50';
            const fee = this.$('exam_min_fee');
            if (fee && !fee.value) fee.value = '0';
        },

        async populateIntakeYears(selectedValue = '') {
            const el = this.firstEl(['exam_intake', 'examIntake']);
            if (!el) return;
            const sb = this.sb(), institutionId = this.institutionId || this.profile()?.institution_id;
            const program = this.value(['exam_program', 'examProgram']) || this.profile()?.program || this.profile()?.department || '';
            const previous = selectedValue || el.value;
            const years = new Set();
            try {
                if (!sb || !institutionId) throw new Error('Institution database context unavailable');
                let intakeQuery = sb.from('programs').select('id,program_code')
                    .eq('institution_id', institutionId);
                if (program) intakeQuery = intakeQuery.eq('program_code', program);
                const { data: programs, error: programError } = await intakeQuery;
                if (programError) throw programError;
                const ids = (programs || []).map(row => row.id).filter(Boolean);
                if (ids.length) {
                    const { data, error } = await sb.from('program_intakes')
                        .select('intake_year').eq('institution_id', institutionId).in('program_id', ids);
                    if (error) throw error;
                    (data || []).forEach(row => { const value = String(row.intake_year || '').trim(); if (/^\d{4}$/.test(value)) years.add(value); });
                }
                let studentsQuery = sb.from('consolidated_user_profiles_table')
                    .select('intake_year').eq('institution_id', institutionId).eq('role', 'student')
                    .not('intake_year', 'is', null).limit(10000);
                if (program) studentsQuery = studentsQuery.eq('program', program);
                const { data: students, error: studentError } = await studentsQuery;
                if (studentError) throw studentError;
                (students || []).forEach(row => { const value = String(row.intake_year || '').trim(); if (/^\d{4}$/.test(value)) years.add(value); });
            } catch (error) {
                console.warn('[Lecturer exams] Intake year catalogue lookup failed:', error.message);
            }
            if (previous && /^\d{4}$/.test(String(previous))) years.add(String(previous));
            const sorted = [...years].sort((a,b) => Number(b) - Number(a));
            el.innerHTML = '<option value="">-- Select Intake Year --</option>' +
                sorted.map(year => '<option value="' + this.esc(year) + '">' + this.esc(year) + '</option>').join('');
            if (previous && years.has(String(previous))) el.value = String(previous);
        },

        async populateBlocks(selectedValue = '') {
            const el = this.firstEl(['exam_block_term', 'examBlockTerm']);
            if (!el) return;
            const sb = this.sb();
            const institutionId = this.institutionId || this.profile()?.institution_id;
            const program = this.value(['exam_program', 'examProgram']) || this.profile()?.program || this.profile()?.department || '';
            const previous = selectedValue || el.value;
            const periods = new Map();
            const add = (value, sequence = 9999) => {
                const raw = String(value || '').trim();
                if (!raw) return;
                const key = raw.toLowerCase().replace(/[_-]+/g, ' ').replace(/\\s+/g, ' ').trim();
                if (!periods.has(key)) periods.set(key, { label: raw, sequence });
            };
            try {
                if (!sb || !institutionId) throw new Error('Institution database context unavailable');
                let programQuery = sb.from('programs')
                    .select('id,program_code,program_type,structure_type')
                    .eq('institution_id', institutionId);
                if (program) programQuery = programQuery.eq('program_code', program);
                const { data: programs, error: programError } = await programQuery;
                if (programError) throw programError;
                const programRows = programs || [];
                const programIds = programRows.map(row => row.id).filter(Boolean);
                for (const row of programRows) {
                    const structure = String(row.structure_type || '').trim();
                    let configQuery = sb.from('program_config')
                        .select('period_label,total_periods,is_active')
                        .eq('institution_id', institutionId)
                        .eq('is_active', true);
                    if (row.program_type) configQuery = configQuery.eq('program_type', row.program_type);
                    const { data: configs, error: configError } = await configQuery.limit(10);
                    if (configError) console.warn('[Lecturer exams] Academic period configuration lookup:', configError.message);
                    const config = (configs || [])[0];
                    const label = String(config?.period_label || structure || 'Block').trim();
                    const count = Number(config?.total_periods || 0);
                    if (count > 0 && count <= 30) {
                        for (let n = 1; n <= count; n++) add(label + ' ' + n, n);
                    }
                    if (programIds.length) {
                        const { data: blocks, error: blockError } = await sb.from('program_blocks')
                            .select('block_name,block_sequence,status')
                            .eq('institution_id', institutionId)
                            .eq('program_id', row.id)
                            .order('block_sequence', { ascending: true });
                        if (blockError) console.warn('[Lecturer exams] Program block lookup:', blockError.message);
                        (blocks || []).filter(block => !block.status || String(block.status).toLowerCase() === 'active')
                            .forEach(block => add(block.block_name, Number(block.block_sequence || 9999)));
                    }
                }
                let studentsQuery = sb.from('consolidated_user_profiles_table')
                    .select('current_block,current_semester,current_term,block,semester,term')
                    .eq('institution_id', institutionId)
                    .eq('role', 'student');
                if (program) studentsQuery = studentsQuery.eq('program', program);
                const { data: students, error: studentError } = await studentsQuery.limit(10000);
                if (studentError) throw studentError;
                (students || []).forEach(student => {
                    const raw = student.current_semester || student.current_term || student.current_block ||
                        student.semester || student.term || student.block;
                    if (!raw) return;
                    const value = String(raw).trim();
                    const numeric = value.match(/^\\d+$/);
                    if (numeric) {
                        const row = programRows[0] || {};
                        const configQueryLabel = String(row.structure_type || 'Block').trim();
                        add(configQueryLabel + ' ' + Number(value), Number(value));
                    } else {
                        add(value);
                    }
                });
            } catch (error) {
                console.warn('[Lecturer exams] Academic period dropdown lookup failed:', error.message);
            }
            if (previous) add(previous);
            const options = [...periods.values()].sort((a, b) =>
                a.sequence - b.sequence || a.label.localeCompare(b.label, undefined, { numeric: true })
            );
            el.innerHTML = '<option value="">-- Select Block / Semester --</option>' +
                options.map(item => '<option value="' + this.esc(item.label) + '">' + this.esc(item.label) + '</option>').join('');
            if (previous) {
                const match = options.find(item => item.label.toLowerCase() === String(previous).toLowerCase());
                if (match) el.value = match.label;
            }
        },

        async populateIntakeMonths(selectedValue = '') {
            const el = this.$('exam_intake_month');
            if (!el) return;
            const sb = this.sb(), institutionId = this.institutionId || this.profile()?.institution_id;
            const program = this.value(['exam_program', 'examProgram']) || this.profile()?.program || this.profile()?.department || '';
            const previous = selectedValue || el.value;
            const months = new Map();
            const addMonth = value => {
                const raw = String(value || '').trim();
                if (!raw) return;
                const key = raw.toLowerCase();
                if (!months.has(key)) months.set(key, raw);
            };
            try {
                if (!sb || !institutionId) throw new Error('Institution database context unavailable');
                let q = sb.from('programs').select('id,program_code').eq('institution_id', institutionId);
                if (program) q = q.eq('program_code', program);
                const { data: programs, error: pError } = await q;
                if (pError) throw pError;
                const ids = (programs || []).map(row => row.id).filter(Boolean);
                if (ids.length) {
                    const { data, error } = await sb.from('program_intakes')
                        .select('intake_month').eq('institution_id', institutionId).in('program_id', ids);
                    if (error) throw error;
                    (data || []).forEach(row => addMonth(row.intake_month));
                }
                let sq = sb.from('consolidated_user_profiles_table')
                    .select('intake_month').eq('institution_id', institutionId).eq('role', 'student').limit(10000);
                if (program) sq = sq.eq('program', program);
                const { data: students, error: sError } = await sq;
                if (sError) throw sError;
                (students || []).forEach(row => addMonth(row.intake_month));
            } catch (error) {
                console.warn('[Lecturer exams] Intake month catalogue lookup failed:', error.message);
            }
            addMonth(previous);
            const ordered = [...months.values()].sort((a,b) => a.localeCompare(b, undefined, {numeric:true}));
            el.innerHTML = '<option value="">All months / not specified</option>' +
                ordered.map(month => '<option value="' + this.esc(month) + '">' + this.esc(month) + '</option>').join('');
            if (previous) el.value = previous;
        },

        bindDynamicProgramEvents() {
            const program = this.firstEl(['exam_program', 'examProgram']);
            const block = this.firstEl(['exam_block_term', 'examBlockTerm']);
            const intake = this.firstEl(['exam_intake', 'examIntake']);
            const intakeMonth = this.$('exam_intake_month');

            const onFilterChange = async () => {
                if (program && program === document.activeElement) {
                    if (intake) intake.value = '';
                    if (intakeMonth) intakeMonth.value = '';
                    await this.populateIntakeYears();
                    await this.populateIntakeMonths();
                    await this.populateBlocks();
                }
                await this.loadClasses();
                const input = this.$('createCourseSearchInput');
                this.searchCourses(input ? input.value : '');
                await this.updateStudentCount();
            };

            [program, block, intake, intakeMonth].filter(Boolean).forEach(el => {
                if (el.dataset.examBound !== '1') {
                    el.dataset.examBound = '1';
                    el.addEventListener('change', onFilterChange);
                }
            });
        },

        // --------------------------------------------------------
        // COURSE / UNIT SEARCH
        // Source: units_catalog (primary) → courses (fallback)
        // --------------------------------------------------------

        async loadCourses() {
            const sb = this.sb();
            if (!sb) return;

            try {
                // ✅ Primary source: units_catalog
                // The unit catalogue is institution-owned and carries its own
                // programme/block fields. Do not intersect it with program_courses:
                // that legacy mapping may contain UUIDs or stale IDs and can empty
                // the lecturer's dropdown even when active units exist.
                const { data, error } = await sb
                    .from('units_catalog')
                    .select('*')
                    .eq('institution_id', this.institutionId)
                    .eq('status', 'active')
                    .order('unit_name', { ascending: true });

                if (error) throw error;

                this.courses = (data || []).filter(unit =>
                    String(unit.institution_id || '') === String(this.institutionId)
                );
                const selectedProgram = this.value(['exam_program', 'examProgram']) ||
                    this.profile()?.program || this.profile()?.department || '';
                if (selectedProgram) {
                    const normalizedProgram = String(selectedProgram).trim().toUpperCase();
                    const programUnits = this.courses.filter(unit => {
                        const unitProgram = String(
                            unit.program || unit.program_code || unit.target_program || ''
                        ).trim().toUpperCase();
                        return !unitProgram || unitProgram === normalizedProgram;
                    });
                    if (programUnits.length) this.courses = programUnits;
                }

                const byProgram = {};
                this.courses.forEach(c => {
                    const key = c.program || '(none)';
                    byProgram[key] = (byProgram[key] || 0) + 1;
                });

                console.log(
                    `📚 Loaded ${this.courses.length} units from units_catalog`
                );
                console.log('📊 Units per program:', byProgram);

                this.bindCourseSearch();

            } catch (err) {
                console.warn(
                    '⚠️ units_catalog load failed, falling back to courses table:',
                    err.message
                );

                try {
                    const { data } = await sb
                        .from('courses')
                        .select('*')
                        .eq('institution_id', this.institutionId)
                        .limit(2000);

                    this.courses = data || [];
                    console.log(
                        `📚 Loaded ${this.courses.length} rows from legacy courses table`
                    );
                    this.bindCourseSearch();
                } catch (fallbackErr) {
                    console.error('❌ Both sources failed:', fallbackErr);
                    this.courses = [];
                    this.bindCourseSearch();
                }
            }
        },

        normalizeCourse(row) {
            return {
                id:      row.id,
                code:    row.unit_code     || row.course_code || row.code || row.courseCode || '',
                name:    row.unit_name     || row.course_name || row.name || row.title || row.course || '',
                program: row.program       || row.program_code || row.target_program || '',
                block:   row.block         || '',
                assessment_type: row.assessment_type || 'full'
            };
        },

        bindCourseSearch() {
            const input = this.$('createCourseSearchInput');
            if (!input || input.dataset.bound === '1') return;

            input.dataset.bound = '1';

            input.addEventListener('input', () => {
                this.searchCourses(input.value);
            });

            input.addEventListener('focus', () => {
                if (!input.value.trim()) {
                    this.searchCourses('');
                }
            });

            document.addEventListener('click', e => {
                const container = this.$('createCourseSearchContainer');

                if (container && !container.contains(e.target)) {
                    const list = this.$('createCourseDropdownList');
                    if (list) list.style.display = 'none';
                }
            });
        },

        searchCourses(term) {
            const list = this.$('createCourseDropdownList');
            if (!list) return;

            const query = String(term || '').trim().toLowerCase();

            let courses = this.courses.map(c => this.normalizeCourse(c));

            const norm = s => String(s || '').trim().toUpperCase();

            // ── Program filter ────────────────────────────────────
            const program = this.value(['exam_program', 'examProgram']);
            if (program) {
                const matching = courses.filter(c =>
                    !c.program || norm(c.program) === norm(program)
                );

                if (matching.length > 0) {
                    courses = matching;
                } else {
                    console.warn(
                        `⚠️ No units matched program "${program}" — showing all programs instead`
                    );
                }
            }

            // ── Block filter (only when a block is picked) ────────
            const block = this.value(['exam_block_term', 'examBlockTerm']);
            if (block) {
                const blockMatching = courses.filter(c =>
                    !c.block || norm(c.block) === norm(block)
                );

                if (blockMatching.length > 0) {
                    courses = blockMatching;
                }
            }

            // ── Text search ───────────────────────────────────────
            if (query) {
                courses = courses.filter(c =>
                    String(c.code).toLowerCase().includes(query) ||
                    String(c.name).toLowerCase().includes(query) ||
                    String(c.program).toLowerCase().includes(query) ||
                    String(c.block).toLowerCase().includes(query)
                );
            }

            courses = courses.slice(0, query ? 100 : 300);

            if (!courses.length) {
                list.innerHTML =
                    '<div style="padding:12px;text-align:center;color:#94a3b8;font-size:13px;">' +
                    '<i class="fas fa-search"></i> No matching units found' +
                    '</div>';

                list.style.display = 'block';
                return;
            }

            list.innerHTML = courses.map(c => {
                const title = c.name || c.code || 'Unnamed Unit';
                const code  = c.code || '';
                const blk   = c.block ? String(c.block).replace(/_/g, ' ') : '';

                return (
                    '<div class="dropdown-item" ' +
                    'data-course-id="' + this.esc(c.id) + '" ' +
                    'style="padding:9px 14px;cursor:pointer;border-bottom:1px solid #f1f5f9;font-size:13px;">' +

                    '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                    '<strong style="color:#334155;">' +
                    this.esc(title) +
                    '</strong>' +

                    (code
                        ? '<span style="font-size:11px;color:#94a3b8;">' +
                          this.esc(code) +
                          '</span>'
                        : '') +
                    '</div>' +

                    '<div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap;">' +

                    (c.program
                        ? '<span style="font-size:10px;background:#ede9fe;color:#5b21b6;padding:2px 7px;border-radius:10px;">' +
                          this.esc(c.program) +
                          '</span>'
                        : '') +

                    (blk
                        ? '<span style="font-size:10px;background:#e0f2fe;color:#075985;padding:2px 7px;border-radius:10px;">' +
                          this.esc(blk) +
                          '</span>'
                        : '') +

                    '</div>' +

                    '</div>'
                );
            }).join('');

            list.style.display = 'block';

            list.querySelectorAll('[data-course-id]').forEach(item => {
                item.addEventListener('click', () => {
                    const id = item.dataset.courseId;
                    const course = courses.find(c =>
                        String(c.id) === String(id)
                    );

                    if (course) this.selectCourse(course);
                });
            });
        },

        selectCourse(course) {
            this.selectedCourse = course;

            // ✅ Store the catalog UUID (exams.course_id is uuid)
            const hidden = this.$('exam_course_id');
            if (hidden) hidden.value = course.id || '';

            const input = this.$('createCourseSearchInput');
            if (input) {
                input.value =
                    course.name +
                    (course.code ? ' (' + course.code + ')' : '');
            }

            const display = this.$('createSelectedCourseDisplay');
            const name = this.$('createSelectedCourseName');

            if (name) {
                name.textContent =
                    course.name +
                    (course.code ? ' (' + course.code + ')' : '');
            }

            if (display) display.style.display = 'inline';

            const list = this.$('createCourseDropdownList');
            if (list) list.style.display = 'none';
        },

        clearSelectedCourse() {
            this.selectedCourse = null;

            const hidden = this.$('exam_course_id');
            if (hidden) hidden.value = '';

            const input = this.$('createCourseSearchInput');
            if (input) input.value = '';

            const display = this.$('createSelectedCourseDisplay');
            if (display) display.style.display = 'none';
        },

        // --------------------------------------------------------
        // CLASSES
        // --------------------------------------------------------

        async loadClasses() {
            const selector = this.$('exam_class_selector');
            if (!selector) return;

            const program = this.value(['exam_program','examProgram']);
            const intake = this.value(['exam_intake','examIntake']);
            const block = this.value(['exam_block_term','examBlockTerm']);

            const label = [program, intake, block].filter(Boolean).join(' - ') || 'Assigned Class';

            this.classes = [{ id: block || '', name: label }];
            selector.innerHTML =
                '<label style="display:flex;align-items:center;gap:7px;padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;cursor:pointer;">' +
                '<input type="checkbox" class="exam-class-checkbox" value="' + this.esc(block || '') + '" data-class-name="' + this.esc(block || label) + '" style="accent-color:#4C1D95;" checked>' +
                '<span>' + this.esc(label) + '</span>' +
                '</label>';
        },

        selectedClasses() {
            return Array.from(
                document.querySelectorAll('.exam-class-checkbox:checked')
            ).map(box => ({
                id: box.value || '',
                name: box.dataset.className || box.value || ''
            }));
        },

        // --------------------------------------------------------
        // STUDENT NOTIFICATIONS
        // --------------------------------------------------------

        updateNotificationTargetVisibility() {
            const target = this.$('exam_notify_target');
            const container = this.$('specific_students_container');

            if (!target || !container) return;

            container.style.display =
                target.value === 'specific' ? 'block' : 'none';
        },

        async searchStudentsForNotification() {
            const input = this.$('exam_student_search');
            const results = this.$('student_search_results');
            if (!input || !results) return;

            const term = input.value.trim().toLowerCase();
            if (term.length < 2) {
                results.style.display = 'none';
                return;
            }
            results.style.display = 'block';
            results.innerHTML = '<div style="padding:10px;text-align:center;color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Searching within the selected student group…</div>';

            try {
                const data = await this.getNotificationStudents('all');
                const scopedData = data.filter(student =>
                    [student.full_name, student.email, student.admission_number, student.student_id]
                        .some(value => String(value || '').toLowerCase().includes(term))
                );
                if (!scopedData.length) {
                    results.innerHTML = '<div style="padding:10px;text-align:center;color:#94a3b8;">No students found in the selected institution, programme, intake and block.</div>';
                    return;
                }

                results.innerHTML = scopedData.slice(0, 100).map(student => {
                    const id = student.user_id || student.id || '';
                    const already = this.selectedStudents.some(item => String(item.user_id) === String(id));
                    return '<div data-student-id="' + this.esc(id) + '" style="padding:8px 10px;border-bottom:1px solid #f1f5f9;cursor:pointer;' +
                        (already ? 'background:#ecfdf5;' : '') + '">' +
                        '<strong>' + this.esc(student.full_name || 'Student') + '</strong>' +
                        '<span style="font-size:11px;color:#94a3b8;margin-left:8px;">' +
                        this.esc(student.admission_number || student.student_id || student.email || '') +
                        '</span>' + (already ? '<span style="float:right;color:#059669;">✓ Selected</span>' : '') +
                        '</div>';
                }).join('') + (scopedData.length > 100 ? '<div style="padding:8px;text-align:center;color:#64748b;">Showing first 100 of ' + scopedData.length + ' matches.</div>' : '');

                results.querySelectorAll('[data-student-id]').forEach(element => {
                    element.addEventListener('click', () => {
                        const student = scopedData.find(item =>
                            String(item.user_id || item.id) === String(element.dataset.studentId)
                        );
                        if (student) this.toggleStudent(student);
                    });
                });
            } catch (error) {
                console.error('Student search:', error);
                results.innerHTML = '<div style="padding:10px;color:#dc2626;">' + this.esc(error.message || 'Search failed.') + '</div>';
                this.notify('Student search failed: ' + (error.message || error), 'error');
            }
        },

        toggleStudent(student) {
            const id = student.user_id || student.id;

            const index = this.selectedStudents.findIndex(x =>
                String(x.user_id) === String(id)
            );

            if (index >= 0) {
                this.selectedStudents.splice(index, 1);
            } else {
                this.selectedStudents.push({
                    user_id: id,
                    full_name: student.full_name || 'Student',
                    email: student.email || '',
                    admission_number:
                        student.admission_number ||
                        student.student_id ||
                        ''
                });
            }

            this.renderSelectedStudents();
            this.updateStudentCount();
        },

        renderSelectedStudents() {
            const container = this.$('selected_students_list');
            if (!container) return;

            if (!this.selectedStudents.length) {
                container.innerHTML =
                    '<span style="font-size:12px;color:#94a3b8;">' +
                    '<i class="fas fa-info-circle"></i> No students selected' +
                    '</span>';
                return;
            }

            container.innerHTML = this.selectedStudents.map(s =>
                '<span style="display:inline-flex;align-items:center;gap:5px;background:#ede9fe;color:#5b21b6;padding:4px 8px;border-radius:14px;font-size:11px;">' +
                this.esc(s.full_name) +
                '<button type="button" data-remove-student="' +
                this.esc(s.user_id) +
                '" style="border:0;background:transparent;color:#7c3aed;cursor:pointer;padding:0;">×</button>' +
                '</span>'
            ).join('');

            container.querySelectorAll('[data-remove-student]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.dataset.removeStudent;

                    this.selectedStudents =
                        this.selectedStudents.filter(s =>
                            String(s.user_id) !== String(id)
                        );

                    this.renderSelectedStudents();
                    this.updateStudentCount();
                });
            });
        },

        async updateStudentCount() {
            const el = this.$('student_notify_count');
            if (!el) return;
            const target = this.$('exam_notify_target')?.value || 'all';
            const intake = this.value(['exam_intake', 'examIntake']);
            const block = this.value(['exam_block_term', 'examBlockTerm']);
            if ((target === 'all' || target === 'intake') && !intake) {
                el.innerHTML = '<i class="fas fa-info-circle"></i> Select an intake year to count recipients.';
                return;
            }
            if ((target === 'all' || target === 'block') && !block) {
                el.innerHTML = '<i class="fas fa-info-circle"></i> Select a block/term to count recipients.';
                return;
            }
            el.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Counting…';
            try {
                const students = await this.getNotificationStudents(target);
                const withEmail = students.filter(student => String(student.email || '').trim());
                el.innerHTML = '<i class="fas fa-users"></i> ' + students.length +
                    ' students · ' + withEmail.length + ' with email';
            } catch (err) {
                console.error('Student count:', err);
                el.innerHTML = '<i class="fas fa-exclamation-triangle"></i> ' + this.esc(err.message || 'Unable to count students');
            }
        },

        // --------------------------------------------------------
        // LOAD EXAMS
        // --------------------------------------------------------

        async loadExams() {
            const sb = this.sb();
            const tbody = this.tbody();

            if (tbody) {
                tbody.innerHTML =
                    '<tr><td colspan="12" style="padding:45px;text-align:center;color:#94a3b8;">' +
                    '<div style="width:38px;height:38px;border:4px solid #e2e8f0;border-top-color:#4C1D95;border-radius:50%;animation:spin 1s linear infinite;margin:0 auto 12px;"></div>' +
                    'Loading assessments...</td></tr>';
            }

            if (!sb || !this.institutionId) {
                this.exams = [];
                this.filteredExams = [];
                if (tbody) tbody.innerHTML = '<tr><td colspan="12" style="padding:28px;text-align:center;color:#b91c1c;">Your lecturer account is not linked to an institution. Contact the institution administrator.</td></tr>';
                this.render();
                this.updateStats();
                return;
            }

            try {
                const p = this.profile();
                const program = p.program || p.department || null;

                const fields = [
                    'id','program_type','title','exam_date','status','intake_year',
                    'block','created_at','course_id','block_term','exam_name','institution_id',
                    'target_program','MARKS','duration_minutes','exam_start_time',
                    'exam_type','online_link','updated_at','created_by','course_code',
                    'exam_link','retake_link','instructions','total_marks','pass_mark',
                    'marks_out_of','marks_entry_deadline','assigned_classes','exam_basis',
                    'min_fee_balance','intake_month','approval_status','approved_by',
                    'approved_at','rejection_reason','description','start_time','end_time',
                    'is_active','is_published'
                ].join(',');

                let q = sb
                    .from('exams')
                    .select(fields)
                    .eq('institution_id', this.institutionId)
                    .order('exam_date', { ascending: false });

                if (program) {
                    q = q.eq('target_program', program);
                }

                const { data, error } = await q;

                if (error) throw error;

                this.exams = data || [];

            } catch (err) {
                console.error('loadExams:', err);

                try {
                    const p = this.profile();
                    const program = p.program || p.department || null;

                    let q = sb
                        .from('exams')
                        .select('*')
                        .eq('institution_id', this.institutionId)
                        .order('exam_date', { ascending: false });

                    if (program) {
                        q = q.eq('target_program', program);
                    }

                    const { data, error } = await q;

                    if (error) throw error;

                    this.exams = data || [];

                    this.notify(
                        'Loaded assessments using compatibility mode. Check your exams table columns if needed.',
                        'warning'
                    );

                } catch (fallbackErr) {
                    console.error('loadExams fallback:', fallbackErr);
                    this.exams = [];
                    this.notify('Unable to load assessments: ' + fallbackErr.message, 'error');
                }
            }

            this.filteredExams = [...this.exams];
            this.populateFilterPrograms();
            this.render();
            this.updateStats();
        },

        // --------------------------------------------------------
        // RENDER
        // --------------------------------------------------------

        normalizeStatus(status) {
            const raw = String(status || '').trim();

            const map = {
                scheduled: 'Upcoming',
                upcoming: 'Upcoming',
                inprogress: 'InProgress',
                'in progress': 'InProgress',
                completed: 'Completed',
                published: 'published',
                draft: 'Draft',
                cancelled: 'Cancelled',
                canceled: 'Cancelled'
            };

            return map[raw.toLowerCase()] || raw || 'Draft';
        },

        dbStatus(status) {
            const raw = String(status || '').trim();
            const map = {
                Upcoming: 'upcoming',
                InProgress: 'inprogress',
                Completed: 'completed',
                published: 'published',
                Draft: 'draft',
                Cancelled: 'cancelled'
            };
            return map[raw] || raw.toLowerCase() || 'draft';
        },

        statusBadge(status) {
            const st = this.normalizeStatus(status);

            const config = {
                Upcoming: {
                    color: '#f59e0b',
                    bg: '#fef3c7',
                    icon: '📅'
                },
                InProgress: {
                    color: '#2563eb',
                    bg: '#dbeafe',
                    icon: '⏳'
                },
                Completed: {
                    color: '#059669',
                    bg: '#d1fae5',
                    icon: '✅'
                },
                published: {
                    color: '#059669',
                    bg: '#d1fae5',
                    icon: '📢'
                },
                Draft: {
                    color: '#64748b',
                    bg: '#f1f5f9',
                    icon: '📝'
                },
                Cancelled: {
                    color: '#dc2626',
                    bg: '#fee2e2',
                    icon: '❌'
                }
            };

            const c = config[st] || {
                color: '#64748b',
                bg: '#f1f5f9',
                icon: '📌'
            };

            return (
                '<span style="display:inline-flex;align-items:center;gap:5px;' +
                'background:' + c.bg + ';color:' + c.color + ';' +
                'padding:4px 10px;border-radius:14px;font-size:11px;font-weight:600;">' +
                c.icon + ' ' +
                this.esc(st) +
                '</span>'
            );
        },

        typeLabel(type) {
            const map = {
                EXAM: 'Final Exam',
                CAT: 'CAT',
                CAT_1: 'CAT 1',
                CAT_2: 'CAT 2',
                ASSIGNMENT: 'Assignment'
            };

            return map[type] || type || 'N/A';
        },

        approvalBadge(status) {
            const map = {
                pending:
                    '<span style="background:#fef3c7;color:#92400e;padding:2px 7px;border-radius:10px;font-size:9px;">Pending Approval</span>',
                approved:
                    '<span style="background:#d1fae5;color:#065f46;padding:2px 7px;border-radius:10px;font-size:9px;">Approved</span>',
                rejected:
                    '<span style="background:#fee2e2;color:#991b1b;padding:2px 7px;border-radius:10px;font-size:9px;">Rejected</span>'
            };

            return map[String(status || '').toLowerCase()] || '';
        },

        render() {
            const tbody = this.tbody();

            if (!tbody) {
                console.warn('LecturerExams: table body not found.');
                return;
            }

            const list = this.filteredExams || this.exams || [];

            if (!list.length) {
                tbody.innerHTML =
                    '<tr><td colspan="12" style="padding:50px;text-align:center;color:#94a3b8;">' +
                    '<i class="fas fa-file-alt" style="font-size:44px;display:block;margin-bottom:12px;color:#e2e8f0;"></i>' +
                    '<h3 style="color:#475569;margin:0 0 7px;">No Assessments Found</h3>' +
                    '<p style="margin:0;font-size:13px;">Create an exam or CAT using the form above.</p>' +
                    '</td></tr>';

                this.updateCountDisplay(0);
                return;
            }

            const me = this.lecturerUuid;

            tbody.innerHTML = list.map(ex => {
                const owner =
                    Boolean(me) &&
                    Boolean(ex.created_by) &&
                    String(ex.created_by) === String(me);
                const canDelete =
                    owner &&
                    String(ex.status || 'draft').toLowerCase() !== 'published' &&
                    String(ex.approval_status || 'pending').toLowerCase() !== 'approved';

                const title =
                    ex.exam_name ||
                    ex.title ||
                    'Untitled';

                const program =
                    ex.target_program ||
                    ex.program_type ||
                    'N/A';

                const unit =
                    ex.course_code ||
                    ex.course_name ||
                    '—';

                const marks =
                    ex.marks_out_of ??
                    ex.total_marks ??
                    ex.MARKS ??
                    '100';

                const pass =
                    ex.pass_mark ??
                    '50';

                const intake =
                    [
                        ex.intake_year,
                        ex.intake_month
                    ].filter(Boolean).join(' / ') ||
                    'N/A';

                const block =
                    ex.block_term ||
                    ex.block ||
                    'N/A';

                const date =
                    ex.exam_date
                        ? this.fmtDate(ex.exam_date)
                        : 'N/A';

                const time =
                    ex.exam_start_time
                        ? ' ' + this.esc(ex.exam_start_time) + ' Kenya time (UTC+3)'
                        : '';

                const approval =
                    this.approvalBadge(ex.approval_status);

                let actions = '';

                if (owner) {
                    actions =
                        '<button type="button" ' +
                        'onclick="LecturerExams.edit(\'' +
                        this.esc(ex.id) +
                        '\')" ' +
                        'style="background:#ede9fe;color:#6d28d9;border:0;padding:6px 10px;border-radius:6px;cursor:pointer;font-size:11px;margin-right:4px;" ' +
                        'title="Edit">' +
                        '<i class="fas fa-edit"></i>' +
                        '</button>' +
                        (canDelete
                            ? '<button type="button" ' +
                              'onclick="LecturerExams.del(\\'' +
                              this.esc(ex.id) +
                              '\\')" ' +
                              'style="background:#fee2e2;color:#dc2626;border:0;padding:6px 10px;border-radius:6px;cursor:pointer;font-size:11px;margin-left:4px;" ' +
                              'title="Delete unpublished, unapproved assessment">' +
                              '<i class="fas fa-trash"></i>' +
                              '</button>'
                            : '');            '</button>';
                } else {
                    actions =
                        '<span style="color:#94a3b8;font-size:10px;">Other</span>';
                }

                return (
                    '<tr style="border-bottom:1px solid #f1f5f9;">' +

                    '<td style="padding:12px 14px;">' +
                    '<span style="background:#ede9fe;color:#5b21b6;padding:4px 9px;border-radius:12px;font-size:10px;font-weight:600;">' +
                    this.esc(this.typeLabel(ex.exam_type)) +
                    '</span>' +
                    '</td>' +

                    '<td style="padding:12px 14px;color:#475569;font-size:12px;">' +
                    this.esc(program) +
                    '</td>' +

                    '<td style="padding:12px 14px;color:#475569;font-size:12px;">' +
                    this.esc(unit) +
                    '</td>' +

                    '<td style="padding:12px 14px;font-weight:600;color:#1e293b;">' +
                    this.esc(title) +
                    '<div style="margin-top:3px;">' +
                    approval +
                    '</div>' +
                    '</td>' +

                    '<td style="padding:12px 14px;text-align:center;color:#475569;">' +
                    this.esc(marks) +
                    '</td>' +

                    '<td style="padding:12px 14px;text-align:center;color:#475569;">' +
                    this.esc(pass) +
                    '</td>' +

                    '<td style="padding:12px 14px;color:#475569;">' +
                    date + time +
                    '</td>' +

                    '<td style="padding:12px 14px;text-align:center;color:#475569;">' +
                    (ex.duration_minutes
                        ? this.esc(ex.duration_minutes) + 'm'
                        : 'N/A') +
                    '</td>' +

                    '<td style="padding:12px 14px;color:#475569;">' +
                    this.esc(intake) +
                    '</td>' +

                    '<td style="padding:12px 14px;color:#475569;">' +
                    this.esc(block) +
                    '</td>' +

                    '<td style="padding:12px 14px;text-align:center;">' +
                    this.statusBadge(ex.status) +
                    '</td>' +

                    '<td style="padding:12px 14px;text-align:center;">' +
                    actions +
                    '</td>' +

                    '</tr>'
                );
            }).join('');

            this.updateCountDisplay(list.length);
        },

        updateCountDisplay(count) {
            const ids = [
                'examCountDisplay',
                'examCountBadge2'
            ];

            ids.forEach(id => {
                const el = this.$(id);
                if (el) el.textContent = count;
            });
        },

        updateStats() {
            const e = this.exams || [];

            const normalized = e.map(x => ({
                ...x,
                _status: this.normalizeStatus(x.status)
            }));

            const set = (id, value) => {
                const el = this.$(id);
                if (el) el.textContent = value;
            };

            set('totalExamsStat', normalized.length);

            set(
                'scheduledExamsStat',
                normalized.filter(x =>
                    x._status === 'Upcoming'
                ).length
            );

            set(
                'completedExamsStat',
                normalized.filter(x =>
                    x._status === 'Completed'
                ).length
            );

            set(
                'pendingExamsStat',
                normalized.filter(x =>
                    x._status === 'InProgress'
                ).length
            );

            const published =
                normalized.filter(x =>
                    x._status === 'published'
                ).length;

            const draft =
                normalized.filter(x =>
                    x._status === 'Draft'
                ).length;

            document
                .querySelectorAll('.exam-stat-value')
                .forEach((el, index) => {
                    if (index === 0) el.textContent = normalized.length;
                    if (index === 1) el.textContent = published;
                    if (index === 2) el.textContent =
                        normalized.filter(x =>
                            x._status === 'InProgress'
                        ).length;
                    if (index === 3) el.textContent = draft;
                });
        },

        // --------------------------------------------------------
        // FILTERS
        // --------------------------------------------------------

        populateFilterPrograms() {
            const select = this.firstEl([
                'examFilterProgram',
                'exam_filter_program'
            ]);

            if (!select) return;

            const current = select.value;

            const programs = [
                ...new Set(
                    this.exams
                        .map(x => x.target_program || x.program_type)
                        .filter(Boolean)
                )
            ];

            const base =
                '<option value="">All Programs</option>';

            select.innerHTML =
                base +
                programs.map(p =>
                    '<option value="' +
                    this.esc(p) +
                    '">' +
                    this.esc(p) +
                    '</option>'
                ).join('');

            if (current) select.value = current;
        },

        filter() {
            const search = (
                this.value([
                    'examSearch',
                    'exam-search'
                ]) || ''
            ).trim().toLowerCase();

            const program = this.value([
                'examFilterProgram',
                'exam_filter_program'
            ]);

            const status = this.value([
                'examFilterStatus',
                'exam_filter_status'
            ]);

            const month = this.value([
                'examFilterIntakeMonth',
                'exam_filter_intake_month'
            ]);

            this.filteredExams = this.exams.filter(ex => {
                const hay = [
                    ex.title,
                    ex.exam_name,
                    ex.exam_type,
                    ex.target_program,
                    ex.program_type,
                    ex.course_code,
                    ex.course_name,
                    ex.block,
                    ex.block_term,
                    ex.intake_year,
                    ex.intake_month
                ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

                const matchesSearch =
                    !search || hay.includes(search);

                const exProgram =
                    ex.target_program ||
                    ex.program_type ||
                    '';

                const matchesProgram =
                    !program ||
                    exProgram === program;

                const exStatus =
                    this.normalizeStatus(ex.status);

                const matchesStatus =
                    !status ||
                    exStatus === status;

                const matchesMonth =
                    !month ||
                    String(ex.intake_month || '').toLowerCase() ===
                    month.toLowerCase();

                return (
                    matchesSearch &&
                    matchesProgram &&
                    matchesStatus &&
                    matchesMonth
                );
            });

            this.render();
        },

        // --------------------------------------------------------
        // CREATE
        // --------------------------------------------------------

        async create(e) {
            if (e) e.preventDefault();

            if (this.editingExamId) {
                return this.update(e);
            }

            if (this.isProcessing) return;

            this.isProcessing = true;

            const btn =
                e?.submitter ||
                e?.target?.querySelector('button[type="submit"]');

            const original =
                btn?.innerHTML || '';

            if (btn) {
                btn.disabled = true;
                btn.innerHTML =
                    '<i class="fas fa-spinner fa-spin"></i> Creating...';
            }

            try {
                const title = this.value([
                    'exam_title',
                    'examTitle'
                ]).trim();

                const type = this.value([
                    'exam_type',
                    'examType'
                ]);

                const status = this.value([
                    'exam_status',
                    'examStatus'
                ]) || 'Draft';

                const basis =
                    this.value([
                        'exam_basis'
                    ]) || 'ordinary';

                const date = this.value([
                    'exam_date',
                    'examDate'
                ]);

                const startTime = this.value([
                    'exam_start_time',
                    'examStartTime'
                ]) || '09:00';

                const deadline = this.value([
                    'exam_deadline'
                ]) || null;

                const duration = parseInt(
                    this.value([
                        'exam_duration_minutes',
                        'examDurationMinutes'
                    ]),
                    10
                );

                const program = this.value([
                    'exam_program',
                    'examProgram'
                ]);

                const intake = this.value([
                    'exam_intake',
                    'examIntake'
                ]);

                const intakeMonth =
                    this.value([
                        'exam_intake_month'
                    ]) || null;

                const block = this.value([
                    'exam_block_term',
                    'examBlockTerm'
                ]);

                // ✅ UUID-safe course_id
                const courseIdRaw =
                    this.value(['exam_course_id']);

                const courseId =
                    this.isUuid(courseIdRaw)
                        ? courseIdRaw
                        : null;

                const courseCode =
                    this.selectedCourse?.code ||
                    null;

                const courseName =
                    this.selectedCourse?.name ||
                    null;

                const marksOutOf = Number(
                    this.value([
                        'exam_out_of'
                    ]) || 100
                );

                // The form accepts a percentage; exams store pass_mark in
                // the same absolute mark scale as marks_out_of.
                const passMarkPercent = Number(
                    this.value(['exam_pass_mark']) || 50
                );
                const passMark = Math.round((marksOutOf * passMarkPercent / 100) * 100) / 100;

                const minFeeBalance = Number(
                    this.value([
                        'exam_min_fee'
                    ]) || 0
                );

                const link = this.normalizeExamLink(this.value([
                    'exam_link',
                    'examLink'
                ]));

                const venue =
                    this.value([
                        'exam_venue',
                        'examVenue'
                    ]).trim() || null;

                const selectedClasses =
                    this.selectedClasses();

                const missing = [];

                if (!title) missing.push('Exam Title');
                if (!type) missing.push('Exam Type');
                if (!date) missing.push('Exam Date');
                if (!startTime) missing.push('Start Time');
                if (!program) missing.push('Program');
                if (!intake) missing.push('Intake Year');
                if (!block) missing.push('Block/Term');

                if (!duration || duration <= 0) {
                    missing.push('Duration');
                }

                if (marksOutOf <= 0) {
                    missing.push('Marks Out Of');
                }

                if (!Number.isFinite(passMarkPercent) || passMarkPercent < 0 || passMarkPercent > 100) {
                    throw new Error('Pass Mark (%) must be between 0 and 100.');
                }

                if (missing.length) {
                    throw new Error(
                        'Please complete: ' + missing.join(', ')
                    );
                }

                const sb = this.sb();

                if (!sb) {
                    throw new Error('No database connection.');
                }

                if (!this.lecturerUuid) {
                    throw new Error('Lecturer account could not be resolved.');
                }
                if (!this.institutionId) {
                    throw new Error('Your lecturer account is not linked to an institution. Ask the administrator to complete institution assignment.');
                }

                const normalizedStatus =
                    this.normalizeStatus(status);
                const schedule = this.kenyaSchedule(date, startTime, duration);

                const assignedClasses = selectedClasses
                    .map(c => c.name || c.id)
                    .filter(Boolean);

                const description = venue ? 'Venue: ' + venue : null;

                const row = {
                    title,
                    exam_name: title,
                    exam_type: type,
                    is_main_exam: ['EXAM', 'END_TERM', 'END_TERM_EXAM', 'FINAL', 'FINAL_EXAM', 'MAIN_EXAM'].includes(String(type).trim().toUpperCase().replace(/[\s-]+/g, '_')),
                    exam_basis: basis,
                    exam_date: date,
                    exam_start_time: startTime,
                    start_time: schedule.start,
                    end_time: schedule.end,
                    marks_entry_deadline: deadline,
                    duration_minutes: duration,
                    target_program: program,
                    program_type: program,
                    block,
                    block_term: block,
                    intake_year: parseInt(intake, 10) || null,
                    intake_month: intakeMonth,
                    course_id: courseId,           // ✅ UUID or null
                    course_code: courseCode,       // ✅ "NCHSCH 313"
                    course_name: courseName,       // ✅ "Community Health Nursing"
                    marks_out_of: marksOutOf,
                    total_marks: marksOutOf,
                    MARKS: String(marksOutOf),
                    pass_mark: passMark,
                    min_fee_balance: minFeeBalance,
                    online_link: link,
                    exam_link: link,
                    description,
                    assigned_classes: assignedClasses,
                    status: this.dbStatus(status),
                    created_by: this.lecturerUuid,
                    institution_id: this.institutionId,
                    approval_status: 'pending',
                    is_active: true,
                    is_published: false,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString()
                };

                let result = await sb
                    .from('exams')
                    .insert([row])
                    .select('id')
                    .single();

                if (result.error) {
                    throw result.error;
                }

                row.id = result.data?.id;

                let notificationSummary = null;
                let notificationError = null;
                if (this.checked('exam_notify_students')) {
                    try { notificationSummary = await this.notifyByEmail(row); }
                    catch (mailError) {
                        notificationError = mailError.message || String(mailError);
                        console.warn('Assessment created, but student notifications failed:', mailError);
                    }
                }

                let notice = 'Assessment submitted for institutional approval.';
                if (notificationSummary) {
                    notice += ' Email notifications: ' + notificationSummary.queued + ' queued, ' +
                        notificationSummary.failed + ' failed, ' + notificationSummary.noEmail + ' without email.';
                } else if (notificationError) {
                    notice += ' Email notification issue: ' + notificationError;
                } else {
                    notice += ' Student email notifications were not requested.';
                }
                this.notify(notice, notificationError || notificationSummary?.failed ? 'warning' : 'success');

                this.resetForm(true);

                await this.loadExams();

            } catch (err) {
                console.error('create:', err);

                this.notify(
                    'Failed to create assessment: ' +
                    (err.message || err),
                    'error'
                );

            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = original;
                }

                this.isProcessing = false;
            }
        },

        resetForm(doNativeReset = true) {
            const form = this.$('addExamForm');

            if (form && doNativeReset) {
                form.reset();
            }

            this.selectedStudents = [];
            this.selectedCourse = null;

            const courseId = this.$('exam_course_id');
            if (courseId) courseId.value = '';

            const display = this.$('createSelectedCourseDisplay');
            if (display) display.style.display = 'none';

            const courseInput =
                this.$('createCourseSearchInput');

            if (courseInput) courseInput.value = '';

            this.renderSelectedStudents();
            this.updateStudentCount();
            this.populateForm();

            const notify = this.$('exam_notify_students');
            if (notify) notify.checked = true;

            const grades = this.$('exam_show_grades');
            if (grades) grades.checked = true;

            this.updateNotificationTargetVisibility();
            this.updateStudentCount();
        },

        // --------------------------------------------------------
        // EDIT MODAL (created here so lecturer.html remains unchanged)
        // --------------------------------------------------------

        openEditModal() {
            const form = this.$('addExamForm');
            if (!form) {
                this.notify('Assessment form is unavailable.', 'error');
                return false;
            }

            let modal = this.$('lecturerAssessmentEditModal');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'lecturerAssessmentEditModal';
                modal.innerHTML = `
                    <div class="la-edit-backdrop" data-close-edit="1">
                        <section class="la-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="laEditTitle">
                            <header class="la-edit-header">
                                <div><span class="la-edit-kicker">LECTURER WORKSPACE</span><h2 id="laEditTitle">Edit Assessment / CAT</h2><p>Update the assessment details, then save your changes.</p></div>
                                <button type="button" class="la-edit-close" aria-label="Close edit window" data-close-edit="1">&times;</button>
                            </header>
                            <div class="la-edit-body" id="laEditFormHost"></div>
                        </section>
                    </div>`;
                const style = document.createElement('style');
                style.id = 'lecturerAssessmentEditStyles';
                style.textContent = `
                    #lecturerAssessmentEditModal{position:fixed;inset:0;z-index:100050;display:none}
                    #lecturerAssessmentEditModal.is-open{display:block}
                    #lecturerAssessmentEditModal .la-edit-backdrop{position:absolute;inset:0;background:rgba(15,23,42,.72);backdrop-filter:blur(4px);display:flex;align-items:flex-start;justify-content:center;padding:20px 18px;overflow-y:auto;overscroll-behavior:contain}
                    #lecturerAssessmentEditModal .la-edit-dialog{width:min(980px,100%);max-height:calc(100dvh - 40px);margin:0 auto;display:flex;flex-direction:column;background:var(--card-bg,#fff);color:var(--text-color,#172033);border-radius:18px;box-shadow:0 24px 80px rgba(0,0,0,.35);overflow:hidden;min-height:0;flex-shrink:0}
                    #lecturerAssessmentEditModal .la-edit-header{flex-shrink:0;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:20px 24px;border-bottom:1px solid #e2e8f0;background:linear-gradient(135deg,#0a3d62,#164e75);color:#fff}
                    #lecturerAssessmentEditModal .la-edit-header h2{margin:4px 0;font-size:21px;font-weight:800}
                    #lecturerAssessmentEditModal .la-edit-header p{margin:0;font-size:13px;opacity:.85}
                    #lecturerAssessmentEditModal .la-edit-kicker{font-size:10px;letter-spacing:1.5px;font-weight:800;opacity:.8}
                    #lecturerAssessmentEditModal .la-edit-close{border:0;background:rgba(255,255,255,.16);color:#fff;width:36px;height:36px;border-radius:10px;font-size:25px;cursor:pointer}
                    #lecturerAssessmentEditModal .la-edit-body{padding:20px 24px;overflow-y:auto;overflow-x:hidden;min-height:0;overscroll-behavior:contain;scrollbar-gutter:stable}
                    #lecturerAssessmentEditModal #addExamForm{margin:0!important;width:100%}
                    #lecturerAssessmentEditModal #addExamForm .form-actions{position:sticky;bottom:-20px;background:var(--card-bg,#fff);padding:14px 0 4px;z-index:2}
                    body.la-edit-modal-open{overflow:hidden}
                    #lecturerAssessmentEditModal .la-edit-dialog{width:min(980px,calc(100% - 24px))}@media(max-width:640px){#lecturerAssessmentEditModal .la-edit-backdrop{padding:10px 8px;align-items:flex-start}#lecturerAssessmentEditModal .la-edit-dialog{width:100%;max-height:calc(100dvh - 20px);border-radius:18px 18px 0 0}#lecturerAssessmentEditModal .la-edit-header{padding:16px}#lecturerAssessmentEditModal .la-edit-body{padding:14px}}
                `;
                document.head.appendChild(style);
                document.body.appendChild(modal);

                modal.addEventListener('click', event => {
                    if (
                        event.target.classList.contains('la-edit-backdrop') ||
                        event.target.closest('.la-edit-close')
                    ) this.cancelEdit();
                });
                document.addEventListener('keydown', event => {
                    if (event.key === 'Escape' && modal.classList.contains('is-open')) this.cancelEdit();
                });
            }

            if (!this._editFormPlaceholder) {
                const placeholder = document.createComment('assessment-form-original-position');
                form.parentNode.insertBefore(placeholder, form);
                this._editFormPlaceholder = placeholder;
            }

            const host = modal.querySelector('#laEditFormHost');
            if (form.parentNode !== host) host.appendChild(form);
            modal.classList.add('is-open');
            document.body.classList.add('la-edit-modal-open');
            const backdrop = modal.querySelector('.la-edit-backdrop');
            const body = modal.querySelector('.la-edit-body');
            if (backdrop) backdrop.scrollTop = 0;
            if (body) body.scrollTop = 0;
            requestAnimationFrame(() => {
                if (backdrop) backdrop.scrollTop = 0;
                if (body) body.scrollTop = 0;
            });
            modal.querySelector('.la-edit-close')?.focus({ preventScroll: true });
            return true;
        },

        closeEditModal() {
            const modal = this.$('lecturerAssessmentEditModal');
            const form = this.$('addExamForm');
            if (this._editFormPlaceholder?.parentNode && form) {
                this._editFormPlaceholder.parentNode.insertBefore(form, this._editFormPlaceholder);
                this._editFormPlaceholder.remove();
                this._editFormPlaceholder = null;
            }
            modal?.classList.remove('is-open');
            document.body.classList.remove('la-edit-modal-open');
        },

        // --------------------------------------------------------
        // EDIT / UPDATE
        // --------------------------------------------------------

        async edit(id) {
            const ex = this.exams.find(x =>
                String(x.id) === String(id)
            );

            if (!ex) {
                this.notify('Assessment not found.', 'error');
                return;
            }

            if (
                this.lecturerUuid &&
                String(ex.created_by) !== String(this.lecturerUuid)
            ) {
                this.notify(
                    'You can only edit your own assessments.',
                    'warning'
                );
                return;
            }

            this.editingExamId = ex.id;

            const setValue = (ids, value) => {
                const el = this.firstEl(ids);
                if (el) el.value = value == null ? '' : String(value);
            };

            setValue(['exam_title', 'examTitle'], ex.title || ex.exam_name);
            setValue(['exam_type', 'examType'], ex.exam_type);
            setValue(['exam_status', 'examStatus'], this.normalizeStatus(ex.status));
            setValue(['exam_basis'], ex.exam_basis || 'ordinary');
            setValue(['exam_out_of'], ex.marks_out_of ?? ex.total_marks ?? ex.MARKS ?? 100);
            const storedMarksOutOf = Number(ex.marks_out_of ?? ex.total_marks ?? ex.MARKS ?? 100);
            const storedPassMark = Number(ex.pass_mark ?? (storedMarksOutOf * 0.5));
            const passMarkPercent = storedMarksOutOf > 0 ? Math.round((storedPassMark / storedMarksOutOf) * 10000) / 100 : 50;
            setValue(['exam_pass_mark'], passMarkPercent);
            setValue(['exam_min_fee'], ex.min_fee_balance ?? 0);
            setValue(['exam_duration_minutes', 'examDurationMinutes'], ex.duration_minutes ?? 120);
            setValue(['exam_date', 'examDate'], ex.exam_date || '');
            setValue(['exam_start_time', 'examStartTime'], ex.exam_start_time || '');
            setValue(['exam_deadline'], ex.marks_entry_deadline || '');
            setValue(['exam_link', 'examLink'], ex.exam_link || ex.online_link || '');
            const program = this.ensureSelectField(['exam_program', 'examProgram'], 'Select programme');
            this.ensureSelectField(['exam_intake', 'examIntake'], 'Select intake year');
            this.ensureSelectField(['exam_intake_month'], 'All months / not specified');
            this.ensureSelectField(['exam_block_term', 'examBlockTerm'], 'Select semester / block');
            const selectedProgram = ex.target_program || ex.program_type || '';
            if (program) {
                if (selectedProgram && !Array.from(program.options || []).some(option => option.value === selectedProgram)) {
                    program.add(new Option(selectedProgram, selectedProgram));
                }
                program.value = selectedProgram;
            }

            // Populate each cohort dropdown from this institution's configured
            // programme/intake records before restoring the assessment values.
            await this.populateIntakeYears(ex.intake_year || '');
            await this.populateIntakeMonths(ex.intake_month || '');
            await this.populateBlocks();
            setValue(['exam_intake', 'examIntake'], ex.intake_year || '');
            setValue(['exam_intake_month'], ex.intake_month || '');
            setValue(['exam_block_term', 'examBlockTerm'], ex.block_term || ex.block || '');

            await this.loadClasses();

            const classBoxes = document.querySelectorAll('.exam-class-checkbox');
            classBoxes.forEach(box => {
                const name = box.dataset.className || box.value;
                const assigned = Array.isArray(ex.assigned_classes)
                    ? ex.assigned_classes
                    : [];
                box.checked =
                    assigned.length === 0 ||
                    assigned.some(x => String(x) === String(name));
            });

            const venueEl = this.firstEl(['exam_venue', 'examVenue']);
            if (venueEl) {
                const desc = String(ex.description || '');
                venueEl.value = desc.replace(/^Venue:\s*/i, '');
            }

            // ✅ Prefer id match, fall back to code match (for legacy rows)
            if (ex.course_id || ex.course_code) {
                const normalized = this.courses.map(c => this.normalizeCourse(c));

                let course = null;

                if (ex.course_id && this.isUuid(ex.course_id)) {
                    course = normalized.find(c =>
                        String(c.id) === String(ex.course_id)
                    );
                }

                if (!course && ex.course_code) {
                    const codeN = String(ex.course_code).trim().toUpperCase();
                    course = normalized.find(c =>
                        String(c.code).trim().toUpperCase() === codeN
                    );
                }

                if (course) {
                    this.selectCourse(course);
                } else {
                    const hidden = this.$('exam_course_id');
                    if (hidden) {
                        hidden.value = this.isUuid(ex.course_id)
                            ? ex.course_id
                            : '';
                    }
                    const input = this.$('createCourseSearchInput');
                    if (input) input.value = ex.course_code || ex.course_name || '';
                }
            }

            const submit =
                document.querySelector('#addExamForm button[type="submit"]');
            if (submit) {
                submit.innerHTML =
                    '<i class="fas fa-save"></i> Update Assessment';
                submit.dataset.originalText = submit.dataset.originalText || submit.innerHTML;
            }

            let cancel = this.$('cancelExamEditButton');
            if (!cancel && submit?.parentElement) {
                cancel = document.createElement('button');
                cancel.type = 'button';
                cancel.id = 'cancelExamEditButton';
                cancel.style.cssText =
                    'margin-left:8px;background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;' +
                    'padding:10px 16px;border-radius:8px;cursor:pointer;font-weight:600;';
                cancel.innerHTML =
                    '<i class="fas fa-times"></i> Cancel Edit';
                cancel.addEventListener('click', () => this.cancelEdit());
                submit.parentElement.appendChild(cancel);
            }

            this.updateNotificationTargetVisibility();
            await this.updateStudentCount();

            this.openEditModal();

            this.notify(
                '✏️ Editing "' + (ex.title || ex.exam_name || 'assessment') + '".',
                'info'
            );
        },

        cancelEdit() {
            this.closeEditModal();
            this.editingExamId = null;

            const form = this.$('addExamForm');
            if (form) form.reset();

            const submit =
                document.querySelector('#addExamForm button[type="submit"]');
            if (submit) {
                submit.innerHTML =
                    '<i class="fas fa-save"></i> Create Assessment';
            }

            const cancel = this.$('cancelExamEditButton');
            if (cancel) cancel.remove();

            this.resetForm(false);
            this.notify('Edit cancelled.', 'info');
        },

        async update(e) {
            if (e) e.preventDefault();

            if (!this.editingExamId) {
                return this.create(e);
            }

            if (this.isProcessing) return;
            this.isProcessing = true;

            const btn =
                e?.submitter ||
                document.querySelector('#addExamForm button[type="submit"]');

            const original =
                btn?.innerHTML || '<i class="fas fa-save"></i> Update Assessment';

            if (btn) {
                btn.disabled = true;
                btn.innerHTML =
                    '<i class="fas fa-spinner fa-spin"></i> Updating...';
            }

            try {
                const title = this.value(['exam_title', 'examTitle']).trim();
                const type = this.value(['exam_type', 'examType']);
                const status = this.value(['exam_status', 'examStatus']) || 'Draft';
                const basis = this.value(['exam_basis']) || 'ordinary';
                const date = this.value(['exam_date', 'examDate']);
                const startTime = this.value(['exam_start_time', 'examStartTime']);
                const deadline = this.value(['exam_deadline']) || null;
                const duration = parseInt(
                    this.value(['exam_duration_minutes', 'examDurationMinutes']),
                    10
                );
                const program = this.value(['exam_program', 'examProgram']);
                const intake = this.value(['exam_intake', 'examIntake']);
                const intakeMonth = this.value(['exam_intake_month']) || null;
                const block = this.value(['exam_block_term', 'examBlockTerm']);

                // ✅ UUID-safe course_id
                const courseIdRaw = this.value(['exam_course_id']);
                const courseId = this.isUuid(courseIdRaw) ? courseIdRaw : null;

                const courseCode =
                    this.selectedCourse?.code ||
                    null;

                const courseName =
                    this.selectedCourse?.name ||
                    null;

                const marksOutOf = Number(this.value(['exam_out_of']) || 100);
                const passMarkPercent = Number(this.value(['exam_pass_mark']) || 50);
                const passMark = Math.round((marksOutOf * passMarkPercent / 100) * 100) / 100;
                const minFeeBalance = Number(this.value(['exam_min_fee']) || 0);
                const link = this.normalizeExamLink(this.value(['exam_link', 'examLink']));
                const venue = this.value(['exam_venue', 'examVenue']).trim() || null;
                const selectedClasses = this.selectedClasses();

                if (!title || !type || !date || !startTime || !program || !intake || !block) {
                    throw new Error(
                        'Please complete Exam Title, Exam Type, Date, Program, Intake Year and Block/Term.'
                    );
                }

                if (!duration || duration <= 0) {
                    throw new Error('Duration must be greater than 0.');
                }

                if (marksOutOf <= 0) {
                    throw new Error('Marks Out Of must be greater than 0.');
                }

                if (!Number.isFinite(passMarkPercent) || passMarkPercent < 0 || passMarkPercent > 100) {
                    throw new Error('Pass Mark (%) must be between 0 and 100.');
                }

                const sb = this.sb();
                if (!sb) throw new Error('No database connection.');
                if (!this.lecturerUuid) {
                    throw new Error('Lecturer account could not be resolved.');
                }

                const schedule = this.kenyaSchedule(date, startTime, duration);

                const existing = this.exams.find(x =>
                    String(x.id) === String(this.editingExamId)
                );

                if (
                    existing &&
                    existing.created_by &&
                    String(existing.created_by) !== String(this.lecturerUuid)
                ) {
                    throw new Error('You can only edit your own assessment.');
                }

                const assignedClasses = selectedClasses
                    .map(c => c.name || c.id)
                    .filter(Boolean);

                const row = {
                    title,
                    exam_name: title,
                    exam_type: type,
                    is_main_exam: ['EXAM', 'END_TERM'].includes(String(type).trim().toUpperCase()),
                    exam_basis: basis,
                    exam_date: date,
                    exam_start_time: startTime,
                    start_time: schedule.start,
                    end_time: schedule.end,
                    marks_entry_deadline: deadline,
                    duration_minutes: duration,
                    target_program: program,
                    program_type: program,
                    block,
                    block_term: block,
                    intake_year: parseInt(intake, 10) || null,
                    intake_month: intakeMonth,
                    course_id: courseId,           // ✅ UUID or null
                    course_code: courseCode,       // ✅ "NCHSCH 313"
                    course_name: courseName,       // ✅ "Community Health Nursing"
                    marks_out_of: marksOutOf,
                    total_marks: marksOutOf,
                    MARKS: String(marksOutOf),
                    pass_mark: passMark,
                    min_fee_balance: minFeeBalance,
                    online_link: link,
                    exam_link: link,
                    description: venue ? 'Venue: ' + venue : null,
                    assigned_classes: assignedClasses,
                    status: this.dbStatus(status),
                    updated_at: new Date().toISOString()
                };

                const { data: updatedRows, error } = await sb
                    .from('exams')
                    .update(row)
                    .eq('id', this.editingExamId)
                    .eq('institution_id', this.institutionId)
                    .eq('created_by', this.lecturerUuid)
                    .select('id');

                if (error) throw error;

                if (!updatedRows || updatedRows.length === 0) {
                    throw new Error(
                        'No assessment was updated. Check that you created this assessment and that your lecturer account matches its created_by record. Database access may also be restricted by RLS.'
                    );
                }

                this.notify(
                    '✅ Assessment updated successfully.',
                    'success'
                );

                this.editingExamId = null;
                this.closeEditModal();

                if (btn) {
                    btn.innerHTML =
                        '<i class="fas fa-save"></i> Create Assessment';
                }

                const cancel = this.$('cancelExamEditButton');
                if (cancel) cancel.remove();

                this.resetForm(true);
                await this.loadExams();

            } catch (err) {
                console.error('update:', err);
                this.notify(
                    'Failed to update assessment: ' +
                    (err.message || err),
                    'error'
                );
            } finally {
                if (btn) {
                    btn.disabled = false;
                    if (!this.editingExamId) {
                        btn.innerHTML =
                            '<i class="fas fa-save"></i> Create Assessment';
                    } else {
                        btn.innerHTML = original;
                    }
                }

                this.isProcessing = false;
            }
        },

        // --------------------------------------------------------
        // DELETE
        // --------------------------------------------------------

        async del(id) {
            const ex = this.exams.find(x =>
                String(x.id) === String(id)
            );

            if (!ex) return;

            if (
                !this.lecturerUuid ||
                !ex.created_by ||
                String(ex.created_by) !== String(this.lecturerUuid)
            ) {
                this.notify(
                    'You can only delete assessments created by your lecturer account.',
                    'warning'
                );
                return;
            }

            const isPublished = String(ex.status || 'draft').toLowerCase() === 'published';
            const isApproved = String(ex.approval_status || 'pending').toLowerCase() === 'approved';
            if (isPublished || isApproved) {
                this.notify(
                    'Only your own assessments that are not yet published and not yet approved can be deleted.',
                    'warning'
                );
                return;
            }

            if (!confirm(
                'Delete "' +
                (ex.exam_name || ex.title || 'this assessment') +
                '"?'
            )) {
                return;
            }

            try {
                const sb = this.sb();

                if (!sb) {
                    throw new Error('No database connection.');
                }

                const { error } = await sb
                    .from('exams')
                    .delete()
                    .eq('id', id)
                    .eq('institution_id', this.institutionId)
                    .eq('created_by', this.lecturerUuid)
                    .or('status.is.null,status.neq.published')
                    .or('approval_status.is.null,approval_status.neq.approved');

                if (error) throw error;

                this.notify(
                    '✅ Assessment deleted.',
                    'success'
                );

                await this.loadExams();

            } catch (err) {
                console.error('delete:', err);

                this.notify(
                    'Failed to delete: ' +
                    err.message,
                    'error'
                );
            }
        },

        // --------------------------------------------------------
        // REFRESH
        // --------------------------------------------------------

        async refresh() {
            try {
                const before = this.exams.length;
                await this.loadExams();
                if (this.exams.length || before === 0) {
                    this.notify('Assessments refreshed.', 'success');
                }
            } catch (err) {
                console.error('refresh:', err);
                this.notify('Unable to refresh assessments: ' + (err.message || err), 'error');
            }
        },

        // --------------------------------------------------------
        // EXPORT
        // --------------------------------------------------------

        exportExams() {
            const list = this.filteredExams?.length
                ? this.filteredExams
                : this.exams;

            if (!list.length) {
                this.notify(
                    'Nothing to export.',
                    'warning'
                );
                return;
            }

            const rows = [[
                'Type',
                'Program',
                'Course / Unit',
                'Title',
                'Marks Out Of',
                'Pass Mark',
                'Date',
                'Time',
                'Duration',
                'Intake Year',
                'Intake Month',
                'Block / Term',
                'Status'
            ]];

            list.forEach(e => {
                rows.push([
                    this.typeLabel(e.exam_type),
                    e.target_program || '',
                    e.course_code || '',
                    e.exam_name || e.title || '',
                    e.marks_out_of ??
                        e.total_marks ??
                        e.MARKS ??
                        '',
                    e.pass_mark ?? '',
                    e.exam_date || '',
                    e.exam_start_time || '',
                    e.duration_minutes || '',
                    e.intake_year || '',
                    e.intake_month || '',
                    e.block_term || e.block || '',
                    this.normalizeStatus(e.status)
                ]);
            });

            const csv = rows.map(row =>
                row.map(value =>
                    '"' +
                    String(value ?? '')
                        .replace(/"/g, '""') +
                    '"'
                ).join(',')
            ).join('\n');

            const blob = new Blob(
                [csv],
                { type: 'text/csv;charset=utf-8;' }
            );

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');

            a.href = url;
            a.download =
                'lecturer_assessments_' +
                new Date().toISOString().split('T')[0] +
                '.csv';

            document.body.appendChild(a);
            a.click();
            a.remove();

            URL.revokeObjectURL(url);

            this.notify(
                '✅ Assessments exported.',
                'success'
            );
        },

        // --------------------------------------------------------
        // EMAIL
        // --------------------------------------------------------

        async getToken() {
            try {
                const sb = this.sb();

                const session =
                    await sb?.auth?.getSession?.();

                const token =
                    session?.data?.session?.access_token;

                if (token) return token;

            } catch (_) {}

            return null;
        },

        async sendEmailBatch(recipients, subject, html) {
            try {
                const token = await this.getToken();
                if (!token) return { success: false, error: 'An authenticated session is required to send email.' };
                if (!Array.isArray(recipients) || !recipients.length || recipients.length > 1000) {
                    return { success: false, error: 'Email batches must contain between 1 and 1000 recipients.' };
                }
                const response = await fetch(EDGE_FUNCTION_URL, {
                    method: 'POST',
                    headers: {
                        'Authorization': 'Bearer ' + token,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        recipients,
                        subject,
                        html,
                        from: FROM_ADDRESS
                    })
                });
                const json = await response.json().catch(() => ({}));
                return {
                    success: response.ok && json.success !== false,
                    acceptedCount: Number(json.acceptedCount || json.messageIds?.length || (response.ok ? recipients.length : 0)),
                    data: json,
                    error: response.ok && json.success !== false ? null : (json.error || json.message || 'Email provider rejected the batch.')
                };
            } catch (err) {
                console.error('sendEmailBatch:', err);
                return { success: false, error: err.message || 'Batch email request failed.' };
            }
        },

        async sendEmail(to, subject, html) {
            try {
                const token = await this.getToken();
                if (!token) return { success: false, error: 'An authenticated session is required to send email.' };

                const response = await fetch(
                    EDGE_FUNCTION_URL,
                    {
                        method: 'POST',
                        headers: {
                            'Authorization':
                                'Bearer ' + token,
                            'Content-Type':
                                'application/json'
                        },
                        body: JSON.stringify({
                            to,
                            subject,
                            html,
                            from: FROM_ADDRESS
                        })
                    }
                );

                const json =
                    await response.json()
                        .catch(() => ({}));

                return {
                    success: response.ok && json.success !== false,
                    data: json,
                    error: response.ok && json.success !== false ? null : (json.error || json.message || 'Email provider rejected the request.')
                };

            } catch (err) {
                console.error(
                    'sendEmail:',
                    err
                );

                return {
                    success: false,
                    error: err.message
                };
            }
        },

        buildStudentHtml(ex) {
            const date =
                ex.exam_date
                    ? new Date(
                        ex.exam_date
                    ).toLocaleDateString(
                        'en-KE',
                        {
                            timeZone: 'Africa/Nairobi',
                            weekday: 'long',
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric'
                        }
                    )
                    : 'TBD';

            const type =
                this.typeLabel(ex.exam_type);

            return (
                '<!doctype html>' +
                '<html><body style="font-family:Inter,Arial,sans-serif;background:#f0f4f8;padding:30px;">' +

                '<div style="max-width:600px;margin:auto;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 10px 40px rgba(10,61,98,.15);">' +

                '<div style="background:linear-gradient(135deg,#0A3D62,#1a5276);padding:32px;color:#fff;text-align:center;">' +
                '<div style="font-size:40px;">📝</div>' +
                '<h1 style="margin:6px 0;font-size:22px;">New ' +
                this.esc(type) +
                ' Posted</h1>' +
                '<p style="margin:6px 0;opacity:.85;font-size:13px;">Campus Nexus · Institution Assessment Notification</p>' +
                '</div>' +

                '<div style="padding:28px 32px;">' +

                '<p>Dear Student,</p>' +

                '<p>A new assessment has been submitted for your programme and is awaiting institutional approval. You will be able to access it through the student portal once it is approved and published.</p>' +

                '<table style="width:100%;border-collapse:collapse;font-size:14px;background:#f8fafc;">' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Title</td>' +
                '<td style="padding:8px 14px;font-weight:600;color:#0A3D62;">' +
                this.esc(ex.title || ex.exam_name) +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Program</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                this.esc(ex.target_program) +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Unit</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                this.esc(ex.course_code || 'N/A') +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Block</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                this.esc(ex.block_term || ex.block || 'N/A') +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Date</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                date +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Time</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                this.esc(ex.exam_start_time || 'TBD') +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Duration</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                this.esc(ex.duration_minutes || 'N/A') +
                ' minutes</td></tr>' +

                '</table>' +

                '<p style="text-align:center;margin-top:24px;">' +
                '<a href="https://campusnexus.co.ke/student" style="background:#0A3D62;color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:600;">Access Student Portal</a>' +
                '</p>' +

                '<p style="color:#94a3b8;font-size:12px;margin-top:20px;">This is an automated Campus Nexus notification.</p>' +

                '</div></div></body></html>'
            );
        },

        buildLecturerHtml(ex, prof) {
            const date =
                ex.exam_date
                    ? new Date(
                        ex.exam_date
                    ).toLocaleDateString(
                        'en-KE',
                        {
                            weekday: 'long',
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric'
                        }
                    )
                    : 'TBD';

            return (
                '<!doctype html>' +
                '<html><body style="font-family:Inter,Arial,sans-serif;background:#f0f4f8;padding:30px;">' +

                '<div style="max-width:600px;margin:auto;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 10px 40px rgba(76,29,149,.15);">' +

                '<div style="background:linear-gradient(135deg,#4C1D95,#6d28d9);padding:26px;color:#fff;">' +
                '<h1 style="margin:0;font-size:20px;">✅ Assessment Submitted</h1>' +
                '<p style="margin:6px 0 0;opacity:.9;font-size:13px;">Awaiting admin approval.</p>' +
                '</div>' +

                '<div style="padding:24px 28px;">' +

                '<p>Hi ' +
                this.esc(prof.full_name || 'Lecturer') +
                ',</p>' +

                '<p>Your assessment has been created and submitted for approval.</p>' +

                '<table style="width:100%;border-collapse:collapse;font-size:14px;background:#f8fafc;">' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Title</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                this.esc(ex.title) +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Program</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                this.esc(ex.target_program) +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Unit</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                this.esc(ex.course_code || 'N/A') +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Date</td>' +
                '<td style="padding:8px 14px;font-weight:600;">' +
                date +
                '</td></tr>' +

                '<tr><td style="padding:8px 14px;color:#64748B;">Approval</td>' +
                '<td style="padding:8px 14px;font-weight:600;color:#92400e;">⏳ Pending</td></tr>' +

                '</table>' +

                '<p style="color:#94a3b8;font-size:12px;margin-top:18px;">You will be notified when the assessment is approved or rejected.</p>' +

                '</div></div></body></html>'
            );
        },

        async notifyByEmail(ex) {
            const target = this.value(['exam_notify_target']) || 'all';
            const students = await this.getNotificationStudents(target, ex);
            if (!students.length) {
                throw new Error('No approved students match the selected institution, programme, intake and block. No emails were sent.');
            }

            const recipients = [...new Set(students
                .map(student => String(student.email || '').trim().toLowerCase())
                .filter(Boolean))];
            const noEmail = students.length - recipients.length;
            const html = this.buildStudentHtml(ex);
            const subject = '📝 New ' + this.typeLabel(ex.exam_type) + ': ' + (ex.title || ex.exam_name);
            let queued = 0;
            const failures = [];

            for (let offset = 0; offset < recipients.length; offset += 1000) {
                const batch = recipients.slice(offset, offset + 1000);
                const result = await this.sendEmailBatch(batch, subject, html);
                if (result.success) {
                    queued += Math.min(batch.length, result.acceptedCount || batch.length);
                } else {
                    batch.forEach(email => failures.push({ email, error: result.error || 'Batch delivery failed' }));
                }
            }

            const summary = { total: students.length, queued, failed: failures.length, noEmail, failures };
            console.log('Campus Nexus student notification summary:', summary);

            const profile = this.profile();
            if (profile.email) {
                const lecturerCopy = await this.sendEmail(
                    profile.email,
                    '✅ Submitted: ' + (ex.title || ex.exam_name),
                    this.buildLecturerHtml(ex, profile)
                );
                summary.lecturerCopySent = !!lecturerCopy.success;
            }
            return summary;
        },

        // --------------------------------------------------------
        // BINDINGS
        // --------------------------------------------------------

        bind() {
            if (this._bound) return;

            this._bound = true;

            const form =
                this.$('addExamForm');

            if (form) {
                form.addEventListener(
                    'submit',
                    e => this.create(e)
                );

                form.addEventListener(
                    'reset',
                    () => {
                        setTimeout(
                            () => this.resetForm(false),
                            0
                        );
                    }
                );
            }

            const search =
                this.firstEl([
                    'examSearch',
                    'exam-search'
                ]);

            if (search) {
                let timer;

                search.addEventListener(
                    'input',
                    () => {
                        clearTimeout(timer);

                        timer = setTimeout(
                            () => this.filter(),
                            200
                        );
                    }
                );
            }

            [
                'examFilterProgram',
                'exam_filter_program',
                'examFilterStatus',
                'exam_filter_status',
                'examFilterIntakeMonth',
                'exam_filter_intake_month'
            ].forEach(id => {
                const el = this.$(id);

                if (el && el.dataset.examFilterBound !== '1') {
                    el.dataset.examFilterBound = '1';

                    el.addEventListener(
                        'change',
                        () => this.filter()
                    );
                }
            });

            const notifyTarget =
                this.$('exam_notify_target');

            if (notifyTarget) {
                notifyTarget.addEventListener(
                    'change',
                    async () => {
                        this.updateNotificationTargetVisibility();
                        await this.updateStudentCount();
                    }
                );
            }

            const studentSearch =
                this.$('exam_student_search');

            if (studentSearch) {
                studentSearch.addEventListener(
                    'keydown',
                    e => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            this.searchStudentsForNotification();
                        }
                    }
                );
            }

            this.bindCourseSearch();
        }
    };

    // ------------------------------------------------------------
    // GLOBAL FUNCTIONS
    // ------------------------------------------------------------

    window.LecturerExams = LecturerExams;

    window.filterExams =
        () => LecturerExams.filter();

    window.filterExamsTable =
        () => LecturerExams.filter();

    window.loadExams =
        () => LecturerExams.loadExams();

    window.editExam =
        id => LecturerExams.edit(id);

    window.deleteExam =
        id => LecturerExams.del(id);

    window.refreshExams =
        () => LecturerExams.refresh();

    window.exportExams =
        () => LecturerExams.exportExams();

    window.handleAddExam =
        e => LecturerExams.create(e);

    window.searchStudentsForNotification =
        () => LecturerExams.searchStudentsForNotification();

    window.searchCoursesForExam =
        value => LecturerExams.searchCourses(value);

    window.showCourseDropdown =
        () => LecturerExams.searchCourses('');

    window.clearSelectedCourse =
        () => LecturerExams.clearSelectedCourse();

    // ------------------------------------------------------------
    // AUTO INIT
    // ------------------------------------------------------------

    function boot() {
        if (window.__lecturerExamsBooted) return;

        window.__lecturerExamsBooted = true;

        setTimeout(
            () => LecturerExams.init(),
            500
        );
    }

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            boot
        );
    } else {
        boot();
    }

    console.log(
        '✅ LecturerExams loaded — Super Admin aligned version'
    );

})();
