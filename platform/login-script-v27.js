// Remove any previously exposed Brevo key cached by older login versions.
try { sessionStorage.removeItem('brevo_api_key'); } catch (_) {}
 
// Detect the Android app launch context before completeLogin uses it.
// The native shell persists this marker because institution-code redirects may
// remove the original query string before the login page is loaded.
const androidAppLaunch = (() => {
    try {
        const params = new URLSearchParams(window.location.search);
        const cap = window.Capacitor;
        return params.get('source') === 'android-app' ||
            params.get('cn_android_app_mode') === '1' ||
            !!(cap && ((typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) ||
                (typeof cap.getPlatform === 'function' && cap.getPlatform() === 'android'))) ||
            localStorage.getItem('cn_android_app_mode') === '1' ||
            document.cookie.split(';').some(value => value.trim() === 'cn_android_app_mode=1');
    } catch (error) {
        console.warn('Android app launch detection unavailable:', error);
        return false;
    }
})();

// ============================================
// NCHSM SECURE LOGIN SYSTEM - ULTIMATE
// Version: 5.3 - HOD ROLE ROUTING / VERIFIED SESSION
// Copyright © 2026 Nakuru College of Health Sciences and Management
// ============================================

// ============================================
// 📊 GOOGLE ANALYTICS TRACKING FUNCTIONS
// ============================================

function trackGALogin(eventName) {
    try {
        if (typeof gtag !== 'undefined') {
            // Authentication telemetry is event-only: never send credentials,
            // email addresses, session details, or arbitrary error messages.
            gtag('event', eventName);
            console.log(`📊 GA Event: ${eventName}`);
        }
    } catch (error) {
        console.warn('⚠️ GA tracking error:', error);
    }
}

// ============================================
// ✅ VERSION CHECK - WITHOUT CLEARING SESSION
// ============================================
(function() {
    const VERSION = '6.0-campus-nexus';
    const storedVersion = localStorage.getItem('campus_nexus_login_version');
    
    if (storedVersion !== VERSION) {
        console.log('🔄 Version mismatch detected. Updating version...');
        console.log('   Current stored version:', storedVersion);
        console.log('   New version:', VERSION);
        
        // ✅ ONLY clear non-essential data
        // Keep user session data!
        const userProfile = localStorage.getItem('userProfile');
        const userId = localStorage.getItem('currentUserId');
        const sessionId = localStorage.getItem('session_id');
        const sessionExpires = localStorage.getItem('session_expires');
        const userEmail = localStorage.getItem('userEmail');
        
        // Clear old cache items (not session!)
        const itemsToRemove = [
            'campus_nexus_login_version',
            'csrf_token',
            'trusted_devices',
            'failedAttempts',
            'lastFailedTime',
            'brevo_api_key'
        ];
        
        itemsToRemove.forEach(item => {
            localStorage.removeItem(item);
            sessionStorage.removeItem(item);
        });
        
        // ✅ Restore important session data
        if (userProfile) localStorage.setItem('userProfile', userProfile);
        if (userId) localStorage.setItem('currentUserId', userId);
        if (sessionId) localStorage.setItem('session_id', sessionId);
        if (sessionExpires) localStorage.setItem('session_expires', sessionExpires);
        if (userEmail) localStorage.setItem('userEmail', userEmail);
        
        // This login now authenticates against Campus Nexus, not the legacy NCHSM project.
        // Remove only the old project's auth/session artifacts; preserve unrelated site data.
        try {
            Object.keys(localStorage).forEach(key => {
                if (/^sb-lwhtjozfsmbyihenfunw-/i.test(key)) localStorage.removeItem(key);
            });
            ['userProfile','currentUserId','session_id','session_expires','userEmail'].forEach(key => localStorage.removeItem(key));
            ['userProfile','currentUserId','pending_login_data'].forEach(key => sessionStorage.removeItem(key));
        } catch (cleanupError) { console.warn('Legacy login session cleanup skipped:', cleanupError); }

        // Set new version
        localStorage.setItem('campus_nexus_login_version', VERSION);
        
        console.log('✅ Version updated. Session data preserved.');
        console.log('   User ID preserved:', userId || 'None');
    } else {
        console.log('✅ Version check passed. Version:', VERSION);
    }
})();

// ============================================
// SESSION RESTORATION
// Do not treat cached localStorage profile data as an authenticated session.
// Existing sessions are verified against Supabase after the client is initialized.
// ============================================

// ============================================
// 🚀 HIDE .html EXTENSION IN URL
// ============================================
if (window.location.pathname.endsWith('.html')) {
    const cleanPath = window.location.pathname.replace(/\.html$/, '');
    // Keep institution routing context when normalizing legacy .html URLs.
    window.history.replaceState({}, '', cleanPath + window.location.search + window.location.hash);
}

// ============================================
// QUEUE SYSTEM - BYPASSED
// ============================================
const LoginQueue = {
    queue: [],
    active: 0,
    maxConcurrent: 999,
    
    async add(email, password) {
        return await NCHSMLogin.executeLogin(email, password);
    },
    
    process() { return; },
    executeWithTimeout() { return; },
    showStatus() { 
        const el = document.getElementById('queueStatus');
        if (el) el.style.display = 'none';
    }
};

