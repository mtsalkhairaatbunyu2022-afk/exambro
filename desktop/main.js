const { app, BrowserWindow, Menu, Notification, clipboard, ipcMain, net, screen, session, shell } = require('electron');
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  ANTI_COPY_CSS,
  normalizeExamUrl,
  shouldRequireExitPassword,
  verifyExamExitInput,
  updateExitPassword,
  verifyProctorPassword,
  isBlockedNavigationUrl,
  isBlockedExamShortcut,
  findBlockedDesktopProcesses,
  findBluetoothAudioDevices,
  getAntiCopyScript,
  getFormExtractorScript
} = require('./src/exam-security');
const {
  CLOUDFLARE_UPDATE_URL,
  loadLocalBuildMeta,
  evaluateUpdateResponse,
  getCandidateExePaths,
  commitDownloadedExe
} = require('./src/updater');
const {
  sanitizeTtsText,
  isValidWavBuffer,
  isValidMp3Buffer,
  getOnlineTtsUrls,
  encodePowerShellCommand,
  buildWindowsTtsPowerShellScript
} = require('./src/tts-helper');

// Ensure Web Speech API & Web Audio alerts work during focus-loss violations without user click
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (process.platform === 'win32') {
  app.setAppUserModelId('id.sch.mtsalkhairaatbunyu.exambro.desktop');
}

let mainWindow = null;
let clipboardSweepTimer = null;
let examWatchdogTimer = null;
let isWatchdogRunning = false;
let activeTtsProcess = null;
let cachedWindowsIdVoiceAvailable = null;
const ttsAudioCache = new Map();

function detectSuspiciousDesktopProcesses() {
  if (process.platform !== 'win32') {
    return Promise.resolve([]);
  }
  return new Promise((resolve) => {
    try {
      execFile(
        'tasklist',
        ['/FO', 'CSV', '/NH'],
        { timeout: 1500, windowsHide: true, maxBuffer: 1024 * 1024 },
        (err, stdout) => {
          if (err || !stdout) {
            resolve([]);
            return;
          }
          resolve(findBlockedDesktopProcesses(stdout));
        }
      );
    } catch (_) {
      resolve([]);
    }
  });
}

function detectBluetoothAudioDevices() {
  if (process.platform !== 'win32') {
    return Promise.resolve([]);
  }
  return new Promise((resolve) => {
    try {
      const psExe = fs.existsSync(getPowershellExePath()) ? getPowershellExePath() : 'powershell.exe';
      const psCmd =
        "Get-PnpDevice -Class AudioEndpoint,Bluetooth,MEDIA -Status OK -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Class)|$($_.Service)|$($_.FriendlyName)\" }";
      execFile(
        psExe,
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', psCmd],
        { timeout: 4500, windowsHide: true, maxBuffer: 1024 * 1024 },
        (err, stdout) => {
          if (err || !stdout) {
            resolve([]);
            return;
          }
          resolve(findBluetoothAudioDevices(stdout));
        }
      );
    } catch (_) {
      resolve([]);
    }
  });
}

const examState = {
  active: false,
  allowQuit: false,
  url: '',
  hasRenderedExamForm: false,
  hasFilledFormData: false,
  capturedFormPassword: '',
  studentName: '',
  violationCount: 0,
  lastViolationAt: 0
};

function getConfigPath() {
  return path.join(app.getPath('userData'), 'exambro-config.json');
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      exitPasswordEnabled:
        typeof parsed.exitPasswordEnabled === 'boolean' ? parsed.exitPasswordEnabled : true,
      exitPasswordHash:
        typeof parsed.exitPasswordHash === 'string' && parsed.exitPasswordHash.length > 0
          ? parsed.exitPasswordHash
          : null
    };
  } catch (_) {
    return { exitPasswordEnabled: true, exitPasswordHash: null };
  }
}

function saveConfig(cfg) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify(cfg, null, 2), 'utf8');
  } catch (_) {}
}

