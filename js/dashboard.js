// dashboard.js - COMPLETE WORKING VERSION WITH GOOGLE ANALYTICS
// ============================================================
// FIXES APPLIED:
// 1. ✅ TOTAL POINTS now includes Gamification Bonus from RPC
// 2. ✅ XP calculation uses RPC data
// 3. ✅ Leaderboard shows correct points
// 4. ✅ Streak system working
// 5. ✅ Time greeting fixed for Kenya time
// 6. ✅ Navigation working
// 7. ✅ My Units support
// 8. ✅ Uses total_points from RPC
// 9. ✅ NURSEIQ POINTS DISPLAYED FROM AUTHORITATIVE DASHBOARD RPC
// 10. ✅ EXAM REVIEW POINTS INCLUDED IN NURSEIQ TOTAL
// 11. ✅ LEGACY PROFILE POINTS NO LONGER OVERRIDE RPC

// 12. ✅ GOOGLE ANALYTICS INTEGRATION - Full tracking
// ============================================================

/* ============================================================
   STUDENT CALENDAR EXPORT
   Creates a standards-compliant .ics file that can be imported
   into Apple Calendar, Google Calendar, Outlook and other apps.
   The student confirms the import on their device.
   ============================================================ */
window.addStudentCalendarEvent = function (event) {
    try {
        const date = String(event?.date || '').slice(0, 10);
        const rawStart = String(event?.startTime || '09:00').trim();
        const startTime = /^\d{2}:\d{2}$/.test(rawStart) ? rawStart + ':00' : rawStart.slice(0, 8);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}:\d{2}$/.test(startTime)) {
            throw new Error('The event date or start time is invalid.');
        }
        // Academic schedules are stored in Kenya time (UTC+03:00).
        const start = new Date(date + 'T' + startTime + '+03:00');
        if (Number.isNaN(start.getTime())) throw new Error('Could not read the event date.');
        let end;
        const rawEnd = String(event?.endTime || '').trim();
        if (rawEnd) {
            const endTime = /^\d{2}:\d{2}$/.test(rawEnd) ? rawEnd + ':00' : rawEnd.slice(0, 8);
            end = new Date(date + 'T' + endTime + '+03:00');
            if (Number.isNaN(end.getTime()) || end <= start) end = new Date(start.getTime() + Math.max(1, Number(event?.durationMinutes || 60)) * 60000);
        } else {
            end = new Date(start.getTime() + Math.max(1, Number(event?.durationMinutes || 60)) * 60000);
        }
        const title = event?.title || 'Campus Nexus academic event';
        const description = [event?.details, event?.organizer ? 'Organizer: ' + event.organizer : '', 'Added from Campus Nexus Student Portal.'].filter(Boolean).join('\n');
        const googleDate = value => value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
        const googleUrl = new URL('https://calendar.google.com/calendar/render');
        googleUrl.searchParams.set('action', 'TEMPLATE');
        googleUrl.searchParams.set('text', title);
        googleUrl.searchParams.set('dates', googleDate(start) + '/' + googleDate(end));
        googleUrl.searchParams.set('details', description);
        googleUrl.searchParams.set('location', event?.venue || '');
        googleUrl.searchParams.set('ctz', 'Africa/Nairobi');
        googleUrl.searchParams.set('rem', '30');

        // Build a standards-based calendar file for Apple Calendar and other providers.
        const escapeIcs = value => String(value ?? '')
            .replace(/\\/g, '\\\\')
            .replace(/\r?\n/g, '\\n')
            .replace(/,/g, '\\,')
            .replace(/;/g, '\\;');
        const utcStamp = value => value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
        const uid = (window.crypto?.randomUUID ? window.crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + '@campusnexus.co.ke';
        const icsLines = [
            'BEGIN:VCALENDAR','VERSION:2.0',
            'PRODID:-//Campus Nexus//Student Academic Calendar//EN',
            'CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT',
            'UID:' + uid,'DTSTAMP:' + utcStamp(new Date()),
            'DTSTART:' + utcStamp(start),'DTEND:' + utcStamp(end),
            'SUMMARY:' + escapeIcs(title),'DESCRIPTION:' + escapeIcs(description),
            event?.venue ? 'LOCATION:' + escapeIcs(event.venue) : '',
            'STATUS:CONFIRMED','BEGIN:VALARM','TRIGGER:-PT30M',
            'ACTION:DISPLAY','DESCRIPTION:Upcoming Campus Nexus event',
            'END:VALARM','END:VEVENT','END:VCALENDAR'
        ].filter(Boolean);
        const icsText = icsLines.join('\r\n') + '\r\n';
        const fileName = (String(title).replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 55) || 'campus_nexus_event') + '.ics';
        const icsFile = new File([icsText], fileName, { type: 'text/calendar;charset=utf-8' });

        const ua = navigator.userAgent || '';
        const isAppleMobile = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const isAndroid = /Android/i.test(ua);

        if (isAppleMobile) {
            // Prefer the native share sheet; Calendar may be offered as a destination.
            if (navigator.share && navigator.canShare && navigator.canShare({ files: [icsFile] })) {
                navigator.share({ files: [icsFile], title, text: 'Add this exam to your calendar.' })
                    .then(() => {
                        if (typeof window.showToast === 'function') window.showToast('Choose Calendar in the share sheet to add this exam.', 'success');
                    })
                    .catch(error => {
                        if (error?.name !== 'AbortError') {
                            console.error('[Campus Nexus Calendar] Apple share failed:', error);
                            if (typeof window.showToast === 'function') window.showToast('Calendar sharing was unavailable. Your event file will be downloaded instead.', 'info');
                            const url = URL.createObjectURL(new Blob([icsText], { type: 'text/calendar;charset=utf-8' }));
                            const anchor = document.createElement('a');
                            anchor.href = url; anchor.download = fileName; anchor.click();
                            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
                        }
                    });
                return true;
            }
            // Safari fallback: open/download the .ics file for Apple Calendar import.
            const appleUrl = URL.createObjectURL(new Blob([icsText], { type: 'text/calendar;charset=utf-8' }));
            const appleLink = document.createElement('a');
            appleLink.href = appleUrl; appleLink.download = fileName; appleLink.click();
            window.setTimeout(() => URL.revokeObjectURL(appleUrl), 60000);
            if (typeof window.showToast === 'function') window.showToast('Open the calendar file from Downloads and choose Add to Calendar.', 'success');
            return true;
        }

        if (isAndroid) {
            // Google Calendar is the common native calendar destination on Android.
            window.location.assign(googleUrl.toString());
            return true;
        }

        // Desktop/other browsers: Google Calendar first, with an .ics fallback link.
        const fallbackUrl = URL.createObjectURL(new Blob([icsText], { type: 'text/calendar;charset=utf-8' }));
        const fallbackLink = document.createElement('a');
        fallbackLink.href = fallbackUrl;
        fallbackLink.download = fileName;
        fallbackLink.style.cssText = 'position:fixed;left:-10000px;';
        document.body.appendChild(fallbackLink);
        const openGoogle = window.confirm('Open this exam in Google Calendar? Choose Cancel to download an .ics file for another calendar app.');
        if (openGoogle) {
            fallbackLink.remove();
            URL.revokeObjectURL(fallbackUrl);
            window.location.assign(googleUrl.toString());
        } else {
            fallbackLink.click();
            fallbackLink.remove();
            window.setTimeout(() => URL.revokeObjectURL(fallbackUrl), 60000);
        }
        return true;
    } catch (error) {
        console.error('[Campus Nexus Calendar] Export failed:', error);
        const message = error?.message || 'Could not prepare this calendar event.';
        if (typeof window.showToast === 'function') window.showToast(message, 'error');
        else window.alert(message);
        return false;
    }
};

class DashboardModule {
    constructor(supabaseClient) {
        console.log('🚀 Initializing DashboardModule...');
        
        const candidates = [
            supabaseClient,
            window.sb,
            window.supabaseClient,
            window.db?.supabase,
            window.NCHSMLogin?.supabase,
            window.supabase
        ];
        this.sb = candidates.find(client =>
            client &&
            typeof client.from === 'function' &&
            client.auth &&
            typeof client.auth.getSession === 'function'
        ) || null;
        this.userId = null;
        this.userProfile = null;
        this.autoRefreshInterval = null;
        this._refreshInProgress = false;
        this.gamificationPoints = 0;
        this.totalPoints = 0;
        this.nurseIQPoints = 0;
         
        this.CACHE_DURATION = 120000;
        this.cacheKey = null;
        
        this.metrics = {
            attendance: { rate: 0, verified: 0, total: 0, pending: 0, points: 0 },
            resources: 0,
            examCard: { approved: 0, eligible: false },
            nurseiq: { progress: 0, accuracy: 0, questions: 0, points: 0, score: 0 },
            courses: 0,
            exams: 'No upcoming exams',
            xp: { current: 0, max: 100, level: 1, percent: 0, total: 0 },
            nextExam: null,
            reviews: { total: 0, avg: 0, pending: 0 },
            newsletter: { subscribed: false, latest: null },
            login: { count: 0, points: 0, streak: 0, maxStreak: 0, streakRestores: 0 },
            gamification: { points: 0, achievements: [] },
            totalPoints: 0,
            nurseiqPoints: 0
        };
        
        // ============================================================
        // 📊 GOOGLE ANALYTICS CONFIG
        // ============================================================
        this.GA_MEASUREMENT_ID = 'G-S5W6SSQLZZ'; // Your Measurement ID
        
        this.cacheElements();
        this.setupEventListeners();
        this.setupNextClassCalendarAction();
        this.setupClickableStats();
        this.startLiveClock();
        
        console.log('✅ DashboardModule initialized');
    }
    
    // ============================================================
    // 🕐 TIME HELPERS - FIXED FOR KENYA TIME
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
    
    formatKenyaTime(date) {
        if (!date) return 'N/A';
        const d = new Date(date);
        return d.toLocaleTimeString('en-KE', {
            timeZone: 'Africa/Nairobi',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true
        });
    }
    
    getTimeAgo(date) {
        if (!date) return 'First login';
        try {
            const kenyaTime = new Date(new Date(date).toLocaleString('en-US', { timeZone: 'Africa/Nairobi' }));
            const now = this.getKenyaNow();
            const diffMs = now - kenyaTime;
            const diffMins = Math.floor(diffMs / 60000);
            const diffHours = Math.floor(diffMs / 3600000);
            const diffDays = Math.floor(diffMs / 86400000);
            
            if (diffMins < 1) return 'Just now';
            if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
            if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
            if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
            return this.formatKenyaDate(date);
        } catch (error) {
            return 'Unknown';
        }
    }
    
    // ============================================================
    // 🔧 TIME GREETING - FIXED TO USE ACTUAL TIME
    // ============================================================
    
    updateTimeGreeting() {
        const kenyaNow = this.getKenyaNow();
        const hour = kenyaNow.getHours();
        let greeting = '';
        let emoji = '';
        
        if (hour >= 5 && hour < 12) {
            greeting = 'Good Morning';
            emoji = '☀️';
        } else if (hour >= 12 && hour < 17) {
            greeting = 'Good Afternoon';
            emoji = '🌤️';
        } else if (hour >= 17 && hour < 21) {
            greeting = 'Good Evening';
            emoji = '🌅';
        } else {
            greeting = 'Good Night';
            emoji = '🌙';
        }
        if (this.elements.dashboardHeroGreeting) {
            this.elements.dashboardHeroGreeting.textContent = greeting;
        }
        if (this.elements.dashboardHeroName) {
            this.elements.dashboardHeroName.textContent =
                this.userProfile?.full_name || this.elements.welcomeStudentName?.textContent || 'Student';
        }
        if (this.elements.dashboardHeroEmoji) {
            this.elements.dashboardHeroEmoji.textContent = '👋';
        }

        const headerTime = this.elements.headerTime || document.getElementById('header-time-dashboard');
        if (headerTime) {
            headerTime.textContent = kenyaNow.toLocaleTimeString('en-KE', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
                timeZone: 'Africa/Nairobi'
            });
        }
        