// ============================================
// MAIN LOGIN SYSTEM - v5.1 WITH 2FA + GA
// ============================================
window.NCHSMLogin = {
    // ===== STATE =====
    state: {
        currentUser: null,
        isLoggingIn: false,
        failedAttempts: 0,
        lastFailedTime: null,
        trustedDevices: JSON.parse(localStorage.getItem('trusted_devices') || '{}'),
        sessionId: null,
        isInitialized: false,
        maxAttempts: 5
    },
    
    // ===== SECURITY CONFIG =====
    security: {
        maxFailedAttempts: 5,
        lockoutDuration: 15 * 60 * 1000,
        minPasswordLength: 8,
        maxEmailLength: 100,
        maxNameLength: 100,
        sessionTimeout: 24 * 60 * 60 * 1000,
        rateLimit: {
            enabled: true,
            maxRequests: 10,
            timeWindow: 60 * 1000
        },
        csrfProtection: true,
        enforce2FA: true
    },

    // ============================================
    // GOOGLE AUTH CONFIG
    // ============================================
    google: {
        clientId: '533086740527-agnvv38lfir1fpsu26dfr7obg21rq9uv.apps.googleusercontent.com',
        initialized: false,
        credential: null
    },

    // ============================================
    // BREVO CONFIGURATION
    // ============================================
    brevo: {
        apiKey: null,
        enabled: true,
        sender: {
            email: 'noreply@nchsm.co.ke',
            name: 'NCHSM ICT Support'
        },
        _initialized: false
    },
    
    // ===== RATE LIMITING =====
    rateLimit: {
        requests: [],
        blockedUntil: null
    },
    
    // ===== CSRF TOKEN =====
    csrfToken: null,
    
    // ===== SESSION MONITORING =====
    sessionCheckInterval: null,
    
    // ===== SUPABASE =====
    supabase: null,
    
    // ===== STAFF RECORDS =====
    staffRecords: [],

    // ============================================
    // INITIALIZATION - FIXED
    // ============================================
    init: function() {
        if (this.state.isInitialized) {
            console.log('⚠️ NCHSMLogin already initialized');
            return;
        }
        
        console.log('🚀 Initializing NCHSMLogin v5.2...');
        console.log('🛡️ Ultimate Security Edition + 2FA');
        console.log('🔐 Authenticator App Support Enabled');
        console.log('📊 Google Analytics Tracking Enabled');
        
        this.disableDeveloperTools();
        
        if (typeof feather !== 'undefined') {
            feather.replace();
        }
        
        // ============================================
        // FIXED: Initialize Supabase FIRST
        // ============================================
        this.initSupabase();
        
        // ============================================
        // THEN generate CSRF token (depends on DOM)
        // ============================================
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => {
                this.generateCSRFToken();
                this.addHoneypot();
            });
        } else {
            this.generateCSRFToken();
            this.addHoneypot();
        }
        
        // ============================================
        // Initialize everything else
        // ============================================
        this.checkTrustedDevice();
        this.initPasswordToggle();
        this.initLoginForm();
        this.initModals();
        this.initFocusManagement();
        this.initVirtualKeyboardHandler();
        this.clearURLParameters();
        this.startSessionMonitoring();
        this.initNetworkStatus();
        this.initOTPInputs();
        this.initRippleEffect();
        this.hideSkeletonLoader();
        this.initThemeToggle();
        this.initGoogleLogin();
        
        setTimeout(() => {
            this.update2FAButtonStatus();
        }, 1000);
        
        this.state.isInitialized = true;
        
        console.log('✅ NCHSMLogin v5.2 initialized');
        console.log('🔐 2FA enforcement: ENABLED');
        console.log(`🕐 ${new Date().toLocaleString()}`);
    },

    // ============================================
    // UPDATE 2FA BUTTON STATUS
    // ============================================
    update2FAButtonStatus: async function() {
        try {
            const userProfile = localStorage.getItem('userProfile');
            if (!userProfile) return;
            
            const profile = JSON.parse(userProfile);
            if (!profile.user_id) return;
            
            if (!this.supabase) return;
            
            const { data, error } = await this.supabase
                .from('consolidated_user_profiles_table')
                .select('two_factor_enabled')
                .eq('user_id', profile.user_id)
                .maybeSingle();
            
            if (error) return;
            
            const enableBtn = document.getElementById('enable2FABtn');
            if (enableBtn) {
                if (data?.two_factor_enabled) {
                    enableBtn.innerHTML = '✅ 2FA Enabled';
                    enableBtn.style.background = '#10b981';
                    enableBtn.disabled = true;
                    enableBtn.style.cursor = 'default';
                    enableBtn.style.opacity = '0.8';
                } else {
                    enableBtn.innerHTML = '🔐 Enable Two-Factor Authentication';
                    enableBtn.style.background = 'linear-gradient(135deg, #0A3D62, #1a5a7a)';
                    enableBtn.disabled = false;
                    enableBtn.style.cursor = 'pointer';
                    enableBtn.style.opacity = '1';
                }
            }
        } catch (e) {
            console.log('⚠️ Could not update 2FA button status');
        }
    },

    // ============================================
    // THEME TOGGLE
    // ============================================
    initThemeToggle: function() {
        const toggleBtn = document.getElementById('themeToggle');
        const themeIcon = document.getElementById('themeIcon');
        const themeLabel = document.getElementById('themeLabel');
        
        if (!toggleBtn) {
            console.warn('⚠️ Theme toggle button not found');
            return;
        }
        
        const savedTheme = localStorage.getItem('nchsm_theme') || 'light';
        this.applyTheme(savedTheme);
        
        toggleBtn.addEventListener('click', () => {
            const currentTheme = document.body.classList.contains('dark-theme') ? 'dark' : 'light';
            const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
            this.applyTheme(newTheme);
            localStorage.setItem('nchsm_theme', newTheme);
        });
    },
    
    applyTheme: function(theme) {
        const themeIcon = document.getElementById('themeIcon');
        const themeLabel = document.getElementById('themeLabel');
        
        if (theme === 'dark') {
            document.body.classList.add('dark-theme');
            document.body.classList.remove('light-theme');
            if (themeIcon) themeIcon.setAttribute('data-feather', 'moon');
            if (themeLabel) themeLabel.textContent = 'Dark';
        } else {
            document.body.classList.add('light-theme');
            document.body.classList.remove('dark-theme');
            if (themeIcon) themeIcon.setAttribute('data-feather', 'sun');
            if (themeLabel) themeLabel.textContent = 'Light';
        }
        
        if (typeof feather !== 'undefined') feather.replace();
    },

    // ============================================
    // 2FA FUNCTIONS - AUTHENTICATOR APP SUPPORT
    // ============================================
    
    check2FARequirement: async function(userId) {
        try {
            if (!this.supabase) return false;
            
            const { data, error } = await this.supabase
                .from('consolidated_user_profiles_table')
                .select('two_factor_enabled, two_factor_secret')
                .eq('user_id', userId)
                .single();
            
            if (error) {
                console.error('2FA check error:', error);
                return false;
            }
            
            return data?.two_factor_enabled && data?.two_factor_secret ? true : false;
        } catch (e) {
            return false;
        }
    },

    generate2FASecret: async function(userId) {
        try {
            if (!this.supabase) return null;
            
            if (typeof otplib === 'undefined') {
                const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
                let secret = '';
                for (let i = 0; i < 32; i++) {
                    secret += chars.charAt(Math.floor(Math.random() * chars.length));
                }
                
                await this.supabase
                    .from('consolidated_user_profiles_table')
                    .update({
                        two_factor_secret: secret,
                        two_factor_enabled: false,
                        updated_at: new Date().toISOString()
                    })
                    .eq('user_id', userId);
                
                return secret;
            }
            
            const secret = otplib.generateSecret();
            
            await this.supabase
                .from('consolidated_user_profiles_table')
                .update({
                    two_factor_secret: secret,
                    two_factor_enabled: false,
                    updated_at: new Date().toISOString()
                })
                .eq('user_id', userId);
            
            return secret;
        } catch (error) {
            console.error('Error generating 2FA secret:', error);
            return null;
        }
    },

    get2FASecret: async function(userId) {
        try {
            if (!this.supabase) return null;
            
            const { data, error } = await this.supabase
                .from('consolidated_user_profiles_table')
                .select('two_factor_secret, two_factor_enabled')
                .eq('user_id', userId)
                .single();
            
            if (error) throw error;
            return data;
        } catch (error) {
            console.error('Error getting 2FA secret:', error);
            return null;
        }
    },

    verifyTOTP: async function(secret, token) {
        try {
            if (typeof otplib === 'undefined' || typeof otplib.verify !== 'function') {
                console.error('OTPLib is unavailable or incompatible.');
                return false;
            }

            const result = await otplib.verify({ secret, token });
            return result === true || result?.valid === true;
        } catch (error) {
            console.error('Error verifying TOTP:', error);
            return false;
        }
    },

    show2FASetup: async function(userId, email) {
        try {
            let result = await this.get2FASecret(userId);
            let secret = result?.two_factor_secret;
            
            if (!secret) {
                secret = await this.generate2FASecret(userId);
                if (!secret) {
                    this.showError('Could not generate 2FA secret');
                    return;
                }
            }
            
            const appName = (document.documentElement.dataset.institutionName || 'Campus Nexus') + ' Portal';
            const otpauth = `otpauth://totp/${encodeURIComponent(appName)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(appName)}`;
            const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(otpauth)}`;
            
            const qrImage = document.getElementById('qrCodeImage');
            const secretKey = document.getElementById('secretKey');
            
            if (qrImage) qrImage.src = qrUrl;
            if (secretKey) {
                const formatted = secret.replace(/(.{4})/g, '$1 ').trim();
                secretKey.textContent = formatted;
            }
            
            this.openModal('twoFactorSetupModal');
            
            sessionStorage.setItem('2fa_setup_secret', secret);
            sessionStorage.setItem('2fa_setup_user', userId);
            
            trackGALogin('2fa_setup_started', {
                'event_category': 'Security',
                'user_id': userId
            });
            
        } catch (error) {
            console.error('Error showing 2FA setup:', error);
            this.showError('Error setting up 2FA');
        }
    },

    enable2FA: async function(userId, token) {
        try {
            if (!this.supabase) return false;
            
            const result = await this.get2FASecret(userId);
            if (!result || !result.two_factor_secret) {
                this.showError('No 2FA secret found');
                return false;
            }
            
            const isValid = await this.verifyTOTP(result.two_factor_secret, token);
            
            if (isValid) {
                await this.supabase
                    .from('consolidated_user_profiles_table')
                    .update({
                        two_factor_enabled: true,
                        two_factor_verified: true,
                        two_factor_setup_date: new Date().toISOString(),
                        updated_at: new Date().toISOString()
                    })
                    .eq('user_id', userId);
                
                trackGALogin('2fa_enabled', {
                    'event_category': 'Security',
                    'user_id': userId
                });
                
                this.showSuccess('✅ Two-factor authentication enabled!');
                this.closeModal('twoFactorSetupModal');
                
                setTimeout(() => {
                    this.update2FAButtonStatus();
                }, 500);
                
                return true;
            } else {
                this.showError('Invalid verification code. Please try again.');
                return false;
            }
        } catch (error) {
            console.error('Error enabling 2FA:', error);
            this.showError('Error enabling 2FA');
            return false;
        }
    },

    show2FAModal: function() {
        this.openModal('twoFactorModal');
        
        document.querySelectorAll('#twoFactorModal .otp-digit').forEach(input => {
            input.value = '';
        });
        const firstInput = document.querySelector('#twoFactorModal .otp-digit');
        if (firstInput) firstInput.focus();
        
        const verifyBtn = document.getElementById('verifyOTP');
        if (verifyBtn) {
            verifyBtn.onclick = () => this.handle2FAVerification();
        }
    },

    handle2FAVerification: async function() {
        const digits = document.querySelectorAll('#twoFactorModal .otp-digit');
        let code = '';
        digits.forEach(input => code += input.value);
        
        if (code.length !== 6) {
            this.showError('Please enter all 6 digits');
            return;
        }
        
        const pendingData = JSON.parse(sessionStorage.getItem('pending_login_data'));
        if (!pendingData) {
            this.showError('Login session expired. Please try again.');
            this.closeModal('twoFactorModal');
            return;
        }
        
        try {
            const result = await this.get2FASecret(pendingData.profile.user_id);
            if (!result || !result.two_factor_secret) {
                this.showError('2FA not set up for this account');
                return;
            }
            
            const isValid = await this.verifyTOTP(result.two_factor_secret, code);
            
            if (isValid) {
                trackGALogin('2fa_verified', {
                    'event_category': 'Security',
                    'user_id': pendingData.profile.user_id,
                    'success': true
                });
                
                this.closeModal('twoFactorModal');
                this.showSuccess('✅ 2FA verified successfully!');
                
                const secureToken = this.generateSecureToken();
                // Re-read the active session after 2FA verification; do not lose
                // the refresh token by passing only the profile into completeLogin.
                const { data: verifiedAuthState, error: verifiedAuthError } =
                    await this.supabase.auth.getSession();
                const verifiedSession = verifiedAuthState?.session?.refresh_token
                    ? verifiedAuthState.session
                    : pendingData.authSession;
                if (verifiedAuthError && !verifiedSession) {
                    throw new Error('Your verification succeeded, but the secure sign-in session is missing. Please sign in again.');
                }
                if (!verifiedSession?.refresh_token) {
                    throw new Error('Your verification succeeded, but the secure sign-in session is missing. Please sign in again.');
                }
                await this.completeLogin(
                    pendingData.profile,
                    secureToken,
                    pendingData.isStaff,
                    verifiedSession
                );
                
                sessionStorage.removeItem('pending_login_data');
            } else {
                trackGALogin('2fa_failed', {
                    'event_category': 'Security',
                    'user_id': pendingData.profile.user_id,
                    'success': false
                });
                
                this.showError('Invalid code. Please try again.');
                document.querySelectorAll('#twoFactorModal .otp-digit').forEach(input => {
                    input.value = '';
                });
                document.querySelector('#twoFactorModal .otp-digit')?.focus();
            }
        } catch (error) {
            console.error('2FA verification error:', error);
            this.showError('Error verifying 2FA code');
        }
    },

    // ============================================
    // SESSION TRACKING
    // ============================================
    trackUserSession: async function(userId, email, sessionToken, userAgent, isStaff = false) {
        console.log('🔍 Tracking session for:', email);
        
        try {
            if (!this.supabase) {
                console.error('❌ Supabase not initialized!');
                return null;
            }
            
            let ipAddress = 'unknown';
            try {
                const ipResponse = await fetch('https://api.ipify.org?format=json');
                const ipData = await ipResponse.json();
                ipAddress = ipData.ip;
            } catch (ipError) {
                console.warn('⚠️ Could not get IP');
            }
            
            const deviceInfo = this.parseUserAgent(userAgent);
            const expiresAt = new Date();
            expiresAt.setHours(expiresAt.getHours() + 24);
            
            const hashedToken = await this.hashToken(sessionToken);
            
            const sessionData = {
                user_id: userId,
                session_token: hashedToken,
                ip_address: ipAddress,
                user_agent: userAgent || 'Unknown',
                device_info: deviceInfo,
                login_time: new Date().toISOString(),
                last_activity: new Date().toISOString(),
                expires_at: expiresAt.toISOString(),
                is_active: true,
                login_type: isStaff ? 'staff' : 'user',
                created_at: new Date().toISOString()
            };
            
            const { data, error } = await this.supabase
                .from('user_sessions')
                .insert(sessionData)
                .select();
            
            if (error) {
                console.error('❌ Session insert error:', error);
                return null;
            }
            
            if (data && data[0]) {
                localStorage.setItem('session_id', data[0].id);
            }
            
            return data?.[0];
            
        } catch (error) {
            console.error('❌ Session tracking error:', error);
            return null;
        }
    },
    // ============================================
    // COMPLETE LOGIN - OPTIMIZED / NON-BLOCKING TELEMETRY
    // ============================================
    completeLogin: async function(profileData, sessionToken, isStaff = false, authenticatedSession = null) {
        console.log('🎉 Completing login for:', profileData.email);

        // Prefer the exact password-grant session captured during this login.
        // In the embedded WebView, completeLogin can be invoked after the SDK's
        // storage-backed getSession() snapshot has briefly returned null.
        authenticatedSession = authenticatedSession ||
            window.__CN_AUTHENTICATED_SESSION || null;

        // Only fall back to Supabase storage when neither caller nor password
        // grant supplied the session. Never overwrite a valid grant with a null
        // or stale WebView storage snapshot.
        if (!authenticatedSession || typeof authenticatedSession.refresh_token !== 'string' ||
            authenticatedSession.refresh_token.length === 0) {
            try {
                const currentAuth = await this.supabase.auth.getSession();
                authenticatedSession = currentAuth && currentAuth.data && currentAuth.data.session || null;
            } catch (sessionError) {
                console.error('Could not read active Supabase session before device enrollment:', sessionError);
            }
        }

        // Preserve the exact password-grant session across the login/native-auth
        // handoff in the same WebView. The native security bridge may initialize
        // after the login handler has completed its asynchronous work.
        if (authenticatedSession && typeof authenticatedSession.refresh_token === 'string' &&
            authenticatedSession.refresh_token.length > 0) {
            window.__CN_AUTHENTICATED_SESSION = authenticatedSession;
        }

        // Confirm that the exact password-grant session is persisted by Supabase
        // before navigating to another page. This closes the mobile WebView/Safari
        // race where valid tokens existed in memory but the next page saw no session.
        if (!authenticatedSession?.access_token || !authenticatedSession?.refresh_token) {
            throw new Error('Secure sign-in did not provide a complete refreshable session. Please sign in again.');
        }
        const persistedAuth = await this.supabase.auth.setSession({
            access_token: authenticatedSession.access_token,
            refresh_token: authenticatedSession.refresh_token
        });
        const persistedSession = persistedAuth.data?.session;
        const expectedUserId = String(profileData.user_id || authenticatedSession.user?.id || '');
        if (persistedAuth.error || !persistedSession?.refresh_token ||
            !persistedSession.user?.id || persistedSession.user.id !== expectedUserId) {
            console.error('Supabase session persistence could not be confirmed before dashboard navigation:', persistedAuth.error);
            throw new Error('Your password was accepted, but Campus Nexus could not securely save the sign-in session on this browser. Please try Safari or reopen the browser and sign in again.');
        }
        authenticatedSession = persistedSession;
        window.__CN_AUTHENTICATED_SESSION = persistedSession;

        trackGALogin('login_attempt', {
            'event_category': 'Authentication',
            'event_label': profileData.email,
            'user_id': profileData.user_id,
            'is_staff': isStaff
        });

        try {
            const userIdForSession = profileData.user_id;

            const safeProfile = {
                user_id: userIdForSession || null,
                staff_id: profileData.staff_id || profileData.id || null,
                email: profileData.email || '',
                full_name: profileData.full_name || 'User',
                role: profileData.role || 'student',
                program: profileData.program || profileData.department || '',
                department: profileData.department || '',
                school: profileData.school || profileData.school_name || profileData.department || '',
                school_name: profileData.school_name || profileData.school || '',
                campus: profileData.campus || '',
                institution_id: profileData.institution_id || null,
                is_staff: !!isStaff,
                two_factor_enabled: !!profileData.two_factor_enabled,
                two_factor_verified: !!profileData.two_factor_verified
            };

            // Save the local session FIRST so dashboard access is not held up by telemetry.
            // Claim an institution administrator invitation only when the signed-in email
            // exactly matches an institution's reserved admin email. The database RPC
            // validates the claim and assigns the institution membership securely.
            try {
                // This invitation-claim RPC is only relevant to accounts whose
                // verified role is administrative. Running it for every student
                // or lecturer made an unrelated database round-trip part of the
                // critical sign-in path and could delay the first dashboard load.
                const roleMayClaimInstitution = /admin/i.test(String(safeProfile.role || ''));
                if (this.supabase?.rpc && roleMayClaimInstitution) {
                    const { data: adminClaim, error: adminClaimError } =
                        await this.supabase.rpc('claim_institution_admin_for_current_user');
                    if (!adminClaimError && adminClaim?.assigned) {
                        safeProfile.role = 'institution_admin';
                        safeProfile.institution_id = adminClaim.institution_id;
                        profileData.role = 'institution_admin';
                        profileData.institution_id = adminClaim.institution_id;
                    }
                }
            } catch (adminClaimError) {
                console.warn('Institution administrator claim deferred:', adminClaimError?.message || adminClaimError);
            }

            localStorage.setItem('userProfile', JSON.stringify(safeProfile));
            if (safeProfile.user_id) localStorage.setItem('currentUserId', safeProfile.user_id);
            sessionStorage.setItem('currentUserId', safeProfile.user_id || '');
            sessionStorage.setItem('userProfile', JSON.stringify(safeProfile));

            // Supabase has already established the auth session. Get expiry in background.
            if (!isStaff && this.supabase) {
                this.supabase.auth.getSession().then(({ data }) => {
                    if (data?.session?.expires_at) {
                        localStorage.setItem('session_expires', data.session.expires_at);
                    }
                }).catch(() => {});
            }

            this.updateLastLoginInfo();

            // Non-critical analytics/security/audit work must NEVER block dashboard navigation.
            if (!isStaff) {
                this.updateLastLogin(profileData.user_id, profileData.email).catch(() => {});
            }
            this.trackUserSession(
                userIdForSession,
                profileData.email,
                sessionToken,
                navigator.userAgent,
                isStaff
            ).catch(() => {});

            this.sendLoginNotification(profileData, isStaff)
                .then(() => console.log('✅ Login alert dispatched'))
                .catch(() => {});

            trackGALogin('login_success', {
                'event_category': 'Authentication',
                'event_label': profileData.email,
                'user_id': profileData.user_id,
                'role': profileData.role || 'student',
                'is_staff': isStaff
            });

            // Android device security is fail-closed: never open the dashboard
            // until the native PIN setup has completed or an existing PIN has been
            // verified/enrolled. A missing bridge is an authentication blocker,
            // not a reason to defer security to a later profile visit.
            if (androidAppLaunch) {
                const waitForNativeSetup = async () => {
                    const started = Date.now();
                    while (typeof window.CampusNexusPostLoginSetup !== 'function' &&
                           Date.now() - started < 15000) {
                        await new Promise(resolve => setTimeout(resolve, 100));
                    }
                    if (typeof window.CampusNexusPostLoginSetup !== 'function') {
                        throw new Error('Secure device setup could not start. Please close and reopen the Campus Nexus app, then sign in again. Dashboard access is blocked until your device PIN is configured.');
                    }
                    const setupResult = await window.CampusNexusPostLoginSetup(authenticatedSession);
                    if (setupResult !== 'continue') {
                        throw new Error('Device security setup was not completed. Please finish PIN setup before continuing.');
                    }
                };
                await waitForNativeSetup();
                try { sessionStorage.removeItem('cn_device_security_setup_pending'); } catch (_) {}
            } else {
                const nativeSessionSaver = window.CampusNexusPersistSecureSession;
                if (typeof nativeSessionSaver === 'function') {
                    Promise.resolve()
                        .then(() => nativeSessionSaver(authenticatedSession))
                        .catch(error => console.warn('Secure session persistence deferred:', error));
                }
            }

            // Navigate only after mandatory Android device security setup has completed.
            this.redirectToDashboard(safeProfile);
        } catch (error) {
            console.error('❌ Complete login error:', error);
            trackGALogin('login_failed', {
                'event_category': 'Authentication',
                'event_label': profileData.email,
                'error': error.message
            });
            this.showError('Error completing login: ' + error.message);
        }
    },
    // ============================================
    // FORCE UPDATE LOGIN COUNT
    // ============================================
    // ============================================
    forceUpdateLoginCount: async function(userId) {
        try {
            if (!this.supabase) return false;
            
            const { data: sessions, error: sessionsError } = await this.supabase
                .from('user_sessions')
                .select('id')
                .eq('user_id', userId);
            
            if (sessionsError) {
                console.error('❌ Error counting sessions:', sessionsError);
                return false;
            }
            
            const sessionCount = sessions?.length || 0;
            
            const { error: updateError } = await this.supabase
                .from('consolidated_user_profiles_table')
                .update({
                    login_count: sessionCount,
                    last_login: new Date().toISOString(),
                    last_activity: new Date().toISOString(),
                    updated_at: new Date().toISOString()
                })
                .eq('user_id', userId);
            
            if (updateError) {
                console.error('❌ Error updating login count:', updateError);
                return false;
            }
            
            return true;
        } catch (error) {
            console.error('❌ Force update error:', error);
            return false;
        }
    },

   // ============================================
// 📧 SEND LOGIN NOTIFICATION — PREMIUM EDITION
// ============================================
sendLoginNotification: async function(userData, isStaff = false) {
    if (!userData || !userData.email) return;
    if (!this.brevo.enabled) return;

    try {

        // ---------- Gather context ----------
        let ip = 'Unknown';
        try {
            const res = await fetch('https://api.ipify.org?format=json');
            const data = await res.json();
            ip = data.ip || 'Unknown';
        } catch (e) {}

        const now = new Date();
        const timeStr = now.toLocaleString('en-KE', {
            timeZone: 'Africa/Nairobi',
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        const timeZone = 'East Africa Time (EAT)';
        const device = this.parseUserAgent(navigator.userAgent);
        const firstName = (userData.full_name || 'there').split(' ')[0];

        // ---------- Role theming ----------
        const roleRaw = (userData.role || (isStaff ? 'staff' : 'student')).toLowerCase();

        const themes = {
            superadmin: {
                label: 'Super Administrator',
                emoji: '👑',
                gradient: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 50%, #a855f7 100%)',
                accent: '#7c3aed',
                accentSoft: '#f3e8ff',
                accentBorder: '#c4b5fd',
                accentText: '#5b21b6'
            },
            admin: {
                label: 'Administrator',
                emoji: '🛡️',
                gradient: 'linear-gradient(135deg, #7f1d1d 0%, #dc2626 50%, #ef4444 100%)',
                accent: '#dc2626',
                accentSoft: '#fef2f2',
                accentBorder: '#fecaca',
                accentText: '#991b1b'
            },
            lecturer: {
                label: 'Lecturer',
                emoji: '👨‍🏫',
                gradient: 'linear-gradient(135deg, #0c4a6e 0%, #0891b2 50%, #06b6d4 100%)',
                accent: '#0891b2',
                accentSoft: '#ecfeff',
                accentBorder: '#a5f3fc',
                accentText: '#155e75'
            },
            staff: {
                label: 'Staff Member',
                emoji: '💼',
                gradient: 'linear-gradient(135deg, #064e3b 0%, #059669 50%, #10b981 100%)',
                accent: '#059669',
                accentSoft: '#ecfdf5',
                accentBorder: '#a7f3d0',
                accentText: '#065f46'
            },
            student: {
                label: 'Student',
                emoji: '🎓',
                gradient: 'linear-gradient(135deg, #0A3D62 0%, #1a5a7a 50%, #2d7ba8 100%)',
                accent: '#0A3D62',
                accentSoft: '#eff6ff',
                accentBorder: '#bfdbfe',
                accentText: '#1e40af'
            }
        };

        let theme = themes.student;
        if (roleRaw.includes('superadmin') || roleRaw.includes('super_admin')) theme = themes.superadmin;
        else if (roleRaw.includes('admin')) theme = themes.admin;
        else if (roleRaw.includes('lecturer')) theme = themes.lecturer;
        else if (roleRaw.includes('staff')) theme = themes.staff;

        const sessionId = localStorage.getItem('session_id') || 'N/A';
        const shortSession = sessionId !== 'N/A' ? sessionId.substring(0, 8).toUpperCase() : 'N/A';

        // ---------- HTML email ----------
        const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="x-apple-disable-message-reformatting">
<title>New Login Alert</title>
<!--[if mso]>
<style>table,td,h1,h2,h3,p,a,span {font-family: Arial, sans-serif !important;}</style>
<![endif]-->
</head>
<body style="margin:0;padding:0;background-color:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;-webkit-font-smoothing:antialiased;">

<!-- Outer wrapper -->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#eef2f7;padding:32px 16px;">
    <tr>
        <td align="center">

            <!-- Main card -->
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 10px 40px rgba(15,23,42,0.10),0 2px 8px rgba(15,23,42,0.06);">

                <!-- Gradient header -->
                <tr>
                    <td style="background:${theme.gradient};padding:0;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                                <td align="center" style="padding:44px 32px 36px 32px;">

                                    <!-- Logo mark -->
                                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 18px auto;">
                                        <tr>
                                            <td align="center" style="width:72px;height:72px;background:rgba(255,255,255,0.18);border-radius:20px;border:1.5px solid rgba(255,255,255,0.35);font-size:34px;line-height:72px;">
                                                ${theme.emoji}
                                            </td>
                                        </tr>
                                    </table>

                                    <h1 style="margin:0 0 6px 0;font-size:24px;line-height:1.3;font-weight:700;color:#ffffff;letter-spacing:-0.4px;">
                                        New Login Detected
                                    </h1>
                                    <p style="margin:0;font-size:13px;color:rgba(255,255,255,0.85);font-weight:500;letter-spacing:0.3px;">
                                        NCHSM Secure Portal &nbsp;·&nbsp; Security Notification
                                    </p>

                                    <!-- Role badge -->
                                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px auto 0 auto;">
                                        <tr>
                                            <td align="center" style="background:rgba(255,255,255,0.22);border:1px solid rgba(255,255,255,0.4);border-radius:999px;padding:7px 18px;font-size:11px;font-weight:700;color:#ffffff;letter-spacing:1.2px;text-transform:uppercase;">
                                                ${theme.label}
                                            </td>
                                        </tr>
                                    </table>

                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>

                <!-- Body -->
                <tr>
                    <td style="padding:40px 40px 8px 40px;">

                        <p style="margin:0 0 8px 0;font-size:16px;color:#0f172a;font-weight:600;">
                            Hi ${firstName},
                        </p>
                        <p style="margin:0 0 28px 0;font-size:15px;line-height:1.65;color:#475569;">
                            We noticed a successful sign-in to your <strong style="color:${theme.accentText};">${theme.label}</strong> account. If this was you, no action is needed.
                        </p>

                        <!-- Details card -->
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${theme.accentSoft};border:1px solid ${theme.accentBorder};border-radius:12px;margin:0 0 28px 0;">
                            <tr>
                                <td style="padding:20px 22px 8px 22px;">
                                    <p style="margin:0;font-size:11px;font-weight:700;color:${theme.accentText};letter-spacing:1.4px;text-transform:uppercase;">
                                        Session Details
                                    </p>
                                </td>
                            </tr>
                            <tr>
                                <td style="padding:0 22px 20px 22px;">
                                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">

                                        <tr>
                                            <td style="padding:11px 0;border-bottom:1px solid ${theme.accentBorder};font-size:13px;color:#64748b;width:130px;vertical-align:top;">🕐 Time</td>
                                            <td style="padding:11px 0;border-bottom:1px solid ${theme.accentBorder};font-size:14px;color:#0f172a;font-weight:600;vertical-align:top;">
                                                ${timeStr}
                                                <div style="font-size:11px;color:#94a3b8;font-weight:500;margin-top:2px;">${timeZone}</div>
                                            </td>
                                        </tr>

                                        <tr>
                                            <td style="padding:11px 0;border-bottom:1px solid ${theme.accentBorder};font-size:13px;color:#64748b;vertical-align:top;">🌐 IP Address</td>
                                            <td style="padding:11px 0;border-bottom:1px solid ${theme.accentBorder};font-size:14px;color:#0f172a;font-weight:600;vertical-align:top;font-family:'SF Mono',Menlo,Consolas,monospace;">${ip}</td>
                                        </tr>

                                        <tr>
                                            <td style="padding:11px 0;border-bottom:1px solid ${theme.accentBorder};font-size:13px;color:#64748b;vertical-align:top;">💻 Device</td>
                                            <td style="padding:11px 0;border-bottom:1px solid ${theme.accentBorder};font-size:14px;color:#0f172a;font-weight:600;vertical-align:top;">${device}</td>
                                        </tr>

                                        <tr>
                                            <td style="padding:11px 0;border-bottom:1px solid ${theme.accentBorder};font-size:13px;color:#64748b;vertical-align:top;">📧 Account</td>
                                            <td style="padding:11px 0;border-bottom:1px solid ${theme.accentBorder};font-size:14px;color:#0f172a;font-weight:600;vertical-align:top;word-break:break-all;">${userData.email}</td>
                                        </tr>

                                        <tr>
                                            <td style="padding:11px 0;font-size:13px;color:#64748b;vertical-align:top;">🔑 Session ID</td>
                                            <td style="padding:11px 0;font-size:14px;color:#0f172a;font-weight:600;vertical-align:top;font-family:'SF Mono',Menlo,Consolas,monospace;">#${shortSession}</td>
                                        </tr>

                                    </table>
                                </td>
                            </tr>
                        </table>

                        <!-- Security tip -->
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f0f9ff;border-left:4px solid #0ea5e9;border-radius:8px;margin:0 0 28px 0;">
                            <tr>
                                <td style="padding:16px 18px;font-size:13px;line-height:1.6;color:#0c4a6e;">
                                    <strong style="color:#0369a1;">🔒 Security Tip:</strong> NCHSM will never ask for your password by email or phone. Always verify the URL before entering credentials.
                                </td>
                            </tr>
                        </table>

                    </td>
                </tr>

                <!-- Warning block -->
                <tr>
                    <td style="padding:0 40px 40px 40px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fef2f2;border:1px solid #fecaca;border-radius:12px;">
                            <tr>
                                <td style="padding:22px;">
                                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                                        <tr>
                                            <td style="font-size:22px;width:36px;vertical-align:top;padding-right:8px;">⚠️</td>
                                            <td style="vertical-align:top;">
                                                <p style="margin:0 0 6px 0;font-size:14px;font-weight:700;color:#991b1b;">
                                                    Didn't recognize this activity?
                                                </p>
                                                <p style="margin:0 0 14px 0;font-size:13px;line-height:1.6;color:#7f1d1d;">
                                                    Your account may be compromised. Change your password immediately and notify our ICT team.
                                                </p>
                                                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                                                    <tr>
                                                        <td style="background:#dc2626;border-radius:8px;">
                                                            <a href="mailto:portal.nchsm@gmail.com?subject=Security%20Alert%20-%20Unauthorized%20Login" style="display:inline-block;padding:11px 22px;font-size:13px;font-weight:700;color:#ffffff;text-decoration:none;letter-spacing:0.2px;">
                                                                Contact ICT Support →
                                                            </a>
                                                        </td>
                                                    </tr>
                                                </table>
                                            </td>
                                        </tr>
                                    </table>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>

                <!-- Divider -->
                <tr>
                    <td style="padding:0 40px;">
                        <div style="height:1px;background:linear-gradient(to right,transparent,#e2e8f0,transparent);"></div>
                    </td>
                </tr>

                <!-- Footer -->
                <tr>
                    <td style="padding:28px 40px 36px 40px;text-align:center;">

                        <p style="margin:0 0 10px 0;font-size:12px;color:#94a3b8;line-height:1.6;">
                            This is an automated security notification from the NCHSM Secure Portal.
                            <br>Login alerts cannot be disabled for security reasons.
                        </p>

                        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px auto 0 auto;">
                            <tr>
                                <td style="padding:0 10px;">
                                    <a href="mailto:ict@nchsm.co.ke" style="font-size:12px;color:${theme.accent};text-decoration:none;font-weight:600;">ict@nchsm.co.ke</a>
                                </td>
                                <td style="color:#cbd5e1;">|</td>
                                <td style="padding:0 10px;">
                                    <a href="https://nchsm.co.ke" style="font-size:12px;color:${theme.accent};text-decoration:none;font-weight:600;">nchsm.co.ke</a>
                                </td>
                            </tr>
                        </table>

                        <p style="margin:18px 0 0 0;font-size:11px;color:#cbd5e1;letter-spacing:0.3px;">
                            © ${now.getFullYear()} Nakuru College of Health Sciences and Management<br>
                            All rights reserved.
                        </p>

                    </td>
                </tr>

            </table>
            <!-- /Main card -->

            <!-- Preheader spacer -->
            <div style="display:none;font-size:1px;color:#eef2f7;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">
                New ${theme.label} sign-in detected on your NCHSM account from ${device}.
            </div>

        </td>
    </tr>
</table>

</body>
</html>`;

        // ---------- Send ----------
        const { data, error } = await this.supabase.functions.invoke('send-email', {
            body: {
                to: userData.email,
                subject: `🔐 New ${theme.label} Login — NCHSM Portal`,
                html: htmlContent,
                from: 'NCHSM ICT Support <noreply@nchsm.co.ke>'
            }
        });
        if (error || !data?.success) {
            console.error('❌ Login alert could not be sent:', error || data?.error);
        } else {
            console.log(`✅ Login alert accepted by Brevo for ${userData.email}`);
        }

    } catch (error) {
        console.error('❌ Login notification error:', error);
    }
},

    // ============================================
    // HIDE SKELETON LOADER
    // ============================================
    hideSkeletonLoader: function() {
        const skeleton = document.getElementById('skeletonLoader');
        if (skeleton) {
            setTimeout(() => {
                skeleton.classList.remove('active');
            }, 1000);
        }
    },
    
    // ============================================
    // RIPPLE EFFECT
    // ============================================
    initRippleEffect: function() {
        document.querySelectorAll('.login-button, .sso-btn, .btn-primary, .theme-toggle-btn').forEach(button => {
            button.addEventListener('click', function(e) {
                const rect = this.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;
                
                const ripple = document.createElement('span');
                ripple.className = 'ripple';
                ripple.style.left = x + 'px';
                ripple.style.top = y + 'px';
                this.appendChild(ripple);
                
                setTimeout(() => {
                    ripple.remove();
                }, 600);
            });
        });
    },
    
    // ============================================
    // 2FA OTP INPUT
    // ============================================
    initOTPInputs: function() {
        document.querySelectorAll('.otp-digit').forEach((input, index, inputs) => {
            
            input.addEventListener('input', function(e) {
                this.value = this.value.replace(/[^0-9]/g, '');
                
                if (this.value.length === 1 && index < inputs.length - 1) {
                    inputs[index + 1].focus();
                }
                
                const allFilled = Array.from(inputs).every(inp => inp.value.length === 1);
                
                if (allFilled) {
                    let code = '';
                    inputs.forEach(inp => code += inp.value);
                    console.log('📱 2FA Code entered:', code);
                    
                    const modal = this.closest('.modal-overlay');
                    
                    if (modal) {
                        let verifyBtn = modal.querySelector('#verifyOTP');
                        if (!verifyBtn) verifyBtn = modal.querySelector('.verify-otp');
                        if (!verifyBtn) verifyBtn = modal.querySelector('.btn-primary');
                        
                        if (verifyBtn) {
                            const originalText = verifyBtn.textContent;
                            verifyBtn.textContent = '⏳ Verifying...';
                            verifyBtn.disabled = true;
                            
                            setTimeout(() => {
                                verifyBtn.click();
                                
                                setTimeout(() => {
                                    verifyBtn.textContent = originalText;
                                    verifyBtn.disabled = false;
                                }, 2000);
                            }, 400);
                        }
                    }
                }
            });
            
            input.addEventListener('keydown', function(e) {
                if (e.key === 'Backspace' && this.value.length === 0 && index > 0) {
                    inputs[index - 1].focus();
                    inputs[index - 1].value = '';
                }
                
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const modal = this.closest('.modal-overlay');
                    if (modal) {
                        const verifyBtn = modal.querySelector('#verifyOTP, .verify-otp, .btn-primary');
                        if (verifyBtn) verifyBtn.click();
                    }
                }
                
                if (e.key === 'ArrowRight' && index < inputs.length - 1) {
                    inputs[index + 1].focus();
                }
                if (e.key === 'ArrowLeft' && index > 0) {
                    inputs[index - 1].focus();
                }
            });
            
            input.addEventListener('paste', function(e) {
                const paste = (e.clipboardData || window.clipboardData).getData('text');
                
                if (paste && paste.length === 6 && /^\d+$/.test(paste)) {
                    e.preventDefault();
                    
                    inputs.forEach((inp, i) => {
                        inp.value = paste[i] || '';
                    });
                    
                    const modal = this.closest('.modal-overlay');
                    if (modal) {
                        const verifyBtn = modal.querySelector('#verifyOTP, .verify-otp, .btn-primary');
                        if (verifyBtn) {
                            verifyBtn.textContent = '⏳ Verifying...';
                            verifyBtn.disabled = true;
                            
                            setTimeout(() => {
                                verifyBtn.click();
                                setTimeout(() => {
                                    verifyBtn.textContent = 'Verify Code';
                                    verifyBtn.disabled = false;
                                }, 2000);
                            }, 400);
                        }
                    }
                }
            });
            
            input.addEventListener('focus', function() {
                if (this.value.length > 0) {
                    this.select();
                }
            });
        });
        
        console.log('✅ 2FA OTP Inputs initialized');
    },

   // ============================================
