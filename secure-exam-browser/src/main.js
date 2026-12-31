'use strict';

const { app, BrowserWindow, session, ipcMain, screen, dialog, Menu, safeStorage } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { waitUntilProgramsClosed } = require('./blocked-programs');

const EXAM_ORIGIN = 'https://campusnexus.co.ke';
const SUPABASE_URL = 'https://irahplkvocaakjxuisto.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';
const HANDOFF_ENDPOINT = `${SUPABASE_URL}/functions/v1/cnseb-auth-handoff`;
const DEFAULT_EXAM_URL = `${EXAM_ORIGIN}/exam.html?client=cnseb`;
// Packaged Windows builds always launch in strict kiosk mode.
const STRICT = app.isPackaged || process.argv.includes('--strict');
const PROTOCOL = 'campusnexus-seb:';
let mainWindow;
let quitting = false;
let pendingExamUrl = null;
let currentExamUrl = null;
let pendingHandoffCode = null;
let pendingRedeemedHandoff = null;
let updateState = { state: 'checking', installedVersion: app.getVersion(), latestVersion: null, lastCheckedAt: null };
let exitInProgress = false;
let examMode = false;
let examAttemptActive = false;
let deviceInstallId = null;
let deviceRegistration = null;
let deviceHeartbeatTimer = null;
let encryptedDraftWriteQueue = Promise.resolve();

function encryptedDraftPath(examId, studentId, attemptId) {
  const identity = [String(examId), String(studentId), String(attemptId)].join(':');
  const name = crypto.createHash('sha256').update(identity).digest('hex');
  return path.join(app.getPath('userData'), 'encrypted-attempt-drafts', `${name}.bin`);
}

function isTrustedExamSender(event) {
  return isValidExamUrl(event.senderFrame?.url || '');
}

async function writeEncryptedDraft(event, payload) {
  if (!isTrustedExamSender(event) || !safeStorage.isEncryptionAvailable()) return { ok: false, reason: 'secure-storage-unavailable' };
  const examId = String(payload?.examId || '');
  const studentId = String(payload?.studentId || '');
  const attemptId = String(payload?.attemptId || '');
  const key = String(payload?.key || '');
  if (!/^\d+$/.test(examId) || !/^[0-9a-f-]{36}$/i.test(studentId) ||
      !/^[0-9a-f-]{36}$/i.test(attemptId) || !/^(draft_[0-9a-f-]{36}|progress|flagged)$/i.test(key)) {
    return { ok: false, reason: 'invalid-draft-scope' };
  }
  const serialized = JSON.stringify(payload.data);
  if (Buffer.byteLength(serialized, 'utf8') > 100000) return { ok: false, reason: 'draft-too-large' };
  const file = encryptedDraftPath(examId, studentId, attemptId);
  encryptedDraftWriteQueue = encryptedDraftWriteQueue.catch(() => {}).then(async () => {
    let vault = { version: 1, examId, studentId, attemptId, records: {} };
    try {
      const encrypted = fs.readFileSync(file);
      vault = JSON.parse(safeStorage.decryptString(encrypted));
      if (vault.examId !== examId || vault.studentId !== studentId || vault.attemptId !== attemptId || vault.version !== 1) {
        vault = { version: 1, examId, studentId, attemptId, records: {} };
      }
    } catch (_) {}
    vault.records[key] = payload.data;
    const encrypted = safeStorage.encryptString(JSON.stringify(vault));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, encrypted, { mode: 0o600 });
    fs.renameSync(temporary, file);
  });
  try { await encryptedDraftWriteQueue; return { ok: true }; }
  catch (error) { console.error('[CN-SEB] Encrypted draft write failed:', error.message); return { ok: false, reason: 'write-failed' }; }
}

async function readEncryptedDraft(event, payload) {
  await encryptedDraftWriteQueue;
  if (!isTrustedExamSender(event) || !safeStorage.isEncryptionAvailable()) return { ok: false, reason: 'secure-storage-unavailable' };
  const examId = String(payload?.examId || ''), studentId = String(payload?.studentId || ''), attemptId = String(payload?.attemptId || '');
  if (!/^\d+$/.test(examId) || !/^[0-9a-f-]{36}$/i.test(studentId) || !/^[0-9a-f-]{36}$/i.test(attemptId)) return { ok: false, reason: 'invalid-draft-scope' };
  try {
    const vault = JSON.parse(safeStorage.decryptString(fs.readFileSync(encryptedDraftPath(examId, studentId, attemptId))));
    if (vault.version !== 1 || vault.examId !== examId || vault.studentId !== studentId || vault.attemptId !== attemptId) return { ok: false, reason: 'scope-mismatch' };
    return { ok: true, records: vault.records || {} };
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('[CN-SEB] Encrypted draft recovery unavailable:', error.message);
    return { ok: true, records: {} };
  }
}

