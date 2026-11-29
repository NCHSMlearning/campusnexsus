/* Campus Nexus native quick-unlock controls.
   Native PIN hashing, lockout, encrypted refresh-token storage and biometrics
   are provided by the CampusNexusAuth Android plugin. */
(function () {
  'use strict';

  const cap = window.Capacitor;
  const query = new URLSearchParams(window.location.search);
  let nativeLaunch = query.get('source') === 'android-app' ||
    !!(cap && ((typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) ||
      (typeof cap.getPlatform === 'function' && cap.getPlatform() === 'android')));
  // The institution-code gate and portal redirects can legitimately remove the
  // original query string. The app shell persists this flag before navigation.
  try {
    nativeLaunch = nativeLaunch ||
      localStorage.getItem('cn_android_app_mode') === '1' ||
      document.cookie.split(';').some(value => value.trim() === 'cn_android_app_mode=1');
  } catch (_) {}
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
      proxy[method] = options => new Promise((resolve, reject) => {
        const id = 'cn-auth-' + (++sequence) + '-' + Date.now();
        const timer = window.setTimeout(() => {
          pending.delete(id);
          reject(new Error('The Android secure service did not respond. Reopen Campus Nexus and retry.'));
        }, 15000);
        pending.set(id, {resolve, reject, timer});
        window.parent.postMessage({type:'CN_NATIVE_AUTH_REQUEST', id, method, options:options || {}}, '*');
      });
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

    throw new Error('Open this portal from the installed Campus Nexus Android app. The native secure bridge is not available in a normal browser.');
  }

  function addControls(plugin) {
    if (document.getElementById(PANEL_ID)) return;
    const host = document.querySelector('#loginForm .form-actions') ||
      document.querySelector('#loginForm') || document.querySelector('.login-card');
    if (!host) return;

    const style = document.createElement('style');
    style.id = 'cn-native-auth-style';
    style.textContent = '#cn-native-auth{margin:18px 0 0;padding:16px;border:1px solid #dbe5ee;border-radius:16px;background:#f7fafc;color:#17324a}#cn-native-auth h3{margin:0 0 6px;font-size:15px}#cn-native-auth p{font-size:12px;color:#52677c;line-height:1.5}#cn-native-auth input{width:100%;height:48px;margin:6px 0;border:1px solid #ccd8e3;border-radius:10px;padding:0 12px;font-size:18px;letter-spacing:8px;text-align:center}#cn-native-auth button{min-height:44px;margin:8px 5px 0 0;padding:0 14px;border:0;border-radius:10px;background:#0b4965;color:#fff;font-weight:750;font-size:12px}#cn-native-auth button.secondary{background:#e7eef4;color:#17324a}#cn-native-auth [hidden]{display:none!important}';
    document.head.append(style);

    const panel = document.createElement('section');
    panel.id = PANEL_ID;
    panel.innerHTML = '<h3>Quick, secure sign-in</h3><p id="cn-auth-intro">Use a four-digit device PIN or fingerprint to return securely.</p><div id="cn-auth-setup"><input id="cn-auth-pin" inputmode="numeric" autocomplete="new-password" maxlength="4" placeholder="••••" aria-label="Four digit PIN"><input id="cn-auth-confirm" inputmode="numeric" autocomplete="new-password" maxlength="4" placeholder="Confirm PIN" aria-label="Confirm four digit PIN"><button type="button" id="cn-auth-save">Set up PIN</button></div><div id="cn-auth-unlock" hidden><button type="button" id="cn-auth-fingerprint">Unlock with fingerprint</button><button type="button" class="secondary" id="cn-auth-use-pin">Use PIN</button><div id="cn-auth-pin-entry" hidden><input id="cn-auth-enter-pin" inputmode="numeric" autocomplete="one-time-code" maxlength="4" placeholder="••••" aria-label="Enter PIN"><button type="button" id="cn-auth-verify-pin">Unlock</button></div></div><p id="' + STATUS_ID + '" role="status" aria-live="polite"></p>';
    host.append(panel);

    const $ = id => document.getElementById(id);
    const status = message => { $(STATUS_ID).textContent = message || ''; };
    const digits = id => { $(id).value = $(id).value.replace(/\D/g, '').slice(0, 4); };
    ['cn-auth-pin', 'cn-auth-confirm', 'cn-auth-enter-pin'].forEach(id => $(id).addEventListener('input', () => digits(id)));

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
    $('cn-auth-save').addEventListener('click', async () => {
      const pin = $('cn-auth-pin').value;
      if (!/^\d{4}$/.test(pin) || pin !== $('cn-auth-confirm').value) {
        status('Enter and confirm the same four-digit PIN.');
        return;
      }
      try {
        await plugin.enrollPin({ pin });
        const capability = await plugin.capability();
        if (capability.available) {
          const enable = window.confirm('Enable fingerprint unlock on this device?');
          await plugin.setBiometricEnabled({ enabled: enable });
        }
        $('cn-auth-setup').hidden = true;
        status('PIN saved securely. Now sign in once with your username and password to save this device session.');
      } catch (error) { status(error.message || 'PIN enrollment failed.'); }
    });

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
      $('cn-auth-setup').hidden = hasPin;
      $('cn-auth-unlock').hidden = !hasPin;
      $('cn-auth-fingerprint').hidden = !(hasPin && hasSession && capability.available && capability.biometricEnabled);
      $('cn-auth-use-pin').disabled = !(hasPin && hasSession);
      $('cn-auth-use-pin').textContent = hasPin && hasSession ? 'Use PIN' : 'PIN saved — sign in once first';
      if (hasPin && hasSession) status('Secure quick sign-in is ready on this device.');
      else if (hasPin) status('Your PIN is saved. Sign in once with your password to finish enabling PIN and fingerprint quick unlock.');
      else status('Set up a four-digit PIN. Fingerprint unlock can be enabled during setup.');
    }
    async function persistCurrentSession() {
      const client = getLoginClient();
      if (!client || !client.auth || !client.auth.getSession) return false;
      const current = await client.auth.getSession();
      const session = current && current.data && current.data.session;
      if (!session || !session.refresh_token) return false;
      await plugin.saveSession({ refreshToken: session.refresh_token });
      await updateQuickUnlockState();
      return true;
    }
    window.CampusNexusPersistSecureSession = persistCurrentSession;
    const client = getLoginClient();
    if (client && client.auth && client.auth.onAuthStateChange) {
      client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          plugin.clearSession().catch(() => {});
        } else if (session && session.refresh_token &&
          ['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED', 'INITIAL_SESSION'].includes(event)) {
          Promise.resolve().then(() => plugin.saveSession({ refreshToken: session.refresh_token }))
            .then(() => updateQuickUnlockState())
            .catch(error => console.warn('Campus Nexus secure session update failed:', error));
        }
      });
      // Also handle the case where password login established the session before
      // this deferred native-auth script attached its listener.
      persistCurrentSession().catch(error => console.warn('Campus Nexus initial secure session save failed:', error));
    }
    window.CampusNexusSecureLogout = async function (suppliedClient) {
      const activeClient = suppliedClient || client;
      if (!activeClient || !activeClient.auth) return false;
      const current = await activeClient.auth.getSession();
      const session = current && current.data && current.data.session;
      if (session && session.refresh_token) {
        await plugin.saveSession({ refreshToken: session.refresh_token });
      }
      // Remove only this WebView's persisted copy. Do not revoke the
      // encrypted refresh token held by the Android Keystore plugin.
      try {
        if (activeClient.auth.stopAutoRefresh) await activeClient.auth.stopAutoRefresh();
        const storage = activeClient.auth.storage;
        const storageKey = activeClient.auth.storageKey;
        if (storage && storageKey && storage.removeItem) await storage.removeItem(storageKey);
      } catch (error) { console.warn('Could not clear local web auth state:', error); }
      return true;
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
              plugin.saveSession({refreshToken:session.refresh_token}).then(updateQuickUnlockState)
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