// LOAD STAFF RECORDS - FIXED (load ALL staff)
// ============================================
loadStaffRecords: async function() {
    try {
        if (!this.supabase) return;
        
        // ✅ Load ALL staff, not just login_enabled=true
        const { data, error } = await this.supabase
            .from('staff_records')
            .select('id, email, first_name, other_names, department, designation, login_enabled, status, password_hash, institution_id');
        
        if (!error && data) {
            this.staffRecords = data;
            console.log(`📋 Loaded ${this.staffRecords.length} staff records`);
            console.log(`   ✅ Login enabled: ${data.filter(s => s.login_enabled).length}`);
            console.log(`   ❌ Login disabled: ${data.filter(s => !s.login_enabled).length}`);
        }
    } catch (error) {
        console.error('Error loading staff records:', error);
    }
},
    
    // ============================================
    // DISABLE DEVELOPER TOOLS
    // ============================================
    disableDeveloperTools: function() {
        document.addEventListener('contextmenu', function(e) {
            e.preventDefault();
            return false;
        });
        
        document.addEventListener('keydown', function(e) {
            if (e.key === 'F12' || 
                (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C')) ||
                (e.ctrlKey && e.key === 'u') ||
                (e.ctrlKey && e.key === 's')) {
                e.preventDefault();
                return false;
            }
        });
        
        const originalConsoleLog = console.log;
        console.log = function() {
            const args = Array.from(arguments);
            if (args.some(arg => typeof arg === 'string' && 
                (arg.includes('password') || arg.includes('token') || arg.includes('key') || 
                 arg.includes('secret') || arg.includes('credential')))) {
                return;
            }
            originalConsoleLog.apply(console, args);
        };
        
        const originalConsoleTable = console.table;
        console.table = function() {
            const args = Array.from(arguments);
            if (args.some(arg => typeof arg === 'object' && arg !== null && 
                (arg.password || arg.token || arg.key || arg.secret))) {
                return;
            }
            originalConsoleTable.apply(console, args);
        };
    },
    
    // ============================================
    // CSRF TOKEN MANAGEMENT - FIXED
    // ============================================
    generateCSRFToken: function() {
        this.csrfToken = this.generateSecureToken();
        sessionStorage.setItem('csrf_token', this.csrfToken);
        
        const form = document.getElementById('loginForm');
        if (form) {
            let csrfInput = document.getElementById('csrf_token');
            if (!csrfInput) {
                csrfInput = document.createElement('input');
                csrfInput.type = 'hidden';
                csrfInput.id = 'csrf_token';
                csrfInput.name = 'csrf_token';
                csrfInput.value = this.csrfToken;
                form.appendChild(csrfInput);
            } else {
                csrfInput.value = this.csrfToken;
            }
        }
    },
    
    validateCSRFToken: function(token) {
        if (!this.security.csrfProtection) return true;
        
        const stored = sessionStorage.getItem('csrf_token');
        if (!stored || !token || stored !== token) {
            this.showError('Security validation failed. Please refresh the page.');
            return false;
        }
        return true;
    },
    
    // ============================================
    // CLEAR URL PARAMETERS
    // ============================================
    clearURLParameters: function() {
        if (window.location.search.length > 0) {
            const currentParams = new URLSearchParams(window.location.search);
            const schoolCode = (currentParams.get('school_code') || '').trim();
            const cleanParams = new URLSearchParams();

            // school_code is required to keep the login scoped to its institution.
            // Remove transient credentials/tokens, but never discard institution context.
            if (schoolCode) {
                cleanParams.set('school_code', schoolCode);
                try { sessionStorage.setItem('campus_nexus_school_code', schoolCode); } catch (_) {}
            }

            const query = cleanParams.toString();
            const cleanUrl = window.location.protocol + '//' +
                window.location.host + window.location.pathname +
                (query ? '?' + query : '') + window.location.hash;
            window.history.replaceState({}, document.title, cleanUrl);
        }
    },
    
    // ============================================
    // HONEYPOT
    // ============================================
    addHoneypot: function() {
        const form = document.getElementById('loginForm');
        if (form && !document.getElementById('honeypot')) {
            const honeypot = document.createElement('div');
            honeypot.style.display = 'none';
            honeypot.innerHTML = `
                <input type="text" id="honeypot" name="honeypot" 
                       value="" tabindex="-1" autocomplete="off" 
                       aria-hidden="true">
            `;
            form.appendChild(honeypot.firstElementChild);
        }
    },
    
    // ============================================
    // RATE LIMITING
    // ============================================
    isRateLimited: function() {
        const now = Date.now();
        const windowMs = this.security.rateLimit.timeWindow;
        const maxRequests = this.security.rateLimit.maxRequests;
        
        this.rateLimit.requests = this.rateLimit.requests.filter(
            time => now - time < windowMs
        );
        
        if (this.rateLimit.blockedUntil && now < this.rateLimit.blockedUntil) {
            const remaining = Math.ceil((this.rateLimit.blockedUntil - now) / 60000);
            this.showError(`Too many attempts. Try again in ${remaining} minutes.`);
            return true;
        }
        
        if (this.rateLimit.requests.length >= maxRequests) {
            const blockMinutes = Math.min(15, Math.ceil(this.state.failedAttempts / 2));
            this.rateLimit.blockedUntil = now + (blockMinutes * 60000);
            this.showError(`Too many attempts. Try again in ${blockMinutes} minutes.`);
            return true;
        }
        
        return false;
    },
    
    addRateLimitRequest: function() {
        this.rateLimit.requests.push(Date.now());
    },
    
    // ============================================
    // FAILED ATTEMPTS
    // ============================================
    checkFailedAttempts: function(email) {
        const now = Date.now();
        
        if (this.state.failedAttempts >= this.security.maxFailedAttempts) {
            if (this.state.lastFailedTime && 
                (now - this.state.lastFailedTime) < this.security.lockoutDuration) {
                const remainingMinutes = Math.ceil(
                    (this.security.lockoutDuration - (now - this.state.lastFailedTime)) / 60000
                );
                this.showError(`Account temporarily locked. Try again in ${remainingMinutes} minutes.`);
                this.updateAttemptsDisplay(0);
                return true;
            } else {
                this.state.failedAttempts = 0;
                this.state.lastFailedTime = null;
            }
        }
        return false;
    },
    
    recordFailedAttempt: function() {
        this.state.failedAttempts++;
        this.state.lastFailedTime = Date.now();
        this.updateAttemptsDisplay(this.state.maxAttempts - this.state.failedAttempts);
        
        sessionStorage.setItem('failedAttempts', this.state.failedAttempts);
        sessionStorage.setItem('lastFailedTime', this.state.lastFailedTime);
        
        // ✅ Track failed attempt with Google Analytics
        trackGALogin('login_failed_attempt', {
            'event_category': 'Authentication',
            'event_label': 'Failed attempt'
        });
    },
    
    resetFailedAttempts: function() {
        this.state.failedAttempts = 0;
        this.state.lastFailedTime = null;
        this.updateAttemptsDisplay(this.state.maxAttempts);
        sessionStorage.removeItem('failedAttempts');
        sessionStorage.removeItem('lastFailedTime');
    },
    
    updateAttemptsDisplay: function(remaining) {
        const attemptsInfo = document.getElementById('attemptsInfo');
        const attemptsText = document.getElementById('attemptsText');
        const attemptsProgress = document.getElementById('attemptsProgress');
        
        if (attemptsInfo && attemptsText) {
            if (remaining <= 0) {
                attemptsInfo.style.display = 'none';
            } else {
                attemptsInfo.style.display = 'flex';
                attemptsText.textContent = `${remaining} attempts remaining`;
                if (attemptsProgress) {
                    const percentage = (remaining / this.state.maxAttempts) * 100;
                    attemptsProgress.style.width = `${percentage}%`;
                    attemptsProgress.style.background = remaining <= 2 ? '#dc2626' : '#2ecc71';
                }
                if (remaining <= 2) {
                    attemptsText.style.color = '#dc2626';
                } else {
                    attemptsText.style.color = '';
                }
            }
        }
    },
    
    // ============================================
    // SECURE TOKEN
    // ============================================
    generateSecureToken: function() {
        const array = new Uint8Array(32);
        crypto.getRandomValues(array);
        return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
    },
    
    // ============================================
    // SUPABASE INIT
    // ============================================
    initSupabase: function() {
        try {
            if (window.supabase) {
                this.supabase = window.supabase.createClient(
                    'https://irahplkvocaakjxuisto.supabase.co',
                    'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX',
                    {
                        auth: {
                            persistSession: true,
                            autoRefreshToken: true,
                            detectSessionInUrl: false
                        },
                        db: {
                            schema: 'public'
                        }
                    }
                );
                console.log('✅ Supabase initialized');
            } else {
                console.error('❌ Supabase not loaded');
                this.showError('Authentication service not available. Please refresh the page.');
            }
        } catch (error) {
            console.error('❌ Supabase error:', error);
        }
    },
    
    // ============================================
    // PASSWORD TOGGLE
    // ============================================
    initPasswordToggle: function() {
        const passwordInput = document.getElementById('password');
        const toggleButton = document.getElementById('password-toggle-btn');
        const toggleIcon = document.getElementById('toggle-icon');
        if (!passwordInput || !toggleButton || toggleButton.dataset.cnPasswordToggleReady === 'true') return;

        toggleButton.dataset.cnPasswordToggleReady = 'true';
        toggleButton.type = 'button';
        toggleButton.setAttribute('aria-label', 'Show password');
        toggleButton.setAttribute('aria-pressed', 'false');

        const setVisible = (visible) => {
            passwordInput.type = visible ? 'text' : 'password';
            toggleButton.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
            toggleButton.setAttribute('aria-pressed', visible ? 'true' : 'false');
            toggleButton.title = visible ? 'Hide password' : 'Show password';
            if (toggleIcon) {
                toggleIcon.setAttribute('data-feather', visible ? 'eye' : 'eye-off');
                if (window.feather && typeof window.feather.replace === 'function') window.feather.replace();
            }
        };

        let lastPointerAt = 0;
        const activate = (event) => {
            if (event) { event.preventDefault(); event.stopPropagation(); }
            lastPointerAt = Date.now();
            setVisible(passwordInput.type === 'password');
        };

        // Toggle on pointerdown so Android WebView does not depend on synthesizing
        // a later click. Keep click for keyboard/assistive technology activation.
        toggleButton.addEventListener('pointerdown', (event) => {
            if (event.pointerType === 'touch' || event.pointerType === 'pen') activate(event);
        }, { passive: false });
        toggleButton.addEventListener('touchstart', (event) => {
            if (Date.now() - lastPointerAt > 250) activate(event);
        }, { passive: false });
        toggleButton.addEventListener('click', (event) => {
            if (Date.now() - lastPointerAt < 700) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            activate(event);
        });
        setVisible(false);
    },

    // ============================================
    // PASSWORD STRENGTH METER
    // ============================================
    initPasswordStrength: function() {
        const passwordInput = document.getElementById('password');
        const strengthProgress = document.getElementById('strengthProgress');
        const strengthText = document.getElementById('strengthText');
        
        if (!passwordInput || !strengthProgress || !strengthText) {
            console.warn('⚠️ Password strength elements not found');
            return;
        }
        
        passwordInput.addEventListener('input', function() {
            const password = this.value;
            let strength = 0;
            
            if (password.length >= 6) strength++;
            if (password.length >= 12) strength++;
            if (/[A-Z]/.test(password)) strength++;
            if (/[a-z]/.test(password)) strength++;
            if (/[0-9]/.test(password)) strength++;
            if (/[^A-Za-z0-9]/.test(password)) strength++;
            
            const commonPasswords = ['password', '123456', '12345678', 'qwerty', 'admin', 'letmein', 'password123'];
            if (commonPasswords.some(p => password.toLowerCase().includes(p))) {
                strength = Math.max(0, strength - 2);
            }
            
            const levels = [
                { text: 'Very Weak', color: '#ef4444', width: '20%' },
                { text: 'Weak', color: '#ef4444', width: '40%' },
                { text: 'Fair', color: '#f59e0b', width: '60%' },
                { text: 'Good', color: '#3b82f6', width: '80%' },
                { text: 'Strong', color: '#10b981', width: '100%' }
            ];
            
            const level = Math.min(Math.floor(strength / 1.5), 4);
            const result = levels[level] || levels[0];
            
            strengthProgress.style.width = result.width;
            strengthProgress.style.background = result.color;
            
            if (password.length === 0) {
                strengthText.textContent = 'Enter a strong password (min 8 chars)';
                strengthText.style.color = '#94a3b8';
                strengthProgress.style.width = '0%';
                strengthProgress.style.background = '#94a3b8';
            } else {
                strengthText.textContent = `Strength: ${result.text}`;
                strengthText.style.color = result.color;
            }
        });
    },

    // ============================================
    // LOGIN FORM
    // ============================================
    initLoginForm: function() {
        const loginForm = document.getElementById('loginForm');
        if (!loginForm) return;
        
        loginForm.addEventListener('submit', (e) => this.handleLogin(e));
        
        // Do not autofocus the identifier field: mobile browsers may open
        // the keyboard or inject a saved email on every page refresh.
        
        const inputs = loginForm.querySelectorAll('input[required]');
        inputs.forEach(input => {
            input.addEventListener('blur', (e) => this.validateField(e));
            input.addEventListener('input', (e) => this.clearFieldError(e));
        });
        
        const passwordInput = document.getElementById('password');
        if (passwordInput) {
            passwordInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    loginForm.dispatchEvent(new Event('submit'));
                }
                if (e.ctrlKey && e.key === 'Enter') {
                    e.preventDefault();
                    loginForm.dispatchEvent(new Event('submit'));
                }
            });
        }
        
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'r') {
                e.preventDefault();
                this.resetForm();
            }
        });
        
        const honeypot = document.getElementById('honeypot');
        if (honeypot) {
            honeypot.addEventListener('change', () => {
                if (honeypot.value) {
                    loginForm.style.display = 'none';
                }
            });
        }
    },
    
    // ============================================
    // RESET FORM
    // ============================================
    resetForm: function() {
        const form = document.getElementById('loginForm');
        if (form) {
            form.reset();
            document.getElementById('email')?.focus();
            this.clearError();
            this.clearSuccess();
            const progress = document.getElementById('strengthProgress');
            if (progress) {
                progress.style.width = '0%';
                progress.style.background = '#94a3b8';
            }
            const text = document.getElementById('strengthText');
            if (text) {
                text.textContent = 'Enter a strong password';
                text.style.color = '#94a3b8';
            }
            this.updateAttemptsDisplay(this.state.maxAttempts);
            this.showSuccess('Form reset successfully');
            setTimeout(() => this.clearSuccess(), 3000);
        }
    },
    
    // ============================================
    // VALIDATION
    // ============================================
    validateEmail: function(email) {
        const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return re.test(email);
    },
    
    validateField: function(e) {
        const input = e.target;
        const value = input.value.trim();
        
        if (input.type === 'email' && value && !this.validateEmail(value)) {
            input.classList.add('error');
            return false;
        }
        
        if (input.required && !value) {
            input.classList.add('error');
            return false;
        }
        
        input.classList.remove('error');
        return true;
    },
    
    clearFieldError: function(e) {
        e.target.classList.remove('error');
        this.clearError();
    },
    
    // ============================================
    // MODALS
    // ============================================
    initModals: function() {
        document.querySelectorAll('.modal-overlay').forEach(modal => {
            modal.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    this.closeModal(modal.id);
                }
            });
        });
        
        document.querySelectorAll('.modal-overlay').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    this.closeModal(modal.id);
                }
            });
        });
    },
    
    openModal: function(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.querySelectorAll('.popup-error').forEach(el => { el.textContent = ''; });
            modal.style.display = 'flex';
            modal.classList.add('active');
            document.body.style.overflow = 'hidden';
            const firstInput = modal.querySelector('input, button');
            if (firstInput) {
                setTimeout(() => firstInput.focus(), 100);
            }
        }
    },
    
    closeModal: function(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.style.display = 'none';
            modal.classList.remove('active');
            document.body.style.overflow = '';
        }
    },
    
    // ============================================
    // FOCUS MANAGEMENT
    // ============================================
    initFocusManagement: function() {
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Tab' && document.querySelector('.modal-overlay.active')) {
                this.trapFocus(e);
            }
        });
    },
    
    trapFocus: function(e) {
        const modal = document.querySelector('.modal-overlay.active');
        if (!modal) return;
        
        const focusable = modal.querySelectorAll(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        const firstFocusable = focusable[0];
        const lastFocusable = focusable[focusable.length - 1];
        
        if (e.shiftKey) {
            if (document.activeElement === firstFocusable) {
                e.preventDefault();
                lastFocusable.focus();
            }
        } else {
            if (document.activeElement === lastFocusable) {
                e.preventDefault();
                firstFocusable.focus();
            }
        }
    },
    
    // ============================================
    // VIRTUAL KEYBOARD
    // ============================================
    initVirtualKeyboardHandler: function() {
        const viewport = window.visualViewport || null;
        const form = document.getElementById('loginForm');
        if (!form) return;
        let scrollFrame = 0;
        let keyboardOpen = false;
        const activeField = () => {
            const el = document.activeElement;
            return el && form.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) ? el : null;
        };
        const revealField = () => {
            cancelAnimationFrame(scrollFrame);
            scrollFrame = requestAnimationFrame(() => {
                const field = activeField();
                if (!field || !keyboardOpen) return;
                const rect = field.getBoundingClientRect();
                const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
                const visibleTop = viewport ? viewport.offsetTop : 0;
                const margin = 22;
                if (rect.bottom > visibleBottom - margin || rect.top < visibleTop + margin) {
                    const delta = rect.bottom > visibleBottom - margin
                        ? rect.bottom - (visibleBottom - margin)
                        : rect.top - (visibleTop + margin);
                    window.scrollBy({ top: delta, left: 0, behavior: 'smooth' });
                }
            });
        };
        const updateViewport = () => {
            keyboardOpen = !!viewport && viewport.height < window.innerHeight * 0.78;
            if (keyboardOpen) revealField();
        };
        form.addEventListener('focusin', (event) => {
            if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) {
                setTimeout(() => { updateViewport(); revealField(); }, 180);
                setTimeout(revealField, 450);
            }
        });
        form.addEventListener('focusout', () => {
            setTimeout(() => { if (!activeField()) keyboardOpen = false; }, 120);
        });
        if (viewport) {
            viewport.addEventListener('resize', updateViewport, { passive: true });
            viewport.addEventListener('scroll', revealField, { passive: true });
        }
        window.addEventListener('orientationchange', () => setTimeout(updateViewport, 300));
        updateViewport();
    },
    
    // ============================================
    // NETWORK STATUS
    // ============================================
    initNetworkStatus: function() {
        this.updateOnlineStatus();
        window.addEventListener('online', () => this.updateOnlineStatus());
        window.addEventListener('offline', () => this.updateOnlineStatus());
    },
    
    updateOnlineStatus: function() {
        const isOnline = navigator.onLine;
        document.body.classList.toggle('offline', !isOnline);
        
        if (!isOnline) {
            this.showError('You are offline. Please check your connection.');
        }
    },
    
    // ============================================
    // TRUSTED DEVICE
    // ============================================
    checkTrustedDevice: function() {
        // A trusted-device marker or cached profile is not proof of authentication.
        // Automatic redirects are handled by restoreVerifiedLoginSession() only
        // after Supabase confirms the live session and matching database profile.
        return false;
    },
    
    generateDeviceId: function() {
        const data = [
            navigator.userAgent,
            navigator.language,
            screen.width,
            screen.height,
            new Intl.DateTimeFormat().resolvedOptions().timeZone
        ].join('|');
        
        let hash = 0;
        for (let i = 0; i < data.length; i++) {
            hash = ((hash << 5) - hash) + data.charCodeAt(i);
            hash |= 0;
        }
        return Math.abs(hash).toString(16);
    },
   // ============================================
