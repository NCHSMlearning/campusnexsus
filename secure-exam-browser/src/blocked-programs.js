'use strict';

// Programs that must be closed before an examination opens. Nothing is force-closed:
// the student is told what to close, so no unsaved work is lost.
const { execFile } = require('node:child_process');
const path = require('node:path');

// Blocked whenever they are running, including in the background near the clock.
const WHEN_RUNNING = {
  anydesk: 'AnyDesk (remote control)',
  teamviewer: 'TeamViewer (remote control)',
  rustdesk: 'RustDesk (remote control)',
  ultraviewer_desktop: 'UltraViewer (remote control)',
  supremo: 'Supremo (remote control)',
  parsecd: 'Parsec (remote control)',
  remoting_host: 'Chrome Remote Desktop (remote control)',
  quickassist: 'Quick Assist (remote control)',
  mstsc: 'Remote Desktop Connection',
  msrdc: 'Remote Desktop',
  whatsapp: 'WhatsApp',
  'whatsapp.root': 'WhatsApp',
  telegram: 'Telegram',
  signal: 'Signal',
  discord: 'Discord',
  slack: 'Slack',
  skype: 'Skype',
  zoom: 'Zoom',
  teams: 'Microsoft Teams',
  'ms-teams': 'Microsoft Teams',
  obs32: 'OBS Studio (screen recording)',
  obs64: 'OBS Studio (screen recording)',
  bdcam: 'Bandicam (screen recording)',
  camtasia: 'Camtasia (screen recording)',
  camtasiastudio: 'Camtasia (screen recording)',
  sharex: 'ShareX (screen capture)'
};

// Blocked only with a window open: Windows keeps some of these idle in the background.
const WHEN_OPEN = {
  chrome: 'Google Chrome',
  msedge: 'Microsoft Edge',
  firefox: 'Firefox',
  opera: 'Opera',
  brave: 'Brave',
  vivaldi: 'Vivaldi',
  snippingtool: 'Snipping Tool',
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  copilot: 'Copilot'
};

function findBlockedPrograms(processes) {
  const found = new Set();
  for (const { name, hasWindow } of processes || []) {
    const key = String(name || '').trim().toLowerCase().replace(/\.exe$/, '');
    if (Object.hasOwn(WHEN_RUNNING, key)) found.add(WHEN_RUNNING[key]);
    else if (hasWindow && Object.hasOwn(WHEN_OPEN, key)) found.add(WHEN_OPEN[key]);
  }
  return [...found].sort((a, b) => a.localeCompare(b));
}

const system32 = (...parts) => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', ...parts);

function run(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 15000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout) => error ? reject(error) : resolve(String(stdout)));
  });
}

// "name","1" rows. tasklist rows carry other values after the name, so they never count as open windows.
function parseRows(csv, hasWindowColumn) {
  return csv.split(/\r?\n/).map(line => line.match(/^"([^"]*)","([^"]*)"/)).filter(Boolean)
    .map(match => ({ name: match[1], hasWindow: hasWindowColumn && match[2] === '1' }));
}

async function listProcesses() {
  try {
    const command = "Get-Process | ForEach-Object { '\"{0}\",\"{1}\"' -f $_.ProcessName, [int]($_.MainWindowHandle -ne 0) }";
    return parseRows(await run(system32('WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', command]), true);
  } catch (error) {
    console.warn('[CN-SEB] Window check unavailable, using the process list:', error.message);
    return parseRows(await run(system32('tasklist.exe'), ['/FO', 'CSV', '/NH']), false);
  }
}

// Resolves true when the exam may open, false when the student cancels.
async function waitUntilProgramsClosed(askToClose, list = listProcesses) {
  for (;;) {
    let found;
    try {
      found = findBlockedPrograms(await list());
    } catch (error) {
      // A computer that cannot list its programs must not lock a student out of an exam.
      console.warn('[CN-SEB] Program check unavailable:', error.message);
      return true;
    }
    if (!found.length) return true;
    if (!(await askToClose(found))) return false;
  }
}

module.exports = { findBlockedPrograms, listProcesses, parseRows, waitUntilProgramsClosed };
