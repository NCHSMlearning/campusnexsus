window.app = { config: null, supabase: null, db: null, user: null, isInitialized: false };
window.__studentPortalContextReady = window.__studentPortalContextReady || new Promise(resolve => { window.__resolveStudentPortalContext = resolve; });
window.waitForStudentPortalContext = async function () {
    if (window.currentUserProfile?.institution_id && window.CURRENT_INSTITUTION_ID) return window.currentUserProfile;
    return await window.__studentPortalContextReady;
};

// Refresh-safe authentication: wait for Supabase's persisted session to restore.
// On mobile/slow networks, token storage and refresh can take longer than a normal page load.
// Reuse the existing client; never sign the student out just because the first read is empty.
async function getSessionWithRestoreRetry(client, timeoutMs = 10000) {
    if (!client?.auth?.getSession) throw new Error('Supabase authentication client is unavailable.');

    // Follow the lecturer portal's single-session-check pattern. Subscribe
    // first so a session restored during the request can be picked up, then
    // perform one bounded getSession() call rather than polling for 15+ sec.
    if (!window.__nchsmStudentAuthListener && client.auth.onAuthStateChange) {
        try {
            const { data: listener } = client.auth.onAuthStateChange((event, session) => {
                if (session?.user) window.__nchsmRestoredSession = session;
                if (event === 'SIGNED_OUT') window.__nchsmRestoredSession = null;
            });
            window.__nchsmStudentAuthListener = listener?.subscription || null;
        } catch (error) {
            console.warn('[Student Portal] Auth listener could not start:', error?.message || error);
        }
    }

    let timer;
    try {
        const result = await Promise.race([
            Promise.resolve().then(() => client.auth.getSession()),
            new Promise((_, reject) => {
                timer = setTimeout(
                    () => reject(new Error('Student authentication check timed out after ' + timeoutMs + 'ms')),
                    timeoutMs
                );
            })
        ]);
        if (result?.error) throw result.error;
        const session = result?.data?.session || window.__nchsmRestoredSession || null;
        return session?.user ? session : null;
    } catch (error) {
        if (window.__nchsmRestoredSession?.user) return window.__nchsmRestoredSession;
        throw new Error('Secure student sign-in could not be verified. ' + (error?.message || String(error)));
    } finally {
        clearTimeout(timer);
    }
}

function showStudentPortalBootError(title, message) {
    const loadingScreen = document.getElementById('loading-screen');
    if (loadingScreen) loadingScreen.style.display = 'none';

    const appContent = document.getElementById('app-content');
    if (appContent) appContent.style.display = 'none';

    let panel = document.getElementById('student-portal-boot-error');
    if (!panel) {
        panel = document.createElement('main');
        panel.id = 'student-portal-boot-error';
        panel.style.cssText = 'min-height:100vh;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:24px;background:#f3f6fb;font-family:Inter,Arial,sans-serif;color:#14263d;';
        panel.innerHTML = '<section style="width:min(100%,560px);background:#fff;border:1px solid #dbe4ef;border-radius:18px;padding:28px;box-shadow:0 14px 45px rgba(15,35,60,.10)"><div style="width:46px;height:46px;border-radius:13px;background:#fff4e5;color:#b45309;display:grid;place-items:center;font-size:23px;font-weight:800">!</div><h1 id="student-portal-boot-title" style="font-size:22px;margin:18px 0 8px">Student Portal could not start</h1><p id="student-portal-boot-message" style="margin:0;color:#52657d;line-height:1.6;overflow-wrap:anywhere"></p><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:22px"><button id="student-portal-boot-retry" type="button" style="border:0;border-radius:10px;padding:12px 18px;background:#073b63;color:#fff;font-weight:700">Try again</button><a id="student-portal-boot-login" style="display:inline-flex;align-items:center;border-radius:10px;padding:12px 18px;background:#edf3f9;color:#173b5e;text-decoration:none;font-weight:700">Go to sign in</a></div><p style="font-size:12px;color:#8493a5;margin:18px 0 0">If this continues, share a screenshot of this message with the Campus Nexus support team.</p></section>';
        document.body.appendChild(panel);
        panel.querySelector('#student-portal-boot-retry').addEventListener('click', () => window.location.reload());
    }

    panel.querySelector('#student-portal-boot-title').textContent = title || 'Student Portal could not start';
    panel.querySelector('#student-portal-boot-message').textContent = message || 'An unexpected startup error occurred.';
    const returnTo = window.location.pathname + window.location.search + window.location.hash;
    const safeReturnTo = returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/platform/student.html#dashboard';
    panel.querySelector('#student-portal-boot-login').href = '/login.html?redirect=' + encodeURIComponent(safeReturnTo);
    panel.style.display = 'flex';
}

