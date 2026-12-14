const crypto = require('crypto');

const DEFAULT_EXIT_PASSWORD = '123456';
const MIN_PASSWORD_LENGTH = 4;

function sha256(raw) {
  return crypto.createHash('sha256').update(String(raw || ''), 'utf8').digest('hex');
}

function normalizeExamUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Silakan masukkan link ujian terlebih dahulu.' };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('vbscript:')
  ) {
    return { valid: false, error: 'Skema link tidak diizinkan demi keamanan ujian.' };
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, error: 'Gunakan protokol http:// atau https://.' };
    }
    if (!parsed.hostname || parsed.hostname.includes(' ')) {
      return { valid: false, error: 'Alamat host link ujian tidak valid.' };
    }
    return { valid: true, url: parsed.toString() };
  } catch (_) {
    return { valid: false, error: 'Format link ujian tidak valid. Contoh: https://forms.gle/...' };
  }
}

function verifyProctorPassword(input, savedHash) {
  const normalized = String(input || '').trim();
  if (!normalized) return false;
  const expectedHash = savedHash || sha256(DEFAULT_EXIT_PASSWORD);
  return sha256(normalized) === expectedHash;
}

function shouldRequireExitPassword({
  isExitPasswordEnabled = true,
  hasFilledFormData = false,
  capturedFormPassword = ''
}) {
  if (!isExitPasswordEnabled) return false;
  return Boolean(hasFilledFormData) || String(capturedFormPassword || '').trim().length > 0;
}

function verifyExamExitInput({
  input,
  capturedFormPassword,
  capturedFormPasswords = [],
  isExitPasswordEnabled = true,
  hasFilledFormData = true,
  savedHash = null
}) {
  if (!isExitPasswordEnabled) return true;
  const normalizedFormPassword = String(capturedFormPassword || '').trim();
  const rawList = Array.isArray(capturedFormPasswords) ? capturedFormPasswords : [];
  const candidatePasswords = new Set();
  if (normalizedFormPassword) {
    candidatePasswords.add(normalizedFormPassword);
  }
  for (const p of rawList) {
    const s = String(p || '').trim();
    if (s.length >= 3) {
      candidatePasswords.add(s);
    }
  }

  if (!hasFilledFormData && candidatePasswords.size === 0) {
    return true;
  }
  const normalizedInput = String(input || '').trim();
  if (!normalizedInput) return false;

  if (candidatePasswords.size > 0) {
    const inputLower = normalizedInput.toLowerCase();
    for (const pwd of candidatePasswords) {
      if (pwd.toLowerCase() === inputLower) {
        return true;
      }
    }
    return false;
  }

  return verifyProctorPassword(normalizedInput, savedHash);
}

function updateExitPassword({ currentPassword, newPassword, confirmPassword, savedHash = null }) {
  if (!verifyProctorPassword(currentPassword, savedHash)) {
    return { ok: false, reason: 'WRONG_CURRENT' };
  }
  const trimmedNew = String(newPassword || '').trim();
  const trimmedConfirm = String(confirmPassword || '').trim();
  if (trimmedNew.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, reason: 'TOO_SHORT' };
  }
  if (trimmedNew !== trimmedConfirm) {
    return { ok: false, reason: 'MISMATCH' };
  }
  return { ok: true, hash: sha256(trimmedNew) };
}

function isBlockedNavigationUrl(targetUrl, currentUrl = '', hasRenderedExamForm = false) {
  const rawLower = String(targetUrl || '').toLowerCase();
  if (!rawLower) return false;

  let host = '';
  try {
    host = new URL(targetUrl).hostname.toLowerCase();
  } catch (_) {
    host = '';
  }

  if (
    rawLower.startsWith('javascript:') ||
    rawLower.startsWith('file:') ||
    rawLower.startsWith('data:')
  ) {
    return true;
  }

  if (host.includes('support.google.com') || host.includes('policies.google.com')) {
    return true;
  }

  if (
    rawLower.includes('google.com/url') &&
    (rawLower.includes('accounts.google.com') ||
      rawLower.includes('support.google.com') ||
      rawLower.includes('policies.google.com'))
  ) {
    return true;
  }

  if (host.includes('accounts.google.com')) {
    const isOnForm = String(currentUrl || '').toLowerCase().includes('docs.google.com/forms');
    if (hasRenderedExamForm || isOnForm) {
      return true;
    }
  }

  return false;
}

function isBlockedExamShortcut(input) {
  if (!input || !input.type) {
    // allow missing type in unit tests
  }
  const key = String(input?.key || '').toLowerCase();
  const code = String(input?.code || '').toLowerCase();
  const ctrl = Boolean(input?.control);
  const alt = Boolean(input?.alt);
  const shift = Boolean(input?.shift);

  if (key === 'f12' || key === 'f11' || key === 'f5' || key === 'printscreen' || code === 'printscreen') {
    return true;
  }
  if (alt && (key === 'f4' || key === 'tab' || key === ' ' || key === 'enter')) {
    return true;
  }
  if (ctrl && alt && key === 't') {
    return true;
  }
  if (ctrl && (key === 'c' || key === 'x' || key === 'v' || key === 'a' || key === 'p' || key === 's' || key === 'u' || key === 'w' || key === 't' || key === 'n' || key === 'r')) {
    return true;
  }
  if (ctrl && shift && (key === 'i' || key === 'j' || key === 'c' || key === 'k' || key === 'escape' || key === 'r')) {
    return true;
  }
  return false;
}

