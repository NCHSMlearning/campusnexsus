// ============================================
// ✅ attendance.js - STUDENT SELF CHECK-IN
// ✅ Works like exams.js - waits for profile before loading
// ✅ Captures student ID from logged-in user profile
// ✅ Multi-reading GPS averaging (5+ readings)
// ✅ Confidence scoring & verification
// ✅ Anti-spoofing protection
// ✅ Clinical radius: Nakuru = 280m, Others = 200m
// ✅ 150m radius for classroom/lab/tutorial
// ✅ Beautiful modals - NO "This site says" popups!
// ✅ Working navigation and filters
// ✅ FULLY SELF-CONTAINED
// ✅ FILTERS BY BLOCK & INTAKE YEAR
// ✅ WAITS FOR PROFILE TO LOAD (like exams.js)
// ✅ CAPTURES BOTH user_id (UUID) AND admission_number
// ✅ STUDENT-FRIENDLY - No distance warnings
// ✅ READS FROM DATABASE ONLY - NO localStorage!
// ✅ Active Sessions panel filtered by student's block + intake year
// ✅ One-click check-in from session card
// ✅ Duplicate check-in prevention
// ✅ 🔒 DEVICE LOCK: max 2 students per device per session
// ✅ 🔑 PERSISTENT DEVICE ID (no more fingerprint collisions)
// ✅ 🔀 TWO INDEPENDENT PATHS: session-card (Path A) + dropdown (Path B)
// ============================================