// STAFF LOGIN - OPTIMIZED: QUERY ONLY THE ENTERED ACCOUNT
// ============================================
verifyStaffLogin: async function(identifier, password) {
    try {
        const cleanIdentifier = String(identifier || '').trim();
        if (!cleanIdentifier || !this.supabase) return null;

        // Do NOT download the entire staff table. Query only the account being used.
        let query = this.supabase
            .from('staff_records')
            .select('id, email, first_name, other_names, department, designation, login_enabled, status, password_hash')
            .limit(1);

        if (cleanIdentifier.includes('@')) {
            query = query.eq('email', cleanIdentifier);
        } else {
            query = query.eq('id', cleanIdentifier);
        }

        const { data, error } = await query.maybeSingle();
        if (error) {
            console.warn('⚠️ Staff lookup error:', error.message);
            return null;
        }

        const staff = data;
        if (!staff) return null;

        if (!staff.login_enabled) {
            this.showError('❌ Your account has been disabled. Please contact administration.');
            trackGALogin('login_blocked_disabled', {
                'event_category': 'Authentication',
                'event_label': staff.email,
                'reason': 'account_disabled'
            });
            return null;
        }

        if (String(staff.status || '').toLowerCase() !== 'active') {
            this.showError(`❌ Your account is not active. Status: ${staff.status}`);
            return null;
        }

        let storedPassword = staff.password_hash;
        try { storedPassword = atob(storedPassword); } catch (e) {}

        if (storedPassword !== password) return null;

        // Fetch the linked UUID and 2FA state in the same profile lookup.
        let uuid = staff.id;
        let twoFactorEnabled = false;
        let twoFactorSecret = null;
        let twoFactorVerified = false;
        let linkedProfile = null;

        try {
            const { data: profile, error: profileError } = await this.supabase
                .from('consolidated_user_profiles_table')
                .select('*')
                .ilike('email', staff.email.trim())
                .maybeSingle();

            if (profileError) throw profileError;
            linkedProfile = profile;
            if (linkedProfile?.user_id) uuid = linkedProfile.user_id;
            if (linkedProfile && ['student', 'lecturer'].includes(String(linkedProfile.role || '').toLowerCase())) {
                const approved = ['approved', 'active'].includes(String(linkedProfile.status || '').toLowerCase());
                if (!approved || linkedProfile.login_enabled === false) {
                    this.showError('Your account is awaiting institution administrator approval. You will be able to sign in once approved.');
                    return null;
                }
            }
            twoFactorEnabled = !!linkedProfile?.two_factor_enabled;
            twoFactorSecret = linkedProfile?.two_factor_secret || null;
            twoFactorVerified = !!linkedProfile?.two_factor_verified;
        } catch (e) {
            console.warn('⚠️ Could not load staff profile/2FA state');
        }

        trackGALogin('staff_login_success', {
            'event_category': 'Authentication',
            'event_label': staff.email,
            'staff_id': staff.id
        });

        return {
            user_id: uuid,
            staff_id: staff.id,
            id: staff.id,
            email: staff.email,
            full_name: `${staff.first_name} ${staff.other_names || ''}`.trim(),
            role: linkedProfile?.role || (/lecturer/i.test(staff.designation || '') ? 'lecturer' : 'staff'),
            program: linkedProfile?.program || linkedProfile?.department || staff.department,
            department: linkedProfile?.department || staff.department || '',
            school: linkedProfile?.school || linkedProfile?.school_name || linkedProfile?.department || staff.department || '',
            school_name: linkedProfile?.school_name || linkedProfile?.school || '',
            campus: linkedProfile?.campus || '',
            institution_id: linkedProfile?.institution_id || staff.institution_id || null,
            is_staff: true,
            login_enabled: staff.login_enabled,
            status: staff.status,
            two_factor_enabled: twoFactorEnabled,
            two_factor_secret: twoFactorSecret,
            two_factor_verified: twoFactorVerified,
            staff_record: staff
        };
    } catch (error) {
        console.error('❌ Staff verification error:', error);
        return null;
    }
},
  // ============================================
// EXECUTE LOGIN - OPTIMIZED
// ============================================
resolveInstitutionContext: async function(schoolCode, registrationNumber) {
    const code = String(schoolCode || '').trim();
    if (!code) throw new Error('Enter your institution school code.');
    // Reuse the verified gate result for ordinary institution checks. Keep
    // registration-number-specific lookups on the server-side resolver.
    if (!registrationNumber) {
        try {
            const raw = sessionStorage.getItem('campus_nexus_institution_context');
            const cached = raw ? JSON.parse(raw) : null;
            if (cached?.institution_id && cached?.school_code &&
                String(cached.school_code).trim().toLowerCase() === code.toLowerCase()) return cached;
        } catch (cacheError) {
            console.warn('[Campus Nexus] Verified institution context cache unavailable:', cacheError);
        }
    }
    if (!this.supabase?.functions?.invoke) throw new Error('Institution lookup service is unavailable. Please refresh and try again.');
    const { data, error } = await this.supabase.functions.invoke('resolve-institution', {
        body: { school_code: code, registration_number: registrationNumber || null }
    });
    if (error) {
        console.error('[Campus Nexus] Institution Edge Function failed:', error);
        throw new Error('Institution lookup is temporarily unavailable. Please try again.');
    }
    const institution = data?.institution || null;
    if (!data?.success || !institution?.institution_id) {
        throw new Error(data?.error || 'This school code was not recognised.');
    }
    return institution;
},

