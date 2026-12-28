const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const nativeRoot = path.join(__dirname, '..', 'native');
const app = fs.readFileSync(path.join(nativeRoot, 'App.tsx'), 'utf8');
const workspace = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeWorkspaceScreen.tsx'), 'utf8');
const login = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeLoginScreen.tsx'), 'utf8');
const nurseiq = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeNurseIQScreen.tsx'), 'utf8');

test('native client is a separate React Native application and does not embed the website', () => {
  assert.match(app, /NativeWorkspaceScreen/);
  assert.match(app, /NativeLoginScreen/);
  assert.doesNotMatch(app, /WebView|iframe|campusnexus\.co\.ke\/platform/);
  assert.doesNotMatch(workspace, /WebView|iframe|window\.location/);
  assert.match(workspace, /Linking\.openURL/);
  assert.match(workspace, /accessibilityRole="button"/);
});

test('native workspace revalidates the signed-in profile and tenant before showing services', () => {
  assert.match(workspace, /get_my_login_profile/);
  assert.match(workspace, /current\.user_id !== user\.id/);
  assert.match(workspace, /current\.institution_id !== institution\.institution_id/);
  assert.match(workspace, /current\.login_enabled === false/);
});

test('native workspace service buttons open the existing role-specific Campus Nexus portals', () => {
  for (const route of ['/platform/student.html#dashboard', '/platform/lecturer.html', '/platform/hod', '/platform/institution-admin', '/platform/finance/', '/platform/superadmin/']) {
    assert.ok(workspace.includes(route), 'missing portal route ' + route);
  }
  assert.match(workspace, /async function openModule/);
  assert.match(workspace, /Alert\.alert\('Could not open service'/);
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


test('native student workspace exposes dedicated LMS, examination and Nurse IQ destinations', () => {
  assert.match(workspace, /LMS Login/);
  assert.match(workspace, /Examination Login/);
  assert.match(workspace, /NativeNurseIQScreen/);
  assert.match(workspace, /Nurse IQ/);
  assert.match(workspace, /tab==='nurseiq'/);
});

test('native Nurse IQ loads institution-approved question banks and active programme units', () => {
  assert.match(nurseiq, /from\('units_catalog'\)/);
  assert.match(nurseiq, /from\('medical_assessments'\)/);
  assert.match(nurseiq, /is_published/);
  assert.match(nurseiq, /status', 'approved'/);
  assert.match(nurseiq, /institution_id/);
  assert.match(nurseiq, /FQE revision/);
  assert.match(nurseiq, /Skills revision/);
  assert.match(nurseiq, /Clinical revision/);
});

test('native Nurse IQ records completed revision attempts in the existing progress table', () => {
  assert.match(nurseiq, /from\('nurseiq_attempts'\)/);
  assert.match(nurseiq, /answered_questions/);
  assert.match(nurseiq, /completed_at/);
});