async function clearEncryptedDraft(event, payload) {
  if (!isTrustedExamSender(event)) return { ok: false, reason: 'untrusted-sender' };
  const examId = String(payload?.examId || ''), studentId = String(payload?.studentId || ''), attemptId = String(payload?.attemptId || '');
  if (!/^\d+$/.test(examId) || !/^[0-9a-f-]{36}$/i.test(studentId) || !/^[0-9a-f-]{36}$/i.test(attemptId)) return { ok: false, reason: 'invalid-draft-scope' };
  await encryptedDraftWriteQueue;
  try { fs.rmSync(encryptedDraftPath(examId, studentId, attemptId), { force: true }); return { ok: true }; }
  catch (error) { return { ok: false, reason: 'clear-failed' }; }
}

function loadDeviceIdentity() {
  const directory = app.getPath('userData');
  fs.mkdirSync(directory, { recursive: true });
  const identityPath = path.join(directory, 'device-identity.json');
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(identityPath, 'utf8')); } catch (_) {}
  deviceInstallId = /^[0-9a-f-]{36}$/i.test(saved.installId || '') ? saved.installId : crypto.randomUUID();
  deviceRegistration = saved.registration && typeof saved.registration.id === 'string' ? saved.registration : null;
  if (deviceRegistration && saved.heartbeatSecretEncrypted && safeStorage.isEncryptionAvailable()) {
    try { deviceRegistration.heartbeatSecret = safeStorage.decryptString(Buffer.from(saved.heartbeatSecretEncrypted, 'base64')); } catch (_) {}
  }
  const persisted = deviceRegistration ? { ...deviceRegistration } : null;
  if (persisted) delete persisted.heartbeatSecret;
  fs.writeFileSync(identityPath, JSON.stringify({ installId: deviceInstallId, registration: persisted, heartbeatSecretEncrypted: saved.heartbeatSecretEncrypted || null }, null, 2), { mode: 0o600 });
}

function saveDeviceRegistration(registration) {
  deviceRegistration = registration;
  const identityPath = path.join(app.getPath('userData'), 'device-identity.json');
  const persisted = { ...registration };
  delete persisted.heartbeatSecret;
  const record = { installId: deviceInstallId, registration: persisted };
  if (registration.heartbeatSecret && safeStorage.isEncryptionAvailable()) {
    record.heartbeatSecretEncrypted = safeStorage.encryptString(registration.heartbeatSecret).toString('base64');
  }
  fs.writeFileSync(identityPath, JSON.stringify(record, null, 2), { mode: 0o600 });
  if (registration.heartbeatSecret) {
    sendDeviceHeartbeat();
    if (!deviceHeartbeatTimer) deviceHeartbeatTimer = setInterval(sendDeviceHeartbeat, 30000);
  }
}

async function sendDeviceHeartbeat() {
  const registration = deviceRegistration;
  if (!registration?.id || !registration?.heartbeatSecret || quitting) return;
  try {
    const response = await fetch(HANDOFF_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({
        action: 'device_heartbeat',
        device_registration_id: registration.id,
        heartbeat_secret: registration.heartbeatSecret
      }),
      signal: AbortSignal.timeout(8000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) console.info('[CN-SEB] Presence check:', payload.error || response.status);
  } catch (error) {
    console.warn('[CN-SEB] Device heartbeat unavailable:', error.message);
  }
}

function isValidExamUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.hostname === 'campusnexus.co.ke' &&
      ['/exam.html', '/exam', '/exam/'].includes(url.pathname.toLowerCase());
  } catch { return false; }
}

function extractLaunch(args) {
  for (const arg of args || []) {
    if (typeof arg !== 'string' || !arg.toLowerCase().startsWith(PROTOCOL)) continue;
    try {
      const deepLink = new URL(arg);
      const candidate = deepLink.searchParams.get('url');
      const code = deepLink.searchParams.get('code');
      if (isValidExamUrl(candidate)) return { url: candidate, code: /^[A-HJ-NP-Z2-9]{12}$/.test(String(code || '').toUpperCase()) ? String(code).toUpperCase() : null };
    } catch { /* Ignore invalid protocol arguments. */ }
  }
  return null;
}

function extractExamUrl(args) { return extractLaunch(args)?.url || null; }

function isSameActiveExamUrl(value) {
  if (!currentExamUrl || !isValidExamUrl(value)) return false;
  try {
    const current = new URL(currentExamUrl);
    const next = new URL(value);
    return current.pathname.toLowerCase() === next.pathname.toLowerCase() &&
      current.searchParams.get('exam_id') === next.searchParams.get('exam_id');
  } catch { return false; }
}