const BLOCKED_DESKTOP_PROCESS_MAP = {
  // Remote Desktop & Mirroring
  'anydesk.exe': 'AnyDesk (Remote Desktop)',
  'teamviewer.exe': 'TeamViewer (Remote Desktop)',
  'teamviewer_service.exe': 'TeamViewer (Remote Desktop)',
  'rustdesk.exe': 'RustDesk (Remote Desktop)',
  'ultraviewer_desktop.exe': 'UltraViewer (Remote Desktop)',
  'ultraviewer.exe': 'UltraViewer (Remote Desktop)',
  'parsec.exe': 'Parsec (Remote Desktop)',
  'scrcpy.exe': 'scrcpy (Mirroring HP)',
  'vysor.exe': 'Vysor (Mirroring HP)',
  'apowermirror.exe': 'ApowerMirror (Mirroring)',
  'letsview.exe': 'LetsView (Mirroring)',
  'airdroid.exe': 'AirDroid (Mirroring HP)',
  'totalcontrol.exe': 'Total Control (Mirroring HP)',
  'vncviewer.exe': 'VNC Viewer (Remote Desktop)',
  'vncserver.exe': 'VNC Server (Remote Desktop)',
  'tightvnc.exe': 'TightVNC (Remote Desktop)',
  'tvnserver.exe': 'TightVNC (Remote Desktop)',
  'radmin.exe': 'Radmin (Remote Desktop)',
  'splashtop.exe': 'Splashtop (Remote Desktop)',
  'dwagent.exe': 'DWService Agent (Remote Desktop)',
  // Screen Recorders (Streamers / Video Recorders)
  'obs64.exe': 'OBS Studio (Rekam Layar)',
  'obs32.exe': 'OBS Studio (Rekam Layar)',
  'bdcam.exe': 'Bandicam (Rekam Layar)',
  'camtasia.exe': 'Camtasia (Rekam Layar)',
  'camtasiastudio.exe': 'Camtasia (Rekam Layar)',
  'action.exe': 'Action! (Rekam Layar)',
  'fraps.exe': 'Fraps (Rekam Layar)',
  // Floating Overlays, Always-on-Top Pins & Game Bar
  'powertoys.alwaysontop.exe': 'PowerToys Always on Top (Overlay)',
  'deskpins.exe': 'DeskPins (Jendela Melayang)',
  'turbotop.exe': 'TurboTop (Jendela Melayang)',
  'ontopreplica.exe': 'OnTopReplica (Jendela Melayang)',
  'pureref.exe': 'PureRef (Catatan Melayang)',
  'stickynotes.exe': 'Sticky Notes (Catatan Melayang)',
  'microsoft.notes.exe': 'Sticky Notes (Catatan Melayang)',
  'gamebar.exe': 'Xbox Game Bar (Overlay)',
  'gamebarft.exe': 'Xbox Game Bar (Overlay)',
  // AI Assistants & Messaging Overlays
  'chatgpt.exe': 'ChatGPT Desktop (AI)',
  'claude.exe': 'Claude Desktop (AI)',
  'copilot.exe': 'Microsoft Copilot (AI)',
  'perplexity.exe': 'Perplexity (AI)',
  'chatbox.exe': 'Chatbox (AI)',
  'ollama.exe': 'Ollama (AI)',
  'ollama app.exe': 'Ollama (AI)',
  'jan.exe': 'Jan AI',
  'lmstudio.exe': 'LM Studio (AI)',
  'gemini.exe': 'Gemini Desktop (AI)',
  'cortana.exe': 'Cortana',
  'whatsapp.exe': 'WhatsApp Desktop',
  'telegram.exe': 'Telegram Desktop',
  'discord.exe': 'Discord (Overlay / Chat)',
  'slack.exe': 'Slack (Chat / Overlay)'
};

function findBlockedDesktopProcesses(tasklistCsvOutput) {
  const raw = String(tasklistCsvOutput || '');
  if (!raw.trim()) return [];

  const detected = new Set();
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^"([^"]+)"/);
    const imageName = (match ? match[1] : trimmed.split(',')[0].replace(/"/g, '')).trim().toLowerCase();
    if (BLOCKED_DESKTOP_PROCESS_MAP[imageName]) {
      detected.add(BLOCKED_DESKTOP_PROCESS_MAP[imageName]);
    }

    // Also check window title if verbose tasklist /V is used
    const parts = trimmed.split('","');
    if (parts.length >= 9) {
      const winTitle = (parts[parts.length - 1] || '').replace(/"/g, '').trim().toLowerCase();
      if (winTitle && winTitle !== 'n/a' && !winTitle.includes('exambro')) {
        if (winTitle.includes('chatgpt') || winTitle.includes('claude ai') || winTitle.includes('copilot') || winTitle.includes('perplexity')) {
          detected.add(`AI Assistant di Browser/Window ("${parts[parts.length - 1].replace(/"/g, '').slice(0, 32)}")`);
        } else if (winTitle.includes('anydesk') || winTitle.includes('teamviewer') || winTitle.includes('ultraviewer') || winTitle.includes('rustdesk')) {
          detected.add(`Remote Desktop ("${parts[parts.length - 1].replace(/"/g, '').slice(0, 32)}")`);
        } else if (winTitle.includes('scrcpy') || winTitle.includes('screen mirroring') || winTitle.includes('apowermirror') || winTitle.includes('vysor')) {
          detected.add(`Mirroring HP ("${parts[parts.length - 1].replace(/"/g, '').slice(0, 32)}")`);
        }
      }
    }
  }
  return Array.from(detected);
}

const BLUETOOTH_AUDIO_SERVICES = new Set(['btha2dp', 'bthhfenum', 'bthhfaud', 'bthavrcptg']);

function findBluetoothAudioDevices(pnpOutput) {
  const raw = String(pnpOutput || '');
  if (!raw.trim()) return [];

  const detected = new Set();
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('|');
    const devClass = String(parts[0] || '').trim().toLowerCase();
    const service = String(parts[1] || '').trim().toLowerCase();
    const friendlyName = String(parts.slice(2).join('|') || '').trim();
    const lowerName = friendlyName.toLowerCase();

    if (BLUETOOTH_AUDIO_SERVICES.has(service)) {
      detected.add(friendlyName || 'Perangkat Audio Bluetooth');
      continue;
    }

    if (
      devClass === 'audioendpoint' &&
      (lowerName.includes('bluetooth') ||
        lowerName.includes('hands-free') ||
        lowerName.includes('ag audio') ||
        lowerName.includes('a2dp') ||
        lowerName.includes('avrcp') ||
        lowerName.includes('airpods') ||
        lowerName.includes('galaxy buds') ||
        lowerName.includes('redmi buds') ||
        lowerName.includes('earbuds') ||
        lowerName.includes('tws') ||
        ((lowerName.includes('headphone') || lowerName.includes('headset') || lowerName.includes('earphone')) &&
          !lowerName.includes('speaker')))
    ) {
      detected.add(friendlyName || 'Headset / Earphone Terhubung');
    }
  }
  return Array.from(detected);
}