function triggerViolation(reason) {
  if (!examState.active || !mainWindow || mainWindow.isDestroyed()) return;
  const now = Date.now();
  if (now - examState.lastViolationAt < 1200) return;

  examState.lastViolationAt = now;
  examState.violationCount += 1;

  try {
    clipboard.clear();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    mainWindow.setKiosk(true);
    mainWindow.setFullScreen(true);
    mainWindow.focus();
  } catch (_) {}

  mainWindow.webContents.send('exam:violation', {
    count: examState.violationCount,
    reason
  });
}

function applyKioskLock(enabled) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (enabled) {
    Menu.setApplicationMenu(null);
    mainWindow.setMenuBarVisibility(false);
    mainWindow.setContentProtection(true);
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    mainWindow.setKiosk(true);
    mainWindow.setFullScreen(true);
    mainWindow.focus();
    try {
      clipboard.clear();
    } catch (_) {}
    if (!clipboardSweepTimer) {
      clipboardSweepTimer = setInterval(() => {
        if (examState.active) {
          try {
            if (clipboard.availableFormats().length > 0) {
              clipboard.clear();
            }
          } catch (_) {}
        }
      }, 2000);
    }
    if (!examWatchdogTimer) {
      examWatchdogTimer = setInterval(async () => {
        if (!examState.active || isWatchdogRunning) return;
        isWatchdogRunning = true;
        try {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.setAlwaysOnTop(true, 'screen-saver');
            mainWindow.moveTop();
          }
          const displays = screen.getAllDisplays();
          if (displays.length > 1) {
            triggerViolation(`Terdeteksi ${displays.length} monitor / proyeksi layar aktif saat ujian!`);
            return;
          }
          const [blockedProcs, btDevices] = await Promise.all([
            detectSuspiciousDesktopProcesses(),
            detectBluetoothAudioDevices()
          ]);
          if (examState.active && blockedProcs.length > 0) {
            triggerViolation(`Terdeteksi aplikasi terlarang aktif: ${blockedProcs.join(', ')}`);
          } else if (examState.active && btDevices.length > 0) {
            triggerViolation(`Terdeteksi Headset / Audio Bluetooth terhubung (${btDevices.join(', ')})! Matikan Bluetooth agar suara peringatan terdengar.`);
          }
        } catch (_) {
        } finally {
          isWatchdogRunning = false;
        }
      }, 5000);
    }
  } else {
    if (clipboardSweepTimer) {
      clearInterval(clipboardSweepTimer);
      clipboardSweepTimer = null;
    }
    if (examWatchdogTimer) {
      clearInterval(examWatchdogTimer);
      examWatchdogTimer = null;
    }
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setKiosk(false);
    mainWindow.setFullScreen(false);
    mainWindow.setContentProtection(false);
  }
}

function createMainWindow() {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 820,
    minHeight: 600,
    title: 'Exambro MTs Al Khairaat Bunyu',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#04222D',
    autoHideMenuBar: true,
    contentProtection: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      backgroundThrottling: false,
      devTools: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (examState.active && isBlockedExamShortcut(input)) {
      event.preventDefault();
      if (String(input.key || '').toLowerCase() === 'printscreen') {
        triggerViolation('Terdeteksi percobaan tangkapan layar (PrintScreen)');
      }
    }
  });

  mainWindow.webContents.on('context-menu', (_event, params) => {
    if (examState.active || !params.isEditable) return;

    let hasClipboardText = false;
    try {
      hasClipboardText = clipboard.readText().length > 0;
    } catch (_) {}

    const editFlags = params.editFlags || {};
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Potong (Cut)',
        enabled: Boolean(editFlags.canCut),
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.cut();
          }
        }
      },
      {
        label: 'Salin (Copy)',
        enabled: Boolean(editFlags.canCopy),
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.copy();
          }
        }
      },
      {
        label: 'Tempel (Paste)',
        enabled: Boolean(editFlags.canPaste || hasClipboardText),
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.paste();
          }
        }
      },
      { type: 'separator' },
      {
        label: 'Pilih Semua (Select All)',
        enabled: Boolean(editFlags.canSelectAll),
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.selectAll();
          }
        }
      }
    ]);

    contextMenu.popup({ window: mainWindow });
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  mainWindow.on('blur', () => {
    if (examState.active) {
      triggerViolation('Keluar dari jendela ujian atau beralih aplikasi (Alt+Tab / Windows Key)');
    }
  });

  mainWindow.on('minimize', (event) => {
    if (examState.active) {
      event.preventDefault();
      triggerViolation('Mencoba meminimalkan jendela ujian');
    }
  });

  mainWindow.on('hide', () => {
    if (examState.active) {
      mainWindow.show();
      triggerViolation('Mencoba menyembunyikan jendela ujian');
    }
  });

  mainWindow.on('leave-full-screen', () => {
    if (examState.active) {
      triggerViolation('Mencoba keluar dari mode layar penuh ujian');
    }
  });

  mainWindow.on('close', (event) => {
    if (examState.active && !examState.allowQuit) {
      event.preventDefault();
      mainWindow.webContents.send('exam:request-exit-dialog');
    }
  });
}

