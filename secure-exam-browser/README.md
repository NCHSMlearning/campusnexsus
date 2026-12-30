# Campus Nexus Secure Exam Browser (CN-SEB)\n\n**Current platform focus: Windows desktop.** Android lockdown is outside this release scope. The browser launch fallback remains available only when institution policy explicitly allows it.

Windows desktop client for the existing Campus Nexus examination web application.

## Build outputs

The repository includes a Windows GitHub Actions workflow at `.github/workflows/build-cnseb.yml`. Every push that changes this folder (or the workflow itself), plus manual dispatches, builds and publishes:

- Versioned Windows NSIS installer
- Versioned Windows portable executable
- Stable-name installer and portable executable
- NSIS blockmap and `latest.yml` update manifest

The workflow verifies that every required asset is present on the `cnseb-latest` GitHub Release before marking that release as the latest. Download the current installer or portable executable from the [CN-SEB latest release](https://github.com/NCHSMlearning/campusnexsus/releases/tag/cnseb-latest). A successful Actions run and verified release assets—not merely a pushed source version—are the completion criteria.

## Modes

- **Fullscreen monitored mode (development only)**: launches borderless in fullscreen kiosk presentation, limits navigation/popups and exposes a minimal device-information bridge. Run `npm start` for this development mode; it remains fullscreen.
- **Desktop app kiosk presentation (default for packaged Windows builds)**: runs the exam in a fullscreen, borderless, always-on-top window; blocks common browser/navigation, refresh, print, clipboard, developer-tools and window-management shortcuts inside the app; and blocks ordinary close/minimize requests. This is app-level enforcement, not proof of Windows device management or complete operating-system lockdown.\n- **Institution-managed Windows lockdown**: requires a separately provisioned Windows Assigned Access / Shell Launcher account and WDAC/AppLocker policy. The app does not install or verify those policies.

## Requirements

- Windows 10/11 (64-bit recommended)
- Node.js 22+ and npm (for local development/build)
- Network access to `https://campusnexus.co.ke`
- Camera/microphone permission for proctored examinations

## Run locally

```powershell
cd secure-exam-browser
npm install
npm start
```

Strict kiosk preview:

```powershell
npm run start:strict
```


Build both Windows outputs locally:

```powershell
npm run dist:all
```

The generated files are placed in `secure-exam-browser/dist/`.

## BYOD SEB-style baseline (v1.4.4)

The desktop client now applies additional in-app safeguards during a packaged exam session: it blocks more delivered Windows shell shortcuts (including Ctrl+Esc and Ctrl+Shift+Esc), closes DevTools if opened, rejects file downloads from the active exam session, disables page zoom, and reasserts the fullscreen kiosk presentation when the exam window regains focus. Focus changes and blocked download/shortcut attempts are forwarded as security events. Ordinary unmodified typing and normal form-field Tab navigation remain available.

This is a **best-effort BYOD baseline**, not full Safe Exam Browser OS lockdown. Windows may consume reserved shortcuts before Electron receives them; Ctrl+Alt+Delete, Task Manager from the secure attention screen, external OS switching paths and force-closing the process cannot be reliably disabled by this unprivileged app. The app does not kill processes, change registry policies, replace the Windows shell, or disable security/accessibility software. Do not represent client telemetry as proof that a student could not leave the exam.

## Security boundary

The secure client now blocks a broad set of keyboard shortcuts at both the Electron input layer and the exam-page capture layer. Ordinary typing in answer fields remains enabled. A normal Windows desktop app still cannot reliably suppress OS-reserved combinations such as Ctrl+Alt+Delete, the Windows security screen, or every Windows-key/Alt+Tab path. Those controls belong to Windows device-management policy.

For institution-owned devices, deploy strict mode only alongside a managed Windows kiosk account and Windows Assigned Access / Shell Launcher configuration. Use App Control for Business (WDAC) or AppLocker to allow-list the approved exam client and required Windows components. Pilot policies on dedicated test devices first; never apply them to personal or staff computers. Maintain an invigilator/admin recovery account and documented exit/recovery process.

The exam page keeps attempt-scoped drafts in browser storage and, in the packaged Windows app, mirrors them to an OS-encrypted local vault using Electron safeStorage. The vault is bound to exam, student and attempt IDs, restored before server draft reconciliation, and cleared after confirmed submission. Server-side, session-validated drafts remain authoritative; the final grading/submission RPC remains authoritative. Display and application-focus changes are forwarded as proctoring events. The current client does **not** install or verify Windows policies, kill processes, disable security tools, or modify the registry. It must not be described as tamper-proof. A fullscreen/kiosk response from Electron is only an app-runtime fact. It does not prove the device is institution-owned, enrolled, or compliant.

## Integration contract

The student examination cards now route the Open Exam action through `/secure-exam-browser.html`. That page explains the Windows app download and launches the installed client with the `campusnexus-seb://` protocol. The app accepts only HTTPS exam URLs on `campusnexus.co.ke/exam.html`, then opens the existing exam engine so institution detection, Supabase authentication and submission remain authoritative. Students may use the browser fallback only where their institution permits it. A small on-screen badge identifies the CN-SEB mode. The preload bridge exposes only:

- `CNSEB.getDeviceInfo()`
- `CNSEB.requestExit()` and `CNSEB.requestLogout()`
- `CNSEB.onSecurityEvent(callback)` for display and application focus events
- `CNSEB.onExitBlocked(callback)`

No Supabase service-role key or privileged secret belongs in this desktop client. Device registration, exam launch authorization and audit events must be validated by trusted server-side code. The client-reported mode is informational and must not be treated as proof of device compliance. `getDeviceInfo()` explicitly reports `deviceTrust: unverified`; only a future server-side enrollment and attestation flow may issue a managed-device trust classification.

## Device enrollment and exam-session binding (v1.2.2)

- Each desktop installation creates a persistent random installation identifier in the app's user-data directory. It is an installation identifier, not hardware attestation or proof of device ownership.
- The signed-in student portal issues a one-time, 60-second handoff. The desktop app redeems it and submits the installation identifier; the server stores only a SHA-256-derived device hash.
- New computers enter `pending` status. An institution administrator or primary platform super administrator must approve the registration before it can claim a secure examination session.
- The server validates the active student, published and approved exam, institution match, device approval, attempt ownership and attempt state when binding the exam session.
- Session heartbeats are bound to the registered device and session token. Browser fallback retains the existing browser session path; CN-SEB cannot silently fall back to an unregistered device.
- Existing legacy device records are marked `legacy_unverified` and are not silently trusted as approved CN-SEB installations.

## Before institutional deployment

1. Add an institution-controlled managed-device policy deployment package and tested recovery workflow.
2. Test camera permissions, written-answer autosave, timer warnings, automatic submission, offline/network loss, crashes and forced restarts.
3. Code-sign the Windows installer before distributing it.
4. Pilot with invigilators and institution IT on dedicated test devices before live examinations.

## Active-examination safeguards

While a verified exam URL is active, the Electron main process refuses app-exit, logout and update-install IPC requests. The corresponding toolbar controls are hidden during kiosk mode as a usability measure; the main-process checks are the security boundary. Updates may download in the background, but installation must wait until the exam page has left active exam mode. This protects against accidental interruption through the app controls; it does not replace Windows device-management policy or server-side exam-session enforcement.

## Automatic updates

Installed Windows (NSIS) builds check the GitHub Releases feed immediately on every startup, again every hour while running, and when the student selects **Check updates**. Updates download in the background and are installed only when the student chooses **Update and restart** or closes the application; the app does not force a restart during an active examination. The release workflow publishes `latest.yml`, the versioned NSIS installer referenced by that manifest, and its blockmap files. The stable-name installer is provided for first-time installation.

The portable executable is provided as a convenience build; automatic installation/update behavior is intended for the installed NSIS version. The in-app Campus Nexus control header is part of the normal page layout, not a floating overlay.


Release pipeline trigger: CN-SEB 1.4.6 updater regression verification.

## Programs that must be closed

From 1.4.8 the packaged Windows app asks the student to close remote-control tools, chat and call apps, screen recorders and other browser windows before an exam opens. Nothing is force-closed, and the check runs only when the exam opens. The list is in `src/blocked-programs.js`.
