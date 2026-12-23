'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('CNSEB', Object.freeze({
  // This bridge exists only inside the desktop app; main.js enforces native kiosk mode.
  isKiosk: () => ipcRenderer.sendSync('cnseb:is-kiosk'),
  getDeviceInfo: () => ipcRenderer.invoke('cnseb:device-info'),
  redeemAuthHandoff: () => ipcRenderer.invoke('cnseb:redeem-auth-handoff'),
  activateWithKey: code => ipcRenderer.invoke('cnseb:activate-with-key', code),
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

    function makeButton(label, background) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      Object.assign(button.style, {
        minHeight: '34px', padding: '7px 12px', border: '1px solid #6c879b',
        borderRadius: '8px', background, color: '#fff',
        font: '700 11px Segoe UI,Arial,sans-serif', cursor: 'pointer',
        whiteSpace: 'nowrap'
      });
      return button;
    }
    const check = makeButton('Check updates', '#14506a');
    const update = makeButton('Update and restart', '#087f64');
    update.style.display = 'none';
    const logout = makeButton('Log out', '#8b5319');
    const exit = makeButton('Exit app', '#8f3030');
    // Keep the application controls visible in kiosk mode as well. Actions
    // that could interrupt an active attempt are guarded below and in main.js.
    const back = makeButton('Back', '#14506a');
    back.id = 'cnseb-back';
    back.title = 'Go to the previous Campus Nexus page';
    const forward = makeButton('Forward', '#14506a');
    forward.id = 'cnseb-forward';
    forward.title = 'Go to the next Campus Nexus page';
    const home = makeButton('Welcome', '#14506a');
    home.id = 'cnseb-home';
    home.title = 'Return to the Secure Exam Browser welcome screen';
    const refresh = makeButton('Refresh', '#176b85');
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
    if (info.kioskRuntime) {
      const exitExamButton = makeButton('Exit examination', '#9b3b32');
      exitExamButton.id = 'cnseb-exam-exit';
      exitExamButton.setAttribute('aria-label', 'Submit examination and return to secure browser');
      const exitAppButton = makeButton('Exit app', '#742b2b');
      exitAppButton.id = 'cnseb-app-exit';
      exitAppButton.setAttribute('aria-label', 'Submit examination and close Secure Exam Browser');
      [exitExamButton, exitAppButton].forEach(button => {
        button.style.display = 'none';
        Object.assign(button.style, {
          position: 'fixed', bottom: '14px', zIndex: '2147483646',
          minHeight: '38px', padding: '8px 14px', borderRadius: '10px',
          boxShadow: '0 4px 18px rgba(0,0,0,.28)', opacity: '.96'
        });
        document.body.appendChild(button);
      });
      exitExamButton.style.right = '160px';
      exitAppButton.style.right = '18px';
      let pendingExitAction = 'exit-app';
      function syncExamControls() {
        const active = examIsActive();
        exitExamButton.style.display = active ? 'inline-flex' : 'none';
        exitAppButton.style.display = active ? 'inline-flex' : 'none';
        [back, forward, home, refresh].forEach(button => {
          button.disabled = active;
          button.style.opacity = active ? '.48' : '1';
        });
        refresh.style.opacity = active ? '.48' : '1';
        refresh.title = active ? 'Refresh is disabled during an active examination to protect unsaved answers' : 'Refresh this page';
        logout.disabled = active;
        logout.style.opacity = active ? '.48' : '1';
        update.disabled = active;
        update.style.opacity = active ? '.48' : '1';
        exit.textContent = active ? 'Submit & exit' : 'Exit app';
      }
      document.addEventListener('cnseb:exam-started', syncExamControls);
      document.addEventListener('cnseb:exam-submission-complete', syncExamControls);
      document.addEventListener('cnseb:exam-submission-failed', syncExamControls);
      window.setInterval(syncExamControls, 500);
      syncExamControls();
      function requestSafeExit() {
        // This toolbar exists only in the trusted native exam window. Always
        // use the exam-aware handshake; the main process rejects ordinary
        // request-exit while examMode is true, even if isolated-world state
        // cannot see the page's AppState.
        pendingExitAction = 'exit-app';
        openConfirm('submit-close-app');
      }
      exitExamButton.addEventListener('click', requestSafeExit);
      exitAppButton.addEventListener('click', requestSafeExit);
      document.addEventListener('cnseb:exam-submission-complete', async () => {
        [exitExamButton, exitAppButton].forEach(button => {
          button.textContent = 'Submission saved · Finishing…';
          button.disabled = true;
        });
        try {
          const result = await ipcRenderer.invoke('cnseb:exam-submission-complete', pendingExitAction);
          if (!result || !result.ok) throw new Error('The app could not complete the selected exit action.');
        } catch (error) {
          console.error('[CN-SEB] Could not finish after submission:', error);
          document.dispatchEvent(new Event('cnseb:exam-submission-failed'));
        }
      });
      document.addEventListener('cnseb:exam-submission-failed', () => {
        busy = false;
        [exitExamButton, exitAppButton].forEach((button, index) => {
          button.disabled = false;
          button.textContent = index === 0 ? 'Exit examination' : 'Exit app';
        });
        message.textContent = 'Submission was not confirmed by the server. Your exam remains open and your saved answers are preserved. Check the connection, then retry. The app will not close until submission is confirmed.';
        confirm.disabled = false;
        cancel.disabled = false;
        confirm.textContent = 'Retry submission';
      });
    }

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
      const active = examIsActive();
      openConfirm(active ? 'submit-close-app' : 'exit');
    });
    refresh.addEventListener('click', () => {
      const active = typeof examIsActive === 'function' && examIsActive();
      if (active) {
        updateStatus.textContent = 'Refresh is disabled during an active examination. Submit the exam first.';
        return;
      }
      refresh.disabled = true;
      refresh.textContent = 'Refreshing…';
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
      check.textContent = 'Checking…';
      try {
        const result = await ipcRenderer.invoke('cnseb:check-for-updates');
        if (!result || !result.ok) throw new Error(result && result.reason || 'Update check unavailable');
      } catch (error) {
        updateStatus.textContent = error.message || 'Update check failed';
      } finally {
        check.disabled = false;
        check.textContent = 'Check updates';
      }
    }
    check.addEventListener('click', checkForUpdates);
    update.addEventListener('click', async () => {
      update.disabled = true;
      update.textContent = 'Restarting…';
      try {
        const result = await ipcRenderer.invoke('cnseb:install-update');
        if (!result || !result.ok) throw new Error(result && result.message || 'The update is not ready yet.');
      } catch (error) {
        update.disabled = false;
        update.textContent = 'Update and restart';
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
        if (!info.kioskRuntime) {
          updateOverlay.style.display = 'flex';
          updateHeading.textContent = 'A new version is available';
          updateDescription.textContent = 'Campus Nexus Secure Exam Browser v' + (latest || '') + ' is downloading automatically. You can install it as soon as the download finishes.';
          updateProgressFill.style.width = '8%';
          updateProgressLabel.textContent = 'Downloading update…';
        }
      } else if (payload.state === 'progress') {
        const percent = Math.max(0, Math.min(100, Number(payload.percent) || 0));
        updateStatus.textContent = 'Downloading update · ' + percent + '%';
        if (!info.kioskRuntime) {
          updateOverlay.style.display = 'flex';
          updateProgressFill.style.width = percent + '%';
          updateProgressLabel.textContent = 'Downloading update · ' + percent + '%';
        }
      } else if (payload.state === 'ready') {
        updateStatus.textContent = 'Update v' + (latest || '') + ' ready to install';
        if (!info.kioskRuntime) {
          updateReady = true;
          updateOverlay.style.display = 'flex';
          updateHeading.textContent = 'Update ready to install';
          updateDescription.textContent = 'Campus Nexus Secure Exam Browser v' + (latest || '') + ' has been downloaded. Select Update app and restart to install it automatically.';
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