app.on('web-contents-created', (_, contents) => {
  if (contents.getType() !== 'webview') return;

  contents.setWindowOpenHandler(() => ({ action: 'deny' }));

  contents.on('context-menu', (event) => {
    event.preventDefault();
  });

  contents.on('before-input-event', (event, input) => {
    if (isBlockedExamShortcut(input)) {
      event.preventDefault();
      if (String(input.key || '').toLowerCase() === 'printscreen') {
        triggerViolation('Terdeteksi percobaan tangkapan layar (PrintScreen)');
      }
    }
  });

  contents.on('will-navigate', (event, targetUrl) => {
    const cur = contents.getURL();
    if (isBlockedNavigationUrl(targetUrl, cur, examState.hasRenderedExamForm)) {
      event.preventDefault();
    }
  });

  contents.on('will-redirect', (event, targetUrl) => {
    const cur = contents.getURL();
    if (isBlockedNavigationUrl(targetUrl, cur, examState.hasRenderedExamForm)) {
      event.preventDefault();
    }
  });

  let lastInjectUrl = '';
  let lastInjectAt = 0;

  const injectAll = (eventName, isMainFrame = true) => {
    if (eventName === 'did-frame-finish-load' && !isMainFrame) {
      return;
    }
    const currentUrl = String(contents.getURL() || '');
    if (!currentUrl || currentUrl === 'about:blank') {
      return;
    }
    const now = Date.now();
    if (currentUrl === lastInjectUrl && now - lastInjectAt < 800 && eventName !== 'dom-ready') {
      return;
    }
    lastInjectUrl = currentUrl;
    lastInjectAt = now;

    const lowerUrl = currentUrl.toLowerCase();
    if (lowerUrl.includes('docs.google.com/forms')) {
      examState.hasRenderedExamForm = true;
    }
    if (lowerUrl.includes('/formresponse')) {
      examState.hasFilledFormData = true;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('exam:meta', {
          studentName: examState.studentName,
          hasCapturedFormPassword: examState.capturedFormPassword.length > 0,
          hasFilledFormData: examState.hasFilledFormData
        });
      }
    }
    contents.insertCSS(ANTI_COPY_CSS).catch(() => {});
    contents.executeJavaScript(getAntiCopyScript()).catch(() => {});
    contents.executeJavaScript(getFormExtractorScript()).catch(() => {});
  };

  contents.on('dom-ready', () => injectAll('dom-ready', true));
  contents.on('did-finish-load', () => injectAll('did-finish-load', true));
  contents.on('did-frame-finish-load', (_ev, isMainFrame) => injectAll('did-frame-finish-load', isMainFrame));
  contents.on('did-navigate-in-page', () => injectAll('did-navigate-in-page', true));

  contents.on('unresponsive', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('exam:webview-status', { status: 'unresponsive' });
    }
  });

  contents.on('responsive', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('exam:webview-status', { status: 'responsive' });
    }
  });

  contents.on('render-process-gone', (_ev, details) => {
    if (details && details.reason === 'clean-exit') return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('exam:webview-status', {
        status: 'crashed',
        reason: details ? details.reason : 'unknown'
      });
    }
  });

  contents.on('console-message', (_ev, _level, message) => {
    if (typeof message !== 'string' || !message.startsWith('__EXAMBRO_META__:')) return;
    try {
      const payload = JSON.parse(message.slice('__EXAMBRO_META__:'.length));
      if (!payload || typeof payload.value !== 'string') return;
      const trimmed = payload.value.trim();
      if (!trimmed) return;

      if (payload.type === 'formPassword') {
        examState.capturedFormPassword = trimmed;
        examState.hasFilledFormData = true;
      } else if (payload.type === 'studentName') {
        examState.studentName = trimmed;
        examState.hasFilledFormData = true;
      } else if (payload.type === 'formFilled') {
        examState.hasFilledFormData = true;
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('exam:meta', {
          studentName: examState.studentName,
          hasCapturedFormPassword: examState.capturedFormPassword.length > 0,
          hasFilledFormData: examState.hasFilledFormData
        });
      }
    } catch (_) {}
  });
});

