/* Campus Nexus native quick-unlock controls.
   Native PIN hashing, lockout, secure session storage and biometrics are
   provided by the CampusNexusAuth plugin on supported native builds. */
(function () {
  'use strict';

  const cap = window.Capacitor;
  const nativePlatform = cap && typeof cap.getPlatform === 'function' ? cap.getPlatform() : '';
  const isCapacitorNative = !!(cap &&
    ((typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) ||
      nativePlatform === 'android' || nativePlatform === 'ios'));

  // A Home Screen PWA is still a web browser, not a Capacitor native shell.
  // Old app-mode flags and URL parameters can survive when the same domain is
  // opened in Chrome/Safari, so they must never activate native-only auth there.
  // Retain the marker only for the embedded portal inside a real native parent.
  let embeddedNativeShell = false;
  try {
    const isEmbedded = window.parent !== window;
    const hasNativeMarker = localStorage.getItem('cn_android_app_mode') === '1' ||
      localStorage.getItem('cn_ios_app_mode') === '1' ||
      document.cookie.split(';').some(value =>
        ['cn_android_app_mode=1', 'cn_ios_app_mode=1'].includes(value.trim()));
    embeddedNativeShell = isEmbedded && hasNativeMarker;
    if (!isCapacitorNative && !isEmbedded) {
      localStorage.removeItem('cn_android_app_mode');
      localStorage.removeItem('cn_ios_app_mode');
    }
  } catch (_) {}
  const nativeLaunch = isCapacitorNative || embeddedNativeShell;
  if (!nativeLaunch) return;

  const PANEL_ID = 'cn-native-auth';
  const STATUS_ID = 'cn-auth-status';
  let mounted = false;

  function mountNotice(message, retry) {
    if (mounted || document.getElementById(PANEL_ID)) return;
    const host = document.querySelector('#loginForm .form-actions') ||
      document.querySelector('#loginForm') || document.querySelector('.login-card');
    if (!host) return;
    const panel = document.createElement('section');
    panel.id = PANEL_ID;
    panel.setAttribute('aria-live', 'polite');
    panel.innerHTML = '<h3>Campus Nexus secure sign-in</h3><p id="' + STATUS_ID + '"></p><button type="button" id="cn-auth-retry">Retry secure authentication</button>';
    const style = document.createElement('style');
    style.id = 'cn-native-auth-style';
    style.textContent = '#cn-native-auth{margin:18px 0 0;padding:15px;border:1px solid #dbe5ee;border-radius:16px;background:#f7fafc;color:#17324a}#cn-native-auth h3{margin:0 0 6px;font-size:14px}#cn-native-auth p{font-size:12px;color:#52677c;line-height:1.5}#cn-native-auth button{min-height:44px;margin:8px 5px 0 0;padding:0 14px;border:0;border-radius:10px;background:#0b4965;color:#fff;font-weight:750;font-size:12px}#cn-native-auth input{width:100%;height:48px;margin:6px 0;border:1px solid #ccd8e3;border-radius:10px;padding:0 12px;font-size:18px;letter-spacing:8px;text-align:center}#cn-native-auth [hidden]{display:none!important}';
    document.head.append(style);
    host.append(panel);
    mounted = true;
    document.getElementById(STATUS_ID).textContent = message;
    document.getElementById('cn-auth-retry').addEventListener('click', () => {
      panel.remove();
      style.remove();
      mounted = false;
      boot();
    });
  }

  function getPlugin() {
    return window.Capacitor && window.Capacitor.Plugins &&
      window.Capacitor.Plugins.CampusNexusAuth;
  }

  function getParentBridge() {
    if (window.parent === window) return null;
    const methods = ['capability','enrollPin','verifyPin','setBiometricEnabled',
      'authenticateBiometric','saveSession','getSavedSession','clearSession','clear'];
    const pending = new Map();
    let sequence = 0;
    window.addEventListener('message', event => {
      if (event.source !== window.parent || !event.data ||
          event.data.type !== 'CN_NATIVE_AUTH_RESPONSE') return;
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id);
      window.clearTimeout(entry.timer);
      if (event.data.ok) entry.resolve(event.data.result || {});
      else entry.reject(new Error(event.data.error || 'Native authentication failed.'));
    });
    const proxy = {};
    methods.forEach(method => {
      proxy[method] = async options => {
        let requestOptions = options && typeof options === 'object' ? {...options} : {};
        // Some login paths call the native persistence hook before the session
        // object has finished propagating. Resolve the token from the active
        // Supabase client here rather than sending an empty saveSession request.
        if (method === 'saveSession' &&
            ![requestOptions.refreshToken, requestOptions.refresh_token, requestOptions.token]
              .some(value => typeof value === 'string' && value.trim().length > 0)) {
          const client = window.NCHSMLogin && window.NCHSMLogin.supabase || null;
          if (client && client.auth && typeof client.auth.getSession === 'function') {
            const current = await client.auth.getSession();
            const token = current && current.data && current.data.session &&
              current.data.session.refresh_token;
            if (typeof token === 'string' && token.trim().length > 0) {
              requestOptions.refreshToken = token;
            }
          }
        }
        return new Promise((resolve, reject) => {
          const id = 'cn-auth-' + (++sequence) + '-' + Date.now();
          const timer = window.setTimeout(() => {
            pending.delete(id);
            reject(new Error('The Campus Nexus secure service did not respond. Reopen the app and retry.'));
          }, 15000);
          pending.set(id, {resolve, reject, timer});
          window.parent.postMessage({type:'CN_NATIVE_AUTH_REQUEST', id, method, options:requestOptions}, '*');
        });
      };
    });
    return proxy;
  }

  async function loadNativeBridge() {
    const direct = getPlugin();
    if (direct) return direct;

    // The institutional website is hosted in an iframe inside the packaged
    // Capacitor shell. Native plugins are deliberately called by the parent
    // WebView, never by trying to load capacitor.js from the remote website.
    const parentBridge = getParentBridge();
    if (parentBridge) {
      await parentBridge.capability();
      return parentBridge;
    }

    throw new Error('The native secure sign-in service is unavailable. You can still sign in with your password in the Campus Nexus web app.');
  }

  function addControls(plugin) {
    if (document.getElementById(PANEL_ID)) return;
    const host = document.querySelector('#loginForm .form-actions') ||
      document.querySelector('#loginForm') || document.querySelector('.login-card');
    if (!host) return;

    const style = document.createElement('style');
    style.id = 'cn-native-auth-style';
    style.textContent = '#cn-native-auth{margin:18px 0 0;padding:17px;border:1px solid #dce8ed;border-radius:16px;background:#f7fafb;color:#16384d}#cn-native-auth .cn-quick-head{display:flex;align-items:center;gap:11px}#cn-native-auth .cn-quick-icon{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:#e4f1f3;color:#08758a;font-size:22px}#cn-native-auth h3{margin:0 0 3px;font-size:14px;font-weight:800}#cn-native-auth p{margin:3px 0 0;font-size:11px;color:#718492;line-height:1.5}#cn-native-auth input{box-sizing:border-box;width:100%;height:43px;margin:0;border:1px solid #d7e3e9;border-radius:10px;padding:0 12px;font-size:18px;letter-spacing:8px;text-align:center}#cn-native-auth button{min-height:43px;margin:0;padding:0 13px;border:1px solid #d9e5ea;border-radius:10px;background:#07556b;color:#fff;font-weight:800;font-size:11px}#cn-native-auth button.secondary{background:#fff;color:#31556a}#cn-native-auth [hidden]{display:none!important}#cn-native-auth #cn-auth-unlock{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}#cn-native-auth #cn-auth-pin-entry{display:flex;flex-wrap:wrap;gap:8px;width:100%}#cn-native-auth #cn-auth-pin-entry[hidden]{display:none!important}#cn-native-auth #cn-auth-enter-pin{flex:1;min-width:0}#cn-native-auth #cn-auth-status{min-height:16px;margin-top:9px;font-size:10px;color:#6d8190}#cn-native-auth #cn-auth-pin-keypad{flex:1 0 100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;width:100%;margin-top:8px}#cn-native-auth #cn-auth-pin-keypad button{min-height:43px;border:1px solid #75b8dc66;border-radius:11px;background:linear-gradient(145deg,#174b70,#0b3150);color:#fff;font-size:17px;font-weight:800}#cn-native-auth #cn-auth-pin-keypad button[data-cn-pin-key=enter]{background:linear-gradient(100deg,#1688e5,#08b8a7)}#cn-native-auth #cn-auth-pin-keypad button[data-cn-pin-key=back]{background:#ffffff12}';
    document.body.classList.add('cn-android-app-login');
    style.textContent += `
      /* Native Android login: match the approved Campus Nexus dark mobile design. */
      html,body{min-height:100%!important;background:#061a30!important;color:#fff!important}
      body.cn-android-app-login:before{display:none!important}
      body.cn-android-app-login .container{display:block!important;width:100%!important;max-width:560px!important;min-height:100svh!important;margin:0 auto!important;background:transparent!important;box-shadow:none!important;overflow:visible!important}
      body.cn-android-app-login .left-panel,body.cn-android-app-login .mobile-header,body.cn-android-app-login .top-controls{display:none!important}
      body.cn-android-app-login .right-panel{display:flex!important;min-height:100svh!important;background:radial-gradient(ellipse at 8% 0%,#0878ad55,transparent 38%),radial-gradient(ellipse at 100% 100%,#087f7950,transparent 38%),linear-gradient(145deg,#06172d,#0a3154 58%,#071d35)!important}
      body.cn-android-app-login .main-content{width:100%!important;min-height:100svh!important;padding:24px 18px!important;align-items:center!important}
      body.cn-android-app-login .login-card{width:100%!important;max-width:460px!important;padding:25px 21px!important;border:1px solid #ffffff26!important;border-radius:25px!important;background:linear-gradient(145deg,#ffffff19,#ffffff0b)!important;box-shadow:0 22px 70px #0006!important;backdrop-filter:blur(18px)!important}
      body.cn-android-app-login .login-card>.welcome-section{margin:0 0 23px!important;text-align:center!important}
      body.cn-android-app-login .welcome-icon{width:74px!important;height:74px!important;margin:0 auto 15px!important;background:#fff!important;border:2px solid #8bd7ff!important;box-shadow:0 0 30px #1688d455!important}
      body.cn-android-app-login .welcome-title{color:#fff!important;font-size:25px!important;letter-spacing:-.7px!important}
      body.cn-android-app-login .welcome-subtitle{color:#c2d7e8!important;font-size:12px!important}
      body.cn-android-app-login .form-label{color:#e3eff8!important}
      body.cn-android-app-login .form-input{height:52px!important;border:1px solid #9fc4df55!important;border-radius:13px!important;background:#061a30cc!important;color:#fff!important}
      body.cn-android-app-login .form-input::placeholder{color:#91aabd!important}
      body.cn-android-app-login .form-input:focus{border-color:#42c5f5!important;box-shadow:0 0 0 3px #1688d433!important}
      body.cn-android-app-login .password-toggle{color:#9bc9e5!important}
      body.cn-android-app-login .form-group{margin-bottom:16px!important}
      body.cn-android-app-login button[type=submit],body.cn-android-app-login .login-btn,body.cn-android-app-login .primary-btn{min-height:51px!important;border:0!important;border-radius:13px!important;background:linear-gradient(100deg,#1688e5,#08b8a7)!important;color:#fff!important;font-weight:850!important;box-shadow:0 10px 26px #087f9c55!important}
      body.cn-android-app-login .remember-me,body.cn-android-app-login .forgot-password,body.cn-android-app-login .form-options{color:#c3d8e8!important}
      #cn-native-auth{margin:19px 0 0!important;padding:16px!important;border:1px solid #8fc5e755!important;border-radius:17px!important;background:linear-gradient(145deg,#0b3658,#092944)!important;color:#fff!important;box-shadow:inset 0 1px #ffffff12!important}
      #cn-native-auth .cn-quick-icon{background:linear-gradient(145deg,#0b91dc,#08a99e)!important;color:#fff!important;box-shadow:0 0 18px #1688d455!important}
      #cn-native-auth h3{color:#fff!important;font-size:14px!important}
      #cn-native-auth p{color:#b8d0e3!important}
      #cn-native-auth button{min-height:45px!important;border:1px solid #75b8dc66!important;border-radius:12px!important;background:linear-gradient(100deg,#116ca8,#087f86)!important;color:#fff!important;font-size:12px!important}
      #cn-native-auth button.secondary{background:#ffffff0d!important;color:#d8efff!important}
      #cn-native-auth input{height:47px!important;border:1px solid #76b7d966!important;border-radius:12px!important;background:#061a30!important;color:#fff!important}
      #cn-native-auth #cn-auth-status{color:#a8d8ec!important}
      @media(max-width:420px){body.cn-android-app-login .main-content{padding:16px 13px!important}body.cn-android-app-login .login-card{padding:22px 17px!important}}
    `;
    document.head.append(style);

    const panel = document.createElement('section');
    panel.id = PANEL_ID;
    panel.hidden = true;
    panel.innerHTML = '<div class="cn-quick-head"><span class="cn-quick-icon" aria-hidden="true">⌁</span><div><h3>Quick sign-in</h3><p id="cn-auth-intro">Use your saved device credentials for faster access.</p></div></div><div id="cn-auth-unlock"><button type="button" id="cn-auth-fingerprint" hidden>Unlock with fingerprint</button><button type="button" class="secondary" id="cn-auth-use-pin">Use device PIN</button><div id="cn-auth-pin-entry" hidden><input id="cn-auth-enter-pin" inputmode="numeric" autocomplete="one-time-code" maxlength="4" placeholder="••••" aria-label="Enter your four-digit device PIN"><button type="button" id="cn-auth-verify-pin">Unlock</button><div id="cn-auth-pin-keypad" aria-label="PIN keypad"><button type="button" data-cn-pin-key="1">1</button><button type="button" data-cn-pin-key="2">2</button><button type="button" data-cn-pin-key="3">3</button><button type="button" data-cn-pin-key="4">4</button><button type="button" data-cn-pin-key="5">5</button><button type="button" data-cn-pin-key="6">6</button><button type="button" data-cn-pin-key="7">7</button><button type="button" data-cn-pin-key="8">8</button><button type="button" data-cn-pin-key="9">9</button><button type="button" data-cn-pin-key="back" aria-label="Delete last digit">⌫</button><button type="button" data-cn-pin-key="0">0</button><button type="button" data-cn-pin-key="enter" aria-label="Verify PIN">✓</button></div></div></div><p id="' + STATUS_ID + '" role="status" aria-live="polite"></p>';
    host.append(panel);

    const $ = id => document.getElementById(id);
    const status = message => { $(STATUS_ID).textContent = message || ''; };
    const digits = id => { $(id).value = $(id).value.replace(/\D/g, '').slice(0, 4); };
    $('cn-auth-enter-pin').addEventListener('input', () => digits('cn-auth-enter-pin'));
    $('cn-auth-pin-keypad').addEventListener('click', event => {
      const key = event.target.closest('[data-cn-pin-key]');
      if (!key) return;
      const value = key.getAttribute('data-cn-pin-key');
      const input = $('cn-auth-enter-pin');
      if (value === 'back') input.value = input.value.slice(0, -1);
      else if (value === 'enter') $('cn-auth-verify-pin').click();
      else if (/^\d$/.test(value) && input.value.length < 4) input.value += value;
      input.focus();
    });

    function showSetupDialog(options = {}) {
      return new Promise(resolve => {
        if (document.getElementById('cn-post-login-setup')) return resolve('continue');
        const dialog = document.createElement('div');
        dialog.id = 'cn-post-login-setup';
        dialog.setAttribute('role','dialog');
        dialog.setAttribute('aria-modal','true');
        dialog.setAttribute('aria-labelledby','cn-setup-title');
        dialog.innerHTML = '<div class="cn-setup-card"><div class="cn-setup-mark">🔐</div><h2 id="cn-setup-title">Make your next sign-in faster</h2><p class="cn-setup-copy">Would you like to create a four-digit PIN for this device?</p><div id="cn-setup-choice" hidden><button type="button" id="cn-setup-yes">Set up PIN</button></div><div id="cn-setup-pin-step" hidden><label for="cn-setup-pin">Create a four-digit PIN</label><input id="cn-setup-pin" inputmode="numeric" autocomplete="new-password" maxlength="4" placeholder="••••"><label for="cn-setup-confirm">Confirm your PIN</label><input id="cn-setup-confirm" inputmode="numeric" autocomplete="new-password" maxlength="4" placeholder="••••"><p id="cn-setup-error" role="status"></p><button type="button" id="cn-setup-next">Save PIN and continue</button></div><div id="cn-setup-fingerprint-step" hidden><h3>Enable fingerprint?</h3><p class="cn-setup-copy">Use your fingerprint for faster sign-in on this device.</p><p id="cn-fingerprint-error" role="status"></p><button type="button" id="cn-fingerprint-yes">Enable fingerprint</button><button type="button" class="cn-setup-secondary" id="cn-fingerprint-skip">Skip fingerprint</button></div></div>';
        const css=document.createElement('style');css.id='cn-post-login-setup-style';css.textContent='#cn-post-login-setup{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(8,25,43,.72);font-family:Inter,system-ui,sans-serif}#cn-post-login-setup[hidden],[hidden]{display:none!important}.cn-setup-card{box-sizing:border-box;width:min(100%,440px);padding:26px;border-radius:22px;background:#fff;color:#17324a;box-shadow:0 24px 80px #00152b55}.cn-setup-mark{font-size:32px}.cn-setup-card h2{margin:10px 0;font-size:23px}.cn-setup-card h3{margin:12px 0;font-size:20px}.cn-setup-copy{color:#607386;line-height:1.55}.cn-setup-card label{display:block;margin:14px 0 5px;font-size:13px;font-weight:700}.cn-setup-card input{box-sizing:border-box;width:100%;height:52px;margin:0 0 8px;border:1px solid #cad7e2;border-radius:12px;text-align:center;font-size:24px;letter-spacing:12px}.cn-setup-card button{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:12px;background:#0b4965;color:white;font-weight:750}.cn-setup-card button.cn-setup-secondary{background:#edf2f6;color:#17324a}#cn-setup-error,#cn-fingerprint-error{color:#b42318;font-size:13px}';
        document.head.append(css);document.body.append(dialog);
        const $d=id=>dialog.querySelector('#'+id);
        if (options.pinAlreadyEnrolled) {
          $d('cn-setup-title').textContent = 'Enable fingerprint sign-in';
          $d('cn-setup-choice').hidden = true;
          $d('cn-setup-pin-step').hidden = true;
          $d('cn-setup-fingerprint-step').hidden = false;
          $d('cn-setup-fingerprint-step').querySelector('.cn-setup-copy').textContent = 'Your device PIN is already saved. You can now enable fingerprint sign-in for this device.';
        } else {
          // The choice container is hidden in the static dialog markup. Reveal
          // its mandatory PIN-enrolment action on every first-time device setup.
          $d('cn-setup-choice').hidden = false;
        }
        const close=result=>{dialog.remove();css.remove();resolve(result);};
        // PIN enrollment is mandatory; biometric enrollment remains optional.
        $d('cn-setup-yes').onclick=()=>{$d('cn-setup-choice').hidden=true;$d('cn-setup-pin-step').hidden=false;$d('cn-setup-pin').focus()};
        ['cn-setup-pin','cn-setup-confirm'].forEach(id=>$d(id).addEventListener('input',()=>{$d(id).value=$d(id).value.replace(/\D/g,'').slice(0,4)}));
        $d('cn-setup-next').onclick=async()=>{const pin=$d('cn-setup-pin').value,confirm=$d('cn-setup-confirm').value;if(!/^\d{4}$/.test(pin)||pin!==confirm){$d('cn-setup-error').textContent='Enter and confirm the same four-digit PIN.';return}try{await plugin.enrollPin({pin});$d('cn-setup-pin-step').hidden=true;$d('cn-setup-fingerprint-step').hidden=false;const cap=await plugin.capability();if(!cap.available){$d('cn-fingerprint-yes').hidden=true;$d('cn-fingerprint-skip').textContent='Continue with PIN';$d('cn-fingerprint-skip').classList.remove('cn-setup-secondary');$d('cn-fingerprint-skip').textContent='Continue with PIN';$d('cn-fingerprint-error').textContent='This device has no enrolled fingerprint. Your mandatory device PIN will protect quick sign-in.'}}catch(error){$d('cn-setup-error').textContent=error.message||'Could not save your PIN securely.'}};
        $d('cn-fingerprint-yes').onclick=async()=>{const button=$d('cn-fingerprint-yes');button.disabled=true;button.textContent='Enabling fingerprint…';try{const result=await plugin.setBiometricEnabled({enabled:true});if(!result||result.enabled!==true)throw new Error('Android did not confirm fingerprint enrollment.');status('Fingerprint sign-in enabled for this device.');close('continue')}catch(error){await plugin.setBiometricEnabled({enabled:false}).catch(()=>{});$d('cn-fingerprint-error').textContent=(error.message||'Fingerprint sign-in could not be enabled.')+' You can retry or continue with your device PIN.';button.disabled=false;button.textContent='Enable fingerprint'}};
        $d('cn-fingerprint-skip').onclick=()=>close('continue');
      });
    }
    window.CampusNexusPostLoginSetup = async function(authenticatedSession){
      const capability = await plugin.capability();
      const needsPin = !capability.hasPin;
      const needsBiometric = !!capability.hasPin && !!capability.available && !capability.biometricEnabled;
      if (!needsPin && !needsBiometric) return 'continue';
      // Re-check and persist the authenticated refresh token immediately before
      // offering enrollment. This closes the race between password login and
      // the iframe/native bridge becoming ready.
      const saved = await persistCurrentSession(authenticatedSession);
      if(!saved){
        throw new Error('Secure device sign-in could not save your session. Please retry sign-in; dashboard access is paused until device security is ready.');
      }
      return showSetupDialog({ pinAlreadyEnrolled: !needsPin });
    };
    window.dispatchEvent(new CustomEvent('campusnexus:native-auth-ready'));

    async function restoreSession() {
      const saved = await plugin.getSavedSession();
      if (!saved.refreshToken) throw new Error('No saved secure session. Sign in with your password once to enable quick unlock.');
      const client = getLoginClient();
      if (!client) throw new Error('The Campus Nexus sign-in service is not ready. Use password sign-in.');
      const result = await client.auth.setSession({ refresh_token: saved.refreshToken });
      if (result.error) throw result.error;
      const user = result.data && result.data.user;
      if (!user) throw new Error('Your saved session has expired. Sign in with your password.');
      const profileResult = await client.rpc('get_my_login_profile');
      const profile = profileResult.data;
      if (profileResult.error || !profile || profile.user_id !== user.id) {
        await client.auth.signOut();
        await plugin.clearSession();
        throw new Error('Your Campus Nexus profile could not be verified. Sign in with your password.');
      }
      try {
        const [membershipResult, superadminResult] = await Promise.all([
          client.from('institution_users').select('institution_id, role, status')
            .eq('user_id', user.id).eq('role', 'institution_admin').eq('status', 'active'),
          client.rpc('is_current_user_superadmin')
        ]);
        if (!superadminResult.error && (superadminResult.data === true || superadminResult.data?.is_superadmin === true)) {
          profile.role = 'superadmin';
        } else if (!membershipResult.error && Array.isArray(membershipResult.data) && membershipResult.data.length) {
          profile.role = 'institution_admin';
          profile.institution_id = membershipResult.data[0].institution_id;
        }
      } catch (error) { console.warn('Quick unlock role check fell back to verified profile:', error); }
      const context = JSON.parse(sessionStorage.getItem('campus_nexus_institution_context') || '{}');
      if (context.institution_id && String(profile.institution_id) !== String(context.institution_id) &&
          !['superadmin', 'super_admin'].includes(String(profile.role || '').toLowerCase())) {
        await client.auth.signOut();
        await plugin.clearSession();
        throw new Error('This account does not belong to the selected institution.');
      }
      if (!['approved', 'active'].includes(String(profile.status || '').toLowerCase()) || profile.login_enabled === false) {
        await client.auth.signOut();
        await plugin.clearSession();
        throw new Error('Your account is awaiting institution administrator approval.');
      }
      window.NCHSMLogin.redirectToDashboard({
        user_id: profile.user_id, email: profile.email || user.email,
        full_name: profile.full_name || 'User', role: profile.role || 'student',
        program: profile.program || profile.department, staff_id: profile.staff_id || null,
        is_staff: false, two_factor_enabled: !!profile.two_factor_enabled,
        two_factor_secret: profile.two_factor_secret || null,
        two_factor_verified: !!profile.two_factor_verified, institution_id: profile.institution_id || null
      });
    }
    $('cn-auth-fingerprint').addEventListener('click', async () => {
      try { await plugin.authenticateBiometric(); await restoreSession(); }
      catch (error) { status(error.message || 'Fingerprint verification failed.'); }
    });
    $('cn-auth-use-pin').addEventListener('click', () => {
      $('cn-auth-pin-entry').hidden = false;
      $('cn-auth-enter-pin').focus();
    });
    $('cn-auth-verify-pin').addEventListener('click', async () => {
      try {
        const result = await plugin.verifyPin({ pin: $('cn-auth-enter-pin').value });
        if (!result.verified) {
          status('Incorrect PIN. ' + result.remainingAttempts + ' attempts remain.');
          return;
        }
        await restoreSession();
      } catch (error) { status(error.message || 'PIN verification failed.'); }
    });

    // Persist the authenticated session after the first normal password login,
    // and keep it current when Supabase rotates the refresh token.
    function getLoginClient() {
      return window.NCHSMLogin && window.NCHSMLogin.supabase || null;
    }
    async function updateQuickUnlockState() {
      const capability = await plugin.capability();
      const hasPin = !!capability.hasPin;
      const hasSession = !!capability.hasSession;
      // Always show the quick-unlock area in the Campus Nexus mobile app. Before PIN
      // enrollment, explain that the first password sign-in is required.
      panel.hidden = false;
      $('cn-auth-unlock').hidden = !hasPin;
      $('cn-auth-fingerprint').hidden = !(hasPin && hasSession && capability.available && capability.biometricEnabled);
      $('cn-auth-use-pin').disabled = !(hasPin && hasSession);
      $('cn-auth-use-pin').textContent = hasPin && hasSession ? 'Use PIN' : (hasPin ? 'PIN saved — sign in once first' : 'Complete secure setup after password sign-in');
      if (hasPin && hasSession) status('Secure quick sign-in is ready on this device.');
      else if (hasPin) status('Your PIN is saved. Sign in once with your password to finish enabling PIN and fingerprint quick unlock.');
      else status('First sign in with your password. We will then ask you to create a device PIN and optionally enable fingerprint.');
    }
    // Serialize native secure refresh-token writes. Supabase rotates refresh tokens;
    // overlapping auth-state callbacks must never let an older token finish last.
    let secureSessionSaveQueue = Promise.resolve();
    function saveSecureRefreshToken(refreshToken) {
      if (typeof refreshToken !== 'string' || !refreshToken.trim()) {
        return Promise.reject(new Error('A valid Supabase refresh token is required.'));
      }
      const next = secureSessionSaveQueue.catch(() => {}).then(() =>
        plugin.saveSession({ refreshToken: refreshToken.trim() })
      );
      secureSessionSaveQueue = next;
      return next;
    }

    async function persistCurrentSession(authenticatedSession) {
      const client = getLoginClient();
      if (!client || !client.auth || !client.auth.getSession) return false;
      let session = authenticatedSession || window.__CN_AUTHENTICATED_SESSION || null;
      if (!session || typeof session.refresh_token !== 'string' || session.refresh_token.length === 0) {
        const current = await client.auth.getSession();
        session = current && current.data && current.data.session;
      }
      if (!session || typeof session.refresh_token !== 'string' || session.refresh_token.length === 0) {
        // Recover from the same Supabase client's persisted session if Android
        // WebView returns an empty getSession snapshot during iframe sign-in.
        try {
          const storage = client.auth.storage;
          const storageKey = client.auth.storageKey;
          if (storage && storageKey && typeof storage.getItem === 'function') {
            const raw = await storage.getItem(storageKey);
            const stored = typeof raw === 'string' ? JSON.parse(raw) : raw;
            const candidates = [stored, stored && stored.currentSession, stored && stored.session];
            const expectedUserId = authenticatedSession && authenticatedSession.user && authenticatedSession.user.id;
            const recovered = candidates.find(candidate =>
              candidate && typeof candidate.refresh_token === 'string' && candidate.refresh_token.length > 0 &&
              (!expectedUserId || !candidate.user || candidate.user.id === expectedUserId)
            );
            if (recovered) session = recovered;
          }
        } catch (storageError) {
          console.warn('Supabase persisted-session recovery was unavailable:', storageError && storageError.message || storageError);
        }
      }
      if (!session || typeof session.refresh_token !== 'string' || session.refresh_token.length === 0) {
        throw new Error('Campus Nexus could not retrieve the active Supabase refresh token from the live session or its configured storage. Please sign in again before enabling PIN or fingerprint.');
      }
      await saveSecureRefreshToken(session.refresh_token);
      await updateQuickUnlockState();
      return true;
    }
    window.CampusNexusPersistSecureSession = persistCurrentSession;
    const client = getLoginClient();
    if (client && client.auth && client.auth.onAuthStateChange) {
      client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          // A normal portal logout must preserve the encrypted Android refresh token.
          // The user explicitly clears device credentials only through account/security reset.
          updateQuickUnlockState().catch(() => {});
        } else if (session && session.refresh_token &&
          ['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED', 'INITIAL_SESSION'].includes(event)) {
          saveSecureRefreshToken(session.refresh_token)
            .then(() => updateQuickUnlockState())
            .catch(error => console.warn('Campus Nexus secure session update failed:', error));
        }
      });
      // Also handle the case where password login established the session before
      // this deferred native-auth script attached its listener.
      persistCurrentSession().catch(error => console.warn('Campus Nexus initial secure session save failed:', error));
    }
    window.CampusNexusSecureLogout = async function (suppliedClient) {
      const activeClient = suppliedClient || getLoginClient();
      if (!activeClient || !activeClient.auth) throw new Error('The active sign-in client is unavailable.');
      let savedRefreshToken = null;
      try {
        const current = await activeClient.auth.getSession();
        const session = current && current.data && current.data.session;
        savedRefreshToken = session && session.refresh_token || null;
        if (savedRefreshToken) {
          // Save the refresh token in the device secure store BEFORE ending the web session.
          await saveSecureRefreshToken(savedRefreshToken);
        }
      } catch (error) {
        console.error('Could not preserve native quick-login session:', error);
        throw error;
      }
      // End the in-memory Supabase session locally. The SIGNED_OUT listener only
      // refreshes the quick-login UI; it deliberately does not erase Keystore data.
      try {
        if (activeClient.auth.stopAutoRefresh) await activeClient.auth.stopAutoRefresh();
        const result = await activeClient.auth.signOut({ scope: 'local' });
        if (result && result.error) throw result.error;
      } catch (signOutError) {
        console.warn('Supabase local sign-out fallback:', signOutError);
        try {
          const storage = activeClient.auth.storage;
          const storageKey = activeClient.auth.storageKey;
          if (storage && storageKey && storage.removeItem) await storage.removeItem(storageKey);
        } catch (storageError) {
          console.error('Could not clear local Supabase auth storage:', storageError);
        }
      }
      // Remove legacy portal identity caches; never clear the encrypted native token here.
      try {
        ['userProfile','currentUserId','staffSession','lecturerEmail','lecturerActiveTab'].forEach(key => {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        });
      } catch (_) {}
      return { success: true, secureSessionPreserved: !!savedRefreshToken };
    };
    // The password login script may initialize its Supabase client after this deferred
    // native script. Re-check it and persist the already-authenticated session once ready.
    let authBindingAttempts = 0;
    const bindLoginClient = () => {
      const activeClient = getLoginClient();
      if (activeClient && activeClient.auth) {
        if (activeClient !== client && activeClient.auth.onAuthStateChange) {
          activeClient.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT') {
              // Intentional portal logout preserves the encrypted native refresh token.
              // Explicit account revocation clears it through clearSession().
              return;
            }
            if (session && session.refresh_token && ['SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED','INITIAL_SESSION'].includes(event)) {
              saveSecureRefreshToken(session.refresh_token).then(updateQuickUnlockState)
                .catch(error => console.warn('Campus Nexus secure session update failed:', error));
            }
          });
        }
        persistCurrentSession().catch(error => console.warn('Campus Nexus deferred secure session save failed:', error));
        return true;
      }
      authBindingAttempts += 1;
      if (authBindingAttempts < 40) window.setTimeout(bindLoginClient, 250);
      return false;
    };
    window.addEventListener('campusnexus:login-success', () => {
      persistCurrentSession().catch(error => console.warn('Campus Nexus login session save failed:', error));
    });
    bindLoginClient();
    updateQuickUnlockState().catch(error => status(error.message || 'Device authentication is unavailable.'));
  }

  async function boot() {
    try {
      const plugin = await loadNativeBridge();
      addControls(plugin);
    } catch (error) {
      mountNotice(error.message || 'Native authentication is not available in this app session.', true);
      console.warn('Campus Nexus native authentication:', error);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
