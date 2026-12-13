(function () {
  const api = window.exambroDesktop;

  const dashboardView = document.getElementById('dashboard-view');
  const examView = document.getElementById('exam-view');
  const examWebview = document.getElementById('exam-webview');

  const urlEntryCard = document.getElementById('url-entry-card');
  const urlForm = document.getElementById('exam-url-form');
  const urlInput = document.getElementById('exam-url-input');
  const urlStatusText = document.getElementById('url-status-text');
  const urlErrorText = document.getElementById('url-error-text');
  const btnPasteUrl = document.getElementById('btn-paste-url');
  const directQrFileInput = document.getElementById('direct-qr-file-input');

  const networkBadge = document.getElementById('network-badge');
  const lockBadge = document.getElementById('lock-badge');

  const logoCanvas = document.getElementById('logo-watermark-canvas');
  const nameWatermarkLayer = document.getElementById('name-watermark-layer');
  const nameWatermarkText = document.getElementById('name-watermark-text');
  const examLoadBarWrap = document.getElementById('exam-load-bar-wrap');
  const examLoadBarFill = document.getElementById('exam-load-bar-fill');
  const examRefreshIndicator = document.getElementById('exam-refresh-indicator');
  const examRefreshPercent = document.getElementById('exam-refresh-percent');

  const modalQr = document.getElementById('modal-qr');
  const qrVideo = document.getElementById('qr-video');
  const qrCaptureCanvas = document.getElementById('qr-capture-canvas');
  const qrCameraStatus = document.getElementById('qr-camera-status');
  const qrFileInput = document.getElementById('qr-file-input');
  const qrResultMsg = document.getElementById('qr-result-msg');

  const modalDevice = document.getElementById('modal-device');
  const deviceCheckBody = document.getElementById('device-check-body');

  const modalProctor = document.getElementById('modal-proctor');
  const proctorCurrent = document.getElementById('proctor-current');
  const proctorEnabledToggle = document.getElementById('proctor-enabled-toggle');
  const proctorNew = document.getElementById('proctor-new');
  const proctorConfirm = document.getElementById('proctor-confirm');
  const proctorFeedback = document.getElementById('proctor-feedback');

  const modalGuide = document.getElementById('modal-guide');
  const modalExamSettings = document.getElementById('modal-exam-settings');
  const settingStudentName = document.getElementById('setting-student-name');

  const modalExitExam = document.getElementById('modal-exit-exam');
  const exitExamForm = document.getElementById('exit-exam-form');
  const exitPasswordInput = document.getElementById('exit-password-input');
  const btnToggleExitPassword = document.getElementById('btn-toggle-exit-password');
  const iconEyeOpen = document.getElementById('icon-eye-open');
  const iconEyeClosed = document.getElementById('icon-eye-closed');
  const exitErrorText = document.getElementById('exit-error-text');
  const exitHintText = document.getElementById('exit-hint-text');

  const modalViolation = document.getElementById('modal-violation');
  const violationTitle = document.getElementById('violation-title');
  const violationReason = document.getElementById('violation-reason');
  const modalSecurityBlock = document.getElementById('modal-security-block');
  const securityReasonsList = document.getElementById('security-block-reasons-list');
  const btnRecheckSecurity = document.getElementById('btn-recheck-security');
  const securityAlertBanner = document.getElementById('security-alert-banner');
  const btnOpenSecurityModal = document.getElementById('btn-open-security-modal');
  let pendingExamLaunchUrl = '';
  let lastDetectedReasons = [];

  const updateBanner = document.getElementById('update-banner');
  const updateBannerTitle = document.getElementById('update-banner-title');
  const updateBannerDesc = document.getElementById('update-banner-desc');
  const dashboardUpdateFeedback = document.getElementById('dashboard-update-feedback');
  const appVersionLabel = document.getElementById('app-version-label');
  const modalUpdate = document.getElementById('modal-update');
  const updateModalTitle = document.getElementById('update-modal-title');
  const updateVersionSummary = document.getElementById('update-version-summary');
  const updateReleaseNotes = document.getElementById('update-release-notes');
  const updateProgressWrap = document.getElementById('update-progress-wrap');
  const updateProgressFill = document.getElementById('update-progress-fill');
  const updateProgressText = document.getElementById('update-progress-text');
  const updateStatusMsg = document.getElementById('update-status-msg');
  const btnCloseUpdateX = document.getElementById('btn-close-update-x');
  const btnUpdateLater = document.getElementById('btn-update-later');
  const btnUpdateDownload = document.getElementById('btn-update-download');
  const btnUpdateOpenPortal = document.getElementById('btn-update-open-portal');

  let qrStream = null;
  let qrScanRaf = null;
  let hasCapturedFormPassword = false;
  let hasFilledFormData = false;
  let latestUpdateInfo = null;
  let downloadedUpdatePath = '';

  const watermarkPrefs = {
    studentName: '',
    logoOpacity: 0.11,
    nameOpacity: 0.16,
    nameSizePx: 30,
    speedSec: 12
  };

  const savedTextPrefs = (() => {
    try {
      const stored = localStorage.getItem('exambro_exam_text_prefs');
      return stored ? JSON.parse(stored) : null;
    } catch (_) {
      return null;
    }
  })();

  const examTextPrefs = {
    examFontSize: (savedTextPrefs && savedTextPrefs.examFontSize) || '115',
    examSharpness: (savedTextPrefs && savedTextPrefs.examSharpness) || 'sharp',
    examCardContrast: (savedTextPrefs && savedTextPrefs.examCardContrast) || 'high'
  };

  function syncExamTextChipsUi() {
    document.querySelectorAll('.chip-row[data-group^="exam"]').forEach((row) => {
      const group = row.getAttribute('data-group');
      const currentVal = examTextPrefs[group];
      if (!currentVal) return;
      row.querySelectorAll('.chip').forEach((chip) => {
        const val = chip.getAttribute('data-val');
        chip.classList.toggle('active', val === currentVal);
      });
    });
  }
  syncExamTextChipsUi();

  function generateExamTextCss(prefs) {
    let sizeRules = '';
    if (prefs.examFontSize === '100') {
      sizeRules = `
        .M7eMe, [role="heading"] { font-size: 16px !important; line-height: 1.5 !important; }
        .aDTYNe, .ulDsOb, .OIC90c, .vRMGwf, div[role="listitem"] label, div[role="listitem"] span { font-size: 14px !important; }
        div.geS5n input:not([type="hidden"]), div.geS5n textarea { font-size: 14px !important; }
      `;
    } else if (prefs.examFontSize === '130') {
      sizeRules = `
        .M7eMe, [role="heading"] { font-size: 22px !important; line-height: 1.6 !important; }
        .aDTYNe, .ulDsOb, .OIC90c, .vRMGwf, div[role="listitem"] label, div[role="listitem"] span { font-size: 18.5px !important; }
        div.geS5n input:not([type="hidden"]), div.geS5n textarea { font-size: 18px !important; }
      `;
    } else if (prefs.examFontSize === '145') {
      sizeRules = `
        .M7eMe, [role="heading"] { font-size: 25px !important; line-height: 1.65 !important; }
        .aDTYNe, .ulDsOb, .OIC90c, .vRMGwf, div[role="listitem"] label, div[role="listitem"] span { font-size: 21px !important; }
        div.geS5n input:not([type="hidden"]), div.geS5n textarea { font-size: 20px !important; }
      `;
    } else {
      sizeRules = `
        .M7eMe, [role="heading"] { font-size: 19px !important; line-height: 1.55 !important; }
        .aDTYNe, .ulDsOb, .OIC90c, .vRMGwf, div[role="listitem"] label, div[role="listitem"] span { font-size: 16px !important; }
        div.geS5n input:not([type="hidden"]), div.geS5n textarea { font-size: 16px !important; }
      `;
    }

    let sharpnessRules = '';
    if (prefs.examSharpness === 'extra-sharp') {
      sharpnessRules = `
        .M7eMe, .HoXoMd, .gubaDc, .cBGGJ, .aDTYNe, .ulDsOb, .OIC90c,
        div[role="listitem"] [role="heading"], div[role="listitem"] p, div[role="listitem"] label,
        div.geS5n input:not([type="hidden"]), div.geS5n textarea {
          color: #000000 !important;
          font-weight: 750 !important;
          -webkit-font-smoothing: antialiased !important;
          -webkit-text-stroke: 0.35px #000000 !important;
          text-shadow: 0 0 0.5px rgba(0,0,0,0.3) !important;
          letter-spacing: 0.2px !important;
        }
      `;
    } else if (prefs.examSharpness === 'normal') {
      sharpnessRules = `
        .M7eMe, .HoXoMd, .gubaDc, .cBGGJ, .aDTYNe, .ulDsOb, .OIC90c,
        div[role="listitem"] [role="heading"], div[role="listitem"] p, div[role="listitem"] label,
        div.geS5n input:not([type="hidden"]), div.geS5n textarea {
          color: #0f172a !important;
          font-weight: 500 !important;
          -webkit-font-smoothing: antialiased !important;
          -webkit-text-stroke: 0px transparent !important;
        }
      `;
    } else {
      sharpnessRules = `
        .M7eMe, .HoXoMd, .gubaDc, .cBGGJ, .aDTYNe, .ulDsOb, .OIC90c,
        div[role="listitem"] [role="heading"], div[role="listitem"] p, div[role="listitem"] label,
        div.geS5n input:not([type="hidden"]), div.geS5n textarea {
          color: #000000 !important;
          font-weight: 650 !important;
          -webkit-font-smoothing: antialiased !important;
          -webkit-text-stroke: 0.2px #000000 !important;
          letter-spacing: 0.15px !important;
        }
      `;
    }

    let cardRules = '';
    if (prefs.examCardContrast === 'standard') {
      cardRules = `
        div.geS5n, div.m7w29c {
          background-color: #ffffff !important;
          opacity: 1 !important;
          border: 1px solid #cbd5e1 !important;
          box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08) !important;
        }
      `;
    } else {
      cardRules = `
        div.geS5n, div.m7w29c {
          background-color: #ffffff !important;
          opacity: 1 !important;
          border: 2px solid #475569 !important;
          box-shadow: 0 4px 14px rgba(15, 23, 42, 0.15) !important;
          border-radius: 12px !important;
          margin-bottom: 22px !important;
        }
      `;
    }

    return (sizeRules + ' ' + sharpnessRules + ' ' + cardRules).replace(/\s+/g, ' ').trim();
  }

  function applyExamTextSettingsToWebview() {
    if (!examWebview) return;
    const css = generateExamTextCss(examTextPrefs);
    const script = `
      (function() {
        try {
          var el = document.querySelector('#exambro-exam-custom-text-style');
          if (!el) {
            el = document.createElement('style');
            el.id = 'exambro-exam-custom-text-style';
            (document.head || document.documentElement).appendChild(el);
          }
          el.textContent = ${JSON.stringify(css)};
        } catch (_) {}
      })();
    `;
    try {
      examWebview.executeJavaScript(script).catch(() => {});
    } catch (_) {}
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      speakMaleWarning('SELAMAT DATANG');
    }, 600);
    setTimeout(() => {
      runStartupSecurityCheck(true);
    }, 850);
  });

  // --- Network badge & security badge ---
  function refreshOnlineBadge() {
    if (navigator.onLine) {
      networkBadge.textContent = '● TERHUBUNG ONLINE';
      networkBadge.className = 'pill pill-online';
    } else {
      networkBadge.textContent = '● OFFLINE / TIDAK ADA INTERNET';
      networkBadge.className = 'pill pill-offline';
    }
  }
  window.addEventListener('online', refreshOnlineBadge);
  window.addEventListener('offline', refreshOnlineBadge);
  refreshOnlineBadge();

  async function refreshSecurityBadge() {
    const cfg = await api.getSecurityConfig();
    proctorEnabledToggle.checked = cfg.exitPasswordEnabled;
    lockBadge.textContent = cfg.exitPasswordEnabled
      ? '🔒 PASSWORD EXIT AKTIF'
      : '🔓 PASSWORD EXIT NONAKTIF';
  }
  refreshSecurityBadge();

  // --- Male-only TTS warning + Reliable Audio Playback ---
  let cachedSpeechVoices = [];
  let activeAudioPlayer = null;
  let activeUtterance = null;
  let activeSpeechSeq = 0;

  function loadSpeechVoices() {
    if (!('speechSynthesis' in window)) return;
    try {
      const list = window.speechSynthesis.getVoices();
      if (list && list.length > 0) {
        cachedSpeechVoices = list;
      }
    } catch (_) {}
  }

  if ('speechSynthesis' in window) {
    loadSpeechVoices();
    window.speechSynthesis.onvoiceschanged = loadSpeechVoices;
  }

  function isMaleVoiceDescriptor(name) {
    const lower = String(name || '').toLowerCase();
    if (
      lower.includes('female') ||
      lower.includes('wanita') ||
      lower.includes('perempuan') ||
      lower.includes('gadis') ||
      lower.includes('zira') ||
      lower.includes('hazel') ||
      lower.includes('susan')
    ) {
      return false;
    }
    return (
      lower.includes('ardi') ||
      lower.includes('andika') ||
      lower.includes('david') ||
      lower.includes('mark') ||
      lower.includes('george') ||
      lower.includes('daniel') ||
      lower.includes('ravi') ||
      lower.includes('male') ||
      lower.includes('pria') ||
      lower.includes('laki') ||
      lower.includes('ide') ||
      lower.includes('dfz')
    );
  }

  function playAlertBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(720, now);
      osc.frequency.setValueAtTime(540, now + 0.14);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
      setTimeout(() => ctx.close().catch(() => {}), 550);
    } catch (_) {}
  }

  function playSynthesizedDataUrl(dataUrl, pitchShiftToMale) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 3000);

      try {
        if (activeAudioPlayer) {
          activeAudioPlayer.pause();
          activeAudioPlayer.src = '';
          activeAudioPlayer = null;
        }
        const audio = new Audio(dataUrl);
        audio.volume = 1.0;
        if (pitchShiftToMale) {
          try {
            if ('preservesPitch' in audio) audio.preservesPitch = false;
            if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = false;
            if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = false;
            audio.playbackRate = 0.88;
          } catch (_) {}
        }
        activeAudioPlayer = audio;
        audio.onended = () => {
          if (activeAudioPlayer === audio) activeAudioPlayer = null;
        };
        audio.onerror = () => {
          if (activeAudioPlayer === audio) activeAudioPlayer = null;
          finish(false);
        };
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.then(() => finish(true)).catch(() => finish(false));
        } else {
          finish(true);
        }
      } catch (_) {
        finish(false);
      }
    });
  }

  function speakViaWebSpeechLocal(text) {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) {
        resolve(false);
        return;
      }
      loadSpeechVoices();
      const idVoices = cachedSpeechVoices.filter((v) => {
        const lang = String(v.lang || '').toLowerCase();
        return lang.startsWith('id') || lang.startsWith('in');
      });
      const fallbackMale = cachedSpeechVoices.find((v) => isMaleVoiceDescriptor(v.name));
      const fallbackDefault =
        cachedSpeechVoices.find((v) => v.default) || cachedSpeechVoices[0] || null;

      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
        window.speechSynthesis.resume();

        setTimeout(() => {
          let settled = false;
          const finish = (ok) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(ok);
          };

          const utterance = new SpeechSynthesisUtterance(text);
          activeUtterance = utterance;
          utterance.lang = 'id-ID';
          utterance.rate = 0.96;
          utterance.volume = 1.0;

          if (idVoices.length > 0) {
            const idMale = idVoices.find((v) => isMaleVoiceDescriptor(v.name));
            if (idMale) {
              utterance.voice = idMale;
              utterance.pitch = 0.94;
            } else {
              utterance.voice = idVoices[0];
              utterance.pitch = 0.72;
            }
          } else if (fallbackMale) {
            utterance.voice = fallbackMale;
            utterance.pitch = 0.92;
          } else if (fallbackDefault) {
            utterance.voice = fallbackDefault;
            utterance.pitch = 0.78;
          } else {
            utterance.pitch = 0.9;
          }

          const timer = setTimeout(() => {
            activeUtterance = null;
            finish(false);
          }, 2500);

          utterance.onstart = () => finish(true);
          utterance.onend = () => {
            if (activeUtterance === utterance) activeUtterance = null;
            finish(true);
          };
          utterance.onerror = () => {
            if (activeUtterance === utterance) activeUtterance = null;
            finish(false);
          };

          window.speechSynthesis.resume();
          window.speechSynthesis.speak(utterance);
        }, 120);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function speakMaleWarning(text) {
    const seq = ++activeSpeechSeq;
    playAlertBeep();

    let triedDirect = false;
    try {
      // 1. Main-process synthesizer: WinRT/SAPI5 ID -> Online ID Male MP3 -> Windows Male WAV -> Direct
      const nativeRes = await api.speakNativeTts(text);
      if (seq !== activeSpeechSeq) return { ok: false, engine: 'superseded' };
      if (nativeRes && nativeRes.ok) {
        if (nativeRes.engine === 'windows-direct') {
          triedDirect = true;
          return { ok: true, engine: 'windows-direct' };
        }
        if (nativeRes.dataUrl) {
          const played = await playSynthesizedDataUrl(
            nativeRes.dataUrl,
            Boolean(nativeRes.pitchShiftToMale)
          );
          if (played) {
            return { ok: true, engine: nativeRes.engine };
          }
        }
      }
    } catch (_) {}

    // 2. Fallback to Chromium Web Speech API (Indonesian voice or any installed Windows voice)
    const webOk = await speakViaWebSpeechLocal(text);
    if (webOk) {
      return { ok: true, engine: 'web-speech-local' };
    }

    // 3. Final Windows direct speaker fallback if <audio> playback failed and Web Speech wasn't available
    if (!triedDirect) {
      try {
        const directRes = await api.speakNativeTts(text, { forceDirect: true });
        if (directRes && directRes.ok) {
          return { ok: true, engine: 'windows-direct' };
        }
      } catch (_) {}
    }

    return { ok: false, engine: 'beep-only' };
  }

  // --- Main App Icon Watermark (matches ic_launcher_alkhairaat / icon.png) ---
  function buildTransparentLogoWatermark() {
    const img = new Image();
    img.onload = () => {
      const targetDim = 512;
      logoCanvas.width = targetDim;
      logoCanvas.height = targetDim;
      const ctx = logoCanvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, targetDim, targetDim);
      ctx.filter = 'contrast(1.26) saturate(1.50) brightness(0.95)';
      ctx.drawImage(img, 0, 0, targetDim, targetDim);
      ctx.filter = 'none';
      applyWatermarkStyles();
    };
    img.src = '../assets/icon.png';
  }

  function applyWatermarkStyles() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isPortrait = vh >= vw;
    const sizePx = isPortrait
      ? Math.min(vw * 0.92, vh * 0.68)
      : Math.min(vh * 0.88, vw * 0.64);

    logoCanvas.style.width = `${Math.round(sizePx)}px`;
    logoCanvas.style.height = `${Math.round(sizePx)}px`;
    logoCanvas.style.opacity = String(watermarkPrefs.logoOpacity);

    const trimmedName = watermarkPrefs.studentName.trim();
    if (trimmedName) {
      nameWatermarkLayer.classList.remove('hidden');
      nameWatermarkText.textContent = trimmedName.toUpperCase();
      nameWatermarkText.style.color = `rgba(27, 94, 32, ${watermarkPrefs.nameOpacity})`;
      const basePx = watermarkPrefs.nameSizePx || 30;
      const responsivePx = vw >= 1280 ? basePx : Math.max(20, Math.round(basePx * 0.82));
      nameWatermarkText.style.fontSize = `${responsivePx}px`;
      nameWatermarkText.style.animationDuration = `${watermarkPrefs.speedSec}s`;
    } else {
      nameWatermarkLayer.classList.add('hidden');
    }
  }

  let resizeRaf = null;
  window.addEventListener('resize', () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = null;
      applyWatermarkStyles();
    });
  });
  setTimeout(buildTransparentLogoWatermark, 0);

  // --- Modal Helpers ---
  function openModal(modalEl) {
    modalEl.classList.remove('hidden');
  }

  function closeModal(modalEl) {
    modalEl.classList.add('hidden');
    if (modalEl === modalQr) {
      stopQrCamera();
    }
  }

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.getAttribute('data-close'));
      if (target) closeModal(target);
    });
  });

  function updateSecurityAlertBanner(reasons) {
    if (!securityAlertBanner) return;
    if (Array.isArray(reasons) && reasons.length > 0) {
      securityAlertBanner.classList.remove('hidden');
    } else {
      securityAlertBanner.classList.add('hidden');
    }
  }

  if (btnOpenSecurityModal) {
    btnOpenSecurityModal.addEventListener('click', () => {
      showSecurityBlockModal(lastDetectedReasons, pendingExamLaunchUrl);
    });
  }

  // --- Start Exam & Security Check Gate ---
  function showSecurityBlockModal(reasons, rawUrl) {
    pendingExamLaunchUrl = rawUrl || '';
    lastDetectedReasons = Array.isArray(reasons) ? reasons : [];
    updateSecurityAlertBanner(lastDetectedReasons);
    if (modalQr && !modalQr.classList.contains('hidden')) {
      closeModal(modalQr);
    }
    if (securityReasonsList) {
      securityReasonsList.innerHTML = lastDetectedReasons
        .map(
          (r, idx) => `
          <div class="security-reason-item">
            <div class="reason-title">⚠️ ${idx + 1}. ${r.title}</div>
            <div class="reason-fix">💡 <strong>Langkah Perbaikan:</strong> ${r.fix}</div>
          </div>
        `
        )
        .join('');
    }
    openModal(modalSecurityBlock);
  }

  async function runStartupSecurityCheck(silentIfClean = true) {
    try {
      const sec = await api.checkPreExamSecurity();
      if (sec && sec.securityBlocked && Array.isArray(sec.reasons) && sec.reasons.length > 0) {
        showSecurityBlockModal(sec.reasons, '');
        showDashboardFeedback('🚫 Peringatan Keamanan: Terdeteksi aplikasi atau perangkat yang tidak diizinkan!', 'error', 5500);
        return false;
      } else {
        lastDetectedReasons = [];
        updateSecurityAlertBanner([]);
        if (!silentIfClean) {
          showDashboardFeedback('✅ Sistem Aman! Tidak ada aplikasi atau perangkat terlarang terdeteksi.', 'success', 3500);
        }
        return true;
      }
    } catch (_) {
      return true;
    }
  }

  if (btnRecheckSecurity) {
    btnRecheckSecurity.addEventListener('click', async () => {
      btnRecheckSecurity.disabled = true;
      btnRecheckSecurity.textContent = '⏳ Memeriksa Ulang Sistem...';
      try {
        const sec = await api.checkPreExamSecurity();
        if (sec && sec.securityBlocked && Array.isArray(sec.reasons) && sec.reasons.length > 0) {
          showSecurityBlockModal(sec.reasons, pendingExamLaunchUrl);
          showDashboardFeedback('⚠️ Masih ada aplikasi atau perangkat yang belum diperbaiki.', 'error', 3500);
        } else {
          lastDetectedReasons = [];
          updateSecurityAlertBanner([]);
          closeModal(modalSecurityBlock);
          showDashboardFeedback('✅ Pemeriksaan ulang berhasil! Sistem bersih & aman untuk ujian.', 'success', 3500);

          if (pendingExamLaunchUrl && pendingExamLaunchUrl.trim()) {
            const targetUrl = pendingExamLaunchUrl;
            pendingExamLaunchUrl = '';
            launchExam(targetUrl);
          }
        }
      } catch (err) {
        showDashboardFeedback('Gagal memeriksa ulang sistem: ' + (err?.message || err), 'error', 3500);
      } finally {
        btnRecheckSecurity.disabled = false;
        btnRecheckSecurity.textContent = '🔄 Periksa Ulang & Lanjutkan';
      }
    });
  }

  function launchExamSuccess(res) {
    hasCapturedFormPassword = false;
    hasFilledFormData = false;
    lastExamUrl = res.url;
    isWebviewLoading = false;
    isWebviewUnresponsive = false;
    isWebviewCrashed = false;
    isWebviewLoadFailed = false;
    lastResponsiveNoticeAt = 0;
    clearUnresponsiveAlert();
    watermarkPrefs.studentName = '';
    settingStudentName.value = '';
    applyWatermarkStyles();

    document.body.classList.add('exam-mode-active');
    dashboardView.classList.add('hidden');
    examView.classList.remove('hidden');
    examWebview.src = res.url;
    requestAnimationFrame(applyWatermarkStyles);
  }

  async function launchExam(rawUrl) {
    if (latestUpdateInfo && latestUpdateInfo.hasUpdate && latestUpdateInfo.forceUpdate) {
      showUpdateModal(latestUpdateInfo);
      return;
    }
    urlErrorText.classList.add('hidden');

    const sec = await api.checkPreExamSecurity();
    if (sec && sec.securityBlocked && Array.isArray(sec.reasons) && sec.reasons.length > 0) {
      showSecurityBlockModal(sec.reasons, rawUrl);
      return;
    }

    const res = await api.startExam(rawUrl);
    if (!res.ok) {
      if (res.securityBlocked && Array.isArray(res.reasons) && res.reasons.length > 0) {
        showSecurityBlockModal(res.reasons, rawUrl);
        return;
      }
      urlErrorText.textContent = res.error || 'Link ujian tidak valid.';
      urlErrorText.classList.remove('hidden');
      return;
    }

    lastDetectedReasons = [];
    updateSecurityAlertBanner([]);
    launchExamSuccess(res);
  }

  urlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    launchExam(urlInput.value);
  });

  urlInput.addEventListener('input', () => {
    urlErrorText.classList.add('hidden');
    urlStatusText.classList.add('hidden');
  });

  btnPasteUrl.addEventListener('click', async () => {
    const clip = await api.readClipboard();
    if (clip && clip.trim()) {
      urlInput.value = clip.trim();
      urlErrorText.classList.add('hidden');
    } else {
      urlErrorText.textContent = 'Clipboard kosong. Salin link ujian terlebih dahulu.';
      urlErrorText.classList.remove('hidden');
    }
  });

  // --- QR Scanner (Webcam + File) ---
  function stopQrCamera() {
    if (qrScanRaf) {
      cancelAnimationFrame(qrScanRaf);
      qrScanRaf = null;
    }
    if (qrStream) {
      qrStream.getTracks().forEach((t) => t.stop());
      qrStream = null;
    }
    qrVideo.srcObject = null;
  }

  async function startQrCamera() {
    stopQrCamera();
    qrResultMsg.textContent = '';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      qrCameraStatus.textContent = 'Kamera tidak tersedia. Gunakan tombol "Pilih Gambar QR".';
      return;
    }
    try {
      qrCameraStatus.textContent = 'Membuka kamera laptop...';
      qrStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      });
      qrVideo.srcObject = qrStream;
      await qrVideo.play();
      qrCameraStatus.textContent = 'Arahkan QR Code ujian ke kamera...';
      scanVideoFrame();
    } catch (_) {
      qrCameraStatus.textContent = 'Kamera tidak ditemukan / izin ditolak. Gunakan "Pilih Gambar QR".';
    }
  }

  function scanVideoFrame() {
    if (!qrStream || modalQr.classList.contains('hidden')) return;
    if (qrVideo.readyState === qrVideo.HAVE_ENOUGH_DATA && typeof window.jsQR === 'function') {
      const w = qrVideo.videoWidth;
      const h = qrVideo.videoHeight;
      if (w > 0 && h > 0) {
        qrCaptureCanvas.width = w;
        qrCaptureCanvas.height = h;
        const ctx = qrCaptureCanvas.getContext('2d');
        ctx.drawImage(qrVideo, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const code = window.jsQR(imgData.data, w, h);
        if (code && code.data) {
          stopQrCamera();
          closeModal(modalQr);
          urlInput.value = code.data.trim();
          launchExam(code.data.trim());
          return;
        }
      }
    }
    qrScanRaf = requestAnimationFrame(scanVideoFrame);
  }

  document.getElementById('card-qr-scanner').addEventListener('click', () => {
    openModal(modalQr);
    startQrCamera();
  });

  document.getElementById('btn-qr-retry-cam').addEventListener('click', startQrCamera);

  function tryDecodeQrCanvas(img, targetWidth, targetHeight, pad) {
    const canvasW = targetWidth + pad * 2;
    const canvasH = targetHeight + pad * 2;
    qrCaptureCanvas.width = canvasW;
    qrCaptureCanvas.height = canvasH;
    const ctx = qrCaptureCanvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.drawImage(img, pad, pad, targetWidth, targetHeight);
    const imgData = ctx.getImageData(0, 0, canvasW, canvasH);
    return window.jsQR(imgData.data, canvasW, canvasH, {
      inversionAttempts: 'attemptBoth'
    });
  }

  function decodeQrFromImageFile(file, onError) {
    if (!file) return;
    urlErrorText.classList.add('hidden');
    urlStatusText.classList.add('hidden');

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        if (typeof window.jsQR !== 'function') {
          onError('Modul pembaca QR belum termuat.');
          return;
        }

        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          onError('Gambar QR tidak valid atau rusak.');
          return;
        }

        // Try original with quiet-zone padding, then scaled variants for screenshots/small QRs
        const attempts = [{ w, h, pad: 24 }];
        const maxDim = Math.max(w, h);
        if (maxDim > 1100) {
          const scale = 960 / maxDim;
          attempts.push({ w: Math.round(w * scale), h: Math.round(h * scale), pad: 24 });
        }
        if (maxDim < 320) {
          const scale = Math.min(3, Math.ceil(400 / maxDim));
          attempts.push({ w: w * scale, h: h * scale, pad: 32 });
        }

        let decoded = null;
        for (const attempt of attempts) {
          decoded = tryDecodeQrCanvas(img, attempt.w, attempt.h, attempt.pad);
          if (decoded && decoded.data && decoded.data.trim()) break;
        }

        if (decoded && decoded.data && decoded.data.trim()) {
          const extractedUrl = decoded.data.trim();
          closeModal(modalQr);
          urlInput.value = extractedUrl;
          urlStatusText.textContent = '✅ QR Code terbaca! Membuka halaman ujian...';
          urlStatusText.classList.remove('hidden');
          launchExam(extractedUrl);
        } else {
          onError('QR Code tidak terbaca pada gambar tersebut. Pastikan gambar QR terlihat jelas.');
        }
      };
      img.onerror = () => onError('Gagal membaca file gambar tersebut.');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  qrFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    decodeQrFromImageFile(file, (msg) => {
      qrResultMsg.textContent = msg;
    });
  });

  directQrFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    decodeQrFromImageFile(file, (msg) => {
      urlErrorText.textContent = msg;
      urlErrorText.classList.remove('hidden');
    });
  });

  if (urlEntryCard) {
    urlEntryCard.addEventListener('dragover', (e) => {
      e.preventDefault();
      urlEntryCard.classList.add('drag-over');
    });
    urlEntryCard.addEventListener('dragleave', () => {
      urlEntryCard.classList.remove('drag-over');
    });
    urlEntryCard.addEventListener('drop', (e) => {
      e.preventDefault();
      urlEntryCard.classList.remove('drag-over');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) {
        decodeQrFromImageFile(file, (msg) => {
          urlErrorText.textContent = msg;
          urlErrorText.classList.remove('hidden');
        });
      }
    });
  }

  // --- Device Check ---
  document.getElementById('card-device-check').addEventListener('click', async () => {
    openModal(modalDevice);
    deviceCheckBody.innerHTML = 'Memeriksa status sistem Windows...';
    const [sys, sec] = await Promise.all([api.checkSystemInfo(), api.getSecurityConfig()]);
    const monitorWarning =
      sys.displayCount > 1
        ? `<span style="color:#ffab91;">Terdeteksi ${sys.displayCount} layar/monitor. Lepas monitor eksternal sebelum ujian.</span>`
        : '<span style="color:#a5f39c;">1 Layar Aktif (Aman)</span>';
    const blockedProcs = Array.isArray(sys.blockedProcesses) ? sys.blockedProcesses : [];
    const processWarning =
      blockedProcs.length > 0
        ? `<span style="color:#ffab91;">Terdeteksi: ${blockedProcs.join(', ')} (tutup sebelum ujian)</span>`
        : '<span style="color:#a5f39c;">Bersih (Tidak ada aplikasi remote/mirroring/rekam layar)</span>';
    const btAudio = Array.isArray(sys.bluetoothAudioDevices) ? sys.bluetoothAudioDevices : [];
    const btWarning =
      btAudio.length > 0
        ? `<span style="color:#ffab91;">Terdeteksi terhubung: ${btAudio.join(', ')} (putuskan Bluetooth sebelum ujian)</span>`
        : '<span style="color:#a5f39c;">Aman (Tidak ada headset Bluetooth terhubung)</span>';

    deviceCheckBody.innerHTML = `
      <p><strong>Koneksi Internet:</strong> ${navigator.onLine ? '✅ Online Siap Ujian' : '❌ Offline'}</p>
      <p><strong>Sistem Operasi:</strong> ${sys.platform} (${sys.arch}) • Build ${sys.release}</p>
      <p><strong>Monitor Terhubung:</strong> ${monitorWarning}</p>
      <p><strong>Headset / Audio Bluetooth:</strong> ${btWarning}</p>
      <p><strong>Aplikasi Remote / Rekam Layar:</strong> ${processWarning}</p>
      <p><strong>Anti-Screenshot Desktop:</strong> ${sys.contentProtectionSupported ? '✅ Didukung Windows' : 'Standar'}</p>
      <p><strong>Kunci Password Exit:</strong> ${sec.exitPasswordEnabled ? '✅ Aktif' : '⚠️ Nonaktif'}</p>
    `;
  });

  document.getElementById('btn-test-tts').addEventListener('click', async () => {
    const statusEl = document.getElementById('tts-test-status');
    statusEl.textContent = '⏳ Menyiapkan dan memutar suara peringatan...';
    statusEl.className = 'small-note muted';
    statusEl.classList.remove('hidden');

    const res = await speakMaleWarning(
      'Tes suara peringatan Exambro MTs Al Khairaat Bunyu. Suara aktif dan siap digunakan.'
    );
    if (res && res.ok) {
      statusEl.textContent = `✅ Suara peringatan aktif (${res.engine}).`;
      statusEl.className = 'small-note success-text';
    } else {
      statusEl.textContent = '⚠️ Hanya nada peringatan yang terdengar; pastikan volume Windows dan paket suara tidak dibisukan.';
      statusEl.className = 'small-note error-text';
    }
  });

  // --- Proctor Password Modal ---
  document.getElementById('card-proctor-lock').addEventListener('click', async () => {
    await refreshSecurityBadge();
    proctorCurrent.value = '';
    proctorNew.value = '';
    proctorConfirm.value = '';
    proctorFeedback.classList.add('hidden');
    openModal(modalProctor);
  });

  function showProctorFeedback(msg, isError) {
    proctorFeedback.textContent = msg;
    proctorFeedback.className = isError ? 'error-text' : 'success-text';
    proctorFeedback.classList.remove('hidden');
  }

  document.getElementById('btn-proctor-toggle').addEventListener('click', async () => {
    const res = await api.setExitPasswordEnabled(
      proctorCurrent.value,
      proctorEnabledToggle.checked
    );
    if (!res.ok) {
      showProctorFeedback('Password pengawas saat ini salah.', true);
      return;
    }
    await refreshSecurityBadge();
    showProctorFeedback(
      res.exitPasswordEnabled
        ? 'Kunci password keluar ujian DIAKTIFKAN.'
        : 'Kunci password keluar ujian DINONAKTIFKAN.',
      false
    );
  });

  document.getElementById('btn-proctor-save-pwd').addEventListener('click', async () => {
    const res = await api.updateExitPassword(
      proctorCurrent.value,
      proctorNew.value,
      proctorConfirm.value
    );
    if (!res.ok) {
      if (res.reason === 'WRONG_CURRENT') {
        showProctorFeedback('Password pengawas saat ini salah.', true);
      } else if (res.reason === 'TOO_SHORT') {
        showProctorFeedback('Password baru minimal 4 karakter.', true);
      } else {
        showProctorFeedback('Konfirmasi password baru tidak cocok.', true);
      }
      return;
    }
    await refreshSecurityBadge();
    proctorCurrent.value = '';
    proctorNew.value = '';
    proctorConfirm.value = '';
    showProctorFeedback('Password pengawas baru berhasil disimpan.', false);
  });

  // --- Guide Modal ---
  document.getElementById('card-guide').addEventListener('click', () => {
    openModal(modalGuide);
  });

  // --- Exam Refresh (Unresponsive Recovery Only, Not Form-Filling Progress) ---
  const btnExamRefresh = document.getElementById('btn-exam-refresh');
  let examLoadPercent = 0;
  let examLoadTimer = null;
  let examHideTimer = null;
  let stallWatchTimer = null;
  let isManualRefresh = false;
  let lastExamUrl = '';
  let isWebviewLoading = false;
  let isWebviewUnresponsive = false;
  let isWebviewCrashed = false;
  let isWebviewLoadFailed = false;
  let lastResponsiveNoticeAt = 0;

  function setExamProgressUi(percent, label, stateClass = '') {
    if (examLoadBarWrap && examLoadBarFill) {
      examLoadBarWrap.classList.remove('hidden');
      examLoadBarFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }
    if (examRefreshIndicator && examRefreshPercent) {
      examRefreshIndicator.classList.remove('hidden', 'is-done', 'is-error');
      if (stateClass) examRefreshIndicator.classList.add(stateClass);
      examRefreshPercent.textContent = label;
    }
  }

  function showBriefStatusMessage(label, stateClass = '', hideAfterMs = 2400) {
    if (examHideTimer) {
      clearTimeout(examHideTimer);
      examHideTimer = null;
    }
    if (examLoadBarWrap) examLoadBarWrap.classList.add('hidden');
    if (examRefreshIndicator && examRefreshPercent) {
      examRefreshIndicator.classList.remove('hidden', 'is-done', 'is-error');
      if (stateClass) examRefreshIndicator.classList.add(stateClass);
      examRefreshPercent.textContent = label;
      if (hideAfterMs > 0) {
        examHideTimer = setTimeout(() => {
          if (examRefreshIndicator) examRefreshIndicator.classList.add('hidden');
        }, hideAfterMs);
      }
    }
  }

  function clearStallWatchTimer() {
    if (stallWatchTimer) {
      clearTimeout(stallWatchTimer);
      stallWatchTimer = null;
    }
  }

  function clearUnresponsiveAlert() {
    isWebviewUnresponsive = false;
    isWebviewCrashed = false;
    isWebviewLoadFailed = false;
    if (btnExamRefresh) {
      btnExamRefresh.classList.remove('is-alert');
    }
    if (!isManualRefresh) {
      if (examLoadBarWrap) examLoadBarWrap.classList.add('hidden');
      if (examRefreshIndicator) examRefreshIndicator.classList.add('hidden');
    }
  }

  function markWebviewUnresponsive(message) {
    isWebviewUnresponsive = true;
    if (btnExamRefresh) {
      btnExamRefresh.classList.remove('is-loading');
      btnExamRefresh.classList.add('is-alert');
    }
    if (examLoadTimer) {
      clearInterval(examLoadTimer);
      examLoadTimer = null;
    }
    isManualRefresh = false;
    showBriefStatusMessage(
      message || '⚠️ Aplikasi tidak merespon — klik 🔄 untuk muat ulang',
      'is-error',
      0
    );
  }

  function startExamLoadingProgress() {
    if (examHideTimer) {
      clearTimeout(examHideTimer);
      examHideTimer = null;
    }
    if (examLoadTimer) {
      clearInterval(examLoadTimer);
      examLoadTimer = null;
    }
    isManualRefresh = true;
    examLoadPercent = 15;
    if (btnExamRefresh) {
      btnExamRefresh.classList.remove('is-alert');
      btnExamRefresh.classList.add('is-loading');
    }
    setExamProgressUi(examLoadPercent, `🔄 Memuat ulang halaman... ${examLoadPercent}%`);

    examLoadTimer = setInterval(() => {
      if (!isManualRefresh) return;
      if (examLoadPercent < 60) {
        examLoadPercent += 8;
      } else if (examLoadPercent < 84) {
        examLoadPercent += 4;
      } else if (examLoadPercent < 94) {
        examLoadPercent += 1;
      }
      setExamProgressUi(examLoadPercent, `🔄 Memuat ulang halaman... ${examLoadPercent}%`);
    }, 180);
  }

  function finishExamLoadingProgress(isError = false) {
    if (examLoadTimer) {
      clearInterval(examLoadTimer);
      examLoadTimer = null;
    }
    if (btnExamRefresh) {
      btnExamRefresh.classList.remove('is-loading');
    }
    if (isError) {
      isManualRefresh = false;
      markWebviewUnresponsive('⚠️ Gagal memuat — klik 🔄 untuk ulangi');
      return;
    }

    if (!isManualRefresh) return;
    examLoadPercent = 100;
    setExamProgressUi(100, '✅ Muat ulang selesai', 'is-done');
    isManualRefresh = false;
    examHideTimer = setTimeout(() => {
      if (examLoadBarWrap) examLoadBarWrap.classList.add('hidden');
      if (examRefreshIndicator) examRefreshIndicator.classList.add('hidden');
      examLoadPercent = 0;
    }, 1100);
  }

  function triggerExamReload() {
    if (!examWebview) return;
    const wasCrashed = isWebviewCrashed;
    clearUnresponsiveAlert();
    startExamLoadingProgress();
    try {
      if (wasCrashed && lastExamUrl) {
        examWebview.src = lastExamUrl;
      } else {
        examWebview.reload();
      }
    } catch (_) {
      try {
        if (lastExamUrl) {
          examWebview.src = lastExamUrl;
        } else {
          finishExamLoadingProgress(true);
        }
      } catch (__) {
        finishExamLoadingProgress(true);
      }
    }
  }

  async function checkWebviewResponsive(timeoutMs = 850) {
    if (!examWebview || typeof examWebview.executeJavaScript !== 'function') {
      return false;
    }
    try {
      const ping = examWebview.executeJavaScript('1', false);
      const timer = new Promise((resolve) => setTimeout(() => resolve(false), timeoutMs));
      const res = await Promise.race([ping.then(() => true).catch(() => false), timer]);
      return Boolean(res);
    } catch (_) {
      return false;
    }
  }

  async function handleExamRefreshRequest() {
    if (!examWebview || examView.classList.contains('hidden')) return;

    if (isWebviewUnresponsive || isWebviewCrashed || isWebviewLoadFailed || isWebviewLoading) {
      triggerExamReload();
      return;
    }

    const responsive = await checkWebviewResponsive(850);
    if (!responsive) {
      isWebviewUnresponsive = true;
      triggerExamReload();
      return;
    }

    const now = Date.now();
    if (now - lastResponsiveNoticeAt <= 4000) {
      lastResponsiveNoticeAt = 0;
      triggerExamReload();
      return;
    }

    lastResponsiveNoticeAt = now;
    showBriefStatusMessage('✅ Halaman masih merespon normal (klik lagi jika macet)', 'is-done', 2600);
  }

  if (examWebview) {
    examWebview.addEventListener('did-start-loading', () => {
      if (examView.classList.contains('hidden')) return;
      isWebviewLoading = true;
      clearStallWatchTimer();
      stallWatchTimer = setTimeout(() => {
        if (isWebviewLoading && !examView.classList.contains('hidden')) {
          markWebviewUnresponsive('⚠️ Halaman lambat / tidak merespon — klik 🔄 untuk muat ulang');
        }
      }, 15000);
      if (isManualRefresh && examLoadPercent < 25) {
        examLoadPercent = 25;
        setExamProgressUi(examLoadPercent, `🔄 Memuat ulang halaman... ${examLoadPercent}%`);
      }
    });
    examWebview.addEventListener('dom-ready', () => {
      if (examView.classList.contains('hidden')) return;
      clearStallWatchTimer();
      applyExamTextSettingsToWebview();
      if (isManualRefresh) {
        if (examLoadPercent < 82) examLoadPercent = 82;
        setExamProgressUi(examLoadPercent, `🔄 Memuat ulang halaman... ${examLoadPercent}%`);
      }
    });
    examWebview.addEventListener('did-stop-loading', () => {
      if (examView.classList.contains('hidden')) return;
      isWebviewLoading = false;
      clearStallWatchTimer();
      applyExamTextSettingsToWebview();
      if (isManualRefresh) {
        clearUnresponsiveAlert();
        finishExamLoadingProgress(false);
      } else if (isWebviewUnresponsive || isWebviewLoadFailed || isWebviewCrashed) {
        clearUnresponsiveAlert();
      }
    });
    examWebview.addEventListener('did-fail-load', (ev) => {
      if (examView.classList.contains('hidden')) return;
      if (ev && ev.errorCode === -3) return;
      isWebviewLoading = false;
      isWebviewLoadFailed = true;
      clearStallWatchTimer();
      finishExamLoadingProgress(true);
    });
  }

  // --- Exam Settings Modal ---
  document.getElementById('btn-exam-settings').addEventListener('click', () => {
    openModal(modalExamSettings);
  });

  document.getElementById('btn-reload-exam').addEventListener('click', () => {
    closeModal(modalExamSettings);
    handleExamRefreshRequest();
  });

  if (btnExamRefresh) {
    btnExamRefresh.addEventListener('click', handleExamRefreshRequest);
  }

  settingStudentName.addEventListener('input', () => {
    watermarkPrefs.studentName = settingStudentName.value;
    applyWatermarkStyles();
  });

  document.querySelectorAll('.chip-row').forEach((row) => {
    const group = row.getAttribute('data-group');
    row.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        row.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        const rawVal = chip.getAttribute('data-val');
        if (group && group.startsWith('exam')) {
          examTextPrefs[group] = rawVal;
          try {
            localStorage.setItem('exambro_exam_text_prefs', JSON.stringify(examTextPrefs));
          } catch (_) {}
          applyExamTextSettingsToWebview();
        } else {
          const val = parseFloat(rawVal);
          watermarkPrefs[group] = val;
          applyWatermarkStyles();
        }
      });
    });
  });

  function setExitPasswordVisible(visible) {
    exitPasswordInput.type = visible ? 'text' : 'password';
    if (iconEyeOpen && iconEyeClosed) {
      iconEyeOpen.classList.toggle('hidden', visible);
      iconEyeClosed.classList.toggle('hidden', !visible);
    }
    if (btnToggleExitPassword) {
      btnToggleExitPassword.setAttribute(
        'aria-label',
        visible ? 'Sembunyikan password' : 'Tampilkan password'
      );
    }
  }

  if (btnToggleExitPassword) {
    btnToggleExitPassword.addEventListener('click', () => {
      const nextVisible = exitPasswordInput.type === 'password';
      setExitPasswordVisible(nextVisible);
      exitPasswordInput.focus();
    });
  }

  // --- Exam Exit Flow ---
  async function openExitExamModal() {
    const sec = await api.getSecurityConfig();
    const requirePassword =
      typeof sec.shouldRequireExitPassword === 'boolean'
        ? sec.shouldRequireExitPassword
        : Boolean(
            sec.exitPasswordEnabled &&
              (sec.hasFilledFormData || hasFilledFormData || sec.hasCapturedFormPassword || hasCapturedFormPassword)
          );
    if (!requirePassword) {
      const res = await api.verifyAndExitExam('');
      if (res.ok) returnToDashboard();
      return;
    }

    exitPasswordInput.value = '';
    setExitPasswordVisible(false);
    exitErrorText.classList.add('hidden');
    exitHintText.textContent = hasCapturedFormPassword
      ? 'Masukkan Password / Token Jenjang yang dipilih di Google Form untuk keluar (Password Pengawas tidak berlaku).'
      : 'Masukkan Password Pengawas (default: 123456) untuk keluar ujian.';
    openModal(modalExitExam);
    setTimeout(() => exitPasswordInput.focus(), 60);
  }

  function returnToDashboard() {
    if (examLoadTimer) {
      clearInterval(examLoadTimer);
      examLoadTimer = null;
    }
    if (examHideTimer) {
      clearTimeout(examHideTimer);
      examHideTimer = null;
    }
    clearStallWatchTimer();
    examLoadPercent = 0;
    isManualRefresh = false;
    isWebviewLoading = false;
    isWebviewUnresponsive = false;
    isWebviewCrashed = false;
    isWebviewLoadFailed = false;
    lastResponsiveNoticeAt = 0;
    lastExamUrl = '';
    hasCapturedFormPassword = false;
    hasFilledFormData = false;
    if (btnExamRefresh) {
      btnExamRefresh.classList.remove('is-loading', 'is-alert');
    }
    if (examLoadBarWrap) examLoadBarWrap.classList.add('hidden');
    if (examRefreshIndicator) examRefreshIndicator.classList.add('hidden');

    closeModal(modalExitExam);
    closeModal(modalExamSettings);
    closeModal(modalViolation);
    examWebview.src = 'about:blank';
    examView.classList.add('hidden');
    dashboardView.classList.remove('hidden');
    document.body.classList.remove('exam-mode-active');
  }

  document.getElementById('btn-exam-exit').addEventListener('click', openExitExamModal);

  exitExamForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await api.verifyAndExitExam(exitPasswordInput.value);
    if (!res.ok) {
      exitErrorText.textContent = res.usesFormPassword
        ? 'Password / token keluar tidak cocok dengan form ujian!'
        : 'Password pengawas salah!';
      exitErrorText.classList.remove('hidden');
      return;
    }
    returnToDashboard();
  });

  // --- Violation & Form Meta IPC Listeners ---
  api.onExamMeta((meta) => {
    if (meta && typeof meta.studentName === 'string' && meta.studentName.trim()) {
      watermarkPrefs.studentName = meta.studentName.trim();
      settingStudentName.value = watermarkPrefs.studentName;
      applyWatermarkStyles();
    }
    if (meta && typeof meta.hasCapturedFormPassword === 'boolean') {
      hasCapturedFormPassword = meta.hasCapturedFormPassword;
    }
    if (meta && typeof meta.hasFilledFormData === 'boolean') {
      hasFilledFormData = meta.hasFilledFormData;
    }
  });

  api.onExamViolation(({ count, reason }) => {
    violationTitle.textContent = `⚠️ Peringatan Pelanggaran (Ke-${count})`;
    violationReason.textContent = `Tindakan: ${reason}`;
    openModal(modalViolation);
    const speechText = count === 1 ? 'Peringatan Pertama' : `Peringatan Ke ${count}`;
    speakMaleWarning(speechText);
  });

  api.onRequestExitDialog(() => {
    openExitExamModal();
  });

  if (typeof api.onExamWebviewStatus === 'function') {
    api.onExamWebviewStatus((payload) => {
      if (!payload || examView.classList.contains('hidden')) return;
      if (payload.status === 'crashed') {
        isWebviewCrashed = true;
        markWebviewUnresponsive('⚠️ Halaman berhenti merespon — klik 🔄 untuk muat ulang');
      } else if (payload.status === 'unresponsive') {
        markWebviewUnresponsive('⚠️ Aplikasi tidak merespon — klik 🔄 untuk muat ulang');
      } else if (payload.status === 'responsive') {
        if (!isWebviewCrashed && !isWebviewLoadFailed) {
          clearUnresponsiveAlert();
        }
      }
    });
  }

  document.getElementById('btn-ack-violation').addEventListener('click', () => {
    closeModal(modalViolation);
  });

  // --- App Auto-Update Notification & Downloader ---
  function showUpdateModal(info) {
    try {
      latestUpdateInfo = info;
      downloadedUpdatePath = '';
      const isForced = Boolean(info && info.forceUpdate);
      const remoteName = (info && info.remoteVersionName) || 'Terbaru';
      const remoteCode = (info && info.remoteVersionCode) || '';
      const localName = (info && info.localVersionName) || '';
      const localCode = (info && info.localVersionCode) || '';

      if (updateModalTitle) {
        updateModalTitle.textContent = isForced
          ? '⚠️ Pembaruan Wajib Diperlukan'
          : `🔔 Pembaruan Tersedia (v${remoteName})`;
      }
      if (updateVersionSummary) {
        updateVersionSummary.textContent = `Versi terpasang: v${localName} (Build ${localCode}) → Versi terbaru: v${remoteName} (Build ${remoteCode})`;
      }
      if (updateReleaseNotes) {
        updateReleaseNotes.textContent = (info && info.releaseNotes) || '';
      }
      if (updateStatusMsg) updateStatusMsg.classList.add('hidden');
      if (updateProgressWrap) updateProgressWrap.classList.add('hidden');
      if (btnUpdateDownload) {
        btnUpdateDownload.classList.remove('hidden');
        btnUpdateDownload.disabled = false;
        btnUpdateDownload.textContent = '⬇️ Download & Pasang Otomatis';
      }
      if (btnCloseUpdateX) btnCloseUpdateX.classList.toggle('hidden', isForced);
      if (btnUpdateLater) btnUpdateLater.classList.toggle('hidden', isForced);
      if (modalUpdate) {
        openModal(modalUpdate);
      } else {
        api.openExternalUrl('https://exambro-9cn.pages.dev');
      }
    } catch (err) {
      console.error('showUpdateModal error:', err);
      api.openExternalUrl('https://exambro-9cn.pages.dev');
    }
  }

  let hasPromptedUpdate = false;
  let dashboardFeedbackTimer = null;
  let updateCheckInFlight = false;

  function showDashboardFeedback(message, type = 'info', autoHideMs = 4200) {
    if (!dashboardUpdateFeedback) return;
    if (dashboardFeedbackTimer) {
      clearTimeout(dashboardFeedbackTimer);
      dashboardFeedbackTimer = null;
    }
    dashboardUpdateFeedback.textContent = message;
    dashboardUpdateFeedback.classList.remove('hidden', 'is-success', 'is-error');
    if (type === 'success') dashboardUpdateFeedback.classList.add('is-success');
    if (type === 'error') dashboardUpdateFeedback.classList.add('is-error');
    if (autoHideMs > 0) {
      dashboardFeedbackTimer = setTimeout(() => {
        dashboardUpdateFeedback.classList.add('hidden');
      }, autoHideMs);
    }
  }

  function applyUpdateBanner(res) {
    if (!res || !res.hasUpdate) {
      updateBanner.classList.add('hidden');
      return;
    }
    latestUpdateInfo = res;
    updateBannerTitle.textContent = `🔔 Versi Baru v${res.remoteVersionName} Tersedia!`;
    updateBannerDesc.textContent = res.releaseNotes || 'Segera perbarui aplikasi Exambro Desktop.';
    updateBanner.classList.remove('hidden');
  }

  async function initLocalVersionAndCachedUpdate() {
    try {
      const localMeta = await api.getLocalVersion();
      if (localMeta && localMeta.versionName) {
        appVersionLabel.textContent = `Versi Desktop v${localMeta.versionName} (Build ${localMeta.versionCode}) • Watermark + Anti Screenshot Aktif`;
      }
      try {
        const cachedRaw = localStorage.getItem('exambro_cached_update_info');
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (
            cached &&
            cached.hasUpdate &&
            localMeta &&
            Number(cached.remoteVersionCode || 0) > Number(localMeta.versionCode || 0)
          ) {
            applyUpdateBanner(cached);
          }
        }
      } catch (_) {}
    } catch (_) {}
  }

  async function runUpdateCheck(manual = false) {
    if (updateCheckInFlight) return;
    if (!manual && !navigator.onLine) return;

    updateCheckInFlight = true;
    const btnManualCheck = document.getElementById('btn-manual-check-update');
    if (manual && btnManualCheck) {
      btnManualCheck.disabled = true;
      btnManualCheck.textContent = '⏳ Memeriksa...';
    }

    try {
      const res = await api.checkForUpdate({ manual });
      if (!res || !res.ok) {
        if (manual) {
          showDashboardFeedback(
            res && res.offline
              ? 'ℹ️ Mode Offline: Tidak tersambung internet, fitur ujian lokal tetap siap digunakan.'
              : `⚠️ Gagal memeriksa pembaruan: ${(res && res.error) || 'Periksa koneksi internet.'}`,
            'error',
            5000
          );
        }
        return;
      }

      if (res.hasUpdate) {
        try {
          localStorage.setItem('exambro_cached_update_info', JSON.stringify(res));
        } catch (_) {}
        applyUpdateBanner(res);
        if (!hasPromptedUpdate || manual) {
          hasPromptedUpdate = true;
          showUpdateModal(res);
        }
      } else {
        try {
          localStorage.removeItem('exambro_cached_update_info');
        } catch (_) {}
        applyUpdateBanner(null);
        if (manual) {
          showDashboardFeedback(
            `✅ Aplikasi Desktop sudah versi terbaru (v${res.localVersionName} • Build ${res.localVersionCode}).`,
            'success',
            4500
          );
        }
      }
    } catch (_) {
      if (manual) {
        showDashboardFeedback('⚠️ Gagal memeriksa pembaruan. Silakan coba lagi.', 'error', 4500);
      }
    } finally {
      updateCheckInFlight = false;
      if (manual && btnManualCheck) {
        btnManualCheck.disabled = false;
        btnManualCheck.textContent = '🔄 Cek Pembaruan';
      }
    }
  }

  const btnOpenUpdateModal = document.getElementById('btn-open-update-modal');
  if (btnOpenUpdateModal) {
    btnOpenUpdateModal.addEventListener('click', () => {
      if (latestUpdateInfo) {
        showUpdateModal(latestUpdateInfo);
      } else {
        runUpdateCheck(true);
      }
    });
  }

  document.getElementById('btn-manual-check-update').addEventListener('click', () => {
    runUpdateCheck(true);
  });

  const btnRefreshDashboard = document.getElementById('btn-refresh-dashboard');
  if (btnRefreshDashboard) {
    btnRefreshDashboard.addEventListener('click', async () => {
      btnRefreshDashboard.disabled = true;
      btnRefreshDashboard.textContent = '⏳ Menyegarkan...';
      try {
        refreshOnlineBadge();
        await refreshSecurityBadge();
        await runUpdateCheck(true);
      } finally {
        btnRefreshDashboard.disabled = false;
        btnRefreshDashboard.textContent = '🔁 Refresh';
      }
    });
  }

  btnUpdateOpenPortal.addEventListener('click', () => {
    const portal = (latestUpdateInfo && latestUpdateInfo.portalUrl) || 'https://exambro-9cn.pages.dev';
    api.openExternalUrl(portal);
  });

  api.onUpdateProgress(({ receivedBytes, totalBytes, percent }) => {
    updateProgressWrap.classList.remove('hidden');
    if (percent !== null) {
      updateProgressFill.style.width = `${percent}%`;
      const mbDone = (receivedBytes / (1024 * 1024)).toFixed(1);
      const mbTotal = (totalBytes / (1024 * 1024)).toFixed(1);
      updateProgressText.textContent = `Mengunduh: ${percent}% (${mbDone} / ${mbTotal} MB)`;
    } else {
      const mbDone = (receivedBytes / (1024 * 1024)).toFixed(1);
      updateProgressText.textContent = `Mengunduh: ${mbDone} MB...`;
    }
  });

  btnUpdateDownload.addEventListener('click', async () => {
    if (!latestUpdateInfo) {
      await runUpdateCheck(true);
      if (!latestUpdateInfo) return;
    }

    btnUpdateDownload.disabled = true;
    btnUpdateDownload.textContent = '⏳ Menghubungkan...';
    updateStatusMsg.classList.add('hidden');
    updateProgressFill.style.width = '2%';
    updateProgressText.textContent = 'Menghubungkan ke server unduhan...';
    updateProgressWrap.classList.remove('hidden');

    try {
      const res = await api.downloadUpdateExe(
        latestUpdateInfo.downloadUrl,
        latestUpdateInfo.remoteVersionName
      );

      if (res && res.ok) {
        downloadedUpdatePath = res.filePath;
        updateProgressFill.style.width = '100%';
        updateProgressText.textContent = 'Unduhan selesai 100%! Membuka versi terbaru...';
        updateStatusMsg.textContent = `✅ Unduhan selesai! Membuka versi terbaru secara otomatis...`;
        updateStatusMsg.className = 'success-text';
        updateStatusMsg.classList.remove('hidden');
        btnUpdateDownload.textContent = '✅ Membuka Versi Baru...';

        setTimeout(async () => {
          const launchRes = await api.launchUpdateExe(downloadedUpdatePath);
          if (launchRes && !launchRes.ok) {
            updateStatusMsg.textContent = `⚠️ File baru telah diunduh di folder Downloads. Klik "Portal Web" atau buka file dari folder Downloads.`;
            updateStatusMsg.className = 'error-text';
            updateStatusMsg.classList.remove('hidden');
            btnUpdateDownload.disabled = false;
            btnUpdateDownload.textContent = '⬇️ Coba Buka Lagi';
          }
        }, 500);
      } else {
        const errorMsg = (res && res.error) || 'Gagal mengunduh.';
        updateStatusMsg.textContent = `⚠️ ${errorMsg} Mengalihkan ke browser...`;
        updateStatusMsg.className = 'error-text';
        updateStatusMsg.classList.remove('hidden');
        btnUpdateDownload.disabled = false;
        btnUpdateDownload.textContent = '⬇️ Coba Download Lagi';

        setTimeout(() => {
          const downloadUrl = (latestUpdateInfo && latestUpdateInfo.downloadUrl) || 'https://exambro-9cn.pages.dev';
          api.openExternalUrl(downloadUrl);
        }, 1200);
      }
    } catch (err) {
      updateStatusMsg.textContent = `⚠️ Gagal mengunduh: ${err?.message || 'Koneksi terputus.'} Membuka browser...`;
      updateStatusMsg.className = 'error-text';
      updateStatusMsg.classList.remove('hidden');
      btnUpdateDownload.disabled = false;
      btnUpdateDownload.textContent = '⬇️ Coba Download Lagi';
      api.openExternalUrl('https://exambro-9cn.pages.dev');
    }
  });

  initLocalVersionAndCachedUpdate();
  setTimeout(() => runUpdateCheck(false), 600);
})();
