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
  findBlockedDesktopProcesses,
  findBluetoothAudioDevices,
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

test('isBlockedExamShortcut blocks copy/paste/devtools/printscreen shortcuts', () => {
  assert.equal(isBlockedExamShortcut({ key: 'c', control: true }), true);
  assert.equal(isBlockedExamShortcut({ key: 'v', control: true }), true);
  assert.equal(isBlockedExamShortcut({ key: 'F12' }), true);
  assert.equal(isBlockedExamShortcut({ key: 'PrintScreen' }), true);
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

test('desktop blocks Task Manager / reload / overlay shortcuts and detects remote, mirroring, overlay, and AI processes', () => {
  assert.equal(isBlockedExamShortcut({ key: 'Escape', control: true, shift: true }), true);
  assert.equal(isBlockedExamShortcut({ key: 'r', control: true }), true);
  assert.equal(isBlockedExamShortcut({ key: 'F5' }), true);
  assert.equal(isBlockedExamShortcut({ key: 't', control: true, alt: true }), true);
  assert.equal(isBlockedExamShortcut({ key: ' ', alt: true }), true);

  const sampleTasklist = [
    '"explorer.exe","1200","Console","1","45,000 K"',
    '"AnyDesk.exe","4112","Console","1","28,400 K"',
    '"scrcpy.exe","5510","Console","1","19,200 K"',
    '"obs64.exe","8812","Console","1","110,000 K"',
    '"PowerToys.AlwaysOnTop.exe","9100","Console","1","22,000 K"',
    '"ChatGPT.exe","9200","Console","1","85,000 K"',
    '"AnyDesk.exe","4116","Services","0","12,100 K"'
  ].join('\n');

  const detected = findBlockedDesktopProcesses(sampleTasklist);
  assert.deepEqual(detected, [
    'AnyDesk (Remote Desktop)',
    'scrcpy (Mirroring HP)',
    'OBS Studio (Rekam Layar)',
    'PowerToys Always on Top (Overlay)',
    'ChatGPT Desktop (AI)'
  ]);
  assert.deepEqual(findBlockedDesktopProcesses('"chrome.exe","123","Console","1","50,000 K"'), []);

  const mainJs = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  assert.match(mainJs, /displays\.length > 1/);
  assert.match(mainJs, /display-added/);
  assert.match(mainJs, /setPermissionRequestHandler/);
  assert.match(mainJs, /mainWindow\.moveTop\(\)/);
});

test('desktop detects connected Bluetooth headsets without false positives on built-in speakers', () => {
  const samplePnp = [
    'AudioEndpoint||Speakers (Realtek(R) Audio)',
    'AudioEndpoint||Microphone Array (Realtek(R) Audio)',
    'MEDIA|BthA2dp|JBL TUNE510BT Stereo',
    'Bluetooth|BthHFEnum|JBL TUNE510BT Hands-Free AG Audio',
    'AudioEndpoint||Headphones (Redmi Buds 4 Stereo)'
  ].join('\n');

  const detected = findBluetoothAudioDevices(samplePnp);
  assert.deepEqual(detected, [
    'JBL TUNE510BT Stereo',
    'JBL TUNE510BT Hands-Free AG Audio',
    'Headphones (Redmi Buds 4 Stereo)'
  ]);

  assert.deepEqual(
    findBluetoothAudioDevices('AudioEndpoint||Speakers (Realtek(R) Audio)\nAudioEndpoint||Intel(R) Display Audio'),
    []
  );

  const mainJs = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  assert.match(mainJs, /detectBluetoothAudioDevices/);
  assert.match(mainJs, /bluetoothAudioDevices/);
});

const {
  sanitizeTtsText,
  isValidWavBuffer,
  isValidMp3Buffer,
  getOnlineTtsUrls,
  encodePowerShellCommand,
  buildWindowsTtsPowerShellScript
} = require('../src/tts-helper');

test('tts helper validates WAV and MP3 audio payloads and rejects corrupt HTML responses', () => {
  const wav = Buffer.alloc(1024);
  wav.write('RIFF', 0, 'ascii');
  wav.write('WAVE', 8, 'ascii');
  assert.equal(isValidWavBuffer(wav), true);
  assert.equal(isValidWavBuffer(Buffer.from('<html>error</html>')), false);

  const mp3Id3 = Buffer.concat([Buffer.from('ID3\x03\x00'), Buffer.alloc(600)]);
  assert.equal(isValidMp3Buffer(mp3Id3, 'audio/mpeg'), true);
  assert.equal(isValidMp3Buffer(mp3Id3, 'text/html; charset=utf-8'), false);

  const mp3Frame = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(500)]);
  assert.equal(isValidMp3Buffer(mp3Frame, 'audio/mpeg'), true);

  const fakeHtml = Buffer.from('<!DOCTYPE html><html>'.repeat(40));
  assert.equal(isValidMp3Buffer(fakeHtml, 'text/html'), false);
  assert.equal(isValidMp3Buffer(fakeHtml, ''), false);

  assert.equal(sanitizeTtsText('Halo\r\n  dunia\t ujian'), 'Halo dunia ujian');
  assert.equal(getOnlineTtsUrls('Tes suara').length, 2);
});