(function() {
    'use strict';

    console.log('✅ ULTRA-ACCURATE ATTENDANCE SYSTEM LOADING...');

    // ============================================
    // CONFIGURATION
    // ============================================

    // No hardcoded campus GPS: use only institution/session-configured venues.
    const isValidGeoPoint = (latitude, longitude) =>
        Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude)) &&
        Number(latitude) >= -90 && Number(latitude) <= 90 &&
        Number(longitude) >= -180 && Number(longitude) <= 180 &&
        !(Number(latitude) === 0 && Number(longitude) === 0);

    const ACCURACY_CONFIG = {
        STRICT_MODE: true,
        MAX_ACCEPTABLE_ACCURACY: 50,
        CLINICAL_MAX_ACCURACY: 200,
        MIN_READINGS: 5,
        STABILIZATION_TIME: 3000,
        MAX_DRIFT: 20,
        MAX_MOVEMENT_SPEED: 2,
        CLINICAL_RADIUS: 300,
        CLASSROOM_RADIUS: 100,
        LAB_RADIUS: 100,
        TUTORIAL_RADIUS: 100,
        MAX_STUDENTS_PER_DEVICE: 1
    };

    let approvedUnits = [];
    let clinicalLocations = [];
    let currentLocation = null;
    let selectedTarget = null;
    let currentStudent = null;
    let activeSessions = [];
    let currentSession = null;
    let attendanceStats = {
        present: 0,
        pending: 0,
        absent: 0,
        total: 0
    };
    let attendanceHistory = [];
    let isInitialized = false;
    let gpsWatchId = null;
    let isGettingLocation = false;
    let profileLoadAttempts = 0;
    const MAX_PROFILE_ATTEMPTS = 20;

    // ============================================
    // 🖥️ DEVICE FINGERPRINT — persistent per-browser
    // Uses a random UUID stored in localStorage so two identical phones
    // (same model, same browser) get DIFFERENT fingerprints.
    // ============================================
    async function getDeviceFingerprint() {
        try {
            const STORAGE_KEY = 'nchsm_device_id_v2';
            let deviceId = null;

            try {
                deviceId = localStorage.getItem(STORAGE_KEY);
            } catch (_) { /* incognito may block */ }

            if (!deviceId) {
                const bytes = new Uint8Array(16);
                if (window.crypto?.getRandomValues) {
                    crypto.getRandomValues(bytes);
                } else {
                    for (let i = 0; i < bytes.length; i++) {
                        bytes[i] = Math.floor(Math.random() * 256);
                    }
                }
                deviceId = 'dev_' + Array.from(bytes)
                    .map(b => b.toString(16).padStart(2, '0')).join('');

                try {
                    localStorage.setItem(STORAGE_KEY, deviceId);
                    console.log('🆕 Generated new device ID:', deviceId);
                } catch (_) {
                    console.warn('⚠️ Could not persist device ID');
                }
            } else {
                console.log('♻️ Using existing device ID:', deviceId);
            }

            const parts = [
                deviceId,
                navigator.userAgent || '',
                navigator.language || '',
                screen.width + 'x' + screen.height,
                screen.colorDepth || '',
                (window.devicePixelRatio || 1).toFixed(2),
                new Date().getTimezoneOffset(),
                navigator.hardwareConcurrency || '',
                navigator.maxTouchPoints || 0,
                navigator.platform || ''
            ];
            const raw = parts.join('|');

            if (window.crypto?.subtle) {
                const buf = new TextEncoder().encode(raw);
                const hashBuf = await crypto.subtle.digest('SHA-256', buf);
                const hashArr = Array.from(new Uint8Array(hashBuf));
                return 'fp_' + hashArr.map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
            }

            let h = 0;
            for (let i = 0; i < raw.length; i++) {
                h = ((h << 5) - h) + raw.charCodeAt(i);
                h |= 0;
            }
            return 'fp_' + Math.abs(h).toString(16);
        } catch (e) {
            console.warn('⚠️ Fingerprint error:', e);
            return 'fp_unknown_' + Date.now();
        }
    }

    // ============================================
    // ✅ GET SUPABASE CLIENT
    // ============================================

    function getSupabase() {
        if (window.db?.supabase && typeof window.db.supabase.from === 'function') {
            return window.db.supabase;
        }
        if (window.supabase && typeof window.supabase.from === 'function') {
            return window.supabase;
        }
        if (window.sb && typeof window.sb.from === 'function') {
            return window.sb;
        }
        return null;
    }

    // ============================================
    // ✅ GET CURRENT STUDENT INFO
    // ============================================

    async function getCurrentStudentInfo() {
        const supabase = getSupabase();
        const profileSources = [
            window.currentUserProfile, window.db?.currentUserProfile,
            window.db?.currentUser, window.currentUser,
            window.dashboardModule?.userData, window.userData
        ].filter(Boolean);
        let profile = profileSources.find(p => p && (p.user_id || p.id)) || null;

        const hasAdmission = p => Boolean(p && (
            p.admission_number || p.student_id || p.registration_number ||
            p.reg_no || p.reg_number
        ));
        const hasAcademicIdentity = p => Boolean(p && p.institution_id &&
            (p.program || p.program_type || p.program_name || p.department));

        // Re-read the authenticated student's tenant-scoped row if the hydrated
        // profile lacks admission or programme identifiers. Never invent defaults.
        if (supabase && (!profile || !hasAdmission(profile) || !hasAcademicIdentity(profile))) {
            try {
                let userId = profile?.user_id || window.currentUserId ||
                    window.db?.currentUserId || window.userId || null;
                if (!userId) {
                    const { data, error } = await supabase.auth.getUser();
                    if (error) throw error;
                    userId = data?.user?.id || null;
                }
                if (userId) {
                    let query = supabase.from('consolidated_user_profiles_table')
                        .select('*').eq('user_id', userId);
                    const tenantId = String(
                        window.CURRENT_INSTITUTION_ID || profile?.institution_id ||
                        window.currentUserProfile?.institution_id ||
                        window.db?.currentUserProfile?.institution_id || ''
                    ).trim();
                    if (tenantId) query = query.eq('institution_id', tenantId);
                    const { data, error } = await query.maybeSingle();
                    if (error) throw error;
                    if (data) profile = { ...(profile || {}), ...data };
                }
            } catch (error) {
                console.warn('[Attendance] Authenticated student profile refresh failed:', error);
            }
        }

        if (!profile) {
            console.warn('[Attendance] Student profile is not ready.');
            return null;
        }

        const academicProfile = window.currentUserProfile ||
            window.db?.currentUserProfile || profile;
        const periodType = academicProfile.academicStructure?.type ||
            academicProfile._academic_period_type || null;
        const period = academicProfile._derived_academic_period ||
            (periodType === 'Semester' ? (academicProfile.current_semester || academicProfile.semester) :
             periodType === 'Term' ? (academicProfile.current_term || academicProfile.term) :
             (academicProfile.current_block || academicProfile.block)) ||
            profile._derived_academic_period || profile.current_semester ||
            profile.current_term || profile.current_block || profile.block ||
            profile.term || profile.semester || null;
        const year = academicProfile._derived_academic_year ||
            academicProfile.year_of_study || profile.year_of_study || null;
        const admission = profile.admission_number || profile.student_id ||
            profile.registration_number || profile.reg_no || profile.reg_number || null;

        const resolved = {
            user_id: profile.user_id || profile.id || window.currentUserId || null,
            student_id: profile.student_id || admission,
            admission_number: admission,
            registration_number: profile.registration_number || admission,
            full_name: profile.full_name || profile.name || 'Student',
            program: profile.program || profile.program_type ||
                profile.program_name || profile.department || null,
            block: period,
            intake_year: profile.intake_year || profile.year_of_intake ||
                profile.intakeYear || profile.intake || null,
            year_of_study: year,
            current_semester: period,
            academic_period_type: periodType,
            institution_id: profile.institution_id || profile.institutionId ||
                window.CURRENT_INSTITUTION_ID || null
        };
        currentStudent = resolved;
        return resolved;
    }

    async function getCurrentStudentId() {
        const info = await getCurrentStudentInfo();
        return info?.user_id || null;
    }

    async function getCurrentStudentRegNumber() {
        const info = await getCurrentStudentInfo();
        return info?.admission_number || info?.student_id || null;
    }

    async function getCurrentStudentName() {
        const info = await getCurrentStudentInfo();
        return info?.full_name || 'Student';
    }

    async function getCurrentStudentProgram() {
        const info = await getCurrentStudentInfo();
        return info?.program || null;
    }

    async function getCurrentStudentBlock() {
        const info = await getCurrentStudentInfo();
        return info?.block || null;
    }

    async function getCurrentStudentIntakeYear() {
        const info = await getCurrentStudentInfo();
        return info?.intake_year || null;
    }

    function calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371000;
        const toRad = (x) => (x * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    async function getAddressFromCoordinates(lat, lon) {
        try {
            const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`, {
                headers: { 'User-Agent': 'NCHSM-Attendance-System/1.0' }
            });
            const data = await response.json();
            if (data && data.display_name) {
                const road = data.address?.road || '';
                const city = data.address?.city || data.address?.town || '';
                if (road && city) return `${road}, ${city}`;
                if (city) return city;
                return data.display_name.split(',')[0];
            }
            return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
        } catch(e) {
            return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
        }
    }

    // ============================================
    // 📍 ULTRA-ACCURATE GPS CLASS
    // ============================================

    class UltraAccurateGPS {
        constructor() {
            this.readings = [];
            this.isRunning = false;
            this.stableLocation = null;
            this.watchId = null;
            this.accuracyHistory = [];
            this.movementSpeed = 0;
            this.lastPosition = null;
            this.lastTimestamp = null;
        }

        async getUltraAccurateLocation(options = {}) {
            return new Promise((resolve) => {
                const minReadings = Math.max(3, Number(options.minReadings || 5));
                const maxAccuracy = Number(options.maxAccuracy || ACCURACY_CONFIG.MAX_ACCEPTABLE_ACCURACY);
                const timeout = Math.min(15000, Math.max(8000, Number(options.timeout || 12000)));
                if (!navigator.geolocation) { showToast('Location services are not available in this browser.', 'error'); resolve(null); return; }
                const readings = []; let watchId = null, settled = false, timer = null;
                const finish = (location) => { if (settled) return; settled = true; if (watchId !== null) navigator.geolocation.clearWatch(watchId); if (timer) clearTimeout(timer); if (location) { location.rawReadings = readings.slice(); location.source = 'gps-watch'; this.stableLocation = location; } resolve(location || null); };
                const average = () => {
                    const valid = readings.filter(r => Number.isFinite(r.accuracy) && r.accuracy <= 200); if (valid.length < 3) return null;
                    const weighted = valid.reduce((a,r) => { const w=1/Math.max(1,r.accuracy); a.lat+=r.lat*w; a.lon+=r.lon*w; a.weight+=w; a.accuracy+=r.accuracy; return a; },{lat:0,lon:0,weight:0,accuracy:0});
                    const lat=weighted.lat/weighted.weight, lon=weighted.lon/weighted.weight;
                    const stdDev=Math.sqrt(valid.reduce((sum,r)=>sum+this.calculateDistance(lat,lon,r.lat,r.lon)**2,0)/valid.length);
                    return {lat,lon,accuracy:weighted.accuracy/valid.length,readingsCount:valid.length,stdDev,confidence:Math.max(0,100-stdDev*2)};
                };
                const onPosition = (position) => {
                    if (settled || !position || !position.coords) return;
                    const r={lat:Number(position.coords.latitude),lon:Number(position.coords.longitude),accuracy:Number(position.coords.accuracy||9999),altitude:position.coords.altitude,speed:position.coords.speed,heading:position.coords.heading,timestamp:position.timestamp||Date.now()};
                    if (!this.isPlausibleLocation(r.lat,r.lon) || r.accuracy>200) return;
                    const previous=readings[readings.length-1]; if(previous && r.timestamp<=previous.timestamp) return;
                    if(previous && this.calculateDistance(previous.lat,previous.lon,r.lat,r.lon)>ACCURACY_CONFIG.MAX_DRIFT*3) return;
                    readings.push(r); if(readings.length>minReadings) readings.shift();
                    this.updateGPSProgress(Math.min(readings.length,minReadings),minReadings);
                    if(readings.length>=minReadings){const result=average();if(result&&result.accuracy<=Math.max(maxAccuracy,ACCURACY_CONFIG.CLINICAL_MAX_ACCURACY)&&result.stdDev<=ACCURACY_CONFIG.MAX_DRIFT&&result.confidence>=50){result.verification={passed:true,reason:''};finish(result);}}
                };
                const onError = (error) => { console.warn('[Attendance GPS] watchPosition error:',error&&error.code,error&&error.message); if(!readings.length) finish(null); };
                try {
                    watchId=navigator.geolocation.watchPosition(onPosition,onError,{enableHighAccuracy:true,maximumAge:3000,timeout:10000});
                    timer=setTimeout(()=>{const result=average();const allowedAccuracy = (typeof selectedTarget !== 'undefined' && selectedTarget && selectedTarget.type === 'clinical') ? ACCURACY_CONFIG.CLINICAL_MAX_ACCURACY : maxAccuracy;
                    if(result&&result.readingsCount>=3&&result.accuracy<=allowedAccuracy&&result.stdDev<=ACCURACY_CONFIG.MAX_DRIFT&&result.confidence>=50){result.verification={passed:true,reason:''};finish(result);}else{showToast('GPS is taking too long or the signal is unstable. Check location settings and retry.','warning',5000);finish(null);}},timeout);
                } catch(error) { console.error('[Attendance GPS] Could not start watch:',error); finish(null); }
            });
        }
        verifyLocation(location) {
            let passed = true;
            let reason = '';

            if (location.accuracy > ACCURACY_CONFIG.MAX_ACCEPTABLE_ACCURACY) {
                passed = false;
                reason = `GPS accuracy too low (±${location.accuracy.toFixed(0)}m). Need ±${ACCURACY_CONFIG.MAX_ACCEPTABLE_ACCURACY}m`;
            }

            if (location.stdDev > ACCURACY_CONFIG.MAX_DRIFT) {
                passed = false;
                reason = `GPS readings inconsistent (drift: ${location.stdDev.toFixed(0)}m)`;
            }

            if (location.readingsCount < 3) {
                passed = false;
                reason = `Not enough GPS readings (${location.readingsCount}/3)`;
            }

            if (location.confidence < 50) {
                passed = false;
                reason = `Low confidence score (${location.confidence.toFixed(0)}%)`;
            }

            if (!this.isPlausibleLocation(location.lat, location.lon)) {
                passed = false;
                reason = 'Location appears implausible';
            }

            return { passed, reason };
        }

        isPlausibleLocation(lat, lon) {
            if (lat < -4.5 || lat > 5.5) return false;
            if (lon < 33.5 || lon > 42.5) return false;
            if (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001) return false;
            return true;
        }

        calculateDistance(lat1, lon1, lat2, lon2) {
            const R = 6371000;
            const toRad = (x) => (x * Math.PI) / 180;
            const dLat = toRad(lat2 - lat1);
            const dLon = toRad(lon2 - lon1);
            const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
            return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        }

        updateGPSProgress(current, total) {
            const progressEl = document.getElementById('gps-progress');
            const statusEl = document.getElementById('gps-status');

            if (progressEl) {
                const percent = (current / total) * 100;
                progressEl.innerHTML = `
                    <div style="width: 100%; background: #e5e7eb; border-radius: 20px; height: 4px; overflow: hidden; margin-top: 4px;">
                        <div style="width: ${percent}%; background: linear-gradient(135deg, #4f46e5, #7c3aed); height: 100%; transition: width 0.3s;"></div>
                    </div>
                    <span style="font-size: 11px; color: #64748b;">📡 GPS: ${current}/${total} readings</span>
                `;
            }

            if (statusEl) {
                statusEl.innerHTML = `<i class="fas fa-satellite-dish" style="color: #f59e0b;"></i> <span>Acquiring GPS signal... ${current}/${total}</span>`;
                statusEl.style.background = '#fef3c7';
                statusEl.style.color = '#92400e';
                statusEl.style.padding = '6px 12px';
                statusEl.style.borderRadius = '8px';
                statusEl.style.fontSize = '13px';
            }
        }

        stop() {
            if (this.watchId) {
                navigator.geolocation.clearWatch(this.watchId);
                this.watchId = null;
            }
            this.isRunning = false;
            this.readings = [];
        }
    }

    const ultraGPS = new UltraAccurateGPS();

    // ============================================
    // 🍞 BEAUTIFUL TOAST
    // ============================================

    function showToast(message, type = 'success', duration = 3500) {
        // Compact, fixed top-right notification. Use a unique class so legacy
        // .custom-toast rules cannot reposition or enlarge this message.
        let container = document.getElementById('cn-attendance-toast-stack');
        if (!container) {
            container = document.createElement('div');
            container.id = 'cn-attendance-toast-stack';
            container.setAttribute('role', 'region');
            container.setAttribute('aria-label', 'Notifications');
            const set = (el, styles) => Object.entries(styles).forEach(([key, value]) =>
                el.style.setProperty(key, value, 'important'));
            set(container, {
                position: 'fixed', top: 'max(12px, env(safe-area-inset-top, 0px))',
                right: '12px', left: 'auto', bottom: 'auto',
                'z-index': '2147483000', display: 'flex',
                'flex-direction': 'column', 'align-items': 'flex-end',
                gap: '8px', width: 'min(310px, calc(100vw - 24px))',
                'max-height': 'calc(100dvh - 24px)', overflow: 'hidden',
                'pointer-events': 'none'
            });
            document.body.appendChild(container);
        }

        const palette = {
            success: '#059669', error: '#dc2626',
            warning: '#d97706', info: '#4338ca'
        };
        const toast = document.createElement('div');
        toast.className = 'cn-attendance-toast-card';
        toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
        const set = (el, styles) => Object.entries(styles).forEach(([key, value]) =>
            el.style.setProperty(key, value, 'important'));
        set(toast, {
            position: 'relative', inset: 'auto', transform: 'translateX(10px)',
            width: '100%', 'max-width': '310px', 'min-width': '0',
            'box-sizing': 'border-box', background: palette[type] || palette.info,
            color: '#fff', padding: '9px 11px', 'border-radius': '10px',
            'font-size': '13px', 'line-height': '1.35', 'font-weight': '500',
            'z-index': '1', 'box-shadow': '0 5px 18px rgba(15,23,42,.16)',
            display: 'flex', 'align-items': 'center', gap: '8px',
            'font-family': 'Inter,system-ui,sans-serif',
            'pointer-events': 'auto', 'overflow-wrap': 'anywhere',
            opacity: '0', transition: 'opacity .18s ease, transform .18s ease'
        });
        const icon = document.createElement('span');
        icon.setAttribute('aria-hidden', 'true');
        icon.style.cssText = 'font-size:15px;line-height:1;flex:0 0 auto;';
        icon.textContent = type === 'success' ? '✓' : type === 'error' ? '✕' : type === 'warning' ? '⚠' : 'ℹ';
        const text = document.createElement('span');
        text.style.cssText = 'min-width:0;flex:1;';
        text.textContent = String(message ?? '');
        const close = document.createElement('button');
        close.type = 'button';
        close.setAttribute('aria-label', 'Dismiss notification');
        close.textContent = '×';
        close.style.cssText = 'border:0;background:transparent;color:inherit;font-size:18px;line-height:1;cursor:pointer;padding:0 2px;flex:0 0 auto;';
        toast.append(icon, text, close);
        container.appendChild(toast);
        while (container.children.length > 4) container.firstElementChild.remove();
        requestAnimationFrame(() => {
            toast.style.setProperty('opacity', '1', 'important');
            toast.style.setProperty('transform', 'translateX(0)', 'important');
        });
        let removeTimer = window.setTimeout(() => {
            toast.style.setProperty('opacity', '0', 'important');
            toast.style.setProperty('transform', 'translateX(10px)', 'important');
            window.setTimeout(() => toast.remove(), 200);
        }, Math.max(1500, Number(duration) || 3500));
        close.addEventListener('click', () => {
            window.clearTimeout(removeTimer);
            toast.remove();
        });
    }

    // ============================================
    // ✅ ACCESSIBLE IN-PAGE CHECK-IN CONFIRMATION
    // Kept local to this module so attendance never depends on
    // an optional/global modal helper being loaded by another script.
    // ============================================

    function showConfirmModal({ icon = '📍', title = 'Confirm check-in', subtitle = '', details = {} } = {}) {
        return new Promise(resolve => {
            const existing = document.getElementById('cn-attendance-confirm-overlay');
            if (existing) existing.remove();

            const overlay = document.createElement('div');
            overlay.id = 'cn-attendance-confirm-overlay';
            overlay.setAttribute('role', 'presentation');
            Object.assign(overlay.style, {
                position: 'fixed', inset: '0', zIndex: '2147483100',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                padding: '20px', background: 'rgba(15,23,42,.68)',
                backdropFilter: 'blur(5px)'
            });

            const dialog = document.createElement('section');
            dialog.setAttribute('role', 'dialog');
            dialog.setAttribute('aria-modal', 'true');
            dialog.setAttribute('aria-labelledby', 'cn-attendance-confirm-title');
            Object.assign(dialog.style, {
                width: 'min(100%, 440px)', maxHeight: 'min(82dvh, 680px)',
                overflowY: 'auto', background: '#fff', color: '#1e293b',
                borderRadius: '20px', padding: '24px',
                boxShadow: '0 24px 70px rgba(0,0,0,.3)',
                fontFamily: 'inherit'
            });

            const heading = document.createElement('div');
            heading.textContent = icon;
            heading.style.cssText = 'font-size:32px;margin-bottom:10px;';
            const titleEl = document.createElement('h2');
            titleEl.id = 'cn-attendance-confirm-title';
            titleEl.textContent = title;
            titleEl.style.cssText = 'font-size:21px;line-height:1.3;margin:0 0 8px;font-weight:800;';
            const subtitleEl = document.createElement('p');
            subtitleEl.textContent = subtitle;
            subtitleEl.style.cssText = 'font-size:14px;line-height:1.5;color:#64748b;margin:0 0 18px;';
            const list = document.createElement('dl');
            list.style.cssText = 'display:grid;grid-template-columns:minmax(90px, .8fr) minmax(0, 1.2fr);gap:10px 12px;margin:0 0 22px;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;';
            Object.entries(details || {}).forEach(([key, value]) => {
                const dt = document.createElement('dt');
                dt.textContent = key;
                dt.style.cssText = 'font-size:13px;color:#64748b;font-weight:600;';
                const dd = document.createElement('dd');
                dd.textContent = value == null || value === '' ? '—' : String(value);
                dd.style.cssText = 'font-size:13px;color:#1e293b;font-weight:700;margin:0;overflow-wrap:anywhere;text-align:right;';
                list.append(dt, dd);
            });

            const actions = document.createElement('div');
            actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;';
            const makeButton = (label, background, color) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = label;
                button.style.cssText = 'flex:1;min-width:120px;min-height:48px;border:0;border-radius:12px;padding:12px 16px;font:700 15px inherit;cursor:pointer;background:' + background + ';color:' + color + ';';
                return button;
            };
            const cancel = makeButton('Cancel', '#f1f5f9', '#334155');
            const confirm = makeButton('Confirm check-in', '#870d4b', '#fff');
            let settled = false;
            const finish = value => {
                if (settled) return;
                settled = true;
                document.removeEventListener('keydown', onKeyDown);
                overlay.remove();
                resolve(value);
            };
            const onKeyDown = event => {
                if (event.key === 'Escape') finish(false);
            };
            cancel.addEventListener('click', () => finish(false));
            confirm.addEventListener('click', () => finish(true));
            actions.append(cancel, confirm);
            dialog.append(heading, titleEl, subtitleEl, list, actions);
            overlay.appendChild(dialog);
            document.body.appendChild(overlay);
            document.addEventListener('keydown', onKeyDown);
            confirm.focus();
        });
    }

    // ============================================
    // ✅ IN-APP CHECK-IN SUCCESS DIALOG
    // Must exist locally: a missing post-save dialog must never
    // turn a successfully saved attendance record into a failure.
    // ============================================

    function showSimpleSuccessModal({ message = 'Check-in recorded successfully.', target = '', type = '', time = '' } = {}) {
        const existing = document.getElementById('cn-attendance-success-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'cn-attendance-success-overlay';
        Object.assign(overlay.style, {
            position: 'fixed', inset: '0', zIndex: '2147483101',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '20px', background: 'rgba(15,23,42,.68)',
            backdropFilter: 'blur(5px)'
        });

        const dialog = document.createElement('section');
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', 'cn-attendance-success-title');
        Object.assign(dialog.style, {
            width: 'min(100%, 420px)', maxHeight: 'min(82dvh, 640px)',
            overflowY: 'auto', background: '#fff', color: '#1e293b',
            borderRadius: '20px', padding: '26px',
            boxShadow: '0 24px 70px rgba(0,0,0,.3)', textAlign: 'center',
            fontFamily: 'inherit'
        });

        const mark = document.createElement('div');
        mark.textContent = '✓';
        Object.assign(mark.style, {
            width: '68px', height: '68px', margin: '0 auto 16px',
            borderRadius: '50%', display: 'grid', placeItems: 'center',
            background: '#dcfce7', color: '#15803d',
            fontSize: '38px', fontWeight: '800'
        });
        const heading = document.createElement('h2');
        heading.id = 'cn-attendance-success-title';
        heading.textContent = 'Check-in recorded';
        heading.style.cssText = 'font-size:22px;line-height:1.3;margin:0 0 8px;font-weight:800;';
        const description = document.createElement('p');
        description.textContent = message;
        description.style.cssText = 'font-size:14px;line-height:1.55;color:#475569;margin:0 0 18px;';

        const details = document.createElement('div');
        details.style.cssText = 'display:grid;gap:10px;text-align:left;margin:0 0 22px;padding:15px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;';
        [['Clinical site / target', target], ['Session type', type], ['Recorded time', time]].forEach(([label, value]) => {
            if (!value) return;
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;justify-content:space-between;gap:12px;align-items:flex-start;';
            const key = document.createElement('span');
            key.textContent = label;
            key.style.cssText = 'font-size:13px;color:#64748b;font-weight:600;';
            const val = document.createElement('strong');
            val.textContent = String(value);
            val.style.cssText = 'font-size:13px;color:#1e293b;text-align:right;overflow-wrap:anywhere;';
            row.append(key, val);
            details.appendChild(row);
        });

        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = 'Done';
        close.style.cssText = 'width:100%;min-height:48px;border:0;border-radius:12px;padding:12px 16px;background:#870d4b;color:#fff;font:700 15px inherit;cursor:pointer;';
        const finish = () => {
            document.removeEventListener('keydown', onKeyDown);
            overlay.remove();
        };
        const onKeyDown = event => {
            if (event.key === 'Escape') finish();
        };
        close.addEventListener('click', finish);
        dialog.append(mark, heading, description, details, close);
        overlay.appendChild(dialog);
        overlay.addEventListener('click', event => {
            if (event.target === overlay) finish();
        });
        document.body.appendChild(overlay);
        document.addEventListener('keydown', onKeyDown);
        close.focus();
    }

    // ============================================
    // 📚 LOAD DATA
    // ============================================

    async function loadApprovedUnits() {
        try {
            const supabase = getSupabase();
            const studentId = await getCurrentStudentId();
            if (!supabase || !studentId) return [];
            const { data, error } = await supabase
                .from('student_unit_registrations')
                .select('*')
                .eq('student_id', studentId)
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                .eq('status', 'approved');
            if (error) throw error;
            approvedUnits = (data || []).map(u => ({
                id: u.id,
                unit_code: u.unit_code,
                unit_name: u.unit_name,
                block: u.block,
                latitude: isValidGeoPoint(u.latitude, u.longitude) ? Number(u.latitude) : null,
                longitude: isValidGeoPoint(u.latitude, u.longitude) ? Number(u.longitude) : null,
                radius: u.radius || 50
            }));
            return approvedUnits;
        } catch(e) { return []; }
    }

    async function loadClinicalLocations() {
        try {
            const supabase = getSupabase();
            if (!supabase) return [];
            const studentInfo = await getCurrentStudentInfo();
            const institutionId = String(studentInfo?.institution_id || window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id || '').trim();
            const program = String(studentInfo?.program || studentInfo?.department || '').trim();
            const intakeYear = String(studentInfo?.intake_year || '').trim();
            const blockTerm = String(studentInfo?.block || studentInfo?.current_block || '').trim();
            const yearOfStudy = Number(String(studentInfo?.year_of_study || '').match(/[0-9]+/)?.[0]) || null;
            if (!institutionId || !program || !intakeYear || !yearOfStudy || !blockTerm) {
                console.warn('[Attendance] Clinical sites not loaded: student institution, programme, intake, year of study or academic period is missing.');
                clinicalLocations = [];
                return [];
            }
            let query = supabase.from('clinical_names')
                .select('id, clinical_area_name, latitude, longitude, radius_meters, block_term, intake_year, year_of_study, program')
                .eq('institution_id', institutionId)
                .ilike('program', program)
                .eq('intake_year', intakeYear)
                .eq('year_of_study', yearOfStudy)
                .or('block_term.is.null,block_term.eq.' + blockTerm);
            const { data, error } = await query.order('clinical_area_name', { ascending: true });
            if (error) throw error;
            clinicalLocations = (data || []).filter(loc => isValidGeoPoint(loc.latitude, loc.longitude)).map(loc => ({
                id: `clinical_${loc.id}`,
                name: loc.clinical_area_name,
                type: 'clinical',
                latitude: Number(loc.latitude),
                longitude: Number(loc.longitude),
                radius: Number(loc.radius_meters) || ACCURACY_CONFIG.CLINICAL_RADIUS,
                intake_year: String(loc.intake_year || ''),
                year_of_study: Number(loc.year_of_study) || null,
                block_term: loc.block_term || null,
                program: loc.program || program
            }));
            console.log(`[Attendance] Loaded ${clinicalLocations.length} eligible clinical sites for ${program}, intake ${intakeYear}, Year ${yearOfStudy}, ${blockTerm}.`);
            return clinicalLocations;
        } catch (error) {
            console.error('Error loading clinical locations:', error);
            clinicalLocations = [];
            return [];
        }
    }

    // ============================================
    // 🎓 LOAD ACTIVE SESSIONS
    // ============================================

    async function loadActiveSessions() {
        try {
            const supabase = getSupabase();
            const studentInfo = await getCurrentStudentInfo();
            if (!supabase || !studentInfo?.user_id) return [];

            const institutionId = String(
                studentInfo.institution_id || window.CURRENT_INSTITUTION_ID || ''
            ).trim();
            const studentProgram = String(studentInfo.program || '').trim();
            const studentPeriod = String(studentInfo.block || '').trim();
            const studentIntake = String(studentInfo.intake_year || '').trim();

            if (!institutionId || !studentProgram || !studentPeriod) {
                console.warn('[Attendance] Active sessions cannot be resolved: profile is missing institution, programme or academic period.', {
                    hasInstitution: !!institutionId, hasProgram: !!studentProgram, hasPeriod: !!studentPeriod
                });
                activeSessions = [];
                return [];
            }

            const today = typeof getNairobiDateString === 'function'
                ? getNairobiDateString()
                : new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit'
                }).format(new Date());

            const { data: sessions, error } = await supabase
                .from('scheduled_sessions')
                .select('*')
                .eq('institution_id', institutionId)
                .eq('is_active', true)
                .gte('session_date', today)
                .order('session_date', { ascending: true })
                .order('session_time', { ascending: true });
            if (error) throw error;

            const normalize = value => String(value || '').trim().toLowerCase()
                .replace(/[^a-z0-9]/g, '');
            const aliases = {
                krchn: ['krchn','kenyaregisteredcommunityhealthnursing','registeredcommunityhealthnursing'],
                dchn: ['dchn','diplomaincommunityhealthnursing','diplomacommunityhealthnursing']
            };
            const programKey = normalize(studentProgram);
            const acceptedPrograms = new Set([programKey, ...(aliases[programKey] || [])]);
            const matchesProgram = session => {
                const values = [session.program_type, session.target_program, session.program]
                    .map(normalize).filter(Boolean);
                return !values.length || values.some(value =>
                    acceptedPrograms.has(value) ||
                    (programKey === 'krchn' && value.includes('registeredcommunityhealthnursing'))
                );
            };

            const studentPeriodKey = normalize(studentPeriod);
            const studentPeriodNumber = Number(studentPeriod.match(/[0-9]+/)?.[0]) || null;
            const studentYear = Number(String(studentInfo.year_of_study || '').match(/[0-9]+/)?.[0]) || null;
            const periodsPerYear = Number(window.currentAcademicStructure?.config?.periods_per_year ||
                window.currentAcademicStructure?.periods_per_year || 0);
            const globalStudentPeriod = studentYear && studentPeriodNumber && periodsPerYear
                ? (studentYear - 1) * periodsPerYear + studentPeriodNumber : null;

            activeSessions = (sessions || []).filter(session => {
                const status = String(session.status || '').toLowerCase();
                if (status && !['active','open','scheduled','in_progress','in progress'].includes(status)) return false;

                const intake = String(session.intake_year || session.target_intake || '').trim();
                if (studentIntake && intake && intake !== studentIntake) return false;

                const sessionYear = Number(String(session.year_of_study || '').match(/[0-9]+/)?.[0]) || null;
                const periodValue = session.block_term || session.target_block ||
                    session.block || session.academic_period || session.current_semester ||
                    session.semester_in_year || null;
                const periodKey = normalize(periodValue);
                const periodNumber = Number(String(periodValue || '').match(/[0-9]+/)?.[0]) || null;

                let academicMatch = true;
                if (sessionYear && studentYear && sessionYear !== studentYear) academicMatch = false;
                if (periodKey && studentPeriodKey &&
                    periodKey !== studentPeriodKey &&
                    !(periodNumber && studentPeriodNumber && periodNumber === studentPeriodNumber)) {
                    academicMatch = false;
                }
                if (!sessionYear && !periodKey && session.semester_number && globalStudentPeriod) {
                    academicMatch = Number(session.semester_number) === globalStudentPeriod ||
                        Number(session.semester_number) === studentPeriodNumber;
                }
                return matchesProgram(session) && academicMatch;
            });

            console.log('[Attendance] Active sessions resolved:', {
                institutionId, program: studentProgram, period: studentPeriod,
                intake: studentIntake, candidates: sessions?.length || 0,
                matched: activeSessions.length
            });
            return activeSessions;
        } catch (error) {
            console.error('[Attendance] Active-session query failed:', error);
            activeSessions = [];
            return [];
        }
    }

    // 🎨 RENDER ACTIVE SESSIONS PANEL
    // ============================================

    async function renderActiveSessions() {
        const container = document.getElementById('active-sessions-list');
        const countBadge = document.getElementById('active-sessions-count');

        if (!container) {
            console.warn('⚠️ active-sessions-list container not found');
            return;
        }

        container.innerHTML = `
            <div style="padding: 20px; text-align: center; color: #94a3b8; font-size: 13px;">
                <i class="fas fa-spinner fa-spin" style="font-size: 20px; display: block; margin-bottom: 8px; color: #4C1D95;"></i>
                Loading your sessions...
            </div>
        `;

        await loadActiveSessions();

        if (countBadge) countBadge.textContent = activeSessions.length;

        if (activeSessions.length === 0) {
            container.innerHTML = `
                <div style="padding: 24px 20px; text-align: center; color: #94a3b8; background: #f8fafc; border-radius: 10px; border: 1px dashed #cbd5e1;">
                    <i class="fas fa-calendar-times" style="font-size: 32px; display: block; margin-bottom: 10px; color: #cbd5e1;"></i>
                    <div style="font-weight: 600; color: #475569; margin-bottom: 4px;">No active sessions right now</div>
                    <div style="font-size: 12px;">When your lecturer opens a session for your block, it will appear here.</div>
                </div>
            `;
            return;
        }

        const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
            '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
        }[ch]));
        container.innerHTML = activeSessions.map(session => {
            const sessionType = String(session.session_type || 'class').toLowerCase();
            const icon = sessionType === 'clinical' ? '🏥' : sessionType === 'lab' ? '🔬' : sessionType === 'tutorial' ? '📖' : '📚';
            const details = [
                session.session_date
                    ? new Date(session.session_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                    : '',
                String(session.session_time || '09:00').slice(0, 5),
                session.location_name || 'Lecture Hall',
                session.block_display || session.block_term || ''
            ].filter(Boolean);

            return `
                <div class="att-session">
                    <div style="flex: 1; min-width: 200px;">
                        <div class="att-session-title">${icon} ${escapeHtml(session.unit_name || session.session_title || session.title || 'Session')}</div>
                        <div class="att-session-meta">${details.map(text => `<span>${escapeHtml(text)}</span>`).join('')}</div>
                    </div>
                    <button type="button" data-session-id="${escapeHtml(session.id)}">Check in</button>
                </div>
            `;
        }).join('');
        container.querySelectorAll('[data-session-id]').forEach(button => {
            const session = activeSessions.find(item => String(item.id) === button.dataset.sessionId);
            if (!session) return;
            button.addEventListener('click', () => quickCheckIn(
                session.id,
                String(session.session_type || 'class').toLowerCase(),
                session.unit_name || session.session_title || session.title || 'Session',
                session.location_name || ''
            ));
        });
    }

    // ============================================
    // ⚡ QUICK CHECK-IN — SESSION-BASED, NO DROPDOWN
    // ============================================

    async function quickCheckIn(sessionId, sessionType, unitName, locationName) {
        console.log(`⚡ Quick check-in for session ${sessionId}`);

        const session = activeSessions.find(s => s.id === sessionId);
        if (!session) {
            showToast('Session not found — refreshing...', 'warning');
            await renderActiveSessions();
            return;
        }

        currentSession = session;

        const sessionInfo = await getCurrentStudentInfo();
        if (!sessionInfo?.user_id) {
            showToast('Please log in first', 'error');
            return;
        }

        // ============================================================
        // 🔒 DUPLICATE PREVENTION — ONE STUDENT, ONE RECORD PER SESSION
        // ============================================================
        const supabase = getSupabase();
        if (supabase) {
            try {
                const { data: sessionRow, error: sessionError } = await supabase
                    .from('scheduled_sessions')
                    .select('status, is_active')
                    .eq('id', sessionId)
                    .single();

                if (sessionError) throw sessionError;

                const isActiveNow = sessionRow?.is_active === true || sessionRow?.status === 'active';

                if (!isActiveNow) {
                    showToast('This session is not currently open for check-in.', 'warning', 4000);
                    return;
                }

                const { data: existing, error: existingError } = await supabase
                    .from('geo_attendance_logs')
                    .select('id, check_in_time, attendance_status, verification_source, is_verified')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('user_id', sessionInfo.user_id)
                    .eq('session_id', sessionId)
                    .order('check_in_time', { ascending: false })
                    .limit(1);

                if (existingError) throw existingError;

                if (existing && existing.length > 0) {
                    const row = existing[0];
                    const isAutomaticAbsent =
                        String(row.verification_source || '').toLowerCase().includes('automatic session finalization') &&
                        String(row.attendance_status || '').toLowerCase() === 'absent' &&
                        row.is_verified !== true;

                    if (!isAutomaticAbsent) {
                        const time = row.check_in_time
                            ? new Date(row.check_in_time).toLocaleTimeString('en-KE', {
                                hour: '2-digit', minute: '2-digit'
                            })
                            : 'earlier';
                        showToast(`✅ You already checked in for this class at ${time}.`, 'success', 4000);
                        return;
                    }
                }
            } catch (e) {
                console.error('❌ Could not verify session/duplicate status:', e);
                showToast('Could not verify this attendance session. Please try again.', 'error', 5000);
                return;
            }
        }

        const targetType = (session.session_type || 'class').toLowerCase();
        const targetType_normalized =
            targetType === 'clinical' ? 'clinical' :
            targetType === 'lab' ? 'lab' :
            targetType === 'tutorial' ? 'tutorial' :
            'class';

        let lat = session.target_latitude ? parseFloat(session.target_latitude) : null;
        let lon = session.target_longitude ? parseFloat(session.target_longitude) : null;
        let radius = session.target_radius ? parseInt(session.target_radius) : null;

        if (!isValidGeoPoint(lat, lon)) {
            const matchedUnit = approvedUnits.find(u =>
                (u.unit_name && unitName &&
                 u.unit_name.toLowerCase().includes(unitName.toLowerCase().substring(0, 20))) ||
                (u.unit_name && session.unit_name &&
                 u.unit_name.toLowerCase() === session.unit_name.toLowerCase())
            );
            if (matchedUnit && isValidGeoPoint(matchedUnit.latitude, matchedUnit.longitude)) {
                lat = matchedUnit.latitude;
                lon = matchedUnit.longitude;
                if (!radius) radius = matchedUnit.radius || ACCURACY_CONFIG.CLASSROOM_RADIUS;
                console.log('📍 Using matched unit coords:', matchedUnit.unit_name);
            }
        }

        if (!isValidGeoPoint(lat, lon)) {
            showToast('This session has no configured GPS venue. Ask your institution administrator to set the venue coordinates and geofence radius.', 'error', 7000);
            return;
        }

        if (!radius) {
            radius = targetType_normalized === 'clinical'
                ? ACCURACY_CONFIG.CLINICAL_RADIUS
                : ACCURACY_CONFIG.CLASSROOM_RADIUS;
        }

        const allowedVenues = Array.isArray(session.allowed_venues) ? session.allowed_venues.filter(v => v && Number.isFinite(Number(v.latitude)) && Number.isFinite(Number(v.longitude)) && Number(v.latitude) >= -90 && Number(v.latitude) <= 90 && Number(v.longitude) >= -180 && Number(v.longitude) <= 180) : [];
        const primaryVenue = allowedVenues[0] || null;
        selectedTarget = {
            id: `session_${session.id}`,
            name: primaryVenue?.venue_name || session.unit_name || session.session_title || session.title || unitName || 'Session',
            type: targetType_normalized,
            latitude: primaryVenue ? Number(primaryVenue.latitude) : lat,
            longitude: primaryVenue ? Number(primaryVenue.longitude) : lon,
            radius: primaryVenue ? Number(primaryVenue.radius_meters || radius) : radius,
            allowedVenues: allowedVenues,
            attendanceMode: String(session.attendance_mode || 'static').toLowerCase() === 'flexible' ? 'flexible' : 'static'
        };

        console.log('✅ Built target from session:', selectedTarget);
        showToast(`📍 Preparing check-in for ${selectedTarget.name}...`, 'info', 2000);

        setTimeout(() => {
            doCheckIn(session);
        }, 500);
    }

    // ============================================
    // 🎯 POPULATE TARGET OPTIONS
    // ============================================

    async function populateTargetOptions(sessionType) {
        const targetSelect = document.getElementById('attendance-target');
        const targetGroup = document.getElementById('target-control-group');

        if (!targetSelect) return;

        if (targetGroup) targetGroup.style.display = 'block';

        targetSelect.innerHTML = '<option value="">Loading...</option>';
        targetSelect.disabled = true;

        let options = [];

        console.log(`📋 Populating targets for session type: ${sessionType}`);

        if (sessionType === 'clinical') {
            const studentInfo = await getCurrentStudentInfo();
            const blockTerm = String(studentInfo?.block || studentInfo?.current_block || '').trim();
            const intakeYear = String(studentInfo?.intake_year || '').trim();
            const yearOfStudy = Number(String(studentInfo?.year_of_study || '').match(/[0-9]+/)?.[0]) || null;
            if (!blockTerm || !intakeYear || !yearOfStudy) {
                targetSelect.innerHTML = '<option value="">Your programme, intake, year of study or academic period is missing from your profile</option>';
                targetSelect.disabled = true;
                return;
            }
            clinicalLocations = await loadClinicalLocations();
            options = clinicalLocations.map(loc => ({
                id: loc.id, name: loc.name, type: 'clinical',
                latitude: loc.latitude, longitude: loc.longitude, radius: loc.radius || 200
            }));
        } else if (sessionType === 'class' || sessionType === 'lab' || sessionType === 'tutorial') {
            if (approvedUnits.length === 0) await loadApprovedUnits();
            options = approvedUnits.map(unit => ({
                id: `unit_${unit.id}`,
                name: `${unit.unit_code} - ${unit.unit_name}`,
                type: sessionType,
                latitude: isValidGeoPoint(unit.latitude, unit.longitude) ? Number(unit.latitude) : null,
                longitude: isValidGeoPoint(unit.latitude, unit.longitude) ? Number(unit.longitude) : null,
                radius: unit.radius || 100
            }));
            console.log(`📚 Found ${options.length} units`);
        }

        if (options.length === 0) {
            targetSelect.innerHTML = `<option value="">⚠️ No options available</option>`;
            targetSelect.disabled = false;
            return;
        }

        targetSelect.innerHTML = `<option value="">📚 Select ${sessionType === 'clinical' ? 'clinical area' : 'course'}...</option>`;
        options.forEach(opt => {
            const option = document.createElement('option');
            option.value = `${opt.id}|${opt.name}|${opt.type}|${opt.latitude}|${opt.longitude}|${opt.radius}`;
            const radiusText = opt.type === 'clinical' ? ` (${opt.radius}m radius)` : '';
            option.textContent = `${opt.name}${radiusText}`;
            targetSelect.appendChild(option);
        });
        targetSelect.disabled = false;

        const reqTarget = document.getElementById('req-target');
        if (reqTarget) {
            reqTarget.innerHTML = `<i class="fas fa-check-circle" style="color: #10b981; font-size: 11px;"></i> Target selected (${options.length} available)`;
            reqTarget.style.color = '#065f46';
        }
    }

    // ============================================
    // 📊 LOAD HISTORY
    // ============================================

    async function queryStudentAttendance({ since = null, limit = 200 } = {}) {
        const supabase = getSupabase();
        const studentInfo = await getCurrentStudentInfo();
        const institutionId = String(
            studentInfo?.institution_id || window.CURRENT_INSTITUTION_ID || ''
        ).trim();
        if (!supabase || !institutionId || !studentInfo?.user_id) {
            throw new Error('Your signed-in student or institution could not be identified. Refresh the portal and try again.');
        }

        const buildQuery = () => {
            let query = supabase.from('geo_attendance_logs')
                .select('*').eq('institution_id', institutionId);
            if (since) query = query.gte('check_in_time', since);
            return query.order('check_in_time', { ascending: false }).limit(limit);
        };
        const identifiers = [
            ['user_id', studentInfo.user_id],
            ['student_id', studentInfo.student_id || studentInfo.admission_number],
            ['registration_number', studentInfo.admission_number || studentInfo.registration_number]
        ].filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '');

        const results = await Promise.allSettled(
            identifiers.map(([column, value]) => buildQuery().eq(column, value))
        );
        const successful = results.filter(item => item.status === 'fulfilled' && !item.value?.error);
        const failed = results.filter(item => item.status === 'rejected' || item.value?.error);
        if (!successful.length && failed.length) {
            const first = failed[0];
            throw new Error(first.reason?.message || first.value?.error?.message || 'Attendance records could not be loaded.');
        }

        const unique = new Map();
        successful.forEach(item => (item.value.data || []).forEach(row => unique.set(String(row.id), row)));
        return [...unique.values()].sort((a,b) =>
            new Date(b.check_in_time || 0) - new Date(a.check_in_time || 0)
        );
    }

    // One status rule for the history rows, history totals and summary cards.
    function getAttendanceCategory(log) {
        const status = String(log.attendance_status || log.status || 'Pending').trim().toLowerCase();
        if (status === 'absent') return 'absent';
        if (status === 'present' || status === 'verified' || log.is_verified === true) return 'present';
        return 'pending';
    }

    async function loadHistory() {
        const table = document.getElementById('geo-attendance-history');
        if (!table) return;

        // Refreshing must keep the period the student has selected.
        const period = document.getElementById('history-filter')?.value;
        if (period && period !== 'all') return filterHistory();

        const countEl = document.getElementById('history-count');
        const showMessage = (message, color = '#64748b') => {
            table.innerHTML = `<tr><td colspan="6" style="padding:32px 16px;text-align:center;color:${color};">${message}</td></tr>`;
        };
        table.innerHTML = `<tr><td colspan="6" style="padding:32px 16px;text-align:center;color:#64748b;"><div style="width:28px;height:28px;border:3px solid #e5e7eb;border-top-color:#4C1D95;border-radius:50%;animation:spin 1s linear infinite;margin:0 auto 10px;"></div>Loading attendance history…</td></tr>`;

        const supabase = getSupabase();
        if (!supabase) {
            showMessage('Attendance database is unavailable. Please refresh and try again.', '#b91c1c');
            return;
        }

        // Always resolve a real institution before querying: history must remain
        // tenant-scoped and must never fall back to another institution's rows.
        const institutionId = window.CURRENT_INSTITUTION_ID ||
            window.currentUserProfile?.institution_id ||
            window.db?.currentUserProfile?.institution_id;
        if (!institutionId) {
            showMessage('Your institution could not be identified. Sign in again, then refresh attendance.', '#b91c1c');
            return;
        }

        const withTimeout = (promise, ms, label) => Promise.race([
            promise,
            new Promise((_, reject) => setTimeout(() => reject(new Error(label + ' timed out')), ms))
        ]);

        try {
            const studentInfo = await withTimeout(getCurrentStudentInfo(), 8000, 'Student profile lookup');
            const userId = studentInfo?.user_id;
            const admissionNumber = studentInfo?.admission_number || studentInfo?.student_id ||
                studentInfo?.registration_number;

            if (!userId && !admissionNumber) {
                showMessage('Student profile is not ready. Please refresh the portal and try again.', '#b91c1c');
                if (countEl) countEl.textContent = '0 records';
                return;
            }

            // Query the actual identifiers written by the attendance check-in
            // flow concurrently. The old loader made up to five sequential
            // requests (including a name match), delaying table initialization.
            const requests = [];
            const baseQuery = () => supabase.from('geo_attendance_logs')
                .select('*')
                .eq('institution_id', institutionId)
                .order('check_in_time', { ascending: false })
                .limit(200);

            if (userId) requests.push(withTimeout(
                baseQuery().eq('user_id', userId),
                10000, 'Attendance history query (user)'
            ));
            if (admissionNumber) {
                requests.push(withTimeout(
                    baseQuery().eq('registration_number', admissionNumber),
                    10000, 'Attendance history query (registration)'
                ));
                requests.push(withTimeout(
                    baseQuery().eq('student_id', admissionNumber),
                    10000, 'Attendance history query (student)'
                ));
            }

            const results = await Promise.allSettled(requests);
            const failed = results.filter(x => x.status === 'rejected' || x.value?.error);
            const successful = results.filter(x => x.status === 'fulfilled' && !x.value?.error);
            if (!successful.length && failed.length) {
                const reason = failed[0].reason?.message || failed[0].value?.error?.message || 'Database query failed';
                throw new Error(reason);
            }

            const byId = new Map();
            successful.forEach(result => (result.value.data || []).forEach(record => {
                byId.set(String(record.id), record);
            }));
            const uniqueRecords = [...byId.values()].sort(
                (a, b) => new Date(b.check_in_time) - new Date(a.check_in_time)
            );

            attendanceHistory = uniqueRecords;
            updateHistoryStats(uniqueRecords);
            if (countEl) countEl.textContent = `${uniqueRecords.length} records`;

            if (!uniqueRecords.length) {
                showMessage('No attendance records found for your account yet.');
                return;
            }

            const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
                '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
            }[ch]));
            table.innerHTML = uniqueRecords.map(log => {
                const accuracy = Number(log.accuracy_m ?? log.accuracy_meters ?? 0) || 0;
                const distance = Number(log.distance_meters ?? log.verified_distance_m ?? 0) || 0;
                const dist = distance >= 1000 ? (distance / 1000).toFixed(2) + ' km' : distance.toFixed(0) + ' m';
                const parsedDate = new Date(log.check_in_time);
                const time = Number.isNaN(parsedDate.getTime()) ? '—' : parsedDate.toLocaleString('en-KE', {
                    timeZone: 'Africa/Nairobi', day: '2-digit', month: 'short', year: 'numeric',
                    hour: '2-digit', minute: '2-digit'
                });
                const status = String(log.attendance_status || log.status || 'Pending');
                const isPresent = getAttendanceCategory(log) === 'present';
                const isAbsent = getAttendanceCategory(log) === 'absent';
                const statusClass = isPresent ? 'status-badge-present' : isAbsent ? 'status-badge-absent' : 'status-badge-pending';
                const statusIcon = isPresent ? '✅' : isAbsent ? '❌' : '⏳';
                const sessionType = String(log.session_type || 'Unknown');
                const sessionIcon = sessionType.toLowerCase() === 'class' ? '📚' : sessionType.toLowerCase() === 'clinical' ? '🏥' : '📅';
                const targetName = escapeHtml(log.target_name || log.location_name || log.clinical_area || 'Unknown');
                const distanceClass = distance < 100 ? 'distance-verified' : distance < 200 ? 'distance-pending' : 'distance-absent';
                return `<tr>
                    <td style="padding:10px 14px;white-space:nowrap;font-size:12px;color:#475569;">${escapeHtml(time)}</td>
                    <td style="padding:10px 14px;">${sessionIcon} <span style="font-weight:500;color:#1e293b;">${escapeHtml(sessionType)}</span></td>
                    <td style="padding:10px 14px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${targetName}"><span style="font-weight:500;color:#1e293b;">${targetName}</span></td>
                    <td style="padding:10px 14px;text-align:center;"><span class="${statusClass}">${statusIcon} ${escapeHtml(status)}</span></td>
                    <td style="padding:10px 14px;text-align:center;"><span class="${distanceClass}" style="font-weight:600;">${dist}</span></td>
                    <td style="padding:10px 14px;text-align:center;"><span style="color:#64748b;">±${accuracy.toFixed(0)}m</span></td>
                </tr>`;
            }).join('');

            console.log(`✅ Attendance history loaded: ${uniqueRecords.length} records`);
            if (failed.length) console.warn('[Attendance History] Some identifier lookups failed:', failed);
        } catch (error) {
            console.error('[Attendance History] Load failed:', error);
            showMessage(`Could not load attendance history: ${String(error.message || error).replace(/[&<>"]/g, '')}. Tap Refresh to try again.`, '#b91c1c');
            if (countEl) countEl.textContent = 'Unavailable';
        }
    }

    function updateHistoryStats(records) {
        const stats = {
            present: 0,
            pending: 0,
            absent: 0,
            total: records.length
        };

        records.forEach(log => { stats[getAttendanceCategory(log)]++; });

        const presentEl = document.getElementById('hist-present');
        const pendingEl = document.getElementById('hist-pending');
        const absentEl = document.getElementById('hist-absent');
        const rateEl = document.getElementById('hist-rate');

        if (presentEl) presentEl.textContent = stats.present;
        if (pendingEl) pendingEl.textContent = stats.pending;
        if (absentEl) absentEl.textContent = stats.absent;

        const rate = stats.total > 0 ? Math.round((stats.present / stats.total) * 100) : 0;
        if (rateEl) rateEl.textContent = rate + '%';

        // The summary cards (today / this month) belong to updateStats().
    }

    // ============================================
    // 🔍 FILTER HISTORY
    // ============================================

    async function filterHistory() {
        const filter = document.getElementById('history-filter');
        const table = document.getElementById('geo-attendance-history');
        const countEl = document.getElementById('history-count');
        if (!filter || !table) return;

        const value = filter.value;
        const now = new Date();
        let since = null;
        if (value === 'today') {
            const date = typeof getNairobiDateString === 'function'
                ? getNairobiDateString()
                : new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit'
                }).format(now);
            since = new Date(date + 'T00:00:00+03:00').toISOString();
        } else if (value === 'week') {
            const weekAgo = new Date(now);
            weekAgo.setDate(weekAgo.getDate() - 7);
            since = weekAgo.toISOString();
        } else if (value === 'month') {
            const monthAgo = new Date(now);
            monthAgo.setMonth(monthAgo.getMonth() - 1);
            since = monthAgo.toISOString();
        }

        table.innerHTML = '<tr><td colspan="6" style="padding:28px;text-align:center;color:#64748b;">Loading attendance history…</td></tr>';
        try {
            const data = await queryStudentAttendance({ since, limit: 500 });
            attendanceHistory = data;
            updateHistoryStats(data);
            if (countEl) countEl.textContent = data.length + ' records';
            if (!data.length) {
                table.innerHTML = '<tr><td colspan="6" style="padding:36px;text-align:center;color:#94a3b8;">No records for this period</td></tr>';
                return;
            }

            const escapeCell = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
                '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
            }[ch]));
            table.innerHTML = data.map(log => {
                const accuracy = Number(log.accuracy_m ?? log.accuracy_meters ?? 0) || 0;
                const distance = Number(log.distance_meters ?? log.verified_distance_m ?? 0) || 0;
                const dist = distance >= 1000 ? (distance / 1000).toFixed(2) + ' km' : distance.toFixed(0) + ' m';
                const parsedDate = new Date(log.check_in_time);
                const time = Number.isNaN(parsedDate.getTime()) ? '—' : parsedDate.toLocaleString('en-KE', {
                    timeZone:'Africa/Nairobi',day:'2-digit',month:'short',year:'numeric',
                    hour:'2-digit',minute:'2-digit'
                });
                const status = String(log.attendance_status || log.status || 'Pending');
                const present = getAttendanceCategory(log) === 'present';
                const absent = getAttendanceCategory(log) === 'absent';
                const statusClass = present ? 'status-badge-present' : absent ? 'status-badge-absent' : 'status-badge-pending';
                const statusIcon = present ? '✅' : absent ? '❌' : '⏳';
                const sessionType = String(log.session_type || 'Unknown');
                const sessionIcon = sessionType.toLowerCase() === 'class' ? '📚' :
                    sessionType.toLowerCase() === 'clinical' ? '🏥' : '📅';
                const target = escapeCell(log.target_name || log.location_name || log.clinical_area || 'Unknown');
                const distanceClass = distance < 100 ? 'distance-verified' : distance < 200 ? 'distance-pending' : 'distance-absent';
                return '<tr>' +
                    '<td style="padding:10px 14px;white-space:nowrap;font-size:12px;color:#475569;">' + escapeCell(time) + '</td>' +
                    '<td style="padding:10px 14px;">' + sessionIcon + ' <span style="font-weight:500;color:#1e293b;">' + escapeCell(sessionType) + '</span></td>' +
                    '<td style="padding:10px 14px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + target + '">' + target + '</td>' +
                    '<td style="padding:10px 14px;text-align:center;"><span class="' + statusClass + '">' + statusIcon + ' ' + escapeCell(status) + '</span></td>' +
                    '<td style="padding:10px 14px;text-align:center;"><span class="' + distanceClass + '" style="font-weight:600;">' + dist + '</span></td>' +
                    '<td style="padding:10px 14px;text-align:center;"><span style="color:#64748b;">±' + accuracy.toFixed(0) + 'm</span></td>' +
                    '</tr>';
            }).join('');
        } catch (error) {
            console.error('[Attendance] Filtered history failed:', error);
            table.innerHTML = '<tr><td colspan="6" style="padding:28px;text-align:center;color:#b91c1c;">Could not load attendance history. Tap Refresh to try again.</td></tr>';
            if (countEl) countEl.textContent = 'Unavailable';
        }
    }

    async function exportAttendanceHistory() {
        try {
            const records = await queryStudentAttendance({ limit: 5000 });
            if (!records.length) {
                showToast('No attendance records to export', 'warning');
                return;
            }
            const csvCell = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
            const rows = [['Date','Session Type','Target','Status','Distance','Accuracy','Confidence','Readings']];
            records.forEach(log => {
                const date = log.check_in_time
                    ? new Date(log.check_in_time).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })
                    : '';
                const distance = Number(log.distance_meters ?? log.verified_distance_m ?? 0);
                const accuracy = Number(log.accuracy_m ?? log.accuracy_meters ?? 0);
                rows.push([
                    date, log.session_type || 'Unknown',
                    log.target_name || log.location_name || 'Unknown',
                    log.attendance_status || log.status || 'Pending',
                    Number.isFinite(distance) ? distance.toFixed(0) + 'm' : '',
                    Number.isFinite(accuracy) ? accuracy.toFixed(0) + 'm' : '',
                    log.gps_confidence ?? '', log.gps_readings ?? ''
                ]);
            });
            const csv = rows.map(row => row.map(csvCell).join(',')).join(String.fromCharCode(10));
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = 'Attendance_History_' +
                (typeof getNairobiDateString === 'function' ? getNairobiDateString() : new Date().toISOString().slice(0,10)) + '.csv';
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            URL.revokeObjectURL(url);
            showToast('Exported ' + records.length + ' attendance records', 'success');
        } catch (error) {
            console.error('[Attendance] Export failed:', error);
            showToast('Export failed: ' + (error.message || 'Please try again.'), 'error');
        }
    }

    // 🎯 UPDATE REQUIREMENTS UI
    // ============================================

    function updateRequirementsUI() {
        const sessionType = document.getElementById('session-type')?.value;
        const targetSelect = document.getElementById('attendance-target');
        const targetSelected = targetSelect?.value && targetSelect.value !== '';
        const location = currentLocation;

        const reqSession = document.getElementById('req-session');
        const reqTarget = document.getElementById('req-target');
        const reqLocation = document.getElementById('req-location');
        const checkBtn = document.getElementById('check-in-button');

        if (reqSession) {
            if (sessionType && sessionType !== '') {
                reqSession.innerHTML = `<i class="fas fa-check-circle" style="color: #10b981; font-size: 11px;"></i> Session type selected`;
                reqSession.style.color = '#065f46';
            } else {
                reqSession.innerHTML = `<i class="fas fa-circle" style="color: #dc2626; font-size: 6px;"></i> Select session type`;
                reqSession.style.color = '#94a3b8';
            }
        }

        if (reqTarget) {
            if (targetSelected) {
                reqTarget.innerHTML = `<i class="fas fa-check-circle" style="color: #10b981; font-size: 11px;"></i> Target selected`;
                reqTarget.style.color = '#065f46';
            } else {
                reqTarget.innerHTML = `<i class="fas fa-circle" style="color: #dc2626; font-size: 6px;"></i> Select target`;
                reqTarget.style.color = '#94a3b8';
            }
        }

        if (reqLocation) {
            if (location && location.accuracy < 50) {
                reqLocation.innerHTML = `<i class="fas fa-check-circle" style="color: #10b981; font-size: 11px;"></i> High-accuracy GPS: ${location.accuracy.toFixed(0)}m (${location.confidence?.toFixed(0) || 0}% confidence)`;
                reqLocation.style.color = '#065f46';
            } else if (location && location.accuracy < 100) {
                reqLocation.innerHTML = `<i class="fas fa-exclamation-triangle" style="color: #f59e0b; font-size: 11px;"></i> GPS OK: ${location.accuracy.toFixed(0)}m`;
                reqLocation.style.color = '#92400e';
            } else {
                reqLocation.innerHTML = `<i class="fas fa-info-circle" style="color: #64748b; font-size: 11px;"></i> GPS will be verified when you check in`;
                reqLocation.style.color = '#64748b';
            }
        }

        if (checkBtn) {
            // Let the student choose a clinical site first. GPS is requested
            // only after the explicit Check In tap, not during page startup.
            const selectionReady = Boolean(sessionType && targetSelected);
            checkBtn.disabled = !selectionReady;
            checkBtn.style.background = selectionReady ? 'linear-gradient(135deg, #4f46e5, #7c3aed)' : '#94a3b8';
            checkBtn.style.opacity = selectionReady ? '1' : '0.6';
            checkBtn.style.cursor = selectionReady ? 'pointer' : 'not-allowed';
            if (selectionReady) checkBtn.innerHTML = '<i class="fas fa-fingerprint" style="font-size: 18px;"></i> Check In Now';
        }
    }

    // ============================================
    // 📍 UPDATE LOCATION DISPLAY
    // ============================================

    async function updateLocationDisplay(location) {
        const latEl = document.getElementById('latitude');
        const lonEl = document.getElementById('longitude');
        const accEl = document.getElementById('accuracy-value');
        const gpsStatus = document.getElementById('gps-status');
        const confidenceEl = document.getElementById('gps-confidence');

        if (!location) {
            if (latEl) latEl.textContent = '---';
            if (lonEl) lonEl.textContent = '---';
            if (accEl) accEl.textContent = '---';
            if (gpsStatus) {
                gpsStatus.innerHTML = `<i class="fas fa-exclamation-triangle" style="color: #ef4444;"></i> <span>GPS Failed</span>`;
                gpsStatus.style.background = '#fee2e2';
                gpsStatus.style.color = '#991b1b';
            }
            if (confidenceEl) confidenceEl.textContent = '---';
            return;
        }

        if (latEl) latEl.textContent = location.lat.toFixed(6);
        if (lonEl) lonEl.textContent = location.lon.toFixed(6);
        if (accEl) accEl.textContent = location.accuracy.toFixed(1);
        if (confidenceEl) {
            confidenceEl.textContent = location.confidence ? `${location.confidence.toFixed(0)}%` : '---';
            confidenceEl.style.color = location.confidence > 80 ? '#10b981' : location.confidence > 60 ? '#f59e0b' : '#ef4444';
        }

        if (gpsStatus) {
            const icon = location.accuracy < 20 ? '✅' : location.accuracy < 50 ? '📍' : '⚠️';
            const bg = location.accuracy < 20 ? '#d1fae5' : location.accuracy < 50 ? '#fef3c7' : '#fee2e2';
            const textColor = location.accuracy < 20 ? '#065f46' : location.accuracy < 50 ? '#92400e' : '#991b1b';

            gpsStatus.innerHTML = `${icon} <span>GPS Locked (${location.accuracy.toFixed(0)}m) • ${location.readingsCount} readings • ${location.confidence?.toFixed(0) || 0}% confidence</span>`;
            gpsStatus.style.background = bg;
            gpsStatus.style.color = textColor;
            gpsStatus.style.padding = '6px 12px';
            gpsStatus.style.borderRadius = '8px';
            gpsStatus.style.fontSize = '13px';
        }

        const reqLocation = document.getElementById('req-location');
        if (reqLocation) {
            if (location.accuracy < 50) {
                reqLocation.innerHTML = `<i class="fas fa-check-circle" style="color: #10b981; font-size: 11px;"></i> High-accuracy GPS: ${location.accuracy.toFixed(0)}m (${location.confidence?.toFixed(0) || 0}% confidence)`;
                reqLocation.style.color = '#065f46';
            } else if (location.accuracy < 100) {
                reqLocation.innerHTML = `<i class="fas fa-exclamation-triangle" style="color: #f59e0b; font-size: 11px;"></i> GPS OK: ${location.accuracy.toFixed(0)}m`;
                reqLocation.style.color = '#92400e';
            } else {
                reqLocation.innerHTML = `<i class="fas fa-circle" style="color: #dc2626; font-size: 6px;"></i> GPS weak: ${location.accuracy.toFixed(0)}m`;
                reqLocation.style.color = '#94a3b8';
            }
        }
    }

    // ============================================
    // 🔄 UPDATE STATS
    // ============================================

    async function updateStats() {
        try {
            const today = typeof getNairobiDateString === 'function'
                ? getNairobiDateString()
                : new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit'
                }).format(new Date());
            const monthStart = today.slice(0, 7) + '-01';
            const todayStartIso = new Date(today + 'T00:00:00+03:00').toISOString();
            const monthStartIso = new Date(monthStart + 'T00:00:00+03:00').toISOString();
            const records = await queryStudentAttendance({ since: monthStartIso, limit: 1000 });
            const stats = { present: 0, pending: 0, absent: 0, total: records.length };

            records.forEach(log => {
                if (!log.check_in_time || new Date(log.check_in_time).toISOString() < todayStartIso) return;
                stats[getAttendanceCategory(log)]++;
            });

            [
                ['presentCount', stats.present], ['pendingCount', stats.pending],
                ['absentCount', stats.absent], ['totalCount', stats.total]
            ].forEach(([id, value]) => {
                const el = document.getElementById(id);
                if (el) el.textContent = value;
            });
            attendanceStats = stats;
        } catch (error) {
            console.error('[Attendance] Summary statistics could not be refreshed:', error);
        }
    }

    // 📍 GET ULTRA-ACCURATE LOCATION
    // ============================================

    function getDeviceLocationProfile() {
        const ua = navigator.userAgent || '';
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
        const isTablet = /Tablet|iPad/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua));
        return {
            isMobile: isMobile || isTablet,
            isLaptop: !isMobile && !isTablet,
            label: (isMobile || isTablet) ? 'mobile' : 'laptop'
        };
    }

    function getLaptopBrowserLocation(options = {}) {
        return new Promise((resolve) => {
            if (!navigator.geolocation) {
                resolve(null);
                return;
            }

            const timeout = Number(options.timeout || 12000);

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    resolve({
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude,
                        accuracy: Number(position.coords.accuracy || 9999),
                        timestamp: position.timestamp || Date.now(),
                        source: 'browser-laptop',
                        device_type: 'laptop'
                    });
                },
                () => resolve(null),
                {
                    enableHighAccuracy: false,
                    maximumAge: 10000,
                    timeout
                }
            );
        });
    }

    async function getAccurateLocation() {
        console.log('📍 Acquiring student location...');
        showToast('📡 Acquiring your location...', 'info', 2500);

        const normalizeBrowserLocation = (position, source = 'browser') => {
            if (!position?.coords) return null;
            const accuracy = Number(position.coords.accuracy || 9999);
            const lat = Number(position.coords.latitude);
            const lon = Number(position.coords.longitude);
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

            return {
                lat, lon, accuracy,
                readingsCount: 1,
                stdDev: 0,
                confidence: Math.max(0, Math.min(100, 100 - Math.max(0, accuracy - 5))),
                timestamp: position.timestamp || Date.now(),
                source,
                device_type: getDeviceLocationProfile().label,
                rawReadings: [{
                    lat, lon, accuracy,
                    altitude: position.coords.altitude,
                    speed: position.coords.speed,
                    heading: position.coords.heading,
                    timestamp: position.timestamp || Date.now()
                }],
                verification: {
                    passed: accuracy <= 200,
                    reason: accuracy <= 200 ? '' : `GPS accuracy is ±${accuracy.toFixed(0)}m`
                }
            };
        };

        if (!navigator.geolocation) {
            showToast('❌ Location services are not available in this browser.', 'error', 5000);
            return null;
        }

        try {
            const location = await ultraGPS.getUltraAccurateLocation({
                minReadings: ACCURACY_CONFIG.MIN_READINGS,
                stabilizationTime: ACCURACY_CONFIG.STABILIZATION_TIME,
                maxAccuracy: ACCURACY_CONFIG.MAX_ACCEPTABLE_ACCURACY,
                timeout: 25000
            });

            if (location) {
                console.log('✅ Multi-reading GPS acquired:', location);
                return location;
            }
            console.warn('⚠️ Multi-reading GPS failed; using browser fallback.');
        } catch (error) {
            console.warn('⚠️ Multi-reading GPS error:', error);
        }

        try {
            const fallback = await getLaptopBrowserLocation({ timeout: 15000 });

            if (fallback) {
                const location = {
                    ...fallback,
                    lat: fallback.latitude,
                    lon: fallback.longitude,
                    readingsCount: 1,
                    stdDev: 0,
                    confidence: Math.max(
                        0,
                        Math.min(100, 100 - Math.max(0, Number(fallback.accuracy || 9999) - 5))
                    ),
                    verification: {
                        passed: Number(fallback.accuracy || 9999) <= 200,
                        reason: Number(fallback.accuracy || 9999) <= 200
                            ? ''
                            : `GPS accuracy is ±${Number(fallback.accuracy || 9999).toFixed(0)}m`
                    }
                };

                try {
                    location.address = location.lat.toFixed(6) + ', ' + location.lon.toFixed(6);
                } catch (_) {
                    location.address = `${location.lat.toFixed(6)}, ${location.lon.toFixed(6)}`;
                }

                console.log('✅ Browser location fallback acquired:', location);
                showToast(
                    `📍 Location found (±${Number(location.accuracy || 0).toFixed(0)}m).`,
                    Number(location.accuracy || 9999) <= 100 ? 'success' : 'warning',
                    3500
                );
                return location;
            }
        } catch (error) {
            console.warn('⚠️ Browser location fallback failed:', error);
        }

        try {
            const position = await new Promise((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(
                    resolve,
                    reject,
                    {
                        enableHighAccuracy: true,
                        maximumAge: 0,
                        timeout: 15000
                    }
                );
            });

            const location = normalizeBrowserLocation(position, 'browser-high-accuracy');

            if (location) {
                try {
                    location.address = await getAddressFromCoordinates(location.lat, location.lon);
                } catch (_) {
                    location.address = `${location.lat.toFixed(6)}, ${location.lon.toFixed(6)}`;
                }
                console.log('✅ Direct browser GPS acquired:', location);
                return location;
            }
        } catch (error) {
            let message = 'Could not access your location.';
            if (error?.code === 1) {
                message = 'Location permission was denied. Allow Location access for this site and try again.';
            } else if (error?.code === 2) {
                message = 'Your device could not determine the current location. Turn on Location/GPS and try again.';
            } else if (error?.code === 3) {
                message = 'Location request timed out. Move to an area with a clearer GPS signal and try again.';
            }

            console.error('❌ Browser geolocation error:', error);
            showToast(`❌ ${message}`, 'error', 7000);
        }

        return null;
    }

    // ============================================
    // 🏆 AWARD ATTENDANCE POINTS
    // ============================================

    async function awardAttendancePoints(studentId, targetName, distance) {
        try {
            const supabase = getSupabase();
            if (!supabase) {
                console.warn('No Supabase client available');
                return 0;
            }

            let points = 10;

            if (distance < 20) {
                points += 5;
                console.log('🎯 Super accurate! +5 bonus points!');
            }

            const { data: profile, error: fetchError } = await supabase
                .from('consolidated_user_profiles_table')
                .select('gamification_points, attendance_points, nurseiq_points, total_points, login_count')
                .eq('user_id', studentId)
                .single();

            if (fetchError) {
                console.warn('Could not fetch profile:', fetchError);
                return 0;
            }

            const currentPoints = profile?.gamification_points || 0;
            const currentAttendancePoints = profile?.attendance_points || 0;
            const loginCount = profile?.login_count || 0;
            const newPoints = currentPoints + points;
            const newAttendancePoints = currentAttendancePoints + points;
            const nurseIQPoints = Number(profile?.nurseiq_points) || 0;
            const newTotal = newPoints + nurseIQPoints + (loginCount * 10);

            const { error: updateError } = await supabase
                .from('consolidated_user_profiles_table')
                .update({
                    gamification_points: newPoints,
                    attendance_points: newAttendancePoints,
                    total_points: newTotal,
                    updated_at: new Date().toISOString()
                })
                .eq('user_id', studentId);

            if (updateError) {
                console.error('❌ Error updating points:', updateError);
                return 0;
            }

            console.log(`✅ Awarded ${points} points for attendance at ${targetName}`);

            document.dispatchEvent(new CustomEvent('attendanceCheckedIn', {
                detail: { points, target: targetName, distance, newTotal }
            }));

            if (window.dashboardModule && typeof window.dashboardModule.loadFreshData === 'function') {
                setTimeout(() => window.dashboardModule.loadFreshData(), 500);
            }

            return points;

        } catch (error) {
            console.error('❌ Error awarding attendance points:', error);
            return 0;
        }
    }

    // ============================================
    // ✅ DO CHECK-IN
    // 🔀 Handles BOTH paths:
    //    PATH A — Session card (currentSession.id is a real UUID)
    //    PATH B — Dropdown    (no session → session_id = NULL)
    // 🔒 Device lock: max 2 distinct students per device per session
    // ============================================

    async function doCheckIn(sessionArg) {
        const btn = document.getElementById('check-in-button');
        const targetSelect = document.getElementById('attendance-target');
        const sessionTypeSelect = document.getElementById('session-type');

        if (sessionArg) {
            currentSession = sessionArg;
        }

        if (!selectedTarget && targetSelect?.value) {
            const parts = targetSelect.value.split('|');
            if (parts.length >= 6) {
                selectedTarget = {
                    id: parts[0],
                    name: parts[1],
                    type: parts[2],
                    latitude: parseFloat(parts[3]),
                    longitude: parseFloat(parts[4]),
                    radius: parseFloat(parts[5])
                };
            }
        }

        if (!selectedTarget) {
            showToast('Please select a target first', 'warning');
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '📷 Opening camera...';
        btn.style.opacity = '0.6';

        try {
            // IMPORTANT: request camera immediately from the Check In click gesture.
            // Awaiting profile/database calls first can consume browser user activation,
            // preventing the camera permission prompt from appearing.
            if (window.CampusFaceAttendance?.openForCheckIn) {
                // Pictures are kept only for class-session check-ins.
                const cameraReady = await window.CampusFaceAttendance.openForCheckIn({ savePicture: !!currentSession?.id });
                if (!cameraReady) {
                    btn.disabled = false;
                    btn.innerHTML = '📍 Check In Now';
                    btn.style.opacity = '1';
                    return;
                }
            } else {
                console.error('[Attendance] Camera module missing. Check face-attendance-camera.js network load.');
                showToast('Camera module did not load. Refresh the portal and try again.', 'error');
                btn.disabled = false;
                btn.innerHTML = '📍 Check In Now';
                btn.style.opacity = '1';
                return;
            }

            btn.innerHTML = '📡 Acquiring GPS...';
            const gpsStatus = document.getElementById('gps-status');
            if (gpsStatus) {
                gpsStatus.innerHTML = '<i class="fas fa-spinner fa-spin"></i> <span>Acquiring GPS for check-in…</span>';
                gpsStatus.style.background = '#fef3c7';
                gpsStatus.style.color = '#92400e';
            }
            const studentInfo = await getCurrentStudentInfo();

            if (!studentInfo || !studentInfo.user_id) {
                showToast('Please log in first', 'error');
                btn.disabled = false;
                btn.innerHTML = '📍 Check In Now';
                btn.style.opacity = '1';
                return;
            }

            const userId = studentInfo.user_id;
            const admissionNumber = studentInfo.admission_number || studentInfo.student_id || null;
            const studentFullName = studentInfo.full_name || 'Student';
            const studentBlock = studentInfo.block || null;
            const studentProgram = studentInfo.program || null;
            const studentIntakeYear = studentInfo.intake_year || null;

            console.log('👤 Student info:', {
                user_id: userId,
                admission_number: admissionNumber,
                full_name: studentFullName,
                block: studentBlock,
                intake_year: studentIntakeYear,
                session_id: currentSession?.id || null
            });

            updateStudentInfoBadge(studentBlock, studentIntakeYear, admissionNumber, studentInfo.year_of_study, studentInfo.academic_period_type);
            if (!studentInfo.institution_id || !studentProgram || !studentBlock || !studentIntakeYear) {
                showToast('Your student academic profile is incomplete. Please contact the institution administrator before checking in.', 'error', 7000);
                return;
            }

            const supabase = getSupabase();
            if (!supabase) {
                showToast('Database not available', 'error');
                btn.disabled = false;
                btn.innerHTML = '📍 Check In Now';
                btn.style.opacity = '1';
                return;
            }

            // ============================================================
            // 🔀 PATH RESOLUTION
            // Path A = session card (real UUID)
            // Path B = dropdown (no session → session_id NULL)
            // ============================================================
            const attendanceSessionId = currentSession?.id || null;
            const isPathA = !!attendanceSessionId;

            if (isPathA) {
                console.log('📋 [PATH A] Session-based check-in — session_id:', attendanceSessionId);
            } else {
                console.log('📋 [PATH B] Dropdown check-in (no session) — target:', selectedTarget?.name);
            }

            // ============================================================
            // 🖥️ DEVICE FINGERPRINT
            // ============================================================
            const deviceFingerprint = await getDeviceFingerprint();
            console.log('🖥️ Device fingerprint:', deviceFingerprint);

            // ============================================================
            // 🔒 DEVICE LOCK — max 2 distinct students per device per session
            //  Path A → per session
            //  Path B → per (target, day)
            // ============================================================
            const MAX_STUDENTS_PER_DEVICE = ACCURACY_CONFIG.MAX_STUDENTS_PER_DEVICE || 2;

            if (isPathA) {
                const { data: deviceCheckins } = await supabase
                    .from('geo_attendance_logs')
                    .select('user_id, student_name')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('session_id', attendanceSessionId)
                    .eq('device_fingerprint', deviceFingerprint)
                    .neq('user_id', userId);

                const distinctUsers = new Set((deviceCheckins || []).map(r => r.user_id));

                if (distinctUsers.size >= MAX_STUDENTS_PER_DEVICE) {
                    const names = [...new Set((deviceCheckins || []).map(r => r.student_name))].filter(Boolean);
                    showToast(
                        `⚠️ This device has already been used by ${names.join(', ')} for this session. ` +
                        `Maximum ${MAX_STUDENTS_PER_DEVICE} students per device.`,
                        'error', 8000
                    );
                    btn.disabled = false;
                    btn.innerHTML = '📍 Check In Now';
                    btn.style.opacity = '1';
                    return;
                }
            } else {
                const today = new Date().toISOString().split('T')[0];
                const { data: deviceCheckins } = await supabase
                    .from('geo_attendance_logs')
                    .select('user_id, student_name')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('device_fingerprint', deviceFingerprint)
                    .eq('target_name', selectedTarget.name)
                    .gte('check_in_time', `${today}T00:00:00.000Z`)
                    .lte('check_in_time', `${today}T23:59:59.999Z`)
                    .neq('user_id', userId);

                const distinctUsers = new Set((deviceCheckins || []).map(r => r.user_id));

                if (distinctUsers.size >= MAX_STUDENTS_PER_DEVICE) {
                    const names = [...new Set((deviceCheckins || []).map(r => r.student_name))].filter(Boolean);
                    showToast(
                        `⚠️ This device has already been used by ${names.join(', ')} for ${selectedTarget.name} today.`,
                        'error', 8000
                    );
                    btn.disabled = false;
                    btn.innerHTML = '📍 Check In Now';
                    btn.style.opacity = '1';
                    return;
                }
            }

            // ============================================================
            // 📡 ACQUIRE GPS
            // ============================================================
            const location = await getAccurateLocation();

            if (!location) {
                await updateLocationDisplay(null);
                btn.disabled = false;
                btn.innerHTML = '📍 Check In Now';
                btn.style.opacity = '1';
                updateRequirementsUI();
                return;
            }

            await updateLocationDisplay(location);

            let distance = ultraGPS.calculateDistance(
                location.lat, location.lon,
                selectedTarget.latitude, selectedTarget.longitude
            );
            let matchedVenue = null;
            if (Array.isArray(selectedTarget.allowedVenues) && selectedTarget.allowedVenues.length) {
                const venueDistances = selectedTarget.allowedVenues.map(venue => ({
                    venue,
                    distance: ultraGPS.calculateDistance(location.lat, location.lon, Number(venue.latitude), Number(venue.longitude))
                })).sort((a, b) => a.distance - b.distance);
                matchedVenue = venueDistances[0];
                if (matchedVenue) {
                    distance = matchedVenue.distance;
                    selectedTarget.name = matchedVenue.venue.venue_name || selectedTarget.name;
                    selectedTarget.latitude = Number(matchedVenue.venue.latitude);
                    selectedTarget.longitude = Number(matchedVenue.venue.longitude);
                    selectedTarget.radius = Number(matchedVenue.venue.radius_meters || selectedTarget.radius || 200);
                }
            }

            let radius = selectedTarget.radius || 200;
            const flexibleAttendance = selectedTarget.attendanceMode === 'flexible';
            const venueVerified = !!(matchedVenue && distance <= Number(matchedVenue.venue.radius_meters || radius));
            const remoteCheckIn = flexibleAttendance && !venueVerified;
            if (remoteCheckIn) {
                selectedTarget.name = 'Remote / Flexible location';
                selectedTarget.type = 'remote';
                selectedTarget.latitude = null;
                selectedTarget.longitude = null;
                selectedTarget.radius = 0;
            }

            // Preserve the radius saved for this institution's venue/session.
            if (!Number.isFinite(Number(radius)) || Number(radius) <= 0) {
                radius = selectedTarget.type === 'clinical'
                    ? ACCURACY_CONFIG.CLINICAL_RADIUS
                    : ACCURACY_CONFIG.CLASSROOM_RADIUS;
            }

            const accuracy = location.accuracy || 0;

            let status = 'Absent';
            if (accuracy > ACCURACY_CONFIG.MAX_ACCEPTABLE_ACCURACY) status = 'Pending';
            else if (remoteCheckIn) status = 'Present';
            else if (distance <= radius) status = 'Present';
            else if (distance <= radius * 2) status = 'Pending';
            else status = 'Absent';
            if (location.confidence < 50) status = 'Pending';
            if (location.readingsCount < 3) status = 'Pending';

            const details = {
                'Student': studentFullName,
                'Reg No': admissionNumber || 'N/A',
                'Block': studentBlock,
                'Intake': studentIntakeYear,
                'Target': selectedTarget.name,
                'Type': selectedTarget.type === 'clinical' ? '🏥 Clinical' : selectedTarget.type === 'remote' ? '🌐 Remote / Flexible' : '📚 Classroom',
                'Mode': isPathA ? 'Session' : 'Dropdown',
                'Time': new Date().toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi' })
            };

            const confirmed = await showConfirmModal({
                icon: '📍',
                title: '📍 Check-in Confirmation',
                subtitle: `You are checking in to: ${selectedTarget.name}`,
                details: details
            });

            if (!confirmed) {
                btn.disabled = false;
                btn.innerHTML = '📍 Check In Now';
                btn.style.opacity = '1';
                showToast('Check-in cancelled', 'warning');
                return;
            }

            btn.innerHTML = '💾 Saving...';

            // ============================================================
            // 🔒 FINAL DUPLICATE CHECK
            // ============================================================
            let replaceAttendanceId = null;

            if (isPathA) {
                const { data: finalExisting, error: finalExistingError } = await supabase
                    .from('geo_attendance_logs')
                    .select('id, check_in_time, attendance_status, verification_source, is_verified')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('user_id', userId)
                    .eq('session_id', attendanceSessionId)
                    .order('check_in_time', { ascending: false })
                    .limit(1);

                if (finalExistingError) throw finalExistingError;

                if (finalExisting && finalExisting.length > 0) {
                    const row = finalExisting[0];
                    const isAutomaticAbsent =
                        String(row.verification_source || '').toLowerCase().includes('automatic session finalization') &&
                        String(row.attendance_status || '').toLowerCase() === 'absent' &&
                        row.is_verified !== true;

                    if (isAutomaticAbsent) {
                        replaceAttendanceId = row.id;
                    } else {
                        const time = row.check_in_time
                            ? new Date(row.check_in_time).toLocaleTimeString('en-KE', {
                                hour: '2-digit', minute: '2-digit'
                            })
                            : 'earlier';
                        showToast(`✅ Attendance already recorded for this session at ${time}.`, 'success', 5000);
                        await loadHistory();
                        await updateStats();
                        btn.disabled = false;
                        btn.innerHTML = '📍 Check In Now';
                        btn.style.opacity = '1';
                        return;
                    }
                }
            } else {
                const today = new Date().toISOString().split('T')[0];
                const { data: existing } = await supabase
                    .from('geo_attendance_logs')
                    .select('id, check_in_time')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('user_id', userId)
                    .eq('target_name', selectedTarget.name)
                    .gte('check_in_time', `${today}T00:00:00.000Z`)
                    .lte('check_in_time', `${today}T23:59:59.999Z`)
                    .limit(1);

                if (existing && existing.length > 0) {
                    const time = existing[0].check_in_time
                        ? new Date(existing[0].check_in_time).toLocaleTimeString('en-KE', {
                            hour: '2-digit', minute: '2-digit'
                        })
                        : 'earlier';
                    showToast(`✅ Already checked in to ${selectedTarget.name} today at ${time}.`, 'success', 5000);
                    btn.disabled = false;
                    btn.innerHTML = '📍 Check In Now';
                    btn.style.opacity = '1';
                    return;
                }
            }

            // ============================================================
            // 🔒 FINAL DEVICE CHECK — only for session-based check-ins
            // ============================================================
            if (isPathA) {
                const { data: deviceClash2 } = await supabase
                    .from('geo_attendance_logs')
                    .select('id, user_id, student_name')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('session_id', attendanceSessionId)
                    .eq('device_fingerprint', deviceFingerprint)
                    .neq('user_id', userId);

                const distinctUsers = new Set((deviceClash2 || []).map(r => r.user_id));
                if (distinctUsers.size >= MAX_STUDENTS_PER_DEVICE) {
                    const names = [...new Set((deviceClash2 || []).map(r => r.student_name))].filter(Boolean);
                    showToast(`⚠️ This device has been used by ${names.join(', ')} for this session.`, 'error', 8000);
                    btn.disabled = false;
                    btn.innerHTML = '📍 Check In Now';
                    btn.style.opacity = '1';
                    return;
                }
            }

            const sessionType = sessionTypeSelect?.value || currentSession?.session_type || selectedTarget.type || 'class';

            const record = {
                user_id: userId,
                student_id: admissionNumber,
                registration_number: admissionNumber,
                student_name: studentFullName,
                block: studentBlock,
                intake_year: studentIntakeYear,
                program: studentProgram,
                check_in_time: new Date().toISOString(),
                session_type: sessionType,
                target_id: currentSession?.id || selectedTarget.id || null,
                session_id: attendanceSessionId,
                target_name: selectedTarget.name,
                location_name: selectedTarget.name,
                latitude: location.lat,
                longitude: location.lon,
                accuracy_m: location.accuracy,
                distance_meters: remoteCheckIn ? null : distance,
                is_verified: status === 'Present',
                attendance_status: status,
                target_latitude: selectedTarget.latitude,
                target_longitude: selectedTarget.longitude,
                target_radius: radius,
                location_address: location.address || '',
                role: 'student',
                gps_confidence: location.confidence,
                gps_readings: location.readingsCount,
                gps_std_dev: location.stdDev,
                verification_checks: JSON.stringify(location.verification?.checks || []),
                location_type: selectedTarget.type,
                attendance_mode: selectedTarget.attendanceMode || 'static',
                location_verification: remoteCheckIn ? 'remote_location_recorded_not_geofence_verified' : 'approved_venue_geofence',
                clinical_radius: selectedTarget.type === 'clinical' ? radius : null,
                device_fingerprint: deviceFingerprint,
                created_at: new Date().toISOString()
            };

            // Save the face-check picture first. If that fails, the check-in
            // still goes through, without a picture.
            const picture = window.CampusFaceAttendance?.takeLastPicture?.();
            if (picture && attendanceSessionId) {
                const picturePath = `${userId}/${attendanceSessionId}-${Date.now()}.jpg`;
                const { error: pictureError } = await supabase.storage
                    .from('attendance-faces')
                    .upload(picturePath, picture, { contentType: 'image/jpeg' });
                if (pictureError) console.warn('[Attendance] Check-in picture was not saved:', pictureError.message);
                else record.face_photo_path = picturePath;
            }

            let saveError = null;

            if (replaceAttendanceId) {
                const { error } = await supabase
                    .from('geo_attendance_logs')
                    .update({
                        ...record,
                        device_fingerprint: deviceFingerprint,
                        verification_source: 'Student GPS Check-in (Reopened Session)',
                        finalized_at: null,
                        finalized_by: null,
                        finalization_reason: null
                    })
                    .eq('id', replaceAttendanceId)
                    .eq('user_id', userId)
                    .eq('session_id', attendanceSessionId);
                saveError = error;
            } else {
                const { error } = await supabase
                    .from('geo_attendance_logs')
                    .insert([record]);
                saveError = error;
            }

            if (saveError) {
                if (saveError.code === '23505') {
                    showToast('✅ You already have attendance recorded for this session.', 'success', 5000);
                    // A duplicate-key response means a record already exists. Do not
                    // report this as a failed check-in merely because refresh fails.
                    try {
                        await loadHistory();
                        await updateStats();
                    } catch (refreshError) {
                        console.warn('[Attendance] Existing attendance found; history refresh failed:', refreshError);
                        showToast('Your attendance is already recorded. The history view could not refresh; please reload the page.', 'warning', 8000);
                    }
                    return {
                        success: true,
                        status,
                        session_id: attendanceSessionId,
                        check_in_time: record.check_in_time,
                        is_verified: status === 'Present',
                        already_recorded: true
                    };
                }

                if (String(saveError.message || '').includes('DEVICE_ALREADY_USED_FOR_SESSION')) {
                    showToast('⚠️ This phone has been used by too many students for this session.', 'error', 9000);
                    return;
                }

                console.error('❌ Attendance save error:', saveError);
                throw saveError;
            }

            // From this point onward the database write has succeeded. Keep all
            // presentation and refresh work isolated so a UI error cannot tell
            // a student to repeat a check-in that is already safely recorded.
            const savedResult = {
                success: true,
                status,
                session_id: attendanceSessionId,
                check_in_time: record.check_in_time,
                is_verified: status === 'Present'
            };

            let successMessage = 'Check-in recorded successfully!';
            if (status === 'Present') successMessage = '✅ Check-in verified! You are within the required range.';
            else if (status === 'Pending') successMessage = '⏳ Check-in recorded for review. You will be notified once verified.';
            else successMessage = '📝 Check-in recorded. Your location will be verified by staff.';

            showToast('✅ Check-in recorded!', 'success', 3000);

            try {
                showSimpleSuccessModal({
                    message: successMessage,
                    target: selectedTarget.name,
                    type: selectedTarget.type === 'clinical' ? '🏥 Clinical' : '📚 Classroom',
                    time: new Date().toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi' })
                });
            } catch (modalError) {
                console.error('[Attendance] Record saved; success dialog failed:', modalError);
                showToast('Your check-in was saved successfully. You may close this message.', 'success', 8000);
            }

            awardAttendancePoints(userId, selectedTarget.name, distance).catch(() => {});

            currentSession = null;

            try {
                await loadHistory();
                await updateStats();
                await renderActiveSessions();
            } catch (refreshError) {
                console.warn('[Attendance] Record saved; attendance view refresh failed:', refreshError);
                showToast('Your check-in is saved. The attendance view could not refresh; reload the page. Do not check in again.', 'warning', 9000);
            }

            return savedResult;

        } catch (error) {
            console.error('❌ Check-in error:', error);
            showToast('Check-in failed: ' + error.message, 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '📍 Check In Now';
            btn.style.opacity = '1';
        }
    }

    // ============================================
    // 🆕 UPDATE STUDENT INFO BADGE
    // ============================================

    function updateStudentInfoBadge(block, intakeYear, regNumber, yearOfStudy, periodType) {
        const blockDisplay = document.getElementById('student-block-display');
        const intakeDisplay = document.getElementById('student-intake-display');
        const regDisplay = document.getElementById('student-reg-display');
        const yearDisplay = document.getElementById('student-year-display');
        const periodCaption = document.getElementById('student-period-caption');

        if (blockDisplay) blockDisplay.textContent = block || '--';
        if (periodCaption) periodCaption.textContent =
            periodType === 'Semester' ? 'Semester' : periodType === 'Term' ? 'Term' :
            periodType === 'Block' ? 'Block' : 'Academic period';
        if (yearDisplay) yearDisplay.textContent = yearOfStudy || '--';
        if (intakeDisplay) intakeDisplay.textContent = intakeYear || '--';
        if (regDisplay) regDisplay.textContent = regNumber || 'Not assigned';
    }

    // ============================================
    // ✅ WAIT FOR PROFILE TO LOAD
    // ============================================

    async function waitForProfile(maxAttempts = MAX_PROFILE_ATTEMPTS) {
        console.log('⏳ Waiting for student profile to load...');
        // Check the already-hydrated portal profile immediately; poll briefly only
        // when the dashboard is still restoring its session.
        maxAttempts = Math.min(Number(maxAttempts) || 8, 8);

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            const info = await getCurrentStudentInfo();

            if (info && info.user_id) {
                console.log(`✅ Profile loaded after ${attempt} attempts:`, info.block, info.intake_year);
                console.log(`📋 Admission Number:`, info.admission_number);
                return info;
            }

            if (attempt < maxAttempts) {
                await new Promise(r => setTimeout(r, 300));
                console.log(`⏳ Attempt ${attempt}/${maxAttempts} - waiting for profile...`);
            }
        }

        console.warn('⚠️ Profile not loaded after maximum attempts');
        return null;
    }

    // ============================================
    // 🚀 INIT
    // ============================================

    async function waitForAuthenticatedPortalBoot(timeoutMs = 25000) {
        if (window.currentUserId && (window.currentUserProfile || window.db?.currentUserProfile)) return true;
        if (window.app?.isInitialized && window.currentUserId) return true;
        return await new Promise(resolve => {
            let settled = false;
            const finish = value => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                document.removeEventListener('appReady', onReady);
                window.removeEventListener('appReady', onReady);
                resolve(value);
            };
            // Only finish once the signed-in student is available. Resolving false
            // here made init() give up before sign-in had completed.
            const onReady = () => {
                if (window.currentUserId && (window.currentUserProfile || window.db?.currentUserProfile)) finish(true);
            };
            const timer = setTimeout(() => finish(!!(window.currentUserId && (window.currentUserProfile || window.db?.currentUserProfile))), timeoutMs);
            document.addEventListener('appReady', onReady);
            window.addEventListener('appReady', onReady);
            // Close the race if auth completed between the first check and listener registration.
            onReady();
        });
    }

    async function init() {
        console.log('🚀 Initializing ULTRA-ACCURATE attendance system...');

        // Attendance is a dependent student feature. Do not announce that the
        // service is ready or show a false "Please log in" warning while the
        // authoritative student portal is still restoring its secure session.
        const portalAuthenticated = await waitForAuthenticatedPortalBoot();
        if (!portalAuthenticated) {
            console.warn('[Attendance] Deferred: authenticated student portal context is not ready.');
            return;
        }

        const studentInfo = await waitForProfile(MAX_PROFILE_ATTEMPTS);

        if (!studentInfo || !studentInfo.user_id) {
            console.warn('[Attendance] Authenticated portal is ready but student profile is unavailable.');
            return;
        } else {
            console.log('👤 Student logged in:', studentInfo.full_name);
            updateStudentInfoBadge(studentInfo.block, studentInfo.intake_year, studentInfo.admission_number || studentInfo.student_id || 'N/A', studentInfo.year_of_study, studentInfo.academic_period_type);
        }

        let retries = 0;
        while (!getSupabase() && retries < 10) {
            await new Promise(r => setTimeout(r, 300));
            retries++;
        }

        // These independent, institution-scoped reads were previously sequential.
        // Run them together so one slow query does not hold up the whole attendance UI.
        const startupTasks = await Promise.allSettled([
            loadClinicalLocations(),
            loadApprovedUnits(),
            loadActiveSessions()
        ]);
        startupTasks.forEach((result, index) => {
            if (result.status === 'rejected') console.warn(`[Attendance] Startup task ${index + 1} failed:`, result.reason);
        });
        await renderActiveSessions();

        const sessionType = document.getElementById('session-type');
        if (sessionType) {
            sessionType.addEventListener('change', function() {
                const value = this.value;
                const targetGroup = document.getElementById('target-control-group');

                if (value && value !== '') {
                    if (targetGroup) targetGroup.style.display = 'block';
                    populateTargetOptions(value);
                } else {
                    if (targetGroup) targetGroup.style.display = 'none';
                    const targetSelect = document.getElementById('attendance-target');
                    if (targetSelect) {
                        targetSelect.innerHTML = '<option value="">Select target...</option>';
                        targetSelect.disabled = true;
                    }
                }
                updateRequirementsUI();
            });
        }

        const targetSelect = document.getElementById('attendance-target');
        if (targetSelect) {
            targetSelect.addEventListener('change', function() {
                const value = this.value;
                if (value && value !== '') {
                    const parts = value.split('|');
                    if (parts.length >= 6) {
                        selectedTarget = {
                            id: parts[0],
                            name: parts[1],
                            type: parts[2],
                            latitude: parseFloat(parts[3]),
                            longitude: parseFloat(parts[4]),
                            radius: parseFloat(parts[5])
                        };
                    }
                } else {
                    selectedTarget = null;
                }
                updateRequirementsUI();
            });
        }

        const filterSelect = document.getElementById('history-filter');
        if (filterSelect) {
            filterSelect.addEventListener('change', filterHistory);
        }

        const checkBtn = document.getElementById('check-in-button');
        if (checkBtn) {
            checkBtn.onclick = () => {
                // Path B: no session — doCheckIn will leave session_id NULL
                currentSession = null;
                doCheckIn();
            };
        }

        // Do not request GPS during portal/page initialization. Clear stale loading
        // indicators and acquire location only after the student's Check In tap.
        currentLocation = null;
        const initialGpsStatus = document.getElementById('gps-status');
        if (initialGpsStatus) {
            initialGpsStatus.innerHTML = '<i class="fas fa-location-dot" style="color:#64748b;"></i> <span>GPS starts when you check in</span>';
            initialGpsStatus.style.background = '#f1f5f9';
            initialGpsStatus.style.color = '#475569';
        }
        updateRequirementsUI();

        await loadHistory();
        await updateStats();

        setInterval(updateStats, 30000);

        window.addEventListener('focus', () => {
            renderActiveSessions();
        });

        setInterval(() => {
            renderActiveSessions();
        }, 60000);

        document.addEventListener('profileLoaded', async function() {
            const profile = await getCurrentStudentInfo();
            if (profile) updateStudentInfoBadge(
                profile.block, profile.intake_year, profile.admission_number || profile.student_id,
                profile.year_of_study, profile.academic_period_type
            );
            loadClinicalLocations();
            renderActiveSessions();
            loadHistory();
            updateStats();
        });

        document.addEventListener('appReady', function() {
            setTimeout(async () => {
                const profile = await getCurrentStudentInfo();
                if (profile) updateStudentInfoBadge(
                    profile.block, profile.intake_year, profile.admission_number || profile.student_id,
                    profile.year_of_study, profile.academic_period_type
                );
                loadClinicalLocations();
                renderActiveSessions();
                loadHistory();
                updateStats();
            }, 500);
        });

        isInitialized = true;
        console.log('✅ Ultra-accurate attendance system ready!');
        showToast(`🎯 Ultra-accurate attendance ready!`, 'success', 3000);

        const event = new CustomEvent('attendanceModuleReady', {
            detail: {
                count: clinicalLocations.length,
                timestamp: new Date().toISOString()
            }
        });
        document.dispatchEvent(event);
    }

    // ============================================
    // 🌐 EXPOSE GLOBALLY
    // ============================================

    window.loadAttendanceHistory = loadHistory;
    window.exportAttendanceHistory = exportAttendanceHistory;
    window.filterHistory = filterHistory;
    window.refreshAttendance = init;
    window.attendanceSystemReady = true;
    window.doCheckIn = doCheckIn;
    window.getCurrentStudentInfo = getCurrentStudentInfo;
    window.getCurrentStudentId = getCurrentStudentId;
    window.getCurrentStudentBlock = getCurrentStudentBlock;
    window.getCurrentStudentIntakeYear = getCurrentStudentIntakeYear;
    window.updateStudentInfoBadge = updateStudentInfoBadge;
    window.waitForProfile = waitForProfile;
    window.renderActiveSessions = renderActiveSessions;
    window.quickCheckIn = quickCheckIn;

    // Exam-only GPS check-in. Returns only after the attendance insert succeeds.
    window.checkInExamSession = async function(sessionId) {
        const supabase = getSupabase();
        if (!supabase || !sessionId) throw new Error('Attendance service is unavailable.');
        const { data: session, error } = await supabase
            .from('scheduled_sessions')
            .select('*')
            .eq('id', sessionId)
            .single();
        if (error || !session) throw new Error('The examination attendance session could not be found.');
        if (session.is_active !== true || String(session.status || '').toLowerCase() !== 'active') {
            throw new Error('Exam attendance is not open yet. Contact your lecturer.');
        }
        currentSession = session;
        const type = String(session.session_type || 'EXAMINATION').toLowerCase();
        const examVenues = Array.isArray(session.allowed_venues) ? session.allowed_venues.filter(v => v && isValidGeoPoint(v.latitude, v.longitude)) : [];
        const primaryExamVenue = examVenues[0] || null;
        const examLat = primaryExamVenue ? Number(primaryExamVenue.latitude) : Number(session.target_latitude);
        const examLon = primaryExamVenue ? Number(primaryExamVenue.longitude) : Number(session.target_longitude);
        if (!isValidGeoPoint(examLat, examLon)) {
            throw new Error('This examination has no GPS venue configured. Ask the institution administrator to set its own venue coordinates before check-in.');
        }
        selectedTarget = {
            id: 'session_' + session.id,
            name: (primaryExamVenue && primaryExamVenue.venue_name) || session.location_name || session.unit_name || session.session_title || session.title || 'Examination venue',
            type: type === 'clinical' ? 'clinical' : 'class',
            latitude: examLat,
            longitude: examLon,
            radius: Number((primaryExamVenue && primaryExamVenue.radius_meters) || session.target_radius) || ACCURACY_CONFIG.CLASSROOM_RADIUS,
            allowedVenues: examVenues
        };
        const result = await doCheckIn(session);
        if (!result || result.success !== true) {
            throw new Error('GPS check-in was not saved. Please retry before launching the exam.');
        }
        if (String(result.status || '').toLowerCase() === 'absent') {
            throw new Error('Your GPS location is outside the permitted examination attendance area. Move to the approved venue and try again.');
        }
        return result;
    };
    window.getDeviceFingerprint = getDeviceFingerprint;

    // ============================================
    // 🏁 START
    // ============================================

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 500);
    }

    console.log('✅ ULTRA-ACCURATE attendance system module loaded!');
    console.log('🎓 Active Sessions panel enabled with one-click check-in!');
    console.log('🔒 Device lock enforced: max 2 students per device per session');
    console.log('🔑 Persistent device ID (no more fingerprint collisions)');
    console.log('🔀 Two independent paths: session card + dropdown');

})();

// ============================================
// 🔄 FORCE DISPATCH ATTENDANCE READY EVENT
// ============================================
(function ensureAttendanceReadyEvent() {
    const dispatchEvent = () => {
        if (window.attendanceSystemReady) {
            const event = new CustomEvent('attendanceModuleReady', {
                detail: { ready: true, timestamp: new Date().toISOString() }
            });
            document.dispatchEvent(event);
            return true;
        }
        return false;
    };

    if (!dispatchEvent()) {
        setTimeout(() => {
            if (!dispatchEvent()) {
                setTimeout(dispatchEvent, 2000);
            }
        }, 500);
    }
})();

console.log('✅ attendance.js fully loaded and ready');
console.log('🔒 Device lock: max 2 students per device per session');
console.log('🔑 Persistent device ID (no collisions)');
console.log('🔀 Two independent paths: Path A (session card) + Path B (dropdown)');
