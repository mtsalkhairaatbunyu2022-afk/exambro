const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('exambroDesktop', {
  normalizeUrl: (rawUrl) => ipcRenderer.invoke('exam:normalize-url', rawUrl),
  startExam: (url) => ipcRenderer.invoke('exam:start', url),
  checkPreExamSecurity: () => ipcRenderer.invoke('security:check-pre-exam'),
  verifyAndExitExam: (passwordInput) => ipcRenderer.invoke('exam:verify-exit', passwordInput),
  getSecurityConfig: () => ipcRenderer.invoke('security:get-config'),
  setExitPasswordEnabled: (currentPassword, enabled) =>
    ipcRenderer.invoke('security:set-enabled', { currentPassword, enabled }),
  updateExitPassword: (currentPassword, newPassword, confirmPassword) =>
    ipcRenderer.invoke('security:update-password', {
      currentPassword,
      newPassword,
      confirmPassword
    }),
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  clearClipboard: () => ipcRenderer.invoke('clipboard:clear'),
  checkSystemInfo: () => ipcRenderer.invoke('system:check-info'),
  speakNativeTts: (text, options) => ipcRenderer.invoke('tts:speak-native', text, options),
  getLocalVersion: () => ipcRenderer.invoke('updater:get-local-version'),
  checkForUpdate: (options) => ipcRenderer.invoke('updater:check', options),
  openExternalUrl: (url) => ipcRenderer.invoke('updater:open-url', url),
  downloadUpdateExe: (downloadUrl, versionName) =>
    ipcRenderer.invoke('updater:download-exe', { downloadUrl, versionName }),
  launchUpdateExe: (filePath) => ipcRenderer.invoke('updater:launch-exe', filePath),
  onUpdateProgress: (callback) => {
    const listener = (_, payload) => callback(payload);
    ipcRenderer.on('updater:progress', listener);
    return () => ipcRenderer.removeListener('updater:progress', listener);
  },
  onExamViolation: (callback) => {
    const listener = (_, payload) => callback(payload);
    ipcRenderer.on('exam:violation', listener);
    return () => ipcRenderer.removeListener('exam:violation', listener);
  },
  onExamMeta: (callback) => {
    const listener = (_, payload) => callback(payload);
    ipcRenderer.on('exam:meta', listener);
    return () => ipcRenderer.removeListener('exam:meta', listener);
  },
  onRequestExitDialog: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('exam:request-exit-dialog', listener);
    return () => ipcRenderer.removeListener('exam:request-exit-dialog', listener);
  },
  onExamWebviewStatus: (callback) => {
    const listener = (_, payload) => callback(payload);
    ipcRenderer.on('exam:webview-status', listener);
    return () => ipcRenderer.removeListener('exam:webview-status', listener);
  }
});
