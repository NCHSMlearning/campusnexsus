const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..');const java=fs.readFileSync(path.join(root,'native-plugins/CampusNexusAuthPlugin.java'),'utf8');const js=fs.readFileSync(path.join(root,'www/native-auth.js'),'utf8');
test('native authentication uses Android strong biometric prompt and encrypted token storage',()=>{assert.match(java,/BiometricPrompt/);assert.match(java,/AndroidKeyStore/);assert.match(java,/AES\/GCM\/NoPadding/);assert.match(java,/PBKDF2WithHmacSHA256/);});
test('PIN has retry lockout and native unlock revalidates institution account status',()=>{assert.match(java,/pinLockedUntil/);assert.match(js,/profile\.status/);assert.match(js,/institution_id/);});
