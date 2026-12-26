// js/lecturer-main.js
/**
 * NCHSM Lecturer Main Entry Point
 * Uses dedicated lecturer database
 * Handles both UUID and text ID formats
 * Supports both Nursing (KRCHN) and TVET programs
 *
 * ✅ FIX: Propagates resolved lecturer UUID to every module that needs it
 *    (previously only lecturerAssignmentId was set, which broke
 *     LecturerAttendance and other UUID-dependent modules)
 * ✅ FIX: Emits a global readiness signal after all modules have been
 *    wired up so the HTML orchestrator can initialize safely.
 */

console.log('🚀 Lecturer Main loading...');
// Bound critical startup operations so a stalled auth/database request cannot
// leave the lecturer portal waiting forever.
function lecturerStartupTimeout(promise, timeoutMs, label) {
    let timer;
    return Promise.race([
        Promise.resolve().then(() => promise),
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(label + ' timed out after ' + timeoutMs + 'ms')), timeoutMs);
        })
    ]).finally(() => clearTimeout(timer));
}


// ============================================================
// PROGRAM TYPE DETECTION & HELPERS
// ============================================================

function getProgramType(programCode) {
    if (!programCode) return 'KRCHN';
    const upper = programCode.toUpperCase();

    if (upper === 'KRCHN') return 'KRCHN';

    const tvetPrograms = [
        'DPOTT', 'DCH', 'DHRIT', 'DSL', 'DSW', 'DCJS', 'DHSS', 'DICT', 'DME',
        'CPOTT', 'CCH', 'CHRIT', 'CPC', 'CSL', 'CSW', 'CCJS', 'CAG', 'CHSS', 'CICT',
        'ACH', 'AAG', 'ASW',
        'CCA', 'PTE'
    ];

    if (tvetPrograms.includes(upper)) return 'TVET';
    return 'KRCHN';
}

function getProgramLevel(programCode) {
    if (!programCode) return 'DIPLOMA';
    const upper = programCode.toUpperCase();

    if (upper.startsWith('D')) return 'DIPLOMA';
    if (upper.startsWith('C')) return 'CERTIFICATE';
    if (upper.startsWith('A')) return 'ARTISAN';

    return 'DIPLOMA';
}

function isTVETProgram(programCode) {
    return getProgramType(programCode) === 'TVET';
}

function isNursingProgram(programCode) {
    return getProgramType(programCode) === 'KRCHN';
}

function getAcademicBlocks(programCode) {
    const programType = getProgramType(programCode);
    const programLevel = getProgramLevel(programCode);

    let options = [];

    if (programType === 'KRCHN') {
        options = [
            { value: 'Introductory', text: '🌟 Introductory Block' },
            { value: 'Block 1', text: '📘 Block 1' },
            { value: 'Block 2', text: '📗 Block 2' },
            { value: 'Block 3', text: '📒 Block 3' },
            { value: 'Block 4', text: '📙 Block 4' },
            { value: 'Block 5', text: '📕 Block 5' },
            { value: 'Block 6', text: '📚 Block 6' },
            { value: 'Final', text: '🏆 Final Block' }
        ];
    } else if (programType === 'TVET') {
        if (programLevel === 'DIPLOMA') {
            options = [
                { value: 'Y1T1', text: '📘 Year 1 Term 1' },
                { value: 'Y1T2', text: '📗 Year 1 Term 2' },
                { value: 'Y1T3', text: '📒 Year 1 Term 3' },
                { value: 'Y2T1', text: '📙 Year 2 Term 1' },
                { value: 'Y2T2', text: '📕 Year 2 Term 2' },
                { value: 'Y2T3', text: '📚 Year 2 Term 3' }
            ];
        } else if (programLevel === 'CERTIFICATE') {
            options = [
                { value: 'Y1T1', text: '📘 Year 1 Term 1' },
                { value: 'Y1T2', text: '📗 Year 1 Term 2' },
                { value: 'Y1T3', text: '📒 Year 1 Term 3' }
            ];
        } else if (programLevel === 'ARTISAN') {
            options = [
                { value: 'Y1T1', text: '📘 Year 1 Term 1' },
                { value: 'Y1T2', text: '📗 Year 1 Term 2' }
            ];
        } else {
            options = [
                { value: 'Introductory', text: '🌟 Introductory Term' },
                { value: 'Term1', text: '📘 Term 1' },
                { value: 'Term2', text: '📗 Term 2' },
                { value: 'Term3', text: '📒 Term 3' },
                { value: 'Term4', text: '📙 Term 4' },
                { value: 'Term5', text: '📕 Term 5' },
                { value: 'Term6', text: '📚 Term 6' },
                { value: 'Final', text: '🏆 Final Term' }
            ];
        }
    }

    return options;
}

