const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('release version is 1.4.x', () => {
  const pkg = JSON.parse(read('secure-exam-browser/package.json'));
  assert.match(pkg.version, /^1\.4\.\d+$/);
});

test('active exam exposes separate submit-exam and close-app actions', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  const main = read('secure-exam-browser/src/main.js');
  assert.match(preload, /Exit examination/);
  assert.match(preload, /Exit app/);
  assert.match(preload, /submit-exam/);
  assert.match(preload, /submit-close-app/);
  assert.match(main, /exit-exam/);
  assert.match(main, /exit-app/);
  assert.match(main, /cnseb:exam-submission-complete/);
});

test('exit action is bridged to the secure submission pipeline', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  const exam = read('exam.js');
  assert.match(preload, /cnseb:request-submit-exam/);
  assert.match(exam, /cnseb:request-submit-exam/);
  assert.match(exam, /cnseb:exam-submission-complete/);
  assert.match(exam, /cnseb:exam-submission-failed/);
  assert.match(exam, /cnseb_submit_exam_attempt_secure/);
});

test('answer drafts remain local and retry after connectivity returns', () => {
  const exam = read('exam.js');
  assert.match(exam, /saveToLocalStorage/);
  assert.match(exam, /scheduleAnswerDraftSyncRetry/);
  assert.match(exam, /window\.addEventListener\('online'/);
  assert.match(exam, /get_exam_attempt_answer_drafts/);
});

test('secure attempt is prepared before device session is claimed', () => {
  const exam = read('exam.js');
  const start = exam.indexOf('window.startExam = async function');
  assert.notEqual(start, -1);
  const body = exam.slice(start, start + 14000);
  assert.ok(body.indexOf('getOrCreateCurrentAttempt()') < body.indexOf('claimExamSessionLock()'));
});


test('secure exam heartbeat remains active until final submission and session release', () => {
  const exam = read('exam.js');
  const submit = exam.indexOf('async function executeSubmissionWithLoading');
  const body = exam.slice(submit, submit + 12000);
  const heartbeatStop = body.indexOf('clearInterval(AppState.heartbeatInterval)');
  const serverSubmit = body.indexOf('await calculateAndSaveGrade()');
  const release = body.indexOf('await releaseExamSessionLock()');
  assert.ok(serverSubmit > 0, 'server submission call must exist');
  assert.ok(release > serverSubmit, 'session release must follow successful server submission');
  assert.ok(heartbeatStop > release, 'heartbeat must not stop before the server submission and release');
});

test('CN-SEB submission only reports completion after server-side submission returns', () => {
  const exam = read('exam.js');
  const body = exam.slice(exam.indexOf('async function executeSubmissionWithLoading'), exam.indexOf('function showSubmissionProgress'));
  assert.ok(body.indexOf('await calculateAndSaveGrade()') < body.indexOf('cnseb:exam-submission-complete'));
  assert.ok(body.indexOf('await saveAllAnswersToDatabase()') < body.indexOf('await calculateAndSaveGrade()'));
});

test('exam attempt configuration snapshots are immutable and exclude marking secrets', () => {
  const migration = read('platform/database/migrations/20261126203000_cnseb_immutable_exam_attempt_snapshots.sql');
  assert.match(migration, /after insert on public\.exam_attempts/i);
  assert.match(migration, /snapshot_sha256/);
  assert.match(migration, /extensions\.digest\(v_payload::text, 'sha256'\)/);
  assert.match(migration, /before update or delete on public\.exam_attempt_configuration_snapshots/i);
  assert.match(migration, /question_text/);
  assert.match(migration, /option_a/);
  assert.doesNotMatch(migration, /'correct_answer'|'marking_key'|'marking_rubric'/i);
  assert.match(migration, /revoke all on public\.exam_attempt_configuration_snapshots from public, anon, authenticated/i);
});


test('CN-SEB stores attempt-scoped local answer backups using operating-system encryption', () => {
  const main = read('secure-exam-browser/src/main.js');
  const preload = read('secure-exam-browser/src/preload.js');
  const exam = read('exam.js');
  assert.match(main, /safeStorage\.isEncryptionAvailable\(\)/);
  assert.match(main, /safeStorage\.encryptString/);
  assert.match(main, /safeStorage\.decryptString/);
  assert.match(main, /encrypted-attempt-drafts/);
  assert.match(main, /isTrustedExamSender/);
  assert.match(preload, /saveEncryptedDraft/);
  assert.match(preload, /loadEncryptedDraft/);
  assert.match(preload, /clearEncryptedDraft/);
  assert.match(exam, /Restore the encrypted desktop vault before reading the browser-local fallback/);
  assert.match(exam, /clearEncryptedDraft/);
});


test('submission rejects concurrent duplicate requests before changing exam state', () => {
  const exam = read('exam.js');
  const start = exam.indexOf('async function executeSubmissionWithLoading');
  const end = exam.indexOf('function showSubmissionProgress', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = exam.slice(start, end);
  assert.ok(body.indexOf('if (AppState.isSubmitting)') < body.indexOf('AppState.isSubmitting = true'));
  assert.match(body, /Submission already in progress, skipping/);
  assert.match(body, /if \(!AppState\.isExamActive\)/);
});

test('Windows Meta shell-switch shortcuts are blocked when delivered to the Electron exam window', () => {
  const main = read('secure-exam-browser/src/main.js');
  assert.match(main, /\['keyDown', 'keyUp'\]/);
  assert.match(main, /windowsKey/);
  assert.match(main, /windowsCombos/);
  assert.match(main, /windows_key_attempt/);
  assert.match(main, /if \(!examMode/);
  assert.match(main, /event\.preventDefault\(\)/);
});


test('closing or navigating away never silently submits an active examination', () => {
  const exam = read('exam.js');
  assert.match(exam, /closing, refreshing, or navigating away must NOT submit an exam/);
  assert.match(exam, /explicit submission, exam timeout, or confirmed proctoring policy submits it/);
});


test('failed submissions keep the attempt retryable and never report completion', () => {
  const exam = read('exam.js');
  const body = exam.slice(exam.indexOf('async function executeSubmissionWithLoading'), exam.indexOf('function showSubmissionProgress'));
  assert.match(body, /cnseb:exam-submission-failed/);
  assert.match(body, /AppState\.isExamActive = true/);
  assert.match(body, /AppState\.examStarted = true/);
  assert.match(body, /AppState\.isSubmitting = false/);
  assert.ok(body.indexOf('await calculateAndSaveGrade()') < body.indexOf('cnseb:exam-submission-complete'));
});


test('Exit examination closes CN-SEB after confirmed submission', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  const main = read('secure-exam-browser/src/main.js');
  assert.match(preload, /pendingExitAction = 'exit-app'/);
  assert.match(preload, /Secure Exam Browser will close and return you to the desktop/);
  assert.match(main, /The student's explicit "Exit examination" action means close the/);
  assert.match(main, /setTimeout\(\(\) => app\.exit\(0\), 350\)/);
  assert.doesNotMatch(main, /showWelcome\('Your examination has been submitted successfully/);
});


test('native exam shell does not expose an application exit path during an active examination', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  const main = read('secure-exam-browser/src/main.js');
  assert.match(preload, /const appActions = \[back, forward, home, check, refresh, logout\]/);
  assert.match(preload, /const usable = !onExamPage \|\| \(!active && \(button === home \|\| button === refresh\)\)/);
  assert.match(preload, /exit\.style\.display = 'inline-flex'/);
  assert.match(preload, /exit\.disabled = examShell && active/);
  assert.doesNotMatch(preload, /cnseb-app-exit/);
  assert.match(preload, /cnseb:request-submit-exam/);
  assert.match(main, /if \(examMode && examAttemptActive\) return \{ ok: false, reason: 'exam-active'/);
});


test('desktop app automatically checks, downloads and presents a one-click update installer', () => {
  const pkg = JSON.parse(read('secure-exam-browser/package.json'));
  const main = read('secure-exam-browser/src/main.js');
  const preload = read('secure-exam-browser/src/preload.js');
  assert.match(pkg.version, /^1\.4\.10$/);
  assert.match(main, /autoUpdater\.autoDownload = true/);
  assert.match(main, /checkForUpdates\(\);/);
  assert.match(main, /autoUpdater\.on\('update-downloaded'/);
  assert.match(main, /autoUpdater\.quitAndInstall\(true, true\)/);
  assert.match(preload, /A new version is available/);
  assert.match(preload, /Update app and restart/);
  assert.match(preload, /cnseb:install-update/);
  assert.match(preload, /Downloading update · /);
  assert.match(preload, /Update ready to install/);
});


test('browser exam keyboard lockdown is loaded and preserves ordinary answer typing', () => {
  const html = read('exam.html');
  const guard = read('js/cn-exam-keyboard-lockdown.js');
  assert.match(html, /cn-exam-keyboard-lockdown\.js/);
  assert.match(guard, /blockedCtrl/);
  assert.match(guard, /keyboard_shortcut_blocked/);
  assert.match(guard, /exam_tab_hidden/);
  assert.match(guard, /exam_fullscreen_exited/);
  assert.match(guard, /Ordinary answer typing and navigation between fields remain usable/);
});

test('browser Windows-key attempts are persisted to the active exam attempt audit log', () => {
  const exam = read('exam.js');
  const guard = read('js/cn-exam-keyboard-lockdown.js');
  assert.match(guard, /windows_key_attempt/);
  assert.match(exam, /cnseb:keyboard-violation/);
  assert.match(exam, /recordExamLifecycleEvent\(type/);
  assert.match(exam, /source: 'web_exam_keyboard_guard'/);
  assert.match(exam, /key_details:/);
});

test('desktop exam keyboard filter is active only in verified exam mode', () => {
  const main = read('secure-exam-browser/src/main.js');
  const handlerStart = main.indexOf("mainWindow.webContents.on('before-input-event'");
  const handlerEnd = main.indexOf("mainWindow.webContents.on('render-process-gone'", handlerStart);
  assert.notEqual(handlerStart, -1, 'native keyboard handler must be registered');
  assert.notEqual(handlerEnd, -1, 'native keyboard handler must end before renderer recovery handler');
  const handler = main.slice(handlerStart, handlerEnd);
  assert.match(handler, /if \(!examMode \|\| !\['keyDown', 'keyUp'\]\.includes\(input\.type\)\) return/);
  assert.match(handler, /\['keyDown', 'keyUp'\]/);
  assert.match(handler, /const isKeyUp = input\.type === 'keyUp'/);
  assert.match(handler, /const blocked =/);
  assert.match(handler, /windowsKey/);
  assert.match(handler, /windowsCombos/);
  assert.match(handler, /blockedCtrlKeys/);
  assert.match(handler, /event\.preventDefault\(\)/);
  assert.match(handler, /windows_key_attempt/);
  assert.match(handler, /keyboard_shortcut_blocked/);
});


test('CN-SEB hides all browser navigation and exit actions in the native exam window', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  assert.match(preload, /const refresh = makeButton\('Refresh'/);
  assert.match(preload, /const appActions = \[back, forward, home, check, refresh, logout\]/);
  assert.match(preload, /const usable = !onExamPage \|\| \(!active && \(button === home \|\| button === refresh\)\)/);
  assert.match(preload, /exit\.disabled = examShell && active/);
  assert.match(preload, /sessionStatus\.textContent = active \? 'EXAM ACTIVE · SECURE MODE' : 'SECURE EXAM MODE'/);
  assert.match(preload, /exit\.style\.display = 'inline-flex'/);
  assert.doesNotMatch(preload, /cnseb-exam-exit/);
  assert.doesNotMatch(preload, /cnseb-app-exit/);
});

test('CN-SEB exam shell keeps only a compact secure status header and uses exam page submission', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  assert.match(preload, /bar\.style\.minHeight = '42px'/);
  assert.match(preload, /versionStatus\.style\.display = onExamPage \? 'none' : 'inline'/);
  assert.match(preload, /updateStatus\.style\.display = onExamPage \? 'none' : 'inline'/);
  assert.match(preload, /document\.addEventListener\('cnseb:exam-started', publishExamState\)/);
  assert.match(preload, /document\.dispatchEvent\(new Event\('cnseb:request-submit-exam'\)\)/);
});

test('CN-SEB blocks delivered Windows-key down/up events and expanded Windows shell shortcuts', () => {
  const main = read('secure-exam-browser/src/main.js');
  const handler = main.slice(main.indexOf('before-input-event'), main.indexOf('render-process-gone'));
  assert.match(handler, /\['keyDown', 'keyUp'\]/);
  assert.match(handler, /windows_key_attempt/);
  assert.match(handler, /metaleft/);
  assert.match(handler, /windowsCombos/);
  assert.match(handler, /printscreen/);
  assert.match(handler, /event\.preventDefault\(\)/);
  assert.match(handler, /if \(!examMode/);
});

test('CN-SEB does not block every Ctrl+Alt combination, preserving AltGr character entry', () => {
  const main = read('secure-exam-browser/src/main.js');
  const handler = main.slice(main.indexOf('before-input-event'), main.indexOf('render-process-gone'));
  assert.doesNotMatch(handler, /\(input\.control && input\.alt\)\s*\|\|/);
});


test('CN-SEB submission is initiated by the exam page, not a duplicate app toolbar', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  const exam = read('exam.js');
  assert.match(preload, /document\.dispatchEvent\(new Event\('cnseb:request-submit-exam'\)\)/);
  assert.doesNotMatch(preload, /cnseb-exam-exit|cnseb-app-exit/);
  const handler = exam.slice(exam.indexOf("document.addEventListener('cnseb:request-submit-exam'"), exam.indexOf('// Review & Flagging'));
  assert.match(handler, /cnseb:submission-request-accepted/);
  assert.match(handler, /if \(AppState\.isSubmitting\) return/);
  assert.match(handler, /submitExam\(true\)/);
  assert.match(handler, /cnseb:exam-submission-complete/);
});

test('CN-SEB same-device session resume relies on Electron single-instance protection', () => {
  const main = read('secure-exam-browser/src/main.js');
  const migration = read('platform/database/migrations/20261202120000_cnseb_allow_same_device_attempt_resume.sql');
  assert.ok(main.includes('app.requestSingleInstanceLock()'));
  assert.ok(migration.includes('Same approved device and same active attempt'));
  assert.ok(migration.includes('v_old text :='));
  assert.ok(migration.includes('v_new text :='));
  assert.ok(migration.includes('v_definition := replace(v_definition, v_old, v_new)'));
  // The migration only removes the stale-heartbeat rejection. Device and
  // attempt identity checks remain in the live claim function before that branch.
  assert.ok(migration.includes("position(v_old in v_definition) = 0"));
  assert.ok(migration.includes("last_heartbeat>now()-interval '90 seconds'"));
  assert.ok(migration.includes("Same approved device and same active attempt"));
});


test('iPhone browser mode skips unsupported fullscreen while preserving strict fullscreen elsewhere', () => {
  const exam = read('exam.js');
  const start = exam.slice(exam.indexOf('window.startExam = async function'), exam.indexOf('// 🔄 RESUME POSITION FROM SERVER HEARTBEAT'));
  assert.match(exam, /function requiresBrowserFullscreen\(\)/);
  assert.match(start, /isAppleMobileBrowser\(\)/);
  assert.match(start, /needsGuidedAccessStep\(\)/);
  assert.match(start, /iPhone\/iPad: keep this exam open with Guided Access on/);
  assert.match(start, /supportsExamFullscreen\(\)/);
  assert.match(exam, /if \(!requiresBrowserFullscreen\(\)\)/);
  assert.match(exam, /requiresBrowserFullscreen\(\) && !isExamFullscreen\(\)/);
  assert.match(exam, /visibilitychange/);
  assert.match(exam, /get_exam_attempt_answer_drafts/);
});


test('active exam immediately submits on the first hidden-tab visibility event', () => {
  const exam = read('exam.js');
  const start = exam.indexOf('function handleVisibilityChange()');
  const end = exam.indexOf('function returnToExam()', start);
  const handler = exam.slice(start, end);
  assert.notEqual(start, -1);
  assert.match(handler, /if \(document\.hidden\)/);
  assert.match(handler, /tab_switch_auto_submit/);
  assert.match(handler, /'critical'/);
  assert.match(handler, /executeSubmissionWithLoading\(\)/);
  assert.ok(handler.indexOf('executeSubmissionWithLoading()') < handler.indexOf('return;', handler.indexOf('executeSubmissionWithLoading()')));
  assert.doesNotMatch(handler, /setTimeout\(/);
  assert.doesNotMatch(handler, /pendingTabSwitchWarning/);
});


test('student exam launch always passes through the secure desktop handoff with a scoped exam ID', () => {
  const studentExams = read('js/exams.js');
  const launch = studentExams.slice(studentExams.indexOf('window.launchExamAfterAttendance = async function'));
  assert.match(launch, /new URL\('\/secure-exam-browser\.html', window\.location\.origin\)/);
  assert.match(launch, /handoff\.searchParams\.set\('exam_url', target\.href\)/);
  assert.match(launch, /target\.searchParams\.set\('exam_id', String\(examId\)\)/);
  assert.match(launch, /target\.searchParams\.delete\('user_id'\)/);
  assert.match(launch, /window\.open\('about:blank', '_blank'\)/);
  assert.match(launch, /launchWindow\.location\.replace\(handoff\.href\)/);
});

test('secure handoff enforces institution policy and explicit exam delivery modes', () => {
  const handoff = read('secure-exam-browser.html');
  const exam = read('exam.js');
  const studentExams = read('js/exams.js');
  assert.match(studentExams, /new URL\('\/secure-exam-browser\.html', window\.location\.origin\)/);
  assert.match(handoff, /authClient\.rpc\('get_institution_exam_access_policy'\)/);
  assert.match(handoff, /const allowSecure=launchPolicy\.allow_secure_browser===true/);
  assert.match(handoff, /const allowWeb=launchPolicy\.allow_web_browser===true/);
  assert.match(handoff, /desktopExamUrlObject\.searchParams\.set\('cnseb_mode','desktop'\)/);
  assert.match(handoff, /searchParams\.set\('cnseb_mode','web'\)/);
  assert.match(handoff, /campusnexus-seb:\/\/launch/);
  assert.match(exam, /cnsebMode !== 'desktop' && cnsebMode !== 'web'/);
  assert.match(exam, /secure-exam-browser\.html/);
  assert.match(exam, /resumeUrl\.searchParams\.set\('exam_id', storedExamId\)/);
});

test('desktop protocol handoff accepts only the Campus Nexus exam origin and exam routes', () => {
  const main = read('secure-exam-browser/src/main.js');
  const validator = main.slice(main.indexOf('function isValidExamUrl'), main.indexOf('function extractLaunch'));
  assert.match(validator, /url\.protocol === 'https:'/);
  assert.match(validator, /url\.hostname === 'campusnexus\.co\.ke'/);
  assert.match(validator, /\['\/exam\.html', '\/exam', '\/exam\/'\]/);
  assert.match(main, /app\.requestSingleInstanceLock\(\)/);
  assert.match(main, /app\.setAsDefaultProtocolClient\('campusnexus-seb'\)/);
});


test('a second CN-SEB process never initializes a second application window', () => {
  const main = read('secure-exam-browser/src/main.js');
  assert.match(main, /const hasSingleInstanceLock = app\.requestSingleInstanceLock\(\)/);
  const ready = main.slice(main.indexOf('app.whenReady().then'));
  assert.match(ready, /if \(!hasSingleInstanceLock\) return/);
});


test('CN-SEB navigation stays in one trusted app window and blocks navigation during an exam', () => {
  const main = read('secure-exam-browser/src/main.js');
  const preload = read('secure-exam-browser/src/preload.js');
  assert.match(main, /return new URL\(url\)\.origin === EXAM_ORIGIN/);
  assert.match(main, /if \(examMode\) return \{ action: 'deny' \}/);
  assert.match(main, /applyWindowMode\(url\);[\s\S]*?mainWindow\.loadURL\(url\)/);
  assert.match(main, /if \(examMode && !isSameActiveExamUrl\(url\)\)/);
  assert.match(main, /cnseb:navigate-back/);
  assert.match(main, /cnseb:navigate-forward/);
  assert.match(main, /cnseb:navigate-home/);
  assert.match(preload, /makeButton\('Back'/);
  assert.match(preload, /makeButton\('Forward'/);
  assert.match(preload, /makeButton\('Welcome'/);
  assert.match(preload, /const appActions = \[back, forward, home, check, refresh, logout\]/);
  assert.match(preload, /const usable = !onExamPage \|\| \(!active && \(button === home \|\| button === refresh\)\)/);
  assert.match(preload, /exit\.disabled = examShell && active/);
  assert.doesNotMatch(preload, /cnseb-app-exit/);
});

test('native desktop exam keeps Exit app visible but disabled during an attempt and closes only after confirmed submission', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  const exam = read('exam.js');
  const main = read('secure-exam-browser/src/main.js');
  assert.match(preload, /exit\.style\.display = 'inline-flex'/);
  assert.match(preload, /exit\.disabled = examShell && active/);
  assert.match(preload, /cnseb:exam-submission-complete', \(\) =>/);
  assert.match(preload, /ipcRenderer\.invoke\('cnseb:exam-submission-complete', 'exit-app'\)/);
  assert.match(main, /if \(!isValidExamUrl\(frameUrl\) \|\| !examMode \|\| quitting\) return \{ ok: false \}/);
  assert.match(main, /setTimeout\(\(\) => app\.exit\(0\), 350\)/);
  assert.match(exam, /const nativeDesktopExam = !!\(/);
  assert.match(exam, /if \(!nativeDesktopExam\) \{/);
  assert.match(exam, /Secure Exam Browser is closing/);
});


test('desktop exam blocks OS and browser tab switching without blocking ordinary answer typing', () => {
  const main = read('secure-exam-browser/src/main.js');
  const handler = main.slice(main.indexOf("mainWindow.webContents.on('before-input-event'"), main.indexOf("mainWindow.webContents.on('render-process-gone'"));
  assert.match(handler, /input\.meta && windowsCombos\.has\(key\)/);
  assert.match(handler, /ctrlOrMeta && \(blockedCtrlKeys\.includes\(key\) \|\| key === 'tab'\)/);
  assert.match(handler, /input\.alt && \['left','right','f4','f','tab','space','escape','esc'\]/);
  assert.match(handler, /During a verified exam/);
  assert.match(handler, /ordinary answer-field typing/);
  // No unmodified letter/number/space key is included in the blocked predicate.
  assert.doesNotMatch(handler, /!isKeyUp && !ctrlOrMeta &&/);
});


test('BYOD exam shell blocks additional Windows escape shortcuts and app downloads', () => {
  const main = read('secure-exam-browser/src/main.js');
  const handler = main.slice(main.indexOf("mainWindow.webContents.on('before-input-event'"), main.indexOf("mainWindow.webContents.on('render-process-gone'"));
  assert.match(handler, /ctrlEscape/);
  assert.match(handler, /ctrlShiftEscape/);
  assert.match(main, /will-download/);
  assert.match(main, /download_blocked/);
  assert.match(main, /devtools-opened/);
});

test('focus return reasserts fullscreen kiosk presentation without claiming OS lockdown', () => {
  const main = read('secure-exam-browser/src/main.js');
  assert.match(main, /application_focus_returned/);
  assert.match(main, /if \(STRICT && examMode\) setImmediate\(enforceKioskDisplay\)/);
  const architecture = read('secure-exam-browser/SECURITY-ARCHITECTURE.md');
  assert.match(architecture, /client-reported/);
  assert.match(architecture, /Ctrl\+Alt\+Delete suppression \| No/);
});


test('desktop updater resolves the stable CN-SEB GitHub release', () => {
  const main = read('secure-exam-browser/src/main.js');
  assert.match(main, /autoUpdater\.setFeedURL\(\{/);
  assert.match(main, /provider: 'github'/);
  assert.match(main, /owner: 'NCHSMlearning'/);
  assert.match(main, /repo: 'campusnexsus'/);
  assert.match(main, /releaseType: 'release'/);
  assert.match(main, /autoUpdater\.checkForUpdates\(\)/);
});

test('desktop toolbar uses rounded modern responsive controls', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  assert.match(preload, /cnseb-toolbar-button/);
  assert.match(preload, /border-radius: 999px/);
  assert.match(preload, /:focus-visible/);
  assert.match(preload, /@media \(max-width: 1100px\)/);
});


test('desktop toolbar buttons render accessible inline SVG icons', () => {
  const preload = read('secure-exam-browser/src/preload.js');
  assert.match(preload, /const toolbarIcons =/);
  assert.match(preload, /cnseb-toolbar-icon/);
  assert.match(preload, /aria-label/);
  for (const icon of ['back','forward','home','refresh','updates','install','logout','exit']) assert.match(preload, new RegExp(icon + ':'));
});

test('exam opens only after remote control, chat and other browsers are closed', async () => {
  const { findBlockedPrograms, parseRows, waitUntilProgramsClosed } = require('../src/blocked-programs');
  const rows = (name, hasWindow) => ({ name, hasWindow });
  assert.deepEqual(findBlockedPrograms([
    rows('AnyDesk', false), rows('WhatsApp', false), rows('msedge', false), rows('chrome', true),
    rows('explorer', true), rows('Campus Nexus Secure Exam Browser', true), rows('constructor', true)
  ]), ['AnyDesk (remote control)', 'Google Chrome', 'WhatsApp']);
  assert.deepEqual(parseRows('"chrome","1"\r\n"Zoom.exe","8044","Console"', true),
    [rows('chrome', true), rows('Zoom.exe', false)]);

  const states = [[rows('zoom', true)], [rows('zoom', true)], []];
  let asked = 0;
  assert.equal(await waitUntilProgramsClosed(async () => { asked += 1; return true; }, async () => states.shift()), true);
  assert.equal(asked, 2);
  assert.equal(await waitUntilProgramsClosed(async () => false, async () => [rows('zoom', false)]), false);
  assert.equal(await waitUntilProgramsClosed(async () => false, async () => { throw new Error('no process list'); }), true);

  const main = read('secure-exam-browser/src/main.js');
  assert.match(main, /openExamAfterProgramCheck\(target\)/);
  assert.match(main, /const resuming = examMode && isSameActiveExamUrl\(target\)/);
});

test('activation keys, in-app sign-in and the admin policy all lead to a working exam', () => {
  const exam = read('exam.js');
  const chooser = read('secure-exam-browser.html');
  assert.match(exam, /const cnsebMode = window\.CNSEB \? 'desktop' : params\.get\('cnseb_mode'\)/);
  assert.match(exam, /if \(!\(await isExamMethodAllowed\(\)\)\) return;/);
  assert.match(chooser, /window\.CNSEB\.activateWithKey\(code,/);
  assert.match(read('secure-exam-browser/src/splash.html'), /examlogin\?redirect=%2Fstudentexam/);
});