async function checkCurrentDesktopSecurity() {
  const blockingReasons = [];
  const displays = screen.getAllDisplays();
  if (displays.length > 1) {
    blockingReasons.push({
      title: `Terdeteksi ${displays.length} Monitor / Proyektor Aktif`,
      fix: 'Cabut kabel monitor eksternal atau proyektor tambahan, atau tekan tombol Windows + P lalu pilih opsi "PC screen only".'
    });
  }

  const [blockedProcs, btDevices] = await Promise.all([
    detectSuspiciousDesktopProcesses(),
    detectBluetoothAudioDevices()
  ]);

  if (blockedProcs.length > 0) {
    blockingReasons.push({
      title: `Aplikasi Terlarang Terdeteksi Aktif: ${blockedProcs.join(', ')}`,
      fix: 'Tutup aplikasi AI (ChatGPT/Copilot/Claude), remote desktop (AnyDesk/TeamViewer/scrcpy), atau perekam layar tersebut dari Taskbar atau Task Manager.'
    });
  }

  if (btDevices.length > 0) {
    blockingReasons.push({
      title: `Perangkat Audio / Headset Terhubung (${btDevices.join(', ')})`,
      fix: 'Putuskan koneksi Bluetooth dan cabut earphone/headset kabel/dummy jack agar suara peringatan pengawas terdengar jelas di speaker laptop/komputer.'
    });
  }

  if (blockingReasons.length > 0) {
    return {
      ok: false,
      securityBlocked: true,
      reasons: blockingReasons,
      error: blockingReasons.map((r, i) => `${i + 1}. ${r.title} → Solusi: ${r.fix}`).join('\n')
    };
  }

  return {
    ok: true,
    securityBlocked: false,
    reasons: []
  };
}

ipcMain.handle('security:check-pre-exam', async () => checkCurrentDesktopSecurity());

ipcMain.handle('exam:normalize-url', async (_, rawUrl) => normalizeExamUrl(rawUrl));

ipcMain.handle('exam:start', async (_, rawUrl) => {
  const checked = normalizeExamUrl(rawUrl);
  if (!checked.valid) {
    return { ok: false, error: checked.error };
  }

  const secCheck = await checkCurrentDesktopSecurity();
  if (!secCheck.ok) {
    return secCheck;
  }

  examState.active = true;
  examState.url = checked.url;
  examState.hasRenderedExamForm = false;
  examState.hasFilledFormData = false;
  examState.capturedFormPassword = '';
  examState.studentName = '';
  examState.violationCount = 0;
  examState.lastViolationAt = 0;

  applyKioskLock(true);
  return { ok: true, url: checked.url };
});

ipcMain.handle('exam:verify-exit', async (_, passwordInput) => {
  const cfg = loadConfig();
  const allowed = verifyExamExitInput({
    input: passwordInput,
    capturedFormPassword: examState.capturedFormPassword,
    isExitPasswordEnabled: cfg.exitPasswordEnabled,
    hasFilledFormData: examState.hasFilledFormData,
    savedHash: cfg.exitPasswordHash
  });

  if (!allowed) {
    return {
      ok: false,
      usesFormPassword: examState.capturedFormPassword.length > 0
    };
  }

  examState.active = false;
  examState.hasRenderedExamForm = false;
  examState.hasFilledFormData = false;
  examState.capturedFormPassword = '';
  examState.studentName = '';
  applyKioskLock(false);

  return { ok: true };
});