function calculateGrade(score, programType = 'KRCHN') {
    if (score === null || score === undefined || isNaN(score)) {
        return { grade: '-', gradePoint: 0, status: 'N/A' };
    }

    const numScore = parseFloat(score);

    if (programType === 'TVET') {
        if (numScore >= 80) return { grade: 'A', gradePoint: 4.0, status: 'PASS' };
        if (numScore >= 65) return { grade: 'B', gradePoint: 3.0, status: 'PASS' };
        if (numScore >= 50) return { grade: 'C', gradePoint: 2.0, status: 'PASS' };
        return { grade: 'E', gradePoint: 0.0, status: 'FAIL' };
    } else {
        if (numScore >= 75) return { grade: 'A', gradePoint: 4.0, status: 'PASS' };
        if (numScore >= 65) return { grade: 'B', gradePoint: 3.0, status: 'PASS' };
        if (numScore >= 60) return { grade: 'C', gradePoint: 2.0, status: 'PASS' };
        return { grade: 'D', gradePoint: 0.0, status: 'FAIL' };
    }
}

function getProgramDisplayName(programCode) {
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
        'PTE': 'TVET/CDACC'
    };
    return names[programCode] || programCode;
}

function getProgramTypeLabel(programCode) {
    const type = getProgramType(programCode);
    if (type === 'KRCHN') return '🎓 Nursing';
    if (type === 'TVET') {
        const level = getProgramLevel(programCode);
        if (level === 'DIPLOMA') return '🔧 TVET Diploma';
        if (level === 'CERTIFICATE') return '🔧 TVET Certificate';
        if (level === 'ARTISAN') return '🔧 TVET Artisan';
        return '🔧 TVET';
    }
    return '📚 Unknown';
}

// ============================================================
// MAKE FUNCTIONS GLOBALLY AVAILABLE
// ============================================================

window.getProgramType = getProgramType;
window.getProgramLevel = getProgramLevel;
window.isTVETProgram = isTVETProgram;
window.isNursingProgram = isNursingProgram;
window.getAcademicBlocks = getAcademicBlocks;
window.calculateGrade = calculateGrade;
window.getProgramDisplayName = getProgramDisplayName;
window.getProgramTypeLabel = getProgramTypeLabel;

// ============================================================
// MAIN APPLICATION
// ============================================================

