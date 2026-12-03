const { app, BrowserWindow, Menu, clipboard, ipcMain, screen } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  normalizeExamUrl,
  verifyExamExitInput,
  updateExitPassword,
  verifyProctorPassword,
  isBlockedNavigationUrl,
  isBlockedExamShortcut,
  getAntiCopyScript,
  getFormExtractorScript
} = require('./src/exam-security');

let mainWindow = null;
let clipboardSweepTimer = null;

const examState = {
  active: false,
  allowQuit: false,
  url: '',
  hasRenderedExamForm: false,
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
            clipboard.clear();
          } catch (_) {}
        }
      }, 1500);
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
    title: 'Exambro MTs Alkhairaat Bunyu',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#0D1F12',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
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

  const injectAll = () => {
    const currentUrl = String(contents.getURL() || '').toLowerCase();
    if (currentUrl.includes('docs.google.com/forms')) {
      examState.hasRenderedExamForm = true;
    }
    contents.executeJavaScript(getAntiCopyScript()).catch(() => {});
    contents.executeJavaScript(getFormExtractorScript()).catch(() => {});
  };

  contents.on('dom-ready', injectAll);
  contents.on('did-finish-load', injectAll);
  contents.on('did-navigate-in-page', injectAll);

  contents.on('console-message', (_ev, _level, message) => {
    if (typeof message !== 'string' || !message.startsWith('__EXAMBRO_META__:')) return;
    try {
      const payload = JSON.parse(message.slice('__EXAMBRO_META__:'.length));
      if (!payload || typeof payload.value !== 'string') return;
      const trimmed = payload.value.trim();
      if (!trimmed) return;

      if (payload.type === 'formPassword') {
        examState.capturedFormPassword = trimmed;
      } else if (payload.type === 'studentName') {
        examState.studentName = trimmed;
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('exam:meta', {
          studentName: examState.studentName,
          hasCapturedFormPassword: examState.capturedFormPassword.length > 0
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
    hasCapturedFormPassword: examState.capturedFormPassword.length > 0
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

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