ipcMain.handle('security:get-config', async () => {
  const cfg = loadConfig();
  return {
    exitPasswordEnabled: cfg.exitPasswordEnabled,
    hasCustomPassword: Boolean(cfg.exitPasswordHash),
    hasCapturedFormPassword: examState.capturedFormPassword.length > 0,
    hasFilledFormData: examState.hasFilledFormData,
    shouldRequireExitPassword: shouldRequireExitPassword({
      isExitPasswordEnabled: cfg.exitPasswordEnabled,
      hasFilledFormData: examState.hasFilledFormData,
      capturedFormPassword: examState.capturedFormPassword
    })
  };
});

ipcMain.handle('security:set-enabled', async (_, { currentPassword, enabled }) => {
  const cfg = loadConfig();
  if (!verifyProctorPassword(currentPassword, cfg.exitPasswordHash)) {
    return { ok: false, reason: 'WRONG_CURRENT' };
  }
  const updated = { ...cfg, exitPasswordEnabled: Boolean(enabled) };
  saveConfig(updated);
  return { ok: true, exitPasswordEnabled: updated.exitPasswordEnabled };
});

ipcMain.handle('security:update-password', async (_, { currentPassword, newPassword, confirmPassword }) => {
  const cfg = loadConfig();
  const res = updateExitPassword({
    currentPassword,
    newPassword,
    confirmPassword,
    savedHash: cfg.exitPasswordHash
  });
  if (!res.ok) return res;
  saveConfig({ exitPasswordEnabled: true, exitPasswordHash: res.hash });
  return { ok: true };
});

ipcMain.handle('clipboard:read', async () => clipboard.readText());
ipcMain.handle('clipboard:clear', async () => {
  clipboard.clear();
  return true;
});

ipcMain.handle('system:check-info', async () => {
  const [displays, blockedProcesses, bluetoothAudioDevices] = await Promise.all([
    Promise.resolve(screen.getAllDisplays()),
    detectSuspiciousDesktopProcesses(),
    detectBluetoothAudioDevices()
  ]);
  return {
    platform: process.platform,
    arch: process.arch,
    release: os.release(),
    displayCount: displays.length,
    blockedProcesses,
    bluetoothAudioDevices,
    kioskSupported: true,
    contentProtectionSupported: process.platform === 'win32' || process.platform === 'darwin'
  };
});

function getPowershellExePath() {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  return path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

function runWindowsSpeechSynth(text, wavPath, preferIndonesianOnly) {
  return new Promise((resolve) => {
    let settled = false;
    let timeoutTimer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timeoutTimer) clearTimeout(timeoutTimer);
      resolve(result);
    };

    try {
      const psScript = buildWindowsTtsPowerShellScript({
        preferIndonesianOnly: Boolean(preferIndonesianOnly),
        outputToWav: Boolean(wavPath)
      });
      const encodedCmd = encodePowerShellCommand(psScript);
      const psExe = fs.existsSync(getPowershellExePath()) ? getPowershellExePath() : 'powershell.exe';
      const child = spawn(
        psExe,
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-WindowStyle',
          'Hidden',
          '-EncodedCommand',
          encodedCmd
        ],
        {
          env: {
            ...process.env,
            EXAMBRO_TTS_TEXT: text,
            EXAMBRO_TTS_WAV: wavPath || ''
          },
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'ignore']
        }
      );

      let stdoutText = '';
      if (child.stdout) {
        child.stdout.on('data', (chunk) => {
          if (stdoutText.length < 256) {
            stdoutText += chunk.toString('utf8');
          }
        });
      }

      const maxWaitMs = wavPath ? 6500 : 10000;
      timeoutTimer = setTimeout(() => {
        try {
          child.kill();
        } catch (_) {}
        if (activeTtsProcess === child) activeTtsProcess = null;
        finish({ ok: false, code: -1, timedOut: true, isMale: false });
      }, maxWaitMs);

      activeTtsProcess = child;
      child.on('error', () => {
        if (activeTtsProcess === child) activeTtsProcess = null;
        finish({ ok: false, code: -1, isMale: false });
      });
      child.on('exit', (code) => {
        if (activeTtsProcess === child) activeTtsProcess = null;
        const marker = stdoutText.trim();
        finish({
          ok: code === 0,
          code,
          marker,
          isMale: marker.includes(':MALE')
        });
      });
    } catch (_) {
      finish({ ok: false, code: -1, isMale: false });
    }
  });
}

