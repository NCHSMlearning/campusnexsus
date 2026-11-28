/* Campus Nexus native quick-unlock controls. Native PIN hashing, lockout, encrypted
   refresh-token storage and Android biometric prompt are implemented in CampusNexusAuth. */
(function(){
 'use strict';
 // Hosted portal pages need the Capacitor bridge script from the app's local origin.
 const nativeLaunch=new URLSearchParams(location.search).get('source')==='android-app';
 if(nativeLaunch&&!window.Capacitor&&!new URLSearchParams(location.search).has('cn_bridge_retry')){
  const bridge=document.createElement('script');bridge.src='https://localhost/capacitor.js';
  bridge.onload=()=>{const retry=document.createElement('script');retry.src='/platform/js/native-auth.js?v=20261128-native-auth-bridge-v1&cn_bridge_retry=1';document.head.append(retry);};
  bridge.onerror=()=>console.warn('Campus Nexus native bridge is unavailable on this page.');
  document.head.append(bridge);return;
 }
 const plugin=window.Capacitor&&window.Capacitor.Plugins&&window.Capacitor.Plugins.CampusNexusAuth;
 if(!plugin||document.getElementById('cn-native-auth'))return;
 const css=document.createElement('style');css.id='cn-native-auth-style';css.textContent=
 '#cn-native-auth{margin:18px 0 0;padding:15px;border:1px solid #dbe5ee;border-radius:16px;background:#f7fafc;color:#17324a}'+
 '#cn-native-auth h3{margin:0 0 6px;font-size:14px}#cn-native-auth p{font-size:11px;color:#64748b;line-height:1.5}'+
 '#cn-native-auth input{width:100%;height:48px;border:1px solid #ccd8e3;border-radius:10px;padding:0 12px;font-size:18px;letter-spacing:8px;text-align:center}'+
 '#cn-native-auth button{min-height:44px;margin:8px 5px 0 0;padding:0 13px;border:0;border-radius:10px;background:#0b4965;color:white;font-weight:750;font-size:12px}'+
 '#cn-native-auth .muted{background:#e7eef4;color:#17324a}#cn-native-auth [hidden]{display:none!important}';
 document.head.append(css);
 const host=document.querySelector('#loginForm .form-actions')||document.querySelector('#loginForm')||document.querySelector('.login-card');
 if(!host)return;
 const panel=document.createElement('section');panel.id='cn-native-auth';
 panel.innerHTML='<h3>Quick, secure sign-in</h3><p>Set up a four-digit device PIN and optional fingerprint unlock after signing in once.</p><div id="cn-auth-setup"><input id="cn-auth-pin" inputmode="numeric" autocomplete="new-password" maxlength="4" placeholder="••••" aria-label="Four digit PIN"><input id="cn-auth-confirm" inputmode="numeric" autocomplete="new-password" maxlength="4" placeholder="Confirm PIN" aria-label="Confirm four digit PIN"><button type="button" id="cn-auth-save">Set up PIN</button></div><div id="cn-auth-unlock" hidden><button type="button" id="cn-auth-fingerprint">Unlock with fingerprint</button><button type="button" class="muted" id="cn-auth-use-pin">Use PIN</button><div id="cn-auth-pin-entry" hidden><input id="cn-auth-enter-pin" inputmode="numeric" autocomplete="one-time-code" maxlength="4" placeholder="••••" aria-label="Enter PIN"><button type="button" id="cn-auth-verify-pin">Unlock</button></div></div><p id="cn-auth-status" role="status" aria-live="polite"></p>';
 host.append(panel);
 const $=id=>document.getElementById(id),status=t=>{$('cn-auth-status').textContent=t||''};
 const onlyDigits=id=>{$(id).value=$(id).value.replace(/\D/g,'').slice(0,4)};
 ['cn-auth-pin','cn-auth-confirm','cn-auth-enter-pin'].forEach(id=>$(id).addEventListener('input',()=>onlyDigits(id)));
 async function restore(){
  try{
   const cap=await plugin.capability();const saved=await plugin.getSavedSession();
   if(cap.hasPin&&saved.refreshToken){$('cn-auth-setup').hidden=true;$('cn-auth-unlock').hidden=false;$('cn-auth-fingerprint').hidden=!cap.available;status('This device has secure quick unlock enabled.');}
  }catch(e){status(e.message||'Device authentication is unavailable.');}
 }
 $('cn-auth-save').addEventListener('click',async()=>{
  const pin=$('cn-auth-pin').value,confirm=$('cn-auth-confirm').value;
  if(!/^\d{4}$/.test(pin)||pin!==confirm){status('Enter and confirm the same four-digit PIN.');return;}
  try{await plugin.enrollPin({pin});const cap=await plugin.capability();if(cap.available){const choice=window.confirm('Enable fingerprint unlock on this device?');if(choice)await plugin.setBiometricEnabled({enabled:true});}
   status('PIN enrolled securely on this device. Sign in normally once to save your secure session.');$('cn-auth-setup').hidden=true;
  }catch(e){status(e.message||'PIN enrollment failed.');}
 });
 $('cn-auth-fingerprint').addEventListener('click',async()=>{
  try{await plugin.authenticateBiometric();await restoreSession();}catch(e){status(e.message||'Fingerprint verification failed.');}
 });
 $('cn-auth-use-pin').addEventListener('click',()=>{$('cn-auth-pin-entry').hidden=false;$('cn-auth-enter-pin').focus();});
 $('cn-auth-verify-pin').addEventListener('click',async()=>{
  try{const result=await plugin.verifyPin({pin:$('cn-auth-enter-pin').value});if(!result.verified){status('Incorrect PIN. '+result.remainingAttempts+' attempts remain.');return;}await restoreSession();}
  catch(e){status(e.message||'PIN verification failed.');}
 });
 async function restoreSession(){
  const saved=await plugin.getSavedSession();if(!saved.refreshToken)throw new Error('No secure session is saved. Sign in with your password first.');
  const client=window.NCHSMLogin&&window.NCHSMLogin.supabase;if(!client)throw new Error('Authentication service is not ready.');
  const result=await client.auth.setSession({refresh_token:saved.refreshToken});
  if(result.error)throw result.error;
  const user=result.data.user;if(!user)throw new Error('The saved session expired. Sign in with your password.');
  const profileResult=await client.from('consolidated_user_profiles_table').select('*').eq('user_id',user.id).maybeSingle();
  const profile=profileResult.data;
  if(profileResult.error||!profile||!['approved','active'].includes(String(profile.status||'').toLowerCase())||profile.login_enabled===false){await client.auth.signOut();await plugin.clear();throw new Error('Your account is no longer approved for portal access. Sign in again or contact your institution.');}
  const context=JSON.parse(sessionStorage.getItem('campus_nexus_institution_context')||'{}');
  if(context.institution_id&&String(profile.institution_id)!==String(context.institution_id)){await client.auth.signOut();throw new Error('This account does not belong to the selected institution.');}
  window.NCHSMLogin.redirectToDashboard(profile);
 }
 const original=window.NCHSMLogin&&window.NCHSMLogin.redirectToDashboard;
 if(original&&!original.__cnNativeWrapped){
  const wrapped=async function(profile){try{const client=this.supabase;const result=await client.auth.getSession();const token=result&&result.data&&result.data.session&&result.data.session.refresh_token;if(token)await plugin.saveSession({refreshToken:token});}catch(error){console.warn('Native session vault was not updated:',error);}return original.call(this,profile);};
  wrapped.__cnNativeWrapped=true;window.NCHSMLogin.redirectToDashboard=wrapped;
 }
 restore();
})();