document.addEventListener('DOMContentLoaded', async function() {
    console.log('🚀 Starting Lecturer Portal...');

    // Fallback Utils if missing
    if (typeof window.Utils === 'undefined') {
        console.warn('⚠️ Utils not found, creating fallback...');
        window.Utils = {
            formatDate: function(date) {
                if (!date) return 'N/A';
                return new Date(date).toLocaleDateString('en-GB', {
                    day: 'numeric', month: 'short', year: 'numeric'
                });
            },
            formatDateTime: function(date) {
                if (!date) return 'N/A';
                return new Date(date).toLocaleString('en-GB', {
                    day: 'numeric', month: 'short', year: 'numeric',
                    hour: '2-digit', minute: '2-digit'
                });
            },
            getAcademicBlocks: getAcademicBlocks,
            calculateGrade: calculateGrade,
            escapeHtml: function(str) {
                if (!str) return '';
                return String(str)
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;')
                    .replace(/'/g, '&#39;');
            },
            getProgramDisplayName: getProgramDisplayName,
            getProgramType: getProgramType,
            isTVETProgram: isTVETProgram,
            getPortfolioCompletionStatus: function(stats) {
                const totalItems = (stats.totalCourses || 0) + (stats.schemesCompleted || 0) + (stats.lessonPlans || 0);
                const completedItems = stats.approved || 0;
                if (totalItems === 0) return 0;
                return Math.round((completedItems / totalItems) * 100);
            },
            getPortfolioStatusColor: function(percentage) {
                if (percentage >= 80) return '#10b981';
                if (percentage >= 50) return '#f59e0b';
                return '#ef4444';
            },
            getPortfolioStatusLabel: function(percentage) {
                if (percentage >= 80) return 'Excellent';
                if (percentage >= 60) return 'Good';
                if (percentage >= 40) return 'In Progress';
                if (percentage >= 20) return 'Needs Attention';
                return 'Not Started';
            }
        };
        console.log('✅ Utils fallback created in main');
    }

    // Config sanity check
    if (typeof window.APP_CONFIG === 'undefined' || !window.APP_CONFIG.SUPABASE_URL) {
        console.error('❌ Configuration not loaded properly');
        const errorDiv = document.createElement('div');
        errorDiv.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: #ef4444; color: white;
            display: flex; align-items: center; justify-content: center;
            font-family: 'Inter', sans-serif; padding: 20px; z-index: 9999;
            text-align: center; flex-direction: column;
        `;
        errorDiv.innerHTML = `
            <h1>⚠️ Configuration Error</h1>
            <p>config.js not loaded correctly. Please check the console.</p>
            <button onclick="window.location.reload()" style="
                margin-top: 20px; padding: 10px 30px;
                background: white; color: #ef4444; border: none;
                border-radius: 8px; font-size: 16px; cursor: pointer;
            ">Reload Page</button>
        `;
        document.body.prepend(errorDiv);
        return;
    }

    try {
        // ==========================================
        // 1. Wait for lecturerDB
        // ==========================================
        let retries = 0;
        const maxRetries = 60;

        console.log('⏳ Waiting for lecturerDB...');
        while (typeof window.lecturerDB === 'undefined' && retries < maxRetries) {
            await new Promise(resolve => setTimeout(resolve, 200));
            retries++;
        }

        // Recovery for a transient/missing lecturer-database.js request.
        // Do not create a second instance if the regular script finishes late.
        if (typeof window.lecturerDB === 'undefined') {
            console.warn('⚠️ lecturerDB was not exposed by the initial script load; retrying the module once.');
            await new Promise((resolve, reject) => {
                const existing = document.querySelector('script[data-lecturer-db-recovery="true"]');
                if (existing) {
                    existing.addEventListener('load', resolve, { once: true });
                    existing.addEventListener('error', () => reject(new Error('Could not reload js/lecturer-database.js')), { once: true });
                    return;
                }
                const script = document.createElement('script');
                script.src = 'js/lecturer-database.js?v=db-recovery-20261025';
                script.dataset.lecturerDbRecovery = 'true';
                script.onload = resolve;
                script.onerror = () => reject(new Error('Could not load js/lecturer-database.js. Check deployment path and network.'));
                document.head.appendChild(script);
            }).catch(error => {
                console.error('❌ Lecturer database module recovery failed:', error);
            });
        }

        if (typeof window.lecturerDB === 'undefined') {
            throw new Error('Lecturer database module failed to load. Check js/lecturer-database.js in the deployed site and browser Network/Console errors.');
        }
        console.log('✅ lecturerDB found');

        // ==========================================
        // 2. Initialize lecturer database
        // ==========================================
        if (!window.lecturerDB.isInitialized) {
            console.log('📦 Initializing lecturer database...');
            await lecturerStartupTimeout(window.lecturerDB.initialize(), 12000, 'Lecturer database initialization');
        }
        console.log('✅ lecturerDB initialized:', window.lecturerDB.isInitialized);

        // ==========================================
        // 3. Check authentication
        // ==========================================
        console.log('🔐 Checking authentication...');
        const isAuthenticated = await lecturerStartupTimeout(window.lecturerDB.checkAuth(), 10000, 'Lecturer authentication check');

        if (!isAuthenticated) {
            console.warn('⚠️ Not authenticated, redirecting to login...');
            window.location.href = 'login.html';
            return;
        }
        console.log('✅ Authenticated');

        // ==========================================
        // 4. Get profile
        // ==========================================
        const profile = window.lecturerDB.getCurrentUserProfile();
        console.log('👤 Profile:', profile?.full_name || 'No profile');

        if (!profile) {
            console.warn('⚠️ No lecturer profile found');
            window.location.href = 'login.html';
            return;
        }

        // ==========================================
        // 5. Verify lecturer role
        // ==========================================
        const primaryRole = String(profile.role || '').trim().toLowerCase();
        const additionalRoles = Array.isArray(profile.additional_roles) ? profile.additional_roles.map(role => String(role || '').trim().toLowerCase()) : [];
        const effectiveRoles = [...new Set([primaryRole, ...additionalRoles].filter(Boolean))];
        const hasLecturerRole = effectiveRoles.some(role => ['lecturer', 'hod', 'nursing_hod', 'tvet_hod', 'admin', 'superadmin'].includes(role));
        const hasHodRole = effectiveRoles.some(role => ['hod', 'nursing_hod', 'tvet_hod'].includes(role));
        if (!hasLecturerRole) {
            console.warn('❌ User is not a lecturer. Role:', profile.role);
            if (profile.role === 'student') {
                window.location.href = 'student.html';
            } else {
                window.location.href = 'login.html';
            }
            return;
        }

        console.log('✅ Lecturer authenticated:', profile.full_name);

        // HODs who also hold lecturer access can switch workspaces without signing out.
        if (hasHodRole) {
            const footer = document.querySelector('#sidebar .side-footer');
            if (footer && !document.getElementById('lecturerHodPortalLink')) {
                const switchLink = document.createElement('a');
                switchLink.id = 'lecturerHodPortalLink';
                switchLink.href = '/platform/hod';
                switchLink.innerHTML = '<i class="fas fa-user-tie" aria-hidden="true"></i><span>Switch to HOD Workspace</span>';
                switchLink.style.cssText = 'display:flex;align-items:center;gap:10px;margin:0 0 12px;padding:10px 12px;border-radius:10px;background:rgba(49,91,220,.12);color:inherit;text-decoration:none;font-weight:700;';
                footer.prepend(switchLink);
            }
        }

        // LMS login is independently controlled from examination access.
        // Re-check the tenant entitlement on every portal boot, including restored sessions.
        if (effectiveRoles.includes('lecturer')) {
            const lecturerSupabase = window.lecturerDB?.supabase;
            try {
                if (!lecturerSupabase?.rpc) throw new Error('Secure LMS access verification is unavailable.');
                let institutionId = String(profile.institution_id || '').trim();
                const selectedSchoolCode = String(
                    new URLSearchParams(window.location.search).get('school_code') ||
                    sessionStorage.getItem('campus_nexus_school_code') || ''
                ).trim();
                if (!institutionId && selectedSchoolCode) {
                    const { data: context, error } = await lecturerSupabase.rpc(
                        'resolve_institution_registration_context',
                        { p_code: selectedSchoolCode, p_host: null }
                    );
                    if (error || !context?.institution_id) throw new Error('Your institution could not be verified.');
                    institutionId = String(context.institution_id);
                }
                if (!institutionId) throw new Error('Your lecturer account is not linked to an institution.');
                const { data: institution, error: institutionError } = await lecturerSupabase
                    .from('institutions')
                    .select('id,school_code,status')
                    .eq('id', institutionId)
                    .maybeSingle();
                if (institutionError || !institution?.school_code) throw new Error('Your institution could not be verified.');
                if (selectedSchoolCode && selectedSchoolCode.toLowerCase() !== String(institution.school_code).toLowerCase()) {
                    throw new Error('This lecturer account does not belong to the selected institution.');
                }

                // Publish the verified tenant context before any dashboard module
                // starts querying. Institution code (e.g. 102) is not the UUID.
                profile.institution_id = institutionId;
                profile.institution_code = String(institution.school_code).trim();
                profile.school_code = String(institution.school_code).trim();
                window.CURRENT_INSTITUTION_ID = institutionId;
                window.currentInstitutionId = institutionId;
                window.CURRENT_INSTITUTION_CODE = String(institution.school_code).trim();
                if (window.lecturerDB) {
                    window.lecturerDB.currentUserProfile = {
                        ...(window.lecturerDB.currentUserProfile || {}),
                        ...profile,
                        institution_id: institutionId,
                        institution_code: String(institution.school_code).trim(),
                        school_code: String(institution.school_code).trim()
                    };
                }
                const { data: lmsAccess, error: lmsAccessError } = await lecturerSupabase.rpc(
                    'check_institution_portal_login',
                    { p_school_code: institution.school_code, p_product: 'lms' }
                );
                if (lmsAccessError || !lmsAccess?.enabled) {
                    throw new Error(lmsAccess?.message || 'Your institution has disabled LMS login.');
                }
            } catch (lmsError) {
                console.error('[Lecturer Portal] LMS login entitlement denied:', lmsError);
                try { await lecturerSupabase?.auth?.signOut({ scope: 'local' }); } catch (_) {}
                window.location.replace('/platform/login.html?reason=lms-disabled');
                return;
            }
        }

        // The authenticated lecturer workspace is allowed to render independently
        // of teaching-unit allocation and optional module initialization.
        document.documentElement.setAttribute('data-cn-lecturer-ready', 'true');

        // ==========================================
        // 6. Detect program type
        // ==========================================
        const rawProgram = profile.program || profile.department || 'KRCHN';
        // Nursing is the department label; KRCHN is the canonical programme code used by data tables.
        const program = String(rawProgram).trim().toLowerCase() === 'nursing' ? 'KRCHN' : String(rawProgram).trim();
        const programType = getProgramType(program);
        const programLevel = getProgramLevel(program);
        const isTVET = programType === 'TVET';
        const programDisplay = getProgramDisplayName(program);
        const typeLabel = getProgramTypeLabel(program);

        console.log('📚 Program:', program);
        console.log('📚 Program Type:', programType);
        console.log('📚 Program Level:', programLevel);
        console.log('📚 Is TVET:', isTVET);

        // ==========================================
        // 7. Update UI with program info
        // ==========================================
        const welcomeHeader = document.getElementById('welcomeHeader');
        if (welcomeHeader) welcomeHeader.textContent = profile.full_name || 'Lecturer';

        const programSubtitle = document.getElementById('programSubtitle');
        if (programSubtitle) {
            const typeEmoji = isTVET ? '🔧' : '🎓';
            programSubtitle.textContent = `${typeEmoji} Dashboard filtered for ${programDisplay} (${typeLabel})`;
        }

        const programBadge = document.getElementById('userProgramBadge');
        if (programBadge) {
            const shortName = isTVET ? program : 'KRCHN';
            const badgeText = isTVET ? `${shortName} (TVET)` : `${shortName} Nursing`;
            programBadge.textContent = badgeText;
            if (isTVET) {
                programBadge.style.background = 'rgba(139,92,246,0.3)';
                programBadge.style.border = '1px solid #8b5cf6';
            }
        }

        const welcomeBanner = document.getElementById('welcomeBannerText');
        if (welcomeBanner) {
            const typeEmoji = isTVET ? '🔧' : '🎓';
            welcomeBanner.textContent = `${typeEmoji} Welcome to your Lecturer Dashboard for ${programDisplay} (${typeLabel})`;
        }

        const gradingInfo = document.getElementById('gradingSystemInfo');
        if (gradingInfo) {
            if (isTVET) {
                gradingInfo.innerHTML = `
                    <span style="background: #8b5cf6; color: white; padding: 4px 14px; border-radius: 20px; font-size: 13.5px; font-weight: 600;">
                        🔧 TVET Grading: A(80%) B(65%) C(50%) E(0%)
                    </span>
                `;
            } else {
                gradingInfo.innerHTML = `
                    <span style="background: #4C1D95; color: white; padding: 4px 14px; border-radius: 20px; font-size: 13.5px; font-weight: 600;">
                        🎓 Nursing Grading: A(75%) B(65%) C(60%) D(0%)
                    </span>
                `;
            }
        }

        // ==========================================
        // 8. Store program type globally
        // ==========================================
        window.CURRENT_PROGRAM = program;
        window.CURRENT_PROGRAM_TYPE = programType;
        window.CURRENT_PROGRAM_LEVEL = programLevel;
        window.IS_TVET = isTVET;

        localStorage.setItem('currentProgram', program);
        localStorage.setItem('currentProgramType', programType);
        localStorage.setItem('isTVET', JSON.stringify(isTVET));

        // ==========================================
        // 9. Dispatch appReady event
        // ==========================================
        document.dispatchEvent(new CustomEvent('appReady'));

        // ==========================================
        // 10. Resolve lecturer ID for all modules
        // ==========================================
        const userId = profile.user_id;
        window.CORRECT_LECTURER_ID = null;
        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) throw new Error('Supabase client is unavailable.');
            const { data: authData, error: authError } = await supabase.auth.getUser();
            if (authError) throw authError;
            const authId = authData?.user?.id || null;
            console.info('[Lecturer Identity Diagnostic] Session/profile check', {
                authenticatedUserId: authId,
                profileUserId: userId || null,
                idsMatch: Boolean(authId && userId && String(authId) === String(userId)),
                institutionId: profile.institution_id || profile.institutionId || null,
                profileEmail: profile.email || null
            });
            if (!authId || String(authId) !== String(userId)) throw new Error('Lecturer profile does not match the authenticated session.');
            // The auth session and tenant LMS entitlement have already been verified.
            // Do not make another network round-trip for optional teaching allocations.
            const cachedAssignmentId = window.lecturerDB?.currentLecturerAssignmentId || null;
            window.CORRECT_LECTURER_ID = cachedAssignmentId ? String(cachedAssignmentId) : null;
            console.log('[Lecturer Main] Authenticated lecturer; teaching assignment:', window.CORRECT_LECTURER_ID || 'not yet allocated');
        } catch (identityError) {
            console.error('[Lecturer Main] Lecturer assignment identity could not be verified:', identityError);
            window.CORRECT_LECTURER_ID = null;
        }
        console.log('🔑 Lecturer ID for modules:', window.CORRECT_LECTURER_ID);

        // ==========================================
        // 11. Initialize modules with correct ID
        //     ✅ FIX: also set lecturerUuid where supported
        // ==========================================
        const modules = [
            'LecturerCourses',
            'LecturerMarks',
            'LecturerExams',
            'LecturerSessions',
            'LecturerAttendance',
            'LecturerResources',
            'LecturerMessages',
            'LecturerReports'
        ];

        modules.forEach(moduleName => {
            const mod = window[moduleName];
            if (!mod) return;

            // Module expects a text ID / assignment ID
            if ('lecturerAssignmentId' in mod) {
                mod.lecturerAssignmentId = window.CORRECT_LECTURER_ID;
                console.log(`✅ Set ${moduleName}.lecturerAssignmentId to:`, window.CORRECT_LECTURER_ID);
            }

            // Module expects the actual auth UUID (Attendance, Sessions, etc.)
            if ('lecturerUuid' in mod) {
                mod.lecturerUuid = userId;
                console.log(`✅ Set ${moduleName}.lecturerUuid to:`, userId);
            }
        });

        // ==========================================
        // 12. Initialize Academic Portfolio
        // ==========================================
        console.log('📁 Initializing Academic Portfolio...');
        if (window.AcademicPortfolio && typeof window.AcademicPortfolio.init === 'function') {
            if (window.AcademicPortfolio.lecturerId !== undefined) {
                window.AcademicPortfolio.lecturerId = window.CORRECT_LECTURER_ID;
            }
            if ('lecturerUuid' in window.AcademicPortfolio) {
                window.AcademicPortfolio.lecturerUuid = userId;
            }
            const portfolioReady = await lecturerStartupTimeout(
                window.AcademicPortfolio.init(), 20000, 'Academic Portfolio initialization'
            );
            if (portfolioReady) {
                console.log('✅ Academic Portfolio initialized and ready');
            } else {
                console.warn('⚠️ Academic Portfolio initialization did not complete; it will retry automatically when opened.');
            }
        } else {
            console.warn('⚠️ AcademicPortfolio not found - module may not be loaded');
            if (typeof window.AcademicPortfolio === 'undefined') {
                window.AcademicPortfolio = {
                    init: function() {
                        console.log('⚠️ AcademicPortfolio fallback init called');
                    },
                    loadDashboard: function() {
                        console.log('⚠️ AcademicPortfolio fallback loadDashboard called');
                        const container = document.getElementById('ap-content');
                        if (container) {
                            container.innerHTML = `
                                <div style="text-align: center; padding: 60px 20px; color: #94a3b8;">
                                    <i class="fas fa-folder-open" style="font-size: 40px; color: #10b981;"></i>
                                    <h3 style="color: #1e293b; margin-top: 15px;">Academic Portfolio</h3>
                                    <p style="color: #94a3b8;">Loading portfolio module... Please refresh if this persists.</p>
                                    <button onclick="window.location.reload()" style="margin-top: 20px; background: #10b981; color: white; border: none; padding: 10px 24px; border-radius: 8px; cursor: pointer;">
                                        <i class="fas fa-sync-alt"></i> Refresh Page
                                    </button>
                                </div>
                            `;
                        }
                    },
                    refresh: function() {
                        this.loadDashboard();
                    },
                    switchTab: function(tab) {
                        this.loadDashboard();
                    }
                };
                console.log('✅ AcademicPortfolio fallback created');
            }
        }

        // ==========================================
        // 13. Load initial tab
        // ==========================================
        // ============================================================
        // REFRESH BEHAVIOUR: ALWAYS RETURN TO DASHBOARD
        // Do not restore the last module (e.g. Research Papers).
        // Clear legacy tab persistence keys so older HTML/orchestrators
        // cannot reopen a previously selected module after refresh.
        // ============================================================
        try {
            localStorage.removeItem('lecturerActiveTab');
            localStorage.setItem('nchsm_current_tab', 'dashboard');
        } catch (e) {
            console.warn('Could not reset saved lecturer tab:', e);
        }

        const savedTab = 'dashboard';
        if (window.LecturerUI) {
            console.log('📂 Loading default tab after refresh:', savedTab);
            window.LecturerUI.showTab(savedTab);
        }

        // ==========================================
        // 14. ✅ SIGNAL READINESS to the HTML orchestrator
        //     This must fire AFTER every module has been wired up
        //     with the resolved lecturer ID.
        // ==========================================
        window.__LECTURER_MAIN_READY = true;

        try {
            document.dispatchEvent(new CustomEvent('lecturerMainReady', {
                detail: {
                    userId: userId,
                    lecturerAssignmentId: window.CORRECT_LECTURER_ID,
                    program: program,
                    programType: programType,
                    isTVET: isTVET
                }
            }));
        } catch (e) {
            console.warn('Could not dispatch lecturerMainReady:', e);
        }

        console.log('✅ lecturer-main.js signaled readiness (lecturerMainReady)');
        console.log('   → userId:', userId);
        console.log('   → lecturerAssignmentId:', window.CORRECT_LECTURER_ID);

        // ==========================================
        // 15. Welcome notification
        // ==========================================
        setTimeout(function() {
            let name = 'Lecturer';
            try {
                const profileData = localStorage.getItem('userProfile');
                if (profileData) {
                    const data = JSON.parse(profileData);
                    name = data.full_name || data.name || 'Lecturer';
                } else if (profile) {
                    name = profile.full_name || profile.name || 'Lecturer';
                }
            } catch (e) {
                name = 'Lecturer';
            }

            const typeEmoji = isTVET ? '🔧' : '🎓';
            const programName = isTVET ? `${program} (TVET)` : `${program} Nursing`;

            const message = `👋 Welcome back, ${name}! ${typeEmoji} ${programName} Dashboard loaded ✅`;

            if (window.LecturerUI && typeof window.LecturerUI.showNotification === 'function') {
                window.LecturerUI.showNotification(message, 'success');
            } else if (typeof window.showNotification === 'function') {
                window.showNotification(message, 'success');
            } else {
                console.log(`✅ Dashboard loaded for ${name} (${programName})`);

                try {
                    document.querySelectorAll('.dashboard-success-toast').forEach(el => el.remove());

                    const toast = document.createElement('div');
                    toast.className = 'dashboard-success-toast';
                    toast.style.cssText = `
                        position: fixed;
                        top: 20px;
                        right: 20px;
                        background: ${isTVET ? '#8b5cf6' : '#10b981'};
                        color: white;
                        padding: 16px 24px;
                        border-radius: 12px;
                        font-weight: 500;
                        z-index: 999999;
                        box-shadow: 0 10px 40px rgba(0,0,0,0.2);
                        font-size: 16px;
                        animation: slideIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
                        border-left: 4px solid rgba(255,255,255,0.3);
                        max-width: 450px;
                        display: flex;
                        align-items: center;
                        gap: 12px;
                        font-family: 'Inter', system-ui, sans-serif;
                    `;
                    toast.innerHTML = `
                        <span style="font-size: 20px;">${isTVET ? '🔧' : '👋'}</span>
                        <span>Welcome back, <strong>${name}</strong>! <br><span style="font-size: 14.5px; opacity: 0.9;">${programName} Dashboard loaded ✅</span></span>
                        <button onclick="this.parentElement.remove()" style="
                            background: none;
                            border: none;
                            color: rgba(255,255,255,0.7);
                            cursor: pointer;
                            font-size: 16px;
                            padding: 0 4px;
                            margin-left: 4px;
                            transition: color 0.2s;
                        " onmouseover="this.style.color='white'" onmouseout="this.style.color='rgba(255,255,255,0.7)'">
                            ✕
                        </button>
                    `;
                    document.body.appendChild(toast);

                    setTimeout(() => {
                        if (toast.parentNode) {
                            toast.style.animation = 'slideOut 0.3s ease forwards';
                            setTimeout(() => toast.remove(), 300);
                        }
                    }, 5000);

                    if (!document.getElementById('toastAnimations')) {
                        const style = document.createElement('style');
                        style.id = 'toastAnimations';
                        style.textContent = `
                            @keyframes slideIn {
                                from { opacity: 0; transform: translateX(40px) scale(0.95); }
                                to { opacity: 1; transform: translateX(0) scale(1); }
                            }
                            @keyframes slideOut {
                                from { opacity: 1; transform: translateX(0) scale(1); }
                                to { opacity: 0; transform: translateX(40px) scale(0.95); }
                            }
                        `;
                        document.head.appendChild(style);
                    }
                } catch (e) {
                    console.log('Could not create toast notification:', e);
                }
            }
        }, 1500);

        console.log('✅ Lecturer Portal started successfully!');
        console.log(`📚 Program: ${program} (${programType})`);
        console.log(`📚 Level: ${programLevel}`);

    } catch (error) {
        console.error('❌ Failed to start Lecturer Portal:', error);

        // Even on failure, unblock the orchestrator so it can still try to init
        window.__LECTURER_MAIN_READY = true;
        try { document.dispatchEvent(new CustomEvent('lecturerMainReady', { detail: { error: error.message } })); } catch (_) {}

        const errorDiv = document.createElement('div');
        errorDiv.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: #ef4444; color: white;
            display: flex; align-items: center; justify-content: center;
            font-family: 'Inter', sans-serif; padding: 20px; z-index: 9999;
            text-align: center; flex-direction: column;
        `;
        errorDiv.innerHTML = `
            <h1>⚠️ Error Starting Lecturer Portal</h1>
            <p style="max-width: 500px;">${error.message}</p>
            <p style="font-size:16px;margin-top:10px;color:#fca5a5;">Check browser console for details</p>
            <button onclick="window.location.reload()" style="
                margin-top: 20px; padding: 10px 30px;
                background: white; color: #ef4444; border: none;
                border-radius: 8px; font-size: 16px; cursor: pointer;
            ">Reload Page</button>
        `;
        document.body.prepend(errorDiv);
    }
});

// ============================================================
// EXPORT ALL MODULES
// ============================================================

window.LecturerModules = {
    UI: window.LecturerUI,
    Profile: window.LecturerProfile,
    Dashboard: window.LecturerDashboard,
    Courses: window.LecturerCourses,
    Students: window.LecturerStudents,
    Sessions: window.LecturerSessions,
    Attendance: window.LecturerAttendance,
    Exams: window.LecturerExams,
    Marks: window.LecturerMarks,
    Resources: window.LecturerResources,
    Messages: window.LecturerMessages,
    Reports: window.LecturerReports,
    Calendar: window.LecturerCalendar,
    AcademicPortfolio: window.AcademicPortfolio,
    getProgramType: getProgramType,
    getProgramLevel: getProgramLevel,
    isTVETProgram: isTVETProgram,
    isNursingProgram: isNursingProgram,
    getAcademicBlocks: getAcademicBlocks,
    calculateGrade: calculateGrade,
    getProgramDisplayName: getProgramDisplayName,
    getProgramTypeLabel: getProgramTypeLabel
};

console.log('✅ Lecturer main entry point loaded');
console.log('✅ TVET/Nursing support enabled');
console.log('✅ FIX: lecturerUuid now propagated to modules');
console.log('✅ FIX: lecturerMainReady event now dispatched');