enforceInstitutionLmsAccess: async function(profile) {
    const role = String(profile?.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!['student','lecturer','staff'].includes(role)) return true;
    try {
        if (!this.supabase?.rpc) throw new Error('Institution LMS access could not be verified. Please refresh and try again.');

        const params = new URLSearchParams(window.location.search);
        const schoolCode = String(
            params.get('school_code') ||
            sessionStorage.getItem('campus_nexus_school_code') ||
            profile?.school_code ||
            profile?.institution_code ||
            ''
        ).trim();
        let institutionId = String(profile?.institution_id || '').trim();

        if (!institutionId && schoolCode) {
            const context = await this.resolveInstitutionContext(schoolCode);
            institutionId = String(context.institution_id);
        }
        if (!institutionId) {
            throw new Error('Your account is not linked to an institution. Contact your institution administrator.');
        }

        const { data: institution, error: institutionError } = await this.supabase
            .from('institutions')
            .select('id,school_code,status')
            .eq('id', institutionId)
            .maybeSingle();
        if (institutionError || !institution?.id || !institution?.school_code) {
            throw new Error('Your institution could not be verified. LMS access is paused for security.');
        }
        if (schoolCode && schoolCode.toLowerCase() !== String(institution.school_code).toLowerCase()) {
            throw new Error('This account does not belong to the selected institution.');
        }

        const { data: access, error: accessError } = await this.supabase.rpc(
            'check_institution_portal_login',
            { p_school_code: institution.school_code, p_product: 'lms' }
        );
        if (accessError) {
            console.error('[Campus Nexus] LMS login entitlement check failed:', accessError);
            throw new Error('LMS access could not be verified. Please try again or contact your institution administrator.');
        }
        if (!access?.enabled) {
            throw new Error(access?.message || 'LMS login is disabled for your institution. Use Examination Login if it is enabled.');
        }
        return true;
    } catch (error) {
        try { await this.supabase?.auth?.signOut({ scope: 'local' }); } catch (_) {}
        throw error;
    }
},

