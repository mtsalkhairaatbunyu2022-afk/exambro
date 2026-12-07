const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_EXIT_PASSWORD,
  ANTI_COPY_CSS,
  sha256,
  normalizeExamUrl,
  verifyProctorPassword,
  shouldRequireExitPassword,
  verifyExamExitInput,
  updateExitPassword,
  isBlockedNavigationUrl,
  isBlockedExamShortcut,
  getAntiCopyScript,
  getFormExtractorScript
} = require('../src/exam-security');

test('normalizeExamUrl adds https scheme and blocks unsafe schemes', () => {
  const auto = normalizeExamUrl('forms.gle/abc123');
  assert.equal(auto.valid, true);
  assert.equal(auto.url, 'https://forms.gle/abc123');

  const jsScheme = normalizeExamUrl('javascript:alert(1)');
  assert.equal(jsScheme.valid, false);

  const empty = normalizeExamUrl('   ');
  assert.equal(empty.valid, false);
});

test('verifyExamExitInput uses captured Google Form password when present and proctor fallback otherwise', () => {
  // Captured form password (e.g. VII-1) takes precedence
  assert.equal(
    verifyExamExitInput({
      input: 'VII-1',
      capturedFormPassword: 'VII-1',
      isExitPasswordEnabled: true,
      savedHash: null
    }),
    true
  );
  assert.equal(
    verifyExamExitInput({
      input: DEFAULT_EXIT_PASSWORD,
      capturedFormPassword: 'VII-1',
      isExitPasswordEnabled: true,
      savedHash: null
    }),
    false
  );

  // Without captured form password, proctor password (default 123456 or custom hash) works when form was filled
  assert.equal(
    verifyExamExitInput({
      input: '123456',
      capturedFormPassword: '',
      isExitPasswordEnabled: true,
      hasFilledFormData: true,
      savedHash: null
    }),
    true
  );

  // When student has NOT filled any form data and no form password was captured, exit is allowed without password
  assert.equal(
    shouldRequireExitPassword({
      isExitPasswordEnabled: true,
      hasFilledFormData: false,
      capturedFormPassword: ''
    }),
    false
  );
  assert.equal(
    verifyExamExitInput({
      input: '',
      capturedFormPassword: '',
      isExitPasswordEnabled: true,
      hasFilledFormData: false,
      savedHash: null
    }),
    true
  );

  // Once student fills any form data, exit password is required even without form password field
  assert.equal(
    shouldRequireExitPassword({
      isExitPasswordEnabled: true,
      hasFilledFormData: true,
      capturedFormPassword: ''
    }),
    true
  );
  assert.equal(
    verifyExamExitInput({
      input: '',
      capturedFormPassword: '',
      isExitPasswordEnabled: true,
      hasFilledFormData: true,
      savedHash: null
    }),
    false
  );
});

