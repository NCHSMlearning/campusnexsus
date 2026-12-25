const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const nativeRoot = path.join(__dirname, '..', 'native');
const app = fs.readFileSync(path.join(nativeRoot, 'App.tsx'), 'utf8');
const workspace = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeWorkspaceScreen.tsx'), 'utf8');
const login = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeLoginScreen.tsx'), 'utf8');

test('native client is a separate React Native application and does not embed the website', () => {
  assert.match(app, /NativeWorkspaceScreen/);
  assert.match(app, /NativeLoginScreen/);
  assert.doesNotMatch(app, /WebView|iframe|campusnexus\.co\.ke\/platform/);
  assert.doesNotMatch(workspace, /WebView|iframe|window\.location|Linking\.openURL/);
});

test('native workspace revalidates the signed-in profile and tenant before showing services', () => {
  assert.match(workspace, /get_my_login_profile/);
  assert.match(workspace, /current\.user_id !== user\.id/);
  assert.match(workspace, /current\.institution_id !== institution\.institution_id/);
  assert.match(workspace, /current\.login_enabled === false/);
});

test('native workspace has role-specific service sets for the existing Campus Nexus roles', () => {
  for (const role of ['student', 'lecturer', 'hod', 'institution_admin', 'finance_officer', 'superadmin']) {
    assert.match(workspace, new RegExp('^  ' + role + ':', 'm'));
  }
  assert.match(workspace, /get_student_dashboard/);
});

test('native sign-in retains existing username resolution, security challenge and two-factor verification', () => {
  assert.match(login, /username-login/);
  assert.match(login, /login-arithmetic-challenge/);
  assert.match(login, /get_my_login_profile/);
  assert.match(login, /authenticator\.check/);
});