executeLogin: async function(identifier, password, captchaToken) {
    if (!this.supabase) throw new Error('Authentication service not available');

    let profileData = null;
    let isStaff = false;

    // One targeted staff lookup instead of loading every staff record twice.
    const staffProfile = await this.verifyStaffLogin(identifier, password);
    if (staffProfile) {
        // A legacy staff_records password match is not a Supabase Auth session.
        // Android PIN/biometric unlock requires a real, refreshable Auth session.
        // Authenticate the same staff identity before completing portal login.
        let staffAuth = await this.supabase.auth.signInWithPassword({
            email: staffProfile.email,
            password: password
        }, captchaToken ? { captchaToken } : undefined);
        if (staffAuth.error || !staffAuth.data?.session?.refresh_token || !staffAuth.data?.user?.id) {
            // Some staff accounts are provisioned through the server-side username resolver.
            // Ask it for a short-lived Supabase Auth session; never store the staff password.
            try {
                const resolved = await this.supabase.functions.invoke('username-login', {
                    body: { username: staffProfile.email, password: password }
                });
                if (!resolved.error && resolved.data?.access_token && resolved.data?.refresh_token) {
                    staffAuth = await this.supabase.auth.setSession({
                        access_token: resolved.data.access_token,
                        refresh_token: resolved.data.refresh_token
                    });
                }
            } catch (resolverError) {
                console.warn('Staff Auth session resolver unavailable:', resolverError);
            }
        }
        const authenticatedStaffUser = staffAuth.data?.user || staffAuth.data?.session?.user;
        const authenticatedStaffSession = staffAuth.data?.session;
        if (staffAuth.error || !authenticatedStaffUser?.id || !authenticatedStaffSession?.refresh_token) {
            throw new Error('Your staff password was accepted by the legacy staff directory, but this staff account is not yet linked to a secure Campus Nexus sign-in. Ask your institution administrator to complete staff account migration before using this login.');
        }
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(staffProfile.user_id || '')) &&
            String(staffProfile.user_id).toLowerCase() !== String(authenticatedStaffUser.id).toLowerCase()) {
            await this.supabase.auth.signOut({scope:'local'});
            throw new Error('The staff directory record is linked to a different Campus Nexus account. Contact your institution administrator.');
        }
        staffProfile.user_id = authenticatedStaffUser.id;

        // Resolve linked staff accounts through their authenticated Campus Nexus UUID.
        // Staff-record IDs are text IDs, so never use them as auth UUIDs.
        if (staffProfile.user_id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(staffProfile.user_id))) {
            try {
                const { data: memberships, error: membershipError } = await this.supabase
                    .from('institution_users')
                    .select('institution_id, role, status')
                    .eq('user_id', staffProfile.user_id)
                    .eq('role', 'institution_admin')
                    .eq('status', 'active');
                if (!membershipError && Array.isArray(memberships) && memberships.length) {
                    staffProfile.role = 'institution_admin';
                    staffProfile.institution_id = memberships[0].institution_id;
                } else if (membershipError) {
                    console.warn('Staff institution membership lookup unavailable:', membershipError.message);
                }
            } catch (roleResolutionError) {
                console.warn('Staff role resolution fell back to the linked profile:', roleResolutionError);
            }
        }
        const selectedSchoolCode = (new URLSearchParams(window.location.search).get('school_code') ||
            sessionStorage.getItem('campus_nexus_school_code') || '').trim();
        if (selectedSchoolCode && !['superadmin', 'super_admin'].includes(String(staffProfile.role || '').toLowerCase())) {
            const institutionContext = await this.resolveInstitutionContext(selectedSchoolCode);
            if (!staffProfile.institution_id || staffProfile.institution_id !== institutionContext.institution_id) {
                throw new Error('This staff account does not belong to the selected institution. Check the school code or use your institution login link.');
            }
        }
        profileData = staffProfile;
        isStaff = true;
        await this.enforceInstitutionLmsAccess(profileData);
        trackGALogin('staff_login', {
            'event_category': 'Authentication',
            'event_label': identifier,
            'role': staffProfile.role
        });
        return { profileData, isStaff, authSession: authenticatedStaffSession };
    }

    try {
        let authData = null;
        let authError = null;

        if (identifier.includes('@')) {
            // Use Supabase Auth's password-grant response as the single
            // authoritative source of both access and refresh tokens. The
            // embedded Android WebView has repeatedly returned a successful
            // user response while the SDK storage snapshot omitted the session.
            const appConfig = window.APP_CONFIG || window.CAMPUS_NEXUS_CONFIG || {};
            const authBase = String(appConfig.SUPABASE_URL || this.supabase.supabaseUrl ||
                'https://irahplkvocaakjxuisto.supabase.co').replace(/\/+$/, '');
            // Supabase JS does not expose supabaseKey as a stable public property.
            // Use the exact anon/publishable key loaded by the canonical app config.
            // Match the publishable key used by initSupabase() above.
            // Supabase JS v2 does not expose the API key through a stable
            // public client property, and login.html intentionally does not
            // load the legacy portal config.js.
            const publicKey = appConfig.SUPABASE_ANON_KEY ||
                appConfig.SUPABASE_PUBLISHABLE_KEY ||
                'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';
            if (!publicKey) {
                throw new Error('Campus Nexus sign-in configuration is incomplete. Reload the page or contact support.');
            }
            let tokenResponse;
            let tokenPayload = {};
            try {
                tokenResponse = await fetch(authBase + '/auth/v1/token?grant_type=password', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'apikey': publicKey
                    },
                    // Only send CAPTCHA metadata when a real Turnstile token exists.
                    // A null token is not a valid provider CAPTCHA response.
                    body: JSON.stringify({
                        email: identifier.trim(),
                        password,
                        ...(captchaToken ? { gotrue_meta_security: { captcha_token: captchaToken } } : {})
                    })
                });
                tokenPayload = await tokenResponse.json().catch(() => ({}));
            } catch (networkError) {
                authError = new Error('Could not contact secure sign-in. Check your internet connection and try again.');
            }

            if (!authError && (!tokenResponse?.ok || !tokenPayload.access_token ||
                !tokenPayload.refresh_token || !tokenPayload.user?.id)) {
                const authMessage = tokenPayload.msg || tokenPayload.message ||
                    tokenPayload.error_description || tokenPayload.error ||
                    'Supabase did not return a complete sign-in session.';
                authError = new Error(authMessage);
            }

            if (!authError) {
                // Keep the exact tokens returned by the successful password
                // grant even if WebView persistence is delayed. Never fabricate
                // a refresh token or accept a session belonging to another user.
                authData = {
                    user: tokenPayload.user,
                    session: { ...tokenPayload, user: tokenPayload.user }
                };
                // Make the provider-issued session immediately available to the
                // deferred Android native-auth script in this same login WebView.
                window.__CN_AUTHENTICATED_SESSION = authData.session;
                // Keep the untouched password-grant tokens until the common
                // secure-session handoff. Calling setSession here can rotate the
                // refresh token before native storage has persisted it.
                console.info('[Campus Nexus Auth] Password grant received:', {
                    httpStatus: tokenResponse.status,
                    hasAccessToken: !!tokenPayload.access_token,
                    hasRefreshToken: !!tokenPayload.refresh_token,
                    refreshTokenLength: typeof tokenPayload.refresh_token === 'string'
                        ? tokenPayload.refresh_token.length : 0,
                    hasUserId: !!tokenPayload.user?.id
                });
            }
        } else {
            // First try the existing staff ID flow above. Otherwise authenticate a
            // username through the server-side resolver using the same password.
            const usernameResult = await this.supabase.functions.invoke('username-login', {
                body: { username: identifier, password, captcha_token: captchaToken }
            });

            if (usernameResult.error || !usernameResult.data?.access_token || !usernameResult.data?.refresh_token) {
                authError = usernameResult.error || new Error('Invalid username or password');
            } else {
                const sessionResult = await this.supabase.auth.setSession({
                    access_token: usernameResult.data.access_token,
                    refresh_token: usernameResult.data.refresh_token
                });
                authData = {
                    user: sessionResult.data?.user || sessionResult.data?.session?.user || usernameResult.data.user,
                    // Preserve the refreshable session produced by setSession.
                    // The previous code kept only the user object, which made
                    // username/staff-ID logins fail the secure-token check.
                    session: sessionResult.data?.session || null
                };
                authError = sessionResult.error;
            }
        }

        if (authError) {
            // Persist failed authentication centrally; never send or store the password.
            this.supabase.functions.invoke('record-failed-login', {
                body: { identifier: String(identifier || '').trim(), attempt_type: 'invalid_credentials', page_path: window.location.pathname, details: { stage: 'supabase_authentication' } }
            }).then(({ error }) => {
                if (error) console.warn('Failed-login audit event could not be recorded:', error.message);
            }).catch(error => console.warn('Failed-login audit request failed:', error));

            this.recordFailedAttempt();
            trackGALogin('login_failed', {
                'event_category': 'Authentication',
                'event_label': identifier,
                'error': authError.message,
                'reason': 'invalid_credentials'
            });

            if (/captcha|security verification|turnstile/i.test(authError.message)) {
                console.error('[Campus Nexus] Supabase CAPTCHA rejected or requires a provider token:', authError.message);
                throw new Error('Security verification was not accepted by the authentication service. Your password has not been verified as incorrect. Reload and retry the security check.');
            } else if (authError.message.includes('Invalid login credentials')) {
                throw new Error('Invalid username/email or password');
            } else if (authError.message.includes('Email not confirmed')) {
                throw new Error('Please verify your email');
            } else {
                throw new Error('Login failed. Please try again.');
            }
        }

        if (!authData.user) throw new Error('No user found');

        // Ensure the password-auth session is fully present before calling the
        // authenticated self-profile RPC (important on slower mobile connections).
        // Treat getSession as a best-effort storage read only. Android WebView
        // and mobile browsers can reject or lag this read even after Supabase
        // has returned a valid password-grant session. Never discard that grant
        // because the secondary storage lookup failed.
        let sessionState = null;
        try {
            const sessionRead = await this.supabase.auth.getSession();
            if (!sessionRead.error) sessionState = sessionRead.data || null;
            else console.warn('Post-auth session storage read failed; checking the password-grant response:', sessionRead.error.message);
        } catch (sessionReadError) {
            console.warn('Post-auth session storage read threw; checking the password-grant response:', sessionReadError?.message || sessionReadError);
        }

        // A stale/incomplete local session can have the correct user ID but
        // still lack its refresh token. Do not accept that session for Android
        // device enrollment: restore the complete session returned by the
        // successful password authentication first.
        // Refresh tokens are opaque provider-issued values. Validate that
        // one is present, but do not impose an undocumented minimum length:
        // token formats can change and short opaque values are still valid.
        const sessionHasRefreshToken = value =>
            !!value && typeof value.refresh_token === 'string' && value.refresh_token.trim().length > 0;

        // The password grant response is the authoritative source for this login.
        // Some embedded Android WebViews return the authenticated user and tokens
        // before the storage-backed getSession() snapshot has caught up; in a few
        // SDK response shapes session.user is omitted even though data.user exists.
        // Bind that response to the exact user returned by the same password grant.
        const passwordGrantSession = authData.session &&
            sessionHasRefreshToken(authData.session) &&
            authData.user?.id
                ? { ...authData.session, user: authData.session.user || authData.user }
                : null;

        if ((!sessionState?.session ||
             sessionState.session.user?.id !== authData.user.id ||
             !sessionHasRefreshToken(sessionState.session)) &&
            passwordGrantSession?.access_token) {
            const restored = await this.supabase.auth.setSession({
                access_token: passwordGrantSession.access_token,
                refresh_token: passwordGrantSession.refresh_token
            });
            if (restored.error) {
                console.warn('Embedded WebView session persistence lagged; retaining the verified password-grant session:', restored.error.message);
            }
            sessionState = {
                session: restored.data?.session?.user?.id === authData.user.id &&
                    sessionHasRefreshToken(restored.data.session)
                    ? restored.data.session
                    : passwordGrantSession
            };
        }

        // Never discard a valid refresh token issued by this exact successful
        // password grant just because the WebView's local storage read is stale.
        if ((!sessionState?.session ||
             sessionState.session.user?.id !== authData.user.id ||
             !sessionHasRefreshToken(sessionState.session)) &&
            passwordGrantSession) {
            sessionState = { session: passwordGrantSession };
        }

        if (!sessionState?.session ||
            sessionState.session.user?.id !== authData.user.id ||
            !sessionHasRefreshToken(sessionState.session)) {
            throw new Error('Your login session was not fully established. Campus Nexus did not receive a secure refresh token. Please sign in again.');
        }

        // Read only this authenticated user's own profile through a secure RPC.
        const { data: profile, error: profileError } = await this.supabase
            .rpc('get_my_login_profile');

        if (profileError) {
            console.error('Own-profile RPC failed:', profileError);
            await this.supabase.auth.signOut();
            throw new Error('Could not load your account profile: ' + profileError.message);
        }
        if (!profile || profile.user_id !== authData.user.id) {
            console.error('Own-profile RPC returned no matching profile', {
                authUserId: authData.user.id,
                returnedProfile: !!profile,
                returnedUserId: profile?.user_id || null
            });
            await this.supabase.auth.signOut();
            throw new Error('Your sign-in succeeded, but your Campus Nexus profile could not be loaded. Please contact support.');
        }

        // Resolve privileged roles from authoritative Campus Nexus records.
        // An active institution_users membership takes precedence over a generic
        // profile role such as "admin"; platform superadmin status is checked server-side.
        try {
            const [membershipResult, superadminResult] = await Promise.all([
                this.supabase
                    .from('institution_users')
                    .select('institution_id, role, status')
                    .eq('user_id', authData.user.id)
                    .eq('role', 'institution_admin')
                    .eq('status', 'active'),
                this.supabase.rpc('is_current_user_superadmin')
            ]);

            if (superadminResult.error) {
                console.warn('Platform superadmin role check unavailable:', superadminResult.error.message);
            } else if (superadminResult.data === true ||
                superadminResult.data?.is_superadmin === true) {
                profile.role = 'superadmin';
            } else if (!membershipResult.error && Array.isArray(membershipResult.data) &&
                membershipResult.data.length > 0) {
                profile.role = 'institution_admin';
                profile.institution_id = membershipResult.data[0].institution_id;
            } else if (membershipResult.error) {
                console.warn('Institution membership lookup unavailable:', membershipResult.error.message);
            }
        } catch (roleResolutionError) {
            console.warn('Role resolution fell back to the verified profile role:', roleResolutionError);
        }

        // Enforce the institution selected by the school-code gate. Platform superadmins
        // remain cross-institution users; all other accounts must belong to this school.
        const selectedSchoolCode = (new URLSearchParams(window.location.search).get('school_code') ||
            sessionStorage.getItem('campus_nexus_school_code') || '').trim();
        if (selectedSchoolCode && !['superadmin', 'super_admin'].includes(String(profile.role || '').toLowerCase())) {
            const institutionContext = await this.resolveInstitutionContext(selectedSchoolCode);
            if (!profile.institution_id || profile.institution_id !== institutionContext.institution_id) {
                await this.supabase.auth.signOut();
                throw new Error('This account does not belong to the selected institution. Check the school code or use your institution login link.');
            }
        }

        const validStatuses = ['approved', 'active'];
        if (!validStatuses.includes(String(profile.status || '').toLowerCase()) || profile.login_enabled === false) {
            await this.supabase.auth.signOut({ scope: 'local' });
            throw new Error('Your account is awaiting institution administrator approval. You will be able to sign in once approved.');
        }

        await this.enforceInstitutionLmsAccess(profile);

        return {
            authSession: sessionState.session,
            profileData: {
                user_id: profile.user_id,
                email: profile.email || identifier,
                full_name: profile.full_name || 'Student',
                role: profile.role || 'student',
                program: profile.program || profile.department,
                staff_id: profile.staff_id || null,
                is_staff: false,
                two_factor_enabled: !!profile.two_factor_enabled,
                two_factor_secret: profile.two_factor_secret || null,
                two_factor_verified: !!profile.two_factor_verified,
                institution_id: profile.institution_id || null
            },
            isStaff: false
        };
    } catch (error) {
        console.error('❌ Student login error:', error);
        trackGALogin('login_failed', {
            'event_category': 'Authentication',
            'event_label': identifier,
            'error': error.message,
            'reason': 'exception'
        });
        throw error;
    }
},
    // ============================================
    // LOGIN HANDLER - WITH 2FA SUPPORT
    // ============================================
    // ============================================
    // ============================================
    // ARITHMETIC CAPTCHA FALLBACK (SERVER VERIFIED)
    // ============================================
    showArithmeticFallback: async function(message) {
        const form = document.getElementById('loginForm');
        const panel = document.getElementById('arithmeticFallback');
        const question = document.getElementById('arithmeticQuestion');
        const answer = document.getElementById('arithmeticAnswer');
        const status = document.getElementById('turnstileStatus');
        if (!form || !panel || !question || !this.supabase) return false;
        panel.hidden = false;
        if (status) { status.textContent = message || 'Cloudflare verification is unavailable. Complete this alternative security check.'; status.dataset.state = 'warning'; }
        try {
            const { data, error } = await this.supabase.functions.invoke('login-arithmetic-challenge', { body: { action: 'challenge' } });
            if (error || !data?.success || !data.challenge || !data.signature) throw new Error('Alternative security verification is temporarily unavailable. Please refresh and try again.');
            form.dataset.arithmeticChallenge = data.challenge;
            form.dataset.arithmeticSignature = data.signature;
            question.textContent = String(data.a) + ' + ' + String(data.b) + ' = ?';
            answer.value = '';
            answer.focus();
            return true;
        } catch (error) {
            question.textContent = 'Security check unavailable';
            if (status) { status.textContent = error.message || 'Security verification is unavailable. Please retry.'; status.dataset.state = 'error'; }
            return false;
        }
    },

    verifyArithmeticFallback: async function() {
        const form = document.getElementById('loginForm');
        const answer = document.getElementById('arithmeticAnswer');
        const challenge = form?.dataset.arithmeticChallenge || '';
        const signature = form?.dataset.arithmeticSignature || '';
        if (!challenge || !signature || !answer?.value.trim()) throw new Error('Complete the arithmetic security check before signing in.');
        const { data, error } = await this.supabase.functions.invoke('login-arithmetic-challenge', {
            body: { action: 'verify', challenge, signature, answer: answer.value.trim() }
        });
        if (error || data?.success !== true || data?.verified !== true) {
            await this.showArithmeticFallback(data?.error || 'Incorrect answer. A new security question has been generated.');
            throw new Error(data?.error || 'Incorrect security answer. Please try the new question.');
        }
        form.dataset.arithmeticChallenge = '';
        form.dataset.arithmeticSignature = '';
        return true;
    },

    // ============================================
    // CLOUDFLARE TURNSTILE - SERVER-SIDE VERIFICATION
    // ============================================
    verifyCloudflareTurnstile: async function() {
        const form = document.getElementById('loginForm');
        const token = form?.querySelector('[name="cf-turnstile-response"]')?.value?.trim() || '';

        if (!token) {
            throw new Error('Please complete the Cloudflare security verification.');
        }

        if (!this.supabase) {
            throw new Error('Authentication service not available');
        }

        try {
            const { data, error } = await this.supabase.functions.invoke(
                'cloudflare-turnstile',
                { body: { token } }
            );

            if (error) {
                console.error('❌ Turnstile Edge Function error:', error);
                throw new Error('Cloudflare security verification is unavailable. Please try again.');
            }

            if (!data || data.success !== true) {
                console.warn('⚠️ Turnstile verification rejected:', data?.error || 'Unknown error');
                throw new Error('Cloudflare security verification failed. Please try again.');
            }

            console.log('✅ Cloudflare Turnstile verification passed');
            return true;
        } catch (error) {
            console.error('❌ Cloudflare Turnstile verification error:', error);

            try {
                // reset() accepts a widget ID, not the DOM element. With the
                // auto-rendered single login widget, omitting the ID is correct.
                if (window.turnstile && typeof window.turnstile.reset === 'function') {
                    window.turnstile.reset();
                }
                if (form) {
                    form.dataset.turnstileReady = 'false';
                    form.dataset.turnstileTokenAt = '';
                }
            } catch (_) {}

            throw error instanceof Error
                ? error
                : new Error('Cloudflare security verification failed. Please try again.');
        }
    },

    handleLogin: async function(e) {
        e.preventDefault();
        
        if (this.isRateLimited()) return;
        if (this.state.isLoggingIn) return;
        
        const identifier = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;
        const loginButton = document.getElementById('loginButton');
        const buttonText = document.querySelector('.button-text');
        
        const honeypot = document.getElementById('honeypot');
        if (honeypot && honeypot.value) {
            this.addRateLimitRequest();
            return;
        }
        
        const csrfInput = document.getElementById('csrf_token');
        if (csrfInput && !this.validateCSRFToken(csrfInput.value)) {
            return;
        }
        
        if (!identifier) {
            this.showError('Please enter username, email address, or staff ID');
            this.recordFailedAttempt();
            this.addRateLimitRequest();
            
            // ✅ Track empty login attempt
            trackGALogin('login_attempt_empty', {
                'event_category': 'Authentication',
                'event_label': 'empty_identifier',
                'reason': 'empty_email'
            });
            return;
        }
        
        if (!password || password.length < 6) {
            this.showError('Password must be at least 6 characters');
            this.recordFailedAttempt();
            this.addRateLimitRequest();
            
            // ✅ Track weak password attempt
            trackGALogin('login_attempt', {
                'event_category': 'Authentication',
                'event_label': identifier,
                'reason': 'weak_password'
            });
            return;
        }
        
        if (this.checkFailedAttempts(identifier)) {
            this.addRateLimitRequest();
            return;
        }
        
        this.clearError();
        this.clearSuccess();
        this.state.isLoggingIn = true;
        loginButton.disabled = true;
        buttonText.innerHTML = '<span class="spinner"></span> Logging in...';
        
        this.addRateLimitRequest();
        
        // ✅ Track login attempt
        trackGALogin('login_attempt', {
            'event_category': 'Authentication',
            'event_label': identifier,
            'method': 'password'
        });
        
        try {
            console.log(`🔐 Logging in: ${identifier}`);
            // Cloudflare must pass before any credential authentication.
            console.log('🛡️ Verifying Cloudflare Turnstile...');
const loginForm = document.getElementById('loginForm');
            let captchaToken = loginForm?.querySelector('[name="cf-turnstile-response"]')?.value?.trim() || '';
            const tokenAge = Date.now() - Number(loginForm?.dataset.turnstileTokenAt || 0);
            const turnstileValid = !!captchaToken && loginForm?.dataset.turnstileReady === 'true' &&
                !!loginForm?.dataset.turnstileTokenAt && tokenAge <= 240000;
            if (turnstileValid) {
                // Primary path: Cloudflare Turnstile token.
            } else if (loginForm?.dataset.arithmeticChallenge && loginForm?.dataset.arithmeticSignature) {
                await this.verifyArithmeticFallback();
                captchaToken = null;
            } else {
                try { if (window.turnstile && typeof window.turnstile.reset === 'function') window.turnstile.reset(); } catch (_) {}
                throw new Error('Complete the security verification before signing in.');
            }

            const result = await this.executeLogin(identifier, password, captchaToken);
            
            this.resetFailedAttempts();
            
            const has2FA = !!(result.profileData.two_factor_enabled && result.profileData.two_factor_secret);
            
            if (has2FA) {
                sessionStorage.setItem('pending_login_data', JSON.stringify({
                    profile: result.profileData,
                    isStaff: result.isStaff,
                    authSession: result.authSession || null
                }));
                
                // ✅ Track 2FA required
                trackGALogin('login_2fa_required', {
                    'event_category': 'Authentication',
                    'event_label': identifier,
                    'user_id': result.profileData.user_id
                });
                
                this.show2FAModal();
                loginButton.disabled = false;
                buttonText.textContent = 'Sign In';
                this.state.isLoggingIn = false;
                return;
            }
            
            const secureToken = this.generateSecureToken();
            await this.completeLogin(result.profileData, secureToken, result.isStaff, result.authSession || null);
            
        } catch (error) {
            console.error('💥 Login error:', error);

            // Turnstile tokens are single-use. Supabase Auth rejects reused
            // tokens as timeout-or-duplicate. Force a fresh challenge after
            // every failed authentication attempt.
            try {
                const form = document.getElementById('loginForm');
                const widget = form?.querySelector('.cf-turnstile');
                const widgetId = widget?.dataset.cnWidgetId;
                if (form) {
                    form.dataset.turnstileReady = 'false';
                    form.dataset.turnstileTokenAt = '';
                }
                if (window.turnstile && typeof window.turnstile.reset === 'function') {
                    if (widgetId) window.turnstile.reset(widgetId);
                    else window.turnstile.reset();
                }
            } catch (resetError) {
                console.warn('[Campus Nexus] Could not refresh Turnstile after failed login:', resetError);
            }
            
            // ✅ Track login failure
            trackGALogin('login_failed', {
                'event_category': 'Authentication',
                'event_label': identifier,
                'error': error.message
            });
            
            const errorMessage = String(error?.message || '').toLowerCase();

            if (
                this.supabase &&
                !errorMessage.includes('cloudflare') &&
                !errorMessage.includes('turnstile') &&
                !errorMessage.includes('security verification')
            ) {
                try {
                    await this.supabase.auth.signOut();
                } catch (signOutError) {}
            }
            
            if (error.message.includes('busy') || error.message.includes('timeout')) {
                this.showError('⏰ Server is busy. Please wait 10 seconds and try again.');
            } else {
                this.showError(error.message || 'Login failed');
            }
            
        } finally {
            this.state.isLoggingIn = false;
            loginButton.disabled = false;
            buttonText.textContent = 'Sign In';
        }
    },
    
    // ============================================
    // SESSION MANAGEMENT
    // ============================================
    startSessionMonitoring: function() {
        this.sessionCheckInterval = setInterval(() => {
            this.checkSessionHealth();
        }, 30000);
    },
    
    checkSessionHealth: function() {
        const sessionExpires = localStorage.getItem('session_expires');
        if (sessionExpires) {
            const expires = parseInt(sessionExpires);
            const now = Math.floor(Date.now() / 1000);
            
            if ((expires - now) < 300) {
                this.showSessionWarning();
            }
            
            if (now > expires) {
                this.forceLogout('Your session has expired');
            }
        }
    },
    
    showSessionWarning: function() {
        const warning = document.getElementById('sessionWarning');
        const timer = document.getElementById('sessionTimer');
        
        if (warning && timer) {
            const expires = parseInt(localStorage.getItem('session_expires'));
            const now = Math.floor(Date.now() / 1000);
            const remaining = Math.max(0, expires - now);
            const minutes = Math.floor(remaining / 60);
            const seconds = remaining % 60;
            timer.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
            warning.style.display = 'block';
        }
    },
    
    extendSession: function() {
        const expires = new Date();
        expires.setHours(expires.getHours() + 24);
        localStorage.setItem('session_expires', Math.floor(expires.getTime() / 1000));
        
        const sessionId = localStorage.getItem('session_id');
        if (sessionId && this.supabase) {
            this.supabase
                .from('user_sessions')
                .update({
                    expires_at: expires.toISOString(),
                    last_activity: new Date().toISOString()
                })
                .eq('id', sessionId)
                .then(() => {
                    const warning = document.getElementById('sessionWarning');
                    if (warning) warning.style.display = 'none';
                    this.showSuccess('✅ Session extended successfully');
                    setTimeout(() => this.clearSuccess(), 3000);
                })
                .catch(() => {});
        }
    },
    
    forceLogout: function(message) {
        ['userProfile','session_id','session_expires','campus_nexus_school_code',
         'campus_nexus_institution_context','campus_nexus_login_portal','pending_login_data']
            .forEach(key => { localStorage.removeItem(key); sessionStorage.removeItem(key); });
        sessionStorage.clear();

        // Track logout with Google Analytics
        trackGALogin('logout', {
            'event_category': 'Authentication',
            'reason': message || 'manual_logout'
        });
        
        if (message) {
            this.showError(message);
        }
        
        setTimeout(() => {
            window.location.replace('/platform/login.html?logout=1');
        }, 2000);
    },
    
    hashToken: async function(token) {
        const encoder = new TextEncoder();
        const data = encoder.encode(token);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    },
    
    parseUserAgent: function(userAgent) {
        if (!userAgent) return 'Unknown';
        
        const ua = userAgent.toLowerCase();
        
        let browser = 'Unknown';
        if (ua.includes('chrome') && !ua.includes('edg')) browser = 'Chrome';
        else if (ua.includes('firefox')) browser = 'Firefox';
        else if (ua.includes('safari') && !ua.includes('chrome')) browser = 'Safari';
        else if (ua.includes('edg')) browser = 'Edge';
        
        let os = 'Unknown';
        if (ua.includes('windows')) os = 'Windows';
        else if (ua.includes('mac')) os = 'macOS';
        else if (ua.includes('linux')) os = 'Linux';
        else if (ua.includes('android')) os = 'Android';
        else if (ua.includes('ios') || ua.includes('iphone')) os = 'iOS';
        
        let device = 'Desktop';
        if (ua.includes('mobile')) device = 'Mobile';
        else if (ua.includes('tablet')) device = 'Tablet';
        
        return `${browser} on ${os} (${device})`;
    },
    // ============================================
    // UPDATE LAST LOGIN - NON-BLOCKING FRIENDLY
    // ============================================
    updateLastLogin: async function(userId, email) {
        try {
            if (!this.supabase || !userId) return false;
            const now = new Date().toISOString();
            const { error } = await this.supabase
                .from('consolidated_user_profiles_table')
                .update({
                    last_login: now,
                    last_activity: now,
                    updated_at: now
                })
                .eq('user_id', userId);
            if (error) console.warn('⚠️ Could not update last login:', error.message);
            return !error;
        } catch (error) {
            console.warn('⚠️ updateLastLogin failed:', error.message);
            return false;
        }
    },
    // ============================================
    // UPDATE LAST LOGIN INFO - FIXED
    // ============================================
    updateLastLoginInfo: function() {
        const info = document.getElementById('lastLoginInfo');
        if (!info) return;
        
        try {
            const userProfile = localStorage.getItem('userProfile');
            if (!userProfile) {
                info.innerHTML = `
                    <i data-feather="clock"></i>
                    <span>Sign in to see your last login activity</span>
                `;
                if (typeof feather !== 'undefined') feather.replace();
                return;
            }
            
            const profile = JSON.parse(userProfile);
            const userId = profile.user_id;
            
            if (!userId) {
                info.innerHTML = `
                    <i data-feather="clock"></i>
                    <span>Welcome! Please log in to see your activity.</span>
                `;
                if (typeof feather !== 'undefined') feather.replace();
                return;
            }
            
            if (this.supabase) {
                this.supabase
                    .from('user_sessions')
                    .select('login_time, device_info, ip_address')
                    .eq('user_id', userId)
                    .order('login_time', { ascending: false })
                    .limit(2)
                    .then(({ data, error }) => {
                        if (error || !data || data.length < 2) {
                            info.innerHTML = `
                                <i data-feather="clock"></i>
                                <span>Welcome ${profile.full_name || 'User'}!</span>
                            `;
                        } else {
                            const previousLogin = data[1];
                            const loginDate = new Date(previousLogin.login_time);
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
                            const device = previousLogin.device_info || 'Unknown Device';
                            
                            info.innerHTML = `
                                <i data-feather="clock"></i>
                                <span>Last login: ${dateStr} at ${timeStr} from ${device}</span>
                            `;
                        }
                        if (typeof feather !== 'undefined') feather.replace();
                    })
                    .catch((err) => {
                        console.warn('Error fetching session:', err);
                        info.innerHTML = `
                            <i data-feather="clock"></i>
                            <span>Welcome ${profile.full_name || 'User'}!</span>
                        `;
                        if (typeof feather !== 'undefined') feather.replace();
                    });
            }
        } catch (error) {
            console.error('❌ Error parsing profile:', error);
            localStorage.removeItem('userProfile');
            info.innerHTML = `
                <i data-feather="clock"></i>
                <span>Sign in to see your last login activity</span>
            `;
            if (typeof feather !== 'undefined') feather.replace();
        }
    },
    
    // ============================================
    // REDIRECT TO DASHBOARD
    // ============================================
    redirectToDashboard: function(profileData) {
        console.log('🚀 Redirecting securely...');

        const rawRole = String(profileData?.role || 'student')
            .normalize('NFKC')
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/g, '_')
            .replace(/_+/g, '_');

        const roleAliases = {
            administrator: 'admin',
            super_admin: 'superadmin',
            institution_admin: 'institution_admin',
            head_of_department: 'hod',
            nursinghod: 'nursing_hod',
            tvethod: 'tvet_hod',
            finance: 'finance_officer'
        };
        let role = roleAliases[rawRole] || rawRole;

        // Preserve explicit HOD roles even when the account is also marked as staff.
        if (role === 'staff') role = 'lecturer';

        const hodRoles = ['hod', 'nursing_hod', 'tvet_hod'];
        const roleRedirects = {
            // Legacy admin/administrator profiles belong to the institution admin portal.
            admin: '/platform/institution-admin',
            // Clean, extensionless route. The route shell loads the canonical dashboard.
            superadmin: '/platform/superadmin/',
            institution_admin: '/platform/institution-admin',
            student: '/platform/student.html#dashboard',
            lecturer: '/platform/lecturer.html',
            finance_officer: '/platform/finance/',
            // HODs use the dedicated department workspace, never the legacy admin dashboard.
            hod: '/platform/hod',
            nursing_hod: '/platform/hod',
            tvet_hod: '/platform/hod'
        };
        let redirectFile = roleRedirects[role] || 'index.html';

        // Honor a same-site deep link only for the matching portal role.
        // Reject protocol-relative/external URLs and routes for other user roles.
        try {
            const requested = new URLSearchParams(window.location.search).get('redirect');
            if (requested && requested.startsWith('/') && !requested.startsWith('//')) {
                const target = new URL(requested, window.location.origin);
                const path = target.pathname.toLowerCase();
                const isStudentRoute = role === 'student' && (
                    path === '/student' || path === '/student.html' ||
                    path === '/platform/student' || path === '/platform/student.html' ||
                    path.startsWith('/student/') ||
                    path === '/exam' || path === '/exam.html'
                );
                const isRoleDashboard = (
                    (role === 'student' && (path === '/student.html' || path === '/student' || path === '/platform/student' || path === '/platform/student.html')) ||
                    (role === 'admin' && (path === '/platform/institution-admin' || path === '/platform/institution-admin.html')) ||
                    (hodRoles.includes(role) && (path === '/platform/hod' || path === '/platform/hod/')) ||
                    (role === 'lecturer' && (path === '/lecturer.html' || path === '/lecturer' || path === '/platform/lecturer.html')) ||
                    (role === 'finance_officer' && (path === '/platform/finance' || path === '/platform/finance/' || path === '/platform/finance.html')) ||
                    (role === 'superadmin' && (
                        path === '/superadmin.html' || path === '/superadmin' ||
                        path === '/platform/superadmin' || path === '/platform/superadmin/'
                    )) ||
                    (role === 'institution_admin' && (
                        path === '/platform/institution-admin.html' ||
                        path === '/platform/institution-admin'
                    ))
                );
                if (isRoleDashboard || isStudentRoute) redirectFile = target.pathname + target.search + target.hash;
            }
        } catch (error) {
            console.warn('Ignoring invalid post-login redirect:', error?.message || error);
        }

        console.log(`🎯 Role: ${role} -> ${redirectFile}`);
        trackGALogin('redirect_to_dashboard', {
            'event_category': 'Navigation',
            'event_label': redirectFile,
            'role': role
        });

        document.body.style.opacity = '0';
        document.body.style.transition = 'opacity 0.3s ease';
        setTimeout(() => window.location.replace(redirectFile), 300);
    },
    
    // ============================================
    // MESSAGE HELPERS
    // ============================================
    showError: function(message) {
        const element = document.getElementById('errorMsg');
        if (element) {
            const errorText = element.querySelector('.error-text');
            if (errorText) {
                errorText.textContent = message;
            }
            element.style.display = 'flex';
            this.clearSuccess();
            // The page message sits behind an open two-factor popup, so repeat it there.
            const popupError = document.querySelector('.modal-overlay.active .popup-error');
            if (popupError) popupError.textContent = message;
        }
    },
    
    clearError: function() {
        document.querySelectorAll('.popup-error').forEach(el => { el.textContent = ''; });
        const element = document.getElementById('errorMsg');
        if (element) {
            element.style.display = 'none';
        }
    },
    
    showSuccess: function(message) {
        const element = document.getElementById('successMsg');
        if (element) {
            const successText = element.querySelector('.success-text');
            if (successText) {
                successText.textContent = message;
            }
            element.style.display = 'flex';
            this.clearError();
        }
    },
    
    clearSuccess: function() {
        const element = document.getElementById('successMsg');
        if (element) {
            element.style.display = 'none';
        }
    },

    // ============================================
    // GOOGLE LOGIN
    // ============================================
    initGoogleLogin: function() {
        var self = this;
        if (typeof google === 'undefined' || !google.accounts || !google.accounts.id) {
            console.warn('Google Identity Services is not ready; retrying shortly.');
            setTimeout(function() { self.initGoogleLogin(); }, 1000);
            return;
        }

        try {
            google.accounts.id.initialize({
                client_id: this.google.clientId,
                callback: function(response) {
                    if (response && response.credential) {
                        trackGALogin('google_login_click', {
                            event_category: 'Authentication',
                            method: 'google'
                        });
                    }
                    self.handleGoogleCredential(response || {});
                },
                cancel_on_tap_outside: false,
                auto_select: false,
                context: 'signin',
                ux_mode: 'popup',
                use_fedcm_for_prompt: false
            });

            var googleBtn = document.querySelector('.sso-btn.google');
            if (googleBtn) {
                // Use Google's Identity Services button and ID-token callback.
                // This avoids Supabase's hosted OAuth redirect, which exposes the
                // project hostname on Google's account chooser screen.
                googleBtn.innerHTML = '';
                googleBtn.setAttribute('aria-label', 'Continue with Google');
                google.accounts.id.renderButton(googleBtn, {
                    type: 'standard',
                    theme: 'outline',
                    size: 'large',
                    text: 'continue_with',
                    shape: 'rectangular',
                    logo_alignment: 'left',
                    width: Math.max(220, Math.min(googleBtn.clientWidth || 320, 360))
                });
            } else {
                console.warn('Google sign-in container not found.');
            }

            this.google.initialized = true;
            console.log('Google Identity Services initialized without Supabase OAuth redirect.');
        } catch (error) {
            console.error('Google sign-in initialization failed:', error);
            this.showError('Google sign-in is temporarily unavailable. Please use your email and password or try again.');
        }
    },

    completeGoogleOAuthSession: async function() {
        if (!this.supabase) return;
        try {
            const { data: sessionData, error: sessionError } = await this.supabase.auth.getSession();
            if (sessionError) throw sessionError;
            const user = sessionData?.session?.user;
            if (!user) return;

            const params = new URLSearchParams(window.location.search);
            const schoolCode = String(params.get('school_code') || sessionStorage.getItem('campus_nexus_school_code') || '').trim();
            if (!schoolCode) throw new Error('Verify your institution code before signing in with Google.');
            const institution = await this.resolveInstitutionContext(schoolCode);
            if (!institution?.institution_id) throw new Error('Your institution could not be verified.');

            const email = String(user.email || '').trim().toLowerCase();
            const metadata = user.user_metadata || {};
            const fullName = metadata.full_name || metadata.name || [metadata.given_name, metadata.family_name].filter(Boolean).join(' ') || 'Google user';

            const { data: profile, error: profileError } = await this.supabase
                .from('consolidated_user_profiles_table')
                .select('user_id,email,full_name,role,program,department,staff_id,status,login_enabled,two_factor_enabled,two_factor_secret,two_factor_verified,institution_id')
                .eq('user_id', user.id)
                .maybeSingle();

            if (profileError) throw new Error('We could not verify your Campus Nexus profile. Please try again.');
            if (!profile) {
                // This is a new applicant. Keep the verified Google session so the
                // registration form can set a password and complete the application.
                sessionStorage.setItem('cn_google_registration_prefill', JSON.stringify({
                    email,
                    full_name: fullName,
                    first_name: metadata.given_name || fullName.split(/\s+/)[0] || '',
                    last_name: metadata.family_name || fullName.split(/\s+/).slice(1).join(' '),
                    picture: metadata.picture || '',
                    provider: 'google',
                    created_at: Date.now()
                }));
                const target = new URL('/register', window.location.origin);
                target.searchParams.set('school_code', schoolCode);
                window.location.assign(target.toString());
                return;
            }

            if (String(profile.email || '').trim().toLowerCase() !== email) throw new Error('The Google account does not match the registered Campus Nexus email.');
            if (String(profile.institution_id || '') !== String(institution.institution_id)) throw new Error('This Google account is registered with a different institution. Please select the correct school code.');
            if (!['approved','active'].includes(String(profile.status || '').toLowerCase()) || profile.login_enabled === false) throw new Error('Your account is not yet approved for login. Please contact your institution administrator.');

            const has2FA = await this.check2FARequirement(profile.user_id);
            if (has2FA) {
                sessionStorage.setItem('pending_login_data', JSON.stringify({
                    profile: { ...profile, auth_provider: 'google', school_code: schoolCode },
                    isStaff: !!profile.staff_id
                }));
                this.show2FAModal();
                return;
            }
            const safeProfile = { ...profile, auth_provider: 'google', institution_id: institution.institution_id, school_code: schoolCode };
            localStorage.setItem('userProfile', JSON.stringify(safeProfile));
            await this.updateLastLogin(safeProfile.user_id, email);
            this.showSuccess('Welcome back, ' + (safeProfile.full_name || fullName) + '!');
            setTimeout(() => this.redirectToDashboard(safeProfile), 700);
        } catch (error) {
            console.error('[Campus Nexus] Google OAuth return failed:', error);
            this.showError(error.message || 'Google sign-in failed. Please try again.');
        }
    },

    listenForGoogleRedirect: function() {
        var self = this;
        
        var storedCredential = sessionStorage.getItem('google_credential');
        if (storedCredential) {
            console.log('🎯 Found stored credential');
            sessionStorage.removeItem('google_credential');
            self.handleGoogleCredential({ credential: storedCredential });
            return;
        }
        
        window.addEventListener('googleCredentialReceived', function(event) {
            if (event.detail && event.detail.credential) {
                self.handleGoogleCredential({ credential: event.detail.credential });
            }
        });
    },

    handleGoogleCredential: function(response) {
        console.log('🎯 Google credential received');
        
        if (!response.credential) {
            this.showError('Google authentication failed');
            return;
        }
        
        try {
            // Decode only for UI routing. The backend must verify the original ID token.
            var payload = this.decodeJWT(response.credential);
            window.__campusNexusGoogleCredential = response.credential;
            console.log('📊 Google identity received:', payload.email);
            this.processGoogleLogin(payload).finally(() => {
                window.__campusNexusGoogleCredential = null;
            });
        } catch (error) {
            console.error('❌ Error decoding JWT:', error);
            this.showError('Invalid Google response');
        }
    },

    decodeJWT: function(token) {
        const base64Url = token.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(
            atob(base64).split('').map(c => 
                '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)
            ).join('')
        );
        return JSON.parse(jsonPayload);
    },

    // ============================================
    // PROCESS GOOGLE LOGIN - FIXED (NO AUTO-CREATE)
    // ============================================
    processGoogleLogin: async function(payload) {
        if (!this.supabase) {
            this.showError('Authentication service unavailable');
            return;
        }

        const email = String(payload?.email || '').trim().toLowerCase();
        const name = payload?.name || payload?.given_name || 'Student';
        if (!email || payload?.email_verified !== true) {
            this.showError('Google could not verify this email address. Please try again.');
            return;
        }

        const loginButton = document.getElementById('loginButton');
        const buttonText = document.querySelector('.button-text');
        if (loginButton) loginButton.disabled = true;
        if (buttonText) buttonText.innerHTML = '<span class="spinner"></span> Verifying account…';

        trackGALogin('google_login_attempt', {
            event_category: 'Authentication', event_label: email, method: 'google'
        });

        let googleSessionEstablished = false;
        try {
            const params = new URLSearchParams(window.location.search);
            const schoolCode = String(
                params.get('school_code') ||
                sessionStorage.getItem('campus_nexus_school_code') || ''
            ).trim();

            if (!schoolCode) {
                throw new Error('Verify your institution code before signing in with Google.');
            }

            const institution = await this.resolveInstitutionContext(schoolCode);
            if (!institution?.institution_id) {
                throw new Error('Your institution could not be verified. Please restart institution verification.');
            }

            // The consolidated profile table deliberately denies anonymous SELECT.
            // Authenticate the Google identity first, then read only the profile
            // matching the verified Supabase Auth user ID (users_read_own RLS).
            const googleCredential = window.__campusNexusGoogleCredential;
            if (!googleCredential) {
                throw new Error('Google sign-in expired. Please try again.');
            }
            const { data: googleAuth, error: googleAuthError } = await this.supabase.auth.signInWithIdToken({
                provider: 'google',
                token: googleCredential
            });
            if (googleAuthError || !googleAuth?.session || !googleAuth?.user) {
                console.error('[Campus Nexus] Supabase Google Auth failed:', googleAuthError);
                throw new Error('Google authentication could not be completed. Check that Google is enabled in Supabase Auth and try again.');
            }
            googleSessionEstablished = true;

            const { data: verifiedProfile, error: verifiedProfileError } = await this.supabase
                .from('consolidated_user_profiles_table')
                .select('user_id,email,full_name,role,program,department,staff_id,status,login_enabled,two_factor_enabled,two_factor_secret,two_factor_verified,institution_id')
                .eq('user_id', googleAuth.user.id)
                .maybeSingle();

            if (verifiedProfileError || !verifiedProfile) {
                throw new Error('Your Google identity is verified, but no matching Campus Nexus student or staff profile is linked to this account. Registration is not started automatically. Please contact your institution administrator.');
            }
            if (String(verifiedProfile.email || '').trim().toLowerCase() !== email) {
                throw new Error('The authenticated Google account does not match the registered Campus Nexus email.');
            }
            if (!verifiedProfile.institution_id || String(verifiedProfile.institution_id) !== String(institution.institution_id)) {
                throw new Error('This Google account is registered with a different institution. Please select the correct school code.');
            }
            if (!['approved', 'active'].includes(String(verifiedProfile.status || '').toLowerCase()) || verifiedProfile.login_enabled === false) {
                throw new Error('Your account is not yet approved for login. Please contact your institution administrator.');
            }

            const authenticatedProfile = verifiedProfile;
            const has2FA = await this.check2FARequirement(authenticatedProfile.user_id);
            if (has2FA) {
                sessionStorage.setItem('pending_login_data', JSON.stringify({
                    profile: {
                        user_id: authenticatedProfile.user_id,
                        email,
                        full_name: authenticatedProfile.full_name || name,
                        role: authenticatedProfile.role || 'student',
                        program: authenticatedProfile.program || authenticatedProfile.department,
                        staff_id: authenticatedProfile.staff_id || null,
                        institution_id: authenticatedProfile.institution_id,
                        is_staff: !!authenticatedProfile.staff_id,
                        auth_provider: 'google'
                    },
                    isStaff: !!authenticatedProfile.staff_id
                }));
                this.show2FAModal();
                return;
            }

            const safeProfile = {
                ...authenticatedProfile,
                email,
                full_name: authenticatedProfile.full_name || name,
                auth_provider: 'google',
                institution_id: institution.institution_id,
                school_code: schoolCode
            };
            localStorage.setItem('userProfile', JSON.stringify(safeProfile));
            await this.updateLastLogin(safeProfile.user_id, email);
            trackGALogin('google_login_success', {
                event_category: 'Authentication', event_label: email,
                user_id: safeProfile.user_id, method: 'google', role: safeProfile.role
            });
            this.showSuccess('Welcome back, ' + safeProfile.full_name + '!');
            setTimeout(() => this.redirectToDashboard(safeProfile), 700);
        } catch (error) {
            if (googleSessionEstablished) {
                try { await this.supabase.auth.signOut(); } catch (signOutError) {
                    console.warn('[Campus Nexus] Could not clear rejected Google session:', signOutError);
                }
            }
            console.error('[Campus Nexus] Google login error:', error);
            trackGALogin('google_login_failed', {
                event_category: 'Authentication', event_label: email,
                error: error.message, method: 'google'
            });
            this.showError(error.message || 'Google sign-in failed. Please try again.');
        } finally {
            if (loginButton) loginButton.disabled = false;
            if (buttonText) buttonText.textContent = 'Sign In';
        }
    },

    // ============================================
    // CLEANUP
    // ============================================
    destroy: function() {
        if (this.sessionCheckInterval) {
            clearInterval(this.sessionCheckInterval);
        }
        
        this.csrfToken = null;
        sessionStorage.removeItem('csrf_token');
        sessionStorage.removeItem('redirect_token');
        
        console.log('🧹 Cleaned up NCHSMLogin');
    }
};