function isTrusted(url) {
  try {
    return new URL(url).origin === EXAM_ORIGIN;
  } catch { return false; }
}

function applyWindowMode(url) {
  if (!isValidExamUrl(url)) examAttemptActive = false;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const nextExamMode = STRICT && isValidExamUrl(url);
  examMode = nextExamMode;
  if (nextExamMode) {
    mainWindow.setMenuBarVisibility(false);
    // Screen sharing, recording and remote viewers see a black window.
    mainWindow.setContentProtection(true);
    mainWindow.setKiosk(true);
    mainWindow.setFullScreen(true);
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    if (typeof mainWindow.setClosable === 'function') mainWindow.setClosable(false);
    if (typeof mainWindow.setMinimizable === 'function') mainWindow.setMinimizable(false);
    if (typeof mainWindow.setResizable === 'function') mainWindow.setResizable(false);
    setImmediate(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        const display = screen.getDisplayMatching(mainWindow.getBounds());
        mainWindow.setBounds(display.bounds, false);
      }
    });
  } else {
    mainWindow.setKiosk(false);
    mainWindow.setFullScreen(false);
    mainWindow.setAlwaysOnTop(false);
    // Keep the native Windows title bar, but never expose Electron's website-style menu.
    mainWindow.setMenuBarVisibility(false);
    if (typeof mainWindow.setClosable === 'function') mainWindow.setClosable(true);
    if (typeof mainWindow.setMinimizable === 'function') mainWindow.setMinimizable(true);
    if (typeof mainWindow.setResizable === 'function') mainWindow.setResizable(true);
    mainWindow.setSize(1280, 850);
    mainWindow.center();
  }
}

function showWelcome(message = '') {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  examMode = false;
  currentExamUrl = null;
  applyWindowMode('file://welcome');
  mainWindow.loadFile(path.join(__dirname, 'splash.html')).then(() => {
    if (message) mainWindow.webContents.send('cnseb:welcome-message', message);
  }).catch(error => console.error('[CN-SEB] Could not return to welcome screen:', error));
}

function loadExam(url) {
  const target = isValidExamUrl(url) ? url : null;
  if (!target) { showWelcome('Open your exam from the student portal or enter an activation key.'); return; }
  if (!mainWindow || mainWindow.isDestroyed()) { pendingExamUrl = target; return; }
  // Recovering the exam already on screen (renderer restart) must not stop for the program check.
  const resuming = examMode && isSameActiveExamUrl(target);
  if (STRICT && !resuming && process.platform === 'win32') openExamAfterProgramCheck(target);
  else openExam(target);
}

function openExam(target) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  currentExamUrl = target;
  applyWindowMode(target);
  mainWindow.loadURL(target);
}