test('updateExitPassword validates current password, min length, and confirmation', () => {
  const wrongCurrent = updateExitPassword({
    currentPassword: 'wrong',
    newPassword: 'abcd',
    confirmPassword: 'abcd',
    savedHash: null
  });
  assert.equal(wrongCurrent.ok, false);
  assert.equal(wrongCurrent.reason, 'WRONG_CURRENT');

  const updated = updateExitPassword({
    currentPassword: DEFAULT_EXIT_PASSWORD,
    newPassword: 'ujian2026',
    confirmPassword: 'ujian2026',
    savedHash: null
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.hash, sha256('ujian2026'));
  assert.equal(verifyProctorPassword('ujian2026', updated.hash), true);
});

test('isBlockedNavigationUrl prevents escaping Google Form into Google support or login pages', () => {
  assert.equal(
    isBlockedNavigationUrl('https://support.google.com/docs/answer/123', 'https://docs.google.com/forms/d/e/1/viewform', true),
    true
  );
  assert.equal(
    isBlockedNavigationUrl('https://accounts.google.com/ServiceLogin', 'https://docs.google.com/forms/d/e/1/viewform', true),
    true
  );
  assert.equal(
    isBlockedNavigationUrl('https://docs.google.com/forms/d/e/1/formResponse', 'https://docs.google.com/forms/d/e/1/viewform', true),
    false
  );
});

test('isBlockedExamShortcut blocks copy/paste/devtools/escape/printscreen shortcuts', () => {
  assert.equal(isBlockedExamShortcut({ key: 'c', control: true }), true);
  assert.equal(isBlockedExamShortcut({ key: 'v', control: true }), true);
  assert.equal(isBlockedExamShortcut({ key: 'F12' }), true);
  assert.equal(isBlockedExamShortcut({ key: 'PrintScreen' }), true);
  assert.equal(isBlockedExamShortcut({ key: 'Escape' }), true);
  assert.equal(isBlockedExamShortcut({ key: 'a', control: false }), false);
});

test('anti-copy and form extractor scripts include expected notice lock, selection blocking, and token extractor markers', () => {
  const antiCopy = getAntiCopyScript();
  const extractor = getFormExtractorScript();
  assert.match(ANTI_COPY_CSS, /user-select:\s*none !important/);
  assert.match(ANTI_COPY_CSS, /::selection/);
  assert.match(ANTI_COPY_CSS, /div\.geS5n/);
  assert.match(ANTI_COPY_CSS, /#0f172a !important/);
  assert.match(antiCopy, /login ke google/);
  assert.match(antiCopy, /pelajari lebih lanjut/);
  assert.match(antiCopy, /selectionchange/);
  assert.match(antiCopy, /removeAllRanges/);
  assert.match(extractor, /__EXAMBRO_META__/);
  assert.match(extractor, /matchesPasswordKeyword/);
});

const { evaluateUpdateResponse, compareSemver, CLOUDFLARE_UPDATE_URL } = require('../src/updater');

test('evaluateUpdateResponse detects newer versionCode and extracts windowsExeUrl', () => {
  assert.match(CLOUDFLARE_UPDATE_URL, /\/desktop-version\.json$/);
  const res = evaluateUpdateResponse(
    { versionCode: 136, versionName: '1.0.36' },
    {
      versionCode: 138,
      versionName: '1.0.38',
      windowsExeUrl: 'https://github.com/org/repo/releases/download/latest/Exambro-MTs-Bunyu-Windows.exe',
      releaseNotes: 'Perbaikan watermark & TTS',
      forceUpdate: true
    }
  );
  assert.equal(res.hasUpdate, true);
  assert.equal(res.forceUpdate, true);
  assert.equal(res.remoteVersionName, '1.0.38');
  assert.match(res.downloadUrl, /Exambro-MTs-Bunyu-Windows\.exe$/);

  const same = evaluateUpdateResponse(
    { versionCode: 138, versionName: '1.0.38' },
    { versionCode: 138, versionName: '1.0.38' }
  );
  assert.equal(same.hasUpdate, false);
  assert.equal(compareSemver('1.0.38', '1.0.37'), 1);
});

const fs = require('node:fs');
const path = require('node:path');

test('every getElementById reference in renderer app.js exists in index.html', () => {
  const html = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
  const ids = [...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  const missing = ids.filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(missing, []);
});

test('desktop main process enables editable context-menu paste outside active exam without blocking Ctrl+V', () => {
  const mainJs = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const stylesCss = fs.readFileSync(path.join(__dirname, '../renderer/styles.css'), 'utf8');
  assert.match(mainJs, /mainWindow\.webContents\.on\('context-menu'/);
  assert.match(mainJs, /if\s*\(examState\.active\s*\|\|\s*!params\.isEditable\)\s*return;/);
  assert.match(mainJs, /mainWindow\.webContents\.paste\(\)/);
  assert.match(stylesCss, /input,\s*\ntextarea\s*\{[\s\S]*user-select:\s*text;/);
});

test('form extractor supports radio password jenjang selection and rejects proctor password once captured', () => {
  const extractor = getFormExtractorScript();
  assert.match(extractor, /isLikelyQuizQuestion/);
  assert.match(extractor, /kode jenjang/);
  assert.equal(
    verifyExamExitInput({
      input: DEFAULT_EXIT_PASSWORD,
      capturedFormPassword: 'VIII-1',
      isExitPasswordEnabled: true,
      hasFilledFormData: true,
      savedHash: null
    }),
    false
  );
  assert.equal(
    verifyExamExitInput({
      input: 'VIII-1',
      capturedFormPassword: 'VIII-1',
      isExitPasswordEnabled: true,
      hasFilledFormData: true,
      savedHash: null
    }),
    true
  );
});

test('desktop exam refresh only handles unresponsive recovery and does not spin during normal form filling', () => {
  const mainJs = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(__dirname, '../preload.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
  assert.match(mainJs, /contents\.on\('unresponsive'/);
  assert.match(mainJs, /contents\.on\('render-process-gone'/);
  assert.match(preloadJs, /onExamWebviewStatus/);
  assert.match(appJs, /handleExamRefreshRequest/);
  assert.match(appJs, /checkWebviewResponsive/);
  assert.doesNotMatch(appJs, /Halaman siap 100%/);
});

test('desktop optimizes startup, update timeouts, TTS caching, and offscreen animations', () => {
  const mainJs = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
  const stylesCss = fs.readFileSync(path.join(__dirname, '../renderer/styles.css'), 'utf8');
  const extractor = getFormExtractorScript();

  assert.match(mainJs, /net\.isOnline\(\)/);
  assert.match(mainJs, /AbortController/);
  assert.match(mainJs, /ttsAudioCache/);
  assert.match(mainJs, /backgroundThrottling:\s*false/);
  assert.match(mainJs, /if\s*\(eventName === 'did-frame-finish-load' && !isMainFrame\)/);
  assert.match(appJs, /exambro_cached_update_info/);
  assert.match(appJs, /showDashboardFeedback/);
  assert.doesNotMatch(appJs, /\balert\(/);
  assert.match(stylesCss, /exam-mode-active/);
  assert.match(extractor, /if \(passwordSent && nameSent && formFilledSent\)/);
});
