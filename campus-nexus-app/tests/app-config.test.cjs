const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const config = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));
const welcome = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');

test('Campus Nexus app has a distinct Android identity', () => {
  assert.equal(config.appId, 'co.ke.campusnexus.app');
  assert.equal(config.appName, 'Campus Nexus');
  assert.equal(pkg.name, 'campus-nexus-app');
});

test('portal app bundles its institution gate and routes to the production portals', () => {
  assert.equal(config.server.url, undefined, 'the app should use its bundled welcome screen');
  assert.match(welcome, /resolve_institution_registration_context/);
  assert.match(welcome, /https:\/\/campusnexus\.co\.ke\/platform\/login\.html\?school_code=.*source=android-app/);
  assert.match(welcome, /https:\/\/campusnexus\.co\.ke\/examlogin\?school_code=.*source=android-app/);
  assert.equal(welcome.includes('secure-exam-browser'), false);
});

test('only the required trusted origins are allowed for app navigation', () => {
  assert.deepEqual(config.server.allowNavigation, [
    'campusnexus.co.ke',
    'www.campusnexus.co.ke',
    'cdn.jsdelivr.net',
    'irahplkvocaakjxuisto.supabase.co'
  ]);
});

test('Android app mode survives the remote portal handoff and enables role-specific navigation', () => {
  const shell = fs.readFileSync(path.join(root, '..', 'campus-nexus-app-shell.js'), 'utf8');
  assert.match(welcome, /source=android-app/);
  assert.match(shell, /cn_android_app_mode/);
  assert.match(shell, /cn-native-institution-app/);
  assert.match(shell, /cn-native-lecturer-app/);
  assert.match(shell, /cn-native-tabbar/);
});

test('Android app mode persists across login redirects and student dashboard loads the shell directly', () => {
  const shell = fs.readFileSync(path.join(root, '..', 'campus-nexus-app-shell.js'), 'utf8');
  const studentPage = fs.readFileSync(path.join(root, '..', 'platform', 'student.html'), 'utf8');
  const loginPage = fs.readFileSync(path.join(root, '..', 'platform', 'login.html'), 'utf8');
  assert.ok(shell.includes("localStorage.setItem('cn_android_app_mode', '1')"));
  assert.match(studentPage, /campus-nexus-app-shell\.js\?v=[^"']+/);
  assert.match(loginPage, /campus-nexus-app-shell\.js\?v=[^"']+/);
});

test('mobile pull-to-refresh only arms when the primary page scroller is at the top', () => {
  const shell = fs.readFileSync(path.join(root, '..', 'campus-nexus-app-shell.js'), 'utf8');
  const mobile = fs.readFileSync(path.join(root, '..', 'js', 'nchsm-mobile-enhancements.js'), 'utf8');
  assert.match(shell, /function pageAtTop\(target\)/);
  assert.match(shell, /target\.nodeType === 1 \? target : target\.parentElement/);
  assert.match(shell, /node\.scrollTop > 1/);
  assert.match(mobile, /const canPullRefresh = \(target\)/);
  assert.match(mobile, /target\.nodeType === 1 \? target : target\.parentElement/);
  assert.match(mobile, /node\.scrollTop > 2/);
  assert.match(mobile, /getComputedStyle\(node\)/);
});


test('native app navigation uses real button controls with touch feedback instead of website anchor tabs', () => {
  const shell = fs.readFileSync(path.join(root, '..', 'campus-nexus-app-shell.js'), 'utf8');
  assert.match(shell, /var b = document\.createElement\('button'\)/);
  assert.match(shell, /b\.type = 'button'/);
  assert.match(shell, /location\.assign\(link\.href \|\| href\)/);
  assert.match(shell, /#cn-native-tabbar \.cn-tab:active\{transform:scale\(\.93\)/);
  assert.match(shell, /touch-action:manipulation/);
});


test('native app has an explicit connectivity status and does not claim offline writes are saved', () => {
  const shell = fs.readFileSync(path.join(root, 'www', 'native-shell.js'), 'utf8');
  assert.ok(pkg.dependencies['@capacitor/network']);
  assert.match(shell, /plugins\.Network/);
  assert.match(shell, /network\.getStatus\(\)/);
  assert.match(shell, /network\.addListener\('networkStatusChange'/);
  assert.match(shell, /No network connection/);
  assert.match(shell, /Network connection restored/);
  assert.match(shell, /never claims an operation was saved offline/);
  assert.match(shell, /aria-live/);
  const vm = require('node:vm');
  assert.doesNotThrow(() => new vm.Script(shell));
});

test('native institution access is a sequence of separate screens, not stacked content', () => {
  for (const id of ['codeStep', 'institutionStep', 'portalStep', 'loginStep', 'verifyOverlay']) {
    assert.match(welcome, new RegExp('id="' + id + '"'));
  }
  assert.match(welcome, /function showStep\(name,push=true\)/);
  assert.match(welcome, /window\.addEventListener\("popstate"/);
  assert.match(welcome, /Verifying your institution/);
  assert.doesNotMatch(welcome, /id="portalType"|id="openPortal"/);
  assert.match(welcome, /CN_NATIVE_LOGIN_READY/);
  assert.match(welcome, /loginLoading/);
});

test('native portal choices cover student, lecturer, HOD, institution admin and superadmin', () => {
  for (const role of ['student', 'lecturer', 'hod', 'institution_admin', 'superadmin', 'exam']) {
    assert.match(welcome, new RegExp('data-role="' + role + '"'));
  }
  const bridge = fs.readFileSync(path.join(root, '..', 'platform', 'login-script-v27.js'), 'utf8');
  assert.match(bridge, /new Set\(\["student","lecturer","hod","institution_admin","superadmin"\]\)/);
  assert.match(bridge, /rolePermissions\[selectedRole\]/);
  assert.match(bridge, /choose the correct login portal/);
});
