'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('CNSEB', Object.freeze({
  // This bridge exists only inside the desktop app; main.js enforces native kiosk mode.
  isKiosk: () => ipcRenderer.sendSync('cnseb:is-kiosk'),
  getDeviceInfo: () => ipcRenderer.invoke('cnseb:device-info'),
  redeemAuthHandoff: () => ipcRenderer.invoke('cnseb:redeem-auth-handoff'),
  activateWithKey: (code, retake) => ipcRenderer.invoke('cnseb:activate-with-key', code, retake),
  returnToWelcome: () => ipcRenderer.invoke('cnseb:return-to-welcome'),
  navigateBack: () => ipcRenderer.invoke('cnseb:navigate-back'),
  navigateForward: () => ipcRenderer.invoke('cnseb:navigate-forward'),
  navigateHome: () => ipcRenderer.invoke('cnseb:navigate-home'),
  onWelcomeMessage: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('cnseb:welcome-message', listener);
    return () => ipcRenderer.removeListener('cnseb:welcome-message', listener);
  },
  getUpdateState: () => ipcRenderer.invoke('cnseb:update-state'),
  saveEncryptedDraft: payload => ipcRenderer.invoke('cnseb:encrypted-draft-save', payload),
  loadEncryptedDraft: payload => ipcRenderer.invoke('cnseb:encrypted-draft-load', payload),
  clearEncryptedDraft: payload => ipcRenderer.invoke('cnseb:encrypted-draft-clear', payload),
  checkForUpdates: () => ipcRenderer.invoke('cnseb:check-for-updates'),
  requestExit: () => ipcRenderer.invoke('cnseb:request-exit'),
  requestLogout: () => ipcRenderer.invoke('cnseb:request-logout'),
  installUpdate: () => ipcRenderer.invoke('cnseb:install-update'),
  setExamScheduleStatus: payload => ipcRenderer.send('cnseb:exam-schedule-status', payload),
  onSecurityEvent: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('cnseb:device-event', listener);
    return () => ipcRenderer.removeListener('cnseb:device-event', listener);
  },
  onExitBlocked: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = () => callback();
    ipcRenderer.on('cnseb:exit-blocked', listener);
    return () => ipcRenderer.removeListener('cnseb:exit-blocked', listener);
  },
  onUpdateStatus: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('cnseb:update-status', listener);
    return () => ipcRenderer.removeListener('cnseb:update-status', listener);
  }
}));

