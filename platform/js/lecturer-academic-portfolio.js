// ============================================================
// ACADEMIC PORTFOLIO MODULE - Fixed Authentication
// ============================================================
// File: js/lecturer-academic-portfolio.js
// ============================================================

const AcademicPortfolio = {
    currentTab: 'dashboard',
    currentCourse: null,
    currentScheme: null,
    lecturerId: null,
    lecturerUuid: null,
    assignedUnits: [],
    initialized: false,
    data: {
        schemes: [],
        lessonPlans: [],
        allocations: [],
        materials: [],
        logs: []
    },
    
    // ============================================================
    // INITIALIZATION
    // ============================================================
    async init() {
        if (this.initialized) return true;
        if (this._initPromise) return this._initPromise;

        this._initPromise = (async () => {
            console.log('📁 Academic Portfolio initializing...');
            const db = window.lecturerDB;
            if (!db) throw new Error('The lecturer database module has not loaded yet.');

            // Use the portal's single shared Supabase client and wait for its
            // initialization. Do not race a second client or the session restore.
            if (!db.supabase || !db.isInitialized) await db.initialize();
            const supabase = db.supabase;
            if (!supabase) throw new Error('The lecturer database connection is unavailable.');

            let sessionResult = await supabase.auth.getSession();
            if (sessionResult.error) throw sessionResult.error;
            let user = sessionResult.data?.session?.user || null;

            // Mobile Safari/PWA can finish restoring persisted auth just after
            // DOMContentLoaded. Give the shared client a short bounded retry.
            for (let attempt = 0; !user && attempt < 4; attempt++) {
                await new Promise(resolve => setTimeout(resolve, 350));
                sessionResult = await supabase.auth.getSession();
                if (sessionResult.error) throw sessionResult.error;
                user = sessionResult.data?.session?.user || null;
            }
            if (!user?.id) {
                this.showLoginMessage('Your lecturer session is not available. Please sign in to the lecturer portal, then retry.');
                return false;
            }

            db.currentUserId = user.id;
            if (!db.getCurrentUserProfile?.()) await db.checkAuth?.();
            const institutionId = await db.ensureCurrentInstitutionContext?.();
            if (!institutionId) {
                this.showLoginMessage('Your session is active, but your institution profile could not be resolved. Please contact your institution administrator.');
                return false;
            }

            await this.resolveLecturerId();
            if (!this.lecturerId) {
                this.showLoginMessage('Your lecturer account is signed in, but its teaching assignment could not be resolved. Ask the institution administrator to check your lecturer assignment.');
                return false;
            }

            this.setupNavigation();
            this.setupEventListeners();
            await this.loadDashboard();
            this.initialized = true;
            console.log('✅ Academic Portfolio initialized successfully for authenticated lecturer.');
            return true;
        })().catch(error => {
            console.error('[Academic Portfolio] Initialization failed:', error);
            this.showLoginMessage('Academic Portfolio could not initialize: ' + (error?.message || 'Please retry.'));
            return false;
        }).finally(() => {
            this._initPromise = null;
        });

        return this._initPromise;
    },
    
    // ============================================================
    // RESOLVE LECTURER ID - SAME AS LecturerExams
    // ============================================================
    async resolveLecturerId() {
        const db = window.lecturerDB;
        const supabase = db?.supabase;
        if (!supabase) throw new Error('Supabase client is unavailable.');

        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        const authId = authData?.user?.id;
        if (!authId) throw new Error('Authenticated lecturer session is unavailable.');

        // Match the Lecturer Dashboard: lecturer_subject_assignments.lecturer_id
        // stores the authenticated user's UUID, not staff_records.id / assignment_id.
        const { data: identity, error } = await supabase.rpc('current_lecturer_staff_assignment_identity');
        if (error) throw error;
        if (!identity?.id || String(identity.id) !== String(authId) || !identity.assignment_id) {
            throw new Error('The signed-in lecturer has no verified staff-record assignment. Ask the institution administrator to check the lecturer assignment.');
        }

        const institutionId = String(
            await db.ensureCurrentInstitutionContext?.() ||
            db.getCurrentUserProfile?.()?.institution_id ||
            window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || ''
        ).trim();
        if (!institutionId) throw new Error('Your institution context could not be resolved.');

        const profile = db.getCurrentUserProfile?.() || {};
        this.lecturerUuid = authId;
        // lecturer_subject_assignments.lecturer_id references the staff-record
        // assignment ID. Keep auth UUID separately for auth/RLS-owned records.
        this.lecturerId = String(identity.assignment_id).trim();
        this.lecturerAssignmentId = this.lecturerId;
        this.institutionId = institutionId;
        this.currentProgram = String(window.CURRENT_PROGRAM || profile.program || identity.program || 'KRCHN').trim();
        window.CORRECT_LECTURER_ID = this.lecturerId;
        await this.loadAssignedUnits();
        return this.lecturerId;
    },

    // ============================================================
    // LOAD ASSIGNED UNITS
    // ============================================================
    async loadAssignedUnits() {
        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) {
                console.warn('⚠️ Supabase not available');
                return;
            }
            
            const profile = window.lecturerDB?.getCurrentUserProfile();
            if (!profile) {
                console.warn('⚠️ No lecturer profile found');
                return;
            }
            
            const fullName = profile.full_name;
            console.log('🔍 Loading assigned units for academic portfolio:', fullName);
            
            const institutionId = String(this.institutionId || await window.lecturerDB?.ensureCurrentInstitutionContext?.() || '').trim();
            if (!institutionId) throw new Error('Institution context is unavailable.');

            const { data: assignments, error } = await supabase
                .from('lecturer_subject_assignments')
                .select('id, subject_name, subject_code, block, program, academic_year, lecturer_id, institution_id')
                .eq('lecturer_id', String(this.lecturerId))
                .eq('institution_id', institutionId);
            
            if (error) {
                console.error('❌ Error loading assigned units:', error);
                this.assignedUnits = [];
                return;
            }
            
            // Match the Lecturer Dashboard's programme normalization, including
            // common KRCHN/Nursing labels without dropping valid allocations.
            const normalizeProgram = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
            const program = normalizeProgram(this.currentProgram || window.CURRENT_PROGRAM || profile.program || 'KRCHN');
            const nursingAliases = new Set(['krchn', 'nursing', 'nursingprogram', 'nursingprogramme', 'krchnnursing', 'kenyaregisteredcommunityhealthnursing']);
            this.assignedUnits = (assignments || []).filter(unit => {
                const candidate = normalizeProgram(unit.program);
                if (!program || !candidate || candidate === program || candidate.includes(program) || program.includes(candidate)) return true;
                return program === 'krchn' ? nursingAliases.has(candidate) : false;
            });
            
            console.log(`📚 Loaded ${this.assignedUnits.length} assigned units:`, 
                this.assignedUnits.map(u => `${u.subject_name} (${u.lecturer_id})`));
            
        } catch (error) {
            console.error('❌ Failed to load assigned units:', error);
            this.assignedUnits = [];
        }
    },
    
    showLoginMessage(message) {
        const container = document.getElementById('ap-content');
        if (!container) return;
        const safeMessage = String(message || 'Your lecturer session could not be verified. Please sign in again or retry.');
        container.innerHTML = `
            <div class="ap-auth-state" role="status" aria-live="polite" style="text-align:center;padding:48px 20px;color:#64748b;">
                <i class="fas fa-shield-halved" style="font-size:38px;color:#d97706;"></i>
                <h3 style="color:#17213e;margin:14px 0 8px;">Academic Portfolio Access</h3>
                <p style="max-width:620px;margin:0 auto;line-height:1.6;">${safeMessage.replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]))}</p>
                <button type="button" onclick="AcademicPortfolio.init()" style="margin-top:18px;background:#4C1D95;color:white;border:0;padding:10px 24px;border-radius:8px;cursor:pointer;font-weight:700;">
                    <i class="fas fa-rotate"></i> Retry Portfolio
                </button>
            </div>`;
    },
    
    // ============================================================
    // NAVIGATION
    // ============================================================
    setupNavigation() {
        document.querySelectorAll('[data-tab="academic-portfolio"]').forEach(el => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                if (typeof window.showTab === 'function') {
                    window.showTab('academic-portfolio');
                }
                this.loadDashboard();
            });
        });
    },
    
    setupEventListeners() {
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'p') {
                e.preventDefault();
                this.loadDashboard();
            }
        });
    },
    
    // ============================================================
    // UTILITY METHODS
    // ============================================================
    getCurrentAcademicYear() {
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth();
        if (month < 6) {
            return `${year - 1}/${year}`;
        }
        return `${year}/${year + 1}`;
    },
    
    // ============================================================
    // TAB SWITCHING
    // ============================================================
    async switchTab(tab) {
        const legacyGroups = {
            'course-allocation':'teaching','scheme-of-work':'teaching','lesson-plans':'teaching',
            'teaching-documents':'teaching','teaching-log':'teaching','materials':'teaching',
            'clinical':'teaching','reflections':'teaching',
            'exams':'assessments','evaluations':'assessments','marks-entry':'assessments','report-generator':'reports'
        };
        if (legacyGroups[tab]) return this.openModule(tab);

        const allowed = ['dashboard','teaching','assessments','records-submissions','analysis','reports'];
        if (!allowed.includes(tab)) tab = 'dashboard';
        console.log('🔄 Switching to Academic Portfolio section:', tab);
        this.restoreMountedSection();
        this.currentTab = tab;

        document.querySelectorAll('#ap-content .ap-modern-tab').forEach(btn => {
            const active = btn.dataset.apTab === tab;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-current', active ? 'page' : 'false');
        });

        const container = document.getElementById('ap-content');
        if (!container) return;
        const loaders = {
            'dashboard': () => this.loadDashboard(),
            'teaching': () => this.renderGroupLanding('teaching'),
            'assessments': () => this.renderGroupLanding('assessments'),
            'records-submissions': () => window.LecturerAcademicRecords?.open?.(),
            'analysis': () => this.loadAnalysis(),
            'reports': () => this.loadReports()
        };
        if (tab !== 'dashboard') {
            container.innerHTML = '<div class="ap-module-loading"><i class="fas fa-spinner fa-spin"></i><span>Opening workspace…</span></div>';
        }
        try {
            await loaders[tab]();
            if ((tab === 'records-submissions') && !container.innerHTML.trim()) {
                container.innerHTML = '<div class="ap-module-error">Records workspace could not be opened. Please refresh and try again.</div>';
            }
        } catch (error) {
            console.error('Academic Portfolio section failed:', tab, error);
            container.innerHTML = '<div class="ap-module-error"><i class="fas fa-triangle-exclamation"></i><h3>Could not open this section</h3><p>' +
                String(error.message || error).replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch])) +
                '</p><button type="button" onclick="AcademicPortfolio.switchTab(\'' + tab + '\')">Try again</button></div>';
        }
    },

    renderGroupLanding(group) {
        const container = document.getElementById('ap-content');
        if (!container) return;
        const groups = {
            teaching: {
                title: 'Teaching workspace',
                description: 'Plan, deliver and document teaching activities for your assigned units.',
                items: [
                    ['course-allocation','Unit Allocation','fa-book-open','View assigned units and teaching allocations'],
                    ['scheme-of-work','Schemes of Work','fa-calendar-check','Prepare and maintain schemes of work'],
                    ['lesson-plans','Lesson Plans','fa-file-lines','Create and manage lesson plans'],
                    ['teaching-documents','Teaching Documents','fa-cloud-arrow-up','Submit teaching preparation and delivery evidence'],
                    ['teaching-log','Teaching Log','fa-clipboard-list','Record teaching activities and reflections'],
                    ['materials','Teaching Materials','fa-photo-film','Manage learning and teaching materials'],
                    ['clinical','Clinical Supervision','fa-stethoscope','Document clinical teaching and supervision'],
                    ['reflections','Teaching Reflections','fa-lightbulb','Maintain reflective teaching records']
                ]
            },
            assessments: {
                title: 'Assessment workspace',
                description: 'Manage continuous assessments, examinations and learner evaluation records.',
                items: [
                    ['assessments','Assessments & Examinations','fa-list-check','Create and manage examinations, CATs and assessment schedules'],
                    ['marks-entry','Marks Entry','fa-pen-to-square','Enter, review and submit marks for assigned units'],
                    ['evaluations','Student Evaluations','fa-user-check','Review student evaluation records']
                ]
            }
        };
        const config = groups[group];
        if (!config) return;
        container.innerHTML = `
          <section class="ap-group-workspace">
            <header class="ap-group-heading"><div><h2>${config.title}</h2><p>${config.description}</p></div></header>
            <div class="ap-group-grid">
              ${config.items.map(item => `
                <button type="button" class="ap-group-card" data-ap-module="${item[0]}">
                  <span class="ap-group-icon"><i class="fas ${item[2]}"></i></span>
                  <span class="ap-group-copy"><strong>${item[1]}</strong><small>${item[3]}</small></span>
                  <i class="fas fa-arrow-right ap-group-arrow"></i>
                </button>`).join('')}
            </div>
          </section>
          <style>
            .ap-group-heading{margin:2px 0 18px}.ap-group-heading h2{margin:0;color:#14213d;font-size:22px;font-weight:850}.ap-group-heading p{margin:6px 0 0;color:#64748b;font-size:15px}
            .ap-group-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
            .ap-group-card{display:flex;align-items:center;gap:13px;min-width:0;text-align:left;padding:17px;border:1px solid #e1e7f0;border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 3px 12px rgba(15,23,42,.035);transition:transform .16s,border-color .16s,box-shadow .16s}
            .ap-group-card:hover{transform:translateY(-2px);border-color:#b9a9ed;box-shadow:0 9px 22px rgba(51,35,105,.08)}
            .ap-group-icon{width:44px;height:44px;flex:0 0 44px;display:grid;place-items:center;border-radius:12px;background:#f0ebff;color:#5b35b1;font-size:18px}
            .ap-group-copy{display:flex;flex-direction:column;gap:4px;min-width:0}.ap-group-copy strong{color:#17213e;font-size:15px}.ap-group-copy small{color:#64748b;font-size:13.5px;line-height:1.45}
            .ap-group-arrow{margin-left:auto;color:#94a3b8;font-size:14.5px}
            @media(max-width:620px){.ap-group-grid{grid-template-columns:1fr}.ap-group-card{padding:14px}}
          </style>`;
    },

    async openModule(tab) {
        // Always return a previously mounted legacy section to its original page location
        // before another workspace replaces the portfolio content.
        this.restoreMountedSection();
        const groups = {
            'course-allocation':'teaching','scheme-of-work':'teaching','lesson-plans':'teaching',
            'teaching-documents':'teaching','teaching-log':'teaching','materials':'teaching',
            'clinical':'teaching','reflections':'teaching',
            'assessments':'assessments','exams':'assessments','evaluations':'assessments','marks-entry':'assessments','report-generator':'reports'
        };
        const group = groups[tab] || 'teaching';
        this.currentTab = group;
        document.querySelectorAll('#ap-content .ap-modern-tab').forEach(btn => {
            const active = btn.dataset.apTab === group;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-current', active ? 'page' : 'false');
        });
        const loaders = {
            'course-allocation': () => this.loadCourseAllocation(),
            'scheme-of-work': () => window.TeachingDocumentsSubmission?.open?.('scheme_of_work'),
            'lesson-plans': () => window.TeachingDocumentsSubmission?.open?.('lesson_plan'),
            'teaching-documents': () => window.TeachingDocumentsSubmission?.open?.(),
            'teaching-log': () => window.TeachingDocumentsSubmission?.open?.('record_of_work'),
            'materials': () => window.TeachingDocumentsSubmission?.open?.('instructional_materials'),
            'assessments': () => this.mountExistingSection('cats-content', 'Assessment & Examination Management'),
            'exams': () => this.mountExistingSection('cats-content', 'Assessment & Examination Management'),
            'marks-entry': () => this.mountExistingSection('marks-management-content', 'Marks Entry & Submission'),
            'report-generator': async () => {
                this.mountExistingSection('reports-content', 'Academic Report Generator');
                if (typeof window.LecturerReports?.init !== 'function') {
                    throw new Error('The Lecturer Reports module has not loaded. Refresh the lecturer portal and try again.');
                }
                // The reports module also initializes at portal startup, while its
                // section is hidden. Re-run its refresh path after mounting so unit
                // selectors, submission history and report controls bind to the
                // visible workspace and current lecturer session.
                await window.LecturerReports.init();
            },
            'clinical': () => window.TeachingDocumentsSubmission?.open?.('clinical_supervision_report'),
            'evaluations': () => window.TeachingDocumentsSubmission?.open?.('course_evaluation_report'),
            'reflections': () => window.TeachingDocumentsSubmission?.open?.('lecturer_self_evaluation')
        };
        const container = document.getElementById('ap-content');
        if (!container || !loaders[tab]) return;
        container.innerHTML = '<div class="ap-module-loading"><i class="fas fa-spinner fa-spin"></i><span>Opening ' + tab.replace(/-/g,' ') + '…</span></div>';
        try {
            await loaders[tab]();
            if (container.innerHTML.trim()) this.wrapModuleWorkspace(tab);
        } catch (error) {
            console.error('Academic Portfolio module failed:', tab, error);
            container.innerHTML = '<div class="ap-module-error"><h3>Could not open this section</h3><p>' +
                String(error.message || error).replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch])) +
                '</p><button type="button" onclick="AcademicPortfolio.openModule(\'' + tab + '\')">Try again</button></div>';
        }
    },

    mountExistingSection(sectionId, title) {
        const container = document.getElementById('ap-content');
        const section = document.getElementById(sectionId);
        if (!container || !section) {
            throw new Error('The existing ' + title + ' module could not be found on this page.');
        }
        this.restoreMountedSection();
        this._mountedPortfolioSection = {
            section,
            parent: section.parentNode,
            nextSibling: section.nextSibling,
            originalDisplay: section.style.display
        };
        const host = document.createElement('div');
        host.className = 'ap-existing-module-host';
        host.style.cssText = 'width:100%;min-width:0;';
        container.innerHTML = '';
        container.appendChild(host);
        section.classList.remove('tab-content');
        section.style.display = 'block';
        section.style.animation = 'none';
        host.appendChild(section);

        // Build the shell with DOM nodes so the original module, IDs and listeners survive.
        const workspace = document.createElement('div');
        workspace.className = 'ap-module-workspace';
        workspace.style.cssText = 'max-width:1500px;margin:0 auto;color:#17213e;';
        const heading = document.createElement('header');
        heading.className = 'ap-module-heading';
        heading.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 18px;margin-bottom:14px;background:linear-gradient(120deg,#f6f4ff,#fff 65%);border:1px solid #e3def6;border-radius:14px;';
        const copy = document.createElement('div');
        const h = document.createElement('h2');
        h.textContent = title;
        h.style.cssText = 'margin:0;font-size:20px;color:#17213e;font-weight:800;';
        const sub = document.createElement('p');
        sub.textContent = 'Academic Portfolio · ' + this.getCurrentAcademicYear();
        sub.style.cssText = 'margin:5px 0 0;color:#64748b;font-size:14.5px;';
        copy.append(h, sub);
        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'ap-module-back';
        back.dataset.apTab = title === 'Academic Report Generator' ? 'reports' : 'assessments';
        back.innerHTML = '<i class="fas fa-arrow-left"></i> Back to workspace';
        back.style.cssText = 'border:1px solid #d9d2f5;background:#fff;color:#4f25ad;border-radius:9px;padding:9px 13px;font-weight:800;cursor:pointer;';
        heading.append(copy, back);
        const body = document.createElement('section');
        body.className = 'ap-module-body';
        body.dataset.module = sectionId;
        body.style.cssText = 'min-width:0;background:#fff;border:1px solid #e2e8f0;border-radius:15px;padding:clamp(12px,2vw,22px);box-shadow:0 3px 14px rgba(15,23,42,.035);overflow-x:auto;';
        const polish = document.createElement('style');
        polish.textContent = `
          .ap-module-body{font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#172033}
          .ap-module-body #cats-content,.ap-module-body #marks-management-content,.ap-module-body #reports-content{width:100%;min-width:0}
          .ap-module-body #cats-content>div,.ap-module-body #marks-management-content>div{max-width:100%}
          .ap-module-body #cats-content [style*="border-radius"],.ap-module-body #marks-management-content [style*="border-radius"]{border-radius:14px!important}
          .ap-module-body #cats-content [style*="box-shadow"],.ap-module-body #marks-management-content [style*="box-shadow"]{box-shadow:0 5px 20px rgba(15,23,42,.055)!important}
          .ap-module-body #cats-content button,.ap-module-body #marks-management-content button,.ap-module-body #reports-content button{min-height:38px;transition:transform .18s ease,box-shadow .18s ease,filter .18s ease}
          .ap-module-body #cats-content button:hover,.ap-module-body #marks-management-content button:hover,.ap-module-body #reports-content button:hover{filter:brightness(.97);box-shadow:0 5px 15px rgba(15,23,42,.10)}
          .ap-module-body #cats-content input,.ap-module-body #cats-content select,.ap-module-body #cats-content textarea,.ap-module-body #marks-management-content input,.ap-module-body #marks-management-content select,.ap-module-body #marks-management-content textarea{max-width:100%;min-height:42px;border-radius:10px!important;border:1px solid #d8e1ec!important;padding:9px 11px!important;font:inherit;box-sizing:border-box}
          .ap-module-body #cats-content input:focus,.ap-module-body #cats-content select:focus,.ap-module-body #cats-content textarea:focus,.ap-module-body #marks-management-content input:focus,.ap-module-body #marks-management-content select:focus,.ap-module-body #marks-management-content textarea:focus{outline:none;border-color:#7653c7!important;box-shadow:0 0 0 3px rgba(118,83,199,.12)!important}
          .ap-module-body #cats-content table,.ap-module-body #marks-management-content table,.ap-module-body #reports-content table{border-collapse:separate;border-spacing:0;width:100%;max-width:100%}
          .ap-module-body #cats-content th,.ap-module-body #marks-management-content th,.ap-module-body #reports-content th{position:sticky;top:0;z-index:1;background:#f5f7fb!important;color:#475569!important;font-size:13.5px;letter-spacing:.035em;text-transform:uppercase}
          .ap-module-body #cats-content td,.ap-module-body #cats-content th,.ap-module-body #marks-management-content td,.ap-module-body #marks-management-content th,.ap-module-body #reports-content td,.ap-module-body #reports-content th{padding:11px 12px}
          .ap-module-body #cats-content tr:hover td,.ap-module-body #marks-management-content tr:hover td,.ap-module-body #reports-content tr:hover td{background:#fafbff}
          .ap-module-body #marks-management-content .marks-system-header{padding:20px;border:1px solid #e5eaf2;border-radius:16px;background:linear-gradient(135deg,#fff,#f7f8ff);margin-bottom:16px}
          .ap-module-body #marks-management-content .marks-system-header h2{font-size:clamp(21px,2.5vw,27px);font-weight:800;color:#172554}
          .ap-module-body #reports-content .lr-wrap{max-width:none}
          .ap-module-body #reports-content .lr-stats{grid-template-columns:repeat(auto-fit,minmax(145px,1fr))}
          .ap-module-body #reports-content .lr-form-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))}
          .ap-module-body #reports-content .lr-options{grid-template-columns:repeat(auto-fit,minmax(125px,1fr))}
          @media(max-width:700px){
            .ap-module-body{padding:10px!important;border-radius:12px}
            .ap-module-body #cats-content>div[style*="display:flex"],.ap-module-body #marks-management-content .marks-system-header{gap:12px}
            .ap-module-body #cats-content table,.ap-module-body #marks-management-content table,.ap-module-body #reports-content table{min-width:680px}
            .ap-module-body #cats-content [style*="min-width:1250px"]{min-width:850px!important}
            .ap-module-body #reports-content .lr-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
          }
          @media(prefers-reduced-motion:reduce){.ap-module-body *{transition:none!important;scroll-behavior:auto!important}}
        `;
        body.appendChild(polish);
        body.appendChild(host);
        workspace.append(heading, body);
        container.replaceChildren(workspace);
    },

    restoreMountedSection() {
        const mounted = this._mountedPortfolioSection;
        if (!mounted) return;
        const {section, parent, nextSibling, originalDisplay} = mounted;
        if (parent) {
            if (nextSibling && nextSibling.parentNode === parent) parent.insertBefore(section, nextSibling);
            else parent.appendChild(section);
        }
        section.classList.add('tab-content');
        section.style.display = originalDisplay || 'none';
        section.style.animation = '';
        this._mountedPortfolioSection = null;
    },

    wrapModuleWorkspace(tab) {
        const container = document.getElementById('ap-content');
        if (!container || container.querySelector('.ap-module-workspace')) return;
        const labels = {
            'course-allocation':'Unit Allocation','scheme-of-work':'Teaching Plan','lesson-plans':'Lesson Plans','marks-entry':'Marks Entry & Submission',
            'teaching-log':'Teaching Log','materials':'Teaching Materials','assessments':'Assessments',
            'exams':'Examinations','analysis':'Performance Analysis','clinical':'Clinical Supervision',
            'evaluations':'Student Evaluations','reflections':'Teaching Reflections',
            'reports':'Reports & Records','records-submissions':'Academic Records'
        };
        const title = labels[tab] || 'Academic Workspace';
        const existing = container.innerHTML;
        container.innerHTML = `
          <style id="ap-module-workspace-style">
            .ap-module-loading,.ap-module-error{padding:38px 18px;text-align:center;color:#64748b;background:#fff;border:1px solid #e2e8f0;border-radius:16px}
            .ap-module-loading i,.ap-module-error>i{font-size:24px;color:#6335bd;margin-right:9px}
            .ap-module-error h3{color:#17213e}.ap-module-error button{background:#4f25ad;color:white;border:0;border-radius:9px;padding:10px 16px;font-weight:700}
            .ap-module-workspace{max-width:1500px;margin:0 auto;color:#17213e}
            .ap-module-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 18px;margin-bottom:14px;background:linear-gradient(120deg,#f6f4ff,#fff 65%);border:1px solid #e3def6;border-radius:14px}
            .ap-module-heading h2{margin:0;font-size:20px;color:#17213e;font-weight:800}.ap-module-heading p{margin:5px 0 0;color:#64748b;font-size:14.5px}
            .ap-module-back{border:1px solid #d9d2f5;background:#fff;color:#4f25ad;border-radius:9px;padding:9px 13px;font-weight:800;cursor:pointer}
            .ap-module-body{min-width:0;background:#fff;border:1px solid #e2e8f0;border-radius:15px;padding:clamp(12px,2vw,22px);box-shadow:0 3px 14px rgba(15,23,42,.035);overflow-x:auto}
            @media(max-width:600px){.ap-module-heading{padding:13px}.ap-module-heading h2{font-size:18px}.ap-module-body{padding:10px}}
          </style>
          <div class="ap-module-workspace">
            <header class="ap-module-heading"><div><h2>${title}</h2><p>Academic Portfolio · ${this.getCurrentAcademicYear()}</p></div><button class="ap-module-back" type="button" data-ap-tab="${(['assessments','exams','evaluations','marks-entry'].includes(tab) ? 'assessments' : 'teaching')}"><i class="fas fa-arrow-left"></i> Back to workspace</button></header>
            <section class="ap-module-body">${existing}</section>
          </div>`;
    },

    // ============================================================
    // REFRESH
    // ============================================================
    refresh() {
        console.log('🔄 Refreshing Academic Portfolio...');
        this.switchTab(this.currentTab);
    },
    
    // ============================================================
    // DASHBOARD - FIXED with proper authentication
    // ============================================================
    async refresh() {
        this.initialized = false;
        this.lecturerId = null;
        this.lecturerUuid = null;
        this.assignedUnits = [];
        return this.init();
    },

    async loadDashboard() {
        const container = document.getElementById('ap-content');
        if (!container) {
            console.warn('⚠️ ap-content container not found');
            return;
        }
        
        // Check if we have a lecturer ID
        if (!this.lecturerId) {
            this.showLoginMessage();
            return;
        }
        
        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) {
                throw new Error('Database connection not available');
            }
            
            // Get lecturer's subject assignments
            const institutionId = String(this.institutionId || await window.lecturerDB?.ensureCurrentInstitutionContext?.() || '').trim();
            if (!institutionId) throw new Error('Institution context is unavailable; refusing to load unscoped academic assignments.');

            const { data: assignments, error: assignError } = await supabase
                .from('lecturer_subject_assignments')
                .select('id, lecturer_id, institution_id, subject_name, subject_code, block, program, academic_year')
                .eq('lecturer_id', this.lecturerId)
                .eq('institution_id', institutionId);

            if (assignError) throw assignError;
            
            // Get statistics
            const stats = await this.getPortfolioStats(supabase, assignments);
            
            // Update stats in the header
            this.updateStatsDisplay(stats);
            
            // Render dashboard
            container.innerHTML = this.renderDashboardHTML(stats);

            // Keep the portfolio navigation canonical: remove any legacy or
            // duplicate navigation that may have been left by older page markup.
            const portfolioRoot = document.getElementById('academic-portfolio-content');
            if (portfolioRoot) {
                portfolioRoot.querySelectorAll('.ap-tab-btn, .ap-legacy-tab, [data-ap-legacy-tab]')
                    .forEach(node => node.remove());
                const portfolioNavs = portfolioRoot.querySelectorAll('.ap-modern-tabs');
                portfolioNavs.forEach((nav, index) => { if (index > 0) nav.remove(); });
            }
            const legacyNav = document.querySelector('#academic-portfolio-content .ap-tab-btn')?.parentElement;
            const legacyStats = document.getElementById('apTotalSchemes')?.closest('div[style*="display: grid"]');
            if (legacyNav) legacyNav.remove();
            if (legacyStats) legacyStats.style.display = 'none';

            // One delegated listener on the persistent mount handles all six tabs,
            // quick actions, workspace cards and back buttons after every render.
            this.bindSubTabs();
            
        } catch (error) {
            console.error('Error loading dashboard:', error);
            const safeError = String(error?.message || error).replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
            container.innerHTML = `
                <div class="ap-module-error" role="alert" style="text-align:center;padding:48px 20px;color:#b91c1c;">
                    <i class="fas fa-circle-exclamation" style="font-size:36px;"></i>
                    <h3>Academic Portfolio could not load</h3>
                    <p>${safeError}</p>
                    <button type="button" onclick="AcademicPortfolio.refresh()" style="margin-top:10px;background:#4C1D95;color:white;border:0;padding:10px 20px;border-radius:8px;cursor:pointer;">
                        <i class="fas fa-rotate"></i> Retry
                    </button>
                </div>`;
        }
    },
    
    bindSubTabs() {
        const container = document.getElementById('ap-content');
        if (!container || this._apDelegatedClickBound) return;
        container.addEventListener('click', (event) => {
            const moduleButton = event.target.closest('[data-ap-module]');
            if (moduleButton && container.contains(moduleButton)) {
                event.preventDefault();
                event.stopPropagation();
                this.openModule(moduleButton.dataset.apModule);
                return;
            }
            const button = event.target.closest('[data-ap-tab]');
            if (!button || !container.contains(button)) return;
            const tab = button.dataset.apTab;
            if (!tab) return;
            event.preventDefault();
            event.stopPropagation();
            this.switchTab(tab);
        });
        this._apDelegatedClickBound = true;
    },

    _handleSubTabClick(e) {
        const tab = e.currentTarget?.dataset?.apTab;
        if (tab) this.switchTab(tab);
    },

    async getPortfolioStats(supabase, assignments) {
        const stats = {
            totalCourses: assignments?.length || 0,
            schemesCompleted: 0,
            lessonPlans: 0,
            pendingHOD: 0,
            approved: 0,
            teachingLogs: 0,
            materials: 0
        };
        
        if (assignments && assignments.length > 0) {
            const assignmentIds = assignments.map(a => a.id);
            
            // Count schemes
            const countFor = async (table, configure = query => query) => {
                let query = supabase.from(table).select('*', { count: 'exact', head: true })
                    .in('lecturer_subject_assignment_id', assignmentIds);
                query = configure(query);
                const { count, error } = await query;
                if (error) throw new Error(table + ': ' + error.message);
                return Number(count || 0);
            };

            const [schemeCount, lessonCount, pendingCount, approvedCount, logCount, materialCount] = await Promise.all([
                countFor('schemes_of_work'),
                countFor('lesson_plans'),
                countFor('schemes_of_work', query => query.eq('hod_approved', false).neq('status', 'rejected')),
                countFor('schemes_of_work', query => query.eq('hod_approved', true)),
                countFor('teaching_logs'),
                countFor('teaching_materials')
            ]);
            stats.schemesCompleted = schemeCount;
            stats.lessonPlans = lessonCount;
            stats.pendingHOD = pendingCount;
            stats.approved = approvedCount;
            stats.teachingLogs = logCount;
            stats.materials = materialCount;
        }
        
        return stats;
    },
    
    updateStatsDisplay(stats) {
        const completionPercent = this.calculateCompletion(stats);
        // Older portfolio header counters are not present in the modern dashboard.
        // Update only nodes that exist; their absence must never block the dashboard.
        const values = {
            apTotalSchemes: stats.schemesCompleted,
            apTotalLessonPlans: stats.lessonPlans,
            apPendingHOD: stats.pendingHOD,
            apApprovedCount: stats.approved,
            apCompletionStatus: completionPercent + '%'
        };
        Object.entries(values).forEach(([id, value]) => {
            const node = document.getElementById(id);
            if (node) node.textContent = String(value ?? 0);
        });
    },
    
    calculateCompletion(stats) {
        const totalItems = stats.totalCourses + stats.schemesCompleted + stats.lessonPlans;
        const completedItems = stats.approved;
        return totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;
    },
    
    renderDashboardHTML(stats) {
        const completionPercent = this.calculateCompletion(stats);
        const academicYear = this.getCurrentAcademicYear();
        const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
        const lecturerName = esc(window.currentLecturerProfile?.full_name || window.currentLecturerProfile?.name || window.currentUser?.full_name || 'Lecturer');
        const recordsTotal = Number(stats.schemesCompleted || 0) + Number(stats.lessonPlans || 0) + Number(stats.teachingLogs || 0) + Number(stats.materials || 0);
        const pending = Number(stats.pendingHOD || 0);
        const approved = Number(stats.approved || 0);
        const tab = (id, label, icon) => `<button type="button" class="ap-modern-tab" data-ap-tab="${id}"><i class="fas ${icon}"></i><span>${label}</span></button>`;
        return `
        <style id="ap-modern-dashboard-style">
          #ap-content{color:#101b3b}
          .ap-modern{max-width:1500px;margin:0 auto;padding:2px 0 28px;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
          .ap-modern-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin:4px 0 22px}
          .ap-modern-title{display:flex;align-items:center;gap:14px;min-width:0}
          .ap-modern-folder{width:58px;height:58px;display:grid;place-items:center;border-radius:16px;background:#eef2ff;color:#273c91;font-size:28px;flex:0 0 auto}
          .ap-modern-head h2{font-size:clamp(21px,2.3vw,30px);line-height:1.15;margin:0;color:#101b3b;font-weight:800;letter-spacing:-.6px}
          .ap-modern-head p{margin:6px 0 0;color:#64748b;font-size:15px}
          .ap-modern-context{display:flex;gap:9px;flex-wrap:wrap}
          .ap-modern-chip{border:1px solid #dbe3f2;border-radius:11px;background:#fff;padding:10px 13px;color:#172554;font-size:14.5px;font-weight:700}
          .ap-modern-tabs{display:flex;align-items:center;overflow-x:auto;gap:3px;padding:5px;margin-bottom:20px;background:#fff;border:1px solid #dce3f0;border-radius:13px;scrollbar-width:thin}
          .ap-modern-tab{flex:1 0 auto;display:flex;align-items:center;justify-content:center;gap:9px;min-height:48px;padding:10px 14px;border:0;border-radius:9px;background:transparent;color:#17213e;font-weight:700;font-size:14.5px;cursor:pointer;white-space:nowrap}
          .ap-modern-tab:hover{background:#f1f5ff;color:#4338ca}
          .ap-modern-tab.active{background:#4f25ad;color:#fff}.ap-modern-tab[aria-current="page"]{background:#4f25ad;color:#fff}
          .ap-modern-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px;margin-bottom:18px}
          .ap-modern-stat{display:flex;align-items:center;gap:13px;min-width:0;padding:18px;border:1px solid #e0e7f3;border-radius:14px;background:#fff;box-shadow:0 3px 14px rgba(15,23,42,.045)}
          .ap-modern-stat-icon{width:54px;height:54px;flex:0 0 54px;border-radius:50%;display:grid;place-items:center;font-size:22px}
          .ap-modern-stat strong{display:block;font-size:27px;line-height:1.05;color:#101b3b}
          .ap-modern-stat span{display:block;margin-top:5px;color:#475569;font-size:14.5px}
          .ap-modern-lower{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:18px}
          .ap-modern-card{min-width:0;background:#fff;border:1px solid #dfe6f2;border-radius:15px;padding:19px;box-shadow:0 3px 14px rgba(15,23,42,.04)}
          .ap-modern-card h3{display:flex;align-items:center;gap:10px;margin:0 0 17px;color:#101b3b;font-size:17px;font-weight:800}
          .ap-modern-card h3 i{color:#6d35d5}
          .ap-modern-progress{height:13px;background:#e5e9f1;border-radius:30px;overflow:hidden;margin:18px 0 12px}
          .ap-modern-progress span{display:block;height:100%;width:${completionPercent}%;background:linear-gradient(90deg,#16b85d,#0b9b52);border-radius:30px}
          .ap-modern-progress-meta{display:flex;align-items:center;justify-content:space-between;gap:12px;color:#475569;font-size:14.5px}
          .ap-modern-link{border:1px solid #d8d2fb;background:#f7f5ff;color:#4321a0;border-radius:10px;padding:9px 14px;font-weight:800;cursor:pointer}
          .ap-modern-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.ap-document-submit-actions .ap-modern-action{min-height:94px;cursor:pointer}
          .ap-modern-action{min-height:105px;border:1px solid #e4ddfb;border-radius:13px;background:#f7f3ff;color:#4c1d95;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:12px 7px;text-align:center;font-size:14.5px;font-weight:800;cursor:pointer}
          .ap-modern-action i{font-size:23px}
          .ap-modern-action:nth-child(2){background:#eff6ff;border-color:#cfe0ff;color:#2563eb}
          .ap-modern-action:nth-child(3){background:#effbf5;border-color:#d2f2e0;color:#059669}
          .ap-modern-action:nth-child(4){background:#fff2f7;border-color:#f8d8e7;color:#db2777}
          .ap-modern-lists{display:grid;grid-template-columns:1fr 1fr;gap:16px}
          .ap-modern-row{display:flex;align-items:center;gap:12px;padding:11px 0;border-bottom:1px solid #e8edf5}
          .ap-modern-row:last-child{border-bottom:0}
          .ap-modern-row-icon{width:42px;height:42px;flex:0 0 42px;border-radius:12px;background:#eef2ff;color:#4f46e5;display:grid;place-items:center}
          .ap-modern-row strong{display:block;color:#17213e;font-size:14.5px}
          .ap-modern-row small{display:block;margin-top:4px;color:#64748b;font-size:13.5px}
          .ap-modern-empty{padding:24px 10px;text-align:center;color:#94a3b8;font-size:14.5px}
          .ap-modern-empty i{display:block;font-size:23px;margin-bottom:8px}
          @media(max-width:900px){.ap-modern-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ap-modern-lower,.ap-modern-lists{grid-template-columns:1fr}}
          @media(max-width:560px){.ap-modern{padding-bottom:20px}.ap-modern-head{align-items:flex-start}.ap-modern-folder{width:46px;height:46px;font-size:22px}.ap-modern-context{width:100%}.ap-modern-chip{flex:1}.ap-modern-grid{gap:9px}.ap-modern-stat{padding:13px;gap:9px}.ap-modern-stat-icon{width:42px;height:42px;flex-basis:42px;font-size:18px}.ap-modern-stat strong{font-size:22px}.ap-modern-stat span{font-size:13.5px}.ap-modern-card{padding:15px}.ap-modern-actions{grid-template-columns:repeat(2,minmax(0,1fr))}.ap-modern-action{min-height:88px}}
        </style>
        <div class="ap-modern">
          <header class="ap-modern-head">
            <div class="ap-modern-title"><div class="ap-modern-folder"><i class="fas fa-folder-open"></i></div><div><h2>Academic Portfolio</h2><p>Manage your teaching documentation, records and academic reports in one workspace.</p></div></div>
            <div class="ap-modern-context"><div class="ap-modern-chip"><i class="fas fa-layer-group"></i> Academic Year: ${esc(academicYear)}</div><div class="ap-modern-chip"><i class="fas fa-user-tie"></i> ${lecturerName}</div></div>
          </header>
          <nav class="ap-modern-tabs" aria-label="Academic Portfolio sections">
            <button type="button" class="ap-modern-tab active" data-ap-tab="dashboard" aria-current="page"><i class="fas fa-house"></i><span>Overview</span></button>
            ${tab('teaching','Teaching','fa-chalkboard-user')}
            ${tab('assessments','Assessments','fa-file-circle-check')}
            ${tab('records-submissions','Records &amp; Submissions','fa-folder-open')}
            ${tab('analysis','Analysis','fa-chart-line')}
            ${tab('reports','Reports','fa-file-chart-column')}
          </nav>
          <div class="ap-modern-grid">
            <div class="ap-modern-stat"><div class="ap-modern-stat-icon" style="background:#e7f0ff;color:#2563eb"><i class="fas fa-book-open"></i></div><div><strong>${Number(stats.totalCourses||0)}</strong><span>Units Assigned</span></div></div>
            <div class="ap-modern-stat"><div class="ap-modern-stat-icon" style="background:#e3f8ef;color:#059669"><i class="fas fa-file-alt"></i></div><div><strong>${recordsTotal}</strong><span>Portfolio Items</span></div></div>
            <div class="ap-modern-stat"><div class="ap-modern-stat-icon" style="background:#fff3df;color:#d97706"><i class="fas fa-clock"></i></div><div><strong>${pending}</strong><span>Pending HOD Review</span></div></div>
            <div class="ap-modern-stat"><div class="ap-modern-stat-icon" style="background:#f0eaff;color:#6d28d9"><i class="fas fa-check-circle"></i></div><div><strong>${approved}</strong><span>Approved Schemes</span></div></div>
          </div>
          <section class="ap-modern-card" style="margin-bottom:18px">
            <h3><i class="fas fa-cloud-arrow-up"></i> Submit Academic Documents</h3>
            <p style="margin:-7px 0 15px;color:#64748b;font-size:15px">Choose a category. The same secure form handles all 37 document types and sends submissions to the HOD for review.</p>
            <div class="ap-modern-actions ap-document-submit-actions">
              <button type="button" class="ap-modern-action" onclick="TeachingDocumentsSubmission.openCategory('teaching_preparation')"><i class="fas fa-calendar-check"></i><span>Teaching Preparation</span></button>
              <button type="button" class="ap-modern-action" onclick="TeachingDocumentsSubmission.openCategory('teaching_delivery')"><i class="fas fa-chalkboard-user"></i><span>Teaching Delivery</span></button>
              <button type="button" class="ap-modern-action" onclick="TeachingDocumentsSubmission.openCategory('assessment_examinations')"><i class="fas fa-file-circle-check"></i><span>Assessment &amp; Examinations</span></button>
              <button type="button" class="ap-modern-action" onclick="TeachingDocumentsSubmission.openCategory('student_support')"><i class="fas fa-user-graduate"></i><span>Student Support</span></button>
              <button type="button" class="ap-modern-action" onclick="TeachingDocumentsSubmission.openCategory('quality_assurance')"><i class="fas fa-shield-halved"></i><span>Quality Assurance</span></button>
              <button type="button" class="ap-modern-action" onclick="TeachingDocumentsSubmission.openCategory('professional_development')"><i class="fas fa-award"></i><span>Professional Development</span></button>
            </div>
          </section>
          <div class="ap-modern-lower">
            <section class="ap-modern-card">
              <h3><i class="fas fa-bullseye"></i> Portfolio Completion <span style="margin-left:auto;font-size:24px">${completionPercent}%</span></h3>
              <div class="ap-modern-progress" role="progressbar" aria-valuenow="${completionPercent}" aria-valuemin="0" aria-valuemax="100"><span></span></div>
              <div class="ap-modern-progress-meta"><span>${approved} approved scheme records out of ${Number(stats.totalCourses||0)+Number(stats.schemesCompleted||0)+Number(stats.lessonPlans||0)} tracked items</span><button class="ap-modern-link" type="button" data-ap-tab="records-submissions">View Records</button></div>
            </section>
            <section class="ap-modern-card">
              <h3><i class="fas fa-bolt"></i> Quick Actions</h3>
              <div class="ap-modern-actions">
                <button class="ap-modern-action" type="button" data-ap-tab="records-submissions"><i class="fas fa-cloud-upload-alt"></i><span>Upload Record</span></button>
                <button class="ap-modern-action" type="button" data-ap-tab="reports"><i class="fas fa-chart-line"></i><span>Generate Report</span></button>
                <button class="ap-modern-action" type="button" data-ap-tab="lesson-plans"><i class="fas fa-file-circle-plus"></i><span>New Lesson Plan</span></button>
                <button class="ap-modern-action" type="button" data-ap-tab="teaching-log"><i class="fas fa-calendar-check"></i><span>Log Teaching</span></button>
              </div>
            </section>
          </div>
          <div class="ap-modern-lists">
            <section class="ap-modern-card"><h3><i class="fas fa-history"></i> Recent Activity</h3><div class="ap-modern-empty"><i class="fas fa-info-circle"></i>Activity entries will appear here as your portfolio records are submitted and updated.</div></section>
            <section class="ap-modern-card"><h3><i class="fas fa-calendar-alt"></i> Portfolio Tasks</h3>
              <div class="ap-modern-row"><div class="ap-modern-row-icon"><i class="fas fa-file-upload"></i></div><div><strong>Review your pending submissions</strong><small>${pending} item(s) awaiting HOD review</small></div></div>
              <div class="ap-modern-row"><div class="ap-modern-row-icon"><i class="fas fa-book-open"></i></div><div><strong>Keep teaching plans up to date</strong><small>${Number(stats.schemesCompleted||0)} scheme(s) currently recorded</small></div></div>
              <div class="ap-modern-row"><div class="ap-modern-row-icon"><i class="fas fa-chalkboard-teacher"></i></div><div><strong>Maintain lesson documentation</strong><small>${Number(stats.lessonPlans||0)} lesson plan(s) currently recorded</small></div></div>
            </section>
          </div>
        </div>`;
    },
    
    // ============================================================
    // PHASE 1: COURSE ALLOCATION
    // ============================================================
    async loadCourseAllocation() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        if (!this.lecturerId) {
            this.showLoginMessage();
            return;
        }
        
        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) {
                throw new Error('Database connection not available');
            }
            
            const institutionId = String(this.institutionId || await window.lecturerDB?.ensureCurrentInstitutionContext?.() || '').trim();
            if (!institutionId) throw new Error('Institution context is unavailable.');

            const { data: assignments, error } = await supabase
                .from('lecturer_subject_assignments')
                .select('id, lecturer_id, institution_id, subject_name, subject_code, block, program, academic_year, status')
                .eq('lecturer_id', this.lecturerId)
                .eq('institution_id', institutionId);
            if (error) throw error;
            
            container.innerHTML = `
                <div style="padding: 20px;">
                    <h3 style="color: #0A3D62; margin-bottom: 20px;">Course Allocation</h3>
                    ${assignments && assignments.length > 0 ? `
                        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px;">
                            ${assignments.map(assignment => `
                                <div style="background: white; border-radius: 12px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); border: 1px solid #e5e7eb;">
                                    <h4 style="margin: 0 0 4px 0; color: #0A3D62;">${assignment.subject_name}</h4>
                                    <p style="margin: 0; color: #64748b; font-size: 16px;">${assignment.subject_code || 'No code'}</p>
                                    <div style="margin-top: 8px; display: flex; gap: 8px; flex-wrap: wrap;">
                                        <span style="background: #dbeafe; padding: 2px 12px; border-radius: 12px; font-size: 14.5px; color: #1e40af;">${assignment.program}</span>
                                        <span style="background: #d1fae5; padding: 2px 12px; border-radius: 12px; font-size: 14.5px; color: #065f46;">${assignment.block}</span>
                                        <span style="background: #fef3c7; padding: 2px 12px; border-radius: 12px; font-size: 14.5px; color: #92400e;">${assignment.academic_year || '2025'}</span>
                                    </div>
                                    <div style="margin-top: 12px; display: flex; gap: 8px;">
                                        <button onclick="AcademicPortfolio.switchTab('scheme-of-work')" style="background: #10b981; color: white; border: none; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 14.5px;">
                                            <i class="fas fa-file-alt"></i> Scheme
                                        </button>
                                        <button onclick="AcademicPortfolio.switchTab('lesson-plans')" style="background: #3b82f6; color: white; border: none; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 14.5px;">
                                            <i class="fas fa-chalkboard"></i> Lesson Plans
                                        </button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : `
                        <div style="text-align: center; padding: 40px; color: #94a3b8;">
                            <i class="fas fa-book" style="font-size: 40px; display: block; margin-bottom: 16px;"></i>
                            <p>No course allocations found.</p>
                        </div>
                    `}
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 20px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            `;
            
        } catch (error) {
            console.error('Error loading course allocation:', error);
            container.innerHTML = `
                <div style="text-align: center; padding: 40px; color: #ef4444;">
                    <p>Error loading course allocation: ${error.message}</p>
                    <button onclick="AcademicPortfolio.loadCourseAllocation()" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-sync-alt"></i> Retry
                    </button>
                </div>
            `;
        }
    },
    
    // ============================================================
    // PHASE 1: SCHEME OF WORK
    // ============================================================
    async loadSchemeOfWork() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        if (!this.lecturerId) {
            this.showLoginMessage();
            return;
        }
        
        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) {
                throw new Error('Database connection not available');
            }
            
            // Get lecturer's assignments
            const institutionId = String(this.institutionId || await window.lecturerDB?.ensureCurrentInstitutionContext?.() || '').trim();
            if (!institutionId) throw new Error('Institution context is unavailable.');

            const { data: assignments, error: assignmentError } = await supabase
                .from('lecturer_subject_assignments')
                .select('id, subject_name, subject_code, institution_id')
                .eq('lecturer_id', this.lecturerId)
                .eq('institution_id', institutionId);
            if (assignmentError) throw assignmentError;

            const assignmentIds = (assignments || []).map(a => a.id).filter(Boolean);
            let schemes = [];
            if (assignmentIds.length) {
                const { data, error } = await supabase
                    .from('schemes_of_work')
                    .select('*')
                    .in('lecturer_subject_assignment_id', assignmentIds)
                    .order('created_at', { ascending: false });
                if (error) throw error;
                schemes = data || [];
            }
            
            container.innerHTML = `
                <div style="padding: 20px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 20px;">
                        <h3 style="color: #0A3D62; margin: 0;">Scheme of Work</h3>
                        <button onclick="AcademicPortfolio.createNewScheme()" style="background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; gap: 6px;">
                            <i class="fas fa-plus"></i> New Scheme
                        </button>
                    </div>
                    
                    ${schemes && schemes.length > 0 ? `
                        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(350px, 1fr)); gap: 16px;">
                            ${schemes.map(scheme => `
                                <div style="background: white; border-radius: 12px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); border: 1px solid #e5e7eb; border-left: 4px solid ${scheme.hod_approved ? '#10b981' : scheme.status === 'rejected' ? '#ef4444' : '#f59e0b'};">
                                    <h4 style="margin: 0 0 4px 0; color: #0A3D62;">${scheme.title}</h4>
                                    <p style="margin: 0; color: #64748b; font-size: 15px;">${scheme.description || 'No description'}</p>
                                    <div style="margin-top: 8px; display: flex; gap: 8px; flex-wrap: wrap;">
                                        <span style="background: ${scheme.hod_approved ? '#d1fae5' : scheme.status === 'rejected' ? '#fee2e2' : '#fef3c7'}; padding: 2px 12px; border-radius: 12px; font-size: 14.5px; color: ${scheme.hod_approved ? '#065f46' : scheme.status === 'rejected' ? '#991b1b' : '#92400e'};">
                                            ${scheme.hod_approved ? '✅ Approved' : scheme.status === 'rejected' ? '❌ Rejected' : '⏳ Pending'}
                                        </span>
                                        <span style="background: #dbeafe; padding: 2px 12px; border-radius: 12px; font-size: 14.5px; color: #1e40af;">${scheme.total_weeks || 14} weeks</span>
                                        <span style="background: #ede9fe; padding: 2px 12px; border-radius: 12px; font-size: 14.5px; color: #5b21b6;">${scheme.academic_year || '2025'}</span>
                                    </div>
                                    <div style="margin-top: 12px; display: flex; gap: 8px;">
                                        <button onclick="AcademicPortfolio.viewScheme('${scheme.id}')" style="background: #4C1D95; color: white; border: none; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 14.5px;">
                                            <i class="fas fa-eye"></i> View
                                        </button>
                                        <button onclick="AcademicPortfolio.editScheme('${scheme.id}')" style="background: #f59e0b; color: white; border: none; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 14.5px;">
                                            <i class="fas fa-edit"></i> Edit
                                        </button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : `
                        <div style="text-align: center; padding: 40px; color: #94a3b8;">
                            <i class="fas fa-list-check" style="font-size: 40px; display: block; margin-bottom: 16px;"></i>
                            <p>No schemes of work created yet.</p>
                            <button onclick="AcademicPortfolio.createNewScheme()" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                                <i class="fas fa-plus"></i> Create Your First Scheme
                            </button>
                        </div>
                    `}
                    
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 20px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            `;
            
        } catch (error) {
            console.error('Error loading schemes:', error);
            container.innerHTML = `
                <div style="text-align: center; padding: 40px; color: #ef4444;">
                    <p>Error loading schemes: ${error.message}</p>
                    <button onclick="AcademicPortfolio.loadSchemeOfWork()" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-sync-alt"></i> Retry
                    </button>
                </div>
            `;
        }
    },
    
    // ============================================================
    // PLACEHOLDER METHODS FOR OTHER TABS
    // ============================================================
    async loadLessonPlans() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        container.innerHTML = `
            <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
                <i class="fas fa-chalkboard" style="font-size: 40px; color: #3b82f6;"></i>
                <h3 style="color: #1e293b; margin-top: 15px;">Lesson Plans</h3>
                <p style="color: #94a3b8;">Create and manage your lesson plans for each course.</p>
                <div style="margin-top: 20px; padding: 20px; background: #f8fafc; border-radius: 12px; border: 1px dashed #e2e8f0;">
                    <p style="color: #64748b; font-size: 16px;">📌 Phase 1: Lesson plan management coming soon.</p>
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            </div>
        `;
    },
    
    async loadTeachingLog() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        container.innerHTML = `
            <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
                <i class="fas fa-pen" style="font-size: 40px; color: #8b5cf6;"></i>
                <h3 style="color: #1e293b; margin-top: 15px;">Teaching Log</h3>
                <p style="color: #94a3b8;">Log your daily teaching activities and reflections.</p>
                <div style="margin-top: 20px; padding: 20px; background: #f8fafc; border-radius: 12px; border: 1px dashed #e2e8f0;">
                    <p style="color: #64748b; font-size: 16px;">📌 Phase 2: Teaching log coming soon.</p>
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            </div>
        `;
    },
    
    async loadMaterials() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        container.innerHTML = `
            <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
                <i class="fas fa-file-upload" style="font-size: 40px; color: #f59e0b;"></i>
                <h3 style="color: #1e293b; margin-top: 15px;">Teaching Materials</h3>
                <p style="color: #94a3b8;">Upload and manage your teaching resources and materials.</p>
                <div style="margin-top: 20px; padding: 20px; background: #f8fafc; border-radius: 12px; border: 1px dashed #e2e8f0;">
                    <p style="color: #64748b; font-size: 16px;">📌 Phase 2: Materials management coming soon.</p>
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            </div>
        `;
    },
    
    async loadAssessments() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        container.innerHTML = `
            <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
                <i class="fas fa-check-double" style="font-size: 40px; color: #10b981;"></i>
                <h3 style="color: #1e293b; margin-top: 15px;">Assessments</h3>
                <p style="color: #94a3b8;">Manage student assessments and evaluations.</p>
                <div style="margin-top: 20px; padding: 20px; background: #f8fafc; border-radius: 12px; border: 1px dashed #e2e8f0;">
                    <p style="color: #64748b; font-size: 16px;">📌 Phase 3: Assessment management coming soon.</p>
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            </div>
        `;
    },
    
    async loadExams() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        container.innerHTML = `
            <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
                <i class="fas fa-file-signature" style="font-size: 40px; color: #f59e0b;"></i>
                <h3 style="color: #1e293b; margin-top: 15px;">Exams</h3>
                <p style="color: #94a3b8;">Manage your exam blueprints and schedules.</p>
                <div style="margin-top: 20px; padding: 20px; background: #f8fafc; border-radius: 12px; border: 1px dashed #e2e8f0;">
                    <p style="color: #64748b; font-size: 16px;">📌 Phase 3: Exam management coming soon.</p>
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            </div>
        `;
    },
    
    async loadAnalysis() {
        const container = document.getElementById('ap-content');
        if (!container) return;

        // The legacy Results Analysis placeholder is retired. Route lecturers to
        // the existing report generator for real performance analysis and exports.
        container.innerHTML = `
            <section class="ap-analysis-hub" style="max-width:1050px;margin:0 auto;padding:10px 2px 28px;">
                <style>
                    .ap-analysis-hub .ap-analysis-card{display:flex;flex-direction:column;gap:10px;min-height:190px;padding:22px;border:1px solid #dbe5f2;border-radius:18px;background:linear-gradient(145deg,#fff,#f7faff);box-shadow:0 5px 18px rgba(15,23,42,.045)}
                    .ap-analysis-hub .ap-analysis-icon{display:grid;place-items:center;width:46px;height:46px;border-radius:13px;background:#e8f1ff;color:#2563eb;font-size:20px}
                    .ap-analysis-hub .ap-analysis-card h4{margin:3px 0 0;color:#17213e;font-size:17px}
                    .ap-analysis-hub .ap-analysis-card p{margin:0;color:#64748b;font-size:15px;line-height:1.6}
                    .ap-analysis-hub .ap-analysis-action{align-self:flex-start;margin-top:auto;border:0;border-radius:10px;background:#1769d2;color:#fff;padding:10px 15px;font-weight:700;cursor:pointer}
                    @media(max-width:620px){.ap-analysis-hub .ap-analysis-grid{grid-template-columns:1fr!important}.ap-analysis-hub .ap-analysis-card{min-height:0}}
                </style>
                <header style="margin-bottom:20px;">
                    <div style="font-size:13.5px;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:#64748b;">Academic Portfolio</div>
                    <h2 style="margin:6px 0;color:#17213e;font-size:clamp(22px,3vw,29px);">Performance Analysis</h2>
                    <p style="margin:0;max-width:680px;color:#64748b;font-size:16px;line-height:1.65;">Review student and unit performance using the lecturer report generator. Generate, preview, print and export the available academic reports.</p>
                </header>
                <div class="ap-analysis-grid" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px;">
                    <article class="ap-analysis-card">
                        <span class="ap-analysis-icon"><i class="fas fa-chart-column"></i></span>
                        <h4>Student &amp; Unit Performance</h4>
                        <p>Open the report generator to review grade books, unit performance and student result summaries.</p>
                        <button class="ap-analysis-action" type="button" onclick="AcademicPortfolio.openModule('report-generator')">Open Report Generator <i class="fas fa-arrow-right"></i></button>
                    </article>
                    <article class="ap-analysis-card">
                        <span class="ap-analysis-icon" style="background:#e8f8f0;color:#059669;"><i class="fas fa-folder-open"></i></span>
                        <h4>Academic Records</h4>
                        <p>Review submitted academic evidence and follow document submission and approval workflows.</p>
                        <button class="ap-analysis-action" type="button" style="background:#059669;" onclick="AcademicPortfolio.switchTab('records-submissions')">Open Records <i class="fas fa-arrow-right"></i></button>
                    </article>
                </div>
                <p style="margin:16px 2px 0;padding:12px 14px;border:1px solid #dbeafe;border-radius:12px;background:#f5f9ff;color:#52647d;font-size:14.5px;line-height:1.6;"><i class="fas fa-circle-info" style="color:#2563eb;"></i> Analysis and export tools are accessed through the Report Generator. This replaces the retired “Phase 3: Results analysis coming soon” screen.</p>
            </section>
        `;
    },
    
    async loadClinical() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        container.innerHTML = `
            <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
                <i class="fas fa-stethoscope" style="font-size: 40px; color: #10b981;"></i>
                <h3 style="color: #1e293b; margin-top: 15px;">Clinical Supervision</h3>
                <p style="color: #94a3b8;">Manage clinical supervision and practicum records.</p>
                <div style="margin-top: 20px; padding: 20px; background: #f8fafc; border-radius: 12px; border: 1px dashed #e2e8f0;">
                    <p style="color: #64748b; font-size: 16px;">📌 Phase 4: Clinical supervision coming soon.</p>
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            </div>
        `;
    },
    
    async loadEvaluations() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        container.innerHTML = `
            <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
                <i class="fas fa-star" style="font-size: 40px; color: #f59e0b;"></i>
                <h3 style="color: #1e293b; margin-top: 15px;">Student Evaluations</h3>
                <p style="color: #94a3b8;">View and manage student evaluations and feedback.</p>
                <div style="margin-top: 20px; padding: 20px; background: #f8fafc; border-radius: 12px; border: 1px dashed #e2e8f0;">
                    <p style="color: #64748b; font-size: 16px;">📌 Phase 4: Student evaluations coming soon.</p>
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            </div>
        `;
    },
    
    async loadReflections() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        
        container.innerHTML = `
            <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
                <i class="fas fa-comment" style="font-size: 40px; color: #8b5cf6;"></i>
                <h3 style="color: #1e293b; margin-top: 15px;">Reflections</h3>
                <p style="color: #94a3b8;">Document your teaching reflections and self-assessments.</p>
                <div style="margin-top: 20px; padding: 20px; background: #f8fafc; border-radius: 12px; border: 1px dashed #e2e8f0;">
                    <p style="color: #64748b; font-size: 16px;">📌 Phase 4: Reflections coming soon.</p>
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="margin-top: 10px; background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 8px; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Back to Dashboard
                    </button>
                </div>
            </div>
        `;
    },
    
    async loadReports() {
        const container = document.getElementById('ap-content');
        if (!container) return;
        container.innerHTML = `
            <div style="max-width:1050px;margin:0 auto;padding:8px 2px 24px;">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap;margin-bottom:18px;">
                    <div><div style="font-size:13.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#64748b;">Academic Portfolio</div>
                    <h3 style="margin:5px 0;color:#172033;font-size:21px;">Reports &amp; Records</h3>
                    <p style="margin:0;color:#64748b;font-size:15px;line-height:1.6;">One workspace for academic document submissions and a separate workspace for generating and exporting performance reports.</p></div>
                    <button onclick="AcademicPortfolio.switchTab('dashboard')" style="border:1px solid #dbe3ed;background:#fff;color:#334155;padding:9px 13px;border-radius:9px;font-weight:700;cursor:pointer;"><i class="fas fa-arrow-left"></i> Portfolio</button>
                </div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:14px;">
                    <button type="button" onclick="AcademicPortfolio.switchTab('records-submissions')" style="text-align:left;border:1px solid #dbeafe;background:linear-gradient(135deg,#f8fbff,#fff);padding:19px;border-radius:14px;cursor:pointer;color:#172033;">
                        <span style="display:flex;width:38px;height:38px;align-items:center;justify-content:center;border-radius:10px;background:#dbeafe;color:#1d4ed8;"><i class="fas fa-folder-open"></i></span>
                        <strong style="display:block;margin:13px 0 5px;font-size:16.5px;">Academic Records</strong>
                        <span style="display:block;color:#64748b;font-size:14.5px;line-height:1.55;">Upload schemes, lesson plans, assessment records, examination documents and clinical records. Submit once and track review decisions.</span>
                        <span style="display:block;margin-top:13px;color:#1d4ed8;font-size:14.5px;font-weight:800;">Open Records <i class="fas fa-arrow-right"></i></span>
                    </button>
                    <button type="button" onclick="AcademicPortfolio.openModule('report-generator')" style="text-align:left;border:1px solid #d1fae5;background:linear-gradient(135deg,#f3fcf8,#fff);padding:19px;border-radius:14px;cursor:pointer;color:#172033;">
                        <span style="display:flex;width:38px;height:38px;align-items:center;justify-content:center;border-radius:10px;background:#d1fae5;color:#047857;"><i class="fas fa-chart-column"></i></span>
                        <strong style="display:block;margin:13px 0 5px;font-size:16.5px;">Report Generator</strong>
                        <span style="display:block;color:#64748b;font-size:14.5px;line-height:1.55;">Generate, analyse, preview, print and export grade books, unit performance, attendance, at-risk student and clinical reports.</span>
                        <span style="display:block;margin-top:13px;color:#047857;font-size:14.5px;font-weight:800;">Open Report Generator <i class="fas fa-arrow-right"></i></span>
                    </button>
                </div>
                <div style="margin-top:15px;padding:12px 14px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;color:#64748b;font-size:14.5px;line-height:1.55;"><i class="fas fa-circle-info"></i> Document approval and submission tracking are handled in Academic Records. The Report Generator remains focused on analytics and exports, preventing duplicate submission workflows.</div>
            </div>`;
    },
        // ============================================================
    // HELPER METHODS
    // ============================================================
    createNewScheme() {
        alert('📝 Scheme creation will be implemented in Phase 2.\n\nPlease check back soon!');
    },
    
    viewScheme(id) {
        alert('👁️ View scheme functionality coming soon.\n\nScheme ID: ' + id);
    },
    
    editScheme(id) {
        alert('✏️ Edit scheme functionality coming soon.\n\nScheme ID: ' + id);
    }
};

// ============================================================
// MAKE GLOBALLY AVAILABLE
// ============================================================
window.AcademicPortfolio = AcademicPortfolio;

// ============================================================
// EXPOSE FUNCTIONS GLOBALLY
// ============================================================
window.loadAcademicPortfolio = () => AcademicPortfolio.loadDashboard();
window.refreshAcademicPortfolio = () => AcademicPortfolio.refresh();
window.switchAcademicPortfolioTab = (tab) => AcademicPortfolio.switchTab(tab);

console.log('📁 Academic Portfolio module loaded - Fixed authentication');

// ============================================================
// INITIALIZE ON DOM READY
// ============================================================
function startAcademicPortfolioWhenReady() {
    if (!window.AcademicPortfolio) return;
    // init() now awaits the shared database and auth session itself; no competing
    // interval/fallback calls are needed.
    window.AcademicPortfolio.init();
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startAcademicPortfolioWhenReady, { once: true });
} else {
    startAcademicPortfolioWhenReady();
}