let programCheckTarget = null;
async function openExamAfterProgramCheck(target) {
  const alreadyChecking = !!programCheckTarget;
  programCheckTarget = target; // the latest launch wins
  if (alreadyChecking) return;
  try {
    const clear = await waitUntilProgramsClosed(async found => {
      if (!mainWindow || mainWindow.isDestroyed() || quitting) return false;
      const { response } = await dialog.showMessageBox(mainWindow, {
        type: 'warning', title: 'Close these programs first', noLink: true,
        buttons: ['Check again', 'Cancel'], defaultId: 0, cancelId: 1,
        message: 'Close these programs to start your exam',
        detail: `${found.map(name => `\u2022 ${name}`).join('\n')}\n\nSave your work, then close them. Some keep running near the clock (bottom right): right-click the icon and choose Quit. Your exam has not started.`
      });
      return response === 0;
    });
    if (clear) openExam(programCheckTarget);
    else showWelcome('Your exam has not started. Close the listed programs, then open the exam again.');
  } finally {
    programCheckTarget = null;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    show: false,
    // Login and administration use a normal desktop window. Strict kiosk
    // is enabled only after an examination URL is opened.
    autoHideMenuBar: true, kiosk: false, fullscreen: false, fullscreenable: true, frame: true,
    resizable: true, maximizable: true, minimizable: true, closable: true,
    skipTaskbar: false, alwaysOnTop: false,
    title: 'Campus Nexus | Secure Examination',
    icon: path.join(__dirname, '../build/campus-nexus.ico'),
    backgroundColor: '#071d33',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      webSecurity: true, allowRunningInsecureContent: false,
      spellcheck: false, devTools: !app.isPackaged && !STRICT,
      partition: 'persist:cnseb-exam'
    }
  });

  const sendDeviceEvent = (eventType, details = {}) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('cnseb:device-event', {
        eventType, details, timestamp: new Date().toISOString()
      });
    }
  };
  screen.on('display-added', (_event, display) => sendDeviceEvent('external_display_added', {
    displayId: display.id, bounds: display.bounds, scaleFactor: display.scaleFactor
  }));
  screen.on('display-removed', (_event, display) => sendDeviceEvent('external_display_removed', {
    displayId: display.id
  }));
  screen.on('display-metrics-changed', (_event, display, changedMetrics) => sendDeviceEvent('display_metrics_changed', {
    displayId: display.id, changedMetrics
  }));
  mainWindow.on('blur', () => {
    sendDeviceEvent('application_focus_lost');
  });
  mainWindow.on('focus', () => {
    sendDeviceEvent('application_focus_returned');
    if (STRICT && examMode) setImmediate(enforceKioskDisplay);
  });

  // Dashboard cards may use target="_blank". Keep trusted Campus Nexus
  // navigation inside the protected app instead of silently denying clicks.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Never allow a new tab/window to escape an active examination.
    if (examMode) return { action: 'deny' };
    if (isTrusted(url)) {
      setImmediate(() => {
        if (!mainWindow || mainWindow.isDestroyed() || examMode) return;
        if (STRICT && isValidExamUrl(url)) { loadExam(url); return; }
        applyWindowMode(url);
        mainWindow.loadURL(url).catch(error => console.error('[CN-SEB] Internal navigation failed:', error.message));
      });
    }
    // External origins are deliberately denied; trusted Campus Nexus links
    // stay in this single application window instead of opening a browser.
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isTrusted(url)) { event.preventDefault(); return; }
    if (examMode && !isSameActiveExamUrl(url)) {
      event.preventDefault();
      return;
    }
    // Opening an exam from inside the app goes through the same program check.
    if (STRICT && !examMode && isValidExamUrl(url)) {
      event.preventDefault();
      loadExam(url);
      return;
    }
    applyWindowMode(url);
  });
  mainWindow.webContents.on('will-attach-webview', event => event.preventDefault());
  mainWindow.webContents.on('devtools-opened', () => {
    if (STRICT || app.isPackaged) mainWindow.webContents.closeDevTools();
  });
  mainWindow.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});
  mainWindow.webContents.on('before-input-event', (event, input) => {
    // Keep the normal login/admin window usable. During a verified exam, block
    // OS/app switching (Windows+Tab, Alt+Tab) and browser-style tab switching
    // (Ctrl+Tab / Ctrl+Shift+Tab), while leaving ordinary answer-field typing,
    // Tab navigation between form controls and unmodified text keys available.
    if (!examMode || !['keyDown', 'keyUp'].includes(input.type)) return;
    const key = String(input.key || '').toLowerCase();
    const code = String(input.code || '').toLowerCase();
    const ctrlOrMeta = !!(input.control || input.meta);
    const windowsKey = ['meta', 'super', 'os', 'left meta', 'right meta'].includes(key) ||
      ['metaleft','metaright','osleft','osright','superleft','superright'].includes(code);
    const windowsCombos = new Set([
      'tab','escape','d','e','l','r','m','i','s','x','p','b','c','v','f','g','h','k',
      'a','n','o','t','w','z','space','enter','comma','period','arrowleft','arrowright',
      'arrowup','arrowdown','home','1','2','3','4','5','6','7','8','9','0','printscreen'
    ]);
    const blockedCtrlKeys = [
      'r','w','t','n','l','p','s','c','v','x','u','o','j','d','f','g','h','q','e',
      '+','=','-','0','insert','delete','home','end','pageup','pagedown'
    ];
    const isKeyUp = input.type === 'keyUp';
    const ctrlEscape = input.control && ['escape','esc'].includes(key);
    const ctrlShiftEscape = input.control && input.shift && ['escape','esc'].includes(key);
    const blocked =
      windowsKey ||
      (!!input.meta && windowsCombos.has(key)) ||
      (!isKeyUp && ctrlOrMeta && (blockedCtrlKeys.includes(key) || key === 'tab')) ||
      (!isKeyUp && ctrlOrMeta && input.shift && ['i','j','c','k','n','escape','esc','tab'].includes(key)) ||
      (!isKeyUp && input.alt && ['left','right','f4','f','tab','space','escape','esc'].includes(key)) ||
      (!isKeyUp && ctrlEscape) ||
      (!isKeyUp && ctrlShiftEscape) ||
      (!isKeyUp && ['f1','f3','f5','f6','f10','f11','f12','printscreen'].includes(key)) ||
      (!isKeyUp && input.alt && input.control && ['delete','tab','escape','esc'].includes(key));
    if (!blocked) return;
    event.preventDefault();
    if (isKeyUp) return;
    const eventType = windowsKey ? 'windows_key_attempt'
      : key === 'f12' ? 'developer_shortcut_blocked'
      : key === 'printscreen' ? 'screenshot_shortcut_blocked'
      : 'keyboard_shortcut_blocked';
    mainWindow.webContents.send('cnseb:device-event', {
      eventType,
      details: { key: input.key, code: input.code || null, modifiers: {
        control: !!input.control, alt: !!input.alt, shift: !!input.shift, meta: !!input.meta
      } },
      timestamp: new Date().toISOString()
    });
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[CN-SEB] Renderer process ended:', details.reason);
    if (!quitting && mainWindow && !mainWindow.isDestroyed()) {
      // Recover the same in-progress exam after a renderer crash; never send a
      // student back to the generic login page and silently drop the attempt.
      if (currentExamUrl || pendingExamUrl) loadExam(currentExamUrl || pendingExamUrl);
      else showWelcome();
    }
  });
  const enforceKioskDisplay = () => {
    if (!mainWindow || mainWindow.isDestroyed() || !STRICT || !examMode) return;
    const display = screen.getDisplayMatching(mainWindow.getBounds());
    // Explicitly cover the active monitor before entering kiosk mode. This also
    // avoids retaining stale windowed bounds from an earlier app version.
    mainWindow.setBounds(display.bounds, false);
    mainWindow.setMenuBarVisibility(false);
    mainWindow.setKiosk(true);
    mainWindow.setFullScreen(true);
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  };

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    enforceKioskDisplay();
    if (pendingExamUrl) {
      const target = pendingExamUrl;
      pendingExamUrl = null;
      loadExam(target);
    }
  });
  mainWindow.on('leave-full-screen', () => {
    if (STRICT && examMode && !quitting) setImmediate(enforceKioskDisplay);
  });
  mainWindow.on('minimize', event => {
    if (STRICT && examMode && !quitting) {
      event.preventDefault();
      setImmediate(() => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.restore(); enforceKioskDisplay(); });
    }
  });
  mainWindow.on('close', event => {
    // The welcome/login window must always be closable so a student or
    // administrator can exit CN-SEB or restart the computer normally.
    // Only the active examination window is protected from accidental closure.
    if (STRICT && examMode && !quitting) {
      event.preventDefault();
      mainWindow.webContents.send('cnseb:exit-blocked');
    }
  });
  // Preserve the requested exam URL until the splash screen has loaded.
  // A protocol hand-off can arrive during startup; it must win over the default.
  const initialTarget = pendingExamUrl;
  pendingExamUrl = null;
  let splashResolved = false;
  const resolveStartupDestination = () => {
    if (splashResolved || quitting || !mainWindow || mainWindow.isDestroyed()) return;
    splashResolved = true;
    const target = pendingExamUrl || initialTarget;
    pendingExamUrl = null;
    if (target) loadExam(target);
  };
  mainWindow.webContents.once('did-finish-load', resolveStartupDestination);
  mainWindow.loadFile(path.join(__dirname, 'splash.html')).catch(error => {
    console.error('[CN-SEB] Startup screen failed:', error);
    resolveStartupDestination();
  });
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();
else {
  const initialLaunch = extractLaunch(process.argv);
  pendingExamUrl = initialLaunch?.url || null;
  pendingHandoffCode = initialLaunch?.code || null;
  app.on('second-instance', (_event, commandLine) => {
    const launch = extractLaunch(commandLine);
    const target = launch?.url || null;
    if (target && !examMode) { pendingExamUrl = target; pendingHandoffCode = launch.code || null; }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (target && !examMode) loadExam(target);
    }
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    const launch = extractLaunch([url]);
    const target = launch?.url || null;
    if (target && !examMode) {
      pendingExamUrl = target;
      pendingHandoffCode = launch.code || null;
      if (mainWindow) loadExam(target);
    }
  });
}