// ============================================
// GLOBAL FUNCTIONS
// ============================================
window.hideAllModals = () => {
    document.querySelectorAll('.modal-overlay').forEach(modal => {
        window.NCHSMLogin.closeModal(modal.id);
    });
};

window.closeModal = (modalId) => {
    window.NCHSMLogin.closeModal(modalId);
};

window.openModal = (modalId) => {
    window.NCHSMLogin.openModal(modalId);
};

window.extendSession = () => {
    window.NCHSMLogin.extendSession();
};

window.resendOTP = () => {
    window.NCHSMLogin.showSuccess('✅ New OTP code sent to your email');
    setTimeout(() => window.NCHSMLogin.clearSuccess(), 3000);
};

// ============================================
// GLOBAL 2FA FUNCTIONS
// ============================================

window.showQRCode = async function() {
    try {
        const userProfile = JSON.parse(localStorage.getItem('userProfile'));
        
        if (!userProfile) {
            const statusEl = document.getElementById('twoFAStatus');
            if (statusEl) {
                statusEl.style.display = 'block';
                statusEl.style.color = '#dc2626';
                statusEl.textContent = '⚠️ Please login first to enable 2FA';
                setTimeout(() => { statusEl.style.display = 'none'; }, 4000);
            }
            return;
        }
        
        if (!window.NCHSMLogin.supabase) {
            alert('Authentication service unavailable');
            return;
        }
        
        const { data, error } = await window.NCHSMLogin.supabase
            .from('consolidated_user_profiles_table')
            .select('two_factor_secret, two_factor_enabled')
            .eq('user_id', userProfile.user_id)
            .single();
        
        if (error) {
            console.error('Error getting secret:', error);
            alert('Error loading 2FA settings');
            return;
        }
        
        if (data?.two_factor_enabled) {
            const statusEl = document.getElementById('twoFAStatus');
            if (statusEl) {
                statusEl.style.display = 'block';
                statusEl.style.color = '#10b981';
                statusEl.textContent = '✅ 2FA is already enabled for your account!';
                setTimeout(() => { statusEl.style.display = 'none'; }, 4000);
            }
            return;
        }
        
        let secret = data?.two_factor_secret;
        
        if (!secret) {
            const newSecret = await window.NCHSMLogin.generate2FASecret(userProfile.user_id);
            if (!newSecret) {
                alert('Error generating 2FA secret. Please try again.');
                return;
            }
            secret = newSecret;
        }
        
        const appName = 'Campus Nexus';
        const email = userProfile.email;
        const otpauth = `otpauth://totp/${encodeURIComponent(appName)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(appName)}`;
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(otpauth)}`;
        
        document.getElementById('qrCodeImage').src = qrUrl;
        document.getElementById('secretKey').textContent = secret.replace(/(.{4})/g, '$1 ').trim();
        document.getElementById('twoFactorSetupModal').style.display = 'flex';
        
        sessionStorage.setItem('2fa_setup_secret', secret);
        sessionStorage.setItem('2fa_setup_user', userProfile.user_id);
        
        // ✅ Track 2FA setup
        trackGALogin('2fa_setup_started', {
            'event_category': 'Security',
            'user_id': userProfile.user_id
        });
        
    } catch (error) {
        console.error('Error showing QR code:', error);
        alert('Error loading QR code. Please try again.');
    }
};

window.copySecret = function() {
    const secretElement = document.getElementById('secretKey');
    if (secretElement) {
        const text = secretElement.textContent.replace(/\s/g, '');
        navigator.clipboard.writeText(text).then(() => {
            const btn = document.querySelector('button[onclick="copySecret()"]');
            if (btn) {
                btn.textContent = '✅ Copied!';
                btn.style.background = '#10b981';
                setTimeout(() => {
                    btn.textContent = '📋 Copy Secret Key';
                    btn.style.background = '#0A3D62';
                }, 2000);
            }
        }).catch(() => {
            const textArea = document.createElement('textarea');
            textArea.value = text;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
            alert('✅ Secret copied to clipboard!');
        });
    }
};

window.verifyAndEnable2FA = async function() {
    const digits = document.querySelectorAll('#twoFactorSetupModal .setup-otp');
    let code = '';
    digits.forEach(input => code += input.value);
    
    if (code.length !== 6) {
        const statusEl = document.getElementById('setupStatus');
        if (statusEl) {
            statusEl.style.display = 'block';
            statusEl.style.color = '#dc2626';
            statusEl.textContent = '⚠️ Please enter all 6 digits';
            setTimeout(() => { statusEl.style.display = 'none'; }, 3000);
        }
        return;
    }
    
    const userProfile = JSON.parse(localStorage.getItem('userProfile'));
    if (!userProfile) {
        alert('Please login first');
        return;
    }
    
    let secret = sessionStorage.getItem('2fa_setup_secret');
    if (!secret) {
        if (!window.NCHSMLogin.supabase) {
            alert('Authentication service unavailable');
            return;
        }
        
        const { data, error } = await window.NCHSMLogin.supabase
            .from('consolidated_user_profiles_table')
            .select('two_factor_secret')
            .eq('user_id', userProfile.user_id)
            .single();
        
        if (error || !data?.two_factor_secret) {
            alert('No 2FA secret found. Please try again.');
            return;
        }
        secret = data.two_factor_secret;
    }
    
    const verifyBtn = document.querySelector('#twoFactorSetupModal .btn-primary');
    if (verifyBtn) {
        verifyBtn.textContent = '⏳ Verifying...';
        verifyBtn.disabled = true;
    }
    
    const isValid = await window.NCHSMLogin.verifyTOTP(secret, code);
    
    if (isValid) {
        const { error } = await window.NCHSMLogin.supabase
            .from('consolidated_user_profiles_table')
            .update({
                two_factor_enabled: true,
                two_factor_verified: true,
                two_factor_setup_date: new Date().toISOString()
            })
            .eq('user_id', userProfile.user_id);
        
        if (error) {
            alert('Error enabling 2FA. Please try again.');
            console.error('Error enabling 2FA:', error);
            return;
        }
        
        // ✅ Track 2FA enabled
        trackGALogin('2fa_enabled', {
            'event_category': 'Security',
            'user_id': userProfile.user_id
        });
        
        window.NCHSMLogin.closeModal('twoFactorSetupModal');
        
        const statusEl = document.getElementById('twoFAStatus');
        if (statusEl) {
            statusEl.style.display = 'block';
            statusEl.style.color = '#10b981';
            statusEl.textContent = '✅ 2FA enabled successfully! 🎉';
            setTimeout(() => { statusEl.style.display = 'none'; }, 5000);
        }
        
        sessionStorage.removeItem('2fa_setup_secret');
        sessionStorage.removeItem('2fa_setup_user');
        
        const enableBtn = document.getElementById('enable2FABtn');
        if (enableBtn) {
            enableBtn.innerHTML = '✅ 2FA Enabled';
            enableBtn.style.background = '#10b981';
            enableBtn.disabled = true;
            enableBtn.style.cursor = 'default';
            enableBtn.style.opacity = '0.8';
        }
        
        alert('✅ Two-Factor Authentication enabled successfully!');
        
    } else {
        // ✅ Track 2FA setup failure
        trackGALogin('2fa_setup_failed', {
            'event_category': 'Security',
            'user_id': userProfile.user_id
        });
        
        const statusEl = document.getElementById('setupStatus');
        if (statusEl) {
            statusEl.style.display = 'block';
            statusEl.style.color = '#dc2626';
            statusEl.textContent = '❌ Invalid code. Please try again.';
            setTimeout(() => { statusEl.style.display = 'none'; }, 3000);
        }
        
        document.querySelectorAll('#twoFactorSetupModal .setup-otp').forEach(input => {
            input.value = '';
        });
        document.querySelector('#twoFactorSetupModal .setup-otp')?.focus();
    }
    
    if (verifyBtn) {
        verifyBtn.textContent = '🔐 Verify & Enable 2FA';
        verifyBtn.disabled = false;
    }
};

// ============================================
// INITIALIZE
// ============================================
document.addEventListener('DOMContentLoaded', () => {
    const savedAttempts = sessionStorage.getItem('failedAttempts');
    const savedTime = sessionStorage.getItem('lastFailedTime');
    if (savedAttempts) window.NCHSMLogin.state.failedAttempts = parseInt(savedAttempts);
    if (savedTime) window.NCHSMLogin.state.lastFailedTime = parseInt(savedTime);
    
    window.NCHSMLogin.init();

    // Only redirect an already-authenticated visitor after Supabase confirms
    // the persisted session and the matching database profile.
    (async function restoreVerifiedLoginSession() {
        const loginPath = window.location.pathname.toLowerCase().replace(/\/+$/, '');
        const isLoginPage = loginPath === '/login' ||
            loginPath.endsWith('/login') ||
            loginPath.endsWith('/login.html') ||
            loginPath === '/verify-email' ||
            loginPath.endsWith('/verify-email.html');
        if (!isLoginPage) return;

        const client = window.NCHSMLogin?.supabase;
        if (!client?.auth?.getSession) return;

        try {
            const { data, error } = await client.auth.getSession();
            const session = data?.session;
            if (error || !session?.user?.id) {
                console.log('ℹ️ No verified Supabase session; showing login form.');
                return;
            }

            const { data: profile, error: profileError } = await client
                .from('consolidated_user_profiles_table')
                .select('*')
                .eq('user_id', session.user.id)
                .maybeSingle();

            if (profileError || !profile) {
                console.warn('Existing Supabase session has no matching portal profile.');
                return;
            }
            if (!['approved', 'active'].includes(String(profile.status || '').toLowerCase()) ||
                profile.login_enabled === false) {
                await client.auth.signOut();
                localStorage.removeItem('userProfile');
                localStorage.removeItem('currentUserId');
                console.warn('Pending or disabled account session was cleared.');
                return;
            }

            trackGALogin('session_restored', {
                event_category: 'Authentication',
                user_id: session.user.id
            });

            // Existing Supabase sessions must pass the same mandatory Android
            // device enrollment gate as password sign-ins. Without this, a
            // previously authenticated session can jump straight to the dashboard.
            if (androidAppLaunch) {
                const started = Date.now();
                while (typeof window.CampusNexusPostLoginSetup !== 'function' &&
                       Date.now() - started < 15000) {
                    await new Promise(resolve => setTimeout(resolve, 100));
                }
                if (typeof window.CampusNexusPostLoginSetup !== 'function') {
                    await client.auth.signOut();
                    console.error('Android device setup bridge unavailable; restored dashboard access blocked.');
                    return;
                }
                const setupResult = await window.CampusNexusPostLoginSetup(session);
                if (setupResult !== 'continue') {
                    await client.auth.signOut();
                    console.error('Android device PIN setup was not completed; restored dashboard access blocked.');
                    return;
                }
            }

            window.NCHSMLogin.redirectToDashboard({
                ...profile,
                user_id: profile.user_id || session.user.id
            });
        } catch (restoreError) {
            console.warn('Unable to restore an existing Supabase login session:', restoreError);
        }
    })();
    
    console.log('✅ Secure application ready');
    console.log('🔐 2FA support: ENABLED');
    console.log('📊 Google Analytics: ENABLED');
    console.log(`📱 Device ID: ${window.NCHSMLogin.generateDeviceId()}`);
});

// ============================================
// CLEANUP ON UNLOAD
// ============================================
window.addEventListener('beforeunload', () => {
    window.NCHSMLogin?.destroy();
});

// ============================================
// SESSION EXTEND BUTTON
// ============================================
document.addEventListener('DOMContentLoaded', () => {
    const extendBtn = document.getElementById('extendSessionBtn');
    if (extendBtn) {
        extendBtn.addEventListener('click', () => {
            window.NCHSMLogin.extendSession();
        });
    }
});

// ============================================
// FORCE CACHE CLEAR HELPER
// ============================================
window.forceClearCache = function() {
    if (confirm('This will clear all cached data and reload the page. Continue?')) {
        localStorage.clear();
        sessionStorage.clear();
        document.cookie.split(";").forEach(function(c) {
            document.cookie = c.replace(/^ +/, "").replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
        });
        window.location.reload(true);
    }
};
/* Dedicated Campus Nexus Android login bridge.
   Credentials are posted from the native app UI to this same-origin portal frame;
   authentication, account lookup, 2FA, institution checks and role restrictions
   continue through the existing NCHSMLogin security pipeline. */
(function installCampusNexusNativeLoginBridge(){
  if(window.__CN_NATIVE_LOGIN_BRIDGE__)return;
  window.__CN_NATIVE_LOGIN_BRIDGE__=true;
  const parentOrigin=()=>{try{return document.referrer?new URL(document.referrer).origin:"*";}catch(_){return "*";}};
  const reply=(type,payload={})=>{try{window.parent.postMessage({type,...payload},parentOrigin());}catch(_){}};
  const allowedRoles=new Set(["student","lecturer","hod","institution_admin","superadmin"]);
  const roleAliases={head_of_department:"hod",head_of_school:"hod",nursing_hod:"hod",tvet_hod:"hod",super_admin:"superadmin",institutional_admin:"institution_admin",teacher:"lecturer",staff:"lecturer"};
  const normalizeRole=value=>{const raw=String(value||"").toLowerCase().trim().replace(/[\s-]+/g,"_").replace(/_+/g,"_");return roleAliases[raw]||raw;};
  const rolePermissions={
    student:new Set(["student"]),
    lecturer:new Set(["lecturer"]),
    hod:new Set(["hod"]),
    institution_admin:new Set(["institution_admin"]),
    superadmin:new Set(["superadmin"])
  };
  window.addEventListener("message",async event=>{
    if(event.source!==window.parent||!event.data)return;
    const data=event.data;
    if(data.type==="CN_NATIVE_LOGOUT_REQUEST"){
      try{
        const client=window.NCHSMLogin&&window.NCHSMLogin.supabase;
        if(!client||!client.auth)throw new Error("Secure sign-out is unavailable.");
        const {error}=await client.auth.signOut({scope:"local"});
        if(error)throw error;
        ["userProfile","currentUserId","userEmail","session_id","session_expires","pending_login_data"].forEach(key=>{try{localStorage.removeItem(key);sessionStorage.removeItem(key);}catch(_){}});
        reply("CN_NATIVE_LOGOUT_COMPLETE");
      }catch(error){reply("CN_NATIVE_LOGIN_STATUS",{error:true,message:error&&error.message||"Sign-out failed. Please retry."});}
      return;
    }
    if(data.type==="CN_NATIVE_LOGIN_REQUEST"){
      if(!allowedRoles.has(String(data.role||""))||typeof data.identifier!=="string"||typeof data.password!=="string"||!data.identifier.trim()||!data.password)return;
      if(!window.NCHSMLogin||typeof window.NCHSMLogin.executeLogin!=="function"){reply("CN_NATIVE_LOGIN_STATUS",{error:true,message:"Secure sign-in is still loading. Please try again."});return;}
      try{
        const schoolCode=String(data.schoolCode||"").trim();
        if(!/^\d{3}$/.test(schoolCode))throw new Error("The institution code is missing. Return and verify your institution again.");
        sessionStorage.setItem("campus_nexus_school_code",schoolCode);
        sessionStorage.setItem("campus_nexus_login_portal",String(data.role));
        const result=await window.NCHSMLogin.executeLogin(data.identifier.trim(),data.password);
        if(!result||!result.profileData)throw new Error("The sign-in service did not return an account profile.");
        const selectedRole=normalizeRole(data.role);
        const actualRole=normalizeRole(result.profileData.role);
        if(!rolePermissions[selectedRole]||!rolePermissions[selectedRole].has(actualRole)){
          const labels={student:"Student",lecturer:"Lecturer",hod:"Head of Department",institution_admin:"Institution Administrator",superadmin:"Superadmin"};
          throw new Error("This account is registered as "+(actualRole.replace(/_/g," ")||"another user type")+", not "+(labels[selectedRole]||"the selected portal")+". Return and choose the correct login portal.");
        }
        if(result.profileData.two_factor_enabled&&result.profileData.two_factor_secret){
          sessionStorage.setItem("pending_login_data",JSON.stringify({profile:result.profileData,isStaff:!!result.isStaff,authSession:result.authSession||null}));
          reply("CN_NATIVE_LOGIN_2FA");
          return;
        }
        reply("CN_NATIVE_LOGIN_STATUS",{message:"Credentials verified. Checking your institutional permissions…"});
        await window.NCHSMLogin.completeLogin(result.profileData,window.NCHSMLogin.generateSecureToken(),!!result.isStaff,result.authSession||null);
      }catch(error){
        try{await window.NCHSMLogin?.supabase?.auth?.signOut({scope:"local"});}catch(_){}
        reply("CN_NATIVE_LOGIN_STATUS",{error:true,message:error&&error.message||"Sign-in failed. Please try again."});
      }
      return;
    }
    if(data.type==="CN_NATIVE_2FA_REQUEST"){
      try{
        const pending=JSON.parse(sessionStorage.getItem("pending_login_data")||"null");
        if(!pending||!/^\d{6}$/.test(String(data.code||"")))throw new Error("Your verification session expired. Sign in again.");
        const secret=await window.NCHSMLogin.get2FASecret(pending.profile.user_id);
        if(!secret||!secret.two_factor_secret||!(await window.NCHSMLogin.verifyTOTP(secret.two_factor_secret,String(data.code))))throw new Error("That authenticator code is incorrect. Check the code and try again.");
        const authState=await window.NCHSMLogin.supabase.auth.getSession();
        const session=authState?.data?.session?.refresh_token?authState.data.session:pending.authSession;
        if(!session?.refresh_token)throw new Error("Your secure sign-in session expired. Please sign in again.");
        sessionStorage.removeItem("pending_login_data");
        reply("CN_NATIVE_LOGIN_STATUS",{message:"Verification accepted. Opening your campus…"});
        await window.NCHSMLogin.completeLogin(pending.profile,window.NCHSMLogin.generateSecureToken(),!!pending.isStaff,session);
      }catch(error){
        reply("CN_NATIVE_LOGIN_STATUS",{error:true,message:error&&error.message||"Authenticator verification failed."});
      }
    }
  });
  const announce=()=>reply("CN_NATIVE_LOGIN_READY");
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>setTimeout(announce,0),{once:true});
  else setTimeout(announce,0);
  // Notify the native shell before the existing role router navigates to a dashboard.
  const originalRedirect=window.NCHSMLogin&&window.NCHSMLogin.redirectToDashboard;
  if(typeof originalRedirect==="function"&&!originalRedirect.__cnNativeWrapped){
    const wrapped=function(profile){const safeProfile={full_name:String(profile?.full_name||profile?.name||""),email:String(profile?.email||""),role:String(profile?.role||""),program:String(profile?.program||profile?.department||""),institution_id:String(profile?.institution_id||"")};const result=originalRedirect.apply(this,arguments);Promise.resolve(window.NCHSMLogin?.supabase?.auth?.getSession()).then(state=>{const session=state?.data?.session;if(session?.access_token)reply("CN_NATIVE_LOGIN_NAVIGATING",{role:safeProfile.role,profile:safeProfile,accessToken:session.access_token});}).catch(()=>{});return result;};
    wrapped.__cnNativeWrapped=true;
    window.NCHSMLogin.redirectToDashboard=wrapped;
  }
})();

console.log('📦 NCHSM Login v5.1 loaded - Full 2FA Support');
console.log('🔐 Google Authenticator, Microsoft Authenticator, Authy ready');
console.log('📊 Google Analytics Tracking Integrated');
console.log(`🕐 ${new Date().toLocaleString()}`);
