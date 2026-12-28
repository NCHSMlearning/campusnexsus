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
  assert.match(workspace, /Pressable/);
});

test('native workspace revalidates the signed-in profile and tenant before showing services', () => {
  assert.match(workspace, /get_my_login_profile/);
  assert.match(workspace, /current\.user_id!==user\.id/);
  assert.match(workspace, /current\.institution_id!==institution\.institution_id/);
  assert.match(workspace, /current\.login_enabled===false/);
});

test('native workspace service buttons open the existing role-specific Campus Nexus portals', () => {
  for (const route of ['/platform/login.html', '/examlogin.html', '/platform/lecturer.html', '/platform/hod', '/platform/institution-admin', '/platform/finance/', '/platform/superadmin/']) {
    assert.ok(workspace.includes(route), 'missing portal route ' + route);
  }
  assert.match(workspace, /async function openModule/);
  assert.match(workspace, /setNotice/);
});

test('native workspace has role-specific service sets for the existing Campus Nexus roles', () => {
  for (const role of ['student', 'lecturer', 'hod', 'institution_admin', 'finance_officer', 'superadmin']) {
    assert.match(workspace, new RegExp('^\\s+' + role + ':', 'm'));
  }
  assert.match(workspace, /get_student_dashboard/);
});

test('native sign-in retains existing username resolution, security challenge and two-factor verification', () => {
  assert.match(login, /username-login/);
  assert.match(login, /login-arithmetic-challenge/);
  assert.match(login, /get_my_login_profile/);
  assert.match(login, /verifyTotp\(token, secret\)/);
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


test('native institution gate accepts configurable institution code formats', () => {
  const gate = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'InstitutionGateScreen.tsx'), 'utf8');
  assert.match(gate, /replace\(\/\[\^a-zA-Z0-9-\]\/g/);
  assert.match(gate, /maxLength=\{12\}/);
  assert.match(gate, /resolve_institution_registration_context/);
});

test('native LMS and examination launchers respect institution portal enablement', () => {
  assert.match(workspace, /check_institution_portal_login/);
  assert.match(workspace, /p_product:item\.id/);
  assert.match(workspace, /data\?\.enabled/);
});


test('Nurse IQ clinical and skills revision uses institution-published clinical objectives', () => {
  assert.match(nurseiq, /from\('clinical_rotation_objectives'\)/);
  assert.match(nurseiq, /objective_text/);
  assert.match(nurseiq, /status', 'published'/);
  assert.match(nurseiq, /Clinical skills objectives/);
});


test('native student workspace integrates native LMS and examination destinations', () => {
  const lms = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeLearningScreen.tsx'), 'utf8');
  const exams = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeExamScreen.tsx'), 'utf8');
  assert.match(workspace, /NativeLearningScreen/);
  assert.match(workspace, /NativeExamScreen/);
  assert.match(lms, /student_unit_registrations/);
  assert.match(lms, /get_student_online_learning/);
  assert.match(lms, /NativeAssignmentScreen/);
  assert.match(lms, /institution_timetable_entries/);
  assert.match(exams, /from\('exams'\)/);
  assert.match(exams, /from\('exam_attempts'\)/);
  assert.match(exams, /check_institution_portal_login/);
});


test('native app starts with institution verification and portal selection before sign-in', () => {
  const app = fs.readFileSync(path.join(nativeRoot, 'App.tsx'), 'utf8');
  const chooser = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativePortalSelectionScreen.tsx'), 'utf8');
  assert.match(app, /InstitutionGateScreen/);
  assert.match(app, /NativePortalSelectionScreen/);
  assert.match(app, /NativeLoginScreen/);
  assert.match(chooser, /LMS Login/);
  assert.match(chooser, /Examination Login/);
  assert.match(chooser, /Nurse IQ/);
  assert.match(chooser, /check_institution_portal_login/);
});


test('Nurse IQ includes structured nursing skills guides and clinical case studies', () => {
  const content = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeNurseIQContent.ts'), 'utf8');
  assert.match(content, /hand-hygiene/);
  assert.match(content, /vital-signs/);
  assert.match(content, /wound-dressing/);
  assert.match(content, /right-heart-failure/);
  assert.match(content, /pre-eclampsia/);
  assert.match(content, /postpartum-haemorrhage/);
  assert.match(nurseiq, /Mixed FQE practice/);
});


test('native workspace enriches the minimal login profile through own-profile RLS', () => {
  assert.match(workspace, /consolidated_user_profiles_table/);
  assert.match(workspace, /current_block/);
  assert.match(workspace, /intake_year/);
  assert.match(workspace, /year_of_study/);
});


test('native LMS uses the secure student online-learning RPC for assignment targeting', () => {
  const lms = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeLearningScreen.tsx'), 'utf8');
  assert.match(lms, /rpc\('get_student_online_learning'\)/);
  assert.doesNotMatch(lms, /from\('online_assignments'\)/);
  assert.doesNotMatch(lms, /from\('online_submissions'\)/);
});


test('native LMS provides assignment questions and secure document submission', () => {
  const assignment = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeAssignmentScreen.tsx'), 'utf8');
  const lms = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeLearningScreen.tsx'), 'utf8');
  assert.match(lms, /NativeAssignmentScreen/);
  assert.match(assignment, /get_online_assignment_questions/);
  assert.match(assignment, /assignment-submissions/);
  assert.match(assignment, /online_submissions/);
  assert.match(assignment, /MAX_FILE_SIZE/);
  assert.match(assignment, /result_released/);
  assert.doesNotMatch(assignment, /window\.alert|window\.confirm|Alert\.alert/);
});


test('Nurse IQ question bank migration removes anonymous and broad cross-tenant legacy access', () => {
  const migration = fs.readFileSync(path.join(__dirname, '..', '..', 'platform', 'database', 'migrations', '20261228173000_secure_nurseiq_question_bank_tenant_access.sql'), 'utf8');
  assert.match(migration, /DROP POLICY IF EXISTS legacy_anon_public_read/);
  assert.match(migration, /DROP POLICY IF EXISTS legacy_authenticated_non_director_access/);
  assert.match(migration, /REVOKE SELECT ON TABLE public\.medical_assessments FROM anon/);
  assert.match(migration, /REVOKE SELECT ON TABLE public\.units_catalog FROM anon/);
});


test('native assignment editor loads the latest student attempt before resubmission', () => {
  const assignment = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeAssignmentScreen.tsx'), 'utf8');
  assert.match(assignment, /order\('attempt_number',\{ascending:false\}\)/);
  assert.match(assignment, /maybeSingle\(\)/);
});


test('native LMS preserves view-only resources in a protected native viewer', () => {
  const lms = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeLearningScreen.tsx'), 'utf8');
  const viewer = fs.readFileSync(path.join(nativeRoot, 'src', 'screens', 'NativeResourceViewerScreen.tsx'), 'utf8');
  assert.match(lms, /NativeResourceViewerScreen/);
  assert.match(lms, /allow_download===false/);
  assert.match(viewer, /react-native-pdf/);
  assert.match(viewer, /Downloading disabled/);
  assert.doesNotMatch(viewer, /Share|Download file/);
});