app.whenReady().then(() => {
  // app.quit() before readiness is not a sufficient guard on every platform.
  // Never initialize a second process if another CN-SEB instance owns the lock.
  if (!hasSingleInstanceLock) return;
  loadDeviceIdentity();
  // This is a dedicated examination client, not a browser shell. Remove the
  // default File/Edit/View/Window/Help menu while retaining native window controls.
  Menu.setApplicationMenu(null);
  app.setName('Campus Nexus Secure Exam Browser');
  if (process.platform === 'win32') app.setAppUserModelId('co.ke.campusnexus.secureexam');
  app.setAsDefaultProtocolClient('campusnexus-seb');
  const examSession = session.fromPartition('persist:cnseb-exam');
  examSession.on('will-download', (event, item, webContents) => {
    if (examMode && webContents === mainWindow?.webContents) {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('cnseb:device-event', {
        eventType: 'download_blocked', details: { filename: item.getFilename() }, timestamp: new Date().toISOString()
      });
      event.preventDefault();
    }
  });
  examSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(['media','camera','microphone','geolocation'].includes(permission) && isTrusted(webContents.getURL()));
  });
  examSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => (
    ['media','camera','microphone','geolocation'].includes(permission) &&
    isTrusted(requestingOrigin || webContents.getURL())
  ));
  ipcMain.handle('cnseb:brand-logo-url', () => 'https://campusnexus.co.ke/images/campus-nexus-original-logo.webp');
  ipcMain.handle('cnseb:update-state', () => updateState);
  ipcMain.handle('cnseb:encrypted-draft-save', (event, payload) => writeEncryptedDraft(event, payload));
  ipcMain.handle('cnseb:encrypted-draft-load', async (event, payload) => readEncryptedDraft(event, payload));
  ipcMain.handle('cnseb:encrypted-draft-clear', (event, payload) => clearEncryptedDraft(event, payload));
  ipcMain.handle('cnseb:show-welcome-message', (_event, message) => {
    if (mainWindow && !mainWindow.isDestroyed() && !examMode) mainWindow.webContents.send('cnseb:welcome-message', String(message || '').slice(0, 300));
    return { ok: true };
  });
  ipcMain.handle('cnseb:activate-with-key', async (_event, suppliedCode, retake) => {
    const code = String(suppliedCode || '').trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{12}$/.test(code)) return { ok: false, error: 'Enter the 12-character activation key supplied for your examination.' };
    if (!deviceInstallId) return { ok: false, error: 'Secure device identity is unavailable. Restart the application and try again.' };
    try {
      const response = await fetch(HANDOFF_ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
        body: JSON.stringify({ action: 'redeem', code, device_install_id: deviceInstallId,
          device_name: os.hostname(), platform: process.platform, app_version: app.getVersion(),
          device_details: { platform: process.platform, architecture: process.arch } }),
        signal: AbortSignal.timeout(12000)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.token_hash || !payload.exam_id || !payload.device_registration_id) {
        const reason = payload.error || '';
        const message = /expired|already used/i.test(reason)
          ? 'This key has already been used or expired. Do not reuse it. Return to the student examination centre, click Enter Online Exam again to generate a fresh key, then launch the app.'
          : (reason || 'This activation key could not be verified. Return to the student examination centre and request a new key.');
        return { ok: false, error: message };
      }
      saveDeviceRegistration({ id: payload.device_registration_id, status: payload.device_approval_status || 'pending', institutionId: payload.institution_id || null, heartbeatSecret: payload.heartbeat_secret || null });
      if (payload.device_approval_status !== 'approved') {
        return { ok: false, pendingApproval: true, error: 'This computer has been registered and is awaiting institution administrator approval. Please try again after approval.' };
      }
      pendingRedeemedHandoff = { ok: true, token_hash: payload.token_hash, type: 'magiclink', exam_id: String(payload.exam_id) };
      const target = new URL('/exam.html', EXAM_ORIGIN);
      target.searchParams.set('exam_id', String(payload.exam_id));
      target.searchParams.set('client', 'cnseb');
      if (retake === true) target.searchParams.set('retake', 'true');
      loadExam(target.href);
      return { ok: true };
    } catch (error) {
      console.error('[CN-SEB] Activation failed:', error.message);
      return { ok: false, error: 'Could not verify the activation key. Check the internet connection and try again.' };
    }
  });
  const isTrustedNavigationSender = event => {
    const frameUrl = event.senderFrame?.url || '';
    if (isTrusted(frameUrl)) return true;
    try { return new URL(frameUrl).href === pathToFileURL(path.join(__dirname, 'splash.html')).href; }
    catch { return false; }
  };
  ipcMain.handle('cnseb:navigate-back', event => {
    if (!isTrustedNavigationSender(event) || examMode || !mainWindow?.webContents.canGoBack()) return { ok: false };
    mainWindow.webContents.goBack();
    return { ok: true };
  });
  ipcMain.handle('cnseb:navigate-forward', event => {
    if (!isTrustedNavigationSender(event) || examMode || !mainWindow?.webContents.canGoForward()) return { ok: false };
    mainWindow.webContents.goForward();
    return { ok: true };
  });
  ipcMain.handle('cnseb:navigate-home', event => {
    // Leaving an exam page is fine until the attempt starts.
    if (!isTrustedNavigationSender(event) || (examMode && examAttemptActive)) return { ok: false };
    pendingExamUrl = null;
    pendingHandoffCode = null;
    pendingRedeemedHandoff = null;
    showWelcome();
    return { ok: true };
  });
  ipcMain.handle('cnseb:return-to-welcome', (event) => {
    const frameUrl = event.senderFrame?.url || '';
    if (!isValidExamUrl(frameUrl)) return { ok: false };
    pendingRedeemedHandoff = null;
    pendingHandoffCode = null;
    showWelcome('Your secure session could not be verified. Launch the exam again from the student portal or enter a new activation key.');
    return { ok: true };
  });
  ipcMain.handle('cnseb:redeem-auth-handoff', async (event) => {
    const frameUrl = event.senderFrame?.url || '';
    if (!isValidExamUrl(frameUrl)) return { ok: false, error: 'Authentication handoff is only available on the verified exam page.' };
    const current = new URL(frameUrl);
    if (pendingRedeemedHandoff) {
      const ready = pendingRedeemedHandoff;
      if (current.searchParams.get('exam_id') !== String(ready.exam_id)) return { ok: false, error: 'The activation key does not belong to this examination.' };
      pendingRedeemedHandoff = null;
      return ready;
    }
    const code = pendingHandoffCode;
    if (!code) return { ok: false, unavailable: true };
    pendingHandoffCode = null;
    try {
      const response = await fetch(HANDOFF_ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
        body: JSON.stringify({
          action: 'redeem', code, device_install_id: deviceInstallId,
          device_name: os.hostname(), platform: process.platform,
          app_version: app.getVersion(),
          device_details: { platform: process.platform, architecture: process.arch }
        }), signal: AbortSignal.timeout(12000)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.token_hash || !payload.exam_id || !payload.device_registration_id) return { ok: false, error: payload.error || 'Secure sign-in could not be completed. Return to the student portal and launch again.' };
      saveDeviceRegistration({ id: payload.device_registration_id, status: payload.device_approval_status || 'pending', institutionId: payload.institution_id || null, heartbeatSecret: payload.heartbeat_secret || null });
      if (payload.device_approval_status !== 'approved') {
        showWelcome('This computer has been registered and is awaiting institution administrator approval. Please try launching your examination again after approval.');
        return { ok: false, error: 'This computer is awaiting institution administrator approval.' };
      }
      const current = new URL(frameUrl);
      if (current.searchParams.get('exam_id') !== String(payload.exam_id)) return { ok: false, error: 'This sign-in code does not belong to the selected examination.' };
      return { ok: true, token_hash: payload.token_hash, type: 'magiclink', exam_id: String(payload.exam_id) };
    } catch (error) {
      console.error('[CN-SEB] Authentication handoff failed:', error.message);
      return { ok: false, error: 'Unable to connect to secure sign-in. Check the internet connection and relaunch the examination.' };
    }
  });
  ipcMain.on('cnseb:is-kiosk', event => {
    event.returnValue = !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isKiosk() && mainWindow.isFullScreen());
  });
  ipcMain.handle('cnseb:device-info', () => ({
    appVersion: app.getVersion(), platform: process.platform,
    architecture: process.arch, strictMode: STRICT,
    deviceInstallId, deviceRegistrationId: deviceRegistration?.id || null,
    deviceApprovalStatus: deviceRegistration?.status || 'not_registered',
    kioskRuntime: !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isKiosk() && mainWindow.isFullScreen()),
    deviceTrust: 'unverified', managedWindowsPolicyRequired: true,
    displayCount: screen.getAllDisplays().length
  }));
  // Use an in-app confirmation rather than a native modal hidden behind kiosk.
  ipcMain.handle('cnseb:exam-submission-complete', async (event, exitAction = 'exit-exam') => {
    const frameUrl = event.senderFrame?.url || '';
    if (!isValidExamUrl(frameUrl) || !examMode || quitting) return { ok: false };
    if (!['exit-exam', 'exit-app'].includes(exitAction)) return { ok: false, reason: 'invalid-exit-action' };

    // This IPC is accepted only after exam.js has completed its normal
    // submission pipeline: answers and grade saved, attempt submitted and
    // server-side device/session lock released.
    exitInProgress = true;
    if (exitAction === 'exit-app') {
      quitting = true;
      setTimeout(() => app.exit(0), 350);
      return { ok: true, action: 'exit-app' };
    }

    // The student's explicit "Exit examination" action means close the
    // Secure Exam Browser after the server has confirmed the submission.
    // Do not return to the welcome screen or leave a kiosk window running.
    quitting = true;
    setTimeout(() => app.exit(0), 350);
    return { ok: true, action: 'exit-app' };
  });
  ipcMain.on('cnseb:exam-state', (event, payload = {}) => {
    if (!isValidExamUrl(event.senderFrame?.url || '')) return;
    examAttemptActive = payload.active === true;
  });
  ipcMain.handle('cnseb:request-exit', async () => {
    if (examMode && examAttemptActive) return { ok: false, reason: 'exam-active', message: 'Submit the examination before exiting the secure browser.' };
    if (quitting) return { ok: true };
    exitInProgress = true;
    quitting = true;
    setTimeout(() => app.exit(0), 150);
    return { ok: true };
  });
  ipcMain.handle('cnseb:request-logout', async () => {
    if (examMode) return { ok: false, reason: 'exam-active', message: 'Submit or complete the examination before logging out.' };
    if (quitting) return { ok: true };
    exitInProgress = true;
    try {
      const examSession = session.fromPartition('persist:cnseb-exam');
      await Promise.race([
        examSession.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] }),
        new Promise(resolve => setTimeout(resolve, 7000))
      ]);
      await examSession.clearCache().catch(() => {});
    } catch (error) {
      console.error('[CN-SEB] Logout cleanup warning:', error);
    } finally {
      quitting = true;
      setTimeout(() => app.exit(0), 150);
    }
    return { ok: true };
  });
  ipcMain.on('cnseb:exam-schedule-status', (_event, payload = {}) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const safe = payload && payload.state === 'countdown'
      ? { state: 'countdown', remaining: String(payload.remaining || '').slice(0, 24) }
      : { state: 'available' };
    mainWindow.webContents.send('cnseb:toolbar-schedule', safe);
  });
  ipcMain.handle('cnseb:check-for-updates', async () => {
    if (!app.isPackaged) return { ok: false, reason: 'not-packaged' };
    try { await autoUpdater.checkForUpdates(); return { ok: true }; }
    catch (error) { return { ok: false, reason: error.message }; }
  });
  ipcMain.handle('cnseb:install-update', () => {
    if (!app.isPackaged) return { ok: false, reason: 'not-packaged' };
    if (examMode && examAttemptActive) return { ok: false, reason: 'exam-active', message: 'Updates cannot be installed during an active examination. The update will remain ready until the examination is complete.' };
    autoUpdater.quitAndInstall(true, true);
    return { ok: true };
  });
  createWindow();

  // Always check the published GitHub release as soon as the packaged app starts.
  // Downloads are silent; installation waits until the student chooses Update now
  // or closes the app, so an active examination is never interrupted.
  if (app.isPackaged) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    // Resolve the dedicated stable release through GitHub's release API.
    // This avoids the generic provider's direct latest.yml asset lookup, which
    // fails on some GitHub redirect/CDN paths even when the asset is published.
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: 'NCHSMlearning',
      repo: 'campusnexsus',
      releaseType: 'release'
    });
    const publishUpdateState = payload => {
      updateState = { ...updateState, ...payload, installedVersion: app.getVersion() };
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('cnseb:update-status', updateState);
      }
    };
    autoUpdater.on('checking-for-update', () => publishUpdateState({ state: 'checking' }));
    autoUpdater.on('update-available', info => {
      console.log('[CN-SEB] Update available:', info.version);
      publishUpdateState({ state: 'downloading', version: info.version, latestVersion: info.version, lastCheckedAt: new Date().toISOString() });
    });
    autoUpdater.on('update-not-available', info => {
      console.log('[CN-SEB] App is up to date:', info.version);
      publishUpdateState({ state: 'current', version: info.version, latestVersion: info.version, lastCheckedAt: new Date().toISOString() });
    });
    autoUpdater.on('download-progress', progress => publishUpdateState({
      state: 'progress', percent: Math.round(progress.percent || 0)
    }));
    autoUpdater.on('update-downloaded', info => {
      console.log('[CN-SEB] Update downloaded:', info.version);
      publishUpdateState({ state: 'ready', version: info.version });
    });
    autoUpdater.on('error', error => {
      console.error('[CN-SEB] Update check failed:', error.message);
      publishUpdateState({
        state: 'error',
        message: `Update check failed: ${String(error.message || 'Unknown update error').slice(0, 180)}`
      });
    });
    const checkForUpdates = () => {
      if (quitting) return;
      publishUpdateState({ state: 'checking' });
      autoUpdater.checkForUpdates().catch(error => {
        console.error('[CN-SEB] Update check failed:', error.message);
      });
    };
    // Run immediately on every app launch, then refresh the release feed every hour.
    checkForUpdates();
    setInterval(checkForUpdates, 60 * 60 * 1000);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    if (app.isPackaged) autoUpdater.checkForUpdates().catch(error => console.error('[CN-SEB] Update recheck failed:', error.message));
  });
});

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
