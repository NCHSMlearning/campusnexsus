const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..');const java=fs.readFileSync(path.join(root,'native-plugins/CampusNexusAuthPlugin.java'),'utf8');const js=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');

test('redesigned login labels native controls as quick sign-in and keeps PIN entry collapsed until requested',()=>{
 const auth=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
 assert.match(auth,/Quick sign-in/);
 assert.match(auth,/Use device PIN/);
 assert.match(auth,/id="cn-auth-pin-entry" hidden/);
 assert.match(auth,/#cn-auth-pin-entry\[hidden\]\{display:none!important\}/);
});
test('native refresh-token writes are serialized so an older rotating token cannot overwrite a newer one',()=>{
 const auth=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
 assert.match(auth,/let secureSessionSaveQueue = Promise\.resolve\(\)/);
 assert.match(auth,/secureSessionSaveQueue\.catch\(\(\) => \{\}\)\.then\(\(\) =>/);
 assert.match(auth,/saveSecureRefreshToken\(session\.refresh_token\)/);
 assert.doesNotMatch(auth,/plugin\.saveSession\(\{\s*refreshToken:\s*session\.refresh_token/);
});

test('native authentication uses Android strong biometric prompt and encrypted token storage',()=>{assert.match(java,/BiometricPrompt/);assert.match(java,/AndroidKeyStore/);assert.match(java,/AES\/GCM\/NoPadding/);assert.match(java,/PBKDF2WithHmacSHA256/);});
test('PIN has retry lockout and native unlock revalidates institution account status',()=>{assert.match(java,/pinLockedUntil/);assert.match(js,/profile\.status/);assert.match(js,/institution_id/);});

test('native login script parses and waits for the Android bridge instead of silently disappearing',()=>{const vm=require('node:vm');assert.doesNotThrow(()=>new vm.Script(js));assert.match(js,/CN_NATIVE_AUTH_REQUEST/);assert.match(js,/CN_NATIVE_AUTH_RESPONSE/);assert.match(js,/window\.parent\.postMessage/);assert.match(js,/getPlugin\(\)/);});
test('quick unlock checks PIN and saved-session flags without consuming an unlock grant during page load',()=>{assert.match(js,/capability\(\)/);assert.match(js,/capability\.hasPin/);assert.match(js,/capability\.hasSession/);assert.doesNotMatch(js,/const cap=await plugin\.capability\(\);const saved=await plugin\.getSavedSession\(\)/);});
test('native biometric enabled state is exposed by the Android plugin',()=>{assert.match(java,/biometricEnabled/);});

const appHtml=fs.readFileSync(path.join(root,'www/index.html'),'utf8');
const updaterWorkflow=fs.readFileSync(path.join(root,'../.github/workflows/build-campus-nexus-app.yml'),'utf8');
test('Android updater reads the live release manifest through the native plugin, not localhost fetch',()=>{
 const script=appHtml.slice(appHtml.indexOf("const button=document.getElementById('appUpdateCheck')"));
 assert.match(script,/plugin\.getLatestRelease\(\)/);
 assert.match(script,/new URL\(latest\.apkUrl,'https:\/\/campusnexus\.co\.ke'\)/);
 assert.doesNotMatch(script,/fetch\(MANIFEST/);
});
test('native updater validates the official release manifest and SHA-256 before installation',()=>{
 assert.match(updaterWorkflow,/public void getLatestRelease\(PluginCall call\)/);
 assert.match(updaterWorkflow,/app-update\.json/);
 assert.match(updaterWorkflow,/sha256\.matches/);
 assert.match(updaterWorkflow,/releaseTag\.equals\("campus-nexus-app-v" \+ version\)/);
});

test('native quick unlock remains enabled after the institution gate removes the source query',()=>{
 assert.match(js,/cap\.isNativePlatform\(\)/);
 assert.match(js,/localStorage\.getItem\('cn_android_app_mode'\)/);
 assert.match(js,/cn_android_app_mode=1/);
});

const appShell=fs.readFileSync(path.join(root,'../campus-nexus-app-shell.js'),'utf8');
test('packaged app keeps Capacitor origin and opens institution portals in a trusted iframe',()=>{
 assert.match(appHtml,/<iframe id="cn-portal-frame"/);
 assert.match(appHtml,/frame\.src=target/);
 assert.match(appHtml,/CN_NATIVE_AUTH_REQUEST/);
 assert.doesNotMatch(appHtml,/window\.location\.assign\(target\)/);
});
test('remote login proxies only approved native authentication methods to the Capacitor parent',()=>{
 assert.match(js,/getParentBridge/);
 assert.match(js,/window\.parent\.postMessage/);
 assert.match(appHtml,/allowedOrigins\.has\(event\.origin\)/);
 assert.match(appHtml,/allowedMethods\.has\(data\.method\)/);
});
test('legacy institution administrator receives admin shortcuts rather than lecturer shortcuts',()=>{
 assert.match(appShell,/isLegacyAdmin/);
 assert.match(appShell,/key:'lecturer-directory',label:'Staff'/);
 assert.match(appShell,/key:'cats',label:'Exams'/);
});

test('PIN and biometric restore use the same secure self-profile RPC as password login',()=>{
 assert.match(js,/client\.rpc\('get_my_login_profile'\)/);
 assert.doesNotMatch(js,/from\('consolidated_user_profiles_table'\)/);
 assert.match(js,/is_current_user_superadmin/);
 assert.match(js,/institution_users/);
});

test('native quick unlock binds after the login client is ready and persists before dashboard redirect',()=>{assert.match(fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8'),/bindLoginClient/);assert.match(fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8'),/CampusNexusPersistSecureSession/);assert.match(fs.readFileSync(path.join(root,'..','platform','login-script.js'),'utf8'),/window\.CampusNexusPostLoginSetup\(authenticatedSession\)/);});

test('Android first-login setup is offered after secure session persistence and PIN setup completes and continues into the portal',()=>{
 const auth=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
 const login=fs.readFileSync(path.join(root,'..','platform','login-script.js'),'utf8');
 assert.match(auth,/CampusNexusPostLoginSetup/);
 assert.match(auth,/Set up PIN/);
 assert.doesNotMatch(auth,/Not now|cn-setup-later/);
 assert.match(auth,/Enable fingerprint/);
 assert.doesNotMatch(auth,/\$d\('cn-setup-later'\)/);
 assert.match(auth,/Skip fingerprint/);
 assert.match(login,/window\.CampusNexusPostLoginSetup\(authenticatedSession\)/);
 assert.match(auth,/panel\.hidden = false/);
 assert.doesNotMatch(auth,/cn_native_quick_setup_skipped/);
 assert.match(auth,/const needsBiometric = !!capability\.hasPin && !!capability\.available && !capability\.biometricEnabled/);
 assert.match(auth,/showSetupDialog\(\{ pinAlreadyEnrolled: !needsPin \}\)/);
 assert.match(auth,/Enable fingerprint sign-in/);
 assert.doesNotMatch(auth,/if\(cap\.hasPin\)return 'continue'/);
 assert.match(auth,/campusnexus:native-auth-ready/);
 assert.doesNotMatch(login,/setTimeout\(finish, 18000\)/);
 assert.match(auth,/close\('continue'\)/);
 assert.match(auth,/CampusNexusSecureLogout/);
});

test('normal Supabase sign-out preserves the encrypted Android refresh token',()=>{
 const auth=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
 assert.match(auth,/if \(event === 'SIGNED_OUT'\) \{\s*\/\/ A normal portal logout must preserve the encrypted Android refresh token/);
 assert.doesNotMatch(auth,/if \(event === 'SIGNED_OUT'\) \{\s*plugin\.clearSession\(/);
});

const loginSource=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
test('login defines Android app launch detection before completeLogin uses it',()=>{assert.match(loginSource,/const androidAppLaunch = \(\(\) => \{/);assert.match(loginSource,/localStorage.getItem\('cn_android_app_mode'\) === '1'/);assert.match(loginSource,/params.get\('source'\) === 'android-app'/);});
const studentUi=fs.readFileSync(path.join(root,'..','js/ui.js'),'utf8');
const lecturerUi=fs.readFileSync(path.join(root,'..','platform/js/lecturer-ui.js'),'utf8');
test('Android app shell keeps the student hamburger available and makes sidebar navigation independently scrollable',()=>{
 assert.doesNotMatch(appShell,/#mobile-menu-toggle,body\.cn-native-app \.mobile-nav-toggle\{display:none!important\}/);
 assert.match(appShell,/mobileToggle\.addEventListener\('click'/);
 assert.match(appShell,/scrollRegion\.style\.overflowY = 'auto'/);
 assert.match(appShell,/scrollRegion\.style\.minHeight = '0'/);
});
test('staff login establishes a real Supabase Auth refresh-token session before quick unlock',()=>{
 assert.match(loginSource,/this\.supabase\.auth\.signInWithPassword\(\{\s*email: staffProfile\.email/);
 assert.match(loginSource,/staffAuth\.data\?\.session\?\.refresh_token/);
 assert.match(loginSource,/staff account is not yet linked to a secure Campus Nexus sign-in/);
});
test('student shell binds the mobile hamburger only once to prevent open-close cancellation',()=>{
 const boot=fs.readFileSync(path.join(root,'..','platform','js','student-auth-boot.js'),'utf8');
 assert.match(boot,/setupEventListeners\?\.\(\)/);
 assert.doesNotMatch(boot,/menuButton\.addEventListener\('click'/);
});
test('student logout ends the local Supabase session and always returns to login after confirmation',()=>{
 assert.match(studentUi,/auth\.signOut\(\{ scope: 'local' \}\)/);
 assert.match(studentUi,/window\.location\.replace\('\/login'\)/);
});
test('lecturer logout awaits its secure logout path and has a shared login fallback',()=>{
 assert.match(lecturerUi,/await window\.lecturerDB\.logout\(\)/);
 assert.match(lecturerUi,/window\.location\.replace\('\/login'\)/);
});
test('native secure logout saves Keystore token before ending the in-memory Supabase session locally',()=>{
 const saveAt=js.indexOf('await saveSecureRefreshToken(savedRefreshToken)');
 const signOutAt=js.indexOf("activeClient.auth.signOut({ scope: 'local' })");
 assert.ok(saveAt>=0 && signOutAt>saveAt);
});


test('Android login blocks dashboard access when mandatory native PIN enrollment is unavailable',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 assert.match(login,/Android device security is fail-closed/);
 assert.match(login,/Dashboard access is blocked until your device PIN is configured/);
 assert.doesNotMatch(login,/deviceSetupError/);
 assert.doesNotMatch(login,/sessionStorage\.setItem\('cn_device_security_setup_pending', '1'\)/);
});
test('student profile loads a native device security controller for profile security settings',()=>{
 const student=fs.readFileSync(path.join(root,'..','platform/student.html'),'utf8');
 assert.match(student,/student-device-security\.js\?v=/);
 assert.match(fs.readFileSync(path.join(root,'..','platform/js/student-device-security.js'),'utf8'),/profile-security-section/);
 assert.match(fs.readFileSync(path.join(root,'..','platform/js/student-device-security.js'),'utf8'),/Require PIN for Android sign-in/);
});

test('native auth script cache is busted for enforced device security release',()=>{const login=fs.readFileSync(path.join(root,'..','platform/login.html'),'utf8');assert.match(login,/native-auth\.js\?v=[^"']+/);});

test('native session persistence receives the exact Supabase session returned by password authentication',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 const auth=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
 assert.match(login,/authSession: sessionState\.session/);
 assert.match(login,/authSession: authenticatedStaffSession/);
 assert.match(login,/window\.CampusNexusPostLoginSetup\(authenticatedSession\)/);
 assert.match(login,/window\.CampusNexusPostLoginSetup\(authenticatedSession\)/);
 assert.match(auth,/persistCurrentSession\(authenticatedSession\)/);
});
test('native refresh token bridge rejects empty tokens before calling Android Keystore',()=>{
 const app=fs.readFileSync(path.join(root,'www/index.html'),'utf8');
 const plugin=fs.readFileSync(path.join(root,'native-plugins/CampusNexusAuthPlugin.java'),'utf8');
 assert.match(app,/data\.method==="saveSession"/);
 assert.match(app,/requestOptions\.refreshToken=token/);
 assert.match(app,/portal\.NCHSMLogin&&portal\.NCHSMLogin\.supabase/);
 assert.match(app,/portal\.auth\.getSession|client\.auth\.getSession/);
 assert.match(app,/portal\.localStorage\.getItem\(storageKey\)/);
 assert.match(app,/signed-in account did not return a refresh token/);
 assert.match(plugin,/call\.getString\("refresh_token"\)/);
});

test('student mobile profile exposes Android PIN and fingerprint controls inside its Security Settings accordion',()=>{
 const student=fs.readFileSync(path.join(root,'..','platform/student.html'),'utf8');
 const security=fs.readFileSync(path.join(root,'..','platform/js/student-device-security.js'),'utf8');
 assert.match(student,/class="profile-security-section profile-security-section-mobile"/);
 assert.match(student,/student-device-security\.js\?v=20261129-device-security-v2/);
 assert.match(security,/summary\.insertAdjacentElement\('afterend',card\)/);
});
test('Android login explains username/password and PIN/fingerprint as distinct sign-in methods',()=>{
 const auth=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
 assert.match(auth,/Quick sign-in/);
 assert.match(auth,/Use device PIN/);
 assert.match(auth,/Complete secure setup after password sign-in/);
});

test('native iframe bridge recovers the refresh token from the active Supabase session before saveSession',()=>{
 const bridge=js.indexOf("if (method === 'saveSession' &&");
 const getSession=js.indexOf("client.auth.getSession()",bridge);
 const post=js.indexOf("method, options:requestOptions",bridge);
 assert.ok(bridge>=0 && getSession>bridge && post>getSession);
});
test('native secure session persistence falls back to the live Supabase session when the supplied session is incomplete',()=>{
 const persist=js.indexOf('async function persistCurrentSession(authenticatedSession)');
 const fallback=js.indexOf('const current = await client.auth.getSession()',persist);
 const save=js.indexOf('await saveSecureRefreshToken(session.refresh_token)',persist);
 assert.ok(fallback>persist && save>fallback);
});

test('parent-frame saveSession fallback reads the Supabase client from the outer window scope',()=>{
 const auth=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
 const bridge=auth.indexOf('function getParentBridge()');
 const fallback=auth.indexOf('window.NCHSMLogin && window.NCHSMLogin.supabase',bridge);
 assert.ok(bridge>=0 && fallback>bridge);
});

test('two-factor completion restores and passes the active Supabase session into device security setup',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 assert.match(login,/verifiedAuthState, error: verifiedAuthError/);
 assert.match(login,/verifiedAuthState\.session/);
 assert.match(login,/authenticatedSession = currentAuth && currentAuth\.data && currentAuth\.data\.session/);
});

test('student and lecturer sign-in do not wait on the institution-admin invitation claim',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 const start=login.indexOf('// This invitation-claim RPC is only relevant');
 const end=login.indexOf('localStorage.setItem(\'userProfile\'',start);
 assert.ok(start>=0 && end>start);
 const claimBlock=login.slice(start,end);
 assert.match(claimBlock,/roleMayClaimInstitution = \/admin\/i/);
 assert.match(claimBlock,/if \(this\.supabase\?\.rpc && roleMayClaimInstitution\)/);
});
test('email password login uses the direct Supabase password-grant tokens as its authoritative session',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 const start=login.indexOf("if (identifier.includes('@'))");
 const grant=login.indexOf('/auth/v1/token?grant_type=password',start);
 const setSession=login.indexOf('this.supabase.auth.setSession({',grant);
 const guard=login.indexOf('Your login session was not fully established',setSession);
 assert.ok(start>0 && grant>start && setSession>grant && guard>setSession);
 const block=login.slice(start,guard);
 assert.match(block,/tokenPayload\.access_token/);
 assert.match(block,/tokenPayload\.refresh_token/);
 assert.match(block,/session: \{ \.\.\.tokenPayload, user: tokenPayload\.user \}/);
 assert.match(block,/sdkSession\.data\?\.session\?\.user\?\.id === tokenPayload\.user\.id/);
});
test('password login requires a refreshable session belonging to the authenticated user',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 const guard=login.indexOf('const sessionHasRefreshToken = value =>');
 const fail=login.indexOf('Campus Nexus did not receive a secure refresh token',guard);
 assert.ok(guard>0 && fail>guard);
 assert.match(login.slice(guard,fail),/sessionState\.session\.user\?\.id !== authData\.user\.id/);
 assert.match(login.slice(guard,fail),/sessionHasRefreshToken\(sessionState\.session\)/);
 assert.match(login.slice(guard,fail),/passwordGrantSession\.refresh_token/);
});
test('successful Supabase authentication requires first-time Android device enrollment before dashboard redirect',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 const start=login.indexOf('Android device security is fail-closed');
 const redirect=login.indexOf('this.redirectToDashboard(safeProfile)',start);
 assert.ok(start>0 && redirect>start);
 const block=login.slice(start,redirect);
 assert.match(block,/await waitForNativeSetup\(\)/);
 assert.match(block,/window\.CampusNexusPostLoginSetup\(authenticatedSession\)/);
 assert.match(block,/15000/);
 assert.match(block,/Dashboard access is blocked/);
 assert.doesNotMatch(block,/catch \(deviceSetupError\)/);
});
test('login page cache key refreshes the no-refresh-required login flow',()=>{
 const html=fs.readFileSync(path.join(root,'..','platform/login.html'),'utf8');
 assert.match(html,/login-script-v27\.js\?v=20261226-google-branding-popup-v16/);
});



test('Android quick unlock only advertises a decryptable saved session and masks PIN entry',()=>{
 const plugin=fs.readFileSync(path.join(root,'native-plugins/CampusNexusAuthPlugin.java'),'utf8');
 const app=fs.readFileSync(path.join(root,'www/index.html'),'utf8');
 assert.match(plugin,/String token=open\(sealed\);hasSession=token!=null&&!token\.trim\(\)\.isEmpty\(\)/);
 assert.match(plugin,/remove\("session"\)\.remove\("unlockGrantUntil"\)/);
 assert.match(app,/id="nativePin" class="pin-input" type="password"/);
 assert.match(app,/autocomplete="current-password"/);
});
test('Expired native quick-unlock refresh tokens are cleared and fall back to password login',()=>{
 const auth=fs.readFileSync(path.join(root,'..','platform/js/native-auth.js'),'utf8');
 assert.match(auth,/client\.auth\.setSession\(\{ refresh_token: saved\.refreshToken \}\)/);
 assert.match(auth,/await plugin\.clearSession\(\)\.catch\(\(\) => \{\}\)/);
 assert.match(auth,/saved Campus Nexus session has expired or is invalid/);
});

test('Android app login is rendered natively and delegates authentication to the existing secure portal pipeline',()=>{
 const app=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
 const login=fs.readFileSync(path.join(root,'..','platform','login-script-v27.js'),'utf8');
 assert.match(app,/nativeLoginForm/);
 assert.match(app,/nativeRole/);
 assert.match(app,/CN_NATIVE_LOGIN_REQUEST/);
 assert.match(login,/CN_NATIVE_LOGIN_REQUEST/);
 assert.match(login,/NCHSMLogin\.executeLogin/);
 assert.match(login,/NCHSMLogin\.completeLogin/);
 assert.match(login,/campus_nexus_login_portal/);
 assert.match(login,/CN_NATIVE_LOGIN_2FA/);
 assert.match(app,/CN_NATIVE_QUICK_UNLOCK/);
});

test('Android restored Supabase sessions require device PIN setup before dashboard redirect',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 const restore=login.indexOf('Existing Supabase sessions must pass the same mandatory Android');
 const setup=login.indexOf('CampusNexusPostLoginSetup(session)',restore);
 const redirect=login.indexOf('window.NCHSMLogin.redirectToDashboard({',setup);
 assert.ok(restore>0 && setup>restore && redirect>setup);
 assert.match(login.slice(restore,redirect),/Android device setup bridge unavailable/);
 assert.match(login.slice(restore,redirect),/Android device PIN setup was not completed/);
});

test('Android password login does not silently fall back when the native security bridge is missing',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 assert.match(login,/Dashboard access is blocked until your device PIN is configured/);
 assert.match(login,/15000/);
 assert.doesNotMatch(login,/safely falls back/);
});

test('Android password login cannot defer mandatory PIN enrollment to profile settings',()=>{
 const login=fs.readFileSync(path.join(root,'..','platform/login-script.js'),'utf8');
 const setup=login.indexOf('await waitForNativeSetup()');
 const redirect=login.indexOf('this.redirectToDashboard(safeProfile)',setup);
 assert.ok(setup>0 && redirect>setup);
 assert.doesNotMatch(login,/sessionStorage\.setItem\(['"]cn_device_security_setup_pending/);
 assert.match(login,/sessionStorage\.removeItem\(['"]cn_device_security_setup_pending/);
});
test('successful PIN and fingerprint setup continues into the authenticated portal without restarting login',()=>{
 assert.match(js,/close\('continue'\)/);
 assert.doesNotMatch(js,/close\('restart'\)/);
 const fingerprint=js.slice(js.indexOf("$d('cn-fingerprint-yes').onclick"),js.indexOf("$d('cn-fingerprint-skip').onclick"));
 assert.match(fingerprint,/setBiometricEnabled\(\{enabled:true\}\)/);
 assert.doesNotMatch(fingerprint,/authenticateBiometric/);
 assert.match(fingerprint,/close\('continue'\)/);
});

test('first-time Android setup visibly presents the Set up PIN action instead of an empty dialog',()=>{
 const auth=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
 assert.match(auth,/cn-setup-choice'\)\.hidden = false/);
 assert.match(auth,/Set up PIN/);
 assert.match(auth,/Enable fingerprint sign-in/);
});

test('native bridge and Android Keystore accept opaque non-empty Supabase refresh tokens without undocumented length assumptions',()=>{
 assert.match(appHtml,/token\.trim\(\)\.length===0/);
 assert.doesNotMatch(appHtml,/token\.trim\(\)\.length<20/);
 assert.match(java,/refresh\.isEmpty\(\)/);
 assert.doesNotMatch(java,/refresh\.length\(\)<20/);
});


test('Android updater refuses to call an older or mismatched release manifest up to date',()=>{
 const home=fs.readFileSync(path.join(root,'www/index.html'),'utf8');
 const shell=fs.readFileSync(path.join(root,'..','campus-nexus-app-shell.js'),'utf8');
 assert.match(home,/Number\(latest\.versionCode\)<Number\(installed\.versionCode\)/);
 assert.match(home,/published update manifest does not match this installed app version/);
 assert.match(shell,/Number\(meta\.versionCode\) < Number\(installed\.versionCode\)/);
 assert.match(shell,/published Campus Nexus release information does not match this installation/);
 assert.match(home,/We will not offer a downgrade/);
});


const nativeShell=fs.readFileSync(path.join(root,'www/native-shell.js'),'utf8');
test('native app shell configures Android status bar, keyboard, haptics and system back navigation',()=>{
 const vm=require('node:vm');
 assert.doesNotThrow(()=>new vm.Script(nativeShell));
 assert.match(nativeShell,/StatusBar/);
 assert.match(nativeShell,/setBackgroundColor/);
 assert.match(nativeShell,/Keyboard/);
 assert.match(nativeShell,/setResizeMode/);
 assert.match(nativeShell,/Haptics/);
 assert.match(nativeShell,/backButton/);
 assert.match(appHtml,/<script src="native-shell\.js"><\/script>/);
});

const nativePortalBridge = fs.readFileSync(path.join(root, '..', 'platform', 'login-script-v27.js'), 'utf8');
test('native app validates the selected portal against the authenticated account role', () => {
  assert.match(nativePortalBridge, /allowedRoles=new Set\(\["student","lecturer","hod","institution_admin","superadmin"\]\)/);
  assert.match(nativePortalBridge, /head_of_department:"hod"/);
  assert.match(nativePortalBridge, /nursing_hod:"hod"/);
  assert.match(nativePortalBridge, /super_admin:"superadmin"/);
  assert.match(nativePortalBridge, /rolePermissions\[selectedRole\]/);
  assert.match(nativePortalBridge, /choose the correct login portal/);
  const vm = require('node:vm');
  assert.doesNotThrow(() => new vm.Script(nativePortalBridge));
});