function evaluateDesktopSecurity({ displayCount = 1, blockedProcesses = [], bluetoothAudioDevices = [] } = {}) {
  const reasons = [];
  if (displayCount > 1) {
    reasons.push({
      title: `Terdeteksi ${displayCount} Monitor / Proyektor Aktif`,
      fix: 'Cabut kabel monitor eksternal atau proyektor tambahan, atau tekan tombol Windows + P lalu pilih opsi "PC screen only".'
    });
  }

  if (Array.isArray(blockedProcesses) && blockedProcesses.length > 0) {
    reasons.push({
      title: `Aplikasi Terlarang Terdeteksi Aktif: ${blockedProcesses.join(', ')}`,
      fix: 'Tutup aplikasi AI (ChatGPT/Copilot/Claude), remote desktop (AnyDesk/TeamViewer/scrcpy), atau perekam layar tersebut dari Taskbar atau Task Manager.'
    });
  }

  if (Array.isArray(bluetoothAudioDevices) && bluetoothAudioDevices.length > 0) {
    reasons.push({
      title: `Perangkat Audio / Headset Terhubung (${bluetoothAudioDevices.join(', ')})`,
      fix: 'Putuskan koneksi Bluetooth dan cabut earphone/headset kabel/dummy jack agar suara peringatan pengawas terdengar jelas di speaker laptop/komputer.'
    });
  }

  return {
    ok: reasons.length === 0,
    securityBlocked: reasons.length > 0,
    reasons,
    error: reasons.map((r, i) => `${i + 1}. ${r.title} → Solusi: ${r.fix}`).join('\n')
  };
}

const ANTI_COPY_CSS = [
  'html, body, *, *::before, *::after {',
  '  -webkit-user-select: none !important;',
  '  user-select: none !important;',
  '  -webkit-touch-callout: none !important;',
  '  -webkit-user-drag: none !important;',
  '}',
  'input, textarea, [contenteditable="true"], [contenteditable=""] {',
  '  -webkit-user-select: text !important;',
  '  user-select: text !important;',
  '}',
  '::selection {',
  '  background: transparent !important;',
  '  color: inherit !important;',
  '}',
  'input::selection, textarea::selection, [contenteditable="true"]::selection, [contenteditable=""]::selection {',
  '  background: #b3d4fc !important;',
  '  color: inherit !important;',
  '}',
  'a[href*="accounts.google.com"], a[href*="support.google.com"], a[href*="policies.google.com"],',
  '[data-exambro-locked-link="true"], [data-exambro-locked-link="true"] * {',
  '  pointer-events: none !important;',
  '  cursor: default !important;',
  '}',
  'div.geS5n, div.m7w29c {',
  '  background-color: #ffffff !important;',
  '  opacity: 1 !important;',
  '  border: 1px solid #cbd5e1 !important;',
  '  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08) !important;',
  '}',
  '.M7eMe, .HoXoMd, .gubaDc, .cBGGJ, .aDTYNe, .ulDsOb, .OIC90c,',
  'div[role="listitem"] [role="heading"], div[role="listitem"] p,',
  'div.geS5n input:not([type="hidden"]), div.geS5n textarea {',
  '  color: #0f172a !important;',
  '  opacity: 1 !important;',
  '  text-shadow: none !important;',
  '  -webkit-font-smoothing: antialiased !important;',
  '}'
].join(' ');