async function initializeApp() {
    try {
        console.log('🚀 Starting app initialization...');
        if (!window.APP_CONFIG) throw new Error('Configuration not loaded.');
        
        const config = window.APP_CONFIG;
        window.app.config = config;
        
        if (!config.SUPABASE_URL || config.SUPABASE_URL === '%%SUPABASE_URL%%') throw new Error('SUPABASE_URL not configured');
        if (!config.SUPABASE_ANON_KEY || config.SUPABASE_ANON_KEY === '%%SUPABASE_ANON_KEY%%') throw new Error('SUPABASE_ANON_KEY not configured');
        
        // Recover if the browser skipped or failed the legacy database script
        // during a slow/mobile page load. The auth client remains the single
        // persistent Supabase client; this only restores the Database wrapper.
        async function ensureStudentDatabaseModule() {
            const isDatabase = value => !!value && typeof value.initialize === 'function';
            const getDatabaseConstructor = () => {
                if (typeof window.Database === 'function') return window.Database;
                try { if (typeof Database === 'function') return Database; } catch (_) {}
                return null;
            };
            const ensureInstance = () => {
                if (isDatabase(window.db)) return window.db;
                const Constructor = getDatabaseConstructor();
                if (Constructor) {
                    window.db = new Constructor();
                    if (isDatabase(window.db)) return window.db;
                }
                return null;
            };

            const existing = ensureInstance();
            if (existing) return existing;

            // Validate HTTP status and content before adding a classic script.
            // A 404 HTML page can fire script.onload on some mobile browsers;
            // that previously looked like a successful load while executing
            // none of database.js and left window.db undefined.
            const candidates = [
                '/js/database.js?student_recovery=20261124_v6_' + Date.now(),
                'https://cdn.jsdelivr.net/gh/NCHSMlearning/campusnexsus@main/js/database.js'
            ];
            const failures = [];

            for (const source of candidates) {
                try {
                    const response = await fetch(source, {
                        method: 'GET',
                        cache: 'no-store',
                        credentials: source.startsWith('/') ? 'same-origin' : 'omit'
                    });
                    if (!response.ok) {
                        throw new Error('HTTP ' + response.status + ' while requesting ' + source);
                    }
                    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
                    const sourceText = await response.text();
                    if (contentType.includes('text/html') || /^\s*(?:<!doctype html|<html)/i.test(sourceText)) {
                        throw new Error('The database URL returned an HTML page instead of JavaScript: ' + source);
                    }
                    if (!sourceText.includes('class Database') || !sourceText.includes('window.Database = Database')) {
                        throw new Error('The response is not the expected Campus Nexus database module: ' + source);
                    }

                    await new Promise((resolve, reject) => {
                        let settled = false;
                        const finish = (error) => {
                            if (settled) return;
                            settled = true;
                            clearTimeout(timeout);
                            window.removeEventListener('error', onScriptError, true);
                            error ? reject(error) : resolve();
                        };
                        const onScriptError = event => {
                            const filename = String(event.filename || '');
                            if (filename.includes('database.js')) {
                                finish(new Error('JavaScript execution error in database.js: ' + (event.message || 'unknown syntax/runtime error')));
                            }
                        };
                        const timeout = setTimeout(() => finish(new Error('Timed out executing database.js from ' + source)), 15000);
                        window.addEventListener('error', onScriptError, true);
                        const script = document.createElement('script');
                        script.src = source;
                        script.async = false;
                        script.onload = () => finish();
                        script.onerror = () => finish(new Error('Browser blocked or failed to execute database.js from ' + source));
                        document.head.appendChild(script);
                    });

                    const recovered = ensureInstance();
                    if (recovered) {
                        console.info('[Student Portal] Database module loaded from:', source);
                        return recovered;
                    }
                    throw new Error('database.js returned successfully but did not expose window.Database/window.db: ' + source);
                } catch (error) {
                    failures.push(error?.message || String(error));
                    console.error('[Student Portal] Database candidate failed:', source, error);
                }
            }

            const diagnostics = [
                'window.db=' + (window.db === null ? 'null' : typeof window.db),
                'window.Database=' + typeof window.Database,
                'global Database=' + (() => { try { return typeof Database; } catch (_) { return 'unavailable'; } })()
            ].join(', ');
            throw new Error(
                'Student database module could not be initialized. ' +
                failures.join(' | ') + ' | ' + diagnostics
            );
        }

        await ensureStudentDatabaseModule();
        window.nchsmLoadingProgress?.(18, 'Connecting to your secure account…');

        // Match the working Student Examinations portal startup:
        // reuse config.js's persistent Supabase client directly. Do not run
        // Database.initialize()/testConnection() before checking the session.
        // config.js can expose a deliberately non-functional fallback client
        // when the Supabase CDN fails on a mobile network. Do not mistake that
        // stub for a real client: require the real SupabaseClient URL/key fields.
        const isRealStudentSupabaseClient = client =>
            !!client &&
            typeof client.from === 'function' &&
            typeof client.auth?.getSession === 'function' &&
            typeof client.supabaseUrl === 'string' &&
            /^https:\/\//i.test(client.supabaseUrl);

        let studentSupabase = [
            window.examSupabase,
            window.sb,
            window.supabaseClient,
            window.NCHSMLogin?.supabase,
            window.db?.supabase
        ].find(isRealStudentSupabaseClient) || null;

        // Recover the SDK if the first CDN request was blocked or unavailable.
        // Then create exactly one persistent client and publish it to the legacy
        // aliases used throughout the student portal.
        if (!studentSupabase) {
            window.nchsmLoadingProgress?.(22, 'Restoring secure database connection…');

            const getSupabaseFactory = () => {
                const candidates = [window.supabase, window.Supabase];
                try { if (typeof supabase !== 'undefined') candidates.push(supabase); } catch (_) {}
                return candidates.find(value => typeof value?.createClient === 'function') || null;
            };

            let sdk = getSupabaseFactory();
            if (!sdk) {
                const sdkSources = [
                    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
                    'https://unpkg.com/@supabase/supabase-js@2'
                ];
                const failures = [];
                for (const source of sdkSources) {
                    try {
                        await new Promise((resolve, reject) => {
                            const script = document.createElement('script');
                            const timer = setTimeout(() => {
                                script.remove();
                                reject(new Error('Timed out loading Supabase SDK from ' + source));
                            }, 12000);
                            script.src = source;
                            script.async = true;
                            script.onload = () => {
                                clearTimeout(timer);
                                resolve();
                            };
                            script.onerror = () => {
                                clearTimeout(timer);
                                script.remove();
                                reject(new Error('Could not load Supabase SDK from ' + source));
                            };
                            document.head.appendChild(script);
                        });
                        sdk = getSupabaseFactory();
                        if (sdk) break;
                        throw new Error('SDK loaded but createClient was not exposed.');
                    } catch (error) {
                        failures.push(error?.message || String(error));
                    }
                }
                if (!sdk) throw new Error('Supabase SDK is unavailable. ' + failures.join(' | '));
            }

            const config = window.APP_CONFIG || {};
            const projectUrl = String(config.SUPABASE_URL || '').trim();
            const publishableKey = String(config.SUPABASE_PUBLISHABLE_KEY || config.SUPABASE_ANON_KEY || '').trim();
            if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl) || !publishableKey) {
                throw new Error('Supabase configuration is missing or invalid. Check the published config.js.');
            }

            studentSupabase = sdk.createClient(projectUrl, publishableKey, {
                auth: {
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: true
                }
            });
            if (!isRealStudentSupabaseClient(studentSupabase)) {
                throw new Error('Supabase SDK did not create a valid student database client.');
            }
            window.sb = studentSupabase;
            window.supabaseClient = studentSupabase;
            window.supabase = studentSupabase;
            console.info('[Student Portal] Recovered the Supabase client after SDK initialization failed.');
        }

        if (!studentSupabase) {
            throw new Error(window.__EXAM_CONFIG_ERROR__ || 'Student database connection is unavailable. Please refresh this page.');
        }

        // Use the same shared Database lifecycle as the smooth lecturer portal:
        // initialize the single persistent client once, then check its session.
        // Do not create a second Supabase client or mark the wrapper ready by hand.
        window.sb = studentSupabase;
        window.supabaseClient = studentSupabase;
        window.supabase = studentSupabase;
        window.db.supabase = studentSupabase;
        const databaseInitialization = Promise.resolve().then(() => window.db.initialize());
        let databaseTimer;
        try {
            await Promise.race([
                databaseInitialization,
                new Promise((_, reject) => {
                    databaseTimer = setTimeout(
                        () => reject(new Error('Student database initialization timed out after 12000ms')),
                        12000
                    );
                })
            ]);
        } finally {
            clearTimeout(databaseTimer);
        }
        studentSupabase = window.db.supabase || studentSupabase;

        // Lecturer startup performs one authoritative session check after DB
        // initialization. Keep the same bounded flow for students on mobile.
        const userSession = await getSessionWithRestoreRetry(studentSupabase, 10000);
        window.nchsmLoadingProgress?.(36, 'Verifying your student session…');

        // Publish the persistent client to legacy modules without starting a
        // second Supabase client or a competing authentication lifecycle.
        window.db.supabase = studentSupabase;
        window.db.isInitialized = true;
        window.db.currentUserId = userSession?.user?.id || null;
        window.sb = studentSupabase;
        window.supabaseClient = studentSupabase;
        window.supabase = studentSupabase;
        window.currentUserId = userSession?.user?.id || null;
        window.currentUser = userSession?.user || null;

        if (!userSession) {
            // No valid session after Supabase's restore window: return to sign-in.
            // Preserve the intended deep link so it can be restored after login.
            console.warn('No Supabase session was restored. Redirecting to sign in.');
            const returnTo = window.location.pathname + window.location.search + window.location.hash;
            const safeReturnTo = returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')
                ? returnTo
                : '/student';
            const loginUrl = '/platform/login.html?redirect=' + encodeURIComponent(safeReturnTo);
            window.location.replace(loginUrl);
            return;
        }
        

        window.db.currentUserId = userSession.user.id;
        window.currentUserId = userSession.user.id;
        window.currentUser = userSession.user;

        // Follow student-exams.js: query the signed-in student's own profile
        // directly, then enforce the institution approval checks below.
        const { data: profileRow, error: profileError } = await studentSupabase
            .from('consolidated_user_profiles_table')
            .select('user_id,full_name,role,status,login_enabled,institution_id,admission_number,student_id,student_uuid,program,program_type,current_block,block,intake_year,intake_month,admission_year,must_change_password')
            .eq('user_id', userSession.user.id)
            .maybeSingle();
        if (profileError) throw profileError;
        if (!profileRow) throw new Error('Your student profile could not be found. Please contact your institution administrator.');
        window.nchsmLoadingProgress?.(52, 'Loading your student profile…');

        if (profileRow.must_change_password === true) {
            const panel = document.createElement('main');
            panel.id = 'cn-first-login-password';
            panel.style.cssText = 'min-height:100vh;display:grid;place-items:center;padding:22px;background:#f1f5f9;font-family:Inter,Arial,sans-serif;color:#123';
            panel.innerHTML = '<form style="width:min(100%,460px);background:#fff;border:1px solid #dbe5ef;border-radius:18px;padding:28px;box-shadow:0 18px 50px rgba(15,35,60,.12)"><div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:#0e7490">CAMPUS NEXUS · FIRST SIGN-IN</div><h1 style="font-size:24px;margin:12px 0 8px">Create your personal password</h1><p style="color:#64748b;line-height:1.6">Your administrator issued a temporary password. Set a new password to continue to your student portal.</p><label style="display:block;font-weight:700;margin:18px 0 6px">New password</label><input name="password" type="password" minlength="10" autocomplete="new-password" required style="width:100%;box-sizing:border-box;padding:13px;border:1px solid #cbd5e1;border-radius:10px"><label style="display:block;font-weight:700;margin:14px 0 6px">Confirm new password</label><input name="confirm" type="password" minlength="10" autocomplete="new-password" required style="width:100%;box-sizing:border-box;padding:13px;border:1px solid #cbd5e1;border-radius:10px"><p data-feedback role="status" style="color:#b42318;min-height:20px"></p><button type="submit" style="width:100%;padding:13px;border:0;border-radius:10px;background:#073b63;color:#fff;font-weight:800">Save password and continue</button><small style="display:block;color:#64748b;margin-top:12px">Use at least 10 characters. Do not share your new password.</small></form>';
            document.body.innerHTML = '';
            document.body.appendChild(panel);
            panel.querySelector('form').addEventListener('submit', async event => {
                event.preventDefault();
                const form = event.currentTarget, password = form.elements.password.value, confirm = form.elements.confirm.value;
                const feedback = form.querySelector('[data-feedback]'), submit = form.querySelector('button[type="submit"]');
                if (password.length < 10) { feedback.textContent = 'Use at least 10 characters.'; return; }
                if (password !== confirm) { feedback.textContent = 'The passwords do not match.'; return; }
                submit.disabled = true; submit.textContent = 'Saving securely…'; feedback.textContent = '';
                try {
                    const { error: passwordError } = await studentSupabase.auth.updateUser({ password });
                    if (passwordError) throw passwordError;
                    const { error: flagError } = await studentSupabase.from('consolidated_user_profiles_table')
                        .update({ must_change_password: false, updated_at: new Date().toISOString() })
                        .eq('user_id', userSession.user.id).eq('institution_id', profileRow.institution_id);
                    if (flagError) throw flagError;
                    window.location.reload();
                } catch (error) {
                    feedback.textContent = error.message || 'Password could not be updated. Try again.';
                    submit.disabled = false; submit.textContent = 'Save password and continue';
                }
            });
            return;
        }



        const authenticatedStudentProfile = {
            ...profileRow,
            program: String(
                profileRow.program ||
                profileRow.program_type ||
                profileRow.program_name ||
                profileRow.department ||
                ''
            ).trim(),
            block: profileRow.block ?? profileRow.current_block ?? null,
            intake_year: profileRow.intake_year ?? profileRow.year_of_intake ?? null
        };
        window.db.currentUserProfile = authenticatedStudentProfile;
        window.currentUserProfile = authenticatedStudentProfile;
        window.app = window.app || {};
        window.app.user = authenticatedStudentProfile;

        // Resolve and publish the authenticated student's tenant context in the
        // same way the working Lecturer portal does. Never infer a tenant from
        // a browser-wide cached value or from another student's previous session.
        const studentInstitutionId = String(authenticatedStudentProfile.institution_id || '').trim();
        if (!studentInstitutionId) {
            showStudentPortalBootError(
                'Institution not assigned',
                'Your student account is not linked to an institution. Please contact your institution administrator.'
            );
            return;
        }
        window.CURRENT_INSTITUTION_ID = studentInstitutionId;
        window.currentInstitutionId = studentInstitutionId;
        window.CURRENT_INSTITUTION = null;
        window.CURRENT_INSTITUTION_CODE = '';
        window.currentInstitutionCode = '';
        window.CURRENT_SCHOOL_CODE = '';
        window.currentSchoolCode = '';

        try {
            const { data: institution, error: institutionError } = await studentSupabase
                .from('institutions')
                .select('id,name,short_code,school_code,logo_url,primary_color,secondary_color,brand_colors,exam_card_signatories,physical_address,postal_address,status')
                .eq('id', studentInstitutionId)
                .maybeSingle();
            if (institutionError) throw institutionError;
            if (!institution) throw new Error('The institution linked to this student account could not be found.');
            if (String(institution.status || '').toLowerCase() !== 'active') {
                await studentSupabase.auth.signOut({ scope: 'local' });
                showStudentPortalBootError(
                    'Institution portal unavailable',
                    'This institution is not currently active. Please contact your institution administrator.'
                );
                return;
            }

            const schoolCode = String(institution.school_code || institution.short_code || '').trim();
            const { data: lmsAccess, error: lmsAccessError } = await studentSupabase.rpc(
                'check_institution_portal_login',
                { p_school_code: schoolCode, p_product: 'lms' }
            );
            if (lmsAccessError || !lmsAccess?.enabled) {
                await studentSupabase.auth.signOut({ scope: 'local' });
                showStudentPortalBootError(
                    'LMS login is disabled',
                    lmsAccess?.message || 'Your institution has disabled LMS login. Examination Login remains separate if enabled. Contact your institution administrator.'
                );
                return;
            }
            const requestedCode = String(
                new URLSearchParams(window.location.search).get('school_code') ||
                new URLSearchParams(window.location.search).get('institution_code') || ''
            ).trim();
            if (requestedCode && schoolCode && requestedCode.toLowerCase() !== schoolCode.toLowerCase()) {
                showStudentPortalBootError(
                    'Institution code mismatch',
                    'This student account belongs to ' + (institution.name || 'a different institution') +
                    ' (' + schoolCode + '). Open the portal using your own institution code.'
                );
                return;
            }

            // Apply the verified student's tenant identity directly to the visible portal shell.
            // This runs only after the institution row has been fetched by the student's
            // authenticated institution_id, so no NCHSM/Nakuru fallback can overwrite Nyanchwa.
            const applyVerifiedStudentBranding = (tenant) => {
                const tenantName = String(tenant?.name || 'Your Institution').trim();
                const tenantCode = String(tenant?.school_code || tenant?.short_code || '').trim();
                const validColor = (value, fallback) => {
                    const color = String(value || '').trim();
                    if (/^#[0-9a-f]{3}$/i.test(color)) return '#' + color.slice(1).split('').map(ch => ch + ch).join('');
                    return /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
                };
                const paletteSource = tenant?.brand_colors;
                const named = paletteSource && !Array.isArray(paletteSource) && typeof paletteSource === 'object' ? paletteSource : {};
                const palette = Array.isArray(paletteSource) ? paletteSource : [
                    named.primary, named.secondary, named.accent1 || named.accent || named.gold || named.tertiary,
                    named.accent2, named.accent3, named.accent4
                ];
                const defaults = ['#082f49', '#0f766e', '#d4a017', '#2563eb', '#7c3aed', '#db2777'];
                const colors = defaults.map((fallback, index) => validColor(
                    index === 0 ? (tenant?.primary_color || palette[index]) :
                    index === 1 ? (tenant?.secondary_color || palette[index]) : palette[index], fallback
                ));
                const [primary, secondary, accent] = colors;
                const logoUrl = String(tenant?.logo_url || '').trim();
                const logoSrc = /^(https:\/\/|\/)/i.test(logoUrl) ? logoUrl : '';
                const root = document.documentElement;
                root.dataset.institutionPortal = 'true';
                root.dataset.institutionName = tenantName;
                root.dataset.institutionCode = tenantCode;
                root.dataset.institutionId = String(tenant.id);
                colors.forEach((color, index) => root.style.setProperty('--cn-institution-color-' + (index + 1), color));
                root.style.setProperty('--cn-institution-primary', primary);
                root.style.setProperty('--cn-institution-secondary', secondary);
                root.style.setProperty('--cn-institution-gold', accent);
                root.style.setProperty('--institution-primary', primary);
                root.style.setProperty('--institution-secondary', secondary);
                root.style.setProperty('--institution-gold', accent);
                root.style.setProperty('--nchsm-navy', primary);
                root.style.setProperty('--nchsm-teal', secondary);
                root.style.setProperty('--nchsm-gold', accent);

                const setText = (selector, value) => document.querySelectorAll(selector).forEach(el => { el.textContent = value; });
                setText('#main-header .nchsm-header-title', tenantName);
                setText('#main-header .nchsm-header-subtitle', 'Student Portal' + (tenantCode ? ' • ' + tenantCode : ''));
                setText('#dashboard .nchsm-hero-message', 'Shaping Future Healthcare Professionals');
                setText('#dashboard .nchsm-hero-tagline', 'Better Healthcare Through Competence 🎓');
                setText('#dashboard .nchsm-hero-script', 'Knowledge • Skills • Competence');
                setText('#cn-footer-institution,[data-cn-footer-institution]', tenantName);
                document.title = tenantName + ' · Student Portal | Campus Nexus';

                const logoSelectors = '#main-header .nchsm-header-logo,.nchsm-header-logo,[data-institution-logo],#institutionLogo,.sidebar-header .brand-crest';
                if (logoSrc) document.querySelectorAll(logoSelectors).forEach(host => {
                    let img = host.matches('img') ? host : host.querySelector('img');
                    if (!img) {
                        host.replaceChildren();
                        img = document.createElement('img');
                        img.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain';
                        host.appendChild(img);
                    }
                    img.src = logoSrc;
                    img.alt = tenantName + ' logo';
                    img.removeAttribute('srcset');
                });

                let theme = document.getElementById('cn-verified-student-institution-theme');
                if (!theme) {
                    theme = document.createElement('style');
                    theme.id = 'cn-verified-student-institution-theme';
                    (document.head || document.documentElement).appendChild(theme);
                }
                theme.textContent = `
                    :root {
                        --cn-institution-primary: ${primary};
                        --cn-institution-secondary: ${secondary};
                        --cn-institution-gold: ${accent};
                        --cn-brand-primary: ${primary};
                        --cn-brand-secondary: ${secondary};
                        --cn-brand-accent: ${accent};
                    }
                    #sidebar,.sidebar { background:linear-gradient(180deg,${primary},color-mix(in srgb,${secondary} 28%,${primary}))!important; }
                    #sidebar .nav-premium a.active,#sidebar .nav-premium a:hover { background:linear-gradient(110deg,${primary},${secondary})!important;color:#fff!important; }
                    #dashboard .nchsm-hero { background:linear-gradient(112deg,${primary},${secondary})!important;background-image:linear-gradient(112deg,${primary},${secondary})!important;border-color:${accent}!important; }
                    #dashboard .nchsm-hero-image,#dashboard .nchsm-hero-right { display:none!important; }
                    #dashboard .nchsm-hero-overlay { background:linear-gradient(112deg,${primary},${secondary})!important;opacity:1!important; }
                    #dashboard .nchsm-hero-tagline { color:${accent}!important; }
                    #dashboard .nchsm-metric.metric-total { border-color:${accent}!important; }
                    #dashboard .nchsm-announcement { border-color:${accent}!important; }
                    #dashboard .nchsm-announcement>i { color:${accent}!important; }
                    #dashboard .next-class-card,#dashboard .next-exam-card,
                    #dashboard #quick-next-class.nc { background:linear-gradient(115deg,${primary},${secondary})!important;background-image:linear-gradient(115deg,${primary},${secondary})!important;border-color:${accent}!important; }
                    #dashboard .nchsm-action.action-green { background:${colors[0]}!important; }
                    #dashboard .nchsm-action.action-blue { background:${colors[1]}!important; }
                    #dashboard .nchsm-action.action-report { background:${colors[2]}!important;color:${primary}!important; }
                    #dashboard .nchsm-action.action-orange { background:${colors[3]}!important; }
                    #dashboard .nchsm-action.action-purple { background:${colors[4]}!important; }
                    #dashboard .nchsm-action.action-teal { background:${colors[5]}!important; }
                    #main-header .nchsm-header-title { color:${primary}!important; }
                    #main-header .nchsm-header-logo { border-color:${accent}!important; }
                    #main-header .nchsm-header-brand { border-color:${accent}!important; }
                    #cn-student-footer,.cn-student-footer { border-color:${accent}!important; }
                `;
                window.CURRENT_INSTITUTION = tenant;
                window.CURRENT_INSTITUTION_ID = String(tenant.id);
                window.CURRENT_INSTITUTION_CODE = tenantCode;
            };
            applyVerifiedStudentBranding(institution);

            authenticatedStudentProfile.institution = institution;
            authenticatedStudentProfile.institution_name = institution.name || '';
            authenticatedStudentProfile.institution_code = schoolCode;
            authenticatedStudentProfile.school_code = schoolCode;
            window.CURRENT_INSTITUTION = institution;
            window.CURRENT_INSTITUTION_CODE = schoolCode;
            window.currentInstitutionCode = schoolCode;
            window.CURRENT_SCHOOL_CODE = schoolCode;
            window.currentSchoolCode = schoolCode;
            document.documentElement.dataset.institutionId = studentInstitutionId;
            if (schoolCode) document.documentElement.dataset.institutionCode = schoolCode;
            window.nchsmLoadingProgress?.(72, 'Verifying institutional access…');
            console.info('[Student Portal] Authenticated institution resolved:', institution.name, schoolCode);
            if (typeof window.__resolveStudentPortalContext === 'function') {
                window.__resolveStudentPortalContext(authenticatedStudentProfile);
                window.__resolveStudentPortalContext = null;
            }
            document.dispatchEvent(new CustomEvent('studentInstitutionReady', { detail: { userProfile: authenticatedStudentProfile, institution } }));
        } catch (institutionError) {
            console.error('[Student Portal] Could not resolve authenticated institution:', institutionError);
            showStudentPortalBootError(
                'Institution could not be verified',
                institutionError?.message || 'The institution linked to your account could not be verified. Please refresh or contact support.'
            );
            return;
        }

        // Resolve academic period terminology from this student's own institution
        // and programme. This never uses another tenant's programme settings.
        try {
            if (window.CampusAcademicStructure && authenticatedStudentProfile.institution_id && authenticatedStudentProfile.program) {
                window.currentAcademicStructure = await window.CampusAcademicStructure.resolve(
                    studentSupabase,
                    authenticatedStudentProfile.institution_id,
                    authenticatedStudentProfile.program
                );
                const structure = window.currentAcademicStructure;
                const metricLabel = document.getElementById('dashboard-current-block-label');
                if (metricLabel) metricLabel.textContent = structure.singular;
                document.querySelectorAll('[data-academic-period-label]').forEach(el => {
                    el.textContent = el.dataset.academicPeriodLabel === 'plural' ? structure.plural : structure.singular;
                });
                document.querySelectorAll('[data-academic-period-all]').forEach(el => {
                    el.textContent = 'All ' + structure.pluralLower;
                });
            }
        } catch (structureError) {
            console.warn('[Student Portal] Institution academic structure lookup unavailable; retaining legacy labels.', structureError);
        }

        const studentRole = String(authenticatedStudentProfile?.role || '').trim().toLowerCase();
        const studentStatus = String(authenticatedStudentProfile?.status || '').trim().toLowerCase();
        const isApprovedStudent = studentRole === 'student'
            && ['approved', 'active'].includes(studentStatus)
            && authenticatedStudentProfile?.login_enabled !== false
            && !!authenticatedStudentProfile?.institution_id;

        if (!isApprovedStudent) {
            console.warn('Student portal access denied: profile is not an active approved student.', {
                role: studentRole,
                status: studentStatus,
                hasInstitution: !!authenticatedStudentProfile?.institution_id,
                loginEnabled: authenticatedStudentProfile?.login_enabled
            });
            showStudentPortalBootError(
                'Student account access is not active',
                'Your account profile is present, but it is not currently marked as an approved, active student with an assigned institution. Please sign in again or contact your institution administrator to confirm your account approval.'
            );
            return;
        }

        // ===== AUTHENTICATED HEADER IDENTITY =====
        // Always derive the header identity from the real authenticated student.
        // The old header fell back to the literal word "Student", which produced
        // the "ST" avatar on mobile when the profile was not yet exposed globally.
        function syncAuthenticatedHeaderIdentity(profileOverride, authUser) {
            const p = profileOverride || window.db?.currentUserProfile || window.currentUserProfile || {};
            const u = authUser || userSession?.user || {};
            const meta = u?.user_metadata || {};

            const rawName = [
                p.full_name,
                p.name,
                p.student_name,
                meta.full_name,
                meta.name,
                meta.fullName
            ].find(v => typeof v === 'string' && v.trim());

            // Do not use "Student" as the identity when an authenticated name is available.
            const displayName = rawName ? rawName.trim() : '';

            const headerName = document.getElementById('header-user-name');
            if (headerName && displayName) headerName.textContent = displayName;

            const dashboardName = document.getElementById('welcome-student-name');
            if (dashboardName && displayName) dashboardName.textContent = displayName;

            const welcomeHeader = document.getElementById('welcome-header');
            if (welcomeHeader && displayName) {
                welcomeHeader.textContent = 'Welcome back, ' + displayName + '!';
            }

            // Use the student's REAL uploaded profile photo when available.
            // profile_photo_url is preferred; passport_url is the legacy fallback.
            const profilePhotoUrl = [
                p.profile_photo_url,
                p.passport_url
            ].find(v => typeof v === 'string' && v.trim()) || '';

            const fallbackAvatar = displayName
                ? `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=4C1D95&color=fff&size=100&bold=true`
                : 'https://ui-avatars.com/api/?name=Student&background=4C1D95&color=fff&size=100&bold=true';

            // Database photo fields may be private Storage object paths, not
            // browser URLs. Never overwrite an existing/real photo with initials
            // while ProfileModule is preparing a signed URL for the shell.
            const isDirectPhotoUrl = /^https?:\/\//i.test(profilePhotoUrl) &&
                !/\/storage\/v1\/object\/(?:public|sign|authenticated)\//i.test(profilePhotoUrl);
            const hasStoredPhoto = Boolean(profilePhotoUrl);

            const applyDirectPhotoOrFallback = (photo) => {
                if (!photo) return;
                if (isDirectPhotoUrl) {
                    photo.src = profilePhotoUrl;
                    photo.onerror = function () {
                        this.onerror = null;
                        this.src = fallbackAvatar;
                    };
                } else if (!hasStoredPhoto && !photo.getAttribute('src')) {
                    photo.src = fallbackAvatar;
                }
                photo.alt = displayName ? displayName + ' profile' : 'Student profile';
            };

            applyDirectPhotoOrFallback(document.getElementById('header-profile-photo'));

            const sidebarName = document.getElementById('sidebarUserName');
            if (sidebarName && displayName) sidebarName.textContent = displayName;

            applyDirectPhotoOrFallback(document.getElementById('sidebar-avatar'));

            return displayName;
        }

        // Final authoritative profile sync: use the same table that profile.js
        // uses, keyed by the authenticated Supabase user UUID. This guarantees
        // the header and sidebar receive the real student's name even if the
        // database module exposes its profile a moment later.
        async function ensureAuthenticatedStudentIdentity() {
            try {
                let profile = window.db?.currentUserProfile || window.currentUserProfile || null;
                const uid = userSession?.user?.id;

                // ALWAYS use the authenticated user's row as the authoritative
                // source for the shell identity.  Do not trust an earlier
                // fallback profile containing only role/Student information.
                if (uid && window.db?.supabase) {
                    const { data, error } = await window.db.supabase
                        .from('consolidated_user_profiles_table')
                        .select('full_name,student_id,admission_number,profile_photo_url,passport_url,program,block,current_block,role,status')
                        .eq('user_id', uid)
                        .maybeSingle();

                    if (error) {
                        console.warn('⚠️ Authoritative student profile lookup failed:', error.message);
                    } else if (data) {
                        profile = { ...(profile || {}), ...data };
                        window.db.currentUserProfile = profile;
                        window.currentUserProfile = profile;
                        window.app = window.app || {};
                        window.app.user = profile;
                    }
                }

                const displayName = syncAuthenticatedHeaderIdentity(profile, userSession.user);
                if (displayName) {
                    console.log('✅ Student identity synced:', displayName);
                } else {
                    console.warn('⚠️ No student full_name available for authenticated user:', uid);
                }
            } catch (identityError) {
                console.warn('⚠️ Student identity sync failed:', identityError);
            }
        }

        // Wait for the authoritative student name BEFORE Dashboard/Profile
        // modules initialize, so they receive Tiongii instead of the fallback.
        await ensureAuthenticatedStudentIdentity();

        // Re-apply after Dashboard/Profile modules finish initialization.
        document.addEventListener('appReady', () => {
            void ensureAuthenticatedStudentIdentity();
        }, { once: true });
        window.addEventListener('appReady', () => {
            void ensureAuthenticatedStudentIdentity();
        }, { once: true });
        
        window.nchsmLoadingProgress?.(90, 'Preparing your dashboard…');
        console.log('✅ User authenticated');
        
        // Reveal the authenticated shell before optional login telemetry so a
        // slow network request cannot keep the portal hidden.
        const appContent = document.getElementById('app-content');
        if (appContent) appContent.style.display = 'block';
        if (typeof window.nchsmFinishLoading === 'function') window.nchsmFinishLoading();
        else { const loadingScreen = document.getElementById('loading-screen'); if (loadingScreen) loadingScreen.style.display = 'none'; }

        if (window.db.currentUserId && window.ui && window.ui.recordNewLogin) {
            Promise.resolve(window.ui.recordNewLogin(window.db.currentUserId))
                .catch(err => console.warn('Login activity recording failed:', err));
        }
        
        window.supabase = window.db.supabase;
        window.currentUserId = window.db.currentUserId;
        window.currentUserProfile = window.db.currentUserProfile;

        // Initialize only the authenticated shell utilities. The main inline
        // controller owns auth, tab routing and academic module initialization.
        if (window.ui && !window.__CAMPUS_NEXUS_STUDENT_SHELL_READY__) {
            window.__CAMPUS_NEXUS_STUDENT_SHELL_READY__ = true;
            window.ui.supabase = window.db.supabase;
            window.ui.currentUser = userSession.user;

            // Bind the portal's navigation, logout, refresh and utility controls
            // only after authentication. safeInitialize() is intentionally skipped
            // on this page, so these shell listeners must be initialized here.
            if (!window.__CAMPUS_NEXUS_STUDENT_UI_EVENTS_READY__) {
                window.__CAMPUS_NEXUS_STUDENT_UI_EVENTS_READY__ = true;
                window.ui.setupEventListeners?.();
                window.ui.setupProfileDropdown?.();
            }

            window.ui.initializeDateTime?.();
            window.ui.setupOfflineIndicator?.();
            window.ui.setupMobileMenuVisibility?.();
            window.ui.startReviewsBadgeUpdater?.();

            // setupEventListeners() above already binds the hamburger and overlay.
            // Do not attach a second toggle here: two toggles cancel each other on mobile.
        }

        // Authenticated shell is ready: restore the tab before module loaders run.
        // Restore the exact page requested by the URL hash BEFORE modules boot.
        // The final restore below also protects it from modules that initialize
        // themselves by opening Dashboard.
        const initialPortalTab = (typeof window.nchsmGetInitialTab === 'function')
            ? window.nchsmGetInitialTab()
            : 'dashboard';
        if (typeof window.nchsmRestoreInitialTab === 'function') window.nchsmRestoreInitialTab();
        document.dispatchEvent(new Event('appReady'));
        window.dispatchEvent(new Event('appReady'));
        
        // Re-sync after the global profile references are exposed. This also
        // handles profile data that becomes available slightly after appReady.
        syncAuthenticatedHeaderIdentity(window.db.currentUserProfile, userSession.user);
        // Dashboard/Profile modules may refresh the shell after initialization.
        // Re-apply the authoritative identity after those modules have mounted.
        setTimeout(() => ensureAuthenticatedStudentIdentity(), 450);
        setTimeout(() => ensureAuthenticatedStudentIdentity(), 1100);
        
        if (typeof initUI === 'function') initUI();
        if (typeof initProfileModule === 'function') setTimeout(() => initProfileModule(), 100);
        if (typeof initDashboardModule === 'function') {
            setTimeout(() => {
                window.dashboardModule = initDashboardModule(window.db.supabase);
                if (window.dashboardModule && window.currentUserId && window.currentUserProfile) {
                    window.dashboardModule.initialize(window.currentUserId, window.currentUserProfile);
                }
                // Do not force Dashboard after a refresh when another valid
                // tab was requested by #hash/localStorage.
                if (initialPortalTab === 'dashboard') {
                    const dash = document.getElementById('dashboard');
                    if (dash) {
                        dash.style.display = 'block';
                        dash.classList.add('active');
                    }
                } else if (typeof window.showTab === 'function') {
                    window.showTab(initialPortalTab);
                }
            }, 200);
        }
        
        window.app.isInitialized = true;
        window.app.supabase = window.db.supabase;
        window.app.user = window.db.currentUserProfile;
        
        console.log('✅ Application initialized successfully');
        document.dispatchEvent(new CustomEvent('appReady', {
            detail: { userId: window.currentUserId, userProfile: window.currentUserProfile, database: window.db }
        }));
        
        // ===== LOAD FINANCE DATA ON INIT =====
        if (typeof loadStudentFinance === 'function') {
            setTimeout(loadStudentFinance, 1000);
        }
        
        // ===== INITIALIZE ENROLLMENT MODULE =====
        if (typeof initEnrollment === 'function') {
            setTimeout(initEnrollment, 1200);
        }

        // FINAL REFRESH-SAFE ROUTE RESTORE
        // Some legacy modules initialize by showing Dashboard. Re-apply the
        // URL/localStorage route after they finish so refresh always lands on
        // the page the student was actually viewing.
        setTimeout(() => {
            const routeTab = (typeof window.nchsmGetInitialTab === 'function')
                ? window.nchsmGetInitialTab()
                : 'dashboard';
            if (typeof window.showTab === 'function' && document.getElementById(routeTab)) {
                window.showTab(routeTab);
            }
        }, 1500);
        
    } catch (error) {
        console.error('❌ Student portal initialization failed:', error);

        // Keep student data protected, but never leave users with a blank
        // screen or silently hide the reason startup failed.
        showStudentPortalBootError(
            'Student Portal could not load',
            error?.message || 'The portal encountered an unexpected startup error. Please try again.'
        );
    }
}

document.addEventListener('DOMContentLoaded', function() {
    console.log('📱 DOM ready, starting app initialization...');
    initializeApp();
});