window.addEventListener('DOMContentLoaded', async () => {
  try {
    const info = await ipcRenderer.invoke('cnseb:device-info');
    const bar = document.createElement('header');
    bar.id = 'cnseb-app-header';
    Object.assign(bar.style, {
      position: 'relative', display: 'flex', flexWrap: 'nowrap', alignItems: 'center',
      justifyContent: 'space-between', gap: '12px', width: '100%', height: '64px',
      minHeight: '64px', maxHeight: '64px', overflow: 'hidden',
      padding: '8px 18px', margin: '0', boxSizing: 'border-box', flex: '0 0 64px',
      background: '#071d33', color: '#fff', borderBottom: '2px solid #19b6d5',
      font: '600 11px/1.25 Segoe UI,Arial,sans-serif'
    });

    const toolbarStyle = document.createElement('style');
    toolbarStyle.textContent = `
      #cnseb-app-header { gap: 14px !important; padding: 10px 22px !important; }
      #cnseb-app-header .cnseb-toolbar-button {
        min-height: 42px !important; padding: 0 17px !important;
        border-radius: 999px !important; border: 1px solid rgba(174,220,239,.34) !important;
        box-shadow: 0 5px 16px rgba(0,0,0,.16), inset 0 1px 0 rgba(255,255,255,.12) !important;
        font: 750 11px/1 Segoe UI,Arial,sans-serif !important; letter-spacing: .12px;
        transition: transform .16s ease, box-shadow .16s ease, filter .16s ease, background .16s ease;
      }
      #cnseb-app-header .cnseb-toolbar-button:hover:not(:disabled) {
        transform: translateY(-2px); filter: brightness(1.13);
        box-shadow: 0 9px 22px rgba(0,0,0,.24), inset 0 1px 0 rgba(255,255,255,.16) !important;
      }
      #cnseb-app-header .cnseb-toolbar-button:active:not(:disabled) { transform: translateY(0) scale(.97); }
      #cnseb-app-header .cnseb-toolbar-button:focus-visible { outline: 3px solid #67e8f9; outline-offset: 3px; }
      #cnseb-app-header .cnseb-toolbar-button:disabled { opacity: .48; cursor: not-allowed; box-shadow: none !important; }
      #cnseb-app-header button { flex: 0 0 auto; }
      @media (max-width: 1100px) {
        #cnseb-app-header { height: auto !important; max-height: none !important; flex-wrap: wrap !important; }
        #cnseb-app-header > div:last-child { flex-wrap: wrap !important; justify-content: flex-start !important; overflow: visible !important; }
      }
    `;
    document.head.appendChild(toolbarStyle);

    const brand = document.createElement('div');
    Object.assign(brand.style, { display:'flex', alignItems:'center', gap:'9px', minWidth:'0', flex:'0 0 auto', padding:'2px 4px' });
    const brandLogo = document.createElement('img');
    brandLogo.src = 'https://campusnexus.co.ke/images/campus-nexus-original-logo.webp';
    brandLogo.alt = 'Campus Nexus';
    Object.assign(brandLogo.style, { width:'30px', height:'30px', objectFit:'contain', borderRadius:'7px', background:'#fff', padding:'3px', flex:'0 0 auto' });
    const brandText = document.createElement('span');
    brandText.textContent = 'CAMPUS NEXUS  /  SECURE EXAM';
    Object.assign(brandText.style, { fontWeight:'850', letterSpacing:'.45px', whiteSpace:'nowrap', fontSize:'12px' });
    brand.append(brandLogo, brandText);

    const statusGroup = document.createElement('div');
    Object.assign(statusGroup.style, {
      display: 'flex', flexWrap: 'wrap', alignItems: 'center',
      justifyContent: 'flex-end', gap: '6px', minWidth: '0', flex: '1 1 auto', flexWrap: 'nowrap', overflow: 'hidden'
    });
    const sessionStatus = document.createElement('span');
    sessionStatus.textContent = info.kioskRuntime ? 'Desktop app · kiosk window' : 'Desktop app · monitored window';
sessionStatus.title = 'App-level kiosk presentation only. Institution-managed Windows compliance is not verified by this client.';
    sessionStatus.style.cssText = 'color:#a9d8e8;font-size:11px;padding:5px 7px';
    const versionStatus = document.createElement('span');
    versionStatus.textContent = 'Installed v' + (info.appVersion || 'unknown');
    versionStatus.title = 'Version currently installed on this computer';
    versionStatus.style.cssText = 'color:#d9eaf2;font-size:11px;padding:5px 7px';
    // Prominent startup updater: students see the new version and can install it
    // with one click once the signed release has finished downloading.
    const updateOverlay = document.createElement('div');
    updateOverlay.id = 'cnseb-update-overlay';
    updateOverlay.style.cssText = 'display:none;position:fixed;inset:0;z-index:2147483645;align-items:center;justify-content:center;padding:22px;background:rgba(3,15,28,.78);backdrop-filter:blur(7px);';
    const updateCard = document.createElement('section');
    updateCard.style.cssText = 'width:min(520px,100%);padding:30px;border:1px solid #d6e5ef;border-radius:22px;background:#fff;color:#12334d;box-shadow:0 28px 90px #0008;font:14px/1.55 Segoe UI,Arial,sans-serif;';
    const updateEyebrow = document.createElement('div');
    updateEyebrow.textContent = 'CAMPUS NEXUS · DESKTOP UPDATE';
    updateEyebrow.style.cssText = 'font-size:11px;font-weight:900;letter-spacing:.12em;color:#07858d;';
    const updateHeading = document.createElement('h2');
    updateHeading.textContent = 'A new version is available';
    updateHeading.style.cssText = 'margin:12px 0 8px;font-size:25px;line-height:1.2;color:#092b49;';
    const updateDescription = document.createElement('p');
    updateDescription.textContent = 'A new version of Campus Nexus Secure Exam Browser is being downloaded. Keep this window open; you will be able to install it as soon as it is ready.';
    updateDescription.style.cssText = 'margin:0;color:#526a7e;font-size:14px;';
    const updateProgress = document.createElement('div');
    updateProgress.style.cssText = 'height:9px;margin:22px 0 9px;overflow:hidden;border-radius:99px;background:#e7eef3;';
    const updateProgressFill = document.createElement('div');
    updateProgressFill.style.cssText = 'height:100%;width:8%;border-radius:99px;background:linear-gradient(90deg,#0b8792,#17b6a4);transition:width .25s;';
    updateProgress.appendChild(updateProgressFill);
    const updateProgressLabel = document.createElement('div');
    updateProgressLabel.textContent = 'Preparing update…';
    updateProgressLabel.style.cssText = 'color:#61798d;font-size:12px;';
    const updateInstall = document.createElement('button');
    updateInstall.type = 'button';
    updateInstall.textContent = 'Update app and restart';
    updateInstall.style.cssText = 'display:none;width:100%;min-height:50px;margin-top:22px;border:0;border-radius:11px;background:#087f64;color:#fff;font:800 14px Segoe UI,Arial,sans-serif;cursor:pointer;';
    const updateLater = document.createElement('button');
    updateLater.type = 'button';
    updateLater.textContent = 'Remind me later';
    updateLater.style.cssText = 'display:none;width:100%;min-height:42px;margin-top:9px;border:1px solid #d5e1e9;border-radius:11px;background:#f7fafc;color:#35536a;font:700 13px Segoe UI,Arial,sans-serif;cursor:pointer;';
    updateCard.append(updateEyebrow, updateHeading, updateDescription, updateProgress, updateProgressLabel, updateInstall, updateLater);
    updateOverlay.appendChild(updateCard);
    document.body.appendChild(updateOverlay);

    let updateReady = false;
    updateLater.addEventListener('click', () => {
      if (!updateReady) return;
      updateOverlay.style.display = 'none';
    });
    updateInstall.addEventListener('click', async () => {
      updateInstall.disabled = true;
      updateInstall.textContent = 'Installing update…';
      updateDescription.textContent = 'The application is closing safely and installing the new version. It will restart automatically when installation is complete.';
      try {
        const result = await ipcRenderer.invoke('cnseb:install-update');
        if (!result || !result.ok) throw new Error(result?.message || 'The update could not be started.');
      } catch (error) {
        updateInstall.disabled = false;
        updateInstall.textContent = 'Retry update';
        updateDescription.textContent = error.message || 'The update could not be installed. Please try again.';
      }
    });

    const updateStatus = document.createElement('span');
    updateStatus.textContent = 'Checking for updates…';
    updateStatus.style.cssText = 'color:#b8d7e5;font-size:10px;padding:5px 6px;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    statusGroup.append(sessionStatus, versionStatus, updateStatus);

    const toolbarIcons = {
      back: '<path d="m15 18-6-6 6-6"/><path d="M9 12h12"/>',
      forward: '<path d="m9 18 6-6-6-6"/><path d="M3 12h12"/>',
      home: '<path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9"/><path d="M9 21v-7h6v7"/>',
      refresh: '<path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3"/>',
      updates: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
      install: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 20h16"/>',
      logout: '<path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
      exit: '<path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>'
    };
    function makeButton(label, background, iconName) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cnseb-toolbar-button';
      button.setAttribute('aria-label', label);
      button.innerHTML = '<svg class="cnseb-toolbar-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + toolbarIcons[iconName] + '</svg><span class="cnseb-toolbar-label"></span>';
      button.querySelector('.cnseb-toolbar-label').textContent = label;
      button.title = label;
      Object.assign(button.style, {
        minHeight: '42px', padding: '0 16px', border: '1px solid rgba(190,225,241,.36)',
        borderRadius: '999px', background, color: '#fff',
        font: '750 11px Segoe UI,Arial,sans-serif', cursor: 'pointer',
        whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
      });
      return button;
    }
    // Change the words without removing the button's icon.
    const setLabel = (button, text) => { button.querySelector('.cnseb-toolbar-label').textContent = text; };
    const iconStyle = document.createElement('style');
    iconStyle.textContent = '#cnseb-app-header .cnseb-toolbar-icon{width:17px;height:17px;flex:0 0 17px;display:block}#cnseb-app-header .cnseb-toolbar-label{display:inline-block}#cnseb-app-header .cnseb-toolbar-button{min-width:48px}';
    document.head.appendChild(iconStyle);
    const check = makeButton('Check updates', '#14506a', 'updates');
    const update = makeButton('Update and restart', '#087f64', 'install');
    update.style.display = 'none';
    const logout = makeButton('Log out', '#8b5319', 'logout');
    const exit = makeButton('Exit app', '#8f3030', 'exit');
    // Keep the application controls visible in kiosk mode as well. Actions
    // that could interrupt an active attempt are guarded below and in main.js.
    const back = makeButton('Back', '#14506a', 'back');
    back.id = 'cnseb-back';
    back.title = 'Go to the previous Campus Nexus page';
    const forward = makeButton('Forward', '#14506a', 'forward');
    forward.id = 'cnseb-forward';
    forward.title = 'Go to the next Campus Nexus page';
    const home = makeButton('Welcome', '#14506a', 'home');
    home.id = 'cnseb-home';
    home.title = 'Return to the Secure Exam Browser welcome screen';
    const refresh = makeButton('Refresh', '#176b85', 'refresh');
    refresh.id = 'cnseb-refresh';
    refresh.title = 'Reload the current page when no examination is in progress';
    back.addEventListener('click', async () => {
      back.disabled = true;
      try { await ipcRenderer.invoke('cnseb:navigate-back'); }
      finally { back.disabled = false; }
    });
    forward.addEventListener('click', async () => {
      forward.disabled = true;
      try { await ipcRenderer.invoke('cnseb:navigate-forward'); }
      finally { forward.disabled = false; }
    });
    home.addEventListener('click', async () => {
      home.disabled = true;
      try { await ipcRenderer.invoke('cnseb:navigate-home'); }
      finally { home.disabled = false; }
    });
    statusGroup.append(back, forward, home, check, update, refresh, logout, exit);
    bar.append(brand, statusGroup);

    // Insert a normal-flow application header. It is part of the page layout,
    // not a fixed/floating overlay over examination content.
    const mount = document.body || document.documentElement;
    mount.insertBefore(bar, mount.firstChild);
    Object.assign(bar.style, {
      position: info.kioskRuntime ? 'sticky' : 'relative',
      top: '0', zIndex: '2147483644', minHeight: '64px',
      boxSizing: 'border-box', flex: '0 0 64px'
    });
    function examIsActive() {
      try {
        return !!(typeof AppState !== 'undefined' &&
          (AppState.isExamActive || AppState.isSubmitting ||
           (AppState.examStarted && !AppState.examAutoSubmitted))) ||
          sessionStorage.getItem('examInProgress') === 'true' ||
          document.documentElement.classList.contains('cn-exam-in-progress');
      } catch (_) { return document.documentElement.classList.contains('cn-exam-in-progress'); }
    }
    // In the native exam window, remove browser/app navigation and exit actions.
    // Students use the exam page's own Submit examination workflow; the app shell
    // must not expose a second exit path or floating duplicate submit buttons.
    function syncExamControls() {
      const examShell = !!info.kioskRuntime;
      const active = examIsActive();
      // Only the exam page itself is locked down; sign-in and dashboard pages work like a browser.
      const onExamPage = examShell && /^\/exam(\.html|\/)?$/i.test(window.location.pathname);
      const appActions = [back, forward, home, check, refresh, logout];
      update.style.display = updateReady && !active ? 'inline-flex' : 'none';
      update.disabled = active;
      appActions.forEach(button => {
        // Before an attempt starts, a page that failed to load can be refreshed or left.
        const usable = !onExamPage || (!active && (button === home || button === refresh));
        button.style.display = usable ? 'inline-flex' : 'none';
        button.disabled = !usable;
      });
      // Keep a controlled Exit app action available in the packaged desktop
      // client before an attempt starts; the main process blocks it once active.
      // Keep Exit app visible in the native exam shell. It is disabled while
      // an attempt is active; the successful-submission event closes the app.
      exit.style.display = 'inline-flex';
      exit.disabled = examShell && active;
      exit.title = active ? 'Available after the examination is submitted' : 'Close Campus Nexus Secure Exam Browser';
      versionStatus.style.display = onExamPage ? 'none' : 'inline';
      updateStatus.style.display = onExamPage ? 'none' : 'inline';
      if (examShell) {
        sessionStatus.textContent = active ? 'EXAM ACTIVE · SECURE MODE' : 'SECURE EXAM MODE';
        sessionStatus.style.cssText = 'color:#b9f7d0;font-size:11px;font-weight:700;padding:5px 10px;border:1px solid #287b58;border-radius:999px;background:#103b2d;white-space:nowrap';
        bar.style.minHeight = '42px';
        bar.style.padding = '6px 12px';
      } else {
        bar.style.minHeight = '64px';
        bar.style.padding = '10px 14px';
      }
    }
    syncExamControls();
    const publishExamState = () => { const active = examIsActive(); ipcRenderer.send('cnseb:exam-state', { active }); syncExamControls(); };
    document.addEventListener('cnseb:exam-started', publishExamState);
    document.addEventListener('cnseb:exam-submission-complete', () => {
      publishExamState();
      // Only the exam page's confirmed server-submission event reaches here.
      // The main process independently validates the trusted exam origin.
      if (info.kioskRuntime) {
        ipcRenderer.invoke('cnseb:exam-submission-complete', 'exit-app')
          .then(result => {
            if (!result || !result.ok) console.error('[CN-SEB] App close was not accepted after submission:', result);
          })
          .catch(error => console.error('[CN-SEB] Could not close app after confirmed submission:', error));
      }
    });
    document.addEventListener('cnseb:exam-submission-failed', publishExamState);
    if (info.kioskRuntime) window.setInterval(publishExamState, 500);

    const shade = document.createElement('div');
    Object.assign(shade.style, {
      position: 'fixed', inset: '0', zIndex: '2147483647', display: 'none',
      alignItems: 'center', justifyContent: 'center', padding: '20px',
      background: 'rgba(3,17,31,.58)', backdropFilter: 'blur(3px)'
    });
    const panel = document.createElement('div');
    Object.assign(panel.style, {
      width: 'min(420px,100%)', padding: '25px', borderRadius: '18px',
      background: '#fff', color: '#17344d', boxShadow: '0 24px 80px #0005',
      font: '14px/1.55 Segoe UI,Arial,sans-serif'
    });
    const heading = document.createElement('h2');
    heading.style.cssText = 'margin:0 0 9px;font-size:20px;color:#082f55';
    const message = document.createElement('p');
    message.style.cssText = 'margin:0 0 20px;color:#61788d;font-size:13px';
    const controls = document.createElement('div');
    controls.style.cssText = 'display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap';
    const cancel = makeButton('Cancel', '#eaf1f6');
    cancel.style.color = '#17344d';
    cancel.style.borderColor = '#d8e4ed';
    const confirm = makeButton('Confirm', '#b42318');
    controls.append(cancel, confirm);
    panel.append(heading, message, controls);
    shade.appendChild(panel);
    document.body.appendChild(shade);

    let mode = null;
    let busy = false;
    function openConfirm(nextMode) {
      if (busy) return;
      mode = nextMode;
      heading.textContent = nextMode === 'logout' ? 'Log out of Campus Nexus?' : nextMode === 'submit-exam' ? 'Submit examination and return?' : nextMode === 'submit-close-app' ? 'Submit examination and close the app?' : nextMode === 'exit' ? 'Exit Secure Exam Browser?' : 'Log out of Campus Nexus?';
      message.textContent = nextMode === 'logout'
        ? 'This clears the saved sign-in for this app and closes it. Any unfinished examination will not be submitted.'
        : nextMode === 'submit-exam'
          ? 'Your answers and result will be submitted. Once the server confirms submission, the Secure Exam Browser will close and return you to the desktop.'
          : nextMode === 'submit-close-app'
            ? 'Your answers and result will be submitted first. Only after the server confirms submission will the entire Secure Exam Browser close.'
            : nextMode === 'exit'
              ? 'The app will close and return you to the desktop. Your sign-in will be kept for your next launch.'
              : 'This clears the saved sign-in for this app and closes it.';
      confirm.textContent = nextMode === 'logout' ? 'Log out and close' : nextMode === 'submit-exam' ? 'Submit & exit examination' : nextMode === 'submit-close-app' ? 'Submit & close app' : 'Exit application';
      confirm.style.background = nextMode === 'logout' ? '#a65b12' : '#a92d2d';
      shade.style.display = 'flex';
    }
    cancel.addEventListener('click', () => { if (!busy) shade.style.display = 'none'; });
    shade.addEventListener('click', event => {
      if (event.target === shade && !busy) shade.style.display = 'none';
    });
    logout.addEventListener('click', () => {
      if (examIsActive()) return;
      openConfirm('logout');
    });
    exit.addEventListener('click', () => {
      if (examIsActive()) {
        updateStatus.textContent = 'Submit the examination before closing the Secure Exam Browser.';
        return;
      }
      openConfirm('exit');
    });
    refresh.addEventListener('click', () => {
      const active = typeof examIsActive === 'function' && examIsActive();
      if (active) {
        updateStatus.textContent = 'Refresh is disabled during an active examination. Submit the exam first.';
        return;
      }
      refresh.disabled = true;
      setLabel(refresh, 'Refreshing…');
      window.location.reload();
    });
    confirm.addEventListener('click', async () => {
      if (busy || !mode) return;
      busy = true;
      confirm.disabled = true;
      cancel.disabled = true;
      confirm.textContent = mode === 'logout' ? 'Clearing sign-in…' : (mode === 'submit-exam' || mode === 'submit-close-app') ? 'Submitting examination…' : 'Closing app…';
      message.textContent = mode === 'logout'
        ? 'Your saved app sign-in is being cleared. Please keep this window open.'
        : mode === 'submit-exit'
          ? 'Saving answers, recording your result and closing the examination session. Do not turn off this computer.'
          : 'Campus Nexus Secure Exam Browser is closing.';
      if (mode === 'submit-exam' || mode === 'submit-close-app') {
        try {
          // Both visible exit controls intentionally close the desktop app
          // after confirmed submission. Do not downgrade Exit examination
          // to a return-to-welcome action based only on the dialog mode.
          pendingExitAction = 'exit-app';
          // Confirm the exam page has actually received the request before leaving
          // the student in a permanent "service not ready" / retry state.
          let acknowledged = false;
          const acknowledge = () => { acknowledged = true; };
          document.addEventListener('cnseb:submission-request-accepted', acknowledge, { once: true });
          document.dispatchEvent(new Event('cnseb:request-submit-exam'));
          confirm.textContent = 'Checking exam submission…';
          message.textContent = 'Connecting to the exam submission process. Keep this window open.';
          await new Promise(resolve => setTimeout(resolve, 1200));
          document.removeEventListener('cnseb:submission-request-accepted', acknowledge);
          if (!acknowledged) {
            busy = false;
            confirm.disabled = false;
            cancel.disabled = false;
            confirm.textContent = 'Retry submission';
            message.textContent = 'The exam page did not respond to the submission request. Your exam has not been closed. Reopen the exam page and retry.';
            return;
          }
          confirm.textContent = 'Submission in progress…';
          message.textContent = 'Your answers are being saved and your result is being recorded. The app will close only after successful submission.';
          return;
        } catch (error) {
          busy = false; confirm.disabled = false; cancel.disabled = false;
          confirm.textContent = 'Retry submission';
          message.textContent = error.message || 'Could not start exam submission.';
          return;
        }
      }
      try {
        const action = mode === 'logout' ? 'cnseb:request-logout' : 'cnseb:request-exit';
        const result = await Promise.race([
          ipcRenderer.invoke(action),
          new Promise((_, reject) => setTimeout(() => reject(new Error('The close request timed out. Please try again.')), 10000))
        ]);
        if (!result || !result.ok) throw new Error(result && result.message || 'The app could not complete that request.');
        confirm.textContent = 'Closing…';
      } catch (error) {
        busy = false;
        confirm.disabled = false;
        cancel.disabled = false;
        confirm.textContent = mode === 'logout' ? 'Try logout again' : 'Try exit again';
        message.textContent = error.message || 'The request failed. Please try again.';
      }
    });

    async function checkForUpdates() {
      check.disabled = true;
      setLabel(check, 'Checking…');
      try {
        const result = await ipcRenderer.invoke('cnseb:check-for-updates');
        if (!result || !result.ok) throw new Error(result && result.reason || 'Update check unavailable');
      } catch (error) {
        updateStatus.textContent = error.message || 'Update check failed';
      } finally {
        check.disabled = false;
        setLabel(check, 'Check updates');
      }
    }
    check.addEventListener('click', checkForUpdates);
    update.addEventListener('click', async () => {
      update.disabled = true;
      setLabel(update, 'Restarting…');
      try {
        const result = await ipcRenderer.invoke('cnseb:install-update');
        if (!result || !result.ok) throw new Error(result && result.message || 'The update is not ready yet.');
      } catch (error) {
        update.disabled = false;
        setLabel(update, 'Update and restart');
        updateStatus.textContent = error.message || 'Update could not start';
      }
    });

    const renderUpdateStatus = payload => {
      if (!payload) return;
      const installed = payload.installedVersion || info.appVersion || 'unknown';
      const latest = payload.latestVersion || payload.version || null;
      versionStatus.textContent = 'Installed v' + installed + (latest ? ' · Latest v' + latest : '');
      const checked = payload.lastCheckedAt
        ? new Date(payload.lastCheckedAt).toLocaleString()
        : 'Not checked yet';
      if (payload.state === 'checking') updateStatus.textContent = 'Checking for updates… · Last successful check: ' + checked;
      else if (payload.state === 'downloading') {
        updateStatus.textContent = 'New version ' + (latest || '') + ' found · Downloading…';
        if (!examIsActive()) {
          updateOverlay.style.display = 'flex';
          updateHeading.textContent = 'A new version is available';
          updateDescription.textContent = 'Campus Nexus Secure Exam Browser v' + (latest || '') + ' is downloading automatically. You can install it as soon as the download finishes.';
          updateProgressFill.style.width = '8%';
          updateProgressLabel.textContent = 'Downloading update…';
        }
      } else if (payload.state === 'progress') {
        const percent = Math.max(0, Math.min(100, Number(payload.percent) || 0));
        updateStatus.textContent = 'Downloading update · ' + percent + '%';
        if (!examIsActive()) {
          updateOverlay.style.display = 'flex';
          updateProgressFill.style.width = percent + '%';
          updateProgressLabel.textContent = 'Downloading update · ' + percent + '%';
        }
      } else if (payload.state === 'ready') {
        updateStatus.textContent = 'Update v' + (latest || '') + ' ready to install';
        if (!examIsActive()) {
          updateReady = true;
          updateOverlay.style.display = 'flex';
          updateHeading.textContent = 'Update ready to install';
          updateDescription.textContent = 'Campus Nexus Secure Exam Browser v' + (latest || '') + ' has been downloaded. Select Update app and restart to install it automatically. You can install now before starting your examination.';
          updateProgressFill.style.width = '100%';
          updateProgressLabel.textContent = 'Download complete · Ready to install';
          updateInstall.style.display = 'block';
          updateLater.style.display = 'block';
          update.style.display = 'inline-block';
        }
      } else if (payload.state === 'current') updateStatus.textContent = 'Up to date · Last successful check: ' + checked;
      else if (payload.state === 'error') updateStatus.textContent = (payload.message || 'Update check failed') + ' · Last successful check: ' + checked;
    };
    ipcRenderer.on('cnseb:update-status', (_event, payload = {}) => renderUpdateStatus(payload));
    ipcRenderer.on('cnseb:toolbar-schedule', (_event, payload = {}) => {
      sessionStatus.textContent = payload.state === 'countdown'
        ? 'Exam starts in ' + String(payload.remaining || '')
        : 'Exam is now open';
    });
    renderUpdateStatus(await ipcRenderer.invoke('cnseb:update-state'));
  } catch (error) {
    console.error('[CN-SEB] Could not initialize application controls:', error);
  }
});