function getAntiCopyScript() {
  return `
    (function() {
      function isEditableTarget(node) {
        var el = node && node.nodeType === 3 ? node.parentElement : node;
        if (!el || el.nodeType !== 1) return false;
        var tag = el.tagName ? el.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable) return true;
        if (el.closest) {
          return Boolean(el.closest('input, textarea, [contenteditable="true"], [contenteditable=""]'));
        }
        return false;
      }

      function isProtectedText(text) {
        if (!text) return false;
        var t = text.replace(/\\s+/g, ' ').trim();
        return t === 'login ke google' ||
          t === 'sign in to google' ||
          t === 'pelajari lebih lanjut' ||
          t === 'learn more' ||
          t.indexOf('login ke google') !== -1 ||
          t.indexOf('sign in to google') !== -1 ||
          t.indexOf('pelajari lebih lanjut') !== -1 ||
          t.indexOf('learn more') !== -1;
      }

      function isProtectedNoticeLink(el) {
        if (!el || el.nodeType !== 1) return false;
        if (el.getAttribute && el.getAttribute('data-exambro-locked-link') === 'true') {
          return true;
        }
        var href = (el.getAttribute && (el.getAttribute('href') || el.getAttribute('data-orig-href') || '')) || '';
        var hrefLower = href.toLowerCase();
        if (hrefLower.indexOf('accounts.google.com') !== -1 ||
            hrefLower.indexOf('support.google.com') !== -1 ||
            hrefLower.indexOf('policies.google.com') !== -1) {
          return true;
        }
        if (el.querySelector && el.querySelector('input, textarea, [role="listitem"], [role="radiogroup"], [role="listbox"]')) {
          return false;
        }
        var text = (el.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
        return text.length > 0 && text.length <= 160 && isProtectedText(text);
      }

      function neutralizeElement(el) {
        if (!el || el.nodeType !== 1) return;
        if (el.querySelector && el.querySelector('input, textarea, [role="listitem"], [role="radiogroup"], [role="listbox"]')) {
          return;
        }
        try {
          if (el.tagName && el.tagName.toUpperCase() === 'A') {
            if (el.hasAttribute('href') && el.getAttribute('href') !== 'javascript:void(0)') {
              el.setAttribute('data-orig-href', el.getAttribute('href'));
              el.setAttribute('href', 'javascript:void(0)');
            }
          }
          el.setAttribute('data-exambro-locked-link', 'true');
          el.setAttribute('tabindex', '-1');
          el.setAttribute('aria-disabled', 'true');
          el.style.setProperty('pointer-events', 'none', 'important');
          el.style.setProperty('cursor', 'default', 'important');
          if (el.hasAttribute('jsaction')) el.removeAttribute('jsaction');
          if (el.hasAttribute('target')) el.removeAttribute('target');
          if (el.hasAttribute('role')) el.removeAttribute('role');
          el.onclick = function(ev) {
            if (ev) {
              ev.preventDefault();
              if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
              ev.stopPropagation();
            }
            return false;
          };
        } catch (_) {}
      }

      function lockNoticeLinks(doc) {
        if (!doc) return;
        try {
          var candidates = doc.querySelectorAll('a[href]:not([data-exambro-checked="1"]), [role="link"]:not([data-exambro-checked="1"]), [role="button"]:not([data-exambro-checked="1"]), span[jsaction]:not([data-exambro-checked="1"]), [data-exambro-locked-link="true"]:not([data-exambro-checked="1"])');
          for (var i = 0; i < candidates.length; i++) {
            var el = candidates[i];
            if (el.getAttribute && (el.getAttribute('data-exambro-checked') === '1' || el.getAttribute('data-exambro-locked-link') === 'true')) {
              if (el.setAttribute) el.setAttribute('data-exambro-checked', '1');
              continue;
            }
            if (isProtectedNoticeLink(el)) {
              if (el.tagName && (el.tagName.toUpperCase() === 'DIV' || el.tagName.toUpperCase() === 'SECTION')) {
                var txt = (el.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
                if (txt.length > 160) {
                  el.setAttribute('data-exambro-checked', '1');
                  continue;
                }
              }
              neutralizeElement(el);
              if (el.setAttribute) el.setAttribute('data-exambro-checked', '1');
              if (el.querySelectorAll) {
                var inner = el.querySelectorAll('*');
                for (var j = 0; j < inner.length; j++) {
                  neutralizeElement(inner[j]);
                  if (inner[j].setAttribute) inner[j].setAttribute('data-exambro-checked', '1');
                }
              }
            } else if (el.setAttribute) {
              el.setAttribute('data-exambro-checked', '1');
            }
          }
        } catch (_) {}
      }

      function findLockedAncestor(node) {
        var cur = node;
        var depth = 0;
        while (cur && depth < 6) {
          if (cur.nodeType === 1) {
            if (cur.getAttribute && cur.getAttribute('data-exambro-locked-link') === 'true') {
              return cur;
            }
            var tag = cur.tagName ? cur.tagName.toUpperCase() : '';
            var role = cur.getAttribute ? cur.getAttribute('role') : '';
            if ((tag === 'A' || role === 'link' || role === 'button') && isProtectedNoticeLink(cur)) {
              return cur;
            }
          }
          cur = cur.parentNode;
          depth++;
        }
        return null;
      }

      function applyAntiCopyToDoc(doc) {
        if (!doc) return;
        try {
          if (!doc.getElementById('exambro-anticopy-style')) {
            var style = doc.createElement('style');
            style.id = 'exambro-anticopy-style';
            style.textContent = ${JSON.stringify(ANTI_COPY_CSS)};
            var target = doc.head || doc.documentElement;
            if (target) target.appendChild(style);
          }
          lockNoticeLinks(doc);

          var win = doc.defaultView || window;
          if (win && !win.__exambroOpenPatched) {
            win.__exambroOpenPatched = true;
            var origOpen = win.open;
            win.open = function(openUrl) {
              var u = (openUrl || '').toString().toLowerCase();
              if (u.indexOf('accounts.google.com') !== -1 ||
                  u.indexOf('support.google.com') !== -1 ||
                  u.indexOf('policies.google.com') !== -1) {
                return null;
              }
              return origOpen ? origOpen.apply(win, arguments) : null;
            };
          }

          if (!doc.__exambroAntiCopyAttached) {
            doc.__exambroAntiCopyAttached = true;
            var blockEvent = function(e) {
              e.preventDefault();
              e.stopPropagation();
              return false;
            };
            var clearDisallowedSelection = function() {
              try {
                if (isEditableTarget(doc.activeElement)) return;
                var w = doc.defaultView || window;
                var sel = w && w.getSelection ? w.getSelection() : (doc.getSelection ? doc.getSelection() : null);
                if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
                  if (!isEditableTarget(sel.anchorNode) && !isEditableTarget(sel.focusNode)) {
                    sel.removeAllRanges();
                  }
                }
              } catch (_) {}
            };
            var selTimer = null;
            var scheduleSelectionClear = function() {
              if (isEditableTarget(doc.activeElement) || selTimer) return;
              selTimer = setTimeout(function() {
                selTimer = null;
                clearDisallowedSelection();
              }, 60);
            };
            var blockLockedLinkEvent = function(e) {
              if (findLockedAncestor(e.target)) {
                e.preventDefault();
                if (e.stopImmediatePropagation) e.stopImmediatePropagation();
                e.stopPropagation();
                return false;
              }
            };
            var lockedEvents = ['click', 'auxclick', 'dblclick', 'keydown'];
            for (var k = 0; k < lockedEvents.length; k++) {
              doc.addEventListener(lockedEvents[k], blockLockedLinkEvent, true);
            }
            doc.addEventListener('copy', blockEvent, true);
            doc.addEventListener('cut', blockEvent, true);
            doc.addEventListener('paste', blockEvent, true);
            doc.addEventListener('contextmenu', blockEvent, true);
            doc.addEventListener('dragstart', blockEvent, true);
            doc.addEventListener('mousedown', function(e) {
              if (e.detail > 1 && !isEditableTarget(e.target)) {
                e.preventDefault();
                clearDisallowedSelection();
                return false;
              }
            }, true);
            doc.addEventListener('dblclick', function(e) {
              if (!isEditableTarget(e.target)) {
                e.preventDefault();
                clearDisallowedSelection();
                return false;
              }
            }, true);
            doc.addEventListener('selectstart', function(e) {
              if (!isEditableTarget(e.target)) {
                e.preventDefault();
                e.stopPropagation();
                clearDisallowedSelection();
                return false;
              }
            }, true);
            doc.addEventListener('selectionchange', scheduleSelectionClear, true);
            doc.addEventListener('keydown', function(e) {
              if (isEditableTarget(e.target)) return;
              var key = e.key || '';
              if (
                (e.shiftKey && /^(Arrow|Home|End|PageUp|PageDown)/i.test(key)) ||
                ((e.ctrlKey || e.metaKey) && /^(a|c|x)$/i.test(key))
              ) {
                e.preventDefault();
                e.stopPropagation();
                clearDisallowedSelection();
                return false;
              }
            }, true);
            clearDisallowedSelection();
          }

          if (doc.querySelectorAll) {
            var frames = doc.querySelectorAll('iframe');
            for (var f = 0; f < frames.length; f++) {
              try {
                if (frames[f].contentDocument) {
                  applyAntiCopyToDoc(frames[f].contentDocument);
                }
              } catch (_) {}
            }
          }
        } catch (_) {}
      }

      applyAntiCopyToDoc(document);

      if (!window.__exambroNoticeObserverInstalled && typeof MutationObserver !== 'undefined') {
        window.__exambroNoticeObserverInstalled = true;
        var lockTimer = null;
        var observer = new MutationObserver(function(mutations) {
          var hasAdded = false;
          for (var m = 0; m < mutations.length; m++) {
            if (mutations[m].addedNodes && mutations[m].addedNodes.length > 0) {
              hasAdded = true;
              break;
            }
          }
          if (!hasAdded || lockTimer) return;
          lockTimer = setTimeout(function() {
            lockTimer = null;
            lockNoticeLinks(document);
          }, 450);
        });
        var root = document.documentElement || document.body;
        if (root) {
          observer.observe(root, { childList: true, subtree: true });
        }
      }
    })();
  `;
}