test('tts helper generates WinRT OneCore + SAPI5 + COM PowerShell script with single-quoted IAsyncOperation and UTF-16LE encoding', () => {
  const idScript = buildWindowsTtsPowerShellScript({ preferIndonesianOnly: true, outputToWav: true });
  assert.match(idScript, /Windows\.Media\.SpeechSynthesis\.SpeechSynthesizer/);
  assert.match(idScript, /'IAsyncOperation`1'/);
  assert.match(idScript, /System\.Speech\.Synthesis\.SpeechSynthesizer/);
  assert.match(idScript, /exit 2/);

  const fbScript = buildWindowsTtsPowerShellScript({ preferIndonesianOnly: false, outputToWav: true });
  assert.match(fbScript, /SAPI\.SpVoice/);
  assert.match(fbScript, /SAPI\.SpFileStream/);

  const encoded = encodePowerShellCommand('Write-Output "OK"');
  assert.equal(Buffer.from(encoded, 'base64').toString('utf16le'), 'Write-Output "OK"');

  const appJs = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
  assert.match(appJs, /activeUtterance = utterance/);
  assert.match(appJs, /window\.speechSynthesis\.resume\(\)/);
  assert.match(appJs, /forceDirect: true/);
});

const os = require('node:os');
const { getCandidateExePaths, commitDownloadedExe } = require('../src/updater');

test('updater generates numbered fallback exe paths and safely commits temp file', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'exambro-upd-test-'));
  try {
    const candidates = getCandidateExePaths(tmpDir, '1.0.82', 3);
    assert.equal(candidates.length, 4);
    assert.match(candidates[0], /Exambro-MTs-Bunyu-Windows-v1\.0\.82\.exe$/);
    assert.match(candidates[1], /Exambro-MTs-Bunyu-Windows-v1\.0\.82 \(1\)\.exe$/);

    const tempPath = path.join(tmpDir, '.temp-download.tmp');
    fs.writeFileSync(tempPath, 'exe-bytes');
    const res = commitDownloadedExe(tempPath, candidates);
    assert.equal(res.ok, true);
    assert.equal(res.filePath, candidates[0]);
    assert.equal(fs.existsSync(candidates[0]), true);
    assert.equal(fs.existsSync(tempPath), false);

    const mainJs = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
    assert.match(mainJs, /fileStream\.on\('error'/);
    assert.match(mainJs, /commitDownloadedExe/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('desktop main and renderer implement pre-exam security blocking modal with detailed remedies', () => {
  const mainJs = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8');

  assert.match(mainJs, /securityBlocked:\s*true/);
  assert.match(mainJs, /Monitor \/ Proyektor/);
  assert.match(appJs, /showSecurityBlockModal/);
  assert.match(appJs, /btnRecheckSecurity/);
  assert.match(indexHtml, /id="modal-security-block"/);
  assert.match(indexHtml, /id="btn-recheck-security"/);
  assert.match(indexHtml, /id="security-block-reasons-list"/);
});

test('desktop token extraction supports case-insensitive exit password, historical candidate tokens, and immediate event listeners', () => {
  // Case-insensitive matching
  assert.equal(
    verifyExamExitInput({
      input: 'bunyu2026',
      capturedFormPassword: 'BUNYU2026',
      isExitPasswordEnabled: true,
      hasFilledFormData: true
    }),
    true
  );
  assert.equal(
    verifyExamExitInput({
      input: '  BUNYU2026  ',
      capturedFormPassword: 'bunyu2026',
      isExitPasswordEnabled: true,
      hasFilledFormData: true
    }),
    true
  );
  assert.equal(
    verifyExamExitInput({
      input: 'vii-1',
      capturedFormPassword: 'VII-1',
      isExitPasswordEnabled: true,
      hasFilledFormData: true
    }),
    true
  );

  // Historical candidate token matching
  assert.equal(
    verifyExamExitInput({
      input: 'tokenlama',
      capturedFormPassword: 'TOKENBARU',
      capturedFormPasswords: ['tokenlama', 'TOKENBARU'],
      isExitPasswordEnabled: true,
      hasFilledFormData: true
    }),
    true
  );

  // Wrong token rejected
  assert.equal(
    verifyExamExitInput({
      input: 'wrongtoken',
      capturedFormPassword: 'BUNYU2026',
      capturedFormPasswords: ['BUNYU2026'],
      isExitPasswordEnabled: true,
      hasFilledFormData: true
    }),
    false
  );

  const extractor = getFormExtractorScript();
  assert.match(extractor, /hasAnyPasswordFieldInDom/);
  assert.match(extractor, /document\.addEventListener\('blur'/);
  assert.match(extractor, /document\.addEventListener\('focusout'/);
  assert.match(extractor, /window\.addEventListener\('beforeunload'/);
});

test('desktop continuously updates student name on dropdown/radio changes and styles running text in high-contrast blue', () => {
  const extractor = getFormExtractorScript();
  const appJs = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
  const stylesCss = fs.readFileSync(path.join(__dirname, '../renderer/styles.css'), 'utf8');

  assert.match(extractor, /hasAnyNameFieldInDom/);
  assert.doesNotMatch(extractor, /if\s*\(\s*!nameSent\s*\|\|\s*!window\.__exambroLastSentName\s*\)/);
  assert.match(extractor, /attributeFilter:\s*\['aria-selected',\s*'aria-checked',\s*'class'\]/);
  assert.match(extractor, /setTimeout\(extractFormFields,\s*80\)/);
  assert.match(extractor, /nama kelas/);

  assert.match(appJs, /rgba\(13,\s*71,\s*161,/);
  assert.match(stylesCss, /\.name-watermark-text\s*\{[\s\S]*rgba\(13,\s*71,\s*161,/);
});
