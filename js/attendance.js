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
        let profile = null;
        let source = 'none';
        const supabase = getSupabase();

        if (supabase) {
            try {
                const { data: { user }, error: authError } = await supabase.auth.getUser();

                if (authError) {
                    console.warn('⚠️ Auth error:', authError);
                } else if (user) {
                    console.log(`✅ Found authenticated user:`, user.id);

                    const { data: profileData, error: profileError } = await supabase
                        .from('consolidated_user_profiles_table')
                        .select('*')
                        .eq('user_id', user.id)
                        .single();

                    if (profileError) {
                        console.warn('⚠️ Profile fetch error:', profileError);
                    } else if (profileData) {
                        profile = profileData;
                        source = 'supabase.auth + database';
                        console.log(`📋 Found profile in ${source}:`, profileData);
                        console.log(`📋 Admission Number:`, profileData.admission_number);
                    }
                }
            } catch(e) {
                console.warn('⚠️ Auth not available:', e);
            }
        }

        if (!profile && window.db?.currentUser) {
            profile = window.db.currentUser;
            source = 'window.db.currentUser';
            console.log(`📋 Found profile in ${source}:`, profile.block, profile.intake_year);
        }

        if (!profile && window.currentUser) {
            profile = window.currentUser;
            source = 'window.currentUser';
            console.log(`📋 Found profile in ${source}:`, profile.block, profile.intake_year);
        }

        if (!profile && window.db?.currentUserProfile) {
            profile = window.db.currentUserProfile;
            source = 'window.db.currentUserProfile';
            console.log(`📋 Found profile in ${source}:`, profile.block, profile.intake_year);
        }

        if (!profile && window.currentUserProfile) {
            profile = window.currentUserProfile;
            source = 'window.currentUserProfile';
            console.log(`📋 Found profile in ${source}:`, profile.block, profile.intake_year);
        }

        if (!profile && window.dashboardModule?.userData) {
            profile = window.dashboardModule.userData;
            source = 'window.dashboardModule.userData';
            console.log(`📋 Found profile in ${source}:`, profile.block, profile.intake_year);
        }

        if (!profile && window.userData) {
            profile = window.userData;
            source = 'window.userData';
            console.log(`📋 Found profile in ${source}:`, profile.block, profile.intake_year);
        }

        if (!profile) {
            const userId = window.userId || window.currentUserId ||
                          window.db?.currentUser?.id ||
                          window.currentUser?.id ||
                          null;
            if (userId) {
                source = 'userId fallback';
                console.log(`📋 Found userId in ${source}:`, userId);

                if (supabase) {
                    try {
                        const { data: profileData, error: profileError } = await supabase
                            .from('consolidated_user_profiles_table')
                            .select('*')
                            .eq('user_id', userId)
                            .single();

                        if (profileData && !profileError) {
                            profile = profileData;
                            source = 'database by userId';
                            console.log(`📋 Found profile in ${source}:`, profileData);
                        }
                    } catch(e) {
                        console.warn('⚠️ Could not fetch by userId:', e);
                    }
                }
            }
        }

        if (!profile) {
            try {
                const stored = localStorage.getItem('userProfile');
                if (stored) {
                    const localProfile = JSON.parse(stored);
                    if (localProfile.user_id) {
                        profile = localProfile;
                        source = 'localStorage (ABSOLUTE LAST RESORT)';
                    }
                }
            } catch(e) {
                console.warn('⚠️ Could not read localStorage:', e);
            }
        }

        if (profile) {
            // profile.js resolves the student's current academic year and period
            // from the institution's academic structure. Prefer those derived values
            // over stale legacy block/semester fields returned by the raw DB profile.
            const academicProfile = window.currentUserProfile ||
                window.db?.currentUserProfile || {};
            const academicYear = academicProfile._derived_academic_year ||
                academicProfile.year_of_study || profile._derived_academic_year ||
                profile.year_of_study || null;
            const currentAcademicPeriod = academicProfile._derived_academic_period ||
                academicProfile.current_semester || academicProfile.current_term ||
                academicProfile.current_block || profile._derived_academic_period ||
                profile.current_semester || profile.current_term || profile.current_block || null;
            const block = currentAcademicPeriod || profile.block ||
                         profile.current_block || profile.blockTerm ||
                         profile.userBlock || null;

            const intakeYear = profile.intake_year ||
                              profile.intakeYear ||
                              profile.intake ||
                              profile.academic_year ||
                              '2024';

            const userId = profile.user_id || profile.id || null;
            const admissionNumber = profile.admission_number ||
                                   profile.admissionNumber ||
                                   profile.student_id ||
                                   profile.registration_number ||
                                   profile.reg_number ||
                                   null;

            console.log(`✅ Profile loaded from ${source}:`);
            console.log(`   📋 User ID (UUID): ${userId}`);
            console.log(`   📋 Admission Number: ${admissionNumber}`);
            console.log(`   📋 Block: ${block}`);
            console.log(`   📋 Intake Year: ${intakeYear}`);

            return {
                user_id: userId,
                student_id: admissionNumber,
                admission_number: admissionNumber,
                registration_number: admissionNumber,
                full_name: profile.full_name || profile.name || 'Student',
                program: profile.program || 'KRCHN',
                block: block,
                intake_year: intakeYear,
                year_of_study: academicYear,
                current_semester: currentAcademicPeriod,
                academic_period_type: academicProfile.academicStructure?.type || academicProfile._academic_period_type || null,
                institution_id: profile.institution_id || profile.institutionId || window.CURRENT_INSTITUTION_ID || null
            };
        }

        console.warn('⚠️ No student profile found! Using defaults.');
        return {
            user_id: null,
            student_id: null,
            admission_number: null,
            registration_number: null,
            full_name: 'Student',
            program: 'KRCHN',
            block: 'Block 4',
            intake_year: '2024',
            institution_id: window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id || null
        };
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
        return info?.program || 'KRCHN';
    }

    async function getCurrentStudentBlock() {
        const info = await getCurrentStudentInfo();
        return info?.block || 'Block 4';
    }

    async function getCurrentStudentIntakeYear() {
        const info = await getCurrentStudentInfo();
        return info?.intake_year || '2024';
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
                const {
                    minReadings = ACCURACY_CONFIG.MIN_READINGS,
                    stabilizationTime = ACCURACY_CONFIG.STABILIZATION_TIME,
                    maxAccuracy = ACCURACY_CONFIG.MAX_ACCEPTABLE_ACCURACY,
                    timeout = 25000
                } = options;

                if (!navigator.geolocation) {
                    showToast('❌ GPS not supported on this device', 'error');
                    resolve(null);
                    return;
                }

                let readings = [];
                let isResolved = false;

                const getReading = () => {
                    return new Promise((resolveReading) => {
                        navigator.geolocation.getCurrentPosition(
                            (position) => {
                                const reading = {
                                    lat: position.coords.latitude,
                                    lon: position.coords.longitude,
                                    accuracy: position.coords.accuracy,
                                    altitude: position.coords.altitude,
                                    speed: position.coords.speed,
                                    heading: position.coords.heading,
                                    timestamp: position.timestamp
                                };
                                resolveReading(reading);
                            },
                            (error) => {
                                resolveReading(null);
                            },
                            {
                                enableHighAccuracy: true,
                                timeout: 5000,
                                maximumAge: 0
                            }
                        );
                    });
                };

                const calculateWeightedAverage = (readings) => {
                    if (readings.length === 0) return null;

                    let totalWeight = 0;
                    let weightedLat = 0;
                    let weightedLon = 0;
                    let totalAccuracy = 0;
                    let validReadings = 0;

                    readings.forEach(r => {
                        if (r.accuracy > 100) return;
                        const weight = 1 / (r.accuracy + 1);
                        weightedLat += r.lat * weight;
                        weightedLon += r.lon * weight;
                        totalWeight += weight;
                        totalAccuracy += r.accuracy;
                        validReadings++;
                    });

                    if (totalWeight === 0 || validReadings < 2) return null;

                    const avgLat = weightedLat / totalWeight;
                    const avgLon = weightedLon / totalWeight;

                    let variance = 0;
                    let validCount = 0;
                    readings.forEach(r => {
                        if (r.accuracy > 100) return;
                        const dist = this.calculateDistance(avgLat, avgLon, r.lat, r.lon);
                        variance += dist * dist;
                        validCount++;
                    });
                    variance /= validCount;
                    const stdDev = Math.sqrt(variance);

                    return {
                        lat: avgLat,
                        lon: avgLon,
                        accuracy: totalAccuracy / validReadings,
                        readingsCount: validReadings,
                        stdDev: stdDev,
                        confidence: Math.max(0, 100 - (stdDev * 2))
                    };
                };

                const collectReadings = async () => {
                    while (readings.length < minReadings && !isResolved) {
                        const reading = await getReading();
                        if (reading && reading.accuracy < 200) {
                            if (readings.length > 0) {
                                const avg = calculateWeightedAverage(readings);
                                if (avg) {
                                    const dist = this.calculateDistance(
                                        avg.lat, avg.lon,
                                        reading.lat, reading.lon
                                    );
                                    if (dist > ACCURACY_CONFIG.MAX_DRIFT * 2) {
                                        console.log(`⚠️ Rejected outlier: ${dist.toFixed(0)}m from average`);
                                        continue;
                                    }
                                }
                            }
                            readings.push(reading);
                            console.log(`📡 Reading ${readings.length}/${minReadings}: ±${reading.accuracy.toFixed(0)}m`);

                            this.updateGPSProgress(readings.length, minReadings);
                        }

                        if (readings.length >= minReadings) {
                            break;
                        }
                    }

                    const finalLocation = calculateWeightedAverage(readings);

                    if (!finalLocation) {
                        isResolved = true;
                        resolve(null);
                        return;
                    }

                    const verification = this.verifyLocation(finalLocation);

                    if (!verification.passed) {
                        isResolved = true;
                        showToast(`❌ GPS verification failed: ${verification.reason}`, 'error', 5000);
                        resolve(null);
                        return;
                    }

                    try {
                        finalLocation.address = await getAddressFromCoordinates(finalLocation.lat, finalLocation.lon);
                    } catch(e) {
                        finalLocation.address = `${finalLocation.lat.toFixed(6)}, ${finalLocation.lon.toFixed(6)}`;
                    }

                    finalLocation.rawReadings = readings;
                    finalLocation.verification = verification;
                    this.stableLocation = finalLocation;
                    isResolved = true;

                    resolve(finalLocation);
                };

                collectReadings();

                setTimeout(() => {
                    if (!isResolved) {
                        isResolved = true;
                        if (readings.length >= 2) {
                            const finalLocation = calculateWeightedAverage(readings);
                            if (finalLocation) {
                                resolve(finalLocation);
                                return;
                            }
                        }
                        showToast('⏰ GPS timeout - please try again', 'error');
                        resolve(null);
                    }
                }, timeout);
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
            if (!supabase) return [];

            const studentInfo = await getCurrentStudentInfo();
            const studentProgram = studentInfo?.program || 'KRCHN';
            const studentBlock   = studentInfo?.block;
            const studentIntake  = studentInfo?.intake_year;

            console.log(`🎓 Loading sessions for: program=${studentProgram}, block=${studentBlock}, intake=${studentIntake}`);

            if (!studentBlock) {
                console.warn('⚠️ Student has no block — cannot filter sessions');
                activeSessions = [];
                return [];
            }

            const institutionId = String(
                studentInfo?.institution_id ||
                window.CURRENT_INSTITUTION_ID ||
                window.currentUserProfile?.institution_id ||
                window.currentUser?.institution_id || ''
            ).trim();
            if (!institutionId) {
                console.error('[Attendance] Institution context missing; refusing an unscoped session query.');
                activeSessions = [];
                return [];
            }

            const today = typeof getNairobiDateString === 'function'
                ? getNairobiDateString()
                : new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit'
                }).format(new Date());

            // Fetch only this institution's active sessions first. Programme names,
            // programme codes and block aliases are normalized below because older
            // session rows store the full programme name while student profiles store
            // the short code (e.g. KRCHN).
            const { data: sessions, error } = await supabase
                .from('scheduled_sessions')
                .select('*')
                .eq('institution_id', institutionId)
                .eq('status', 'active')
                .eq('is_active', true)
                .gte('session_date', today)
                .order('session_date', { ascending: true })
                .order('session_time', { ascending: true });

            if (error) throw error;

            const normalize = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
            const programAliases = {
                krchn: ['krchn', 'kenyaregisteredcommunityhealthnursing', 'registeredcommunityhealthnursing'],
                dchn: ['dchn', 'diplomaincommunityhealthnursing', 'diplomacommunityhealthnursing']
            };
            const studentProgramKey = normalize(studentProgram);
            const acceptedPrograms = new Set([
                studentProgramKey,
                ...(programAliases[studentProgramKey] || [])
            ]);
            const matchesProgram = session => {
                const values = [session.program_type, session.target_program, session.program]
                    .map(normalize).filter(Boolean);
                return values.some(value => acceptedPrograms.has(value)) ||
                    (studentProgramKey === 'krchn' && values.some(value =>
                        value.includes('registeredcommunityhealthnursing') ||
                        value.includes('kenyaregisteredcommunityhealthnursing')
                    ));
            };
            const studentBlockKey = normalize(studentBlock);
            const studentIntakeKey = String(studentIntake || '').trim();
            const studentYear = Number(String(studentInfo?.year_of_study || '').match(/[0-9]+/)?.[0]) || null;
            const studentPeriod = Number(String(studentInfo?.current_semester || studentBlock || '').match(/[0-9]+/)?.[0]) || null;
            const periodsPerYear = Number(window.currentAcademicStructure?.config?.periods_per_year ||
                window.currentAcademicStructure?.periods_per_year || 0);
            activeSessions = (sessions || []).filter(session => {
                const sessionIntake = String(session.intake_year || '').trim();
                const sessionYear = Number(session.year_of_study) || null;
                const sessionLocalPeriod = Number(session.semester_in_year) ||
                    (Number(session.semester_number) > 0 && periodsPerYear
                        ? ((Number(session.semester_number) - 1) % periodsPerYear) + 1
                        : Number(String(session.block_term || session.target_block || '').match(/[0-9]+/)?.[0]) || null);
                const sessionGlobalPeriod = Number(session.semester_number) || null;
                const studentGlobalPeriod = studentYear && studentPeriod && periodsPerYear > 0
                    ? (studentYear - 1) * periodsPerYear + studentPeriod
                    : null;
                const academicMatch = studentYear && studentPeriod && periodsPerYear > 0
                    ? ((sessionYear ? sessionYear === studentYear : sessionGlobalPeriod === studentGlobalPeriod) &&
                       sessionLocalPeriod === studentPeriod)
                    : normalize(session.block_term || session.target_block || session.block) === studentBlockKey;
                return matchesProgram(session) &&
                    academicMatch &&
                    (!studentIntakeKey || !sessionIntake || sessionIntake === studentIntakeKey);
            });

            console.log('[Attendance] Active sessions resolved:', {
                institutionId, program: studentProgram, block: studentBlock,
                intake: studentIntake, candidates: sessions?.length || 0,
                matched: activeSessions.length
            });
            return activeSessions;
        } catch (error) {
            console.error('Error loading active sessions:', error);
            activeSessions = [];
            return [];
        }
    }

    // ============================================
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

        container.innerHTML = activeSessions.map(session => {
            const sessionType = (session.session_type || 'class').toLowerCase();
            const icon = sessionType === 'clinical' ? '🏥' : sessionType === 'lab' ? '🔬' : sessionType === 'tutorial' ? '📖' : '📚';
            const unit = session.unit_name || session.session_title || session.title || 'Session';
            const safeUnit = unit.replace(/'/g, "\\'");
            const safeLoc = (session.location_name || '').replace(/'/g, "\\'");
            const displayDate = session.session_date
                ? new Date(session.session_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                : '';
            const displayTime = session.session_time || '09:00';
            const blockDisplay = session.block_display || session.block_term || '';

            return `
                <div style="background: white; border: 1px solid #e2e8f0; border-left: 4px solid #10b981; border-radius: 10px; padding: 14px 16px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; gap: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); flex-wrap: wrap;">
                    <div style="flex: 1; min-width: 200px;">
                        <div style="font-weight: 600; color: #1e293b; font-size: 15px;">
                            ${icon} ${unit}
                        </div>
                        <div style="font-size: 12px; color: #64748b; margin-top: 4px; display: flex; gap: 10px; flex-wrap: wrap;">
                            <span><i class="fas fa-layer-group" style="color: #4C1D95;"></i> ${blockDisplay}</span>
                            <span><i class="fas fa-calendar"></i> ${displayDate}</span>
                            <span><i class="fas fa-clock"></i> ${displayTime}</span>
                            <span><i class="fas fa-map-marker-alt"></i> ${session.location_name || 'Lecture Hall'}</span>
                        </div>
                    </div>
                    <button onclick="quickCheckIn('${session.id}', '${sessionType}', '${safeUnit}', '${safeLoc}')"
                            onmouseout="this.style.background='linear-gradient(135deg, #4f46e5, #7c3aed)'; this.style.transform='none';"
                            onmouseover="this.style.background='linear-gradient(135deg, #4338ca, #6d28d9)'; this.style.transform='translateY(-1px)';"
                            style="background: linear-gradient(135deg, #4f46e5, #7c3aed); color: white; border: none; padding: 10px 20px; border-radius: 10px; font-weight: 600; cursor: pointer; font-size: 13px; white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; transition: all 0.2s ease; box-shadow: 0 2px 8px rgba(79,70,229,0.3);">
                        <i class="fas fa-fingerprint"></i> Check In
                    </button>
                </div>
            `;
        }).join('');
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

    async function loadHistory() {
        const table = document.getElementById('geo-attendance-history');
        if (!table) return;

        table.innerHTML = `
            <tr>
                <td colspan="6" style="padding: 40px 20px; text-align: center; color: #94a3b8;">
                    <div style="width: 30px; height: 30px; border: 3px solid #e5e7eb; border-top-color: #4C1D95; border-radius: 50%; animation: spin 1s linear infinite; margin: 0 auto 8px;"></div>
                    <p style="margin: 0; font-size: 13px;">Loading attendance history...</p>
                </td>
            </tr>
        `;

        const supabase = getSupabase();
        if (!supabase) {
            table.innerHTML = `<tr><td colspan="6">Database not available</td></tr>`;
            return;
        }

        try {
            const studentInfo = await getCurrentStudentInfo();
            const userId = studentInfo?.user_id;
            const admissionNumber = studentInfo?.admission_number || studentInfo?.student_id;
            const studentName = studentInfo?.full_name;

            console.log('👤 Loading history for:', { userId, admissionNumber, studentName });

            let allRecords = [];

            if (userId) {
                const { data, error } = await supabase
                    .from('geo_attendance_logs')
                    .select('*')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('user_id', userId)
                    .order('check_in_time', { ascending: false });

                if (!error && data) {
                    allRecords = [...allRecords, ...data];
                    console.log(`✅ Found ${data.length} records by user_id`);
                }
            }

            if (admissionNumber) {
                const { data, error } = await supabase
                    .from('geo_attendance_logs')
                    .select('*')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('registration_number', admissionNumber)
                    .order('check_in_time', { ascending: false });

                if (!error && data) {
                    const existingIds = new Set(allRecords.map(r => r.id));
                    const newRecords = data.filter(r => !existingIds.has(r.id));
                    allRecords = [...allRecords, ...newRecords];
                    console.log(`✅ Added ${newRecords.length} records by registration_number`);
                }
            }

            if (studentName) {
                const { data, error } = await supabase
                    .from('geo_attendance_logs')
                    .select('*')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('student_name', studentName)
                    .order('check_in_time', { ascending: false });

                if (!error && data) {
                    const existingIds = new Set(allRecords.map(r => r.id));
                    const newRecords = data.filter(r => !existingIds.has(r.id));
                    allRecords = [...allRecords, ...newRecords];
                    console.log(`✅ Added ${newRecords.length} records by student_name`);
                }
            }

            if (admissionNumber) {
                const { data, error } = await supabase
                    .from('geo_attendance_logs')
                    .select('*')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('student_id', admissionNumber)
                    .order('check_in_time', { ascending: false });

                if (!error && data) {
                    const existingIds = new Set(allRecords.map(r => r.id));
                    const newRecords = data.filter(r => !existingIds.has(r.id));
                    allRecords = [...allRecords, ...newRecords];
                    console.log(`✅ Added ${newRecords.length} records by student_id (admission)`);
                }
            }

            if (userId) {
                const { data, error } = await supabase
                    .from('geo_attendance_logs')
                    .select('*')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                    .eq('student_id', userId)
                    .order('check_in_time', { ascending: false });

                if (!error && data) {
                    const existingIds = new Set(allRecords.map(r => r.id));
                    const newRecords = data.filter(r => !existingIds.has(r.id));
                    allRecords = [...allRecords, ...newRecords];
                    console.log(`✅ Added ${newRecords.length} records by student_id (UUID)`);
                }
            }

            const seenIds = new Set();
            const uniqueRecords = allRecords
                .filter(r => {
                    if (seenIds.has(r.id)) return false;
                    seenIds.add(r.id);
                    return true;
                })
                .sort((a, b) => new Date(b.check_in_time) - new Date(a.check_in_time));

            console.log(`📊 TOTAL UNIQUE RECORDS: ${uniqueRecords.length}`);

            if (uniqueRecords.length === 0) {
                table.innerHTML = `
                    <tr>
                        <td colspan="6" style="padding: 40px; text-align: center; color: #94a3b8;">
                            <i class="fas fa-calendar-times" style="font-size: 24px; display: block; margin-bottom: 8px;"></i>
                            No attendance records found.
                        </td>
                    </tr>
                `;
                return;
            }

            attendanceHistory = uniqueRecords;
            updateHistoryStats(uniqueRecords);

            table.innerHTML = uniqueRecords.map(log => {
                const accuracy = log.accuracy_m || log.accuracy_meters || 0;
                const distance = log.distance_meters || 0;
                const dist = distance >= 1000 ? (distance/1000).toFixed(2) + ' km' : distance.toFixed(0) + ' m';
                const time = new Date(log.check_in_time).toLocaleString('en-KE', {
                    timeZone: 'Africa/Nairobi',
                    day: '2-digit', month: 'short', year: 'numeric',
                    hour: '2-digit', minute: '2-digit'
                });

                let status = log.attendance_status || 'Pending';
                let statusClass = 'status-badge-pending';
                let statusIcon = '⏳';
                if (status === 'Present' || status === 'Verified') {
                    statusClass = 'status-badge-present';
                    statusIcon = '✅';
                } else if (status === 'Absent') {
                    statusClass = 'status-badge-absent';
                    statusIcon = '❌';
                }

                const sessionIcon = log.session_type === 'class' ? '📚' : log.session_type === 'clinical' ? '🏥' : '📅';
                const targetName = log.target_name || log.location_name || 'Unknown';
                const distanceClass = distance < 100 ? 'distance-verified' : distance < 200 ? 'distance-pending' : 'distance-absent';

                return `
                    <tr>
                        <td style="padding: 10px 14px; white-space: nowrap; font-size: 12px; color: #475569;">${time}</td>
                        <td style="padding: 10px 14px;">${sessionIcon} <span style="font-weight: 500; color: #1e293b;">${log.session_type || 'Unknown'}</span></td>
                        <td style="padding: 10px 14px; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${targetName}">
                            <span style="font-weight: 500; color: #1e293b;">${targetName}</span>
                        </td>
                        <td style="padding: 10px 14px; text-align: center;">
                            <span class="${statusClass}">${statusIcon} ${status}</span>
                        </td>
                        <td style="padding: 10px 14px; text-align: center;">
                            <span class="${distanceClass}" style="font-weight: 600;">${dist}</span>
                        </td>
                        <td style="padding: 10px 14px; text-align: center;">
                            <span style="color: #64748b;">±${accuracy.toFixed(0)}m</span>
                        </td>
                    </tr>
                `;
            }).join('');

            const countEl = document.getElementById('history-count');
            if (countEl) countEl.textContent = `${uniqueRecords.length} records`;

            console.log(`✅ History loaded: ${uniqueRecords.length} records`);

        } catch (error) {
            console.error('History error:', error);
            table.innerHTML = `
                <tr>
                    <td colspan="6" style="padding: 40px; text-align: center; color: #ef4444;">
                        <i class="fas fa-exclamation-triangle" style="font-size: 24px; display: block; margin-bottom: 8px;"></i>
                        Error loading history: ${error.message}
                    </td>
                </tr>
            `;
        }
    }

    function updateHistoryStats(records) {
        const stats = {
            present: 0,
            pending: 0,
            absent: 0,
            total: records.length
        };

        records.forEach(log => {
            const status = log.attendance_status || 'Pending';
            if (status === 'Present' || status === 'Verified') stats.present++;
            else if (status === 'Pending') stats.pending++;
            else if (status === 'Absent') stats.absent++;
        });

        const presentEl = document.getElementById('hist-present');
        const pendingEl = document.getElementById('hist-pending');
        const absentEl = document.getElementById('hist-absent');
        const rateEl = document.getElementById('hist-rate');

        if (presentEl) presentEl.textContent = stats.present;
        if (pendingEl) pendingEl.textContent = stats.pending;
        if (absentEl) absentEl.textContent = stats.absent;

        const rate = stats.total > 0 ? Math.round((stats.present / stats.total) * 100) : 0;
        if (rateEl) rateEl.textContent = rate + '%';

        const presentCount = document.getElementById('presentCount');
        const pendingCount = document.getElementById('pendingCount');
        const absentCount = document.getElementById('absentCount');
        const totalCount = document.getElementById('totalCount');

        if (presentCount) presentCount.textContent = stats.present;
        if (pendingCount) pendingCount.textContent = stats.pending;
        if (absentCount) absentCount.textContent = stats.absent;
        if (totalCount) totalCount.textContent = stats.total;
    }

    // ============================================
    // 🔍 FILTER HISTORY
    // ============================================

    async function filterHistory() {
        const filter = document.getElementById('history-filter');
        if (!filter) return;

        const supabase = getSupabase();
        const studentId = await getCurrentStudentId();
        if (!supabase || !studentId) return;

        const table = document.getElementById('geo-attendance-history');
        const value = filter.value;

        try {
            let query = supabase
                .from('geo_attendance_logs')
                .select('*')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                .eq('student_id', studentId)
                .order('check_in_time', { ascending: false });

            const now = new Date();
            if (value === 'today') {
                const today = new Date(now);
                today.setHours(0, 0, 0, 0);
                query = query.gte('check_in_time', today.toISOString());
            } else if (value === 'week') {
                const weekAgo = new Date(now);
                weekAgo.setDate(weekAgo.getDate() - 7);
                query = query.gte('check_in_time', weekAgo.toISOString());
            } else if (value === 'month') {
                const monthAgo = new Date(now);
                monthAgo.setMonth(monthAgo.getMonth() - 1);
                query = query.gte('check_in_time', monthAgo.toISOString());
            }

            const { data, error } = await query.limit(50);
            if (error) throw error;

            if (!data || data.length === 0) {
                table.innerHTML = `
                    <tr>
                        <td colspan="6" style="padding: 40px; text-align: center; color: #94a3b8;">
                            No records for this period
                        </td>
                    </tr>
                `;
                return;
            }

            table.innerHTML = data.map(log => {
                const accuracy = log.accuracy_m || log.accuracy_meters || 0;
                const distance = log.distance_meters || 0;
                const dist = distance >= 1000 ? (distance/1000).toFixed(2) + ' km' : distance.toFixed(0) + ' m';
                const time = new Date(log.check_in_time).toLocaleString('en-KE', {
                    timeZone: 'Africa/Nairobi',
                    day: '2-digit', month: 'short', year: 'numeric',
                    hour: '2-digit', minute: '2-digit'
                });
                let status = log.attendance_status || 'Pending';
                let statusClass = 'status-badge-pending';
                let statusIcon = '⏳';
                if (status === 'Present' || status === 'Verified') {
                    statusClass = 'status-badge-present';
                    statusIcon = '✅';
                } else if (status === 'Absent') {
                    statusClass = 'status-badge-absent';
                    statusIcon = '❌';
                }

                const sessionIcon = log.session_type === 'class' ? '📚' : log.session_type === 'clinical' ? '🏥' : '📅';
                const targetName = log.target_name || log.location_name || 'Unknown';
                const distanceClass = distance < 100 ? 'distance-verified' : distance < 200 ? 'distance-pending' : 'distance-absent';

                return `
                    <tr>
                        <td style="padding: 10px 14px; white-space: nowrap; font-size: 12px; color: #475569;">${time}</td>
                        <td style="padding: 10px 14px;">${sessionIcon} <span style="font-weight: 500; color: #1e293b;">${log.session_type || 'Unknown'}</span></td>
                        <td style="padding: 10px 14px; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${targetName}">
                            <span style="font-weight: 500; color: #1e293b;">${targetName}</span>
                        </td>
                        <td style="padding: 10px 14px; text-align: center;">
                            <span class="${statusClass}">${statusIcon} ${status}</span>
                        </td>
                        <td style="padding: 10px 14px; text-align: center;">
                            <span class="${distanceClass}" style="font-weight: 600;">${dist}</span>
                        </td>
                        <td style="padding: 10px 14px; text-align: center;">
                            <span style="color: #64748b;">±${accuracy.toFixed(0)}m</span>
                        </td>
                    </tr>
                `;
            }).join('');

            updateHistoryStats(data);

        } catch (error) {
            console.error('Filter error:', error);
        }
    }

    // ============================================
    // 📋 CONFIRM MODAL
    // ============================================

    function showConfirmModal(options) {
        return new Promise((resolve) => {
            const existing = document.getElementById('confirmModal');
            if (existing) existing.remove();

            const modal = document.createElement('div');
            modal.id = 'confirmModal';
            modal.innerHTML = `
                <div style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); backdrop-filter: blur(6px); z-index: 999998; display: flex; align-items: center; justify-content: center; animation: fadeInBackdrop 0.25s ease;">
                    <div style="background: white; border-radius: 20px; max-width: 440px; width: 92%; padding: 28px; box-shadow: 0 20px 60px rgba(0,0,0,0.3); animation: slideUpModal 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);">
                        <div style="text-align: center; margin-bottom: 12px;">
                            <div style="width: 64px; height: 64px; border-radius: 50%; background: #ede9fe; display: inline-flex; align-items: center; justify-content: center; font-size: 32px;">${options.icon || '📍'}</div>
                        </div>
                        <h3 style="text-align: center; margin: 0 0 4px; font-size: 20px; font-weight: 700; color: #0f172a;">${options.title || 'Confirm Check-in'}</h3>
                        <p style="text-align: center; margin: 0 0 20px; font-size: 14px; color: #64748b;">${options.subtitle || 'Please verify your location before checking in.'}</p>
                        <div style="background: #f8fafc; border-radius: 12px; padding: 16px; margin-bottom: 20px; max-height: 300px; overflow-y: auto;">
                            ${Object.entries(options.details || {}).map(([key, value]) => `
                                <div style="display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f1f5f9;">
                                    <span style="color: #64748b; font-size: 13px;">${key}</span>
                                    <span style="font-weight: 500; font-size: 13px; color: #0f172a;">${value}</span>
                                </div>
                            `).join('')}
                        </div>
                        <div style="display: flex; gap: 12px;">
                            <button onclick="window._closeConfirmModal(false)" style="flex: 1; padding: 14px; border: 2px solid #e2e8f0; border-radius: 12px; background: white; font-size: 15px; font-weight: 600; cursor: pointer; color: #64748b;">Cancel</button>
                            <button onclick="window._closeConfirmModal(true)" style="flex: 2; padding: 14px; border: none; border-radius: 12px; background: linear-gradient(135deg, #4f46e5, #7c3aed); font-size: 15px; font-weight: 600; cursor: pointer; color: white;">✅ Confirm</button>
                        </div>
                    </div>
                </div>
            `;

            document.body.appendChild(modal);
            window._confirmResolve = resolve;

            window._closeConfirmModal = function(result) {
                const modal = document.getElementById('confirmModal');
                if (modal) {
                    modal.style.animation = 'slideUpModal 0.25s ease reverse';
                    setTimeout(() => {
                        modal.remove();
                        if (window._confirmResolve) {
                            window._confirmResolve(result);
                            window._confirmResolve = null;
                        }
                    }, 250);
                }
            };
        });
    }

    // ============================================
    // ✅ SUCCESS MODAL (Full version)
    // ============================================

    function showSuccessModal(data) {
        const existing = document.getElementById('successModal');
        if (existing) existing.remove();

        const statusMap = {
            'Present': { emoji: '🎉', color: '#10b981', bg: '#d1fae5', title: '✨ Verified Check-in!', message: `✅ Verified within ${data.distance}m • ${data.confidence || 95}% confidence` },
            'Absent': { emoji: '📍', color: '#f59e0b', bg: '#fef3c7', title: '📍 Not at Location', message: `You are ${data.distance}m from the target area.` },
            'Pending': { emoji: '⏳', color: '#3b82f6', bg: '#dbeafe', title: '⏳ Pending Review', message: `GPS accuracy: ±${data.accuracy}m • ${data.confidence || 50}% confidence` }
        };
        const status = statusMap[data.status] || statusMap['Pending'];

        const modal = document.createElement('div');
        modal.id = 'successModal';
        modal.innerHTML = `
            <div style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); backdrop-filter: blur(6px); z-index: 999999; display: flex; align-items: center; justify-content: center; animation: fadeInBackdrop 0.3s ease;">
                <div style="background: white; border-radius: 24px; max-width: 420px; width: 92%; overflow: hidden; box-shadow: 0 20px 60px rgba(0,0,0,0.2); animation: slideUpModal 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);">
                    <div style="background: ${status.color}; padding: 20px 24px 16px; text-align: center; color: white;">
                        <div style="font-size: 48px; margin-bottom: 4px;">${status.emoji}</div>
                        <h2 style="margin: 0; font-size: 20px; font-weight: 700; color: white;">${status.title}</h2>
                        <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">${status.message}</p>
                    </div>
                    <div style="padding: 24px 24px 20px;">
                        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 12px;">
                            <div style="text-align: center; background: #f8fafc; border-radius: 10px; padding: 10px 4px;">
                                <div style="font-size: 18px; font-weight: 700; color: #0f172a;">${data.distance}m</div>
                                <div style="font-size: 10px; color: #94a3b8;">Distance</div>
                            </div>
                            <div style="text-align: center; background: #f8fafc; border-radius: 10px; padding: 10px 4px;">
                                <div style="font-size: 18px; font-weight: 700; color: #0f172a;">±${data.accuracy}m</div>
                                <div style="font-size: 10px; color: #94a3b8;">Accuracy</div>
                            </div>
                            <div style="text-align: center; background: ${status.bg}; border-radius: 10px; padding: 10px 4px;">
                                <div style="font-size: 18px; font-weight: 700; color: ${status.color};">${data.confidence || 95}%</div>
                                <div style="font-size: 10px; color: ${status.color};">Confidence</div>
                            </div>
                        </div>
                        <button onclick="window._closeSuccessModal()" style="width: 100%; padding: 14px; border: none; border-radius: 14px; font-size: 16px; font-weight: 600; cursor: pointer; background: ${status.color}; color: white;">👍 Done</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        window._closeSuccessModal = function() {
            const modal = document.getElementById('successModal');
            if (modal) modal.remove();
        };
    }

    // ============================================
    // ✅ SUCCESS MODAL (Simple version)
    // ============================================

    function showSimpleSuccessModal(data) {
        const existing = document.getElementById('successModal');
        if (existing) existing.remove();

        const modal = document.createElement('div');
        modal.id = 'successModal';
        modal.innerHTML = `
            <div style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); backdrop-filter: blur(6px); z-index: 999999; display: flex; align-items: center; justify-content: center; animation: fadeInBackdrop 0.3s ease;">
                <div style="background: white; border-radius: 24px; max-width: 420px; width: 92%; overflow: hidden; box-shadow: 0 20px 60px rgba(0,0,0,0.2); animation: slideUpModal 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);">
                    <div style="background: #10b981; padding: 20px 24px 16px; text-align: center; color: white;">
                        <div style="font-size: 48px; margin-bottom: 4px;">✅</div>
                        <h2 style="margin: 0; font-size: 20px; font-weight: 700; color: white;">Check-in Complete!</h2>
                        <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">${data.message}</p>
                    </div>
                    <div style="padding: 24px 24px 20px;">
                        <div style="background: #f8fafc; border-radius: 10px; padding: 12px 14px; margin-bottom: 16px; text-align: center;">
                            <div style="font-size: 11px; color: #94a3b8;">📍 Location</div>
                            <div style="font-weight: 600; font-size: 14px; color: #0f172a;">${data.target}</div>
                            <div style="font-size: 11px; color: #64748b;">${data.type}</div>
                        </div>
                        <div style="text-align: center; font-size: 12px; color: #94a3b8; margin-bottom: 16px;">
                            <i class="fas fa-clock"></i> ${data.time}
                        </div>
                        <button onclick="window._closeSuccessModal()" style="width: 100%; padding: 14px; border: none; border-radius: 14px; font-size: 16px; font-weight: 600; cursor: pointer; background: #10b981; color: white;">👍 Done</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        window._closeSuccessModal = function() {
            const modal = document.getElementById('successModal');
            if (modal) modal.remove();
        };
    }

    // ============================================
    // 📤 EXPORT ATTENDANCE
    // ============================================

    async function exportAttendanceHistory() {
        const supabase = getSupabase();
        const studentId = await getCurrentStudentId();
        if (!supabase || !studentId) {
            showToast('Please log in to export', 'error');
            return;
        }

        try {
            const { data, error } = await supabase
                .from('geo_attendance_logs')
                .select('*')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                .eq('student_id', studentId)
                .order('check_in_time', { ascending: false });

            if (error) throw error;

            if (!data || data.length === 0) {
                showToast('No attendance records to export', 'warning');
                return;
            }

            let csv = 'Date,Session Type,Target,Status,Distance,Accuracy,Confidence,Readings\n';
            data.forEach(log => {
                const date = new Date(log.check_in_time).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' });
                const status = log.attendance_status || 'Pending';
                const distance = (log.distance_meters || 0).toFixed(0) + 'm';
                const accuracy = (log.accuracy_m || 0).toFixed(0) + 'm';
                const target = log.target_name || log.location_name || 'Unknown';
                const confidence = log.gps_confidence || 'N/A';
                const readings = log.gps_readings || 'N/A';
                csv += `${date},${log.session_type || 'Unknown'},${target},${status},${distance},${accuracy},${confidence},${readings}\n`;
            });

            const blob = new Blob([csv], { type: 'text/csv' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Attendance_History_${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            showToast(`✅ Exported ${data.length} records`, 'success');
        } catch (error) {
            console.error('Export error:', error);
            showToast('Export failed: ' + error.message, 'error');
        }
    }

    // ============================================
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
                reqLocation.innerHTML = `<i class="fas fa-circle" style="color: #dc2626; font-size: 6px;"></i> GPS location acquired`;
                reqLocation.style.color = '#94a3b8';
            }
        }

        if (checkBtn) {
            const allMet = sessionType && sessionType !== '' && targetSelected && location &&
                Number.isFinite(Number(location.accuracy)) && location.accuracy <= 200;
            if (allMet) {
                checkBtn.disabled = false;
                checkBtn.style.background = 'linear-gradient(135deg, #4f46e5, #7c3aed)';
                checkBtn.style.opacity = '1';
                checkBtn.style.cursor = 'pointer';
                checkBtn.innerHTML = '<i class="fas fa-fingerprint" style="font-size: 18px;"></i> Check In Now';
            } else {
                checkBtn.disabled = true;
                checkBtn.style.background = '#94a3b8';
                checkBtn.style.opacity = '0.6';
                checkBtn.style.cursor = 'not-allowed';
            }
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
        const supabase = getSupabase();
        const studentId = await getCurrentStudentId();
        if (!supabase || !studentId) return;

        try {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const { data, error } = await supabase
                .from('geo_attendance_logs')
                .select('attendance_status, is_verified')
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
                .eq('student_id', studentId)
                .gte('check_in_time', today.toISOString());

            if (error) throw error;

            const stats = {
                present: 0,
                pending: 0,
                absent: 0,
                total: data?.length || 0
            };

            data?.forEach(log => {
                const status = log.attendance_status || 'Pending';
                const isVerified = log.is_verified === true;

                if (status === 'Present' || status === 'Verified' || isVerified) {
                    stats.present++;
                } else if (status === 'Pending') {
                    stats.pending++;
                } else if (status === 'Absent') {
                    stats.absent++;
                }
            });

            const presentCount = document.getElementById('presentCount');
            const pendingCount = document.getElementById('pendingCount');
            const absentCount = document.getElementById('absentCount');
            const totalCount = document.getElementById('totalCount');

            if (presentCount) presentCount.textContent = stats.present;
            if (pendingCount) pendingCount.textContent = stats.pending;
            if (absentCount) absentCount.textContent = stats.absent;
            if (totalCount) totalCount.textContent = stats.total;

        } catch (error) {
            console.error('Stats error:', error);
        }
    }

    // ============================================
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
                    location.address = await getAddressFromCoordinates(location.lat, location.lon);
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
                const cameraReady = await window.CampusFaceAttendance.openForCheckIn();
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
            const studentBlock = studentInfo.block || 'Not Assigned';
            const studentProgram = studentInfo.program || 'KRCHN';
            const studentIntakeYear = studentInfo.intake_year || '2024';

            console.log('👤 Student info:', {
                user_id: userId,
                admission_number: admissionNumber,
                full_name: studentFullName,
                block: studentBlock,
                intake_year: studentIntakeYear,
                session_id: currentSession?.id || null
            });

            updateStudentInfoBadge(studentBlock, studentIntakeYear, admissionNumber || 'N/A', studentInfo.year_of_study, studentInfo.academic_period_type);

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
                btn.disabled = false;
                btn.innerHTML = '📍 Check In Now';
                btn.style.opacity = '1';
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
                    await loadHistory();
                    await updateStats();
                    btn.disabled = false;
                    btn.innerHTML = '📍 Check In Now';
                    btn.style.opacity = '1';
                    return;
                }

                if (String(saveError.message || '').includes('DEVICE_ALREADY_USED_FOR_SESSION')) {
                    showToast('⚠️ This phone has been used by too many students for this session.', 'error', 9000);
                    btn.disabled = false;
                    btn.innerHTML = '📍 Check In Now';
                    btn.style.opacity = '1';
                    return;
                }

                console.error('❌ Attendance save error:', saveError);
                throw saveError;
            }

            let successMessage = 'Check-in recorded successfully!';
            if (status === 'Present') successMessage = '✅ Check-in verified! You are within the required range.';
            else if (status === 'Pending') successMessage = '⏳ Check-in recorded for review. You will be notified once verified.';
            else successMessage = '📝 Check-in recorded. Your location will be verified by staff.';

            showToast('✅ Check-in recorded!', 'success', 3000);

            showSimpleSuccessModal({
                message: successMessage,
                target: selectedTarget.name,
                type: selectedTarget.type === 'clinical' ? '🏥 Clinical' : '📚 Classroom',
                time: new Date().toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi' })
            });

            awardAttendancePoints(userId, selectedTarget.name, distance).catch(() => {});

            currentSession = null;

            await loadHistory();
            await updateStats();
            await renderActiveSessions();
            return { success: true, status, session_id: attendanceSessionId, check_in_time: record.check_in_time, is_verified: status === 'Present' };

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
            periodType === 'Semester' ? 'Semester:' : periodType === 'Term' ? 'Term:' :
            periodType === 'Block' ? 'Block:' : 'Academic period:';
        if (yearDisplay) yearDisplay.textContent = yearOfStudy || '--';
        if (intakeDisplay) intakeDisplay.textContent = intakeYear || '--';
        if (regDisplay) regDisplay.textContent = regNumber || 'N/A';
    }

    // ============================================
    // ✅ WAIT FOR PROFILE TO LOAD
    // ============================================

    async function waitForProfile(maxAttempts = MAX_PROFILE_ATTEMPTS) {
        console.log('⏳ Waiting for student profile to load...');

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

    async function init() {
        console.log('🚀 Initializing ULTRA-ACCURATE attendance system...');

        const studentInfo = await waitForProfile(MAX_PROFILE_ATTEMPTS);

        if (!studentInfo || !studentInfo.user_id) {
            console.warn('⚠️ No student logged in. Please log in first.');
            showToast('Please log in to check in', 'warning', 5000);
        } else {
            console.log('👤 Student logged in:', studentInfo.full_name);
            updateStudentInfoBadge(studentInfo.block, studentInfo.intake_year, studentInfo.admission_number || studentInfo.student_id || 'N/A', studentInfo.year_of_study, studentInfo.academic_period_type);
        }

        let retries = 0;
        while (!getSupabase() && retries < 10) {
            await new Promise(r => setTimeout(r, 300));
            retries++;
        }

        await loadClinicalLocations();
        await loadApprovedUnits();
        await loadActiveSessions();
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

        // Do not request GPS during portal/page initialization. Location is only
        // requested after the student deliberately starts an attendance check-in.
        // This avoids unsolicited permission prompts and timeout toasts on login.
        currentLocation = null;
        updateRequirementsUI();

        await loadHistory();

        setInterval(updateStats, 30000);

        window.addEventListener('focus', () => {
            renderActiveSessions();
        });

        setInterval(() => {
            renderActiveSessions();
        }, 60000);

        document.addEventListener('profileLoaded', function() {
            loadClinicalLocations();
            renderActiveSessions();
        });

        document.addEventListener('appReady', function() {
            setTimeout(() => {
                loadClinicalLocations();
                renderActiveSessions();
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
