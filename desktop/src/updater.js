const fs = require('fs');
const path = require('path');

const CLOUDFLARE_UPDATE_URL = 'https://exambro-9cn.pages.dev/desktop-version.json';
const FALLBACK_PORTAL_URL = 'https://exambro-9cn.pages.dev';

function loadLocalBuildMeta(metaPath = path.join(__dirname, 'build-meta.json')) {
  try {
    const raw = fs.readFileSync(metaPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      versionCode: Number(parsed.versionCode) || 100,
      versionName: String(parsed.versionName || '1.0.0')
    };
  } catch (_) {
    return { versionCode: 100, versionName: '1.0.0' };
  }
}

function compareSemver(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function evaluateUpdateResponse(localMeta, remoteJson) {
  if (!remoteJson || typeof remoteJson !== 'object') {
    return { hasUpdate: false };
  }

  const remoteCode = Number(remoteJson.versionCode) || 0;
  const remoteName = String(remoteJson.versionName || '').trim();
  const localCode = Number(localMeta?.versionCode) || 100;
  const localName = String(localMeta?.versionName || '1.0.0').trim();

  const hasUpdate =
    remoteCode > localCode ||
    (remoteCode === 0 && remoteName !== '' && compareSemver(remoteName, localName) > 0);

  const windowsExeUrl = String(remoteJson.windowsExeUrl || '').trim();
  const downloadUrl =
    windowsExeUrl && /^https?:\/\//i.test(windowsExeUrl) ? windowsExeUrl : FALLBACK_PORTAL_URL;

  return {
    hasUpdate,
    localVersionCode: localCode,
    localVersionName: localName,
    remoteVersionCode: remoteCode,
    remoteVersionName: remoteName || localName,
    downloadUrl,
    portalUrl: FALLBACK_PORTAL_URL,
    releaseNotes: String(remoteJson.releaseNotes || 'Pembaruan aplikasi Exambro MTs Bunyu.'),
    forceUpdate: Boolean(remoteJson.forceUpdate),
    updatedAt: String(remoteJson.updatedAt || '')
  };
}

module.exports = {
  CLOUDFLARE_UPDATE_URL,
  FALLBACK_PORTAL_URL,
  loadLocalBuildMeta,
  compareSemver,
  evaluateUpdateResponse
};