function cacheTtsAudio(key, payload) {
  if (!payload || !payload.dataUrl) return;
  if (ttsAudioCache.size >= 24) {
    const firstKey = ttsAudioCache.keys().next().value;
    if (firstKey !== undefined) ttsAudioCache.delete(firstKey);
  }
  ttsAudioCache.set(key, payload);
}

async function fetchOnlineIndonesianTts(text) {
  if (!net.isOnline()) return null;
  const urls = getOnlineTtsUrls(text);
  for (const ttsUrl of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    try {
      const res = await net.fetch(ttsUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: 'https://translate.google.com/'
        },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      const arrayBuf = await res.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      if (!isValidMp3Buffer(buf, contentType)) continue;
      return `data:audio/mpeg;base64,${buf.toString('base64')}`;
    } catch (_) {
      clearTimeout(timer);
    }
  }
  return null;
}

ipcMain.handle('tts:speak-native', async (_, rawText, options = {}) => {
  const cleanText = sanitizeTtsText(rawText);
  if (!cleanText) return { ok: false };

  try {
    shell.beep();
  } catch (_) {}

  if (activeTtsProcess) {
    try {
      activeTtsProcess.kill();
    } catch (_) {}
    activeTtsProcess = null;
  }

  const forceDirect = Boolean(options && options.forceDirect);
  if (forceDirect && process.platform === 'win32') {
    const directOnlyRes = await runWindowsSpeechSynth(cleanText, null, false);
    return { ok: directOnlyRes.ok, engine: 'windows-direct' };
  }

  const cached = ttsAudioCache.get(cleanText);
  if (cached) {
    return cached;
  }

  const onlineNow = net.isOnline();

  // 1. Prioritize online Indonesian TTS MP3 when online (natural Google male Indonesian voice)
  if (onlineNow) {
    const onlineDataUrl = await fetchOnlineIndonesianTts(cleanText);
    if (onlineDataUrl) {
      const payload = {
        ok: true,
        engine: 'online-id-male',
        pitchShiftToMale: false,
        dataUrl: onlineDataUrl
      };
      cacheTtsAudio(cleanText, payload);
      return payload;
    }
  }

  // 2. Try local Windows Indonesian voice (WinRT OneCore + SAPI5)
  if (process.platform === 'win32' && cachedWindowsIdVoiceAvailable !== false) {
    const wavIdPath = path.join(os.tmpdir(), `exambro-tts-id-${Date.now()}.wav`);
    const idRes = await runWindowsSpeechSynth(cleanText, wavIdPath, true);
    if (idRes.ok && fs.existsSync(wavIdPath)) {
      try {
        const wavBuf = fs.readFileSync(wavIdPath);
        fs.unlinkSync(wavIdPath);
        if (isValidWavBuffer(wavBuf)) {
          cachedWindowsIdVoiceAvailable = true;
          const payload = {
            ok: true,
            engine: 'windows-sapi-id',
            pitchShiftToMale: true,
            dataUrl: `data:audio/wav;base64,${wavBuf.toString('base64')}`
          };
          cacheTtsAudio(cleanText, payload);
          return payload;
        }
      } catch (_) {}
    } else {
      if (idRes.code === 2) {
        cachedWindowsIdVoiceAvailable = false;
      }
      try { if (fs.existsSync(wavIdPath)) fs.unlinkSync(wavIdPath); } catch (_) {}
    }
  }

  // 2. Try online Indonesian TTS MP3 (validated content-type & MP3 magic bytes)
  if (onlineNow) {
    const onlineDataUrl = await fetchOnlineIndonesianTts(cleanText);
    if (onlineDataUrl) {
      const payload = {
        ok: true,
        engine: 'online-id-male',
        pitchShiftToMale: true,
        dataUrl: onlineDataUrl
      };
      cacheTtsAudio(cleanText, payload);
      return payload;
    }
  }

  // 3. Offline Windows OneCore / SAPI5 / COM WAV fallback (any available voice, male preferred)
  if (process.platform === 'win32') {
    const wavFallbackPath = path.join(os.tmpdir(), `exambro-tts-fb-${Date.now()}.wav`);
    const fbRes = await runWindowsSpeechSynth(cleanText, wavFallbackPath, false);
    if (fbRes.ok && fs.existsSync(wavFallbackPath)) {
      try {
        const wavBuf = fs.readFileSync(wavFallbackPath);
        fs.unlinkSync(wavFallbackPath);
        if (isValidWavBuffer(wavBuf)) {
          const payload = {
            ok: true,
            engine: 'windows-sapi-male',
            pitchShiftToMale: true,
            dataUrl: `data:audio/wav;base64,${wavBuf.toString('base64')}`
          };
          cacheTtsAudio(cleanText, payload);
          return payload;
        }
      } catch (_) {}
    } else {
      try { if (fs.existsSync(wavFallbackPath)) fs.unlinkSync(wavFallbackPath); } catch (_) {}
    }

    // 4. Last resort direct Windows audio output
    const directRes = await runWindowsSpeechSynth(cleanText, null, false);
    return { ok: directRes.ok, engine: 'windows-direct' };
  }

  return { ok: false };
});

