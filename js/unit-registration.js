// ============================================================
// STUDENT DASHBOARD - UNIT REGISTRATION WITH SUPPLEMENTARY SUPPORT
// COMPLETELY REBUILT - v3.1 (FIXED CACHE ISSUES)
// ============================================================ 

(function() {  
    'use strict';  
     
    console.log('✅ Student Dashboard v3.1 loading...');
    
    // ============================================================
    // MAIN STUDENT CONTROLLER
    // ============================================================
    
    class StudentDashboard {
        constructor() {
            console.log('🔧 Initializing Student Dashboard v3.1...');
            
            // User data
            this.userProfile = null;
            this.studentId = null;
            this.programCode = null;
            this.isTVETStudent = false;
            this.intakeYear = null;
            
            // Unit registration data
            this.registeredUnits = [];
            this.allUnits = [];
            this.maxUnits = Number.POSITIVE_INFINITY; // No fixed unit-count cap; academic eligibility remains enforced.
            this.isSubmitting = false;
            this.isInitialized = false;
            
            // Supplementary data
            this.failedUnits = [];
            this.supplementaryRegistrations = [];
            
            // Unit code cache
            this.unitCodeCache = {};
            
            // DOM cache
            this.cacheElements();
            
            // Initialize
            this.initializeEventListeners();
            this.delayedLoad();
        }
        
        // ============================================================
        // DOM ELEMENT CACHING
        // ============================================================
        
        cacheElements() {
            // Registration tab elements
            this.availableBody = document.getElementById('availableUnitsBody');
            this.registeredBody = document.getElementById('registeredUnitsBody');
            this.blockFilter = document.getElementById('BlockFilter');
            this.studyYearFilter = document.getElementById('StudyYearFilter');
            this.unitTypeFilter = document.getElementById('UnitTypeFilter');
            this.regType = document.getElementById('RegType');
            this.refreshBtn = document.getElementById('refreshUnitsBtn');
            this.submitBtn = document.getElementById('submitRegistrationBtn');
            this.selectAllCheckbox = document.getElementById('selectAllUnits');
            
            // Supplementary tab elements
            this.eligibleBody = document.getElementById('eligibleUnitsBody');
            this.suppRegisteredBody = document.getElementById('suppRegisteredBody');
            this.suppRegType = document.getElementById('suppRegType');
            this.registerSuppBtn = document.getElementById('registerSupplementaryBtn');
            this.selectAllSupp = document.getElementById('selectAllSupp');
            this.eligibleCount = document.getElementById('eligibleUnitsCount');
            this.suppRegisteredCount = document.getElementById('suppRegisteredCount');
            this.suppTabBadge = document.getElementById('suppBadge');
            this.selectedSuppCount = document.getElementById('selectedSuppCount');
            this.downloadAllBtn = document.getElementById('downloadAllSuppExamCardsBtn');
            this.downloadSuppCount = document.getElementById('downloadSuppCount');
            
            // Summary elements
            this.pendingCountDisplay = document.getElementById('pendingCountDisplay');
            this.approvedCountDisplay = document.getElementById('approvedCountDisplay');
            this.completedCountDisplay = document.getElementById('completedCountDisplay');
            this.suppCountDisplay = document.getElementById('suppCountDisplay');
        }
        
        // ============================================================
        // DELAYED LOAD
        // ============================================================
        
        delayedLoad() {
            if (this.tryLoadUser()) return;
            
            setTimeout(() => {
                if (this.tryLoadUser()) return;
            }, 1000);
            
            setTimeout(() => {
                if (this.tryLoadUser()) return;
            }, 3000);
            
            setTimeout(() => {
                if (!this.isInitialized) {
                    console.warn('⚠️ Could not auto-load user profile');
                    this.showWaitingForLogin();
                }
            }, 5000);
        }
        
        tryLoadUser() {
            const profile = this.getUserProfileFromAnySource();
            
            if (profile && (profile.id || profile.user_id)) {
                console.log('👤 User found:', profile.full_name || profile.email);
                this.userProfile = profile;
                this.studentId = profile.user_id || profile.id;
                this.updateUserData();
                
                this.loadUnits();
                this.updateRegistrationLegend();
                this.isInitialized = true;
                return true;
            }
            return false;
        }
        
        getUserProfileFromAnySource() {
            const sources = [
                () => window.db?.currentUserProfile,
                () => window.currentUserProfile,
                () => window.userProfile,
                () => {
                    try {
                        const stored = localStorage.getItem('userProfile');
                        return stored ? JSON.parse(stored) : null;
                    } catch (e) { return null; }
                },
                () => {
                    try {
                        const stored = sessionStorage.getItem('userProfile');
                        return stored ? JSON.parse(stored) : null;
                    } catch (e) { return null; }
                }
            ];
            
            for (const source of sources) {
                try {
                    const profile = source();
                    if (profile && (profile.id || profile.user_id)) {
                        return profile;
                    }
                } catch (e) {
                    console.log('Profile source error:', e.message);
                }
            }
            return null;
        }
        
        updateUserData() {
            if (!this.userProfile) return;
            
            const tvetPrograms = ['DPOTT', 'DCH', 'DHRIT', 'DSL', 'DSW', 'DCJS', 'DHSS', 'DICT', 'DME',
                                  'CPOTT', 'CCH', 'CHRIT', 'CPC', 'CSL', 'CSW', 'CCJS', 'CAG', 'CHSS', 'CICT',
                                  'ACH', 'AAG', 'ASW', 'CCA', 'PTE', 'TVET'];
            
            this.programCode = this.userProfile.program || 'KRCHN';
            this.isTVETStudent = tvetPrograms.includes(this.programCode);
            this.intakeYear = this.userProfile.intake_year || 2025;
            
            console.log('📊 User data updated:', {
                program: this.programCode,
                type: this.isTVETStudent ? 'TVET' : 'KRCHN'
            });
        }
        
        // Fetch the authenticated student's authoritative tenant/programme record.
        // Do not use cached/localStorage profile data to select a unit catalogue.
        async loadAuthoritativeStudentProfile(supabase) {
            const { data: authData, error: authError } = await supabase.auth.getUser();
            if (authError) throw authError;
            const authUser = authData?.user;
            const userId = authUser?.id || this.studentId;
            if (!userId) throw new Error('Student authentication could not be verified.');
            const { data: profile, error } = await supabase
                .from('consolidated_user_profiles_table')
                .select('*')
                .eq('user_id', userId)
                .eq('role', 'student')
                .maybeSingle();
            if (error) throw error;
            if (!profile || !profile.institution_id || !String(profile.program || '').trim()) {
                throw new Error('Your student profile is missing its institution or programme. Contact your institution administrator.');
            }
            if (!['active', 'approved'].includes(String(profile.status || '').toLowerCase()) || profile.login_enabled === false) {
                throw new Error('Your student account is not active for unit registration.');
            }
            this.userProfile = profile;
            this.studentId = profile.user_id;
            this.programCode = String(profile.program).trim().toUpperCase();
            this.intakeYear = profile.intake_year || null;
            this.isTVETStudent = ['DPOTT','DCH','DHRIT','DSL','DSW','DCJS','DHSS','DICT','DME','CPOTT','CCH','CHRIT','CPC','CSL','CSW','CCJS','CAG','CHSS','CICT','ACH','AAG','ASW','CCA','PTE','TVET'].includes(this.programCode);
            window.currentUserProfile = profile;
            if (window.db) window.db.currentUserProfile = profile;
            console.info('[Unit Registration] Verified student profile:', {
                userId: this.studentId, institutionId: profile.institution_id,
                program: this.programCode, programLevel: profile.program_level || profile.program_type || null
            });
            return profile;
        }

        // ============================================================
        // GET SUPABASE
        // ============================================================
        
        getSupabase() {
            if (window.sb) return window.sb;
            if (window.db?.supabase) return window.db.supabase;
            if (window.supabase) return window.supabase;
            return null;
        }

        // Resolve the UUID tenant ID; school codes such as "102" are not
        // institution_id values and must never be used as database filters.
        getInstitutionId() {
            const profile = this.userProfile || window.currentUserProfile ||
                window.db?.currentUserProfile || {};
            const value = profile.institution_id || window.CURRENT_INSTITUTION_ID ||
                window.CURRENT_INSTITUTION?.id || null;
            return value ? String(value).trim() : '';
        }
        
        // ============================================================
        // FETCH UNIT CODES CACHE
        // ============================================================
        
        async fetchUnitCodes() {
            try {
                const supabase = this.getSupabase();
                if (!supabase) return {};
                
                const institutionId = this.getInstitutionId();
                const requestedProgramCode = String(this.userProfile?.program || this.programCode || '').trim().toUpperCase();
                if (!institutionId || !requestedProgramCode) {
                    this.unitCodeCache = {};
                    console.warn('Unit code lookup skipped: institution/program not resolved.');
                    return this.unitCodeCache;
                }
                const structure = window.CampusAcademicStructure?.resolve
                    ? await window.CampusAcademicStructure.resolve(supabase, institutionId, requestedProgramCode, { refresh: true })
                    : null;
                const programCode = String(structure?.program?.program_code || requestedProgramCode).trim().toUpperCase();
                if (!structure?.program) throw new Error('No matching programme is configured for this institution.');
                this.academicStructure = structure;
                this.catalogProgramCode = programCode;
                const { data, error } = await supabase
                    .from('units_catalog')
                    .select('unit_name, unit_code')
                    .eq('institution_id', institutionId)
                    .eq('program', programCode);
                
                if (error) throw error;
                
                this.unitCodeCache = {};
                data.forEach(item => {
                    this.unitCodeCache[item.unit_name] = item.unit_code;
                });
                
                console.log(`📊 Cached ${Object.keys(this.unitCodeCache).length} unit codes`);
                return this.unitCodeCache;
            } catch (error) {
                console.error('❌ Error fetching unit codes:', error);
                return {};
            }
        }
        
        // ============================================================
        // GET UNIT CODE - SAME AS ACADEMIC REPORTS
        // ============================================================
        
        getUnitCode(subjectName) {
            if (!subjectName) return 'N/A';
            
            if (this.unitCodeCache && this.unitCodeCache[subjectName]) {
                return this.unitCodeCache[subjectName];
            }
            
            if (this.unitCodeCache) {
                for (const [name, code] of Object.entries(this.unitCodeCache)) {
                    if (subjectName.includes(name) || name.includes(subjectName)) {
                        return code;
                    }
                }
            }
            
            // Special handling (same as Academic Reports)
            if (subjectName.includes('Medical Surgical Nursing II')) {
                const specialty = subjectName.split(':')[1]?.trim() || '';
                if (specialty.includes('Gastrointestinal') || specialty.includes('Hepatobiliary')) return 'NCHSGN 201';
                if (specialty.includes('Orodental')) return 'NCHSGN 202';
                if (specialty.includes('Renal') || specialty.includes('Genito-Urinary')) return 'NCHSGN 203';
                return 'NCHSGN 2XX';
            }
            
            if (subjectName.includes('Medical Surgical Nursing III')) {
                const specialty = subjectName.split(':')[1]?.trim() || '';
                if (specialty.includes('Endocrine')) return 'NCHSGN 209';
                if (specialty.includes('Neurological')) return 'NCHSGN 210';
                return 'NCHSGN 2XX';
            }
            
            if (subjectName.includes('Midwifery')) {
                if (subjectName.includes('I')) return 'NCHSMW 110';
                if (subjectName.includes('II')) return 'NCHSMW 123';
                if (subjectName.includes('III')) return 'NCHSMW 205';
                if (subjectName.includes('IV')) return 'NCHSMW 214';
                return 'NCHSMW 2XX';
            }
            
            if (subjectName.includes('Community Health')) {
                if (subjectName.includes('I')) return 'NCHSCH 125';
                return 'NCHSCH 2XX';
            }
            
            const words = subjectName.split(' ');
            if (words.length === 1) {
                return subjectName.substring(0, 6).toUpperCase();
            }
            
            const skipWords = ['and', 'of', 'for', 'the', 'to', 'with', 'on', 'at'];
            let code = words
                .filter(w => !skipWords.includes(w.toLowerCase()))
                .map(w => w[0])
                .join('')
                .toUpperCase();
            
            if (code.length > 6) {
                code = code.substring(0, 6);
            }
            
            return code || 'N/A';
        }
        
        // ============================================================
        // UPDATE REGISTRATION LEGEND
        // ============================================================
        
        updateRegistrationLegend() {
            const legendContainer = document.getElementById('legend-content');
            const programBadge = document.getElementById('program-badge-legend');
            const passMarkDisplay = document.getElementById('pass-mark-legend');
            
            if (!legendContainer) return;
            
            const userProfile = window.currentUserProfile || window.db?.currentUserProfile || this.userProfile;
            const program = userProfile?.program || 'KRCHN';
            
            const tvetPrograms = ['DPOTT', 'DCH', 'DHRIT', 'DSL', 'DSW', 'DCJS', 'DHSS', 'DICT', 'DME',
                                  'CPOTT', 'CCH', 'CHRIT', 'CPC', 'CSL', 'CSW', 'CCJS', 'CAG', 'CHSS', 'CICT',
                                  'ACH', 'AAG', 'ASW', 'CCA', 'PTE', 'TVET'];
            const isTVET = tvetPrograms.includes(program);
            
            const passMark = isTVET ? 50 : 60;
            const retakeThreshold = 30;
            const programDisplay = isTVET ? 'TVET' : 'KRCHN Nursing';
            
            if (programBadge) {
                programBadge.textContent = `${isTVET ? '🔧' : '🎓'} ${programDisplay}`;
                programBadge.style.background = isTVET ? '#f59e0b' : '#4C1D95';
            }
            
            if (passMarkDisplay) {
                passMarkDisplay.textContent = `🎯 Pass Mark: ${passMark}% (${programDisplay})`;
            }
            
            legendContainer.innerHTML = `
                <div style="background: #f0fdf4; border-radius: 8px; padding: 12px 16px; border-left: 4px solid #059669;">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span style="background: #059669; color: white; padding: 2px 10px; border-radius: 12px; font-size: 10px; font-weight: 700;">REGULAR</span>
                        <span style="font-weight: 600; color: #065f46; font-size: 13px;">Normal Registration</span>
                    </div>
                    <p style="margin: 4px 0 0 0; font-size: 12px; color: #475569;">
                        <i class="fas fa-check-circle" style="color: #059669; font-size: 11px;"></i> 
                        First-time enrollment in a unit.
                    </p>
                </div>
                <div style="background: #fffbeb; border-radius: 8px; padding: 12px 16px; border-left: 4px solid #f59e0b;">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span style="background: #f59e0b; color: #78350f; padding: 2px 10px; border-radius: 12px; font-size: 10px; font-weight: 700;">SUPP</span>
                        <span style="font-weight: 600; color: #92400e; font-size: 13px;">Supplementary</span>
                    </div>
                    <p style="margin: 4px 0 0 0; font-size: 12px; color: #475569;">
                        <i class="fas fa-redo-alt" style="color: #f59e0b; font-size: 11px;"></i> 
                        <strong>Below ${passMark}%</strong> — One extra exam attempt.
                    </p>
                </div>
                <div style="background: #fef2f2; border-radius: 8px; padding: 12px 16px; border-left: 4px solid #dc2626;">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span style="background: #dc2626; color: white; padding: 2px 10px; border-radius: 12px; font-size: 10px; font-weight: 700;">RETAKE</span>
                        <span style="font-weight: 600; color: #991b1b; font-size: 13px;">Retake</span>
                    </div>
                    <p style="margin: 4px 0 0 0; font-size: 12px; color: #475569;">
                        <i class="fas fa-sync-alt" style="color: #dc2626; font-size: 11px;"></i> 
                        <strong>Below ${retakeThreshold}%</strong> — Full re-enrollment required.
                    </p>
                </div>
            `;
        }
        
        // ============================================================
        // EVENT LISTENERS
        // ============================================================
        
        initializeEventListeners() {
            document.addEventListener('userLoggedIn', (e) => {
                this.userProfile = e.detail?.userProfile;
                if (this.userProfile) {
                    this.studentId = this.userProfile.user_id || this.userProfile.id;
                    this.updateUserData();
                    this.fetchUnitCodes();
                    this.loadUnits();
                    this.loadSupplementaryData();
                    this.updateRegistrationLegend();
                    this.isInitialized = true;
                }
            });
            
            document.addEventListener('userProfileUpdated', (e) => {
                if (e.detail?.userProfile) {
                    this.userProfile = e.detail.userProfile;
                    this.studentId = this.userProfile.user_id || this.userProfile.id;
                    this.updateUserData();
                    this.updateRegistrationLegend();
                    if (!this.isInitialized) {
                        this.fetchUnitCodes();
                        this.loadUnits();
                        this.loadSupplementaryData();
                        this.isInitialized = true;
                    }
                }
            });
            
            document.addEventListener('appReady', () => {
                if (!this.isInitialized) this.tryLoadUser();
            });
            
            document.addEventListener('tabChanged', (e) => {
                if (e.detail?.tabId === 'hub-supplementary' && this.isInitialized) {
                    this.loadSupplementaryData();
                }
                if (e.detail?.tabId === 'hub-register' && this.isInitialized) {
                    this.loadUnits();
                }
            });
            
            if (this.refreshBtn) {
                this.refreshBtn.addEventListener('click', () => {
                    if (!this.isInitialized) return;
                    this.loadUnits();
                    this.loadSupplementaryData();
                });
            }
            
            if (this.submitBtn) {
                this.submitBtn.addEventListener('click', () => {
                    if (!this.isInitialized) return;
                    this.submitRegistration();
                });
            }
            
            if (this.selectAllCheckbox) {
                this.selectAllCheckbox.addEventListener('change', () => this.selectAllUnits());
            }
            
            if (this.regType) {
                this.regType.addEventListener('change', () => {
                    if (this.regType.value && this.isInitialized) {
                        this.loadAvailableUnits();
                    }
                });
            }
            
            if (this.blockFilter) {
                this.blockFilter.addEventListener('change', () => {
                    if (this.regType?.value && this.isInitialized) this.loadAvailableUnits();
                });
            }
            if (this.studyYearFilter) {
                this.studyYearFilter.addEventListener('change', () => {
                    if (this.regType?.value && this.isInitialized) this.loadAvailableUnits();
                });
            }
            
            if (this.unitTypeFilter) {
                this.unitTypeFilter.addEventListener('change', () => {
                    if (this.regType?.value && this.isInitialized) {
                        this.loadAvailableUnits();
                    }
                });
            }
            
            this.setupSupplementaryListeners();
            this.setupSubTabSwitching();
        }
        
        // ============================================================
        // SUB-TAB SWITCHING
        // ============================================================
        
        setupSubTabSwitching() {
            const subTabs = document.querySelectorAll('.reg-sub-tab');
            const regularContent = document.getElementById('regular-registration');
            const suppContent = document.getElementById('supplementary-registration');
            
            if (!subTabs.length) return;
            
            subTabs.forEach(tab => {
                tab.addEventListener('click', function(e) {
                    e.preventDefault();
                    const tabType = this.dataset.subtab;
                    
                    subTabs.forEach(t => {
                        t.classList.remove('active');
                        t.style.color = '#6b7280';
                        t.style.borderBottom = '3px solid transparent';
                    });
                    
                    this.classList.add('active');
                    this.style.color = '#4C1D95';
                    this.style.borderBottom = '3px solid #4C1D95';
                    
                    if (tabType === 'supplementary') {
                        if (regularContent) regularContent.style.display = 'none';
                        if (suppContent) {
                            suppContent.style.display = 'block';
                            if (window.studentDashboard) {
                                window.studentDashboard.loadSupplementaryData();
                            }
                        }
                    } else {
                        if (suppContent) suppContent.style.display = 'none';
                        if (regularContent) {
                            regularContent.style.display = 'block';
                            if (window.studentDashboard) {
                                window.studentDashboard.loadUnits();
                            }
                        }
                    }
                });
            });
        }
        
        // ============================================================
        // SUPPLEMENTARY LISTENERS
        // ============================================================
        
        setupSupplementaryListeners() {
            if (this.suppRegType) {
                this.suppRegType.addEventListener('change', () => {
                    this.loadEligibleUnits();
                });
            }
            
            const refreshBtn = document.getElementById('refreshSuppUnitsBtn');
            if (refreshBtn) {
                refreshBtn.addEventListener('click', () => {
                    this.loadEligibleUnits();
                });
            }
            
            const clearBtn = document.getElementById('clearSuppSelectionBtn');
            if (clearBtn) {
                clearBtn.addEventListener('click', () => {
                    document.querySelectorAll('.supp-unit-checkbox').forEach(cb => cb.checked = false);
                    this.updateSuppCount();
                });
            }
            
            if (this.selectAllSupp) {
                this.selectAllSupp.addEventListener('change', () => {
                    document.querySelectorAll('.supp-unit-checkbox:not([disabled])').forEach(cb => {
                        cb.checked = this.selectAllSupp.checked;
                    });
                    this.updateSuppCount();
                });
            }
            
            if (this.registerSuppBtn) {
                this.registerSuppBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (!this.isInitialized) {
                        this.showError('Please wait for login to complete');
                        return;
                    }
                    this.registerSupplementaryUnits();
                });
            }
        }
        
        formatUnitRegistrationCountdown(milliseconds) {
            const total = Math.max(0, Math.floor(milliseconds / 1000));
            const days = Math.floor(total / 86400);
            const hours = Math.floor((total % 86400) / 3600);
            const minutes = Math.floor((total % 3600) / 60);
            const seconds = total % 60;
            const pad = value => String(value).padStart(2, '0');
            return (days ? days + 'd ' : '') + pad(hours) + ':' + pad(minutes) + ':' + pad(seconds);
        }

        renderUnitRegistrationWindow(data) {
            this.unitRegistrationWindowData = data || {};
            this.unitRegistrationServerOffset = data?.server_now ? new Date(data.server_now).getTime() - Date.now() : 0;
            const badge = document.getElementById('registration-status-badge');
            const statusText = document.getElementById('regStatusText');
            const closesText = document.getElementById('registration-closes-text');
            const countdown = document.getElementById('registration-countdown');
            const closedBanner = document.getElementById('registration-closed-banner');
            const closedTitle = document.getElementById('registration-closed-title');
            const closedMessage = document.getElementById('registration-closed-message');
            const status = data?.status || (data?.is_open ? 'open' : 'manually_closed');
            const isOpen = data?.is_open === true;
            const opensAt = data?.opens_at ? new Date(data.opens_at).getTime() : null;
            const closesAt = data?.closes_at ? new Date(data.closes_at).getTime() : null;
            const kenyaDate = value => value ? new Date(value).toLocaleString('en-KE', {
                timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric',
                hour: 'numeric', minute: '2-digit', hour12: true
            }) + ' EAT' : '';

            if (badge) {
                badge.classList.remove('nchsm-status-loading', 'nchsm-status-open', 'nchsm-status-closed');
                badge.classList.add(isOpen ? 'nchsm-status-open' : 'nchsm-status-closed');
                badge.style.borderColor = isOpen ? '#86efac' : '#fecaca';
                badge.style.background = isOpen ? '#f0fdf4' : '#fff7f7';
            }
            if (statusText) statusText.textContent = status === 'scheduled' ? 'Registration scheduled' : isOpen ? 'Registration is open' : 'Registration is closed';
            if (closesText) {
                if (status === 'scheduled') closesText.textContent = 'Opens ' + kenyaDate(data.opens_at);
                else if (closesAt) closesText.textContent = 'Deadline: ' + kenyaDate(data.closes_at);
                else if (opensAt && !isOpen) closesText.textContent = 'Opens ' + kenyaDate(data.opens_at);
                else closesText.textContent = 'No closing deadline set';
            }
            if (closedBanner) closedBanner.hidden = isOpen;
            if (closedTitle) closedTitle.textContent = status === 'scheduled' ? 'Unit registration has not opened yet' : status === 'deadline_passed' ? 'The unit registration deadline has passed' : 'Unit registration is currently closed';
            if (closedMessage) closedMessage.textContent = status === 'scheduled'
                ? 'You can select and submit units when the registration window opens.'
                : data?.closed_message || 'The registration window has been closed by the Academic Administration.';
            this.unitRegistrationOpen = isOpen;
            this.unitRegistrationClosedMessage = data?.closed_message || 'Unit registration is currently closed. Please contact your institution administrator.';
            if (this.submitBtn) this.submitBtn.disabled = !isOpen;

            const updateCountdown = () => {
                const now = Date.now() + (this.unitRegistrationServerOffset || 0);
                const target = status === 'scheduled' ? opensAt : (isOpen && closesAt ? closesAt : null);
                if (countdown) {
                    if (target && target > now) {
                        countdown.hidden = false;
                        countdown.textContent = (status === 'scheduled' ? 'Opens in ' : 'Closes in ') + this.formatUnitRegistrationCountdown(target - now);
                    } else if (status === 'deadline_passed') {
                        countdown.hidden = false;
                        countdown.textContent = 'Registration deadline passed';
                    } else if (status === 'manually_closed') {
                        countdown.hidden = false;
                        countdown.textContent = 'Closed by institution';
                    } else {
                        countdown.hidden = true;
                        countdown.textContent = '';
                    }
                }
                const transitionDue = (status === 'scheduled' && opensAt && now >= opensAt) ||
                    (isOpen && closesAt && now >= closesAt);
                if (transitionDue && !this.unitRegistrationWindowTransitionHandled) {
                    this.unitRegistrationWindowTransitionHandled = true;
                    this.loadUnits().catch(error => console.warn('Registration window refresh failed:', error));
                } else if (!transitionDue) {
                    this.unitRegistrationWindowTransitionHandled = false;
                }
            };
            updateCountdown();
            if (this.unitRegistrationCountdownTimer) window.clearInterval(this.unitRegistrationCountdownTimer);
            this.unitRegistrationCountdownTimer = window.setInterval(updateCountdown, 1000);
            if (!this.unitRegistrationStatusPollTimer) {
                this.unitRegistrationStatusPollTimer = window.setInterval(async () => {
                    try {
                        const { data, error } = await this.getSupabase().rpc('get_my_unit_registration_control');
                        if (error) throw error;
                        const wasOpen = this.unitRegistrationOpen === true;
                        this.renderUnitRegistrationWindow(data || {});
                        if (wasOpen !== (data?.is_open === true)) await this.loadUnits();
                    } catch (error) {
                        console.warn('Unit registration status refresh failed:', error.message);
                    }
                }, 60000);
            }
        }

        async isUnitRegistrationOpen(showMessage = true) {
            const supabase = this.getSupabase();
            if (!supabase) throw new Error('Database not available');
            const { data, error } = await supabase.rpc('get_my_unit_registration_control');
            if (error) throw error;
            this.renderUnitRegistrationWindow(data || {});
            const isOpen = data?.is_open === true;
            if (!isOpen && showMessage) this.showError(this.unitRegistrationClosedMessage, 'warning');
            return isOpen;
        }

        // ============================================================
        // LOAD UNITS - REGULAR REGISTRATION (FIXED)
        // ============================================================
        
        async loadUnits() {
            // A login event, tab change and manual refresh can fire together.
            // Share one in-flight load instead of issuing duplicate catalogue queries.
            if (this.loadUnitsPromise) return this.loadUnitsPromise;
            this.loadUnitsPromise = (async () => {
                console.log('📥 Loading units...');
                if (!this.userProfile || !this.studentId) {
                    console.warn('⚠️ No user profile');
                    return;
                }
                const supabase = this.getSupabase();
                if (!supabase) throw new Error('Database is not available. Please refresh the portal.');
                try {
                    await this.loadAuthoritativeStudentProfile(supabase);
                    this.updateUserData();
                    this.catalogProgramCode = this.programCode;
                    await this.loadBlocks(supabase);
                    await this.fetchUnitCodes();
                    await this.loadRegisteredUnits(supabase);
                    await this.resolveSessionRegistrationEligibility(supabase);
                    const registrationOpen = await this.isUnitRegistrationOpen(false);
                    if (this.submitBtn) this.submitBtn.disabled =
                        !registrationOpen || this.registrationEligibility?.mode === 'blocked';
                    if (registrationOpen) {
                        await this.loadAvailableUnits(supabase);
                    } else if (this.availableBody) {
                        this.availableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:34px 18px;color:#b91c1c;"><i class="fas fa-lock" style="font-size:27px;display:block;margin-bottom:10px;"></i><strong>Unit registration is currently closed</strong><p style="margin:7px 0 0;color:#64748b;">' + this.escapeHtml(this.unitRegistrationClosedMessage) + '</p></td></tr>';
                    }
                    await this.loadMaxUnits(supabase);
                    await this.loadSupplementaryData();
                    console.log('✅ Units loaded successfully');
                } catch (error) {
                    console.error('❌ Error loading units:', error);
                    if (this.availableBody) this.availableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:30px;color:#b91c1c;">Unable to load unit registration: ' + this.escapeHtml(error.message || 'Please refresh and try again.') + '</td></tr>';
                    return;
                }
            })();
            try { return await this.loadUnitsPromise; }
            finally { this.loadUnitsPromise = null; }
        }
        
        // ============================================================
        // SESSION-REPORT GATE + FIRST-TIME ADMISSION PATH
        // New students with no academic history use their assigned
        // admission period. Continuing students need an approved report.
        // ============================================================
        async resolveSessionRegistrationEligibility(supabase) {
            const profile = this.userProfile || {};
            const institutionId = this.getInstitutionId();
            const ids = [...new Set([
                this.studentId, profile.user_id, profile.id, profile.student_id,
                profile.student_uuid, profile.admission_number
            ].filter(Boolean).map(String))];
            if (!institutionId || !ids.length) throw new Error('Student identity could not be verified for unit registration.');

            const { data: reports, error: reportError } = await supabase
                .from('session_reports')
                .select('id,student_id,session,academic_year,approval_status,submitted_at')
                .eq('institution_id', institutionId)
                .in('student_id', ids)
                .order('submitted_at', { ascending: false })
                .limit(20);
            if (reportError) throw reportError;

            const latestReport = (reports || [])[0] || null;
            const statusOf = report => String(report?.approval_status || '').toLowerCase();
            // The database unlocks registration once any report is approved. A later
            // pending, rejected or reversed report does not take that away.
            const hasApproval = (reports || []).some(report => statusOf(report) === 'approved');
            const configuredFirstPeriod = this.academicStructure?.periods?.[0]?.name || '';
            const assignedPeriod = String(
                profile.current_block || profile.block || profile.current_semester ||
                profile.semester || profile.current_term || profile.term || configuredFirstPeriod
            ).trim();
            const assignedYearRaw = profile.year_of_study || profile.study_year ||
                profile.current_year || profile.year || '1';
            const assignedYear = Number(String(assignedYearRaw).match(/[0-9]+/)?.[0]) || null;
            const studentType = String(profile.student_type || '').trim().toLowerCase().replace(/[ -]+/g, '_');
            const isExplicitlyNew = ['new', 'new_student', 'first_time', 'first_year'].includes(studentType);
            // No student type: the database says whether this is a current intake
            // still in its first period (the same rule its trigger applies).
            let isFirstPeriodIntake = false;
            if (!latestReport && !studentType) {
                const { data, error } = await supabase.rpc('my_first_period_intake');
                if (error) console.warn('First-period intake check unavailable:', error.message);
                isFirstPeriodIntake = data === true;
            }
            // Signed up during this academic period: they cannot report for the period
            // they are already in, so they register for it (same rule as the database).
            let registeredThisPeriod = false;
            if (!latestReport && !isExplicitlyNew && !isFirstPeriodIntake) {
                const { data, error } = await supabase.rpc('my_registration_is_this_period');
                if (error) console.warn('Current-period registration check unavailable:', error.message);
                registeredThisPeriod = data === true;
            }
            const yearRecorded = Boolean(profile.year_of_study || profile.study_year || profile.current_year || profile.year);
            const hasInitialPlacement = Boolean((isExplicitlyNew || isFirstPeriodIntake || registeredThisPeriod) && assignedPeriod && assignedYear);

            let mode = 'blocked';
            let message = 'Your next academic period is not yet approved. Submit your Session Report and wait for institutional approval.';
            // A new student stays open for their first period until a Session Report is
            // approved: a pending or rejected one does not lock them out (same rule as the database).
            if (!hasApproval && hasInitialPlacement) {
                mode = 'initial';
                message = registeredThisPeriod
                    ? 'You registered during the current period, so you can register its units without a Session Report.'
                    : 'Your initial academic placement is active. You can register units for your assigned first period.';
                if (this.blockFilter) {
                    this.blockFilter.value = assignedPeriod;
                    this.blockFilter.disabled = true;
                    this.blockFilter.title = 'Your first academic period is assigned by your institution.';
                }
                // A year that was never recorded must not be locked to the default.
                if (this.studyYearFilter && (yearRecorded || !registeredThisPeriod)) {
                    this.studyYearFilter.value = String(assignedYear);
                    this.studyYearFilter.disabled = true;
                    this.studyYearFilter.title = 'Your initial year of study is assigned by your institution.';
                }
            } else if (hasApproval) {
                mode = 'continuing';
                const later = {
                    pending: ' Your report for the next period is still awaiting approval.',
                    rejected: ' Your last report was not approved; submit a new one for your next period.',
                    reversed: ' Your latest approval was reversed.'
                }[statusOf(latestReport)] || '';
                message = 'Unit registration is open for your approved academic period.' + later;
                const currentPeriod = String(
                    profile.current_block || profile.block || profile.current_semester ||
                    profile.semester || profile.current_term || profile.term || ''
                ).trim();
                if (currentPeriod && this.blockFilter) {
                    this.blockFilter.value = currentPeriod;
                    this.blockFilter.disabled = true;
                    this.blockFilter.title = 'Your approved session determines the registration period.';
                }
                const currentYear = Number(String(profile.year_of_study || profile.study_year || profile.current_year || profile.year || '').match(/[0-9]+/)?.[0]);
                if (currentYear && this.studyYearFilter) {
                    this.studyYearFilter.value = String(currentYear);
                    this.studyYearFilter.disabled = true;
                    this.studyYearFilter.title = 'Your approved academic year determines the registration catalogue.';
                }
            } else if (statusOf(latestReport) === 'reversed') {
                message = 'Your session approval was reversed. Submit a new Session Report or contact your institution before registering units.';
            } else if (statusOf(latestReport) === 'rejected') {
                message = 'Your Session Report was not approved. Submit a new one; unit registration unlocks when it is approved.';
            } else if (latestReport) {
                message = 'Your Session Report is still awaiting approval. Unit registration will unlock after approval.';
            } else if (!hasInitialPlacement && !latestReport) {
                message = studentType === 'continuing'
                    ? 'Continuing students must submit a Session Report for the next academic period before registering units.'
                    : 'Your student type or initial academic placement has not been confirmed. Contact your institution administrator.';
            }

            this.registrationEligibility = { mode, message, period: assignedPeriod, year: assignedYear };
            const host = this.blockFilter?.parentElement?.parentElement ||
                this.availableBody?.closest('table')?.parentElement;
            if (host) {
                let banner = document.getElementById('session-registration-eligibility');
                if (!banner) {
                    banner = document.createElement('div');
                    banner.id = 'session-registration-eligibility';
                    banner.style.cssText = 'margin:12px 0;padding:12px 15px;border-radius:12px;font-size:13px;line-height:1.5;';
                    host.parentElement?.insertBefore(banner, host);
                }
                banner.textContent = message;
                banner.style.background = mode === 'blocked' ? '#fff7ed' : '#ecfdf5';
                banner.style.color = mode === 'blocked' ? '#9a3412' : '#065f46';
                banner.style.border = '1px solid ' + (mode === 'blocked' ? '#fed7aa' : '#a7f3d0');
            }
            if (mode === 'blocked') {
                if (this.submitBtn) this.submitBtn.disabled = true;
                if (this.availableBody) this.availableBody.innerHTML =
                    '<tr><td colspan="7" style="text-align:center;padding:34px 18px;color:#9a3412;"><i class="fas fa-lock" style="font-size:25px;display:block;margin-bottom:9px;"></i><strong>Unit registration is locked</strong><p style="margin:7px 0 0;">' +
                    this.escapeHtml(message) + '</p></td></tr>';
            }
            return this.registrationEligibility;
        }

        // ============================================================
        // LOAD REGISTERED UNITS (FIXED)
        // ============================================================
        
        async loadRegisteredUnits(supabase) {
            try {
                const { data, error } = await supabase
                    .from('student_unit_registrations')
                    .select('*')
                    .eq('student_id', this.studentId)
                    .eq('institution_id', this.getInstitutionId())
                    .order('submitted_date', { ascending: false });
                
                if (error) throw error;
                
                this.registeredUnits = data || [];
                console.log(`📊 Loaded ${this.registeredUnits.length} registered units`);
                
                // ✅ FIX: Await the async display function
                await this.displayRegisteredUnits();
                
            } catch (error) {
                console.error('Error loading registered units:', error);
                this.registeredUnits = [];
                await this.displayRegisteredUnits();
                throw error;
            }
        }
        
       // ============================================================
// LOAD AVAILABLE UNITS - UPDATED (Only Normal)
// ============================================================

async loadAvailableUnits(supabase) {
    if (this.registrationEligibility?.mode === 'blocked') return;
    if (this.registrationEligibility?.mode === 'initial') {
        if (this.blockFilter) this.blockFilter.value = this.registrationEligibility.period;
        if (this.studyYearFilter) this.studyYearFilter.value = String(this.registrationEligibility.year);
    }
    const regType = this.regType?.value;
    
    if (!regType) {
        if (this.availableBody) {
            this.availableBody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:40px; color:#94a3b8;"><i class="fas fa-hand-pointer" style="font-size:32px; display:block; margin-bottom:10px;"></i><p>Select Registration Type first</p></td></tr>';
        }
        return;
    }
    
    try {
        console.log('🔄 Loading fresh available units from database...');
        
        const supabase = this.getSupabase();
        if (!supabase) throw new Error('Database not available');
        
        // Refresh the complete registration records. Do not replace the cache with
        // a partial unit_code/status projection: the registered-units table needs
        // the full rows (names, dates, approval state and grades).
        await this.loadRegisteredUnits(supabase);
        
        // Build query for catalog - ONLY NORMAL UNITS
        const institutionId = this.getInstitutionId();
        const programCode = String(this.catalogProgramCode || this.academicStructure?.program?.program_code || this.programCode || '').trim().toUpperCase();
        if (!institutionId || !programCode) {
            throw new Error('Your school or programme could not be resolved. Please sign out and sign in again.');
        }
        let query = supabase
            .from('units_catalog')
            .select('*')
            .eq('institution_id', institutionId)
            .eq('program', programCode)
            .eq('status', 'active');
        
        const studyYear = this.studyYearFilter?.value;
        if (studyYear) query = query.eq('year', Number(studyYear));
        const block = this.blockFilter?.value;
        if (block && block !== "") {
            // Semester labels repeat every study year; always pair this with year.
            query = query.eq('term', block);
        }
        
        const unitType = this.unitTypeFilter?.value;
        if (unitType && unitType !== "") {
            query = query.eq('unit_type', unitType);
        }
        
        const { data, error } = await query.order('block').order('unit_code');
        
        if (error) throw error;
        
        this.allUnits = data || [];
        
        // ✅ Filter out registered units using fresh data
        const registeredCodes = new Set(this.registeredUnits.map(u => u.unit_code));
        this.allUnits = this.allUnits.filter(u => !registeredCodes.has(u.unit_code));
        
        console.log(`📊 Available units: ${this.allUnits.length}`);
        this.displayAvailableUnits();
        
    } catch (error) {
        console.error('Error loading available units:', error);
        if (this.availableBody) {
            this.availableBody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:40px; color:#dc2626;"><i class="fas fa-exclamation-circle" style="font-size:32px; display:block; margin-bottom:10px;"></i><p>Error loading units: ' + error.message + '</p></td></tr>';
        }
    }
}
        
        // ============================================================
        // LOAD MAX UNITS
        // ============================================================
        
        async loadMaxUnits() {
            // Unit registration has no fixed maximum-count restriction.
            this.maxUnits = Number.POSITIVE_INFINITY;
            const maxUnitsSpan = document.getElementById('maxUnitsAllowed');
            if (maxUnitsSpan) {
                const limitLabel = maxUnitsSpan.closest('[data-unit-limit], .unit-limit-info, .max-units-info');
                if (limitLabel) limitLabel.hidden = true;
                else maxUnitsSpan.textContent = 'No fixed limit';
            }
        }
        
        // ============================================================
        // LOAD BLOCKS
        // ============================================================
        
        async loadBlocks(supabase) {
            try {
                const profile = this.userProfile || window.currentUserProfile || window.db?.currentUserProfile || {};
                const institutionId = this.getInstitutionId();
                const requestedProgramCode = String(profile.program || this.programCode || '').trim().toUpperCase();
                if (!institutionId || !requestedProgramCode) throw new Error('Institution and programme are required to load your academic periods.');
                if (!window.CampusAcademicStructure?.resolve) {
                    throw new Error('The institution academic-structure settings could not be loaded.');
                }

                // Always refresh the tenant/programme configuration so students see
                // exactly the active Blocks, Semesters or Terms configured by their institution.
                const structure = await window.CampusAcademicStructure.resolve(
                    supabase, institutionId, requestedProgramCode, { refresh: true }
                );
                this.academicStructure = structure;
                this.catalogProgramCode = String(structure?.program?.program_code || requestedProgramCode).trim().toUpperCase();
                const periods = Array.isArray(structure?.periods) ? structure.periods : [];
                const periodType = structure?.type || 'Block';
                const plural = structure?.plural || (periodType === 'Semester' ? 'Semesters' : periodType === 'Term' ? 'Terms' : 'Blocks');

                if (this.blockFilter) {
                    const previous = this.blockFilter.value;
                    this.blockFilter.innerHTML = '';
                    const placeholder = document.createElement('option');
                    placeholder.value = '';
                    placeholder.textContent = periods.length ? 'All ' + plural : 'No ' + plural.toLowerCase() + ' configured';
                    this.blockFilter.appendChild(placeholder);
                    periods.forEach(period => {
                        const name = String(period.name || '').trim();
                        if (!name) return;
                        const option = document.createElement('option');
                        option.value = name;
                        option.textContent = name;
                        this.blockFilter.appendChild(option);
                    });
                    this.blockFilter.disabled = periods.length === 0;
                    this.blockFilter.setAttribute('aria-label', 'Filter by ' + periodType.toLowerCase());
                    const studentPeriod = String(profile.current_block || profile.block || profile.term || '').trim();
                    const preferred = periods.some(p => p.name === previous) ? previous : studentPeriod;
                    if (preferred && periods.some(p => p.name === preferred)) this.blockFilter.value = preferred;
                    else this.blockFilter.value = '';
                    this.blockFilter.title = periods.length
                        ? 'Periods are managed by your institution under Academic Structure.'
                        : 'Ask your institution administrator to configure active ' + plural.toLowerCase() + ' for this programme.';
                }
                this.academicStructure = structure;

                // Study year is a separate dimension from semester. Semester 1
                // and Semester 2 repeat in every year of a multi-year programme.
                const yearResult = await supabase.from('units_catalog')
                    .select('year').eq('institution_id', institutionId)
                    .eq('program', this.catalogProgramCode).eq('status', 'active')
                    .not('year', 'is', null).order('year', { ascending: true });
                if (yearResult.error) throw yearResult.error;
                const years = [...new Set((yearResult.data || []).map(row => Number(row.year))
                    .filter(year => Number.isInteger(year) && year > 0))].sort((a,b) => a-b);
                if (!this.studyYearFilter && this.blockFilter) {
                    this.studyYearFilter = document.createElement('select');
                    this.studyYearFilter.id = 'StudyYearFilter';
                    this.studyYearFilter.className = this.blockFilter.className || '';
                    this.studyYearFilter.style.cssText = this.blockFilter.style.cssText || '';
                    this.blockFilter.parentNode.insertBefore(this.studyYearFilter, this.blockFilter);
                    this.studyYearFilter.addEventListener('change', () => {
                        if (this.regType?.value && this.isInitialized) this.loadAvailableUnits();
                    });
                }
                if (this.studyYearFilter) {
                    const previousYear = this.studyYearFilter.value;
                    this.studyYearFilter.replaceChildren();
                    const yearPlaceholder = document.createElement('option');
                    yearPlaceholder.value = '';
                    yearPlaceholder.textContent = years.length ? 'All study years' : 'No study years configured';
                    this.studyYearFilter.appendChild(yearPlaceholder);
                    years.forEach(year => {
                        const option = document.createElement('option');
                        option.value = String(year);
                        option.textContent = 'Year ' + year;
                        this.studyYearFilter.appendChild(option);
                    });
                    const rawProfileYear = profile.year_of_study || profile.study_year || profile.current_year || profile.year || '';
                    const profileYear = Number(String(rawProfileYear).match(/[0-9]+/)?.[0]) || null;
                    const preferredYear = years.includes(Number(previousYear)) ? Number(previousYear) :
                        (profileYear && years.includes(profileYear) ? profileYear : null);
                    this.studyYearFilter.value = preferredYear ? String(preferredYear) : '';
                    this.studyYearFilter.disabled = years.length === 0;
                    this.studyYearFilter.setAttribute('aria-label', 'Filter by year of study');
                }
            } catch (error) {
                console.error('Error loading institution academic periods:', error);
                if (this.blockFilter) {
                    this.blockFilter.innerHTML = '<option value="">Academic periods unavailable</option>';
                    this.blockFilter.disabled = true;
                    this.blockFilter.title = error.message || 'Institution academic settings are unavailable.';
                }
                throw error;
            }
        }
// ============================================================
// UPDATE SELECTED COUNT - UPDATED
// ============================================================

updateSelectedCount() {
    const checkboxes = document.querySelectorAll('.unit-checkbox:checked');
    const count = checkboxes.length;
    
    // Update the selected count display
    const countDisplay = document.getElementById('selectedUnitsCount');
    if (countDisplay) {
        countDisplay.textContent = count;
    }
    
    // ✅ Update the register button
    const registerBtn = document.getElementById('submitRegistrationBtn');
    if (registerBtn) {
        if (count > 0) {
            registerBtn.style.display = 'flex';
            registerBtn.innerHTML = `<i class="fas fa-paper-plane"></i> Register ${count} Selected Unit${count > 1 ? 's' : ''}`;
            registerBtn.style.opacity = '1';
            registerBtn.style.cursor = 'pointer';
        } else {
            registerBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit';
            registerBtn.style.opacity = '0.6';
            registerBtn.style.cursor = 'not-allowed';
        }
    }
    
    // Update "Select All" checkbox state
    const selectAll = this.selectAllCheckbox || document.getElementById('selectAllUnits');
    if (selectAll) {
        const allCheckboxes = document.querySelectorAll('#availableUnitsBody .unit-checkbox:not([disabled])');
        const checkedCheckboxes = document.querySelectorAll('#availableUnitsBody .unit-checkbox:not([disabled]):checked');
        selectAll.checked = allCheckboxes.length > 0 && checkedCheckboxes.length === allCheckboxes.length;
        selectAll.indeterminate = checkedCheckboxes.length > 0 && checkedCheckboxes.length < allCheckboxes.length;
    }
}


        
      // ============================================================
// DISPLAY AVAILABLE UNITS - UPDATED
// ============================================================

displayAvailableUnits() {
    if (!this.availableBody) return;
    
    const regType = this.regType?.value;
    
    // ✅ Only show Normal units in regular tab
    if (regType !== 'Normal') {
        this.availableBody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center; padding:40px; color:#94a3b8;">
                    <i class="fas fa-info-circle" style="font-size:32px; display:block; margin-bottom:10px;"></i>
                    <p>Please select "Normal Registration" to see available units.</p>
                    <p style="font-size:12px; margin-top:4px;">For Supplementary/Retake, use the Supplementary tab above.</p>
                </td>
            </tr>
        `;
        if (this.selectAllCheckbox) {
            this.selectAllCheckbox.checked = false;
            this.selectAllCheckbox.indeterminate = false;
        }
        const availableSummary = document.getElementById('nchsm-available-summary');
        if (availableSummary) availableSummary.textContent = '0';
        return;
    }
    
    let displayUnits = this.allUnits;
    
    if (displayUnits.length === 0) {
        this.availableBody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center; padding:40px; color:#94a3b8;">
                    <i class="fas fa-check-circle" style="font-size:32px; color:#10b981; display:block; margin-bottom:10px;"></i>
                    <p>No units available for registration.</p>
                    <p style="font-size:12px; margin-top:4px;">You may have already registered all available units.</p>
                </td>
            </tr>
        `;
        if (this.selectAllCheckbox) {
            this.selectAllCheckbox.checked = false;
            this.selectAllCheckbox.indeterminate = false;
        }
        const availableSummary = document.getElementById('nchsm-available-summary');
        if (availableSummary) availableSummary.textContent = '0';
        return;
    }
    
    // ✅ Use fresh registeredUnits
    const registeredCodes = new Set(this.registeredUnits.map(u => u.unit_code));
    
    let html = '';
    for (const unit of displayUnits) {
        const isRegistered = registeredCodes.has(unit.unit_code);
        
        // ✅ Determine unit type color
        let typeColor = '#2563eb';
        let typeBg = '#dbeafe';
        if (unit.unit_type === 'Elective') {
            typeColor = '#d97706';
            typeBg = '#fef3c7';
        } else if (unit.unit_type === 'Clinical') {
            typeColor = '#059669';
            typeBg = '#d1fae5';
        }
        
        html += `<tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.2s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='white'">
            <td style="text-align:center; padding:12px 16px;">
                ${!isRegistered ? `<input type="checkbox" class="unit-checkbox" data-code="${this.escapeHtml(unit.unit_code)}" style="width:16px; height:16px; cursor:pointer; accent-color:#4C1D95;">` : '<span style="color:#94a3b8;">—</span>'}
            </td>
            <td style="padding:12px 16px; font-weight:600; color:#0A3D62;">${this.escapeHtml(unit.unit_code)}</td>
            <td style="padding:12px 16px;">${this.escapeHtml(unit.unit_name)}</td>
            <td style="padding:12px 16px;"><span style="background:#f3f4f6; padding:2px 12px; border-radius:12px; font-size:12px;">${this.escapeHtml(unit.block)}</span></td>
            <td style="padding:12px 16px; text-align:center;">
                <span style="background:${typeBg}; color:${typeColor}; padding:2px 12px; border-radius:12px; font-size:11px; font-weight:600;">${this.escapeHtml(unit.unit_type || 'Core')}</span>
            </td>
            <td style="padding:12px 16px; text-align:center; font-weight:600;">${unit.credits || 3}</td>
            <td style="padding:12px 16px; text-align:center;">
                <span class="status-available">${isRegistered ? 'Registered' : 'Available'}</span>
            </td>
        </tr>`;
    }
    
    // Prevent selections from a previous year/semester being submitted
    // against a newly filtered catalogue.
    this.availableBody.querySelectorAll('.unit-checkbox:checked').forEach(cb => { cb.checked = false; });
    this.availableBody.innerHTML = html;

    const availableSummary = document.getElementById('nchsm-available-summary');
    if (availableSummary) availableSummary.textContent = displayUnits.length;

    // A freshly loaded unit list must never inherit a stale "Select All" state.
    if (this.selectAllCheckbox) {
        this.selectAllCheckbox.checked = false;
        this.selectAllCheckbox.indeterminate = false;
    }

    this.updateSelectedCount();
    this.attachCheckboxEvents();
}



        // ============================================================
        // SELECT / DESELECT ALL AVAILABLE UNITS
        // ============================================================

        selectAllUnits() {
            const selectAll = this.selectAllCheckbox || document.getElementById('selectAllUnits');
            if (!selectAll) return;

            const checkboxes = document.querySelectorAll(
                '#availableUnitsBody .unit-checkbox:not([disabled])'
            );

            const shouldSelect = Boolean(selectAll.checked);
            checkboxes.forEach(cb => {
                cb.checked = shouldSelect;
            });

            this.updateSelectedCount();
        }

        // ============================================================
        // UPDATE SELECTED COUNT - UPDATED
        // ============================================================

        updateSelectedCount() {
    const checkboxes = document.querySelectorAll('.unit-checkbox:checked');
    const count = checkboxes.length;
    
    // Update the selected count display
    const countDisplay = document.getElementById('selectedUnitsCount');
    if (countDisplay) {
        countDisplay.textContent = count;
    }
    
    // ✅ Update the register button
    const registerBtn = document.getElementById('submitRegistrationBtn');
    if (registerBtn) {
        if (count > 0) {
            registerBtn.style.display = 'flex';
            registerBtn.innerHTML = `<i class="fas fa-paper-plane"></i> Register ${count} Selected Unit${count > 1 ? 's' : ''}`;
            registerBtn.style.opacity = '1';
            registerBtn.style.cursor = 'pointer';
        } else {
            registerBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit';
            registerBtn.style.opacity = '0.6';
            registerBtn.style.cursor = 'not-allowed';
        }
    }
    
    // Update "Select All" checkbox state
    const selectAll = this.selectAllCheckbox || document.getElementById('selectAllUnits');
    if (selectAll) {
        const allCheckboxes = document.querySelectorAll('#availableUnitsBody .unit-checkbox:not([disabled])');
        const checkedCheckboxes = document.querySelectorAll('#availableUnitsBody .unit-checkbox:not([disabled]):checked');
        selectAll.checked = allCheckboxes.length > 0 && checkedCheckboxes.length === allCheckboxes.length;
        selectAll.indeterminate = checkedCheckboxes.length > 0 && checkedCheckboxes.length < allCheckboxes.length;
    }
}
    
        // ============================================================
// ATTACH CHECKBOX EVENTS
// ============================================================

attachCheckboxEvents() {
    const checkboxes = document.querySelectorAll('.unit-checkbox');
    
    checkboxes.forEach(cb => {
        cb.onchange = () => this.updateSelectedCount();
    });
}
        // ============================================================
        // DISPLAY REGISTERED UNITS - CHECKS PUBLISHED MARKS
        // ============================================================
        
        async displayRegisteredUnits() {
            if (!this.registeredBody) return;
            
            const pendingCount = this.registeredUnits.filter(u => u.status === 'pending').length;
            const approvedCount = this.registeredUnits.filter(u => u.status === 'approved' && !u.grade).length;
            const completedCount = this.registeredUnits.filter(u => u.status === 'completed' || u.grade).length;
            const suppCount = this.registeredUnits.filter(u => u.reg_type === 'Supplementary' || u.reg_type === 'Retake').length;
            
            if (this.pendingCountDisplay) this.pendingCountDisplay.textContent = pendingCount;
            if (this.approvedCountDisplay) this.approvedCountDisplay.textContent = approvedCount;
            if (this.completedCountDisplay) this.completedCountDisplay.textContent = completedCount;
            if (this.suppCountDisplay) this.suppCountDisplay.textContent = suppCount;

            const countEl = document.getElementById('registeredUnitsCount');
            if (countEl) countEl.textContent = this.registeredUnits.length + ' units';

            const totalEl = document.getElementById('registeredUnitsTotal');
            if (totalEl) totalEl.textContent = this.registeredUnits.length + ' units';

            // Modern dashboard summary cards
            const registeredSummary = document.getElementById('nchsm-registered-summary');
            const pendingSummary = document.getElementById('nchsm-pending-summary');
            const approvedSummary = document.getElementById('nchsm-approved-summary');
            const suppSummary = document.getElementById('nchsm-supp-summary');
            if (registeredSummary) registeredSummary.textContent = this.registeredUnits.length;
            if (pendingSummary) pendingSummary.textContent = pendingCount;
            if (approvedSummary) approvedSummary.textContent = approvedCount;
            if (suppSummary) suppSummary.textContent = suppCount;
            
            if (this.registeredUnits.length === 0) {
                this.registeredBody.innerHTML = `
                    <tr>
                        <td colspan="7" style="text-align:center; padding:60px 20px; color:#94a3b8;">
                            <div style="font-size:48px; margin-bottom:12px; opacity:0.3;"><i class="fas fa-clipboard-list"></i></div>
                            <p style="font-weight:500; color:#1e293b;">No units registered yet</p>
                        </td>
                    </tr>
                `;
                return;
            }
            
            // ✅ Get published marks for this student
            const supabase = this.getSupabase();
            const user = this.userProfile || window.currentUserProfile;
            const admissionNumber = user?.student_id || user?.admission_number || user?.user_id;
            
            let publishedGrades = new Map(); // unit_code -> {grade, score}
            
            if (supabase && admissionNumber) {
                try {
                    const { data: marks, error } = await supabase
                        .from('student_marks')
                        .select('subject_name, final_score, grade, published')
                        .eq('admission_number', admissionNumber)
                        .eq('published', true);
                    
                    if (!error && marks) {
                        // Build catalog mapping for subject name to unit code
                        const { data: catalog } = await supabase
                            .from('units_catalog')
                            .select('unit_code, unit_name')
                            .eq('institution_id', this.getInstitutionId())
                            .eq('program', String(this.programCode || '').trim().toUpperCase());
                        
                        const catalogMap = {};
                        if (catalog) {
                            catalog.forEach(u => {
                                catalogMap[u.unit_name] = u.unit_code;
                            });
                        }
                        
                        marks.forEach(mark => {
                            let unitCode = null;
                            // Try to find by subject name
                            for (const [name, code] of Object.entries(catalogMap)) {
                                if (mark.subject_name.includes(name) || name.includes(mark.subject_name)) {
                                    unitCode = code;
                                    break;
                                }
                            }
                            if (unitCode) {
                                publishedGrades.set(unitCode, {
                                    grade: mark.grade || '',
                                    score: mark.final_score || 0
                                });
                            }
                        });
                        
                        console.log(`📊 Found ${publishedGrades.size} published marks for display`);
                    }
                } catch (e) {
                    console.warn('Could not fetch published marks:', e);
                }
            }
            
            // Some older registration rows contain the unit code but not the unit
            // name/block/type. Resolve those fields from the live units catalog so
            // the Registered Units table never shows an empty Unit Name when the
            // catalog contains the matching unit.
            let catalogByCode = {};
            if (supabase) {
                try {
                    const { data: catalogRows } = await supabase
                        .from('units_catalog')
                        .select('unit_code, unit_name, block, unit_type, credits')
                        .eq('institution_id', this.getInstitutionId())
                        .eq('program', String(this.programCode || '').trim().toUpperCase());

                    (catalogRows || []).forEach(row => {
                        if (row.unit_code) catalogByCode[row.unit_code] = row;
                    });
                } catch (catalogError) {
                    console.warn('Could not resolve registered unit details from catalog:', catalogError);
                }
            }

            let html = '';
            for (const unit of this.registeredUnits) {
                const catalogUnit = catalogByCode[unit.unit_code] || {};
                const displayUnitName = unit.unit_name || catalogUnit.unit_name || 'Unit name unavailable';
                const displayBlock = unit.block || catalogUnit.block || '—';
                const displayUnitType = unit.unit_type || catalogUnit.unit_type || 'Core';
                const displayCredits = unit.credits || catalogUnit.credits || 3;
                // ✅ Check if this unit has a published mark
                const publishedMark = publishedGrades.get(unit.unit_code);
                const hasPublishedGrade = !!publishedMark;
                
                let statusText = unit.status || 'Pending';
                let statusColor = '#f59e0b';
                let statusBg = '#fef3c7';
                let statusBadge = '';
                
                if (hasPublishedGrade) {
                    // ✅ Unit has a published mark - show Pass/Fail
                    const grade = publishedMark.grade || '';
                    const isPassing = ['A', 'B', 'C', 'PASS'].includes(grade.toUpperCase());
                    statusText = 'Completed';
                    statusColor = '#10b981';
                    statusBg = '#d1fae5';
                    statusBadge = isPassing ? 
                        '<span style="background:#d1fae5; color:#065f46; padding:2px 10px; border-radius:12px; font-size:10px; font-weight:600; display:inline-block; margin-top:2px;">🟢 Passed</span>' :
                        '<span style="background:#fee2e2; color:#991b1b; padding:2px 10px; border-radius:12px; font-size:10px; font-weight:600; display:inline-block; margin-top:2px;">🔴 Failed</span>';
                } else if (unit.status === 'approved') {
                    statusText = 'Approved';
                    statusColor = '#3b82f6';
                    statusBg = '#dbeafe';
                } else if (unit.status === 'rejected') {
                    statusText = 'Rejected';
                    statusColor = '#dc2626';
                    statusBg = '#fee2e2';
                } else if (unit.status === 'pending') {
                    statusText = 'Pending';
                    statusColor = '#f59e0b';
                    statusBg = '#fef3c7';
                }
                
                const isSupplementary = unit.reg_type === 'Supplementary' || unit.reg_type === 'Retake';
                const regBadge = `<span style="background:${isSupplementary ? '#fef3c7' : '#e0e7ff'}; color:${isSupplementary ? '#B45309' : '#4C1D95'}; padding:2px 10px; border-radius:12px; font-size:10px; font-weight:600;">
                    ${this.escapeHtml(unit.reg_type || 'Normal')}
                </span>`;
                
                const dateValue = unit.completed_at || unit.submitted_date || unit.created_at || unit.updated_at;
                const dateDisplay = dateValue ? new Date(dateValue).toLocaleDateString() : '—';
                
                let actionButtons = '—';
                if (unit.status === 'pending') {
                    actionButtons = `<button onclick="window.dropUnit('${unit.unit_code}')" 
                        style="background:#fee2e2; color:#991b1b; border:none; padding:4px 12px; border-radius:6px; cursor:pointer; font-size:11px; font-weight:600;">
                        <i class="fas fa-trash"></i> Drop
                    </button>`;
                }
                
                html += `<tr>
                    <td style="padding:12px 16px;"><strong>${this.escapeHtml(unit.unit_code)}</strong></td>
                    <td style="padding:12px 16px; min-width:240px;">
                        <div style="font-weight:600; color:#0f172a; line-height:1.35;">${this.escapeHtml(displayUnitName)}</div>
                        ${unit.unit_name ? '' : '<div style="font-size:10px; color:#94a3b8; margin-top:3px;"><i class="fas fa-database"></i> Catalog details</div>'}
                    </td>
                    <td style="padding:12px 16px;">${this.escapeHtml(displayBlock)}</td>
                    <td style="padding:12px 16px; text-align:center;">${regBadge}</td>
                    <td style="padding:12px 16px; text-align:center;">
                        <span style="background:${statusBg}; color:${statusColor}; padding:4px 14px; border-radius:20px; font-size:12px; font-weight:600; display:inline-block;">
                            ${statusText}
                        </span>
                        ${statusBadge}
                    </td>
                    <td style="padding:12px 16px; text-align:center; font-size:12px;">${dateDisplay}</td>
                    <td style="padding:12px 16px; text-align:center;">${actionButtons}</td>
                </tr>`;
            }
            
            this.registeredBody.innerHTML = html;
        }
        
        // ============================================================
        // SUBMIT REGISTRATION - FIXED (Checks Database Directly)
        // ============================================================
        
        async submitRegistration() {
            try {
                const supabaseForEligibility = this.getSupabase();
                if (!supabaseForEligibility) throw new Error('Database is not available. Please refresh the portal.');
                await this.loadRegisteredUnits(supabaseForEligibility);
                const eligibility = await this.resolveSessionRegistrationEligibility(supabaseForEligibility);
                if (eligibility?.mode === 'blocked') {
                    this.showError(eligibility.message || 'Session approval is required before unit registration.', 'warning');
                    return;
                }
                if (!(await this.isUnitRegistrationOpen(true))) return;
                const clearance = await window.CampusFinanceClearance.get(this.userProfile);
                if (!clearance.cleared) {
                    this.showError('Finance clearance pending. Your account shows ' + Math.round(clearance.percentage) + '% paid; your institution requires ' + clearance.threshold + '%. Please contact Finance or make a payment.', 'warning');
                    return;
                }
            } catch (gateError) {
                this.showError('Unable to verify unit registration status: ' + gateError.message, 'error');
                return;
            }

            if (this.isSubmitting) {
                this.showError('Please wait...', 'warning');
                return;
            }

            const regType = String(this.regType?.value || '').trim();
            if (!regType) {
                this.showError('Select Registration Type', 'warning');
                return;
            }

            const selectedCheckboxes = Array.from(document.querySelectorAll('.unit-checkbox:checked'));
            const selectedCodes = [...new Set(selectedCheckboxes
                .map(cb => String(cb.dataset.code || '').trim())
                .filter(Boolean))];

            if (!selectedCodes.length) {
                this.showError('No units selected', 'warning');
                return;
            }

            if (!confirm(`Submit ${selectedCodes.length} unit(s) for ${regType}?`)) return;

            this.isSubmitting = true;
            if (this.submitBtn) {
                this.submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
                this.submitBtn.disabled = true;
            }

            try {
                const supabase = this.getSupabase();
                if (!supabase) throw new Error('Database not available');

                const institutionId = this.getInstitutionId();
                const programCode = String(
                    this.catalogProgramCode ||
                    this.academicStructure?.program?.program_code ||
                    this.programCode ||
                    this.userProfile?.program_code ||
                    this.userProfile?.program ||
                    ''
                ).trim().toUpperCase();

                if (!institutionId) throw new Error('Your institution could not be identified. Please sign in again.');
                if (!programCode) throw new Error('Your programme could not be identified from your student profile. Please contact the administrator.');

                const alreadyRegistered = [];
                const newUnits = [];

                for (const code of selectedCodes) {
                    const { data: existing, error: existingError } = await supabase
                        .from('student_unit_registrations')
                        .select('id, status')
                        .eq('student_id', this.studentId)
                        .eq('institution_id', institutionId)
                        .eq('unit_code', code)
                        .maybeSingle();

                    if (existingError) throw existingError;

                    const status = String(existing?.status || '').toLowerCase();
                    if (existing && ['pending', 'approved'].includes(status)) {
                        alreadyRegistered.push(code);
                    } else {
                        newUnits.push(code);
                    }
                }

                if (!newUnits.length) {
                    this.showError('All selected units are already registered.', 'warning');
                    return;
                }

                await this.loadRegisteredUnits(supabase);
                const currentTotal = this.registeredUnits.filter(u =>
                    ['pending', 'approved'].includes(String(u.status || '').toLowerCase())
                ).length;

                // Use the same resolved programme code used by the unit catalogue loader.
                const { data: units, error: unitsError } = await supabase
                    .from('units_catalog')
                    .select('*')
                    .eq('institution_id', institutionId)
                    .eq('program', programCode)
                    .in('unit_code', newUnits);

                if (unitsError) throw unitsError;

                const foundCodes = new Set((units || []).map(unit => String(unit.unit_code || '').trim()));
                const missingCodes = newUnits.filter(code => !foundCodes.has(code));
                if (missingCodes.length) {
                    console.error('Selected units not found in the resolved programme catalogue:', {
                        institutionId, programCode, missingCodes
                    });
                    throw new Error(
                        `Could not match ${missingCodes.length} selected unit(s) to programme ${programCode}: ${missingCodes.join(', ')}. No registration was submitted. Refresh the unit list and try again.`
                    );
                }

                const today = new Date();
                const academicStartMonth = Number(this.academicStructure?.config?.academic_year_start_month) || 1;
                const academicYear = today.getMonth() + 1 >= academicStartMonth
                    ? today.getFullYear() : today.getFullYear() - 1;
                const isTVET = this.isTVETStudent || TVET_PROGRAMS.includes(programCode);
                // Save the local academic period represented by the selected catalogue
                // units. Do not stamp a generic trimester based on today's month.
                const selectedTerms = [...new Set(units.map(unit => String(unit.term || '').trim()).filter(Boolean))];
                const selectedYears = [...new Set(units.map(unit => Number(unit.year)).filter(year => Number.isInteger(year) && year > 0))];
                if (selectedTerms.length > 1 || selectedYears.length > 1) {
                    throw new Error('Select units from one study year and one semester at a time.');
                }
                const term = selectedTerms[0] || this.blockFilter?.value ||
                    this.userProfile?.current_semester || this.userProfile?.semester ||
                    this.userProfile?.current_block || this.userProfile?.block || '';
                if (!term) throw new Error('The selected academic semester could not be determined. Refresh the unit list and try again.');


                const now = new Date().toISOString();
                const registrations = units.map(unit => ({
                    student_id: this.studentId,
                    institution_id: institutionId,
                    unit_code: unit.unit_code,
                    unit_name: unit.unit_name,
                    program: unit.program || programCode,
                    block: unit.block || unit.semester || unit.term || this.userProfile?.current_semester || this.userProfile?.semester || this.userProfile?.current_block || this.userProfile?.block || this.userProfile?.current_term || this.userProfile?.term || (isTVET ? 'Year 1 Term 1' : 'Introductory'),
                    reg_type: regType,
                    status: 'pending',
                    submitted_date: now,
                    created_at: now,
                    updated_at: now,
                    credits: unit.credits || 3,
                    intake_year: this.intakeYear,
                    academic_year: academicYear,
                    term
                }));

                if (!registrations.length || registrations.length !== newUnits.length) {
                    throw new Error('Registration was stopped because the selected units could not all be prepared. No records were submitted.');
                }

                // Request inserted rows back so success is based on database confirmation,
                // not on the number of rows merely prepared in JavaScript.
                const { data: insertedRows, error: insertError } = await supabase
                    .from('student_unit_registrations')
                    .insert(registrations)
                    .select('id, unit_code');

                if (insertError) {
                    if (insertError.code === '23505') {
                        await this.loadRegisteredUnits(supabase);
                        this.showError('One or more units were registered already. Refresh your registered units and try again.', 'warning');
                        return;
                    }
                    throw insertError;
                }

                const insertedCount = insertedRows?.length || 0;
                if (insertedCount !== registrations.length) {
                    throw new Error(`The database confirmed ${insertedCount} of ${registrations.length} submitted units. Please refresh your registrations and contact the administrator before retrying.`);
                }

                const alreadyNote = alreadyRegistered.length
                    ? ` ${alreadyRegistered.length} already registered unit(s) were skipped.`
                    : '';
                this.showSuccess(`${insertedCount} unit(s) submitted for ${regType} approval!${alreadyNote}`);

                // Notify the examination-card module and other student-dashboard
                // widgets immediately after the database confirms registration.
                document.dispatchEvent(new CustomEvent('unitRegistrationReady', {
                    detail: {
                        studentId: this.studentId,
                        institutionId,
                        unitCodes: insertedRows.map(row => row.unit_code),
                        status: 'pending'
                    }
                }));

                document.querySelectorAll('.unit-checkbox:checked').forEach(cb => { cb.checked = false; });
                if (this.selectAllCheckbox) this.selectAllCheckbox.checked = false;
                this.updateSelectedCount();
                await this.loadUnits();

            } catch (error) {
                console.error('Error submitting registration:', error);
                this.showError(`Failed to submit: ${error.message}`, 'error');
            } finally {
                this.isSubmitting = false;
                if (this.submitBtn) {
                    this.submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit';
                    const windowOpen = await this.isUnitRegistrationOpen(false).catch(() => false);
                    this.submitBtn.disabled = !windowOpen || this.registrationEligibility?.mode === 'blocked';
                }
            }
        }

        // ============================================================
        // GET CURRENT TERM
        // ============================================================
        
        getCurrentTerm() {
            const month = new Date().getMonth();
            if (month >= 0 && month <= 3) return 'Trimester 1';
            if (month >= 4 && month <= 7) return 'Trimester 2';
            return 'Trimester 3';
        }
        
        // ============================================================
        // SUPPLEMENTARY - LOAD ELIGIBLE UNITS (NO HARDCODING)
        // ============================================================
        
        async loadSupplementaryData() {
            console.log('📚 Loading supplementary data...');
            
            if (!this.userProfile || !this.studentId) {
                console.warn('⚠️ No user profile');
                return;
            }
            
            // ✅ FIX: Ensure admission number is correct before loading
            const user = this.userProfile;
            let admissionNumber = user?.student_id || user?.admission_number || user?.user_id;
            
            // If admission number is a UUID, try to get the actual admission number
            if (admissionNumber && admissionNumber.includes('-')) {
                const supabase = this.getSupabase();
                if (supabase) {
                    const { data: profile } = await supabase
                        .from('consolidated_user_profiles_table')
                        .select('student_id, admission_number')
                        .eq('user_id', admissionNumber)
                        .maybeSingle();
                    
                    if (profile) {
                        const realAdmission = profile.student_id || profile.admission_number;
                        if (realAdmission && !realAdmission.includes('-')) {
                            this.userProfile.student_id = realAdmission;
                            this.userProfile.admission_number = realAdmission;
                            console.log('✅ Updated admission number to:', realAdmission);
                        }
                    }
                }
            }
            
            await this.loadStudentSupplementaryRegistrations();
            
            if (this.suppRegType?.value) {
                await this.loadEligibleUnits();
            }
        }
        
       // ============================================================
// SUPPLEMENTARY - LOAD ELIGIBLE UNITS (FROM student_marks)
// Shows ANY unit with failing grade, even if registered as Normal
// ✅ FIXED: Allows re-registration by updating existing registrations
// ============================================================

async loadEligibleUnits() {
    const regType = this.suppRegType?.value;
    const tbody = this.eligibleBody;
    const countEl = this.eligibleCount;
    const availableCountEl = document.getElementById('suppAvailableCount');
    const loadingIndicator = document.getElementById('suppLoadingIndicator');
    const infoBox = document.getElementById('regTypeInfo');
    const infoText = document.getElementById('regTypeInfoText');
    const selectAll = this.selectAllSupp;
    
    if (!regType) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; padding: 40px; color: #94a3b8;">
                    <i class="fas fa-hand-pointer" style="font-size: 32px; display: block; margin-bottom: 10px;"></i>
                    <p>Select a Registration Type above</p>
                </td>
            </tr>
        `;
        if (countEl) countEl.textContent = '0 units';
        if (availableCountEl) availableCountEl.textContent = '0';
        if (infoBox) infoBox.style.display = 'none';
        return;
    }
    
    if (loadingIndicator) loadingIndicator.style.display = 'inline-block';
    
    if (infoBox) {
        infoBox.style.display = 'block';
        infoText.textContent = `Showing units eligible for ${regType}. Select units to register.`;
        infoBox.style.background = regType === 'Supplementary' ? '#fffbeb' : '#fef2f2';
        infoBox.style.borderLeft = `3px solid ${regType === 'Supplementary' ? '#f59e0b' : '#dc2626'}`;
    }
    
    try {
        const supabase = this.getSupabase();
        if (!supabase) throw new Error('Database not available');
        
        const user = this.userProfile || window.currentUserProfile;
        let admissionNumber = user?.student_id || user?.admission_number || user?.user_id;
        
        if (admissionNumber && admissionNumber.includes('-')) {
            const { data: profile } = await supabase
                .from('consolidated_user_profiles_table')
                .select('student_id, admission_number')
                .eq('user_id', admissionNumber)
                .maybeSingle();
            
            if (profile) {
                admissionNumber = profile.student_id || profile.admission_number || admissionNumber;
            }
        }
        
        const userId = this.studentId;
        
        if (!admissionNumber || !userId) {
            throw new Error('User not found');
        }
        
        console.log(`🔍 Loading ${regType} units for:`, admissionNumber);
        
        // ✅ Get published marks with failing grades
        const { data: marks, error } = await supabase
            .from('student_marks')
            .select('*')
            .eq('admission_number', admissionNumber)
            .eq('published', true);
        
        if (error) throw error;
        
        // ✅ Get catalog for mapping
        const { data: catalog } = await supabase
            .from('units_catalog')
            .select('unit_code, unit_name, block, program')
            .eq('institution_id', this.getInstitutionId())
            .eq('program', String(this.programCode || '').trim().toUpperCase())
            .eq('status', 'active');
        
        const subjectToUnitCode = {};
        if (catalog) {
            catalog.forEach(unit => {
                const unitName = unit.unit_name || '';
                const unitCode = unit.unit_code || '';
                if (unitName) {
                    subjectToUnitCode[unitName] = unitCode;
                    const shortName = unitName.replace(/^(NCHSGN|NCHSCH|NCHSM|NCHSMW)\s+/, '');
                    if (shortName !== unitName) {
                        subjectToUnitCode[shortName] = unitCode;
                    }
                }
            });
        }
        
        // ✅ Get ALL registrations (to check if already registered)
        const { data: allRegs } = await supabase
            .from('student_unit_registrations')
            .select('unit_code, reg_type, status, id')
            .eq('student_id', userId)
                    .eq('institution_id', this.getInstitutionId());
        
        const registeredMap = {};
        allRegs?.forEach(r => {
            registeredMap[r.unit_code] = { reg_type: r.reg_type, status: r.status, id: r.id };
        });
        
        const failingGrades = ['D', 'E', 'F', 'FAIL'];
        const isTVET = this.isTVETStudent;
        const passThreshold = isTVET ? 50 : 60;
        const retakeThreshold = 30;
        
        let eligibleUnits = [];
        let processedUnits = new Set();
        
        // ✅ Process marks - show ANY failing grade (D, E, F)
        for (const mark of marks || []) {
            const score = mark.final_score || 0;
            const grade = mark.grade || '';
            const subjectName = mark.subject_name || 'Unknown';
            
            if (processedUnits.has(subjectName)) continue;
            
            // ✅ Check if this is a failing grade
            const isFailing = failingGrades.includes(grade.toUpperCase());
            
            // ✅ Check if eligible based on score
            let isEligible = false;
            let determinedType = '';
            
            if (regType === 'Supplementary') {
                if (isFailing || (score >= retakeThreshold && score < passThreshold)) {
                    isEligible = true;
                    determinedType = 'Supplementary';
                }
            } else if (regType === 'Retake') {
                if (isFailing || (score < retakeThreshold && score > 0)) {
                    isEligible = true;
                    determinedType = 'Retake';
                }
            }
            
            // ✅ ALWAYS show if grade is D, E, F (regardless of registration type)
            if (isFailing && regType === 'Supplementary') {
                isEligible = true;
                determinedType = 'Supplementary';
            }
            
            if (isEligible) {
                processedUnits.add(subjectName);
                
                // Find unit code
                let unitCode = mark.unit_code || subjectToUnitCode[subjectName];
                
                if (!unitCode) {
                    for (const [key, code] of Object.entries(subjectToUnitCode)) {
                        if (subjectName.includes(key) || key.includes(subjectName)) {
                            unitCode = code;
                            break;
                        }
                    }
                }
                
                if (!unitCode) {
                    unitCode = this.getUnitCode(subjectName);
                }
                
                // ✅ Check registration status (ANY type)
                const regInfo = registeredMap[unitCode];
                const isRegistered = !!regInfo;
                const regTypeExisting = regInfo?.reg_type || 'Not Registered';
                const regStatus = regInfo?.status || '';
                
                // ✅ FIX: Determine if user can register this unit
                let canRegister = true;
                let statusDisplay = '';
                let statusColor = '#059669';
                let statusBg = '#d1fae5';
                
                if (isRegistered) {
                    // If already approved/completed as the SAME reg_type, can't register again
                    if ((regStatus === 'approved' || regStatus === 'completed') && regTypeExisting === regType) {
                        canRegister = false;
                        statusDisplay = `✅ ${regStatus} (${regTypeExisting})`;
                        statusColor = '#059669';
                        statusBg = '#d1fae5';
                    } 
                    // If pending, can't register
                    else if (regStatus === 'pending') {
                        canRegister = false;
                        statusDisplay = `⏳ Pending (${regTypeExisting})`;
                        statusColor = '#f59e0b';
                        statusBg = '#fef3c7';
                    }
                    // If Normal registration exists, allow re-registration (will UPDATE)
                    else if (regTypeExisting === 'Normal' || regTypeExisting === 'Not Registered') {
                        canRegister = true;
                        statusDisplay = `🔄 Will Update to ${regType}`;
                        statusColor = '#f59e0b';
                        statusBg = '#fef3c7';
                    }
                    // If different reg_type (e.g., already Supplementary, registering as Retake)
                    else if (regTypeExisting !== regType) {
                        canRegister = true;
                        statusDisplay = `🔄 Change from ${regTypeExisting} to ${regType}`;
                        statusColor = '#f59e0b';
                        statusBg = '#fef3c7';
                    } else {
                        canRegister = true;
                        statusDisplay = `✅ Eligible`;
                        statusColor = '#059669';
                        statusBg = '#d1fae5';
                    }
                } else {
                    // Not registered at all - can register
                    canRegister = true;
                    statusDisplay = '✅ Eligible';
                    statusColor = '#059669';
                    statusBg = '#d1fae5';
                }
                
                console.log(`   ${subjectName} → ${unitCode} (${grade}, ${score}%) - Registered: ${regTypeExisting} - Can Register: ${canRegister}`);
                
                eligibleUnits.push({
                    unit_code: unitCode || 'N/A',
                    unit_name: subjectName,
                    block: mark.block || 'N/A',
                    score: score,
                    reg_type: determinedType,
                    grade: grade || 'FAIL',
                    status: statusDisplay,
                    is_registered: isRegistered,
                    existing_id: regInfo?.id || null,
                    has_mark: true,
                    reg_type_existing: regTypeExisting,
                    reg_status: regStatus,
                    can_register: canRegister
                });
            }
        }
        
        this.failedUnits = eligibleUnits;
        this.renderEligibleTable(eligibleUnits);
        
        const availableCount = eligibleUnits.filter(u => u.can_register !== false).length;
        if (countEl) countEl.textContent = `${eligibleUnits.length} units`;
        if (availableCountEl) availableCountEl.textContent = eligibleUnits.length;
        if (this.suppTabBadge) this.suppTabBadge.textContent = eligibleUnits.length;
        
        if (selectAll) {
            selectAll.checked = false;
            selectAll.disabled = eligibleUnits.length === 0;
        }
        
        console.log(`✅ Loaded ${eligibleUnits.length} eligible units (${availableCount} available)`);
        
    } catch (error) {
        console.error('❌ Error loading units:', error);
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; padding: 40px; color: #dc2626;">
                    <i class="fas fa-exclamation-circle" style="font-size: 32px; display: block; margin-bottom: 10px;"></i>
                    <p>Error: ${error.message}</p>
                </td>
            </tr>
        `;
    } finally {
        if (loadingIndicator) loadingIndicator.style.display = 'none';
    }
}
        
      renderEligibleTable(units) {
    const tbody = this.eligibleBody;
    if (!tbody) return;
    
    if (!units || units.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align: center; padding: 40px; color: #94a3b8;">
                    <i class="fas fa-check-circle" style="font-size: 32px; color: #10b981; display: block; margin-bottom: 10px;"></i>
                    <p>No eligible units found.</p>
                </td>
            </tr>
        `;
        return;
    }
    
    let html = '';
    for (const unit of units) {
        const canRegister = unit.can_register !== false;
        
        let statusText = unit.status;
        let statusColor = '#059669';
        let statusBg = '#d1fae5';
        
        if (unit.status === '✅ Eligible') {
            statusText = '✅ Eligible';
            statusColor = '#059669';
            statusBg = '#d1fae5';
        } else if (unit.status.includes('Will Update')) {
            statusText = '🔄 Will Update';
            statusColor = '#f59e0b';
            statusBg = '#fef3c7';
        } else if (unit.status.includes('Change from')) {
            statusText = '🔄 Change Type';
            statusColor = '#f59e0b';
            statusBg = '#fef3c7';
        } else if (unit.status.includes('Pending')) {
            statusText = '⏳ Pending';
            statusColor = '#f59e0b';
            statusBg = '#fef3c7';
        } else if (unit.status.includes('approved') || unit.status.includes('Approved')) {
            statusText = '✅ Already Registered';
            statusColor = '#10b981';
            statusBg = '#d1fae5';
        }
        
        const regTypeBadge = unit.reg_type === 'Retake' ? 
            '<span style="background: #dc2626; color: white; padding: 2px 8px; border-radius: 4px; font-size: 9px; font-weight: 600;">Retake</span>' :
            '<span style="background: #f59e0b; color: white; padding: 2px 8px; border-radius: 4px; font-size: 9px; font-weight: 600;">Supplementary</span>';
        
        // ✅ Show existing registration info
        let existingInfo = '';
        if (unit.reg_type_existing && unit.reg_type_existing !== 'Not Registered') {
            existingInfo = `<span style="font-size: 9px; color: #92400e; display: block; margin-top: 2px;">Current: ${unit.reg_type_existing} (${unit.reg_status || 'N/A'})</span>`;
        }
        
        html += `
            <tr style="border-bottom: 1px solid #f1f5f9; ${!canRegister ? 'opacity: 0.5;' : ''}">
                <td style="padding: 12px 16px; text-align: center;">
                    <input type="checkbox" class="supp-unit-checkbox" data-unit='${JSON.stringify(unit)}' 
                           ${!canRegister ? 'disabled' : ''} style="width: 16px; height: 16px; cursor: pointer;">
                </td>
                <td style="padding: 12px 16px; font-weight: 600; color: #0A3D62;">${this.escapeHtml(unit.unit_code)}</td>
                <td style="padding: 12px 16px;">${this.escapeHtml(unit.unit_name)}</td>
                <td style="padding: 12px 16px;">${this.escapeHtml(unit.block)}</td>
                <td style="padding: 12px 16px; text-align: center;">${regTypeBadge}</td>
                <td style="padding: 12px 16px; text-align: center;">
                    <span style="background: ${statusBg}; color: ${statusColor}; padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600;">
                        ${statusText}
                    </span>
                    ${existingInfo}
                </td>
            </tr>
        `;
    }
    
    tbody.innerHTML = html;
    
    document.querySelectorAll('.supp-unit-checkbox').forEach(cb => {
        cb.addEventListener('change', () => this.updateSuppCount());
    });
    
    this.updateSuppCount();
}
        
        // ============================================================
        // UPDATE SUPPLEMENTARY COUNT
        // ============================================================
        
        updateSuppCount() {
            const count = document.querySelectorAll('.supp-unit-checkbox:checked').length;
            const selectedSuppCount = document.getElementById('selectedSuppCount');
            if (selectedSuppCount) {
                selectedSuppCount.textContent = count;
            }
        }
        
     // ============================================================
// LOAD STUDENT SUPPLEMENTARY REGISTRATIONS - FIXED
// Checks PUBLISHED MARKS, not registrations table
// ============================================================

async loadStudentSupplementaryRegistrations() {
    const tbody = this.suppRegisteredBody;
    if (!tbody) return;
    
    try {
        const supabase = this.getSupabase();
        if (!this.studentId || !supabase) {
            this.updateDownloadButton(0);
            return;
        }
        
        // ✅ Get ALL supplementary/retake registrations
        const { data: registrations, error } = await supabase
            .from('student_unit_registrations')
            .select('*')
            .eq('student_id', this.studentId)
                    .eq('institution_id', this.getInstitutionId())
            .in('reg_type', ['Supplementary', 'Retake'])
            .order('submitted_date', { ascending: false });
        
        if (error) throw error;
        
        // ✅ Get published marks for this student
        const user = this.userProfile || window.currentUserProfile;
        const admissionNumber = user?.student_id || user?.admission_number || user?.user_id;
        
        let publishedGrades = new Map();
        const passingGrades = ['A', 'B', 'C', 'PASS'];
        
        if (admissionNumber) {
            const { data: marks, error: marksError } = await supabase
                .from('student_marks')
                .select('subject_name, final_score, grade, published')
                .eq('admission_number', admissionNumber)
                .eq('published', true);
            
            if (!marksError && marks) {
                // Build catalog mapping
                const { data: catalog } = await supabase
                    .from('units_catalog')
                    .select('unit_code, unit_name')
                    .eq('institution_id', this.getInstitutionId())
                    .eq('program', String(this.programCode || '').trim().toUpperCase());
                
                const catalogMap = {};
                if (catalog) {
                    catalog.forEach(u => {
                        catalogMap[u.unit_name] = u.unit_code;
                    });
                }
                
                marks.forEach(mark => {
                    let unitCode = null;
                    for (const [name, code] of Object.entries(catalogMap)) {
                        if (mark.subject_name.includes(name) || name.includes(mark.subject_name)) {
                            unitCode = code;
                            break;
                        }
                    }
                    if (unitCode) {
                        publishedGrades.set(unitCode, {
                            grade: mark.grade || '',
                            score: mark.final_score || 0,
                            subject_name: mark.subject_name
                        });
                    }
                });
            }
        }
        
        // ✅ FILTER: Only keep units that have published failing grades OR no published grade
        const failingGrades = ['D', 'E', 'F', 'FAIL'];
        
        const eligibleRegistrations = (registrations || []).filter(reg => {
            const publishedMark = publishedGrades.get(reg.unit_code);
            
            // ✅ If NO published mark → Keep (pending approval)
            if (!publishedMark) {
                console.log(`   ✅ ${reg.unit_code} - No published mark (pending)`);
                return true;
            }
            
            const grade = publishedMark.grade || '';
            
            // ✅ If PASSING grade (A, B, C) → EXCLUDE
            if (passingGrades.includes(grade.toUpperCase())) {
                console.log(`   ❌ ${reg.unit_code} - Grade ${grade} (PASSED) - EXCLUDED`);
                return false;
            }
            
            // ✅ If FAILING grade (D, E, F) → KEEP
            if (failingGrades.includes(grade.toUpperCase())) {
                console.log(`   ✅ ${reg.unit_code} - Grade ${grade} (FAILED) - KEPT`);
                return true;
            }
            
            // Default: keep
            return true;
        });
        
        this.supplementaryRegistrations = eligibleRegistrations;
        
        if (this.supplementaryRegistrations.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align: center; padding: 40px; color: #94a3b8;">
                        <i class="fas fa-check-circle" style="font-size: 40px; color: #10b981; display: block; margin-bottom: 10px;"></i>
                        <p>No active supplementary/retake units.</p>
                        <p style="font-size: 12px; margin-top: 4px;">Units with unpublished or passed marks are automatically removed.</p>
                    </td>
                </tr>
            `;
            if (this.suppRegisteredCount) this.suppRegisteredCount.textContent = '0';
            this.updateDownloadButton(0);
            return;
        }
        
        let html = '';
        let approvedCount = 0;
        
        for (const reg of this.supplementaryRegistrations) {
            const publishedMark = publishedGrades.get(reg.unit_code);
            const grade = publishedMark?.grade || '';
            const hasPublishedGrade = !!publishedMark;
            
            // Determine status display
            let statusText = reg.status || 'Pending';
            let statusColor = '#059669';
            let statusBg = '#d1fae5';
            let gradeDisplay = '';
            
            if (hasPublishedGrade) {
                const isPassing = passingGrades.includes(grade.toUpperCase());
                if (isPassing) {
                    statusText = '✅ Passed';
                    statusColor = '#059669';
                    statusBg = '#d1fae5';
                } else {
                    statusText = '🔴 Failed';
                    statusColor = '#dc2626';
                    statusBg = '#fee2e2';
                }
                gradeDisplay = `<span style="font-size: 10px; color: #dc2626; display: block; margin-top: 2px;">Grade: ${grade}</span>`;
            } else if (reg.status === 'pending') {
                statusText = '⏳ Pending';
                statusColor = '#f59e0b';
                statusBg = '#fef3c7';
            } else if (reg.status === 'approved') {
                statusText = '✅ Approved';
                statusColor = '#059669';
                statusBg = '#d1fae5';
            } else if (reg.status === 'completed') {
                statusText = '📋 Completed';
                statusColor = '#3b82f6';
                statusBg = '#dbeafe';
            }
            
            if (reg.status === 'approved' || reg.status === 'completed') {
                approvedCount++;
            }
            
            const regDate = reg.submitted_date ? new Date(reg.submitted_date).toLocaleDateString() : 'N/A';
            
            html += `
                <tr>
                    <td style="padding: 12px 16px; font-weight: 600; color: #0A3D62;">${this.escapeHtml(reg.unit_code)}</td>
                    <td style="padding: 12px 16px;">${this.escapeHtml(reg.unit_name)}</td>
                    <td style="padding: 12px 16px;">${this.escapeHtml(reg.block || 'N/A')}</td>
                    <td style="padding: 12px 16px; text-align: center;">
                        <span style="background: ${reg.reg_type === 'Retake' ? '#dc2626' : '#f59e0b'}; color: white; padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600;">
                            ${this.escapeHtml(reg.reg_type)}
                        </span>
                    </td>
                    <td style="padding: 12px 16px; text-align: center;">
                        <span style="background: ${statusBg}; color: ${statusColor}; padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600;">
                            ${statusText}
                        </span>
                        ${gradeDisplay}
                    </td>
                    <td style="padding: 12px 16px; text-align: center;">${regDate}</td>
                </tr>
            `;
        }
        
        tbody.innerHTML = html;
        if (this.suppRegisteredCount) {
            this.suppRegisteredCount.textContent = this.supplementaryRegistrations.length;
        }
        
        this.updateDownloadButton(approvedCount);
        
    } catch (error) {
        console.error('❌ Error loading supplementary registrations:', error);
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align: center; padding: 40px; color: #dc2626;">
                    <i class="fas fa-exclamation-circle" style="font-size: 40px; display: block; margin-bottom: 10px;"></i>
                    Error: ${error.message}
                </td>
            </tr>
        `;
        this.updateDownloadButton(0);
    }
}
        // ============================================================
        // UPDATE DOWNLOAD BUTTON
        // ============================================================
        
        updateDownloadButton(approvedCount) {
            const downloadBtn = this.downloadAllBtn;
            const countBadge = this.downloadSuppCount;
            
            if (downloadBtn) {
                downloadBtn.style.display = 'flex';
                if (countBadge) countBadge.textContent = approvedCount || 0;
                
                if (approvedCount > 0) {
                    downloadBtn.style.opacity = '1';
                    downloadBtn.style.cursor = 'pointer';
                    downloadBtn.removeAttribute('disabled');
                    downloadBtn.title = '📥 Download exam card with all approved units';
                } else {
                    downloadBtn.style.opacity = '0.5';
                    downloadBtn.style.cursor = 'not-allowed';
                    downloadBtn.setAttribute('disabled', 'disabled');
                    downloadBtn.title = '⛔ No approved units available';
                }
            }
        }
        
        // ============================================================
// REGISTER SUPPLEMENTARY UNITS - UPDATED (Changes reg_type)
// ============================================================

async registerSupplementaryUnits() {
    try {
        if (!(await this.isUnitRegistrationOpen(true))) return;
        const clearance = await window.CampusFinanceClearance.get(this.userProfile);
        if (!clearance.cleared) {
            this.showError('Finance clearance pending. Your account shows ' + Math.round(clearance.percentage) + '% paid; your institution requires ' + clearance.threshold + '%. Please contact Finance or make a payment.', 'warning');
            return;
        }
    } catch (gateError) {
        this.showError('Unable to verify unit registration and finance status: ' + gateError.message, 'error');
        return;
    }
    const regType = this.suppRegType?.value;
    if (!regType) {
        this.showError('Please select a registration type.', 'warning');
        return;
    }
    
    const selectedCheckboxes = document.querySelectorAll('.supp-unit-checkbox:checked');
    if (selectedCheckboxes.length === 0) {
        this.showError('Please select at least one unit.', 'warning');
        return;
    }
    

    const selectedUnits = [];
    selectedCheckboxes.forEach(cb => {
        try {
            const unit = JSON.parse(cb.dataset.unit);
            selectedUnits.push(unit);
        } catch (e) {
            console.error('Error parsing unit:', e);
        }
    });
    
    if (!confirm(`Register ${selectedUnits.length} unit(s) for ${regType}?`)) return;
    
    this.isSubmitting = true;
    if (this.registerSuppBtn) {
        this.registerSuppBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
        this.registerSuppBtn.disabled = true;
    }
    
    try {
        const supabase = this.getSupabase();
        if (!supabase) throw new Error('Database not available');
        
        const user = this.userProfile || window.currentUserProfile;
        
        // ✅ TVET students get academic_year and term
        const academicYear = new Date().getFullYear().toString();
        const isTVET = this.isTVETStudent || TVET_PROGRAMS.includes(this.programCode);
        
        let term = this.getCurrentTerm();
        if (isTVET) {
            term = this.userProfile?.block || 
                   this.userProfile?.current_block || 
                   this.userProfile?.term || 
                   'Year 1 Term 1';
        }
        
        let successCount = 0;
        let skippedCount = 0;
        let errorCount = 0;
        let updatedCount = 0;
        let insertedCount = 0;
        
        for (const unit of selectedUnits) {
            // ✅ Check if unit already exists (ANY status)
            const { data: existing, error: findError } = await supabase
                .from('student_unit_registrations')
                .select('id, status, reg_type')
                .eq('student_id', this.studentId)
                .eq('unit_code', unit.unit_code)
                .maybeSingle();
            
            if (findError) {
                console.error(`Error finding ${unit.unit_code}:`, findError);
                errorCount++;
                continue;
            }
            
            // ✅ If unit exists, UPDATE the reg_type (change from Normal to Supplementary/Retake)
            if (existing) {
                console.log(`🔄 Updating ${unit.unit_code} from ${existing.reg_type} to ${regType}`);
                
                // If already approved/completed as the same type, skip
                if ((existing.status === 'approved' || existing.status === 'completed') && 
                    existing.reg_type === regType) {
                    console.log(`⚠️ ${unit.unit_code} already ${existing.status} as ${regType}`);
                    skippedCount++;
                    continue;
                }
                
                // ✅ UPDATE the existing registration
                const { error: updateError } = await supabase
                    .from('student_unit_registrations')
                    .update({
                        reg_type: regType,              // ← CHANGE THIS
                        status: 'pending',              // ← Reset to pending for approval
                        rejection_reason: null,
                        submitted_date: new Date().toISOString(),
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', existing.id);
                
                if (updateError) {
                    console.error(`Error updating ${unit.unit_code}:`, updateError);
                    errorCount++;
                } else {
                    console.log(`✅ ${unit.unit_code} updated from ${existing.reg_type} to ${regType}`);
                    updatedCount++;
                    successCount++;
                }
            } else {
                // ✅ Insert new registration if it doesn't exist
                console.log(`📝 Inserting new registration for ${unit.unit_code}`);
                
                const registration = {
                    student_id: this.studentId,
                    unit_code: unit.unit_code,
                    unit_name: unit.unit_name || unit.unit_code,
                    program: this.programCode || user?.program || 'KRCHN',
                    block: unit.block || user?.block || (isTVET ? 'Year 1 Term 1' : 'Introductory'),
                    reg_type: regType,
                    status: 'pending',
                    submitted_date: new Date().toISOString(),
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    credits: 3,
                    intake_year: this.intakeYear || '2025',
                    academic_year: parseInt(academicYear),
                    term: term
                };
                
                const { error: insertError } = await supabase
                    .from('student_unit_registrations')
                    .insert([registration]);
                
                if (insertError) {
                    console.error(`Error inserting ${unit.unit_code}:`, insertError);
                    errorCount++;
                } else {
                    insertedCount++;
                    successCount++;
                }
            }
        }
        
        // ✅ Show appropriate feedback
        let message = '';
        if (updatedCount > 0) {
            message += `🔄 ${updatedCount} unit(s) updated to ${regType}!\n`;
        }
        if (insertedCount > 0) {
            message += `📝 ${insertedCount} new unit(s) registered as ${regType}!\n`;
        }
        if (skippedCount > 0) {
            message += `⏭️ ${skippedCount} unit(s) already ${regType}.\n`;
        }
        if (errorCount > 0) {
            message += `❌ ${errorCount} unit(s) failed. Contact admin.`;
        }
        
        if (successCount > 0) {
            this.showSuccess(message || `${successCount} unit(s) registered successfully!`);
        } else if (skippedCount > 0 && errorCount === 0) {
            this.showInfo(`${skippedCount} unit(s) already registered as ${regType}.`);
        } else if (errorCount > 0) {
            this.showError(`${errorCount} unit(s) failed to register. Contact admin.`, 'error');
        }
        
        // Clear selection
        document.querySelectorAll('.supp-unit-checkbox:checked').forEach(cb => cb.checked = false);
        if (this.selectAllSupp) this.selectAllSupp.checked = false;
        this.updateSuppCount();
        
        // Reload data
        await this.loadSupplementaryData();
        await this.loadUnits();
        
    } catch (error) {
        console.error('❌ Error:', error);
        this.showError(error.message, 'error');
    } finally {
        this.isSubmitting = false;
        if (this.registerSuppBtn) {
            this.registerSuppBtn.innerHTML = '<i class="fas fa-check-circle"></i> Register Selected Units';
            this.registerSuppBtn.disabled = false;
        }
    }
}
        
        // ============================================================
        // DROP UNIT
        // ============================================================
        
        async dropUnit(unitCode) {
            if (!confirm(`Drop unit ${unitCode}?`)) return;
            
            try {
                const supabase = this.getSupabase();
                if (!supabase) throw new Error('Database not available');
                
                const { data: existing } = await supabase
                    .from('student_unit_registrations')
                    .select('id')
                    .eq('student_id', this.studentId)
                    .eq('unit_code', unitCode)
                    .eq('status', 'pending')
                    .maybeSingle();
                
                if (!existing) {
                    this.showError('Unit not found or already approved.', 'warning');
                    return;
                }
                
                const { error } = await supabase
                    .from('student_unit_registrations')
                    .delete()
                    .eq('id', existing.id);
                
                if (error) throw error;
                
                this.showSuccess(`Unit ${unitCode} dropped!`);
                await this.loadUnits();
                await this.loadSupplementaryData();
                
            } catch (error) {
                console.error('Error dropping unit:', error);
                this.showError(error.message, 'error');
            }
        }
        
        // ============================================================
        // HELPER FUNCTIONS
        // ============================================================
        
        escapeHtml(str) {
            if (!str) return '';
            const div = document.createElement('div');
            div.textContent = str;
            return div.innerHTML;
        }
        
        showError(message, type = 'error') {
            if (typeof Swal !== 'undefined') {
                if (type === 'warning') Swal.fire('Warning', message, 'warning');
                else if (type === 'info') Swal.fire('Info', message, 'info');
                else Swal.fire('Error', message, 'error');
            } else {
                alert(message);
            }
        }
        
        showSuccess(message) {
            if (typeof Swal !== 'undefined') {
                Swal.fire('Success', message, 'success');
            } else {
                alert('Success: ' + message);
            }
        }
        
        showInfo(message) {
            if (typeof Swal !== 'undefined') {
                Swal.fire('Info', message, 'info');
            } else {
                alert('Info: ' + message);
            }
        }
        
        showWaitingForLogin() {
            const container = document.querySelector('#hub-register');
            if (container && !this.isInitialized) {
                container.innerHTML = `
                    <div style="text-align:center; padding:60px 20px;">
                        <i class="fas fa-user-lock" style="font-size:48px; color:#94a3b8; margin-bottom:16px;"></i>
                        <h3 style="color:#1e293b;">Please Log In</h3>
                        <p style="color:#94a3b8;">You need to be logged in to register for units.</p>
                        <button onclick="window.location.href='login.html'" 
                            style="padding:10px 24px; background:#4C1D95; color:white; border:none; border-radius:8px; cursor:pointer; font-weight:600;">
                            <i class="fas fa-sign-in-alt"></i> Go to Login
                        </button>
                    </div>
                `;
            }
        }
        
        refresh() {
            this.loadUnits();
            this.loadSupplementaryData();
            this.updateRegistrationLegend();
        }
    }
    
    // ============================================================
    // INSTANTIATE
    // ============================================================
    
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() {
            window.studentDashboard = new StudentDashboard();
            window.unitRegistrationModule = window.studentDashboard;
        });
    } else {
        window.studentDashboard = new StudentDashboard();
        window.unitRegistrationModule = window.studentDashboard;
    }
    
    // ============================================================
    // GLOBAL FUNCTIONS
    // ============================================================
    
    window.dropUnit = (unitCode) => {
        if (window.studentDashboard) window.studentDashboard.dropUnit(unitCode);
        else console.error('❌ studentDashboard not available');
    };
    
    window.switchRegTab = (tab) => {
        const subTabs = document.querySelectorAll('.reg-sub-tab');
        const regularContent = document.getElementById('regular-registration');
        const suppContent = document.getElementById('supplementary-registration');
        
        subTabs.forEach(t => {
            t.classList.remove('active');
            t.style.color = '#6b7280';
            t.style.borderBottom = '3px solid transparent';
        });
        
        const activeTab = document.querySelector(`.reg-sub-tab[data-subtab="${tab}"]`);
        if (activeTab) {
            activeTab.classList.add('active');
            activeTab.style.color = '#4C1D95';
            activeTab.style.borderBottom = '3px solid #4C1D95';
        }
        
        if (regularContent) regularContent.style.display = tab === 'regular' ? 'block' : 'none';
        if (suppContent) suppContent.style.display = tab === 'supplementary' ? 'block' : 'none';
        
        if (tab === 'supplementary' && window.studentDashboard) {
            window.studentDashboard.loadSupplementaryData();
        } else if (tab === 'regular' && window.studentDashboard) {
            window.studentDashboard.loadUnits();
        }
    };
    
    console.log('✅ Student Dashboard v3.1 ready!');
    console.log('📌 Use window.studentDashboard to access');
    console.log('📊 Cache issues FIXED - queries database directly');
    
    // ============================================================
    // SUPPLEMENTARY SECTION FUNCTIONS - FIX
    // ============================================================
    
    /**
     * Update the download button state based on approved units
     */
    window.updateSupplementaryDownloadButton = function() {
        console.log('🔄 updateSupplementaryDownloadButton called');
        
        const dashboard = window.studentDashboard;
        if (!dashboard) {
            console.warn('⚠️ Dashboard not available');
            return;
        }
        
        const approvedCount = (dashboard.supplementaryRegistrations || [])
            .filter(r => r.status === 'approved' || r.status === 'completed')
            .length;
        
        const downloadBtn = document.getElementById('downloadAllSuppExamCardsBtn');
        const countBadge = document.getElementById('downloadSuppCount');
        
        if (downloadBtn) {
            if (countBadge) countBadge.textContent = approvedCount || 0;
            
            if (approvedCount > 0) {
                downloadBtn.style.opacity = '1';
                downloadBtn.style.cursor = 'pointer';
                downloadBtn.removeAttribute('disabled');
                downloadBtn.title = '📥 Download exam card with all approved units';
            } else {
                downloadBtn.style.opacity = '0.5';
                downloadBtn.style.cursor = 'not-allowed';
                downloadBtn.setAttribute('disabled', 'disabled');
                downloadBtn.title = '⛔ No approved units available';
            }
        }
    };
    
    /**
     * Download Exam Card Handler - Called by the button
     */
    window.downloadExamCardsHandler = function(button) {
        console.log('🖱️ Download Exam Card button clicked!');
        
        // Save original content
        const originalHTML = button ? button.innerHTML : 'Download Exam Card';
        
        // Show loading state
        if (button) {
            button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating...';
            button.disabled = true;
            button.style.opacity = '0.6';
        }
        
        // Call the download function
        if (typeof window.downloadSupplementaryExamCard === 'function') {
            window.downloadSupplementaryExamCard()
                .then(() => {
                    console.log('✅ Exam card generated successfully');
                })
                .catch((error) => {
                    console.error('❌ Error generating exam card:', error);
                    alert('Failed to generate exam card: ' + error.message);
                })
                .finally(() => {
                    // Restore button
                    if (button) {
                        button.innerHTML = originalHTML;
                        button.disabled = false;
                        button.style.opacity = '1';
                    }
                });
        } else {
            console.error('❌ downloadSupplementaryExamCard function not found!');
            alert('Download function not available. Please refresh the page.');
            if (button) {
                button.innerHTML = originalHTML;
                button.disabled = false;
                button.style.opacity = '1';
            }
        }
    };
    
    /**
     * Reload supplementary units
     */
    window.reloadSupplementaryUnits = function() {
        const dashboard = window.studentDashboard;
        if (dashboard) {
            console.log('🔄 Reloading supplementary units...');
            dashboard.loadSupplementaryData();
        } else {
            console.error('❌ Dashboard not available');
        }
    };
    
 // ============================================================
// GENERATE SUPPLEMENTARY EXAM CARD HTML - NO SCORE, NO GRADE
// ============================================================

function generateSupplementaryExamCardHTML(registrations, student) {
    const today = new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
    
    const program = student?.program || 'KRCHN';
    const isTVET = typeof isTVETStudent === 'function' ? isTVETStudent(program) : false;
    const hodTitle = typeof getHODTitle === 'function' ? getHODTitle(program) : 'HOD';
    const blockLabel = isTVET ? 'Current Term:' : 'Current Block:';
    const blockValue = student?.block || student?.term || 'N/A';
    const studentTypeBadge = isTVET ? 
        `<span style="background: #f59e0b; color: #78350f; padding: 2px 10px; border-radius: 12px; font-size: 10px; font-weight: 600; margin-left: 10px;">TVET</span>` :
        `<span style="background: #2563eb; color: white; padding: 2px 10px; border-radius: 12px; font-size: 10px; font-weight: 600; margin-left: 10px;">KRCHN</span>`;
    
    const totalCredits = registrations.reduce((sum, unit) => sum + (unit.credits || 3), 0);
    
    let tableRows = '';
    registrations.forEach((unit, index) => {
        const unitName = unit.unit_name || unit.name || 'N/A';
        const unitCode = unit.unit_code || unit.code || 'N/A';
        const regType = unit.reg_type || 'Supplementary';
        const credits = unit.credits || 3;
        
        // ✅ NO GRADE, NO SCORE - Just the unit name and code
        tableRows += `
            <tr>
                <td class="text-center">${index + 1}</td>
                <td><strong>${escapeHtml(unitCode)}</strong></td>
                <td>${escapeHtml(unitName)}</td>
                <td class="text-center">${credits}</td>
                <td class="text-center">
                    <span style="background: ${regType === 'Retake' ? '#dc2626' : '#f59e0b'}; color: white; padding: 2px 10px; border-radius: 4px; font-size: 9px; font-weight: 600; display: inline-block;">
                        ${regType}
                    </span>
                </td>
                <td class="signature-cell">
                    <div class="signature-line"></div>
                    <span style="font-size: 9px; color: #94a3b8;">Lecturer's Signature</span>
                </td>
            </tr>
        `;
    });
    
    return `
<!DOCTYPE html>
<html>
<head>
    <title>Supplementary Exam Card - ${escapeHtml(student?.full_name || 'Student')}</title>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { 
            font-family: 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif; 
            padding: 40px; 
            background: #f8fafc; 
        }
        .exam-card-wrapper { 
            max-width: 900px; 
            margin: 0 auto; 
        }
        .exam-card-compact { 
            background: white; 
            border: 1px solid #e2e8f0; 
            border-radius: 12px; 
            overflow: hidden; 
            box-shadow: 0 4px 12px rgba(0,0,0,0.08); 
        }
        .card-header { 
            background: linear-gradient(135deg, #1e3a5f, #2c5a8c); 
            color: white; 
            padding: 15px 20px; 
            display: flex; 
            align-items: center; 
            gap: 15px; 
        }
        .card-logo { 
            height: 55px; 
            width: auto; 
            background: white; 
            padding: 5px; 
            border-radius: 8px; 
            object-fit: contain; 
        }
        .header-text { flex: 1; }
        .institution { 
            font-size: 12px; 
            opacity: 0.9; 
            letter-spacing: 0.5px; 
        }
        .card-title { 
            font-size: 22px; 
            font-weight: 800; 
            letter-spacing: 1px; 
            margin-top: 2px; 
            display: flex;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
        }
        .card-subtitle { 
            font-size: 10px; 
            opacity: 0.8; 
            margin-top: 2px; 
        }
        .status-badge { 
            padding: 5px 15px; 
            border-radius: 20px; 
            font-size: 12px; 
            font-weight: 700; 
            background: #10b981;
            white-space: nowrap; 
        }
        .info-grid { 
            display: grid; 
            grid-template-columns: repeat(3, 1fr); 
            gap: 10px 20px; 
            padding: 15px 20px; 
            background: #f8fafc; 
            border-bottom: 1px solid #e2e8f0; 
            font-size: 12px; 
        }
        .info-item { color: #334155; }
        .info-label { 
            font-weight: 600; 
            color: #64748b; 
            margin-right: 8px; 
        }
        .units-table { 
            width: 100%; 
            border-collapse: collapse; 
            font-size: 11px; 
        }
        .units-table th { 
            background: #f1f5f9; 
            padding: 10px 8px; 
            text-align: left; 
            font-weight: 700; 
            border-bottom: 2px solid #cbd5e1; 
        }
        .units-table td { 
            padding: 10px 8px; 
            border-bottom: 1px solid #e2e8f0; 
            vertical-align: middle; 
        }
        .text-center { text-align: center; }
        .signature-cell { 
            text-align: center;
            vertical-align: middle;
            padding: 5px 0;
        }
        .signature-line { 
            width: 90%; 
            margin: 8px auto; 
            border-top: 2px solid #000; 
            height: 2px;
        }
        .signature-cell span {
            display: block;
            margin-top: 2px;
        }
        .total-row { 
            background: #f8fafc; 
            font-weight: 600; 
            border-top: 2px solid #cbd5e1; 
        }
        .signatures-row { 
            display: flex; 
            justify-content: space-between; 
            padding: 15px 20px; 
            gap: 20px; 
            border-top: 1px solid #e2e8f0; 
            background: white; 
        }
        .signature { 
            flex: 1; 
            text-align: center; 
            font-size: 11px; 
            color: #475569; 
        }
        .sign-line { 
            width: 80%; 
            margin: 8px auto; 
            border-top: 2px solid #000; 
            height: 2px;
            padding-top: 12px; 
        }
        .card-footer { 
            padding: 15px 20px; 
            background: #fefce8; 
            border-top: 1px solid #e2e8f0; 
        }
        .rules-header { 
            font-weight: 700; 
            font-size: 12px; 
            color: #854d0e; 
            margin-bottom: 10px; 
        }
        .rules-list { margin-bottom: 15px; }
        .rule-item { 
            font-size: 10px; 
            color: #713f12; 
            margin-bottom: 4px; 
        }
        .student-section { 
            border-top: 1px dashed #e2e8f0; 
            padding-top: 12px; 
            margin-top: 5px; 
        }
        .student-declaration { 
            font-size: 10px; 
            color: #475569; 
            margin: 10px 0; 
            text-align: center; 
        }
        .student-sign-line { 
            display: flex; 
            align-items: center; 
            gap: 10px; 
            margin: 12px 0 8px 0; 
        }
        .student-label { 
            font-weight: 600; 
            font-size: 11px; 
            color: #334155; 
            min-width: 110px; 
        }
        .student-date {
            font-size: 11px;
            color: #64748b;
            margin-left: auto;
        }
        .signature-line-inline { 
            display: inline-block; 
            flex: 1; 
            border-top: 2px solid #000; 
            max-width: 60%; 
            height: 2px;
        }
        @media print {
            body * { visibility: hidden; }
            .exam-card-wrapper, .exam-card-wrapper * { visibility: visible; }
            .exam-card-wrapper { 
                position: absolute; 
                top: 0; 
                left: 0; 
                width: 100%; 
                margin: 0; 
                padding: 10px; 
            }
            .card-header { 
                background: #1e3a5f !important; 
                -webkit-print-color-adjust: exact; 
                print-color-adjust: exact; 
            }
            .status-badge { 
                background: #10b981 !important; 
                -webkit-print-color-adjust: exact; 
                print-color-adjust: exact; 
            }
            .signature-line, .sign-line, .signature-line-inline { 
                border-top: 2px solid #000 !important;
                -webkit-print-color-adjust: exact; 
                print-color-adjust: exact; 
            }
            .exam-card-compact {
                border: 1px solid #000 !important;
                border-radius: 0 !important;
            }
        }
        @media (max-width: 600px) {
            .info-grid { 
                grid-template-columns: repeat(2, 1fr); 
                gap: 6px 10px; 
                padding: 10px 15px; 
            }
            .card-header { 
                padding: 10px 15px; 
                gap: 10px; 
            }
            .card-logo { height: 40px; }
            .card-title { font-size: 16px; }
            .signatures-row { 
                flex-direction: column; 
                gap: 15px; 
            }
            .student-sign-line {
                flex-wrap: wrap;
            }
            .student-date {
                margin-left: 0;
                width: 100%;
                text-align: center;
            }
        }
    </style>
</head>
<body>
    <div class="exam-card-wrapper">
        <div class="exam-card-compact">
            <!-- Header -->
            <div class="card-header">
                <img src="https://raw.githubusercontent.com/NCHSMlearning/e-learning/main/images/Logo_NCHSM.png" alt="NCHSM Logo" class="card-logo" onerror="this.style.display='none'">
                <div class="header-text">
                    <div class="institution">NAKURU COLLEGE OF HEALTH SCIENCES AND MANAGEMENT</div>
                    <div class="card-title">
                        SUPPLEMENTARY / RETAKE EXAM CARD
                        ${studentTypeBadge}
                    </div>
                    <div class="card-subtitle">(Exam Entry Permit)</div>
                </div>
                <div class="status-badge">✅ ELIGIBLE</div>
            </div>
            
            <!-- Info Grid -->
            <div class="info-grid">
                <div class="info-item"><span class="info-label">Name:</span> ${escapeHtml(student?.full_name || 'Not Available')}</div>
                <div class="info-item"><span class="info-label">REG NO.:</span> ${escapeHtml(student?.student_id || student?.admission_number || 'N/A')}</div>
                <div class="info-item"><span class="info-label">Program:</span> ${escapeHtml(student?.program || 'N/A')}</div>
                <div class="info-item"><span class="info-label">${blockLabel}</span> <strong>${escapeHtml(blockValue)}</strong></div>
                <div class="info-item"><span class="info-label">Registered Units:</span> <strong>${registrations.length}</strong></div>
                <div class="info-item"><span class="info-label">Total Credits:</span> <strong>${totalCredits}</strong></div>
                <div class="info-item"><span class="info-label">Date Issued:</span> ${today}</div>
                <div class="info-item"><span class="info-label">Valid Until:</span> End of Exam Period</div>
            </div>
            
            <!-- Units Table - NO SCORE, NO GRADE -->
            <table class="units-table">
                <thead>
                    <tr>
                        <th width="5%">#</th>
                        <th width="15%">Unit Code</th>
                        <th width="35%">Unit Title</th>
                        <th width="7%">Cr</th>
                        <th width="10%">Type</th>
                        <th width="28%">Lecturer's Signature</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRows}
                    <tr class="total-row">
                        <td colspan="3"><strong>TOTAL REGISTERED UNITS: ${registrations.length}</strong></td>
                        <td class="text-center"><strong>${totalCredits}</strong></td>
                        <td></td>
                        <td></td>
                    </tr>
                </tbody>
            </table>
            
            <!-- Signatures -->
            <div class="signatures-row">
                <div class="signature">
                    <div class="sign-line"></div>
                    <div style="font-weight: 600; font-size: 12px;">${hodTitle}</div>
                    <div style="font-size: 9px; color: #94a3b8;">Head of Department</div>
                </div>
                <div class="signature">
                    <div class="sign-line"></div>
                    <div style="font-weight: 600; font-size: 12px;">Principal</div>
                    <div style="font-size: 9px; color: #94a3b8;">NCHSM</div>
                </div>
                <div class="signature">
                    <div class="sign-line"></div>
                    <div style="font-weight: 600; font-size: 12px;">Finance Officer</div>
                    <div style="font-size: 9px; color: #94a3b8;">NCHSM</div>
                </div>
            </div>
            
            <!-- Footer -->
            <div class="card-footer">
                <div class="rules-header">📋 EXAMINATION RULES & REGULATIONS</div>
                <div class="rules-list">
                    <div class="rule-item">• Present your exam card at each examination hall</div>
                    <div class="rule-item">• No electronic devices allowed in examination room</div>
                    <div class="rule-item">• Arrive 30 minutes before examination start time</div>
                    <div class="rule-item">• Mobile phones must be switched off and stored</div>
                    <div class="rule-item">• No unauthorized materials allowed</div>
                </div>
                
                <div class="student-section">
                    <div class="student-declaration">
                        I hereby confirm that I have read and understood the examination rules and regulations.
                    </div>
                    
                    <div class="student-sign-line">
                        <span class="student-label">Student Signature:</span>
                        <span class="signature-line-inline"></span>
                        <span class="student-date">Date: ${today}</span>
                    </div>
                </div>
            </div>
        </div>
    </div>
    
    <script>
        setTimeout(function() {
            window.print();
        }, 1500);
    <\/script>
</body>
</html>
    `;
}
    
    /**
     * Escape HTML helper
     */
    function escapeHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
    
    /**
     * Check if student is TVET
     */
    function isTVETStudent(program) {
        if (!program) return false;
        const tvetPrograms = [
            'DPOTT', 'DCH', 'DHRIT', 'DSL', 'DSW', 'DCJS', 'DHSS', 'DICT', 'DME',
            'CPOTT', 'CCH', 'CHRIT', 'CPC', 'CSL', 'CSW', 'CCJS', 'CAG', 'CHSS', 'CICT',
            'ACH', 'AAG', 'ASW', 'CCA', 'PTE', 'TVET'
        ];
        return tvetPrograms.includes(program) || program === 'TVET';
    }
    
    /**
     * Get HOD Title based on program
     */
    function getHODTitle(program) {
        if (!program) return 'HOD';
        const programUpper = program.toUpperCase().trim();
        const tvetPrograms = [
            'DPOTT', 'DCH', 'DHRIT', 'DSL', 'DSW', 'DCJS', 'DHSS', 'DICT', 'DME',
            'CPOTT', 'CCH', 'CHRIT', 'CPC', 'CSL', 'CSW', 'CCJS', 'CAG', 'CHSS', 'CICT',
            'ACH', 'AAG', 'ASW', 'CCA', 'PTE', 'TVET'
        ];
        
        if (tvetPrograms.includes(programUpper)) {
            return `HOD ${programUpper}`;
        }
        if (programUpper === 'KRCHN' || programUpper.includes('NURSING')) {
            return 'HOD Nursing';
        }
        if (programUpper.length <= 6) {
            return `HOD ${programUpper}`;
        }
        return program ? `HOD ${program}` : 'HOD';
    }
    
  // ============================================================
// DOWNLOAD SUPPLEMENTARY EXAM CARD - FIXED
// ============================================================

window.downloadSupplementaryExamCard = async function() {
    console.log('📄 Generating Supplementary Exam Card...');
    
    // Show progress overlay
    const overlay = document.createElement('div');
    overlay.id = 'examCardProgressOverlay';
    overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0,0,0,0.7);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 99999;
        backdrop-filter: blur(4px);
    `;
    overlay.innerHTML = `
        <div style="background:white;border-radius:16px;padding:30px 40px;max-width:350px;width:90%;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,0.5);">
            <div style="margin-bottom:15px;">
                <div style="width:50px;height:50px;border:4px solid #e2e8f0;border-top-color:#B45309;border-radius:50%;animation:spin 0.6s linear infinite;margin:0 auto;"></div>
            </div>
            <h3 style="color:#0A3D62;font-size:16px;">📄 Generating Supplementary Exam Card</h3>
            <p style="color:#64748b;font-size:13px;" id="progressStatus">Loading your units...</p>
            <div style="width:100%;height:5px;background:#e2e8f0;border-radius:4px;overflow:hidden;margin-top:10px;">
                <div id="progressBar" style="width:0%;height:100%;background:linear-gradient(90deg,#B45309,#D97706);border-radius:4px;transition:width 0.3s ease;"></div>
            </div>
            <p id="progressPercent" style="margin:6px 0 0 0;font-size:11px;color:#94a3b8;font-weight:600;">0%</p>
        </div>
    `;
    
    const style = document.createElement('style');
    style.textContent = `@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`;
    overlay.appendChild(style);
    document.body.appendChild(overlay);
    
    const updateProgress = (percent, status) => {
        const bar = document.getElementById('progressBar');
        const percentText = document.getElementById('progressPercent');
        const statusText = document.getElementById('progressStatus');
        if (bar) bar.style.width = Math.min(percent, 100) + '%';
        if (percentText) percentText.textContent = Math.min(percent, 100) + '%';
        if (statusText && status) statusText.textContent = status;
    };
    
    try {
        updateProgress(10, 'Verifying user...');
        
        const user = window.currentUserProfile || window.userProfile;
        const userId = user?.user_id || user?.id;
        
        if (!userId) {
            throw new Error('User not found');
        }
        
        updateProgress(20, 'Connecting to database...');
        
        const supabase = window.sb || window.supabase;
        if (!supabase) {
            throw new Error('Database not available');
        }
        
        updateProgress(30, 'Fetching your units...');
        
        // ✅ Get ALL approved AND completed supplementary/retake units
        const { data: allRegs, error } = await supabase
            .from('student_unit_registrations')
            .select('*')
            .eq('student_id', userId)
            .in('reg_type', ['Supplementary', 'Retake'])
            .in('status', ['approved', 'completed'])
            .order('submitted_date', { ascending: false });
        
        if (error) throw error;
        
        console.log(`📊 Found ${allRegs?.length || 0} approved/completed units`);
        
        // ✅ Get published marks to check grades
        const admissionNumber = user?.student_id || user?.admission_number || user?.user_id;
        let publishedGrades = new Map();
        
        if (admissionNumber) {
            const { data: marks, error: marksError } = await supabase
                .from('student_marks')
                .select('subject_name, final_score, grade, published')
                .eq('admission_number', admissionNumber)
                .eq('published', true);
            
            if (!marksError && marks) {
                const { data: catalog } = await supabase
                    .from('units_catalog')
                    .select('unit_code, unit_name')
                    .eq('institution_id', this.getInstitutionId())
                    .eq('program', String(user?.program || this.programCode || '').trim().toUpperCase());
                
                const catalogMap = {};
                if (catalog) {
                    catalog.forEach(u => {
                        catalogMap[u.unit_name] = u.unit_code;
                    });
                }
                
                marks.forEach(mark => {
                    let unitCode = null;
                    for (const [name, code] of Object.entries(catalogMap)) {
                        if (mark.subject_name.includes(name) || name.includes(mark.subject_name)) {
                            unitCode = code;
                            break;
                        }
                    }
                    if (unitCode) {
                        publishedGrades.set(unitCode, {
                            grade: mark.grade || '',
                            score: mark.final_score || 0,
                            subject_name: mark.subject_name
                        });
                    }
                });
                
                console.log(`📊 Found ${publishedGrades.size} published marks`);
            }
        }
        
        // ✅ FILTER: Exclude PASSED units (A, B, C)
        const passingGrades = ['A', 'B', 'C', 'PASS'];
        const failingGrades = ['D', 'E', 'F', 'FAIL'];
        
        const registrations = (allRegs || []).filter(unit => {
            // First check if unit has a grade directly
            if (unit.grade) {
                if (passingGrades.includes(unit.grade.toUpperCase())) {
                    console.log(`   ❌ ${unit.unit_code} - Grade ${unit.grade} (PASSED) - EXCLUDED`);
                    return false;
                }
                console.log(`   ✅ ${unit.unit_code} - Grade ${unit.grade} (FAILED) - INCLUDED`);
                return true;
            }
            
            // Then check published marks
            const publishedMark = publishedGrades.get(unit.unit_code);
            if (publishedMark) {
                const grade = publishedMark.grade || '';
                if (passingGrades.includes(grade.toUpperCase())) {
                    console.log(`   ❌ ${unit.unit_code} - Grade ${grade} (PASSED) - EXCLUDED`);
                    return false;
                }
                console.log(`   ✅ ${unit.unit_code} - Grade ${grade} (FAILED) - INCLUDED`);
                return true;
            }
            
            // No grade - include (pending)
            console.log(`   ✅ ${unit.unit_code} - No grade (pending) - INCLUDED`);
            return true;
        });
        
        if (!registrations || registrations.length === 0) {
            updateProgress(100, 'No units found');
            await new Promise(r => setTimeout(r, 300));
            overlay.remove();
            alert('No eligible supplementary/retake units found.');
            return;
        }
        
        console.log(`✅ Found ${registrations.length} eligible units for exam card`);
        updateProgress(50, `Found ${registrations.length} unit(s)`);
        
        updateProgress(60, 'Generating exam card...');
        const html = generateSupplementaryExamCardHTML(registrations, user);
        
        updateProgress(80, 'Opening print window...');
        const win = window.open('', '_blank', 'width=794,height=1123');
        if (!win) {
            updateProgress(100, 'Popup blocked');
            await new Promise(r => setTimeout(r, 300));
            overlay.remove();
            alert('Please allow popups to view the exam card.');
            return;
        }
        
        updateProgress(90, 'Rendering...');
        win.document.write(html);
        win.document.close();
        
        updateProgress(100, '✅ Done!');
        await new Promise(r => setTimeout(r, 300));
        overlay.remove();
        
        setTimeout(() => {
            win.print();
        }, 1000);
        
    } catch (error) {
        console.error('❌ Error:', error);
        updateProgress(100, '❌ Error');
        await new Promise(r => setTimeout(r, 300));
        overlay.remove();
        alert('Failed to generate exam card: ' + error.message);
    }
};
    // ============================================================
    // INITIALIZE ON PAGE LOAD
    // ============================================================
    
    // Call updateSupplementaryDownloadButton when dashboard is ready
    setTimeout(() => {
        if (typeof window.updateSupplementaryDownloadButton === 'function') {
            window.updateSupplementaryDownloadButton();
        }
    }, 1500);
    
    console.log('✅ Supplementary Exam Card functions loaded!');
    console.log('📌 Click "Download Exam Card" in Supplementary tab');
    console.log('📊 Shows ONLY approved units WITHOUT grades');
    
})();
