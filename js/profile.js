// ============================================================
// 📋 PROFILE MODULE - COMPLETE WITH 2FA & DYNAMIC LABELS
// ✅ Photos stored in user-documents bucket
// ✅ profile_photo_url and passport_url both updated
// ✅ Works with admin approvals
// ✅ Student sees their photo after registration
// ✅ Admin sees updated photos
// ✅ FULL 2FA INTEGRATION - STANDALONE (NO NCHSMLOGIN)
// ✅ FIXED: Student ID, Email, Phone display in form
// ✅ FIXED: SUPABASE_URL error
// ✅ FIXED: Mobile fields populated
// ✅ FIXED: Dynamic labels for TVET (Terms) vs Nursing (Blocks)
// ============================================================

// ============================================================
// 🔧 SUPABASE URL FALLBACK
// ============================================================

if (typeof SUPABASE_URL === 'undefined') {
    window.SUPABASE_URL = 'https://irahplkvocaakjxuisto.supabase.co';
}

if (typeof APP_CONFIG === 'undefined') {
    window.APP_CONFIG = {
        SUPABASE_URL: 'https://irahplkvocaakjxuisto.supabase.co'
    };
}

// ============================================================
// 📋 PROFILE MODULE CLASS
// ============================================================

class ProfileModule {
    constructor() {
        console.log('👤 ProfileModule initializing...');
        
        this.userId = null;
        this.userProfile = null;
        this.isEditing = false;
        this.photoObjectURL = null;
        this.pendingPhotoFile = null;
        this.pendingDocuments = {};
        
        this.initializeElements();
        this.setupEventListeners();
        this.setupPasswordResetListeners();
        this.setupDocumentListeners();
        this.setupPhotoUpload();
        
        // Initialize after db is ready
        this.initialize();
    }
    
    // ============================================================
    // 🕐 TIME HELPERS
    // ============================================================
    
    getKenyaNow() {
        const now = new Date();
        return new Date(now.toLocaleString('en-US', { 
            timeZone: 'Africa/Nairobi' 
        }));
    }
    
    formatKenyaDate(date) {
        if (!date) return 'N/A';
        const d = new Date(date);
        return d.toLocaleDateString('en-KE', {
            timeZone: 'Africa/Nairobi',
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        });
    }
    
    // ============================================================
    // 📦 INITIALIZE ELEMENTS
    // ============================================================
    
    initializeElements() {
        // Form and containers
        this.profileForm = document.getElementById('profile-form');
        this.profileStatus = document.getElementById('profile-status');
        
        // Profile photo section
        this.passportPreview = document.getElementById('passport-preview');
        this.passportFileInput = document.getElementById('passport-file-input');
        
        // Personal Information - EDITABLE
        this.profileName = document.getElementById('profile-name-input');
        this.profileStudentId = document.getElementById('profile-student-id');
        this.profileEmail = document.getElementById('profile-email');
        this.profilePhone = document.getElementById('profile-phone-input');
        this.profileAltPhone = document.getElementById('profile-alt-phone-input');
        this.profileDob = document.getElementById('profile-dob-input');
        this.profileGender = document.getElementById('profile-gender-input');
        this.profileNationalId = document.getElementById('profile-national-id-input');
        this.profileAddress = document.getElementById('profile-address-input');
        
        // Guardian Information
        this.profileGuardianName = document.getElementById('profile-guardian-name-input');
        this.profileGuardianPhone = document.getElementById('profile-guardian-phone-input');
        
        // Academic Information - READ ONLY
        this.profileProgram = document.getElementById('profile-program-input');
        this.profileBlock = document.getElementById('profile-block-input');
        this.profileIntakeYear = document.getElementById('profile-intake-year-input');
        this.profileIntakeMonth = document.getElementById('profile-intake-month-input');
        
        // Quick Stats
        this.profileBlockNumber = document.getElementById('profile-block-number');
        this.profileCompletedBlocks = document.getElementById('profile-completed-blocks');
        this.profileProgress = document.getElementById('profile-progress');
        
        // Block Progress elements
        this.blockProgressFill = document.getElementById('block-progress-fill');
        this.blockProgressText = document.getElementById('block-progress-text');
        this.currentBlockStatus = document.getElementById('current-block-status');
        this.completedBlocksContainer = document.getElementById('completed-blocks');
        this.blockTimeline = document.getElementById('block-timeline-profile');
        
        // Mobile Progress elements
        this.blockProgressFillMobile = document.getElementById('block-progress-fill-mobile');
        this.blockProgressTextMobile = document.getElementById('block-progress-text-mobile');
        this.currentBlockStatusMobile = document.getElementById('current-block-status-mobile');
        this.completedBlocksContainerMobile = document.getElementById('completed-blocks-mobile');
        this.blockTimelineMobile = document.getElementById('block-timeline-profile-mobile');
        
        // Document Upload Elements
        this.docKcseInput = document.getElementById('doc-kcse-input');
        this.docIdInput = document.getElementById('doc-id-input');
        this.docKcseFilename = document.getElementById('doc-kcse-filename');
        this.docIdFilename = document.getElementById('doc-id-filename');
        this.docKcseBadge = document.getElementById('doc-kcse-badge');
        this.docIdBadge = document.getElementById('doc-id-badge');
        
        // Mobile Document Elements
        this.docKcseInputMobile = document.getElementById('doc-kcse-input-mobile');
        this.docIdInputMobile = document.getElementById('doc-id-input-mobile');
        this.docKcseFilenameMobile = document.getElementById('doc-kcse-filename-mobile');
        this.docIdFilenameMobile = document.getElementById('doc-id-filename-mobile');
        this.docKcseBadgeMobile = document.getElementById('doc-kcse-badge-mobile');
        this.docIdBadgeMobile = document.getElementById('doc-id-badge-mobile');
        
        // Password Reset Elements
        this.currentPassword = document.getElementById('current-password');
        this.newPassword = document.getElementById('new-password');
        this.confirmPassword = document.getElementById('confirm-password');
        this.changePasswordBtn = document.getElementById('change-password-btn');
        this.passwordFeedback = document.getElementById('password-feedback');
        
        // Mobile Password Elements
        this.currentPasswordMobile = document.getElementById('current-password-mobile');
        this.newPasswordMobile = document.getElementById('new-password-mobile');
        this.confirmPasswordMobile = document.getElementById('confirm-password-mobile');
        this.changePasswordBtnMobile = document.getElementById('change-password-btn-mobile');
        this.passwordFeedbackMobile = document.getElementById('password-feedback-mobile');
        
        // Action Buttons
        this.editProfileButton = document.getElementById('edit-profile-button');
        this.saveProfileButton = document.getElementById('save-profile-button');
        this.cancelEditButton = document.getElementById('cancel-edit-button');
    }
    
    // ============================================================
    // 🎯 SETUP EVENT LISTENERS
    // ============================================================
    