function getFormExtractorScript() {
  return `
    (function() {
      function matchesPasswordKeyword(text) {
        if (!text) return false;
        var t = text.replace(/\\s+/g, ' ').trim().toLowerCase();
        return t.indexOf('password') !== -1 ||
          t.indexOf('pasword') !== -1 ||
          t.indexOf('passcode') !== -1 ||
          t.indexOf('kata sandi') !== -1 ||
          t.indexOf('sandi') !== -1 ||
          t.indexOf('token') !== -1 ||
          t.indexOf('kode ujian') !== -1 ||
          t.indexOf('kode akses') !== -1 ||
          t.indexOf('kode masuk') !== -1 ||
          t.indexOf('kode soal') !== -1 ||
          t.indexOf('kode jenjang') !== -1 ||
          t.indexOf('pin ujian') !== -1 ||
          t.indexOf('pin akses') !== -1 ||
          t.indexOf('pin jenjang') !== -1;
      }

      function isLikelyQuizQuestion(titleLower) {
        if (!titleLower) return false;
        if (titleLower.indexOf('?') !== -1) return true;
        if (/^\\d+[.)\\s]/.test(titleLower)) return true;
        return titleLower.indexOf('apa ') !== -1 ||
          titleLower.indexOf('apakah') !== -1 ||
          titleLower.indexOf('mengapa') !== -1 ||
          titleLower.indexOf('bagaimana') !== -1 ||
          titleLower.indexOf('manakah') !== -1 ||
          titleLower.indexOf('berikut') !== -1 ||
          titleLower.indexOf('fungsi ') !== -1 ||
          titleLower.indexOf('pengertian ') !== -1 ||
          titleLower.indexOf('kecuali') !== -1 ||
          titleLower.indexOf('yang dimaksud') !== -1;
      }

      function isExcludedNameTitle(titleLower) {
        return titleLower.indexOf('nama sekolah') !== -1 ||
          titleLower.indexOf('nama madrasah') !== -1 ||
          titleLower.indexOf('nama lembaga') !== -1 ||
          titleLower.indexOf('nama instansi') !== -1 ||
          titleLower.indexOf('nama guru') !== -1 ||
          titleLower.indexOf('nama pengawas') !== -1 ||
          titleLower.indexOf('nama mapel') !== -1 ||
          titleLower.indexOf('nama mata pelajaran') !== -1 ||
          titleLower.indexOf('nama pelajaran') !== -1 ||
          titleLower.indexOf('nama ujian') !== -1 ||
          titleLower.indexOf('nama kelas') !== -1 ||
          titleLower.indexOf('nama rombel') !== -1 ||
          titleLower.indexOf('nama kelompok') !== -1 ||
          titleLower.indexOf('nama jurusan') !== -1 ||
          titleLower.indexOf('nama ruangan') !== -1 ||
          titleLower.indexOf('nama ruang') !== -1;
      }

      function getNameTitlePriority(titleLower) {
        if (!titleLower || titleLower.length > 140) return 0;
        if (isExcludedNameTitle(titleLower)) return 0;
        if (
          titleLower.indexOf('nama lengkap') !== -1 ||
          titleLower.indexOf('nama siswa') !== -1 ||
          titleLower.indexOf('nama peserta') !== -1 ||
          titleLower.indexOf('nama murid') !== -1 ||
          titleLower.indexOf('nama santri') !== -1 ||
          titleLower.indexOf('pilih nama') !== -1 ||
          titleLower.indexOf('daftar nama') !== -1
        ) {
          return 3;
        }
        if (titleLower.indexOf('nama') !== -1) {
          return 2;
        }
        if (
          titleLower.indexOf('pilih siswa') !== -1 ||
          titleLower.indexOf('pilih peserta') !== -1 ||
          titleLower.indexOf('peserta ujian') !== -1
        ) {
          return 1;
        }
        return 0;
      }

      function cleanCandidateValue(raw) {
        var v = String(raw || '').replace(/\\s+/g, ' ').trim();
        if (!v || v.length > 80) return '';
        var low = v.toLowerCase();
        if (
          low === '__other_option__' ||
          low === 'pilih' ||
          low === 'choose' ||
          low === 'select' ||
          low.indexOf('-- pilih') !== -1 ||
          low.indexOf('pilih ') === 0 ||
          low.indexOf('opsi ') === 0 ||
          low.indexOf('yang lain') === 0 ||
          low === 'cbt mts bunyu' ||
          low === 'cbt mts alkhairaat bunyu'
        ) {
          return '';
        }
        return v;
      }

      function readItemChoiceValue(item, textInput) {
        if (textInput && textInput.value) {
          var tv = cleanCandidateValue(textInput.value);
          if (tv) return tv;
        }
        var radio = item.querySelector('div[role="radio"][aria-checked="true"]');
        if (radio) {
          var rawRadioAttr = radio.getAttribute('data-value') || '';
          var radioLabelEl = radio.querySelector('.aDTYNe, .ulDsOb, span');
          var rawRadio = (rawRadioAttr && rawRadioAttr !== '__other_option__' ? rawRadioAttr : '') ||
            (radioLabelEl ? radioLabelEl.textContent : '') ||
            radio.textContent;
          var rv = cleanCandidateValue(rawRadio);
          if (rv) return rv;
        }
        var nativeRadio = item.querySelector('input[type="radio"]:checked');
        if (nativeRadio) {
          var nrLabel = nativeRadio.closest ? nativeRadio.closest('label') : null;
          var nrv = cleanCandidateValue(nativeRadio.value || (nrLabel ? nrLabel.textContent : ''));
          if (nrv) return nrv;
        }
        var primaryOpts = item.querySelectorAll(
          'div[role="option"][aria-selected="true"], div[role="listbox"] div[aria-selected="true"]'
        );
        for (var i = 0; i < primaryOpts.length; i++) {
          var opt = primaryOpts[i];
          var dataVal = opt.getAttribute('data-value') || '';
          var labelSpan = opt.querySelector('.vRMGwf, span');
          var rawOpt = (dataVal && dataVal !== '__other_option__' ? dataVal : '') ||
            (labelSpan ? labelSpan.textContent : '') ||
            opt.textContent;
          var ov = cleanCandidateValue(rawOpt);
          if (ov) return ov;
        }
        var fallbackOpts = item.querySelectorAll('div[role="listbox"] .KKjvXb');
        for (var j = 0; j < fallbackOpts.length; j++) {
          var fOpt = fallbackOpts[j];
          var fDataVal = fOpt.getAttribute('data-value') || '';
          var fLabelSpan = fOpt.querySelector('.vRMGwf, span');
          var fRawOpt = (fDataVal && fDataVal !== '__other_option__' ? fDataVal : '') ||
            (fLabelSpan ? fLabelSpan.textContent : '') ||
            fOpt.textContent;
          var fov = cleanCandidateValue(fRawOpt);
          if (fov) return fov;
        }
        var combobox = item.querySelector('div[role="combobox"]');
        if (combobox) {
          var cbSpan = combobox.querySelector('.vRMGwf, span');
          var cv = cleanCandidateValue((cbSpan ? cbSpan.textContent : '') || combobox.textContent);
          if (cv) return cv;
        }
        var selectEl = item.querySelector('select');
        if (selectEl && selectEl.selectedIndex >= 0) {
          var selOpt = selectEl.options && selectEl.options[selectEl.selectedIndex];
          var selRaw = (selOpt ? (selOpt.text || selOpt.value) : '') || selectEl.value;
          var sv = cleanCandidateValue(selRaw);
          if (sv) return sv;
        }
        return '';
      }

      function emitMeta(type, value) {
        try {
          console.debug('__EXAMBRO_META__:' + JSON.stringify({ type: type, value: value }));
        } catch (_) {}
      }

      function notifyName(val) {
        var t = (val || '').trim();
        if (t && window.__exambroLastSentName !== t) {
          window.__exambroLastSentName = t;
          emitMeta('studentName', t);
        }
      }

      function notifyPassword(val) {
        var t = (val || '').trim();
        if (t && t.length <= 40 && window.__exambroLastSentPwd !== t) {
          window.__exambroLastSentPwd = t;
          emitMeta('formPassword', t);
        }
      }

      function notifyFormFilled() {
        if (!window.__exambroFormFilledNotified) {
          window.__exambroFormFilledNotified = true;
          emitMeta('formFilled', '1');
        }
      }

      function isVisibleControl(el) {
        if (!el || el.nodeType !== 1 || el.disabled) return false;
        if (el.offsetParent === null && (!el.getClientRects || el.getClientRects().length === 0)) {
          return false;
        }
        return true;
      }

      function hasAnyFilledFormData() {
        try {
          if (window.location && String(window.location.href || '').toLowerCase().indexOf('/formresponse') !== -1) {
            return true;
          }

          var textFields = document.querySelectorAll(
            'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), textarea, [contenteditable="true"], [contenteditable=""]'
          );
          for (var i = 0; i < textFields.length; i++) {
            var tf = textFields[i];
            if (!isVisibleControl(tf)) continue;
            var rawVal = tf.isContentEditable ? (tf.textContent || '') : (tf.value || '');
            if (rawVal.trim().length > 0) {
              return true;
            }
          }

          var listItems = document.querySelectorAll('div[role="listitem"]');
          var choiceScope = listItems.length > 0 ? listItems : [document];
          for (var s = 0; s < choiceScope.length; s++) {
            var root = choiceScope[s];
            var checked = root.querySelectorAll(
              'div[role="radio"][aria-checked="true"], div[role="checkbox"][aria-checked="true"], input[type="radio"]:checked, input[type="checkbox"]:checked'
            );
            for (var c = 0; c < checked.length; c++) {
              if (isVisibleControl(checked[c])) {
                return true;
              }
            }

            var selectedOpts = root.querySelectorAll(
              'div[role="option"][aria-selected="true"], div[role="listbox"] div[aria-selected="true"], div[role="listbox"] .KKjvXb'
            );
            for (var o = 0; o < selectedOpts.length; o++) {
              var opt = selectedOpts[o];
              var labelSpan = opt.querySelector('.vRMGwf, span');
              var rawOpt = opt.getAttribute('data-value') || (labelSpan ? labelSpan.textContent : '') || opt.textContent;
              if (cleanCandidateValue(rawOpt)) {
                return true;
              }
            }

            var selects = root.querySelectorAll('select');
            for (var sl = 0; sl < selects.length; sl++) {
              var selEl = selects[sl];
              if (isVisibleControl(selEl) && selEl.selectedIndex > 0 && cleanCandidateValue(selEl.value)) {
                return true;
              }
            }
          }
        } catch (_) {}
        return false;
      }

      function hasAnyPasswordFieldInDom() {
        try {
          var direct = document.querySelector('input[type="password"], input[name*="pass" i], input[name*="token" i], input[id*="pass" i], input[id*="token" i]');
          if (direct && isVisibleControl(direct)) return true;
          var items = document.querySelectorAll('div[role="listitem"], div[data-params], div[role="list"] > div');
          for (var i = 0; i < items.length; i++) {
            var item = items[i];
            var headingEl = item.querySelector('[role="heading"], .M7eMe, .HoXoMd');
            var headingText = headingEl ? (headingEl.textContent || '') : '';
            var titleText = (headingText || item.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
            var textInput = item.querySelector('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea');
            var inputHint = textInput ? ((textInput.getAttribute('aria-label') || '') + ' ' + (textInput.getAttribute('placeholder') || '')).toLowerCase() : '';
            if ((titleText.length > 0 && titleText.length <= 80 && matchesPasswordKeyword(titleText)) || matchesPasswordKeyword(inputHint)) {
              if (isVisibleControl(textInput || item)) return true;
            }
          }
        } catch (_) {}
        return false;
      }

      function hasAnyNameFieldInDom() {
        try {
          var items = document.querySelectorAll('div[role="listitem"], div[data-params], div[role="list"] > div');
          for (var i = 0; i < items.length; i++) {
            var item = items[i];
            var headingEl = item.querySelector('[role="heading"], .M7eMe, .HoXoMd');
            var headingText = headingEl ? (headingEl.textContent || '') : '';
            var titleText = (headingText || item.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
            var textInput = item.querySelector('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea');
            var inputHint = textInput ? ((textInput.getAttribute('aria-label') || '') + ' ' + (textInput.getAttribute('placeholder') || '')).toLowerCase() : '';
            if (getNameTitlePriority(titleText) > 0 || (inputHint && getNameTitlePriority(inputHint) > 0)) {
              if (isVisibleControl(textInput || item)) return true;
            }
          }
        } catch (_) {}
        return false;
      }

      function extractFormFields() {
        var passwordSent = Boolean(window.__exambroLastSentPwd);
        var nameSent = Boolean(window.__exambroLastSentName);
        var formFilledSent = Boolean(window.__exambroFormFilledNotified);

        // Retain exact pattern for tests; only exit early if neither password nor name field is present in DOM
        if (passwordSent && nameSent && formFilledSent) {
          if (!hasAnyPasswordFieldInDom() && !hasAnyNameFieldInDom()) {
            return;
          }
        }

        var bestName = '';
        var bestNameScore = 0;

        if (!formFilledSent && hasAnyFilledFormData()) {
          notifyFormFilled();
        }

        var listItems = document.querySelectorAll('div[role="listitem"]');
        var items = listItems.length > 0
          ? listItems
          : document.querySelectorAll('div[data-params], div[role="list"] > div');

        for (var i = 0; i < items.length; i++) {
          var item = items[i];
          var headingEl = item.querySelector('[role="heading"], .M7eMe, .HoXoMd');
          var headingText = headingEl ? (headingEl.textContent || '') : '';
          var rawItemText = headingText ? '' : (item.textContent || '');
          var titleText = (headingText || rawItemText).replace(/\\s+/g, ' ').trim().toLowerCase();
          var textInput = item.querySelector('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea');
          var inputHint = textInput ? ((textInput.getAttribute('aria-label') || '') + ' ' + (textInput.getAttribute('placeholder') || '')).toLowerCase() : '';

          if (!item.querySelector('div[role="checkbox"]')) {
            var hasRadioChoice = Boolean(item.querySelector('div[role="radio"]'));
            var isPasswordTitle = (titleText.length > 0 && titleText.length <= 80 && matchesPasswordKeyword(titleText) && (!hasRadioChoice || !isLikelyQuizQuestion(titleText))) ||
              matchesPasswordKeyword(inputHint);
            if (isPasswordTitle) {
              var pwdVal = readItemChoiceValue(item, textInput);
              if (pwdVal.length > 0 && pwdVal.length <= 40) {
                notifyPassword(pwdVal);
                notifyFormFilled();
              }
            }
          }

          var nameScore = getNameTitlePriority(titleText);
          if (nameScore === 0 && inputHint) {
            nameScore = getNameTitlePriority(inputHint);
          }
          if (nameScore > bestNameScore) {
            var candidateName = readItemChoiceValue(item, textInput);
            if (candidateName) {
              bestName = candidateName;
              bestNameScore = nameScore;
            }
          }
        }

        if (bestName) {
          notifyName(bestName);
          notifyFormFilled();
        }

        var directPwd = document.querySelector('input[type="password"], input[name*="pass" i], input[name*="token" i], input[id*="pass" i], input[id*="token" i]');
        if (directPwd && directPwd.value) {
          var directVal = cleanCandidateValue(directPwd.value);
          if (directVal.length > 0 && directVal.length <= 40) {
            notifyPassword(directVal);
            notifyFormFilled();
          }
        }
      }

      extractFormFields();
      if (!window.__exambroFieldExtractorInstalled) {
        window.__exambroFieldExtractorInstalled = true;
        var debounceTimer = null;
        var scheduleExtract = function(immediate) {
          if (!window.__exambroFormFilledNotified && hasAnyFilledFormData()) {
            notifyFormFilled();
          }
          if (immediate === true) {
            if (debounceTimer) {
              clearTimeout(debounceTimer);
              debounceTimer = null;
            }
            extractFormFields();
            return;
          }
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(function() {
            debounceTimer = null;
            extractFormFields();
          }, 120);
        };
        var markUserChange = function(ev) {
          var t = ev && ev.target;
          if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
            if (t.type === 'checkbox' || t.type === 'radio') {
              if (t.checked) notifyFormFilled();
            } else {
              var val = t.isContentEditable ? (t.textContent || '') : (t.value || '');
              if (val.trim().length > 0) notifyFormFilled();
            }
          }
          scheduleExtract(false);
        };
        document.addEventListener('input', markUserChange, true);
        document.addEventListener('change', function(ev) {
          markUserChange(ev);
          scheduleExtract(true);
        }, true);
        document.addEventListener('blur', function() {
          scheduleExtract(true);
        }, true);
        document.addEventListener('focusout', function() {
          scheduleExtract(true);
        }, true);
        document.addEventListener('paste', function() {
          setTimeout(function() { scheduleExtract(true); }, 20);
        }, true);
        document.addEventListener('click', function(e) {
          var el = e && e.target;
          var isInteractiveChoiceOrBtn = el && (
            (el.getAttribute && (el.getAttribute('role') === 'button' || el.getAttribute('type') === 'submit')) ||
            (el.closest && Boolean(el.closest('div[role="button"], button, [role="radio"], [role="option"], [role="listbox"], select, .MocG8c, .KKjvXb, .uArJ5e')))
          );
          if (isInteractiveChoiceOrBtn) {
            scheduleExtract(true);
            setTimeout(extractFormFields, 80);
            setTimeout(extractFormFields, 260);
          } else {
            scheduleExtract(false);
          }
        }, true);
        document.addEventListener('submit', function() {
          notifyFormFilled();
          scheduleExtract(true);
        }, true);
        window.addEventListener('beforeunload', function() {
          extractFormFields();
        }, true);
        window.addEventListener('pagehide', function() {
          extractFormFields();
        }, true);
        if (typeof MutationObserver !== 'undefined') {
          var extractTimer = null;
          var obs = new MutationObserver(function() {
            if (extractTimer) return;
            extractTimer = setTimeout(function() {
              extractTimer = null;
              extractFormFields();
            }, 140);
          });
          var rootEl = document.body || document.documentElement;
          if (rootEl) {
            obs.observe(rootEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-checked', 'class'] });
          }
        }
        setInterval(extractFormFields, 800);
      }
    })();
  `;
}

module.exports = {
  DEFAULT_EXIT_PASSWORD,
  MIN_PASSWORD_LENGTH,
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
  evaluateDesktopSecurity,
  getAntiCopyScript,
  getFormExtractorScript
};
