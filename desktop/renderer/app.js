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

  const updateBanner = document.getElementById('update-banner');
  const updateBannerTitle = document.getElementById('update-banner-title');
  const updateBannerDesc = document.getElementById('update-banner-desc');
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
  const btnUpdateLaunch = document.getElementById('btn-update-launch');
  const btnUpdateOpenPortal = document.getElementById('btn-update-open-portal');

  let qrStream = null;
  let qrScanRaf = null;
  let hasCapturedFormPassword = false;
  let latestUpdateInfo = null;
  let downloadedUpdatePath = '';

  const watermarkPrefs = {
    studentName: '',
    logoOpacity: 0.13,
    nameOpacity: 0.20,
    nameSizePx: 30,
    speedSec: 12
  };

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
      lower.includes('gadis')
    ) {
      return false;
    }
    return (
      lower.includes('ardi') ||
      lower.includes('andika') ||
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
      try {
        if (activeAudioPlayer) {
          activeAudioPlayer.pause();
          activeAudioPlayer.src = '';
          activeAudioPlayer = null;
        }
        const audio = new Audio(dataUrl);
        audio.volume = 1.0;
        if (pitchShiftToMale) {
          if ('preservesPitch' in audio) audio.preservesPitch = false;
          if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = false;
          if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = false;
          audio.playbackRate = 0.87;
        }
        activeAudioPlayer = audio;
        audio.onended = () => {
          if (activeAudioPlayer === audio) activeAudioPlayer = null;
        };
        audio.onerror = () => resolve(false);
        audio.play().then(() => resolve(true)).catch(() => resolve(false));
      } catch (_) {
        resolve(false);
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
      const idVoices = cachedSpeechVoices.filter(
        (v) =>
          v.localService !== false &&
          (String(v.lang || '').toLowerCase().startsWith('id') ||
            String(v.lang || '').toLowerCase().startsWith('in'))
      );
      if (idVoices.length === 0) {
        resolve(false);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        setTimeout(() => {
          let settled = false;
          const finish = (ok) => {
            if (settled) return;
            settled = true;
            resolve(ok);
          };
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = 'id-ID';
          utterance.rate = 0.98;
          utterance.volume = 1.0;

          const maleVoice = idVoices.find((v) => isMaleVoiceDescriptor(v.name));
          if (maleVoice) {
            utterance.voice = maleVoice;
            utterance.pitch = 0.94;
          } else {
            utterance.voice = idVoices[0];
            utterance.pitch = 0.68;
          }

          const timer = setTimeout(() => finish(false), 650);
          utterance.onstart = () => {
            clearTimeout(timer);
            finish(true);
          };
          utterance.onerror = () => {
            clearTimeout(timer);
            finish(false);
          };
          window.speechSynthesis.speak(utterance);
        }, 80);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function speakMaleWarning(text) {
    const seq = ++activeSpeechSeq;
    playAlertBeep();

    try {
      // 1. Main-process synthesizer: Windows Indonesian SAPI5 -> Online ID Male MP3 -> Windows Male SAPI5 WAV
      const nativeRes = await api.speakNativeTts(text);
      if (seq !== activeSpeechSeq) return { ok: false, engine: 'superseded' };
      if (nativeRes && nativeRes.ok) {
        if (nativeRes.dataUrl) {
          const played = await playSynthesizedDataUrl(
            nativeRes.dataUrl,
            Boolean(nativeRes.pitchShiftToMale)
          );
          if (played) {
            return { ok: true, engine: nativeRes.engine };
          }
        } else if (nativeRes.engine === 'windows-direct') {
          return { ok: true, engine: 'windows-direct' };
        }
      }
    } catch (_) {}

    // 2. Fallback to local Chromium Web Speech API if available
    const webOk = await speakViaWebSpeechLocal(text);
    return { ok: webOk, engine: webOk ? 'web-speech-local' : 'beep-only' };
  }

  // --- Transparent Enhanced Al Khairaat Watermark (Mirrors LogoWatermarkHelper.kt) ---
  function rgbToHsv(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    let h = 0;
    const s = max === 0 ? 0 : d / max;
    const v = max;

    if (d !== 0) {
      if (max === rn) h = ((gn - bn) / d) % 6;
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return [h, s, v];
  }

  function hsvToRgb(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255)
    ];
  }

  function buildTransparentLogoWatermark() {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 200;
      const h = img.naturalHeight || 200;
      logoCanvas.width = w;
      logoCanvas.height = h;
      const ctx = logoCanvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const imageData = ctx.getImageData(0, 0, w, h);
      const data = imageData.data;
      const total = w * h;
      const visited = new Uint8Array(total);
      const cleared = new Uint8Array(total);
      const queue = new Int32Array(total);
      let head = 0;
      let tail = 0;

      const isDarkOuter = (idx) => {
        const p = idx * 4;
        if (data[p + 3] <= 15) return true;
        return data[p] <= 52 && data[p + 1] <= 52 && data[p + 2] <= 52;
      };

      const enqueue = (x, y) => {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const idx = y * w + x;
        if (visited[idx]) return;
        visited[idx] = 1;
        if (isDarkOuter(idx)) {
          cleared[idx] = 1;
          data[idx * 4 + 3] = 0;
          queue[tail++] = idx;
        }
      };

      for (let x = 0; x < w; x++) {
        enqueue(x, 0);
        enqueue(x, h - 1);
      }
      for (let y = 1; y < h - 1; y++) {
        enqueue(0, y);
        enqueue(w - 1, y);
      }

      while (head < tail) {
        const idx = queue[head++];
        const x = idx % w;
        const y = (idx / w) | 0;
        enqueue(x - 1, y);
        enqueue(x + 1, y);
        enqueue(x, y - 1);
        enqueue(x, y + 1);
      }

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = y * w + x;
          const p = idx * 4;
          if (!cleared[idx]) {
            const touches =
              (x > 0 && cleared[idx - 1]) ||
              (x < w - 1 && cleared[idx + 1]) ||
              (y > 0 && cleared[idx - w]) ||
              (y < h - 1 && cleared[idx + w]);
            if (touches) {
              const maxCh = Math.max(data[p], data[p + 1], data[p + 2]);
              if (maxCh <= 85) {
                data[p + 3] = Math.round(data[p + 3] * (maxCh / 85));
              }
            }
          }
          if (data[p + 3] > 0) {
            const [hue, sat, val] = rgbToHsv(data[p], data[p + 1], data[p + 2]);
            if (sat > 0.15) {
              let nextHue = hue;
              const nextSat = Math.min(1, sat * 1.45);
              let nextVal = val;
              if (hue >= 40 && hue <= 75) {
                nextHue = Math.max(36, hue - 8);
                nextVal = Math.min(1, val * 0.86);
              } else if (hue >= 85 && hue <= 165) {
                nextVal = Math.min(1, val * 0.9);
              }
              const [nr, ng, nb] = hsvToRgb(nextHue, nextSat, nextVal);
              data[p] = nr;
              data[p + 1] = ng;
              data[p + 2] = nb;
            }
          }
        }
      }

      ctx.putImageData(imageData, 0, 0);

      // Trim empty outer margins so logo emblem scales cleanly to laptop/desktop screen
      let minX = w;
      let minY = h;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (data[(y * w + x) * 4 + 3] > 8) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX >= minX && maxY >= minY) {
        const cropW = maxX - minX + 1;
        const cropH = maxY - minY + 1;
        if (cropW < w || cropH < h) {
          const cropped = ctx.getImageData(minX, minY, cropW, cropH);
          logoCanvas.width = cropW;
          logoCanvas.height = cropH;
          ctx.putImageData(cropped, 0, 0);
        }
      }
      applyWatermarkStyles();
    };
    img.src = '../assets/logo_alkhairaat.png';
  }

  function applyWatermarkStyles() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isPortrait = vh >= vw;
    const sizePx = isPortrait
      ? Math.min(vw * 0.76, vh * 0.50)
      : Math.min(vh * 0.72, vw * 0.46);

    logoCanvas.style.width = `${Math.round(sizePx)}px`;
    logoCanvas.style.height = `${Math.round(sizePx)}px`;
    logoCanvas.style.opacity = String(watermarkPrefs.logoOpacity);

    const trimmedName = watermarkPrefs.studentName.trim();
    if (trimmedName) {
      nameWatermarkLayer.classList.remove('hidden');
      nameWatermarkText.textContent = trimmedName.toUpperCase();
      nameWatermarkText.style.color = `rgba(46, 125, 50, ${watermarkPrefs.nameOpacity})`;
      const basePx = watermarkPrefs.nameSizePx || 30;
      const responsivePx = vw >= 1280 ? basePx : Math.max(20, Math.round(basePx * 0.82));
      nameWatermarkText.style.fontSize = `${responsivePx}px`;
      nameWatermarkText.style.animationDuration = `${watermarkPrefs.speedSec}s`;
    } else {
      nameWatermarkLayer.classList.add('hidden');
    }
  }

  window.addEventListener('resize', applyWatermarkStyles);
  buildTransparentLogoWatermark();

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

  // --- Start Exam ---
  async function launchExam(rawUrl) {
    if (latestUpdateInfo && latestUpdateInfo.hasUpdate && latestUpdateInfo.forceUpdate) {
      showUpdateModal(latestUpdateInfo);
      return;
    }
    urlErrorText.classList.add('hidden');
    const res = await api.startExam(rawUrl);
    if (!res.ok) {
      urlErrorText.textContent = res.error || 'Link ujian tidak valid.';
      urlErrorText.classList.remove('hidden');
      return;
    }

    hasCapturedFormPassword = false;
    watermarkPrefs.studentName = '';
    settingStudentName.value = '';
    applyWatermarkStyles();

    dashboardView.classList.add('hidden');
    examView.classList.remove('hidden');
    examWebview.src = res.url;
    requestAnimationFrame(applyWatermarkStyles);
    setTimeout(applyWatermarkStyles, 260);
  }

  urlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    launchExam(urlInput.value);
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

    deviceCheckBody.innerHTML = `
      <p><strong>Koneksi Internet:</strong> ${navigator.onLine ? '✅ Online Siap Ujian' : '❌ Offline'}</p>
      <p><strong>Sistem Operasi:</strong> ${sys.platform} (${sys.arch}) • Build ${sys.release}</p>
      <p><strong>Monitor Terhubung:</strong> ${monitorWarning}</p>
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

  // --- Exam Settings Modal ---
  document.getElementById('btn-exam-settings').addEventListener('click', () => {
    openModal(modalExamSettings);
  });

  document.getElementById('btn-reload-exam').addEventListener('click', () => {
    examWebview.reload();
    closeModal(modalExamSettings);
  });

  const btnExamRefresh = document.getElementById('btn-exam-refresh');
  if (btnExamRefresh) {
    btnExamRefresh.addEventListener('click', () => {
      examWebview.reload();
    });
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
        const val = parseFloat(chip.getAttribute('data-val'));
        watermarkPrefs[group] = val;
        applyWatermarkStyles();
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
    if (!sec.exitPasswordEnabled) {
      const res = await api.verifyAndExitExam('');
      if (res.ok) returnToDashboard();
      return;
    }

    exitPasswordInput.value = '';
    setExitPasswordVisible(false);
    exitErrorText.classList.add('hidden');
    exitHintText.textContent = hasCapturedFormPassword
      ? 'Masukkan Password / Token Ujian yang tertulis di Google Form untuk keluar.'
      : 'Masukkan Password Pengawas (default: 123456) untuk keluar ujian.';
    openModal(modalExitExam);
    setTimeout(() => exitPasswordInput.focus(), 60);
  }

  function returnToDashboard() {
    closeModal(modalExitExam);
    closeModal(modalExamSettings);
    closeModal(modalViolation);
    examWebview.src = 'about:blank';
    examView.classList.add('hidden');
    dashboardView.classList.remove('hidden');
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

  document.getElementById('btn-ack-violation').addEventListener('click', () => {
    closeModal(modalViolation);
  });

  // --- App Auto-Update Notification & Downloader ---
  function showUpdateModal(info) {
    latestUpdateInfo = info;
    downloadedUpdatePath = '';
    const isForced = Boolean(info.forceUpdate);
    updateModalTitle.textContent = isForced
      ? '⚠️ Pembaruan Wajib Diperlukan'
      : `🔔 Pembaruan Tersedia (v${info.remoteVersionName})`;
    updateVersionSummary.textContent = `Versi terpasang: v${info.localVersionName} (Build ${info.localVersionCode}) → Versi terbaru: v${info.remoteVersionName} (Build ${info.remoteVersionCode})`;
    updateReleaseNotes.textContent = info.releaseNotes || '';
    updateStatusMsg.classList.add('hidden');
    updateProgressWrap.classList.add('hidden');
    btnUpdateDownload.classList.remove('hidden');
    btnUpdateLaunch.classList.add('hidden');
    btnCloseUpdateX.classList.toggle('hidden', isForced);
    btnUpdateLater.classList.toggle('hidden', isForced);
    openModal(modalUpdate);
  }

  async function runUpdateCheck(manual = false) {
    try {
      const localMeta = await api.getLocalVersion();
      if (localMeta && localMeta.versionName) {
        appVersionLabel.textContent = `Versi Desktop v${localMeta.versionName} (Build ${localMeta.versionCode}) • Watermark + Anti Screenshot Aktif`;
      }
      const res = await api.checkForUpdate();
      if (!res.ok) {
        if (manual) {
          alert(`Gagal memeriksa pembaruan: ${res.error || 'Periksa koneksi internet.'}`);
        }
        return;
      }
      if (res.hasUpdate) {
        latestUpdateInfo = res;
        updateBannerTitle.textContent = `🔔 Versi Baru v${res.remoteVersionName} Tersedia!`;
        updateBannerDesc.textContent = res.releaseNotes || 'Segera perbarui aplikasi Exambro Desktop.';
        updateBanner.classList.remove('hidden');
        showUpdateModal(res);
      } else {
        updateBanner.classList.add('hidden');
        if (manual) {
          alert(
            `Aplikasi Desktop Anda sudah versi terbaru.\n\nVersi terpasang: v${res.localVersionName} (Build ${res.localVersionCode})\nVersi di server Desktop: v${res.remoteVersionName} (Build ${res.remoteVersionCode})`
          );
        }
      }
    } catch (_) {}
  }

  document.getElementById('btn-open-update-modal').addEventListener('click', () => {
    if (latestUpdateInfo) showUpdateModal(latestUpdateInfo);
  });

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
    if (!latestUpdateInfo) return;
    btnUpdateDownload.disabled = true;
    btnUpdateDownload.textContent = '⏳ Mengunduh...';
    updateStatusMsg.classList.add('hidden');
    updateProgressFill.style.width = '0%';
    updateProgressWrap.classList.remove('hidden');

    const res = await api.downloadUpdateExe(
      latestUpdateInfo.downloadUrl,
      latestUpdateInfo.remoteVersionName
    );
    btnUpdateDownload.disabled = false;
    btnUpdateDownload.textContent = '⬇️ Download .exe Terbaru';

    if (res.ok) {
      downloadedUpdatePath = res.filePath;
      updateProgressFill.style.width = '100%';
      updateStatusMsg.textContent = `✅ Unduhan selesai! Membuka versi terbaru secara otomatis...`;
      updateStatusMsg.className = 'success-text';
      updateStatusMsg.classList.remove('hidden');
      btnUpdateDownload.classList.add('hidden');
      btnUpdateLaunch.classList.add('hidden');

      // Automatically launch the downloaded installer/exe and quit current instance
      setTimeout(async () => {
        await api.launchUpdateExe(downloadedUpdatePath);
      }, 400);
    } else {
      updateStatusMsg.textContent = `❌ ${res.error || 'Gagal mengunduh.'} Silakan klik "Portal Web" untuk mengunduh lewat browser.`;
      updateStatusMsg.className = 'error-text';
      updateStatusMsg.classList.remove('hidden');
    }
  });

  btnUpdateLaunch.addEventListener('click', async () => {
    if (!downloadedUpdatePath) return;
    const res = await api.launchUpdateExe(downloadedUpdatePath);
    if (!res.ok) {
      updateStatusMsg.textContent = `❌ ${res.error || 'Silakan buka file dari folder Downloads.'}`;
      updateStatusMsg.className = 'error-text';
      updateStatusMsg.classList.remove('hidden');
    }
  });

  runUpdateCheck(false);
})();