        console.log(`🕐 Time greeting updated: ${greeting} (${hour}:00)`);
    }
    
    // ============================================================
    // 📦 CACHE ELEMENTS
    // ============================================================
    
    cacheElements() {
        this.elements = {
            attendanceRate: document.getElementById('dashboard-attendance-rate'),
            verifiedCount: document.getElementById('dashboard-verified-count'),
            totalCount: document.getElementById('dashboard-total-count'),
            pendingCount: document.getElementById('dashboard-pending-count'),
            attendancePoints: document.getElementById('attendance-points-value'),
            activeCourses: document.getElementById('dashboard-active-courses'),
            examStatus: document.getElementById('dashboard-exam-status'),
            approvedUnits: document.getElementById('dashboard-approved-units'),
            resources: document.getElementById('dashboard-new-resources'),
            upcomingExam: document.getElementById('dashboard-upcoming-exam'),
            nurseiqProgress: document.getElementById('dashboard-nurseiq-progress'),
            nurseiqAccuracy: document.getElementById('dashboard-nurseiq-accuracy'),
            nurseiqQuestions: document.getElementById('dashboard-nurseiq-questions'),
            nurseiqPoints: document.getElementById('dashboard-nurseiq-points'),
            welcomeStudentName: document.getElementById('welcome-student-name'),
            currentBlock: document.getElementById('dashboard-current-block-value'),
            currentBlockShort: document.getElementById('dashboard-current-block-short'),
            currentBlockLabel: document.getElementById('dashboard-current-block-label'),
            progressCurrentBlockShort: document.getElementById('dashboard-current-block-short'),
            progressCurrentBlockLabel: document.getElementById('dashboard-current-block-label'),
            progressCurrentBlockRing: document.getElementById('nd-ring-current-block'),
            programName: document.getElementById('dashboard-program-name'),
            intakeYear: document.getElementById('dashboard-intake-year'),
            userLevel: document.getElementById('user-level'),
            userXp: document.getElementById('user-xp'),
            userXpMax: document.getElementById('user-xp-max'),
            xpProgressFill: document.getElementById('xp-progress-fill'),
            announcementText: document.getElementById('student-announcement'),
            reviewsAvg: document.getElementById('dashboard-reviews-avg'),
            reviewsTotal: document.getElementById('dashboard-reviews-total'),
            reviewsPending: document.getElementById('dashboard-reviews-pending'),
            newsletterStatus: document.getElementById('dashboard-newsletter-status'),
            newsletterLatest: document.getElementById('dashboard-newsletter-latest'),
            nextExamWidget: document.querySelector('.next-exam-widget'),
            nextExamDetails: document.getElementById('next-exam-details'),
            lastLoginTime: document.getElementById('last-login-time'),
            headerTime: document.getElementById('header-time') || document.getElementById('header-time-dashboard'),
            dashboardLastUpdated: document.getElementById('dashboard-last-updated'),
            dashboardStudentId: document.getElementById('dashboard-student-id'),
            dailyStreakDisplay: document.getElementById('daily-streak-display'),
            dailyStreakValue: document.getElementById('daily-streak-value'),
            streakStatusText: document.getElementById('streak-status-text'),
            streakProgressFill: document.getElementById('streak-progress-fill'),
            streakRestoreBtn: document.getElementById('streak-restore-btn'),
            streakEmoji: document.getElementById('streak-emoji'),
            streakLights: document.querySelectorAll('.streak-light'),
            streakMilestones: document.querySelectorAll('.milestone'),
            loginPointsDisplay: document.getElementById('login-points-display'),
            loginCountDisplay: document.getElementById('login-count-display'),
            totalPointsDisplay: document.getElementById('total-points-display'),
            gamificationPointsDisplay: document.getElementById('gamification-points-display'),
            nurseiqStatsDisplay: document.querySelector('.nurseiq-stats') || document.getElementById('nurseiq-stats'),

            dashboardNurseIQPoints: document.getElementById('dashboard-nurseiq-points'),
            progressAttendance: document.getElementById('dashboard-attendance-rate'),
            progressAssignments: document.getElementById('dashboard-verified-count'),
            progressExams: document.getElementById('dashboard-pending-count'),
            progressOverall: document.getElementById('dashboard-current-block-short'),
            progressAttendanceRing: document.getElementById('nd-ring-attendance'),
            progressAssignmentsRing: document.getElementById('nd-ring-verified'),
            progressExamsRing: document.getElementById('nd-ring-pending'),
            progressOverallRing: document.getElementById('nd-ring-current-block'),
            dashboardEvents: document.querySelector('.nchsm-events'),
            dashboardCourses: document.querySelector('.nchsm-courses'),
            dashboardLeaderboard: document.querySelector('.nchsm-leaderboard'),
            snapshotActiveCourses: document.getElementById('snapshot-active-courses'),
            snapshotApprovedUnits: document.getElementById('snapshot-approved-units'),
            snapshotResources: document.getElementById('snapshot-new-resources'),
            snapshotCGPA: document.getElementById('snapshot-cgpa'),
            dashboardHeroGreeting: document.getElementById('greeting-text'),
            dashboardHeroName: document.getElementById('welcome-student-name'),
            dashboardHeroEmoji: document.getElementById('greeting-emoji'),
            dashboardHeroMessage: document.getElementById('student-welcome-message')
        };
    }
    
    // ============================================================
    // 🖱️ CLICKABLE STATS - COMPLETE FIX
    // ============================================================
    
    setupClickableStats() {
        console.log('🖱️ Setting up clickable stats...');
        
        const navigateToSection = (tabId, sourceElement) => {
            console.log(`📍 Navigating to: ${tabId}`);
            this.navigateTo(tabId);
            
            if (sourceElement) {
                sourceElement.style.transition = 'box-shadow 0.3s ease';
                sourceElement.style.boxShadow = '0 0 0 3px #4C1D95, 0 4px 15px rgba(76, 29, 149, 0.3)';
                setTimeout(() => { sourceElement.style.boxShadow = ''; }, 2000);
            }
        };
        
        document.querySelectorAll('.attendance-card').forEach(el => {
            el.style.cursor = 'pointer';
            el.title = 'Click to view Attendance';
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToSection('attendance', el);
            });
        });
        
        document.querySelectorAll('.mini-card[data-tab]').forEach(el => {
            const tabId = el.dataset.tab;
            el.style.cursor = 'pointer';
            el.title = `Click to view ${tabId.replace('-', ' ')}`;
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToSection(tabId, el);
            });
        });
        
        document.querySelectorAll('.nchsm-action[data-tab], .nchsm-view-btn[data-tab]').forEach(el => {
            if (el.dataset.dashboardBound === '1') return;
            el.dataset.dashboardBound = '1';
            const tabId = el.dataset.tab;
            el.style.cursor = 'pointer';
            el.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                navigateToSection(tabId, el);
            });
        });

        document.querySelectorAll('.action-btn[data-tab]').forEach(el => {
            const tabId = el.dataset.tab;
            el.style.cursor = 'pointer';
            el.title = `Click to view ${tabId.replace('-', ' ')}`;
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToSection(tabId, el);
            });
        });
        
        const nextExamWidget = document.querySelector('.next-exam-widget');
        if (nextExamWidget) {
            nextExamWidget.style.cursor = 'pointer';
            nextExamWidget.title = 'Click to view Exams';
            nextExamWidget.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToSection('cats', nextExamWidget);
            });
        }
        
        document.querySelectorAll('.xp-area').forEach(el => {
            el.style.cursor = 'pointer';
            el.title = 'Click to view Profile';
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToSection('profile', el);
            });
        });
        
        const announcement = document.querySelector('.announcement');
        if (announcement) {
            announcement.style.cursor = 'pointer';
            announcement.title = 'Click to view Messages';
            announcement.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToSection('messages', announcement);
            });
        }
        
        const restoreBtn = document.getElementById('streak-restore-btn');
        if (restoreBtn) {
            restoreBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.restoreStreak();
            });
        }
        
        console.log('✅ Clickable stats configured');
    }
    
    // ============================================================
    // 🔄 NAVIGATE TO TAB - COMPLETE FIX
    // ============================================================
    
    navigateTo(section) {
        console.log(`📍 Navigating to: ${section}`);
        
        // ✅ Track navigation with Google Analytics
        this.trackPageView(section);
        this.trackFeatureUsage('tab_' + section);
        
        const tabMap = {
            'attendance': 'attendance',
            'cats': 'cats',
            'hub-courses': 'hub-courses',
            'my-units': 'hub-courses',
            'myunits': 'hub-courses',
            'courses': 'hub-courses',
            'profile': 'profile',
            'resources': 'resources',
            'nurseiq': 'nurseiq',
            'hub-exam-card': 'hub-exam-card',
            'examCard': 'hub-exam-card',
            'exams': 'cats',
            'calendar': 'calendar',
            'dashboard': 'dashboard',
            'reviews': 'reviews',
            'newsletter': 'newsletter',
            'streak': 'profile',
            'messages': 'messages',
            'support-tickets': 'support-tickets',
            'finance': 'finance',
            'hub-register': 'hub-register',
            'hub-lecture-card': 'hub-lecture-card'
        };
        
        const tabName = tabMap[section] || section;
        
        const navLink = document.querySelector(`a[data-tab="${tabName}"]`);
        if (navLink) {
            navLink.click();
            this.showToast(`📂 ${section.replace('-', ' ').toUpperCase()}`, 1500);
            return;
        }
        
        const tabContent = document.getElementById(tabName);
        if (tabContent) {
            document.querySelectorAll('.tab-content').forEach(t => {
                t.classList.remove('active');
                t.style.display = 'none';
            });
            
            tabContent.classList.add('active');
            tabContent.style.display = 'block';
            
            document.querySelectorAll('.nav a').forEach(link => {
                link.classList.remove('active');
                if (link.getAttribute('data-tab') === tabName) {
                    link.classList.add('active');
                }
            });
            
            this.showToast(`📂 ${section.replace('-', ' ').toUpperCase()}`, 1500);
            return;
        }
        
        this.showToast(`📂 ${section.replace('-', ' ').toUpperCase()} section`, 2000);
    }
    
    // ============================================================
    // 🎯 EVENT LISTENERS
    // ============================================================
    
    setupEventListeners() {
        document.addEventListener('nurseiqMetricsUpdated', (e) => {
            if (e.detail) {
                this.metrics.nurseiq = {
                    progress: e.detail.progress || 0,
                    accuracy: e.detail.accuracy || 0,
                    questions: e.detail.totalQuestions || 0,
                    points: e.detail.points || 0
                };
                this.updateUIFromMetrics();
                this.saveToCache();
                
                // ✅ Track NurseIQ activity
                this.trackNurseIQActivity('practice', e.detail.correct || 0, e.detail.totalQuestions || 0);
            }
        });
        
        document.addEventListener('attendanceCheckedIn', (e) => {
            this.loadAllMetrics();
            // ✅ Track attendance check-in
            if (e.detail) {
                this.trackAttendanceCheckin(e.detail.sessionType || 'class', e.detail.location || 'unknown');
            }
        });
        
        document.addEventListener('reviewsUpdated', () => {
            this.loadReviewsSnapshot();
        });
        
        document.addEventListener('newsletterUpdated', () => {
            this.loadNewsletterSnapshot();
        });
        
        document.querySelectorAll('.leaderboard-tabs span').forEach(tab => {
            tab.addEventListener('click', (e) => {
                document.querySelectorAll('.leaderboard-tabs span').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                const period = tab.innerText.trim().toLowerCase();
                this.loadLeaderboardData(period);
            });
        });
        
        // ✅ Track when user leaves the page
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                this.trackEngagement('session_end', Date.now());
            }
        });
    }
    
    // ============================================================
    // 📊 GOOGLE ANALYTICS TRACKING METHODS
    // ============================================================
    
    /**
     * Initialize Google Analytics tracking
     * Call this after user login
     */
    initAnalytics() {
        // Check if gtag is loaded
        if (typeof gtag === 'undefined') {
            console.warn('⚠️ Google Analytics not loaded');
            return;
        }
        
        // The shared GA4 bootstrap owns configuration. Do not send account IDs.
        console.log('📊 Google Analytics initialized.');
    }

    /**
     * Track page/tab views
     * Call this when user navigates between tabs
     */
    trackPageView(tabName) {
        if (typeof gtag === 'undefined') return;
        gtag('event', 'page_view', { page_title: 'Student Dashboard', page_path: '/student/dashboard-tab' });
    }

    trackUserLogin(email) {
        if (typeof gtag === 'undefined') return;
        
        gtag('event', 'login', { 'method': 'email' });
        
        console.log('📊 User login tracked');
    }

    /**
     * Track exam completions
     * Call this when a student completes an exam
     */
    trackExamCompletion(courseName, score, totalMarks) {
        if (typeof gtag === 'undefined') return;
        
        // Do not export course names, marks, scores, or results to GA4.
        gtag('event', 'exam_completed', { 'event_category': 'Assessment' });
        console.log('📊 Exam completion event tracked.');
    }

    /**
     * Track attendance check-in
     * Call this when a student checks in
     */
    trackAttendanceCheckin(sessionType, location) {
        if (typeof gtag === 'undefined') return;
        // Attendance context/location may identify a class, student group or placement.
        gtag('event', 'attendance_checkin', { event_category: 'Attendance' });
    }

    trackResourceAction(action, resourceName, resourceType) {
        if (typeof gtag === 'undefined') return;
        // Keep both event name and parameters generic; never send filenames or labels.
        gtag('event', 'resource_action', { event_category: 'Resources' });
    }

    trackPayment(amount, method, period) {
        if (typeof gtag === 'undefined') return;
        
        // Never export payment amounts, payment methods, or fee periods to GA4.
        gtag('event', 'payment_activity', { 'event_category': 'Finance' });
        console.log('📊 Payment activity event tracked.');
    }

    /**
     * Track course registration
     * Call this when a student registers for units
     */
    trackCourseRegistration(units, count) {
        if (typeof gtag === 'undefined') return;
        
        // Track the aggregate action only, not unit names or registration details.
        gtag('event', 'course_registration', { 'event_category': 'Enrollment' });
        
        console.log(`📊 Course registration tracked: ${count} units`);
    }

    /**
     * Track NurseIQ activity
     * Call this when a student answers questions
     */
    trackNurseIQActivity(action, correct, total) {
        if (typeof gtag === 'undefined') return;
        
        // Do not send question performance or correctness data to analytics.
        gtag('event', 'nurseiq_activity', { 'event_category': 'NurseIQ' });
        console.log('📊 NurseIQ activity tracked.');
    }

    /**
     * Track user engagement (time spent on page)
     * Call this periodically or on tab switches
     */
    trackEngagement(action, duration) {
        if (typeof gtag === 'undefined') return;
        // Do not send timestamps, elapsed values or user-generated action labels.
        gtag('event', 'engagement', { event_category: 'User Activity' });
    }

    trackError(errorMessage, errorSource) {
        if (typeof gtag === 'undefined') return;
        // Error messages and source labels can contain identifiers or record details.
        gtag('event', 'exception', { fatal: false });
    }

    trackFeatureUsage(featureName) {
        if (typeof gtag === 'undefined') return;
        // Feature names can contain institution-specific or sensitive labels.
        gtag('event', 'feature_used', { event_category: 'Features' });
    }

    trackNewsletterAction(action) {
        if (typeof gtag === 'undefined') return;
        gtag('event', 'newsletter_activity', { event_category: 'Newsletter' });
    }

    trackReviewSubmission(category, rating) {
        if (typeof gtag === 'undefined') return;
        // Review category and rating are user-submitted feedback data.
        gtag('event', 'review_submitted', { event_category: 'Reviews' });
    }

    async initialize(userId, userProfile) {
        console.log('👤 Dashboard initializing...');
        
        this.userId = userId;
        this.userProfile = userProfile;
        this.cacheKey = `dashboard_${this.userProfile?.institution_id || window.CURRENT_INSTITUTION_ID || 'tenant'}_${this.userId}`;
        window.currentUserProfile = userProfile;

        const displayName = userProfile?.full_name || 'Student';
        ['header-user-name','sidebarUserName'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = displayName;
        });
        
        if (!userId || !userProfile) return false;
        
        if (this.elements.welcomeStudentName && userProfile.full_name) {
            this.elements.welcomeStudentName.innerText = userProfile.full_name;
        }
        // Gamification totals are already supplied by get_student_dashboard().
        // Do not block dashboard initialization with a second profile query.
        
        this.updateTimeGreeting();
        this.updateLastLoginDisplay();
        
        if (this.elements.currentBlock) {
            this.elements.currentBlock.innerText = userProfile.block || userProfile.student_block || userProfile.class_block || userProfile.current_block || 'Introductory';
        }
        this.updateCurrentBlockMetric();
        if (this.elements.programName) {
            this.elements.programName.innerText = userProfile.program || 'Not assigned';
        }
        if (this.elements.intakeYear) {
            this.elements.intakeYear.innerText = userProfile.intake_year || 'Not assigned';
        }
        if (this.elements.dashboardStudentId) {
            this.elements.dashboardStudentId.innerText = userProfile.student_id || userProfile.user_id?.substring(0, 8) || 'N/A';
        }
        
        // ============================================================
        // 🔥 GOOGLE ANALYTICS INITIALIZATION
        // ============================================================
        this.initAnalytics();
        this.trackUserLogin(userProfile.email || userId);
        this.trackFeatureUsage('dashboard_view');
        if (window.CampusNexusAnalytics && typeof window.CampusNexusAnalytics.track === 'function') {
            window.CampusNexusAnalytics.track('dashboard_view', { feature: 'student_dashboard' });
            window.CampusNexusAnalytics.identifyContext();
        }
        console.log('📊 Google Analytics tracking enabled.');
        
        await this.loadAllMetrics();
        this.startAutoRefresh();
        
        // Final UI repaint only; no database request is made here.
        setTimeout(() => {
            this.fixNurseIQDisplay();
        }, 1500);
        
        return true;
    }
    
    // ============================================================
    // 🔧 FIX NURSEIQ POINTS DISPLAY
    // ============================================================
    
    async fixNurseIQDisplay() {
        // NurseIQ data is already authoritative in this.metrics from
        // get_student_dashboard(). This method ONLY repaints the UI.
        // It deliberately performs NO Supabase query / RPC call.
        try {
            const nurseiq = this.metrics?.nurseiq || {};
            const nurseiqPoints = Number(nurseiq.points ?? this.nurseIQPoints ?? 0);
            const totalPoints = Number(this.metrics?.totalPoints ?? this.totalPoints ?? 0);
            const gamificationPoints = Number(
                this.metrics?.gamification?.points ?? this.gamificationPoints ?? 0
            );

            this.nurseIQPoints = nurseiqPoints;
            this.totalPoints = totalPoints;
            this.gamificationPoints = gamificationPoints;
            this.metrics.nurseIQPoints = nurseiqPoints;

            if (this.elements.nurseiqPoints) {
                this.elements.nurseiqPoints.textContent = nurseiqPoints;
            }
            if (this.elements.dashboardNurseIQPoints) {
                this.elements.dashboardNurseIQPoints.textContent = nurseiqPoints;
            }
            if (this.elements.totalPointsDisplay) {
                this.elements.totalPointsDisplay.textContent = totalPoints;
            }
            if (this.elements.gamificationPointsDisplay) {
                this.elements.gamificationPointsDisplay.textContent = gamificationPoints;
            }

            this.updateNurseIQStats(nurseiqPoints);
        } catch (error) {
            console.warn('NurseIQ display repaint skipped:', error);
        }
    }

    // ============================================================
    // 📊 UPDATE NURSEIQ STATS IN THE UI
    // ============================================================
    
    updateNurseIQStats(points) {
        console.log('📊 Updating NurseIQ stats...');
        
        // Update the NurseIQ card if it exists
        const nurseiqCard = document.querySelector('.mini-card[data-tab="nurseiq"]') || 
                           document.querySelector('.nurseiq-card');
        if (nurseiqCard) {
            const valueElement = nurseiqCard.querySelector('.stat-value') || 
                               nurseiqCard.querySelector('.value') || 
                               nurseiqCard.querySelector('.points');
            if (valueElement) {
                valueElement.textContent = `${points} pts`;
                console.log(`✅ Updated NurseIQ card to: ${points} pts`);
            }
        }
        
        // Update XP stats area
        const xpStats = document.querySelector('.xp-stats') || document.querySelector('.stats-grid');
        if (xpStats) {
            const items = xpStats.querySelectorAll('.stat-item');
            items.forEach(item => {
                const label = item.querySelector('.stat-label') || item.querySelector('.label');
                if (label && label.textContent.toLowerCase().includes('nurseiq')) {
                    const value = item.querySelector('.stat-value') || item.querySelector('.value');
                    if (value) {
                        value.textContent = `${points} pts`;
                        console.log(`✅ Updated XP stat to: ${points} pts`);
                    }
                }
            });
        }
    }
    
    // ============================================================
    // 🏆 FETCH GAMIFICATION POINTS
    // ============================================================
    
    async fetchGamificationPoints() {
        if (!this.userId || !this.sb) return 0;
        
        try {
            const { data, error } = await this.sb
                .from('consolidated_user_profiles_table')
                .select('gamification_points, earned_badges, total_points, nurseiq_points')
                .eq('user_id', this.userId)
                .single();
            
            if (error) throw error;
            
            this.gamificationPoints = data?.gamification_points || 0;
            this.totalPoints = data?.total_points || 0;
            this.nurseIQPoints = data?.nurseiq_points || 0;
            
            this.metrics.gamification.points = this.gamificationPoints;
            this.metrics.gamification.achievements = data?.earned_badges || [];
            this.metrics.totalPoints = this.totalPoints;
            this.metrics.nurseiqPoints = this.nurseIQPoints;
            
            if (this.metrics.nurseiq) {
                this.metrics.nurseiq.points = this.nurseIQPoints;
            }
            
            console.log(`🏆 Gamification points: ${this.gamificationPoints}`);
            console.log(`💰 Total points: ${this.totalPoints}`);
            console.log(`🧠 NurseIQ points: ${this.nurseIQPoints}`);
            
            return this.gamificationPoints;
            
        } catch (error) {
            console.error('Error fetching gamification points:', error);
            return 0;
        }
    }
    
    // ============================================================
    // 📊 CALCULATE TOTAL POINTS - FIXED!
    // ============================================================
    
    calculateTotalPoints() {
        // Use stored total points from RPC if available
        if (this.metrics.totalPoints > 0) {
            return this.metrics.totalPoints;
        }
        
        // Fallback calculation
        const loginPoints = (this.metrics.login?.count || 0) * 10;
        const attendancePoints = (this.metrics.attendance?.verified || 0) * 10;
        const nurseIQPoints = this.metrics.nurseiq?.points || this.nurseIQPoints || 0;
        const gamificationPoints = this.gamificationPoints || 0;
        
        return loginPoints + attendancePoints + nurseIQPoints + gamificationPoints;
    }
    
    // ============================================================
    // 👤 LAST LOGIN DISPLAY
    // ============================================================
    
    updateLastLoginDisplay() {
        const element = this.elements.lastLoginTime;
        if (!element) return;
        
        this.sb
            .from('user_sessions')
            .select('login_time, device_info')
            .eq('user_id', this.userId)
            .order('login_time', { ascending: false })
            .limit(1)
            .then(({ data, error }) => {
                if (error || !data || data.length === 0) {
                    element.textContent = 'First login';
                    return;
                }
                
                const loginTime = data[0].login_time;
                const deviceInfo = data[0].device_info || 'Unknown Device';
                
                const loginDate = new Date(loginTime);
                const timeStr = loginDate.toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                    timeZone: 'Africa/Nairobi'
                });
                const dateStr = loginDate.toLocaleDateString('en-US', {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    timeZone: 'Africa/Nairobi'
                });
                
                element.textContent = `${dateStr} at ${timeStr} from ${deviceInfo}`;
            })
            .catch(() => {
                element.textContent = 'Could not load';
            });
    }
    
    // ============================================================
    // 🔥 DAILY STREAK
    // ============================================================
    
    async calculateDailyStreak() {
        try {
            if (!this.userId || !this.sb) return { streak: 0, maxStreak: 0, restores: 0 };
            
            const { data: sessions, error } = await this.sb
                .from('user_sessions')
                .select('login_time')
                .eq('user_id', this.userId)
                .order('login_time', { ascending: false });
            
            if (error) throw error;
            if (!sessions || sessions.length === 0) {
                return { streak: 0, maxStreak: 0, restores: 0 };
            }
            
            const uniqueDates = [];
            const seenDates = new Set();
            
            for (const session of sessions) {
                const loginDate = new Date(session.login_time);
                loginDate.setHours(0, 0, 0, 0);
                const dateKey = loginDate.toISOString().split('T')[0];
                
                if (!seenDates.has(dateKey)) {
                    seenDates.add(dateKey);
                    uniqueDates.push(loginDate);
                }
            }
            
            uniqueDates.sort((a, b) => b - a);
            
            const today = this.getKenyaNow();
            today.setHours(0, 0, 0, 0);
            
            let currentStreak = 0;
            let maxStreak = 0;
            
            if (uniqueDates.length > 0) {
                const lastLogin = uniqueDates[0];
                const diffDays = Math.floor((today - lastLogin) / (1000 * 60 * 60 * 24));
                
                if (diffDays === 0 || diffDays === 1) {
                    currentStreak = 1;
                    
                    for (let i = 1; i < uniqueDates.length; i++) {
                        const prevDate = uniqueDates[i];
                        const expectedDate = new Date(lastLogin);
                        expectedDate.setDate(expectedDate.getDate() - i);
                        expectedDate.setHours(0, 0, 0, 0);
                        
                        if (prevDate.getTime() === expectedDate.getTime()) {
                            currentStreak++;
                        } else {
                            break;
                        }
                    }
                } else if (diffDays > 1) {
                    const { data: profile } = await this.sb
                        .from('consolidated_user_profiles_table')
                        .select('streak_data')
                        .eq('user_id', this.userId)
                        .single();
                    
                    const streakData = profile?.streak_data || {};
                    const restoresUsed = streakData.restores_used || 0;
                    
                    if (restoresUsed < 3 && streakData.current_streak > 0) {
                        currentStreak = streakData.current_streak || 0;
                    } else {
                        currentStreak = 0;
                    }
                }
                
                const { data: profile } = await this.sb
                    .from('consolidated_user_profiles_table')
                    .select('streak_data')
                    .eq('user_id', this.userId)
                    .single();
                
                const streakData = profile?.streak_data || {};
                maxStreak = Math.max(currentStreak, streakData.max_streak || 0);
                
                await this.sb
                    .from('consolidated_user_profiles_table')
                    .update({
                        streak_data: {
                            current_streak: currentStreak,
                            max_streak: maxStreak,
                            restores_used: streakData.restores_used || 0,
                            last_login_date: today.toISOString().split('T')[0]
                        }
                    })
                    .eq('user_id', this.userId);
            }
            
            const { data: profile } = await this.sb
                .from('consolidated_user_profiles_table')
                .select('streak_data')
                .eq('user_id', this.userId)
                .single();
            
            const streakData = profile?.streak_data || {};
            const restoresUsed = streakData.restores_used || 0;
            
            return { 
                streak: currentStreak, 
                maxStreak: maxStreak, 
                restores: restoresUsed,
                maxRestores: 3
            };
            
        } catch (error) {
            console.error('Error calculating streak:', error);
            return { streak: 0, maxStreak: 0, restores: 0, maxRestores: 3 };
        }
    }
    
    async restoreStreak() {
        console.log('🔥 Restoring streak...');
        
        if (!this.userId || !this.sb) {
            this.showToast('❌ Please log in first', 2000);
            return;
        }
        
        try {
            const { data: profile } = await this.sb
                .from('consolidated_user_profiles_table')
                .select('streak_data')
                .eq('user_id', this.userId)
                .single();
            
            let streakData = profile?.streak_data || {};
            let restoresUsed = streakData.restores_used || 0;
            let currentStreak = streakData.current_streak || 0;
            
            if (restoresUsed >= 3) {
                this.showToast('❌ No restores remaining! Max 3 per month.', 3000);
                return;
            }
            
            if (currentStreak === 0) {
                this.showToast('❌ No streak to restore! Start logging in daily.', 3000);
                return;
            }
            
            restoresUsed++;
            
            await this.sb
                .from('consolidated_user_profiles_table')
                .update({
                    streak_data: {
                        current_streak: currentStreak,
                        max_streak: streakData.max_streak || 0,
                        restores_used: restoresUsed,
                        last_login_date: this.getKenyaNow().toISOString().split('T')[0]
                    }
                })
                .eq('user_id', this.userId);
            
            this.metrics.login.streak = currentStreak;
            this.metrics.login.streakRestores = restoresUsed;
            
            this.updateStreakUI();
            
            this.showToast(`✅ Streak restored! You have ${3 - restoresUsed} restores left.`, 3000);
            
            await this.loadFreshData();
            
        } catch (error) {
            console.error('Error restoring streak:', error);
            this.showToast('❌ Failed to restore streak. Try again.', 2000);
        }
    }
    
    // ============================================================
    // 🎨 UPDATE STREAK UI
    // ============================================================
    
    updateStreakUI() {
        const streak = this.metrics.login.streak || 0;
        const restoresLeft = 3 - (this.metrics.login.streakRestores || 0);
        const dayLabel = document.getElementById('daily-streak-day-label');
        if (dayLabel) dayLabel.textContent = streak === 1 ? 'day' : 'days';
        
        if (this.elements.dailyStreakDisplay) {
            this.elements.dailyStreakDisplay.innerText = streak;
        }
        if (this.elements.dailyStreakValue) {
            this.elements.dailyStreakValue.innerText = streak;
        }
        
        const lights = document.querySelectorAll('.streak-light');
        const lightCount = Math.min(streak, 5);
        
        lights.forEach((light, index) => {
            if (index < lightCount) {
                light.classList.add('active');
            } else {
                light.classList.remove('active');
            }
        });
        
        const fireEmoji = document.getElementById('streak-emoji');
        if (fireEmoji) {
            if (streak >= 1) {
                fireEmoji.style.opacity = '1';
                if (streak >= 30) {
                    fireEmoji.textContent = '🔥🔥🔥';
                } else if (streak >= 14) {
                    fireEmoji.textContent = '🔥🔥';
                } else {
                    fireEmoji.textContent = '🔥';
                }
            } else {
                fireEmoji.style.opacity = '0.3';
                fireEmoji.textContent = '🔥';
            }
        }
        
        const progressFill = document.getElementById('streak-progress-fill');
        if (progressFill) {
            const milestones = [1, 3, 7, 14, 30];
            const nextMilestone = milestones.find(day => day > streak);
            const previousMilestone = [...milestones].reverse().find(day => day <= streak) || 0;
            const progress = nextMilestone
                ? Math.max(0, Math.min(100, ((streak - previousMilestone) / (nextMilestone - previousMilestone)) * 100))
                : 100;
            progressFill.style.width = progress + '%';
            progressFill.setAttribute('aria-valuenow', String(Math.round(progress)));
            progressFill.setAttribute('aria-valuemin', '0');
            progressFill.setAttribute('aria-valuemax', '100');
        }
        
        document.querySelectorAll('.streak-milestone, .milestone').forEach(el => {
            const day = parseInt(el.dataset.day);
            el.classList.remove('active', 'reached');
            if (streak >= day) {
                el.classList.add('reached');
            } else if (streak === day - 1) {
                el.classList.add('active');
            }
        });
        
        const statusText = document.getElementById('streak-status-text');
        if (statusText) {
            if (streak === 0) {
                statusText.textContent = '✨ Login today to start your streak!';
            } else if (streak === 1) {
                statusText.textContent = '🔥 Your streak has started! Keep going!';
            } else if (streak >= 30) {
                statusText.textContent = `👑 ${streak} days! You're a LEGEND! 🎉`;
            } else if (streak >= 14) {
                statusText.textContent = `💎 ${streak} days! You're on FIRE! 🔥`;
            } else if (streak >= 7) {
                statusText.textContent = `🌿 ${streak} days! You're growing strong! 💪`;
            } else if (streak >= 3) {
                statusText.textContent = `🌱 ${streak} days! Keep the momentum going!`;
            } else {
                statusText.textContent = `🔥 ${streak} day${streak > 1 ? 's' : ''}! Keep logging in!`;
            }
        }
        
        // The current restore endpoint cannot safely restore a broken streak:
        // it rejects zero streaks and would consume a restore while a streak is active.
        // Keep the control hidden until the restore flow is corrected end-to-end.
        const restoreBtn = document.getElementById('streak-restore-btn');
        if (restoreBtn) {
            restoreBtn.style.display = 'none';
            restoreBtn.disabled = true;
            restoreBtn.setAttribute('aria-hidden', 'true');
        }
    }
    
    // ============================================================
    // 📊 LOAD ALL METRICS
    // ============================================================
    
    async loadAllMetrics() {
        console.log('📊 Loading dashboard metrics...');

        if (this.cacheKey) {
            const cached = localStorage.getItem(this.cacheKey);
            if (cached) {
                try {
                    const { data, timestamp } = JSON.parse(cached);
                    if (data && Date.now() - timestamp < this.CACHE_DURATION) {
                        this.metrics = data;
                        this.updateUIFromMetrics();
                        console.log('ℹ️ Showing cached dashboard values while fresh data loads...');
                    }
                } catch (e) {
                    console.warn('⚠️ Ignoring invalid dashboard cache:', e);
                }
            }
        }

        return await this.loadFreshData();
    }

    // ============================================================
    // 📊 LOAD FRESH DATA - FIXED TO USE RPC DATA
    // ============================================================
    
    async loadFreshData() {
        console.log('📊 Loading fresh dashboard data...');
        
        try {
            if (!this.userId) {
                throw new Error('Dashboard user ID is not available.');
            }

            if (!this.sb ||
                typeof this.sb.from !== 'function' ||
                !this.sb.auth ||
                typeof this.sb.auth.getSession !== 'function') {
                throw new Error('Dashboard Supabase client is unavailable.');
            }

            let sessionData = null;
            let sessionError = null;
            for (let attempt = 0; attempt < 8; attempt++) {
                try {
                    const result = await this.sb.auth.getSession();
                    sessionData = result.data;
                    sessionError = result.error;
                    if (sessionError) throw sessionError;
                    if (sessionData?.session?.user?.id) break;
                } catch (error) {
                    sessionError = error;
                    if (attempt === 7) throw error;
                }
                await new Promise(resolve => setTimeout(resolve, 250));
            }
            if (sessionError) throw sessionError;
            if (!sessionData?.session?.user?.id) throw new Error('No authenticated user session for dashboard.');

            if (sessionData.session.user.id !== this.userId) {
                console.warn('⚠️ Dashboard user ID changed; synchronizing...');
                this.userId = sessionData.session.user.id;
                this.cacheKey = `dashboard_${this.userProfile?.institution_id || window.CURRENT_INSTITUTION_ID || 'tenant'}_${this.userId}`;
            }

            // SINGLE AUTHORITATIVE DASHBOARD RPC:
            // NurseIQ, points, streak, attendance and dashboard metrics all use
            // this payload. Do not add a second get_student_dashboard call here.
            const { data, error } = await this.sb.rpc('get_student_dashboard', {
                p_user_id: this.userId
            });
            
            if (error) throw error;
            // The RPC reports internal failures as a successful response with
            // all-zero metrics. Use the fallback instead of showing those zeros.
            if (data?.error) throw new Error('Dashboard RPC failed: ' + data.error);

            // Expose the authoritative RPC payload for the dashboard HTML bridge.
            window.nchsmDashboardRPCData = data || null;
            try {
                window.dispatchEvent(new CustomEvent('nchsmDashboardRPCReady', { detail: data || {} }));
            } catch (eventError) {
                console.warn('Dashboard RPC event dispatch unavailable:', eventError);
            }
            
            // ✅ Store total points from RPC
            this.metrics.totalPoints = Number(data?.total_points ?? 0);
            this.totalPoints = this.metrics.totalPoints;

            // If the RPC omits point fields, recover them from the student's profile.
            // This does not fabricate values; it only reads the existing profile totals.
            try {
                // The dashboard RPC is authoritative. Only make the profile fallback
                // request when a required points/login field is actually absent.
                const needsProfileFallback =
                    data?.total_points == null ||
                    data?.gamification?.points == null ||
                    data?.nurseiq?.points == null ||
                    data?.login?.count == null ||
                    data?.login?.points == null;
                const profilePoints = needsProfileFallback
                    ? (await this.sb
                        .from('consolidated_user_profiles_table')
                        .select('login_count, gamification_points, total_points, nurseiq_points, full_name')
                        .eq('user_id', this.userId)
                        .maybeSingle()).data
                    : null;
                if (profilePoints) {
                    if (!this.metrics.totalPoints && profilePoints.total_points != null) {
                        this.metrics.totalPoints = Number(profilePoints.total_points) || 0;
                        this.totalPoints = this.metrics.totalPoints;
                    }
                    if (!this.gamificationPoints && profilePoints.gamification_points != null) {
                        this.gamificationPoints = Number(profilePoints.gamification_points) || 0;
                    }
                    if (!this.nurseIQPoints && profilePoints.nurseiq_points != null) {
                        this.nurseIQPoints = Number(profilePoints.nurseiq_points) || 0;
                    }
                    if ((!data?.login?.count || !data?.login?.points) && profilePoints.login_count != null) {
                        const count = Number(profilePoints.login_count) || 0;
                        this.metrics.login = { ...(this.metrics.login || {}), count, points: count * 10 };
                    }
                    if (profilePoints.full_name && this.userProfile) {
                        this.userProfile.full_name = this.userProfile.full_name || profilePoints.full_name;
                    }
                }
            } catch (profilePointError) {
                console.warn('Profile point fallback unavailable:', profilePointError);
            }
            
            // ✅ Store gamification data
            this.gamificationPoints = Number(data?.gamification?.points ?? this.gamificationPoints ?? 0);
            this.metrics.gamification = {
                points: this.gamificationPoints,
                achievements: data?.gamification?.badges || []
            };
            
            // ✅ Login data
            const loginCount = data?.login?.count || 0;
            const loginPoints = data?.login?.points || 0;
            
            this.metrics.login = { 
                count: loginCount, 
                points: loginPoints, 
                streak: data?.login?.streak || 0,
                maxStreak: data?.login?.maxStreak || 0,
                streakRestores: data?.login?.restores || 0
            };
            
            // Attendance data
            this.metrics.attendance = data.attendance || { 
                rate: 0, verified: 0, total: 0, pending: 0, points: 0 
            };
            this.metrics.attendance.points = (this.metrics.attendance.verified || 0) * 10;
            
            // Exam card data
            this.metrics.examCard = data.examCard || { approved: 0, eligible: false };
            
            // ✅ FIXED: NurseIQ data - PRESERVE ALL FIELDS
            this.metrics.nurseiq = {
                questions: data?.nurseiq?.questions || 0,
                score: data?.nurseiq?.score || 0,
                accuracy: data?.nurseiq?.accuracy || 0,
                progress: data?.nurseiq?.progress || 0,
                points: Number(data?.nurseiq?.points ?? this.nurseIQPoints ?? 0)
            };
            
            // Store NurseIQ points separately for easy access
            this.nurseIQPoints = this.metrics.nurseiq.points;
            this.metrics.nurseiqPoints = this.nurseIQPoints;

            this.metrics.assignments = this.firstNumeric(data, [
                'assignments', 'assignment', 'assignment_score', 'assignments_score',
                'assignment_percentage', 'assignments_percentage'
            ]);
            this.metrics.examScore = this.firstNumeric(data, [
                'examScore', 'exam_score', 'exam_percentage', 'exams_percentage'
            ]);
            this.metrics.overall = this.firstNumeric(data, [
                'overall', 'overall_score', 'overall_percentage'
            ]);

            // If progress is 0 but questions > 0, calculate it
            if (this.metrics.nurseiq.questions > 0 && this.metrics.nurseiq.progress === 0) {
                this.metrics.nurseiq.progress = Math.min(Math.round((this.metrics.nurseiq.questions / 105) * 100), 100);
            }
            
            console.log('📊 NurseIQ loaded:', this.metrics.nurseiq);
            console.log('🧠 NurseIQ Points:', this.nurseIQPoints);
            
            // XP data
            this.metrics.xp = data.xp || { 
                current: 0, 
                max: 100, 
                level: 1, 
                percent: 0, 
                total: 0 
            };
            this.metrics.xp.percent = (this.metrics.xp.current / this.metrics.xp.max) * 100;
            
            // Preserve the academic summary from the authoritative RPC.
            this.metrics.academic = data?.academic || {};

            // Exam/resources data
            this.metrics.exams = data?.exam?.title || 'No upcoming exams';
            this.metrics.resources = Number(data?.resources ?? 0);

            // Courses count comes from the authoritative dashboard RPC.
            // The visible My Courses card separately reads the student's actual registrations.
            this.metrics.courses = Number(data?.courses ?? 0);
            
            console.log(`💰 Total Points from RPC: ${this.metrics.totalPoints}`);
            console.log(`🏆 Gamification from RPC: ${this.gamificationPoints}`);
            console.log(`📊 Level from RPC: ${this.metrics.xp.level}`);
            console.log(`🔥 Streak from RPC: ${this.metrics.login.streak}`);
            console.log(`🧠 NurseIQ Points from RPC: ${this.nurseIQPoints}`);
            // These are independent of each other; load them concurrently.
            await Promise.all([
                this.loadReviewsSnapshot(),
                this.loadNewsletterSnapshot()
            ]);
            
            // ✅ Update UI
            this.saveToCache();
            this.updateUIFromMetrics();
            this.updateStreakUI();
            
            // ✅ FIX: Force NurseIQ display
            await this.fixNurseIQDisplay();
            
            // Update last updated time
            if (this.elements.dashboardLastUpdated) {
                const now = this.getKenyaNow();
                this.elements.dashboardLastUpdated.textContent = now.toLocaleTimeString('en-KE', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: true,
                    timeZone: 'Africa/Nairobi'
                });
            }            console.log('✅ Dashboard core data loaded from DATABASE');

            // Independent dashboard cards load concurrently after the main RPC.
            // Announcements use loadAnnouncement() because the RPC value ignores
            // publication status, schedule and cohort targeting.
            await Promise.all([
                this.loadAnnouncement(),
                this.updateExamsMetric(),
                this.loadLeaderboardData('all'),
                this.loadQuickNextClass(),
                this.loadDashboardCourses(),
                this.loadDashboardEvents(),
                this.syncAcademicReportsSnapshot()
            ]);

            // Repaint the dashboard after registration-backed cards finish loading.
            // This prevents an RPC course count of 0 from overwriting the visible
            // student's actual enrolled-unit count.
            this.updateUIFromMetrics();
            this.updateCurrentBlockMetric();
            
        } catch (error) {
            console.error('Dashboard error:', error);
            await this.loadIndividualMetrics();
        }
    }
    
    // ============================================================
    // 🔄 INDIVIDUAL METRICS (FALLBACK)
    // ============================================================
    
    async loadIndividualMetrics() {
        console.log('⚠️ Falling back to individual metrics...');
        
        if (this.userId && this.sb) {
            try {
                const { data: profileData } = await this.sb
                    .from('consolidated_user_profiles_table')
                    .select('login_count, gamification_points, total_points, nurseiq_points')
                    .eq('user_id', this.userId)
                    .single();
                
                const loginCount = profileData?.login_count || 0;
                this.gamificationPoints = profileData?.gamification_points || 0;
                this.metrics.totalPoints = profileData?.total_points || 0;
                this.nurseIQPoints = profileData?.nurseiq_points || 0;
                
                const streakData = await this.calculateDailyStreak();
                this.metrics.login = { 
                    count: loginCount, 
                    points: loginCount * 10, 
                    streak: streakData.streak,
                    maxStreak: streakData.maxStreak,
                    streakRestores: streakData.restores
                };
                this.metrics.gamification.points = this.gamificationPoints;
                this.metrics.nurseiqPoints = this.nurseIQPoints;
                
                console.log(`🧠 Fallback NurseIQ: ${this.nurseIQPoints}`);
            } catch (e) {
                console.warn('Could not fetch profile data:', e);
            }
        }
        
        await Promise.all([
            this.loadAttendanceMetrics(),
            this.loadResourcesMetrics(),
            this.loadExamCardMetrics(),
            this.loadNurseIQMetrics(),
            this.updateExamsMetric(),
            this.loadXPMetrics(),
            this.loadAnnouncement(),
            this.loadLeaderboardData('all'),
            this.loadQuickNextClass(),
            this.loadReviewsSnapshot(),
            this.loadNewsletterSnapshot(),
            this.loadDashboardCourses(),
            this.loadDashboardEvents(),
            this.syncAcademicReportsSnapshot()
        ]);
        this.updateUIFromMetrics();
        this.updateStreakUI();
        this.saveToCache();
        
        // ✅ FIX: Force NurseIQ display after fallback
        await this.fixNurseIQDisplay();
    }
    
    async loadAttendanceMetrics() {
        if (!this.userId || !this.sb) return;
        
        // Check-ins are linked by user_id; student_id may hold the admission number.
        const ownRecord = `user_id.eq.${this.userId},student_id.eq.${this.userId}`;
        try {
            const [totalResult, verifiedResult] = await Promise.all([
                this.sb.from('geo_attendance_logs')
                    .select('id', { count: 'exact', head: true })
                    .or(ownRecord)
                    .eq('institution_id', this.userProfile?.institution_id),
                this.sb.from('geo_attendance_logs')
                    .select('id', { count: 'exact', head: true })
                    .or(ownRecord)
                    .eq('institution_id', this.userProfile?.institution_id)
                    .eq('is_verified', true)
            ]);
            if (totalResult.error) throw totalResult.error;
            if (verifiedResult.error) throw verifiedResult.error;
            const total = Number(totalResult.count || 0);
            const verified = Number(verifiedResult.count || 0);
            const rate = total > 0 ? Math.round((verified / total) * 100) : 0;
            
            this.metrics.attendance = { rate, verified, total, pending: total - verified, points: verified * 10 };
            
        } catch (error) {
            console.error('Attendance error:', error);
        }
    }
    
    async loadExamCardMetrics() {
        if (!this.userId || !this.sb) return;
        
        try {
            const { data: sessionData, error: sessionError } = await this.sb.auth.getSession();
            if (sessionError) throw sessionError;
            const studentId = sessionData?.session?.user?.id || this.userId;
            const institutionId = String(
                this.userProfile?.institution_id ||
                window.currentUserProfile?.institution_id ||
                window.CURRENT_INSTITUTION_ID ||
                ''
            ).trim();
            if (!studentId || !institutionId) throw new Error('Student or institution context is unavailable.');

            const { data: registrations, error } = await this.sb
                .from('student_unit_registrations')
                .select('id, status')
                .eq('student_id', studentId)
                .eq('institution_id', institutionId);
            
            if (error) throw error;
            
            const approved = registrations?.filter(r => r.status === 'approved').length || 0;
            this.metrics.examCard = { approved, eligible: approved > 0 };
            
        } catch (error) {
            console.error('Exam card error:', error);
            this.metrics.examCard = { approved: 0, eligible: false };
        }
    }
    
    async loadResourcesMetrics() {
        if (!this.sb) return;
        
        try {
            const { count, error } = await this.sb
                .from('resources')
                .select('*', { count: 'exact', head: true })
                .eq('institution_id', this.userProfile?.institution_id);
            
            this.metrics.resources = count || 0;
        } catch (error) {
            console.error('Resources error:', error);
            this.metrics.resources = 0;
        }
    }
    
    async loadNurseIQMetrics() {
        if (!this.userId || !this.sb) return;
        
        try {
            let totalQuestions = 0;
            let correctAnswers = 0;
            
            // Get from attempts table
            const { data: attempts, error: attError } = await this.sb
                .from('nurseiq_attempts')
                .select('score, total_questions')
                .eq('student_id', this.userId);
            
            if (!attError && attempts && attempts.length > 0) {
                let attemptQuestions = 0;
                let attemptScore = 0;
                attempts.forEach(a => {
                    attemptQuestions += a.total_questions || 0;
                    attemptScore += a.score || 0;
                });
                
                totalQuestions = attemptQuestions;
                correctAnswers = attemptScore;
            }
            
            // Also check user_progress
            const { data: progress, error: progError } = await this.sb
                .from('user_progress')
                .select('progress_data')
                .eq('user_id', this.userId)
                .maybeSingle();
            
            if (!progError && progress && progress.progress_data) {
                const answers = progress.progress_data.answers || {};
                let progQuestions = 0;
                let progCorrect = 0;
                Object.values(answers).forEach(answer => {
                    if (answer.answered) {
                        progQuestions++;
                        if (answer.correct) progCorrect++;
                    }
                });
                
                if (progQuestions > totalQuestions) {
                    totalQuestions = progQuestions;
                    correctAnswers = progCorrect;
                }
            }
            
            const accuracy = totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 100) : 0;
            const progressPercent = totalQuestions > 0 ? Math.min(Math.round((totalQuestions / 105) * 100), 100) : 0;

            // Exam Review points are awarded once per unique question reviewed
            // and are persisted by NurseIQ under user_progress.progress_data.examReviewState.
            let examReviewPoints = 0;
            try {
                const reviewPoints = progress?.progress_data?.examReviewState?.points;
                examReviewPoints = Number(reviewPoints) || 0;
            } catch (_) {
                examReviewPoints = 0;
            }

            const practicePoints = correctAnswers * 2;
            const points = practicePoints + examReviewPoints;
            
            this.metrics.nurseiq = { 
                progress: progressPercent, 
                accuracy: accuracy, 
                questions: totalQuestions,
                score: correctAnswers,
                points: points
            };
            this.nurseIQPoints = points;
            this.metrics.nurseiqPoints = points;
            
            console.log(`🧠 NurseIQ fallback calculated: ${points} pts (${practicePoints} practice + ${examReviewPoints} exam review)`);
            
        } catch (error) {
            console.error('NurseIQ error:', error);
            this.metrics.nurseiq = { progress: 0, accuracy: 0, questions: 0, score: 0, points: 0 };
        }
    }
    
    // ============================================================
    // ⭐ REVIEWS SNAPSHOT
    // ============================================================
    
    async loadReviewsSnapshot() {
        console.log('⭐ Loading reviews snapshot...');
        
        try {
            if (!this.sb?.auth?.getSession) return;
            const { data: { session }, error: sessionError } = await this.sb.auth.getSession();
            if (sessionError || !session?.user?.id) return;

            const { count: totalReviews, error: totalError } = await this.sb
                .from('student_reviews')
                .select('*', { count: 'exact', head: true })
                .eq('status', 'approved')
                .eq('institution_id', this.userProfile?.institution_id);
            
            if (totalError) throw totalError;
            
            const { data: ratings, error: ratingError } = await this.sb
                .from('student_reviews')
                .select('rating')
                .eq('status', 'approved')
                .eq('institution_id', this.userProfile?.institution_id);
            
            if (ratingError) throw ratingError;
            
            const avgRating = ratings && ratings.length > 0 
                ? (ratings.reduce((sum, r) => sum + (r.rating || 0), 0) / ratings.length).toFixed(1)
                : '0.0';
            
            // Do not issue a student-specific query until the authenticated user ID exists.
            // Previously this could send student_id=eq.undefined during dashboard startup.
            let userPending = 0;
            if (this.userId !== undefined && this.userId !== null && String(this.userId).trim() !== '') {
                const { count, error: pendingError } = await this.sb
                    .from('student_reviews')
                    .select('*', { count: 'exact', head: true })
                    .eq('student_id', this.userId)
                    .eq('institution_id', this.userProfile?.institution_id)
                    .eq('status', 'pending');
                if (pendingError) throw pendingError;
                userPending = count || 0;
            }
            
            this.metrics.reviews = {
                total: totalReviews || 0,
                avg: parseFloat(avgRating),
                pending: userPending || 0
            };
            
            this.updateReviewsUI();
            
        } catch (error) {
            console.error('Error loading reviews snapshot:', error);
        }
    }
    
    updateReviewsUI() {
        const m = this.metrics.reviews;
        
        if (this.elements.reviewsAvg) {
            this.elements.reviewsAvg.textContent = m.avg.toFixed(1);
        }
        if (this.elements.reviewsTotal) {
            this.elements.reviewsTotal.textContent = m.total;
        }
        if (this.elements.reviewsPending) {
            this.elements.reviewsPending.textContent = m.pending;
        }
        
        const badge = document.getElementById('reviewsBadge');
        if (badge) {
            if (m.pending > 0) {
                badge.textContent = m.pending > 99 ? '99+' : m.pending;
                badge.style.display = 'inline-block';
                badge.style.background = '#ef4444';
                badge.style.color = 'white';
                badge.style.padding = '0 8px';
                badge.style.borderRadius = '20px';
                badge.style.fontSize = '10px';
            } else {
                badge.style.display = 'none';
            }
        }
    }
    
    // ============================================================
    // 📧 NEWSLETTER SNAPSHOT
    // ============================================================
    
    async loadNewsletterSnapshot() {
        console.log('📧 Loading newsletter snapshot...');
        
        try {
            if (!this.sb) return;
            
            const { data: subscription, error: subError } = await this.sb
                .from('newsletter_subscribers')
                .select('status')
                .eq('user_id', this.userId)
                .maybeSingle();
            
            if (subError) throw subError;
            
            const { data: latestNews, error: newsError } = await this.sb
                .from('newsletters')
                .select('subject, sent_at')
                .eq('institution_id', this.userProfile?.institution_id)
                .order('sent_at', { ascending: false })
                .limit(1);
            
            if (newsError) throw newsError;
            
            this.metrics.newsletter = {
                subscribed: subscription?.status === 'active',
                latest: latestNews?.[0] || null
            };
            
            this.updateNewsletterUI();
            
        } catch (error) {
            console.error('Error loading newsletter snapshot:', error);
        }
    }
    
    updateNewsletterUI() {
        const m = this.metrics.newsletter;
        
        if (this.elements.newsletterStatus) {
            this.elements.newsletterStatus.textContent = m.subscribed ? '✅ Subscribed' : '📧 Not Subscribed';
            this.elements.newsletterStatus.style.color = m.subscribed ? '#10b981' : '#f59e0b';
        }
        
        if (this.elements.newsletterLatest) {
            if (m.latest) {
                const date = new Date(m.latest.sent_at).toLocaleDateString();
                this.elements.newsletterLatest.textContent = `${m.latest.subject} (${date})`;
            } else {
                this.elements.newsletterLatest.textContent = 'No newsletters yet';
            }
        }
        
        const badge = document.getElementById('newsletterBadge');
        if (badge) {
            if (m.subscribed) {
                badge.textContent = '✓';
                badge.style.display = 'inline-block';
                badge.style.background = '#10b981';
                badge.style.color = 'white';
                badge.style.padding = '0 8px';
                badge.style.borderRadius = '20px';
                badge.style.fontSize = '10px';
            } else {
                badge.textContent = '✕';
                badge.style.display = 'inline-block';
                badge.style.background = '#6b7280';
                badge.style.color = 'white';
                badge.style.padding = '0 8px';
                badge.style.borderRadius = '20px';
                badge.style.fontSize = '10px';
            }
        }
    }
    
    // ============================================================
    // 📝 UPDATE EXAMS METRIC
    // ============================================================
    
    async updateExamsMetric() {
        let upcomingText = 'No upcoming exams';

        // Always show a valid empty state while the exam query is running.
        if (this.elements?.upcomingExam) this.elements.upcomingExam.innerText = 'No upcoming exam';
        if (this.elements?.nextExamDetails) {
            this.elements.nextExamDetails.innerHTML = `
                <div class="next-exam-empty">
                    <strong>No upcoming exam</strong>
                    <span>Check back later for new assessments.</span>
                </div>
            `;
        }
        if (this.elements?.examStatus) this.elements.examStatus.innerText = 'No upcoming exam';

        try {
            if (!this.userProfile) return;
            
            const kenyaNow = this.getKenyaNow();
            const userBlock = this.userProfile.block || this.userProfile.current_block || 'Introductory';
            
            const { data: examRows, error } = await this.sb
                .from('exams')
                .select('*')
                .eq('institution_id', this.userProfile.institution_id)
                .eq('program_type', this.userProfile.program)
                .eq('intake_year', this.userProfile.intake_year)
                .or(`block.eq.${userBlock},block_term.eq.${userBlock}`)
                .order('exam_date', { ascending: true })
                .order('exam_start_time', { ascending: true });
            
            if (error) {
                console.error('Exams query error:', error);
                if (this.elements.upcomingExam) {
                    this.elements.upcomingExam.innerText = 'No upcoming exam';
                }
                this.updateNextExamWidget(null);
                return;
            }
            
            const exams = (examRows || []).filter(exam =>
                String(exam.status || '').trim().toLowerCase() !== 'draft');

            if (exams.length === 0) {
                upcomingText = 'No exams scheduled';
                if (this.elements.upcomingExam) {
                    this.elements.upcomingExam.innerText = upcomingText;
                }
                this.updateNextExamWidget(null);
                return;
            }
            
            let upcomingExams = [];
            let currentExams = [];
            let completedExams = [];
            
            exams.forEach(exam => {
                try {
                    const examDate = new Date(exam.exam_date);
                    const examTime = exam.exam_start_time || '00:00:00';
                    const [hours, minutes] = examTime.split(':').map(Number);
                    examDate.setHours(hours || 0, minutes || 0, 0, 0);
                    
                    const examDateTime = examDate;
                    const isUpcoming = examDateTime > kenyaNow;
                    const isToday = examDateTime.toDateString() === kenyaNow.toDateString();
                    const isPast = examDateTime < kenyaNow;
                    
                    if (isUpcoming || (isToday && !isPast)) {
                        upcomingExams.push(exam);
                    } else if (isPast && exam.status !== 'Completed') {
                        if (isToday) currentExams.push(exam);
                        else completedExams.push(exam);
                    } else {
                        completedExams.push(exam);
                    }
                    
                } catch (e) {
                    console.error('Error processing exam:', exam.id, e);
                }
            });
            
            upcomingExams.sort((a, b) => {
                const dateA = new Date(`${a.exam_date}T${a.exam_start_time || '00:00:00'}`);
                const dateB = new Date(`${b.exam_date}T${b.exam_start_time || '00:00:00'}`);
                return dateA - dateB;
            });
            
            if (upcomingExams.length > 0) {
                const nextExam = upcomingExams[0];
                const examDate = new Date(nextExam.exam_date);
                const formattedDate = this.formatKenyaDate(examDate);
                const examTitle = nextExam.exam_name || nextExam.title || 'Exam';
                upcomingText = `${examTitle} - ${formattedDate}`;
                this.metrics.nextExam = nextExam;
                this.updateNextExamWidget(nextExam);
                
            } else if (currentExams.length > 0) {
                const todayExam = currentExams[0];
                const examTitle = todayExam.exam_name || todayExam.title || 'Exam';
                upcomingText = `📅 ${examTitle} - Today`;
                this.metrics.nextExam = todayExam;
                this.updateNextExamWidget(todayExam);
                
            } else if (completedExams.length > 0) {
                const lastExam = completedExams[completedExams.length - 1];
                const examTitle = lastExam.exam_name || lastExam.title || 'Exam';
                upcomingText = `✅ ${examTitle} (Completed)`;
                this.metrics.nextExam = null;
                this.updateNextExamWidget(null);
                
            } else {
                upcomingText = 'No upcoming exams';
                this.metrics.nextExam = null;
                this.updateNextExamWidget(null);
            }
            
            this.metrics.exams = upcomingText;
            if (this.elements.upcomingExam) {
                this.elements.upcomingExam.innerText = upcomingText;
            }
            
        } catch (error) {
            console.error('Exams error:', error);
            if (this.elements.upcomingExam) {
                this.elements.upcomingExam.innerText = 'No upcoming exam';
            }
            this.updateNextExamWidget(null);
        }
    }
    
    updateNextExamWidget(exam) {
        // Keep the existing card header and footer. Only render the content area.
        const card = document.getElementById('next-exam-widget');
        const container = document.getElementById('next-exam-details');
        const statusBar = document.getElementById('dashboard-exam-status');
        const header = card?.querySelector('.nchsm-card-head');
        if (!card || !container) return;

        const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
            '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
        }[c]));
        const paths = {
            check:'<path d="M20 6L9 17l-5-5"/>',
            alert:'<path d="M12 8v5M12 16.5v.5"/>',
            book:'<path d="M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2zM22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z"/>',
            card:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h6M7 14h4"/><circle cx="16.5" cy="12" r="1.5"/>',
            cal:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M16 3v4M8 3v4M4 10h16M12 13v5M9.5 15.5h5"/>'
        };
        const svg = (path, size = 16, width = 2) =>
            `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

        if (card._nextExamCountdownInterval) {
            clearInterval(card._nextExamCountdownInterval);
            card._nextExamCountdownInterval = null;
        }
        if (!exam || !exam.exam_date) {
            container.innerHTML = `
                <div class="ne-empty">
                    <div class="ne-date ne-date-placeholder" aria-hidden="true">${svg(paths.cal,25,2)}<span>DATE</span></div>
                    <div class="ne-empty-copy"><h3>No upcoming exam</h3><p>No exams have been scheduled yet.</p></div>
                </div>
                <div class="ne-actions"><a class="ne-btn ghost" href="#exams" data-tab="cats">${svg(paths.cal)} Open Exam Calendar</a></div>`;
            if (header) { const oldChip = header.querySelector('.ne-reference-chip'); if (oldChip) oldChip.remove(); const chip = document.createElement('span'); chip.className = 'ne-reference-chip'; chip.textContent = 'None scheduled'; header.appendChild(chip); }
            if (statusBar) statusBar.textContent = '';
            const illustration = card.querySelector('.next-exam-illustration');
            if (illustration) illustration.hidden = true;
            card.classList.add('ne-reference-layout');
            return;
        }

        const start = new Date(exam.exam_date);
        if (Number.isNaN(start.getTime())) {
            container.innerHTML = '<div class="ne-empty"><strong>Exam date unavailable</strong></div>';
            if (statusBar) statusBar.textContent = 'Date unavailable';
            return;
        }
        const time = String(exam.exam_start_time || '00:00').slice(0,5);
        const [hh, mm] = time.split(':').map(Number);
        start.setHours(hh || 0, mm || 0, 0, 0);
        const durationMinutes = Math.max(1, Number(exam.duration_minutes || 90));
        const end = new Date(start.getTime() + durationMinutes * 60000);
        const now = this.getKenyaNow ? this.getKenyaNow() : new Date();
        const dayStart = new Date(now); dayStart.setHours(0,0,0,0);
        const examDay = new Date(start); examDay.setHours(0,0,0,0);
        const daysLeft = Math.round((examDay - dayStart) / 86400000);
        const today = daysLeft === 0;
        const soon = daysLeft > 0 && daysLeft <= 7;
        const typeRaw = String(exam.exam_type || exam.assessment_type || 'EXAM');
        const type = typeRaw.toUpperCase().includes('CAT') ? 'CAT' : typeRaw;
        const code = exam.unit_code || exam.course_code || exam.subject_code || exam.exam_code || '';
        const name = exam.exam_name || exam.title || 'Scheduled assessment';
        const venue = exam.venue || exam.exam_venue || exam.exam_hall || 'Venue to be confirmed';
        const cardState = String(exam.exam_card_status || exam.exam_card_state || exam.card_status || exam.examCard || '').toLowerCase().replace(/[ -]/g,'_');
        const blocked = ['blocked','on_hold','hold','held'].includes(cardState);
        const pending = ['pending','processing'].includes(cardState);
        const ready = ['ready','approved','issued'].includes(cardState);
        const marks = Number(exam.total_marks || exam.marks_out_of || 0);
        const passMark = Number(exam.pass_mark || (marks ? Math.round(marks * .6) : 0));
        const duration = durationMinutes >= 60
            ? `${Math.floor(durationMinutes / 60)} h${durationMinutes % 60 ? ' ' + durationMinutes % 60 + ' min' : ''}`
            : `${durationMinutes} min`;
        const countdown = today ? 'Today' : daysLeft === 1 ? 'Tomorrow' : daysLeft > 1 ? `In ${daysLeft} days` : 'Scheduled';
        const status = (ok, waiting) => ok
            ? `<span class="st ok">${svg(paths.check,12,3)}</span>`
            : waiting ? '<span class="st todo"></span>'
            : `<span class="st bad">${svg(paths.alert,12,3)}</span>`;
        const bring = Array.isArray(exam.bring_items) && exam.bring_items.length
            ? exam.bring_items : (String(type).toUpperCase().includes('OSCE') || String(type).toUpperCase().includes('PRACTICAL')
                ? ['Full clinical uniform','Student ID','Fob watch'] : ['Student ID','Exam card','Blue or black pen']);
        // Keep the dashboard compact: show the detailed readiness checklist only
        // during the final two hours before an exam and while it is in progress.
        const readinessWindowMs = 2 * 60 * 60 * 1000;
        if (header) { const oldChip = header.querySelector('.ne-reference-chip'); if (oldChip) oldChip.remove(); const chip = document.createElement('span'); chip.className = 'ne-reference-chip' + (today ? ' today' : soon ? ' soon' : ''); chip.textContent = countdown; header.appendChild(chip); }
        const payHref = '#finance';
        const reviseHref = '#resources';

        container.innerHTML = `
            <div class="ne-main">
                <div class="ne-date">
                    <div class="m">${escape(start.toLocaleDateString('en-GB',{month:'short'}).toUpperCase())}</div>
                    <div class="d">${start.getDate()}</div>
                    <div class="w">${escape(start.toLocaleDateString('en-GB',{weekday:'short'}))}</div>
                </div>
                <div class="ne-what">
                    <div class="ne-tags">${code ? `<span class="ne-tag gold">${escape(code)}</span>` : ''}<span class="ne-tag">${escape(type)}</span></div>
                    <h3 class="ne-name">${escape(name)}</h3>
                </div>
            </div>
            <div class="ne-countdown" role="timer" aria-live="off">
                <div class="ne-countdown-heading">Time remaining</div>
                <div class="ne-countdown-units">
                    <div><b data-countdown-days>00</b><small>Days</small></div>
                    <div><b data-countdown-hours>00</b><small>Hours</small></div>
                    <div><b data-countdown-minutes>00</b><small>Minutes</small></div>
                    <div><b data-countdown-seconds>00</b><small>Seconds</small></div>
                </div>
            </div>
            <div class="ne-meta">
                <div><small>Time</small><b>${escape(time)}–${escape(end.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}))}</b></div>
                <div><small>${String(type).toUpperCase().includes('OSCE') || String(type).toUpperCase().includes('PRACTICAL') ? 'Station / Venue' : 'Venue'}</small><b>${escape(venue)}</b></div>
                <div><small>Duration</small><b>${escape(duration)}</b></div>
            </div>
            ${blocked ? `<div class="ne-alert" role="alert">${svg('<circle cx="12" cy="12" r="9"/>'+paths.alert,26,2.2)}<span><b>Exam card on hold</b>${escape(exam.exam_card_reason || exam.block_reason || 'Clear your fee balance to get your exam card.')}</span><a href="${payHref}" data-tab="finance">Pay fees</a></div>` : ''}
            ${`<div class="ne-ready" data-exam-readiness hidden><h4>Exam readiness</h4><ul>
                <li>${status(exam.registration_status !== 'not_registered' && exam.registered !== false,false)}<span>Registered${code ? ' for ' + escape(code) : ''}</span></li>
                <li>${status(ready,pending)}<span>Exam card ${ready ? 'ready' : pending ? 'being processed' : blocked ? 'on hold' : 'status to be confirmed'}</span></li>
                <li>${status(false,true)}<span>Bring: ${bring.map(escape).join(', ')}<small>Arrive 15 min early. Phones off and in your bag.</small></span></li>
            </ul></div>`}
            <div class="ne-actions">
                ${ready && (today || soon) ? `<a class="ne-btn primary" href="#exam-card" data-tab="exam-card">${svg(paths.card)} Exam card</a>` : `<button class="ne-btn primary" type="button" data-exam-revise>${svg(paths.book)} Revise</button>`}
                <button class="ne-btn ghost" type="button" data-add-exam-calendar>${svg(paths.cal)} Add to calendar</button>
            </div>`;

        card.classList.add('ne-reference-layout');
        if (statusBar) statusBar.textContent = '';
        const updateExamCountdown = () => {
            const remaining = start.getTime() - (this.getKenyaNow ? this.getKenyaNow().getTime() : Date.now());
            const readinessPanel = container.querySelector('[data-exam-readiness]');
            if (readinessPanel) {
                const withinReadinessWindow = remaining <= readinessWindowMs && remaining >= -(durationMinutes * 60000);
                readinessPanel.hidden = !withinReadinessWindow;
            }
            const units = container.querySelector('.ne-countdown-units');
            if (!units) return;
            if (remaining <= 0) {
                const elapsed = Date.now() - start.getTime();
                const state = elapsed < durationMinutes * 60000 ? 'Exam in progress' : 'Exam completed';
                const heading = container.querySelector('.ne-countdown-heading');
                if (heading) heading.textContent = state;
                units.hidden = true;
                if (card._nextExamCountdownInterval) clearInterval(card._nextExamCountdownInterval);
                card._nextExamCountdownInterval = null;
                return;
            }
            const seconds = Math.floor(remaining / 1000);
            const values = {
                days: Math.floor(seconds / 86400),
                hours: Math.floor((seconds % 86400) / 3600),
                minutes: Math.floor((seconds % 3600) / 60),
                seconds: seconds % 60
            };
            Object.entries(values).forEach(([unit, value]) => {
                const node = container.querySelector('[data-countdown-' + unit + ']');
                if (node) node.textContent = unit === 'days' ? String(value) : String(value).padStart(2, '0');
            });
        };
        updateExamCountdown();
        card._nextExamCountdownInterval = setInterval(updateExamCountdown, 1000);
        const addCalendarButton = container.querySelector('[data-add-exam-calendar]');
        if (addCalendarButton) {
            addCalendarButton.addEventListener('click', () => {
                window.addStudentCalendarEvent({
                    date: exam.exam_date,
                    startTime: exam.exam_start_time || '09:00:00',
                    durationMinutes,
                    title: name,
                    details: [code, type, exam.description || exam.instructions || ''].filter(Boolean).join(' — '),
                    venue: venue === 'Venue to be confirmed' ? '' : venue,
                    organizer: 'Examinations Department'
                });
            });
        }

        const reviseButton = container.querySelector('[data-exam-revise]');
        if (reviseButton) {
            reviseButton.addEventListener('click', async event => {
                event.preventDefault();
                this.navigateTo('resources');
                const resourcesTab = document.getElementById('resources');
                if (resourcesTab && !resourcesTab.classList.contains('active')) {
                    document.querySelectorAll('.tab-content').forEach(tab => {
                        tab.classList.remove('active');
                        tab.style.display = 'none';
                    });
                    resourcesTab.classList.add('active');
                    resourcesTab.style.display = 'block';
                }
                const resourceModule = window.resourcesModule;
                if (resourceModule?.openForExam) {
                    await resourceModule.openForExam(code, name);
                    resourcesTab?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                } else {
                    console.warn('[Next Exam] Student Resources module is not ready yet.');
                    if (typeof window.showToast === 'function') window.showToast('Resources are still loading. Please try again in a moment.', 'info');
                }
            });
        }
        container.querySelectorAll('[data-tab]').forEach(link => {
            link.addEventListener('click', event => {
                event.preventDefault();
                this.navigateTo(link.getAttribute('data-tab'));
            });
        });
    }
    
    getTimeUntilExam(examDate) {
        const now = this.getKenyaNow();
        const diffMs = examDate - now;
        
        if (diffMs < 0) return 'Expired';
        
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        const diffHours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const diffMinutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
        
        if (diffDays > 0) return `${diffDays}d ${diffHours}h`;
        else if (diffHours > 0) return `${diffHours}h ${diffMinutes}m`;
        else if (diffMinutes > 0) return `${diffMinutes}m`;
        else return 'Starting soon!';
    }
    
    async loadAnnouncement() {
        if (!this.userProfile || !this.sb) return;
        try {
            const profile = this.userProfile || {};
            const institutionId = profile.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId;
            if (!institutionId) throw new Error('Student institution could not be resolved.');
            const program = String(profile.program || profile.department || '').trim();
            const intake = String(profile.intake_year || '').trim();
            const academicYear = String(profile.academic_year || profile.current_academic_year || profile.year_of_study || '').trim();
            const semester = String(profile.current_semester || profile.semester || '').trim();
            const academicPeriod = String(profile.current_block || profile.block || profile.current_term || profile.term || '').trim();
            const now = new Date().toISOString();

            const { data: rows, error } = await this.sb
                .from('announcements')
                .select('id,title,message,content,program,target_block,intake_year,audience_scope,academic_year,semester,academic_period,priority,status,is_active,publish_at,published_at,created_at')
                .eq('institution_id', institutionId)
                .eq('is_active', true)
                .in('status', ['published','scheduled'])
                .or('publish_at.is.null,publish_at.lte.' + now)
                .order('created_at', { ascending: false })
                .order('published_at', { ascending: false, nullsFirst: false })
                .limit(100);
            if (error) throw error;

            const norm = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
            const matches = (rows || []).filter(item => {
                if (norm(item.status) === 'scheduled' && item.publish_at && new Date(item.publish_at).getTime() > Date.now()) return false;
                const scope = norm(item.audience_scope || 'cohort');
                if (scope === 'all_students') return true;
                if (!program || norm(item.program) !== norm(program)) return false;
                if (scope === 'programme') return true;
                if (item.intake_year != null && intake && norm(item.intake_year) !== norm(intake)) return false;
                if (item.academic_year && norm(item.academic_year) !== norm(academicYear)) return false;
                if (item.semester && norm(item.semester) !== norm(semester)) return false;
                const period = item.academic_period || item.target_block;
                if (period && !['all','general'].includes(norm(period)) &&
                    norm(period) !== norm(academicPeriod) && norm(period) !== norm(semester)) return false;
                return true;
            });
            const announcement = matches[0] || null;
            const announcementTitle = document.getElementById('student-announcement-title');
            if (this.elements.announcementText) {
                if (announcementTitle) announcementTitle.textContent = announcement?.title || 'Official Announcement';
                this.elements.announcementText.textContent = announcement
                    ? (announcement.message || announcement.content || 'Announcement')
                    : 'No new announcements at this time.';
                if (announcement) {
                    this.elements.announcementText.dataset.announcementId = announcement.id;
                    this.elements.announcementText.setAttribute('aria-label', 'Latest announcement: ' + (announcement.title || announcement.message || ''));
                } else {
                    delete this.elements.announcementText.dataset.announcementId;
                }
            }
            if (announcement?.id && this.sb.auth?.getUser) {
                const auth = await this.sb.auth.getUser();
                const userId = auth.data?.user?.id;
                if (userId) {
                    const readResult = await this.sb.from('announcement_reads').upsert({
                        announcement_id: announcement.id,
                        institution_id: institutionId,
                        user_id: userId
                    }, { onConflict: 'announcement_id,user_id', ignoreDuplicates: true });
                    if (readResult.error) console.warn('[Student Dashboard] Announcement read receipt was not saved:', readResult.error.message);
                }
            }
        } catch (error) {
            console.error('[Student Dashboard] Announcement error:', error);
            if (this.elements.announcementText) this.elements.announcementText.textContent = 'Announcements are temporarily unavailable.';
        }
    }

    // ============================================================
    // 🏆 LEADERBOARD — accurate all-time ranking
    // Weekly/monthly views need a dated points ledger; never derive them from lifetime totals.
    async loadLeaderboardData(period = 'all') {
        const container = this.elements?.dashboardLeaderboard || document.querySelector('.nchsm-leaderboard');
        if (!container) return;

        const normalizedPeriod = String(period || 'all').toLowerCase().replace(/[^a-z]/g, '');
        const isAllTime = ['all', 'alltime', 'lifetime'].includes(normalizedPeriod);
        container.querySelectorAll('.leader-row:not(.leader-head), .leaderboard-message').forEach(row => row.remove());

        if (!this.sb) {
            container.insertAdjacentHTML('beforeend', '<div class="leaderboard-message">Leaderboard connection unavailable.</div>');
            return;
        }
        if (!isAllTime) {
            const label = normalizedPeriod.includes('week') ? 'Weekly' : (normalizedPeriod.includes('month') ? 'Monthly' : 'Selected-period');
            const message = document.createElement('div');
            message.className = 'leaderboard-message';
            message.textContent = label + ' rankings require dated point history. Lifetime totals are not substituted.';
            container.appendChild(message);
            return;
        }

        const loading = document.createElement('div');
        loading.className = 'leaderboard-message';
        loading.setAttribute('role', 'status');
        loading.textContent = 'Loading institution leaderboard…';
        container.appendChild(loading);

        try {
            // Students must not read the full profile table to build a leaderboard.
            // The tenant-scoped RPC returns only rank, display name and point total.
            const { data, error } = await this.sb.rpc('get_student_leaderboard');
            if (error) throw error;
            loading.remove();

            const rows = Array.isArray(data) ? data : [];
            if (!rows.length) {
                const message = document.createElement('div');
                message.className = 'leaderboard-message';
                message.textContent = 'No student leaderboard data is available for this institution yet.';
                container.appendChild(message);
                return;
            }

            rows.forEach((user, index) => {
                const rank = Number(user.rank) || index + 1;
                const isCurrent = user.is_current_user === true;
                const row = document.createElement('div');
                row.className = 'leader-row' + (isCurrent ? ' leader-current' : '');

                const rankEl = document.createElement('b');
                rankEl.className = 'rank rank-' + Math.min(rank, 3);
                rankEl.textContent = String(rank);

                const nameEl = document.createElement('strong');
                nameEl.textContent = user.full_name || 'Student';
                if (isCurrent) {
                    const you = document.createElement('span');
                    you.className = 'leader-you';
                    you.textContent = ' You';
                    nameEl.appendChild(you);
                }

                const pointsEl = document.createElement('b');
                pointsEl.textContent = (Number(user.total_points) || 0).toLocaleString() + ' pts';
                pointsEl.title = 'All-time accumulated student points';
                pointsEl.setAttribute('aria-label', (Number(user.total_points) || 0).toLocaleString() + ' all-time points');
                row.append(rankEl, nameEl, pointsEl);
                container.appendChild(row);

                this.metrics.leaderboard = this.metrics.leaderboard || [];
                this.metrics.leaderboard[index] = {
                    rank,
                    name: user.full_name || 'Student',
                    points: Number(user.total_points) || 0,
                    isCurrent
                };
            });
        } catch (error) {
            console.error('[Student Dashboard] Leaderboard RPC failed:', error);
            loading.remove();
            const message = document.createElement('div');
            message.className = 'leaderboard-message';
            message.textContent = 'Leaderboard is temporarily unavailable. Please refresh and try again.';
            container.appendChild(message);
        }
    }

    // 📚 REDESIGNED DASHBOARD COURSES
    // ============================================================

    async loadDashboardCourses() {
        const container = this.elements?.dashboardCourses || document.querySelector('.nchsm-courses');
        if (!container || !this.sb || !this.userId) return;

        try {
            // Only approved, active registrations for this student and institution.
            const { data: sessionData, error: sessionError } = await this.sb.auth.getSession();
            if (sessionError) throw sessionError;
            const studentId = sessionData?.session?.user?.id || this.userId;
            const institutionId = String(
                this.userProfile?.institution_id ||
                window.currentUserProfile?.institution_id ||
                window.CURRENT_INSTITUTION_ID ||
                ''
            ).trim();
            if (!studentId || !institutionId) throw new Error('Student or institution context is unavailable.');

            const { data: registrations, error: regError } = await this.sb
                .from('student_unit_registrations')
                .select('unit_code, unit_name, status, completion_status, block, created_at')
                .eq('student_id', studentId)
                .eq('institution_id', institutionId)
                .order('created_at', { ascending: false });
            if (regError) throw regError;

            const byUnit = new Map();
            (Array.isArray(registrations) ? registrations : []).forEach(reg => {
                const status = String(reg.status || '').trim().toLowerCase();
                const completion = String(reg.completion_status || '').trim().toLowerCase();
                if (status !== 'approved' || completion === 'completed') return;
                const code = String(reg.unit_code || '').trim();
                const name = String(reg.unit_name || '').trim();
                if (!code && !name) return;
                const key = (code || name).toLowerCase();
                if (!byUnit.has(key)) byUnit.set(key, { code, name });
                else if (!byUnit.get(key).name && name) byUnit.get(key).name = name;
            });
            const normalized = Array.from(byUnit.values());

            this.metrics.courses = normalized.length;
            document.querySelectorAll('#dashboard-active-courses').forEach(el => {
                el.textContent = String(normalized.length);
            });
            if (this.elements?.snapshotActiveCourses) this.elements.snapshotActiveCourses.textContent = String(normalized.length);

            container.style.overflow = 'visible';
            container.style.height = 'auto';
            container.style.minHeight = '0';
            container.innerHTML = '';

            const heading = container.closest('.courses-card')?.querySelector('.nchsm-card-title small');
            if (heading) heading.textContent = normalized.length
                ? `Currently enrolled units · Showing ${Math.min(3, normalized.length)} of ${normalized.length}`
                : 'Currently enrolled units';

            if (!normalized.length) {
                const empty = document.createElement('div');
                empty.className = 'course-row course-row-empty';
                empty.innerHTML = '<span class="course-subject-icon subject-default"><i class="fas fa-book-medical" aria-hidden="true"></i></span><strong>No approved active units</strong>';
                container.appendChild(empty);
                return;
            }

            const subjectFor = (course) => {
                const text = `${course.code || ''} ${course.name || ''}`.toLowerCase();
                if (/research|methodolog|statistics|biomedical|microbiology|immunology/.test(text)) return { icon: 'fa-microscope', tone: 'subject-research' };
                if (/maternity|maternal|reproductive|obstetric|newborn|neonat|paediatric|pediatric|child health/.test(text)) return { icon: 'fa-baby', tone: 'subject-maternity' };
                if (/community|public health|epidemiolog/.test(text)) return { icon: 'fa-heartbeat', tone: 'subject-community' };
                if (/medical surgical|surgical|nursing|clinical|placement|ward|midwifery/.test(text)) return { icon: 'fa-stethoscope', tone: 'subject-clinical' };
                if (/pharmac|drug|medicine/.test(text)) return { icon: 'fa-pills', tone: 'subject-pharmacy' };
                if (/mental|psychiatr|psychology/.test(text)) return { icon: 'fa-brain', tone: 'subject-mental' };
                return { icon: 'fa-book-medical', tone: 'subject-default' };
            };

            // The dashboard is a preview, not the full unit register. Keep the
            // complete approved count above and show at most three useful links.
            normalized.slice(0, 3).forEach(course => {
                const row = document.createElement('button');
                row.type = 'button';
                row.className = 'course-row';
                row.setAttribute('aria-label', `Open ${course.name || course.code || 'unit'} in My Units`);

                const subject = subjectFor(course);
                const subjectIcon = document.createElement('span');
                subjectIcon.className = `course-subject-icon ${subject.tone}`;
                subjectIcon.setAttribute('aria-hidden', 'true');
                const glyph = document.createElement('i');
                glyph.className = `fas ${subject.icon}`;
                subjectIcon.appendChild(glyph);

                const code = document.createElement('span');
                code.className = 'course-code';
                code.textContent = course.code || 'UNIT';

                const name = document.createElement('strong');
                const fullName = course.name || course.code || 'Unit';
                name.textContent = fullName;
                name.title = fullName;

                const arrow = document.createElement('i');
                arrow.className = 'fas fa-chevron-right course-row-arrow';
                arrow.setAttribute('aria-hidden', 'true');

                row.append(subjectIcon, code, name, arrow);
                row.addEventListener('click', () => this.navigateTo('hub-courses'));
                container.appendChild(row);
            });
        } catch (error) {
            console.error('Dashboard courses error:', error);
            this.metrics.courses = 0;
            document.querySelectorAll('#dashboard-active-courses').forEach(el => { el.textContent = '—'; });
            if (this.elements?.snapshotActiveCourses) this.elements.snapshotActiveCourses.textContent = '—';
            container.innerHTML = '<div class="course-row course-row-empty"><span class="course-subject-icon subject-default"><i class="fas fa-circle-exclamation" aria-hidden="true"></i></span><strong>Unable to load registered units. Refresh or check your access.</strong></div>';
        }
    }

    // 📅 REDESIGNED DASHBOARD EVENTS
    // ============================================================

    async loadDashboardEvents() {
        const container = this.elements?.dashboardEvents || document.querySelector('.nchsm-events');
        if (!container || !this.sb) return;

        try {
            const studentBlock = this.userProfile?.block || this.userProfile?.current_block;

            let query = this.sb
                .from('timetables')
                .select('*')
                .eq('institution_id', this.userProfile?.institution_id)
                .gte('class_date', this.getKenyaNow().toISOString().split('T')[0])
                .order('class_date', { ascending: true })
                .order('start_time', { ascending: true })
                .limit(8);

            if (studentBlock) query = query.eq('block', studentBlock);

            const { data: events, error } = await query;
            if (error) throw error;

            const now = this.getKenyaNow();
            const upcoming = (events || []).filter(event => {
                if (!event.class_date) return false;
                const time = event.start_time || '00:00:00';
                const date = new Date(`${event.class_date}T${time}`);
                return !Number.isNaN(date.getTime()) && date >= now;
            }).slice(0, 2);

            container.innerHTML = '';

            if (!upcoming.length) {
                container.innerHTML =
                    '<div class="nchsm-events-empty"><span class="nchsm-events-empty-icon" aria-hidden="true"><i class="fas fa-calendar-check"></i></span><div><strong>You’re all caught up</strong><span>No upcoming events are scheduled for your current block.</span><button type="button" class="nchsm-events-calendar-link" data-tab="calendar">Open Academic Calendar <i class="fas fa-arrow-right" aria-hidden="true"></i></button></div></div>';
                container.querySelector('[data-tab="calendar"]')?.addEventListener('click', () => this.navigateTo('calendar'));
                return;
            }

            upcoming.forEach((event, index) => {
                const d = new Date(`${event.class_date}T00:00:00`);
                const month = d.toLocaleDateString('en-KE', { month: 'short', timeZone: 'Africa/Nairobi' }).toUpperCase();
                const day = d.toLocaleDateString('en-KE', { day: '2-digit', timeZone: 'Africa/Nairobi' });
                const startTime = (event.start_time || '').slice(0, 5) || '—';
                const endTime = (event.end_time || '').slice(0, 5) || '';
                const title = event.session_name || event.course_name || event.title || 'Scheduled session';
                const venue = event.venue || event.location || 'Venue TBA';

                const row = document.createElement('div');
                row.className = 'nchsm-event';

                const date = document.createElement('div');
                date.className = 'event-date';

                const label = document.createElement('b');
                label.textContent = index === 0 ? 'NEXT' : month;

                const dayEl = document.createElement('strong');
                dayEl.textContent = day;
                date.append(label, dayEl);

                const info = document.createElement('div');
                info.className = 'event-info';

                const titleEl = document.createElement('strong');
                titleEl.textContent = title;

                const details = document.createElement('span');
                const clock = document.createElement('i');
                clock.className = 'fas fa-clock';
                clock.setAttribute('aria-hidden', 'true');

                const location = document.createElement('i');
                location.className = 'fas fa-location-dot';
                location.setAttribute('aria-hidden', 'true');

                details.append(
                    clock,
                    document.createTextNode(` ${startTime}${endTime ? ` — ${endTime}` : ''} `),
                    location,
                    document.createTextNode(` ${venue}`)
                );

                info.append(titleEl, details);
                row.append(date, info);
                row.addEventListener('click', () => this.navigateTo('calendar'));
                container.appendChild(row);
            });
        } catch (error) {
            console.error('Dashboard events error:', error);
            container.innerHTML = '<div class="nchsm-event"><div class="event-date"><b>DATE</b><strong>—</strong></div><div class="event-info"><strong>Unable to load events</strong><span>Open the Academic Calendar for details.</span></div></div>';
        }
    }

    // ============================================================
    // 📅 NEXT CLASS
    // ============================================================
    
    async loadQuickNextClass() {
        const card = document.getElementById('quick-next-class');
        if (!card) return;
        const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
        const norm = value => String(value ?? '').trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
        const dateKey = date => new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi'}).format(date);
        const at = (date,time) => new Date(String(date).slice(0,10)+'T'+(String(time || '00:00:00').length===5?String(time)+':00':String(time || '00:00:00'))+'+03:00');
        const hm = date => date.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'});
        const dayName = (date,now) => {
            const d=dateKey(date), t=dateKey(now), tomorrow=new Date(now.getTime()+86400000);
            return d===t?'Today':d===dateKey(tomorrow)?'Tomorrow':date.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'Africa/Nairobi'});
        };
        const duration = ms => { const total=Math.max(0,Math.ceil(ms/60000)); const hours=Math.floor(total/60), minutes=total%60; return hours+'h '+String(minutes).padStart(2,'0')+'m'; };
        const initials = name => String(name||'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join('')||'—';
        try {
            const profile=this.userProfile||{}, institutionId=profile.institution_id;
            if(!institutionId||!this.sb) throw new Error('Student institution or database connection is unavailable');
            const now=new Date(), today=dateKey(now);
            const studentBlock=profile.current_block||profile.block||profile.current_semester||profile.semester||'';
            const studentProgram=profile.program||profile.program_type||profile.department||'';
            const intake=String(profile.intake_year||profile.admission_year||'').trim();
            const yearValue = profile.year_of_study ?? profile.current_year ?? profile.study_year ?? '';
            const ym = String(yearValue).match(/\d+/);
            const year = ym ? Number(ym[0]) : null;
            const canonical=await Promise.race([
                this.sb.from('institution_timetable_entries').select('*').eq('institution_id',institutionId).eq('publication_status','published')
                    .gte('session_date',today).order('session_date',{ascending:true}).order('start_time',{ascending:true}).limit(200),
                new Promise((_,reject)=>setTimeout(()=>reject(new Error('Timetable request timed out after 12 seconds')),12000))
            ]);
            if(canonical.error) console.warn('[Next class] Canonical timetable query:',canonical.error);
            let rows=canonical.data||[];
            const ids=[...new Set(rows.map(r=>r.programme).filter(v=>/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(String(v||''))))];
            const programs=new Map();
            if(ids.length){
                const pr=await this.sb.from('programs').select('id,program_code,program_name').in('id',ids);
                if(!pr.error)(pr.data||[]).forEach(p=>programs.set(p.id,p));
            }
            const eligible=r=>{
                if(intake&&r.intake_year&&String(r.intake_year).trim()!==intake)return false;
                const block=r.block||r.block_term||r.target_block||r.semester;
                if(studentBlock&&block&&norm(block)!==norm(studentBlock))return false;
                if (year && r.year_of_study) {
                    const rowYearMatch = String(r.year_of_study).match(/\d+/);
                    const rowYear = rowYearMatch ? Number(rowYearMatch[0]) : null;
                    if (rowYear !== null && rowYear !== year) return false;
                }
                const p=programs.get(r.programme), candidate=p?(p.program_code||p.program_name):r.programme;
                if(studentProgram&&candidate&&norm(candidate)!==norm(studentProgram)&&!norm(p?.program_name).includes(norm(studentProgram))&&!norm(studentProgram).includes(norm(p?.program_code||'')))return false;
                return true;
            };
            const mapRow=r=>{
                const d=r.session_date||r.class_date||r.date;
                return {...r,classDate:d,startAt:at(d,r.start_time),endAt:at(d,r.end_time||r.start_time),
                    unit_code:r.unit_code||r.course_code||r.subject_code||'CLASS',
                    session_name:r.session_title||r.course_name||r.unit_name||r.subject_name||r.session_name||'Scheduled class',
                    type:r.session_type||r.class_type||r.activity_type||'Lecture',
                    room:r.venue||r.location_name||r.room||r.classroom||'To be confirmed',
                    lecturer:r.lecturer_name||r.lecturer||r.instructor_name||r.supervisor_name||'To be confirmed'};
            };
            rows=rows.filter(eligible).map(mapRow);
            if(!rows.length){
                const legacy=await Promise.race([
                    this.sb.from('timetables').select('*').eq('institution_id',institutionId)
                        .gte('class_date',today).order('class_date',{ascending:true}).order('start_time',{ascending:true}).limit(200),
                    new Promise((_,reject)=>setTimeout(()=>reject(new Error('Legacy timetable request timed out after 12 seconds')),12000))
                ]);
                if(legacy.error)console.warn('[Next class] Legacy timetable query:',legacy.error);
                rows=(legacy.data||[]).filter(r=>eligible({...r,programme:r.program||r.programme,session_date:r.class_date,block:r.block||r.semester,intake_year:r.intake_year||r.academic_year})).map(r=>mapRow({...r,session_date:r.class_date}));
            }
            rows=rows.filter(r=>!Number.isNaN(r.startAt.getTime())&&!Number.isNaN(r.endAt.getTime())&&r.endAt>r.startAt).sort((a,b)=>a.startAt-b.startAt);
            const render=()=>{
                const current=new Date(), currentDay=dateKey(current);
                const active=rows.find(r=>r.startAt<=current&&r.endAt>current);
                const upcoming=rows.find(r=>r.startAt>current);
                const next=active||upcoming;
                if(!next){
                    const tomorrow=rows.find(r=>dateKey(r.startAt)!==currentDay);
                    const preview=tomorrow?'<br>Next: <b>'+esc(tomorrow.unit_code+' '+tomorrow.session_name)+'</b>, '+esc(dayName(tomorrow.startAt,current))+' at '+esc(hm(tomorrow.startAt)):'';
                    card.innerHTML='<div class="nc-top"><span class="nc-eyebrow">Next class</span><span class="nc-chip later">✓ Done for today</span></div><div class="nc-empty"><div style="flex:1;min-width:0"><h3>No more classes today</h3><p>You have completed your scheduled classes for today.'+preview+'</p></div><span class="nc-done-icon" aria-hidden="true">✓</span></div><div class="nc-actions"><button class="nc-btn ghost" type="button" data-tab="calendar">◷ Open timetable</button></div>';
                    card.style.display='flex'; return;
                }
                const live=!!active, until=next.startAt-current, soon=!live&&until<=3600000;
                const clinical=/clinical|placement|ward|rotation|practicum/i.test(String(next.type)+' '+String(next.session_name));
                const day=dayName(next.startAt,current), after=rows.find(r=>r.startAt>=next.endAt);
                const pct=live?Math.max(0,Math.min(100,Math.round((current-next.startAt)/(next.endAt-next.startAt)*100))):0;
                const chip=live?'<span class="nc-chip live"><span class="dot"></span>In progress</span>':clinical?'<span class="nc-chip soon">◷ Clinical · '+esc(day)+' · '+esc(duration(until))+'</span>':'<span class="nc-chip '+(soon?'soon':'later')+'">◷ '+esc(day)+' · '+esc(duration(until))+'</span>';
                const action=clinical?'<button class="nc-btn primary" type="button" data-tab="attendance">✓ Check in</button>':'<button class="nc-btn primary" type="button" data-tab="resources">▤ Materials</button>';
                const calendarDate=next.startAt.getFullYear()+'-'+String(next.startAt.getMonth()+1).padStart(2,'0')+'-'+String(next.startAt.getDate()).padStart(2,'0');
                const calendarStart=String(next.startAt.getHours()).padStart(2,'0')+':'+String(next.startAt.getMinutes()).padStart(2,'0');
                const calendarEnd=String(next.endAt.getHours()).padStart(2,'0')+':'+String(next.endAt.getMinutes()).padStart(2,'0');
                const calendarEvent=JSON.stringify({date:calendarDate,startTime:calendarStart,endTime:calendarEnd,title:(next.unit_code?next.unit_code+' · ':'')+next.session_name,details:(next.type||'Class')+' · '+(next.lecturer||'Lecturer not assigned'),venue:next.room||'',organizer:'Campus Nexus'});
                const calendarButton='<button class="nc-btn ghost" type="button" data-add-class-calendar="'+esc(encodeURIComponent(calendarEvent))+'">▦ Add to Calendar</button>';
                const progress=live?'<div class="nc-progress"><div class="nc-bar" role="progressbar" aria-label="Class progress" aria-valuenow="'+pct+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+pct+'%"></i></div><div><span>'+pct+'% done</span><span>'+esc(duration(next.endAt-current))+' left</span></div></div>':'';
                const then=after?'<div class="nc-then">◷ <span>Then <b>'+esc(after.unit_code)+'</b> at '+esc(hm(after.startAt))+'</span><button type="button" data-tab="calendar">Timetable →</button></div>':'';
                card.innerHTML='<div class="nc-top"><span class="nc-eyebrow">'+(live?'Now':'Next class')+'</span>'+chip+'</div>'+
                    '<div class="nc-main"><div class="nc-time"><b>'+esc(hm(next.startAt))+'</b><span>to '+esc(hm(next.endAt))+'</span><small>'+esc(day)+'</small></div>'+
                    '<div class="nc-what"><div class="nc-code"><span class="nc-tag gold">'+esc(next.unit_code)+'</span><span class="nc-tag '+(clinical?'teal':'')+'">'+esc(next.type)+'</span></div><h3 class="nc-name">'+esc(next.session_name)+'</h3></div></div>'+
                    '<div class="nc-meta"><div><i class="fas fa-map-marker-alt" aria-hidden="true"></i><span><small>'+(clinical?'Ward / site':'Room')+'</small><b title="'+esc(next.room)+'">'+esc(next.room)+'</b></span></div>'+
                    '<div><span class="av">'+esc(initials(next.lecturer))+'</span><span><small>'+(clinical?'Supervisor':'Lecturer')+'</small><b title="'+esc(next.lecturer)+'">'+esc(next.lecturer)+'</b></span></div></div>'+
                    progress+'<div class="nc-actions">'+action+calendarButton+'</div>'+then;
                card.style.display='flex';
            };
            render();
            if(this._nextClassTicker)clearInterval(this._nextClassTicker);
            this._nextClassTicker=setInterval(render,30000);
            console.info('[Next class] Loaded '+rows.length+' matching timetable sessions.');
        }catch(error){
            console.error('[Next class] Timetable load failed:',error);
            card.innerHTML='<div class="nc-top"><span class="nc-eyebrow">Next class</span><span class="nc-chip later">Temporarily unavailable</span></div><div class="nc-empty"><div><h3>Timetable unavailable</h3><p>Open your timetable or refresh the dashboard.</p></div></div><div class="nc-actions"><button class="nc-btn ghost" type="button" data-tab="calendar">Open timetable</button></div>';
            card.style.display='flex';
        }
    }
    
    // Add the currently displayed next class to the student's calendar.
    setupNextClassCalendarAction() {
        if (this._nextClassCalendarHandlerBound) return;
        this._nextClassCalendarHandlerBound = true;
        document.addEventListener('click', event => {
            const button = event.target.closest('[data-add-class-calendar]');
            if (!button) return;
            try {
                const calendarEvent = JSON.parse(decodeURIComponent(button.dataset.addClassCalendar || ''));
                if (typeof window.addStudentCalendarEvent !== 'function') {
                    throw new Error('Calendar service is not ready. Please refresh the portal.');
                }
                window.addStudentCalendarEvent(calendarEvent);
            } catch (error) {
                console.error('[Next class] Calendar action failed:', error);
                if (typeof window.showToast === 'function') window.showToast(error.message || 'Could not add this class to your calendar.', 'error');
            }
        });
    }

    // ============================================================
    // 📊 XP METRICS
    // ============================================================
    
    async loadXPMetrics() {
        let loginCount = 0;
        let gamificationPoints = 0;
        let nurseIQPoints = 0;
        
        if (this.userId && this.sb) {
            try {
                const { data } = await this.sb
                    .from('consolidated_user_profiles_table')
                    .select('login_count, gamification_points, total_points, nurseiq_points')
                    .eq('user_id', this.userId)
                    .single();
                loginCount = data?.login_count || 0;
                gamificationPoints = data?.gamification_points || 0;
                this.metrics.totalPoints = data?.total_points || 0;
                this.gamificationPoints = gamificationPoints;
                // NurseIQ points must come from the dashboard/NurseIQ metrics,
                // which include Exam Review points. The profile nurseiq_points field
                // is a legacy fallback and may not include review points.
                nurseIQPoints = Number(this.metrics.nurseiq?.points ?? this.nurseIQPoints ?? 0);
                this.nurseIQPoints = nurseIQPoints;
            } catch (e) {
                console.warn('Could not fetch login count for XP:', e);
            }
        }
        
        const loginPoints = loginCount * 10;
        const attendancePoints = (this.metrics.attendance.verified || 0) * 10;
        const totalXP = loginPoints + attendancePoints + nurseIQPoints + gamificationPoints;
        
        const maxXP = 100;
        const currentXP = totalXP % maxXP;
        const level = Math.floor(totalXP / maxXP) + 1;
        const percent = (currentXP / maxXP) * 100;
        
        this.metrics.xp = { current: currentXP, max: maxXP, level, percent, total: totalXP };
        this.metrics.login = { count: loginCount, points: loginPoints };
        if (!Number.isFinite(Number(this.metrics.totalPoints)) || this.metrics.totalPoints === 0) {
            this.metrics.totalPoints = totalXP;
        }
        
        if (this.elements.userLevel) this.elements.userLevel.innerText = level;
        if (this.elements.userXp) this.elements.userXp.innerText = currentXP;
        if (this.elements.userXpMax) this.elements.userXpMax.innerText = maxXP;
        if (this.elements.xpProgressFill) this.elements.xpProgressFill.style.width = percent + '%';
    }
    
    // ============================================================
    // 🎨 UPDATE UI FROM METRICS - FIXED!
    // ============================================================
    
    firstNumeric(source, keys) {
        for (const key of keys) {
            const value = Number(source?.[key]);
            if (Number.isFinite(value) && value >= 0 && value <= 100) return Math.round(value);
        }
        return null;
    }

    getProgressValue(metrics, keys) {
        for (const key of keys) {
            const value = Number(metrics?.[key]);
            if (Number.isFinite(value) && value >= 0 && value <= 100) return Math.round(value);

            const nested = Number(metrics?.academic?.[key]);
            if (Number.isFinite(nested) && nested >= 0 && nested <= 100) return Math.round(nested);
        }
        return null;
    }

    setProgressRing(valueEl, ringEl, value) {
        if (value == null || !Number.isFinite(Number(value))) {
            if (valueEl) valueEl.textContent = '--%';
            if (ringEl) ringEl.style.strokeDashoffset = '251.33';
            return;
        }

        const pct = Math.max(0, Math.min(100, Number(value)));
        if (valueEl) valueEl.textContent = `${pct}%`;

        if (ringEl) {
            const circumference = 2 * Math.PI * 40;
            ringEl.style.strokeDasharray = circumference.toFixed(2);
            ringEl.style.strokeDashoffset = (circumference * (1 - pct / 100)).toFixed(2);
        }
    }

    updateCurrentBlockMetric() {
        const profile = this.userProfile || window.currentUserProfile || window.db?.currentUserProfile || {};
        const rawBlock = profile.block ?? profile.student_block ?? profile.class_block ?? profile.current_block;
        const block = rawBlock == null ? '' : String(rawBlock).trim();
        const shortEl = this.elements?.progressCurrentBlockShort;
        const labelEl = this.elements?.progressCurrentBlockLabel;
        const ringEl = this.elements?.progressCurrentBlockRing;
        if (!block) {
            if (shortEl) shortEl.textContent = '--';
            if (labelEl) labelEl.textContent = 'Not assigned';
            if (ringEl) { ringEl.style.strokeDasharray = '251.2'; ringEl.style.strokeDashoffset = '251.2'; }
            return;
        }
        const renderPeriod = () => {
            const structure = this.academicStructure || window.currentAcademicStructure || {};
            const match = block.match(/^(block|semester|term)\s*(.*)$/i);
            const cleanPeriod = match ? match[2].trim() : block;
            const periodType = match ? match[1].toLowerCase() : String(structure.singular || 'Block').toLowerCase();
            const label = structure.singular || (periodType === 'semester' ? 'Semester' : periodType === 'term' ? 'Term' : 'Block');
            const compact = (periodType.startsWith('sem') ? 'S' : periodType.startsWith('term') ? 'T' : 'B') + (cleanPeriod || '—');
            if (shortEl) {
                shortEl.textContent = compact;
                shortEl.title = label + ' ' + cleanPeriod;
                shortEl.setAttribute('aria-label', label + ' ' + cleanPeriod);
            }
            if (labelEl) labelEl.textContent = label + ' ' + cleanPeriod;
            if (this.elements?.currentBlock) this.elements.currentBlock.textContent = label + ' ' + cleanPeriod;
            if (ringEl) { ringEl.style.strokeDasharray = '251.2'; ringEl.style.strokeDashoffset = '0'; }
        };
        renderPeriod();
        const client = window.sb || window.supabaseClient || window.db?.supabase;
        if (!this.academicStructure && !this._academicStructurePromise && window.CampusAcademicStructure && client && profile.institution_id && profile.program) {
            this._academicStructurePromise = window.CampusAcademicStructure.resolve(client, profile.institution_id, profile.program)
                .then(structure => { this.academicStructure = structure; window.currentAcademicStructure = structure; renderPeriod(); })
                .catch(error => console.warn('[Student Dashboard] Academic structure lookup failed:', error.message))
                .finally(() => { this._academicStructurePromise = null; });
        }
    }

    updateUIFromMetrics() {
        const m = this.metrics || {};
        const attendance = m.attendance || {};
        const nurseiq = m.nurseiq || {};
        const login = m.login || {};
        const xp = m.xp || {};

        const setText = (el, value, fallback = '0') => {
            if (el) el.textContent = value ?? fallback;
        };

        if (this.elements.dashboardHeroName) {
            this.elements.dashboardHeroName.textContent = this.userProfile?.full_name || 'Student';
        }

        setText(this.elements.userLevel, xp.level || 1);
        setText(this.elements.userXp, xp.current || 0);
        setText(this.elements.userXpMax, xp.max || 100);

        if (this.elements.xpProgressFill) {
            this.elements.xpProgressFill.style.width =
                `${Math.max(0, Math.min(100, Number(xp.percent) || 0))}%`;
        }

        const authoritativeNurseIQPoints = Number(nurseiq.points ?? this.nurseIQPoints ?? 0);
        setText(this.elements.dashboardNurseIQPoints, authoritativeNurseIQPoints);
        setText(this.elements.nurseiqPoints, authoritativeNurseIQPoints);
        setText(this.elements.attendancePoints, attendance.points ?? 0);
        setText(this.elements.loginPointsDisplay, login.points ?? 0);
        setText(this.elements.loginCountDisplay, login.count ?? 0);
        setText(this.elements.totalPointsDisplay, this.metrics.totalPoints ?? this.calculateTotalPoints());

        const attendanceRate = Number(attendance.rate);

        this.setProgressRing(
            this.elements.progressAttendance,
            this.elements.progressAttendanceRing,
            Number.isFinite(attendanceRate) ? attendanceRate : null
        );

        this.setProgressRing(
            this.elements.progressAssignments,
            this.elements.progressAssignmentsRing,
            this.getProgressValue(m, ['assignments', 'assignment', 'assignment_score', 'assignments_score'])
        );

        this.setProgressRing(
            this.elements.progressExams,
            this.elements.progressExamsRing,
            this.getProgressValue(m, ['examScore', 'exam_score', 'exam_percentage', 'exams_percentage'])
        );

        this.setProgressRing(
            this.elements.progressOverall,
            this.elements.progressOverallRing,
            this.getProgressValue(m, ['overall', 'overall_score', 'overall_percentage'])
        );

        // Verified and pending are attendance counts, not percentages.
        const verified = Number(attendance.verified);
        const pending = Number(attendance.pending);
        const attendanceTotal = Number(attendance.total);
        const setCountRing = (valueEl, ringEl, count, total) => {
            if (valueEl) valueEl.textContent = Number.isFinite(count) ? String(count) : '—';
            if (ringEl) {
                const circumference = 2 * Math.PI * 40;
                const share = Number.isFinite(count) && Number.isFinite(total) && total > 0
                    ? Math.max(0, Math.min(1, count / total)) : 0;
                ringEl.style.strokeDasharray = circumference.toFixed(2);
                ringEl.style.strokeDashoffset = (circumference * (1 - share)).toFixed(2);
                ringEl.setAttribute('aria-label', Number.isFinite(count) ? String(count) : 'No data');
            }
        };
        setCountRing(this.elements.progressAssignments, this.elements.progressAssignmentsRing, verified, attendanceTotal);
        setCountRing(this.elements.progressExams, this.elements.progressExamsRing, pending, attendanceTotal);

        // Existing compatibility hooks.
        setText(this.elements.attendanceRate, Number.isFinite(attendanceRate) ? `${attendanceRate}%` : '--%');
        const attendanceScore = document.getElementById('dashboard-attendance-score');
        if (attendanceScore) {
            attendanceScore.textContent = Number.isFinite(attendanceRate)
                ? `${Math.max(0, Math.min(100, Math.round(attendanceRate)))}/100`
                : '—/100';
        }
        setText(this.elements.verifiedCount, attendance.verified ?? 0);
        setText(this.elements.totalCount, attendance.total ?? 0);
        setText(this.elements.pendingCount, attendance.pending ?? 0);
        const activeCourseCount = Number(m.courses) || 0;
        document.querySelectorAll('#dashboard-active-courses').forEach(el => {
            el.textContent = String(activeCourseCount);
        });
        setText(this.elements.activeCourses, activeCourseCount);
        setText(this.elements.approvedUnits, Number(m.examCard?.approved) || 0);
        setText(this.elements.resources, m.resources ?? 0);
        setText(this.elements.upcomingExam, m.exams || 'No upcoming exams');

        setText(this.elements.snapshotActiveCourses, activeCourseCount);
        setText(this.elements.snapshotApprovedUnits, Number(m.examCard?.approved) || 0);
        setText(this.elements.snapshotResources, Number(m.resources) || 0);
        if (this.elements.snapshotCGPA) {
            const gpa = m.academic?.cumulative_gpa;
            this.elements.snapshotCGPA.textContent =
                gpa !== null && gpa !== undefined && Number.isFinite(Number(gpa))
                    ? Number(gpa).toFixed(2)
                    : '--';
        }

        // Current Block is the fourth My Progress metric in the current HTML.
        this.updateCurrentBlockMetric();

        if (this.elements.snapshotCGPA && !this.elements.snapshotCGPA.textContent.trim()) {
            this.elements.snapshotCGPA.textContent = '--';
        }

        const warningText = document.getElementById('warning-text');
        if (warningText) {
            warningText.textContent =
                !Number.isFinite(attendanceRate) ? '—' :
                attendanceRate < 50 ? 'CRITICAL' :
                attendanceRate < 75 ? 'BELOW 75%' : 'GOOD';
        }

        if (this.elements.dashboardLastUpdated) {
            this.elements.dashboardLastUpdated.textContent =
                this.getKenyaNow().toLocaleTimeString('en-KE', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: true,
                    timeZone: 'Africa/Nairobi'
                });
        }

        this.updateNurseIQStats(nurseiq.points ?? this.nurseIQPoints ?? 0);
    }

    // ============================================================
    // 💾 SAVE TO CACHE
    // ============================================================
    
    // ============================================================
    // 🎓 ACADEMIC REPORTS SNAPSHOT / CUMULATIVE GPA
    // ============================================================

    async syncAcademicReportsSnapshot() {
        try {
            const target = this.elements?.snapshotCGPA || document.getElementById('snapshot-cgpa');
            if (!target) return;

            // The dashboard RPC is authoritative. Do not let a stale transcript
            // placeholder (for example 0.00) overwrite its verified GPA.
            const rpcGpa = this.metrics?.academic?.cumulative_gpa ??
                window.nchsmDashboardRPCData?.academic?.cumulative_gpa;
            if (rpcGpa !== null && rpcGpa !== undefined && Number.isFinite(Number(rpcGpa))) {
                target.textContent = Number(rpcGpa).toFixed(2);
                return;
            }

            const readGpa = () => {
                const source = document.getElementById('transcript-cgpa');
                if (!source) return false;
                const raw = (source.textContent || source.innerText || '').trim();
                if (!raw || raw === '--') return false;
                target.textContent = raw;
                return true;
            };

            if (readGpa()) return;

            try {
                if (window.academicReportsModule &&
                    typeof window.academicReportsModule.loadReports === 'function') {
                    await window.academicReportsModule.loadReports();
                }
            } catch (reportError) {
                console.warn('Academic Reports snapshot load:', reportError);
            }

            if (readGpa()) return;
            target.textContent = '--';
        } catch (error) {
            console.warn('Cumulative GPA snapshot unavailable:', error);
        }
    }

    saveToCache() {
        if (!this.cacheKey) return;
        try {
            localStorage.setItem(this.cacheKey, JSON.stringify({
                data: this.metrics,
                timestamp: Date.now()
            }));
            console.log('💾 Dashboard data cached successfully');
        } catch (e) {
            console.debug('Cache save skipped:', e.message);
        }
    }
    
    // ============================================================
    // ⏰ LIVE CLOCK
    // ============================================================
    
    startLiveClock() {
        // Refresh both the clock and the greeting so the welcome banner
        // always reflects the current time in Kenya, even if the portal stays open.
        if (this.liveClockInterval) clearInterval(this.liveClockInterval);
        const update = () => {
            this.updateTimeGreeting();
            const headerTime = this.elements.headerTime || document.getElementById('header-time-dashboard');
            if (headerTime) {
                const kenyaNow = this.getKenyaNow();
                headerTime.textContent = kenyaNow.toLocaleTimeString('en-KE', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                    timeZone: 'Africa/Nairobi'
                });
            }
        };
        update();
        this.liveClockInterval = setInterval(update, 60000);
    }
    
    startAutoRefresh() {
        if (this.autoRefreshInterval) clearInterval(this.autoRefreshInterval);
        this.autoRefreshInterval = setInterval(async () => {
            if (document.hidden || this._refreshInProgress) return;
            this._refreshInProgress = true;
            try { await this.loadFreshData(); }
            catch (error) { console.warn('Automatic dashboard refresh skipped:', error); }
            finally { this._refreshInProgress = false; }
        }, 120000);
    }
    
    async refreshAll() {
        console.log('🔄 Manual refresh — forcing fresh Supabase data...');

        if (this.cacheKey) localStorage.removeItem(this.cacheKey);

        const freshClient = [
            window.sb,
            window.supabaseClient,
            window.db?.supabase,
            window.NCHSMLogin?.supabase,
            this.sb
        ].find(client =>
            client &&
            typeof client.from === 'function' &&
            client.auth &&
            typeof client.auth.getSession === 'function'
        );

        if (freshClient) this.sb = freshClient;

        await this.loadFreshData();
        this.showToast('🔄 Dashboard refreshed from database!', 1500);
    }

    showToast(message, duration = 2000) {
        let toast = document.getElementById('custom-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'custom-toast';
            toast.style.cssText = `
                position: fixed;
                bottom: 20px;
                left: 50%;
                transform: translateX(-50%);
                background: #0B2A4A;
                color: white;
                padding: 8px 16px;
                border-radius: 40px;
                font-size: 12px;
                z-index: 10000;
                white-space: nowrap;
            `;
            document.body.appendChild(toast);
        }
        toast.innerHTML = `<i class="fas fa-info-circle"></i> ${message}`;
        toast.style.display = 'block';
        setTimeout(() => toast.style.display = 'none', duration);
    }
    
    escapeHtml(str) {
        if (!str) return '';
        return str.replace(/[&<>]/g, function(m) {
            if (m === '&') return '&amp;';
            if (m === '<') return '&lt;';
            if (m === '>') return '&gt;';
            return m;
        });
    }
}

// ============================================================
// 🚀 INITIALIZE
// ============================================================

let dashboardModule = null;

function initDashboardModule(supabaseClient) {
    const candidates = [
        supabaseClient,
        window.sb,
        window.supabaseClient,
        window.db?.supabase,
        window.NCHSMLogin?.supabase,
        window.supabase
    ];

    const client = candidates.find(candidate =>
        candidate &&
        typeof candidate.from === 'function' &&
        candidate.auth &&
        typeof candidate.auth.getSession === 'function'
    );

    if (!client) {
        console.error('❌ No valid Supabase client for dashboard');
        return null;
    }

    dashboardModule = new DashboardModule(client);
    return dashboardModule;
}
window.DashboardModule = DashboardModule;
window.initDashboardModule = initDashboardModule;
window.refreshDashboard = () => dashboardModule?.refreshAll();

console.log('✅ Dashboard module MERGED — authoritative metrics + previous dashboard cards!');
console.log('   - ✅ Total Points uses RPC data');
console.log('   - ✅ Gamification included in totals');
console.log('   - ✅ XP calculation uses all sources');
console.log('   - ✅ Leaderboard shows correct points');
console.log('   - ✅ Streak system working');
console.log('   - ✅ Time greeting fixed for Kenya time');
console.log('   - ✅ Navigation working');
console.log('   - ✅ My Units support');
console.log('   - ✅ NURSEIQ POINTS DISPLAY FIXED!');
console.log('   - ✅ GOOGLE ANALYTICS INTEGRATED!');
console.log('   - ✅ Measurement ID: G-S5W6SSQLZZ');
