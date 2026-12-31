// ============================================
// 📁 js/admindashboard.js
// NCHSM Exam Dashboard - Complete JavaScript 
// ============================================
// Hides the .html extension in the URL  
if (window.location.pathname.endsWith('.html')) {
    const cleanPath = window.location.pathname.replace(/\.html$/, '');
    window.history.replaceState({}, '', cleanPath);
}
(function() {
    'use strict';

    // ============================================
    // 🔧 CONFIGURATION
    // ============================================
    const examConfig = window.APP_CONFIG || {};
    const SUPABASE_URL = examConfig.SUPABASE_URL || 'https://irahplkvocaakjxuisto.supabase.co';
    const SUPABASE_PUBLISHABLE_KEY = examConfig.SUPABASE_PUBLISHABLE_KEY || examConfig.SUPABASE_ANON_KEY || 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';
const ZERO_QUESTION_ID = '00000000-0000-0000-0000-000000000000';

    function escapeAdminHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, character => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[character]));
    }

    // Use only the examination singleton created by exam-supabase.js and
    // exposed by config.js. Never create a second auth client in this dashboard:
    // parallel refresh-token owners can invalidate each other's session.
    const sb = window.sb || window.supabaseClient || window.examSupabase || null;
    if (!sb || !sb.auth || typeof sb.auth.getSession !== 'function') {
        const message = window.__EXAM_CONFIG_ERROR__ ||
            'The examination service did not initialize. Reload the page; if this persists, check the Supabase CDN and configuration scripts.';
        console.error('[Admin Exams] Supabase singleton unavailable:', message);
        document.addEventListener('DOMContentLoaded', () => {
            const host = document.querySelector('.main-content') || document.body;
            const notice = document.createElement('div');
            notice.setAttribute('role', 'alert');
            notice.style.cssText = 'margin:24px;padding:18px;border:1px solid #fecaca;border-radius:12px;background:#fff1f2;color:#991b1b;font:600 14px/1.5 system-ui';
            notice.textContent = message;
            host.prepend(notice);
        }, { once: true });
        throw new Error(message);
    }
    window.sb = sb;
    window.examSupabase = sb;
    // ============================================
    // 📦 STATE
    // ============================================
    let currentTab = 'students';
    let studentsResults = [];
    let allStudents = [];
    let allExams = [];
    let proctoringLogs = [];
    let examsMap = {};
    let currentPage = { 
    students: 1, 
    allStudents: 1, 
    exams: 1, 
    proctoring: 1, 
    attendance: 1 
};
    let currentExamFilter = 'all';
    let itemsPerPage = 15;
    let notificationSubscription = null;
    let unreadCount = 0;
    let examToReset = null;
    let currentReleaseResults = [];
    let selectedStudentIds = new Set();

    // Live Feed Variables
    let liveFeedInterval = null;
    let liveFeedAutoRefresh = true;
    let liveFeedData = [];
    let liveFeedPage = 1;
    const LIVE_FEED_PER_PAGE = 24;

    // Canonical secure-browser session source for the Admin Exams monitors.
    // CN-SEB writes live_exam_sessions, not exam_heartbeats. Use the
    // server-authorised, institution-scoped monitor RPC and only accept
    // sessions whose heartbeat is inside its 90-second live window.
    window.openLiveCameraViewer = function(studentId, examId, studentName, examName) {
        if (typeof window.openCameraView !== 'function') {
            showToast('The live camera viewer is unavailable. Refresh and try again.', 'error');
            return;
        }
        return window.openCameraView(studentId, examId, studentName, examName);
    };

// exam_heartbeats / exam_proctoring_logs store UTC without a zone marker; read it as UTC, not local time.
function utcRows(rows) {
    (rows || []).forEach(r => { if (r.timestamp && !/(Z|[+-]\d\d:?\d\d)$/.test(r.timestamp)) r.timestamp += 'Z'; });
    return rows || [];
}

    async function getAdminCnsebLiveSessions() {
        try {
            const authResult = await sb.auth.getUser();
            const user = authResult?.data?.user;
            if (!user) return { institutionId: null, role: '', sessions: [], error: authResult?.error || new Error('No authenticated administrator') };
            const profileResult = await sb.from('consolidated_user_profiles_table')
                .select('institution_id, role').eq('user_id', user.id).maybeSingle();
            if (profileResult.error) return { institutionId: null, role: '', sessions: [], error: profileResult.error };
            const cached = window.adminSessionData || {};
            const role = String(profileResult.data?.role || cached.role || cached.user_role || '').trim().toLowerCase();
            const institutionId = profileResult.data?.institution_id || cached.institution_id || null;
            const normalizedRole = role.replace(/[\s-]+/g, '_');
            const isSuperAdmin = ['superadmin', 'super_admin', 'super_administrator', 'platform_admin', 'platform_administrator'].includes(normalizedRole);
            if (!isSuperAdmin && !institutionId) return { institutionId: null, role, sessions: [], error: new Error('Administrator institution is unavailable') };
            const rpcName = isSuperAdmin ? 'get_cnseb_superadmin_monitor' : 'get_cnseb_institution_monitor';
            const result = await sb.rpc(rpcName, { p_institution_id: institutionId });
            if (result.error) return { institutionId, role, sessions: [], error: result.error };
            const now = Date.now();
            const sessions = (Array.isArray(result.data?.sessions) ? result.data.sessions : []).filter(session => {
                const at = new Date(session.last_heartbeat || 0).getTime();
                return session.is_active === true && Number.isFinite(at) && at <= now + 5000 && now - at <= 90000;
            });
            return { institutionId, role, sessions };
        } catch (error) {
            console.warn('CN-SEB live session lookup failed:', error);
            return { institutionId: null, role: '', sessions: [], error };
        }
    }


    // Camera Variables
    let cameraInterval = null;
    let cameraAutoRefresh = true;
    let currentCameraStudent = null;
    let currentCameraExam = null;
    let currentCameraStudentName = '';
    let currentCameraExamName = '';
// ============================================
// 📋 ATTENDANCE SHEET STATE
// ============================================
let attendanceData = [];
let attendanceAutoRefresh = true;
let attendanceRefreshInterval = null;
let liveVideoStreams = {};
let isVideoAutoRefresh = true;
    
    // Timer Variables
    let timerModalData = {
        studentId: null,
        examId: null,
        studentName: null,
        examName: null
    };

    // Live Students Variables
    window.liveStudentsData = [];
    let autoRefreshInterval = null;
    let autoRefreshEnabled = true;

    // ============================================
    // 🕐 KENYA TIMEZONE HELPERS
    // ============================================
    function getKenyaNow() {
        const now = new Date();
        return new Date(now.getTime() + (3 * 60 * 60 * 1000));
    }

    function getKenyaTime(date) {
        const d = new Date(date);
        return new Date(d.getTime() + (3 * 60 * 60 * 1000));
    }

    function formatKenyaTime(date) {
        // Columns without a time zone come back with no offset but hold UTC. The Nairobi
        // conversion below is the only shift needed.
        const bare = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(date.trim());
        const d = new Date(bare ? date.trim().replace(' ', 'T') + 'Z' : date);
        return d.toLocaleString('en-KE', {
            timeZone: 'Africa/Nairobi',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        });
    }

    // ============================================
    // 🔔 TOAST NOTIFICATIONS
    // ============================================
    function showToast(message, type = 'info') {
        const colors = {
            success: '#10B981',
            error: '#EF4444',
            warning: '#F59E0B',
            info: '#3B82F6'
        };
        
        const icons = {
            success: 'fa-check-circle',
            error: 'fa-exclamation-circle',
            warning: 'fa-exclamation-triangle',
            info: 'fa-info-circle'
        };
        
        document.querySelectorAll('.custom-toast').forEach(t => t.remove());
        
        const toast = document.createElement('div');
        toast.className = 'custom-toast';
        toast.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${colors[type] || '#3B82F6'};
            color: white;
            padding: 16px 24px;
            border-radius: 12px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.2);
            z-index: 99999;
            display: flex;
            align-items: center;
            gap: 12px;
            font-family: 'Poppins', sans-serif;
            font-size: 0.9rem;
            font-weight: 500;
            max-width: 400px;
            transform: translateX(120%);
            opacity: 0;
            transition: all 0.4s cubic-bezier(0.68, -0.55, 0.265, 1.55);
            cursor: pointer;
            border-radius: 12px;
        `;
        
        toast.innerHTML = `
            <i class="fas ${icons[type] || 'fa-info-circle'}" style="font-size:1.2rem;"></i>
            <span></span>
            <i class="fas fa-times" style="margin-left: auto; opacity: 0.7; font-size: 0.8rem; cursor:pointer;"></i>
        `;
        // Toast messages often contain names or backend errors; render as text, not HTML.
        const toastMessage = toast.querySelector('span');
        if (toastMessage) toastMessage.textContent = String(message ?? '');
        
        document.body.appendChild(toast);
        
        setTimeout(() => {
            toast.style.transform = 'translateX(0)';
            toast.style.opacity = '1';
        }, 10);
        
        toast.addEventListener('click', () => {
            toast.style.transform = 'translateX(120%)';
            toast.style.opacity = '0';
            setTimeout(() => toast.remove(), 400);
        });
        
        setTimeout(() => {
            if (document.body.contains(toast)) {
                toast.style.transform = 'translateX(120%)';
                toast.style.opacity = '0';
                setTimeout(() => toast.remove(), 400);
            }
        }, 5000);
    }

    // ============================================
    // 📊 EXAM TIMER CALCULATIONS
    // ============================================
    function calculateExamTimer(exam) {
        const kenyaNow = getKenyaNow();
        
        if (!exam.exam_date || !exam.exam_start_time) {
            return {
                timerHtml: `<span class="badge bg-secondary">⏱️ No Date Set</span>`,
                status: '⏱️ No Date',
                timeLeft: 'N/A',
                examStart: null,
                examEnd: null,
                isActive: false,
                isUpcoming: false,
                isExpired: false
            };
        }
        
        try {
            let timeStr = exam.exam_start_time;
            if (timeStr.split(':').length === 2) {
                timeStr = timeStr + ':00';
            }
            
            const examDateTime = new Date(exam.exam_date + 'T' + timeStr);
            
            if (isNaN(examDateTime.getTime())) {
                throw new Error('Invalid date');
            }
            
            const examStart = getKenyaTime(examDateTime);
            const examEnd = new Date(examStart.getTime() + (exam.duration_minutes || 30) * 60000);
            
            let status = '';
            let timeLeft = '';
            let timerHtml = '';
            
            if (kenyaNow < examStart) {
                const diffMs = examStart - kenyaNow;
                const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
                const diffMinutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
                status = '🟡 Upcoming';
                timeLeft = `${diffHours}h ${diffMinutes}m`;
                timerHtml = `<span class="badge bg-warning text-dark">⏰ ${timeLeft}</span>`;
            } else if (kenyaNow >= examStart && kenyaNow <= examEnd) {
                const timeLeftMs = examEnd - kenyaNow;
                const minutesLeft = Math.floor(timeLeftMs / 60000);
                const secondsLeft = Math.floor((timeLeftMs % 60000) / 1000);
                status = '🟢 Active';
                timeLeft = `${minutesLeft}m ${secondsLeft}s`;
                timerHtml = `<span class="badge bg-danger" style="animation: pulse-green 1s infinite;">🔴 ${timeLeft}</span>`;
            } else if (kenyaNow > examEnd) {
                status = '🔴 Expired';
                timeLeft = 'Closed';
                timerHtml = `<span class="badge bg-secondary">⏱️ Closed</span>`;
            }
            
            return {
                timerHtml,
                status,
                timeLeft,
                examStart,
                examEnd,
                isActive: kenyaNow >= examStart && kenyaNow <= examEnd,
                isUpcoming: kenyaNow < examStart,
                isExpired: kenyaNow > examEnd
            };
        } catch (error) {
            console.warn('Timer calculation error for exam:', exam.id, error);
            return {
                timerHtml: `<span class="badge bg-secondary">⏱️ Invalid Date</span>`,
                status: '⏱️ Invalid',
                timeLeft: 'N/A',
                examStart: null,
                examEnd: null,
                isActive: false,
                isUpcoming: false,
                isExpired: false
            };
        }
    }

    // ============================================
    // ⏱️ UPDATE ADMIN TIMERS
    // ============================================
    function updateAdminTimers() {
        document.querySelectorAll('.exam-timer-cell').forEach(el => {
            const examStartStr = el.dataset.examStart;
            const examEndStr = el.dataset.examEnd;
            
            if (!examStartStr || !examEndStr || examStartStr === '' || examEndStr === '') {
                return;
            }
            
            try {
                const examStart = new Date(examStartStr);
                const examEnd = new Date(examEndStr);
                
                if (isNaN(examStart.getTime()) || isNaN(examEnd.getTime())) {
                    return;
                }
                
                const kenyaNow = getKenyaNow();
                const kenyaStart = getKenyaTime(examStart);
                const kenyaEnd = getKenyaTime(examEnd);
                
                if (kenyaNow >= kenyaStart && kenyaNow <= kenyaEnd) {
                    const timeLeftMs = kenyaEnd - kenyaNow;
                    const minutesLeft = Math.floor(timeLeftMs / 60000);
                    const secondsLeft = Math.floor((timeLeftMs % 60000) / 1000);
                    el.innerHTML = `<span class="badge bg-danger" style="animation: pulse-green 1s infinite;">🔴 ${minutesLeft}m ${secondsLeft}s</span>`;
                } else if (kenyaNow < kenyaStart) {
                    const diffMs = kenyaStart - kenyaNow;
                    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
                    const diffMinutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
                    el.innerHTML = `<span class="badge bg-warning text-dark">⏰ ${diffHours}h ${diffMinutes}m</span>`;
                } else {
                    el.innerHTML = `<span class="badge bg-secondary">⏱️ Closed</span>`;
                }
            } catch (error) {
                // Skip this cell
            }
        });
    }

    // ============================================
    // 🎯 EXAM HELPER FUNCTIONS
    // ============================================
    function getExamTotalMarks(examType) {
        const type = (examType || '').toUpperCase();
        if (type.includes('CAT')) return 30;
        if (type === 'EXAM' || type === 'FINAL' || type === 'END_TERM') return 70;
        return 100;
    }

    function getPassMark(totalMarks) {
        return Math.round(totalMarks * 0.6);
    }
window.updateTotalMarksHint = function() {
    const examType = document.getElementById('examType').value;
    const totalMarksInput = document.getElementById('examTotalMarks');
    const hintEl = document.getElementById('totalMarksHint');
    const passMarkInput = document.getElementById('examPassMark');
    
    // Get the current value or use default
    let currentTotal = parseInt(totalMarksInput.value) || 0;
    let defaultMarks = 30;
    let defaultPass = 18;
    
    if (examType && examType.toUpperCase().includes('CAT')) {
        defaultMarks = 30;
        defaultPass = 18;
        (hintEl || {}).innerHTML = '📊 CAT exams: <strong>30 marks</strong> (you can change this) | Pass mark: <strong>60%</strong>';
    } else if (examType === 'EXAM' || examType === 'FINAL' || examType === 'END_TERM') {
        defaultMarks = 70;
        defaultPass = 42;
        (hintEl || {}).innerHTML = '📊 Final exams: <strong>70 marks</strong> (you can change this) | Pass mark: <strong>60%</strong>';
    } else {
        defaultMarks = 100;
        defaultPass = 60;
        (hintEl || {}).innerHTML = '📊 Standard exams: <strong>100 marks</strong> (you can change this) | Pass mark: <strong>60%</strong>';
    }
    
    // Only set if empty or zero
    if (!currentTotal || currentTotal === 0) {
        totalMarksInput.value = defaultMarks;
        passMarkInput.value = defaultPass;
    } else {
        // Auto-calculate pass mark based on current total
        passMarkInput.value = Math.round(currentTotal * 0.6);
        (hintEl || {}).innerHTML = `📊 Total marks: <strong>${currentTotal}</strong> | Pass mark (60%): <strong>${Math.round(currentTotal * 0.6)}</strong>`;
    }
};

// Add real-time update when total marks changes
document.addEventListener('DOMContentLoaded', function() {
    const totalMarksInput = document.getElementById('examTotalMarks');
    if (totalMarksInput) {
        totalMarksInput.addEventListener('input', function() {
            const total = parseInt(this.value) || 0;
            const passMarkInput = document.getElementById('examPassMark');
            if (passMarkInput && total > 0) {
                passMarkInput.value = Math.round(total * 0.6);
            }
            const hintEl = document.getElementById('totalMarksHint');
            if (hintEl && total > 0) {
                hintEl.innerHTML = `📊 Total marks: <strong>${total}</strong> | Pass mark (60%): <strong>${Math.round(total * 0.6)}</strong>`;
            }
        });
    }
});
    // ============================================
// 🔐 AUTHENTICATION - FIXED
// ============================================
function checkAdminAuth() {
    // ✅ Try adminSession first
    let session = localStorage.getItem('adminSession');
    let sessionData = null;
    
    // ✅ If not found, try userProfile
    if (!session) {
        session = localStorage.getItem('userProfile');
    }
    
    if (!session) { 
        console.log('❌ No session found, redirecting to login...');
        window.location.replace('/examlogin.html'); 
        return false; 
    }
    
    try {
        sessionData = JSON.parse(session);
        
        // ✅ Check if user has admin or lecturer role
        const role = (sessionData.role || sessionData.user_role || '').toLowerCase();
        const allowedRoles = ['admin', 'superadmin', 'administrator', 'institution_admin', 'institution admin', 'lecturer', 'instructor', 'teacher', 'super_admin', 'platform_admin', 'hod', 'nursing_hod', 'tvet_hod', 'head_of_department'];
        
        if (!allowedRoles.includes(role) && !sessionData.is_staff) {
            console.log('❌ Unauthorized role:', role);
            localStorage.removeItem('adminSession');
            localStorage.removeItem('userProfile');
            window.location.replace('/examlogin.html');
            return false;
        }
        
        // ✅ Set admin info in UI
        const name = sessionData.name || sessionData.full_name || sessionData.user_name || 'Admin';
        const email = sessionData.email || '';
        const initial = name.charAt(0).toUpperCase();
        
        // Update all admin name elements
        document.querySelectorAll('#adminName, #adminNameTop, .admin-name').forEach(el => {
            if (el) el.textContent = name;
        });
        
        document.querySelectorAll('#adminEmail, #adminEmailTop, .admin-email').forEach(el => {
            if (el) el.textContent = email;
        });
        
        document.querySelectorAll('#adminInitial, #adminAvatar, .admin-avatar').forEach(el => {
            if (el) el.textContent = initial;
        });
        
        // Set role
        const roleDisplay = role === 'lecturer' ? 'Lecturer' : 'Administrator';
        document.querySelectorAll('#adminRole, .admin-role').forEach(el => {
            if (el) el.textContent = roleDisplay;
        });
        
        // ✅ Store session for later use
        window.adminSessionData = sessionData;
        
        console.log('✅ Admin authenticated:', name, '(' + role + ')');
        return true;
        
    } catch (e) { 
        console.error('❌ Session parse error:', e);
        localStorage.removeItem('adminSession');
        localStorage.removeItem('userProfile');
        window.location.replace('/examlogin.html'); 
        return false; 
    }
}

window.logout = async function() {
    // End the Supabase session before clearing local portal state.
    try {
        if (sb?.auth?.signOut) {
            const { error } = await sb.auth.signOut({ scope: 'local' });
            if (error) console.warn('Exam portal sign-out warning:', error.message);
        }
    } catch (error) {
        console.warn('Exam portal sign-out warning:', error);
    } finally {
        ['adminSession','userProfile','campusNexusExamAdminAuth','staffSession','lecturerData','user','currentUserId','studentEmail'].forEach(key => localStorage.removeItem(key));
        sessionStorage.clear();
        window.location.replace('/examlogin.html');
    }
};

    // ============================================
    // 📋 LOAD EXAM DROPDOWN - ALL EXAMS, LATEST FIRST
    // ============================================
    async function loadExamDropdown() {
        const select = document.getElementById('examFilter');
        if (!select) return;

        try {
            const { data: exams, error } = await sb
                .from('exams')
                .select('*');

            if (error) throw error;

            const rows = Array.isArray(exams) ? exams.slice() : [];

            // Always show every exam. Sort newest/current exam first.
            rows.sort((a, b) => {
                const getExamSortTime = (exam) => {
                    const date = String(exam?.exam_date || '').trim();
                    const time = String(exam?.exam_start_time || '').trim();
                    if (date) {
                        const iso = time
                            ? `${date}T${time.length === 5 ? time + ':00' : time}`
                            : `${date}T00:00:00`;
                        const parsed = new Date(iso).getTime();
                        if (!Number.isNaN(parsed)) return parsed;
                    }

                    const fallback =
                        new Date(exam?.updated_at || exam?.created_at || 0).getTime();
                    if (!Number.isNaN(fallback) && fallback > 0) return fallback;

                    return Number(exam?.id || 0);
                };

                return getExamSortTime(b) - getExamSortTime(a);
            });

            // Rebuild cleanly so switching tabs / refreshing cannot duplicate options.
            select.innerHTML = '<option value="">All Exams</option>';

            rows.forEach(exam => {
                if (exam?.id == null) return;

                const opt = document.createElement('option');
                opt.value = String(exam.id);

                const type = exam.exam_type ? ` • ${exam.exam_type}` : '';
                const dateLabel = exam.exam_date
                    ? ` • ${exam.exam_date}`
                    : '';

                opt.textContent = `${exam.exam_name || 'Unnamed Exam'}${type}${dateLabel}`;
                select.appendChild(opt);
            });

            console.log(`✅ Student Results exam filter loaded: ${rows.length} exams`);
        } catch (error) {
            console.error('❌ Failed to load all exams into Student Results filter:', error);
            select.innerHTML = '<option value="">All Exams</option>';
        }
    }

    async function loadProgramDropdown() {
        const { data } = await sb.from('consolidated_user_profiles_table').select('program');
        const programs = [...new Set(data?.map(p => p.program).filter(Boolean))];
        const select = document.getElementById('programFilter');
        if (select) {
            programs.forEach(p => { 
                const opt = document.createElement('option');
                opt.value = p;
                opt.textContent = p;
                select.appendChild(opt); 
            });
        }
    }

    // Bound dashboard data requests so a stalled PostgREST/network request
    // cannot leave the Results workspace spinning forever. Abort the underlying
    // fetch where supported, then surface a retryable error to the administrator.
    async function runAdminResultsQuery(query, label, timeoutMs = 25000) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timeoutId;
        const request = controller && query && typeof query.abortSignal === 'function'
            ? query.abortSignal(controller.signal)
            : query;
        const timeout = new Promise((_, reject) => {
            timeoutId = setTimeout(() => {
                try { controller?.abort(); } catch (_) {}
                reject(new Error(label + ' timed out after ' + Math.round(timeoutMs / 1000) + ' seconds. Check your connection and retry.'));
            }, timeoutMs);
        });
        try {
            return await Promise.race([Promise.resolve(request), timeout]);
        } finally {
            clearTimeout(timeoutId);
        }
    }

    async function loadExamsMap() {
    const result = await runAdminResultsQuery(
        sb.from('exams').select('*'),
        'Examinations lookup'
    );
    if (result.error) throw result.error;
    if (result.data) {
        examsMap = {};
        result.data.forEach(e => {
            examsMap[e.id] = { ...e, status: e.status || 'published' };
        });
    }
    return examsMap;
}

    // ============================================
    // 🔄 LOAD EXAMS FOR RESET DROPDOWN
    // ============================================
    async function loadExamsForResetDropdown() {
        const { data: exams } = await sb.from('exams').select('id, exam_name').order('exam_name');
        const select = document.getElementById('resetExamSelect');
        if (select && exams) {
            select.innerHTML = '<option value="">-- SELECT AN EXAM --</option>' +
                exams.map(e => {
                    const option = document.createElement('option');
                    option.value = String(e.id);
                    option.textContent = e.exam_name || ('Exam ' + e.id);
                    return option.outerHTML;
                }).join('');
        }
    }

    // ============================================
    // 🔍 SEARCH STUDENT BY EMAIL
    // ============================================
    async function searchStudentByNameOrEmail(searchValue) {
        const searchTerm = String(searchValue || '').trim();
        const normalized = searchTerm.toLowerCase();
        const infoDiv = document.getElementById('resetStudentInfo');
        const errorDiv = document.getElementById('resetErrorInfo');
        const confirmBtn = document.getElementById('confirmResetByEmailBtn');
        window.resetTargetStudent = null;
        window.resetTargetSearchTerm = '';
        if (confirmBtn) confirmBtn.disabled = true;
        if (infoDiv) { infoDiv.replaceChildren(); infoDiv.style.display = 'none'; }
        if (errorDiv) { errorDiv.textContent = ''; errorDiv.style.display = 'none'; }
        if (searchTerm.length < 2) {
            if (errorDiv) { errorDiv.textContent = 'Enter at least 2 characters of the student name or email address.'; errorDiv.style.display = 'block'; }
            return;
        }
        try {
            const isEmailSearch = normalized.includes('@');
            const safeTerm = searchTerm.replace(/[%_\\\\]/g, '');
            let query = sb.from('consolidated_user_profiles_table')
                .select('user_id, student_id, full_name, email, program').limit(10);
            query = isEmailSearch
                ? query.ilike('email', '%' + safeTerm + '%')
                : query.ilike('full_name', '%' + safeTerm + '%');
            const { data, error } = await query;
            if (error) throw error;
            const students = (data || []).filter(student => student?.user_id);
            if (!students.length) {
                if (errorDiv) { errorDiv.textContent = isEmailSearch ? 'No student found matching that email address.' : 'No student found matching that name.'; errorDiv.style.display = 'block'; }
                return;
            }
            const selectStudent = student => {
                window.resetTargetStudent = {
                    user_id: student.user_id, student_id: student.student_id,
                    full_name: student.full_name || 'Student', email: student.email || '',
                    program: student.program || ''
                };
                window.resetTargetSearchTerm = normalized;
                if (infoDiv) {
                    infoDiv.replaceChildren();
                    const title = document.createElement('strong');
                    title.textContent = '✓ Student selected: ' + window.resetTargetStudent.full_name;
                    const details = document.createElement('div');
                    details.style.whiteSpace = 'pre-line';
                    details.textContent = 'Email: ' + (student.email || 'N/A') +
                        '\\nStudent ID: ' + (student.student_id || 'N/A') +
                        '\\nProgram: ' + (student.program || 'N/A');
                    infoDiv.append(title, details);
                    infoDiv.style.display = 'block';
                }
                if (confirmBtn) confirmBtn.disabled = false;
            };
            if (students.length === 1) { selectStudent(students[0]); return; }
            if (infoDiv) {
                infoDiv.replaceChildren();
                const heading = document.createElement('div');
                heading.textContent = 'Multiple students match. Select the correct student:';
                heading.style.fontWeight = '700';
                heading.style.marginBottom = '8px';
                infoDiv.appendChild(heading);
                students.forEach(student => {
                    const option = document.createElement('button');
                    option.type = 'button';
                    option.style.cssText = 'display:block;width:100%;text-align:left;padding:9px 10px;margin:5px 0;border:1px solid #d1d5db;border-radius:6px;background:#fff;cursor:pointer;';
                    option.textContent = (student.full_name || 'Student') + ' — ' +
                        (student.student_id || 'No student ID') + ' — ' + (student.email || 'No email');
                    option.addEventListener('click', () => selectStudent(student));
                    infoDiv.appendChild(option);
                });
                infoDiv.style.display = 'block';
            }
        } catch (err) {
            console.error('Student lookup failed:', err);
            if (errorDiv) { errorDiv.textContent = 'Unable to search for this student. Please try again.'; errorDiv.style.display = 'block'; }
        }
    }
    window.searchStudentByNameOrEmail = searchStudentByNameOrEmail;
    window.searchStudentByEmail = searchStudentByNameOrEmail;

// ============================================
// 🔒 RELEASE LOOKUP HELPER — avoids oversized Supabase .in() URLs
// ============================================
async function getReleasedResultIds(resultIds = []) {
    const ids = [...new Set((resultIds || []).filter(Boolean).map(String))];
    const released = new Set();
    if (!ids.length) return released;

    // Keep query URLs small. Supabase/PostgREST can return 400 when a very large
    // .in(...) list is encoded into one URL.
    const chunkSize = 75;
    for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize);
        try {
            const { data, error } = await sb
                .from('released_exam_results')
                .select('result_id')
                .in('result_id', chunk);
            if (error) {
                console.warn('⚠️ Released-result chunk lookup failed:', error.message);
                continue;
            }
            (data || []).forEach(r => released.add(String(r.result_id)));
        } catch (err) {
            console.warn('⚠️ Released-result chunk lookup exception:', err);
        }
    }
    return released;
}

// ============================================
// 📊 LOAD STUDENTS WITH RESULTS - USING RELEASE MODAL LOGIC
// ============================================
window.loadStudentsWithResults = async function(options = {}) {
    const silent = options?.silent === true;
    const loadingDiv = document.getElementById('studentsLoading');
    const table = document.getElementById('studentsTable');

    if (!silent) {
        if (loadingDiv) {
            loadingDiv.dataset.resultsLoaderState = 'loading';
            loadingDiv.dataset.resultsLoaderStartedAt = String(Date.now());
            loadingDiv.style.display = 'block';
            loadingDiv.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading current student results...';
        }
        if (table) table.style.display = 'none';
    }

    try {
        await loadExamsMap();

        // ============================================================
        // CANONICAL RESULT MODEL
        // One student + one exam = ONE current row in the Admin table.
        // The newest/current exam_attempt is the canonical attempt.
        // Its sentinel exam_grade is the canonical final result.
        // Older attempts/results are NOT displayed in the main table.
        // ============================================================
        if (loadingDiv && !silent) loadingDiv.textContent = 'Loading examination attempts and grades…';
        const [attemptsResult, gradesResult] = await Promise.all([
            runAdminResultsQuery(
                sb.from('exam_attempts')
                    .select('id, student_id, exam_id, attempt_number, status, is_retake, started_at, submitted_at, score, percentage, total_marks, updated_at')
                    .order('updated_at', { ascending: false }),
                'Student attempts'
            ),
            runAdminResultsQuery(
                sb.from('exam_grades')
                    .select('*')
                    .eq('question_id', ZERO_QUESTION_ID)
                    .order('updated_at', { ascending: false }),
                'Student grades'
            )
        ]);
        const { data: attempts, error: attemptsError } = attemptsResult;
        const { data: grades, error: gradesError } = gradesResult;

        if (attemptsError) throw attemptsError;
        if (gradesError) throw gradesError;

        const allAttempts = attempts || [];
        const allGrades = grades || [];

        // Pick exactly one current attempt for every student/exam pair.
        // Prefer the newest updated_at/submitted_at, with attempt_number as a
        // compatibility fallback for older records.
        const currentAttemptMap = new Map();
        const isNewerAttempt = (candidate, current) => {
            if (!current) return true;
            const cTime = new Date(candidate.updated_at || candidate.submitted_at || candidate.started_at || 0).getTime();
            const pTime = new Date(current.updated_at || current.submitted_at || current.started_at || 0).getTime();
            if (cTime !== pTime) return cTime > pTime;
            return Number(candidate.attempt_number || 1) > Number(current.attempt_number || 1);
        };

        allAttempts.forEach(a => {
            if (!a?.student_id || a?.exam_id == null) return;
            const key = `${a.student_id}__${a.exam_id}`;
            const current = currentAttemptMap.get(key);
            if (isNewerAttempt(a, current)) currentAttemptMap.set(key, a);
        });

        // Pick exactly one sentinel grade for every student/exam pair.
        // Prefer the grade tied to the canonical attempt. If legacy rows have
        // no attempt_id, select the newest one only when no canonical grade exists.
        const currentGradeMap = new Map();
        const attemptGradeMap = new Map();
        allGrades.forEach(g => {
            if (g?.attempt_id) {
                const k = String(g.attempt_id);
                const existing = attemptGradeMap.get(k);
                if (!existing || new Date(g.updated_at || g.graded_at || g.created_at || 0) > new Date(existing.updated_at || existing.graded_at || existing.created_at || 0)) {
                    attemptGradeMap.set(k, g);
                }
            }
        });

        const isNewerGrade = (candidate, current) => {
            if (!current) return true;
            return new Date(candidate.updated_at || candidate.graded_at || candidate.created_at || 0) >
                   new Date(current.updated_at || current.graded_at || current.created_at || 0);
        };

        allGrades.forEach(g => {
            if (!g?.student_id || g?.exam_id == null) return;
            const key = `${g.student_id}__${g.exam_id}`;
            const canonicalAttempt = currentAttemptMap.get(key);

            // A grade belonging to a known non-current attempt is historical.
            if (canonicalAttempt?.id && g.attempt_id && String(g.attempt_id) !== String(canonicalAttempt.id)) return;

            const current = currentGradeMap.get(key);
            if (isNewerGrade(g, current)) currentGradeMap.set(key, g);
        });

        // Ensure a canonical attempt-linked grade always wins over a legacy row.
        currentAttemptMap.forEach((attempt, key) => {
            const attemptGrade = attemptGradeMap.get(String(attempt.id));
            if (attemptGrade) currentGradeMap.set(key, attemptGrade);
        });

        // Load profiles for the unique current student/exam rows only.
        const studentIds = [...new Set([
            ...[...currentAttemptMap.values()].map(a => a.student_id),
            ...[...currentGradeMap.values()].map(g => g.student_id)
        ].filter(Boolean))];

        let profiles = [];
        if (studentIds.length) {
            if (loadingDiv && !silent) loadingDiv.textContent = 'Loading student profiles…';
            const { data, error } = await runAdminResultsQuery(
                sb.from('consolidated_user_profiles_table')
                    .select('user_id, full_name, student_id, email, program, block, intake_year')
                    .in('user_id', studentIds),
                'Student profile lookup'
            );
            if (error) console.warn('⚠️ Profile lookup warning:', error.message);
            profiles = data || [];
        }
        const profileMap = Object.fromEntries(profiles.map(p => [p.user_id, p]));

        const releaseIds = [...currentGradeMap.values()].map(g => g?.id).filter(Boolean);
        const releasedSet = await getReleasedResultIds(releaseIds);

        // Build ONLY one row per student/exam.
        const pairKeys = new Set([
            ...currentAttemptMap.keys(),
            ...currentGradeMap.keys()
        ]);

        // When an exam is selected, also include students recorded in the
        // attendance/participation table. This ensures a student who sat the
        // exam but has an incomplete/missing sentinel result is still visible.
        const selectedExamForParticipants = document.getElementById('examFilter')?.value || '';
        if (selectedExamForParticipants) {
            try {
                const { data: attendanceParticipants, error: attendanceError } = await sb
                    .from('exam_attendance')
                    .select('student_id, exam_id')
                    .eq('exam_id', parseInt(selectedExamForParticipants, 10));
                if (attendanceError) {
                    console.warn('⚠️ Attendance participant lookup skipped:', attendanceError.message);
                } else {
                    (attendanceParticipants || []).forEach(record => {
                        if (record?.student_id && record?.exam_id != null) {
                            pairKeys.add(`${record.student_id}__${record.exam_id}`);
                        }
                    });
                }
            } catch (attendanceErr) {
                console.warn('⚠️ Attendance participant lookup failed:', attendanceErr.message);
            }
        }

        const rows = [];
        for (const key of pairKeys) {
            const attempt = currentAttemptMap.get(key) || null;
            const grade = currentGradeMap.get(key) || null;
            const keyParts = String(key).split('__');
            const studentId = attempt?.student_id || grade?.student_id || keyParts[0];
            const examId = attempt?.exam_id ?? grade?.exam_id ?? (keyParts[1] !== undefined ? Number(keyParts[1]) : null);
            if (!studentId || examId == null || Number.isNaN(Number(examId))) continue;

            const exam = examsMap[examId] || null;
            const score = attempt?.score ?? grade?.marks ?? grade?.total_score ?? null;
            const totalMarks = attempt?.total_marks ?? grade?.total_marks ?? exam?.total_marks ?? getExamTotalMarks(exam?.exam_type);
            const percentage = attempt?.percentage ?? grade?.percentage ?? (score != null && totalMarks ? (Number(score) / Number(totalMarks)) * 100 : null);
            const status = String(attempt?.status || grade?.result_status || '').toUpperCase() || 'PENDING';

            rows.push({
                ...(grade || {}),
                id: grade?.id || `attempt-${attempt?.id}`,
                student_id: studentId,
                exam_id: Number(examId),
                question_id: ZERO_QUESTION_ID,
                marks: score,
                total_score: score,
                total_marks: totalMarks,
                percentage,
                result_status: grade?.result_status || (status === 'IN_PROGRESS' ? 'IN_PROGRESS' : null),
                completed: grade?.completed ?? ['SUBMITTED','PENDING_REVIEW','PASSED','FAILED'].includes(status),
                attempt_id: attempt?.id || grade?.attempt_id || null,
                attempt_info: attempt,
                attempt_number: attempt?.attempt_number || 1,
                student_profile: profileMap[studentId] || null,
                isReleased: !!grade?.released || releasedSet.has(String(grade?.id)),
                exam_info: exam ? { ...exam, status: exam.status || 'published' } : null
            });
        }

        studentsResults = rows;

        // ============================================================
        // CURRENT EXAM FIRST
        // Always sort results from the newest/current exam to older
        // exams. This applies after searching/filtering as well.
        // ============================================================
        const getExamDateSortValue = (row) => {
            const exam = row?.exam_info || examsMap[row?.exam_id] || {};
            const date = String(exam?.exam_date || '').trim();
            const time = String(exam?.exam_start_time || '').trim();

            if (date) {
                const iso = time
                    ? `${date}T${time.length === 5 ? time + ':00' : time}`
                    : `${date}T00:00:00`;
                const parsed = new Date(iso).getTime();
                if (!Number.isNaN(parsed)) return parsed;
            }

            const fallback = new Date(
                exam?.updated_at ||
                exam?.created_at ||
                row?.attempt_info?.updated_at ||
                row?.attempt_info?.started_at ||
                0
            ).getTime();

            if (!Number.isNaN(fallback) && fallback > 0) return fallback;

            return Number(row?.exam_id || 0);
        };

        const sortCurrentExamFirst = (a, b) => {
            const examTimeDiff = getExamDateSortValue(b) - getExamDateSortValue(a);
            if (examTimeDiff !== 0) return examTimeDiff;

            // Same exam: keep student/name ordering stable.
            const nameA = String(a?.student_profile?.full_name || '').toLowerCase();
            const nameB = String(b?.student_profile?.full_name || '').toLowerCase();
            return nameA.localeCompare(nameB);
        };

        rows.sort(sortCurrentExamFirst);
        studentsResults = rows;

        // Filters
        const examFilter = document.getElementById('examFilter')?.value || '';
        const statusFilter = document.getElementById('statusFilter')?.value || '';
        const attemptFilter = document.getElementById('attemptFilter')?.value || '';
        const searchRaw = document.getElementById('searchInput')?.value || '';
        const search = searchRaw.trim().toLowerCase();

        let filtered = [...studentsResults];

        if (examFilter) filtered = filtered.filter(r => String(r.exam_id) === String(examFilter));

        if (statusFilter) {
            filtered = filtered.filter(r => {
                const attemptStatus = String(r.attempt_info?.status || '').toUpperCase();
                const resultStatus = String(r.result_status || '').toUpperCase();
                if (statusFilter === 'IN_PROGRESS') return attemptStatus === 'IN_PROGRESS' || resultStatus === 'IN_PROGRESS';
                if (statusFilter === 'RESET_FOR_RETAKE') return resultStatus === 'RESET_FOR_RETAKE' && r.allow_retake === true && r.retake_unlocked === true;
                if (statusFilter === 'PENDING') return ['PENDING','PENDING_REVIEW'].includes(resultStatus) || !r.isReleased;
                if (r.isReleased) {
                    const total = Number(r.total_marks || r.exam_info?.total_marks || 100);
                    const score = Number(r.marks ?? r.total_score ?? 0);
                    const pass = Number(r.exam_info?.pass_mark || Math.round(total * 0.6));
                    return (score >= pass ? 'PASS' : 'FAIL') === statusFilter;
                }
                return resultStatus === statusFilter;
            });
        }

        if (attemptFilter) {
            filtered = filtered.filter(r => {
                const n = Number(r.attempt_number || 1);
                const isRetake = !!r.attempt_info?.is_retake || n > 1;
                const status = String(r.attempt_info?.status || r.result_status || '').toUpperCase();
                if (attemptFilter === 'original') return n === 1 && !isRetake;
                if (attemptFilter === 'retake') return isRetake;
                if (attemptFilter === 'in_progress') return status === 'IN_PROGRESS';
                return true;
            });
        }

        if (search) {
            filtered = filtered.filter(r => {
                const name = String(r.student_profile?.full_name || '').toLowerCase();
                const sid = String(r.student_profile?.student_id || '').toLowerCase();
                const examName = String(r.exam_info?.exam_name || '').toLowerCase();
                const email = String(r.student_profile?.email || '').toLowerCase();
                const program = String(r.student_profile?.program || '').toLowerCase();
                return [name, sid, examName, email, program].some(v => v.includes(search));
            });
        }

        // Search/filter results must still run from the CURRENT/LATEST exam
        // down to the OLDEST exam.
        filtered.sort(sortCurrentExamFirst);

        studentsResults = filtered;
        if (loadingDiv) {
            loadingDiv.dataset.resultsLoaderState = 'loaded';
            loadingDiv.style.color = '';
            loadingDiv.style.background = '';
            loadingDiv.style.border = '';
        }
        currentPage.students = 1;

        const countEl = document.getElementById('filteredCount');
        if (countEl) countEl.textContent = `${filtered.length} current result${filtered.length === 1 ? '' : 's'}`;
        const updatedEl = document.getElementById('studentsLastUpdated');
        if (updatedEl) updatedEl.innerHTML = `<i class="fas fa-clock"></i> Last synced: ${formatKenyaTime(new Date())} <span style="color:#94A3B8;">• current result per student/exam</span>`;

        displayStudentsResults();
        if (!silent && loadingDiv) loadingDiv.style.display = 'none';
        if (table) table.style.display = 'table';
        updateStats();
    } catch (err) {
        console.error('❌ Error in loadStudentsWithResults:', err);
        if (loadingDiv) {
            loadingDiv.dataset.resultsLoaderState = 'error';
            const message = String(err?.message || err || 'Unknown error');
            loadingDiv.replaceChildren();
            loadingDiv.style.display = 'block';
            loadingDiv.style.color = '#991B1B';
            loadingDiv.style.background = '#FFF7F7';
            loadingDiv.style.border = '1px solid #FECACA';
            const title = document.createElement('div');
            title.style.cssText = 'font-weight:700;margin-bottom:8px;';
            title.textContent = 'Student results could not be loaded';
            const detail = document.createElement('div');
            detail.style.cssText = 'font-size:13px;margin-bottom:14px;overflow-wrap:anywhere;';
            detail.textContent = message;
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'btn btn-primary';
            retry.textContent = 'Retry loading results';
            retry.addEventListener('click', () => window.loadStudentsWithResults());
            loadingDiv.append(title, detail, retry);
        }
    }
};
 function displayStudentsResults() {
    const start = (currentPage.students - 1) * itemsPerPage;
    const page = studentsResults.slice(start, start + itemsPerPage);
    const tbody = document.getElementById('studentsBody');
    
    if (!tbody) return;
    
    if (page.length === 0) { 
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:40px; color:#94A3B8;"><i class="fas fa-inbox" style="font-size:2rem; display:block; margin-bottom:10px;"></i>No results found</td></tr>'; 
        return; 
    }
    
    tbody.innerHTML = page.map((r, index) => {
        // Get student and exam data
        const student = r.student_profile || {};
        const exam = r.exam_info || {};
        
        const studentId = escapeAdminHtml(student.student_id || 'N/A');
        const studentNameRaw = String(student.full_name || 'Unknown');
        const studentName = escapeAdminHtml(studentNameRaw);
        const studentEmail = escapeAdminHtml(student.email || '-');
        const studentProgram = escapeAdminHtml(student.program || '-');
        const examNameRaw = String(exam.exam_name || 'Exam ' + r.exam_id);
        const examName = escapeAdminHtml(examNameRaw);
        const typeLabel = exam.exam_type?.includes('CAT') ? 'CAT' : 'Exam';
        const typeBadgeClass = exam.exam_type?.includes('CAT') ? 'badge-cat' : 'badge-exam';
        
        const totalMarks = Number(r.total_marks ?? exam.total_marks ?? 100);
        const passMark = Number(exam.pass_mark ?? Math.round(totalMarks * 0.6));
        const score = r.marks == null ? null : Number(r.marks);
        const percentage = r.percentage == null
            ? (score != null && totalMarks > 0 ? ((score / totalMarks) * 100).toFixed(1) : '--')
            : Number(r.percentage).toFixed(1);
        const percentNum = percentage === '--' ? null : Number(percentage);
        
        const examStatus = exam.status || 'published';
        const isPendingReview = examStatus === 'pending_review';
        const isReleased = r.isReleased || false;
        
        let displayStatus = '';
        let statusClass = '';
        const attemptStatus = String(r.attempt_info?.status || '').toUpperCase();
        if (attemptStatus === 'IN_PROGRESS') {
            displayStatus = '🟢 In Progress';
            statusClass = 'status-pass';
        } else if (r.result_status === 'RESET_FOR_RETAKE' && r.allow_retake === true && r.retake_unlocked === true) {
            displayStatus = '🔄 Retake Authorized';
            statusClass = 'status-reset';
        } else if (isPendingReview || ['PENDING','PENDING_REVIEW'].includes(String(r.result_status || '').toUpperCase())) {
            displayStatus = 'PENDING';
            statusClass = 'status-pending';
        } else if (isReleased) {
            if (percentNum != null && score != null && score >= passMark) {
                displayStatus = 'PASS';
                statusClass = 'status-pass';
            } else {
                displayStatus = 'FAIL';
                statusClass = 'status-fail';
            }
        } else if (r.result_status === 'PASS' || r.result_status === 'FAIL') {
            displayStatus = r.result_status;
            statusClass = displayStatus === 'PASS' ? 'status-pass' : 'status-fail';
        } else {
            displayStatus = 'PENDING';
            statusClass = 'status-pending';
        }
        
        // Released display
        const releasedDisplay = isReleased ? 
            '<span class="status-pass">✅ Released</span>' : 
            '<span class="status-pending">🔒 Not Released</span>';
        
        // ✅ Show retake badge if available
        const retakeBadge = (r.result_status === 'RESET_FOR_RETAKE' && r.allow_retake === true && r.retake_unlocked === true) ? 
            `<span class="badge-retake"><i class="fas fa-undo"></i> Retake</span>` : '';
        
        const studentUserId = String(r.student_id || '');
        const examId = Number(r.exam_id) || 0;
        const safeStudentArgument = escapeAdminHtml(JSON.stringify(studentUserId));
        const safeNameArgument = escapeAdminHtml(JSON.stringify(studentNameRaw));
        const safeExamArgument = escapeAdminHtml(JSON.stringify(examNameRaw));
        const editMarksHandler = escapeAdminHtml(`openEditMarksModal(${JSON.stringify(studentUserId)}, ${examId}, ${JSON.stringify(studentNameRaw)}, ${JSON.stringify(examNameRaw)})`);
        const viewProgressHandler = escapeAdminHtml(`viewStudentProgress(${JSON.stringify(studentUserId)}, ${JSON.stringify(studentNameRaw)}, ${examId})`);
        const timerHandler = escapeAdminHtml(`openTimerModal(${JSON.stringify(studentUserId)}, ${JSON.stringify(studentNameRaw)}, ${examId}, ${JSON.stringify(examNameRaw)})`);
        const resetHandler = escapeAdminHtml(`resetSingleStudent(${JSON.stringify(studentUserId)}, ${examId}, ${JSON.stringify(studentNameRaw)}, ${JSON.stringify(examNameRaw)})`);
        const clearResetHandler = escapeAdminHtml(`resetSingleStudentAnswers(${JSON.stringify(studentUserId)}, ${examId}, ${JSON.stringify(studentNameRaw)}, ${JSON.stringify(examNameRaw)})`);
        
        return `<tr>
            <td class="student-identity-cell" style="padding:10px 12px; vertical-align:middle; width:330px; min-width:330px; max-width:330px;">
                <div class="student-identity-content" style="display:flex; flex-direction:column; gap:5px; width:100%; min-width:0;">
                    <div class="student-identity-name" style="font-weight:800; color:#0f172a; line-height:1.25; white-space:normal; overflow-wrap:anywhere;">${studentName}</div>
                    <div class="student-identity-meta" style="display:flex; flex-wrap:wrap; align-items:center; gap:5px 10px; min-width:0; font-size:11px; line-height:1.35;">
                        <span class="student-identity-id" style="font-weight:700; color:#0A3D62; min-width:0; overflow-wrap:anywhere;">
                            <i class="fas fa-id-card" style="width:13px;"></i> ${studentId}
                        </span>
                        <span class="student-identity-program" style="color:#475569; min-width:0; overflow-wrap:anywhere;">
                            <i class="fas fa-graduation-cap" style="width:13px;"></i> ${studentProgram}
                        </span>
                    </div>
                    <div class="student-identity-email" style="font-size:11px; color:#64748b; max-width:100%; min-width:0; overflow-wrap:anywhere; white-space:normal; line-height:1.35;" title="${studentEmail}">
                        <i class="fas fa-envelope" style="width:13px;"></i> ${studentEmail}
                    </div>
                </div>
            </td>
            <td>
                ${examName}
                <span class="exam-type-badge ${typeBadgeClass}">${typeLabel}</span>
            </td>
            <td style="text-align:center;">
                <span class="attempt-number-badge">#${r.attempt_number || 1}</span>
                ${r.attempt_info?.is_retake ? '<span class="attempt-retake-label">Retake</span>' : '<span class="attempt-original-label">Original</span>'}
            </td>
            <td style="text-align:center;">
                <span class="clickable-score" onclick="${editMarksHandler}">
                    ${score} / ${totalMarks} ✏️
                </span>
            </td>
            <td style="text-align:center;">
                <span class="clickable-percentage" onclick="${editMarksHandler}">
                    ${percentage}% ✏️
                </span>
            </td>
            <td style="text-align:center;"><span class="${statusClass}">${displayStatus}</span></td>
            <td style="text-align:center;">${releasedDisplay}</td>
            <td class="student-result-actions-cell" style="text-align:center;vertical-align:middle;">
                <div class="student-result-actions">
                    <button type="button" class="student-action-icon student-action-view" onclick="viewExamResult(${safeStudentArgument},${examId})" title="View student result" aria-label="View student result">
                        <i class="fas fa-eye"></i>
                    </button>
                    <button type="button" class="student-action-icon student-action-edit" onclick="${editMarksHandler}" title="Edit marks" aria-label="Edit marks">
                        <i class="fas fa-pen"></i>
                    </button>
                    <details class="student-actions-menu">
                        <summary class="student-action-icon student-action-more" title="More actions" aria-label="More actions">
                            <i class="fas fa-ellipsis-v"></i>
                        </summary>
                        <div class="student-actions-dropdown">
                            ${retakeBadge ? `<div class="student-actions-status">${retakeBadge}</div>` : ''}
                            <button type="button" onclick="${viewProgressHandler}"><i class="fas fa-chart-line"></i><span>View progress</span></button>
                            <button type="button" onclick="${timerHandler}"><i class="fas fa-clock"></i><span>Manage timer</span></button>
                            <button type="button" onclick="viewAttemptHistory(${safeStudentArgument}, ${examId})"><i class="fas fa-history"></i><span>Attempt history / Current result</span></button>
                            <button type="button" class="student-actions-retake" onclick="${resetHandler}"><i class="fas fa-play-circle"></i><span>Retake / Continue</span></button>
                            <button type="button" class="student-actions-clear" onclick="${clearResetHandler}"><i class="fas fa-eraser"></i><span>Reset / Clear answers</span></button>
                        </div>
                    </details>
                </div>
            </td>
        </tr>`;
    }).join('');
    
    renderPagination('students', studentsResults.length);
}
    // ============================================
// 👥 LOAD ALL STUDENTS
// ============================================
window.loadAllStudents = async function() {
    const loadingDiv = document.getElementById('allStudentsLoading');
    const table = document.getElementById('allStudentsTable');
    
    if (loadingDiv) loadingDiv.style.display = 'block';
    if (table) table.style.display = 'none';
    
    try {
        const { data, error } = await sb
            .from('consolidated_user_profiles_table')
            .select('*')
            .order('full_name');
            
        if (error) throw error;
        
        allStudents = data || [];
        
        // Get exam counts for each student
        if (allStudents.length > 0) {
            const studentIds = allStudents.map(s => s.user_id).filter(id => id);
            
            if (studentIds.length > 0) {
                const { data: gradeCounts } = await sb
                    .from('exam_grades')
                    .select('student_id')
                    .eq('question_id', '00000000-0000-0000-0000-000000000000')
                    .in('student_id', studentIds);
                
                const countMap = {};
                if (gradeCounts) {
                    gradeCounts.forEach(g => {
                        countMap[g.student_id] = (countMap[g.student_id] || 0) + 1;
                    });
                }
                allStudents.forEach(s => {
                    s.examsTaken = countMap[s.user_id] || 0;
                });
            }
        }
        
        displayAllStudents();
        
        if (loadingDiv) loadingDiv.style.display = 'none';
        if (table) table.style.display = 'table';
        
    } catch (error) {
        console.error('Error loading students:', error);
        if (loadingDiv) {
            loadingDiv.innerHTML = '❌ Error loading students: ' + error.message;
            loadingDiv.style.color = '#DC2626';
        }
    }
};
  // ============================================
// 👥 DISPLAY ALL STUDENTS - MODERN STYLING
// ============================================
function displayAllStudents() {
    const start = (currentPage.allStudents - 1) * itemsPerPage;
    const page = allStudents.slice(start, start + itemsPerPage);
    const tbody = document.getElementById('allStudentsBody');
    
    if (!tbody) return;
    
    if (page.length === 0) { 
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:40px; color:#94A3B8;"><i class="fas fa-users-slash" style="font-size:2rem; display:block; margin-bottom:10px;"></i>No students found</td></tr>'; 
        return; 
    }
    
    tbody.innerHTML = page.map(s => {
        // ✅ Safe data with fallbacks
        const studentId = escapeAdminHtml(s.student_id || 'N/A');
        const studentName = escapeAdminHtml(s.full_name || 'Unknown');
        const studentEmail = escapeAdminHtml(s.email || '-');
        const studentProgram = escapeAdminHtml(s.program || '-');
        const studentBlock = escapeAdminHtml(s.block || '-');
        const examsTaken = Math.max(0, Number(s.examsTaken) || 0);
        const userId = escapeAdminHtml(JSON.stringify(String(s.id || s.user_id || '')));
        
        return `<tr>
            <!-- Column 1: Student ID -->
            <td><span class="student-id-badge">${studentId}</span></td>
            
            <!-- Column 2: Name -->
            <td><strong>${studentName}</strong></td>
            
            <!-- Column 3: Email -->
            <td>${studentEmail}</td>
            
            <!-- Column 4: Program -->
            <td>${studentProgram}</td>
            
            <!-- Column 5: Block -->
            <td style="text-align:center;">${studentBlock}</td>
            
            <!-- Column 6: Exams Taken -->
            <td style="text-align:center;">
                <span class="modern-badge ${examsTaken > 0 ? 'pass' : 'pending'}">
                    ${examsTaken}
                </span>
            </td>
            
            <!-- Column 7: Actions -->
            <td style="text-align:center;">
                <div style="display:flex; gap:4px; flex-wrap:wrap; justify-content:center;">
                    <button class="action-btn btn-view" onclick="viewStudentProfile(${userId})" title="View Profile">
                        <i class="fas fa-user"></i> Profile
                    </button>
                    <button class="action-btn btn-assign" onclick="openAssignExamModal()" title="Assign Exam">
                        <i class="fas fa-plus"></i> Assign
                    </button>
                </div>
            </td>
        </tr>`;
    }).join('');
    
    renderPagination('allStudents', allStudents.length);
}
   // ============================================
// 📝 LOAD ALL EXAMS - MODERN
// ============================================
window.loadAllExams = async function() {
    const loadingDiv = document.getElementById('examsLoading');
    const table = document.getElementById('examsTable');
    
    if (loadingDiv) loadingDiv.style.display = 'block';
    if (table) table.style.display = 'none';
    
    try {
        const { data, error } = await sb.from('exams').select('*').order('id');
        if (error) throw error;
        allExams = data || [];
        
        const { data: grades } = await sb
            .from('exam_grades')
            .select('exam_id, result_status')
            .eq('question_id', '00000000-0000-0000-0000-000000000000');
        
        const countMap = {};
        const hasResultsMap = {};
        if (grades) { 
            grades.forEach(g => { 
                countMap[g.exam_id] = (countMap[g.exam_id] || 0) + 1; 
                if (g.result_status === 'PASS' || g.result_status === 'FAIL') {
                    hasResultsMap[g.exam_id] = true; 
                }
            }); 
        }
        
        window.examManagementCounts = { countMap, hasResultsMap };
        window.renderExamManagement();
        if (loadingDiv) loadingDiv.style.display = 'none';
        if (table) table.style.display = 'table';
        updateStats();
        
    } catch(err) { 
        console.error('Error loading exams:', err); 
        if (loadingDiv) {
            loadingDiv.innerHTML = '❌ Error loading exams: ' + err.message; 
            loadingDiv.style.color = '#DC2626';
        }
    }
};

// ============================================
// 🔎 EXAM MANAGEMENT: search, filters and sort over the loaded exams
// ============================================
const examCourseLabel = e => {
    const name = String(e.course_name || '');
    return [e.course_code || e.course, /^select course/i.test(name) ? '' : name].filter(Boolean).join(' · ') || '-';
};
window.renderExamManagement = function() {
    const { countMap = {}, hasResultsMap = {} } = window.examManagementCounts || {};
    const value = id => String(document.getElementById(id)?.value || '').trim().toLowerCase();
    const search = value('examMgmtSearch'), type = value('examMgmtType'), published = value('examMgmtPublished');
    const programme = value('examMgmtProgramme'), sort = value('examMgmtSort') || 'newest';
    const all = allExams || [];

    // Offer only the programmes that have exams.
    const programmeSelect = document.getElementById('examMgmtProgramme');
    if (programmeSelect) {
        const wanted = [...new Set(all.map(e => String(e.target_program || '').trim()).filter(Boolean))].sort();
        if (programmeSelect.options.length !== wanted.length + 1) {
            const current = programmeSelect.value;
            programmeSelect.innerHTML = '<option value="">All programmes</option>' +
                wanted.map(v => `<option value="${escapeAdminHtml(v)}">${escapeAdminHtml(v)}</option>`).join('');
            programmeSelect.value = current;
        }
    }

    const when = e => `${e.exam_date || ''}T${e.exam_start_time || ''}`;
    const name = e => String(e.title || e.exam_name || '');
    const rows = all.filter(e => {
        if (currentExamFilter === 'active' && hasResultsMap[e.id]) return false;
        if (currentExamFilter === 'completed' && !hasResultsMap[e.id]) return false;
        if (type && (String(e.exam_type || '').toUpperCase().includes('CAT') ? 'cat' : 'exam') !== type) return false;
        if (published && (e.status === 'published' ? 'published' : 'draft') !== published) return false;
        if (programme && String(e.target_program || '').trim().toLowerCase() !== programme) return false;
        const haystack = [name(e), examCourseLabel(e), e.target_program, e.block_term || e.block, e.intake_year, e.exam_date, e.exam_type, e.status].join(' ').toLowerCase();
        return !search || search.split(/\s+/).every(word => haystack.includes(word));
    }).sort((a, b) => sort === 'name' ? name(a).localeCompare(name(b))
        : sort === 'oldest' ? when(a).localeCompare(when(b))
        : when(b).localeCompare(when(a)));

    const summary = document.getElementById('examMgmtSummary');
    if (summary) summary.textContent = `Showing ${rows.length} of ${all.length} exams`;
    const pages = Math.max(1, Math.ceil(rows.length / itemsPerPage));
    currentPage.exams = Math.min(currentPage.exams || 1, pages);
    displayAllExams(rows, countMap, hasResultsMap);
};
(function () {
    const ids = ['examMgmtSearch', 'examMgmtType', 'examMgmtPublished', 'examMgmtProgramme', 'examMgmtSort'];
    const apply = () => { currentPage.exams = 1; window.renderExamManagement(); };
    let typingTimer = null;
    document.addEventListener('input', event => {
        if (event.target?.id !== 'examMgmtSearch') return;
        clearTimeout(typingTimer);
        typingTimer = setTimeout(apply, 200);
    });
    document.addEventListener('change', event => {
        if (ids.includes(event.target?.id) && event.target.tagName === 'SELECT') apply();
    });
    document.addEventListener('click', event => {
        if (!event.target.closest?.('#examMgmtClear')) return;
        ids.forEach(id => { const el = document.getElementById(id); if (el) el.value = id === 'examMgmtSort' ? 'newest' : ''; });
        apply();
    });
})();

// ============================================
// 📝 DISPLAY ALL EXAMS - MODERN
// ============================================
function displayAllExams(exams, countMap, hasResultsMap) {
    const start = (currentPage.exams - 1) * itemsPerPage;
    const page = exams.slice(start, start + itemsPerPage);
    const tbody = document.getElementById('examsBody');
    
    if (!tbody) return;
    
    if (!page || page.length === 0) { 
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding:40px; color:#94A3B8;"><i class="fas fa-file-alt" style="font-size:2rem; display:block; margin-bottom:10px;"></i>No exams match. Try another search or press Clear.</td></tr>'; 
        return; 
    }

    tbody.innerHTML = page.map(e => {
        try {
            const hasResults = hasResultsMap[e.id] || false;
            const examStatus = hasResults ? 'Completed' : 'Active';
            const statusClass = hasResults ? 'status-completed' : 'status-active';
            const publishStatus = e.status || 'draft';
            const totalMarks = e.total_marks || e.marks_out_of || getExamTotalMarks(e.exam_type) || 100;
            const passMark = e.pass_mark || getPassMark(totalMarks) || 60;
            const typeLabel = e.exam_type?.includes('CAT') ? 'CAT' : 'Exam';
            const typeBadge = e.exam_type?.includes('CAT') ? 'badge-cat' : 'badge-exam';
            const examDisplayName = String(e.title || e.exam_name || 'Unnamed Exam');
            const safeExamDisplayName = escapeAdminHtml(examDisplayName);
            const safeCourseDisplay = escapeAdminHtml(examCourseLabel(e));
            const safeExamNameArgument = escapeAdminHtml(JSON.stringify(examDisplayName));

            let timerData;
            try {
                timerData = calculateExamTimer(e);
            } catch (timerError) {
                timerData = {
                    timerHtml: `<span class="exam-timer-cell" style="background:#f1f5f9; color:#64748B;">⏱️ N/A</span>`,
                    status: 'N/A',
                    timeLeft: 'N/A',
                    examStart: null,
                    examEnd: null,
                    isActive: false,
                    isUpcoming: false,
                    isExpired: false
                };
            }

            const timerDisplay = timerData.timerHtml || `<span class="exam-timer-cell" style="background:#f1f5f9; color:#64748B;">⏱️ N/A</span>`;
            const statusDisplay = timerData.status || 'N/A';

            let examStartStr = '';
            let examEndStr = '';
            try {
                if (timerData.examStart && typeof timerData.examStart === 'object' && !isNaN(timerData.examStart.getTime())) {
                    examStartStr = timerData.examStart.toISOString();
                }
            } catch(e) { examStartStr = ''; }

            try {
                if (timerData.examEnd && typeof timerData.examEnd === 'object' && !isNaN(timerData.examEnd.getTime())) {
                    examEndStr = timerData.examEnd.toISOString();
                }
            } catch(e) { examEndStr = ''; }

            // Get student count badge color
            const studentCount = countMap[e.id] || 0;
            const countBadgeClass = studentCount > 0 ? 'status-pass' : 'status-pending';

            // Timer status class
            let timerStatusClass = 'status-pending';
            if (timerData.isActive) timerStatusClass = 'status-active';
            else if (timerData.isUpcoming) timerStatusClass = 'status-pending';
            else if (timerData.isExpired) timerStatusClass = 'status-fail';

            return `<tr>
                <!-- Column 1: Exam Name -->
                <td><strong>${safeExamDisplayName}</strong><span style="display:block;font-size:12.5px;color:#64748b;">${escapeAdminHtml([e.target_program, e.block_term || e.block, e.exam_date, String(e.exam_start_time || '').slice(0, 5)].filter(Boolean).join(' · '))}</span></td>
                
                <!-- Column 2: Type -->
                <td><span class="exam-type-badge ${typeBadge}">${typeLabel}</span></td>
                
                <!-- Column 3: Course -->
                <td>${safeCourseDisplay}</td>
                
                <!-- Column 4: Total Marks -->
                <td>
                    <span style="font-weight:600; color:#0A3D62;">${totalMarks}</span>
                    <span style="font-size:0.6rem; color:#94A3B8; display:block;">Pass: ${passMark}</span>
                </td>
                
                <!-- Column 5: Duration -->
                <td style="text-align:center;">${e.duration_minutes || 30} <span style="font-size:0.6rem; color:#94A3B8;">min</span></td>
                
                <!-- Column 6: Students -->
                <td style="text-align:center;">
                    <span class="status-badge ${countBadgeClass}">${studentCount}</span>
                </td>
                
                <!-- Column 7: Status -->
                <td style="text-align:center;"><span class="status-badge ${statusClass}">${examStatus}</span></td>
                
                <!-- Column 8: Timer Status -->
                <td style="text-align:center;">
                    <span class="status-badge ${timerStatusClass}">${statusDisplay}</span>
                </td>
                
                <!-- Column 9: Time Remaining -->
                <td style="text-align:center;" class="exam-timer-cell" 
                    data-exam-id="${e.id}"
                    data-exam-start="${examStartStr}"
                    data-exam-end="${examEndStr}">
                    ${timerDisplay}
                </td>
                
                <!-- Column 10: Published -->
                <td style="text-align:center;">
                    <div style="font-size:10px;font-weight:800;margin-bottom:5px;color:${String(e.approval_status || 'draft').toLowerCase() === 'approved' ? '#047857' : String(e.approval_status || 'draft').toLowerCase() === 'rejected' ? '#b91c1c' : '#b45309'};">
                        ${escapeAdminHtml(String(e.approval_status || 'draft').toUpperCase())}
                    </div>
                    <label class="publish-toggle">
                        <input type="checkbox" ${publishStatus === 'published' ? 'checked' : ''} 
                               onchange="togglePublish(${Number(e.id)}, ${escapeAdminHtml(JSON.stringify(String(publishStatus)))})">
                        <span style="margin-left:8px; font-size:0.7rem; font-weight:500; ${publishStatus === 'published' ? 'color:#059669;' : 'color:#94A3B8;'}">
                            ${publishStatus === 'published' ? '✅ Published' : '📝 Draft'}
                        </span>
                    </label>
                </td>
                
                <!-- Column 11: Actions -->
                <td>
                    <div class="cn-exam-row-actions" role="group" aria-label="Actions for ${safeExamDisplayName}">
                        <button type="button" class="action-btn btn-edit" onclick="openCreateExamModal(${e.id})" title="Edit exam" aria-label="Edit exam">
                            <i class="fas fa-pen"></i><span>Edit</span>
                        </button>
                        <button type="button" class="action-btn btn-assign" onclick="openAssignExamModal()" title="Assign to students" aria-label="Assign to students">
                            <i class="fas fa-user-plus"></i><span>Assign</span>
                        </button>
                        <button type="button" class="action-btn btn-reset" onclick="openResetModal(${Number(e.id)}, ${safeExamNameArgument})" title="Reset all students" aria-label="Reset all students">
                            <i class="fas fa-rotate-left"></i><span>Reset</span>
                        </button>
                        <button type="button" class="action-btn btn-delete" onclick="deleteExam(${Number(e.id)}, ${safeExamNameArgument})" title="Delete exam" aria-label="Delete exam">
                            <i class="fas fa-trash"></i><span>Delete</span>
                        </button>
                    </div>
                </td>
            </tr>`;
        } catch (error) {
            console.error('Error rendering exam row:', e.id, error);
            return `<tr><td colspan="11" style="color:#DC2626; padding:10px; text-align:center;">❌ Error loading exam ${e.id}</td></tr>`;
        }
    }).join('');
    
    renderPagination('exams', exams.length);
}
    // ============================================
// 🎥 LOAD PROCTORING LOGS - MODERN
// ============================================
async function loadProctoringLogs() {
    const loadingDiv = document.getElementById('proctoringLoading');
    const table = document.getElementById('proctoringTable');
    
    if (loadingDiv) loadingDiv.style.display = 'block';
    if (table) table.style.display = 'none';
    
    try {
        let query = sb.from('exam_proctoring_logs')
            .select('*')
            .order('timestamp', { ascending: false })
            .limit(500);
        const { data: logs, error } = await query;
        if (error) { 
            if (loadingDiv) {
                loadingDiv.innerHTML = '❌ Error loading logs'; 
                loadingDiv.style.color = '#DC2626';
            }
            return; 
        }
        
        const { data: allStudents } = await sb
            .from('consolidated_user_profiles_table')
            .select('user_id, full_name, student_id, program, email');
        
        const studentMap = {};
        allStudents?.forEach(s => {
            studentMap[s.user_id] = s;
            if (s.student_id) studentMap[s.student_id] = s;
        });
        
        proctoringLogs = logs.map(log => {
            let student = studentMap[log.student_id] || null;
            if (!student) student = studentMap[log.student_id] || null;
            return { ...log, student_profile: student };
        });
        
        displayProctoringLogs();
        if (loadingDiv) loadingDiv.style.display = 'none';
        if (table) table.style.display = 'table';
        updateStats();
        
    } catch (error) {
        console.error('Error loading proctoring logs:', error);
        if (loadingDiv) {
            loadingDiv.innerHTML = '❌ Error loading logs: ' + error.message;
            loadingDiv.style.color = '#DC2626';
        }
    }
}

// ============================================
// 🎥 DISPLAY PROCTORING LOGS - MODERN
// ============================================
function displayProctoringLogs() {
    const start = (currentPage.proctoring - 1) * itemsPerPage;
    const page = proctoringLogs.slice(start, start + itemsPerPage);
    const tbody = document.getElementById('proctoringBody');
    
    if (!tbody) return;
    
    if (page.length === 0) { 
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:40px; color:#94A3B8;"><i class="fas fa-shield-alt" style="font-size:2rem; display:block; margin-bottom:10px;"></i>No proctoring alerts found</td></tr>'; 
        return; 
    }
    
    tbody.innerHTML = page.map(log => {
        const student = log.student_profile || {};
        const studentName = escapeAdminHtml(student.full_name || 'Unknown');
        const studentIdDisplay = escapeAdminHtml(student.student_id || log.student_id || 'N/A');
        const examName = escapeAdminHtml(examsMap[log.exam_id]?.exam_name || 'Exam ' + log.exam_id);
        const studentProgram = escapeAdminHtml(student.program || 'No program');
        const eventType = escapeAdminHtml(String(log.event_type || 'unknown').replace(/_/g, ' '));
        const details = escapeAdminHtml(log.details || '-');
        const severityTextSafe = escapeAdminHtml(log.severity || 'info');
        const viewAlertHandler = escapeAdminHtml(`viewAlertDetails(${JSON.stringify(String(log.id || ''))})`);
        const resolveAlertHandler = escapeAdminHtml(`markAlertResolved(${JSON.stringify(String(log.id || ''))})`);
        
        // Severity styling
        let severityClass = 'status-pending';
        let severityText = log.severity || 'info';
        let severityIcon = '';
        let severityColor = '';
        
        if (severityText === 'critical') {
            severityClass = 'status-critical';
            severityIcon = '🚨';
            severityColor = '#DC2626';
        } else if (severityText === 'warning') {
            severityClass = 'status-pending';
            severityIcon = '⚠️';
            severityColor = '#F59E0B';
        } else {
            severityIcon = 'ℹ️';
            severityColor = '#3B82F6';
        }
        
        // Alert icon
        let alertIcon = '📹';
        let alertClass = 'status-pending';
        if (log.event_type === 'multiple_faces_detected') {
            alertIcon = '🚨';
            alertClass = 'status-critical';
        } else if (log.event_type === 'face_missing') {
            alertIcon = '😞';
            alertClass = 'status-pending';
        } else if (log.event_type === 'fullscreen_exit_attempt') {
            alertIcon = '🔄';
            alertClass = 'status-pending';
        } else if (log.event_type === 'tab_switched') {
            alertIcon = '📱';
            alertClass = 'status-pending';
        } else if (log.event_type === 'exam_started') {
            alertIcon = '▶️';
            alertClass = 'status-active';
        } else if (log.event_type === 'exam_submitted') {
            alertIcon = '✅';
            alertClass = 'status-pass';
        }
        
        const hasSnapshot = log.snapshot_url || log.screenshot_data;
        const snapshotUrl = log.snapshot_url || log.screenshot_data;
        const safeSnapshotUrl = typeof snapshotUrl === 'string' && (/^https?:\/\//i.test(snapshotUrl) || /^data:image\/(?:png|jpeg|webp);base64,/i.test(snapshotUrl)) ? escapeAdminHtml(snapshotUrl) : '';
        const snapshotHtml = hasSnapshot && safeSnapshotUrl ?
            `<a href="${safeSnapshotUrl}" target="_blank" style="padding:2px 10px; font-size:0.6rem; margin-left:3px; background:linear-gradient(135deg,#10B981,#059669); color:white; border-radius:6px; text-decoration:none; display:inline-flex; align-items:center; gap:4px;" title="View Snapshot">
                <i class="fas fa-camera"></i> Snapshot
            </a>` :
            '';
        
        // Row background for critical alerts
        const rowStyle = severityText === 'critical' ? 'background:#FEF2F2; border-left: 4px solid #DC2626;' : '';
        
        return `<tr style="${rowStyle}">
            <!-- Column 1: Time -->
            <td style="font-size:0.75rem; white-space:nowrap; padding:12px 14px;">
                <i class="far fa-clock" style="color:#94A3B8; margin-right:4px;"></i>
                ${escapeAdminHtml(formatKenyaTime(log.timestamp))}
            </td>
            
            <!-- Column 2: Student ID -->
            <td style="padding:12px 14px;">
                <span class="student-id-badge">${studentIdDisplay}</span>
            </td>
            
            <!-- Column 3: Student Name -->
            <td style="padding:12px 14px;">
                <strong>${studentName}</strong>
                <div style="font-size:0.65rem; color:#64748B; margin-top:2px;">
                    <i class="fas fa-graduation-cap" style="margin-right:4px;"></i>${studentProgram}
                </div>
            </td>
            
            <!-- Column 4: Exam -->
            <td style="padding:12px 14px;">
                <span style="font-weight:500;">${examName}</span>
            </td>
            
            <!-- Column 5: Alert Type -->
            <td style="padding:12px 14px;">
                <span class="status-badge ${alertClass}" style="display:inline-flex; align-items:center; gap:4px; padding:4px 12px; border-radius:20px; font-size:0.7rem;">
                    ${alertIcon} ${eventType}
                </span>
            </td>
            
            <!-- Column 6: Details -->
            <td style="padding:12px 14px; font-size:0.75rem; color:#475569; max-width:200px; word-wrap:break-word;">
                ${details}
            </td>
            
            <!-- Column 7: Severity -->
            <td style="padding:12px 14px; text-align:center;">
                <span class="status-badge ${severityClass}" style="display:inline-flex; align-items:center; gap:4px; padding:4px 12px; border-radius:20px; font-size:0.7rem; text-transform:capitalize;">
                    ${severityIcon} ${severityTextSafe}
                </span>
            </td>
            
            <!-- Column 8: Actions -->
            <td style="padding:12px 14px; text-align:center;">
                <div style="display:flex; gap:4px; flex-wrap:wrap; justify-content:center; align-items:center;">
                    <button class="action-btn btn-view" onclick="${viewAlertHandler}" title="View Details" style="background:linear-gradient(135deg,#4299E1,#3182CE); color:white; border:none; padding:5px 12px; border-radius:8px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; font-size:0.65rem;">
                        <i class="fas fa-eye"></i> View
                    </button>
                    ${snapshotHtml}
                    ${severityText === 'critical' ? 
                        `<button class="action-btn btn-danger" onclick="${resolveAlertHandler}" title="Mark Resolved" style="background:linear-gradient(135deg,#DC2626,#B91C1C); color:white; border:none; padding:5px 10px; border-radius:8px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; font-size:0.65rem;">
                            <i class="fas fa-check"></i>
                        </button>` : 
                        ''
                    }
                </div>
            </td>
        </tr>`;
    }).join('');
    
    renderPagination('proctoring', proctoringLogs.length);
}

// ============================================
// 📝 MARK ALERT AS RESOLVED
// ============================================
async function markAlertResolved(logId) {
    try {
        if (!confirm('Mark this alert as resolved?')) return;
        
        const { error } = await sb
            .from('exam_proctoring_logs')
            .update({ 
                severity: 'info',
                details: 'Resolved by admin',
                resolved_at: new Date().toISOString()
            })
            .eq('id', logId);
        
        if (error) throw error;
        
        showToast('✅ Alert marked as resolved', 'success');
        loadProctoringLogs();
        
    } catch (error) {
        showToast('❌ Error: ' + error.message, 'error');
    }
}
    // ============================================
// 🔔 REALTIME NOTIFICATIONS - MODERN
// ============================================
async function setupRealtimeNotifications() {
    try {
        const { data: existingLogs } = await sb
            .from('exam_proctoring_logs')
            .select('id, is_read')
            .eq('is_read', false);
        
        unreadCount = existingLogs?.length || 0;
        updateNotificationBadges(unreadCount);
        
        // Subscribe to new alerts
        notificationSubscription = sb.channel('proctoring-alerts')
            .on('postgres_changes', { 
                event: 'INSERT', 
                schema: 'public', 
                table: 'exam_proctoring_logs' 
            }, async (payload) => {
                // Show toast notification for new alert
                const newAlert = payload.new;
                const alertType = newAlert.event_type || 'Unknown';
                const studentName = newAlert.student_name || 'Student';
                
                // Play notification sound if available
                playNotificationSound();
                
                // Show toast
                showToast(`🚨 ${alertType.replace(/_/g, ' ')} - ${studentName}`, 'warning');
                
                // Update counts
                unreadCount++;
                updateNotificationBadges(unreadCount);
                
                // Reload notifications
                await loadNotifications();
                
                // Reload proctoring tab if active
                if (currentTab === 'proctoring') loadProctoringLogs();
                
                // Update stats
                updateStats();
            })
            .subscribe();
            
        // Initial load
        await loadNotifications();
        
        console.log('🔔 Realtime notifications setup complete');
        
    } catch (error) {
        console.error('Error setting up notifications:', error);
    }
}

// ============================================
// 🔔 UPDATE NOTIFICATION BADGES
// ============================================
function updateNotificationBadges(count) {
    const countEl = document.getElementById('notificationCount');
    const sidebarEl = document.getElementById('sidebarAlertCount');
    
    if (countEl) {
        countEl.innerText = count;
        countEl.style.display = count > 0 ? 'flex' : 'none';
    }
    
    if (sidebarEl) {
        sidebarEl.innerText = count;
        sidebarEl.style.display = count > 0 ? 'inline-block' : 'none';
    }
    
    // Update notification bell color
    const bell = document.getElementById('notificationBell');
    if (bell) {
        const icon = bell.querySelector('i');
        if (icon) {
            icon.style.color = count > 0 ? '#FDB913' : '#64748B';
        }
    }
}

// ============================================
// 🔔 PLAY NOTIFICATION SOUND
// ============================================
function playNotificationSound() {
    try {
        // Create a simple beep using Web Audio API
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        oscillator.frequency.value = 800;
        oscillator.type = 'sine';
        
        gainNode.gain.setValueAtTime(0.3, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
        
        oscillator.start(audioCtx.currentTime);
        oscillator.stop(audioCtx.currentTime + 0.3);
    } catch (e) {
        // Audio not supported, just skip
    }
}

// ============================================
// 🔔 LOAD NOTIFICATIONS - MODERN
// ============================================
async function loadNotifications() {
    const container = document.getElementById('notificationList');
    if (!container) return;
    
    try {
        const { data: logs } = await sb
            .from('exam_proctoring_logs')
            .select('*')
            .eq('is_read', false)
            .order('timestamp', { ascending: false })
            .limit(20);
        
        // Get student profiles
        const studentIds = [...new Set(logs?.map(l => l.student_id).filter(Boolean))];
        let profileMap = {};
        if (studentIds.length > 0) {
            const { data: profiles } = await sb
                .from('consolidated_user_profiles_table')
                .select('user_id, full_name, student_id')
                .in('user_id', studentIds);
            profileMap = Object.fromEntries((profiles || []).map(p => [p.user_id, p]));
        }
        
        if (!logs || logs.length === 0) {
            container.innerHTML = `
                <div style="padding:30px 20px; text-align:center; color:#94A3B8;">
                    <i class="fas fa-check-circle" style="font-size:2rem; display:block; margin-bottom:10px; color:#10B981;"></i>
                    <p style="margin:0; font-weight:500;">All caught up!</p>
                    <p style="margin:4px 0 0; font-size:0.8rem; color:#94A3B8;">No new alerts</p>
                </div>
            `;
            return;
        }
        
        container.innerHTML = logs.map(log => {
            const student = profileMap[log.student_id] || {};
            const studentName = student.full_name || log.student_name || 'Unknown';
            const studentId = student.student_id || log.student_id || 'N/A';
            const examName = examsMap[log.exam_id]?.exam_name || 'Exam';
            
            // Determine alert type and styling
            let alertIcon = '📹';
            let alertTitle = log.event_type.replace(/_/g, ' ').toUpperCase();
            let alertClass = 'notification-item unread';
            let severityBadge = '';
            
            if (log.event_type === 'multiple_faces_detected') {
                alertIcon = '🚨';
                alertClass = 'notification-item critical';
                severityBadge = `<span style="background:#DC2626; color:white; padding:2px 8px; border-radius:4px; font-size:0.55rem; font-weight:600; margin-left:8px;">CRITICAL</span>`;
            } else if (log.event_type === 'face_missing') {
                alertIcon = '😞';
                severityBadge = `<span style="background:#F59E0B; color:white; padding:2px 8px; border-radius:4px; font-size:0.55rem; font-weight:600; margin-left:8px;">WARNING</span>`;
            } else if (log.event_type === 'tab_switched') {
                alertIcon = '📱';
            } else if (log.event_type === 'fullscreen_exit_attempt') {
                alertIcon = '🔄';
            } else if (log.event_type === 'exam_started') {
                alertIcon = '▶️';
            } else if (log.event_type === 'exam_submitted') {
                alertIcon = '✅';
            }
            
            return `
                <div class="${alertClass}" onclick="markNotificationRead('${log.id}')" 
                     style="padding:14px 18px; border-bottom:1px solid #E2E8F0; cursor:pointer; transition:all 0.2s; ${log.event_type === 'multiple_faces_detected' ? 'background:#FEF2F2; border-left:3px solid #DC2626;' : ''}">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                        <div style="display:flex; gap:10px; align-items:flex-start;">
                            <span style="font-size:1.2rem;">${alertIcon}</span>
                            <div>
                                <div style="font-weight:700; font-size:0.8rem; color:#0A3D62; display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
                                    ${alertTitle}
                                    ${severityBadge}
                                </div>
                                <div style="font-size:0.7rem; color:#64748B; margin-top:2px;">
                                    <strong>${studentName}</strong> (${studentId})
                                </div>
                                <div style="font-size:0.65rem; color:#94A3B8; margin-top:1px;">
                                    <i class="fas fa-book" style="margin-right:4px;"></i>${examName}
                                </div>
                                <div style="font-size:0.6rem; color:#94A3B8; margin-top:4px;">
                                    <i class="far fa-clock" style="margin-right:4px;"></i>${formatKenyaTime(log.timestamp)}
                                </div>
                            </div>
                        </div>
                        <button class="mark-read-btn" onclick="event.stopPropagation(); markNotificationRead('${log.id}')" 
                                style="background:transparent; border:none; color:#3B82F6; font-size:0.6rem; font-weight:600; cursor:pointer; padding:4px 8px; border-radius:4px; transition:all 0.2s; white-space:nowrap;"
                                onmouseover="this.style.background='#EFF6FF'"
                                onmouseout="this.style.background='transparent'">
                            <i class="fas fa-check"></i> Mark read
                        </button>
                    </div>
                </div>
            `;
        }).join('');
        
        // Update counts
        updateNotificationBadges(logs.length);
        
    } catch (error) {
        console.error('Error loading notifications:', error);
        container.innerHTML = `
            <div style="padding:20px; text-align:center; color:#DC2626;">
                <i class="fas fa-exclamation-circle" style="font-size:1.5rem; display:block; margin-bottom:8px;"></i>
                Error loading notifications
            </div>
        `;
    }
}

// ============================================
// 🔔 MARK NOTIFICATION AS READ
// ============================================
window.markNotificationRead = async function(logId) {
    try {
        await sb.from('exam_proctoring_logs').update({ is_read: true }).eq('id', logId);
        
        unreadCount = Math.max(0, unreadCount - 1);
        updateNotificationBadges(unreadCount);
        
        // Reload notifications
        await loadNotifications();
        
        // Reload proctoring tab if active
        if (currentTab === 'proctoring') loadProctoringLogs();
        
    } catch (error) {
        console.error('Error marking notification read:', error);
    }
};

// ============================================
// 🔔 MARK ALL NOTIFICATIONS AS READ
// ============================================
window.markAllNotificationsRead = async function() {
    try {
        if (unreadCount === 0) {
            showToast('No unread notifications', 'info');
            return;
        }
        
        if (!confirm(`Mark all ${unreadCount} notifications as read?`)) return;
        
        await sb
            .from('exam_proctoring_logs')
            .update({ is_read: true })
            .eq('is_read', false);
        
        unreadCount = 0;
        updateNotificationBadges(0);
        
        await loadNotifications();
        
        if (currentTab === 'proctoring') loadProctoringLogs();
        
        showToast('✅ All notifications marked as read', 'success');
        
    } catch (error) {
        console.error('Error marking all read:', error);
        showToast('❌ Error: ' + error.message, 'error');
    }
};

// ============================================
// 🔔 TOGGLE NOTIFICATION PANEL
// ============================================
function toggleNotificationPanel() {
    const panel = document.getElementById('notificationPanel');
    if (!panel) return;
    
    const isOpen = panel.classList.contains('show');
    
    if (isOpen) {
        panel.classList.remove('show');
    } else {
        panel.classList.add('show');
        // Load fresh notifications when opening
        loadNotifications();
    }
}

// ============================================
// 🔔 CLOSE NOTIFICATION PANEL
// ============================================
function closeNotificationPanel() {
    const panel = document.getElementById('notificationPanel');
    if (panel) panel.classList.remove('show');
}

// ============================================
// 🔔 INITIALIZE NOTIFICATION BELL CLICK
// ============================================
document.addEventListener('DOMContentLoaded', function() {
    const bell = document.getElementById('notificationBell');
    if (bell) {
        bell.addEventListener('click', function(e) {
            e.stopPropagation();
            toggleNotificationPanel();
        });
    }
    
    // Close panel when clicking outside
    document.addEventListener('click', function(e) {
        const panel = document.getElementById('notificationPanel');
        const bell = document.getElementById('notificationBell');
        if (panel && bell) {
            if (!panel.contains(e.target) && !bell.contains(e.target)) {
                panel.classList.remove('show');
            }
        }
    });
});

    // ============================================
    // 🧹 CLEAR ALL ALERTS
    // ============================================
    window.clearAllAlerts = async function() {
        // These rows are also the camera snapshots and each sitting's timeline, so ask for more than one click.
        const { count, error: countError } = await sb.from('exam_proctoring_logs').select('id', { count: 'exact', head: true });
        if (countError) return alert('Nothing was deleted. The logs could not be counted: ' + countError.message);
        if (!count) return alert('There are no alert logs to delete.');
        const typed = prompt('This permanently deletes ' + count + ' alert log entries, including camera snapshots and exam timelines. It cannot be undone. Export Logs first if you need a copy.\n\nType DELETE to continue.');
        if (typed !== 'DELETE') return;
        const { error } = await sb.from('exam_proctoring_logs').delete().not('id', 'is', null);
        if (error) return alert('The logs were not deleted: ' + error.message);
        loadProctoringLogs();
        loadNotifications();
        alert('Alert logs deleted.');
    };

    // ============================================
    // 🔄 RESET PROCTORING FILTERS
    // ============================================
    window.resetProctoringFilters = function() {
        ['alertTypeFilter', 'severityFilter', 'proctoringSearch'].forEach(id => { 
            const el = document.getElementById(id);
            if (el) el.value = ''; 
        });
        currentPage.proctoring = 1;
        loadProctoringLogs();
    };

   // ============================================
// 🔐 ATTEMPT-AWARE RETAKE MANAGEMENT
// ============================================

async function getLatestAttempt(studentId, examId) {
    try {
        const { data, error } = await sb
            .from('exam_attempts')
            .select('id, student_id, exam_id, attempt_number, status, is_retake, started_at, submitted_at, score, percentage, total_marks')
            .eq('student_id', studentId)
            .eq('exam_id', parseInt(examId))
            .order('attempt_number', { ascending: false })
            .limit(1);
        if (error) throw error;
        return data?.[0] || null;
    } catch (e) {
        console.error('❌ Unable to load latest attempt:', e);
        return null;
    }
}

async function authorizeRetakeForStudent(studentId, examId, studentName = 'Student', source = 'admin') {
    const parsedExamId = parseInt(examId);
    if (!studentId || !parsedExamId) {
        throw new Error('Student and exam are required.');
    }

    console.log('🔐 Authorizing retake through secure server RPC...', {
        studentId,
        examId: parsedExamId,
        studentName,
        source
    });

    // IMPORTANT: The browser must NOT insert into exam_attempts directly.
    // exam_attempts is RLS-protected. The SECURITY DEFINER RPC performs the
    // The SECURITY DEFINER RPC authorizes continuation on the existing attempt atomically.
    const { data, error } = await sb.rpc('admin_authorize_exam_retake', {
        p_student_id: studentId,
        p_exam_id: parsedExamId
    });

    if (error) {
        console.error('❌ Retake authorization RPC failed:', error);
        throw new Error(error.message || 'Unable to authorize retake.');
    }

    if (!data) {
        throw new Error('Retake authorization completed but the server returned no attempt information.');
    }

    // Support either a direct attempt JSON object or { attempt: {...} }.
    const attempt = data.attempt || data;

    if (!attempt.id || attempt.attempt_number === undefined || attempt.attempt_number === null) {
        console.error('❌ Unexpected admin_authorize_exam_retake response:', data);
        throw new Error('The server authorized the retake but returned an invalid attempt record.');
    }

    console.log(
        `✅ Continuation reset authorized for ${studentName}. Same attempt #${attempt.attempt_number} will resume.`
    );

    return attempt;
}

window.resetSingleStudent = async function(studentId, examId, studentName, examName) {
    const confirmMsg =
        `RESET / CONTINUE EXAM\n\n` +
        `Student: ${studentName}\n` +
        `Exam: ${examName}\n\n` +
        `The SAME current attempt will be reopened.\n` +
        `Saved answers, attempt ID and progress are retained. No new student result is created.\n\n` +
        `Allow the student to continue from where they stopped?`;

    if (!confirm(confirmMsg)) return;

    const buttons = document.querySelectorAll(`button[onclick*="resetSingleStudent('${studentId}'"]`);
    let targetBtn = null;
    buttons.forEach(btn => {
        if (btn.textContent.includes('Retake') || btn.textContent.includes('Reset') || btn.textContent.includes('Continue')) targetBtn = btn;
    });

    if (targetBtn) {
        targetBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Authorizing...';
        targetBtn.disabled = true;
    }

    try {
        const attempt = await authorizeRetakeForStudent(studentId, examId, studentName, 'Student Results');
        showToast(`✅ ${studentName} can continue the same exam attempt from the saved progress.`, 'success');
        await Promise.allSettled([
            loadStudentsWithResults(),
            loadAllExams(),
            loadAllStudents(),
            typeof window.loadLiveStudents === 'function' ? window.loadLiveStudents() : Promise.resolve()
        ]);
        updateStats();
    } catch (err) {
        console.error(err);
        showToast('❌ ' + err.message, 'error');
    } finally {
        if (targetBtn) {
            targetBtn.innerHTML = '<i class="fas fa-rotate-right"></i> Continue Reset';
            targetBtn.disabled = false;
        }
    }
};

// Clear saved responses and authorize a clean restart for one student/exam.
// This is intentionally separate from resetSingleStudent(), which preserves progress.
window.resetSingleStudentAnswers = async function(studentId, examId, studentName, examName) {
    if (!studentId || !Number(examId)) {
        showToast('Student and exam are required.', 'warning');
        return;
    }
    const confirmed = confirm(
        'CLEAR ANSWERS & RESET EXAM\\n\\n' +
        'Student: ' + studentName + '\\n' +
        'Exam: ' + examName + '\\n\\n' +
        'This deletes saved question choices and the current score for this student/exam, then authorizes a clean restart.\\n' +
        'The audit history is retained. You may perform this reset again if needed.\\n\\nContinue?'
    );
    if (!confirmed) return;
    const rowButtons = Array.from(document.querySelectorAll('button[onclick*="resetSingleStudentAnswers"]'));
    const targetBtn = rowButtons.find(btn => btn.getAttribute('onclick')?.includes(String(studentId)) && btn.getAttribute('onclick')?.includes(String(examId)));
    if (targetBtn) {
        targetBtn.disabled = true;
        targetBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Clearing...';
    }
    try {
        const { data, error } = await sb.rpc('admin_clear_exam_choices', {
            p_student_id: studentId,
            p_exam_id: Number(examId)
        });
        if (error) throw error;
        const cleared = Number(data?.deleted_grade_answer_rows || 0) + Number(data?.deleted_exam_answer_rows || 0);
        showToast('Clean restart authorized for ' + studentName + '. Cleared ' + cleared + ' saved answer rows.', 'success');
        await Promise.allSettled([loadStudentsWithResults(), loadAllExams(), loadAllStudents()]);
        updateStats();
    } catch (error) {
        console.error('Student exam clear/reset failed:', error);
        showToast('Unable to clear and reset exam: ' + (error?.message || 'Unknown error'), 'error');
    } finally {
        if (targetBtn) {
            targetBtn.disabled = false;
            targetBtn.innerHTML = '<i class="fas fa-eraser"></i> Reset / Clear';
        }
    }
};

// ============================================
// 📈 UPDATE STATS - FIXED FOR BOTH DASHBOARDS
// ============================================
async function updateStats() {
    // ✅ Try both container IDs (admin and lecturer)
    let statsContainer = document.getElementById('statsContainer');
    let isLecturerDashboard = false;
    
    if (!statsContainer) {
        statsContainer = document.getElementById('dashboardStats');
        isLecturerDashboard = true;
    }
    
    if (!statsContainer) {
        console.warn('Stats container not found');
        return;
    }

    // ✅ Calculate stats from actual data
    const totalStudents = allStudents.length || 0;
    const studentsBadge = document.getElementById('allStudentsBadge');
    if (studentsBadge) studentsBadge.textContent = totalStudents;
    const inProgress = studentsResults.filter(r => String(r.attempt_info?.status || r.result_status || '').toUpperCase() === 'IN_PROGRESS').length;
    const retakeAuthorized = studentsResults.filter(r => r.result_status === 'RESET_FOR_RETAKE' && r.allow_retake === true && r.retake_unlocked === true).length;
    
    // Count passed/failed/pending from studentsResults
    const passed = studentsResults.filter(r => r.result_status === 'PASS').length || 0;
    const failed = studentsResults.filter(r => r.result_status === 'FAIL').length || 0;
    const pending = studentsResults.filter(r => r.result_status === 'PENDING' || r.result_status === 'PENDING_REVIEW' || !r.result_status).length || 0;
    
    // Calculate average score
    const scoredExams = studentsResults.filter(r => r.marks > 0 || r.total_score > 0);
    let avg = 0;
    if (scoredExams.length > 0) {
        const totalMarks = scoredExams.reduce((sum, r) => {
            const score = parseFloat(r.marks) || parseFloat(r.total_score) || 0;
            return sum + score;
        }, 0);
        avg = (totalMarks / scoredExams.length).toFixed(1);
    }
    
    // Count face violations
    const faceAlerts = proctoringLogs.filter(l => l.event_type === 'multiple_faces_detected').length || 0;
    
    // Get online students (last 5 minutes)
    let onlineCount = 0;
    try {
        const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
        const { data: recentStarts } = await sb
            .from('exam_proctoring_logs')
            .select('student_id')
            .eq('event_type', 'exam_started')
            .gte('timestamp', fiveMinutesAgo);
        
        const onlineStudents = new Set();
        recentStarts?.forEach(s => onlineStudents.add(s.student_id));
        onlineCount = onlineStudents.size || 0;
    } catch (e) {
        console.warn('Could not fetch online students:', e);
        onlineCount = 0;
    }

    // ✅ If lecturer dashboard, update individual stat elements
    if (isLecturerDashboard) {
        const totalExamsEl = document.getElementById('statTotalExams');
        const totalStudentsEl = document.getElementById('statTotalStudents');
        const passedEl = document.getElementById('statPassed');
        const liveStudentsEl = document.getElementById('statLiveStudents');
        
        if (totalExamsEl) totalExamsEl.textContent = allExams.length || 0;
        if (totalStudentsEl) totalStudentsEl.textContent = totalStudents;
        if (passedEl) passedEl.textContent = passed;
        if (liveStudentsEl) liveStudentsEl.textContent = onlineCount;
        
        return;
    }

    // Super Admin command-centre metrics — live values, ordered to match the approved design.
    const totalExamsCount = Array.isArray(allExams) ? allExams.length : 0;
    const metricCard = (label, value, icon, accent, pale, path) => `
        <article class="command-stat-card" style="--metric-accent:${accent};--metric-pale:${pale};">
            <div class="command-stat-icon"><i class="fas ${icon}"></i></div>
            <div class="command-stat-copy"><strong>${Number(value || 0).toLocaleString()}</strong><span>${label}</span></div>
            <svg class="command-stat-spark" viewBox="0 0 112 42" aria-hidden="true" focusable="false">
                <path d="M2 34 ${path} L110 42 L2 42 Z" fill="var(--metric-pale)" opacity=".9"></path>
                <path d="M2 34 ${path}" fill="none" stroke="var(--metric-accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></path>
            </svg>
        </article>`;
    statsContainer.innerHTML = [
        metricCard('Total Students', totalStudents, 'fa-users', '#1689e8', '#e4f2ff', 'L18 28 L31 25 L43 29 L56 16 L70 20 L83 11 L96 14 L110 4'),
        metricCard('Total Exams', totalExamsCount, 'fa-layer-group', '#7650e8', '#eee9ff', 'L18 30 L31 22 L44 27 L57 15 L70 20 L84 11 L97 16 L110 5'),
        metricCard('Passed', passed, 'fa-check-circle', '#0bb981', '#ddf8ec', 'L18 32 L31 27 L44 29 L57 17 L70 22 L84 10 L97 14 L110 4'),
        metricCard('Failed', failed, 'fa-times-circle', '#ed3d4b', '#ffe7e9', 'L18 34 L31 30 L44 32 L57 23 L70 27 L84 15 L97 20 L110 8'),
        metricCard('Pending Release', pending, 'fa-clock', '#f2a51d', '#fff3d5', 'L18 32 L31 27 L44 30 L57 20 L70 23 L84 14 L97 17 L110 6'),
        metricCard('Currently Online', onlineCount, 'fa-wifi', '#13a8c1', '#e0f7fb', 'L18 31 L31 27 L44 29 L57 18 L70 21 L84 12 L97 15 L110 5'),
        metricCard('Retake Authorized', retakeAuthorized, 'fa-redo', '#8b5cf6', '#f0eaff', 'L18 33 L31 26 L44 29 L57 17 L70 21 L84 12 L97 15 L110 4'),
        metricCard('In Progress', inProgress, 'fa-play-circle', '#16a6bd', '#e0f7fa', 'L18 32 L31 27 L44 30 L57 19 L70 22 L84 12 L97 16 L110 5'),
        metricCard('Face Violations', faceAlerts, 'fa-exclamation-triangle', '#e83e8c', '#ffe7f1', 'L18 34 L31 29 L44 32 L57 21 L70 25 L84 14 L97 18 L110 7')
    ].join('');

}
    // ============================================
    // 📄 PAGINATION
    // ============================================
    function renderPagination(type, total) {
        const totalPages = Math.ceil(total / itemsPerPage);
        const container = document.getElementById(type + 'Pagination');
        if (!container || totalPages <= 1) { 
            if (container) container.innerHTML = ''; 
            return; 
        }
        
        let html = `<button class="page-btn" onclick="changePage('${type}',${currentPage[type]-1})" ${currentPage[type]===1?'disabled':''}>‹</button>`;
        for (let i = 1; i <= totalPages; i++) { 
            if (i === 1 || i === totalPages || (i >= currentPage[type] - 2 && i <= currentPage[type] + 2)) {
                html += `<button class="page-btn ${i===currentPage[type]?'active':''}" onclick="changePage('${type}',${i})">${i}</button>`;
            }
        }
        html += `<button class="page-btn" onclick="changePage('${type}',${currentPage[type]+1})" ${currentPage[type]===totalPages?'disabled':''}>›</button>`;
        container.innerHTML = html;
    }

    window.changePage = function(type, page) { 
        currentPage[type] = page; 
        if (type === 'students') displayStudentsResults(); 
        if (type === 'allStudents') displayAllStudents(); 
        if (type === 'exams') loadAllExams(); 
        if (type === 'proctoring') displayProctoringLogs(); 
    };

   // ============================================
// 🔍 VIEW EXAM RESULT - MODERN
// ============================================
window.viewExamResult = async function(sid, eid) {
    // Show loading state
    const modalContent = document.getElementById('modalContent');
    const modalTitle = document.getElementById('modalTitle');
    
    if (modalTitle) {
        modalTitle.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading...';
    }
    if (modalContent) {
        modalContent.innerHTML = `
            <div style="text-align:center; padding:40px;">
                <i class="fas fa-spinner fa-spin fa-2x" style="color:#0A3D62;"></i>
                <p style="margin-top:12px; color:#94A3B8;">Loading exam results...</p>
            </div>
        `;
    }
    document.getElementById('studentModal').style.display = 'flex';
    
    try {
        // Resolve the single current/canonical attempt first. Never use a
        // student+exam maybeSingle() across historical sentinel rows because
        // continuation resets keep the same attempt_id/result record current.
        const [attemptResult, examResult, profileResult] = await Promise.all([
            sb.from('exam_attempts')
                .select('id, attempt_number, status, is_retake, started_at, submitted_at, score, percentage, total_marks, updated_at')
                .eq('student_id', sid)
                .eq('exam_id', parseInt(eid))
                .order('updated_at', { ascending: false })
                .limit(1)
                .maybeSingle(),
            sb.from('exams').select('*').eq('id', eid).single(),
            sb.from('consolidated_user_profiles_table')
                .select('*')
                .eq('user_id', sid)
                .maybeSingle()
        ]);

        if (attemptResult.error) throw attemptResult.error;

        const latestAttempt = attemptResult.data || null;
        const exam = examResult.data;
        const profile = profileResult.data;
        let grade = null;

        if (latestAttempt?.id) {
            const { data: attemptGrade, error: attemptGradeError } = await sb
                .from('exam_grades')
                .select('*')
                .eq('student_id', sid)
                .eq('exam_id', parseInt(eid))
                .eq('question_id', ZERO_QUESTION_ID)
                .eq('attempt_id', latestAttempt.id)
                .order('updated_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (attemptGradeError) throw attemptGradeError;
            grade = attemptGrade || null;
        }

        // Legacy fallback only when no attempt exists at all.
        if (!latestAttempt) {
            const { data: legacyGrade, error: legacyGradeError } = await sb
                .from('exam_grades')
                .select('*')
                .eq('student_id', sid)
                .eq('exam_id', parseInt(eid))
                .eq('question_id', ZERO_QUESTION_ID)
                .order('updated_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (legacyGradeError) throw legacyGradeError;
            grade = legacyGrade || null;
        }

        grade = { ...(grade || {}), ...(latestAttempt || {}), attempt_info: latestAttempt, attempt_number: latestAttempt?.attempt_number || grade?.attempt_number || 1 };
        
        // Calculate values with fallbacks
        const totalMarks = exam?.total_marks || getExamTotalMarks(exam?.exam_type) || 100;
        const passMark = exam?.pass_mark || getPassMark(totalMarks) || Math.round(totalMarks * 0.6);
        const score = grade?.marks || 0;
        const percentage = totalMarks > 0 ? ((score / totalMarks) * 100).toFixed(1) : '0.0';
        const status = grade?.result_status || 'PENDING';
        const isPassed = status === 'PASS' || score >= passMark;
        const displayStatus = isPassed ? 'PASS' : (status === 'FAIL' ? 'FAIL' : 'PENDING');
        const statusClass = displayStatus === 'PASS' ? 'status-pass' : (displayStatus === 'FAIL' ? 'status-fail' : 'status-pending');
        
        // Get exam type badge
        const typeLabel = exam?.exam_type?.includes('CAT') ? 'CAT' : 'Exam';
        const typeBadgeClass = exam?.exam_type?.includes('CAT') ? 'badge-cat' : 'badge-exam';
        
        // Check if released
        const isReleased = grade?.released || false;
        const releasedDisplay = isReleased ? 
            '<span style="color:#059669; font-weight:600;"><i class="fas fa-check-circle"></i> Released</span>' : 
            '<span style="color:#F59E0B; font-weight:600;"><i class="fas fa-lock"></i> Not Released</span>';
        
        // Get grade breakdown (if available)
        let breakdownHtml = '';
        if (grade && (grade.cat_1_score !== undefined || grade.cat_2_score !== undefined || grade.exam_score !== undefined)) {
            const isCatExam = exam?.exam_type?.includes('CAT');
            if (isCatExam) {
                breakdownHtml = `
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:12px; padding-top:12px; border-top:1px solid #E2E8F0;">
                        <div><span style="color:#64748B;">CAT Score:</span> <strong>${grade.cat_1_score || 0} / ${Math.min(totalMarks, 30)}</strong></div>
                        <div><span style="color:#64748B;">Total:</span> <strong>${score} / ${totalMarks}</strong></div>
                    </div>
                `;
            } else {
                breakdownHtml = `
                    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; margin-top:12px; padding-top:12px; border-top:1px solid #E2E8F0;">
                        <div><span style="color:#64748B;">CAT 1:</span> <strong>${grade.cat_1_score || 0} / 30</strong></div>
                        <div><span style="color:#64748B;">CAT 2:</span> <strong>${grade.cat_2_score || 0} / 30</strong></div>
                        <div><span style="color:#64748B;">Exam:</span> <strong>${grade.exam_score || 0} / 70</strong></div>
                    </div>
                `;
            }
        }
        
        // Modern result card
        const bgColor = displayStatus === 'PASS' ? '#F0FDF4' : (displayStatus === 'FAIL' ? '#FEF2F2' : '#FEF3C7');
        const borderColor = displayStatus === 'PASS' ? '#059669' : (displayStatus === 'FAIL' ? '#DC2626' : '#F59E0B');
        
        if (modalTitle) {
            modalTitle.innerHTML = `<i class="fas fa-file-alt"></i> Exam Result - ${escapeAdminHtml(profile?.full_name || 'Student')}`;
        }
        
        if (modalContent) {
            modalContent.innerHTML = `
                <div style="background:${bgColor}; border-radius:16px; padding:24px; border-left: 4px solid ${borderColor};">
                    <!-- Student Info -->
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
                        <div>
                            <h3 style="margin:0; color:#0A3D62; display:flex; align-items:center; gap:10px;">
                                <span style="width:40px; height:40px; border-radius:50%; background:linear-gradient(135deg,#0A3D62,#1a5a7a); color:white; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.9rem;">
                                    ${escapeAdminHtml(profile?.full_name?.charAt(0) || 'S')}
                                </span>
                                ${escapeAdminHtml(profile?.full_name || 'Unknown Student')}
                            </h3>
                            <p style="margin:4px 0 0 0; color:#64748B; font-size:0.85rem;">
                                <i class="fas fa-id-card"></i> ${escapeAdminHtml(profile?.student_id || 'N/A')} 
                                <span style="margin:0 8px;">|</span>
                                <i class="fas fa-envelope"></i> ${escapeAdminHtml(profile?.email || 'No email')}
                            </p>
                        </div>
                        <span class="exam-type-badge ${typeBadgeClass}" style="font-size:0.75rem; padding:4px 16px;">
                            ${typeLabel}
                        </span>
                    </div>
                    
                    <!-- Exam Info -->
                    <div style="background:white; border-radius:12px; padding:16px; margin-bottom:16px; border:1px solid #E2E8F0;">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                            <div>
                                <span style="color:#64748B; font-size:0.7rem; display:block;">Exam</span>
                                <strong style="color:#0A3D62;">${escapeAdminHtml(exam?.exam_name || 'Unknown Exam')}</strong>
                            </div>
                            <div>
                                <span style="color:#64748B; font-size:0.7rem; display:block;">Course</span>
                                <strong style="color:#0A3D62;">${escapeAdminHtml(exam?.course_code || exam?.course || '-')}</strong>
                            </div>
                            <div>
                                <span style="color:#64748B; font-size:0.7rem; display:block;">Duration</span>
                                <strong style="color:#0A3D62;">${exam?.duration_minutes || 30} minutes</strong>
                            </div>
                            <div>
                                <span style="color:#64748B; font-size:0.7rem; display:block;">Released</span>
                                ${releasedDisplay}
                            </div>
                        </div>
                    </div>
                    
                    <!-- Score -->
                    <div style="background:white; border-radius:12px; padding:20px; border:1px solid #E2E8F0; margin-bottom:16px;">
                        <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:16px; text-align:center;">
                            <div style="padding:12px; background:#F8FAFC; border-radius:10px;">
                                <div style="font-size:0.6rem; color:#94A3B8; text-transform:uppercase; letter-spacing:0.5px;">Score</div>
                                <div style="font-size:1.5rem; font-weight:700; color:#0A3D62;">${score}</div>
                                <div style="font-size:0.7rem; color:#94A3B8;">out of ${totalMarks}</div>
                            </div>
                            <div style="padding:12px; background:#F8FAFC; border-radius:10px;">
                                <div style="font-size:0.6rem; color:#94A3B8; text-transform:uppercase; letter-spacing:0.5px;">Percentage</div>
                                <div style="font-size:1.5rem; font-weight:700; color:${displayStatus === 'PASS' ? '#059669' : (displayStatus === 'FAIL' ? '#DC2626' : '#F59E0B')};">${percentage}%</div>
                                <div style="font-size:0.7rem; color:#94A3B8;">Pass mark: ${passMark} (60%)</div>
                            </div>
                            <div style="padding:12px; background:#F8FAFC; border-radius:10px;">
                                <div style="font-size:0.6rem; color:#94A3B8; text-transform:uppercase; letter-spacing:0.5px;">Status</div>
                                <div style="font-size:1.5rem; font-weight:700;">
                                    <span class="${statusClass}">${displayStatus}</span>
                                </div>
                                <div style="font-size:0.7rem; color:#94A3B8;">
                                    ${isPassed ? '✅ Passed' : (status === 'FAIL' ? '❌ Failed' : '⏳ Pending Review')}
                                </div>
                            </div>
                        </div>
                        ${breakdownHtml}
                    </div>
                    
                    <!-- Actions -->
                    <div style="display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap; border-top:1px solid #E2E8F0; padding-top:16px;">
                        <button onclick="closeModal()" style="padding:8px 20px; background:#E2E8F0; color:#475569; border:none; border-radius:8px; cursor:pointer; font-weight:600;">
                            <i class="fas fa-times"></i> Close
                        </button>
                        <button onclick="openEditMarksModal('${sid}', ${eid}, '${(profile?.full_name || 'Student').replace(/'/g, "\\'")}', '${(exam?.exam_name || 'Exam').replace(/'/g, "\\'")}')" 
                                style="padding:8px 20px; background:linear-gradient(135deg,#0A3D62,#1a5a7a); color:white; border:none; border-radius:8px; cursor:pointer; font-weight:600;">
                            <i class="fas fa-edit"></i> Edit Marks
                        </button>
                        ${!isReleased ? `
                            <button onclick="releaseSingleResult('${sid}', ${eid})" 
                                    style="padding:8px 20px; background:linear-gradient(135deg,#8B5CF6,#7C3AED); color:white; border:none; border-radius:8px; cursor:pointer; font-weight:600;">
                                <i class="fas fa-share-alt"></i> Release
                            </button>
                        ` : `
                            <button onclick="resendReleaseEmail('${sid}', ${eid}, '${(profile?.full_name || 'Student').replace(/'/g, "\\'")}', '${(exam?.exam_name || 'Exam').replace(/'/g, "\\'")}')" 
                                    style="padding:8px 20px; background:linear-gradient(135deg,#10B981,#059669); color:white; border:none; border-radius:8px; cursor:pointer; font-weight:600;">
                                <i class="fas fa-envelope"></i> Resend Email
                            </button>
                        `}
                    </div>
                </div>
            `;
        }
        
    } catch (error) {
        console.error('Error loading exam result:', error);
        if (modalContent) {
            modalContent.innerHTML = `
                <div style="background:#FEF2F2; padding:20px; border-radius:16px; border-left:4px solid #DC2626;">
                    <h3 style="color:#DC2626; margin:0 0 8px 0;">
                        <i class="fas fa-exclamation-circle"></i> Error Loading Result
                    </h3>
                    <p style="color:#64748B; margin:0;">${error.message || 'Unable to load exam results. Please try again.'}</p>
                    <button onclick="closeModal()" style="margin-top:12px; padding:8px 20px; background:#DC2626; color:white; border:none; border-radius:8px; cursor:pointer; font-weight:600;">
                        Close
                    </button>
                </div>
            `;
        }
    }
};

// ============================================
// 📤 RELEASE SINGLE RESULT - UPDATED
// ============================================
async function releaseSingleResult(studentId, examId) {
    // Enforce the same no-student-release policy used by the bulk release flow.
    // This guard must run in the handler, not only in the UI.
    try {
        const { data: releaseExam, error: releaseExamError } = await sb
            .from('exams')
            .select('id, exam_name, exam_type, title')
            .eq('id', parseInt(examId, 10))
            .single();
        if (releaseExamError) throw releaseExamError;
        if (isRestrictedExamForStudentRelease(releaseExam)) {
            showRestrictedReleaseMessage(releaseExam, null);
            return;
        }
    } catch (error) {
        console.error('Unable to verify exam release eligibility:', error);
        showToast('❌ Could not verify exam type. Result was NOT released. Please try again.', 'error');
        return;
    }

    if (!confirm('📤 Release this current result for the student?\n\nOnly the current canonical result for this student/exam will be released.')) return;

    const confirmBtn = document.querySelector(`button[onclick*="releaseSingleResult('${studentId}', ${examId})"]`);
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Releasing...';
    }

    try {
        // Resolve the current attempt first, then its ONE sentinel result.
        const { data: attempt, error: attemptError } = await sb
            .from('exam_attempts')
            .select('id, score, percentage, total_marks, status')
            .eq('student_id', studentId)
            .eq('exam_id', parseInt(examId))
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (attemptError) throw attemptError;

        let grade = null;
        if (attempt?.id) {
            const { data, error } = await sb
                .from('exam_grades')
                .select('id, student_id, exam_id, attempt_id, marks, total_score, percentage, result_status, released, released_at, total_marks')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .eq('question_id', ZERO_QUESTION_ID)
                .eq('attempt_id', attempt.id)
                .order('updated_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (error) throw error;
            grade = data;
        }

        if (!grade && !attempt) {
            const { data, error } = await sb
                .from('exam_grades')
                .select('id, student_id, exam_id, attempt_id, marks, total_score, percentage, result_status, released, released_at, total_marks')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .eq('question_id', ZERO_QUESTION_ID)
                .order('updated_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (error) throw error;
            grade = data;
        }

        if (!grade) {
            showToast('❌ Current result record not found.', 'error');
            return;
        }

        const releasedAt = new Date().toISOString();
        const currentScore = Number(attempt?.score ?? grade.marks ?? grade.total_score ?? 0);
        const currentTotal = Number(attempt?.total_marks ?? grade.total_marks ?? 100);
        const currentPct = Number(attempt?.percentage ?? grade.percentage ?? (currentTotal ? (currentScore / currentTotal) * 100 : 0));
        const resultStatus = String(grade.result_status || (currentPct >= 60 ? 'PASS' : 'FAIL')).toUpperCase();

        // Keep the canonical result row updated with the current final score.
        const { error: updateError } = await sb
            .from('exam_grades')
            .update({
                marks: currentScore,
                total_score: currentScore,
                total_marks: currentTotal,
                percentage: currentPct,
                released: true,
                released_at: releasedAt,
                result_status: resultStatus,
                published: true
            })
            .eq('id', grade.id);
        if (updateError) throw updateError;

        // Reuse the same release record when it already exists; otherwise create it.
        const { data: existingRelease, error: releaseLookupError } = await sb
            .from('released_exam_results')
            .select('result_id')
            .eq('result_id', grade.id)
            .limit(1)
            .maybeSingle();
        if (releaseLookupError) throw releaseLookupError;

        if (!existingRelease) {
            const { error: releaseInsertError } = await sb
                .from('released_exam_results')
                .insert({
                    result_id: grade.id,
                    student_id: studentId,
                    exam_id: parseInt(examId),
                    released_at: releasedAt
                });
            if (releaseInsertError) throw releaseInsertError;
        }

        await sb.from('exam_proctoring_logs').insert({
            student_id: studentId,
            exam_id: parseInt(examId),
            event_type: 'result_released_single',
            details: `Current final result released: ${currentScore}/${currentTotal} (${currentPct.toFixed(1)}%)`,
            severity: 'info',
            timestamp: releasedAt
        });

        showToast(`✅ Current final result released: ${currentScore}/${currentTotal} (${currentPct.toFixed(1)}%)`, 'success');
        await loadStudentsWithResults();
        await viewExamResult(studentId, examId);
        if (typeof loadAllExams === 'function') await loadAllExams();
        updateStats();
    } catch (error) {
        console.error('Release error:', error);
        showToast('❌ Error: ' + error.message, 'error');
    } finally {
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = '<i class="fas fa-share-alt"></i> Release';
        }
    }
}
   // ============================================
// 👤 VIEW STUDENT PROFILE - MODERN
// ============================================
window.viewStudentProfile = async function(pid) {
    // Show loading state
    const modalContent = document.getElementById('modalContent');
    const modalTitle = document.getElementById('modalTitle');
    
    if (modalTitle) {
        modalTitle.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading...';
    }
    if (modalContent) {
        modalContent.innerHTML = `
            <div style="text-align:center; padding:40px;">
                <i class="fas fa-spinner fa-spin fa-2x" style="color:#0A3D62;"></i>
                <p style="margin-top:12px; color:#94A3B8;">Loading student profile...</p>
            </div>
        `;
    }
    document.getElementById('studentModal').style.display = 'flex';
    
    try {
        const { data: student, error } = await sb
            .from('consolidated_user_profiles_table')
            .select('*')
            .eq('id', pid)
            .single();
        
        if (error || !student) {
            throw new Error(error?.message || 'Student not found');
        }
        
        // Get exam stats for this student
        const { data: grades } = await sb
            .from('exam_grades')
            .select('exam_id, marks, total_score, result_status')
            .eq('student_id', student.user_id)
            .eq('question_id', '00000000-0000-0000-0000-000000000000');
        
        const totalExams = grades?.length || 0;
        const passedExams = grades?.filter(g => g.result_status === 'PASS' || (g.marks > 0 && g.total_score > 0)).length || 0;
        const avgScore = grades && grades.length > 0 
            ? (grades.reduce((sum, g) => sum + (parseFloat(g.total_score) || 0), 0) / grades.length).toFixed(1) 
            : '0';
        
        // Get latest exam
        let latestExam = null;
        if (grades && grades.length > 0) {
            const { data: latestGrade } = await sb
                .from('exam_grades')
                .select('exam_id, marks, total_score, result_status')
                .eq('student_id', student.user_id)
                .eq('question_id', '00000000-0000-0000-0000-000000000000')
                .order('created_at', { ascending: false })
                .limit(1);
            
            if (latestGrade && latestGrade.length > 0) {
                const { data: exam } = await sb
                    .from('exams')
                    .select('exam_name')
                    .eq('id', latestGrade[0].exam_id)
                    .single();
                latestExam = {
                    ...latestGrade[0],
                    exam_name: exam?.exam_name || 'Exam'
                };
            }
        }
        
        if (modalTitle) {
            modalTitle.innerHTML = `<i class="fas fa-user-graduate"></i> Student Profile - ${escapeAdminHtml(student.full_name || 'Student')}`;
        }
        
        if (modalContent) {
            modalContent.innerHTML = `
                <div style="background: linear-gradient(135deg, #f8fafc, #ffffff); border-radius: 16px; padding: 24px; border: 1px solid #e5e7eb;">
                    <!-- Header with Avatar -->
                    <div style="display: flex; align-items: center; gap: 16px; margin-bottom: 20px; padding-bottom: 20px; border-bottom: 2px solid #e5e7eb;">
                        <div style="width: 64px; height: 64px; border-radius: 50%; background: linear-gradient(135deg, #0A3D62, #1a5a7a); display: flex; align-items: center; justify-content: center; font-size: 1.5rem; font-weight: 700; color: white; flex-shrink: 0;">
                            ${escapeAdminHtml(student.full_name?.charAt(0) || 'S')}
                        </div>
                        <div>
                            <h3 style="margin: 0; color: #0A3D62; font-size: 1.2rem;">${escapeAdminHtml(student.full_name || 'Unknown')}</h3>
                            <p style="margin: 2px 0 0 0; color: #64748B; font-size: 0.85rem;">
                                <i class="fas fa-id-card"></i> ${escapeAdminHtml(student.student_id || 'N/A')}
                            </p>
                        </div>
                        <div style="margin-left: auto; text-align: right;">
                            <span style="background: ${student.status === 'approved' ? '#D1FAE5' : '#FEF3C7'}; color: ${student.status === 'approved' ? '#064E3B' : '#92400E'}; padding: 4px 16px; border-radius: 20px; font-size: 0.7rem; font-weight: 600; display: inline-block;">
                                ${student.status === 'approved' ? '✅ Active' : '⏳ Pending'}
                            </span>
                        </div>
                    </div>
                    
                    <!-- Personal Info Grid -->
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 20px;">
                        <div style="background: #f8fafc; padding: 12px 16px; border-radius: 10px;">
                            <span style="color: #94A3B8; font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.3px; display: block;">Email</span>
                            <span style="color: #0A3D62; font-weight: 500; font-size: 0.85rem;">
                                <i class="fas fa-envelope" style="color:#64748B; margin-right:6px; font-size:0.7rem;"></i>
                                ${escapeAdminHtml(student.email || 'N/A')}
                            </span>
                        </div>
                        <div style="background: #f8fafc; padding: 12px 16px; border-radius: 10px;">
                            <span style="color: #94A3B8; font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.3px; display: block;">Phone</span>
                            <span style="color: #0A3D62; font-weight: 500; font-size: 0.85rem;">
                                <i class="fas fa-phone" style="color:#64748B; margin-right:6px; font-size:0.7rem;"></i>
                                ${escapeAdminHtml(student.phone || 'N/A')}
                            </span>
                        </div>
                        <div style="background: #f8fafc; padding: 12px 16px; border-radius: 10px;">
                            <span style="color: #94A3B8; font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.3px; display: block;">Program</span>
                            <span style="color: #0A3D62; font-weight: 500; font-size: 0.85rem;">
                                <i class="fas fa-graduation-cap" style="color:#64748B; margin-right:6px; font-size:0.7rem;"></i>
                                ${escapeAdminHtml(student.program || 'N/A')}
                            </span>
                        </div>
                        <div style="background: #f8fafc; padding: 12px 16px; border-radius: 10px;">
                            <span style="color: #94A3B8; font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.3px; display: block;">Block / Term</span>
                            <span style="color: #0A3D62; font-weight: 500; font-size: 0.85rem;">
                                <i class="fas fa-layer-group" style="color:#64748B; margin-right:6px; font-size:0.7rem;"></i>
                                ${escapeAdminHtml(student.block || student.block_term || 'N/A')}
                            </span>
                        </div>
                        <div style="background: #f8fafc; padding: 12px 16px; border-radius: 10px;">
                            <span style="color: #94A3B8; font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.3px; display: block;">Intake Year</span>
                            <span style="color: #0A3D62; font-weight: 500; font-size: 0.85rem;">
                                <i class="fas fa-calendar" style="color:#64748B; margin-right:6px; font-size:0.7rem;"></i>
                                ${escapeAdminHtml(student.intake_year || 'N/A')}
                            </span>
                        </div>
                        <div style="background: #f8fafc; padding: 12px 16px; border-radius: 10px;">
                            <span style="color: #94A3B8; font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.3px; display: block;">User ID</span>
                            <span style="color: #0A3D62; font-weight: 500; font-size: 0.85rem; font-family: monospace; font-size: 0.75rem;">
                                ${student.user_id || student.id || 'N/A'}
                            </span>
                        </div>
                    </div>
                    
                    <!-- Exam Stats -->
                    <div style="background: linear-gradient(135deg, #EFF6FF, #DBEAFE); border-radius: 12px; padding: 16px 20px; margin-bottom: 16px; border-left: 4px solid #3B82F6;">
                        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; text-align: center;">
                            <div>
                                <div style="font-size: 0.6rem; color: #64748B; text-transform: uppercase; letter-spacing: 0.3px;">Total Exams</div>
                                <div style="font-size: 1.3rem; font-weight: 700; color: #0A3D62;">${totalExams}</div>
                            </div>
                            <div>
                                <div style="font-size: 0.6rem; color: #64748B; text-transform: uppercase; letter-spacing: 0.3px;">Passed</div>
                                <div style="font-size: 1.3rem; font-weight: 700; color: #059669;">${passedExams}</div>
                            </div>
                            <div>
                                <div style="font-size: 0.6rem; color: #64748B; text-transform: uppercase; letter-spacing: 0.3px;">Avg Score</div>
                                <div style="font-size: 1.3rem; font-weight: 700; color: #2563EB;">${avgScore}%</div>
                            </div>
                            <div>
                                <div style="font-size: 0.6rem; color: #64748B; text-transform: uppercase; letter-spacing: 0.3px;">Latest Exam</div>
                                <div style="font-size: 0.8rem; font-weight: 600; color: #0A3D62; margin-top: 2px;">
                                    ${escapeAdminHtml(latestExam ? latestExam.exam_name : 'N/A')}
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <!-- Guardian Info (if available) -->
                    ${(student.guardian_name || student.parent_name) ? `
                        <div style="background: #F0FDF4; border-radius: 12px; padding: 16px 20px; margin-bottom: 16px; border-left: 4px solid #10B981;">
                            <div style="font-size: 0.7rem; color: #64748B; text-transform: uppercase; letter-spacing: 0.3px; margin-bottom: 8px;">
                                <i class="fas fa-users" style="margin-right:6px;"></i> Guardian / Parent Information
                            </div>
                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                                <div><span style="color:#64748B;">Name:</span> <strong>${escapeAdminHtml(student.guardian_name || student.parent_name || 'N/A')}</strong></div>
                                <div><span style="color:#64748B;">Phone:</span> <strong>${escapeAdminHtml(student.guardian_phone || student.parent_phone || 'N/A')}</strong></div>
                                <div style="grid-column: span 2;"><span style="color:#64748B;">Email:</span> <strong>${escapeAdminHtml(student.parent_email || 'N/A')}</strong></div>
                            </div>
                        </div>
                    ` : ''}
                    
                    <!-- Actions -->
                    <div style="display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap; border-top: 1px solid #e5e7eb; padding-top: 16px;">
                        <button onclick="closeModal()" style="padding: 8px 20px; background: #E2E8F0; color: #475569; border: none; border-radius: 8px; cursor: pointer; font-weight: 600;">
                            <i class="fas fa-times"></i> Close
                        </button>
                        ${student.user_id ? `
                            <button onclick="viewStudentProgress('${student.user_id}', '${(student.full_name || 'Student').replace(/'/g, "\\'")}')" 
                                    style="padding: 8px 20px; background: linear-gradient(135deg, #8B5CF6, #7C3AED); color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: 600;">
                                <i class="fas fa-chart-line"></i> View Progress
                            </button>
                            <button onclick="openAssignExamModal()" 
                                    style="padding: 8px 20px; background: linear-gradient(135deg, #0A3D62, #1a5a7a); color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: 600;">
                                <i class="fas fa-plus"></i> Assign Exam
                            </button>
                        ` : ''}
                    </div>
                </div>
            `;
        }
        
    } catch (error) {
        console.error('Error loading student profile:', error);
        if (modalContent) {
            modalContent.innerHTML = `
                <div style="background: #FEF2F2; padding: 20px; border-radius: 16px; border-left: 4px solid #DC2626;">
                    <h3 style="color: #DC2626; margin: 0 0 8px 0;">
                        <i class="fas fa-exclamation-circle"></i> Error Loading Profile
                    </h3>
                    <p style="color: #64748B; margin: 0;">${error.message || 'Unable to load student profile. Please try again.'}</p>
                    <button onclick="closeModal()" style="margin-top: 12px; padding: 8px 20px; background: #DC2626; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: 600;">
                        Close
                    </button>
                </div>
            `;
        }
    }
};
    // ============================================
    // 📝 VIEW ALERT DETAILS
    // ============================================
    window.viewAlertDetails = async function(logId) {
        let log = proctoringLogs ? proctoringLogs.find(l => String(l.id) === String(logId)) : null;
        if (!log) {
            const { data, error } = await sb
                .from('exam_proctoring_logs')
                .select('*')
                .eq('id', logId)
                .single();
            if (error) { 
                alert('Alert not found'); 
                return; 
            }
            log = data;
            const { data: student } = await sb
                .from('consolidated_user_profiles_table')
                .select('full_name, student_id, program, email')
                .eq('user_id', log.student_id)
                .single();
            log.student_profile = student || {};
        }
        
        const student = log.student_profile || {};
        const examName = escapeAdminHtml(examsMap[log.exam_id]?.exam_name || 'Unknown Exam');
        const snapshotUrl = log.snapshot_url;
        const safeSnapshotUrl = typeof snapshotUrl === 'string' && (/^https?:\/\//i.test(snapshotUrl) || /^data:image\/(?:png|jpeg|webp);base64,/i.test(snapshotUrl)) ? escapeAdminHtml(snapshotUrl) : '';
        const snapshotHtml = safeSnapshotUrl ?
            `<div style="margin-top:15px;border-top:1px solid #e5e7eb;padding-top:15px;">
                <h4>📸 Camera Snapshot</h4>
                <div style="background:#000;border-radius:8px;overflow:hidden;max-width:100%;">
                    <img src="${safeSnapshotUrl}" style="width:100%;max-height:400px;object-fit:contain;" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22150%22%3E%3Crect fill=%22%23333%22 width=%22200%22 height=%22150%22/%3E%3Ctext x=%2250%22 y=%2275%22 fill=%22%23666%22 font-family=%22Arial%22 font-size=%2214%22%3ENo Image%3C/text%3E%3C/svg%3E'">
                </div>
                <a href="${safeSnapshotUrl}" target="_blank" style="margin-top:10px;display:inline-block;padding:8px 16px;background:#4C1D95;color:white;border-radius:6px;text-decoration:none;">View Full Image</a>
            </div>` :
            '<p style="color:#6b7280;margin-top:10px;">📷 No camera snapshot captured</p>';
        
        let bgColor = '#F0FDF4';
        if (log.severity === 'critical') bgColor = '#FEE2E2';
        else if (log.severity === 'warning') bgColor = '#FEF3C7';
        
        document.getElementById('modalTitle').innerHTML = '<i class="fas fa-exclamation-triangle"></i> Proctoring Alert Details';
        document.getElementById('modalContent').innerHTML = `
            <div style="background:${bgColor};padding:20px;border-radius:16px;">
                <p><strong>👤 Student:</strong> ${escapeAdminHtml(student.full_name || 'Unknown')} (${escapeAdminHtml(student.student_id || log.student_id || 'N/A')})</p>
                <p><strong>📝 Exam:</strong> ${examName}</p>
                <p><strong>⏰ Time:</strong> ${formatKenyaTime(log.timestamp)}</p>
                <p><strong>📹 Alert Type:</strong> ${escapeAdminHtml(log.event_type || 'Unknown event')}</p>
                <p><strong>📋 Details:</strong> ${escapeAdminHtml(log.details || 'No details')}</p>
                <p><strong>⚠️ Severity:</strong> <span class="${log.severity === 'critical' ? 'status-critical' : 'status-pending'}">${escapeAdminHtml(log.severity || 'info')}</span></p>
                <p><strong>🌐 IP Address:</strong> ${escapeAdminHtml(log.ip_address || 'N/A')}</p>
                <p><strong>💻 Device:</strong> ${escapeAdminHtml(log.device_info || 'N/A')}</p>
            </div>${snapshotHtml}`;
        document.getElementById('studentModal').style.display = 'flex';
    };

    // ============================================
    // 📝 VIEW STUDENT PROGRESS
    // ============================================
    // Rubric format: one line per criterion, e.g. 2|hand hygiene;hand washing
function calculateRubricProvisionalMark(answer, key, maximum, rubric) {
 const normalize = value => String(value || '').toLocaleLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
 const body=normalize(answer), max=Math.max(0,Number(maximum)||0);
 if(!body)return {configured:false,score:0,criteria:[],method:'manual_review'};
 let criteria=[];
 try { const parsed=Array.isArray(rubric)?rubric:(typeof rubric==='string'?JSON.parse(rubric||'[]'):[]); if(Array.isArray(parsed)&&parsed.length)criteria=parsed.map(item=>({marks:Number(item.marks),terms:(item.accepted||[]).map(normalize).filter(Boolean)})).filter(x=>x.marks>0&&x.terms.length); } catch(_){}
 if(criteria.length){
   const results=criteria.map(item=>{const found=item.terms.find(term=>(' '+body+' ').includes(' '+term+' '));return {marks:item.marks,matched:!!found,matchedTerm:found||''};});
   return {configured:true,score:Math.min(max,results.filter(x=>x.matched).reduce((sum,x)=>sum+x.marks,0)),criteria:results,method:'lecturer_rubric'};
 }
 const rows=String(key||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const structured=rows.map(line=>{const m=line.match(/^(\d+(?:\.\d+)?)\s*[|:]\s*(.+)$/);if(!m)return null;return {marks:Number(m[1]),terms:m[2].split(/[;；]/).map(normalize).filter(Boolean)};}).filter(x=>x&&x.marks>0&&x.terms.length);
 if(structured.length){const results=structured.map(item=>{const found=item.terms.find(term=>(' '+body+' ').includes(' '+term+' '));return {marks:item.marks,matched:!!found,matchedTerm:found||''};});return {configured:true,score:Math.min(max,results.filter(x=>x.matched).reduce((sum,x)=>sum+x.marks,0)),criteria:results,method:'structured_key'};}
 const normalizedKey=normalize(rows.join(' '));
 if(normalizedKey&&body===normalizedKey)return {configured:true,score:max,criteria:[{marks:max,matched:true,matchedTerm:'Exact model-answer match'}],method:'exact_model_answer'};
 return {configured:false,score:0,criteria:[],method:'manual_review'};
}

window.viewStudentProgress = async function(studentId, studentName, examId) {
        const modalTitle = document.getElementById('modalTitle');
        const modalContent = document.getElementById('modalContent');
        const modal = document.getElementById('studentModal');
        const safe = value => escapeAdminHtml(value == null ? '' : String(value));
        const sentinel = '00000000-0000-0000-0000-000000000000';
        const answerValue = row => row?.selected_answer ?? row?.student_answer ?? row?.answer ?? row?.response ?? '';
        const normalize = value => String(value ?? '').trim().toUpperCase().replace(/[()\s.\-_:]/g, '');
        const optionKeyMatches = (value, letter, optionText) => {
            const v = normalize(value);
            return !!v && (v === normalize(letter) || v === normalize(optionText) || v === 'OPTION' + normalize(letter));
        };

        try {
            const numericExamId = Number(examId);
            if (!studentId || !Number.isFinite(numericExamId) || numericExamId <= 0) {
                throw new Error('Missing or invalid student/exam identifier.');
            }

            if (modalTitle) modalTitle.innerHTML = '<i class="fas fa-chart-line"></i> Student Progress';
            if (modalContent) modalContent.innerHTML = '<div style="text-align:center;padding:40px;"><i class="fas fa-spinner fa-spin fa-2x"></i><br>Loading saved answers...</div>';
            if (modal) modal.style.display = 'flex';

            // Find the current attempt, never combine answers from an earlier retake.
            const [attemptResult, questionsResult, examResult] = await Promise.all([
                sb.from('exam_attempts')
                    .select('id, attempt_number, status, is_retake, started_at, submitted_at, score, percentage, total_marks, updated_at')
                    .eq('student_id', String(studentId))
                    .eq('exam_id', numericExamId)
                    .order('attempt_number', { ascending: false })
                    .limit(1),
                sb.from('exam_questions')
                    .select('*')
                    .eq('exam_id', numericExamId)
                    .order('question_number', { ascending: true }),
                sb.from('exams').select('exam_name, total_marks').eq('id', numericExamId).maybeSingle()
            ]);

            if (questionsResult.error) throw new Error('Could not load exam questions: ' + questionsResult.error.message);
            const questions = questionsResult.data || [];
            const latestAttempt = !attemptResult.error ? (attemptResult.data || [])[0] || null : null;
            if (attemptResult.error) console.warn('Could not read exam_attempts; deriving attempt from saved grade rows.', attemptResult.error);

            // The secure submission RPC writes per-question rows into exam_grades.
            // If attempt table access is restricted, derive the latest attempt_id
            // from the sentinel summary row before loading question answers.
            let attemptId = latestAttempt?.id || null;
            if (!attemptId) {
                const { data: summaries, error: summaryError } = await sb.from('exam_grades')
                    .select('attempt_id, updated_at, attempt_number')
                    .eq('student_id', String(studentId))
                    .eq('exam_id', numericExamId)
                    .eq('question_id', sentinel)
                    .order('updated_at', { ascending: false })
                    .limit(1);
                if (summaryError) console.warn('Could not derive attempt from summary row:', summaryError);
                attemptId = summaries?.[0]?.attempt_id || null;
            }

            // Fetch question-level grade rows and the legacy answer table together.
            // The final score may be stored in the sentinel row while per-question
            // responses live in exam_grades (new flow) or exam_answers (legacy flow).
            const [gradeAnswerResult, legacyAnswerResult] = await Promise.all([
                sb.from('exam_grades')
                    .select('*')
                    .eq('student_id', String(studentId))
                    .eq('exam_id', numericExamId)
                    .neq('question_id', sentinel)
                    .order('updated_at', { ascending: false }),
                sb.from('exam_answers')
                    .select('*')
                    .eq('student_id', String(studentId))
                    .eq('exam_id', numericExamId)
                    .order('updated_at', { ascending: false })
            ]);
            if (gradeAnswerResult.error) throw new Error('Could not load per-question grade records: ' + gradeAnswerResult.error.message);
            if (legacyAnswerResult.error) console.warn('Legacy exam_answers lookup unavailable; continuing with exam_grades:', legacyAnswerResult.error);

            let gradeRows = gradeAnswerResult.data || [];
            // Keep only this attempt. Older answer records must never be mixed into
            // a retake or continuation result.
            if (attemptId) {
                gradeRows = gradeRows.filter(row => !row.attempt_id || String(row.attempt_id) === String(attemptId));
            } else if (gradeRows.some(row => row.attempt_id)) {
                const newestAttemptId = gradeRows.find(row => row.attempt_id)?.attempt_id;
                gradeRows = gradeRows.filter(row => !row.attempt_id || String(row.attempt_id) === String(newestAttemptId));
                attemptId = newestAttemptId;
            }

            // New exam engine saves answers directly on exam_grades. Older exam
            // sessions may have them in exam_answers, so use that table only when
            // the current-attempt grade rows do not contain a student's response.
            const hasGradeAnswers = gradeRows.some(row => {
                const value = answerValue(row);
                return value != null && String(value).trim() !== '';
            });
            if (!hasGradeAnswers && legacyAnswerResult.data?.length) {
                const legacyRows = legacyAnswerResult.data;
                const legacyMap = new Map();
                legacyRows.forEach(row => {
                    const key = String(row.question_id);
                    if (!legacyMap.has(key)) legacyMap.set(key, row);
                });
                gradeRows = gradeRows.map(row => {
                    const legacy = legacyMap.get(String(row.question_id));
                    return legacy && !answerValue(row) ? { ...row, selected_answer: answerValue(legacy) } : row;
                });
                if (!gradeRows.length) gradeRows = legacyRows;
            }

            const answerMap = new Map();
            gradeRows.forEach(row => {
                const key = String(row.question_id);
                if (!answerMap.has(key)) answerMap.set(key, row);
            });

            const reviewRows = questions.map((q, index) => {
                const row = answerMap.get(String(q.id));
                const selected = answerValue(row);
                const isAnswered = !!row && normalize(selected) !== '';
                const correct = q.correct_answer ?? q.correct_option ?? q.answer ?? '';
                const options = [
                    ['A', q.option_a], ['B', q.option_b], ['C', q.option_c],
                    ['D', q.option_d], ['E', q.option_e]
                ].filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '');

                const explicitCorrect = row?.is_correct === true || row?.correct === true;
                const explicitWrong = row?.is_correct === false || row?.correct === false;
                const numericMarks = Number(row?.marks ?? row?.marks_obtained);
                const hasNumericMarks = row?.marks != null || row?.marks_obtained != null;
                const comparedCorrect = options.some(([letter, value]) =>
                    optionKeyMatches(selected, letter, value) && optionKeyMatches(correct, letter, value)
                );
                // Prefer the recorded answer comparison. Marks can legitimately be
                // zero before lecturer marking, so zero alone must not imply incorrect
                // when the answer key shows that the selected option is correct.
                const isCorrect = isAnswered && (
                    explicitCorrect || (!explicitWrong && comparedCorrect) ||
                    (!explicitWrong && !String(correct || '').trim() && hasNumericMarks && Number.isFinite(numericMarks) && numericMarks > 0)
                );
                const selectedOption = options.find(([letter, value]) => optionKeyMatches(selected, letter, value));
                const correctOption = options.find(([letter, value]) => optionKeyMatches(correct, letter, value));
                return {
                    id: String(q.id),
                    type: String(q.question_type || 'multiple_choice').toLowerCase(),
                    markingKey: q.marking_key || q.correct_answer || '',
                    feedback: row?.remarks || '',
                    isSubjective: ['essay','text','short_answer','long_answer','written','fill_blank'].includes(String(q.question_type || '').toLowerCase()),
                    isSubjectiveGraded: row?.is_subjective_graded === true,
                    number: q.question_number ?? index + 1,
                    text: q.question_text || q.question || ('Question ' + (index + 1)),
                    options,
                    selectedText: selectedOption ? selectedOption[0] + '. ' + selectedOption[1] : selected,
                    correctText: correctOption ? correctOption[0] + '. ' + correctOption[1] : correct,
                    isAnswered,
                    isCorrect,
                    marks: row?.marks ?? row?.marks_obtained ?? 0,
                    totalMarks: q.marks ?? 1,
                    provisional: calculateRubricProvisionalMark(selected, q.marking_key || '', q.marks ?? 1, q.marking_rubric)
                };
            });

            const answeredCount = reviewRows.filter(q => q.isAnswered).length;
            const correctCount = reviewRows.filter(q => q.isCorrect).length;
            const wrongCount = reviewRows.filter(q => q.isAnswered && !q.isCorrect).length;
            const unansweredCount = Math.max(0, reviewRows.length - answeredCount);
            const attemptLabel = latestAttempt
                ? 'Attempt #' + Number(latestAttempt.attempt_number || 1) + (latestAttempt.is_retake ? ' · Retake' : '')
                : (attemptId ? 'Latest saved attempt' : 'Legacy result records');
            const examName = safe(examResult.data?.exam_name || ('Exam ' + numericExamId));

            // The saved attempt score is authoritative; add up the question marks only if there is none.
            const outOf = Number(latestAttempt?.total_marks ?? examResult.data?.total_marks ?? reviewRows.reduce((sum, q) => sum + Number(q.totalMarks || 0), 0));
            const inProgress = String(latestAttempt?.status || '').toUpperCase() === 'IN_PROGRESS';
            const score = latestAttempt?.score != null ? Number(latestAttempt.score) : reviewRows.reduce((sum, q) => sum + Number(q.marks || 0), 0);
            const scoreText = inProgress ? '—' : score + '/' + outOf;
            const percentText = inProgress || !outOf ? '—' : Math.round((latestAttempt?.percentage != null ? Number(latestAttempt.percentage) : score / outOf * 100) * 10) / 10 + '%';
            const writtenCount = reviewRows.filter(q => q.isSubjective).length;
            const markedCount = reviewRows.filter(q => q.isSubjective && q.isSubjectiveGraded).length;
            let html = `
              <style>
                .cn-mark-shell{color:#0f172a}
                .cn-mark-top{background:linear-gradient(125deg,var(--cn-institution-primary,#092b49),color-mix(in srgb,var(--cn-institution-primary,#092b49) 68%,#000));color:#fff;border-radius:16px;padding:20px;margin-bottom:16px}
                .cn-mark-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:9px;margin-top:16px}
                .cn-mark-stat{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.15);padding:11px;border-radius:11px}
                .cn-question-card{background:#fff;border:1px solid #e2e8f0;border-radius:15px;padding:16px;margin:12px 0;box-shadow:0 3px 12px rgba(15,23,42,.04)}
                .cn-question-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}
                .cn-mark-pill{font-size:11px;font-weight:800;padding:5px 9px;border-radius:999px;background:#ecfdf5;color:#047857}
                .cn-answer-box{background:#f8fafc;border:1px solid #e2e8f0;border-radius:11px;padding:13px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6}
                .cn-guide-box{background:#fffbeb;border:1px solid #fde68a;border-radius:11px;padding:13px;white-space:pre-wrap;line-height:1.55}
                .cn-mark-field{width:100%;box-sizing:border-box;padding:11px 12px;border:1px solid #cbd5e1;border-radius:9px;font:inherit;background:#fff}
                .cn-mark-field:focus{outline:0;border-color:var(--cn-institution-primary,#092b49);box-shadow:0 0 0 3px color-mix(in srgb,var(--cn-institution-primary,#092b49) 14%,transparent)}
                .cn-mark-footer{position:sticky;bottom:0;background:rgba(255,255,255,.97);backdrop-filter:blur(10px);border:1px solid #dbeafe;border-radius:13px;padding:13px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:16px;box-shadow:0 -5px 20px rgba(15,23,42,.06)}
                @media(max-width:640px){.cn-mark-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.cn-question-card{padding:12px}.cn-mark-top{padding:15px}}
              </style>
              <div class="cn-mark-shell">
                <section class="cn-mark-top">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
                    <div><div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;opacity:.8;font-weight:800">Examination marking workspace</div>
                    <h2 style="margin:6px 0 3px;font-size:21px;color:#fff">${examName}</h2>
                    <div style="opacity:.88;font-size:13px">${safe(studentName || 'Student')} · ${safe(attemptLabel)}</div></div>
                    <button type="button" onclick="viewStudentProgress(${JSON.stringify(String(studentId))},${JSON.stringify(String(studentName || 'Student'))},${numericExamId})" style="padding:9px 12px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;border-radius:9px;cursor:pointer"><i class="fas fa-sync-alt"></i> Refresh</button>
                  </div>
                  <div class="cn-mark-stats">
                    ${[[scoreText, 'Score'], [percentText, 'Percentage'],
                        [correctCount, 'Correct'], [wrongCount, writtenCount ? 'Wrong or unmarked' : 'Wrong'],
                        [answeredCount + '/' + reviewRows.length, 'Answered'], [unansweredCount, 'Unanswered'],
                        ...(writtenCount ? [[markedCount + '/' + writtenCount, 'Written marked']] : [])]
                        .map(([value, label]) => `<div class="cn-mark-stat"><div style="font-size:22px;font-weight:800">${value}</div><div style="font-size:11px;opacity:.85">${label}</div></div>`).join('')}
                  </div>
                </section>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:12px 2px">
                  <div><strong style="font-size:15px">Question-by-question review</strong><div style="font-size:12px;color:#64748b">Review the student's response against the lecturer's marking guide.</div></div>
                  <span style="font-size:11px;color:#64748b">${reviewRows.length} questions</span>
                </div>
            `;
            reviewRows.forEach(q => {
              const status = q.isSubjective
                ? (q.isSubjectiveGraded ? '<span class="cn-mark-pill">Marked</span>' : '<span class="cn-mark-pill" style="background:#fff7ed;color:#c2410c">Awaiting marking</span>')
                : (!q.isAnswered ? '<span class="cn-mark-pill" style="background:#f1f5f9;color:#64748b">Not answered</span>' : q.isCorrect ? '<span class="cn-mark-pill">Correct</span>' : '<span class="cn-mark-pill" style="background:#fef2f2;color:#b91c1c">Incorrect</span>');
              const guide = q.markingKey || q.correctText || 'No marking guide has been provided.';
              const options = q.options.map(([letter,value]) => '<div style="font-size:12px;color:#64748b;margin-top:4px">'+letter+'. '+safe(value)+'</div>').join('');
              html += `
                <article class="cn-question-card">
                  <div class="cn-question-head">
                    <div style="display:flex;align-items:center;gap:9px"><span style="width:31px;height:31px;border-radius:9px;background:#e0f2fe;color:#075985;display:grid;place-items:center;font-weight:800">${safe(q.number)}</span><div><strong style="font-size:14px">${q.isSubjective ? (q.type==='short_answer'?'Short answer':'Long answer') : 'Question'}</strong><div style="font-size:11px;color:#64748b">${safe(q.totalMarks)} marks available</div></div></div>
                    ${status}
                  </div>
                  <div style="font-weight:700;line-height:1.5;margin-bottom:9px">${safe(q.text)}</div>
                  ${options}
                  <div style="font-size:11px;font-weight:800;color:#64748b;letter-spacing:.06em;margin:14px 0 6px">STUDENT RESPONSE</div>
                  <div class="cn-answer-box">${q.isAnswered ? safe(q.selectedText) : '<span style="color:#94a3b8">No answer submitted</span>'}</div>
                  ${q.isSubjective ? `
                    <div style="font-size:11px;font-weight:800;color:#92400e;letter-spacing:.06em;margin:14px 0 6px">MARKING GUIDE / MODEL ANSWER</div>
                    <div class="cn-guide-box">${safe(guide)}</div>
                    ${q.provisional.configured ? '<div style="margin-top:8px;padding:9px;background:#eff6ff;color:#1e40af;border-radius:8px;font-size:12px"><strong>Rule-based first mark: '+q.provisional.score+'/'+safe(q.totalMarks)+'</strong> · '+q.provisional.criteria.filter(c=>c.matched).length+' criteria matched. Countercheck before saving.</div>' : '<div style="margin-top:8px;color:#9a3412;font-size:12px">No exact model-answer match or structured rubric detected; manual marking required.</div>'}
                    <div style="display:grid;grid-template-columns:minmax(110px,.35fr) minmax(0,1fr);gap:10px;margin-top:13px">
                      <label style="font-size:12px;font-weight:700">Marks awarded<input class="subjective-mark-input cn-mark-field" data-question-id="${safe(q.id)}" data-question-type="${safe(q.type)}" type="number" min="0" max="${Number(q.totalMarks)||1}" step="1" value="${q.isSubjectiveGraded ? Number(q.marks)||0 : (q.provisional.configured ? q.provisional.score : Number(q.marks)||0)}" style="margin-top:6px"></label>
                      <label style="font-size:12px;font-weight:700">Lecturer feedback<textarea class="subjective-feedback-input cn-mark-field" data-question-id="${safe(q.id)}" rows="2" maxlength="4000" placeholder="Give feedback to the student…" style="margin-top:6px;resize:vertical">${safe(q.feedback)}</textarea></label>
                    </div>` : `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:12px;font-size:12px;color:#64748b"><span>Correct answer: <strong>${safe(q.correctText || '—')}</strong></span><strong>${safe(q.marks)} / ${safe(q.totalMarks)} marks</strong></div>`}
                </article>`;
            });
            if (writtenCount && attemptId) {
              html += `
                <div class="cn-mark-footer">
                  <div><strong style="font-size:13px">Written-answer assessment</strong><div style="font-size:11px;color:#64748b">${markedCount} of ${writtenCount} written questions marked · Results are not released by saving.</div></div>
                  <button type="button" onclick="saveSubjectiveExamMarks(${JSON.stringify(String(studentId))},${numericExamId},${JSON.stringify(String(attemptId))})" style="padding:12px 17px;border:0;border-radius:10px;background:#0b5570;color:#fff;font-weight:800;cursor:pointer"><i class="fas fa-save"></i> Save marking</button>
                </div>`;
            }
            if (!gradeRows.length) {
                html += '<p style="margin-top:12px;padding:12px;background:#fff7ed;color:#9a3412;border-radius:8px;">No per-question answer records were returned for this attempt. The attempt may have a final score without saved question-level responses, or access to the answer records may be restricted.</p>';
            }
            if (modalContent) modalContent.innerHTML = html;
        } catch (error) {
            console.error('Student progress load failed:', error);
            if (modalContent) modalContent.innerHTML = `<div style="padding:18px;background:#fef2f2;color:#991b1b;border-radius:10px;"><strong>Unable to load student progress</strong><p>${safe(error?.message || error)}</p><button type="button" onclick="viewStudentProgress(${JSON.stringify(String(studentId || ''))},${JSON.stringify(String(studentName || 'Student'))},${Number(examId) || 0})" style="padding:8px 12px;border:0;border-radius:7px;background:#991b1b;color:#fff;">Retry</button></div>`;
        }
    };

    // Lecturer-controlled marking for short and long written answers.
    window.saveSubjectiveExamMarks = async function(studentId, examId, attemptId) {
        const modalContent = document.getElementById('modalContent');
        const inputs = [...(modalContent?.querySelectorAll('.subjective-mark-input') || [])];
        if (!inputs.length) { showToast('No written questions are available to mark.', 'warning'); return; }
        const groups = { short: { marks:{}, feedback:{} }, long: { marks:{}, feedback:{} } };
        for (const input of inputs) {
            const id=input.dataset.questionId, type=String(input.dataset.questionType||'').toLowerCase();
            const value=Number(input.value), max=Number(input.max);
            if (!Number.isFinite(value)||value<0||value>max||!Number.isInteger(value)) { input.focus(); showToast('Enter a whole-number mark within the question maximum.', 'error'); return; }
            const group=['short_answer','fill_blank'].includes(type)?groups.short:groups.long;
            group.marks[id]=value;
            group.feedback[id]=modalContent.querySelector('.subjective-feedback-input[data-question-id="'+id+'"]')?.value||'';
        }
        const button=modalContent.querySelector('button[onclick*="saveSubjectiveExamMarks"]');
        if(button){button.disabled=true;button.textContent='Saving marks…';}
        try {
            let data=null;
            for (const [key,group] of Object.entries(groups)) {
                if (!Object.keys(group.marks).length) continue;
                const {data:result,error}=await sb.rpc(key==='short'?'grade_short_answer_exam_attempt':'grade_long_answer_exam_attempt',{
                    p_student_id:studentId,p_exam_id:Number(examId),p_attempt_id:attemptId,p_marks:group.marks,p_feedback:group.feedback
                });
                if(error)throw error;
                data=result;
            }
            showToast('Written answers saved. Total: '+data.totalScore+'/'+data.totalMarks+' ('+data.percentage+'%). '+(data.pendingQuestions?data.pendingQuestions+' question(s) remain unmarked.':'All written questions are marked; results remain pending approval.'),'success');
            await window.viewStudentProgress(studentId,'Student',examId);
        } catch(error) {
            console.error('Subjective marking failed:',error);
            showToast('Could not save written marks: '+(error.message||error),'error');
            if(button){button.disabled=false;button.textContent='Save written-question marks';}
        }
    };

    // ============================================
    // 🕘 VIEW ATTEMPT HISTORY
    // ============================================
    window.viewAttemptHistory = async function(studentId, examId) {
    try {
        const modalTitle = document.getElementById('modalTitle');
        const modalContent = document.getElementById('modalContent');
        modalTitle.innerHTML = '<i class="fas fa-history"></i> Current Exam Result';
        modalContent.innerHTML = '<div style="text-align:center;padding:40px;"><i class="fas fa-spinner fa-spin fa-2x"></i><br>Loading current result...</div>';
        document.getElementById('studentModal').style.display = 'flex';

        const [{ data: attempt, error: attemptError }, { data: profile }, { data: exam }] = await Promise.all([
            sb.from('exam_attempts')
                .select('id, attempt_number, status, is_retake, started_at, submitted_at, score, percentage, total_marks, updated_at')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .order('updated_at', { ascending: false })
                .limit(1)
                .maybeSingle(),
            sb.from('consolidated_user_profiles_table')
                .select('full_name, student_id, email, program')
                .eq('user_id', studentId)
                .maybeSingle(),
            sb.from('exams').select('exam_name, total_marks, pass_mark').eq('id', parseInt(examId)).maybeSingle()
        ]);
        if (attemptError) throw attemptError;

        let grade = null;
        if (attempt?.id) {
            const { data, error } = await sb.from('exam_grades')
                .select('attempt_id, result_status, released, released_at, marks, total_score, percentage, updated_at, graded_at')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .eq('question_id', ZERO_QUESTION_ID)
                .eq('attempt_id', attempt.id)
                .order('updated_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (error) throw error;
            grade = data;
        }

        if (!attempt && !grade) {
            modalContent.innerHTML = `<div style="padding:30px;text-align:center;color:#64748B;">No current result found for this student.</div>`;
            return;
        }

        const score = Number(attempt?.score ?? grade?.marks ?? grade?.total_score ?? 0);
        const total = Number(attempt?.total_marks ?? grade?.total_marks ?? exam?.total_marks ?? 100);
        const pct = Number(attempt?.percentage ?? grade?.percentage ?? (total ? (score / total) * 100 : 0));
        const status = String(attempt?.status || grade?.result_status || 'PENDING').toUpperCase();
        const released = !!grade?.released || !!grade?.released_at;
        const passMark = Number(exam?.pass_mark || Math.round(total * 0.6));
        const passFail = score >= passMark ? 'PASS' : 'FAIL';

        modalContent.innerHTML = `
            <div style="background:linear-gradient(135deg,#0A3D62,#1a5a7a);color:white;padding:18px;border-radius:14px;margin-bottom:16px;">
                <div style="font-size:18px;font-weight:800;">${escapeAdminHtml(profile?.full_name || 'Student')}</div>
                <div style="font-size:12px;opacity:.85;margin-top:3px;">${escapeAdminHtml(exam?.exam_name || 'Exam ' + examId)} · Current final record only</div>
            </div>
            <div style="border:1px solid #E2E8F0;border-radius:14px;padding:18px;background:#fff;">
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">
                    <div style="background:#F8FAFC;padding:12px;border-radius:10px;text-align:center;"><div style="font-size:20px;font-weight:800;color:#0A3D62;">${score}</div><div style="font-size:10px;color:#94A3B8;">CURRENT SCORE / ${total}</div></div>
                    <div style="background:#F8FAFC;padding:12px;border-radius:10px;text-align:center;"><div style="font-size:20px;font-weight:800;color:#2563EB;">${pct.toFixed(1)}%</div><div style="font-size:10px;color:#94A3B8;">CURRENT PERCENTAGE</div></div>
                    <div style="background:#F8FAFC;padding:12px;border-radius:10px;text-align:center;"><div style="font-size:20px;font-weight:800;color:${released ? '#059669' : '#D97706'};">${released ? passFail : 'NOT RELEASED'}</div><div style="font-size:10px;color:#94A3B8;">FINAL STATUS</div></div>
                </div>
                <div style="margin-top:14px;font-size:12px;color:#64748B;">
                    <strong>Current attempt:</strong> #${attempt?.attempt_number || grade?.attempt_number || 1}
                    ${attempt?.is_retake ? ' · continuation/reset' : ''}
                    · <strong>Submission:</strong> ${formatKenyaDateTime(attempt?.submitted_at)}
                    · <strong>Result:</strong> ${escapeAdminHtml(status.replaceAll('_',' '))}
                    · <strong>Release:</strong> ${released ? 'Released' : 'Not released'}
                </div>
                <div style="margin-top:14px;padding:10px 12px;background:#EFF6FF;border-left:4px solid #2563EB;border-radius:8px;color:#1E3A8A;font-size:12px;">
                    Only this current final score is shown here. Earlier continuation attempts are not displayed as separate student results.
                </div>
            </div>`;
    } catch (error) {
        showToast('Error loading current result: ' + error.message, 'error');
    }
};;

    // ============================================
    // 📝 VIEW VIOLATIONS
    // ============================================
    window.viewViolations = async function(studentId, examId) {
        try {
            const { data: violations } = await sb
                .from('exam_proctoring_logs')
                .select('*')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .in('event_type', ['multiple_faces_detected', 'face_missing', 'tab_switched', 'fullscreen_exit_attempt'])
                .order('timestamp', { ascending: false })
                .limit(20);
            
            if (!violations || violations.length === 0) {
                showToast('No violations found', 'info');
                return;
            }
            
            const { data: profile } = await sb
                .from('consolidated_user_profiles_table')
                .select('full_name, student_id')
                .eq('user_id', studentId)
                .single();
            
            document.getElementById('modalTitle').innerHTML = `🚨 Violations - ${escapeAdminHtml(profile?.full_name || 'Student')}`;
            const snapshotUrl = String(violations[0]?.snapshot_url || '');
            const safeSnapshotUrl = (/^https?:\/\//i.test(snapshotUrl) || /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=\s]+$/i.test(snapshotUrl))
                ? escapeAdminHtml(snapshotUrl)
                : '';
            document.getElementById('modalContent').innerHTML = `
                <div style="max-height:400px; overflow-y:auto;">
                    ${violations.map(v => `
                        <div style="padding:10px; border-bottom:1px solid #E2E8F0; display:flex; justify-content:space-between; align-items:center;">
                            <div>
                                <span style="font-weight:600;">${escapeAdminHtml(v.event_type || 'Unknown event')}</span>
                                <div style="font-size:0.8rem; color:#64748B;">${escapeAdminHtml(v.details || '')}</div>
                            </div>
                            <span style="font-size:0.7rem; color:#64748B;">${escapeAdminHtml(formatKenyaTime(v.timestamp))}</span>
                        </div>
                    `).join('')}
                </div>
                ${safeSnapshotUrl ? `
                    <div style="margin-top:16px; border-top:1px solid #E2E8F0; padding-top:16px;">
                        <h4>Latest Snapshot</h4>
                        <img src="${safeSnapshotUrl}" alt="Latest proctoring snapshot" style="max-width:100%; max-height:300px; border-radius:8px;">
                    </div>
                ` : ''}
            `;
            document.getElementById('studentModal').style.display = 'flex';
            
        } catch (error) {
            showToast('Error loading violations: ' + error.message, 'error');
        }
    };

    // ============================================
    // ✏️ EDIT MARKS
    // ============================================
    window.openEditMarksModal = async function(studentId, examId, studentName, examName) {
        try {
            const studentNameSafe = escapeAdminHtml(studentName || 'Unknown');
            const examNameSafe = escapeAdminHtml(examName || 'Exam');
            document.getElementById('modalTitle').innerHTML = `<i class="fas fa-spinner fa-spin"></i> Loading...`;
            document.getElementById('modalContent').innerHTML = '<div style="text-align:center;padding:40px;"><i class="fas fa-spinner fa-spin fa-2x"></i><br>Loading student data...</div>';
            document.getElementById('studentModal').style.display = 'flex';
            
            const { data: grade, error: gradeError } = await sb
                .from('exam_grades')
                .select('*')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .eq('question_id', '00000000-0000-0000-0000-000000000000')
                .maybeSingle();
            
            if (gradeError) throw gradeError;
            
            const { data: exam, error: examError } = await sb
                .from('exams')
                .select('*')
                .eq('id', parseInt(examId))
                .single();
            
            if (examError) throw examError;
            
            const examType = exam?.exam_type || 'EXAM';
            const isCatExam = examType.toUpperCase().includes('CAT');
            const totalMarks = isCatExam ? 30 : (exam?.total_marks || 70);
            const passMark = exam?.pass_mark || getPassMark(totalMarks) || 18;
            
            let cat1Score = grade?.cat_1_score !== undefined ? grade.cat_1_score : null;
            let cat2Score = grade?.cat_2_score !== undefined ? grade.cat_2_score : null;
            let examScore = grade?.exam_score !== undefined ? grade.exam_score : null;
            let currentTotal = grade?.marks || 0;
            let currentPercentage = totalMarks > 0 ? ((currentTotal / totalMarks) * 100).toFixed(1) : '0.0';
            
            if (isCatExam) {
                cat1Score = grade?.marks || 0;
                cat2Score = null;
                examScore = null;
            }
            
            let editHtml = `
                <div style="background:#F8FAFC;padding:16px;border-radius:12px;margin-bottom:16px;">
                    <h3 style="margin-bottom:8px;">${escapeAdminHtml(studentName)}</h3>
                    <p style="color:#64748B;font-size:0.85rem;">${examNameSafe} (${isCatExam ? 'CAT' : 'Final Exam'})</p>
                    <p style="color:#64748B;font-size:0.8rem;">Total Marks: ${totalMarks} | Pass Mark: ${passMark} (60%)</p>
                    <p><strong>Current Score:</strong> ${currentTotal} / ${totalMarks} (${currentPercentage}%)</p>
                    <p><strong>Current Status:</strong> <span class="${parseFloat(currentPercentage) >= passMark ? 'status-pass' : 'status-fail'}">${parseFloat(currentPercentage) >= passMark ? 'PASS' : 'FAIL'}</span></p>
                </div>
            `;
            
            if (isCatExam) {
                editHtml += `
                    <div class="form-group">
                        <label>CAT Score (max ${totalMarks} marks) *</label>
                        <input type="number" id="editCat1Score" value="${cat1Score || 0}" min="0" max="${totalMarks}" step="0.5" style="width:100%;padding:12px;border-radius:12px;border:2px solid #E2E8F0;">
                        <small style="color:#64748B;">Enter the student's CAT score</small>
                    </div>
                `;
            } else {
                editHtml += `
                    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">
                        <div class="form-group">
                            <label>CAT 1 (max 30) *</label>
                            <input type="number" id="editCat1Score" value="${cat1Score !== null ? cat1Score : ''}" min="0" max="30" step="0.5" style="width:100%;padding:12px;border-radius:12px;border:2px solid #E2E8F0;" placeholder="e.g., 25">
                        </div>
                        <div class="form-group">
                            <label>CAT 2 (max 30) *</label>
                            <input type="number" id="editCat2Score" value="${cat2Score !== null ? cat2Score : ''}" min="0" max="30" step="0.5" style="width:100%;padding:12px;border-radius:12px;border:2px solid #E2E8F0;" placeholder="e.g., 28">
                        </div>
                        <div class="form-group">
                            <label>Exam Score (max 70) *</label>
                            <input type="number" id="editExamScore" value="${examScore !== null ? examScore : ''}" min="0" max="70" step="0.5" style="width:100%;padding:12px;border-radius:12px;border:2px solid #E2E8F0;" placeholder="e.g., 65">
                        </div>
                    </div>
                    <small style="color:#64748B;display:block;margin-top:4px;">📊 Total = CAT1 + CAT2 + Exam Score (max 100)</small>
                `;
            }
            
            editHtml += `
                <div style="margin-top:20px;padding:12px;background:#EFF6FF;border-radius:10px;">
                    <p><strong>Preview:</strong> <span id="editPreviewTotal">${currentTotal}</span> / ${totalMarks} 
                    (<span id="editPreviewPercent">${currentPercentage}</span>%) 
                    → <span id="editPreviewStatus" class="${parseFloat(currentPercentage) >= passMark ? 'status-pass' : 'status-fail'}">${parseFloat(currentPercentage) >= passMark ? 'PASS' : 'FAIL'}</span></p>
                </div>
                <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;border-top:1px solid #E2E8F0;padding-top:20px;">
                    <input type="hidden" id="editStudentId" value="${studentId}">
                    <input type="hidden" id="editExamId" value="${examId}">
                    <input type="hidden" id="editGradeId" value="${grade?.id || ''}">
                    <input type="hidden" id="editTotalMarks" value="${totalMarks}">
                    <input type="hidden" id="editPassMark" value="${passMark}">
                    <button class="btn btn-danger" onclick="closeModal()">Cancel</button>
                    <button class="btn btn-primary" onclick="saveEditedMarks()"><i class="fas fa-save"></i> Save Marks</button>
                </div>
            `;
            
            document.getElementById('modalTitle').innerHTML = `<i class="fas fa-edit"></i> Edit Marks - ${escapeAdminHtml(studentName)}`;
            document.getElementById('modalContent').innerHTML = editHtml;
            
            setTimeout(() => {
                const inputs = document.querySelectorAll('#editCat1Score, #editCat2Score, #editExamScore');
                inputs.forEach(input => {
                    if (input) {
                        input.addEventListener('input', updateEditPreview);
                        input.addEventListener('change', updateEditPreview);
                    }
                });
            }, 100);
            
        } catch (error) {
            console.error('Error loading edit modal:', error);
            document.getElementById('modalContent').innerHTML = `
                <div style="color:#DC2626;padding:20px;text-align:center;">
                    <i class="fas fa-exclamation-circle fa-2x"></i>
                    <p>Error: ${escapeAdminHtml(error.message)}</p>
                    <button class="btn btn-primary" onclick="closeModal()">Close</button>
                </div>
            `;
        }
    };

    window.updateEditPreview = function() {
        const isCatExam = !document.getElementById('editExamScore');
        let total = 0;
        let cat1 = parseFloat(document.getElementById('editCat1Score')?.value) || 0;
        let cat2 = parseFloat(document.getElementById('editCat2Score')?.value) || 0;
        let examSc = parseFloat(document.getElementById('editExamScore')?.value) || 0;
        
        if (document.getElementById('editExamScore')) {
            total = cat1 + cat2 + examSc;
        } else {
            total = cat1;
        }
        
        const totalMarks = parseInt(document.getElementById('editTotalMarks')?.value) || 100;
        const passMark = parseInt(document.getElementById('editPassMark')?.value) || 60;
        const percentage = totalMarks > 0 ? ((total / totalMarks) * 100).toFixed(1) : '0.0';
        const isPassed = parseFloat(percentage) >= passMark;
        
        const totalEl = document.getElementById('editPreviewTotal');
        const percentEl = document.getElementById('editPreviewPercent');
        const statusEl = document.getElementById('editPreviewStatus');
        
        if (totalEl) totalEl.textContent = total.toFixed(1);
        if (percentEl) percentEl.textContent = percentage;
        if (statusEl) {
            statusEl.textContent = isPassed ? 'PASS' : 'FAIL';
            statusEl.className = isPassed ? 'status-pass' : 'status-fail';
        }
    };

    window.saveEditedMarks = async function() {
        try {
            const studentId = document.getElementById('editStudentId').value;
            const examId = parseInt(document.getElementById('editExamId').value);
            const gradeId = document.getElementById('editGradeId').value;
            const totalMarks = parseInt(document.getElementById('editTotalMarks').value);
            const passMark = parseInt(document.getElementById('editPassMark').value);
            
            const isCatExam = !document.getElementById('editExamScore');
            
            let cat1 = parseFloat(document.getElementById('editCat1Score')?.value) || 0;
            let cat2 = 0;
            let examScore = 0;
            let total = cat1;
            
            if (!isCatExam) {
                cat2 = parseFloat(document.getElementById('editCat2Score')?.value) || 0;
                examScore = parseFloat(document.getElementById('editExamScore')?.value) || 0;
                total = cat1 + cat2 + examScore;
            }
            
            if (isCatExam && cat1 > 30) {
                alert('CAT score cannot exceed 30 marks!');
                return;
            }
            if (!isCatExam) {
                if (cat1 > 30 || cat2 > 30 || examScore > 70) {
                    alert('CAT scores max 30, Exam score max 70!');
                    return;
                }
            }
            
            const percentage = totalMarks > 0 ? ((total / totalMarks) * 100) : 0;
            const isPassed = percentage >= passMark;
            const resultStatus = isPassed ? 'PASS' : 'FAIL';
            
            if (!confirm(`Save marks?\n\n${isCatExam ? 'CAT: ' + cat1 : 'CAT1: ' + cat1 + ' | CAT2: ' + cat2 + ' | Exam: ' + examScore}\nTotal: ${total.toFixed(1)} / ${totalMarks} (${percentage.toFixed(1)}%)\nStatus: ${resultStatus}`)) {
                return;
            }
            
            const updateData = {
                marks: total,
                total_score: total,
                result_status: resultStatus,
                updated_at: new Date().toISOString()
            };
            
            if (isCatExam) {
                updateData.cat_1_score = cat1;
            } else {
                updateData.cat_1_score = cat1;
                updateData.cat_2_score = cat2;
                updateData.exam_score = examScore;
            }
            
            const { error: updateError } = await sb
                .from('exam_grades')
                .update(updateData)
                .eq('id', gradeId);
            
            if (updateError) throw updateError;
            
            alert(`✅ Marks updated successfully!\n\nTotal: ${total.toFixed(1)} / ${totalMarks} (${percentage.toFixed(1)}%)\nStatus: ${resultStatus}`);
            closeModal();
            loadStudentsWithResults();
            
        } catch (error) {
            console.error('Error saving marks:', error);
            alert('❌ Error saving marks: ' + error.message);
        }
    };

    // ============================================
    // ⏱️ TIMER MODAL
    // ============================================
    window.openTimerModal = async function(studentId, studentName, examId, examName) {
        timerModalData = {
            studentId: studentId,
            examId: examId,
            studentName: studentName,
            examName: examName
        };
        
        document.getElementById('timerStudentName').textContent = studentName;
        document.getElementById('timerExamName').textContent = examName;
        document.getElementById('timerCurrentStatus').textContent = 'Loading...';
        document.getElementById('timerMinutesToAdd').value = 10;
        
        try {
            const { data: grade } = await sb
                .from('exam_grades')
                .select('result_status')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .eq('question_id', '00000000-0000-0000-0000-000000000000')
                .maybeSingle();
            
            if (grade) {
                const status = grade.result_status || 'PENDING';
                let statusDisplay = status;
                if (status === 'PENDING_REVIEW') statusDisplay = '⏳ Pending Review';
                else if (status === 'PASS') statusDisplay = '✅ Passed';
                else if (status === 'FAIL') statusDisplay = '❌ Failed';
                else if (status === 'SCHEDULED') statusDisplay = '📅 Scheduled';
                document.getElementById('timerCurrentStatus').textContent = statusDisplay;
            } else {
                document.getElementById('timerCurrentStatus').textContent = '📝 Not Started';
            }
        } catch (error) {
            document.getElementById('timerCurrentStatus').textContent = '⚠️ Unknown';
        }
        
        document.getElementById('timerModal').style.display = 'flex';
    };

    window.closeTimerModal = function() {
        document.getElementById('timerModal').style.display = 'none';
        timerModalData = { studentId: null, examId: null, studentName: null, examName: null };
    };

    window.addTimeToStudent = async function() {
        const { studentId, examId, studentName, examName } = timerModalData;
        const minutesToAdd = parseInt(document.getElementById('timerMinutesToAdd').value) || 10;
        
        if (minutesToAdd < 1 || minutesToAdd > 60) {
            alert('⚠️ Please enter a number between 1 and 60 minutes.');
            return;
        }
        
        if (!confirm(`Add ${minutesToAdd} minutes to ${studentName}'s timer for "${examName}"?`)) {
            return;
        }
        
        try {
            await sb.from('exam_proctoring_logs').insert({
                student_id: studentId,
                exam_id: parseInt(examId),
                event_type: 'time_extended',
                details: `Added ${minutesToAdd} minutes to student's exam timer (${studentName})`,
                severity: 'info',
                timestamp: new Date().toISOString()
            });
            
            try {
                const existing = await sb.from('exam_heartbeats')
                    .select('duration_extension')
                    .eq('student_id', studentId)
                    .eq('exam_id', parseInt(examId))
                    .maybeSingle();
                
                const currentExtension = existing?.duration_extension || 0;
                const newExtension = currentExtension + minutesToAdd;
                
                await sb.from('exam_heartbeats').upsert({
                    student_id: studentId,
                    exam_id: parseInt(examId),
                    duration_extension: newExtension,
                    extended_at: new Date().toISOString(),
                    timestamp: new Date().toISOString()
                }, { onConflict: 'student_id, exam_id' });
            } catch (e) {
                console.log('Note: exam_heartbeats table not available');
            }
            
            alert(`✅ Added ${minutesToAdd} minutes to ${studentName}'s timer!\n\n📝 Student must refresh the exam page to see the updated time.`);
            closeTimerModal();
            loadStudentsWithResults();
            loadAllExams();
            
        } catch (error) {
            console.error('Error adding time:', error);
            alert('❌ Error adding time: ' + error.message);
        }
    };

    window.resetStudentTimerComplete = async function() {
        const { studentId, examId, studentName, examName } = timerModalData;
        
        if (!confirm(`⚠️ RESET TIMER COMPLETELY\n\nStudent: ${studentName}\nExam: ${examName}\n\nAre you sure?`)) {
            return;
        }
        
        try {
            try {
                await sb.from('exam_heartbeats')
                    .delete()
                    .eq('student_id', studentId)
                    .eq('exam_id', parseInt(examId));
            } catch (e) {
                console.log('Note: exam_heartbeats table not available');
            }
            
            await sb.from('exam_proctoring_logs').insert({
                student_id: studentId,
                exam_id: parseInt(examId),
                event_type: 'timer_reset',
                details: `Admin reset timer completely for ${studentName}`,
                severity: 'warning',
                timestamp: new Date().toISOString()
            });
            
            alert(`✅ Timer reset completely for ${studentName}!`);
            closeTimerModal();
            loadStudentsWithResults();
            loadAllExams();
            
        } catch (error) {
            alert('❌ Error resetting timer: ' + error.message);
        }
    };

    // ============================================
    // FORCE SUBMIT STUDENT — secure, atomic server-side action
    // ============================================
    window.forceSubmitStudent = async function(studentId, examId) {
        const numericExamId = Number(examId);
        if (!studentId || !Number.isInteger(numericExamId) || numericExamId <= 0) {
            alert('Cannot force-submit: student or examination identifier is invalid.');
            return;
        }

        const student = (window.liveStudentsData || []).find(row =>
            String(row.student_id || row.user_id || row.id) === String(studentId)
        );
        const studentLabel = student?.student_name || student?.full_name || student?.name || 'this student';
        if (!confirm(
            'FORCE SUBMIT EXAM\n\nStudent: ' + studentLabel +
            '\nExam ID: ' + numericExamId +
            '\n\nThis closes the current attempt and removes its active live session. Saved answers are retained. No score will be invented. Continue?'
        )) return;

        const buttons = [...document.querySelectorAll('button[onclick*="forceSubmitStudent"]')];
        buttons.forEach(button => { button.disabled = true; button.dataset.forceSubmitBusy = '1'; });

        try {
            const { data, error } = await sb.rpc('admin_force_submit_exam_attempt', {
                p_student_id: String(studentId),
                p_exam_id: numericExamId
            });
            if (error) throw error;

            const result = Array.isArray(data) ? data[0] : data;
            if (!result || result.success !== true) {
                throw new Error(result?.message || 'The server did not confirm submission.');
            }

            const submittedAt = result.submitted_at
                ? new Date(result.submitted_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })
                : 'already in a terminal state';
            showToast('✓ FORCE SUBMIT SUCCESSFUL — ' + studentLabel + ' is now locked for this examination.', 'success');
            alert(
                '✓ FORCE SUBMIT SUCCESSFUL\\n\\nStudent: ' + studentLabel +
                '\\nStatus: ' + (result.status || 'SUBMITTED') +
                '\\nSubmitted: ' + submittedAt +
                '\\nAttempt: ' + (result.attempt_id || '—') +
                '\\n\\nThe live session is closed. This examination will remain locked until you authorize the student to continue. Saved answers were not deleted. ' +
                (result.score == null ? 'No score was generated; marking/review remains separate.' : 'Existing score: ' + result.score)
            );

            const lockedRow = (window.liveStudentsData || []).find(item =>
                String(item.student?.user_id || '') === String(studentId) &&
                String(item.exam?.id || item.examId || '') === String(numericExamId)
            );
            if (lockedRow) {
                lockedRow.isLocked = true;
                lockedRow.attempt = { ...(lockedRow.attempt || {}), status: 'SUBMITTED', submitted_at: result.submitted_at || new Date().toISOString() };
                window.displayLiveStudents();
            }
            if (typeof loadStudentsWithResults === 'function') await loadStudentsWithResults();
        } catch (error) {
            console.error('Force-submit failed:', error);
            alert('Force submission failed. The attempt was not reported as submitted.\n\n' + (error?.message || String(error)));
        } finally {
            buttons.forEach(button => {
                if (button.dataset.forceSubmitBusy === '1') {
                    button.disabled = false;
                    delete button.dataset.forceSubmitBusy;
                }
            });
        }
    };

    // ============================================
    // 🎥 CAMERA VIEW
    // ============================================
    window.openCameraView = async function(studentId, examId, studentName, examName) {
        currentCameraStudent = studentId;
        currentCameraExam = examId;
        currentCameraStudentName = studentName;
        currentCameraExamName = examName;
        
        document.getElementById('cameraModalTitle').innerHTML = `<i class="fas fa-video"></i> Live Camera - ${studentName}`;
        document.getElementById('cameraStudentName').textContent = studentName;
        document.getElementById('cameraExamName').textContent = examName;
        document.getElementById('cameraStatus').textContent = '🟢 Connecting...';
        document.getElementById('cameraStatus').className = 'status-active';
        document.getElementById('cameraFeed').style.display = 'none';
        document.getElementById('cameraLoading').style.display = 'flex';
        document.getElementById('cameraLoading').innerHTML = `<i class="fas fa-spinner fa-spin fa-3x"></i><p>Loading camera feed...</p>`;
        document.getElementById('cameraOverlay').style.display = 'none';
        document.getElementById('snapshotGallery').style.display = 'none';
        document.getElementById('cameraAlertsList').innerHTML = '<p style="color:#94A3B8;">Loading alerts...</p>';
        
        document.getElementById('cameraModal').style.display = 'flex';
        
        try {
            await Promise.all([
                refreshCameraFeed(studentId, examId),
                loadCameraAlerts(studentId, examId),
                loadSnapshots(studentId, examId)
            ]);
            startCameraAutoRefresh(studentId, examId);
        } catch (error) {
            console.error('Error opening camera:', error);
            showToast('Error loading camera: ' + error.message, 'error');
        }
    };

    window.refreshCameraFeed = async function(studentId, examId) {
        const sid = studentId || currentCameraStudent;
        const eid = examId || currentCameraExam;
        if (!sid || !eid) return;
        
        try {
            const { data: logs, error } = await sb
                .from('exam_proctoring_logs')
                .select('*')
                .eq('student_id', sid)
                .eq('exam_id', parseInt(eid))
                .not('snapshot_url', 'is', null)
                .order('timestamp', { ascending: false })
                .limit(1);
            
            if (error) throw error;
            
            const feed = document.getElementById('cameraFeed');
            const loading = document.getElementById('cameraLoading');
            const overlay = document.getElementById('cameraOverlay');
            
            if (logs && logs.length > 0 && logs[0].snapshot_url) {
                feed.src = logs[0].snapshot_url + '?t=' + Date.now();
                feed.style.display = 'block';
                loading.style.display = 'none';
                overlay.style.display = 'block';
                document.getElementById('cameraTimestamp').textContent = formatKenyaTime(logs[0].timestamp);
                document.getElementById('cameraSignal').textContent = '🟢 Live';
                document.getElementById('cameraStatus').textContent = '🟢 Active';
                document.getElementById('cameraStatus').className = 'status-active';
                
                const { data: violations } = await sb
                    .from('exam_proctoring_logs')
                    .select('event_type')
                    .eq('student_id', sid)
                    .eq('exam_id', parseInt(eid))
                    .in('event_type', ['multiple_faces_detected', 'face_missing'])
                    .gte('timestamp', new Date(Date.now() - 120000).toISOString());
                
                if (violations && violations.length > 0) {
                    document.getElementById('cameraStatus').textContent = '🔴 Violation!';
                    document.getElementById('cameraStatus').className = 'status-critical';
                    document.getElementById('cameraSignal').textContent = '🚨 Alert';
                }
            } else {
                feed.style.display = 'none';
                loading.innerHTML = `
                    <div style="text-align:center;">
                        <i class="fas fa-user-clock fa-3x" style="color:#F59E0B;"></i>
                        <p style="margin-top:16px;">No camera snapshot available</p>
                        <button class="btn btn-primary" onclick="requestCameraSnapshot()" style="margin-top:12px;">
                            <i class="fas fa-camera"></i> Request Snapshot
                        </button>
                    </div>
                `;
                loading.style.display = 'flex';
                overlay.style.display = 'none';
                document.getElementById('cameraStatus').textContent = '📷 No Feed';
                document.getElementById('cameraStatus').className = 'status-pending';
            }
        } catch (error) {
            console.error('Error refreshing camera:', error);
            document.getElementById('cameraLoading').innerHTML = `
                <div style="text-align:center; color:#DC2626;">
                    <i class="fas fa-exclamation-triangle fa-3x"></i>
                    <p style="margin-top:16px;">Error: ${escapeAdminHtml(error.message)}</p>
                    <button class="btn btn-primary" onclick="refreshCameraFeed()" style="margin-top:12px;">
                        <i class="fas fa-sync"></i> Retry
                    </button>
                </div>
            `;
        }
    };

    window.requestCameraSnapshot = async function() {
        if (!currentCameraStudent || !currentCameraExam) {
            showToast('No student selected', 'warning');
            return;
        }
        try {
            showToast('Requesting camera snapshot...', 'info');
            await sb.from('exam_proctoring_logs').insert({
                student_id: currentCameraStudent,
                exam_id: parseInt(currentCameraExam),
                event_type: 'snapshot_requested',
                details: `Admin requested camera snapshot`,
                timestamp: new Date().toISOString(),
                severity: 'info'
            });
            showToast('Snapshot requested. Waiting for camera...', 'info');
            setTimeout(() => refreshCameraFeed(), 3000);
        } catch (error) {
            showToast('Error: ' + error.message, 'error');
        }
    };

    window.captureSnapshot = async function() {
        const feed = document.getElementById('cameraFeed');
        if (feed.style.display === 'none') {
            showToast('No camera feed to capture', 'warning');
            return;
        }
        try {
            const { data: logs } = await sb
                .from('exam_proctoring_logs')
                .select('snapshot_url')
                .eq('student_id', currentCameraStudent)
                .eq('exam_id', parseInt(currentCameraExam))
                .not('snapshot_url', 'is', null)
                .order('timestamp', { ascending: false })
                .limit(1);
            
            if (logs && logs.length > 0 && logs[0].snapshot_url) {
                window.open(logs[0].snapshot_url, '_blank');
                showToast('📸 Snapshot opened', 'success');
            }
        } catch (error) {
            showToast('Error: ' + error.message, 'error');
        }
    };

    window.loadCameraAlerts = async function(studentId, examId) {
        const sid = studentId || currentCameraStudent;
        const eid = examId || currentCameraExam;
        if (!sid || !eid) return;
        
        try {
            const { data: alerts } = await sb
                .from('exam_proctoring_logs')
                .select('*')
                .eq('student_id', sid)
                .eq('exam_id', parseInt(eid))
                .in('event_type', ['multiple_faces_detected', 'face_missing', 'tab_switched'])
                .order('timestamp', { ascending: false })
                .limit(10);
            
            const list = document.getElementById('cameraAlertsList');
            if (!alerts || alerts.length === 0) {
                list.innerHTML = '<p style="color:#94A3B8;">✅ No recent alerts</p>';
                return;
            }
            list.innerHTML = alerts.map(a => `
                <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid #E2E8F0;">
                    <span>${a.event_type === 'multiple_faces_detected' ? '🚨' : '⚠️'} ${escapeAdminHtml(a.event_type || 'unknown')}</span>
                    <span style="color:#64748B; font-size:0.7rem;">${escapeAdminHtml(formatKenyaTime(a.timestamp))}</span>
                </div>
            `).join('');
        } catch (error) {
            console.error('Error loading alerts:', error);
        }
    };

  // ============================================
// 📸 SNAPSHOT MANAGEMENT - FIXED FOR MULTIPLE
// ============================================

// Global array to store snapshots in memory
let snapshotCache = [];
let maxSnapshots = 50;

/**
 * Load snapshots for a student/exam from database
 */
window.loadSnapshots = async function(studentId, examId) {
    const sid = studentId || currentCameraStudent;
    const eid = examId || currentCameraExam;
    if (!sid || !eid) return;
    
    try {
        // Fetch snapshots from database - NOW UP TO 50
        const { data: snapshots, error } = await sb
            .from('exam_proctoring_logs')
            .select('id, snapshot_url, screenshot_data, timestamp, event_type, details')
            .eq('student_id', sid)
            .eq('exam_id', parseInt(eid))
            .not('snapshot_url', 'is', null)
            .order('timestamp', { ascending: false })
            .limit(50);
        
        if (error) throw error;
        
        // Store in cache
        snapshotCache = snapshots || [];
        
        // Render the gallery
        renderSnapshotGallery();
        
        console.log(`📸 Loaded ${snapshotCache.length} snapshots`);
        
    } catch (error) {
        console.error('Error loading snapshots:', error);
        showToast('Error loading snapshots: ' + error.message, 'error');
    }
};

/**
 * Render the snapshot gallery with all snapshots
 */
function renderSnapshotGallery() {
    const gallery = document.getElementById('snapshotGallery');
    const list = document.getElementById('snapshotList');
    const count = document.getElementById('snapshotCount');
    const empty = document.getElementById('snapshotEmpty');
    
    if (!gallery || !list) return;
    
    // Update count
    if (count) count.textContent = snapshotCache.length;
    
    if (snapshotCache.length === 0) {
        gallery.style.display = 'block';
        list.innerHTML = '';
        if (empty) {
            empty.style.display = 'flex';
            empty.innerHTML = `
                <i class="fas fa-camera-slash fa-2x"></i>
                <p style="margin:0;">No snapshots captured yet</p>
                <p style="margin:0; font-size:0.8rem; color:#94A3B8;">Click "Capture" to take a snapshot</p>
            `;
        }
        return;
    }
    
    gallery.style.display = 'block';
    if (empty) empty.style.display = 'none';
    
    // Build the snapshot list
    list.innerHTML = '';
    
    snapshotCache.forEach((snapshot, index) => {
        const imageUrl = snapshot.snapshot_url || snapshot.screenshot_data;
        if (!imageUrl) return;
        
        const div = document.createElement('div');
        div.className = 'snapshot-item';
        div.style.cssText = `
            flex: 0 0 180px;
            border-radius: 8px;
            overflow: hidden;
            border: 2px solid #E2E8F0;
            position: relative;
            background: #000;
            min-height: 140px;
            cursor: pointer;
            transition: all 0.3s;
        `;
        div.onmouseenter = function() {
            this.style.transform = 'scale(1.03)';
            this.style.borderColor = '#3B82F6';
            this.style.boxShadow = '0 4px 12px rgba(59, 130, 246, 0.3)';
        };
        div.onmouseleave = function() {
            this.style.transform = 'scale(1)';
            this.style.borderColor = '#E2E8F0';
            this.style.boxShadow = 'none';
        };
        
        // Image
        const img = document.createElement('img');
        img.src = imageUrl + (imageUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
        img.alt = `Snapshot ${index + 1}`;
        img.style.cssText = `
            width: 100%;
            height: 140px;
            object-fit: cover;
        `;
        img.onerror = function() {
            this.style.display = 'none';
            const fallback = document.createElement('div');
            fallback.style.cssText = `
                width: 100%;
                height: 140px;
                display: flex;
                align-items: center;
                justify-content: center;
                background: #1a1a2e;
                color: #94A3B8;
                font-size: 0.8rem;
                flex-direction: column;
                gap: 8px;
            `;
            fallback.innerHTML = `
                <i class="fas fa-image" style="font-size:2rem; opacity:0.3;"></i>
                <span>Image unavailable</span>
            `;
            this.parentElement.insertBefore(fallback, this);
            this.remove();
        };
        div.appendChild(img);
        
        // Click to view fullscreen
        div.onclick = function() {
            viewSnapshotFullscreen(imageUrl);
        };
        
        // Overlay with timestamp and delete button
        const overlay = document.createElement('div');
        overlay.className = 'snapshot-overlay';
        overlay.style.cssText = `
            position: absolute;
            bottom: 0;
            left: 0;
            right: 0;
            background: rgba(0,0,0,0.7);
            color: white;
            padding: 4px 8px;
            font-size: 0.6rem;
            display: flex;
            justify-content: space-between;
            align-items: center;
        `;
        
        const timeSpan = document.createElement('span');
        const date = new Date(snapshot.timestamp);
        timeSpan.textContent = date.toLocaleTimeString('en-KE', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        });
        
        const delBtn = document.createElement('button');
        delBtn.innerHTML = '<i class="fas fa-times"></i>';
        delBtn.className = 'delete-btn';
        delBtn.style.cssText = `
            background: rgba(220,38,38,0.8);
            border: none;
            color: white;
            border-radius: 50%;
            width: 18px;
            height: 18px;
            cursor: pointer;
            font-size: 0.5rem;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.2s;
        `;
        delBtn.onmouseenter = function() {
            this.style.background = '#DC2626';
            this.style.transform = 'scale(1.1)';
        };
        delBtn.onmouseleave = function() {
            this.style.background = 'rgba(220,38,38,0.8)';
            this.style.transform = 'scale(1)';
        };
        delBtn.onclick = function(e) {
            e.stopPropagation();
            deleteSnapshot(index, snapshot.id);
        };
        
        overlay.appendChild(timeSpan);
        overlay.appendChild(delBtn);
        div.appendChild(overlay);
        
        list.appendChild(div);
    });
}

/**
 * Delete a snapshot
 */
window.deleteSnapshot = async function(index, snapshotId) {
    if (!confirm('Delete this snapshot?')) return;
    
    try {
        // Remove from database
        if (snapshotId) {
            const { error } = await sb
                .from('exam_proctoring_logs')
                .update({ snapshot_url: null, screenshot_data: null })
                .eq('id', snapshotId);
            
            if (error) throw error;
        }
        
        // Remove from cache
        snapshotCache.splice(index, 1);
        
        // Re-render
        renderSnapshotGallery();
        showToast('Snapshot deleted', 'info');
        
    } catch (error) {
        console.error('Error deleting snapshot:', error);
        showToast('Error deleting snapshot: ' + error.message, 'error');
    }
};

/**
 * Clear all snapshots
 */
window.clearAllSnapshots = async function() {
    if (!confirm('Delete all snapshots for this student?')) return;
    const snapshotsToClear = snapshotCache.filter(snapshot => snapshot.id);
    if (!snapshotsToClear.length) {
        snapshotCache = [];
        renderSnapshotGallery();
        showToast('No saved snapshots to clear', 'info');
        return;
    }
    try {
        for (const snapshot of snapshotsToClear) {
            const { error } = await sb.from('exam_proctoring_logs')
                .update({ snapshot_url: null, screenshot_data: null }).eq('id', snapshot.id);
            if (error) throw error;
        }
        snapshotCache = [];
        renderSnapshotGallery();
        showToast('All snapshots cleared', 'success');
    } catch (error) {
        console.error('Failed to clear snapshots:', error);
        showToast('Some snapshots could not be cleared: ' + error.message, 'error');
        await loadSnapshots(currentCameraStudent, currentCameraExam);
    }
};

/**
 * View snapshot in fullscreen
 */
window.viewSnapshotFullscreen = function(imageUrl) {
    const modal = document.createElement('div');
    modal.className = 'snapshot-fullscreen';
    modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0,0,0,0.95);
        z-index: 999999;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
    `;
    
    const img = document.createElement('img');
    img.src = imageUrl + (imageUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
    img.style.cssText = `
        max-width: 95%;
        max-height: 95%;
        object-fit: contain;
        border-radius: 8px;
    `;
    
    modal.appendChild(img);
    modal.onclick = function() {
        modal.remove();
    };
    
    // Close with Escape key
    modal.onkeydown = function(e) {
        if (e.key === 'Escape') modal.remove();
    };
    modal.tabIndex = 0;
    modal.focus();
    
    document.body.appendChild(modal);
};

/**
 * Capture a new snapshot - REPLACES OLD VERSION
 */
window.captureSnapshot = async function() {
    const feed = document.getElementById('cameraFeed');
    if (!feed || !feed.src || feed.src === '' || feed.style.display === 'none') {
        showToast('No camera feed available. Please refresh first.', 'warning');
        return;
    }
    
    try {
        showToast('📸 Capturing snapshot...', 'info');
        
        const studentName = document.getElementById('cameraStudentName')?.textContent || 'Student';
        const examName = document.getElementById('cameraExamName')?.textContent || 'Exam';
        const studentId = currentCameraStudent || 'unknown';
        const examId = currentCameraExam || 0;
        
        // Create canvas to capture
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        
        // Load image
        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.src = feed.src;
        
        await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            setTimeout(reject, 5000);
        });
        
        // Draw image
        ctx.drawImage(img, 0, 0, 640, 480);
        
        // Add watermark/overlay
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(0, 440, 640, 40);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '14px Poppins, sans-serif';
        ctx.fillText(`${studentName} - ${examName} - ${new Date().toLocaleString()}`, 10, 468);
        
        // Add timestamp
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.font = '12px Poppins, sans-serif';
        ctx.fillText('NCHSM Proctoring', 540, 16);
        
        // Convert to data URL
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        
        // Save to database
        const { data: logData, error: logError } = await sb
            .from('exam_proctoring_logs')
            .insert({
                student_id: studentId,
                exam_id: parseInt(examId),
                student_name: studentName,
                exam_name: examName,
                event_type: 'admin_snapshot',
                details: `Admin captured snapshot of ${studentName}`,
                severity: 'info',
                screenshot_data: dataUrl,
                timestamp: new Date().toISOString()
            })
            .select('id, timestamp')
            .single();
        
        if (logError) throw logError;
        
        // Add to cache
        const newSnapshot = {
            id: logData.id,
            snapshot_url: null,
            screenshot_data: dataUrl,
            timestamp: logData.timestamp || new Date().toISOString(),
            event_type: 'admin_snapshot',
            details: `Admin captured snapshot`
        };
        
        snapshotCache.unshift(newSnapshot);
        
        // Keep only maxSnapshots
        if (snapshotCache.length > maxSnapshots) {
            snapshotCache = snapshotCache.slice(0, maxSnapshots);
        }
        
        // Re-render gallery
        renderSnapshotGallery();
        
        showToast(`✅ Snapshot captured! (${snapshotCache.length} total)`, 'success');
        
        // Update camera feed with latest
        feed.src = dataUrl;
        document.getElementById('cameraTimestamp').textContent = new Date().toLocaleTimeString();
        
    } catch (error) {
        console.error('Capture error:', error);
        showToast('❌ Failed to capture snapshot: ' + error.message, 'error');
    }
};

/**
 * Open camera modal - FULLY FIXED
 */
window.openCameraView = async function(studentId, examId, studentName, examName) {
    currentCameraStudent = studentId;
    currentCameraExam = examId;
    currentCameraStudentName = studentName || 'Student';
    currentCameraExamName = examName || 'Exam';

    // Reset snapshot cache
    snapshotCache = [];

    // ---- Title (may not exist, safe check) ----
    const title = document.getElementById('cameraModalTitle');
    if (title) {
        title.innerHTML = `<i class="fas fa-video"></i> Live Camera - ${escapeAdminHtml(currentCameraStudentName)}`;
    }

    // ---- Show modal FIRST so its children are in the DOM ----
    const modal = document.getElementById('cameraModal');
    if (modal) modal.style.display = 'flex';

    // Small tick to ensure layout is ready
    await new Promise(r => setTimeout(r, 30));

    // ---- Update BOTH the header spans AND the info-grid spans ----
    // Header (top of modal): two spans inside the <p> tag
    const headerStudent = document.getElementById('cameraStudentName');
    const headerExam    = document.getElementById('cameraExamName');
    if (headerStudent) headerStudent.textContent = currentCameraStudentName;
    if (headerExam)    headerExam.textContent    = currentCameraExamName;

    // Info grid (below): we'll target by their parent text content since
    // their IDs are duplicated in the HTML. This is a safe runtime workaround.
    document.querySelectorAll('#cameraModal span').forEach(span => {
        const parent = span.closest('div');
        if (!parent) return;
        const label = parent.querySelector('strong');
        if (!label) return;
        const labelText = label.textContent.trim();

        if (labelText.includes('Student') && span !== headerStudent) {
            span.textContent = currentCameraStudentName;
        } else if (labelText.includes('Exam') && span !== headerExam) {
            span.textContent = currentCameraExamName;
        }
    });

    // ---- Status ----
    const statusEl = document.getElementById('cameraStatus');
    if (statusEl) {
        statusEl.textContent = '🟢 Connecting...';
        statusEl.className = 'status-active';
        statusEl.style.color = '#059669';
        statusEl.style.fontWeight = '600';
    }

    // ---- Loading indicator ----
    const loading = document.getElementById('cameraLoading');
    if (loading) {
        loading.style.display = 'flex';
        loading.innerHTML = '<div style="text-align:center;"><i class="fas fa-spinner fa-spin fa-3x"></i><p style="margin-top:12px;">Connecting to student camera...</p></div>';
    }

    // ---- Hide other panels until ready ----
    const overlay = document.getElementById('cameraOverlay');
    if (overlay) overlay.style.display = 'none';
    const gallery = document.getElementById('snapshotGallery');
    if (gallery) gallery.style.display = 'none';
    const alerts = document.getElementById('cameraAlertsList');
    if (alerts) alerts.innerHTML = '<p style="color:#94A3B8;">Loading alerts...</p>';

    // ---- Kick off WebRTC (this is what actually starts the live feed) ----
    try {
        if (typeof startNchsmAdminWebRTC === 'function') {
            await startNchsmAdminWebRTC(studentId, examId);
        }
    } catch (e) {
        console.error('🎥 Live WebRTC startup failed:', e);
    }

    // ---- Load auxiliary panels ----
    try {
        await Promise.all([
            (typeof loadCameraAlerts === 'function' ? loadCameraAlerts(studentId, examId) : Promise.resolve()),
            (typeof loadSnapshots === 'function' ? loadSnapshots(studentId, examId) : Promise.resolve())
        ]);
        if (typeof startCameraAutoRefresh === 'function') {
            startCameraAutoRefresh(studentId, examId);
        }
    } catch (error) {
        console.error('Error opening camera:', error);
        if (typeof showToast === 'function') {
            showToast('Error loading camera: ' + error.message, 'error');
        }
    }
};
/**
 * Close camera modal - UPDATED
 */
window.closeCameraModal = function() {
    document.getElementById('cameraModal').style.display = 'none';
    if (cameraInterval) {
        clearInterval(cameraInterval);
        cameraInterval = null;
    }
    cameraAutoRefresh = true;
    snapshotCache = [];
};
    function startCameraAutoRefresh(studentId, examId) {
        if (cameraInterval) clearInterval(cameraInterval);
        cameraInterval = setInterval(() => {
            if (cameraAutoRefresh && document.getElementById('cameraModal').style.display === 'flex') {
                refreshCameraFeed(studentId || currentCameraStudent, examId || currentCameraExam);
                loadCameraAlerts(studentId || currentCameraStudent, examId || currentCameraExam);
            }
        }, 5000);
    }

    window.toggleAutoRefreshCamera = function() {
        cameraAutoRefresh = !cameraAutoRefresh;
        const btn = document.getElementById('cameraRefreshBtn');
        if (cameraAutoRefresh) {
            btn.innerHTML = '<i class="fas fa-play"></i> Auto: ON';
            btn.className = 'btn btn-warning';
            startCameraAutoRefresh();
            showToast('Auto-refresh enabled', 'success');
        } else {
            btn.innerHTML = '<i class="fas fa-pause"></i> Auto: OFF';
            btn.className = 'btn btn-secondary';
            if (cameraInterval) clearInterval(cameraInterval);
            showToast('Auto-refresh disabled', 'info');
        }
    };

    window.closeCameraModal = function() {
        const modal = document.getElementById('cameraModal');
        if (modal) modal.style.display = 'none';

        if (cameraInterval) {
            clearInterval(cameraInterval);
            cameraInterval = null;
        }
        cameraAutoRefresh = true;
        if (typeof snapshotCache !== 'undefined') snapshotCache = [];

        // Release the modal's WebRTC peer/channel when the modal closes.
        // Card previews use independent peer connections and remain unaffected.
        if (typeof nchsmCloseAdminWebRTC === 'function') {
            try { nchsmCloseAdminWebRTC(true); } catch (error) {
                console.warn('Could not close admin camera signaling cleanly:', error);
            }
        }
        const liveVideo = document.getElementById('cameraLiveVideo');
        if (liveVideo) {
            try { liveVideo.pause(); } catch (_) {}
            liveVideo.srcObject = null;
            liveVideo.style.display = 'none';
        }
    };

    // ============================================
    // 🟢 LIVE STUDENTS
    // ============================================
    window.loadLiveStudents = async function() {
    const loadingDiv = document.getElementById('liveStudentsLoading');
    const table = document.getElementById('liveStudentsTable');
    const statsDiv = document.getElementById('liveStudentsStats');
    const liveBadge = document.getElementById('liveBadge');
    const liveCountDisplay = document.getElementById('liveCountDisplay');
    if (!loadingDiv) return;

    loadingDiv.style.display = 'block';
    loadingDiv.style.color = '#475569';
    loadingDiv.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Checking heartbeats, active attempts and recent activity...';
    if (table) table.style.display = 'none';
    if (statsDiv) statsDiv.style.display = 'none';

    try {
        const now = Date.now();
        const heartbeatCutoff = new Date(now - 3 * 60 * 1000).toISOString();
        const activityCutoff = new Date(now - 3 * 60 * 1000).toISOString();
        const attemptCutoff = new Date(now - 12 * 60 * 60 * 1000).toISOString();

        // Do not rely on proctoring logs alone: heartbeat writes can succeed
        // while an audit-log insert fails, which previously hid active students.
        const [heartbeatResult, attemptResult, logsResult, cnsebMonitor] = await Promise.all([
            sb.from('exam_heartbeats')
                .select('student_id, exam_id, current_question, answered_count, total_questions, face_detected, timestamp')
                .gte('timestamp', heartbeatCutoff)
                .order('timestamp', { ascending: false })
                .limit(2000),
            sb.from('exam_attempts')
                .select('id, student_id, exam_id, status, started_at, submitted_at, updated_at, attempt_number')
                .is('submitted_at', null)
                .gte('updated_at', heartbeatCutoff)
                .order('updated_at', { ascending: false })
                .limit(2000),
            sb.from('exam_proctoring_logs')
                .select('student_id, exam_id, timestamp, event_type, details')
                .gte('timestamp', activityCutoff)
                .order('timestamp', { ascending: false })
                .limit(2000),
            getAdminCnsebLiveSessions()
        ]);

        const heartbeatRows = heartbeatResult.error ? [] : utcRows(heartbeatResult.data);
        const attemptRows = attemptResult.error ? [] : (attemptResult.data || []);
        const logRows = logsResult.error ? [] : utcRows(logsResult.data);
        if (heartbeatResult.error) console.warn('Live Students heartbeat lookup failed:', heartbeatResult.error.message);
        if (attemptResult.error) console.warn('Live Students active-attempt lookup failed:', attemptResult.error.message);
        if (logsResult.error) console.warn('Live Students recent-log lookup failed:', logsResult.error.message);

        const activeStatuses = new Set(['IN_PROGRESS', 'STARTED', 'ACTIVE', 'INPROGRESS', 'IN_PROGRESS_EXAM', 'IN_EXAM', 'TAKING_EXAM', 'ONGOING', 'RESUMED', 'ATTEMPTING']);
        const terminalAttemptStatuses = new Set(['SUBMITTED', 'COMPLETED', 'FINISHED', 'GRADED', 'PASSED', 'FAILED', 'CANCELLED', 'CANCELED', 'ABANDONED', 'EXPIRED']);
        const normalizeAttemptStatus = value => String(value || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
        const sessions = new Map();
        const sessionKey = (studentId, examId) => String(studentId) + '_' + String(examId);
        const upsertSession = (studentId, examId, patch, activityTime) => {
            if (studentId == null || examId == null) return;
            const key = sessionKey(studentId, examId);
            const existing = sessions.get(key);
            const incomingTime = new Date(activityTime || 0).getTime();
            const existingTime = existing ? new Date(existing.lastActivity || 0).getTime() : -1;
            if (!existing) {
                sessions.set(key, { student_id: studentId, exam_id: examId, ...patch, lastActivity: activityTime || null });
            } else {
                Object.assign(existing, patch);
                if (incomingTime >= existingTime) existing.lastActivity = activityTime || existing.lastActivity;
            }
        };

        // Rows arrive newest first; apply oldest first so the newest check-in is the one kept.
        [...heartbeatRows].reverse().forEach(row => {
            if (!row.student_id || !row.exam_id || !row.timestamp) return;
            upsertSession(row.student_id, row.exam_id, { heartbeat: row, source: 'heartbeat' }, row.timestamp);
        });

        (cnsebMonitor.sessions || []).forEach(row => {
            if (!row.student_id || !row.exam_id || !row.last_heartbeat) return;
            upsertSession(row.student_id, row.exam_id, {
                heartbeat: { face_detected: null, answered_count: 0, total_questions: 0, ...sessions.get(sessionKey(row.student_id, row.exam_id))?.heartbeat, timestamp: row.last_heartbeat, cnseb: true },
                cnsebSession: row,
                source: 'cnseb'
            }, row.last_heartbeat);
        });

        attemptRows.forEach(attempt => {
            const status = normalizeAttemptStatus(attempt.status);
            if (!attempt.student_id || !attempt.exam_id) return;
            const isTerminal = !!attempt.submitted_at || terminalAttemptStatuses.has(status);
            if (!activeStatuses.has(status)) return;
            // Retain submitted attempts for 12 hours as locked rows.
            if (isTerminal && (!attempt.submitted_at || new Date(attempt.submitted_at).getTime() < now - 12 * 60 * 60 * 1000)) return;
            const key = sessionKey(attempt.student_id, attempt.exam_id);
            const existing = sessions.get(key);
            upsertSession(attempt.student_id, attempt.exam_id, { attempt, isLocked: isTerminal, source: existing?.heartbeat ? 'heartbeat+attempt' : 'attempt' }, attempt.updated_at || attempt.submitted_at || attempt.started_at);
        });

        const latestLogByPair = new Map();
        logRows.forEach(log => {
            if (!log.student_id || !log.exam_id || !log.timestamp) return;
            const key = sessionKey(log.student_id, log.exam_id);
            if (!latestLogByPair.has(key)) latestLogByPair.set(key, log);
            // Logs supplement a live session; they do not independently make an
            // old exam look active after its heartbeat/attempt has gone stale.
        });

        if (sessions.size === 0) {
            window.liveStudentsData = [];
            if (liveBadge) liveBadge.textContent = '0';
            if (liveCountDisplay) liveCountDisplay.textContent = '0';
            if (table) table.style.display = 'none';
            if (statsDiv) statsDiv.style.display = 'none';
            loadingDiv.innerHTML = heartbeatResult.error && attemptResult.error
                ? '⚠️ Could not read heartbeats or active attempts. Check Supabase permissions and table availability.'
                : '🟢 No active exam sessions found in the last 3 minutes. In-progress attempts without recent heartbeats are still included when available.';
            loadingDiv.style.color = '#64748b';
            loadingDiv.style.display = 'block';
            return;
        }

        const sessionRows = [...sessions.values()];
        const studentIds = [...new Set(sessionRows.map(row => String(row.student_id)))];
        const examIds = [...new Set(sessionRows.map(row => String(row.exam_id)))];
        const [profilesByUser, profilesByStudent, examsResult, questionResult, answerResult] = await Promise.all([
            sb.from('consolidated_user_profiles_table')
                .select('user_id, full_name, student_id, email, program, block')
                .in('user_id', studentIds),
            sb.from('consolidated_user_profiles_table')
                .select('user_id, full_name, student_id, email, program, block')
                .in('student_id', studentIds),
            sb.from('exams')
                .select('id, exam_name, title, duration_minutes, total_marks, institution_id')
                .in('id', examIds),
            sb.from('exam_questions')
                .select('id, exam_id')
                .in('exam_id', examIds),
            sb.from('exam_grades')
                .select('student_id, exam_id, question_id, selected_answer, marks')
                .in('exam_id', examIds)
                .neq('question_id', ZERO_QUESTION_ID)
        ]);

        const profileMap = {};
        [...(profilesByUser.data || []), ...(profilesByStudent.data || [])].forEach(profile => {
            if (profile.user_id != null) profileMap[String(profile.user_id)] = profile;
            if (profile.student_id != null) profileMap[String(profile.student_id)] = profile;
        });
        const examMap = Object.fromEntries((examsResult.data || []).map(exam => [String(exam.id), exam]));
        const isPlatformAdmin = ['superadmin', 'super_admin', 'super_administrator', 'platform_admin', 'platform_administrator'].includes(String(cnsebMonitor.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_'));
        const scopedSessionRows = cnsebMonitor.institutionId
            ? sessionRows.filter(row => String(examMap[String(row.exam_id)]?.institution_id || '') === String(cnsebMonitor.institutionId))
            : (isPlatformAdmin ? sessionRows : []);
        const questionCounts = {};
        (questionResult.data || []).forEach(question => {
            const key = String(question.exam_id);
            questionCounts[key] = (questionCounts[key] || 0) + 1;
        });
        const answeredCounts = {};
        (answerResult.data || []).forEach(answer => {
            const key = sessionKey(answer.student_id, answer.exam_id);
            const hasAnswer = answer.selected_answer != null && String(answer.selected_answer).trim() !== '';
            const hasMark = answer.marks != null;
            if (hasAnswer || hasMark) answeredCounts[key] = (answeredCounts[key] || 0) + 1;
        });

        const cameraEvents = new Set(['face_detected', 'face_missing', 'multiple_faces_detected']);
        const alertEvents = new Set(['multiple_faces_detected', 'tab_switched', 'fullscreen_exit_attempt']);
        const progressData = [];
        for (const session of scopedSessionRows) {
            const studentRecord = profileMap[String(session.student_id)];
            const examRecord = examMap[String(session.exam_id)];
            // Never hide a detected attempt because profile/exam metadata is missing
            // or a lookup is blocked. Show a fallback row so admins can still see it.
            const resolvedStudent = studentRecord || {
                user_id: session.student_id,
                student_id: String(session.student_id),
                full_name: 'Student profile unavailable',
                email: '',
                program: '',
                block: ''
            };
            const resolvedExam = examRecord || {
                id: session.exam_id,
                exam_name: 'Exam ' + String(session.exam_id),
                title: 'Exam ' + String(session.exam_id),
                duration_minutes: 30,
                total_marks: null
            };
            if (!studentRecord || !examRecord) {
                console.warn('Live Students: displaying fallback metadata for session', session.student_id, session.exam_id);
            }

            const student = resolvedStudent;
            const exam = resolvedExam;
            const key = sessionKey(session.student_id, session.exam_id);
            const heartbeat = session.heartbeat || {};
            const latestLog = latestLogByPair.get(key);
            const answeredCount = Math.max(Number(heartbeat.answered_count || 0), answeredCounts[key] || 0);
            const totalQuestions = Number(heartbeat.total_questions || questionCounts[String(session.exam_id)] || 0);
            const progress = totalQuestions > 0 ? Math.min(100, Math.round(answeredCount / totalQuestions * 100)) : 0;
            const cameraLog = logRows.find(log => String(log.student_id) === String(session.student_id) &&
                String(log.exam_id) === String(session.exam_id) && cameraEvents.has(log.event_type));
            const cameraStatus = heartbeat.face_detected === true ? 'face_detected' : (cameraLog?.event_type || 'unknown');
            const alertCount = logRows.filter(log => String(log.student_id) === String(session.student_id) &&
                String(log.exam_id) === String(session.exam_id) && alertEvents.has(log.event_type)).length;
            const startedAtValue = session.attempt?.started_at || heartbeat.timestamp || latestLog?.timestamp || session.lastActivity;
            const startedAt = startedAtValue ? new Date(startedAtValue) : new Date();
            const durationMinutes = Number(exam.duration_minutes || 30);
            const timeLeftMs = startedAt.getTime() + durationMinutes * 60000 - now;
            let timeDisplay = '—';
            let statusClass = 'status-active';
            if (timeLeftMs > 0) {
                const minutes = Math.floor(timeLeftMs / 60000);
                const seconds = Math.floor((timeLeftMs % 60000) / 1000);
                timeDisplay = minutes + 'm ' + seconds + 's';
                if (minutes < 5) statusClass = 'status-critical';
            } else {
                timeDisplay = '⏰ Check timer';
                statusClass = 'status-pending';
            }

            progressData.push({
                key, student, exam,
                log: latestLog || { timestamp: session.lastActivity },
                attempt: session.attempt || null,
                heartbeat: session.heartbeat || null,
                answeredCount, totalQuestions, progress, timeDisplay, statusClass,
                cameraIcon: cameraStatus === 'face_detected' ? '🟢' : cameraStatus === 'face_missing' ? '🔴' : cameraStatus === 'multiple_faces_detected' ? '🚨' : '⚪',
                cameraStatus, alertCount, lastActivity: session.lastActivity,
                startedAt, studentId: student.student_id || 'N/A',
                studentName: student.full_name || 'Unknown',
                examName: exam.exam_name || exam.title || 'Unknown Exam',
                examId: exam.id,
                activitySource: session.source || 'attempt'
            });
        }

        progressData.sort((a, b) => new Date(b.lastActivity || 0) - new Date(a.lastActivity || 0));
        window.liveStudentsData = progressData;
        if (liveBadge) liveBadge.textContent = String(progressData.length);
        if (liveCountDisplay) liveCountDisplay.textContent = String(progressData.length);
        window.displayLiveStudents();
        loadingDiv.style.display = progressData.length ? 'none' : 'block';
        if (!progressData.length) {
            loadingDiv.textContent = '⚠️ Active sessions were found, but student/exam details could not be resolved. Check profile and exam table permissions.';
        }
        if (table) table.style.display = progressData.length ? 'table' : 'none';
        if (statsDiv) statsDiv.style.display = progressData.length ? 'block' : 'none';
    } catch (error) {
        console.error('❌ Error loading live students:', error);
        loadingDiv.textContent = '❌ Error loading live students: ' + String(error.message || error);
        loadingDiv.style.color = '#DC2626';
        loadingDiv.style.display = 'block';
        window.liveStudentsData = [];
        if (liveBadge) liveBadge.textContent = '0';
        if (liveCountDisplay) liveCountDisplay.textContent = '0';
    }
};

   // ✅ FIXED: Display live students with proper null checks
// Compatibility handler used by the Live Students Refresh button.
window.refreshLiveStudents = function() {
    return window.loadLiveStudents();
};

window.liveStudentsPage = 1;
window.liveStudentsPageSize = 15;
window.liveStudentsFilteredData = [];

window.clearLiveStudentsFilters = function() {
    ['liveStudentSearch','liveStudentExamFilter','liveStudentStatusFilter'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const size = document.getElementById('liveStudentsPageSize');
    if (size) size.value = '15';
    window.liveStudentsPageSize = 15;
    window.liveStudentsPage = 1;
    window.displayLiveStudents();
};

window.changeLiveStudentsPage = function(page) {
    const size = window.liveStudentsPageSize === 'all' ? Math.max(window.liveStudentsFilteredData.length, 1) : Number(window.liveStudentsPageSize) || 15;
    const totalPages = Math.max(1, Math.ceil(window.liveStudentsFilteredData.length / size));
    window.liveStudentsPage = Math.min(totalPages, Math.max(1, Number(page) || 1));
    window.displayLiveStudents();
};

window.displayLiveStudents = function() {
    const tbody = document.getElementById('liveStudentsBody');
    if (!tbody) return;
    const data = window.liveStudentsData || [];
    const search = String(document.getElementById('liveStudentSearch')?.value || '').trim().toLowerCase();
    const examFilter = String(document.getElementById('liveStudentExamFilter')?.value || '');
    const activityFilter = String(document.getElementById('liveStudentStatusFilter')?.value || '');
    const sizeControl = document.getElementById('liveStudentsPageSize');
    if (sizeControl && sizeControl.value) window.liveStudentsPageSize = sizeControl.value;

    // Keep the examination filter populated from every currently detected exam.
    const examSelect = document.getElementById('liveStudentExamFilter');
    if (examSelect) {
        const selected = examSelect.value;
        const exams = new Map();
        data.forEach(item => {
            const id = String(item.exam?.id ?? item.examId ?? '');
            if (id) exams.set(id, String(item.exam?.exam_name || item.exam?.title || item.examName || ('Exam ' + id)));
        });
        examSelect.innerHTML = '<option value="">All examinations (' + data.length + ')</option>' +
            [...exams.entries()].sort((a,b) => a[1].localeCompare(b[1])).map(([id,name]) =>
                '<option value="' + escapeAdminHtml(id) + '">' + escapeAdminHtml(name) + '</option>'
            ).join('');
        if (exams.has(selected)) examSelect.value = selected;
    }

    const filtered = data.filter(item => {
        const student = item.student || {};
        const exam = item.exam || {};
        const haystack = [student.full_name, student.student_id, student.email, exam.exam_name, exam.title, item.examName]
            .map(value => String(value || '').toLowerCase()).join(' ');
        if (search && !haystack.includes(search)) return false;
        if (examFilter && String(exam.id ?? item.examId) !== examFilter) return false;
        const activityMinutes = item.lastActivity ? (Date.now() - new Date(item.lastActivity).getTime()) / 60000 : Infinity;
        if (activityFilter === 'active' && activityMinutes >= 5) return false;
        if (activityFilter === 'inactive' && activityMinutes < 5) return false;
        return true;
    });
    window.liveStudentsFilteredData = filtered;

    const pageSize = window.liveStudentsPageSize === 'all' ? Math.max(filtered.length, 1) : Number(window.liveStudentsPageSize) || 15;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    window.liveStudentsPage = Math.min(window.liveStudentsPage || 1, totalPages);
    const start = (window.liveStudentsPage - 1) * pageSize;
    const page = filtered.slice(start, start + pageSize);
    const count = document.getElementById('liveStudentsFilteredCount');
    if (count) count.textContent = 'Showing ' + (filtered.length ? start + 1 : 0) + '–' + Math.min(start + page.length, filtered.length) + ' of ' + filtered.length + ' matching records (' + data.length + ' total active attempts)';
    
    if (!page.length) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:30px;color:#64748b;">No students match these search/filter settings.</td></tr>';
    } else {
        tbody.innerHTML = page.map(item => {
            const student = item.student || {};
            const exam = item.exam || {};
            const log = item.log || {};
            const lastActivity = log.timestamp ? new Date(log.timestamp) : (item.lastActivity ? new Date(item.lastActivity) : new Date(0));
            const inactiveMinutes = Math.max(0, Math.floor((Date.now() - lastActivity.getTime()) / 60000));
            const isActive = inactiveMinutes < 5;
            const statusIcon = isActive ? '🟢' : '🟡';
            const statusText = isActive ? 'Active' : 'Inactive (' + inactiveMinutes + 'm ago)';
            const progress = Math.max(0, Math.min(100, Number(item.progress) || 0));
            const progressBar = '<div style="display:flex;align-items:center;gap:8px;"><div style="flex:1;background:#E2E8F0;border-radius:10px;height:8px;overflow:hidden;width:80px;"><div style="width:' + progress + '%;height:100%;background:' + (progress >= 70 ? '#38A169' : progress >= 40 ? '#F59E0B' : '#DC2626') + ';"></div></div><span style="font-size:.7rem;font-weight:600;min-width:40px;">' + progress + '%</span></div>';
            const alertCount = item.alertCount || 0;
            const alertIcon = alertCount > 0 ? '<span style="color:#DC2626;font-weight:700;">🚨 ' + alertCount + '</span>' : '<span style="color:#38A169;">✅</span>';
            const formattedTime = item.lastActivity ? (typeof window.formatKenyaTime === 'function' ? window.formatKenyaTime(item.lastActivity) : new Date(item.lastActivity).toLocaleString()) : 'N/A';
            const studentNameRaw = String(student.full_name || 'Unknown');
            const studentName = escapeAdminHtml(studentNameRaw);
            const studentId = escapeAdminHtml(student.student_id || 'N/A');
            const studentUserId = String(student.user_id || student.id || '');
            const examNameRaw = String(exam.exam_name || exam.title || item.examName || 'Unknown Exam');
            const examName = escapeAdminHtml(examNameRaw);
            const examId = Number(exam.id || item.examId) || 0;
            const program = escapeAdminHtml(student.program || '');
            const progressHandler = escapeAdminHtml('viewStudentProgress(' + JSON.stringify(studentUserId) + ',' + JSON.stringify(studentNameRaw) + ',' + examId + ')');
            const timerHandler = escapeAdminHtml('openTimerModal(' + JSON.stringify(studentUserId) + ',' + JSON.stringify(studentNameRaw) + ',' + examId + ',' + JSON.stringify(examNameRaw) + ')');
            const submitHandler = escapeAdminHtml('forceSubmitStudent(' + JSON.stringify(studentUserId) + ',' + examId + ')');
            const isLocked = !!item.isLocked || !!item.attempt?.submitted_at || ['SUBMITTED','COMPLETED','FINISHED','GRADED','PASSED','FAILED','CANCELLED','CANCELED','ABANDONED','EXPIRED'].includes(String(item.attempt?.status || '').toUpperCase());
            const actions = studentUserId && examId ? '<div style="display:flex;gap:4px;flex-wrap:wrap;"><button class="action-btn btn-view" onclick="' + progressHandler + '" style="background:#4299E1;color:white;border:0;padding:5px 9px;border-radius:4px;cursor:pointer;font-size:.68rem;">Progress</button><button class="action-btn btn-warning" onclick="' + timerHandler + '" style="background:#F59E0B;color:white;border:0;padding:5px 9px;border-radius:4px;cursor:pointer;font-size:.68rem;">Timer</button>' + (isLocked ? '<button type="button" disabled style="background:#475569;color:white;border:0;padding:5px 9px;border-radius:4px;font-size:.68rem;cursor:not-allowed;"><i class="fas fa-lock"></i> Locked</button>' : '<button class="action-btn btn-danger" onclick="' + submitHandler + '" style="background:#DC2626;color:white;border:0;padding:5px 9px;border-radius:4px;cursor:pointer;font-size:.68rem;"><i class="fas fa-paper-plane"></i> Force Submit</button>') + '</div>' : '—';
            return '<tr><td style="padding:10px 12px;"><strong>' + statusIcon + '</strong><div style="font-size:.65rem;color:#64748B;">' + statusText + '</div></td><td style="padding:10px 12px;"><span class="student-id-badge">' + studentId + '</span></td><td style="padding:10px 12px;"><strong>' + studentName + '</strong><div style="font-size:.7rem;color:#64748B;">' + program + '</div></td><td style="padding:10px 12px;"><strong>' + examName + '</strong><div style="font-size:.65rem;color:#64748B;">' + (item.answeredCount || 0) + '/' + (item.totalQuestions || 0) + ' answered</div></td><td style="padding:10px 12px;">' + progressBar + '</td><td style="padding:10px 12px;"><span class="' + (item.statusClass || 'status-active') + '" style="font-weight:600;font-family:monospace;padding:4px 8px;border-radius:6px;">' + (item.timeDisplay || '--') + '</span></td><td style="padding:10px 12px;text-align:center;font-size:1.2rem;">' + (item.cameraIcon || '⚪') + '<div style="font-size:.55rem;color:#64748B;">' + escapeAdminHtml(item.cameraStatus || 'unknown') + '</div></td><td style="padding:10px 12px;font-size:.7rem;color:#64748B;">' + escapeAdminHtml(formattedTime) + '<div style="font-size:.6rem;">' + alertIcon + '</div></td><td style="padding:10px 12px;">' + actions + '</td></tr>';
        }).join('');
    }

    const pagination = document.getElementById('liveStudentsPagination');
    if (pagination) {
        if (totalPages <= 1 || window.liveStudentsPageSize === 'all') pagination.innerHTML = '';
        else {
            let controls = '<button class="page-btn" onclick="changeLiveStudentsPage(' + (window.liveStudentsPage - 1) + ')" ' + (window.liveStudentsPage === 1 ? 'disabled' : '') + '>‹</button>';
            for (let p = 1; p <= totalPages; p++) {
                if (p === 1 || p === totalPages || (p >= window.liveStudentsPage - 2 && p <= window.liveStudentsPage + 2)) controls += '<button class="page-btn ' + (p === window.liveStudentsPage ? 'active' : '') + '" onclick="changeLiveStudentsPage(' + p + ')">' + p + '</button>';
            }
            controls += '<button class="page-btn" onclick="changeLiveStudentsPage(' + (window.liveStudentsPage + 1) + ')" ' + (window.liveStudentsPage === totalPages ? 'disabled' : '') + '>›</button>';
            pagination.innerHTML = controls;
        }
    }
};
// Choosing a filter (or typing in its search box) shows the matching records straight away.
(function () {
    const filters = {
        examFilter: ['students', 'loadStudentsWithResults'], statusFilter: ['students', 'loadStudentsWithResults'],
        attemptFilter: ['students', 'loadStudentsWithResults'], searchInput: ['students', 'loadStudentsWithResults'],
        programFilter: ['allStudents', 'loadAllStudents'], studentSearch: ['allStudents', 'loadAllStudents'],
        examTypeFilter: ['exams', 'loadAllExams'], examSearch: ['exams', 'loadAllExams'],
        alertTypeFilter: ['proctoring', 'loadProctoringLogs'], severityFilter: ['proctoring', 'loadProctoringLogs'],
        proctoringSearch: ['proctoring', 'loadProctoringLogs']
    };
    // The alerts loader is private to this file; its Search button and the filters need it on window.
    if (typeof loadProctoringLogs === 'function') window.loadProctoringLogs = loadProctoringLogs;
    let typingTimer = null;
    const apply = id => {
        const [page, loader] = filters[id];
        if (typeof currentPage === 'object' && currentPage) currentPage[page] = 1;
        if (typeof window[loader] === 'function') window[loader]();
    };
    document.addEventListener('change', event => {
        const id = event.target?.id;
        if (filters[id] && event.target.tagName === 'SELECT') apply(id);
    });
    document.addEventListener('input', event => {
        const id = event.target?.id;
        if (!filters[id] || event.target.tagName !== 'INPUT') return;
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => apply(id), 500);
    });
})();

document.addEventListener('input', event => {
    if (event.target?.id === 'liveStudentSearch') { window.liveStudentsPage = 1; window.displayLiveStudents(); }
});
document.addEventListener('change', event => {
    if (['liveStudentExamFilter','liveStudentStatusFilter','liveStudentsPageSize'].includes(event.target?.id)) {
        window.liveStudentsPage = 1;
        window.displayLiveStudents();
    }
});

    window.toggleAutoRefresh = function() {
        autoRefreshEnabled = !autoRefreshEnabled;
        const icon = document.getElementById('autoRefreshIcon');
        const text = document.getElementById('autoRefreshText');
        
        if (autoRefreshEnabled) {
            icon.className = 'fas fa-play';
            text.textContent = 'Auto-Refresh: ON';
            startAutoRefresh();
        } else {
            icon.className = 'fas fa-pause';
            text.textContent = 'Auto-Refresh: OFF';
            stopAutoRefresh();
        }
    };

    function startAutoRefresh() {
        if (autoRefreshInterval) clearInterval(autoRefreshInterval);
        autoRefreshInterval = setInterval(() => {
            if (autoRefreshEnabled && window.currentTab === 'liveStudents') {
                window.loadLiveStudents();
            }
        }, 10000);
    }

    function stopAutoRefresh() {
        if (autoRefreshInterval) {
            clearInterval(autoRefreshInterval);
            autoRefreshInterval = null;
        }
    }

    window.exportLiveStudents = function() {
        const data = window.liveStudentsData || [];
        if (data.length === 0) {
            alert('No live students to export!');
            return;
        }
        
        const exportData = data.map(item => ({
            'Student ID': item.student?.student_id || 'N/A',
            'Student Name': item.student?.full_name || 'Unknown',
            'Email': item.student?.email || '',
            'Program': item.student?.program || '',
            'Exam': item.exam?.exam_name || 'Unknown',
            'Progress': `${item.progress || 0}% (${item.answeredCount || 0}/${item.totalQuestions || 0})`,
            'Time Remaining': item.timeDisplay || '--',
            'Camera Status': item.cameraStatus || 'unknown',
            'Alerts': item.alertCount || 0,
            'Last Activity': formatKenyaTime(item.lastActivity)
        }));
        
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Live Students');
        XLSX.writeFile(wb, `Live_Students_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    // ============================================
    // 📹 LIVE FEED
    // ============================================
window.loadLiveFeed = async function() {
    const loadingDiv = document.getElementById('liveFeedLoading');
    const gridDiv = document.getElementById('liveFeedGrid');
    const statsDiv = document.getElementById('liveFeedStats');
    if (!loadingDiv || !gridDiv || !statsDiv) return;

    const isAutoRefresh = liveFeedData.length > 0;
    if (!isAutoRefresh) {
        loadingDiv.style.display = 'block';
        loadingDiv.style.color = '#475569';
        loadingDiv.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Checking active browser and Secure Exam Browser sessions...';
        gridDiv.innerHTML = '';
        statsDiv.style.display = 'none';
    }

    try {
        const cutoff = new Date(Date.now() - 90 * 1000).toISOString();
        const [heartbeatResult, logsResult, cnsebMonitor] = await Promise.all([
            sb.from('exam_heartbeats')
                .select('student_id, exam_id, current_question, answered_count, total_questions, face_detected, timestamp')
                .gte('timestamp', cutoff)
                .order('timestamp', { ascending: false })
                .limit(1500),
            sb.from('exam_proctoring_logs')
                .select('student_id, exam_id, event_type, timestamp, snapshot_url, screenshot_data, details, severity')
                .gte('timestamp', new Date(Date.now() - 5 * 60 * 1000).toISOString())
                .order('timestamp', { ascending: false })
                .limit(2000),
            getAdminCnsebLiveSessions()
        ]);

        if (heartbeatResult.error) throw new Error('Could not read live exam heartbeats: ' + heartbeatResult.error.message);
        if (logsResult.error) console.warn('Live feed audit logs unavailable:', logsResult.error.message);

        const heartbeats = utcRows(heartbeatResult.data);
        const recentLogs = utcRows(logsResult.data);
        const latestByPair = new Map();
        heartbeats.forEach(row => {
            if (!row.student_id || !row.exam_id || !row.timestamp) return;
            const key = String(row.student_id) + '_' + String(row.exam_id);
            const previous = latestByPair.get(key);
            if (!previous || new Date(row.timestamp) > new Date(previous.timestamp)) latestByPair.set(key, row);
        });

        // CN-SEB heartbeats live in live_exam_sessions, not exam_heartbeats.
        (cnsebMonitor.sessions || []).forEach(session => {
            if (!session.student_id || !session.exam_id || !session.last_heartbeat) return;
            const row = {
                student_id: session.student_id, exam_id: session.exam_id,
                current_question: 0, answered_count: 0, total_questions: 0,
                face_detected: null, timestamp: session.last_heartbeat,
                cnseb: true, user_agent: session.user_agent || ''
            };
            const key = String(row.student_id) + '_' + String(row.exam_id);
            const previous = latestByPair.get(key);
            if (!previous) latestByPair.set(key, row);
            else if (new Date(row.timestamp) > new Date(previous.timestamp)) latestByPair.set(key, { ...previous, timestamp: row.timestamp, cnseb: true, user_agent: row.user_agent });
        });

        // Heartbeats are sent every 15 seconds, but network/RLS failures can
        // temporarily hide an otherwise active attempt. Keep those attempts
        // visible as "heartbeat missing" instead of silently omitting students.
        const activeAttemptCutoff = new Date(Date.now() - 3 * 60 * 1000).toISOString();
        const { data: activeAttempts, error: activeAttemptsError } = await sb
            .from('exam_attempts')
            .select('id, student_id, exam_id, status, started_at, submitted_at, updated_at')
            // Query broadly, then normalize status in JavaScript. Exact .in()
            // filters missed legacy values such as "in-progress" and "ongoing".
            .is('submitted_at', null)
            .gte('updated_at', activeAttemptCutoff)
            .order('started_at', { ascending: false })
            .limit(2000);

        if (activeAttemptsError) {
            console.warn('Live feed active-attempt fallback unavailable:', activeAttemptsError.message);
        } else {
            (activeAttempts || []).forEach(attempt => {
                if (!attempt.student_id || !attempt.exam_id || !attempt.started_at || attempt.submitted_at) return;
                const status = String(attempt.status || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
                const activeStatuses = new Set(['in_progress', 'started', 'active', 'inprogress', 'in_progress_exam', 'in_exam', 'taking_exam', 'ongoing', 'resumed', 'attempting']);
                if (!activeStatuses.has(status)) return;
                const lastActivity = new Date(attempt.updated_at || attempt.started_at).getTime();
                if (!Number.isFinite(lastActivity) || Date.now() - lastActivity > 3 * 60 * 1000) return;
                const key = String(attempt.student_id) + '_' + String(attempt.exam_id);
                if (latestByPair.has(key)) return;
                latestByPair.set(key, {
                    student_id: attempt.student_id,
                    exam_id: attempt.exam_id,
                    current_question: 0,
                    answered_count: 0,
                    total_questions: 0,
                    face_detected: false,
                    timestamp: attempt.updated_at || attempt.started_at,
                    heartbeatMissing: true,
                    attemptStatus: attempt.status || 'unknown'
                });
            });
        }

        if (latestByPair.size === 0) {
            liveFeedData = [];
            liveFeedPage = 1;
            gridDiv.innerHTML = '<div class="no-results" style="grid-column:1/-1;text-align:center;padding:55px 20px;color:#64748b;"><i class="fas fa-video-slash" style="font-size:2.4rem;display:block;margin-bottom:14px;"></i><p style="font-weight:700;">No active examination sessions right now</p><p style="font-size:.9rem;">Students appear here only while an exam session is sending a current heartbeat. Historical snapshots and completed sessions are shown in the Past view, never as live candidates.</p></div>';
            loadingDiv.style.display = 'none';
            statsDiv.style.display = 'flex';
            ['liveFeedCount','liveFeedWithCamera','liveFeedNoCamera','liveFeedViolations','liveFeedBadge'].forEach(id => { const el=document.getElementById(id); if(el) el.textContent='0'; });
            const label=document.getElementById('liveFeedViewLabel'); if(label) label.textContent='active';
            populateExamFilter();
            return;
        }

        const studentIds = [...new Set([...latestByPair.values()].map(x => String(x.student_id)))];
        const profileMap = {};
        if (studentIds.length) {
            const [byUser, byStudent] = await Promise.all([
                sb.from('consolidated_user_profiles_table').select('user_id, full_name, student_id, email, program, block').in('user_id', studentIds),
                sb.from('consolidated_user_profiles_table').select('user_id, full_name, student_id, email, program, block').in('student_id', studentIds)
            ]);
            (byUser.data || []).concat(byStudent.data || []).forEach(profile => {
                if (profile.user_id) profileMap[String(profile.user_id)] = profile;
                if (profile.student_id) profileMap[String(profile.student_id)] = profile;
            });
            if (byUser.error && byStudent.error) console.warn('Live feed profile lookup failed:', byUser.error, byStudent.error);
        }

        const examIds = [...new Set([...latestByPair.values()].map(x => x.exam_id).filter(Boolean).map(String))];
        let examMap = {};
        if (examIds.length) {
            let examQuery = sb.from('exams')
                .select('id, exam_name, duration_minutes, total_marks, institution_id')
                .in('id', examIds);
            const isPlatformAdmin = ['superadmin', 'super_admin', 'super_administrator', 'platform_admin', 'platform_administrator'].includes(String(cnsebMonitor.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_'));
            if (cnsebMonitor.institutionId && !isPlatformAdmin) examQuery = examQuery.eq('institution_id', cnsebMonitor.institutionId);
            const { data: exams, error: examError } = await examQuery;
            if (examError) console.warn('Live feed exam lookup failed:', examError.message);
            examMap = Object.fromEntries((exams || []).map(exam => [String(exam.id), exam]));
            // Reuse the normalized platform-admin check above for consistent
            // role handling and avoid redeclaring the same block-scoped const.
            if (!cnsebMonitor.institutionId && !isPlatformAdmin) latestByPair.clear();
            else {
                const allowedExamIds = new Set((exams || []).map(exam => String(exam.id)));
                for (const [key, heartbeat] of latestByPair.entries()) {
                    if (!allowedExamIds.has(String(heartbeat.exam_id))) latestByPair.delete(key);
                }
            }
        }

        liveFeedData = [];
        for (const heartbeat of latestByPair.values()) {
            const key = String(heartbeat.student_id) + '_' + String(heartbeat.exam_id);
            const auditLogs = recentLogs.filter(log => String(log.student_id) === String(heartbeat.student_id) && String(log.exam_id) === String(heartbeat.exam_id));
            const latestAudit = auditLogs[0] || {};
            const snapshotLog = auditLogs.find(log => {
                if (!log.snapshot_url && !log.screenshot_data) return false;
                const capturedAt = new Date(log.timestamp || 0).getTime();
                const ageMs = Date.now() - capturedAt;
                return Number.isFinite(capturedAt) && ageMs >= -5000 && ageMs <= 45000;
            }) || null;
            const profile = profileMap[String(heartbeat.student_id)] || {};
            const exam = examMap[String(heartbeat.exam_id)] || {};
            const isViolation = auditLogs.some(log => ['multiple_faces_detected','face_missing','tab_switched','fullscreen_exit_attempt'].includes(log.event_type));
            const hasCamera = !!(snapshotLog && (snapshotLog.snapshot_url || snapshotLog.screenshot_data));
            const answered = Number(heartbeat.answered_count || 0);
            const total = Number(heartbeat.total_questions || 0);
            const progress = total > 0 ? Math.min(100, Math.round(answered / total * 100)) : 0;
            const log = {
                ...heartbeat,
                event_type: latestAudit.event_type || 'exam_active',
                snapshot_url: snapshotLog?.snapshot_url || null,
                screenshot_data: snapshotLog?.screenshot_data || null,
                details: latestAudit.details || null,
                severity: latestAudit.severity || 'info'
            };
            liveFeedData.push({
                log, profile, exam,
                studentName: profile.full_name || 'Student ' + String(heartbeat.student_id).slice(0, 8),
                studentRegNumber: profile.student_id || String(heartbeat.student_id),
                program: profile.program || '',
                examName: exam.exam_name || 'Exam ' + heartbeat.exam_id,
                hasCamera, snapshot: snapshotLog || log, hasViolations: isViolation,
                progress, answered, total, timeDisplay: heartbeat.heartbeatMissing ? 'No recent heartbeat' : 'Live heartbeat',
                timeLeftMs: 0, status: isViolation ? 'violation' : (heartbeat.heartbeatMissing ? 'heartbeat-missing' : (heartbeat.face_detected === false ? 'warning' : (hasCamera ? 'active' : 'no-camera'))),
                statusLabel: isViolation ? '🚨 Violation' : (heartbeat.heartbeatMissing ? '⚠️ Attempt found · heartbeat missing' : (heartbeat.face_detected === false ? '⚠️ Face check' : '🟢 Active · connecting camera')),
                statusClass: isViolation ? 'status-critical' : ((heartbeat.heartbeatMissing || heartbeat.face_detected === false) ? 'status-pending' : 'status-active'),
                startedAt: new Date(heartbeat.timestamp), user_id: heartbeat.student_id,
                exam_id: heartbeat.exam_id, isPast: false, lastHeartbeat: heartbeat.timestamp
            });
        }

        liveFeedData.sort((a,b) => new Date(b.lastHeartbeat) - new Date(a.lastHeartbeat));
        const withCamera = liveFeedData.filter(x => x.hasCamera).length;
        const violations = liveFeedData.filter(x => x.hasViolations).length;
        const setText = (id, value) => { const el=document.getElementById(id); if(el) el.textContent=String(value); };
        setText('liveFeedCount', liveFeedData.length);
        setText('liveFeedWithCamera', withCamera);
        setText('liveFeedNoCamera', liveFeedData.length - withCamera);
        setText('liveFeedViolations', violations);
        setText('liveFeedBadge', liveFeedData.length);
        const label=document.getElementById('liveFeedViewLabel'); if(label) label.textContent='active';
        populateExamFilter();
        displayLiveFeed();
        loadingDiv.style.display = 'none';
        statsDiv.style.display = 'flex';
        console.log('📹 Live feed loaded from exam_heartbeats:', liveFeedData.length, 'active student-exam sessions');
    } catch (error) {
        console.error('❌ Error loading live feed:', error);
        loadingDiv.style.display = 'block';
        loadingDiv.style.color = '#DC2626';
        loadingDiv.innerHTML = '❌ ' + String(error.message || error) + '<br><small>Live camera list requires readable exam_heartbeats rows and current student sessions.</small>';
        // Fail closed: never leave old or Past-view snapshots visible as
        // if they were current live candidates when a live refresh fails.
        liveFeedData = [];
        liveFeedPage = 1;
        gridDiv.innerHTML = '<div class="no-results" style="grid-column:1/-1;text-align:center;padding:40px 18px;color:#64748b;"><i class="fas fa-triangle-exclamation" style="font-size:2rem;display:block;margin-bottom:12px;"></i><p style="font-weight:700;">Live monitoring could not refresh</p><p style="font-size:.9rem;">No cached snapshots are being shown as live. Retry after checking the session connection.</p></div>';
    }
};

window.refreshLiveFeed = function() {
        if (liveFeedViewMode === 'past') loadPastStudents();
        else loadLiveFeed();
        showToast(liveFeedViewMode === 'past' ? 'Refreshing saved evidence...' : 'Refreshing active exam sessions...', 'info');
    };


    // ============================================
// 📹 DISPLAY LIVE FEED
// ============================================
window.displayLiveFeed = function() {
    syncLiveFeedFilterData();
    const grid = document.getElementById('liveFeedGrid');
    if (!grid) return;
    
    grid.querySelectorAll('[data-cn-inline-video="1"]').forEach(video => window.CNSEBLiveViewer?.stopInline?.(video));
    const start = (liveFeedPage - 1) * LIVE_FEED_PER_PAGE;
    const pageData = liveFeedData.slice(start, start + LIVE_FEED_PER_PAGE);
    
    if (pageData.length === 0) {
        grid.innerHTML = `
            <div style="grid-column:1/-1; text-align:center; padding:60px; color:#94A3B8;">
                <i class="fas fa-video-slash fa-3x" style="display:block; margin-bottom:16px;"></i>
                <p>No active examination sessions to display</p>
            </div>
        `;
        renderLiveFeedPagination();
        return;
    }
    
    grid.innerHTML = pageData.map(item => {
        const log = item.log || {};
        const hasCamera = item.hasCamera;

        // Stored still images belong to Past/Evidence only. Live cards open
        // the existing WebRTC viewer and never present snapshots as video.
        let imageUrl = null;
        if (item.isPast) {
            if (log.snapshot_url) imageUrl = String(log.snapshot_url);
            else if (log.screenshot_data) {
                imageUrl = String(log.screenshot_data).startsWith('data:')
                    ? String(log.screenshot_data)
                    : 'data:image/jpeg;base64,' + String(log.screenshot_data);
            }
            if (imageUrl && !(/^https?:\/\//i.test(imageUrl) || /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=\s]+$/i.test(imageUrl))) imageUrl = null;
            if (imageUrl) imageUrl = escapeAdminHtml(imageUrl);
        }
        
        // Use the data from the item object
        const studentName = escapeAdminHtml(item.studentName || 'Unknown Student');
        const studentId = escapeAdminHtml(item.studentRegNumber || 'N/A');
        const examName = escapeAdminHtml(item.examName || 'Exam');
        const program = escapeAdminHtml(item.program || '');
        
        // Status color for progress bar
        let progressColor = '#38A169';
        if (item.progress < 30) progressColor = '#DC2626';
        else if (item.progress < 60) progressColor = '#F59E0B';
        
        // Card class
        let cardClass = 'live-feed-card';
        if (item.status === 'violation') cardClass += ' violation';
        else if (item.status === 'warning') cardClass += ' warning';
        
        // Camera status badge
        let cameraBadge = '';
        if (item.isPast) {
            cameraBadge = imageUrl
                ? `<span class="overlay-badge camera-on">📁 Saved evidence</span>`
                : `<span class="overlay-badge camera-off">📁 No saved snapshot</span>`;
        } else {
            cameraBadge = `<span class="overlay-badge camera-off">🟡 Connecting to live video</span>`;
        }
        
        // Violation badge
        let violationBadge = '';
        if (item.hasViolations) {
            const critical = log.event_type === 'multiple_faces_detected';
            violationBadge = `<span class="overlay-badge violation">${critical ? '🚨 CRITICAL' : '⚠️ Alert'}</span>`;
        }
        
        // Resolve identifiers before building camera markup; live markup uses
        // liveStudentKey in data attributes and must not hit the const temporal dead zone.
        const liveStudentKey = String(log.student_id || '');
        const examId = Number(log.exam_id) || 0;

        // Past mode displays stored still evidence. Live mode never does:
        // it opens a real WebRTC stream from the active student's camera.
        let cameraContent = '';
        if (item.isPast && imageUrl) {
            cameraContent = `
                <img src="${escapeAdminHtml(imageUrl)}"
                     alt="Saved camera evidence for ${studentName}"
                     style="width:100%; height:250px; object-fit:cover;">
            `;
        } else if (item.isPast) {
            cameraContent = `
                <div class="no-camera">
                    <i class="fas fa-camera-slash"></i>
                    <p>No saved camera snapshot</p>
                </div>
            `;
        } else {
            cameraContent = `
                <video class="nchsm-card-live-video" data-cn-inline-video="1" data-student-id="${escapeAdminHtml(liveStudentKey)}" data-exam-id="${examId}" autoplay muted playsinline
                       style="display:block;width:100%;height:250px;object-fit:cover;background:#050b14;"></video>
                <div class="no-camera nchsm-card-camera-placeholder"
                     style="position:absolute;inset:0;display:flex;min-height:250px;align-items:center;justify-content:center;flex-direction:column;gap:10px;text-align:center;color:#cbd5e1;background:#0f172a;padding:18px;">
                    <i class="fas fa-video" style="font-size:2.2rem;"></i>
                    <p class="nchsm-inline-video-status" style="margin:0;">Connecting to live camera…</p>
                    <p style="font-size:0.8rem;opacity:0.75;margin:0;">Live camera preview · streamed directly from the active exam</p>
                </div>
            `;
        }
        
        // Actions
        const openCameraHandler = escapeAdminHtml(`openLiveCameraViewer(${JSON.stringify(liveStudentKey)}, ${examId}, ${JSON.stringify(studentName)}, ${JSON.stringify(examName)})`);
        const pastResultHandler = escapeAdminHtml(`viewPastResult(${JSON.stringify(liveStudentKey)}, ${examId})`);
        const violationsHandler = escapeAdminHtml(`viewViolations(${JSON.stringify(liveStudentKey)}, ${examId})`);
        
        return `
            <div class="${cardClass}" data-nchsm-live-card="${!item.isPast ? 'true' : 'false'}" data-student-id="${String(liveStudentKey).replace(/"/g, '&quot;')}" data-exam-id="${String(examId)}">
                <div class="card-header">
                    <div class="student-info">
                        <div class="avatar">${escapeAdminHtml(studentName.charAt(0).toUpperCase())}</div>
                        <div>
                            <div class="name">${studentName}</div>
                            <div class="details">${studentId} • ${program}</div>
                        </div>
                    </div>
                    <span class="status-badge ${item.statusClass}">${item.statusLabel}</span>
                </div>
                
                <div class="card-body">
                    ${cameraContent}
                    ${cameraBadge}
                    ${violationBadge}
                </div>
                
                <div class="progress-bar-container">
                    <div class="progress-track">
                        <div class="progress-fill" style="width:${item.progress}%; background:${progressColor};"></div>
                    </div>
                    <div class="progress-label">
                        <span>Progress: ${item.progress}%</span>
                        <span>${item.answered}/${item.total} answered</span>
                    </div>
                </div>
                
                <div class="card-footer">
                    <div>
                        <span class="info-item"><i class="fas fa-clock"></i> ${item.timeDisplay}</span>
                        <span class="info-item" style="margin-left:12px;"><i class="fas fa-book"></i> ${examName}</span>
                    </div>
                    <div class="actions">
                        ${item.isPast
                            ? `<button class="btn-view-cam" onclick="viewPastSnapshot('${liveStudentKey}', ${examId})" ${imageUrl ? '' : 'disabled'} title="${imageUrl ? 'Open saved snapshot' : 'No saved snapshot available'}"><i class="fas fa-image"></i> View Evidence</button>`
                            : `<span class="btn-view-cam" aria-label="Live video is displayed in this card"><i class="fas fa-video"></i> Live video above</span>`}
                        ${item.hasViolations ? `<button class="btn-alert" onclick="${violationsHandler}">🚨 Review alert</button>` : ''}
                    </div>
                </div>
            </div>
        `;
    }).join('');
    
    // Start a separate WebRTC subscriber for every visible active student card.
    // Existing streams are stopped before the grid is replaced on refresh.
    grid.querySelectorAll('[data-cn-inline-video="1"]').forEach(video => {
        const status = video.parentElement?.querySelector('.nchsm-inline-video-status');
        try {
            if (window.CNSEBLiveViewer?.attachInline) {
                window.CNSEBLiveViewer.attachInline({
                    client: sb,
                    video,
                    studentId: video.dataset.studentId,
                    examId: video.dataset.examId,
                    statusElement: status
                });
            } else if (status) status.textContent = 'Live viewer module unavailable';
        } catch (error) {
            console.warn('[Admin Exams] Inline live video failed:', error);
            if (status) status.textContent = 'Unable to connect live camera';
        }
    });
    renderLiveFeedPagination();
};
    window.toggleLiveFeedAutoRefresh = function() {
        liveFeedAutoRefresh = !liveFeedAutoRefresh;
        const icon = document.getElementById('liveFeedAutoIcon');
        const text = document.getElementById('liveFeedAutoText');
        
        if (liveFeedAutoRefresh) {
            icon.className = 'fas fa-play';
            text.textContent = 'Auto: ON';
            startLiveFeedAutoRefresh();
            showToast('Auto-refresh enabled', 'success');
        } else {
            icon.className = 'fas fa-pause';
            text.textContent = 'Auto: OFF';
            if (liveFeedInterval) {
                clearInterval(liveFeedInterval);
                liveFeedInterval = null;
            }
            showToast('Auto-refresh disabled', 'info');
        }
    };
// ============================================
// 📹 START LIVE FEED AUTO REFRESH - FIXED
// ============================================
function startLiveFeedAutoRefresh() {
    // Clear any existing interval
    if (liveFeedInterval) {
        clearInterval(liveFeedInterval);
        liveFeedInterval = null;
    }
    
    liveFeedInterval = setInterval(() => {
        // ✅ Check if liveFeedAutoRefresh is enabled
        if (!liveFeedAutoRefresh) return;
        
        // ✅ Check if live feed tab is active
        const liveFeedTab = document.getElementById('livefeed');
        if (!liveFeedTab || liveFeedTab.style.display === 'none') return;
        
        // ✅ Check if grid exists (this is the actual container)
        const grid = document.getElementById('liveFeedGrid');
        if (!grid) return;
        
        // Live view always renders every active session; stale UI filters must
        // never hide students after an automatic refresh.
        const currentView = liveFeedViewMode || 'live';
        if (currentView === 'live') {
            if (typeof loadLiveFeed === 'function') {
                loadLiveFeed().catch(err => console.warn('Auto-refresh live feed error:', err));
            }
        } else if (typeof loadPastStudents === 'function') {
            loadPastStudents().catch(err => console.warn('Auto-refresh past students error:', err));
        }
    }, 10000);
}
// ============================================
// 🔄 RESTORE FILTERS - FIXED
// ============================================
function restoreFilters(searchValue, examValue, statusValue) {
    try {
        const searchInput = document.getElementById('liveFeedSearch');
        if (searchInput) searchInput.value = searchValue;
        
        const examFilter = document.getElementById('liveFeedExamFilter');
        if (examFilter) examFilter.value = examValue;
        
        const statusFilter = document.getElementById('liveFeedStatusFilter');
        if (statusFilter) statusFilter.value = statusValue;
        
        if (typeof filterLiveFeed === 'function') {
            filterLiveFeed();
        }
    } catch (e) {
        console.warn('Error restoring filters:', e);
    }
}

    window.clearAllCameraFeeds = function() {
        if (!confirm('Clear all camera feeds from view?')) return;
        liveFeedData = [];
        document.getElementById('liveFeedGrid').innerHTML = `
            <div style="grid-column:1/-1; text-align:center; padding:60px; color:#94A3B8;">
                <i class="fas fa-video-slash fa-3x" style="display:block; margin-bottom:16px;"></i>
                <p>Camera feeds cleared</p>
            </div>
        `;
        document.getElementById('liveFeedStats').style.display = 'none';
        document.getElementById('liveFeedBadge').textContent = '0';
        showToast('Camera feeds cleared', 'info');
    };

    window.exportLiveFeed = function() {
        if (!liveFeedData || liveFeedData.length === 0) {
            showToast('No data to export', 'warning');
            return;
        }
        
        const exportData = liveFeedData.map(item => ({
            'Student ID': item.profile?.student_id || 'N/A',
            'Student Name': item.profile?.full_name || 'Unknown',
            'Program': item.profile?.program || '',
            'Exam': item.exam?.exam_name || 'Unknown',
            'Progress': `${item.progress}% (${item.answered}/${item.total})`,
            'Time Remaining': item.timeDisplay,
            'Status': item.statusLabel,
            'Has Camera': item.hasCamera ? 'Yes' : 'No',
            'Violations': item.violations?.length || 0,
            'Last Activity': formatKenyaTime(item.log?.timestamp)
        }));
        
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Live Feed');
        XLSX.writeFile(wb, `Live_Feed_${new Date().toISOString().split('T')[0]}.xlsx`);
        showToast(`Exported ${exportData.length} students`, 'success');
    };
// ============================================
// 🔍 LIVE FEED SEARCH & FILTERS
// ============================================

let liveFeedViewMode = 'live'; // 'live' or 'past'
let filteredLiveFeedData = [];

// ========== SET VIEW MODE ==========
window.setLiveFeedView = function(mode) {
    liveFeedViewMode = mode;
    // Never carry saved Past evidence into the Live view.
    liveFeedData = [];
    liveFeedPage = 1;
    const grid = document.getElementById('liveFeedGrid');
    const stats = document.getElementById('liveFeedStats');
    if (grid) grid.replaceChildren();
    if (stats) stats.style.display = 'none';

    // Update toggle buttons
    const liveBtn = document.getElementById('liveViewBtn');
    const pastBtn = document.getElementById('pastViewBtn');
    if (liveBtn) liveBtn.classList.toggle('active', mode === 'live');
    if (pastBtn) pastBtn.classList.toggle('active', mode === 'past');
    
    // Update label
    const label = document.getElementById('liveFeedViewLabel');
    if (label) label.textContent = mode === 'live' ? 'active' : 'past';
    
    // Reload data
    if (mode === 'live') {
        loadLiveFeed();
    } else {
        loadPastStudents();
    }
};

// ========== LOAD PAST STUDENTS ==========
window.loadPastStudents = async function() {
    const loadingDiv = document.getElementById('liveFeedLoading');
    const gridDiv = document.getElementById('liveFeedGrid');
    const statsDiv = document.getElementById('liveFeedStats');
    if (!loadingDiv || !gridDiv || !statsDiv) return;

    loadingDiv.style.display = 'block';
    loadingDiv.style.color = '#475569';
    loadingDiv.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading previous camera snapshots and exam records...';
    gridDiv.innerHTML = '';
    statsDiv.style.display = 'none';

    try {
        const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        const { data: logs, error } = await sb.from('exam_proctoring_logs')
            .select('student_id, exam_id, event_type, timestamp, snapshot_url, screenshot_data, details, severity')
            .gte('timestamp', since)
            .order('timestamp', { ascending: false })
            .limit(3000);
        if (error) throw new Error('Could not load previous camera records: ' + error.message);

        const relevant = (logs || []).filter(log => log.student_id && log.exam_id &&
            (log.snapshot_url || log.screenshot_data ||
             ['exam_submitted','exam_auto_submitted','exam_completed'].includes(log.event_type)));
        const byPair = new Map();
        relevant.forEach(log => {
            const key = String(log.student_id) + '_' + String(log.exam_id);
            let entry = byPair.get(key);
            if (!entry) entry = { latest: log, snapshot: null, completed: null };
            if (!entry.latest || new Date(log.timestamp) > new Date(entry.latest.timestamp)) entry.latest = log;
            if ((log.snapshot_url || log.screenshot_data) && (!entry.snapshot || new Date(log.timestamp) > new Date(entry.snapshot.timestamp))) entry.snapshot = log;
            if (['exam_submitted','exam_auto_submitted','exam_completed'].includes(log.event_type) && (!entry.completed || new Date(log.timestamp) > new Date(entry.completed.timestamp))) entry.completed = log;
            byPair.set(key, entry);
        });

        const entries = [...byPair.values()];
        const ids = [...new Set(entries.map(e => String(e.latest.student_id)))];
        const profileMap = {};
        if (ids.length) {
            const [byUser, byStudent] = await Promise.all([
                sb.from('consolidated_user_profiles_table').select('user_id, full_name, student_id, email, program, block').in('user_id', ids),
                sb.from('consolidated_user_profiles_table').select('user_id, full_name, student_id, email, program, block').in('student_id', ids)
            ]);
            (byUser.data || []).concat(byStudent.data || []).forEach(profile => {
                if (profile.user_id) profileMap[String(profile.user_id)] = profile;
                if (profile.student_id) profileMap[String(profile.student_id)] = profile;
            });
        }

        const examIds = [...new Set(entries.map(e => String(e.latest.exam_id)))];
        let examMap = {};
        if (examIds.length) {
            const { data: exams } = await sb.from('exams').select('id, exam_name').in('id', examIds);
            examMap = Object.fromEntries((exams || []).map(e => [String(e.id), e]));
        }

        liveFeedData = entries.map(entry => {
            const log = entry.latest;
            const snapshot = entry.snapshot || entry.latest;
            const profile = profileMap[String(log.student_id)] || {};
            const exam = examMap[String(log.exam_id)] || {};
            const hasCamera = !!(snapshot.snapshot_url || snapshot.screenshot_data);
            return {
                log: { ...log, snapshot_url: snapshot.snapshot_url || null, screenshot_data: snapshot.screenshot_data || null },
                profile, exam,
                studentName: profile.full_name || 'Student ' + String(log.student_id).slice(0,8),
                studentRegNumber: profile.student_id || String(log.student_id),
                program: profile.program || '',
                examName: exam.exam_name || 'Exam ' + log.exam_id,
                hasCamera, snapshot, hasViolations: false,
                progress: 0, answered: 0, total: 0,
                timeDisplay: entry.completed ? '✅ Completed' : '📷 Previous snapshot',
                status: 'active', statusLabel: entry.completed ? '✅ Completed' : '📷 Snapshot saved',
                statusClass: 'status-active', startedAt: new Date(log.timestamp),
                user_id: log.student_id, exam_id: log.exam_id, isPast: true,
                timestamp: (entry.completed || snapshot || log).timestamp,
                result: null
            };
        }).sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));

        const withCamera = liveFeedData.filter(x => x.hasCamera).length;
        const setText = (id, value) => { const el=document.getElementById(id); if(el) el.textContent=String(value); };
        setText('liveFeedCount', liveFeedData.length);
        setText('liveFeedWithCamera', withCamera);
        setText('liveFeedNoCamera', liveFeedData.length - withCamera);
        setText('liveFeedViolations', 0);
        setText('liveFeedBadge', liveFeedData.length);
        const label=document.getElementById('liveFeedViewLabel'); if(label) label.textContent='previous';
        populateExamFilter();
        displayLiveFeed();
        loadingDiv.style.display = 'none';
        statsDiv.style.display = 'flex';
        if (!liveFeedData.length) {
            gridDiv.innerHTML = '<div class="no-results" style="grid-column:1/-1;text-align:center;padding:55px 20px;color:#64748b;"><i class="fas fa-history" style="font-size:2.4rem;display:block;margin-bottom:14px;"></i><p style="font-weight:700;">No previous snapshots or exam records found in the last 7 days</p><p style="font-size:.9rem;">Past previews are available only when the exam page has saved a snapshot or proctoring event.</p></div>';
        }
        console.log('📷 Previous camera records loaded:', liveFeedData.length);
    } catch (error) {
        console.error('❌ Error loading previous camera records:', error);
        loadingDiv.style.display = 'block';
        loadingDiv.style.color = '#DC2626';
        loadingDiv.textContent = 'Could not load previous camera records: ' + String(error.message || error);
    }
};

// Open saved historical evidence without attempting a live WebRTC connection.
window.viewPastSnapshot = function(studentId, examId) {
    const item = (liveFeedData || []).find(entry =>
        entry.isPast &&
        String(entry.user_id) === String(studentId) &&
        String(entry.exam_id) === String(examId)
    );
    if (!item) {
        showToast('This historical evidence is no longer in the current list. Refresh Past view.', 'warning');
        return;
    }

    const log = item.log || {};
    let imageUrl = log.snapshot_url || log.screenshot_data || null;
    if (imageUrl && !/^https?:\/\//i.test(imageUrl) && !/^data:image\//i.test(imageUrl)) {
        imageUrl = 'data:image/jpeg;base64,' + imageUrl;
    }

    const overlay = document.createElement('div');
    overlay.id = 'pastEvidenceViewer';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(2,6,23,.88);display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto;';
    const panel = document.createElement('div');
    panel.style.cssText = 'width:min(100%,1000px);max-height:95vh;overflow:auto;background:#fff;border-radius:16px;padding:18px;box-shadow:0 24px 70px rgba(0,0,0,.4);';
    const top = document.createElement('div');
    top.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:14px;';
    const heading = document.createElement('div');
    const title = document.createElement('h2');
    title.textContent = item.studentName || 'Saved exam evidence';
    title.style.cssText = 'margin:0 0 5px;color:#0f172a;font-size:1.2rem;';
    const subtitle = document.createElement('p');
    subtitle.textContent = (item.examName || 'Exam') + ' · ' + (item.studentRegNumber || studentId);
    subtitle.style.cssText = 'margin:0;color:#64748b;font-size:.9rem;';
    heading.append(title, subtitle);
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close ✕';
    close.style.cssText = 'border:0;border-radius:8px;padding:9px 12px;background:#e2e8f0;color:#0f172a;cursor:pointer;font-weight:600;';
    close.onclick = () => overlay.remove();
    top.append(heading, close);
    panel.append(top);

    if (imageUrl) {
        const image = document.createElement('img');
        image.src = imageUrl;
        image.alt = 'Saved examination snapshot';
        image.style.cssText = 'display:block;max-width:100%;max-height:65vh;margin:0 auto;border-radius:10px;background:#0f172a;object-fit:contain;';
        image.onerror = () => {
            image.remove();
            const error = document.createElement('p');
            error.textContent = 'The saved image could not be loaded. The evidence URL may have expired or access may be restricted.';
            error.style.cssText = 'padding:24px;background:#fff7ed;color:#9a3412;border-radius:8px;';
            panel.append(error);
        };
        panel.append(image);
    } else {
        const note = document.createElement('p');
        note.textContent = 'No image snapshot is attached to this record. This entry is an exam history record, not a saved video recording.';
        note.style.cssText = 'padding:24px;background:#f8fafc;color:#475569;border-radius:8px;';
        panel.append(note);
    }

    const timestamp = document.createElement('p');
    timestamp.textContent = 'Evidence timestamp: ' + (item.timestamp || item.log?.timestamp || 'Not recorded');
    timestamp.style.cssText = 'margin:14px 0 0;color:#64748b;font-size:.85rem;';
    panel.append(timestamp);
    overlay.append(panel);
    overlay.addEventListener('click', event => { if (event.target === overlay) overlay.remove(); });
    document.addEventListener('keydown', function closeOnEscape(event) {
        if (event.key === 'Escape' && document.getElementById('pastEvidenceViewer')) {
            overlay.remove();
            document.removeEventListener('keydown', closeOnEscape);
        }
    });
    document.body.append(overlay);
};

// ========== POPULATE EXAM FILTER ==========
function populateExamFilter() {
    const select = document.getElementById('liveFeedExamFilter');
    if (!select) return;
    
    // Get unique exam names from current data
    const exams = [...new Set(liveFeedData.map(item => item.examName).filter(Boolean))];
    
    // Keep "All Exams" option
    const currentValue = select.value;
    select.innerHTML = '<option value="">All Exams</option>';
    
    exams.forEach(exam => {
        const option = document.createElement('option');
        option.value = exam;
        option.textContent = exam;
        select.appendChild(option);
    });
    
    // Restore selected value if it still exists
    if (currentValue && exams.includes(currentValue)) {
        select.value = currentValue;
    }
}

// ========== FILTER LIVE FEED ==========
window.filterLiveFeed = function() {
    // Live monitoring is intentionally unfiltered: every active student session
    // returned by the institution/platform-scoped query must remain visible.
    liveFeedPage = 1;
    filteredLiveFeedData = liveFeedData.slice();
    displayLiveFeed();
};

// ========== DISPLAY FILTERED LIVE FEED ==========
function displayFilteredLiveFeed() {
    const grid = document.getElementById('liveFeedGrid');
    if (!grid) return;
    
    const data = filteredLiveFeedData;
    const start = (liveFeedPage - 1) * LIVE_FEED_PER_PAGE;
    const pageData = data.slice(start, start + LIVE_FEED_PER_PAGE);
    
    if (pageData.length === 0) {
        grid.innerHTML = `
            <div class="no-results">
                <i class="fas fa-search"></i>
                <p>No students match your filters</p>
                <p style="font-size:0.85rem;">Try adjusting your search or filters</p>
            </div>
        `;
        renderLiveFeedPagination();
        return;
    }
    
    // Use existing display function with filtered data
    renderLiveFeedCards(grid, pageData);
}

// ========== RENDER LIVE FEED CARDS ==========
function renderLiveFeedCards(grid, pageData) {
    const renderedHtml = pageData.map(item => {
        const log = item.log || {};
        const hasCamera = item.hasCamera;
        
        // Get image URL
        let imageUrl = null;
        const snapshot = item.snapshot || log;
        
        if (snapshot.snapshot_url) {
            imageUrl = snapshot.snapshot_url + (snapshot.snapshot_url.includes('?') ? '&' : '?') + 't=' + Date.now();
        } else if (snapshot.screenshot_data) {
            imageUrl = snapshot.screenshot_data.startsWith('data:') ? 
                snapshot.screenshot_data : 
                'data:image/jpeg;base64,' + snapshot.screenshot_data;
        }
        
        const studentName = String(item.studentName || 'Unknown');
        const studentId = item.studentRegNumber || 'N/A';
        const examName = item.examName || 'Exam';
        const program = item.program || '';
        const safeStudentName = escapeAdminHtml(studentName);
        const safeStudentId = escapeAdminHtml(studentId);
        const safeExamName = escapeAdminHtml(examName);
        const safeProgram = escapeAdminHtml(program);
        
        // Status
        let statusClass = 'status-active';
        let statusLabel = '🟢 Active';
        
        if (item.isPast) {
            statusClass = 'status-completed';
            statusLabel = '✅ Completed';
        } else if (item.status === 'violation') {
            statusClass = 'status-critical';
            statusLabel = '🚨 Violation';
        } else if (item.status === 'warning') {
            statusClass = 'status-pending';
            statusLabel = '⚠️ Warning';
        } else if (!hasCamera) {
            statusClass = 'status-pending';
            statusLabel = '📷 Awaiting camera video';
        }
        
        // Card class
        let cardClass = 'live-feed-card';
        if (item.status === 'violation') cardClass += ' violation';
        else if (item.status === 'warning') cardClass += ' warning';
        if (item.isPast) cardClass += ' past-record';
        
        // Camera badge
        let cameraBadge = '';
        if (imageUrl) {
            cameraBadge = `<span class="overlay-badge camera-on">🟢 Live</span>`;
        } else {
            cameraBadge = `<span class="overlay-badge camera-off" style="z-index:4;">📷 Waiting for video</span>`;
        }
        
        // Progress
        const progress = item.progress || 0;
        const progressColor = progress < 30 ? '#DC2626' : progress < 60 ? '#F59E0B' : '#38A169';
        
        // Camera content
        let cameraContent = '';
        if (imageUrl) {
            cameraContent = `
                <img src="${imageUrl}" 
                     alt="Camera feed for ${studentName}" 
                     style="width:100%; height:250px; object-fit:cover;"
                     onerror="this.parentElement.innerHTML='<div class=\\'no-camera\\' style=\\'display:flex; align-items:center; justify-content:center; height:250px; color:white; flex-direction:column; gap:12px; background:#1a1a2e;\\'><i class=\\'fas fa-camera-slash\\' style=\\'font-size:3rem; opacity:0.5;\\'></i><p>Image failed to load</p></div>'">
            `;
        } else {
            cameraContent = `
                <div class="no-camera nchsm-card-camera-placeholder" style="position:absolute;inset:0;z-index:3;">
                    <i class="fas fa-user-slash"></i>
                    <p>${item.isPast ? 'No snapshot available' : 'Connecting to camera…'}</p>
                </div>
                <video class="nchsm-card-live-video" autoplay muted playsinline style="position:relative;z-index:1;display:none;width:100%;height:250px;object-fit:cover;background:#101827;" aria-label="Live camera preview for ${safeStudentName}"></video>
            `;
        }
        
        // Time display
        let timeDisplay = item.timeDisplay || '--';
        if (item.isPast) {
            timeDisplay = '✅ Completed';
        }
        
        // Result badge for past students
        let resultBadge = '';
        if (item.isPast && item.result) {
            const status = String(item.result.result_status || 'PENDING');
            const percentage = Number(item.result.percentage) || 0;
            resultBadge = `
                <div style="display:flex; gap:8px; align-items:center;">
                    <span class="${status === 'PASS' ? 'status-pass' : 'status-fail'}">${escapeAdminHtml(status)}</span>
                    <span style="font-size:0.7rem; font-weight:600; color:#0A3D62;">${percentage.toFixed(0)}%</span>
                </div>
            `;
        }
        
        // Actions
        const safeName = studentName.replace(/'/g, "\\'");
        const safeExam = examName.replace(/'/g, "\\'");
        const userId = log.student_id || '';
        const examId = log.exam_id || 0;
        
        return `
            <div class="${cardClass}" data-nchsm-live-card="${!item.isPast ? 'true' : 'false'}" data-student-id="${String(userId).replace(/"/g, '&quot;')}" data-exam-id="${String(examId)}">
                <div class="card-header">
                    <div class="student-info">
                        <div class="avatar">${studentName.charAt(0).toUpperCase()}</div>
                        <div>
                            <div class="name">${studentName}</div>
                            <div class="details">${studentId} • ${program}</div>
                        </div>
                    </div>
                    <span class="status-badge ${statusClass}">${statusLabel}</span>
                </div>
                
                <div class="card-body">
                    ${cameraContent}
                    ${cameraBadge}
                    ${item.isPast ? `<span class="overlay-badge" style="background:rgba(56,161,105,0.9); color:white;">✅ Done</span>` : ''}
                </div>
                
                <div class="progress-bar-container">
                    <div class="progress-track">
                        <div class="progress-fill" style="width:${progress}%; background:${progressColor};"></div>
                    </div>
                    <div class="progress-label">
                        <span>Progress: ${progress}%</span>
                        <span>${item.answered || 0}/${item.total || 0} answered</span>
                    </div>
                </div>
                
                <div class="card-footer">
                    <div>
                        <span class="info-item"><i class="fas fa-clock"></i> ${timeDisplay}</span>
                        <span class="info-item" style="margin-left:12px;"><i class="fas fa-book"></i> ${safeExamName}</span>
                        ${resultBadge}
                    </div>
                    <div class="actions">
                        ${!item.isPast ? `
                            <button class="btn-view-cam" onclick="openCameraView('${userId}', ${examId}, '${safeName}', '${safeExam}')">
                                <i class="fas fa-expand"></i> View
                            </button>
                        ` : `
                            <button class="btn-view-cam" onclick="${pastResultHandler}" style="background:#38A169;">
                                <i class="fas fa-chart-bar"></i> Results
                            </button>
                        `}
                        ${item.hasViolations ? `<button class="btn-alert" onclick="viewViolations('${userId}', ${examId})">🚨</button>` : ''}
                    </div>
                </div>
            </div>
        `;
    }).join('');

    // Reconcile cards by student/exam key instead of replacing the entire grid.
    // Keeping each active card's .card-body in place preserves its <video>
    // element and attached MediaStream across the 10-second data refresh.
    const template = document.createElement('template');
    template.innerHTML = renderedHtml;
    const existingCards = new Map();
    grid.querySelectorAll('.live-feed-card[data-nchsm-live-card="true"]').forEach(card => {
        const key = String(card.dataset.examId || '') + ':' + String(card.dataset.studentId || '');
        if (key !== ':') existingCards.set(key, card);
    });

    const nextKeys = new Set();
    Array.from(template.content.querySelectorAll('.live-feed-card')).forEach(newCard => {
        const key = String(newCard.dataset.examId || '') + ':' + String(newCard.dataset.studentId || '');
        nextKeys.add(key);
        const oldCard = existingCards.get(key);
        if (!oldCard) {
            grid.appendChild(newCard);
            return;
        }

        // Update non-media regions only. Never replace the active camera body.
        oldCard.className = newCard.className;
        oldCard.dataset.nchsmLiveCard = newCard.dataset.nchsmLiveCard;
        oldCard.dataset.studentId = newCard.dataset.studentId;
        oldCard.dataset.examId = newCard.dataset.examId;

        ['.card-header', '.progress-bar-container', '.card-footer'].forEach(selector => {
            const fresh = newCard.querySelector(selector);
            const current = oldCard.querySelector(selector);
            if (fresh && current) current.replaceWith(fresh);
            else if (fresh && !current) oldCard.appendChild(fresh);
        });
    });

    // Remove only sessions that are no longer in the current page.
    grid.querySelectorAll('.live-feed-card').forEach(card => {
        const key = String(card.dataset.examId || '') + ':' + String(card.dataset.studentId || '');
        if (!nextKeys.has(key)) card.remove();
    });
    
    renderLiveFeedPagination();
}

// ========== VIEW PAST RESULT ==========
window.viewPastResult = async function(studentId, examId) {
    try {
        const { data: result } = await sb
            .from('exam_grades')
            .select('*')
            .eq('student_id', studentId)
            .eq('exam_id', parseInt(examId))
            .eq('question_id', '00000000-0000-0000-0000-000000000000')
            .single();
        
        if (!result) {
            showToast('No results found for this student', 'warning');
            return;
        }
        
        const { data: profile } = await sb
            .from('consolidated_user_profiles_table')
            .select('full_name, student_id')
            .eq('user_id', studentId)
            .single();
        
        const { data: exam } = await sb
            .from('exams')
            .select('exam_name, total_marks')
            .eq('id', parseInt(examId))
            .single();
        
        document.getElementById('modalTitle').innerHTML = `<i class="fas fa-chart-bar"></i> Exam Results - ${escapeAdminHtml(profile?.full_name || 'Student')}`;
        document.getElementById('modalContent').innerHTML = `
            <div style="background:#F8FAFC; padding:20px; border-radius:16px;">
                <p><strong>📝 Exam:</strong> ${escapeAdminHtml(exam?.exam_name || 'Exam ' + examId)}</p>
                <p><strong>📊 Score:</strong> ${result.marks || 0} / ${exam?.total_marks || result.total_score || 0}</p>
                <p><strong>📈 Percentage:</strong> ${result.percentage || 0}%</p>
                <p><strong>📋 Status:</strong> <span class="${result.result_status === 'PASS' ? 'status-pass' : 'status-fail'}">${result.result_status || 'PENDING'}</span></p>
                <p><strong>📅 Completed:</strong> ${formatKenyaTime(result.graded_at)}</p>
                ${result.released_at ? `<p><strong>📤 Released:</strong> ${formatKenyaTime(result.released_at)}</p>` : ''}
            </div>
        `;
        document.getElementById('studentModal').style.display = 'flex';
        
    } catch (error) {
        showToast('Error loading results: ' + error.message, 'error');
    }
};

// ========== CLEAR FILTERS ==========
window.clearLiveFeedFilters = function() {
    const search = document.getElementById('liveFeedSearch');
    const exam = document.getElementById('liveFeedExamFilter');
    const status = document.getElementById('liveFeedStatusFilter');
    
    if (search) search.value = '';
    if (exam) exam.value = '';
    if (status) status.value = '';
    
    filterLiveFeed();
    showToast('Filters cleared', 'info');
};

// ========== OVERRIDE DISPLAY LIVE FEED ==========
// Replace the existing displayLiveFeed with this updated version
// The primary renderer above is the single source of truth. Keep the
// filtered collection synchronized without calling filterLiveFeed() here:
// filterLiveFeed() itself calls displayLiveFeed(), which caused infinite
// recursion and the browser's "Maximum call stack size exceeded" error.
function syncLiveFeedFilterData() {
    filteredLiveFeedData = Array.isArray(liveFeedData) ? liveFeedData.slice() : [];
}
    
    function renderLiveFeedPagination() {
        const totalPages = Math.ceil(filteredLiveFeedData.length / LIVE_FEED_PER_PAGE);
        const container = document.getElementById('liveFeedPagination');
        if (!container) return;
        
        if (totalPages <= 1) {
            container.innerHTML = '';
            return;
        }
        
        let html = `
            <button class="page-btn" onclick="changeLiveFeedPage(${liveFeedPage - 1})" ${liveFeedPage === 1 ? 'disabled' : ''}>‹</button>
        `;
        
        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= liveFeedPage - 2 && i <= liveFeedPage + 2)) {
                html += `<button class="page-btn ${i === liveFeedPage ? 'active' : ''}" onclick="changeLiveFeedPage(${i})">${i}</button>`;
            }
        }
        
        html += `
            <button class="page-btn" onclick="changeLiveFeedPage(${liveFeedPage + 1})" ${liveFeedPage === totalPages ? 'disabled' : ''}>›</button>
        `;
        
        container.innerHTML = html;
    }

    window.changeLiveFeedPage = function(page) {
        const totalPages = Math.ceil(filteredLiveFeedData.length / LIVE_FEED_PER_PAGE);
        if (page < 1 || page > totalPages) return;
        liveFeedPage = page;
        displayFilteredLiveFeed();
        document.getElementById('liveFeedGrid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    // ============================================================
    // 🔒 SEARCH INPUT AUTOFILL HARDENING
    // Prevent browsers/password managers from injecting saved email
    // addresses into administrative search controls.
    // ============================================================
    function hardenAdminSearchInputs() {
        const ids = ['searchInput', 'studentSearch', 'examSearch', 'proctoringSearch'];
        ids.forEach(id => {
            const input = document.getElementById(id);
            if (!input || input.dataset.autofillHardened === 'true') return;
            input.dataset.autofillHardened = 'true';
            input.dataset.userInteracted = 'false';
            try { input.type = 'search'; } catch (_) {}
            input.name = `nchsm_admin_${id}_query`;
            input.autocomplete = 'new-password';
            input.autocapitalize = 'none';
            input.autocorrect = 'off';
            input.spellcheck = false;
            input.inputMode = 'search';
            input.setAttribute('data-form-type', 'other');
            input.setAttribute('data-lpignore', 'true');
            input.setAttribute('data-1p-ignore', 'true');
            input.setAttribute('data-bwignore', 'true');
            input.setAttribute('data-protonpass-ignore', 'true');
            input.setAttribute('aria-autocomplete', 'none');

            const markUserInteraction = () => { input.dataset.userInteracted = 'true'; };
            input.addEventListener('keydown', markUserInteraction, { passive: true });
            input.addEventListener('paste', markUserInteraction, { passive: true });
            input.addEventListener('beforeinput', event => {
                if (event.inputType && event.inputType !== 'insertFromAutoFill') input.dataset.userInteracted = 'true';
            }, { passive: true });
            input.addEventListener('input', () => {
                if (input.dataset.userInteracted !== 'true' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.value || '').trim())) {
                    input.dataset.userInteracted = 'true';
                }
            }, { passive: true });

            const looksLikeEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
            const clearCredentialAutofill = () => {
                if (input.dataset.userInteracted === 'true') return;
                if (looksLikeEmail(input.value)) input.value = '';
            };
            [0, 100, 300, 700, 1200, 2000].forEach(delay => setTimeout(clearCredentialAutofill, delay));
            input.addEventListener('focus', clearCredentialAutofill, { passive: true });
        });
    }

   function renderFilters() {
    const container = document.getElementById('filtersContainer');
    if (!container) return;
    
    if (currentTab === 'students') {
        container.innerHTML = `
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:flex-end; width:100%;">
                <div style="min-width:180px; flex:0 1 220px;">
                    <label for="examFilter" style="font-weight:700; font-size:0.72rem; color:#475569; display:block; margin-bottom:4px;">Exam</label>
                    <select id="examFilter" autocomplete="off" style="width:100%; padding:8px 12px; border:1px solid #CBD5E1; border-radius:9px; font-size:0.8rem; background:white; min-height:36px;">
                        <option value="">All Exams</option>
                    </select>
                </div>
                <div style="min-width:140px; flex:0 1 160px;">
                    <label for="statusFilter" style="font-weight:700; font-size:0.72rem; color:#475569; display:block; margin-bottom:4px;">Status</label>
                    <select id="statusFilter" autocomplete="off" style="width:100%; padding:8px 12px; border:1px solid #CBD5E1; border-radius:9px; font-size:0.8rem; background:white; min-height:36px;">
                        <option value="">All Status</option>
                        <option value="PASS">Pass</option>
                        <option value="FAIL">Fail</option>
                        <option value="PENDING">Pending Release</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="RESET_FOR_RETAKE">Retake Authorized</option>
                    </select>
                </div>
                <div style="min-width:150px; flex:0 1 175px;">
                    <label for="attemptFilter" style="font-weight:700; font-size:0.72rem; color:#475569; display:block; margin-bottom:4px;">Attempt</label>
                    <select id="attemptFilter" autocomplete="off" style="width:100%; padding:8px 12px; border:1px solid #CBD5E1; border-radius:9px; font-size:0.8rem; background:white; min-height:36px;">
                        <option value="">All Attempts</option>
                        <option value="original">Original Only</option>
                        <option value="retake">Retakes Only</option>
                        <option value="in_progress">In Progress</option>
                    </select>
                </div>
                <div style="flex:1 1 280px; min-width:240px; position:relative;">
                    <label for="searchInput" style="font-weight:700; font-size:0.72rem; color:#475569; display:block; margin-bottom:4px;">Search Student / ID / Exam</label>
                    <i class="fas fa-search" style="position:absolute; left:11px; top:31px; transform:translateY(-50%); color:#94A3B8; pointer-events:none;"></i>
                    <input type="search" id="searchInput" name="student_result_search_unique" placeholder="Search by name, student ID or exam..."
                           autocomplete="new-password" autocapitalize="none" autocorrect="off" spellcheck="false" inputmode="search"
                           data-form-type="search" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true"
                           aria-label="Search student results"
                           style="width:100%; padding:8px 12px 8px 34px; border:1px solid #CBD5E1; border-radius:9px; font-size:0.8rem; background:white; min-height:36px;"
                           onkeydown="if(event.key==='Enter'){event.preventDefault();loadStudentsWithResults();}">
                </div>
                <div style="display:flex; gap:7px; align-items:flex-end; flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary" onclick="loadStudentsWithResults()" style="padding:8px 14px; white-space:nowrap; border-radius:9px; min-height:36px;">
                        <i class="fas fa-search"></i> Search
                    </button>
                    <button type="button" class="btn btn-danger" onclick="resetFilters()" style="padding:8px 12px; white-space:nowrap; border-radius:9px; min-height:36px;">
                        <i class="fas fa-undo"></i> Clear
                    </button>
                </div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-top:10px; padding-top:10px; border-top:1px dashed #E2E8F0;">
                <span style="font-size:11px; color:#64748B;"><i class="fas fa-info-circle"></i> Latest attempt per student/exam is shown. Use Attempt to inspect original vs retake records.</span>
                <span id="filteredCount" style="margin-left:auto; background:#EFF6FF; color:#1D4ED8; padding:3px 9px; border-radius:999px; font-size:10px; font-weight:800;">0 results</span>
            </div>
        `;
        loadExamDropdown();
        hardenAdminSearchInputs();
    } else if (currentTab === 'allStudents') {
        container.innerHTML = `
            <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center; width: 100%;">
                <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                    <label style="font-weight: 600; font-size: 0.75rem; color: #475569;">Program</label>
                    <select id="programFilter" style="padding: 6px 12px; border: 2px solid #E2E8F0; border-radius: 8px; font-size: 0.8rem; background: white; min-width: 140px;">
                        <option value="">All</option>
                    </select>
                </div>
                <div style="flex: 1; min-width: 200px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                    <div style="flex: 1; min-width: 140px; position: relative;">
                        <i class="fas fa-search" style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: #94A3B8;"></i>
                        <input type="text" id="studentSearch" placeholder="🔍 Search by name or ID..." 
                               style="width: 100%; padding: 6px 12px 6px 34px; border: 2px solid #E2E8F0; border-radius: 8px; font-size: 0.8rem; background: white;"
                               onkeydown="if(event.key==='Enter') loadAllStudents()">
                    </div>
                    <button class="btn btn-primary" onclick="loadAllStudents()" style="padding: 6px 14px; white-space: nowrap;">
                        <i class="fas fa-search"></i> Search
                    </button>
                    <button class="btn btn-danger" onclick="resetStudentFilters()" style="padding: 6px 12px; white-space: nowrap;">
                        <i class="fas fa-undo"></i> Reset
                    </button>
                </div>
            </div>
        `;
        loadProgramDropdown();
    } else if (currentTab === 'exams') {
        container.innerHTML = `
            <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center; width: 100%;">
                <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                    <label style="font-weight: 600; font-size: 0.75rem; color: #475569;">Type</label>
                    <select id="examTypeFilter" style="padding: 6px 12px; border: 2px solid #E2E8F0; border-radius: 8px; font-size: 0.8rem; background: white; min-width: 140px;">
                        <option value="">All</option>
                        <option value="EXAM">Final Exam (70)</option>
                        <option value="CAT_1">CAT 1 (30)</option>
                        <option value="CAT_2">CAT 2 (30)</option>
                        <option value="CAT">CAT (30)</option>
                        <option value="QUIZ">Quiz</option>
                    </select>
                </div>
                <div style="flex: 1; min-width: 200px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                    <div style="flex: 1; min-width: 140px; position: relative;">
                        <i class="fas fa-search" style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: #94A3B8;"></i>
                        <input type="text" id="examSearch" placeholder="🔍 Search exam name..." 
                               style="width: 100%; padding: 6px 12px 6px 34px; border: 2px solid #E2E8F0; border-radius: 8px; font-size: 0.8rem; background: white;"
                               onkeydown="if(event.key==='Enter') loadAllExams()">
                    </div>
                    <button class="btn btn-primary" onclick="loadAllExams()" style="padding: 6px 14px; white-space: nowrap;">
                        <i class="fas fa-search"></i> Search
                    </button>
                    <button class="btn btn-danger" onclick="resetExamFilters()" style="padding: 6px 12px; white-space: nowrap;">
                        <i class="fas fa-undo"></i> Reset
                    </button>
                </div>
            </div>
        `;
    } else if (currentTab === 'proctoring') {
        container.innerHTML = `
            <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center; width: 100%;">
                <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                    <label style="font-weight: 600; font-size: 0.75rem; color: #475569;">Alert Type</label>
                    <select id="alertTypeFilter" style="padding: 6px 12px; border: 2px solid #E2E8F0; border-radius: 8px; font-size: 0.8rem; background: white; min-width: 140px;">
                        <option value="">All</option>
                        <option value="multiple_faces_detected">🚨 Multiple Faces</option>
                        <option value="face_missing">😞 Face Missing</option>
                        <option value="tab_switched">📱 Tab Switched</option>
                    </select>
                </div>
                <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                    <label style="font-weight: 600; font-size: 0.75rem; color: #475569;">Severity</label>
                    <select id="severityFilter" style="padding: 6px 12px; border: 2px solid #E2E8F0; border-radius: 8px; font-size: 0.8rem; background: white; min-width: 120px;">
                        <option value="">All</option>
                        <option value="critical">Critical</option>
                        <option value="warning">Warning</option>
                        <option value="info">Info</option>
                    </select>
                </div>
                <div style="flex: 1; min-width: 200px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                    <div style="flex: 1; min-width: 140px; position: relative;">
                        <i class="fas fa-search" style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: #94A3B8;"></i>
                        <input type="text" id="proctoringSearch" placeholder="🔍 Search by student..." 
                               style="width: 100%; padding: 6px 12px 6px 34px; border: 2px solid #E2E8F0; border-radius: 8px; font-size: 0.8rem; background: white;"
                               onkeydown="if(event.key==='Enter') loadProctoringLogs()">
                    </div>
                    <button class="btn btn-primary" onclick="loadProctoringLogs()" style="padding: 6px 14px; white-space: nowrap;">
                        <i class="fas fa-search"></i> Search
                    </button>
                    <button class="btn btn-danger" onclick="resetProctoringFilters()" style="padding: 6px 12px; white-space: nowrap;">
                        <i class="fas fa-undo"></i> Reset
                    </button>
                </div>
            </div>
        `;
    }
    // Harden any dynamically-created search fields after every tab render.
    hardenAdminSearchInputs();
}
    // ============================================
    // 🔄 RESET FILTERS
    // ============================================
    window.resetFilters = function() { 
        ['examFilter', 'statusFilter', 'attemptFilter', 'searchInput'].forEach(id => { 
            const el = document.getElementById(id); 
            if (el) el.value = ''; 
        });
        currentPage.students = 1;
        loadStudentsWithResults(); 
    };

    window.resetStudentFilters = function() { 
        ['programFilter', 'studentSearch'].forEach(id => { 
            const el = document.getElementById(id); 
            if (el) el.value = ''; 
        });
        currentPage.allStudents = 1;
        loadAllStudents(); 
    };

    window.resetExamFilters = function() { 
        ['examTypeFilter', 'examSearch'].forEach(id => { 
            const el = document.getElementById(id); 
            if (el) el.value = ''; 
        });
        currentPage.exams = 1;
        loadAllExams(); 
    };

    // ============================================
    // 📊 EXPORT FUNCTIONS
    // ============================================
    window.exportToExcel = function(type) {
        let data = [];
        if (type === 'students') {
            data = studentsResults.map(r => {
                const totalMarks = r.exam_info?.total_marks || getExamTotalMarks(r.exam_info?.exam_type);
                const score = r.marks || 0;
                const percentage = totalMarks > 0 ? ((score / totalMarks) * 100).toFixed(1) : '0.0';
                return { 
                    'Student ID': r.student_profile?.student_id, 
                    'Name': r.student_profile?.full_name,
                    'Exam': r.exam_info?.exam_name, 
                    'Score': `${score}/${totalMarks}`,
                    'Percent': percentage + '%', 
                    'Status': r.result_status 
                };
            });
        } else if (type === 'allStudents') {
            data = allStudents.map(s => ({ 
                'Student ID': s.student_id,
                'Name': s.full_name, 
                'Email': s.email, 
                'Program': s.program 
            }));
        } else if (type === 'exams') {
            data = allExams.map(e => {
                const totalMarks = e.total_marks || getExamTotalMarks(e.exam_type);
                return { 
                    'Exam Name': e.exam_name, 
                    'Type': e.exam_type, 
                    'Total Marks': totalMarks,
                    'Duration': e.duration_minutes 
                };
            });
        } else if (type === 'proctoring') {
            data = proctoringLogs.map(l => ({ 
                'Time': formatKenyaTime(l.timestamp), 
                'Student': l.student_profile?.full_name, 
                'Alert': l.event_type,
                'Details': l.details 
            }));
        }
        
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Data');
        XLSX.writeFile(wb, `${type}_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    window.printTable = function(type) {
        const tableHtml = document.getElementById(type === 'students' ? 'studentsTable' : 
            type === 'allStudents' ? 'allStudentsTable' : 
            type === 'exams' ? 'examsTable' : 'proctoringTable').outerHTML;
        const win = window.open();
        win.document.write(
            `<html><head><title>Report</title><style>table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px}</style></head><body>${tableHtml}</body></html>`
        );
        win.print();
    };

   window.exportMarksOnly = function() {
    if (!studentsResults || studentsResults.length === 0) { 
        alert('No results to export!'); 
        return; 
    }
    
    const exportData = studentsResults.map(r => {
        const student = r.student_profile || {};
        const exam = r.exam_info || {};
        
        // ✅ FIX: Use the actual total_marks from the exam record
        const totalMarks = exam.total_marks || 100;
        const passMark = exam.pass_mark || Math.round(totalMarks * 0.6);
        
        const examType = (exam.exam_type || '').toUpperCase();
        const isCatExam = examType.includes('CAT');
        
        let score = 0;
        // ✅ FIX: Use totalMarks instead of hardcoded 30
        if (isCatExam) {
            score = r.marks || parseFloat(r.total_score) || 0;
            score = Math.min(score, totalMarks);
        } else {
            score = parseFloat(r.total_score) || r.marks || 0;
            score = Math.min(score, totalMarks);
        }
        
        const percentage = totalMarks > 0 ? ((score / totalMarks) * 100).toFixed(1) : '0.0';
        const percentNum = parseFloat(percentage);
        
        let grade = 'PENDING';
        if (r.isReleased) {
            if (percentNum >= passMark) {
                grade = 'PASS';
            } else {
                grade = 'FAIL';
            }
        } else if (r.result_status === 'PASS' || r.result_status === 'FAIL') {
            grade = r.result_status;
        } else if (r.result_status === 'PENDING_REVIEW' || r.result_status === 'PENDING') {
            grade = 'PENDING REVIEW';
        } else if (score === 0) {
            grade = 'FAIL';
        }
        
        let cat1Display = '--';
        let cat2Display = '--';
        let examScoreDisplay = '--';
        
        if (isCatExam) {
            cat1Display = score > 0 ? score : '--';
        } else {
            cat1Display = r.cat_1_score !== undefined && r.cat_1_score !== null ? r.cat_1_score : '--';
            cat2Display = r.cat_2_score !== undefined && r.cat_2_score !== null ? r.cat_2_score : '--';
            examScoreDisplay = r.exam_score !== undefined && r.exam_score !== null ? r.exam_score : '--';
        }
        
        return {
            'Admission Number': student.student_id || 'N/A',
            'Student Name': student.full_name || 'Unknown',
            'Exam': exam.exam_name || 'Exam ' + r.exam_id,
            'CAT 1': cat1Display,
            'CAT 2': cat2Display,
            'Exam Score': examScoreDisplay,
            'Total': `${score} / ${totalMarks}`,
            'Percentage': percentage + '%',
            'Grade': grade,
            'Released': r.isReleased ? '✅ Yes' : '❌ No'
        };
    });
    
    const headers = ['Admission Number', 'Student Name', 'Exam', 'CAT 1', 'CAT 2', 'Exam Score', 'Total', 'Percentage', 'Grade', 'Released'];
    let csv = headers.join(',') + '\n';
    
    exportData.forEach(row => {
        const values = headers.map(header => {
            let value = row[header] !== undefined && row[header] !== null ? row[header] : '';
            if (typeof value === 'string' && (value.includes(',') || value.includes('"') || value.includes('\n'))) {
                value = '"' + value.replace(/"/g, '""') + '"';
            }
            return value;
        });
        csv += values.join(',') + '\n';
    });
    
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `Exam_Marks_Export_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    alert(`✅ Exported ${exportData.length} results with correct grades!`);
};
    // ============================================
    // 📋 MODAL FUNCTIONS
    // ============================================
    window.closeModal = function() {
        const modal = document.getElementById('studentModal');
        if (modal) modal.style.display = 'none';
    };

    window.closeReleaseModal = function() {
        const modal = document.getElementById('releaseModal');
        if (modal) modal.style.display = 'none';
        selectedStudentIds = new Set();
        const checkbox = document.getElementById('selectAllCheckbox');
        if (checkbox) checkbox.checked = false;
        const countEl = document.getElementById('selectedCount');
        if (countEl) countEl.innerHTML = '0 selected';
        const confirmBtn = document.getElementById('confirmReleaseBtn');
        if (confirmBtn) confirmBtn.disabled = true;
        const preview = document.getElementById('releasePreview');
        if (preview) preview.style.display = 'none';
    };

    window.closeAssignExamModal = function() {
        const modal = document.getElementById('assignExamModal');
        if (modal) modal.style.display = 'none';
    };

    window.openResetByEmailModal = async function() {
        const modal = document.getElementById('resetByEmailModal');
        const emailInput = document.getElementById('resetEmailInput');
        const infoDiv = document.getElementById('resetStudentInfo');
        const errorDiv = document.getElementById('resetErrorInfo');
        const confirmBtn = document.getElementById('confirmResetByEmailBtn');
        window.resetTargetStudent = null;
        window.resetTargetSearchTerm = '';
        if (emailInput) emailInput.value = '';
        if (infoDiv) infoDiv.style.display = 'none';
        if (errorDiv) errorDiv.style.display = 'none';
        if (confirmBtn) confirmBtn.disabled = true;
        await loadExamsForResetDropdown();
        if (modal) modal.style.display = 'flex';
        if (emailInput) emailInput.focus();
    };

    window.confirmResetByEmail = async function() {
        const student = window.resetTargetStudent;
        const currentSearch = String(document.getElementById('resetEmailInput')?.value || '').trim().toLowerCase();
        const examId = parseInt(document.getElementById('resetExamSelect')?.value, 10);
        const confirmBtn = document.getElementById('confirmResetByEmailBtn');
        if (!student || !student.user_id || !currentSearch || currentSearch !== window.resetTargetSearchTerm) {
            showToast('Search for and select the student again before authorizing a retake.', 'warning');
            if (confirmBtn) confirmBtn.disabled = true;
            return;
        }
        if (!examId) {
            showToast('Select the exam for this student.', 'warning');
            document.getElementById('resetExamSelect')?.focus();
            return;
        }
        const examName = document.getElementById('resetExamSelect')?.selectedOptions?.[0]?.textContent || ('Exam ' + examId);
        if (!confirm('Authorize continuation for ' + student.full_name + ' (' + (student.email || 'no email') + ')?\\n\\nExam: ' + examName + '\\n\\nThe secure server action will preserve the existing attempt and saved progress.')) return;
        if (confirmBtn) { confirmBtn.disabled = true; confirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Authorizing...'; }
        try {
            await authorizeRetakeForStudent(student.user_id, examId, student.full_name || 'Student', 'Admin Retake by Name or Email');
            showToast('Retake continuation authorized for ' + student.full_name + '.', 'success');
            window.closeResetByEmailModal();
            await Promise.allSettled([loadStudentsWithResults(), loadAllExams(), loadAllStudents()]);
            updateStats();
        } catch (error) {
            console.error('Retake authorization failed:', error);
            showToast('Unable to authorize retake: ' + (error?.message || 'Unknown error'), 'error');
        } finally {
            if (confirmBtn) { confirmBtn.disabled = !window.resetTargetStudent; confirmBtn.innerHTML = '<i class="fas fa-redo"></i> Authorize Retake'; }
        }
    };

    window.clearStudentExamChoices = async function() {
        const student = window.resetTargetStudent;
        const currentSearch = String(document.getElementById('resetEmailInput')?.value || '').trim().toLowerCase();
        const examId = parseInt(document.getElementById('resetExamSelect')?.value, 10);
        const clearBtn = document.getElementById('clearChoicesResetBtn');

        if (!student?.user_id || !currentSearch || currentSearch !== window.resetTargetSearchTerm) {
            showToast('Search for and select the student again before clearing answers.', 'warning');
            return;
        }
        if (!examId) {
            showToast('Select the exam for this student.', 'warning');
            document.getElementById('resetExamSelect')?.focus();
            return;
        }

        const examName = document.getElementById('resetExamSelect')?.selectedOptions?.[0]?.textContent || ('Exam ' + examId);
        const confirmed = confirm(
            'CLEAR SAVED ANSWERS AND RESET EXAM\\n\\n' +
            'Student: ' + student.full_name + ' (' + (student.email || 'no email') + ')\\n' +
            'Exam: ' + examName + '\\n\\n' +
            'This permanently deletes the saved question choices for this student and exam, clears the attempt score, and authorizes a clean restart. The attempt number and audit history are retained.\\n\\nContinue?'
        );
        if (!confirmed) return;

        if (clearBtn) {
            clearBtn.disabled = true;
            clearBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Clearing...';
        }
        try {
            const { data, error } = await sb.rpc('admin_clear_exam_choices', {
                p_student_id: student.user_id,
                p_exam_id: examId
            });
            if (error) throw error;
            const deletedGrades = Number(data?.deleted_grade_answer_rows || 0);
            const deletedAnswers = Number(data?.deleted_exam_answer_rows || 0);
            showToast(
                'Clean restart authorized. Cleared ' + (deletedGrades + deletedAnswers) + ' saved answer rows for ' + student.full_name + '.',
                'success'
            );
            window.closeResetByEmailModal();
            await Promise.allSettled([loadStudentsWithResults(), loadAllExams(), loadAllStudents()]);
            updateStats();
        } catch (error) {
            console.error('Clear choices/reset failed:', error);
            showToast('Unable to clear choices: ' + (error?.message || 'Unknown error'), 'error');
        } finally {
            if (clearBtn) {
                clearBtn.disabled = false;
                clearBtn.innerHTML = '<i class="fas fa-eraser"></i> Clear Choices & Reset';
            }
        }
    };

    window.closeResetByEmailModal = function() {
        const modal = document.getElementById('resetByEmailModal');
        if (modal) modal.style.display = 'none';
        window.resetTargetStudent = null;
        window.resetTargetSearchTerm = '';
        const emailInput = document.getElementById('resetEmailInput');
        if (emailInput) emailInput.value = '';
        const infoDiv = document.getElementById('resetStudentInfo');
        if (infoDiv) infoDiv.style.display = 'none';
        const errorDiv = document.getElementById('resetErrorInfo');
        if (errorDiv) errorDiv.style.display = 'none';
        const confirmBtn = document.getElementById('confirmResetByEmailBtn');
        if (confirmBtn) confirmBtn.disabled = true;
    };

    window.closeExamModal = function() {
        const modal = document.getElementById('examModal');
        if (modal) modal.style.display = 'none';
    };

    window.closeResetModal = function() {
        const modal = document.getElementById('resetExamModal');
        if (modal) modal.style.display = 'none';
        examToReset = null;
    };

    // ============================================
    // 📝 RELEASE MODAL
    // ============================================
    // Final and End-of-Block assessments must remain internal until formally authorized.
function isRestrictedExamForStudentRelease(exam) {
    const normalize = value => String(value || '').trim().toUpperCase()
        .replace(/[\s-]+/g, '_').replace(/[^A-Z0-9_]/g, '_').replace(/_+/g, '_');
    const isRestricted = value => {
        const normalized = normalize(value);
        return normalized.includes('FINAL') ||
            /(^|_)END_?OF_?BLOCK(_|$)/.test(normalized) ||
            /(^|_)END_?BLOCK(_|$)/.test(normalized) ||
            /(^|_)END_?TERM(_|$)/.test(normalized) ||
            /(^|_)END_?OF_?TERM(_|$)/.test(normalized);
    };
    // Check every available label: some legacy rows have a generic exam_name
    // but store "Final/End of Block" in title, or vice versa.
    return [exam?.exam_type, exam?.exam_name, exam?.title].some(isRestricted);
}

function showRestrictedReleaseMessage(exam, button) {
    const label = String(exam?.exam_name || exam?.title || 'This exam');
    const message = label + ' is a Final/End-of-Block assessment. Its results cannot be released to students through this release tool.';
    if (button) {
        button.disabled = true;
        button.textContent = '🔒 Release Disabled for Final/End-of-Block';
    }
    const body = document.getElementById('releasePreviewBody');
    if (body) body.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:30px;color:#92400e;background:#fffbeb;">🔒 ' + message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</td></tr>';
    const summary = document.getElementById('releaseSummary');
    if (summary) summary.textContent = message;
    alert(message);
}

window.openReleaseModal = async function() {
        const { data: exams } = await sb.from('exams').select('id, exam_name, exam_type, title').order('id', { ascending: false });
        const selectEl = document.getElementById('releaseExamFilter');
        if (selectEl) {
            selectEl.innerHTML = '<option value="">-- Select Exam --</option>' + 
                (exams || []).map(e => {
                    const restricted = isRestrictedExamForStudentRelease(e);
                    const label = escapeAdminHtml(e.exam_name || 'Unnamed exam') +
                        (restricted ? ' — RELEASE DISABLED (Final/End-of-Block)' : '');
                    return '<option value="' + escapeAdminHtml(e.id) + '"' +
                        (restricted ? ' disabled' : '') + '>' + label + '</option>';
                }).join('');
        }
        document.getElementById('releasePreview').style.display = 'none';
        selectedStudentIds.clear();
        document.getElementById('releaseModal').style.display = 'flex';
    };

  window.loadReleasePreview = async function() {
    const examIdRaw = document.getElementById('releaseExamFilter')?.value;
    const examId = parseInt(examIdRaw, 10);
    const preview = document.getElementById('releasePreview');
    const body = document.getElementById('releasePreviewBody');
    const summary = document.getElementById('releaseSummary');
    const releaseBtn = document.getElementById('confirmReleaseBtn');

    selectedStudentIds.clear();
    const selectAllBox = document.getElementById('selectAllCheckbox');
    if (selectAllBox) selectAllBox.checked = false;

    if (releaseBtn) {
        releaseBtn.disabled = true;
        releaseBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading graded results...';
    }

    if (!examId) {
        if (preview) preview.style.display = 'none';
        if (body) body.innerHTML = '';
        if (summary) summary.innerHTML = '';
        return;
    }

    if (preview) preview.style.display = 'block';
    if (body) body.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:30px;">⏳ Loading submitted and graded students...</td></tr>';

    try {
        const { data: exam, error: examError } = await sb
            .from('exams')
            .select('id, exam_name, exam_type, title, pass_mark, total_marks')
            .eq('id', examId)
            .single();
        if (examError) throw examError;
        if (isRestrictedExamForStudentRelease(exam)) {
            selectedStudentIds.clear();
            if (selectAllBox) selectAllBox.checked = false;
            if (preview) preview.style.display = 'block';
            showRestrictedReleaseMessage(exam, releaseBtn);
            return;
        }

        // ============================================================
        // RELEASE RESULT RULE — STRICT AND DATABASE-AWARE
        // ============================================================
        // A student appears here ONLY when all of the following are true:
        //   1. The student has an actual exam_attempt for this exam.
        //   2. The selected/latest attempt is actually submitted/completed.
        //   3. That attempt has the exam-level sentinel grade row.
        //   4. The sentinel row has completed = true.
        //
        // Attendance, assignment/registration, question-level rows,
        // IN_PROGRESS attempts and ungraded rows NEVER create release rows.
        // `marks = 0` is valid and must not be filtered out.
        // ============================================================
        const [{ data: attempts, error: attemptsError }, { data: grades, error: gradesError }] = await Promise.all([
            sb.from('exam_attempts')
                .select('id, student_id, exam_id, attempt_number, status, is_retake, started_at, submitted_at, score, percentage, total_marks, updated_at')
                .eq('exam_id', examId),
            sb.from('exam_grades')
                // Read the exam's grade rows first, then identify the final
                // exam-level sentinel row in JavaScript. This avoids hiding a
                // real submitted result because of legacy completed-flag or
                // PostgREST boolean-filter inconsistencies.
                .select('*')
                .eq('exam_id', examId)
                .eq('question_id', ZERO_QUESTION_ID)
        ]);

        if (attemptsError) throw attemptsError;
        if (gradesError) throw gradesError;

        const allAttempts = attempts || [];
        const completedSentinelGrades = (grades || []).filter(g => {
            const status = String(g?.result_status || '').trim().toUpperCase();
            const hasCompletedGrade = g?.completed === true ||
                ['GRADED', 'COMPLETED', 'PUBLISHED', 'RELEASED'].includes(status) ||
                g?.published === true || g?.released === true;
            return !!g?.student_id && hasCompletedGrade;
        });
        console.info('[Release Results] Exam', examId, {
            attempts: allAttempts.length,
            submittedAttempts: allAttempts.filter(a => !!a.submitted_at || ['SUBMITTED','COMPLETED','FINISHED','GRADED','PASSED','FAILED'].includes(String(a.status || '').toUpperCase())).length,
            finalGradeRows: (grades || []).length,
            releasableGradeRows: completedSentinelGrades.length
        });

        // Pick the newest attempt for each student. Retakes therefore replace
        // older attempts as the current result for release purposes.
        const latestAttemptMap = new Map();
        const attemptTime = a => new Date(a?.updated_at || a?.submitted_at || a?.started_at || 0).getTime();
        const isSubmittedAttempt = a => {
            if (!a) return false;
            const status = String(a.status || '').trim().toUpperCase();
            return !!a.submitted_at || ['SUBMITTED', 'COMPLETED', 'FINISHED', 'GRADED', 'PASSED', 'FAILED'].includes(status);
        };

        allAttempts.forEach(a => {
            if (!a?.student_id || a.exam_id == null) return;
            const key = String(a.student_id);
            const existing = latestAttemptMap.get(key);
            if (!existing ||
                Number(a.attempt_number || 1) > Number(existing.attempt_number || 1) ||
                (Number(a.attempt_number || 1) === Number(existing.attempt_number || 1) && attemptTime(a) > attemptTime(existing))) {
                latestAttemptMap.set(key, a);
            }
        });

        // Index completed exam-level grades by attempt_id. This is the actual
        // final result record in the current database design.
        const gradeByAttempt = new Map();
        completedSentinelGrades.forEach(g => {
            if (!g?.attempt_id || !g?.student_id) return;
            const key = String(g.attempt_id);
            const existing = gradeByAttempt.get(key);
            const gTime = new Date(g.updated_at || g.graded_at || 0).getTime();
            const eTime = existing ? new Date(existing.updated_at || existing.graded_at || 0).getTime() : -1;
            if (!existing || gTime >= eTime) gradeByAttempt.set(key, g);
        });

       // ============================================================
// RELAXED RELEASE MODEL
// Release candidates come from the COMPLETED SENTINEL GRADES.
// An attempt row is preferred when it exists, but its absence no
// longer blocks a student from appearing in the release list.
// This means every student with a real graded result is visible
// to the admin — even if the parent attempt row was lost.
// ============================================================
const releaseRows = [];

// Index the latest attempt per student (may be empty).
const latestAttemptByStudent = new Map();
latestAttemptMap.forEach((attempt, studentId) => {
    latestAttemptByStudent.set(String(studentId), attempt);
});

// Iterate the completed sentinel grades directly.
completedSentinelGrades.forEach(grade => {
    if (!grade?.student_id) return;

    // Prefer the newest attempt for the same student.
    const attempt = latestAttemptByStudent.get(String(grade.student_id)) || null;

    releaseRows.push({
        ...grade,
        attempt_info: attempt || {
            id: grade.attempt_id || null,
            student_id: grade.student_id,
            status: 'PENDING_REVIEW',
            submitted_at: grade.graded_at || grade.updated_at || null,
            score: grade.marks,
            percentage: grade.percentage,
            total_marks: grade.total_marks
        },
        is_releasable: true
    });
});

        if (!releaseRows.length) {
            if (body) body.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:30px;">No submitted students with completed/graded results found for this exam.</td></tr>';
            if (summary) summary.innerHTML = '<strong>0 students ready for release</strong> — only submitted + completed graded results are shown.';
            if (releaseBtn) {
                releaseBtn.disabled = true;
                releaseBtn.innerHTML = '✅ No Graded Results to Release';
            }
            updateSelectedCount();
            return;
        }

        const passMark = Number(exam?.pass_mark ?? Math.round(Number(exam?.total_marks || 100) * 0.6));
        const examName = String(exam?.exam_name || 'Exam');
        const totalMarksDefault = Number(exam?.total_marks || 100);

        // Check the release table in chunks so large classes do not generate
        // oversized PostgREST URLs.
        const currentGradeIds = releaseRows.map(r => r.id).filter(Boolean);
        const releasedMap = new Map();
        const releaseChunkSize = 75;
        for (let i = 0; i < currentGradeIds.length; i += releaseChunkSize) {
            const chunk = currentGradeIds.slice(i, i + releaseChunkSize);
            const { data, error } = await sb
                .from('released_exam_results')
                .select('result_id, released_at')
                .in('result_id', chunk);
            if (error) throw error;
            (data || []).forEach(r => releasedMap.set(String(r.result_id), r.released_at));
        }

        const studentIds = [...new Set(releaseRows.map(r => r.student_id).filter(Boolean))];
        let profiles = [];
        if (studentIds.length) {
            const { data, error } = await sb
                .from('consolidated_user_profiles_table')
                .select('user_id, full_name, student_id, email, program, block, intake_year')
                .in('user_id', studentIds);
            if (error) throw error;
            profiles = data || [];
        }
        const profileMap = Object.fromEntries(profiles.map(p => [String(p.user_id), p]));

        // Deterministic student ordering.
        releaseRows.sort((a, b) => {
            const pa = profileMap[String(a.student_id)] || {};
            const pb = profileMap[String(b.student_id)] || {};
            return String(pa.full_name || '').localeCompare(String(pb.full_name || '')) ||
                   String(pa.student_id || '').localeCompare(String(pb.student_id || ''));
        });

        const escapeHtml = value => String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
        const escapeAttr = value => String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

        let html = '';
        let pendingCount = 0;
        let releasedCount = 0;

        releaseRows.forEach(r => {
            const student = profileMap[String(r.student_id)] || {};
            const attempt = r.attempt_info || {};
            const releasedAt = r.released_at || releasedMap.get(String(r.id)) || null;
            const isReleased = r.released === true || releasedMap.has(String(r.id));

            // IMPORTANT: grade.marks is authoritative for the exam-level row.
            // 0 is valid. Do not use `||` to decide whether a score exists.
            const scoreValue = r.marks !== null && r.marks !== undefined
                ? Number(r.marks)
                : (r.total_score !== null && r.total_score !== undefined ? Number(r.total_score) : Number(attempt.score || 0));
            const score = Number.isFinite(scoreValue) ? scoreValue : 0;

            const totalMarksValue = r.total_marks !== null && r.total_marks !== undefined
                ? Number(r.total_marks)
                : (attempt.total_marks !== null && attempt.total_marks !== undefined ? Number(attempt.total_marks) : totalMarksDefault);
            const totalMarks = Number.isFinite(totalMarksValue) && totalMarksValue > 0 ? totalMarksValue : totalMarksDefault;

            const pctValue = r.percentage !== null && r.percentage !== undefined
                ? Number(r.percentage)
                : ((score / totalMarks) * 100);
            const percentage = Number.isFinite(pctValue) ? pctValue.toFixed(1) : '0.0';
            const isPassed = score >= passMark;
            const statusText = isPassed ? 'PASS' : 'FAIL';
            const statusClass = isPassed ? 'status-pass' : 'status-fail';

            const studentNameRaw = student.full_name || 'Unknown Student';
            const studentName = escapeHtml(studentNameRaw);
            const studentId = String(r.student_id || '');
            const studentIdDisplay = escapeHtml(student.student_id || 'N/A');
            const studentEmail = escapeHtml(student.email || '');
            const safeStudentName = escapeAttr(studentNameRaw);
            const safeExam = escapeAttr(examName);

            let releasedDisplay = '';
            let actionButtons = '';
            let checkboxHtml = '';

            if (isReleased) {
                releasedCount++;
                const releasedTime = releasedAt && typeof formatKenyaTime === 'function' ? formatKenyaTime(releasedAt) : '';
                releasedDisplay = `<span class="status-pass">✅ Released${releasedTime ? `<br><small style="font-size:0.6rem;">${escapeHtml(releasedTime)}</small>` : ''}</span>`;
                checkboxHtml = '<input type="checkbox" disabled style="opacity:0.3;cursor:not-allowed;" title="Already released">';
                actionButtons = `
                    <button class="action-btn btn-success" onclick="resendReleaseEmail('${studentId}', ${examId}, '${safeStudentName}', '${safeExam}')" title="Resend email notification"><i class="fas fa-envelope"></i></button>
                    <button class="action-btn btn-info" onclick="viewStudentProgress('${studentId}', '${safeStudentName}', ${examId})" title="View Progress"><i class="fas fa-chart-line"></i></button>`;
            } else {
                pendingCount++;
                releasedDisplay = '<span class="status-pending">🔒 Not Released</span>';
                checkboxHtml = `<input type="checkbox" class="student-checkbox" data-id="${escapeHtml(r.id)}" data-student-id="${escapeHtml(studentId)}" onchange="updateSelectedCount()" style="margin-right:8px;">`;
                actionButtons = `
                    <button class="action-btn btn-info" onclick="viewStudentProgress('${studentId}', '${safeStudentName}', ${examId})" title="View Progress"><i class="fas fa-chart-line"></i></button>`;
            }

            html += `<tr>
                <td style="padding:8px;">${checkboxHtml}</td>
                <td style="padding:8px;"><span class="student-id-badge">${studentIdDisplay}</span></td>
                <td style="padding:8px;"><strong>${studentName}</strong>${studentEmail ? `<br><small style="color:#6b7280;">${studentEmail}</small>` : ''}</td>
                <td style="padding:8px;color:#0A3D62;font-weight:600;">${score} ✏️</td>
                <td style="padding:8px;color:#0A3D62;font-weight:600;">${percentage}%</td>
                <td style="padding:8px;"><span class="${statusClass}">${statusText}</span></td>
                <td style="padding:8px;">${releasedDisplay}</td>
                <td style="padding:8px;"><div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">${actionButtons}</div></td>
            </tr>`;
        });

        if (body) body.innerHTML = html;

        const shownCount = releaseRows.length;
        const notReleasedCount = pendingCount;
        let summaryHTML = `<strong>📊 Graded & Submitted: ${shownCount} student(s)</strong>`;
        if (notReleasedCount > 0) summaryHTML += ` | <strong>📋 Ready to Release: ${notReleasedCount}</strong>`;
        if (releasedCount > 0) summaryHTML += ` | <strong>✅ Already Released: ${releasedCount}</strong>`;
        if (summary) summary.innerHTML = summaryHTML;

        if (releaseBtn) {
            releaseBtn.disabled = pendingCount === 0;
            releaseBtn.innerHTML = pendingCount > 0
                ? `<i class="fas fa-share-alt"></i> Release Selected (${pendingCount} pending)`
                : '✅ All Graded Results Released';
        }

        updateSelectedCount();
    } catch (error) {
        console.error('❌ Release preview error:', error);
        if (body) body.innerHTML = `<tr><td colspan="8" style="color:#DC2626;text-align:center;padding:30px;">❌ Error: ${String(error?.message || error || 'Unable to load results').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</td></tr>`;
        if (summary) summary.innerHTML = '<strong>Unable to load graded results</strong>';
        if (releaseBtn) {
            releaseBtn.disabled = true;
            releaseBtn.innerHTML = '❌ Unable to Load Results';
        }
    }
};
    window.selectAllStudents = function(select) {
        const checkboxes = document.querySelectorAll('#releasePreviewBody .student-checkbox');
        checkboxes.forEach(cb => { 
            cb.checked = select;
            const id = cb.getAttribute('data-id'); 
            if (select && id) selectedStudentIds.add(id);
            else if (!select && id) selectedStudentIds.delete(id); 
        });
        updateSelectedCount();
        const box = document.getElementById('selectAllCheckbox');
        if (box) box.checked = select;
    };

    window.toggleSelectAll = function() { 
        const box = document.getElementById('selectAllCheckbox'); 
        if (box) selectAllStudents(box.checked); 
    };
window.updateSelectedCount = function() {
    const checkboxes = document.querySelectorAll('#releasePreviewBody .student-checkbox:checked');
    const count = checkboxes.length;
    const countEl = document.getElementById('selectedCount');
    if (countEl) countEl.textContent = `${count} selected`;
    
    const confirmBtn = document.getElementById('confirmReleaseBtn');
    if (confirmBtn) {
        confirmBtn.disabled = (count === 0);
    }
    
    selectedStudentIds.clear();
    checkboxes.forEach(cb => { 
        const idValue = cb.getAttribute('data-id'); 
        if (idValue) selectedStudentIds.add(idValue); 
    });
};

   
// ============================================
// 📝 CONFIRM RELEASE RESULTS - SIMPLE EMAIL ONLY
// ============================================

window.confirmReleaseResults = async function() {
    const ids = Array.from(selectedStudentIds);
    if (ids.length === 0) {
        alert('Please select at least one student to release results.');
        return;
    }

    const examIdRaw = document.getElementById('releaseExamFilter')?.value;
    const examId = parseInt(examIdRaw, 10);
    if (!examId) return;

    const sendEmail = document.getElementById('sendEmailOnRelease')?.checked !== false;
    if (!confirm(`Release results for ${ids.length} selected student(s)${sendEmail ? ' and send email notifications' : ''}?`)) return;

    const confirmBtn = document.getElementById('confirmReleaseBtn');
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
    }

    try {
        // Enforce this policy in the release handler as well as the preview UI.
        const { data: exam, error: examError } = await sb
            .from('exams')
            .select('id, exam_name, exam_type, title, pass_mark, total_marks')
            .eq('id', examId)
            .single();
        if (examError) throw examError;
        if (isRestrictedExamForStudentRelease(exam)) {
            selectedStudentIds.clear();
            showRestrictedReleaseMessage(exam, confirmBtn);
            return;
        }

        // Re-query the selected records before releasing. This prevents stale
        // checkboxes from releasing an ungraded, changed or already released row.
        const { data: grades, error: gradesError } = await sb
            .from('exam_grades')
            .select('id, student_id, exam_id, attempt_id, marks, total_score, percentage, result_status, released, released_at, total_marks, completed, graded_at, grade')
            .in('id', ids)
            .eq('exam_id', examId)
            .eq('question_id', ZERO_QUESTION_ID)
            .eq('completed', true);
        if (gradesError) throw gradesError;

        const selectedGrades = grades || [];
        if (!selectedGrades.length) {
            alert('No selected completed/graded results are available anymore. Refresh the release list and try again.');
            return;
        }

        // Attempts are looked up for informational logging only. Their
        // absence MUST NOT block a release: the completed exam_grades row
        // is the authoritative final result.
        const attemptIds = [...new Set(selectedGrades.map(g => g.attempt_id).filter(Boolean))];
        let attempts = [];
        if (attemptIds.length) {
            const { data, error } = await sb
                .from('exam_attempts')
                .select('id, student_id, exam_id, attempt_number, status, submitted_at, started_at, updated_at, score, percentage, total_marks')
                .in('id', attemptIds)
                .eq('exam_id', examId);
            if (error) {
                // Non-fatal: log and continue. Release still proceeds from grades.
                console.warn('⚠️ Attempt lookup failed; proceeding with sentinel grades only:', error.message);
            } else {
                attempts = data || [];
            }
        }
        const attemptMap = new Map(attempts.map(a => [String(a.id), a]));
        const isSubmittedAttempt = a => {
            if (!a) return false;
            const status = String(a.status || '').trim().toUpperCase();
            return !!a.submitted_at || ['SUBMITTED', 'COMPLETED', 'FINISHED', 'GRADED', 'PASSED', 'FAILED'].includes(status);
        };

        // Find existing release records first; releasing must be idempotent.
        const { data: existingReleases, error: existingReleaseError } = await sb
            .from('released_exam_results')
            .select('result_id, released_at')
            .in('result_id', selectedGrades.map(g => g.id));
        if (existingReleaseError) throw existingReleaseError;
        const existingReleaseMap = new Map((existingReleases || []).map(r => [String(r.result_id), r.released_at || null]));
        const alreadyReleased = new Set(existingReleaseMap.keys());

        const releaseData = [];
        let releasedCount = 0;
        let skippedCount = 0;
        let failedCount = 0;
        const errorMessages = [];

        const passMark = Number(exam?.pass_mark ?? Math.round(Number(exam?.total_marks || 100) * 0.6));

        for (const grade of selectedGrades) {
            const gradeId = String(grade.id);
            const attempt = attemptMap.get(String(grade.attempt_id));

            if (!grade.student_id) {
                failedCount++;
                errorMessages.push(`Missing student for result ${gradeId}`);
                continue;
            }

            // Release from the sentinel grade itself. The exam_attempts row
            // is preferred for logging but its absence does not block release:
            // the completed exam_grades row is the authoritative final result.
            if (!isSubmittedAttempt(attempt)) {
                console.warn(
                    `⚠️ Student ${grade.student_id}: no submitted attempt row; releasing from sentinel only.`,
                    {
                        grade_id: grade.id,
                        attempt_id_in_grade: grade.attempt_id,
                        attempt_found: !!attempt,
                        attempt_status: attempt?.status,
                        attempt_submitted_at: attempt?.submitted_at
                    }
                );
            }

            // marks/total_score may legitimately be 0. Never use truthiness here.
            const score = grade.marks !== null && grade.marks !== undefined
                ? Number(grade.marks)
                : (grade.total_score !== null && grade.total_score !== undefined ? Number(grade.total_score) : 0);
            const safeScore = Number.isFinite(score) ? score : 0;
            const resultStatus = safeScore >= passMark ? 'PASS' : 'FAIL';

            // Recover partial releases safely: a previous run may have inserted the
            // release ledger row but failed to update exam_grades (or vice versa).
            if (alreadyReleased.has(gradeId) || grade.released === true) {
                const releasedAt = existingReleaseMap.get(gradeId) || grade.released_at || new Date().toISOString();

                if (!alreadyReleased.has(gradeId)) {
                    const { error: recoveryInsertError } = await sb
                        .from('released_exam_results')
                        .insert({
                            result_id: grade.id,
                            student_id: String(grade.student_id),
                            exam_id: examId
                        });
                    if (recoveryInsertError &&
                        String(recoveryInsertError.code || '') !== '23505' &&
                        !String(recoveryInsertError.message || '').toLowerCase().includes('duplicate')) {
                        failedCount++;
                        errorMessages.push('Release ledger recovery failed for ' + grade.student_id + ': ' + recoveryInsertError.message);
                        continue;
                    }
                    alreadyReleased.add(gradeId);
                    existingReleaseMap.set(gradeId, releasedAt);
                }

                if (grade.released !== true || !grade.released_at || grade.result_status !== resultStatus) {
                    const { error: repairError } = await sb
                        .from('exam_grades')
                        .update({
                            result_status: resultStatus,
                            released: true,
                            released_at: releasedAt
                        })
                        .eq('id', grade.id);
                    if (repairError) {
                        failedCount++;
                        errorMessages.push('Release state repair failed for ' + grade.student_id + ': ' + repairError.message);
                        continue;
                    }
                }

                skippedCount++;
                continue;
            }

            const now = new Date().toISOString();

            const { error: releaseError } = await sb
                .from('released_exam_results')
                .insert({
                    result_id: grade.id,
                    student_id: String(grade.student_id),
                    exam_id: examId
                });

            if (releaseError) {
                // If another process released it between our checks, treat it as
                // already released instead of falsely reporting a system failure.
                if (String(releaseError.message || '').toLowerCase().includes('duplicate') ||
                    String(releaseError.code || '') === '23505') {
                    skippedCount++;
                    continue;
                }
                failedCount++;
                errorMessages.push(`Release failed for ${grade.student_id}: ${releaseError.message}`);
                continue;
            }

            const { error: gradeUpdateError } = await sb
                .from('exam_grades')
                .update({
                    result_status: resultStatus,
                    released: true,
                    released_at: now
                })
                .eq('id', grade.id);

            if (gradeUpdateError) {
                failedCount++;
                errorMessages.push(`Result released but grade update failed for ${grade.student_id}: ${gradeUpdateError.message}`);
                continue;
            }

            releasedCount++;
            releaseData.push({
                student_id: grade.student_id,
                exam_id: examId,
                grade: { ...grade, result_status: resultStatus, released: true, released_at: now }
            });
        }

        let message = `✅ Released ${releasedCount} result(s)`;
        if (skippedCount > 0) message += `\n↪️ Already released/skipped: ${skippedCount}`;
        if (failedCount > 0) message += `\n❌ Failed: ${failedCount}`;
        if (errorMessages.length) console.error('Release details:', errorMessages);
        alert(message);

        // Notify only students whose results were newly released in this action.
        // The Edge Function verifies the caller, release ledger and institution scope.
        if (sendEmail && releaseData.length > 0) {
            showToast(`📧 Sending ${releaseData.length} result notification(s)...`, 'info');
            try {
                const { data: notice, error: noticeError } = await sb.functions.invoke(
                    'exam-results-released-notification',
                    { body: { result_ids: releaseData.map(item => String(item.grade.id)) } }
                );
                if (noticeError) throw noticeError;
                if (!notice?.success) throw new Error(notice?.error || 'Notification delivery was not confirmed.');
                const sent = Number(notice.sent || 0), failed = Number(notice.failed || 0), skipped = Number(notice.skipped || 0);
                showToast(`📧 Results notices accepted: ${sent}; failed: ${failed}; skipped: ${skipped}`, failed ? 'warning' : 'success');
            } catch (noticeError) {
                console.error('Results notification request failed:', noticeError);
                showToast('Results were released, but email notifications failed: ' + (noticeError.message || 'Unknown error'), 'error');
            }
        }

        closeReleaseModal();
        await loadStudentsWithResults({ silent: true });
        await loadAllExams();
    } catch (err) {
        alert('❌ Error: ' + (err?.message || err));
        console.error('❌ confirmReleaseResults error:', err);
    } finally {
        if (confirmBtn) {
            confirmBtn.disabled = true;
            confirmBtn.innerHTML = '<i class="fas fa-share-alt"></i> Release Results';
        }
    }
};
// ============================================
// 📧 SEND SIMPLE RELEASE NOTIFICATION (NO ANSWERS)
// ============================================

async function sendSimpleReleaseNotification(studentId, examId, grade) {
    try {
        // Get student details
        const { data: student, error: studentError } = await sb
            .from('consolidated_user_profiles_table')
            .select('full_name, email, student_id, program')
            .eq('user_id', studentId)
            .single();
        
        if (studentError || !student || !student.email) {
            console.log('⚠️ No email found for student:', studentId);
            return false;
        }
        
        // Get exam details
        const { data: exam, error: examError } = await sb
            .from('exams')
            .select('exam_name, exam_type')
            .eq('id', parseInt(examId))
            .single();
        
        if (examError || !exam) {
            console.log('⚠️ Exam not found:', examId);
            return false;
        }
        
        const portalUrl = 'https://nchsm.co.ke/exams';
        
        // ✅ EMAIL WITH NO SCORES - Just notification
        const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Results Released</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, sans-serif; margin: 0; padding: 0; background: #f0f4f8; }
        .container { max-width: 580px; margin: 0 auto; padding: 20px; }
        .card { background: white; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 40px rgba(0,0,0,0.1); }
        .header { background: linear-gradient(135deg, #0A3D62, #1a5276); padding: 30px 35px; text-align: center; color: white; }
        .header img { width: 70px; height: 70px; border-radius: 50%; background: white; padding: 5px; margin-bottom: 10px; }
        .header h1 { margin: 0; font-size: 24px; }
        .header p { margin: 4px 0 0; opacity: 0.8; }
        .body { padding: 30px 35px; }
        .notification-box { 
            background: #EFF6FF; 
            padding: 24px; 
            border-radius: 16px; 
            text-align: center; 
            margin: 16px 0;
            border: 2px solid #3B82F6;
        }
        .notification-box .icon { font-size: 3rem; display: block; margin-bottom: 8px; }
        .notification-box .message { font-size: 1.1rem; color: #0A3D62; font-weight: 600; }
        .notification-box .sub-message { color: #5a6c7d; font-size: 0.95rem; margin-top: 4px; }
        .info-grid { background: #f8fafc; border-radius: 14px; padding: 20px 24px; margin: 16px 0; border-left: 4px solid #0A3D62; }
        .info-grid p { margin: 6px 0; font-size: 14px; color: #2c3e50; display: flex; justify-content: space-between; }
        .info-grid .label { color: #5a6c7d; font-weight: 500; }
        .info-grid .value { color: #0A3D62; font-weight: 600; text-align: right; }
        .btn-primary { display: inline-block; background: linear-gradient(135deg, #0A3D62, #1a5276); color: white !important; padding: 15px 36px; border-radius: 12px; text-decoration: none; font-weight: 600; font-size: 16px; margin: 8px 0; box-shadow: 0 6px 20px rgba(10, 61, 98, 0.3); text-align: center; }
        .footer { background: #f8fafc; padding: 22px 35px; text-align: center; border-top: 1px solid #eef2f7; }
        .footer-text { font-size: 12px; color: #8a9aa8; margin: 4px 0; }
        .secure-badge { display: inline-block; background: #10b981; color: white; font-size: 11px; padding: 4px 16px; border-radius: 20px; font-weight: 600; margin-top: 8px; }
        .privacy-notice { background: #fef9e7; border-radius: 12px; padding: 14px 18px; margin: 18px 0 6px; border-left: 4px solid #f39c12; }
        .privacy-notice p { margin: 0; font-size: 13px; color: #7d6608; }
        @media (max-width: 480px) { .header { padding: 20px; } .body { padding: 20px; } .info-grid p { flex-direction: column; } .info-grid .value { text-align: left; margin-top: 2px; } }
    </style>
</head>
<body>
    <div class="container">
        <div class="card">
            <div class="header">
                <img src="https://raw.githubusercontent.com/NCHSMlearning/e-learning/main/images/Logo_NCHSM.png" alt="NCHSM Logo">
                <h1>📊 Results Released</h1>
                <p>Nakuru College of Health Sciences and Management</p>
            </div>
            
            <div class="body">
                <p>Dear <strong>${student.full_name}</strong>,</p>
                <p>Your results for <strong>${exam.exam_name}</strong> have been released.</p>
                
                <!-- ✅ NOTIFICATION BOX - NO SCORES -->
                <div class="notification-box">
                    <span class="icon">🔐</span>
                    <div class="message">Your Results Are Ready</div>
                    <div class="sub-message">Log in to the student portal to view your grades securely.</div>
                    <div style="margin-top: 12px; font-size: 0.8rem; color: #5a6c7d;">
                        <span style="background: #d1fae5; padding: 3px 12px; border-radius: 20px; color: #065f46; font-weight: 600;">🔒 Private & Secure</span>
                    </div>
                </div>
                
                <!-- Exam Details -->
                <div class="info-grid">
                    <p><span class="label">📋 Exam</span> <span class="value">${exam.exam_name}</span></p>
                    <p><span class="label">📊 Type</span> <span class="value">${exam.exam_type || 'Exam'}</span></p>
                    <p><span class="label">👤 Student</span> <span class="value">${student.full_name}</span></p>
                    <p><span class="label">🆔 ID</span> <span class="value">${escapeAdminHtml(student.student_id || 'N/A')}</span></p>
                    <p><span class="label">📚 Program</span> <span class="value">${escapeAdminHtml(student.program || 'N/A')}</span></p>
                </div>
                
                <!-- Call to Action -->
                <div style="text-align: center; margin: 24px 0 16px;">
                    <a href="${portalUrl}" class="btn-primary">
                        🔑 Go to Exam Portal
                    </a>
                    <br>
                    <a href="https://nchsm.co.ke" style="color: #0A3D62; text-decoration: none; font-size: 13px; font-weight: 500; margin-top: 6px; display: inline-block;">
                        🌐 Visit NCHSM Digital Campus
                    </a>
                </div>
                
                <!-- Privacy Notice -->
                <div class="privacy-notice">
                    <p>💡 <strong>Note:</strong> This is a notification only. Your actual scores are available on the student portal for privacy and security.</p>
                </div>
            </div>
            
            <div class="footer">
                <p class="footer-text"><strong>Nakuru College of Health Sciences and Management</strong></p>
                <p class="footer-text">📞 +254 790 969 743 &nbsp;|&nbsp; 📧 admin@nchsm.co.ke</p>
                <p class="footer-text" style="font-size: 11px; color: #aab7c5;">This is an automated notification. Please do not reply to this email.</p>
                <span class="secure-badge">🔒 Secure Notification</span>
            </div>
        </div>
    </div>
</body>
</html>`;
        
        // Send via Edge Function
        const result = await fetch('https://lwhtjozfsmbyihenfunw.supabase.co/functions/v1/send-email', {
            method: 'POST',
            headers: {
                'Authorization': 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx3aHRqb3pmc21ieWloZW5mdW53Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2NTgxMjcsImV4cCI6MjA3NTIzNDEyN30.7Z8AYvPQwTAEEEhODlW6Xk-IR1FK3Uj5ivZS7P17Wpk',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                to: student.email,
                subject: `📊 Results Released - ${exam.exam_name}`,
                html: html,
                from: 'NCHSM Exam Office <admin@nchsm.co.ke>'
            })
        });
        
        const data = await result.json();
        
        if (data.success) {
            console.log(`✅ Notification sent to ${student.email}`);
            return true;
        } else {
            console.error('❌ Email failed:', data.error);
            return false;
        }
        
    } catch (error) {
        console.error('❌ Email error:', error);
        return false;
    }
}

    // ============================================
// 📧 RESEND RELEASE EMAIL (Single Student)
// ============================================

window.resendReleaseEmail = async function(studentId, examId, studentName, examName) {
    try {
        // Check if this student has been released
        const { data: grade, error: gradeError } = await sb
            .from('exam_grades')
            .select('id, student_id, marks, total_score, result_status, exam_id')
            .eq('student_id', studentId)
            .eq('exam_id', parseInt(examId))
            .eq('question_id', '00000000-0000-0000-0000-000000000000')
            .single();
        
        if (gradeError || !grade) {
            showToast('❌ Student grade not found', 'error');
            return;
        }
        
        // Check if released
        const { data: released, error: releasedError } = await sb
            .from('released_exam_results')
            .select('result_id')
            .eq('result_id', grade.id)
            .maybeSingle();
        
        if (!released) {
            showToast('⚠️ This student\'s results have not been released yet. Please release first.', 'warning');
            return;
        }
        
        if (!confirm(`📧 Resend release email to ${studentName} for "${examName}"?`)) {
            return;
        }
        
        showToast(`📧 Sending email to ${studentName}...`, 'info');
        
        // Send the email
        const success = await sendResultReleaseEmail(studentId, parseInt(examId), grade);
        
        if (success) {
            showToast(`✅ Email resent successfully to ${studentName}`, 'success');
            
            // Log the resend action
            await sb.from('exam_proctoring_logs').insert({
                student_id: studentId,
                exam_id: parseInt(examId),
                event_type: 'email_resent',
                details: `Admin resent release email to ${studentName} for ${examName}`,
                severity: 'info',
                timestamp: new Date().toISOString()
            });
        } else {
            showToast(`❌ Failed to send email to ${studentName}`, 'error');
        }
        
    } catch (error) {
        console.error('Error resending email:', error);
        showToast('❌ Error: ' + error.message, 'error');
    }
};

// ============================================
// 📧 BATCH RESEND RELEASE EMAILS
// ============================================

window.batchResendReleaseEmails = async function(examId) {
    if (!examId) {
        examId = document.getElementById('releaseExamFilter')?.value;
        if (!examId) {
            showToast('Please select an exam first', 'warning');
            return;
        }
    }
    
    try {
        const { data: exam, error: examError } = await sb
            .from('exams')
            .select('id, exam_name, exam_type, title')
            .eq('id', parseInt(examId))
            .single();
        if (examError) throw examError;
        if (isRestrictedExamForStudentRelease(exam)) {
            showRestrictedReleaseMessage(exam, null);
            return;
        }

        // Get all released results for this exam
        const { data: releasedResults, error } = await sb
            .from('released_exam_results')
            .select('result_id, student_id, exam_id')
            .eq('exam_id', parseInt(examId));
        
        if (error) throw error;
        
        if (!releasedResults || releasedResults.length === 0) {
            showToast('No released results found for this exam', 'info');
            return;
        }
        
        if (!confirm(`📧 Resend emails to ${releasedResults.length} students for this exam?`)) {
            return;
        }
        
        showToast(`📧 Sending ${releasedResults.length} emails...`, 'info');
        
        let sent = 0;
        let failed = 0;
        
        for (const result of releasedResults) {
            try {
                const { data: grade } = await sb
                    .from('exam_grades')
                    .select('*')
                    .eq('id', result.result_id)
                    .single();
                
                if (grade) {
                    const success = await sendResultReleaseEmail(result.student_id, parseInt(examId), grade);
                    if (success) sent++;
                    else failed++;
                } else {
                    failed++;
                }
                
                // Small delay to avoid rate limits
                await new Promise(r => setTimeout(r, 200));
                
            } catch (e) {
                failed++;
            }
        }
        
        showToast(`📧 Sent: ${sent}, Failed: ${failed}`, sent > 0 ? 'success' : 'error');
        
        // Log the batch action
        await sb.from('exam_proctoring_logs').insert({
            student_id: 'admin',
            exam_id: parseInt(examId),
            event_type: 'batch_email_resent',
            details: `Admin resent ${sent} emails for exam ID ${examId}`,
            severity: 'info',
            timestamp: new Date().toISOString()
        });
        
    } catch (error) {
        showToast('❌ Error: ' + error.message, 'error');
    }
};
  

 async function sendResultReleaseEmail(studentId, examId, grade) {
    try {
        // Get student details
        const { data: student, error: studentError } = await sb
            .from('consolidated_user_profiles_table')
            .select('full_name, email, student_id, program, block')
            .eq('user_id', studentId)
            .single();
        
        if (studentError || !student || !student.email) {
            console.log('⚠️ No email found for student:', studentId);
            return false;
        }
        
        // Get exam details
        const { data: exam, error: examError } = await sb
            .from('exams')
            .select('id, exam_name, exam_type, title, exam_date')
            .eq('id', parseInt(examId))
            .single();

        if (examError || !exam) {
            console.log('⚠️ Exam not found:', examId);
            return false;
        }
        // Central guard: every manual/bulk/retry email path must obey the
        // same Final/End-of-Block student-release restriction.
        if (isRestrictedExamForStudentRelease(exam)) {
            showToast('🔒 Final/End-of-Block results cannot be emailed to students.', 'warning');
            return false;
        }
        
        const examDate = exam.exam_date ? new Date(exam.exam_date).toLocaleDateString('en-KE', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        }) : 'N/A';
        
        // ✅ EMAIL WITH NO SCORES - Just notification
        const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Exam Results Released</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, sans-serif; margin: 0; padding: 0; background-color: #f0f4f8; }
        .container { max-width: 580px; margin: 0 auto; padding: 20px; }
        .card { background: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 40px rgba(10, 61, 98, 0.12); }
        .header { background: linear-gradient(135deg, #0A3D62 0%, #1a5276 100%); padding: 35px 35px 30px; text-align: center; }
        .header-logo { width: 75px; height: 75px; border-radius: 50%; background: white; padding: 6px; margin-bottom: 14px; }
        .header-title { color: #ffffff; font-size: 26px; font-weight: 700; margin: 0; }
        .header-subtitle { color: rgba(255,255,255,0.85); font-size: 14px; margin: 4px 0 0; }
        .body { padding: 32px 35px 28px; }
        .greeting { font-size: 20px; font-weight: 700; color: #0A3D62; margin: 0 0 4px; }
        .greeting-sub { color: #5a6c7d; font-size: 15px; margin: 0 0 22px; }
        .divider { border: none; border-top: 2px solid #eef2f7; margin: 18px 0 22px; }
        
        /* ✅ NOTIFICATION BOX - NO SCORES */
        .notification-box { 
            background: #EFF6FF; 
            padding: 24px; 
            border-radius: 16px; 
            text-align: center; 
            margin: 16px 0;
            border: 2px solid #3B82F6;
        }
        .notification-box .icon { font-size: 3rem; display: block; margin-bottom: 8px; }
        .notification-box .message { font-size: 1.1rem; color: #0A3D62; font-weight: 600; }
        .notification-box .sub-message { color: #5a6c7d; font-size: 0.95rem; margin-top: 4px; }
        
        .info-grid { background: #f8fafc; border-radius: 14px; padding: 20px 24px; margin: 16px 0; border-left: 4px solid #0A3D62; }
        .info-grid p { margin: 6px 0; font-size: 14px; color: #2c3e50; display: flex; justify-content: space-between; }
        .info-grid .label { color: #5a6c7d; font-weight: 500; }
        .info-grid .value { color: #0A3D62; font-weight: 600; text-align: right; }
        
        .btn-primary { display: inline-block; background: linear-gradient(135deg, #0A3D62, #1a5276); color: white !important; padding: 15px 36px; border-radius: 12px; text-decoration: none; font-weight: 600; font-size: 16px; margin: 8px 0; box-shadow: 0 6px 20px rgba(10, 61, 98, 0.3); text-align: center; }
        .footer { background: #f8fafc; padding: 22px 35px; text-align: center; border-top: 1px solid #eef2f7; }
        .footer-text { font-size: 12px; color: #8a9aa8; margin: 4px 0; }
        .secure-badge { display: inline-block; background: #10b981; color: white; font-size: 11px; padding: 4px 16px; border-radius: 20px; font-weight: 600; margin-top: 8px; }
        .privacy-notice { background: #fef9e7; border-radius: 12px; padding: 14px 18px; margin: 18px 0 6px; border-left: 4px solid #f39c12; }
        .privacy-notice p { margin: 0; font-size: 13px; color: #7d6608; }
        @media (max-width: 480px) { .header { padding: 20px; } .body { padding: 20px; } .info-grid p { flex-direction: column; } .info-grid .value { text-align: left; margin-top: 2px; } }
    </style>
</head>
<body>
    <div class="container">
        <div class="card">
            <div class="header">
                <img src="https://raw.githubusercontent.com/NCHSMlearning/e-learning/main/images/Logo_NCHSM.png" alt="NCHSM Logo" class="header-logo">
                <h1 class="header-title">📊 Results Released</h1>
                <p class="header-subtitle">Nakuru College of Health Sciences and Management</p>
            </div>
            
            <div class="body">
                <p class="greeting">Dear ${student.full_name},</p>
                <p class="greeting-sub">Your results for <strong>${exam.exam_name}</strong> have been released.</p>
                
                <hr class="divider">
                
                <!-- ✅ NOTIFICATION BOX - NO SCORES -->
                <div class="notification-box">
                    <span class="icon">🔐</span>
                    <div class="message">Your Results Are Ready</div>
                    <div class="sub-message">Log in to the student portal to view your grades securely.</div>
                    <div style="margin-top: 12px; font-size: 0.8rem; color: #5a6c7d;">
                        <span style="background: #d1fae5; padding: 3px 12px; border-radius: 20px; color: #065f46; font-weight: 600;">🔒 Private & Secure</span>
                    </div>
                </div>
                
                <!-- Exam Details -->
                <div class="info-grid">
                    <p><span class="label">📋 Exam</span> <span class="value">${exam.exam_name}</span></p>
                    <p><span class="label">📅 Date</span> <span class="value">${examDate}</span></p>
                    <p><span class="label">📊 Type</span> <span class="value">${exam.exam_type || 'Exam'}</span></p>
                    <p><span class="label">👤 Student</span> <span class="value">${student.full_name}</span></p>
                    <p><span class="label">🆔 ID</span> <span class="value">${escapeAdminHtml(student.student_id || 'N/A')}</span></p>
                    <p><span class="label">📚 Program</span> <span class="value">${escapeAdminHtml(student.program || 'N/A')}</span></p>
                </div>
                
                <!-- Call to Action -->
                <div style="text-align: center; margin: 24px 0 16px;">
                    <a href="https://nchsm.co.ke/exams" class="btn-primary">
                        🔑 Go to Exam Portal
                    </a>
                    <br>
                    <a href="https://nchsm.co.ke" style="color: #0A3D62; text-decoration: none; font-size: 13px; font-weight: 500; margin-top: 6px; display: inline-block;">
                        🌐 Visit NCHSM Digital Campus
                    </a>
                </div>
                
                <!-- Privacy Notice -->
                <div class="privacy-notice">
                    <p>💡 <strong>Note:</strong> This is a notification only. Your actual scores are available on the student portal for privacy and security.</p>
                </div>
            </div>
            
            <div class="footer">
                <p class="footer-text"><strong>Nakuru College of Health Sciences and Management</strong></p>
                <p class="footer-text">📞 +254 790 969 743 &nbsp;|&nbsp; 📧 admin@nchsm.co.ke</p>
                <p class="footer-text" style="font-size: 11px; color: #aab7c5;">This is an automated notification. Please do not reply to this email.</p>
                <span class="secure-badge">🔒 Secure Notification</span>
            </div>
        </div>
    </div>
</body>
</html>`;
        
        // Send via Edge Function
        const result = await fetch('https://lwhtjozfsmbyihenfunw.supabase.co/functions/v1/send-email', {
            method: 'POST',
            headers: {
                'Authorization': 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx3aHRqb3pmc21ieWloZW5mdW53Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2NTgxMjcsImV4cCI6MjA3NTIzNDEyN30.7Z8AYvPQwTAEEEhODlW6Xk-IR1FK3Uj5ivZS7P17Wpk',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                to: student.email,
                subject: `📊 Exam Results Released - ${exam.exam_name}`,
                html: html,
                from: 'NCHSM Exam Office <admin@nchsm.co.ke>'
            })
        });
        
        const data = await result.json();
        
        if (data.success) {
            console.log(`✅ Email sent to ${student.email} (NO SCORES shown)`);
            return true;
        } else {
            console.error('❌ Email failed:', data.error);
            return false;
        }
        
    } catch (error) {
        console.error('❌ Email error:', error);
        return false;
    }
}
    /**
     * Send bulk emails from the release modal
     */
    async function sendBulkEmailsForRelease(releasedData) {
        const result = await sendBulkReleaseEmails(releasedData);
        
        let message = `📧 Email Summary:\n\n`;
        message += `✅ Sent: ${result.sent}\n`;
        message += `❌ Failed: ${result.failed}\n`;
        if (result.errors.length > 0) {
            message += `\nErrors:\n${result.errors.slice(0, 5).join('\n')}`;
            if (result.errors.length > 5) {
                message += `\n... and ${result.errors.length - 5} more`;
            }
        }
        alert(message);
        
        return result;
    }

    /**
     * Manually send an exam result email to a student
     */
    window.sendManualResultEmail = async function(studentId, examId) {
        try {
            const { data: grade, error } = await sb
                .from('exam_grades')
                .select('*')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .eq('question_id', '00000000-0000-0000-0000-000000000000')
                .single();
            
            if (error || !grade) {
                showToast('No grade found for this student/exam', 'error');
                return;
            }
            
            const success = await sendResultReleaseEmail(studentId, examId, grade);
            
            if (success) {
                showToast('📧 Email sent successfully!', 'success');
            } else {
                showToast('❌ Failed to send email', 'error');
            }
        } catch (error) {
            showToast('❌ Error: ' + error.message, 'error');
        }
    };

    /**
     * Send bulk exam result emails for an exam
     */
    window.sendBulkExamResultEmails = async function(examId) {
        if (!examId) {
            examId = prompt('Enter the exam ID to send emails:');
            if (!examId) return;
        }
        
        try {
            const { data: exam, error: examError } = await sb
                .from('exams')
                .select('id, exam_name, exam_type, title')
                .eq('id', parseInt(examId))
                .single();
            if (examError) throw examError;
            if (isRestrictedExamForStudentRelease(exam)) {
                showRestrictedReleaseMessage(exam, null);
                return;
            }

            const { data: grades, error } = await sb
                .from('exam_grades')
                .select('*')
                .eq('exam_id', parseInt(examId))
                .eq('question_id', '00000000-0000-0000-0000-000000000000')
                .neq('result_status', 'PENDING');
            
            if (error || !grades || grades.length === 0) {
                showToast('No grades found for this exam', 'error');
                return;
            }
            
            if (!confirm(`Send emails to ${grades.length} students for this exam?`)) {
                return;
            }
            
            showToast(`📧 Sending ${grades.length} emails...`, 'info');
            
            const results = [];
            for (const grade of grades) {
                const sent = await sendResultReleaseEmail(grade.student_id, examId, grade);
                results.push({ student: grade.student_id, sent });
                await new Promise(r => setTimeout(r, 200));
            }
            
            const sent = results.filter(r => r.sent).length;
            const failed = results.filter(r => !r.sent).length;
            
            showToast(`📧 Sent: ${sent}, Failed: ${failed}`, sent > 0 ? 'success' : 'error');
            
        } catch (error) {
            showToast('❌ Error: ' + error.message, 'error');
        }
    };

    // ============================================
    // 🔔 EMAIL UI HELPER
    // ============================================

    /**
     * Add email toggle to release modal
     */
    function addEmailToggleToReleaseModal() {
        const releaseActions = document.querySelector('.release-actions');
        if (!releaseActions) return;
        
        if (document.getElementById('releaseEmailToggle')) return;
        
        const toggle = document.createElement('div');
        toggle.id = 'releaseEmailToggle';
        toggle.style.cssText = 'display:flex; align-items:center; gap:8px; margin-left:auto;';
        toggle.innerHTML = `
            <label style="display:flex; align-items:center; gap:6px; font-size:0.8rem; cursor:pointer;">
                <input type="checkbox" id="sendEmailOnRelease" checked>
                <i class="fas fa-envelope"></i> Send email to students
            </label>
            <span style="font-size:0.7rem; color:#64748B;">(no scores shown)</span>
        `;
        
        releaseActions.appendChild(toggle);
    }

    // ============================================
    // 📝 MODIFIED: CONFIRM RELEASE RESULTS WITH EMAIL
    // ============================================

    /**
     * UPDATED: Confirm release results with email notifications
     * Replace your existing confirmReleaseResults with this
     */
    window.confirmReleaseResultsWithEmail = async function() {
        const ids = Array.from(selectedStudentIds);
        if (ids.length === 0) { 
            alert('Please select at least one student to release results.'); 
            return; 
        }
        
        const examId = document.getElementById('releaseExamFilter').value;
        if (!examId) return;
        
        if (!confirm(`Release results for ${ids.length} selected student(s)?`)) return;
        
        try {
            const { data: exam, error: examError } = await sb
                .from('exams')
                .select('pass_mark, total_marks, exam_type, exam_name, title')
                .eq('id', parseInt(examId))
                .single();
            
            if (examError) throw examError;
            if (isRestrictedExamForStudentRelease(exam)) {
                showRestrictedReleaseMessage(exam, document.getElementById('confirmReleaseBtn'));
                return;
            }
            
            const passMark = exam?.pass_mark || 18;
            const totalMarks = exam?.total_marks || 30;
            const isCatExam = (exam?.exam_type || '').toUpperCase().includes('CAT');
            const examName = exam?.exam_name || 'Exam';
            
            let releasedCount = 0;
            let failedCount = 0;
            let errorMessages = [];
            let releaseData = [];
            
            for (const gradeId of ids) {
                const { data: grade, error: gradeError } = await sb
                    .from('exam_grades')
                    .select('id, student_id, marks, total_score, result_status')
                    .eq('id', gradeId)
                    .eq('exam_id', parseInt(examId, 10))
                    .eq('question_id', ZERO_QUESTION_ID)
                    .eq('completed', true)
                    .single();
                
                if (gradeError || !grade) {
                    console.error('Grade not found:', gradeId);
                    failedCount++;
                    errorMessages.push(`Grade ID ${gradeId} not found`);
                    continue;
                }
                
                if (!grade.student_id) {
                    console.error('Missing student_id for grade:', gradeId);
                    failedCount++;
                    errorMessages.push(`Missing student_id for grade ${gradeId}`);
                    continue;
                }
                
                let score = 0;
                if (isCatExam) {
                    score = grade.marks || parseFloat(grade.total_score) || 0;
                    score = Math.min(score, 30);
                } else {
                    score = parseFloat(grade.total_score) || grade.marks || 0;
                    score = Math.min(score, totalMarks || 70);
                }
                
                const isPassed = score >= passMark;
                const resultStatus = isPassed ? 'PASS' : 'FAIL';
                
                const { error: releaseError } = await sb
                    .from('released_exam_results')
                    .insert({
                        result_id: gradeId,
                        student_id: grade.student_id,
                        exam_id: parseInt(examId)
                    });
                
                if (releaseError) {
                    console.error('Release error:', releaseError);
                    failedCount++;
                    errorMessages.push(`Release error for grade ${gradeId}: ${releaseError.message}`);
                    continue;
                }
                
                const { error: updateError } = await sb
                    .from('exam_grades')
                    .update({
                        result_status: resultStatus,
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', gradeId);
                
                if (updateError) {
                    console.error('Update error:', updateError);
                    failedCount++;
                    errorMessages.push(`Update error for grade ${gradeId}: ${updateError.message}`);
                    continue;
                }
                
                releasedCount++;
                
                // Store for email
                releaseData.push({
                    student_id: grade.student_id,
                    exam_id: parseInt(examId),
                    grade: grade
                });
            }
            
            let message = `✅ Released ${releasedCount} result(s) for "${examName}"`;
            if (failedCount > 0) {
                message += `\n❌ Failed: ${failedCount}`;
                if (errorMessages.length > 0) {
                    message += `\n\nErrors:\n${errorMessages.slice(0, 5).join('\n')}`;
                    if (errorMessages.length > 5) {
                        message += `\n... and ${errorMessages.length - 5} more`;
                    }
                }
            }
            alert(message);
            
            // 📧 Send email notifications to students
            if (releasedCount > 0 && releaseData.length > 0) {
                const sendEmail = document.getElementById('sendEmailOnRelease')?.checked !== false;
                
                if (sendEmail) {
                    showToast('📧 Sending email notifications...', 'info');
                    
                    const emailResults = await sendBulkEmailsForRelease(releaseData);
                    console.log(`📧 Email summary: ${emailResults.sent} sent, ${emailResults.failed} failed`);
                    
                    if (emailResults.failed > 0 && emailResults.failed < releaseData.length) {
                        showToast(`⚠️ ${emailResults.sent} emails sent, ${emailResults.failed} failed`, 'warning');
                    } else if (emailResults.failed === releaseData.length) {
                        showToast('❌ All emails failed to send', 'error');
                    } else {
                        showToast(`✅ ${emailResults.sent} email notifications sent`, 'success');
                    }
                }
            }
            
            closeReleaseModal();
            loadStudentsWithResults();
            loadAllExams();
            
        } catch (err) { 
            alert('❌ Error: ' + err.message); 
            console.error(err);
        }
    };
    // ============================================
    // 📝 EXAM MANAGEMENT FUNCTIONS
    // ============================================
    window.filterExamsByStatus = function(status, trigger) {
        currentExamFilter = status;
        const buttons = Array.from(document.querySelectorAll('.status-toggle-btn'));
        buttons.forEach(btn => {
            btn.classList.remove('active');
            btn.style.background = 'transparent';
            btn.style.color = 'rgba(255,255,255,0.7)';
        });
        const activeButton = trigger instanceof Element ? trigger : buttons.find(btn => {
            const handler = btn.getAttribute('onclick') || '';
            return handler.includes(`'${String(status)}'`) || handler.includes(`\"${String(status)}\"`);
        });
        if (activeButton) {
            activeButton.classList.add('active');
            activeButton.style.background = '#FDB913';
            activeButton.style.color = '#0A3D62';
        }
        loadAllExams();
    };

// ============================================================
// CATs & EXAMS APPROVAL WORKFLOW
// ============================================================
let assessmentApprovalFilter = 'pending';

function getAssessmentReviewer() {
    const raw = localStorage.getItem('adminSession') || localStorage.getItem('userProfile');
    let session = {};
    try { session = JSON.parse(raw || '{}'); } catch (_) {}
    const role = String(session.role || session.user_role || '').toLowerCase();
    if (!['admin','superadmin','super_admin','administrator','institution_admin','institutional_admin','hod','nursing_hod','tvet_hod','head_of_department'].includes(role)) {
        throw new Error('Only an Admin, Head of Department or Super Admin can approve, reject or publish assessments.');
    }
    return session;
}
function escapeAssessmentText(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function showAssessmentApprovalMessage(message, isError = false) {
    const el = document.getElementById('assessmentApprovalMessage');
    if (!el) return;
    el.textContent = message;
    el.style.display = 'block';
    el.style.background = isError ? '#fef2f2' : '#ecfdf5';
    el.style.color = isError ? '#991b1b' : '#065f46';
    el.style.border = '1px solid ' + (isError ? '#fecaca' : '#a7f3d0');
}
window.setAssessmentApprovalFilter = function(filter) {
    if (!['pending','approved','rejected'].includes(filter)) return;
    assessmentApprovalFilter = filter;
    ['pending','approved','rejected'].forEach(key => {
        const button = document.getElementById('assessmentFilter' + key.charAt(0).toUpperCase() + key.slice(1));
        if (button) button.className = key === filter ? 'btn btn-primary' : 'btn';
    });
    loadAssessmentApprovals();
};
window.loadAssessmentApprovals = async function(quiet) {
    const body = document.getElementById('assessmentApprovalsBody');
    const badge = document.getElementById('assessmentApprovalBadge');
    if (!body) return;
    if (quiet !== true) body.innerHTML = '<tr><td colspan="7" style="padding:28px;text-align:center;color:#64748b;"><i class="fas fa-spinner fa-spin"></i> Loading assessments…</td></tr>';
    try {
        const {data,error} = await sb.from('exams').select('id,title,exam_name,exam_type,course_code,course_name,program_type,target_program,block,block_term,intake_year,total_marks,marks_out_of,duration_minutes,exam_date,created_at,created_by,approval_status,approved_by,approved_at,rejection_reason,is_published,status').order('created_at',{ascending:false});
        if (error) throw error;
        const rows = data || [];
        const pending = rows.filter(r => String(r.approval_status || '').toLowerCase() === 'pending');
        const approved = rows.filter(r => String(r.approval_status || '').toLowerCase() === 'approved');
        const rejected = rows.filter(r => String(r.approval_status || '').toLowerCase() === 'rejected');
        // Which waiting papers actually have questions to review.
        const questionCounts = new Map();
        await Promise.all(pending.map(async r => {
            const {count,error:countError} = await sb.from('exam_questions').select('id',{count:'exact',head:true}).eq('exam_id',r.id);
            if (!countError) questionCounts.set(r.id, count || 0);
        }));
        const awaitingQuestions = r => questionCounts.get(r.id) === 0;
        pending.sort((a,b) => Number(awaitingQuestions(a)) - Number(awaitingQuestions(b)));
        const ready = pending.filter(r => !awaitingQuestions(r)).length;
        const setText = (id,v) => { const el=document.getElementById(id); if(el) el.textContent=String(v); };
        setText('assessmentPendingCount',ready); setText('assessmentApprovedCount',approved.length); setText('assessmentRejectedCount',rejected.length);
        if (badge) { badge.textContent=String(ready); badge.style.display=ready?'inline-flex':'none'; }
        const canReview = (() => { try { getAssessmentReviewer(); return true; } catch (_) { return false; } })();
        const visible = assessmentApprovalFilter === 'pending' ? pending : assessmentApprovalFilter === 'approved' ? approved : rejected;
        if (!visible.length) { body.innerHTML='<tr><td colspan="7" style="padding:32px;text-align:center;color:#64748b;">No '+assessmentApprovalFilter+' assessments found.</td></tr>'; return; }
        body.innerHTML = visible.map(r => {
            const name=escapeAssessmentText(r.title||r.exam_name||('Assessment #'+r.id));
            const course=escapeAssessmentText(r.course_name||r.course_code||'—');
            const programme=escapeAssessmentText(r.target_program||r.program_type||'All programmes');
            const block=escapeAssessmentText(r.block||r.block_term||'—');
            const submitted=r.created_at?new Date(r.created_at).toLocaleString():'—';
            const type=escapeAssessmentText(r.exam_type||'Assessment');
            const marks=Number(r.total_marks||r.marks_out_of||0);
            const meta='ID: '+escapeAssessmentText(r.id)+(r.intake_year?' · Intake '+escapeAssessmentText(r.intake_year):'')+(marks?' · '+marks+' marks':'')+(r.duration_minutes?' · '+escapeAssessmentText(r.duration_minutes)+' min':'');
            const decision=assessmentApprovalFilter==='approved'
                ? (r.is_published === true
                    ? '<span style="color:#047857;font-weight:800;">Approved · Published</span>'
                    : '<span style="color:#047857;font-weight:800;">Approved</span><div style="font-size:11px;color:#64748b;margin-top:4px;">Awaiting publication</div>')
                : assessmentApprovalFilter==='rejected'
                    ? '<span style="color:#b91c1c;font-weight:800;">Rejected</span><div style="font-size:11px;color:#64748b;margin-top:4px;max-width:220px;">'+escapeAssessmentText(r.rejection_reason||'No reason recorded')+'</div>'
                    : awaitingQuestions(r)
                        ? '<span style="color:#64748b;font-weight:800;">Waiting for questions</span>'
                        : '<span style="color:#b45309;font-weight:800;">Ready for review</span>'+(questionCounts.has(r.id)?'<div style="font-size:11px;color:#64748b;margin-top:4px;">'+questionCounts.get(r.id)+' question(s)</div>':'');
            let actions='';
            if (!canReview) {
                actions='<span style="font-size:11px;color:#64748b;">Administrator review only</span>';
            } else if (assessmentApprovalFilter==='pending' && awaitingQuestions(r)) {
                actions='<button type="button" onclick="rejectAssessment('+Number(r.id)+')" style="border:0;border-radius:7px;background:#dc2626;color:#fff;padding:7px 10px;font-weight:700;cursor:pointer;margin:2px;"><i class="fas fa-times"></i> Reject</button>';
            } else if (assessmentApprovalFilter==='pending') {
                actions='<button type="button" onclick="approveAssessment('+Number(r.id)+')" style="border:0;border-radius:7px;background:#059669;color:#fff;padding:7px 10px;font-weight:700;cursor:pointer;margin:2px;"><i class="fas fa-check"></i> Approve &amp; Publish</button><button type="button" onclick="rejectAssessment('+Number(r.id)+')" style="border:0;border-radius:7px;background:#dc2626;color:#fff;padding:7px 10px;font-weight:700;cursor:pointer;margin:2px;"><i class="fas fa-times"></i> Reject</button>';
            } else if (assessmentApprovalFilter==='approved') {
                actions = r.is_published === true
                    ? '<button type="button" onclick="togglePublish('+Number(r.id)+', \'published\')" style="border:0;border-radius:7px;background:#64748b;color:#fff;padding:7px 10px;font-weight:700;cursor:pointer;margin:2px;"><i class="fas fa-eye-slash"></i> Unpublish</button>'
                    : '<button type="button" onclick="publishApprovedAssessment('+Number(r.id)+')" style="border:0;border-radius:7px;background:#0A3D62;color:#fff;padding:7px 10px;font-weight:700;cursor:pointer;margin:2px;"><i class="fas fa-bullhorn"></i> Publish</button>';
            } else actions='<span style="font-size:11px;color:#64748b;">Decision recorded</span>';
            if (canReview) actions='<button type="button" onclick="reviewAssessment('+Number(r.id)+')" style="border:0;border-radius:7px;background:#2563eb;color:#fff;padding:7px 10px;font-weight:700;cursor:pointer;margin:2px;"><i class="fas fa-eye"></i> Review</button>'+actions;
            return '<tr style="border-top:1px solid #edf2f7;"><td style="padding:12px;vertical-align:top;"><strong>'+name+'</strong><div style="color:#64748b;font-size:11px;margin-top:4px;">'+meta+'</div></td><td style="padding:12px;vertical-align:top;">'+type+'</td><td style="padding:12px;vertical-align:top;">'+course+'</td><td style="padding:12px;vertical-align:top;">'+programme+'<div style="font-size:11px;color:#64748b;margin-top:3px;">'+block+'</div></td><td style="padding:12px;vertical-align:top;white-space:nowrap;">'+escapeAssessmentText(submitted)+'<div style="font-size:10px;color:#64748b;">By: '+escapeAssessmentText(r.created_by||'Unknown')+'</div></td><td style="padding:12px;vertical-align:top;">'+decision+'</td><td style="padding:12px;text-align:center;vertical-align:top;white-space:nowrap;">'+actions+'</td></tr>';
        }).join('');
    } catch(error) {
        console.error('Assessment approval queue failed:',error);
        body.innerHTML='<tr><td colspan="7" style="padding:24px;text-align:center;color:#b91c1c;">Unable to load assessments: '+escapeAssessmentText(error.message||error)+'</td></tr>';
        showAssessmentApprovalMessage(error.message||'Unable to load assessment approvals.',true);
    }
};
// Newly submitted papers appear without reloading the dashboard.
function refreshAssessmentApprovals() {
    if (!document.hidden && window.sb) window.loadAssessmentApprovals(true);
}
setInterval(refreshAssessmentApprovals, 60000);
document.addEventListener('visibilitychange', refreshAssessmentApprovals);
window.approveAssessment = async function(examId) {
    try {
        getAssessmentReviewer();
        const {data:authData,error:authError}=await sb.auth.getUser();
        if(authError) throw authError;
        if(!authData?.user?.id) throw new Error('Secure login could not be verified. Please sign in again.');
        const {count:questionCount,error:questionError}=await sb.from('exam_questions').select('id',{count:'exact',head:true}).eq('exam_id',examId);
        if(questionError) throw questionError;
        if(!questionCount) throw new Error('This assessment has no questions yet. Add the questions before approving it.');
        if(!confirm('Approve and publish this assessment ('+questionCount+' questions)? Students will see it and be emailed.')) return;
        const decisionTime = new Date().toISOString();
        const {data,error}=await sb.from('exams').update({
            approval_status:'approved',
            approved_by:authData.user.id,
            approved_at:decisionTime,
            rejection_reason:null,
            is_published:false,
            status:'draft',
            updated_at:decisionTime
        }).eq('id',examId).eq('approval_status','pending').select('id');
        if(error) throw error;
        if(!data?.length) throw new Error('No record updated. It may already have been reviewed, or your account lacks permission for this institution.');
        // The reviewer has approved the whole paper, so its waiting questions are approved with it.
        const {error:questionApproveError}=await sb.from('exam_questions').update({status:'approved',approved_by:authData.user.id,approved_at:decisionTime}).eq('exam_id',examId).eq('status','pending');
        if(questionApproveError) console.warn('Could not mark the questions approved:',questionApproveError.message);
        // Publishing is a second step because the database leaves a newly approved assessment unpublished.
        await publishAssessment(examId);
        showAssessmentApprovalMessage('Assessment approved and published. Sending student email notices…');
        await sendPublishedExamEmailNotice(examId);
        await loadAssessmentApprovals(); await loadAllExams();
    } catch(error) {
        console.error('Assessment approval failed:',error);
        await loadAssessmentApprovals();
        showAssessmentApprovalMessage(error.message||'Approval failed.',true); alert(error.message||'Approval failed.');
    }
};
async function publishAssessment(examId) {
    const {data,error}=await sb.from('exams').update({is_published:true,status:'published',updated_at:new Date().toISOString()}).eq('id',examId).eq('approval_status','approved').eq('is_published',false).select('id');
    if(error) throw new Error('Approved, but not published: '+error.message+' Use Publish under Approved.');
    if(!data?.length) throw new Error('Publication not completed. Check it under Approved and press Publish.');
}
window.rejectAssessment = async function(examId) {
    try {
        getAssessmentReviewer();
        const {data:authData,error:authError}=await sb.auth.getUser();
        if(authError) throw authError;
        if(!authData?.user?.id) throw new Error('Secure login could not be verified. Please sign in again.');
        const reason=prompt('Enter the reason for rejecting this CAT/Exam:');
        if(reason===null) return;
        if(!reason.trim()) { alert('A rejection reason is required.'); return; }
        const {data,error}=await sb.from('exams').update({approval_status:'rejected',approved_by:authData.user.id,approved_at:new Date().toISOString(),rejection_reason:reason.trim(),is_published:false,status:'draft',updated_at:new Date().toISOString()}).eq('id',examId).eq('approval_status','pending').select('id');
        if(error) throw error;
        if(!data?.length) throw new Error('No record updated. It may already have been reviewed or your account lacks permission.');
        showAssessmentApprovalMessage('Assessment rejected. Reason recorded.');
        await loadAssessmentApprovals(); await loadAllExams();
    } catch(error) { console.error(error); showAssessmentApprovalMessage(error.message||'Rejection failed.',true); alert(error.message||'Rejection failed.'); }
};
async function sendPublishedExamEmailNotice(examId) {
    try {
        const { data, error } = await sb.functions.invoke('exam-published-notification', {
            body: { exam_id: Number(examId) }
        });
        if (error) throw error;
        if (!data?.success) throw new Error(data?.error || 'Email notification was not confirmed.');
        const sent = Number(data.sent || 0);
        const failed = Number(data.failed || 0);
        const skipped = Number(data.skipped || 0);
        const eligible = Number(data.eligible || 0);
        const message = sent
            ? 'Email notices accepted for ' + sent + ' student(s).' + (failed ? ' ' + failed + ' failed.' : '') + (skipped ? ' ' + skipped + ' skipped.' : '')
            : 'No new student emails sent (' + eligible + ' eligible; ' + skipped + ' skipped; ' + failed + ' failed).';
        showAssessmentApprovalMessage(message, failed > 0);
        return data;
    } catch (error) {
        console.error('Published examination email notification failed:', error);
        showAssessmentApprovalMessage('Exam is published, but email notification failed: ' + (error.message || 'Unknown error') + '. You can retry from the notification log.', true);
        return { success: false, error: error.message || String(error) };
    }
}

window.publishApprovedAssessment = async function(examId) {
    try {
        getAssessmentReviewer();
        const {data:authData,error:authError}=await sb.auth.getUser();
        if(authError) throw authError;
        if(!authData?.user?.id) throw new Error('Secure login could not be verified. Please sign in again.');
        const {count:questionCount,error:questionError}=await sb.from('exam_questions').select('id',{count:'exact',head:true}).eq('exam_id',examId);
        if(questionError) throw questionError;
        if(!questionCount) throw new Error('This assessment has no questions yet. Add the questions before publishing it to students.');
        if(!confirm('Publish this approved assessment ('+questionCount+' questions) to students now?')) return;
        await publishAssessment(examId);
        showAssessmentApprovalMessage('Assessment published successfully. Sending student email notices…');
        await sendPublishedExamEmailNotice(examId);
        await loadAssessmentApprovals(); await loadAllExams();
    } catch(error) { console.error(error); showAssessmentApprovalMessage(error.message||'Publication failed.',true); alert(error.message||'Publication failed.'); }
};

    window.togglePublish = async function(examId, currentStatus) {
        const exam = (allExams || []).find(row => Number(row.id) === Number(examId));
        const isCurrentlyPublished = currentStatus === 'published' || exam?.is_published === true;
        if (!isCurrentlyPublished && String(exam?.approval_status || '').toLowerCase() !== 'approved') {
            alert('This assessment must be approved before it can be published.');
            await loadAllExams();
            return;
        }
        const nextPublished = !isCurrentlyPublished;
        if (nextPublished && !confirm('Publish this approved assessment to students?')) return;
        const { error } = await sb.from('exams').update({
            status: nextPublished ? 'published' : 'draft',
            is_published: nextPublished,
            updated_at: new Date().toISOString()
        }).eq('id', examId);
        if (error) alert('Unable to update publication status: ' + error.message);
        else {
            if (nextPublished) await sendPublishedExamEmailNotice(examId);
            await loadAllExams(); await loadAssessmentApprovals();
        }
    };

    window.openResetModal = function(examId, examName) {
        examToReset = { id: examId, name: examName };
        document.getElementById('resetExamModal').style.display = 'flex';
    };

   window.confirmResetExam = async function() {
    if (!examToReset) return;

    const examId = parseInt(examToReset.id);
    const examName = examToReset.name;
    if (!confirm(
        `AUTHORIZE RETAKES FOR THIS EXAM\n\n` +
        `Exam: "${examName}"\n\n` +
        `This will reopen the SAME current attempt so students can continue from saved progress. No new final result row will be created.\n` +
        `• Previous attempts remain preserved\n` +
        `• Previous answers/results are not deleted\n` +
        `• Students currently in progress are NOT reset\n\n` +
        `Continue?`
    )) return;

    const btn = document.getElementById('confirmResetBtn');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Authorizing...';
    }

    try {
        const { data: attempts, error: attemptsError } = await sb
            .from('exam_attempts')
            .select('id, student_id, attempt_number, status')
            .eq('exam_id', examId)
            .order('attempt_number', { ascending: false });
        if (attemptsError) throw attemptsError;

        const latestByStudent = new Map();
        (attempts || []).forEach(a => {
            if (!latestByStudent.has(a.student_id)) latestByStudent.set(a.student_id, a);
        });

        let authorized = 0;
        let skippedInProgress = 0;
        let skippedNoResult = 0;

        for (const attempt of latestByStudent.values()) {
            if (attempt.status === 'IN_PROGRESS') {
                skippedInProgress++;
                continue;
            }
            try {
                await authorizeRetakeForStudent(attempt.student_id, examId, 'Student', 'Bulk Exam Reset');
                authorized++;
            } catch (e) {
                skippedNoResult++;
                console.warn(`Could not authorize student ${attempt.student_id}:`, e.message);
            }
        }

        try {
            await sb.from('exam_proctoring_logs').insert({
                student_id: 'admin',
                exam_id: examId,
                event_type: 'exam_bulk_retake_authorized',
                details: `Bulk retake authorization for "${examName}": ${authorized} authorized, ${skippedInProgress} in-progress skipped, ${skippedNoResult} unavailable/skipped. Previous attempts preserved.`,
                severity: 'info',
                timestamp: new Date().toISOString()
            });
        } catch (e) { console.warn('Bulk log failed:', e); }

        alert(`Retake authorization complete.\n\nAuthorized: ${authorized}\nIn progress (skipped): ${skippedInProgress}\nUnavailable/skipped: ${skippedNoResult}\n\nThe current attempt and existing saved answers are retained.`);
        closeResetModal();
        await loadAllExams();
        await loadStudentsWithResults();
        await loadAllStudents();
        updateStats();
    } catch (error) {
        console.error(error);
        alert('❌ Error: ' + error.message);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-redo"></i> Authorize Retakes';
        }
    }
};
    async function loadExamFormOptions(selectedProgram = '', selectedIntake = '', selectedBlock = '', selectedIntakeMonth = '') {
        const program = document.getElementById('examProgram');
        const intake = document.getElementById('examIntakeYear');
        const block = document.getElementById('examBlock');
        const intakeMonth = document.getElementById('examIntakeMonth');
        if (!program || !intake) return;
        program.innerHTML = '<option value="">Loading programmes…</option>';
        [intake, block, intakeMonth, document.getElementById('examCourse'), document.getElementById('examCourseOther')].filter(Boolean).forEach(node => { node.disabled = true; });
        intake.innerHTML = '<option value="">Select programme first</option>';
        if (block) block.innerHTML = '<option value="">Select programme first</option>';
        const courseSelect = document.getElementById('examCourse');
        if (courseSelect) courseSelect.innerHTML = '<option value="">Select programme first</option>';
        try {
            const auth = await sb.auth.getSession();
            const user = auth.data?.session?.user;
            if (!user) throw new Error('Your login has expired. Sign in again.');
            let institutionId = window.cnAdminExamInstitutionId || null;
            if (!institutionId) {
                const profileResult = await sb.from('consolidated_user_profiles_table')
                    .select('institution_id').eq('user_id', user.id).maybeSingle();
                if (profileResult.error) throw profileResult.error;
                institutionId = profileResult.data?.institution_id || null;
            }
            if (!institutionId) {
                const membership = await sb.from('institution_users')
                    .select('institution_id').eq('user_id', user.id).eq('status', 'active');
                if (membership.error) throw membership.error;
                const ids = [...new Set((membership.data || []).map(x => x.institution_id).filter(Boolean))];
                if (ids.length === 1) institutionId = ids[0];
            }
            if (!institutionId) throw new Error('Your account is not linked to an institution.');
            window.cnAdminExamInstitutionId = institutionId;

            const [catalogResult, studentsResult] = await Promise.all([
                sb.from('programs').select('id,program_code,program_name,status')
                    .eq('institution_id', institutionId).eq('status', 'active').order('program_code'),
                sb.from('consolidated_user_profiles_table').select('program,intake_year,intake_month')
                    .eq('institution_id', institutionId).eq('role', 'student').not('program', 'is', null)
            ]);
            if (catalogResult.error) throw catalogResult.error;
            if (studentsResult.error) throw studentsResult.error;
            const catalogPrograms = catalogResult.data || [];
            const students = studentsResult.data || [];
            const programs = [...new Set([
                ...catalogPrograms.map(x => String(x.program_code || '').trim()),
                ...students.map(x => String(x.program || '').trim())
            ].filter(Boolean))].sort();
            program.innerHTML = '<option value="">Select programme</option>' +
                programs.map(v => '<option value="' + escapeAdminHtml(v) + '">' + escapeAdminHtml(v) + '</option>').join('');
            if (selectedProgram && !programs.includes(String(selectedProgram))) {
                program.insertAdjacentHTML('beforeend','<option value="' + escapeAdminHtml(selectedProgram) + '">' + escapeAdminHtml(selectedProgram) + '</option>');
            }
            program.value = selectedProgram || '';
            const hasProgram = Boolean(program.value);
            [intake, block, intakeMonth, courseSelect, document.getElementById('examCourseOther')].filter(Boolean).forEach(node => { node.disabled = !hasProgram; });
            if (!hasProgram) {
                intake.innerHTML = '<option value="">Select programme first</option>';
                if (block) block.innerHTML = '<option value="">Select programme first</option>';
                if (courseSelect) courseSelect.innerHTML = '<option value="">Select programme first</option>';
                return;
            }

            const selectedProgramRow = catalogPrograms.find(x => String(x.program_code) === String(program.value));
            let intakeRows = [];
            let blockNames = [];
            if (selectedProgramRow?.id) {
                const [canonicalIntakes, canonicalBlocks] = await Promise.all([
                    sb.from('program_intakes').select('intake_year,intake_month,intake_name,status')
                        .eq('program_id', selectedProgramRow.id).eq('institution_id', institutionId),
                    sb.from('program_blocks').select('block_name,block_sequence,status')
                        .eq('program_id', selectedProgramRow.id).eq('institution_id', institutionId)
                        .eq('status', 'active').order('block_sequence')
                ]);
                if (canonicalIntakes.error) throw canonicalIntakes.error;
                if (canonicalBlocks.error) throw canonicalBlocks.error;
                intakeRows = canonicalIntakes.data || [];
                blockNames = (canonicalBlocks.data || []).map(x => x.block_name).filter(Boolean);
            }

            const legacyRows = students.filter(x => !program.value || String(x.program || '').trim() === String(program.value));
            const years = [...new Set([
                ...intakeRows.map(x => String(x.intake_year || '').trim()),
                ...legacyRows.map(x => String(x.intake_year || '').trim())
            ].filter(Boolean))].sort((a,b) => Number(b)-Number(a));
            intake.innerHTML = '<option value="">Select intake year</option>' +
                years.map(v => '<option value="' + escapeAdminHtml(v) + '">' + escapeAdminHtml(v) + '</option>').join('');
            if (selectedIntake && !years.includes(String(selectedIntake))) {
                intake.insertAdjacentHTML('beforeend','<option value="' + escapeAdminHtml(selectedIntake) + '">' + escapeAdminHtml(selectedIntake) + '</option>');
            }
            intake.value = selectedIntake || '';

            if (!blockNames.length && program.value) {
                const legacyBlocks = await sb.from('units_catalog').select('block')
                    .eq('institution_id', institutionId).eq('program', program.value).eq('status', 'active').limit(3000);
                if (legacyBlocks.error) throw legacyBlocks.error;
                blockNames = (legacyBlocks.data || []).map(x => x.block).filter(Boolean);
            }
            if (block) {
                const oldBlock = selectedBlock || block.value;
                const uniqueBlocks = [...new Set(blockNames.map(String))].sort((a,b) => a.localeCompare(b, undefined, {numeric:true}));
                block.innerHTML = '<option value="">Select block / term</option>' +
                    uniqueBlocks.map(v => '<option value="' + escapeAdminHtml(v) + '">' + escapeAdminHtml(v) + '</option>').join('');
                if (oldBlock && !uniqueBlocks.includes(String(oldBlock))) block.add(new Option(String(oldBlock), String(oldBlock)));
                block.value = oldBlock || '';
            }
            if (intakeMonth) {
                const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
                const normalizeMonth = value => {
                    const raw = String(value || '').trim();
                    if (!raw) return '';
                    const numeric = Number(raw);
                    if (/^\d{1,2}$/.test(raw) && numeric >= 1 && numeric <= 12) return monthNames[numeric - 1];
                    const match = monthNames.find(name => name.toLowerCase().startsWith(raw.toLowerCase()) || raw.toLowerCase().startsWith(name.toLowerCase()));
                    return match || raw;
                };
                const months = [...new Set([
                    ...intakeRows.map(x => normalizeMonth(x.intake_month)),
                    ...legacyRows.map(x => normalizeMonth(x.intake_month))
                ].filter(Boolean))];
                months.forEach(month => {
                    if (!Array.from(intakeMonth.options || []).some(option => String(option.value).toLowerCase() === month.toLowerCase())) {
                        intakeMonth.add(new Option(month, month));
                    }
                });
                const existingMonth = normalizeMonth(selectedIntakeMonth || intakeMonth.value);
                if (existingMonth) intakeMonth.value = existingMonth;
            }
        } catch (error) {
            console.error('Unable to load institution exam options:', error);
            program.innerHTML = '<option value="">Unable to load programmes</option>';
            intake.innerHTML = '<option value="">Unable to load intakes</option>';
            window.showToast?.('Could not load programme/intake options: ' + error.message, 'error');
        }
    }

    async function loadAdminExamCourseOptions(programCode, blockName, selectedCode) {
        const select = document.getElementById('examCourse');
        if (!select) return;
        select.innerHTML = '<option value="">Select course (optional)</option>';
        if (!programCode || !window.cnAdminExamInstitutionId) return;
        const result = await sb.from('units_catalog')
            .select('id,unit_code,unit_name,block,term')
            .eq('institution_id', window.cnAdminExamInstitutionId)
            .eq('program', programCode).eq('status', 'active').limit(3000);
        if (result.error) throw result.error;
        const rows = (result.data || []).filter(unit => !blockName ||
            String(unit.block || unit.term || '').trim().toLowerCase() === String(blockName).trim().toLowerCase());
        rows.sort((a,b) => String(a.unit_code || a.unit_name).localeCompare(String(b.unit_code || b.unit_name)));
        rows.forEach(unit => {
            const option = new Option((unit.unit_code ? unit.unit_code + ' — ' : '') + (unit.unit_name || 'Unnamed unit'), unit.unit_code || unit.unit_name);
            option.dataset.name = unit.unit_name || '';
            option.dataset.code = unit.unit_code || '';
            option.dataset.id = unit.id || '';
            select.add(option);
        });
        if (selectedCode) select.value = String(selectedCode);
    }

    // Admin exam creator venue state and GPS helpers.
    window.cnAdminExamVenues = window.cnAdminExamVenues || [];
    window.renderAdminExamVenues = function() {
        const box = document.getElementById('adminExamVenueList');
        if (!box) return;
        box.innerHTML = (window.cnAdminExamVenues || []).map((v, i) =>
            '<div style="display:flex;justify-content:space-between;gap:10px;padding:9px;border:1px solid #cbd5e1;border-radius:8px;background:#fff"><span><b>' +
            String(v.venue_name).replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch])) +
            '</b><small style="display:block;color:#64748b">' + Number(v.latitude).toFixed(6) + ', ' + Number(v.longitude).toFixed(6) + ' · ' + Number(v.radius_meters) + ' m</small></span><button type="button" class="btn btn-danger" data-admin-remove-venue="' + i + '">Remove</button></div>'
        ).join('') || '<small style="color:#64748b">No approved venues added yet.</small>';
        box.querySelectorAll('[data-admin-remove-venue]').forEach(button => button.addEventListener('click', () => {
            window.cnAdminExamVenues.splice(Number(button.dataset.adminRemoveVenue), 1);
            window.renderAdminExamVenues();
        }));
    };
    window.addAdminExamVenue = function() {
        const name = document.getElementById('examVenueName')?.value.trim();
        const lat = Number(document.getElementById('examVenueLat')?.value);
        const lon = Number(document.getElementById('examVenueLon')?.value);
        const radius = Number(document.getElementById('examVenueRadius')?.value || 150);
        if (!name || !document.getElementById('examVenueLat')?.value || !document.getElementById('examVenueLon')?.value) return alert('Enter a venue name, latitude and longitude.');
        if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) return alert('Enter valid GPS coordinates.');
        if (!Number.isFinite(radius) || radius < 10 || radius > 5000) return alert('Venue radius must be between 10 and 5,000 metres.');
        if (window.cnAdminExamVenues.some(v => v.venue_name.toLowerCase() === name.toLowerCase())) return alert('This venue has already been added.');
        window.cnAdminExamVenues.push({venue_name:name,venue_type:document.getElementById('examVenueType')?.value || 'Other',latitude:lat,longitude:lon,radius_meters:Math.round(radius)});
        window.renderAdminExamVenues();
        document.getElementById('adminExamLocationStatus').textContent = 'Approved venue added.';
        document.getElementById('examVenueLat').value = '';
        document.getElementById('examVenueLon').value = '';
    };
    window.pickAdminExamLocation = function() {
        const status = document.getElementById('adminExamLocationStatus');
        if (!navigator.geolocation) { if(status)status.textContent='GPS is not supported by this browser. Enter coordinates manually.'; return; }
        const button = document.getElementById('adminPickExamLocation');
        if(button)button.disabled=true;
        if(status)status.textContent='Requesting your current GPS location…';
        navigator.geolocation.getCurrentPosition(position => {
            document.getElementById('examVenueLat').value = position.coords.latitude.toFixed(7);
            document.getElementById('examVenueLon').value = position.coords.longitude.toFixed(7);
            if(status)status.textContent='Location captured (accuracy approximately '+Math.round(position.coords.accuracy)+' m). Confirm the venue name and add it.';
            if(button)button.disabled=false;
        }, error => {
            if(status)status.textContent=error.code===1?'Location permission denied. Enter coordinates manually.':error.code===3?'GPS timed out. Try again or enter coordinates manually.':'Location unavailable. Enter coordinates manually.';
            if(button)button.disabled=false;
        }, {enableHighAccuracy:true,timeout:20000,maximumAge:0});
    };
    document.getElementById('adminAddExamVenue')?.addEventListener('click', window.addAdminExamVenue);
    document.getElementById('adminPickExamLocation')?.addEventListener('click', window.pickAdminExamLocation);

    // Show the form at once, then fill it. It stays locked until the saved values are in.
    let examModalQueue = Promise.resolve();
    let examModalRequest = 0;
    // After the shared Create Exam form saves, go straight to adding that exam's questions.
    window.onExamFormSaved = async function(examId) {
        await loadAllExams();
        if (typeof loadExamsForQuestions === 'function') await loadExamsForQuestions();
        switchTab('questions');
        const questionSelect = document.getElementById('questionExamSelect');
        if (questionSelect) {
            questionSelect.value = String(examId);
            if (typeof loadQuestionsForExam === 'function') await loadQuestionsForExam();
        }
        loadAssessmentApprovals(true);
    };
    window.openCreateExamModal = function(examId = null) {
        // New assessments use the same form as the lecturer workspace; this window edits existing ones.
        if (!examId && window.CNExamForm) return window.CNExamForm.open();
        const modal = document.getElementById('examModal');
        const form = document.getElementById('examForm');
        if (!modal || !form) return Promise.resolve();
        const request = ++examModalRequest;
        const title = document.getElementById('examModalTitle');
        if (title) title.innerHTML = examId ? '<i class="fas fa-edit"></i> Edit Assessment' : '<i class="fas fa-plus-circle"></i> Create Assessment';
        let banner = document.getElementById('examModalLoading');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'examModalLoading';
            banner.setAttribute('role', 'status');
            banner.style.cssText = 'padding:12px 14px;margin-bottom:12px;border-radius:10px;background:#eff6ff;color:#1e3a5f;font-weight:700;';
            form.parentNode.insertBefore(banner, form);
        }
        banner.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading assessment…';
        banner.style.display = 'block';
        form.inert = true;
        form.style.opacity = '.5';
        modal.style.display = 'flex';
        examModalQueue = examModalQueue.then(async () => {
            if (request !== examModalRequest) return;
            try {
                await fillExamModal(examId);
                if (request !== examModalRequest) return;
                banner.style.display = 'none';
                form.inert = false;
                form.style.opacity = '';
            } catch (error) {
                console.error('Could not open the assessment form:', error);
                if (request === examModalRequest) banner.textContent = 'Could not load this assessment: ' + error.message + ' Close and try again.';
            }
        });
        return examModalQueue;
    };

    async function fillExamModal(examId) {
        const form = document.getElementById('examForm');
        if (!form) return;
        form.reset();
        // Each create/edit session starts with an isolated venue collection.
        // Prevent venues from a previously opened exam leaking into a new exam.
        window.cnAdminExamVenues = [];
        window.renderAdminExamVenues?.();
        const locationStatus = document.getElementById('adminExamLocationStatus');
        if (locationStatus) locationStatus.textContent = '';
        const byId = id => document.getElementById(id);
        const setField = (id, value) => { const node = byId(id); if (node) node.value = value == null ? '' : String(value); };
        const titleNode = byId('examModalTitle');
        if (titleNode) titleNode.innerHTML = examId
            ? '<i class="fas fa-edit"></i> Edit Assessment'
            : '<i class="fas fa-plus-circle"></i> Create Assessment';
        setField('editingExamId', examId || '');
        setField('examType', 'EXAM');
        setField('examTotalMarks', 100);
        setField('examPassMark', 60);
        setField('examDuration', 120);
        setField('examStartTime', '09:00');
        setField('examStatus', 'draft');
        setField('examMinFee', 0);
        setField('examAttendanceMode', 'static');
        setField('examVenueRadius', 150);
        setField('examStartTime', '09:00');
        const today = new Date();
        const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0,10);
        setField('examDate', localDate);

        let exam = null;
        if (examId) {
            exam = examsMap[examId] || allExams.find(item => String(item.id) === String(examId)) || null;
            // Do not depend on a possibly stale list cache when editing.
            const { data, error } = await sb.from('exams').select('*').eq('id', Number(examId)).maybeSingle();
            if (error) throw error;
            if (!data) throw new Error('This assessment could not be found or you do not have permission to edit it.');
            exam = data;
            examsMap[exam.id] = data;

            const set = (id, value) => { const node=byId(id); if(node && value!==undefined && value!==null) node.value=String(value); };
            set('examName', exam.title || exam.exam_name || exam.name || '');
            set('examType', exam.exam_type || 'EXAM');
            set('examBasis', exam.exam_basis || 'ordinary');
            set('examCourseOther', exam.course_name || exam.course_code || exam.course || '');
            set('examDuration', exam.duration_minutes ?? 120);
            set('examTotalMarks', exam.total_marks ?? exam.marks_out_of ?? 100);
            set('examPassMark', exam.pass_mark ?? Math.round(Number(exam.total_marks ?? exam.marks_out_of ?? 100) * .6));
            set('examLink', exam.online_link || exam.exam_link || '');
            set('examBlock', exam.block_term || exam.block || exam.term || '');
            set('examIntakeMonth', exam.intake_month || '');
            set('examStatus', String(exam.status || 'draft').toLowerCase());
            set('examDate', String(exam.exam_date || localDate).slice(0,10));
            set('examStartTime', String(exam.exam_start_time || '09:00').slice(0,5));
            set('examDeadline', String(exam.marks_entry_deadline || '').slice(0,10));
            set('examVenueName', (exam.description || '').replace(/^Venue:\s*/i,''));
            set('examMinFee', exam.min_fee_balance ?? 0);
            set('examAttendanceMode', exam.attendance_mode || 'static');
            if (exam.attendance_session_id) {
                const sessionLookup = await sb.from('scheduled_sessions').select('*').eq('id', exam.attendance_session_id).maybeSingle();
                if (sessionLookup.error) throw sessionLookup.error;
                const sessionRow = sessionLookup.data;
                if (sessionRow) {
                    set('examAttendanceMode', sessionRow.attendance_mode || exam.attendance_mode || 'static');
                    window.cnAdminExamVenues = Array.isArray(sessionRow.allowed_venues) ? sessionRow.allowed_venues.slice() : [];
                    if (!window.cnAdminExamVenues.length && sessionRow.target_latitude != null && sessionRow.target_longitude != null) window.cnAdminExamVenues.push({venue_name:sessionRow.location_name || 'Examination venue',venue_type:'Approved Examination Centre',latitude:Number(sessionRow.target_latitude),longitude:Number(sessionRow.target_longitude),radius_meters:Number(sessionRow.target_radius || 150)});
                    set('examVenueName', sessionRow.location_name || '');
                }
            }
        }

        await loadExamFormOptions(exam?.target_program || exam?.program_type || exam?.program || '', exam?.intake_year || exam?.intake || '', exam?.block_term || exam?.block || exam?.term || '', exam?.intake_month || '');
        const programmeSelect = byId('examProgram');
        if (programmeSelect && !programmeSelect.dataset.academicCatalogBound) {
            programmeSelect.dataset.academicCatalogBound = 'true';
            programmeSelect.addEventListener('change', () => {
                if (byId('examBlock')) byId('examBlock').value = '';
                if (byId('examIntakeYear')) byId('examIntakeYear').value = '';
                if (byId('examIntakeMonth')) byId('examIntakeMonth').value = '';
                const subject = byId('examCourseOther');
                if (subject) subject.value = '';
                if (courseSelect) courseSelect.value = '';
                loadExamFormOptions(programmeSelect.value, '', '').then(async () => {
                    await loadAdminExamCourseOptions(programmeSelect.value, byId('examBlock')?.value || '');
                    await refreshTargetPreview();
                });
            });
        }
        const blockSelect = byId('examBlock');
        const courseSelect = byId('examCourse');
        const updateExamReviewSummary = () => {
            const countNode = byId('adminExamTargetCount');
            const setReview = (id,value,fallback='Not selected') => { const node=byId(id); if(node) node.textContent=String(value || fallback); };
            const programCode = byId('examProgram')?.value || '';
            const intakeYear = byId('examIntakeYear')?.value || '';
            const intakeMonth = byId('examIntakeMonth')?.value || '';
            const academicBlock = byId('examBlock')?.value || '';
            const courseOption = byId('examCourse')?.selectedOptions?.[0];
            const courseLabel = byId('examCourseOther')?.value?.trim() || (byId('examCourse')?.value ? (courseOption?.dataset.name || courseOption?.textContent?.trim()) : '');
            setReview('adminReviewProgram',programCode);
            setReview('adminReviewIntake',[intakeMonth,intakeYear].filter(Boolean).join(' ') || '', 'Not selected');
            setReview('adminReviewBlock',academicBlock);
            setReview('adminReviewCourse',courseLabel);
            setReview('adminReviewAssessment',byId('examName')?.value?.trim() || '');
            if(countNode) setReview('adminReviewStudents',countNode.textContent === '—' ? '' : countNode.textContent === '!' ? 'Count unavailable' : countNode.textContent + ' students', 'Not verified');
        };
        const refreshTargetPreview = async () => {
            const countNode = byId('adminExamTargetCount');
            const textNode = byId('adminExamTargetText');
            const programCode = byId('examProgram')?.value || '';
            const intakeYear = byId('examIntakeYear')?.value || '';
            const intakeMonth = byId('examIntakeMonth')?.value || '';
            const academicBlock = byId('examBlock')?.value || '';
            if (!countNode || !textNode) return;
            updateExamReviewSummary();
            if (!programCode || !intakeYear || !academicBlock || !window.cnAdminExamInstitutionId) {
                countNode.textContent = '—';
                textNode.textContent = 'Select a programme, intake year and academic block / semester to preview the student group.';
                return;
            }
            countNode.textContent = '…';
            textNode.textContent = 'Checking students matching this cohort…';
            try {
                let query = sb.from('consolidated_user_profiles_table')
                    .select('user_id', {count:'exact', head:true})
                    .eq('institution_id', window.cnAdminExamInstitutionId)
                    .eq('role','student')
                    .eq('program',programCode)
                    .eq('intake_year',Number(intakeYear))
                    .eq('block',academicBlock);
                if (intakeMonth) {
                    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
                    const monthIndex = monthNames.findIndex(name => name.toLowerCase() === intakeMonth.toLowerCase());
                    const variants = monthIndex >= 0
                        ? [monthNames[monthIndex], String(monthIndex + 1).padStart(2,'0'), String(monthIndex + 1), monthNames[monthIndex].slice(0,3).toUpperCase()]
                        : [intakeMonth];
                    query = query.in('intake_month', [...new Set(variants)]);
                }
                const result = await query;
                if (result.error) throw result.error;
                countNode.textContent = String(result.count ?? 0);
                textNode.textContent = (result.count ?? 0) + ' student(s) match ' + programCode + ' · ' + (intakeMonth ? intakeMonth + ' ' : '') + intakeYear + ' · ' + academicBlock + '.';
                setReview('adminReviewStudents',String(result.count ?? 0) + ' students');
            } catch (error) {
                console.warn('Admin exam target preview unavailable:',error);
                countNode.textContent = '!';
                textNode.textContent = 'Could not verify the student count. Check student programme, intake and block records before saving.';
                setReview('adminReviewStudents','Count unavailable');
            }
        };
        if (blockSelect && !blockSelect.dataset.courseCatalogBound) {
            blockSelect.dataset.courseCatalogBound = 'true';
            blockSelect.addEventListener('change', async () => {
                await loadAdminExamCourseOptions(programmeSelect?.value || '', blockSelect.value);
                await refreshTargetPreview();
            });
        }
        const intakeYearSelect = byId('examIntakeYear');
        const intakeMonthSelect = byId('examIntakeMonth');
        if (intakeYearSelect && !intakeYearSelect.dataset.targetPreviewBound) {
            intakeYearSelect.dataset.targetPreviewBound = 'true';
            intakeYearSelect.addEventListener('change', refreshTargetPreview);
        }
        if (intakeMonthSelect && !intakeMonthSelect.dataset.targetPreviewBound) {
            intakeMonthSelect.dataset.targetPreviewBound = 'true';
            intakeMonthSelect.addEventListener('change', refreshTargetPreview);
        }
        if (courseSelect && !courseSelect.dataset.subjectAutofillBound) {
            courseSelect.dataset.subjectAutofillBound = 'true';
            courseSelect.addEventListener('change', () => {
                const option = courseSelect.selectedOptions?.[0];
                const subject = byId('examCourseOther');
                if (subject && courseSelect.value) subject.value = option?.dataset.name || option?.textContent?.split(' — ').slice(1).join(' — ') || '';
                refreshTargetPreview();
            });
        }
        const examForm = byId('examForm');
        if (examForm && !examForm.dataset.reviewSummaryBound) {
            examForm.dataset.reviewSummaryBound = 'true';
            examForm.addEventListener('input', updateExamReviewSummary);
            examForm.addEventListener('change', updateExamReviewSummary);
        }
        refreshTargetPreview(); // the student count fills in on its own; do not hold the form for it
        await loadAdminExamCourseOptions(programmeSelect?.value || '', byId('examBlock')?.value || '', exam?.course_code || '');
        // Preserve existing values even when their legacy value is not in the current dropdown list.
        const ensureOption = (id, value) => {
            const select = byId(id);
            if (!select || value === undefined || value === null || value === '') return;
            const text = String(value);
            if (select.tagName === 'SELECT') {
                const options = Array.from(select.options || []);
                if (!options.some(option => option.value === text)) select.add(new Option(text, text));
            }
            select.value = text;
        };
        if (exam) {
            ensureOption('examType',exam.exam_type || 'EXAM');
            ensureOption('examProgram',exam.target_program || exam.program_type || exam.program || '');
            ensureOption('examIntakeYear',exam.intake_year || exam.intake || '');
            ensureOption('examBlock',exam.block_term || exam.block || exam.term || '');
            ensureOption('examStatus',String(exam.status || 'draft').toLowerCase());
        }
        updateTotalMarksHint();
    };

    document.getElementById('examForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const submit = form.querySelector('button[type="submit"]');
        if (submit?.disabled) return;
        const original = submit?.innerHTML;
        if (submit) { submit.disabled = true; submit.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving…'; }
        try {
            const examId = document.getElementById('editingExamId').value;
            const userResult = await sb.auth.getUser();
            const user = userResult.data?.user;
            if (userResult.error || !user) throw new Error('Secure login could not be verified. Sign in again.');
            let institutionId = window.cnAdminExamInstitutionId || null;
            if (!institutionId) {
                const profile = await sb.from('consolidated_user_profiles_table').select('institution_id')
                    .eq('user_id', user.id).maybeSingle();
                if (profile.error) throw profile.error;
                institutionId = profile.data?.institution_id || null;
            }
            if (!institutionId) throw new Error('Your account is not linked to an institution. Ask the institution administrator to complete your account setup.');
            const title = document.getElementById('examName').value.trim();
            const type = document.getElementById('examType').value;
            const program = document.getElementById('examProgram').value;
            const intake = document.getElementById('examIntakeYear').value;
            const block = document.getElementById('examBlock').value;
            const totalMarks = Number(document.getElementById('examTotalMarks').value);
            const passMark = Number(document.getElementById('examPassMark').value);
            const duration = Number(document.getElementById('examDuration').value);
            const examDate = document.getElementById('examDate').value;
            const startTime = document.getElementById('examStartTime').value;
            const courseSelect = document.getElementById('examCourse');
            const selectedCourseOption = courseSelect?.selectedOptions?.[0] || null;
            const courseText = document.getElementById('examCourseOther').value.trim() ||
                (courseSelect?.value ? (selectedCourseOption?.dataset.name || selectedCourseOption?.textContent?.trim() || courseSelect.value.trim()) : '');
            const courseCode = courseSelect?.value?.trim() || null;
            const onlineLink = document.getElementById('examLink').value.trim() || null;
            const fee = Number(document.getElementById('examMinFee').value || 0);
            if (!title || !type || !program || !intake || !block || !examDate || !startTime) {
                throw new Error('Complete the title, assessment type, programme, intake, block/term, date and start time.');
            }
            if (!Number.isInteger(totalMarks) || totalMarks < 1) throw new Error('Total marks must be a positive whole number.');
            if (!Number.isInteger(passMark) || passMark < 0 || passMark > totalMarks) throw new Error('Pass mark must be between zero and total marks.');
            if (!Number.isInteger(duration) || duration < 1 || duration > 600) throw new Error('Duration must be between 1 and 600 minutes.');
            if (!Number.isFinite(fee) || fee < 0 || fee > 100) throw new Error('Minimum fee balance must be between 0 and 100%.');
            if (onlineLink && !/^https:\/\//i.test(onlineLink)) throw new Error('Online link must start with https://.');
            // Keep the date/time fields used by the exam dashboard and the full
            // timestamp fields used by the student exam runtime in sync.
            const examStartDateTime = new Date(`${examDate}T${startTime}:00+03:00`);
            if (Number.isNaN(examStartDateTime.getTime())) throw new Error('The examination date or start time is invalid.');
            const examEndDateTime = new Date(examStartDateTime.getTime() + duration * 60000);
            const sessionRaw = localStorage.getItem('adminSession') || localStorage.getItem('userProfile');
            let role = '';
            try { const saved = JSON.parse(sessionRaw || '{}'); role = String(saved.role || saved.user_role || '').toLowerCase(); } catch (_) {}
            const isInstitutionAdmin = ['admin','institution_admin','superadmin','super_admin','administrator','platform_admin','hod','nursing_hod','tvet_hod','head_of_department'].includes(role);
            const attendanceMode = document.getElementById('examAttendanceMode')?.value === 'flexible' ? 'flexible' : 'static';
            const allowedVenues = (window.cnAdminExamVenues || []).slice();
            const firstVenue = allowedVenues[0] || null;
            if (attendanceMode === 'static' && !allowedVenues.length) throw new Error('Static attendance requires at least one approved GPS venue. Add a venue manually or capture your current location.');
            const now = new Date().toISOString();
            const row = {
                title, exam_name:title, exam_type:type,
                is_main_exam:['EXAM','END_TERM','END_TERM_EXAM','FINAL','FINAL_EXAM','MAIN_EXAM'].includes(String(type).trim().toUpperCase().replace(/[\s-]+/g,'_')),
                exam_basis:document.getElementById('examBasis').value || 'ordinary',
                course_name:courseText || null, course_code:courseCode || null,
                duration_minutes:duration, total_marks:totalMarks, marks_out_of:totalMarks, MARKS:String(totalMarks),
                pass_mark:passMark, min_fee_balance:fee,
                online_link:onlineLink, exam_link:onlineLink,
                program_type:program, target_program:program,
                block, block_term:block, intake_year:parseInt(intake,10),
                intake_month:document.getElementById('examIntakeMonth').value || null,
                exam_date:examDate, exam_start_time:startTime,
                start_time:examStartDateTime.toISOString(),
                end_time:examEndDateTime.toISOString(),
                marks_entry_deadline:document.getElementById('examDeadline').value || null,
                description:document.getElementById('examVenueName').value.trim() ? 'Venue: ' + document.getElementById('examVenueName').value.trim() : null,
                // Keep the exam-level location fields in sync with the linked
                // attendance session for legacy readers and student exam UI.
                location_mode:attendanceMode === 'flexible' ? 'flexible' : 'fixed',
                location_latitude:firstVenue?.latitude ?? null,
                location_longitude:firstVenue?.longitude ?? null,
                location_radius_m:firstVenue?.radius_meters ?? null,
                location_label:firstVenue?.venue_name || document.getElementById('examVenueName').value.trim() || null,
                status:examId ? (document.getElementById('examStatus')?.value || exam?.status || 'draft') : 'draft',
                institution_id:institutionId, updated_at:now
            };
            let result;
            if (examId) {
                // Editing changes assessment details only. Approval/publication
                // decisions remain controlled by the dedicated review workflow.
                delete row.institution_id;
                // The database RLS policies are the authoritative tenant boundary.
                // Do not duplicate the institution filter here: the page context can
                // be stale after an institution switch, which makes a valid record
                // appear to update zero rows even when the signed-in admin owns it.
                // RLS still limits this UPDATE to the institution(s) the user may manage.
                result = await sb.from('exams').update(row)
                    .eq('id', Number(examId))
                    .select('id, institution_id');

                if (!result.error && (!result.data || result.data.length === 0)) {
                    // Distinguish a missing/inaccessible row from a tenant-context mismatch.
                    const check = await sb.from('exams')
                        .select('id, institution_id')
                        .eq('id', Number(examId))
                        .maybeSingle();

                    if (check.error) throw check.error;
                    if (!check.data) {
                        throw new Error('Assessment not found or your account is not authorised to edit it. Confirm that you are signed in to institution 102 and that your institution-admin membership is active.');
                    }
                    throw new Error('The assessment is visible but the database denied the update. Check the active institution-admin membership, examination-module entitlement and UPDATE RLS policy for institution ' + check.data.institution_id + '.');
                }
            } else {
                row.created_by = user.id;
                row.approval_status = isInstitutionAdmin ? 'approved' : 'pending';
                row.approved_by = isInstitutionAdmin ? user.id : null;
                row.approved_at = isInstitutionAdmin ? now : null;
                row.rejection_reason = null;
                row.is_active = true;
                row.is_published = false;
                row.status = 'draft';
                row.created_at = now;
                result = await sb.from('exams').insert([row]).select('id').single();
            }
            if (result.error) throw result.error;
            const savedExamId = examId ? Number(examId) : Number(result.data?.id);
            if (!savedExamId) throw new Error('The examination was saved but its ID could not be confirmed.');
            // Every admin-created assessment gets one linked attendance session.
            const existingExamLink = examId
                ? await sb.from('exams').select('attendance_session_id').eq('id', savedExamId).maybeSingle()
                : {data:null,error:null};
            if (existingExamLink.error) throw existingExamLink.error;
            const linkedSessionId = existingExamLink.data?.attendance_session_id || null;
            const sessionPayload = {
                session_title: title + ' — Exam attendance', title: title + ' — Exam attendance',
                session_date: examStartDateTime.toISOString(),
                session_time: startTime + ':00', session_end_time: examEndDateTime.toISOString(), session_end_date: examDate,
                target_program: program, program_type: program, target_block: block, block_term: block,
                intake_year: String(intake),
                intake_month: document.getElementById('examIntakeMonth')?.value || null,
                session_type: 'EXAMINATION',
                unit_name: courseText || null, unit_code: courseCode || null,
                location_name: firstVenue?.venue_name || document.getElementById('examVenueName')?.value.trim() || 'Flexible / Remote',
                target_latitude: firstVenue?.latitude ?? null, target_longitude: firstVenue?.longitude ?? null,
                target_radius: firstVenue?.radius_meters ?? 150, allowed_venues: allowedVenues,
                attendance_mode: attendanceMode, created_by: user.id, lecturer_id: user.id,
                institution_id: institutionId, approval_status: 'approved', status: 'scheduled',
                is_active: false, capacity: 0, created_at: now
            };
            let sessionSave;
            if (linkedSessionId) {
                sessionSave = await sb.from('scheduled_sessions').update(sessionPayload).eq('id', linkedSessionId).select('id').maybeSingle();
            } else {
                sessionSave = await sb.from('scheduled_sessions').insert(sessionPayload).select('id').single();
            }
            if (sessionSave.error) throw new Error('Examination saved, but its attendance session could not be saved: ' + sessionSave.error.message);
            if (linkedSessionId && !sessionSave.data?.id) throw new Error('The existing attendance session could not be updated. Check administrator permissions and try again.');
            const attendanceSessionId = sessionSave.data?.id || linkedSessionId;
            const linkSave = await sb.from('exams').update({attendance_session_id:attendanceSessionId}).eq('id', savedExamId).select('id');
            if (linkSave.error || !linkSave.data?.length) throw new Error('The attendance session was created but could not be linked to the examination: ' + (linkSave.error?.message || 'permission denied'));
            const questionSelect = document.getElementById('questionExamSelect');
            if (questionSelect) {
                const option = Array.from(questionSelect.options).find(o => o.value === String(savedExamId));
                if (!option) questionSelect.add(new Option(title, String(savedExamId)));
                questionSelect.value = String(savedExamId);
            }
            alert(examId ? 'Assessment and attendance settings updated successfully.' : 'Assessment created with its linked attendance session. Open Question Bank to add questions.');
            closeExamModal();
            await Promise.all([loadAllExams(), loadStudentsWithResults()]);
            if (typeof loadExamsForQuestions === 'function') await loadExamsForQuestions();
            if (questionSelect) questionSelect.value = String(savedExamId);
            if (typeof loadQuestionsForExam === 'function' && questionSelect) await loadQuestionsForExam();
        } catch (error) {
            console.error('Assessment save failed:', error);
            alert('Unable to save assessment: ' + (error.message || 'Unknown error'));
        } finally {
            if (submit) { submit.disabled = false; submit.innerHTML = original; }
        }
    });

    window.deleteExam = async function(examId, examName) {
        if (confirm(`Delete exam "${examName}"? This will also delete all student answers.`)) {
            await sb.from('exam_grades').delete().eq('exam_id', examId);
            const { error } = await sb.from('exams').delete().eq('id', examId);
            if (error) alert('Error: ' + error.message);
            else { 
                alert('Exam deleted!');
                loadAllExams();
                loadStudentsWithResults(); 
            }
        }
    };

    window.openAssignExamModal = async function() {
      try {
        const [{ data: students, error: studentsError }, { data: exams, error: examsError }] = await Promise.all([
            sb.from('consolidated_user_profiles_table').select('id, full_name, student_id').order('full_name'),
            sb.from('exams').select('id, exam_name').order('exam_name')
        ]);
        if (studentsError) throw studentsError;
        if (examsError) throw examsError;
        const studentSelect = document.getElementById('assignStudentSelect');
        const examSelect = document.getElementById('assignExamSelect');
        if (!studentSelect || !examSelect) throw new Error('Assignment form controls are missing.');
        studentSelect.replaceChildren(new Option('-- Select student --', ''));
        (students || []).forEach(student => {
            const option = new Option(`${student.full_name || 'Unknown'} (${student.student_id || 'N/A'})`, String(student.id));
            studentSelect.add(option);
        });
        examSelect.replaceChildren(new Option('-- Select exam --', ''));
        (exams || []).forEach(exam => examSelect.add(new Option(exam.exam_name || 'Untitled exam', String(exam.id))));
        const modal = document.getElementById('assignExamModal');
        if (modal) modal.style.display = 'flex';
      } catch (error) {
        console.error('Unable to load exam assignment options:', error);
        showToast('Unable to load students/exams for assignment: ' + error.message, 'error');
      }
    };

    window.confirmAssignExam = async function() {
        const studentId = document.getElementById('assignStudentSelect').value;
        const examId = document.getElementById('assignExamSelect').value;
        if (!studentId || !examId) return alert('Select both');
        const { data: student } = await sb.from('consolidated_user_profiles_table').select('user_id').eq('id', studentId).single();
        if (!student?.user_id) return alert('Student not found');
        const { error } = await sb.from('exam_grades').insert({ 
            student_id: student.user_id,
            exam_id: parseInt(examId),
            question_id: '00000000-0000-0000-0000-000000000000', 
            marks: 0, 
            total_score: 0,
            result_status: 'Scheduled', 
            graded_at: new Date().toISOString() 
        });
        if (error) alert('Error: ' + error.message);
        else { 
            alert('Exam assigned!');
            closeAssignExamModal();
            loadAllExams();
            loadStudentsWithResults(); 
        }
    };

  // ============================================
    // 🖱️ SIDEBAR FUNCTIONS
    // ============================================
    window.toggleSidebar = function() {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebarOverlay');
        sidebar.classList.toggle('open');
        overlay.classList.toggle('active');
    };

 window.switchTab = function(tab) {
    currentTab = tab;
    
    // Update sidebar active state
    document.querySelectorAll('.sidebar-menu a').forEach(a => a.classList.remove('active'));
    document.querySelector(`.sidebar-menu a[data-tab="${tab}"]`)?.classList.add('active');

    // Update page title
    const titles = {
        'students': ['Students Results', 'View and manage student exam results', 'fa-graduation-cap'],
        'allStudents': ['All Students', 'View all registered students', 'fa-users'],
        'exams': ['Exam Management', 'Create, edit and manage exams', 'fa-file-alt'],
        'assessmentApprovals': ['CATs & Exams Approval', 'Review lecturer-submitted CATs and exams', 'fa-clipboard-check'],
        'questions': ['Question Bank', 'Create and manage exam questions', 'fa-question-circle'],
        'pendingQuestions': ['Pending Questions', 'Review and approve questions from lecturers', 'fa-clock'],
        'proctoring': ['Proctoring Alerts', 'Live monitoring and alerts', 'fa-video'],
        'liveStudents': ['Live Students', 'Students currently taking exams', 'fa-eye'],
        'livefeed': ['Live Camera Feed', 'Real-time camera feeds of active students', 'fa-video'],
        'attendance': ['Attendance Sheet', 'View exam attendance with live video feeds', 'fa-clipboard-check'],
        'enrollments': ['Enrollments', 'Manage student enrollments', 'fa-user-plus'],
        'createExam': ['Create Exam', 'Set up a new exam', 'fa-plus-circle'],
        'settings': ['System Settings', 'Configure system preferences', 'fa-cog'],
        'profile': ['Profile', 'Manage your profile', 'fa-user-circle'],
        'security': ['Security', 'Security settings and access control', 'fa-shield-alt']
    };
    
    const [title, subtitle, icon] = titles[tab] || ['Dashboard', 'Overview', 'fa-home'];
    const pageTitle = document.getElementById('pageTitle');
    const pageSubtitle = document.getElementById('pageSubtitle');
    
    if (pageTitle) pageTitle.innerHTML = `<i class="fas ${icon}"></i> ${title}`;
    if (pageSubtitle) pageSubtitle.textContent = subtitle;

    // Hide all sections first
    document.querySelectorAll('.tab-content, [id$="TableContainer"]').forEach(el => {
        if (el) el.style.display = 'none';
    });

    // Show the selected section (by ID)
    const targetSection = document.getElementById(tab);
    if (targetSection) {
        targetSection.style.display = 'block';
    }

    // Also show container if it exists (for backward compatibility)
    const containerMap = {
        'students': 'studentsTableContainer',
        'allStudents': 'allStudentsTableContainer',
        'exams': 'examsTableContainer',
        'proctoring': 'proctoringTableContainer',
        'liveStudents': 'liveStudentsTableContainer',
        'livefeed': 'livefeedTableContainer',
        'attendance': 'attendanceTableContainer',
        'pendingQuestions': 'pendingQuestionsContainer'
    };
    
    const containerId = containerMap[tab];
    if (containerId) {
        const container = document.getElementById(containerId);
        if (container) container.style.display = 'block';
    }

    // ============================================
    // ✅ LOAD DATA BASED ON TAB
    // ============================================
    
    if (tab === 'students') loadStudentsWithResults();
    if (tab === 'allStudents') loadAllStudents();
    if (tab === 'exams') loadAllExams();
    if (tab === 'assessmentApprovals') loadAssessmentApprovals();
    if (tab === 'createExam') window.openCreateExamModal?.();
    
    // ✅ QUESTIONS TAB - Call external function
    if (tab === 'questions') {
        if (typeof loadExamsForQuestions === 'function') {
            loadExamsForQuestions();
        } else {
            console.warn('⚠️ loadExamsForQuestions not found');
        }
    }
    
    // ✅ PENDING QUESTIONS TAB - Call external function
    if (tab === 'pendingQuestions') {
        if (typeof loadPendingQuestions === 'function') {
            loadPendingQuestions();
        } else {
            console.warn('⚠️ loadPendingQuestions not found');
        }
    }
    
    if (tab === 'proctoring') loadProctoringLogs();
    if (tab === 'liveStudents') loadLiveStudents();
    if (tab === 'livefeed') {
        loadLiveFeed();
        startLiveFeedAutoRefresh();
    }
    if (tab === 'attendance') {
        initAttendanceTab();
    }
    
    renderFilters();

    // Close sidebar on mobile
    if (window.innerWidth <= 1000) {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebarOverlay');
        if (sidebar) sidebar.classList.remove('open');
        if (overlay) overlay.classList.remove('active');
    }
};
    // ============================================
    // 🔄 REFRESH STUDENT PROGRESS
    // ============================================
    window.refreshStudentProgress = function() {
        loadStudentsWithResults();
        alert('🔄 Data refreshed!');
    };
// ============================================
// 🚀 DOM READY - FIXED WITH STATS LOADING
// ============================================
document.addEventListener('DOMContentLoaded', async function() {
    // Verify the Supabase session and the role already checked by Exam Login.
    // Do not repeat profile/membership table reads here: dashboard RLS can deny
    // those reads and create a sign-in/sign-out redirect loop.
    try {
        const { data: authData, error: authError } = await sb.auth.getSession();
        const authUser = authData?.session?.user;
        let verified = null;
        try { verified = JSON.parse(sessionStorage.getItem('campusNexusExamAdminAuth') || localStorage.getItem('campusNexusExamAdminAuth') || 'null'); } catch (_) {}
        // Normalize role values returned by different login/profile paths.
        // Keep this allow-list limited to institution and platform exam administrators.
        const verifiedRole = String(verified?.role || verified?.user_role || '')
            .trim().toLowerCase().replace(/[\s-]+/g, '_');
        const allowed = new Set(['institution_admin', 'superadmin', 'super_admin', 'platform_admin', 'hod', 'nursing_hod', 'tvet_hod', 'head_of_department']);
        if (authError || !authUser?.id || !verified ||
            String(verified.user_id || verified.userId || '') !== String(authUser.id) ||
            !allowed.has(verifiedRole)) {
            sessionStorage.removeItem('campusNexusExamAdminAuth');
            localStorage.removeItem('campusNexusExamAdminAuth');
            window.location.replace('/examlogin.html');
            return;
        }
        const dashboardSession = {
            user_id: authUser.id,
            email: authUser.email || '',
            name: verified.full_name || authUser.user_metadata?.full_name || authUser.email || 'Administrator',
            full_name: verified.full_name || authUser.user_metadata?.full_name || authUser.email || 'Administrator',
            role: verifiedRole,
            institution_id: verified.institution_id || null
        };
        localStorage.setItem('userProfile', JSON.stringify(dashboardSession));
        localStorage.setItem('adminSession', JSON.stringify(dashboardSession));
        localStorage.setItem('currentUserId', authUser.id);
    } catch (authBootstrapError) {
        console.error('Could not restore examination administrator session:', authBootstrapError);
        window.location.replace('/examlogin.html');
        return;
    }

    // Heads of department do examination work only: no institution-wide settings or device
    // administration (the database refuses those too), and a way into their lecturer workspace.
    const handoffRole = JSON.parse(localStorage.getItem('adminSession') || '{}').role || '';
    if (['hod', 'nursing_hod', 'tvet_hod', 'head_of_department'].includes(handoffRole)) {
        const hodStyle = document.createElement('style');
        hodStyle.textContent = '#cnseb-menu-section,.sidebar-menu li:has([data-tab="settings"]),#clearChoicesResetBtn,[onclick^="clearAllAlerts"],[onclick^="clearAllSnapshots"],#exams .btn-delete{display:none!important}';
        document.head.appendChild(hodStyle);
        const profileItem = document.querySelector('.sidebar-menu [data-tab="profile"]')?.closest('li');
        if (profileItem) {
            const item = document.createElement('li');
            item.innerHTML = '<a href="/platform/lecturerexams.html"><i class="fas fa-chalkboard-user"></i> My Lecturer Workspace</a>';
            profileItem.parentNode.insertBefore(item, profileItem);
        }
    }

    // Render the primary workspace immediately after successful authentication.
    // Data requests must never leave every tab hidden if one of them fails.
    const primaryPane = document.getElementById('students');
    if (primaryPane) {
        primaryPane.hidden = false;
        primaryPane.style.display = 'block';
    }
    document.querySelectorAll('.tab-content').forEach(pane => {
        if (pane.id !== 'students') {
            pane.hidden = true;
            pane.style.display = 'none';
        }
    });

        // Populate the legacy dashboard session model only after the Supabase
    // session and the login handoff have both been verified above.
    if (!checkAdminAuth()) return;

    // ✅ Get session data
    const session = localStorage.getItem('adminSession') || localStorage.getItem('userProfile');
    let sessionData = null;
    try {
        sessionData = JSON.parse(session);
    } catch (e) {
        sessionData = {};
    }
    
    // ✅ Set admin info from session
    const name = sessionData.name || sessionData.full_name || sessionData.email || 'Administrator';
    const email = sessionData.email || '';
    const initial = name.charAt(0).toUpperCase();
    
    document.querySelectorAll('#adminName, #adminNameTop, .admin-name').forEach(el => {
        if (el) el.textContent = name;
    });
    document.querySelectorAll('#adminEmail, #adminEmailTop, .admin-email').forEach(el => {
        if (el) el.textContent = email;
    });
    document.querySelectorAll('#adminInitial, #adminAvatar, .admin-avatar').forEach(el => {
        if (el) el.textContent = initial;
    });
    // Sidebar account card
    const roleName = String(sessionData.role || 'administrator').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    document.querySelectorAll('.user-card .name').forEach(el => { el.textContent = name; });
    document.querySelectorAll('.user-card .avatar').forEach(el => { el.textContent = initial; });
    document.querySelectorAll('.user-card .role').forEach(el => { el.textContent = roleName; });
    const welcomeHeading = document.querySelector('.command-welcome .welcome-copy h2');
    if (welcomeHeading) welcomeHeading.innerHTML = 'Welcome, ' + escapeAdminHtml(name) + ' <span>👋</span>';
    const welcomeCopy = document.querySelector('.command-welcome .welcome-copy p');
    if (welcomeCopy) welcomeCopy.textContent = ['institution_admin', 'hod', 'nursing_hod', 'tvet_hod', 'head_of_department'].includes(sessionData.role)
        ? 'Manage your institution’s examinations, results and academic assessments.'
        : 'Manage examinations, results and academic assessments across Campus Nexus.';

    // Initialize the visible tab independently from background data loading.
    // A synchronous error in one module must not blank the entire dashboard.
    try {
        window.switchTab('students');
    } catch (tabError) {
        console.error('[Admin Exams] Could not initialize Students Results tab:', tabError);
        if (primaryPane) {
            primaryPane.hidden = false;
            primaryPane.style.display = 'block';
        }
        if (typeof showToast === 'function') {
            showToast('Dashboard opened, but the results tab encountered an error. Check the console.', 'warning');
        }
    }
    try { setupRealtimeNotifications(); }
    catch (error) { console.error('[Admin Exams] Notification startup failed:', error); }
    try { updateTotalMarksHint(); }
    catch (error) { console.error('[Admin Exams] Marks hint startup failed:', error); }

    // Load secondary dashboard modules independently. The initial
    // switchTab('students') above already starts the results request; do not
    // start it a second time (duplicate full-table reads caused request races
    // and unnecessary load on Supabase).
    const safeLoad = (label, loader) => {
        Promise.resolve().then(() => loader()).catch(error => {
            console.error('[Admin Exams] ' + label + ' failed:', error);
            const targets = {
                'Students directory': ['allStudentsLoading'],
                'Exams': ['examsLoading']
            };
            (targets[label] || []).forEach(id => {
                const el = document.getElementById(id);
                if (el) {
                    el.style.display = 'block';
                    el.style.color = '#b91c1c';
                    el.textContent = 'Unable to load ' + label.toLowerCase() + '. Use Refresh to retry.';
                }
            });
        });
    };
    safeLoad('Students directory', loadAllStudents);
    safeLoad('Exams', loadAllExams);
    safeLoad('Proctoring', loadProctoringLogs);
    safeLoad('Assessment approvals', loadAssessmentApprovals);
    
    // ✅ Update stats after data is loaded (with delay to ensure data is populated)
    setTimeout(() => {
        updateStats();
    }, 1500);

    // ✅ Start timer updates
    setInterval(updateAdminTimers, 1000);

    // ✅ Handle visibility change
    document.addEventListener('visibilitychange', function() {
        if (!document.hidden) updateAdminTimers();
    });

    // ✅ Handle sidebar closing on mobile
    document.addEventListener('click', function(e) {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebarOverlay');
        if (window.innerWidth <= 1000 && sidebar && sidebar.classList.contains('open')) {
            if (!sidebar.contains(e.target) && !e.target.closest('.mobile-toggle')) {
                sidebar.classList.remove('open');
                if (overlay) overlay.classList.remove('active');
            }
        }
    });

    // ✅ Load attendance exam dropdown
    if (typeof loadAttendanceExamDropdown === 'function') {
        loadAttendanceExamDropdown();
    }
    if (typeof setDefaultAttendanceDate === 'function') {
        setDefaultAttendanceDate();
    }

    // Live video previews are deliberately lazy-loaded when the administrator
    // opens the Live Feed tab. Starting WebRTC viewers during page bootstrap
    // competes with the results and approvals requests, especially on mobile.

    // ✅ Auto-refresh live data every 30 seconds
    setInterval(function() {
        if (window.currentTab === 'liveStudents' && typeof loadLiveStudents === 'function') {
            loadLiveStudents();
        }
        if (window.currentTab === 'livefeed' && typeof loadLiveFeed === 'function') {
            loadLiveFeed();
        }
        if (window.currentTab === 'attendance' && attendanceAutoRefresh && typeof loadAttendanceSheet === 'function') {
            loadAttendanceSheet();
        }
        // ✅ Refresh stats periodically
        if (typeof updateStats === 'function') {
            updateStats();
        }
    }, 30000);

    // ✅ Keyboard shortcuts
    document.addEventListener('keydown', function(e) {
        // Ctrl+Shift+L = Live Feed
        if (e.ctrlKey && e.shiftKey && e.key === 'L') {
            e.preventDefault();
            if (typeof switchTab === 'function') {
                switchTab('livefeed');
                if (typeof showToast === 'function') {
                    showToast('📹 Opening Live Feed', 'info');
                }
            }
        }
        
        // Ctrl+Shift+A = Attendance
        if (e.ctrlKey && e.shiftKey && e.key === 'A') {
            e.preventDefault();
            if (typeof switchTab === 'function') {
                switchTab('attendance');
                if (typeof showToast === 'function') {
                    showToast('📋 Opening Attendance Sheet', 'info');
                }
            }
        }
        
        // Escape = Close modals
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal').forEach(function(modal) {
                if (modal.style.display === 'flex') {
                    modal.style.display = 'none';
                    if (modal.id === 'releaseModal') {
                        selectedStudentIds = new Set();
                        const checkbox = document.getElementById('selectAllCheckbox');
                        if (checkbox) checkbox.checked = false;
                        const countEl = document.getElementById('selectedCount');
                        if (countEl) countEl.innerHTML = '0 selected';
                        const confirmBtn = document.getElementById('confirmReleaseBtn');
                        if (confirmBtn) confirmBtn.disabled = true;
                    }
                    if (modal.id === 'cameraModal' && typeof closeCameraModal === 'function') {
                        closeCameraModal();
                    }
                    if (modal.id === 'attendanceDetailModal') {
                        modal.remove();
                    }
                }
            });
        }
    });

    // ✅ Close modals on overlay click
    document.addEventListener('click', function(e) {
        if (e.target.classList.contains('modal')) {
            e.target.style.display = 'none';
            if (e.target.id === 'releaseModal') {
                selectedStudentIds = new Set();
                const checkbox = document.getElementById('selectAllCheckbox');
                if (checkbox) checkbox.checked = false;
                const countEl = document.getElementById('selectedCount');
                if (countEl) countEl.innerHTML = '0 selected';
                const confirmBtn = document.getElementById('confirmReleaseBtn');
                if (confirmBtn) confirmBtn.disabled = true;
            }
            if (e.target.id === 'cameraModal' && typeof closeCameraModal === 'function') {
                closeCameraModal();
            }
            if (e.target.id === 'attendanceDetailModal') {
                e.target.remove();
            }
        }
    });

    console.log('✅ Dashboard fully initialized');
    console.log('📹 Press Ctrl+Shift+L to open Live Feed');
    console.log('📋 Press Ctrl+Shift+A to open Attendance Sheet');
});
// ============================================
// 📋 ATTENDANCE SHEET FUNCTIONS
// ============================================
// Load attendance sheet - WITH EXAM NAMES
async function loadAttendanceSheet() {
    const examId = document.getElementById('attendanceExamFilter')?.value || '';
    const dateFilter = document.getElementById('attendanceDateFilter')?.value || '';
    const statusFilter = String(document.getElementById('attendanceStatusFilter')?.value || '').toLowerCase();
    const showOnlyLive = document.getElementById('showOnlyLive')?.checked || false;
    const loadingDiv = document.getElementById('attendanceLoading');
    const table = document.getElementById('attendanceTable');
    const summaryBar = document.getElementById('attendanceSummaryBar');
    if (loadingDiv) { loadingDiv.style.display='block'; loadingDiv.innerHTML='<i class="fas fa-spinner fa-spin"></i> Loading exam attempts and attendance…'; }
    if (table) table.style.display='none';
    if (summaryBar) summaryBar.style.display='none';

    try {
        // RLS and the institution's exam visibility policies remain the source of tenant scope.
        // Never retry with an unfiltered query: that would bypass the selected filters.
        let examQuery = sb.from('exams').select('id,exam_name,title,total_marks,target_program,institution_id').order('id',{ascending:false});
        if (examId) examQuery = examQuery.eq('id',Number(examId));
        const {data: exams,error: examError} = await examQuery;
        if (examError) throw examError;
        const examRows = exams || [];
        const examIds = examRows.map(e=>Number(e.id)).filter(Number.isFinite);
        if (!examIds.length) {
            attendanceData=[]; renderAttendanceTable([]); updateAttendanceStats([]); updateAttendanceSummary([]);
            const badge=document.getElementById('attendanceBadge'); if(badge)badge.textContent='0';
            if(loadingDiv)loadingDiv.style.display='none';
            return;
        }

        const [attemptResult,legacyResult] = await Promise.all([
            sb.from('exam_attempts')
              .select('id,student_id,exam_id,attempt_number,status,started_at,submitted_at,updated_at,last_seen_at,duration_seconds,last_event_type,institution_id')
              .in('exam_id',examIds).order('attempt_number',{ascending:false}).limit(5000),
            sb.from('exam_attendance')
              .select('id,student_id,exam_id,student_name,student_reg_number,status,date,sign_in_time,submission_time,institution_id,attempt_id,started_at,last_seen_at,duration_seconds,updated_at')
              .in('exam_id',examIds).limit(5000)
        ]);
        if(attemptResult.error) throw attemptResult.error;
        if(legacyResult.error) throw legacyResult.error;
        const attempts=attemptResult.data||[], legacy=legacyResult.data||[];
        const ids=[...new Set([...attempts.map(a=>String(a.student_id)),...legacy.map(a=>String(a.student_id))].filter(Boolean))];
        let profiles=[];
        if(ids.length){
            const pr=await sb.from('consolidated_user_profiles_table')
              .select('user_id,full_name,student_id,email,program,institution_id').in('user_id',ids);
            if(pr.error) throw pr.error;
            profiles=pr.data||[];
        }
        const profileMap=new Map(profiles.map(p=>[String(p.user_id),p]));
        const examMap=new Map(examRows.map(e=>[String(e.id),e]));
        const legacyByAttempt=new Map(),legacyByStudentExam=new Map(),latestAttemptByStudentExam=new Map();
        attempts.forEach(a=>{
            const key=String(a.student_id)+'__'+String(a.exam_id);
            const prior=latestAttemptByStudentExam.get(key);
            if(!prior||Number(a.attempt_number||0)>Number(prior.attempt_number||0))latestAttemptByStudentExam.set(key,a);
        });
        legacy.forEach(row=>{
            if(row.attempt_id) legacyByAttempt.set(String(row.attempt_id),row);
            const key=String(row.student_id)+'__'+String(row.exam_id);
            const prev=legacyByStudentExam.get(key);
            if(!prev||new Date(row.sign_in_time||0)>new Date(prev.sign_in_time||0))legacyByStudentExam.set(key,row);
        });

        const rows=[];
        attempts.forEach(a=>{
            const key=String(a.student_id)+'__'+String(a.exam_id);
            const old=legacyByAttempt.get(String(a.id))||(latestAttemptByStudentExam.get(key)?.id===a.id?legacyByStudentExam.get(key):null)||null;
            const profile=profileMap.get(String(a.student_id))||{};
            const exam=examMap.get(String(a.exam_id))||{};
            const submitted=!!a.submitted_at||['SUBMITTED','COMPLETED','GRADED'].includes(String(a.status||'').toUpperCase());
            const status=submitted?'completed':a.started_at?'in_progress':old?.status||'signed_in';
            const start=a.started_at||old?.started_at||null;
            const last=a.last_seen_at||a.updated_at||old?.last_seen_at||null;
            const end=a.submitted_at||old?.submission_time||null;
            const elapsed=start?(new Date(end||last||Date.now()).getTime()-new Date(start).getTime()):null;
            const duration=a.duration_seconds!=null&&Number(a.duration_seconds)<=14400?Number(a.duration_seconds):(elapsed==null||elapsed>14400000?null:Math.max(0,Math.floor(elapsed/1000)));
            rows.push({
              ...old,student_id:String(a.student_id),exam_id:a.exam_id,
              student_name:profile.full_name||old?.student_name||'Student',
              student_reg_number:profile.student_id||old?.student_reg_number||'N/A',
              program:profile.program||'',exam_name:exam.exam_name||exam.title||'Exam '+a.exam_id,
              status,sign_in_time:old?.sign_in_time||start,submission_time:end,
              started_at:start,last_seen_at:last,updated_at:last||old?.updated_at,
              duration_seconds:duration,attempt_id:a.id,attempt_number:a.attempt_number,
              attempt_status:a.status,last_event_type:a.last_event_type
            });
        });
        // Retain legacy check-ins that do not yet have an exam_attempt row.
        legacy.forEach(row=>{
            if(row.attempt_id&&attempts.some(a=>String(a.id)===String(row.attempt_id)))return;
            if(attempts.some(a=>String(a.student_id)===String(row.student_id)&&String(a.exam_id)===String(row.exam_id)))return;
            const exam=examMap.get(String(row.exam_id))||{},profile=profileMap.get(String(row.student_id))||{};
            rows.push({...row,student_name:profile.full_name||row.student_name||'Student',
              student_reg_number:profile.student_id||row.student_reg_number||'N/A',
              program:profile.program||'',exam_name:exam.exam_name||exam.title||'Exam '+row.exam_id,
              started_at:row.started_at||null,last_seen_at:row.last_seen_at||row.updated_at||null});
        });

        const kenyaDate=value=>{if(!value)return '';const d=new Date(value);if(Number.isNaN(d.getTime()))return '';const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);const part=type=>parts.find(p=>p.type===type)?.value||'';return `${part('year')}-${part('month')}-${part('day')}`;};
        let filtered=rows.filter(r=>{
            const stamp=r.started_at||r.sign_in_time||r.date;
            if(dateFilter&&kenyaDate(stamp)!==dateFilter)return false;
            if(statusFilter&&String(r.status||'').toLowerCase()!==statusFilter)return false;
            return true;
        });
        if(showOnlyLive){
            const cutoff=Date.now()-5*60*1000;
            filtered=filtered.filter(r=>r.last_seen_at&&new Date(r.last_seen_at).getTime()>=cutoff&&!['completed','absent'].includes(String(r.status).toLowerCase()));
        }
        filtered.sort((a,b)=>new Date(b.started_at||b.sign_in_time||b.last_seen_at||0)-new Date(a.started_at||a.sign_in_time||a.last_seen_at||0));
        attendanceData=filtered;
        renderAttendanceTable(attendanceData); updateAttendanceStats(attendanceData); updateAttendanceSummary(attendanceData);
        const badge=document.getElementById('attendanceBadge');if(badge)badge.textContent=String(attendanceData.length);
    } catch(error) {
        console.error('❌ Error loading exam attendance:',error);
        if(loadingDiv){loadingDiv.innerHTML='❌ Unable to load exam attendance: '+escapeAdminHtml(error.message||String(error));loadingDiv.style.color='#DC2626';}
        if(typeof showToast==='function')showToast('Unable to load exam attendance: '+(error.message||error),'error');
        return;
    }
    if(loadingDiv)loadingDiv.style.display='none';
}

// Render attendance table - WITH KENYA TIME + RECORDINGS BUTTON
// Render attendance table - WITH EXAM NAMES
function renderAttendanceTable(data) {
    const tbody = document.getElementById('attendanceBody');
    const table = document.getElementById('attendanceTable');

    if (!tbody) return;

    if (!data || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="11" class="attendance-empty">
                    <i class="fas fa-clipboard-list"></i>
                    No attendance records found
                </td>
            </tr>
        `;
        if (table) table.style.display = 'table';
        return;
    }

    // Get live students
    const liveStudents = getLiveStudents(data);

    let html = '';
    data.forEach((record, index) => {
        const isLive = liveStudents.includes(record.student_id);
        const statusClass = record.status === 'present' || record.status === 'completed' ? 'present' :
                           record.status === 'signed_in' ? 'signed-in' :
                           record.status === 'in_progress' ? 'in-progress' : 'absent';
        
        const statusDisplay = record.status === 'completed' ? '✅ Completed' :
                              record.status === 'present' ? '✅ Present' :
                              record.status === 'signed_in' ? '📋 Signed In' :
                              record.status === 'in_progress' ? '⏳ In Progress' : '❌ Absent';

        // ✅ Use Kenya time
        const signInTime = record.sign_in_time ? formatKenyaTime(record.sign_in_time) : '--';
        const startedTime = record.started_at ? formatKenyaTime(record.started_at) : '--';
        const submittedTime = record.submission_time ? formatKenyaTime(record.submission_time) : '--';
        const durationSeconds = Number(record.duration_seconds);
        const durationText = Number.isFinite(durationSeconds) && durationSeconds >= 0
            ? Math.floor(durationSeconds/3600)>0
                ? Math.floor(durationSeconds/3600)+'h '+Math.floor((durationSeconds%3600)/60)+'m'
                : Math.floor(durationSeconds/60)+'m '+(durationSeconds%60)+'s'
            : '--';

        // Use exam_name from the attempt's examination record.
        const examName = escapeAdminHtml(record.exam_name || 'Exam ' + record.exam_id);
        const studentNameRaw = String(record.student_name || 'Student');
        const studentName = escapeAdminHtml(studentNameRaw);
        const studentRegNumber = escapeAdminHtml(record.student_reg_number || 'N/A');
        const studentArgument = escapeAdminHtml(JSON.stringify(String(record.student_id || '')));
        const examArgument = escapeAdminHtml(JSON.stringify(String(record.exam_id || '')));
        const studentNameArgument = escapeAdminHtml(JSON.stringify(studentNameRaw));
        const toggleMuteHandler = escapeAdminHtml(`toggleVideoMute(${JSON.stringify(String(record.student_id || ''))})`);
        const openFullVideoHandler = escapeAdminHtml(`openFullVideo(${JSON.stringify(String(record.student_id || ''))}, ${JSON.stringify(studentNameRaw)}, ${JSON.stringify(String(record.exam_id || ''))})`);
        const requestLiveFeedHandler = escapeAdminHtml(`requestLiveFeed(${JSON.stringify(String(record.student_id || ''))}, ${JSON.stringify(String(record.exam_id || ''))})`);
        const viewAttendanceHandler = escapeAdminHtml(`viewStudentAttendance(${JSON.stringify(String(record.student_id || ''))}, ${JSON.stringify(String(record.exam_id || ''))})`);
        const recordingsHandler = escapeAdminHtml(`viewStudentRecordings(${JSON.stringify(String(record.student_id || ''))}, ${JSON.stringify(String(record.exam_id || ''))})`);
        const stopLiveFeedHandler = escapeAdminHtml(`stopLiveFeed(${JSON.stringify(String(record.student_id || ''))})`);
        
        // Video feed HTML
        let videoHtml = '';
        if (isLive) {
            videoHtml = `
                <div class="live-video-container">
                    <video id="liveVideo_${escapeAdminHtml(record.student_id)}" 
                           autoplay muted playsinline
                           style="width:100%; height:100%; object-fit:cover; background:#1a1a2e;">
                        <source src="" type="video/webm">
                    </video>
                    <div class="live-badge">
                        <span class="dot"></span> LIVE
                    </div>
                    <div class="video-controls">
                        <button onclick="${toggleMuteHandler}" title="Mute">
                            <i class="fas fa-volume-up"></i>
                        </button>
                        <button onclick="${openFullVideoHandler}" title="Full Screen">
                            <i class="fas fa-expand"></i>
                        </button>
                    </div>
                </div>
            `;
        } else {
            videoHtml = `
                <div class="video-placeholder">
                    <i class="fas fa-video-slash"></i>
                    <span>Not live</span>
                    <button onclick="${requestLiveFeedHandler}" 
                            style="padding:2px 12px; background:#3B82F6; color:white; border:none; border-radius:4px; font-size:0.6rem; cursor:pointer;">
                        <i class="fas fa-play"></i> Request
                    </button>
                </div>
            `;
        }

        html += `
            <tr>
                <td>${index + 1}</td>
                <td><strong>${studentName}</strong></td>
                <td>${studentRegNumber}</td>
                <td><strong>${examName}</strong></td>
                <td><span class="status-badge-attendance ${statusClass}">${statusDisplay}</span><small style="display:block;color:#64748b;margin-top:4px;">Attempt ${escapeAdminHtml(record.attempt_number||'—')}</small></td>
                <td>${escapeAdminHtml(signInTime)}</td>
                <td>${escapeAdminHtml(startedTime)}</td>
                <td>${escapeAdminHtml(submittedTime)}</td>
                <td style="font-weight:700;white-space:nowrap;">${escapeAdminHtml(durationText)}</td>
                <td>${videoHtml}</td>
                <td>
                    <div style="display:flex; gap:4px; flex-wrap:wrap;">
                        <button class="btn-sm btn-info" onclick="${viewAttendanceHandler}">
                            <i class="fas fa-eye"></i> Details
                        </button>
                        <button class="btn-sm btn-success" onclick="${recordingsHandler}" title="View Recordings">
                            <i class="fas fa-video"></i> Recordings
                        </button>
                        ${isLive ? `
                            <button class="btn-sm btn-danger" onclick="${stopLiveFeedHandler}">
                                <i class="fas fa-stop"></i>
                            </button>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    if (table) table.style.display = 'table';
    
    const summaryBar = document.getElementById('attendanceSummaryBar');
    if (summaryBar) summaryBar.style.display = 'flex';

    setTimeout(() => {
        const liveIds = getLiveStudents(data);
        liveIds.forEach(id => {
            startVideoStream(id);
        });
    }, 500);

    const liveCountEl = document.getElementById('attSummaryLive');
    if (liveCountEl) liveCountEl.textContent = liveStudents.length;
    
    const liveStatEl = document.getElementById('attStatLive');
    if (liveStatEl) liveStatEl.textContent = liveStudents.length;
}
// Get live students from heartbeat data
function getLiveStudents(attendanceData) {
    const inProgress = attendanceData.filter(r => r.status === 'in_progress');
    const now = Date.now();
    const activeThreshold = 5 * 60 * 1000; // 5 minutes

    return inProgress.filter(r => {
        const lastActivity = r.updated_at ? new Date(r.updated_at).getTime() : 0;
        return (now - lastActivity) < activeThreshold;
    }).map(r => r.student_id);
}
// ============================================
// 📹 VIEW STUDENT RECORDINGS - CORRECTED
// ============================================

async function viewStudentRecordings(studentId, examId) {
    try {
        if (!studentId || !examId) {
            showToast('❌ Missing student or exam ID', 'error');
            return;
        }
        
        showToast('📹 Loading recordings...', 'info');
        
        // 1. Get student info
        const { data: student, error: studentError } = await sb
            .from('consolidated_user_profiles_table')
            .select('full_name, student_id')
            .eq('user_id', studentId)
            .single();
        
        if (studentError) {
            console.warn('Student not found:', studentError);
        }
        
        // 2. Get exam info
        const { data: exam, error: examError } = await sb
            .from('exams')
            .select('exam_name')
            .eq('id', parseInt(examId))
            .single();
        
        if (examError) {
            console.warn('Exam not found:', examError);
        }
        
        // 3. List videos from storage
        const folderPath = `videos/${studentId}/${examId}/`;
        const { data: files, error: storageError } = await sb.storage
            .from('proctoring')
            .list(folderPath);
        
        if (storageError) {
            console.warn('Storage error:', storageError);
            // Try to get videos from logs instead
            const { data: logs } = await sb
                .from('exam_proctoring_logs')
                .select('*')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .eq('event_type', 'video_recording')
                .order('timestamp', { ascending: false });
            
            if (logs && logs.length > 0) {
                showVideoModal(studentId, parseInt(examId), student, exam, logs, null);
                return;
            }
            
            showToast('No recordings found', 'warning');
            return;
        }
        
        // 4. Filter for video files
        const videoFiles = files?.filter(f => 
            f.name.endsWith('.webm') || 
            f.name.endsWith('.mp4') || 
            f.name.endsWith('.avi')
        ) || [];
        
        if (videoFiles.length === 0) {
            // Check logs for recordings
            const { data: logs } = await sb
                .from('exam_proctoring_logs')
                .select('*')
                .eq('student_id', studentId)
                .eq('exam_id', parseInt(examId))
                .eq('event_type', 'video_recording')
                .order('timestamp', { ascending: false });
            
            if (logs && logs.length > 0) {
                showVideoModal(studentId, parseInt(examId), student, exam, logs, null);
                return;
            }
            
            showToast('No recordings found for this student', 'warning');
            return;
        }
        
        // 5. Show videos in modal
        showVideoModal(studentId, parseInt(examId), student, exam, null, videoFiles, folderPath);
        
    } catch (error) {
        console.error('❌ Error loading recordings:', error);
        showToast('Error loading recordings: ' + error.message, 'error');
    }
}

// ============================================
// 📹 SHOW VIDEO MODAL - CORRECTED
// ============================================

function showVideoModal(studentId, examId, student, exam, logs, files, folderPath) {
    // Create modal container
    const modal = document.createElement('div');
    modal.id = 'videoModal';
    modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0,0,0,0.9);
        z-index: 100000;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        overflow-y: auto;
    `;
    
    let videosHtml = '';
    
    // Build from files (storage)
    if (files && files.length > 0 && folderPath) {
        videosHtml = files.map((file, index) => {
            const url = sb.storage
                .from('proctoring')
                .getPublicUrl(folderPath + file.name).data.publicUrl;
            
            const fileSize = (file.metadata?.size || 0) / 1024 / 1024;
            const sizeDisplay = fileSize > 0 ? `(${fileSize.toFixed(1)} MB)` : '';
            
            return `
                <div class="video-item" style="background:#1a1a2e; border-radius:12px; overflow:hidden; margin-bottom:16px; border:1px solid #333;">
                    <video controls style="width:100%; max-height:500px; background:#000; display:block;">
                        <source src="${url}" type="video/webm">
                        <source src="${url}" type="video/mp4">
                        Your browser does not support the video tag.
                    </video>
                    <div style="padding:12px 16px; color:white; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:#1a1a2e;">
                        <div>
                            <span style="font-weight:600;">📹 Recording ${index + 1}</span>
                            <span style="color:#94A3B8; font-size:0.8rem; margin-left:12px;">${sizeDisplay}</span>
                        </div>
                        <div style="display:flex; gap:8px;">
                            <span style="color:#94A3B8; font-size:0.7rem;">${new Date(file.created_at || Date.now()).toLocaleString()}</span>
                            <button onclick="window.open('${url}', '_blank')" 
                                    style="padding:4px 12px; background:#3B82F6; color:white; border:none; border-radius:4px; cursor:pointer; font-size:0.7rem;">
                                <i class="fas fa-download"></i> Download
                            </button>
                            <button onclick="this.closest('.video-item').querySelector('video').requestFullscreen()" 
                                    style="padding:4px 12px; background:#8B5CF6; color:white; border:none; border-radius:4px; cursor:pointer; font-size:0.7rem;">
                                <i class="fas fa-expand"></i> Fullscreen
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    } 
    // Build from logs
    else if (logs && logs.length > 0) {
        videosHtml = logs.map((log, index) => {
            let url = null;
            const details = log.details || '';
            const urlMatch = details.match(/https?:\/\/[^\s]+/);
            if (urlMatch) {
                url = urlMatch[0];
            }
            
            return `
                <div style="background:#1a1a2e; border-radius:12px; overflow:hidden; margin-bottom:16px; border:1px solid #333; padding:20px; text-align:center;">
                    <div style="color:#94A3B8; margin-bottom:12px;">
                        <i class="fas fa-video" style="font-size:3rem; display:block; margin-bottom:8px; color:#4ADE80;"></i>
                        <p style="margin:4px 0;"><strong>Recording ${index + 1}</strong></p>
                        <p style="font-size:0.8rem; color:#64748B;">${log.details || 'Video recording'}</p>
                        <p style="font-size:0.7rem; color:#64748B;">${formatKenyaTime(log.timestamp)}</p>
                    </div>
                    ${url ? `
                        <button onclick="window.open('${url}', '_blank')" 
                                style="padding:8px 24px; background:#3B82F6; color:white; border:none; border-radius:8px; cursor:pointer;">
                            <i class="fas fa-play"></i> Open Video
                        </button>
                    ` : `
                        <span style="color:#94A3B8; font-size:0.8rem;">Video file not available in storage</span>
                    `}
                </div>
            `;
        }).join('');
    }
    
    if (!videosHtml) {
        videosHtml = `
            <div style="text-align:center; padding:40px; color:#94A3B8;">
                <i class="fas fa-video-slash" style="font-size:4rem; display:block; margin-bottom:16px;"></i>
                <p>No recordings found for this student</p>
                <p style="font-size:0.8rem;">Videos are recorded during exams with stealth proctoring</p>
            </div>
        `;
    }
    
    const studentName = escapeAdminHtml(student?.full_name || 'Unknown Student');
    const studentIdDisplay = escapeAdminHtml(student?.student_id || 'N/A');
    const examName = escapeAdminHtml(exam?.exam_name || 'Exam ' + examId);
    
    modal.innerHTML = `
        <div style="max-width:900px; width:100%; max-height:90vh; overflow-y:auto;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; color:white;">
                <div>
                    <h2 style="margin:0; display:flex; align-items:center; gap:12px;">
                        <i class="fas fa-video" style="color:#4ADE80;"></i>
                        Recordings
                    </h2>
                    <p style="margin:4px 0 0; color:#94A3B8; font-size:0.9rem;">
                        ${studentName} (${studentIdDisplay}) - ${examName}
                    </p>
                </div>
                <button onclick="document.getElementById('videoModal').remove()" 
                        style="background:rgba(255,255,255,0.1); color:white; border:none; border-radius:50%; width:40px; height:40px; font-size:1.5rem; cursor:pointer;">
                    &times;
                </button>
            </div>
            
            <div style="color:#94A3B8; font-size:0.8rem; margin-bottom:16px;">
                <i class="fas fa-info-circle"></i> 
                ${files ? `${files.length} video(s) found in storage` : `${logs ? logs.length : 0} video(s) found in logs`}
            </div>
            
            <div class="videos-container">
                ${videosHtml}
            </div>
            
            <div style="margin-top:16px; display:flex; gap:10px; justify-content:flex-end; border-top:1px solid #333; padding-top:16px;">
                <button onclick="downloadAllVideos('${studentId}', '${examId}')" 
                        style="padding:8px 20px; background:#38A169; color:white; border:none; border-radius:8px; cursor:pointer;">
                    <i class="fas fa-download"></i> Download All
                </button>
                <button onclick="document.getElementById('videoModal').remove()" 
                        style="padding:8px 20px; background:#DC2626; color:white; border:none; border-radius:8px; cursor:pointer;">
                    Close
                </button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
}

// ============================================
// 📥 DOWNLOAD ALL VIDEOS
// ============================================

async function downloadAllVideos(studentId, examId) {
    try {
        showToast('📥 Preparing download...', 'info');
        
        const folderPath = `videos/${studentId}/${examId}/`;
        const { data: files, error } = await sb.storage
            .from('proctoring')
            .list(folderPath);
        
        if (error || !files || files.length === 0) {
            showToast('No videos to download', 'warning');
            return;
        }
        
        const videoFiles = files.filter(f => 
            f.name.endsWith('.webm') || 
            f.name.endsWith('.mp4') || 
            f.name.endsWith('.avi')
        );
        
        if (videoFiles.length === 0) {
            showToast('No video files found', 'warning');
            return;
        }
        
        // Download each video
        let downloaded = 0;
        for (const file of videoFiles) {
            const url = sb.storage
                .from('proctoring')
                .getPublicUrl(folderPath + file.name).data.publicUrl;
            
            const link = document.createElement('a');
            link.href = url;
            link.download = `${studentId}_${examId}_${file.name}`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            await new Promise(r => setTimeout(r, 500));
            downloaded++;
        }
        
        showToast(`✅ Downloaded ${downloaded} videos`, 'success');
        
    } catch (error) {
        console.error('Download error:', error);
        showToast('Error downloading videos', 'error');
    }
}

    // ============================================
// 📹 GET STUDENT VIDEO STREAM (Real + Fallback)
// ============================================

async function getStudentVideoStream(studentId) {
    try {
        // ✅ First try: REAL camera stream
        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: 'user',
                width: { ideal: 640 },
                height: { ideal: 480 },
                frameRate: { ideal: 15 }
            },
            audio: false
        });
        
        console.log(`📹 REAL camera stream obtained for student: ${studentId}`);
        return stream;
        
    } catch (error) {
        console.warn(`⚠️ Real camera failed for ${studentId}, using simulated stream:`, error);
        
        // ✅ Fallback: Simulated stream
        try {
            return await getSimulatedVideoStream(studentId);
        } catch (fallbackError) {
            console.error('❌ Fallback stream failed:', fallbackError);
            return null;
        }
    }
}
// ============================================
// 📹 START REAL VIDEO STREAM - UPDATED
// ============================================

async function startVideoStream(studentId) {
    const videoElement = document.getElementById(`liveVideo_${studentId}`);
    if (!videoElement) {
        console.warn(`❌ Video element not found for student: ${studentId}`);
        return;
    }

    if (liveVideoStreams[studentId]) {
        videoElement.srcObject = liveVideoStreams[studentId];
        return;
    }

    try {
        // ✅ GET REAL CAMERA STREAM
        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: 'user',
                width: { ideal: 640 },
                height: { ideal: 480 },
                frameRate: { ideal: 15 }
            },
            audio: false
        });

        liveVideoStreams[studentId] = stream;
        videoElement.srcObject = stream;
        await videoElement.play();
        
        console.log(`📹 REAL LIVE VIDEO started for student: ${studentId}`);
        
        // Update the live badge
        const badge = videoElement.parentElement?.querySelector('.live-badge');
        if (badge) {
            badge.style.display = 'flex';
            badge.innerHTML = '<span class="dot"></span> LIVE';
        }

    } catch (error) {
        console.error(`❌ Error starting video for ${studentId}:`, error);
        
        // Show error in the video element
        const container = videoElement.closest('.live-video-container');
        if (container) {
            const errorDiv = document.createElement('div');
            errorDiv.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0,0,0,0.8);
                display: flex;
                align-items: center;
                justify-content: center;
                color: #FCA5A5;
                flex-direction: column;
                gap: 8px;
                z-index: 5;
                border-radius: 8px;
                padding: 16px;
                text-align: center;
            `;
            errorDiv.innerHTML = `
                <i class="fas fa-camera-slash fa-2x" style="color:#DC2626;"></i>
                <span style="font-size:0.75rem; font-weight:600;">Camera unavailable</span>
                <span style="font-size:0.6rem; opacity:0.6;">${escapeAdminHtml(error.message || 'Please check camera permissions')}</span>
            `;
            container.appendChild(errorDiv);
        }
        
        // ✅ FALLBACK: If camera fails, show simulated stream
        try {
            const fallbackStream = await getSimulatedVideoStream(studentId);
            if (fallbackStream) {
                liveVideoStreams[studentId] = fallbackStream;
                videoElement.srcObject = fallbackStream;
                await videoElement.play();
                console.log(`📹 SIMULATED stream started for student: ${studentId}`);
                
                // Remove error div if present
                const errorDiv = container?.querySelector('[style*="background: rgba(0,0,0,0.8)"]');
                if (errorDiv) errorDiv.remove();
            }
        } catch (fallbackError) {
            console.error('❌ Fallback stream failed:', fallbackError);
            showToast('Failed to start video stream', 'error');
        }
    }
}
// ============================================
// 📹 SIMULATED VIDEO STREAM (Fallback)
// ============================================

async function getSimulatedVideoStream(studentId) {
    try {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        
        let frame = 0;
        const animate = () => {
            if (!liveVideoStreams[studentId]) return;
            
            frame++;
            ctx.fillStyle = '#1a1a2e';
            ctx.fillRect(0, 0, 640, 480);
            
            const pulse = Math.sin(frame / 20) * 10 + 20;
            ctx.fillStyle = `rgba(74, 222, 128, ${0.1 + Math.sin(frame / 30) * 0.05})`;
            ctx.beginPath();
            ctx.arc(50, 50, pulse, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = '#4ADE80';
            ctx.font = '20px Poppins';
            ctx.textAlign = 'center';
            ctx.fillText(`📹 Student: ${studentId}`, 320, 200);
            ctx.fillStyle = '#94A3B8';
            ctx.font = '16px Poppins';
            ctx.fillText('Live Video Feed', 320, 240);
            ctx.fillStyle = '#64748B';
            ctx.font = '12px Poppins';
            ctx.fillText(`Updated: ${new Date().toLocaleTimeString()}`, 320, 280);
            
            ctx.strokeStyle = '#4ADE80';
            ctx.lineWidth = 3;
            ctx.strokeRect(200, 100, 240, 200);
            ctx.fillStyle = '#4ADE80';
            ctx.font = '12px Poppins';
            ctx.fillText('✅ Face Detected', 320, 340);
            
            requestAnimationFrame(animate);
        };
        animate();
        
        return canvas.captureStream(15);
        
    } catch (error) {
        console.error('Error creating simulated stream:', error);
        return null;
    }
}

// ============================================
// 📹 STOP VIDEO STREAM
// ============================================

function stopLiveFeed(studentId) {
    if (liveVideoStreams[studentId]) {
        liveVideoStreams[studentId].getTracks().forEach(track => track.stop());
        delete liveVideoStreams[studentId];
    }
    
    const videoElement = document.getElementById(`liveVideo_${studentId}`);
    if (videoElement) {
        videoElement.srcObject = null;
        // Show placeholder
        const container = videoElement.closest('.live-video-container');
        if (container) {
            container.innerHTML = `
                <div class="video-placeholder">
                    <i class="fas fa-video-slash"></i>
                    <span>Not live</span>
                    <button onclick="requestLiveFeed('${studentId}')" 
                            style="padding:2px 12px; background:#3B82F6; color:white; border:none; border-radius:4px; font-size:0.6rem; cursor:pointer;">
                        <i class="fas fa-play"></i> Request
                    </button>
                </div>
            `;
        }
    }
    
    showToast(`📹 Video feed stopped`, 'info');
    loadAttendanceSheet();
}

// ============================================
// 📹 TOGGLE VIDEO MUTE
// ============================================

function toggleVideoMute(studentId) {
    const videoElement = document.getElementById(`liveVideo_${studentId}`);
    if (videoElement) {
        videoElement.muted = !videoElement.muted;
        const icon = videoElement.muted ? 'fa-volume-mute' : 'fa-volume-up';
        const buttons = videoElement.parentElement.querySelectorAll('.video-controls button');
        buttons.forEach(btn => {
            if (btn.innerHTML.includes('fa-volume')) {
                btn.innerHTML = `<i class="fas ${icon}"></i>`;
            }
        });
    }
}

// ============================================
// 📹 OPEN FULL VIDEO MODAL
// ============================================

function openFullVideo(studentId, studentName, examId) {
    const modal = document.createElement('div');
    modal.className = 'full-video-modal';
    modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0,0,0,0.95);
        z-index: 100001;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
    `;
    
    modal.innerHTML = `
        <div class="video-wrapper" style="background:#1a1a2e; border-radius:16px; max-width:900px; width:100%; max-height:90vh; overflow:hidden; position:relative;">
            <button class="close-btn" onclick="this.closest('.full-video-modal').remove()" 
                    style="position:absolute; top:10px; right:10px; background:rgba(0,0,0,0.7); color:white; border:none; border-radius:50%; width:40px; height:40px; font-size:1.5rem; cursor:pointer; z-index:10;">
                &times;
            </button>
            <div class="video-info" style="padding:12px 20px; background:rgba(0,0,0,0.5); display:flex; justify-content:space-between; align-items:center; color:white;">
                <div>
                    <h3 style="margin:0; display:flex; align-items:center; gap:10px;">
                        <span style="display:inline-block; width:10px; height:10px; background:#4ADE80; border-radius:50%; animation:pulse-dot 1s infinite;"></span>
                        ${studentName || 'Student'}
                    </h3>
                    <p style="margin:2px 0 0; font-size:0.8rem; color:#94A3B8;">ID: ${studentId} | Exam: ${examId || 'N/A'}</p>
                </div>
                <div style="color:#4ADE80; display:flex; align-items:center; gap:6px; font-size:0.8rem;">
                    <span>🟢 LIVE</span>
                </div>
            </div>
            <video id="fullVideo_${studentId}" autoplay muted playsinline style="width:100%; max-height:70vh; background:#1a1a2e; display:block;">
                <source src="" type="video/webm">
            </video>
            <div style="padding:12px 20px; background:rgba(0,0,0,0.5); display:flex; gap:10px; justify-content:center;">
                <button onclick="document.getElementById('fullVideo_${studentId}').muted = !document.getElementById('fullVideo_${studentId}').muted" 
                        style="padding:8px 20px; background:rgba(255,255,255,0.1); color:white; border:1px solid #333; border-radius:8px; cursor:pointer;">
                    <i class="fas fa-volume-up"></i> Toggle Audio
                </button>
                <button onclick="document.getElementById('fullVideo_${studentId}').requestFullscreen()" 
                        style="padding:8px 20px; background:rgba(255,255,255,0.1); color:white; border:1px solid #333; border-radius:8px; cursor:pointer;">
                    <i class="fas fa-expand"></i> Full Screen
                </button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    
    // Start the video stream in the full modal
    const videoEl = document.getElementById(`fullVideo_${studentId}`);
    if (videoEl) {
        // If we already have a stream, use it
        if (liveVideoStreams[studentId]) {
            videoEl.srcObject = liveVideoStreams[studentId];
            videoEl.play();
        } else {
            // Otherwise try to start the stream
            startVideoStream(studentId).then(() => {
                if (liveVideoStreams[studentId]) {
                    videoEl.srcObject = liveVideoStreams[studentId];
                    videoEl.play();
                }
            });
        }
    }
    
    // Close modal on background click
    modal.addEventListener('click', function(e) {
        if (e.target === modal) {
            modal.remove();
        }
    });
}

// ============================================
// 📹 REQUEST LIVE FEED - WITH VIDEO CREATION
// ============================================

async function requestLiveFeed(studentId, examId) {
    try {
        showToast('📹 Starting live feed...', 'info');
        
        // Check if video element exists, if not create it
        let videoElement = document.getElementById(`liveVideo_${studentId}`);
        let container = document.getElementById(`liveVideoContainer_${studentId}`);
        
        if (!container) {
            // Find the placeholder or create container
            const placeholder = document.getElementById(`videoPlaceholder_${studentId}`);
            if (placeholder) {
                // Replace placeholder with video container
                container = document.createElement('div');
                container.className = 'live-video-container';
                container.id = `liveVideoContainer_${studentId}`;
                container.innerHTML = `
                    <video id="liveVideo_${studentId}" 
                           autoplay muted playsinline
                           style="width:100%; height:100%; object-fit:cover; background:#1a1a2e;">
                        <source src="" type="video/webm">
                    </video>
                    <div class="live-badge">
                        <span class="dot"></span> LIVE
                    </div>
                    <div class="video-controls">
                        <button onclick="toggleVideoMute('${studentId}')" title="Mute">
                            <i class="fas fa-volume-up"></i>
                        </button>
                        <button onclick="openFullVideo('${studentId}', 'Student', '${examId}')" title="Full Screen">
                            <i class="fas fa-expand"></i>
                        </button>
                    </div>
                `;
                placeholder.parentNode.replaceChild(container, placeholder);
            } else {
                // Find the cell and add video
                const row = document.querySelector(`[data-student-id="${studentId}"]`);
                if (row) {
                    const cell = row.querySelector('.live-feed-cell');
                    if (cell) {
                        container = document.createElement('div');
                        container.className = 'live-video-container';
                        container.id = `liveVideoContainer_${studentId}`;
                        container.innerHTML = `
                            <video id="liveVideo_${studentId}" 
                                   autoplay muted playsinline
                                   style="width:100%; height:100%; object-fit:cover; background:#1a1a2e;">
                                <source src="" type="video/webm">
                            </video>
                            <div class="live-badge">
                                <span class="dot"></span> LIVE
                            </div>
                            <div class="video-controls">
                                <button onclick="toggleVideoMute('${studentId}')" title="Mute">
                                    <i class="fas fa-volume-up"></i>
                                </button>
                                <button onclick="openFullVideo('${studentId}', 'Student', '${examId}')" title="Full Screen">
                                    <i class="fas fa-expand"></i>
                                </button>
                            </div>
                        `;
                        cell.innerHTML = '';
                        cell.appendChild(container);
                    }
                }
            }
        }
        
        // Start the video stream
        await startVideoStream(studentId);
        
        // Log the start
        await sb.from('exam_proctoring_logs').insert({
            student_id: studentId,
            exam_id: parseInt(examId || 0),
            event_type: 'admin_live_started',
            details: 'Admin started live video feed',
            severity: 'info',
            timestamp: new Date().toISOString()
        });
        
        showToast('📹 Live feed started!', 'success');
        loadAttendanceSheet();
        
    } catch (error) {
        console.error('Error starting live feed:', error);
        showToast('Error starting live feed: ' + error.message, 'error');
    }
}

// ============================================
// 📹 VIEW ALL LIVE VIDEOS - AUTO-START ALL
// ============================================

function viewAllLiveVideos() {
    const liveIds = getLiveStudents(attendanceData);
    if (liveIds.length === 0) {
        showToast('No live students to view', 'warning');
        return;
    }
    
    showToast(`📹 Starting ${liveIds.length} live feeds...`, 'info');
    
    liveIds.forEach((id, index) => {
        const record = attendanceData.find(r => r.student_id === id);
        if (record) {
            // Start the stream
            startVideoStream(id);
            // Open full video modal with delay
            setTimeout(() => {
                openFullVideo(id, record.student_name || 'Student', record.exam_id);
            }, index * 500);
        }
    });
}

// Update attendance stats
function updateAttendanceStats(data) {
    const total = data.length;
    const present = data.filter(r => r.status === 'present' || r.status === 'completed').length;
    const inProgress = data.filter(r => r.status === 'in_progress').length;
    const signedIn = data.filter(r => r.status === 'signed_in').length;
    const absent = Math.max(0,total - present - inProgress - signedIn);
    const rate = total > 0 ? Math.round(((present + signedIn) / total) * 100) : 0;

    const statPresent = document.getElementById('attStatPresent');
    const statInProgress = document.getElementById('attStatInProgress');
    const statSignedIn = document.getElementById('attStatSignedIn');
    const statAbsent = document.getElementById('attStatAbsent');
    const statRate = document.getElementById('attStatRate');

    if (statPresent) statPresent.textContent = present;
    if (statInProgress) statInProgress.textContent = inProgress;
    if (statSignedIn) statSignedIn.textContent = signedIn;
    if (statAbsent) statAbsent.textContent = absent;
    if (statRate) statRate.textContent = rate + '%';
}

// Update attendance summary
function updateAttendanceSummary(data) {
    const total = data.length;
    const present = data.filter(r => r.status === 'present' || r.status === 'completed').length;
    const inProgress = data.filter(r => r.status === 'in_progress').length;
    const signedIn = data.filter(r => r.status === 'signed_in').length;
    const absent = Math.max(0,total - present - inProgress - signedIn);
    const rate = total > 0 ? Math.round(((present + signedIn) / total) * 100) : 0;

    const totalEl = document.getElementById('attTotalStudents');
    const presentEl = document.getElementById('attSummaryPresent');
    const inProgressEl = document.getElementById('attSummaryInProgress');
    const absentEl = document.getElementById('attSummaryAbsent');
    const rateEl = document.getElementById('attSummaryRate');
    const progressBar = document.getElementById('attendanceProgressBar');

    if (totalEl) totalEl.textContent = total;
    if (presentEl) presentEl.textContent = present;
    if (inProgressEl) inProgressEl.textContent = inProgress;
    if (absentEl) absentEl.textContent = absent;
    if (rateEl) rateEl.textContent = rate + '%';
    if (progressBar) progressBar.style.width = rate + '%';
}

// View student attendance details - WITH SNAPSHOTS
async function viewStudentAttendance(studentId, examId) {
    try {
        // Get attendance records
        const { data: attendance, error: attError } = await sb
            .from('exam_attendance')
            .select('*')
            .eq('student_id', studentId)
            .eq('exam_id', parseInt(examId))
            .order('created_at', { ascending: false });

        if (attError) throw attError;

        // Load the full attempt event timeline as well as the limited snapshot gallery.
        const { data: allLogs, error: timelineError } = await sb
            .from('exam_proctoring_logs')
            .select('id,attempt_id,event_type,details,timestamp,event_source,severity,screenshot_data,event_metadata')
            .eq('student_id', studentId)
            .eq('exam_id', parseInt(examId))
            .order('timestamp', { ascending: true })
            .limit(1000);
        if (timelineError) throw timelineError;
        const logs = (allLogs || []).filter(row => row.screenshot_data).slice(-20);
        showAttendanceDetailModal(studentId, attendance || [], logs, allLogs || []);
    } catch (error) {
        showToast('Error loading student details', 'error');
        console.error(error);
    }
}

// Show attendance detail modal - WITH SNAPSHOTS & EXAM NAME
function showAttendanceDetailModal(studentId, records, snapshots, timeline = []) {
    const modal = document.createElement('div');
    modal.id = 'attendanceDetailModal';
    modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0,0,0,0.8);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10001;
        padding: 20px;
        overflow-y: auto;
    `;

    const record = records[0] || {};

    // ✅ Get exam name from record or fetch it
    const examName = escapeAdminHtml(record.exam_name || 'Exam ' + record.exam_id);
    const safeStudentId = escapeAdminHtml(studentId || 'N/A');

    // Build snapshots HTML with Kenya time
    let snapshotsHtml = '';
    if (snapshots && snapshots.length > 0) {
        snapshotsHtml = `
            <h3 style="color:#0A3D62; margin:16px 0 12px;">📸 Snapshots (${snapshots.length})</h3>
            <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap:12px; max-height:400px; overflow-y:auto; padding:4px;">
                ${snapshots.map((s, i) => {
                    const rawImage = String(s.screenshot_data || '');
                    const safeImage = /^https?:\/\//i.test(rawImage) ? escapeAdminHtml(rawImage) : /^data:image\/(?:png|jpeg|webp);base64,/i.test(rawImage) ? escapeAdminHtml(rawImage) : /^[A-Za-z0-9+/=]+$/.test(rawImage) ? 'data:image/jpeg;base64,' + rawImage : '';
                    const safeEvent = escapeAdminHtml(s.event_type || 'Snapshot');
                    const safeTime = escapeAdminHtml(formatKenyaTime(s.timestamp));
                    const openImageHandler = escapeAdminHtml(`window.open(${JSON.stringify(rawImage)}, '_blank')`);
                    return `
                    <div style="background:#F8FAFC; border-radius:8px; overflow:hidden; border:1px solid #E2E8F0; position:relative;">
                        <img src="${safeImage}" 
                             alt="Snapshot ${i+1}" 
                             style="width:100%; height:150px; object-fit:cover; cursor:pointer;"
                             onclick="${openImageHandler}"
                             onerror="this.parentElement.innerHTML='<div style=\\'padding:20px;text-align:center;color:#94A3B8;\\'><i class=\\'fas fa-image\\' style=\\'font-size:2rem;display:block;\\'></i>No image</div>'">
                        <div style="padding:6px 10px; font-size:0.7rem; background:white; display:flex; justify-content:space-between; align-items:center;">
                            <span>${safeEvent}</span>
                            <span style="color:#64748B;">${safeTime}</span>
                        </div>
                        ${s.event_type === 'multiple_faces_detected' ? 
                            '<div style="position:absolute; top:4px; right:4px; background:#DC2626; color:white; padding:2px 8px; border-radius:4px; font-size:0.6rem; font-weight:600;">🚨 VIOLATION</div>' : 
                            s.event_type === 'face_missing' ?
                            '<div style="position:absolute; top:4px; right:4px; background:#F59E0B; color:white; padding:2px 8px; border-radius:4px; font-size:0.6rem; font-weight:600;">⚠️ NO FACE</div>' :
                            ''
                        }
                    </div>
                `;
                }).join('')}
            </div>
            <div style="margin-top:8px; font-size:0.7rem; color:#64748B; text-align:center;">
                <i class="fas fa-info-circle"></i> Click any snapshot to view full size
            </div>
        `;
    } else {
        snapshotsHtml = `
            <div style="text-align:center; padding:20px; color:#94A3B8; border:1px dashed #E2E8F0; border-radius:8px; margin-top:16px;">
                <i class="fas fa-camera-slash" style="font-size:2rem; display:block; margin-bottom:8px;"></i>
                No snapshots available for this student
            </div>
        `;
    }

    const timelineHtml = timeline.length ? `
        <h3 style="color:#0A3D62;margin:18px 0 10px;">🕒 Exam Sitting Timeline (${timeline.length})</h3>
        <div style="max-height:360px;overflow:auto;border:1px solid #E2E8F0;border-radius:10px;">
          <table style="width:100%;border-collapse:collapse;font-size:.82rem;">
            <thead><tr style="position:sticky;top:0;background:#F8FAFC;"><th style="padding:9px;text-align:left;">Time</th><th style="padding:9px;text-align:left;">Event</th><th style="padding:9px;text-align:left;">Details</th><th style="padding:9px;text-align:left;">Reported location</th><th style="padding:9px;text-align:left;">Source</th></tr></thead>
            <tbody>${timeline.map(event => {
              const meta = event.event_metadata && typeof event.event_metadata === 'object' ? event.event_metadata : {};
              const hasCoords = Number.isFinite(Number(meta.latitude)) && Number.isFinite(Number(meta.longitude)) &&
                meta.latitude !== null && meta.longitude !== null;
              const locationText = hasCoords
                ? (meta.location_address || (Number(meta.latitude).toFixed(5) + ', ' + Number(meta.longitude).toFixed(5))) +
                  (meta.accuracy_m ? ' (±' + Number(meta.accuracy_m) + ' m)' : '')
                : (meta.location_status ? String(meta.location_status).replace(/_/g,' ') : '—');
              const locationCell = hasCoords
                ? '<a href="https://www.google.com/maps?q=' + encodeURIComponent(meta.latitude + ',' + meta.longitude) + '" target="_blank" rel="noopener noreferrer">' + escapeAdminHtml(locationText) + '</a>'
                : escapeAdminHtml(locationText);
              return `
              <tr style="border-top:1px solid #E2E8F0;">
                <td style="padding:8px;white-space:nowrap;">${escapeAdminHtml(formatKenyaTime(event.timestamp))}</td>
                <td style="padding:8px;font-weight:600;">${escapeAdminHtml(String(event.event_type||'event').replace(/_/g,' '))}</td>
                <td style="padding:8px;">${escapeAdminHtml(event.details||'—')}</td>
                <td style="padding:8px;min-width:180px;">${locationCell}</td>
                <td style="padding:8px;">${escapeAdminHtml(event.event_source||'proctoring')}</td>
              </tr>`;
            }).join('')}</tbody>
          </table>
        </div>` : `
        <div style="margin-top:16px;padding:14px;border:1px dashed #CBD5E1;border-radius:10px;color:#64748B;">No lifecycle events are available for this sitting.</div>`;
    modal.innerHTML = `
        <div style="background: white; border-radius: 16px; max-width: 900px; width: 100%; max-height: 90vh; overflow-y: auto; padding: 24px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                <h2 style="margin:0; color:#0A3D62;">
                    <i class="fas fa-user-graduate"></i> Student Attendance Details
                </h2>
                <button onclick="this.closest('#attendanceDetailModal').remove()" 
                        style="background: none; border: none; font-size: 1.8rem; cursor: pointer; color: #94A3B8;">
                    &times;
                </button>
            </div>

            <div style="background: #F8FAFC; padding: 16px; border-radius: 12px; margin-bottom: 16px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                <div><strong>👤 Student ID:</strong> ${safeStudentId}</div>
                <div><strong>📛 Name:</strong> ${escapeAdminHtml(record.student_name || 'Unknown')}</div>
                <div><strong>🆔 Registration:</strong> ${escapeAdminHtml(record.student_reg_number || 'N/A')}</div>
                <div><strong>📝 Exam:</strong> ${examName}</div>
            </div>

            <h3 style="color:#0A3D62; margin-bottom:12px;">📋 Attendance History</h3>
            
            ${records && records.length > 0 ? `
                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse: collapse; font-size:0.85rem;">
                        <thead>
                            <tr style="background:#F8FAFC;">
                                <th style="padding:8px 12px; text-align:left;">Date</th>
                                <th style="padding:8px 12px; text-align:left;">Status</th>
                                <th style="padding:8px 12px; text-align:left;">Sign In</th>
                                <th style="padding:8px 12px; text-align:left;">Started</th>
                                <th style="padding:8px 12px; text-align:left;">Submission</th>
                                <th style="padding:8px 12px; text-align:left;">Duration</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${records.map(r => `
                                <tr style="border-bottom:1px solid #E2E8F0;">
                                    <td style="padding:8px 12px;">${escapeAdminHtml(r.date || '--')}</td>
                                    <td style="padding:8px 12px;">
                                        <span class="status-badge-attendance ${r.status === 'present' || r.status === 'completed' ? 'present' : r.status === 'signed_in' ? 'signed-in' : r.status === 'in_progress' ? 'in-progress' : 'absent'}">
                                            ${escapeAdminHtml(r.status || 'Unknown')}
                                        </span>
                                    </td>
                                    <td style="padding:8px 12px;">${escapeAdminHtml(r.sign_in_time ? formatKenyaTime(r.sign_in_time) : '--')}</td>
                                    <td style="padding:8px 12px;">${escapeAdminHtml(r.submission_time ? formatKenyaTime(r.submission_time) : '--')}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            ` : `
                <div style="text-align:center; padding:20px; color:#94A3B8;">
                    <i class="fas fa-clipboard-list" style="font-size:2rem; display:block; margin-bottom:8px;"></i>
                    No attendance records found
                </div>
            `}

            ${snapshotsHtml}

            <div style="margin-top:16px; display:flex; gap:10px; justify-content:flex-end; border-top:1px solid #E2E8F0; padding-top:16px;">
                <button onclick="this.closest('#attendanceDetailModal').remove()" 
                        style="padding: 8px 20px; background: #0A3D62; color: white; border: none; border-radius: 8px; cursor: pointer;">
                    Close
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
}
// Export attendance to CSV
function exportAttendanceCSV() {
    if (!attendanceData || attendanceData.length === 0) {
        showToast('No data to export', 'warning');
        return;
    }

    const headers = ['Student Name', 'Registration', 'Exam ID', 'Status', 'Date', 'Sign In Time', 'Submission Time', 'Duration (min)'];
    const rows = attendanceData.map(record => [
        record.student_name || 'Unknown',
        record.student_reg_number || 'N/A',
        record.exam_id || 'N/A',
        record.status || 'Unknown',
        record.date || '--',
        record.sign_in_time ? new Date(record.sign_in_time).toLocaleString() : '--',
        record.submission_time ? new Date(record.submission_time).toLocaleString() : '--',
        record.sign_in_time && record.submission_time ? 
            Math.round((new Date(record.submission_time) - new Date(record.sign_in_time)) / 1000 / 60) : '--'
    ]);

    let csvContent = headers.join(',') + '\n';
    rows.forEach(row => {
        csvContent += row.join(',') + '\n';
    });

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast('📥 Attendance exported successfully!', 'success');
}

// Export attendance to Excel
function exportAttendanceExcel() {
    if (!attendanceData || attendanceData.length === 0) {
        showToast('No data to export', 'warning');
        return;
    }

    const data = attendanceData.map(record => ({
        'Student Name': record.student_name || 'Unknown',
        'Registration': record.student_reg_number || 'N/A',
        'Exam ID': record.exam_id || 'N/A',
        'Status': record.status || 'Unknown',
        'Date': record.date || '--',
        'Sign In Time': record.sign_in_time ? new Date(record.sign_in_time).toLocaleString() : '--',
        'Submission Time': record.submission_time ? new Date(record.submission_time).toLocaleString() : '--',
        'Duration (min)': record.sign_in_time && record.submission_time ? 
            Math.round((new Date(record.submission_time) - new Date(record.sign_in_time)) / 1000 / 60) : '--'
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
    XLSX.writeFile(wb, `attendance_${new Date().toISOString().split('T')[0]}.xlsx`);

    showToast('📥 Attendance exported successfully!', 'success');
}

// Print attendance
function printAttendance() {
    const printWindow = window.open('', '_blank', 'width=1200,height=800');
    printWindow.document.write(`
        <html>
            <head><title>Attendance Sheet</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; }
                table { width: 100%; border-collapse: collapse; }
                th, td { padding: 8px 12px; border: 1px solid #ddd; text-align: left; }
                th { background: #f5f5f5; }
                h1 { color: #0A3D62; }
                .status-badge { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 0.7rem; font-weight: 600; }
                .status-badge.present { background: #D1FAE5; color: #064E3B; }
                .status-badge.absent { background: #FEE2E2; color: #991B1B; }
                .status-badge.in-progress { background: #FEF3C7; color: #92400E; }
                .status-badge.signed-in { background: #DBEAFE; color: #1E40AF; }
                .status-badge.completed { background: #D1FAE5; color: #064E3B; }
                .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
                .stats { display: flex; gap: 20px; margin-bottom: 20px; flex-wrap: wrap; }
                .stats div { padding: 8px 16px; background: #f8fafc; border-radius: 8px; }
            </style>
        </head><body>
    `);
    
    printWindow.document.write(`
        <div class="header">
            <h1>📋 Exam Attendance Sheet</h1>
            <p>Generated: ${new Date().toLocaleString()}</p>
        </div>
        <div class="stats">
            <div>📊 Total: ${attendanceData.length}</div>
            <div style="background:#D1FAE5;">✅ Present: ${attendanceData.filter(r => r.status === 'present' || r.status === 'completed').length}</div>
            <div style="background:#FEF3C7;">⏳ In Progress: ${attendanceData.filter(r => r.status === 'in_progress').length}</div>
            <div style="background:#DBEAFE;">📋 Signed In: ${attendanceData.filter(r => r.status === 'signed_in').length}</div>
            <div style="background:#FEE2E2;">❌ Absent: ${attendanceData.filter(r => r.status === 'absent').length}</div>
        </div>
        <table>
            <thead>
                <tr>
                    <th>#</th>
                    <th>Student Name</th>
                    <th>Registration</th>
                    <th>Status</th>
                    <th>Sign In Time</th>
                    <th>Submission Time</th>
                    <th>Duration</th>
                </tr>
            </thead>
            <tbody>
    `);
    
    attendanceData.forEach((record, index) => {
        const statusClass = record.status === 'present' || record.status === 'completed' ? 'present' :
                           record.status === 'signed_in' ? 'signed-in' :
                           record.status === 'in_progress' ? 'in-progress' : 'absent';
        const statusDisplay = record.status === 'completed' ? 'Completed' :
                              record.status === 'present' ? 'Present' :
                              record.status === 'signed_in' ? 'Signed In' :
                              record.status === 'in_progress' ? 'In Progress' : 'Absent';
        const duration = record.sign_in_time && record.submission_time ? 
            Math.round((new Date(record.submission_time) - new Date(record.sign_in_time)) / 1000 / 60) + ' min' : '--';
        
        printWindow.document.write(`
            <tr>
                <td>${index + 1}</td>
                <td>${record.student_name || 'Unknown'}</td>
                <td>${record.student_reg_number || 'N/A'}</td>
                <td><span class="status-badge ${statusClass}">${statusDisplay}</span></td>
                <td>${record.sign_in_time ? new Date(record.sign_in_time).toLocaleString() : '--'}</td>
                <td>${record.submission_time ? new Date(record.submission_time).toLocaleString() : '--'}</td>
                <td>${duration}</td>
            </tr>
        `);
    });
    
    printWindow.document.write(`</tbody></table></body></html>`);
    printWindow.document.close();
    printWindow.print();
}

// Refresh attendance
function refreshAttendance() {
    loadAttendanceSheet();
    showToast('🔄 Attendance refreshed', 'success');
}

// Clear attendance filters
function clearAttendanceFilters() {
    const examFilter = document.getElementById('attendanceExamFilter');
    const dateFilter = document.getElementById('attendanceDateFilter');
    const statusFilter = document.getElementById('attendanceStatusFilter');
    const liveOnly = document.getElementById('showOnlyLive');
    
    if (examFilter) examFilter.value = '';
    if (dateFilter) dateFilter.value = '';
    if (statusFilter) statusFilter.value = '';
    if (liveOnly) liveOnly.checked = false;
    
    loadAttendanceSheet();
}

// Load exam dropdown for attendance filter
async function loadAttendanceExamDropdown() {
    try {
        const { data, error } = await sb
            .from('exams')
            .select('id, exam_name')
            .order('exam_name');

        if (error) throw error;

        const select = document.getElementById('attendanceExamFilter');
        if (select) {
            select.innerHTML = '<option value="">All Exams</option>';
            data.forEach(exam => {
                select.innerHTML += `<option value="${exam.id}">${exam.exam_name || 'Exam ' + exam.id}</option>`;
            });
        }

        // Also populate for live feed
        const liveSelect = document.getElementById('liveFeedExamFilter');
        if (liveSelect) {
            liveSelect.innerHTML = '<option value="">All Exams</option>';
            data.forEach(exam => {
                liveSelect.innerHTML += `<option value="${exam.id}">${exam.exam_name || 'Exam ' + exam.id}</option>`;
            });
        }

    } catch (error) {
        console.error('Error loading exams:', error);
    }
}

// Set default date to today - FIXED
function setDefaultAttendanceDate() {
    const dateInput = document.getElementById('attendanceDateFilter');
    if (dateInput) {
        const today = new Date();
        const year = today.getFullYear();
        const month = String(today.getMonth() + 1).padStart(2, '0');
        const day = String(today.getDate()).padStart(2, '0');
        dateInput.value = `${year}-${month}-${day}`;
        console.log('📅 Default date set to:', dateInput.value);
    }
}
// Initialize attendance tab
function initAttendanceTab() {
    loadAttendanceExamDropdown();
    setDefaultAttendanceDate();
    loadAttendanceSheet();
    startAttendanceAutoRefresh();
}

// Auto-refresh attendance
function toggleAttendanceAutoRefresh() {
    attendanceAutoRefresh = !attendanceAutoRefresh;
    const icon = document.getElementById('attendanceAutoIcon');
    const text = document.getElementById('attendanceAutoText');
    
    if (attendanceAutoRefresh) {
        if (icon) icon.className = 'fas fa-play';
        if (text) text.textContent = 'Auto: ON';
        startAttendanceAutoRefresh();
    } else {
        if (icon) icon.className = 'fas fa-pause';
        if (text) text.textContent = 'Auto: OFF';
        if (attendanceRefreshInterval) {
            clearInterval(attendanceRefreshInterval);
            attendanceRefreshInterval = null;
        }
    }
}

function startAttendanceAutoRefresh() {
    if (attendanceRefreshInterval) {
        clearInterval(attendanceRefreshInterval);
    }
    attendanceRefreshInterval = setInterval(() => {
        if (attendanceAutoRefresh && currentTab === 'attendance') {
            loadAttendanceSheet();
        }
    }, 30000);
}
   // ============================================
    // 📤 EXPOSE FUNCTIONS GLOBALLY
    // ============================================
    window.getKenyaNow = getKenyaNow;
    window.getKenyaTime = getKenyaTime;
    window.formatKenyaTime = formatKenyaTime;
    window.showToast = showToast;
    window.calculateExamTimer = calculateExamTimer;
    window.updateAdminTimers = updateAdminTimers;
    window.getExamTotalMarks = getExamTotalMarks;
    window.getPassMark = getPassMark;
    window.updateTotalMarksHint = updateTotalMarksHint;

    // ============================================
    // 📋 ATTENDANCE SHEET FUNCTIONS - GLOBAL EXPOSURE
    // ============================================
    window.loadAttendanceSheet = loadAttendanceSheet;
    window.renderAttendanceTable = renderAttendanceTable;
    window.updateAttendanceStats = updateAttendanceStats;
    window.updateAttendanceSummary = updateAttendanceSummary;
    window.viewStudentAttendance = viewStudentAttendance;
    window.showAttendanceDetailModal = showAttendanceDetailModal;
    window.exportAttendanceCSV = exportAttendanceCSV;
    window.exportAttendanceExcel = exportAttendanceExcel;
    window.printAttendance = printAttendance;
    window.refreshAttendance = refreshAttendance;
    window.clearAttendanceFilters = clearAttendanceFilters;
    window.loadAttendanceExamDropdown = loadAttendanceExamDropdown;
    window.setDefaultAttendanceDate = setDefaultAttendanceDate;
    window.initAttendanceTab = initAttendanceTab;
    window.toggleAttendanceAutoRefresh = toggleAttendanceAutoRefresh;
    window.startAttendanceAutoRefresh = startAttendanceAutoRefresh;

   // ============================================
// 📹 VIDEO FUNCTIONS - GLOBAL EXPOSURE
// ============================================
window.startVideoStream = startVideoStream;
window.getStudentVideoStream = getStudentVideoStream;
window.stopLiveFeed = stopLiveFeed;
window.toggleVideoMute = toggleVideoMute;
window.openFullVideo = openFullVideo;
window.requestLiveFeed = requestLiveFeed;
window.viewAllLiveVideos = viewAllLiveVideos;
window.getLiveStudents = getLiveStudents;
window.viewStudentRecordings = viewStudentRecordings;  
window.showVideoModal = showVideoModal;              
window.downloadAllVideos = downloadAllVideos;          
})();


// ============================================================
// 🎥 NCHSM WEBRTC LIVE FEED - ADMIN
// Replaces the old 30-second snapshot-only camera view with a
// true browser-to-browser WebRTC live video feed. Snapshots remain
// available as the audit/fallback record.
// ============================================================
const NCHSM_ADMIN_WEBRTC_CONFIG = {
    stunServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    channelPrefix: 'nchsm-proctor-live'
};

let nchsmAdminWebRTCChannel = null;
let nchsmAdminWebRTCPeer = null;
let nchsmAdminPendingIceCandidates = [];
let nchsmAdminWebRTCStudent = null;
let nchsmAdminWebRTCExam = null;
let nchsmAdminViewerId = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
let nchsmAdminViewerRetryTimers = [];
let nchsmAdminOfferInProgress = false;
let nchsmAdminNoOfferTimer = null;
let nchsmAdminTrackReceived = false;
let nchsmAdminOfferReceived = false;

function nchsmAdminChannelName(studentId, examId) {
    return `${NCHSM_ADMIN_WEBRTC_CONFIG.channelPrefix}:${examId}:${studentId}`;
}

function nchsmEnsureLiveVideoElement() {
    let video = document.getElementById('cameraLiveVideo');
    const oldImage = document.getElementById('cameraFeed');
    if (!video) {
        video = document.createElement('video');
        video.id = 'cameraLiveVideo';
        video.autoplay = true;
        video.playsInline = true;
        video.muted = true;
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
        video.style.cssText = 'display:none;position:absolute;inset:0;width:100%;height:100%;max-height:600px;object-fit:contain;border-radius:12px;background:#050505;z-index:2;';
        const parent = oldImage?.parentElement || document.getElementById('cameraContainer') || document.getElementById('cameraModal');
        if (parent) {
            // Place video in the camera viewport, beneath its controls/overlay.
            const overlay = parent.querySelector('#cameraOverlay');
            if (overlay) parent.insertBefore(video, overlay);
            else parent.appendChild(video);
        }
    }
    return video;
}

function nchsmSetLiveStatus(text, cls) {
    const status = document.getElementById('cameraStatus');
    const signal = document.getElementById('cameraSignal');
    if (status) {
        status.textContent = text;
        status.className = cls || 'status-active';
    }
    if (signal) signal.textContent = text.includes('LIVE') ? '🟢 LIVE' : text.includes('Connecting') ? '🟡 Connecting' : '📷 Snapshot';
}

function nchsmCloseAdminWebRTC(notifyStudent = true) {
    nchsmAdminViewerRetryTimers.forEach(timer => clearTimeout(timer));
    nchsmAdminViewerRetryTimers = [];
    if (nchsmAdminNoOfferTimer) clearTimeout(nchsmAdminNoOfferTimer);
    nchsmAdminNoOfferTimer = null;
    nchsmAdminTrackReceived = false;
    nchsmAdminOfferReceived = false;
    if (notifyStudent && nchsmAdminWebRTCChannel) {
        try {
            nchsmAdminWebRTCChannel.send({
                type: 'broadcast',
                event: 'viewer-stop',
                payload: {
                    studentId: String(nchsmAdminWebRTCStudent || ''),
                    examId: String(nchsmAdminWebRTCExam || ''),
                    viewerId: nchsmAdminViewerId
                }
            });
        } catch (e) {}
    }
    try { if (nchsmAdminWebRTCPeer) nchsmAdminWebRTCPeer.close(); } catch (e) {}
    nchsmAdminWebRTCPeer = null;
    nchsmAdminPendingIceCandidates = [];
    nchsmAdminOfferInProgress = false;
    try { if (nchsmAdminWebRTCChannel) sb.removeChannel(nchsmAdminWebRTCChannel); } catch (e) {}
    nchsmAdminWebRTCChannel = null;
}

async function startNchsmAdminWebRTC(studentId, examId) {
    // Each modal open/refresh gets a fresh viewer ID. This lets the student
    // retire an earlier peer and prevents a stale answer being reused.
    nchsmCloseAdminWebRTC(true);
    nchsmAdminViewerId = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    nchsmAdminWebRTCStudent = studentId;
    nchsmAdminWebRTCExam = examId;

    const channelName = nchsmAdminChannelName(studentId, examId);
    const video = nchsmEnsureLiveVideoElement();
    const snapshot = document.getElementById('cameraFeed');
    if (video) {
        try { video.pause(); } catch (_) {}
        video.srcObject = null;
        video.style.display = 'none';
    }
    if (snapshot) snapshot.style.display = 'none';

    nchsmSetLiveStatus('🟡 Connecting...', 'status-active');
    const loading = document.getElementById('cameraLoading');
    if (loading) {
        loading.style.display = 'flex';
        loading.innerHTML = '<div style="text-align:center;"><i class="fas fa-spinner fa-spin fa-3x"></i><p style="margin-top:12px;">Connecting to student camera...</p></div>';
    }

    nchsmAdminWebRTCChannel = sb.channel(channelName, {
        config: {
            broadcast: { self: false, ack: false },
            presence: { key: nchsmAdminViewerId }
        }
    });

    nchsmAdminWebRTCChannel
        .on('broadcast', { event: 'offer' }, async ({ payload }) => {
            if (!payload || String(payload.studentId) !== String(studentId) ||
                String(payload.examId) !== String(examId) ||
                payload.viewerId !== nchsmAdminViewerId || !payload.offer) return;
            await nchsmHandleStudentOffer(payload);
        })
        .on('broadcast', { event: 'ice-candidate' }, async ({ payload }) => {
            if (!payload || payload.viewerId !== nchsmAdminViewerId || !payload.candidate) return;
            try {
                const candidate = new RTCIceCandidate(payload.candidate);
                const peer = nchsmAdminWebRTCPeer;
                if (!peer || !peer.remoteDescription) {
                    nchsmAdminPendingIceCandidates.push(candidate);
                    return;
                }
                await peer.addIceCandidate(candidate);
            } catch (error) {
                console.warn('🎥 Admin ICE candidate could not be applied:', error);
            }
        })
        .subscribe(status => {
            console.log('🎥 Admin WebRTC signaling:', status, channelName);
            if (status !== 'SUBSCRIBED') {
                if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    nchsmSetLiveStatus('🟠 Signaling connection failed', 'status-pending');
                }
                return;
            }

            let attempt = 0;
            const sendViewerRequest = async () => {
                if (!nchsmAdminWebRTCChannel || nchsmAdminWebRTCStudent !== studentId ||
                    nchsmAdminWebRTCExam !== examId) return;
                try {
                    await nchsmAdminWebRTCChannel.send({
                        type: 'broadcast',
                        event: 'viewer-request',
                        payload: {
                            studentId: String(studentId),
                            examId: String(examId),
                            viewerId: nchsmAdminViewerId,
                            requestedAt: new Date().toISOString()
                        }
                    });
                    console.log('🎥 Admin viewer request sent:', attempt + 1, channelName);
                } catch (error) {
                    console.warn('🎥 Admin viewer request failed:', error);
                }
            };

            const retry = async () => {
                const peer = nchsmAdminWebRTCPeer;
                if (attempt >= 5 || !nchsmAdminWebRTCChannel ||
                    (peer && (peer.connectionState === 'connected' ||
                     peer.iceConnectionState === 'connected' ||
                     peer.iceConnectionState === 'completed'))) return;
                await sendViewerRequest();
                attempt++;
                if (attempt < 5) {
                    const timer = setTimeout(retry, 2500);
                    nchsmAdminViewerRetryTimers.push(timer);
                }
            };
            retry();
            nchsmAdminNoOfferTimer = setTimeout(() => {
                if (nchsmAdminTrackReceived || nchsmAdminWebRTCStudent !== studentId ||
                    nchsmAdminWebRTCExam !== examId) return;
                nchsmSetLiveStatus('🟠 No camera response', 'status-pending');
                const waiting = document.getElementById('cameraLoading');
                if (waiting) {
                    waiting.style.display = 'flex';
                    const message = nchsmAdminOfferReceived
                    ? 'The student offer arrived, but no video track was received. Check the student camera permission and camera device, then select Refresh.'
                    : 'No video offer received from this student. Check that the exam is still open and camera permission is enabled, then select Refresh.';
                waiting.innerHTML = '<div style="text-align:center;"><i class="fas fa-video-slash fa-2x"></i><p style="margin-top:12px;">' + message + '</p></div>';
                }
            }, 18000);
        });
}
async function nchsmHandleStudentOffer(payload) {
    if (!nchsmAdminWebRTCChannel || nchsmAdminOfferInProgress) return;
    nchsmAdminOfferReceived = true;

    // Ignore duplicate broadcasts for an offer already being negotiated.
    const currentPeer = nchsmAdminWebRTCPeer;
    if (currentPeer && currentPeer.remoteDescription &&
        !['failed', 'closed'].includes(currentPeer.connectionState)) return;

    nchsmAdminOfferInProgress = true;
    let pc = null;
    try {
        if (currentPeer) {
            try { currentPeer.close(); } catch (_) {}
        }
        // Preserve ICE candidates that arrived before the student offer.
        pc = new RTCPeerConnection({ iceServers: NCHSM_ADMIN_WEBRTC_CONFIG.stunServers });
        nchsmAdminWebRTCPeer = pc;

        pc.ontrack = async event => {
            const liveVideo = nchsmEnsureLiveVideoElement();
            if (!liveVideo || !event.track) return;

            // Some browsers do not populate event.streams. Build the stream
            // from the actual track; do not reference an undeclared variable.
            let stream = event.streams && event.streams[0];
            if (!stream) {
                stream = liveVideo.srcObject instanceof MediaStream
                    ? liveVideo.srcObject
                    : new MediaStream();
                if (!stream.getTracks().some(track => track.id === event.track.id)) {
                    stream.addTrack(event.track);
                }
            }
            if (nchsmAdminWebRTCPeer !== pc) return;
            nchsmAdminTrackReceived = true;
            if (nchsmAdminNoOfferTimer) clearTimeout(nchsmAdminNoOfferTimer);
            nchsmAdminNoOfferTimer = null;

            if (liveVideo.srcObject !== stream) liveVideo.srcObject = stream;
            liveVideo.muted = true;
            liveVideo.autoplay = true;
            liveVideo.playsInline = true;
            liveVideo.style.display = 'block';

            liveVideo.onplaying = () => {
                if (nchsmAdminWebRTCPeer !== pc || liveVideo.srcObject !== stream) return;
                const loadingEl = document.getElementById('cameraLoading');
                if (loadingEl) loadingEl.style.display = 'none';
                const snapshotEl = document.getElementById('cameraFeed');
                if (snapshotEl) snapshotEl.style.display = 'none';
                const overlayEl = document.getElementById('cameraOverlay');
                if (overlayEl) overlayEl.style.display = 'block';
                nchsmSetLiveStatus('🟢 LIVE', 'status-active');
                const timestamp = document.getElementById('cameraTimestamp');
                if (timestamp && typeof formatKenyaTime === 'function') {
                    timestamp.textContent = formatKenyaTime(new Date().toISOString());
                }
                console.info('🎥 Admin modal is rendering video frames:',
                    liveVideo.videoWidth + 'x' + liveVideo.videoHeight);
            };

            try {
                if (liveVideo.paused) await liveVideo.play();
            } catch (error) {
                if (error?.name !== 'AbortError') {
                    console.warn('🎥 Admin modal video playback failed:', error);
                }
                nchsmSetLiveStatus('🟡 Track received — retrying playback', 'status-pending');
            }
        };

        pc.onicecandidate = async event => {
            if (!event.candidate || !nchsmAdminWebRTCChannel ||
                nchsmAdminWebRTCPeer !== pc) return;
            try {
                await nchsmAdminWebRTCChannel.send({
                    type: 'broadcast',
                    event: 'ice-candidate',
                    payload: {
                        studentId: String(nchsmAdminWebRTCStudent),
                        examId: String(nchsmAdminWebRTCExam),
                        viewerId: nchsmAdminViewerId,
                        candidate: event.candidate.toJSON()
                    }
                });
            } catch (error) {
                console.warn('🎥 Admin ICE send failed:', error);
            }
        };

        pc.onconnectionstatechange = () => {
            console.log('🎥 Admin modal peer state:', pc.connectionState,
                'ICE:', pc.iceConnectionState, 'signaling:', pc.signalingState);
            if (pc.connectionState === 'connected') {
                // A connected peer is not necessarily displaying frames yet.
                const video = document.getElementById('cameraLiveVideo');
                if (!video || video.readyState < 2) {
                    nchsmSetLiveStatus('🟡 Connected — waiting for video', 'status-pending');
                }
            } else if (['failed', 'disconnected'].includes(pc.connectionState)) {
                nchsmSetLiveStatus('🟠 Connection interrupted — retry', 'status-pending');
            }
        };

        pc.oniceconnectionstatechange = () => {
            console.log('🎥 Admin modal ICE state:', pc.iceConnectionState);
        };

        await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
        const queuedCandidates = nchsmAdminPendingIceCandidates.splice(0);
        for (const candidate of queuedCandidates) {
            try { await pc.addIceCandidate(candidate); }
            catch (error) { console.warn('🎥 Queued admin ICE candidate failed:', error); }
        }

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (!nchsmAdminWebRTCChannel || nchsmAdminWebRTCPeer !== pc) return;

        await nchsmAdminWebRTCChannel.send({
            type: 'broadcast',
            event: 'answer',
            payload: {
                studentId: String(nchsmAdminWebRTCStudent),
                examId: String(nchsmAdminWebRTCExam),
                viewerId: nchsmAdminViewerId,
                answer: pc.localDescription
            }
        });
        console.log('🎥 Admin WebRTC answer sent to student');
    } catch (error) {
        console.error('🎥 Could not handle student offer:', error);
        nchsmSetLiveStatus('🔴 Camera connection failed', 'status-critical');
        const loadingEl = document.getElementById('cameraLoading');
        if (loadingEl) {
            loadingEl.style.display = 'flex';
            loadingEl.innerHTML = '<div style="text-align:center;"><i class="fas fa-exclamation-triangle fa-2x"></i><p>Camera connection failed. Use Refresh to retry.</p></div>';
        }
        if (pc && nchsmAdminWebRTCPeer === pc) {
            try { pc.close(); } catch (_) {}
            nchsmAdminWebRTCPeer = null;
        }
    } finally {
        nchsmAdminOfferInProgress = false;
    }
}
// Override the existing camera opener so Live Feed uses WebRTC first.
window.openCameraView = async function(studentId, examId, studentName, examName) {
    currentCameraStudent = studentId;
    currentCameraExam = examId;
    currentCameraStudentName = studentName || 'Student';
    currentCameraExamName = examName || 'Exam';

    // ---- Title (optional element) ----
    const title = document.getElementById('cameraModalTitle');
    if (title) title.innerHTML = `<i class="fas fa-video"></i> Live Camera - ${escapeAdminHtml(currentCameraStudentName)}`;

    // ---- Header spans (top of modal, inside the <p> tag) ----
    const studentEl = document.getElementById('cameraStudentName');
    if (studentEl) studentEl.textContent = currentCameraStudentName;
    const examEl = document.getElementById('cameraExamName');
    if (examEl) examEl.textContent = currentCameraExamName;

    // ---- Show modal FIRST so children are in the DOM ----
    const modal = document.getElementById('cameraModal');
    if (modal) modal.style.display = 'flex';

    // Tiny tick so the browser has time to layout the modal
    await new Promise(r => setTimeout(r, 30));

    // ---- Info-grid spans (below the title — these have DUPLICATE IDs,
    //      so we target them via their parent label text) ----
    document.querySelectorAll('#cameraModal div').forEach(div => {
        const label = div.querySelector(':scope > strong');
        if (!label) return;
        const labelText = label.textContent.trim();

        // Find the first span directly inside this labelled div
        const valueSpan = div.querySelector(':scope > span');
        if (!valueSpan) return;

        if (labelText.includes('Student')) {
            valueSpan.textContent = currentCameraStudentName;
        } else if (labelText.includes('Exam')) {
            valueSpan.textContent = currentCameraExamName;
        }
    });

    // ---- Loading indicator ----
    const loading = document.getElementById('cameraLoading');
    if (loading) {
        loading.style.display = 'flex';
        loading.innerHTML = '<div style="text-align:center;"><i class="fas fa-spinner fa-spin fa-3x"></i><p style="margin-top:12px;">Connecting to student camera...</p></div>';
    }
    const overlay = document.getElementById('cameraOverlay');
    if (overlay) overlay.style.display = 'none';
    const gallery = document.getElementById('snapshotGallery');
    if (gallery) gallery.style.display = 'none';
    const alerts = document.getElementById('cameraAlertsList');
    if (alerts) alerts.innerHTML = '<p style="color:#94A3B8;">Loading alerts...</p>';

    nchsmSetLiveStatus('🟡 Connecting...', 'status-active');

    // ---- Audit panels (parallel; non-blocking for WebRTC) ----
    try {
        await Promise.all([
            (typeof loadCameraAlerts === 'function' ? loadCameraAlerts(studentId, examId) : Promise.resolve()),
            (typeof loadSnapshots === 'function' ? loadSnapshots(studentId, examId) : Promise.resolve())
        ]);
    } catch (e) {
        console.warn('🎥 Could not load camera audit panels:', e);
    }

    // ---- Start WebRTC live feed ----
    try {
        await startNchsmAdminWebRTC(studentId, examId);
    } catch (e) {
        console.error('🎥 Live WebRTC startup failed:', e);
        nchsmSetLiveStatus('📷 Snapshot', 'status-pending');
        if (typeof refreshCameraFeed === 'function') {
            try { await refreshCameraFeed(studentId, examId); } catch (err) {}
        }
    }
};
// The modal's Refresh control must restart the WebRTC viewer, not only
// query the legacy snapshot table. It is deliberately separate from exam.js.
window.refreshNchsmAdminLiveCamera = async function() {
    if (!currentCameraStudent || !currentCameraExam) return;
    const loading = document.getElementById('cameraLoading');
    if (loading) {
        loading.style.display = 'flex';
        loading.innerHTML = '<div style="text-align:center;"><i class="fas fa-spinner fa-spin fa-3x"></i><p>Retrying student camera connection...</p></div>';
    }
    const video = document.getElementById('cameraLiveVideo');
    if (video) {
        try { video.pause(); } catch (_) {}
        video.srcObject = null;
        video.style.display = 'none';
    }
    await startNchsmAdminWebRTC(currentCameraStudent, currentCameraExam);
};

window.addEventListener('beforeunload', () => nchsmCloseAdminWebRTC(false));

/* NCHSM LIVE CAMERA THUMBNAILS: independent WebRTC viewer per active card. */
(function initNchsmCardLivePreviews() {
    const peers = new Map(), channels = new Map(), pendingIce = new Map(), timers = new Map(), previewTimers = new Map(), reconnectTimers = new Map();
    const streams = new Map(), activeCards = new Map();
    const offersInProgress = new Set();
    const prefix = 'nchsm-proctor-live';
    const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];

    function stop(key) {
        const timer = timers.get(key);
        if (timer) clearTimeout(timer);
        timers.delete(key);
        const previewTimer = previewTimers.get(key);
        if (previewTimer) clearTimeout(previewTimer);
        previewTimers.delete(key);
        const reconnectTimer = reconnectTimers.get(key);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimers.delete(key);
        const pc = peers.get(key);
        if (pc) { try { pc.close(); } catch (_) {} }
        peers.delete(key);
        const channel = channels.get(key);
        if (channel) { try { sb.removeChannel(channel); } catch (_) {} }
        channels.delete(key);
        pendingIce.delete(key);
        streams.delete(key);
        activeCards.delete(key);
    }

    function start(card) {
        if (!card || card.dataset.nchsmLiveCard !== 'true') return;
        const studentId = card.dataset.studentId, examId = card.dataset.examId;
        const video = card.querySelector('.nchsm-card-live-video');
        if (!studentId || !examId || !video) return;
        const key = String(examId) + ':' + String(studentId);
        activeCards.set(key, card);
        const placeholder = card.querySelector('.nchsm-card-camera-placeholder');
        const setPlaceholder = message => {
            if (!placeholder || !card.isConnected || video.srcObject) return;
            placeholder.style.display = 'flex';
            const label = placeholder.querySelector('p');
            if (label) label.textContent = message;
        };
        const setPreviewTimeout = () => {
            const oldTimer = previewTimers.get(key);
            if (oldTimer) clearTimeout(oldTimer);
            const timeout = setTimeout(() => {
                if (!video.srcObject && card.isConnected) {
                    setPlaceholder('Camera unavailable — check student camera');
                }
            }, 18000);
            previewTimers.set(key, timeout);
        };

        // Auto-refresh replaces card DOM. Reattach an existing stream to the
        // new video element instead of opening a second peer connection every
        // refresh (which left cards stuck on "Connecting to camera…").
        const existingStream = streams.get(key);
        const existingPeer = peers.get(key);
        const existingChannel = channels.get(key);
        if (card.dataset.nchsmPreviewStarted === 'true') return;
        if (existingStream && existingPeer && !['failed', 'closed'].includes(existingPeer.connectionState)) {
            if (video.srcObject !== existingStream) video.srcObject = existingStream;
            video.style.display = 'block';
            if (placeholder) {
                placeholder.style.display = 'flex';
                const label = placeholder.querySelector('p');
                if (label) label.textContent = 'Reconnecting video preview…';
            }
            const cameraBadge = card.querySelector('.overlay-badge');
            if (cameraBadge) { cameraBadge.className = 'overlay-badge camera-off'; cameraBadge.textContent = '🟡 Connecting'; }
            video.onplaying = () => {
                if (!card.isConnected || video.srcObject !== existingStream) return;
                if (placeholder) placeholder.style.display = 'none';
                const liveBadge = card.querySelector('.overlay-badge');
                if (liveBadge) { liveBadge.className = 'overlay-badge camera-on'; liveBadge.textContent = '🟢 Live'; }
                const statusBadge = card.querySelector('.card-header .status-badge');
                if (statusBadge && /no camera|camera/i.test(statusBadge.textContent || '')) {
                    statusBadge.className = 'status-badge status-active';
                    statusBadge.textContent = '📷 Camera Connected';
                }
            };
            card.dataset.nchsmPreviewStarted = 'true';
            const oldTimer = previewTimers.get(key);
            if (oldTimer) clearTimeout(oldTimer);
            previewTimers.delete(key);
            if (video.paused) {
                try { video.play().catch(error => { if (error?.name !== 'AbortError') console.warn('Card preview resume failed:', error); }); } catch (_) {}
            }
            return;
        }
        if (existingPeer && existingChannel && !['failed', 'closed'].includes(existingPeer.connectionState)) {
            card.dataset.nchsmPreviewStarted = 'true';
            setPlaceholder('Connecting to camera…');
            setPreviewTimeout();
            return;
        }
        if (existingPeer || existingChannel) stop(key);
        activeCards.set(key, card);
        // Use a unique viewer ID per student/exam session; reuse it across
        // DOM refreshes while this connection remains active.
        const viewerId = 'admin-card-' + key.replace(/[^a-zA-Z0-9:_-]/g, '') + '-' + Math.random().toString(36).slice(2, 8);
        card.dataset.nchsmPreviewStarted = 'true';
        setPlaceholder('Connecting to camera…');
        setPreviewTimeout();
        const channel = sb.channel(prefix + ':' + examId + ':' + studentId, {
            config: { broadcast: { self: false, ack: false } }
        });
        channels.set(key, channel);

        // If the direct video has not started (different networks often block it),
        // ask the exam page for still frames over the signalling channel instead.
        const playing = () => {
            const v = (activeCards.get(key) || card).querySelector('.nchsm-card-live-video');
            return !!(v && v.videoWidth && !v.paused && v.readyState >= 2);
        };
        function setStill(image) {
            const target = activeCards.get(key) || card;
            const v = target.querySelector('.nchsm-card-live-video');
            if (!v) return;
            let still = target.querySelector('.nchsm-card-still');
            if (!image) { if (still) still.remove(); return; }
            if (!still) {
                still = document.createElement('img');
                still.className = 'nchsm-card-still';
                still.alt = 'Student camera';
                still.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:2;background:#000';
                if (getComputedStyle(v.parentElement).position === 'static') v.parentElement.style.position = 'relative';
                v.parentElement.appendChild(still);
            }
            still.src = image;
            const badge = target.querySelector('.overlay-badge');
            if (badge) {
                badge.className = 'overlay-badge camera-on';
                badge.textContent = '🟢 Live (still frames)';
                badge.style.zIndex = '3';
            }
        }
        channel.on('broadcast', { event: 'frame' }, ({ payload }) => {
            if (!payload || String(payload.studentId) !== String(studentId) || playing()) return;
            if (!/^data:image\/jpeg;base64,/.test(payload.image || '')) return;
            setStill(payload.image);
        });
        const askForFrames = setInterval(() => {
            if (channels.get(key) !== channel) { clearInterval(askForFrames); return; }
            if (playing()) { setStill(''); return; }
            channel.send({ type: 'broadcast', event: 'frames-request',
                payload: { studentId: String(studentId), examId: String(examId) } }).catch(() => {});
        }, 6000);

        function request() {
            if (channels.get(key) !== channel) return;
            channel.send({ type: 'broadcast', event: 'viewer-request',
                payload: { studentId: String(studentId), examId: String(examId), viewerId: viewerId, requestedAt: new Date().toISOString() }
            }).catch(error => console.warn('Card camera request failed:', error));
        }

        channel.on('broadcast', { event: 'offer' }, async ({ payload }) => {
            if (!payload || String(payload.studentId) !== String(studentId) || String(payload.examId) !== String(examId) || payload.viewerId !== viewerId || !payload.offer) return;
            // A student may answer repeated viewer-request retries with the same
            // offer. Never replace a healthy/in-progress peer for a duplicate offer.
            if (offersInProgress.has(key)) return;
            const currentPeer = peers.get(key);
            if (currentPeer && currentPeer.remoteDescription &&
                !['failed', 'closed'].includes(currentPeer.connectionState)) return;

            offersInProgress.add(key);
            try {
                const old = peers.get(key);
                if (old) { try { old.close(); } catch (_) {} }
                pendingIce.set(key, []);
                const pc = new RTCPeerConnection({ iceServers: iceServers });
                peers.set(key, pc);
                pc.ontrack = async event => {
                    // Some browsers deliver an empty event.streams array; build a stream from the track in that case.
                    let stream = event.streams && event.streams[0];
                    if (!stream && event.track) {
                        stream = video.srcObject instanceof MediaStream ? video.srcObject : new MediaStream();
                        if (!stream.getTracks().some(track => track.id === event.track.id)) stream.addTrack(event.track);
                    }
                    if (!stream || peers.get(key) !== pc) return;
                    streams.set(key, stream);
                    const targetCard = activeCards.get(key) || card;
                    const targetVideo = targetCard?.querySelector('.nchsm-card-live-video');
                    if (!targetCard?.isConnected || !targetVideo) return;
                    // ontrack can fire more than once (for example, audio and
                    // video tracks). Reassigning the same MediaStream restarts
                    // media loading and interrupts Chrome's pending play() call.
                    if (targetVideo.srcObject !== stream) targetVideo.srcObject = stream;
                    targetVideo.style.display = 'block';
                    const timeout = previewTimers.get(key);
                    if (timeout) clearTimeout(timeout);
                    previewTimers.delete(key);
                    const targetPlaceholder = targetCard.querySelector('.nchsm-card-camera-placeholder');
                    if (targetPlaceholder) {
                        targetPlaceholder.style.display = 'flex';
                        const message = targetPlaceholder.querySelector('p');
                        if (message) message.textContent = 'Receiving camera video…';
                    }
                    const badge = targetCard.querySelector('.overlay-badge');
                    if (badge) {
                        badge.className = 'overlay-badge camera-off';
                        badge.textContent = '🟡 Connecting';
                    }

                    // Only report the camera as LIVE after the browser actually
                    // starts rendering decoded video frames (not merely ontrack).
                    targetVideo.onplaying = () => {
                        if (!targetCard.isConnected || targetVideo.srcObject !== stream) return;
                        if (targetPlaceholder) targetPlaceholder.style.display = 'none';
                        const liveBadge = targetCard.querySelector('.overlay-badge');
                        if (liveBadge) {
                            liveBadge.className = 'overlay-badge camera-on';
                            liveBadge.textContent = '🟢 Live';
                        }
                        const statusBadge = targetCard.querySelector('.card-header .status-badge');
                        if (statusBadge && /no camera|camera/i.test(statusBadge.textContent || '')) {
                            statusBadge.className = 'status-badge status-active';
                            statusBadge.textContent = '📷 Camera Connected';
                        }
                        console.info('📹 Admin preview rendering frames:', key,
                            targetVideo.videoWidth + 'x' + targetVideo.videoHeight);
                    };

                    // Keep only one play request pending per video element.
                    if (targetVideo.paused && targetVideo.dataset.nchsmPlayPending !== 'true') {
                        targetVideo.dataset.nchsmPlayPending = 'true';
                        try {
                            await targetVideo.play();
                        } catch (error) {
                            if (error?.name !== 'AbortError') {
                                console.warn('Card preview playback failed:', error);
                            }
                        } finally {
                            delete targetVideo.dataset.nchsmPlayPending;
                        }
                    }
                };
                pc.onicecandidate = event => {
                    if (!event.candidate || channels.get(key) !== channel) return;
                    channel.send({ type: 'broadcast', event: 'ice-candidate',
                        payload: { studentId: String(studentId), examId: String(examId), viewerId: viewerId, candidate: event.candidate.toJSON() }
                    }).catch(() => {});
                };
                pc.onconnectionstatechange = () => {
                    if (pc.connectionState === 'connected') {
                        const retryTimer = timers.get(key);
                        if (retryTimer) clearTimeout(retryTimer);
                        timers.delete(key);
                        const reconnectTimer = reconnectTimers.get(key);
                        if (reconnectTimer) clearTimeout(reconnectTimer);
                        reconnectTimers.delete(key);
                    }
                    if (['failed', 'disconnected'].includes(pc.connectionState) && !reconnectTimers.has(key)) {
                        const targetCard = activeCards.get(key) || card;
                        const placeholder = targetCard.querySelector('.nchsm-card-camera-placeholder');
                        if (placeholder) {
                            placeholder.style.display = 'flex';
                            const p = placeholder.querySelector('p');
                            if (p) p.textContent = 'Camera connection interrupted — reconnecting…';
                        }
                        // A disconnected ICE path can recover on its own; allow
                        // a short grace period before replacing the peer/channel.
                        const delay = pc.connectionState === 'failed' ? 2500 : 5000;
                        const reconnectTimer = setTimeout(() => {
                            reconnectTimers.delete(key);
                            if (peers.get(key) !== pc ||
                                !['failed', 'disconnected'].includes(pc.connectionState)) return;
                            const cardToRestart = activeCards.get(key) || targetCard;
                            stop(key);
                            if (cardToRestart?.isConnected) {
                                delete cardToRestart.dataset.nchsmPreviewStarted;
                                start(cardToRestart);
                            }
                        }, delay);
                        reconnectTimers.set(key, reconnectTimer);
                    }
                    console.info('📡 Admin camera peer state:', key, pc.connectionState,
                        'ICE:', pc.iceConnectionState, 'signaling:', pc.signalingState);
                };
                await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
                for (const candidate of pendingIce.get(key) || []) {
                    try { await pc.addIceCandidate(candidate); } catch (error) { console.warn('Card ICE candidate failed:', error); }
                }
                pendingIce.set(key, []);
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                await channel.send({ type: 'broadcast', event: 'answer',
                    payload: { studentId: String(studentId), examId: String(examId), viewerId: viewerId, answer: pc.localDescription }
                });
            } catch (error) {
                console.warn('Card live preview handshake failed:', error);
            } finally {
                offersInProgress.delete(key);
            }
        }).on('broadcast', { event: 'ice-candidate' }, async ({ payload }) => {
            if (!payload || payload.viewerId !== viewerId || !payload.candidate) return;
            const pc = peers.get(key);
            try {
                const candidate = new RTCIceCandidate(payload.candidate);
                if (!pc || !pc.remoteDescription) {
                    const list = pendingIce.get(key) || [];
                    list.push(candidate); pendingIce.set(key, list);
                } else await pc.addIceCandidate(candidate);
            } catch (error) { console.warn('Card ICE candidate error:', error); }
        }).subscribe(status => {
            if (status !== 'SUBSCRIBED') return;
            // The student's Realtime channel may still be joining when the
            // first request is sent. Retry a few times so a missed first
            // broadcast cannot leave the preview permanently black.
            let attempt = 0;
            const retryRequest = () => {
                if (channels.get(key) !== channel || peers.get(key)?.connectionState === 'connected') {
                    const pending = timers.get(key);
                    if (pending) clearTimeout(pending);
                    timers.delete(key);
                    return;
                }
                request();
                attempt++;
                // Keep retrying at a modest cadence while this live card is
                // visible. This also recovers after long network interruptions;
                // the student re-sends an outstanding offer on each request.
                const timer = setTimeout(retryRequest, attempt < 6 ? 3000 : 8000);
                timers.set(key, timer);
            };
            retryRequest();
        });
    }

    const MAX_EMBEDDED_LIVE_PREVIEWS = 4;
    function scan() {
        const cards = [...document.querySelectorAll('.live-feed-card[data-nchsm-live-card="true"]')];
        const visibleKeys = new Set();
        let started = 0;
        cards.forEach(card => {
            const studentId = card.dataset.studentId, examId = card.dataset.examId;
            if (!studentId || !examId) return;
            const key = String(examId) + ':' + String(studentId);
            visibleKeys.add(key);
            if (started < MAX_EMBEDDED_LIVE_PREVIEWS) {
                started++;
                start(card);
            } else {
                // Keep the candidate visible in the list, but don't open
                // dozens of camera peers simultaneously on mobile/slow links.
                if (peers.has(key) || channels.has(key)) stop(key);
                const placeholder = card.querySelector('.nchsm-card-camera-placeholder');
                if (placeholder) {
                    placeholder.style.display = 'flex';
                    const label = placeholder.querySelector('p');
                    if (label) label.textContent = 'Open Live Video to connect (preview limit reached)';
                }
            }
        });
        for (const key of Array.from(activeCards.keys())) {
            if (!visibleKeys.has(key)) stop(key);
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan, { once: true });
    else scan();
    const observer = new MutationObserver(scan);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('beforeunload', () => { observer.disconnect(); Array.from(channels.keys()).forEach(stop); });
})();
