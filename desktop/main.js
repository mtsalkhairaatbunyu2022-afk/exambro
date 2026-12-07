const { app, BrowserWindow, Menu, Notification, clipboard, ipcMain, net, screen, session, shell } = require('electron');
const { spawn } = require('child_process');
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
  getAntiCopyScript,
  getFormExtractorScript
} = require('./src/exam-security');
const {
  CLOUDFLARE_UPDATE_URL,
  loadLocalBuildMeta,
  evaluateUpdateResponse
} = require('./src/updater');

// Ensure Web Speech API & Web Audio alerts work during focus-loss violations without user click
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (process.platform === 'win32') {
  app.setAppUserModelId('id.sch.mtsalkhairaatbunyu.exambro.desktop');
}

let mainWindow = null;
let clipboardSweepTimer = null;
let activeTtsProcess = null;
let cachedWindowsIdVoiceAvailable = null;
const ttsAudioCache = new Map();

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
  } else {
    if (clipboardSweepTimer) {
      clearInterval(clipboardSweepTimer);
      clipboardSweepTimer = null;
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

ipcMain.handle('exam:normalize-url', async (_, rawUrl) => normalizeExamUrl(rawUrl));

ipcMain.handle('exam:start', async (_, rawUrl) => {
  const checked = normalizeExamUrl(rawUrl);
  if (!checked.valid) {
    return { ok: false, error: checked.error };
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
  const displays = screen.getAllDisplays();
  return {
    platform: process.platform,
    arch: process.arch,
    release: os.release(),
    displayCount: displays.length,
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
    try {
      const psScript = [
        'Add-Type -AssemblyName System.Speech;',
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;',
        '$voices = $s.GetInstalledVoices() | Where-Object { $_.Enabled };',
        "$idMale = $voices | Where-Object { ($_.VoiceInfo.Culture.Name -like 'id*' -or $_.VoiceInfo.Culture.Name -like 'in*') -and $_.VoiceInfo.Gender -eq 'Male' } | Select-Object -First 1;",
        "$idAny = $voices | Where-Object { $_.VoiceInfo.Culture.Name -like 'id*' -or $_.VoiceInfo.Culture.Name -like 'in*' } | Select-Object -First 1;",
        "$anyMale = $voices | Where-Object { $_.VoiceInfo.Gender -eq 'Male' } | Select-Object -First 1;",
        preferIndonesianOnly
          ? '$chosen = if ($idMale) { $idMale } else { $idAny }; if (-not $chosen) { exit 2; }'
          : '$chosen = if ($idMale) { $idMale } elseif ($idAny) { $idAny } else { $anyMale };',
        'if ($chosen) { $s.SelectVoice($chosen.VoiceInfo.Name); }',
        '$s.Rate = 0;',
        '$s.Volume = 100;',
        wavPath ? '$s.SetOutputToWaveFile($env:EXAMBRO_TTS_WAV);' : '$s.SetOutputToDefaultAudioDevice();',
        '$s.Speak($env:EXAMBRO_TTS_TEXT);',
        '$s.Dispose();'
      ].join(' ');

      const psExe = fs.existsSync(getPowershellExePath()) ? getPowershellExePath() : 'powershell.exe';
      const child = spawn(
        psExe,
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', psScript],
        {
          env: {
            ...process.env,
            EXAMBRO_TTS_TEXT: text,
            EXAMBRO_TTS_WAV: wavPath || ''
          },
          windowsHide: true,
          stdio: 'ignore'
        }
      );
      activeTtsProcess = child;
      child.on('error', () => {
        if (activeTtsProcess === child) activeTtsProcess = null;
        resolve({ ok: false });
      });
      child.on('exit', (code) => {
        if (activeTtsProcess === child) activeTtsProcess = null;
        resolve({ ok: code === 0 });
      });
    } catch (_) {
      resolve({ ok: false });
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
  try {
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=id&client=tw-ob&q=${encodeURIComponent(text)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    const res = await net.fetch(ttsUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.length < 400) return null;
    return `data:audio/mpeg;base64,${buf.toString('base64')}`;
  } catch (_) {
    return null;
  }
}

ipcMain.handle('tts:speak-native', async (_, rawText) => {
  const cleanText = String(rawText || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 220);
  if (!cleanText) return { ok: false };

  try {
    shell.beep();
  } catch (_) {}

  const cached = ttsAudioCache.get(cleanText);
  if (cached) {
    return cached;
  }

  if (activeTtsProcess) {
    try {
      activeTtsProcess.kill();
    } catch (_) {}
    activeTtsProcess = null;
  }

  const onlineNow = net.isOnline();

  // 1. Try local Windows Indonesian SAPI5 voice when likely available (skip redundant spawn if offline or known missing)
  if (process.platform === 'win32' && onlineNow && cachedWindowsIdVoiceAvailable !== false) {
    const wavIdPath = path.join(os.tmpdir(), `exambro-tts-id-${Date.now()}.wav`);
    const idRes = await runWindowsSpeechSynth(cleanText, wavIdPath, true);
    if (idRes.ok && fs.existsSync(wavIdPath)) {
      cachedWindowsIdVoiceAvailable = true;
      try {
        const wavBuf = fs.readFileSync(wavIdPath);
        fs.unlinkSync(wavIdPath);
        if (wavBuf.length > 500) {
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
      cachedWindowsIdVoiceAvailable = false;
      try { if (fs.existsSync(wavIdPath)) fs.unlinkSync(wavIdPath); } catch (_) {}
    }
  }

  // 2. Try online Indonesian TTS MP3 only if online (1.6s tight timeout so slow network never stalls warning)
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

  // 3. Offline Windows SAPI5 Male WAV fallback (single spawn tries Indonesian first then Male fallback)
  if (process.platform === 'win32') {
    const wavFallbackPath = path.join(os.tmpdir(), `exambro-tts-fb-${Date.now()}.wav`);
    const fbRes = await runWindowsSpeechSynth(cleanText, wavFallbackPath, false);
    if (fbRes.ok && fs.existsSync(wavFallbackPath)) {
      try {
        const wavBuf = fs.readFileSync(wavFallbackPath);
        fs.unlinkSync(wavFallbackPath);
        if (wavBuf.length > 500) {
          const payload = {
            ok: true,
            engine: 'windows-sapi-male',
            pitchShiftToMale: false,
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
    const safeVersion = String(versionName || 'latest').replace(/[^a-zA-Z0-9._-]/g, '');
    const filePath = path.join(downloadsDir, `Exambro-MTs-Bunyu-Windows-v${safeVersion}.exe`);
    const fileStream = fs.createWriteStream(filePath);

    let receivedBytes = 0;
    const reader = response.body.getReader();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        receivedBytes += chunk.length;
        if (!fileStream.write(chunk)) {
          await new Promise((resolve) => fileStream.once('drain', resolve));
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : null;
          mainWindow.webContents.send('updater:progress', { receivedBytes, totalBytes, percent });
        }
      }

      await new Promise((resolve, reject) => {
        fileStream.on('finish', resolve);
        fileStream.on('error', reject);
        fileStream.end();
      });
    } catch (streamErr) {
      try { fileStream.destroy(); } catch (_) {}
      try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (_) {}
      throw streamErr;
    }

    if (receivedBytes < 1024 * 1024 || (totalBytes > 0 && receivedBytes < totalBytes)) {
      try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (_) {}
      return { ok: false, error: 'File unduhan tidak lengkap. Silakan coba lagi.' };
    }

    return { ok: true, filePath };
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
  } catch (_) {}
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