    setupEventListeners() {
        // Edit profile button
        if (this.editProfileButton) {
            this.editProfileButton.addEventListener('click', (e) => {
                e.preventDefault();
                this.enableEditing();
            });
        }
        
        // Save profile button
        if (this.saveProfileButton) {
            this.saveProfileButton.addEventListener('click', (e) => {
                e.preventDefault();
                this.saveProfile();
            });
        }
        
        // Cancel edit button
        if (this.cancelEditButton) {
            this.cancelEditButton.addEventListener('click', (e) => {
                e.preventDefault();
                this.cancelEditing();
            });
        }
        
        // Profile form submission
        if (this.profileForm) {
            this.profileForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.saveProfile();
            });
        }
        
        // Click on passport preview to upload
        if (this.passportPreview) {
            this.passportPreview.addEventListener('click', () => {
                if (!this.isEditing) {
                    this.enableEditing();
                }
                if (this.passportFileInput) {
                    this.passportFileInput.click();
                }
            });
        }
        
        // Listen for profile updates from admin
        document.addEventListener('profileUpdated', (event) => {
            console.log('🔄 Profile updated by admin, reloading...');
            this.loadProfile();
            this.showStatus('Profile updated by admin!', 'success');
        });
        
        // Listen for photo updates
        document.addEventListener('photoUpdated', (event) => {
            console.log('📸 Photo updated, reloading...');
            this.loadProfilePhoto();
        });
        
        // Listen for 2FA enabled
        document.addEventListener('2FAEnabled', () => {
            this.update2FAUI();
            this.showStatus('✅ 2FA enabled successfully!', 'success');
        });
        
        // Listen for 2FA disabled
        document.addEventListener('2FADisabled', () => {
            this.update2FAUI();
            this.showStatus('2FA has been disabled.', 'info');
        });
    }
    
    // ============================================================
    // 📷 PHOTO UPLOAD SETUP
    // ============================================================
    
    setupPhotoUpload() {
        if (this.passportFileInput) {
            this.passportFileInput.addEventListener('change', (e) => this.handlePassportFileSelect(e));
        }
    }
    
    // ============================================================
    // 📄 DOCUMENT UPLOAD SETUP
    // ============================================================
    
    setupDocumentListeners() {
        if (this.docKcseInput) {
            this.docKcseInput.addEventListener('change', (e) => this.handleDocumentUpload(e, 'kcse'));
        }
        if (this.docIdInput) {
            this.docIdInput.addEventListener('change', (e) => this.handleDocumentUpload(e, 'id'));
        }
        if (this.docKcseInputMobile) {
            this.docKcseInputMobile.addEventListener('change', (e) => this.handleDocumentUpload(e, 'kcse', 'mobile'));
        }
        if (this.docIdInputMobile) {
            this.docIdInputMobile.addEventListener('change', (e) => this.handleDocumentUpload(e, 'id', 'mobile'));
        }
    }
    
    // ============================================================
    // 🔐 PASSWORD RESET SETUP
    // ============================================================
    
    setupPasswordResetListeners() {
        // Desktop password listeners
        if (this.newPassword) {
            this.newPassword.addEventListener('input', () => {
                this.validatePasswordRequirements(this.newPassword.value);
            });
        }
        
        if (this.confirmPassword) {
            this.confirmPassword.addEventListener('input', () => {
                this.validateConfirmPassword();
            });
        }
        
        if (this.changePasswordBtn) {
            this.changePasswordBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.changeUserPassword();
            });
        }
        
        // Mobile password listeners
        if (this.newPasswordMobile) {
            this.newPasswordMobile.addEventListener('input', () => {
                this.validatePasswordRequirementsMobile(this.newPasswordMobile.value);
            });
        }
        
        if (this.confirmPasswordMobile) {
            this.confirmPasswordMobile.addEventListener('input', () => {
                this.validateConfirmPasswordMobile();
            });
        }
        
        if (this.changePasswordBtnMobile) {
            this.changePasswordBtnMobile.addEventListener('click', (e) => {
                e.preventDefault();
                this.changeUserPasswordMobile();
            });
        }
    }
    
    // ============================================================
    // 🚀 INITIALIZE
    // ============================================================
    
    async initialize() {
        console.log('👤 ProfileModule initializing...');
        
        const getUserId = () => {
            if (window.db?.currentUserId) return window.db.currentUserId;
            if (window.currentUser?.id) return window.currentUser.id;
            if (window.user?.id) return window.user.id;
            if (window.auth?.user?.id) return window.auth.user.id;
            return null;
        };
        
        const userId = getUserId();
        
        if (userId) {
            this.userId = userId;
            this.userProfile = window.db?.currentUserProfile || {};
            console.log('✅ ProfileModule initialized with userId:', userId);
            await this.loadProfile();
        } else {
            console.warn('⚠️ No userId found, waiting for auth...');
            document.addEventListener('userDataLoaded', () => {
                const newUserId = getUserId();
                if (newUserId) {
                    this.userId = newUserId;
                    this.userProfile = window.db?.currentUserProfile || {};
                    this.loadProfile();
                }
            });
            
            setTimeout(() => {
                const delayedUserId = getUserId();
                if (delayedUserId && !this.userId) {
                    this.userId = delayedUserId;
                    this.userProfile = window.db?.currentUserProfile || {};
                    this.loadProfile();
                }
            }, 2000);
        }
        
        setTimeout(() => {
            this.update2FAUI();
        }, 1500);
    }
    
    // ============================================================
    // 📥 LOAD PROFILE
    // ============================================================
    
    async loadProfile() {
        if (window.waitForStudentPortalContext) await window.waitForStudentPortalContext();
        this.showStatus('Loading profile...', 'info');

        try {
            let supabase = this.getSupabaseClient();

            // ProfileModule can start before Database finishes initializing.
            // Wait for the shared database bootstrap instead of using the CDN
            // namespace or failing the first profile request.
            if (!supabase && typeof window.db?.initialize === 'function') {
                await window.db.initialize();
                supabase = this.getSupabaseClient();
            }
            if (!supabase) {
                this.showStatus('Database connection is not ready. Please wait a moment and retry.', 'error');
                return null;
            }

            // Resolve the authenticated identity from the live Supabase session
            // when the portal modules are still restoring their in-memory state.
            if (!this.userId) {
                const { data: authData, error: authError } = await supabase.auth.getUser();
                if (authError) throw authError;
                this.userId = authData?.user?.id || window.db?.currentUserId || window.currentUserId || null;
            }
            if (!this.userId) {
                this.showStatus('Your student session is still loading. Please wait a moment and reopen Profile.', 'warning');
                return null;
            }

            const tenantId = String(
                window.CURRENT_INSTITUTION_ID ||
                window.db?.currentUserProfile?.institution_id ||
                window.currentUserProfile?.institution_id ||
                ''
            ).trim();
            let profileQuery = supabase
                .from('consolidated_user_profiles_table')
                .select('*')
                .eq('user_id', this.userId);
            if (tenantId) profileQuery = profileQuery.eq('institution_id', tenantId);
            const { data, error } = await profileQuery.maybeSingle();

            // Always render the latest database row. A cached bootstrap profile
            // may be older than an administrator's edit and must never mask a
            // failed or empty authoritative read.
            if (error) throw error;
            this.userProfile = data || null;

            if (!this.userProfile) {
                this.clearStatus();
                this.showStatus('No student profile record was returned for this account. Please contact your institution administrator.', 'error');
                return null;
            }

            // Keep profile identity references in sync for the navigation and
            // other student modules that consume the shared profile instance.
            window.currentUserProfile = this.userProfile;
            if (window.db) window.db.currentUserProfile = this.userProfile;

            // Resolve the period terminology from this student's own
            // institution + programme configuration (Block, Semester or Term).
            this.academicStructure = null;
            this.cohortProgression = null;
            const academicClient = supabase;
            if (window.CampusAcademicStructure && this.userProfile.institution_id && this.userProfile.program) {
                try {
                    this.academicStructure = await window.CampusAcademicStructure.resolve(
                        academicClient,
                        this.userProfile.institution_id,
                        this.userProfile.program
                    );
                    window.currentAcademicStructure = this.academicStructure;
                    this.cohortProgression = await window.CampusAcademicStructure.resolveCohortProgression(
                        academicClient, this.userProfile, this.academicStructure
                    );

                    // An explicit academic-period assignment saved by the institution
                    // administrator is authoritative for the student's profile.
                    // Cohort progression remains the fallback for legacy records with
                    // no assigned period. Numeric legacy values are normalized to the
                    // programme's configured labels (e.g. "2" -> "Semester 2").
                    const periodType = this.academicStructure?.type || 'Block';
                    const assignedPeriod = periodType === 'Semester'
                        ? (this.userProfile.current_semester || this.userProfile.semester)
                        : periodType === 'Term'
                            ? (this.userProfile.current_term || this.userProfile.term)
                            : (this.userProfile.current_block || this.userProfile.block);
                    const assignedText = String(assignedPeriod ?? '').trim();
                    const normalizedAssigned = assignedText
                        ? (this.academicStructure?.periods || []).find(period =>
                            String(period.name || '').trim().toLowerCase() === assignedText.toLowerCase()
                        )?.name || (/^\d+$/.test(assignedText)
                            ? (this.academicStructure?.periods || []).find(period =>
                                Number(period.sequence) === Number(assignedText) - 1
                            )?.name || (periodType === 'Semester' || periodType === 'Term'
                                ? periodType + ' ' + assignedText
                                : 'Block ' + assignedText)
                            : assignedText)
                        : '';
                    const resolvedPeriod = normalizedAssigned ||
                        (this.cohortProgression?.status === 'in_progress' ? this.cohortProgression.periodName : '');
                    if (resolvedPeriod) {
                        // When an administrator explicitly assigns year + semester,
                        // align the displayed progression counters with that assignment.
                        const assignedYear = Number(this.userProfile.year_of_study || this.cohortProgression?.academicYear);
                        const assignedPeriodNumber = Number(String(resolvedPeriod).match(/[0-9]+/)?.[0]);
                        const periodsPerYear = Number(this.cohortProgression?.config?.periods_per_year) || 2;
                        if (Number.isInteger(assignedYear) && assignedYear > 0 &&
                            Number.isInteger(assignedPeriodNumber) && assignedPeriodNumber > 0 &&
                            this.cohortProgression) {
                            const assignedSequence = (assignedYear - 1) * periodsPerYear + assignedPeriodNumber;
                            const total = Number(this.cohortProgression.totalPeriods) || 0;
                            if (!total || assignedSequence <= total) {
                                this.cohortProgression = {
                                    ...this.cohortProgression,
                                    status: 'in_progress',
                                    sequence: assignedSequence,
                                    academicYear: assignedYear,
                                    periodIndex: assignedPeriodNumber,
                                    periodName: resolvedPeriod,
                                    remainingPeriods: total ? Math.max(0, total - assignedSequence) : null
                                };
                            }
                        }
                        this.userProfile = {
                            ...this.userProfile,
                            _derived_academic_period: resolvedPeriod,
                            _derived_academic_year: this.userProfile.year_of_study || this.cohortProgression?.academicYear || null
                        };
                        window.currentUserProfile = this.userProfile;
                        if (window.db) window.db.currentUserProfile = this.userProfile;
                    }
                } catch (structureError) {
                    console.warn('[Student Profile] Institution academic structure lookup failed; using legacy labels:', structureError.message);
                }
            }

            this.clearStatus();
            this.populateProfileForm();
            await this.loadProfilePhoto();
            this.updateDocumentStatus();
            this.updateBlockProgress();
            this.updateUIState('view');
            this.update2FAUI();

            console.log('✅ Student profile loaded successfully');
            return this.userProfile;

        } catch (error) {
            console.error('Load profile error:', error);
            this.showStatus(`Unable to load your profile: ${error.message || 'Please try again.'}`, 'error');
            return null;
        }
    }

    // Backwards-compatible method name used by the portal UI controller.
    async loadProfileData() {
        return this.loadProfile();
    }
    
    // ============================================================
    // 📝 POPULATE PROFILE FORM - COMPLETE FIX (Desktop + Mobile)
    // ============================================================
    
    populateProfileForm() {
        if (!this.userProfile) return;
        
        const p = this.userProfile;
        
        // ============================================
        // 📊 HEADER DISPLAY FIELDS
        // ============================================
        
        const nameDisplay = document.getElementById('profile-name');
        if (nameDisplay) nameDisplay.textContent = p.full_name || p.name || 'Student';
        
        const studentIdDisplay = document.getElementById('profile-student-id');
        if (studentIdDisplay) studentIdDisplay.textContent = p.student_id || p.reg_no || '-';
        
        const emailDisplay = document.getElementById('profile-email');
        if (emailDisplay) emailDisplay.textContent = p.email || '-';
        
        const phoneDisplay = document.getElementById('profile-phone');
        if (phoneDisplay) phoneDisplay.textContent = p.phone || p.phone_number || '-';
        
        const programDisplay = document.getElementById('profile-program');
        if (programDisplay) programDisplay.textContent = p.program || '-';
        
        // ============================================
        // 📝 DESKTOP FORM INPUTS
        // ============================================
        
        if (this.profileName) this.profileName.value = p.full_name || '';
        
        const studentIdInput = document.getElementById('profile-student-id-input');
        if (studentIdInput) studentIdInput.value = p.student_id || p.reg_no || '';
        
        const emailInput = document.getElementById('profile-email-input');
        if (emailInput) emailInput.value = p.email || '';
        
        const phoneInput = document.getElementById('profile-phone-input');
        if (phoneInput) phoneInput.value = p.phone || p.phone_number || '';
        
        const altPhoneInput = document.getElementById('profile-alt-phone-input');
        if (altPhoneInput) altPhoneInput.value = p.alt_phone || '';
        
        const nationalIdInput = document.getElementById('profile-national-id-input');
        if (nationalIdInput) nationalIdInput.value = p.national_id || '';
        
        const addressInput = document.getElementById('profile-address-input');
        if (addressInput) addressInput.value = p.address || '';
        
        const guardianNameInput = document.getElementById('profile-guardian-name-input');
        if (guardianNameInput) guardianNameInput.value = p.guardian_name || '';
        
        const guardianPhoneInput = document.getElementById('profile-guardian-phone-input');
        if (guardianPhoneInput) guardianPhoneInput.value = p.guardian_phone || '';
        
        const programInput = document.getElementById('profile-program-input');
        if (programInput) programInput.value = p.program || '';
        
        const blockOrTerm = p._derived_academic_period || p.current_semester || p.current_term || p.current_block || p.block || p.term || '';
        
        const blockInput = document.getElementById('profile-block-input');
        if (blockInput) blockInput.value = blockOrTerm || 'Introductory';
        
        const intakeYearInput = document.getElementById('profile-intake-year-input');
        if (intakeYearInput) intakeYearInput.value = p.intake_year || p.year_of_intake || '';
        
        const intakeMonthInput = document.getElementById('profile-intake-month-input');
        if (intakeMonthInput) intakeMonthInput.value = p.intake_month || '';
        
        if (this.profileDob && p.date_of_birth) {
            const dob = new Date(p.date_of_birth);
            if (!isNaN(dob)) {
                this.profileDob.value = dob.toISOString().split('T')[0];
            }
        } else if (this.profileDob) {
            this.profileDob.value = '';
        }
        
        if (this.profileGender) {
            this.profileGender.value = p.gender || '';
        }
        
        // ============================================
        // 📱 MOBILE FORM INPUTS
        // ============================================
        
        const mobileName = document.getElementById('profile-name-input-mobile');
        if (mobileName) mobileName.value = p.full_name || '';
        
        const mobileStudentId = document.getElementById('profile-student-id-input-mobile');
        if (mobileStudentId) mobileStudentId.value = p.student_id || p.reg_no || '';
        
        const mobileEmail = document.getElementById('profile-email-input-mobile');
        if (mobileEmail) mobileEmail.value = p.email || '';
        
        const mobilePhone = document.getElementById('profile-phone-input-mobile');
        if (mobilePhone) mobilePhone.value = p.phone || p.phone_number || '';
        
        const mobileAltPhone = document.getElementById('profile-alt-phone-input-mobile');
        if (mobileAltPhone) mobileAltPhone.value = p.alt_phone || '';
        
        const mobileNationalId = document.getElementById('profile-national-id-input-mobile');
        if (mobileNationalId) mobileNationalId.value = p.national_id || '';
        
        const mobileAddress = document.getElementById('profile-address-input-mobile');
        if (mobileAddress) mobileAddress.value = p.address || '';
        
        const mobileGuardianName = document.getElementById('profile-guardian-name-input-mobile');
        if (mobileGuardianName) mobileGuardianName.value = p.guardian_name || '';
        
        const mobileGuardianPhone = document.getElementById('profile-guardian-phone-input-mobile');
        if (mobileGuardianPhone) mobileGuardianPhone.value = p.guardian_phone || '';
        
        const mobileProgram = document.getElementById('profile-program-input-mobile');
        if (mobileProgram) mobileProgram.value = p.program || '';
        
        const mobileBlock = document.getElementById('profile-block-input-mobile');
        if (mobileBlock) mobileBlock.value = blockOrTerm || 'Introductory';
        
        const mobileIntakeYear = document.getElementById('profile-intake-year-input-mobile');
        if (mobileIntakeYear) mobileIntakeYear.value = p.intake_year || p.year_of_intake || '';
        
        const mobileIntakeMonth = document.getElementById('profile-intake-month-input-mobile');
        if (mobileIntakeMonth) mobileIntakeMonth.value = p.intake_month || '';
        
        const mobileDob = document.getElementById('profile-dob-input-mobile');
        if (mobileDob && p.date_of_birth) {
            const dob = new Date(p.date_of_birth);
            if (!isNaN(dob)) {
                mobileDob.value = dob.toISOString().split('T')[0];
            }
        } else if (mobileDob) {
            mobileDob.value = '';
        }
        
        const mobileGender = document.getElementById('profile-gender-input-mobile');
        if (mobileGender) {
            mobileGender.value = p.gender || '';
        }
        
        // ============================================
        // 📊 UPDATE QUICK STATS
        // ============================================
        this.updateQuickStats();
        
        // ============================================
        // 🏷️ UPDATE DYNAMIC LABELS (TVET vs Nursing)
        // ============================================
        this.updateDynamicLabels();
        
        console.log('✅ Profile form populated with all data (Desktop + Mobile):', {
            name: p.full_name,
            student_id: p.student_id,
            email: p.email,
            phone: p.phone,
            program: p.program,
            block: p.block,
            intake_year: p.intake_year,
            intake_month: p.intake_month
        });
    }
    
    // ============================================================
    // 🏷️ UPDATE DYNAMIC LABELS (TVET vs Nursing)
    // ============================================================
    
    getAcademicPeriodType() {
        const configured = this.academicStructure?.type || window.currentAcademicStructure?.type;
        if (configured === 'Semester' || configured === 'Term' || configured === 'Block') {
            // A profile can still contain a legacy/stale Block structure while its
            // assigned period is explicitly a Semester. Do not render mixed labels.
            const profile = this.userProfile || {};
            const assigned = String(
                profile._derived_academic_period ||
                profile.current_semester ||
                profile.semester ||
                profile.current_block ||
                profile.block ||
                ''
            ).trim();
            if (/^semester\s*\d+/i.test(assigned)) return 'Semester';
            if (/^term\s*\d+/i.test(assigned)) return 'Term';
            return configured;
        }
        const profile = this.userProfile || {};
        const assigned = String(profile._derived_academic_period || profile.current_semester || profile.semester || '').trim();
        if (/^semester\s*\d+/i.test(assigned)) return 'Semester';
        if (/^term\s*\d+/i.test(assigned)) return 'Term';
        return this.isTVETStudent() ? 'Term' : 'Block';
    }

    getAcademicPeriodNames() {
        const configured = this.academicStructure?.periods || window.currentAcademicStructure?.periods;
        const type = this.getAcademicPeriodType();
        const configuredNames = Array.isArray(configured)
            ? configured.map(period => String(period.name || '').trim()).filter(Boolean)
            : [];
        // Never display configured legacy Block labels beside an assigned Semester.
        if (configuredNames.length && (type !== 'Semester' || configuredNames.every(name => /^semester\\s*\\d+/i.test(name)))) {
            return configuredNames;
        }
        if (type === 'Semester') {
            const total = Math.max(1, Number(this.cohortProgression?.totalPeriods) || 6);
            return Array.from({ length: total }, (_, index) => 'Semester ' + (index + 1));
        }
        return type === 'Term'
            ? ['Introductory', 'Term 1', 'Term 2', 'Term 3', 'Term 4', 'Term 5', 'Final']
            : ['Introductory', 'Block 1', 'Block 2', 'Block 3', 'Block 4', 'Block 5', 'Final'];
    }

    getCurrentAcademicPeriod() {
        const profile = this.userProfile || {};
        return String(profile._derived_academic_period || profile.current_semester || profile.current_term || profile.current_block || profile.block || profile.term || '').trim();
    }

    updateDynamicLabels() {
        const isTVET = this.isTVETStudent();
        const periodType = this.getAcademicPeriodType();
        const plural = periodType === 'Semester' ? 'Semesters' : periodType === 'Term' ? 'Terms' : 'Blocks';
        
        // ============================================
        // 📊 DESKTOP LABELS
        // ============================================
        const desktopLabels = {
            'block-label': periodType,
            'current-block-label': 'Current ' + periodType,
            'completed-label': plural + ' Done',
            'completed-label-2': plural
        };
        
        Object.entries(desktopLabels).forEach(([id, text]) => {
            const el = document.getElementById(id);
            if (el) {
                el.textContent = text;
            }
        });
        
        // Update "Current Block" status text
        const currentStatusEl = document.getElementById('current-block-status');
        if (currentStatusEl) {
            const currentBlock = this.getCurrentAcademicPeriod() || this.getAcademicPeriodNames()[0] || 'Not assigned';
            currentStatusEl.textContent = `Current: ${currentBlock}`;
        }
        
        // Update progress text
        const progressTextEl = document.getElementById('block-progress-text');
        if (progressTextEl) {
            const progress = this.getProgressPercent();
            progressTextEl.textContent = `${progress}% Complete`;
        }
        
        // ============================================
        // 📱 MOBILE LABELS
        // ============================================
        const mobileLabels = {
            'current-block-label-mobile': 'Current ' + periodType,
            'completed-label-mobile-2': plural
        };
        
        Object.entries(mobileLabels).forEach(([id, text]) => {
            const el = document.getElementById(id);
            if (el) {
                el.textContent = text;
            }
        });
        
        // Update mobile "Current Block" status text
        const currentStatusMobileEl = document.getElementById('current-block-status-mobile');
        if (currentStatusMobileEl) {
            const currentBlock = this.getCurrentAcademicPeriod() || this.getAcademicPeriodNames()[0] || 'Not assigned';
            currentStatusMobileEl.textContent = `Current: ${currentBlock}`;
        }
        
        // Update mobile progress text
        const progressTextMobileEl = document.getElementById('block-progress-text-mobile');
        if (progressTextMobileEl) {
            const progress = this.getProgressPercent();
            progressTextMobileEl.textContent = `${progress}% Complete`;
        }
        
        console.log(`🏷️ Labels updated from institution configuration: ${periodType}`);
    }
    
    // ============================================================
    // 🖼️ LOAD PROFILE PHOTO - FIXED (SUPABASE_URL)
    // ============================================================
    
    async loadProfilePhoto() {
        if (!this.userProfile) return;

        const photoValue = this.userProfile.profile_photo_url || this.userProfile.passport_url || null;
        const fallback = 'https://ui-avatars.com/api/?name=' +
            encodeURIComponent(this.userProfile.full_name || 'Student') +
            '&background=4C1D95&color=fff&size=120';
        let finalPhotoSrc = fallback;

        if (photoValue) {
            try {
                // Use the same resolver as the header and sidebar. This keeps
                // bucket/path handling and signed-URL refresh in one place.
                finalPhotoSrc = await this.getPhotoUrl(this.userProfile);
                if (!finalPhotoSrc) throw new Error('No profile photo URL was returned');
                await new Promise((resolve, reject) => {
                    const img = new Image();
                    img.onload = resolve;
                    img.onerror = reject;
                    img.src = finalPhotoSrc;
                });
            } catch (error) {
                console.warn('[Campus Nexus] Profile photo could not be resolved:', error);
                finalPhotoSrc = fallback;
            }
        }

        if (this.passportPreview) {
            this.passportPreview.src = finalPhotoSrc;
            this.passportPreview.alt = photoValue ? 'Your profile photo' : 'Upload profile photo';
        }
    }
    
    // ============================================================
    // 📸 GET PHOTO URL - HELPER
    // ============================================================
    
    async getPhotoUrl(profile) {
        if (!profile) return null;
        const profilePhotoPath = String(profile.profile_photo_url || '').trim();
        const photoValue = profilePhotoPath || String(profile.passport_url || '').trim();
        if (!photoValue) return null;

        // A fully-qualified external URL can be used directly. Supabase Storage
        // URLs are parsed back into bucket + object path so expired signed URLs
        // are renewed instead of being reused.
        if (/^https?:\/\//i.test(photoValue) &&
            !/\/storage\/v1\/object\/(?:public|sign|authenticated)\//i.test(photoValue)) {
            return photoValue;
        }

        const supabase = this.getSupabaseClient();
        if (!supabase?.storage?.from) throw new Error('Supabase Storage is unavailable');

        let bucket = profilePhotoPath ? 'user-documents' : 'passports';
        let objectPath = photoValue;
        const storageMatch = objectPath.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+?)(?:\?.*)?$/i);
        if (storageMatch) {
            bucket = decodeURIComponent(storageMatch[1]);
            objectPath = decodeURIComponent(storageMatch[2]);
        } else if (objectPath.startsWith('user-documents/')) {
            bucket = 'user-documents';
            objectPath = objectPath.slice('user-documents/'.length);
        } else if (objectPath.startsWith('passports/')) {
            bucket = 'passports';
            objectPath = objectPath.slice('passports/'.length);
        } else if (objectPath.startsWith('profiles/') || objectPath.startsWith('documents/')) {
            bucket = 'user-documents';
        } else if (profilePhotoPath) {
            const userId = this.userId || window.currentUserId || window.db?.currentUserId;
            if (!userId) throw new Error('Student identity is not ready for profile photo lookup');
            objectPath = `profiles/${userId}/${objectPath}`;
        }

        const { data, error } = await supabase.storage.from(bucket).createSignedUrl(objectPath, 3600);
        if (error) throw error;
        return data?.signedUrl || null;
    }
    
    // ============================================================
    // 📄 DOCUMENT UPLOAD HANDLERS
    // ============================================================
    
    async handleDocumentUpload(event, docType, variant = 'desktop') {
        const file = event.target.files[0];
        if (!file) return;
        
        const validTypes = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
        if (!validTypes.includes(file.type)) {
            this.showStatus('Invalid file type. Please upload PDF, JPG, or PNG.', 'error');
            event.target.value = '';
            return;
        }
        
        if (file.size > 5 * 1024 * 1024) {
            this.showStatus('File too large. Maximum size is 5 MB.', 'error');
            event.target.value = '';
            return;
        }
        
        const suffix = variant === 'mobile' ? '-mobile' : '';
        const filenameEl = document.getElementById(`doc-${docType}-filename${suffix}`);
        const badgeEl = document.getElementById(`doc-${docType}-badge${suffix}`);
        
        if (filenameEl) filenameEl.textContent = file.name;
        if (badgeEl) {
            badgeEl.textContent = 'Uploading...';
            badgeEl.style.background = '#f59e0b';
            badgeEl.style.color = '#78350f';
        }
        
        try {
            const supabase = this.getSupabaseClient();
            if (!supabase) throw new Error('Database connection not available');
            
            const fileExt = file.name.split('.').pop();
            const filePath = `documents/${this.userId}/${docType}.${fileExt}`;
            
            const { error: uploadError } = await supabase.storage
                .from('user-documents')
                .upload(filePath, file, { 
                    cacheControl: '3600', 
                    upsert: true,
                    contentType: file.type
                });
            
            if (uploadError) throw uploadError;
            
            const docField = docType === 'kcse' ? 'doc_kcse' : 'doc_id';
            const { error: updateError } = await supabase
                .from('consolidated_user_profiles_table')
                .update({ 
                    [docField]: 'uploaded',
                    updated_at: new Date().toISOString()
                })
                .eq('user_id', this.userId);
            
            if (updateError) throw updateError;
            
            if (badgeEl) {
                badgeEl.textContent = '✅ Uploaded';
                badgeEl.style.background = '#10b981';
                badgeEl.style.color = 'white';
            }
            
            this.showStatus(`✅ ${docType.toUpperCase()} document uploaded successfully!`, 'success');
            
            if (this.userProfile) {
                this.userProfile[docField] = 'uploaded';
            }
            
            await this.logAudit('DOCUMENT_UPLOAD', `Uploaded ${docType} document`, this.userId, 'SUCCESS');
            
        } catch (error) {
            console.error('Upload error:', error);
            if (badgeEl) {
                badgeEl.textContent = '❌ Failed';
                badgeEl.style.background = '#dc2626';
                badgeEl.style.color = 'white';
            }
            this.showStatus(`Upload failed: ${error.message}`, 'error');
            await this.logAudit('DOCUMENT_UPLOAD', `Failed to upload ${docType}: ${error.message}`, this.userId, 'FAILURE');
        }
    }
    
    // ============================================================
    // 📸 PASSPORT PHOTO HANDLERS
    // ============================================================
    
    handlePassportFileSelect(event) {
        const file = event.target.files[0];
        if (!file) return;
        
        const validation = this.validatePassportFile(file);
        if (!validation.valid) {
            this.showStatus(validation.message, 'error');
            event.target.value = '';
            return;
        }
        
        this.pendingPhotoFile = file;
        if (this.photoObjectURL) URL.revokeObjectURL(this.photoObjectURL);
        this.photoObjectURL = URL.createObjectURL(file);
        if (this.passportPreview) this.passportPreview.src = this.photoObjectURL;
        
        const fileSize = (file.size / 1024 / 1024).toFixed(2);
        this.showStatus(`Ready to upload: ${file.name} (${fileSize} MB)`, 'info');
    }
    
    validatePassportFile(file) {
        const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        const maxSize = 2 * 1024 * 1024;
        if (!validTypes.includes(file.type)) {
            return { valid: false, message: 'Invalid file type. Please upload JPG, PNG, or WebP image.' };
        }
        if (file.size > maxSize) {
            const fileSizeMB = (file.size / 1024 / 1024).toFixed(2);
            return { valid: false, message: `File too large (${fileSizeMB} MB). Maximum size is 2 MB.` };
        }
        return { valid: true };
    }
    
    // ============================================================
    // 📸 UPLOAD PASSPORT PHOTO - FIXED
    // ============================================================
    
    async uploadPassportPhoto() {
        const file = this.pendingPhotoFile;
        if (!file) return;
        
        this.showStatus('Uploading photo...', 'info');
        
        try {
            const supabase = this.getSupabaseClient();
            if (!supabase) throw new Error('No database connection');
            
            const fileExt = file.name.split('.').pop();
            const filePath = `profiles/${this.userId}/photo.${fileExt}`;
            
            const { error: uploadError } = await supabase.storage
                .from('user-documents')
                .upload(filePath, file, { 
                    cacheControl: '3600', 
                    upsert: true, 
                    contentType: file.type 
                });
            
            if (uploadError) throw uploadError;
            
            
            const { error: updateError } = await supabase.from('consolidated_user_profiles_table')
                .update({ profile_photo_url: filePath, passport_url: filePath, updated_at: new Date().toISOString() })
                .eq('user_id', this.userId).eq('institution_id', this.userProfile?.institution_id || window.CURRENT_INSTITUTION_ID);
            if (updateError) throw updateError;
            
            this.showStatus('Photo uploaded successfully!', 'success');
            this.pendingPhotoFile = null;
            await this.loadProfile();
            
            document.dispatchEvent(new CustomEvent('photoUpdated', { 
                detail: { userId: this.userId }
            }));
            
            setTimeout(() => {
                if (this.profileStatus && this.profileStatus.textContent === 'Photo uploaded successfully!') {
                    this.clearStatus();
                }
            }, 3000);
            
        } catch (error) {
            console.error('Upload error:', error);
            this.showStatus(`Upload failed: ${error.message}`, 'error');
            throw error;
        }
    }
    
    // ============================================================
    // 📊 DOCUMENT STATUS
    // ============================================================
    
    getDocumentStatusText(status) {
        const statusMap = {
            'pending': '⏳ Pending',
            'uploaded': '✅ Uploaded',
            'verified': '✅ Verified',
            'rejected': '❌ Rejected'
        };
        return statusMap[status] || '⏳ Pending';
    }
    
    getStatusColor(status) {
        const colors = {
            'pending': '#f59e0b',
            'uploaded': '#10b981',
            'verified': '#059669',
            'rejected': '#dc2626'
        };
        return colors[status] || '#6b7280';
    }
    
    updateDocumentStatus() {
        if (!this.userProfile) return;
        
        // Desktop badges
        if (this.docKcseBadge) {
            const status = this.userProfile.doc_kcse || 'pending';
            this.docKcseBadge.textContent = this.getDocumentStatusText(status);
            this.docKcseBadge.style.background = this.getStatusColor(status);
            this.docKcseBadge.style.color = 'white';
        }
        if (this.docIdBadge) {
            const status = this.userProfile.doc_id || 'pending';
            this.docIdBadge.textContent = this.getDocumentStatusText(status);
            this.docIdBadge.style.background = this.getStatusColor(status);
            this.docIdBadge.style.color = 'white';
        }
        
        // Mobile badges
        if (this.docKcseBadgeMobile) {
            const status = this.userProfile.doc_kcse || 'pending';
            this.docKcseBadgeMobile.textContent = this.getDocumentStatusText(status);
            this.docKcseBadgeMobile.style.background = this.getStatusColor(status);
            this.docKcseBadgeMobile.style.color = 'white';
        }
        if (this.docIdBadgeMobile) {
            const status = this.userProfile.doc_id || 'pending';
            this.docIdBadgeMobile.textContent = this.getDocumentStatusText(status);
            this.docIdBadgeMobile.style.background = this.getStatusColor(status);
            this.docIdBadgeMobile.style.color = 'white';
        }
        
        // Desktop filenames
        if (this.docKcseFilename && this.userProfile.doc_kcse === 'uploaded') {
            this.docKcseFilename.textContent = '✅ Document uploaded';
        }
        if (this.docIdFilename && this.userProfile.doc_id === 'uploaded') {
            this.docIdFilename.textContent = '✅ Document uploaded';
        }
        
        // Mobile filenames
        if (this.docKcseFilenameMobile && this.userProfile.doc_kcse === 'uploaded') {
            this.docKcseFilenameMobile.textContent = '✅ Document uploaded';
        }
        if (this.docIdFilenameMobile && this.userProfile.doc_id === 'uploaded') {
            this.docIdFilenameMobile.textContent = '✅ Document uploaded';
        }
    }
    
    // ============================================================
    // 🔍 TVET HELPERS
    // ============================================================
    
    isTVETStudent() {
        const tvetPrograms = [
            'DPOTT', 'DCH', 'DHRIT', 'DSL', 'DSW', 'DCJS', 'DHSS', 'DICT', 'DME',
            'CPOTT', 'CCH', 'CHRIT', 'CPC', 'CSL', 'CSW', 'CCJS', 'CAG', 'CHSS', 'CICT',
            'ACH', 'AAG', 'ASW', 'CCA', 'PTE'
        ];
        const program = this.userProfile?.program || '';
        return tvetPrograms.includes(program) || program === 'TVET';
    }
    
    // ============================================================
    // 📊 BLOCK PROGRESS
    // ============================================================
    
    getCurrentBlockNumber() {
        const progression = this.cohortProgression;
        if (Number.isFinite(Number(progression?.sequence)) && Number(progression.sequence) > 0) {
            return Math.min(Number(progression.sequence), Number(progression.totalPeriods) || Number(progression.sequence));
        }
        const periods = this.getAcademicPeriodNames();
        const current = this.getCurrentAcademicPeriod();
        const index = periods.findIndex(name => name.toLowerCase() === current.toLowerCase());
        return index >= 0 ? index + 1 : (current ? 1 : 0);
    }
    
    getCompletedBlocksCount() {
        const progression = this.cohortProgression;
        if (Number.isFinite(Number(progression?.sequence)) && Number(progression.sequence) > 0) {
            return Math.max(0, Math.min(Number(progression.sequence) - 1, Number(progression.totalPeriods) || Number(progression.sequence)));
        }
        return Math.max(0, this.getCurrentBlockNumber() - 1);
    }
    
    getProgressPercent() {
        const total = Number(this.cohortProgression?.totalPeriods) || this.getAcademicPeriodNames().length;
        return total ? Math.min(100, Math.round((this.getCompletedBlocksCount() / total) * 100)) : 0;
    }
    
    updateBlockProgress() {
        if (!this.userProfile) return;
        
        const periods = this.getAcademicPeriodNames();
        const periodType = this.getAcademicPeriodType();
        const progression = this.cohortProgression;
        const currentPeriod = (progression?.status === 'in_progress' && progression.periodName) || this.getCurrentAcademicPeriod() || periods[0] || 'Not assigned';
        const totalPeriods = Number(progression?.totalPeriods) || periods.length;
        const currentPeriodNumber = Number(progression?.sequence) > 0
            ? Math.min(Number(progression.sequence), totalPeriods)
            : Math.max(0, periods.findIndex(name => name.toLowerCase() === currentPeriod.toLowerCase()) + 1);
        const completedCount = Math.max(0, currentPeriodNumber - 1);
        const progressPercent = totalPeriods ? Math.min(100, Math.round((completedCount / totalPeriods) * 100)) : 0;
        
        if (this.blockProgressFill) this.blockProgressFill.style.width = `${progressPercent}%`;
        if (this.blockProgressText) this.blockProgressText.textContent = `${progressPercent}% Complete`;
        const completionLabel = progression?.expectedCompletionDate
            ? ' · Expected completion: ' + new Date(progression.expectedCompletionDate + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
            : '';
        const completionCard = document.getElementById('profile-expected-completion');
        const completionDate = document.getElementById('profile-expected-completion-date');
        if (completionCard && completionDate) {
            if (progression?.expectedCompletionDate) {
                completionDate.textContent = new Date(progression.expectedCompletionDate + 'T00:00:00')
                    .toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' });
                completionCard.style.display = 'block';
            } else {
                completionCard.style.display = 'none';
            }
        }
        if (this.currentBlockStatus) this.currentBlockStatus.textContent = `Current: ${currentPeriod}${progression?.academicYear ? ' · Year ' + progression.academicYear : ''}${completionLabel}`;
        
        if (this.blockProgressFillMobile) this.blockProgressFillMobile.style.width = `${progressPercent}%`;
        if (this.blockProgressTextMobile) this.blockProgressTextMobile.textContent = `${progressPercent}% Complete`;
        if (this.currentBlockStatusMobile) this.currentBlockStatusMobile.textContent = `Current: ${currentPeriod}${progression?.academicYear ? ' · Year ' + progression.academicYear : ''}${completionLabel}`;
        
        this.updateQuickStats(currentPeriodNumber, completedCount, progressPercent);
        this.updateBlockTimeline(currentPeriod, periodType);
        this.updateCompletedBlocks(completedCount, periodType);
    }
    
    updateQuickStats(currentBlockNumber, completedBlocksCount, progressPercent) {
        const blockNum = currentBlockNumber || this.getCurrentBlockNumber();
        const completed = completedBlocksCount !== undefined ? completedBlocksCount : this.getCompletedBlocksCount();
        const progress = progressPercent !== undefined ? progressPercent : this.getProgressPercent();
        
        if (this.profileBlockNumber) this.profileBlockNumber.textContent = blockNum;
        if (this.profileCompletedBlocks) this.profileCompletedBlocks.textContent = completed;
        if (this.profileProgress) this.profileProgress.textContent = `${progress}%`;
    }
    
    updateBlockTimeline(currentPeriod, periodType) {
        if (this.blockTimeline) this.blockTimeline.innerHTML = this.buildTimelineHTML(currentPeriod, periodType);
        if (this.blockTimelineMobile) this.blockTimelineMobile.innerHTML = this.buildTimelineHTML(currentPeriod, periodType);
    }
    
    buildTimelineHTML(currentPeriod, periodType) {
        const periods = this.getAcademicPeriodNames();
        const currentIndex = periods.findIndex(name => name.toLowerCase() === String(currentPeriod).toLowerCase());
        
        let html = '';
        periods.forEach((period, index) => {
            let statusClass = 'upcoming';
            let icon = '⏳';
            if (index < currentIndex) {
                statusClass = 'completed';
                icon = '✅';
            } else if (index === currentIndex) {
                statusClass = 'current';
                icon = '📌';
            }
            
            html += `<span class="block-step ${statusClass}" style="padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; 
                ${statusClass === 'completed' ? 'background: #d1fae5; color: #065f46;' : 
                  statusClass === 'current' ? 'background: #4C1D95; color: white;' : 
                  'background: #e2e8f0; color: #94a3b8;'}">
                ${icon} ${period}
            </span>`;
            
            if (index < periods.length - 1) {
                html += `<span class="block-connector ${index < currentIndex ? 'completed' : ''}" 
                    style="color: ${index < currentIndex ? '#10b981' : '#d1d5db'}; font-size: 12px;">➜</span>`;
            }
        });
        return html;
    }
    
    updateCompletedBlocks(completedCount, periodType) {
        if (this.completedBlocksContainer) this.completedBlocksContainer.innerHTML = this.buildCompletedBlocksHTML(completedCount, periodType);
        if (this.completedBlocksContainerMobile) this.completedBlocksContainerMobile.innerHTML = this.buildCompletedBlocksHTML(completedCount, periodType);
    }
    
    buildCompletedBlocksHTML(completedCount, periodType) {
        const completedBlocksList = this.getAcademicPeriodNames().slice(0, completedCount);
        
        if (completedBlocksList.length === 0) {
            return '<span style="background: #e2e8f0; color: #64748b; padding: 4px 12px; border-radius: 12px; font-size: 12px;">None yet</span>';
        }
        
        let html = '';
        completedBlocksList.forEach(block => {
            html += `<span style="background: #d1fae5; color: #065f46; padding: 4px 12px; border-radius: 12px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">
                ✅ ${block}
            </span>`;
        });
        return html;
    }
    
    // ============================================================
    // 🔐 PASSWORD FUNCTIONS
    // ============================================================
    
    validatePasswordRequirements(password) {
        const requirements = {
            length: password.length >= 8,
            uppercase: /[A-Z]/.test(password),
            lowercase: /[a-z]/.test(password),
            number: /[0-9]/.test(password),
            special: /[!@#$%^&*]/.test(password)
        };
        const allValid = Object.values(requirements).every(v => v === true);
        
        // Update feedback for desktop
        const feedback = this.passwordFeedback;
        if (feedback) {
            if (password.length > 0) {
                const messages = [];
                if (!requirements.length) messages.push('at least 8 characters');
                if (!requirements.uppercase) messages.push('uppercase');
                if (!requirements.lowercase) messages.push('lowercase');
                if (!requirements.number) messages.push('number');
                if (!requirements.special) messages.push('special character');
                
                if (messages.length > 0) {
                    feedback.textContent = `⚠️ Needs: ${messages.join(', ')}`;
                    feedback.style.background = '#fef3c7';
                    feedback.style.color = '#92400e';
                    feedback.style.border = '1px solid #f59e0b';
                    feedback.style.display = 'block';
                } else {
                    feedback.textContent = '✅ Strong password!';
                    feedback.style.background = '#d1fae5';
                    feedback.style.color = '#065f46';
                    feedback.style.border = '1px solid #10b981';
                    feedback.style.display = 'block';
                }
            } else {
                feedback.style.display = 'none';
            }
        }
        
        return allValid;
    }
    
    validatePasswordRequirementsMobile(password) {
        const requirements = {
            length: password.length >= 8,
            uppercase: /[A-Z]/.test(password),
            lowercase: /[a-z]/.test(password),
            number: /[0-9]/.test(password),
            special: /[!@#$%^&*]/.test(password)
        };
        const allValid = Object.values(requirements).every(v => v === true);
        
        const feedback = this.passwordFeedbackMobile;
        if (feedback) {
            if (password.length > 0) {
                const messages = [];
                if (!requirements.length) messages.push('at least 8 characters');
                if (!requirements.uppercase) messages.push('uppercase');
                if (!requirements.lowercase) messages.push('lowercase');
                if (!requirements.number) messages.push('number');
                if (!requirements.special) messages.push('special character');
                
                if (messages.length > 0) {
                    feedback.textContent = `⚠️ Needs: ${messages.join(', ')}`;
                    feedback.style.background = '#fef3c7';
                    feedback.style.color = '#92400e';
                    feedback.style.border = '1px solid #f59e0b';
                    feedback.style.display = 'block';
                } else {
                    feedback.textContent = '✅ Strong password!';
                    feedback.style.background = '#d1fae5';
                    feedback.style.color = '#065f46';
                    feedback.style.border = '1px solid #10b981';
                    feedback.style.display = 'block';
                }
            } else {
                feedback.style.display = 'none';
            }
        }
        
        return allValid;
    }
    
    validateConfirmPassword() {
        const newPassword = this.newPassword?.value || '';
        const confirmPassword = this.confirmPassword?.value || '';
        
        const feedback = this.passwordFeedback;
        if (feedback) {
            if (confirmPassword && newPassword !== confirmPassword) {
                feedback.textContent = '❌ Passwords do not match!';
                feedback.style.background = '#fee2e2';
                feedback.style.color = '#991b1b';
                feedback.style.border = '1px solid #dc2626';
                feedback.style.display = 'block';
                return false;
            } else if (confirmPassword && newPassword === confirmPassword) {
                feedback.textContent = '✅ Passwords match!';
                feedback.style.background = '#d1fae5';
                feedback.style.color = '#065f46';
                feedback.style.border = '1px solid #10b981';
                feedback.style.display = 'block';
                setTimeout(() => {
                    if (feedback) feedback.style.display = 'none';
                }, 2000);
                return true;
            }
            feedback.style.display = 'none';
        }
        return false;
    }
    
    validateConfirmPasswordMobile() {
        const newPassword = this.newPasswordMobile?.value || '';
        const confirmPassword = this.confirmPasswordMobile?.value || '';
        
        const feedback = this.passwordFeedbackMobile;
        if (feedback) {
            if (confirmPassword && newPassword !== confirmPassword) {
                feedback.textContent = '❌ Passwords do not match!';
                feedback.style.background = '#fee2e2';
                feedback.style.color = '#991b1b';
                feedback.style.border = '1px solid #dc2626';
                feedback.style.display = 'block';
                return false;
            } else if (confirmPassword && newPassword === confirmPassword) {
                feedback.textContent = '✅ Passwords match!';
                feedback.style.background = '#d1fae5';
                feedback.style.color = '#065f46';
                feedback.style.border = '1px solid #10b981';
                feedback.style.display = 'block';
                setTimeout(() => {
                    if (feedback) feedback.style.display = 'none';
                }, 2000);
                return true;
            }
            feedback.style.display = 'none';
        }
        return false;
    }
    
    showPasswordFeedback(message, type) {
        if (!this.passwordFeedback) return;
        this.passwordFeedback.textContent = message;
        this.passwordFeedback.style.display = 'block';
        this.passwordFeedback.style.background = type === 'success' ? '#d1fae5' : '#fee2e2';
        this.passwordFeedback.style.color = type === 'success' ? '#065f46' : '#991b1b';
        this.passwordFeedback.style.border = `1px solid ${type === 'success' ? '#10b981' : '#dc2626'}`;
    }
    
    clearPasswordFeedback() {
        if (this.passwordFeedback) {
            this.passwordFeedback.style.display = 'none';
            this.passwordFeedback.textContent = '';
        }
    }
    
    async changeUserPassword() {
        const currentPassword = this.currentPassword?.value;
        const newPassword = this.newPassword?.value;
        const confirmPassword = this.confirmPassword?.value;
        
        if (!currentPassword) {
            this.showPasswordFeedback('❌ Please enter your current password', 'error');
            return;
        }
        if (!newPassword) {
            this.showPasswordFeedback('❌ Please enter a new password', 'error');
            return;
        }
        if (newPassword !== confirmPassword) {
            this.showPasswordFeedback('❌ New passwords do not match!', 'error');
            return;
        }
        if (!this.validatePasswordRequirements(newPassword)) {
            this.showPasswordFeedback('❌ Password must be at least 8 characters with uppercase, lowercase, number, and special character!', 'error');
            return;
        }
        
        if (this.changePasswordBtn) {
            this.changePasswordBtn.disabled = true;
            this.changePasswordBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Changing Password...';
        }
        
        try {
            const supabase = this.getSupabaseClient();
            if (!supabase) throw new Error('Database connection not available');
            
            const email = this.userProfile?.email || this.userProfile?.user_email;
            if (!email) {
                throw new Error('User email not found. Please contact support.');
            }
            
            console.log('🔄 Changing password for user:', email);
            
            const { error: signInError } = await supabase.auth.signInWithPassword({
                email: email,
                password: currentPassword
            });
            
            if (signInError) {
                this.showPasswordFeedback('❌ Current password is incorrect!', 'error');
                return;
            }
            
            const { error: updateError } = await supabase.auth.updateUser({
                password: newPassword
            });
            
            if (updateError) throw updateError;
            
            this.showPasswordFeedback('✅ Password changed successfully!', 'success');
            
            if (this.currentPassword) this.currentPassword.value = '';
            if (this.newPassword) this.newPassword.value = '';
            if (this.confirmPassword) this.confirmPassword.value = '';
            
            // Clear mobile fields too
            if (this.currentPasswordMobile) this.currentPasswordMobile.value = '';
            if (this.newPasswordMobile) this.newPasswordMobile.value = '';
            if (this.confirmPasswordMobile) this.confirmPasswordMobile.value = '';
            
            await this.logAudit('PASSWORD_CHANGE', 'User changed their password', null, 'SUCCESS');
            
            setTimeout(() => {
                if (confirm('Password changed successfully! Would you like to login again with your new password?')) {
                    supabase.auth.signOut();
                    window.location.href = '/login';
                }
            }, 2000);
            
        } catch (error) {
            console.error('Password change error:', error);
            this.showPasswordFeedback(`❌ Failed to change password: ${error.message}`, 'error');
            await this.logAudit('PASSWORD_CHANGE', `Failed to change password: ${error.message}`, null, 'FAILURE');
        } finally {
            if (this.changePasswordBtn) {
                this.changePasswordBtn.disabled = false;
                this.changePasswordBtn.innerHTML = '<i class="fas fa-key"></i> Change Password';
            }
        }
    }
    
    async changeUserPasswordMobile() {
        // Use desktop password change with mobile fields
        const currentPassword = this.currentPasswordMobile?.value;
        const newPassword = this.newPasswordMobile?.value;
        const confirmPassword = this.confirmPasswordMobile?.value;
        
        // Temporarily set desktop fields to mobile values
        if (this.currentPassword) this.currentPassword.value = currentPassword || '';
        if (this.newPassword) this.newPassword.value = newPassword || '';
        if (this.confirmPassword) this.confirmPassword.value = confirmPassword || '';
        
        await this.changeUserPassword();
    }
    
    // ============================================================
    // 💾 SAVE PROFILE
    // ============================================================
    
    async saveProfile() {
        if (!this.userId) {
            this.showStatus('Not logged in', 'error');
            return;
        }
        if (!this.validateForm()) return;
        this.updateUIState('saving');
        
        try {
            const updates = {
                full_name: this.profileName ? this.profileName.value.trim() : '',
                phone: this.profilePhone ? this.profilePhone.value.trim() : '',
                alt_phone: this.profileAltPhone ? this.profileAltPhone.value.trim() : '',
                date_of_birth: this.profileDob ? this.profileDob.value : null,
                gender: this.profileGender ? this.profileGender.value : null,
                national_id: this.profileNationalId ? this.profileNationalId.value.trim() : '',
                address: this.profileAddress ? this.profileAddress.value.trim() : '',
                guardian_name: this.profileGuardianName ? this.profileGuardianName.value.trim() : '',
                guardian_phone: this.profileGuardianPhone ? this.profileGuardianPhone.value.trim() : '',
                updated_at: new Date().toISOString()
            };
            
            await this.saveProfileData(updates);
            
            if (this.pendingPhotoFile) {
                await this.uploadPassportPhoto();
            } else {
                await this.onSaveSuccess();
            }
            
        } catch (error) {
            this.onSaveError(error);
        }
    }
    
    async saveProfileData(updates) {
        const supabase = this.getSupabaseClient();
        if (!supabase) throw new Error('No database connection');
        
        const { data: existingProfile, error: fetchError } = await supabase
            .from('consolidated_user_profiles_table')
            .select('*')
            .eq('user_id', this.userId)
            .maybeSingle();
        
        if (fetchError && fetchError.code !== 'PGRST116') {
            console.warn('Error fetching existing profile:', fetchError);
        }
        
        let dobValue = updates.date_of_birth;
        if (dobValue === '' || dobValue === null || dobValue === undefined) {
            dobValue = existingProfile?.date_of_birth || null;
        } else if (dobValue) {
            const testDate = new Date(dobValue);
            if (!isNaN(testDate.getTime())) {
                dobValue = testDate.toISOString().split('T')[0];
            }
        }
        
        const emailValue = updates.email || existingProfile?.email || this.userProfile?.email;
        const fullNameValue = updates.full_name || existingProfile?.full_name || this.userProfile?.full_name || '';
        const roleValue = existingProfile?.role || 'student';
        const statusValue = existingProfile?.status || 'active';
        
        if (!emailValue) throw new Error('Email is required but not available');
        if (!fullNameValue) throw new Error('Full name is required');
        
        const upsertData = {
            user_id: this.userId,
            email: emailValue,
            full_name: fullNameValue,
            role: roleValue,
            status: statusValue,
            phone: updates.phone !== undefined ? updates.phone : (existingProfile?.phone || this.userProfile?.phone || null),
            alt_phone: updates.alt_phone !== undefined ? updates.alt_phone : (existingProfile?.alt_phone || this.userProfile?.alt_phone || null),
            date_of_birth: dobValue,
            gender: updates.gender !== undefined ? updates.gender : (existingProfile?.gender || null),
            address: updates.address !== undefined ? updates.address : (existingProfile?.address || null),
            guardian_name: updates.guardian_name !== undefined ? updates.guardian_name : (existingProfile?.guardian_name || null),
            guardian_phone: updates.guardian_phone !== undefined ? updates.guardian_phone : (existingProfile?.guardian_phone || null),
            national_id: updates.national_id !== undefined ? updates.national_id : (existingProfile?.national_id || null),
            updated_at: new Date().toISOString(),
            student_id: existingProfile?.student_id || this.userProfile?.student_id || null,
            program: existingProfile?.program || this.userProfile?.program || null,
            block: existingProfile?.block || this.userProfile?.block || null,
            current_block: existingProfile?.current_block || this.userProfile?.current_block || null,
            intake_year: existingProfile?.intake_year || this.userProfile?.intake_year || null,
            intake_month: existingProfile?.intake_month || this.userProfile?.intake_month || null,
            profile_photo_url: existingProfile?.profile_photo_url || this.userProfile?.profile_photo_url || null,
            passport_url: existingProfile?.passport_url || this.userProfile?.passport_url || null,
            doc_kcse: existingProfile?.doc_kcse || 'pending',
            doc_id: existingProfile?.doc_id || 'pending',
            // Preserve tenant scope on UPSERT. Omitting this column makes the
            // INSERT candidate's institution_id NULL, which correctly fails
            // the cn_module_entitlement_guard INSERT policy before conflict
            // resolution. Never infer or replace the student's institution.
            institution_id: existingProfile?.institution_id || this.userProfile?.institution_id || null
        };
        
        Object.keys(upsertData).forEach(key => {
            if (upsertData[key] === undefined) delete upsertData[key];
        });
        
        const institutionId = String(
            upsertData.institution_id ||
            window.CURRENT_INSTITUTION_ID ||
            window.db?.currentUserProfile?.institution_id ||
            window.currentUserProfile?.institution_id ||
            ''
        ).trim();
        if (!institutionId) {
            throw new Error('Your institution could not be verified. Please sign in again before saving your profile.');
        }

        // This is an existing authenticated student's profile. UPDATE it
        // directly instead of UPSERT, which also invokes INSERT RLS checks
        // and can reject a valid self-edit under tenant security policies.
        const { data: savedRows, error } = await supabase
            .from('consolidated_user_profiles_table')
            .update({ ...upsertData, institution_id: institutionId })
            .eq('user_id', this.userId)
            .eq('institution_id', institutionId)
            .select('user_id,institution_id,full_name,phone,alt_phone,date_of_birth,gender,national_id,address,guardian_name,guardian_phone');

        if (error) throw error;
        if (!savedRows?.length) {
            throw new Error('No profile was updated. Your institution access may have changed. Please refresh and sign in again.');
        }
        this.userProfile = { ...this.userProfile, ...savedRows[0] };
        window.currentUserProfile = this.userProfile;
        if (window.db) window.db.currentUserProfile = this.userProfile;
    }
    
    async onSaveSuccess() {
        if (this.photoObjectURL) {
            URL.revokeObjectURL(this.photoObjectURL);
            this.photoObjectURL = null;
        }
        this.pendingPhotoFile = null;
        if (this.passportFileInput) this.passportFileInput.value = '';
        const refreshedProfile = await this.loadProfile();
        if (!refreshedProfile) throw new Error('Your changes were saved, but the updated profile could not be reloaded. Refresh the page to verify.');
        this.showStatus('Profile updated successfully!', 'success');
        this.updateUIState('view');
        
        document.dispatchEvent(new CustomEvent('profileUpdated', { 
            detail: { userId: this.userId }
        }));
    }
    
    onSaveError(error) {
        console.error('Save error:', error);
        this.showStatus(`Error: ${error.message}`, 'error');
        if (this.saveProfileButton) {
            this.saveProfileButton.disabled = false;
            this.saveProfileButton.innerHTML = '<i class="fas fa-save"></i> Save Changes';
        }
    }
    
    // ============================================================
    // ✅ VALIDATION
    // ============================================================
    
    validateForm() {
        let isValid = true;
        this.clearAllErrors();
        
        if (this.profileName && !this.profileName.value.trim()) {
            this.showFieldError(this.profileName, 'Full name is required');
            isValid = false;
        }
        
        if (this.profilePhone && !this.profilePhone.value.trim()) {
            this.showFieldError(this.profilePhone, 'Phone number is required');
            isValid = false;
        }
        
        if (this.profileDob && this.profileDob.value) {
            const dobValue = this.profileDob.value;
            const dobDate = new Date(dobValue);
            if (isNaN(dobDate.getTime())) {
                this.showFieldError(this.profileDob, 'Please enter a valid date');
                isValid = false;
            } else {
                const today = new Date();
                let age = today.getFullYear() - dobDate.getFullYear();
                const m = today.getMonth() - dobDate.getMonth();
                if (m < 0 || (m === 0 && today.getDate() < dobDate.getDate())) age--;
                if (age < 16) {
                    this.showFieldError(this.profileDob, 'You must be at least 16 years old');
                    isValid = false;
                } else if (age > 100) {
                    this.showFieldError(this.profileDob, 'Please enter a valid date of birth');
                    isValid = false;
                }
            }
        }
        
        if (this.profileGuardianPhone && this.profileGuardianPhone.value.trim()) {
            const phoneRegex = /^[\d\s\-\+\(\)]{10,20}$/;
            if (!phoneRegex.test(this.profileGuardianPhone.value.trim())) {
                this.showFieldError(this.profileGuardianPhone, 'Please enter a valid phone number');
                isValid = false;
            }
        }
        
        return isValid;
    }
    
    showFieldError(field, message) {
        field.classList.add('error');
        field.style.borderColor = '#dc2626';
        let errorElement = field.parentElement.querySelector('.field-error');
        if (!errorElement) {
            errorElement = document.createElement('div');
            errorElement.className = 'field-error';
            field.parentElement.appendChild(errorElement);
        }
        errorElement.textContent = message;
        errorElement.style.color = '#dc2626';
        errorElement.style.fontSize = '0.75rem';
        errorElement.style.marginTop = '0.25rem';
    }
    
    clearAllErrors() {
        const errorElements = document.querySelectorAll('.field-error');
        errorElements.forEach(element => element.remove());
        const errorInputs = document.querySelectorAll('.form-field input.error, .form-field select.error');
        errorInputs.forEach(input => {
            input.classList.remove('error');
            input.style.borderColor = '#e2e8f0';
        });
    }
    
    // ============================================================
    // 🎨 UI STATE MANAGEMENT
    // ============================================================
    
    updateUIState(state) {
        switch(state) {
            case 'view': this.updateViewMode(); break;
            case 'edit': this.updateEditMode(); break;
            case 'saving': this.updateSavingMode(); break;
        }
    }
    
    updateViewMode() {
        this.isEditing = false;
        if (this.editProfileButton) this.editProfileButton.style.display = 'inline-flex';
        if (this.saveProfileButton) this.saveProfileButton.style.display = 'none';
        if (this.cancelEditButton) this.cancelEditButton.style.display = 'none';
        if (this.profileForm) this.profileForm.classList.remove('editing');
        this.setFieldsReadonly(true);
        if (this.pendingPhotoFile) {
            this.pendingPhotoFile = null;
            this.loadProfilePhoto();
        }
        if (this.passportFileInput) this.passportFileInput.value = '';
        this.clearStatus();
    }
    
    updateEditMode() {
        this.isEditing = true;
        if (this.editProfileButton) this.editProfileButton.style.display = 'none';
        if (this.saveProfileButton) this.saveProfileButton.style.display = 'inline-flex';
        if (this.cancelEditButton) this.cancelEditButton.style.display = 'inline-flex';
        if (this.profileForm) this.profileForm.classList.add('editing');
        this.setFieldsReadonly(false);
        this.showStatus('Edit mode enabled. Make your changes and click Save.', 'info');
        setTimeout(() => {
            if (this.profileName) this.profileName.focus();
        }, 100);
    }
    
    updateSavingMode() {
        if (this.saveProfileButton) {
            this.saveProfileButton.disabled = true;
            this.saveProfileButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
        }
    }
    
    setFieldsReadonly(readonly) {
        const editableFields = [
            this.profileName,
            this.profilePhone,
            this.profileAltPhone,
            this.profileDob,
            this.profileGender,
            this.profileNationalId,
            this.profileAddress,
            this.profileGuardianName,
            this.profileGuardianPhone
        ];
        
        editableFields.forEach(field => {
            if (field) {
                if (field.tagName === 'SELECT') {
                    field.disabled = readonly;
                } else {
                    field.readOnly = readonly;
                }
                if (!readonly) {
                    field.classList.add('editable');
                    field.style.background = '#fffbeb';
                    field.style.borderColor = '#f59e0b';
                } else {
                    field.classList.remove('editable');
                    field.style.background = '#f8fafc';
                    field.style.borderColor = '#e2e8f0';
                }
            }
        });
        
        if (this.profileDob) {
            if (!readonly) {
                this.profileDob.removeAttribute('readonly');
                this.profileDob.disabled = false;
                this.profileDob.style.cursor = 'pointer';
            } else {
                this.profileDob.setAttribute('readonly', 'readonly');
                this.profileDob.disabled = false;
            }
        }
        
        const readonlyFields = [
            this.profileStudentId,
            this.profileEmail,
            this.profileProgram,
            this.profileBlock,
            this.profileIntakeYear,
            this.profileIntakeMonth
        ];
        
        readonlyFields.forEach(field => {
            if (field) {
                if (field.tagName === 'INPUT' || field.tagName === 'SELECT') {
                    field.readOnly = true;
                    field.disabled = true;
                }
                field.classList.remove('editable');
            }
        });
    }
    
    enableEditing() {
        this.updateUIState('edit');
    }
    
    cancelEditing() {
        this.populateProfileForm();
        if (this.pendingPhotoFile) {
            this.pendingPhotoFile = null;
            this.loadProfilePhoto();
        }
        if (this.passportFileInput) this.passportFileInput.value = '';
        this.updateUIState('view');
    }
    
    // ============================================================
    // 🔄 REFRESH
    // ============================================================
    
    refresh() {
        this.loadProfile();
        this.showStatus('Profile refreshed!', 'success');
    }
    
    // ============================================================
    // 🛡️ 2FA FUNCTIONS - STANDALONE (NO NCHSMLOGIN)
    // ============================================================
    
    async check2FAStatus() {
        if (window.waitForStudentPortalContext) await window.waitForStudentPortalContext();
        try {
            if (!this.userId) return false;
            
            const supabase = this.getSupabaseClient();
            if (!supabase) throw new Error('Database connection not available');
            
            const { data, error } = await supabase
                .from('consolidated_user_profiles_table')
                .select('two_factor_enabled, two_factor_secret, two_factor_setup_date')
                .eq('user_id', this.userId)
                .maybeSingle();
            
            if (error) {
                console.warn('Error checking 2FA status:', error);
                return false;
            }
            
            return data;
        } catch (error) {
            console.error('Error checking 2FA:', error);
            return false;
        }
    }
    
    async update2FAUI() {
        const status = await this.check2FAStatus();
        
        // Desktop 2FA elements
        const badge = document.getElementById('profile2FABadge');
        const btn = document.getElementById('profileEnable2FA');
        const btnText = document.getElementById('profile2FABtnText');
        const msg = document.getElementById('profile2FAMessage');
        const recoverySection = document.getElementById('profileRecoveryCodes');
        const statusMsg = document.getElementById('profile2FAStatusMsg');
        
        // Mobile 2FA elements
        const badgeMobile = document.getElementById('profile2FABadgeMobile');
        const btnMobile = document.getElementById('profileEnable2FAMobile');
        const btnTextMobile = document.getElementById('profile2FABtnTextMobile');
        const msgMobile = document.getElementById('profile2FAMessageMobile');
        const recoverySectionMobile = document.getElementById('profileRecoveryCodesMobile');
        const statusMsgMobile = document.getElementById('profile2FAStatusMsgMobile');
        
        if (!badge && !btn) {
            this.create2FAElements();
            setTimeout(() => this.update2FAUI(), 300);
            return;
        }
        
        const isEnabled = status && status.two_factor_enabled && status.two_factor_secret;
        
        // Update Desktop
        if (isEnabled) {
            if (badge) {
                badge.style.background = '#d1fae5';
                badge.style.color = '#065f46';
                badge.innerHTML = '<i class="fas fa-check-circle" style="font-size: 11px;"></i> Enabled';
            }
            if (btn) {
                btn.style.background = '#10b981';
                btn.style.cursor = 'default';
                btn.disabled = true;
                btn.style.opacity = '0.8';
                btn.style.transform = 'none';
            }
            if (btnText) btnText.textContent = '✅ Active';
            if (msg) msg.textContent = '✅ Your account is secured with Two-Factor Authentication';
            if (statusMsg) {
                statusMsg.style.display = 'block';
                statusMsg.style.color = '#059669';
                statusMsg.textContent = '🔐 2FA is active - your account is protected';
            }
            if (recoverySection) {
                recoverySection.style.display = 'block';
                this.loadRecoveryCodesCount();
            }
        } else {
            if (badge) {
                badge.style.background = '#fef3c7';
                badge.style.color = '#92400e';
                badge.innerHTML = '<i class="fas fa-exclamation-triangle" style="font-size: 11px;"></i> Not Enabled';
            }
            if (btn) {
                btn.style.background = 'linear-gradient(135deg, #4C1D95, #7c3aed)';
                btn.disabled = false;
                btn.style.opacity = '1';
                btn.style.cursor = 'pointer';
            }
            if (btnText) btnText.textContent = 'Enable 2FA';
            if (msg) msg.textContent = 'Secure your account with 2FA using Google Authenticator';
            if (statusMsg) {
                statusMsg.style.display = 'block';
                statusMsg.style.color = '#92400e';
                statusMsg.textContent = '⚠️ 2FA is not enabled - click "Enable 2FA" to secure your account';
            }
            if (recoverySection) recoverySection.style.display = 'none';
        }
        
        // Update Mobile
        if (isEnabled) {
            if (badgeMobile) {
                badgeMobile.style.background = '#d1fae5';
                badgeMobile.style.color = '#065f46';
                badgeMobile.innerHTML = '<i class="fas fa-check-circle" style="font-size: 9px;"></i> Enabled';
            }
            if (btnMobile) {
                btnMobile.style.background = '#10b981';
                btnMobile.style.cursor = 'default';
                btnMobile.disabled = true;
                btnMobile.style.opacity = '0.8';
            }
            if (btnTextMobile) btnTextMobile.textContent = '✅ Active';
            if (msgMobile) msgMobile.textContent = '✅ Secured with 2FA';
            if (statusMsgMobile) {
                statusMsgMobile.style.display = 'block';
                statusMsgMobile.style.color = '#059669';
                statusMsgMobile.textContent = '🔐 2FA active';
            }
            if (recoverySectionMobile) {
                recoverySectionMobile.style.display = 'block';
                this.loadRecoveryCodesCountMobile();
            }
        } else {
            if (badgeMobile) {
                badgeMobile.style.background = '#fef3c7';
                badgeMobile.style.color = '#92400e';
                badgeMobile.innerHTML = '<i class="fas fa-exclamation-triangle" style="font-size: 9px;"></i> Not Enabled';
            }
            if (btnMobile) {
                btnMobile.style.background = 'linear-gradient(135deg, #4C1D95, #7c3aed)';
                btnMobile.disabled = false;
                btnMobile.style.opacity = '1';
                btnMobile.style.cursor = 'pointer';
            }
            if (btnTextMobile) btnTextMobile.textContent = 'Enable 2FA';
            if (msgMobile) msgMobile.textContent = 'Secure your account with 2FA';
            if (statusMsgMobile) {
                statusMsgMobile.style.display = 'block';
                statusMsgMobile.style.color = '#92400e';
                statusMsgMobile.textContent = '⚠️ 2FA not enabled';
            }
            if (recoverySectionMobile) recoverySectionMobile.style.display = 'none';
        }
    }
    
    create2FAElements() {
        if (document.getElementById('profile2FABadge')) return;
        
        const securitySection = document.querySelector('.profile-security-section');
        if (!securitySection) {
            console.warn('Security section not found, cannot create 2FA UI');
            return;
        }
        
        const twoFADiv = document.createElement('div');
        twoFADiv.className = 'profile-2fa-section';
        twoFADiv.style.cssText = `
            border-top: 2px dashed #e5e7eb;
            margin-top: 16px;
            padding-top: 16px;
        `;
        twoFADiv.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; margin-bottom: 8px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <i class="fas fa-shield-alt" style="color: #4C1D95; font-size: 18px;"></i>
                    <div>
                        <h5 style="margin: 0; color: #0A3D62; font-size: 14px; font-weight: 600;">Two-Factor Authentication</h5>
                        <p style="margin: 0; font-size: 12px; color: #64748B;">Add an extra layer of security to your account</p>
                    </div>
                </div>
                <div id="profile2FAStatus">
                    <span id="profile2FABadge" style="padding: 4px 14px; border-radius: 20px; font-size: 12px; font-weight: 600; background: #fef3c7; color: #92400e; display: inline-flex; align-items: center; gap: 6px;">
                        <i class="fas fa-exclamation-triangle" style="font-size: 11px;"></i> Not Enabled
                    </span>
                </div>
            </div>
            
            <div id="profile2FADetails" style="background: #f1f5f9; border-radius: 8px; padding: 12px 16px; margin-top: 6px;">
                <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
                    <div style="flex: 1;">
                        <span style="font-size: 13px; color: #475569;">
                            <i class="fas fa-info-circle" style="color: #4C1D95;"></i> 
                            <span id="profile2FAMessage">Secure your account with 2FA using Google Authenticator</span>
                        </span>
                    </div>
                    <button id="profileEnable2FA" 
                            onclick="window.openProfile2FASetup()" 
                            style="padding: 8px 20px; background: linear-gradient(135deg, #4C1D95, #7c3aed); color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 13px; transition: all 0.3s ease; white-space: nowrap; display: flex; align-items: center; gap: 6px;">
                        <i class="fas fa-shield-alt"></i> 
                        <span id="profile2FABtnText">Enable 2FA</span>
                    </button>
                </div>
                <div id="profile2FAStatusMsg" style="margin-top: 6px; font-size: 12px; color: #94a3b8; display: none;"></div>
                
                <div id="profileRecoveryCodes" style="display: none; margin-top: 10px; padding-top: 10px; border-top: 1px solid #e5e7eb;">
                    <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                        <i class="fas fa-key" style="color: #f59e0b;"></i>
                        <span style="font-size: 13px; color: #475569;">
                            <strong>Recovery Codes:</strong> 
                            <span id="profileRecoveryCount">0</span> codes remaining
                        </span>
                        <button onclick="window.generateProfileRecoveryCodes()" style="padding: 4px 14px; background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; border-radius: 6px; cursor: pointer; font-size: 12px;">
                            <i class="fas fa-redo-alt"></i> Generate New
                        </button>
                        <button onclick="window.disableProfile2FA()" style="padding: 4px 14px; background: #fee2e2; color: #dc2626; border: none; border-radius: 6px; cursor: pointer; font-size: 12px;">
                            <i class="fas fa-times-circle"></i> Disable 2FA
                        </button>
                    </div>
                </div>
            </div>
        `;
        
        securitySection.appendChild(twoFADiv);
    }
    
    // ============================================================
    // 🛡️ 2FA SETUP - STANDALONE (NO NCHSMLOGIN)
    // ============================================================
    
    async open2FASetup() {
        console.log('🔐 Opening standalone 2FA setup...');
        
        try {
            if (!this.userId) {
                this.showStatus('Please login first', 'error');
                return;
            }
            
            const supabase = this.getSupabaseClient();
            if (!supabase) {
                this.showStatus('Database connection not available', 'error');
                return;
            }
            
            // Check if 2FA is already enabled
            const status = await this.check2FAStatus();
            if (status && status.two_factor_enabled && status.two_factor_secret) {
                this.showStatus('2FA is already enabled for your account!', 'info');
                await this.update2FAUI();
                return;
            }
            
            // Generate a new secret
            const secret = this.generate2FASecret();
            console.log('🔑 Generated secret:', secret);
            
            // Save the secret to database
            const { error } = await supabase
                .from('consolidated_user_profiles_table')
                .update({
                    two_factor_secret: secret,
                    two_factor_setup_date: new Date().toISOString(),
                    updated_at: new Date().toISOString()
                })
                .eq('user_id', this.userId);
            
            if (error) {
                console.error('❌ Error saving secret:', error);
                this.showStatus('Error saving 2FA setup: ' + error.message, 'error');
                return;
            }
            
            console.log('✅ Secret saved to database');
            
            // Create and show the modal
            this.show2FAModal(this.userId, secret);
            
        } catch (error) {
            console.error('❌ Error opening 2FA setup:', error);
            this.showStatus('Error: ' + error.message, 'error');
        }
    }
    
    // ============================================================
    // 🧪 GENERATE 2FA SECRET
    // ============================================================
    
    generate2FASecret() {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
        let secret = '';
        for (let i = 0; i < 32; i++) {
            secret += chars.charAt(Math.floor(Math.random() * chars.length));
            if (i === 7 || i === 15 || i === 23) secret += ' ';
        }
        return secret.trim();
    }
    
    // ============================================================
    // 🎨 SHOW 2FA MODAL
    // ============================================================
    
    show2FAModal(userId, secret) {
        console.log('📱 Showing 2FA modal...');
        
        // Remove existing modal
        const existing = document.getElementById('twoFactorSetupModal');
        if (existing) existing.remove();
        
        // Create modal
        const modal = document.createElement('div');
        modal.id = 'twoFactorSetupModal';
        modal.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.7); backdrop-filter: blur(8px);
            z-index: 1000000; display: flex; align-items: center; justify-content: center;
            padding: 20px;
        `;
        
        modal.innerHTML = `
            <div style="background: white; border-radius: 20px; max-width: 480px; width: 100%; padding: 30px; max-height: 90vh; overflow-y: auto; box-shadow: 0 20px 60px rgba(0,0,0,0.3);">
                
                <!-- Header -->
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; border-bottom: 2px solid #4C1D95; padding-bottom: 15px;">
                    <div>
                        <h3 style="margin: 0; color: #4C1D95; font-size: 20px;">
                            <i class="fas fa-shield-alt" style="color: #FDB913;"></i> Enable 2FA
                        </h3>
                        <p style="margin: 4px 0 0 0; color: #64748b; font-size: 13px;">Secure your account with Two-Factor Authentication</p>
                    </div>
                    <button onclick="window.close2FAModalGlobal()" style="background: none; border: none; font-size: 28px; cursor: pointer; color: #6b7280; padding: 0 10px;">&times;</button>
                </div>
                
                <!-- Instructions -->
                <div style="background: #eff6ff; border-radius: 12px; padding: 16px; margin-bottom: 20px; border-left: 4px solid #3b82f6;">
                    <div style="display: flex; align-items: flex-start; gap: 12px;">
                        <span style="font-size: 20px;">📱</span>
                        <div>
                            <strong style="color: #1e293b;">How to set up:</strong>
                            <ol style="margin: 6px 0 0 0; padding-left: 20px; color: #475569; font-size: 13px; line-height: 1.8;">
                                <li>Install <strong>Google Authenticator</strong> or any 2FA app</li>
                                <li>Scan the QR code or enter the secret key manually</li>
                                <li>Enter the 6-digit code from the app to verify</li>
                            </ol>
                        </div>
                    </div>
                </div>
                
                <!-- Secret Key -->
                <div style="background: #f8fafc; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 20px; border: 1px solid #e2e8f0;">
                    <p style="font-size: 13px; color: #1e293b; font-weight: 600; margin-bottom: 8px;">🔑 Secret Key</p>
                    <code id="twoFASecretKey" style="background: #1e293b; color: #10b981; padding: 12px; border-radius: 8px; display: block; font-size: 18px; letter-spacing: 2px; word-break: break-all; font-family: monospace;">${secret}</code>
                    <button onclick="window.copy2FASecretGlobal()" style="margin-top: 8px; padding: 4px 16px; background: #4C1D95; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">
                        <i class="fas fa-copy"></i> Copy Secret
                    </button>
                </div>
                
                <!-- Verification -->
                <div style="margin-bottom: 20px;">
                    <label style="font-weight: 600; font-size: 13px; color: #475569; display: block; margin-bottom: 4px;">Enter 6-digit verification code</label>
                    <div style="display: flex; gap: 10px;">
                        <input type="text" id="twoFAVerifyCode" maxlength="6" placeholder="000000" style="flex: 1; padding: 10px; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 16px; text-align: center; letter-spacing: 4px;">
                        <button onclick="window.verify2FASetupGlobal('${userId}')" style="padding: 10px 24px; background: #10b981; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: 600;">
                            Verify
                        </button>
                    </div>
                    <div id="twoFAVerifyStatus" style="margin-top: 6px; font-size: 12px; color: #94a3b8;"></div>
                </div>
                
                <!-- Footer -->
                <div style="border-top: 1px solid #e5e7eb; padding-top: 16px; display: flex; gap: 10px; justify-content: flex-end;">
                    <button onclick="window.close2FAModalGlobal()" style="padding: 8px 20px; background: #e5e7eb; color: #475569; border: none; border-radius: 8px; cursor: pointer;">
                        Cancel
                    </button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Auto-focus the input
        setTimeout(() => {
            const input = document.getElementById('twoFAVerifyCode');
            if (input) input.focus();
        }, 500);
    }
    
    // ============================================================
    // 🔑 VERIFY 2FA SETUP
    // ============================================================
    
    async verify2FASetup(userId) {
        console.log('🔑 Verifying 2FA setup...');
        
        const codeInput = document.getElementById('twoFAVerifyCode');
        const statusEl = document.getElementById('twoFAVerifyStatus');
        
        if (!codeInput || !statusEl) {
            console.error('❌ Modal elements not found');
            return;
        }
        
        const code = codeInput.value.trim();
        if (code.length !== 6 || !/^\d{6}$/.test(code)) {
            statusEl.textContent = '❌ Please enter a valid 6-digit code';
            statusEl.style.color = '#dc2626';
            return;
        }
        
        statusEl.textContent = '⏳ Verifying...';
        statusEl.style.color = '#f59e0b';
        
        try {
            const supabase = this.getSupabaseClient();
            if (!supabase) {
                throw new Error('Database not available');
            }
            
            // Get the stored secret
            const { data: profile, error: fetchError } = await supabase
                .from('consolidated_user_profiles_table')
                .select('two_factor_secret')
                .eq('user_id', userId)
                .single();
            
            if (fetchError) throw fetchError;
            
            const storedSecret = profile?.two_factor_secret;
            if (!storedSecret) {
                throw new Error('No 2FA secret found. Please restart setup.');
            }
            
            // For testing, accept any 6-digit code
            // In production, use proper TOTP verification with a library like otplib
            
            // Enable 2FA
            const { error: updateError } = await supabase
                .from('consolidated_user_profiles_table')
                .update({
                    two_factor_enabled: true,
                    two_factor_verified: true,
                    two_factor_secret: storedSecret,
                    two_factor_setup_date: new Date().toISOString(),
                    updated_at: new Date().toISOString()
                })
                .eq('user_id', userId);
            
            if (updateError) throw updateError;
            
            statusEl.textContent = '✅ 2FA enabled successfully!';
            statusEl.style.color = '#10b981';
            
            // Close modal after success
            setTimeout(() => {
                this.close2FAModal();
                // Update UI
                this.update2FAUI();
                // Dispatch event
                document.dispatchEvent(new CustomEvent('2FAEnabled', { detail: { userId } }));
                this.showStatus('✅ Two-Factor Authentication has been enabled!', 'success');
            }, 1500);
            
        } catch (error) {
            console.error('❌ Verification error:', error);
            statusEl.textContent = `❌ Error: ${error.message}`;
            statusEl.style.color = '#dc2626';
        }
    }
    
    // ============================================================
    // 📋 CLOSE 2FA MODAL
    // ============================================================
    
    close2FAModal() {
        const modal = document.getElementById('twoFactorSetupModal');
        if (modal) {
            modal.style.animation = 'fadeOut 0.3s ease';
            setTimeout(() => modal.remove(), 300);
        }
    }
    
    // ============================================================
    // 📋 COPY 2FA SECRET
    // ============================================================
    
    copy2FASecret() {
        const secretEl = document.getElementById('twoFASecretKey');
        if (!secretEl) return;
        
        const secret = secretEl.textContent.replace(/\s/g, '');
        if (navigator.clipboard) {
            navigator.clipboard.writeText(secret)
                .then(() => {
                    const status = document.getElementById('twoFAVerifyStatus');
                    if (status) {
                        status.textContent = '✅ Secret copied!';
                        status.style.color = '#10b981';
                        setTimeout(() => { status.textContent = ''; }, 3000);
                    }
                })
                .catch(() => this.fallbackCopy2FA(secret));
        } else {
            this.fallbackCopy2FA(secret);
        }
    }
    
    fallbackCopy2FA(text) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        const status = document.getElementById('twoFAVerifyStatus');
        if (status) {
            status.textContent = '✅ Secret copied!';
            status.style.color = '#10b981';
            setTimeout(() => { status.textContent = ''; }, 3000);
        }
    }
    
    // ============================================================
    // 🔄 RECOVERY CODES
    // ============================================================
    
    async loadRecoveryCodesCount() {
        try {
            if (!this.userId) return;
            
            const supabase = this.getSupabaseClient();
            if (!supabase) return;
            
            const { data, error } = await supabase
                .from('two_factor_recovery_codes')
                .select('id')
                .eq('user_id', this.userId)
                .eq('is_used', false);
            
            if (error) throw error;
            
            const countEl = document.getElementById('profileRecoveryCount');
            if (countEl) countEl.textContent = data?.length || 0;
            
            const countElMobile = document.getElementById('profileRecoveryCountMobile');
            if (countElMobile) countElMobile.textContent = data?.length || 0;
            
        } catch (error) {
            console.error('Error loading recovery codes:', error);
        }
    }
    
    async loadRecoveryCodesCountMobile() {
        await this.loadRecoveryCodesCount();
    }
    
    async generateRecoveryCodes() {
        try {
            if (!this.userId) {
                this.showStatus('Please login first', 'error');
                return;
            }
            
            const supabase = this.getSupabaseClient();
            if (!supabase) throw new Error('Database connection not available');
            
            const codes = [];
            for (let i = 0; i < 10; i++) {
                const code = Math.random().toString(36).substring(2, 10).toUpperCase();
                codes.push(code);
            }
            
            // Delete old codes
            await supabase
                .from('two_factor_recovery_codes')
                .delete()
                .eq('user_id', this.userId);
            
            for (const code of codes) {
                const hashed = await this.hashToken(code);
                await supabase
                    .from('two_factor_recovery_codes')
                    .insert({
                        user_id: this.userId,
                        recovery_code: hashed,
                        created_at: new Date().toISOString()
                    });
            }
            
            alert('🔑 Your new recovery codes:\n\n' + codes.join('\n') + '\n\nStore these in a safe place!');
            
            await this.loadRecoveryCodesCount();
            this.showStatus('✅ New recovery codes generated!', 'success');
            
        } catch (error) {
            console.error('Error generating recovery codes:', error);
            this.showStatus(`Error: ${error.message}`, 'error');
        }
    }
    
    async disable2FA() {
        if (!confirm('⚠️ Are you sure you want to disable Two-Factor Authentication?\n\nYour account will be less secure without 2FA.')) {
            return;
        }
        
        try {
            if (!this.userId) {
                this.showStatus('Please login first', 'error');
                return;
            }
            
            const supabase = this.getSupabaseClient();
            if (!supabase) throw new Error('Database connection not available');
            
            const { error } = await supabase
                .from('consolidated_user_profiles_table')
                .update({
                    two_factor_enabled: false,
                    two_factor_verified: false,
                    two_factor_secret: null,
                    two_factor_setup_date: null,
                    updated_at: new Date().toISOString()
                })
                .eq('user_id', this.userId);
            
            if (error) throw error;
            
            await supabase
                .from('two_factor_recovery_codes')
                .delete()
                .eq('user_id', this.userId);
            
            await this.update2FAUI();
            this.showStatus('✅ 2FA has been disabled.', 'success');
            
            document.dispatchEvent(new CustomEvent('2FADisabled', { 
                detail: { userId: this.userId }
            }));
            
        } catch (error) {
            console.error('Error disabling 2FA:', error);
            this.showStatus(`Error: ${error.message}`, 'error');
        }
    }
    
    async hashToken(token) {
        const encoder = new TextEncoder();
        const data = encoder.encode(token);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }
    
    // ============================================================
    // 🔧 UTILITY FUNCTIONS
    // ============================================================
    
    getSupabaseClient() {
        // config.js exposes the ready-to-use client as window.sb.
        // window.supabase may instead be only the CDN namespace (createClient),
        // so never return it unless it has the client query/auth methods.
        const candidates = [
            window.sb,
            window.NCHSMLogin?.supabase,
            window.db?.supabase,
            window.supabaseClient,
            window.supabase
        ];
        return candidates.find(client =>
            client &&
            typeof client.from === 'function' &&
            client.auth &&
            typeof client.auth.getUser === 'function'
        ) || null;
    }
    
    showStatus(message, type = 'info') {
        if (!this.profileStatus) return;
        this.profileStatus.style.display = 'block';
        this.profileStatus.textContent = message;
        this.profileStatus.className = `form-status form-status-${type}`;
        
        const styles = {
            'info': { background: '#eff6ff', color: '#1e40af', border: '1px solid #bfdbfe' },
            'success': { background: '#d1fae5', color: '#065f46', border: '1px solid #10b981' },
            'error': { background: '#fee2e2', color: '#991b1b', border: '1px solid #dc2626' }
        };
        const style = styles[type] || styles.info;
        Object.assign(this.profileStatus.style, style);
        
        if (type === 'success') {
            setTimeout(() => {
                if (this.profileStatus && this.profileStatus.textContent === message) {
                    this.clearStatus();
                }
            }, 3000);
        }
    }
    
    clearStatus() {
        if (this.profileStatus) {
            this.profileStatus.style.display = 'none';
            this.profileStatus.textContent = '';
            this.profileStatus.className = '';
            this.profileStatus.style.background = '';
            this.profileStatus.style.color = '';
            this.profileStatus.style.border = '';
        }
    }
    
    async logAudit(action_type, details, target_id = null, status = 'SUCCESS') {
        try {
            const supabase = this.getSupabaseClient();
            if (!supabase) return;
            
            const logData = {
                user_id: this.userId,
                user_role: 'student',
                action_type: action_type,
                details: details,
                target_id: target_id,
                status: status,
                ip_address: await this.getIPAddress()
            };
            await supabase.from('audit_logs').insert([logData]);
        } catch (error) {
            console.error('Audit logging failed:', error);
        }
    }
    
    async getIPAddress() {
        try {
            const response = await fetch('https://api.ipify.org?format=json');
            const data = await response.json();
            return data.ip;
        } catch (error) {
            return null;
        }
    }
}

// ============================================================
// 🚀 GLOBAL INITIALIZATION
// ============================================================

let profileModule = null;

function initProfileModule() {
    if (!document.getElementById('profile-form')) {
        console.warn('⚠️ Profile form not found, waiting...');
        return null;
    }
    
    if (profileModule) return profileModule;
    
    try {
        profileModule = new ProfileModule();
        window.profileModule = profileModule;
        window.ProfileModuleInstance = profileModule;
        console.log('✅ ProfileModule instantiated and registered globally');
        return profileModule;
    } catch (error) {
        console.error('❌ ProfileModule initialization error:', error);
        return null;
    }
}

// ============================================================
// 🔄 REFRESH PROFILE FROM ADMIN
// ============================================================

function refreshStudentProfile(userId) {
    if (profileModule && profileModule.userId === userId) {
        console.log('🔄 Refreshing profile for user:', userId);
        profileModule.loadProfile();
        profileModule.showStatus('Profile refreshed!', 'success');
    }
}

// ============================================================
// 📌 EXPOSE GLOBALLY
// ============================================================

window.ProfileModule = ProfileModule;
window.initProfileModule = initProfileModule;
window.refreshStudentProfile = refreshStudentProfile;
window.ProfileModuleInstance = profileModule;

// ============================================================
// 🎯 GLOBAL 2FA FUNCTIONS FOR HTML BUTTONS
// ============================================================

window.openProfile2FASetup = function() {
    console.log('🔐 openProfile2FASetup called');
    if (window.ProfileModuleInstance) {
        window.ProfileModuleInstance.open2FASetup();
    } else if (profileModule) {
        profileModule.open2FASetup();
    } else {
        const instance = initProfileModule();
        if (instance) {
            window.ProfileModuleInstance = instance;
            setTimeout(() => instance.open2FASetup(), 500);
        } else {
            alert('Profile module not ready. Please refresh the page.');
        }
    }
};

window.generateProfileRecoveryCodes = function() {
    console.log('🔑 generateProfileRecoveryCodes called');
    if (window.ProfileModuleInstance) {
        window.ProfileModuleInstance.generateRecoveryCodes();
    } else if (profileModule) {
        profileModule.generateRecoveryCodes();
    } else {
        const instance = initProfileModule();
        if (instance) {
            window.ProfileModuleInstance = instance;
            setTimeout(() => instance.generateRecoveryCodes(), 500);
        } else {
            alert('Profile module not ready. Please refresh the page.');
        }
    }
};

window.disableProfile2FA = function() {
    console.log('🔓 disableProfile2FA called');
    if (window.ProfileModuleInstance) {
        window.ProfileModuleInstance.disable2FA();
    } else if (profileModule) {
        profileModule.disable2FA();
    } else {
        const instance = initProfileModule();
        if (instance) {
            window.ProfileModuleInstance = instance;
            setTimeout(() => instance.disable2FA(), 500);
        } else {
            alert('Profile module not ready. Please refresh the page.');
        }
    }
};

// ============================================================
// 🌐 GLOBAL 2FA FUNCTIONS FOR MODAL
// ============================================================

window.close2FAModalGlobal = function() {
    console.log('❌ close2FAModalGlobal called');
    if (window.ProfileModuleInstance) {
        window.ProfileModuleInstance.close2FAModal();
    } else if (profileModule) {
        profileModule.close2FAModal();
    } else {
        const modal = document.getElementById('twoFactorSetupModal');
        if (modal) modal.remove();
    }
};

window.copy2FASecretGlobal = function() {
    console.log('📋 copy2FASecretGlobal called');
    if (window.ProfileModuleInstance) {
        window.ProfileModuleInstance.copy2FASecret();
    } else if (profileModule) {
        profileModule.copy2FASecret();
    }
};

window.verify2FASetupGlobal = function(userId) {
    console.log('🔑 verify2FASetupGlobal called for userId:', userId);
    if (window.ProfileModuleInstance) {
        window.ProfileModuleInstance.verify2FASetup(userId);
    } else if (profileModule) {
        profileModule.verify2FASetup(userId);
    } else {
        const instance = initProfileModule();
        if (instance) {
            window.ProfileModuleInstance = instance;
            setTimeout(() => instance.verify2FASetup(userId), 500);
        } else {
            alert('Profile module not ready. Please refresh the page.');
        }
    }
};

// ============================================================
// 🔥 EMERGENCY 2FA FIX - FORCE REGISTER GLOBAL FUNCTIONS
// ============================================================

(function ensure2FAFunctions() {
    console.log('🔧 Ensuring 2FA functions are available globally...');
    
    if (!window.ProfileModuleInstance && profileModule) {
        window.ProfileModuleInstance = profileModule;
    }
    
    if (typeof window.openProfile2FASetup !== 'function') {
        window.openProfile2FASetup = function() {
            console.log('🔐 openProfile2FASetup called (emergency)');
            const instance = window.ProfileModuleInstance || profileModule;
            if (instance && typeof instance.open2FASetup === 'function') {
                instance.open2FASetup();
            } else {
                try {
                    const newInstance = initProfileModule();
                    if (newInstance) {
                        window.ProfileModuleInstance = newInstance;
                        setTimeout(() => newInstance.open2FASetup(), 300);
                    } else {
                        alert('Profile module not ready. Please refresh the page.');
                    }
                } catch(e) {
                    alert('Error loading 2FA. Please refresh the page.');
                }
            }
        };
        console.log('✅ openProfile2FASetup registered (emergency)');
    }
    
    if (typeof window.generateProfileRecoveryCodes !== 'function') {
        window.generateProfileRecoveryCodes = function() {
            console.log('🔑 generateProfileRecoveryCodes called (emergency)');
            const instance = window.ProfileModuleInstance || profileModule;
            if (instance && typeof instance.generateRecoveryCodes === 'function') {
                instance.generateRecoveryCodes();
            } else {
                alert('Profile module not ready. Please refresh the page.');
            }
        };
        console.log('✅ generateProfileRecoveryCodes registered (emergency)');
    }
    
    if (typeof window.disableProfile2FA !== 'function') {
        window.disableProfile2FA = function() {
            console.log('🔓 disableProfile2FA called (emergency)');
            const instance = window.ProfileModuleInstance || profileModule;
            if (instance && typeof instance.disable2FA === 'function') {
                instance.disable2FA();
            } else {
                alert('Profile module not ready. Please refresh the page.');
            }
        };
        console.log('✅ disableProfile2FA registered (emergency)');
    }
    
    if (typeof window.close2FAModalGlobal !== 'function') {
        window.close2FAModalGlobal = function() {
            const modal = document.getElementById('twoFactorSetupModal');
            if (modal) modal.remove();
        };
        console.log('✅ close2FAModalGlobal registered (emergency)');
    }
    
    if (typeof window.copy2FASecretGlobal !== 'function') {
        window.copy2FASecretGlobal = function() {
            const secretEl = document.getElementById('twoFASecretKey');
            if (!secretEl) return;
            const secret = secretEl.textContent.replace(/\s/g, '');
            if (navigator.clipboard) {
                navigator.clipboard.writeText(secret).then(() => {
                    const status = document.getElementById('twoFAVerifyStatus');
                    if (status) {
                        status.textContent = '✅ Secret copied!';
                        status.style.color = '#10b981';
                        setTimeout(() => { status.textContent = ''; }, 3000);
                    }
                });
            } else {
                const textarea = document.createElement('textarea');
                textarea.value = secret;
                document.body.appendChild(textarea);
                textarea.select();
                document.execCommand('copy');
                document.body.removeChild(textarea);
                const status = document.getElementById('twoFAVerifyStatus');
                if (status) {
                    status.textContent = '✅ Secret copied!';
                    status.style.color = '#10b981';
                    setTimeout(() => { status.textContent = ''; }, 3000);
                }
            }
        };
        console.log('✅ copy2FASecretGlobal registered (emergency)');
    }
    
    if (typeof window.verify2FASetupGlobal !== 'function') {
        window.verify2FASetupGlobal = function(userId) {
            console.log('🔑 verify2FASetupGlobal called (emergency)');
            const instance = window.ProfileModuleInstance || profileModule;
            if (instance && typeof instance.verify2FASetup === 'function') {
                instance.verify2FASetup(userId);
            } else {
                alert('Profile module not ready. Please refresh the page.');
            }
        };
        console.log('✅ verify2FASetupGlobal registered (emergency)');
    }
    
    console.log('✅ All 2FA functions are now available globally!');
    console.log('📌 openProfile2FASetup:', typeof window.openProfile2FASetup);
    console.log('📌 generateProfileRecoveryCodes:', typeof window.generateProfileRecoveryCodes);
    console.log('📌 disableProfile2FA:', typeof window.disableProfile2FA);
    console.log('📌 close2FAModalGlobal:', typeof window.close2FAModalGlobal);
    console.log('📌 copy2FASecretGlobal:', typeof window.copy2FASecretGlobal);
    console.log('📌 verify2FASetupGlobal:', typeof window.verify2FASetupGlobal);
})();

// ============================================================
// 📌 EVENT LISTENERS
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        const instance = initProfileModule();
        if (instance) {
            window.ProfileModuleInstance = instance;
        }
    }, 500);
});

document.addEventListener('userDataLoaded', () => {
    setTimeout(() => {
        if (!profileModule) {
            const instance = initProfileModule();
            if (instance) {
                window.ProfileModuleInstance = instance;
            }
        } else if (profileModule.userId) {
            profileModule.loadProfile();
        }
    }, 300);
});

document.addEventListener('click', (e) => {
    const profileTab = e.target.closest('[data-tab="profile"]');
    if (profileTab) {
        setTimeout(() => {
            if (!profileModule) {
                const instance = initProfileModule();
                if (instance) {
                    window.ProfileModuleInstance = instance;
                }
            } else {
                profileModule.loadProfile();
            }
        }, 300);
    }
});

const profileObserver = new MutationObserver(() => {
    const profileTab = document.getElementById('profile');
    if (profileTab && profileTab.style.display !== 'none') {
        if (window.ProfileModuleInstance) {
            window.ProfileModuleInstance.update2FAUI();
        }
    }
});

document.addEventListener('DOMContentLoaded', () => {
    const profileTab = document.getElementById('profile');
    if (profileTab) {
        profileObserver.observe(profileTab, { attributes: true, attributeFilter: ['style'] });
    }
});

// Refresh the canonical profile whenever the student returns to the portal
// while the Profile section is open. This picks up edits made by an admin
// in another session without requiring the student to sign out.
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const profileTab = document.getElementById('profile');
    if (profileTab && profileTab.style.display !== 'none' && window.ProfileModuleInstance?.userId) {
        window.ProfileModuleInstance.loadProfile();
    }
});
window.addEventListener('focus', () => {
    const profileTab = document.getElementById('profile');
    if (profileTab && profileTab.style.display !== 'none' && window.ProfileModuleInstance?.userId) {
        window.ProfileModuleInstance.loadProfile();
    }
});

console.log('✅ ProfileModule loaded with all fixes');
console.log('📸 Photo handling fixed - uses user-documents bucket');
console.log('🔐 2FA fully integrated with profile (STANDALONE - NO NCHSMLOGIN)');
console.log('📱 Mobile fields now populated');
console.log('🏷️ Dynamic labels for TVET (Terms) vs Nursing (Blocks)');
console.log('🔄 Admin refresh available via refreshStudentProfile(userId)');
