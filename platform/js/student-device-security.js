/* Campus Nexus Android device-security controls for the student profile.
 * Device PIN hashes and encrypted sessions remain in Android Keystore.
 */
(function () {
  'use strict';
  if (window.__CN_STUDENT_DEVICE_SECURITY__) return;
  window.__CN_STUDENT_DEVICE_SECURITY__ = true;

  function isAndroidApp() {
    // The Android app hosts the institutional portal in a cross-origin iframe.
    // Do not depend on localStorage: it is origin-isolated between the WebView
    // shell and campusnexus.co.ke.
    return window.parent !== window;
  }
  if (!isAndroidApp()) return;

  const parentOrigin = '*';
  const allowed = new Set(['capability','enrollPin','verifyPin','setBiometricEnabled','authenticateBiometric']);
  let seq = 0;
  const pending = new Map();
  window.addEventListener('message', event => {
    if (event.source !== window.parent || !event.data || event.data.type !== 'CN_NATIVE_AUTH_RESPONSE') return;
    const item = pending.get(event.data.id);
    if (!item) return;
    pending.delete(event.data.id);
    clearTimeout(item.timer);
    if (event.data.ok) item.resolve(event.data.result || {});
    else item.reject(new Error(event.data.error || 'Native device security request failed.'));
  });
  function call(method, options) {
    if (!allowed.has(method)) return Promise.reject(new Error('Unsupported device security action.'));
    return new Promise((resolve, reject) => {
      const id = 'cn-profile-security-' + (++seq) + '-' + Date.now();
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('Android secure service did not respond. Reopen Campus Nexus and retry.')); }, 15000);
      pending.set(id, {resolve, reject, timer});
      window.parent.postMessage({type:'CN_NATIVE_AUTH_REQUEST', id, method, options:options || {}}, parentOrigin);
    });
  }
  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, {once:true});
    else fn();
  }
  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key,value]) => {
      if (key === 'class') node.className = value;
      else if (key === 'style') node.style.cssText = value;
      else node.setAttribute(key, value);
    });
    if (text) node.textContent = text;
    return node;
  }
  ready(() => {
    const sections = Array.from(document.querySelectorAll('.profile-security-section'));
    if (!sections.length) return;
    const style = el('style',{id:'cn-student-device-security-style'});
    style.textContent = [
      '.cn-device-security{margin:0 0 16px;padding:15px;border:1px solid #d9e5ef;border-radius:13px;background:linear-gradient(145deg,#fff,#f5f9fd);color:#17324a}',
      '.cn-device-security-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}',
      '.cn-device-security h5{margin:0;font-size:14px;color:#0a3d62}.cn-device-security p{margin:5px 0 0;color:#64748b;font-size:12px;line-height:1.55}',
      '.cn-device-security-status{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:5px 9px;background:#fff7ed;color:#9a3412;font-size:10px;font-weight:800}',
      '.cn-device-security-status.good{background:#dcfce7;color:#166534}',
      '.cn-device-security-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:13px}',
      '.cn-device-security button{min-height:42px;padding:9px 13px;border:0;border-radius:9px;background:#0a4968;color:#fff;font-size:12px;font-weight:750;cursor:pointer}',
      '.cn-device-security button.secondary{background:#e8eff5;color:#17324a}.cn-device-security button:disabled{opacity:.55;cursor:wait}',
      '.cn-device-security-dialog{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;padding:18px;background:#061b2dcc}',
      '.cn-device-security-card{width:min(100%,420px);padding:22px;border-radius:18px;background:#fff;color:#17324a;box-shadow:0 20px 60px #00152b55}',
      '.cn-device-security-card h3{margin:0 0 8px;font-size:19px}.cn-device-security-card label{display:block;margin:12px 0 5px;font-size:12px;font-weight:750}',
      '.cn-device-security-card input{box-sizing:border-box;width:100%;height:48px;border:1px solid #cad7e2;border-radius:10px;padding:0 12px;text-align:center;font-size:20px;letter-spacing:8px}',
      '.cn-device-security-card button{width:100%;min-height:44px;margin-top:10px;border:0;border-radius:10px;background:#0a4968;color:#fff;font-weight:750}',
      '.cn-device-security-card button.secondary{background:#edf2f6;color:#17324a}.cn-device-security-error{color:#b42318;font-size:12px;min-height:16px}'
    ].join('');
    document.head.appendChild(style);

    sections.forEach((section,index) => {
      if (section.querySelector('.cn-device-security')) return;
      const card = el('div',{class:'cn-device-security','data-cn-device-security':String(index)});
      card.innerHTML = '<div class="cn-device-security-head"><div><h5><i class="fas fa-mobile-alt" aria-hidden="true"></i> Require PIN for Android sign-in</h5><p>Device security is required for Campus Nexus Android. Your four-digit PIN is stored securely on this device. Fingerprint is enabled when supported.</p></div><span class="cn-device-security-status" data-cn-security-status>Checking device…</span></div><div class="cn-device-security-actions"><button type="button" data-action="pin">Set up device PIN</button><button type="button" class="secondary" data-action="biometric" hidden>Enable fingerprint</button><button type="button" class="secondary" data-action="refresh">Refresh status</button></div><p data-cn-security-message role="status" aria-live="polite"></p>';
      const heading = section.querySelector('h4');
      const summary = section.querySelector('summary');
      if (heading) heading.insertAdjacentElement('afterend',card);
      else if (summary) summary.insertAdjacentElement('afterend',card);
      else section.prepend(card);
    });

    async function refresh() {
      const cap = await call('capability');
      document.querySelectorAll('.cn-device-security').forEach(card => {
        const status = card.querySelector('[data-cn-security-status]');
        const pin = card.querySelector('[data-action="pin"]');
        const bio = card.querySelector('[data-action="biometric"]');
        status.textContent = cap.hasPin ? 'PIN enrolled' : 'PIN required';
        status.classList.toggle('good',!!cap.hasPin);
        pin.textContent = cap.hasPin ? 'Change device PIN' : 'Set up device PIN';
        bio.hidden = !cap.available || !!cap.biometricEnabled;
        card.querySelector('[data-cn-security-message]').textContent =
          !cap.hasPin ? 'Action required: create a device PIN before using Android quick sign-in.' :
          cap.available && !cap.biometricEnabled ? 'Your PIN is active. Enable fingerprint to complete the available biometric setup.' :
          cap.biometricEnabled ? 'PIN and fingerprint are active on this device.' :
          'PIN protection is active. Fingerprint is unavailable or not enrolled on this device.';
      });
      return cap;
    }

    function pinDialog(hasPin) {
      return new Promise(resolve => {
        const dialog = el('div',{class:'cn-device-security-dialog','role':'dialog','aria-modal':'true'});
        const card = el('div',{class:'cn-device-security-card'});
        card.innerHTML = '<h3>'+(hasPin?'Change device PIN':'Set up device PIN')+'</h3><p>Choose a four-digit PIN for secure Android sign-in.</p>' +
          (hasPin?'<label for="cn-current-device-pin">Current PIN</label><input id="cn-current-device-pin" inputmode="numeric" maxlength="4" autocomplete="current-password">':'')+
          '<label for="cn-new-device-pin">New four-digit PIN</label><input id="cn-new-device-pin" inputmode="numeric" maxlength="4" autocomplete="new-password">' +
          '<label for="cn-confirm-device-pin">Confirm new PIN</label><input id="cn-confirm-device-pin" inputmode="numeric" maxlength="4" autocomplete="new-password">' +
          '<p class="cn-device-security-error" role="status"></p><button type="button" data-save>Save securely</button><button type="button" class="secondary" data-cancel>Cancel</button>';
        dialog.appendChild(card);document.body.appendChild(dialog);
        const q = selector => card.querySelector(selector);
        ['#cn-current-device-pin','#cn-new-device-pin','#cn-confirm-device-pin'].forEach(sel=>{const input=q(sel);if(input)input.addEventListener('input',()=>input.value=input.value.replace(/\D/g,'').slice(0,4));});
        q('[data-cancel]').onclick=()=>{dialog.remove();resolve(false);};
        q('[data-save]').onclick=async()=>{
          const current=q('#cn-current-device-pin')?.value;
          const next=q('#cn-new-device-pin').value,confirm=q('#cn-confirm-device-pin').value;
          if(hasPin){if(!/^\d{4}$/.test(current||'')){q('.cn-device-security-error').textContent='Enter your current four-digit PIN.';return;}
            const verified=await call('verifyPin',{pin:current});if(!verified.verified){q('.cn-device-security-error').textContent='Current PIN is incorrect. '+verified.remainingAttempts+' attempts remain.';return;}}
          if(!/^\d{4}$/.test(next)||next!==confirm){q('.cn-device-security-error').textContent='Enter and confirm the same four-digit PIN.';return;}
          try{await call('enrollPin',{pin:next});dialog.remove();resolve(true);}
          catch(error){q('.cn-device-security-error').textContent=error.message||'PIN could not be saved securely.';}
        };
        q('#cn-new-device-pin').focus();
      });
    }

    document.addEventListener('click',async event=>{
      const button=event.target.closest('.cn-device-security [data-action]');
      if(!button)return;
      const card=button.closest('.cn-device-security'),message=card.querySelector('[data-cn-security-message]');
      const action=button.dataset.action;
      button.disabled=true;
      try{
        if(action==='pin'){const cap=await call('capability');if(await pinDialog(!!cap.hasPin))message.textContent='Device PIN saved securely.';}
        else if(action==='biometric'){await call('setBiometricEnabled',{enabled:true});await call('authenticateBiometric');message.textContent='Fingerprint verification completed. Biometric sign-in is active.';}
        await refresh();
      }catch(error){message.textContent=error.message||'Device security action failed.';}
      finally{button.disabled=false;}
    });
    refresh().catch(error=>document.querySelectorAll('.cn-device-security-message').forEach(node=>node.textContent=error.message));
    document.addEventListener('campusnexus:login-success',()=>refresh().catch(()=>{}));
  });
})();