ipcMain.handle('updater:get-local-version', async () => loadLocalBuildMeta());

ipcMain.handle('updater:check', async (_, options = {}) => {
  const localMeta = loadLocalBuildMeta();
  if (!net.isOnline()) {
    return {
      ok: false,
      offline: true,
      localMeta,
      error: 'Perangkat sedang offline. Fitur ujian tetap siap digunakan.'
    };
  }

  const isManual = Boolean(options && options.manual);
  const timeoutMs = isManual ? 7000 : 3500;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await net.fetch(`${CLOUDFLARE_UPDATE_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!response.ok) {
      return { ok: false, localMeta, error: `HTTP ${response.status}` };
    }
    const remoteJson = await response.json();
    const evaluation = evaluateUpdateResponse(localMeta, remoteJson);
    if (evaluation.hasUpdate && Notification.isSupported()) {
      try {
        new Notification({
          title: `Pembaruan Exambro v${evaluation.remoteVersionName} Tersedia`,
          body: 'Klik tombol Download Update di aplikasi untuk mengunduh versi Windows terbaru.'
        }).show();
      } catch (_) {}
    }
    return { ok: true, ...evaluation };
  } catch (err) {
    clearTimeout(timer);
    const isAbort = err && (err.name === 'AbortError' || String(err.message || '').toLowerCase().includes('abort'));
    return {
      ok: false,
      timeout: isAbort,
      localMeta,
      error: isAbort
        ? 'Koneksi ke server pembaruan terlalu lambat (timeout).'
        : String(err?.message || 'Gagal memeriksa pembaruan')
    };
  }
});

ipcMain.handle('updater:open-url', async (_, targetUrl) => {
  try {
    const parsed = new URL(String(targetUrl || ''));
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      await shell.openExternal(parsed.toString());
      return true;
    }
  } catch (_) {}
  return false;
});

ipcMain.handle('updater:download-exe', async (_, { downloadUrl, versionName }) => {
  try {
    const parsed = new URL(String(downloadUrl || ''));
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'URL unduhan tidak valid.' };
    }

    const fetchFunc = typeof globalThis.fetch === 'function' ? globalThis.fetch : net.fetch;
    const response = await fetchFunc(parsed.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/octet-stream, application/x-msdownload, */*'
      },
      redirect: 'follow'
    });
    if (!response.ok || !response.body) {
      return { ok: false, error: `Gagal mengunduh (HTTP ${response.status})` };
    }

    const totalBytes = Number(response.headers.get('content-length')) || 0;
    const downloadsDir = app.getPath('downloads');
    const safeVersion = String(versionName || 'latest').replace(/[^a-zA-Z0-9._-]/g, '') || 'latest';
    const tempFilePath = path.join(
      downloadsDir,
      `.Exambro-MTs-Bunyu-Windows-v${safeVersion}-${Date.now()}.tmp`
    );
    const fileStream = fs.createWriteStream(tempFilePath);
    let streamError = null;
    fileStream.on('error', (err) => {
      streamError = err;
    });

    let receivedBytes = 0;
    const reader = response.body.getReader();

    try {
      while (true) {
        if (streamError) throw streamError;
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        receivedBytes += chunk.length;
        if (!fileStream.write(chunk)) {
          await new Promise((resolve, reject) => {
            if (streamError) {
              reject(streamError);
              return;
            }
            const onDrain = () => {
              fileStream.removeListener('error', onErr);
              resolve();
            };
            const onErr = (err) => {
              fileStream.removeListener('drain', onDrain);
              reject(err);
            };
            fileStream.once('drain', onDrain);
            fileStream.once('error', onErr);
          });
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : null;
          mainWindow.webContents.send('updater:progress', { receivedBytes, totalBytes, percent });
        }
      }

      if (streamError) throw streamError;

      await new Promise((resolve, reject) => {
        if (streamError) {
          reject(streamError);
          return;
        }
        fileStream.once('finish', resolve);
        fileStream.once('error', reject);
        fileStream.end();
      });
    } catch (streamErr) {
      try { fileStream.destroy(); } catch (_) {}
      try { if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath); } catch (_) {}
      throw streamErr;
    }

    if (receivedBytes < 1024 * 1024 || (totalBytes > 0 && receivedBytes < totalBytes)) {
      try { if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath); } catch (_) {}
      return { ok: false, error: 'File unduhan tidak lengkap. Silakan coba lagi.' };
    }

    const candidates = getCandidateExePaths(downloadsDir, safeVersion);
    const committed = commitDownloadedExe(tempFilePath, candidates);
    if (!committed.ok) {
      try { if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath); } catch (_) {}
      return {
        ok: false,
        error: 'File pembaruan di folder Downloads sedang dipakai/dikunci oleh Windows. Tutup aplikasi lama atau unduh via Portal Web.'
      };
    }

    return { ok: true, filePath: committed.filePath };
  } catch (err) {
    return { ok: false, error: String(err?.message || 'Gagal mengunduh file pembaruan.') };
  }
});

ipcMain.handle('updater:launch-exe', async (_, filePath) => {
  try {
    const resolved = path.resolve(String(filePath || ''));
    const downloadsDir = path.resolve(app.getPath('downloads'));
    if (!resolved.toLowerCase().startsWith(downloadsDir.toLowerCase()) || !resolved.toLowerCase().endsWith('.exe') || !fs.existsSync(resolved)) {
      return { ok: false, error: 'File update .exe tidak ditemukan di folder Downloads.' };
    }

    const errMsg = await shell.openPath(resolved);
    if (errMsg) {
      return { ok: false, error: errMsg };
    }
    examState.allowQuit = true;
    setTimeout(() => {
      app.quit();
    }, 600);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err?.message || 'Gagal membuka aplikasi baru.') };
  }
});

app.whenReady().then(() => {
  try {
    const examSession = session.fromPartition('persist:exam');
    examSession.setSpellCheckerEnabled(false);
    examSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });
  } catch (_) {}

  const handleDisplayMutation = () => {
    if (!examState.active) return;
    const displays = screen.getAllDisplays();
    if (displays.length > 1) {
      triggerViolation(`Terdeteksi ${displays.length} monitor / proyeksi layar aktif saat ujian!`);
    }
  };
  screen.on('display-added', handleDisplayMutation);
  screen.on('display-metrics-changed', handleDisplayMutation);

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
