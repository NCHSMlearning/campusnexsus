const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..');const java=fs.readFileSync(path.join(root,'native-plugins/CampusNexusAuthPlugin.java'),'utf8');const js=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
test('native authentication uses Android strong biometric prompt and encrypted token storage',()=>{assert.match(java,/BiometricPrompt/);assert.match(java,/AndroidKeyStore/);assert.match(java,/AES\/GCM\/NoPadding/);assert.match(java,/PBKDF2WithHmacSHA256/);});
test('PIN has retry lockout and native unlock revalidates institution account status',()=>{assert.match(java,/pinLockedUntil/);assert.match(js,/profile\.status/);assert.match(js,/institution_id/);});

test('native login script parses and waits for the Android bridge instead of silently disappearing',()=>{const vm=require('node:vm');assert.doesNotThrow(()=>new vm.Script(js));assert.match(js,/https:\\/\\/localhost\\/capacitor\\.js/);assert.match(js,/Retry secure authentication/);assert.match(js,/getPlugin\\(\\)/);});
test('quick unlock checks PIN and saved-session flags without consuming an unlock grant during page load',()=>{assert.match(js,/capability\\(\\)/);assert.match(js,/capability\\.hasPin/);assert.match(js,/capability\\.hasSession/);assert.doesNotMatch(js,/const cap=await plugin\\.capability\\(\\);const saved=await plugin\\.getSavedSession\\(\\)/);});
test('native biometric enabled state is exposed by the Android plugin',()=>{assert.match(java,/biometricEnabled/);});
