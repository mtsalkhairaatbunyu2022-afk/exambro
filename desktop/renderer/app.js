(function () {
  const api = window.exambroDesktop;

  const dashboardView = document.getElementById('dashboard-view');
  const examView = document.getElementById('exam-view');
  const examWebview = document.getElementById('exam-webview');

  const urlForm = document.getElementById('exam-url-form');
  const urlInput = document.getElementById('exam-url-input');
  const urlErrorText = document.getElementById('url-error-text');
  const btnPasteUrl = document.getElementById('btn-paste-url');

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
  const exitErrorText = document.getElementById('exit-error-text');
  const exitHintText = document.getElementById('exit-hint-text');

  const modalViolation = document.getElementById('modal-violation');
  const violationTitle = document.getElementById('violation-title');
  const violationReason = document.getElementById('violation-reason');

  let qrStream = null;
  let qrScanRaf = null;
  let hasCapturedFormPassword = false;

  const watermarkPrefs = {
    studentName: '',
    logoOpacity: 0.13,
    nameOpacity: 0.20,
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

  // --- Male-only TTS warning (Mirrors TtsVoiceHelper.kt) ---
  function isMaleVoiceDescriptor(name) {
    const lower = String(name || '').toLowerCase();
    if (lower.includes('female') || lower.includes('wanita') || lower.includes('perempuan')) {
      return false;
    }
    return (
      lower.includes('ardi') ||
      lower.includes('male') ||
      lower.includes('pria') ||
      lower.includes('laki') ||
      lower.includes('ide') ||
      lower.includes('dfz')
    );
  }

  function speakMaleWarning(text) {
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'id-ID';
      utterance.rate = 0.98;

      const voices = window.speechSynthesis.getVoices() || [];
      const idVoices = voices.filter((v) =>
        String(v.lang || '').toLowerCase().startsWith('id') ||
        String(v.lang || '').toLowerCase().startsWith('in')
      );
      const maleVoice = idVoices.find((v) => isMaleVoiceDescriptor(v.name));
      if (maleVoice) {
        utterance.voice = maleVoice;
        utterance.pitch = 0.94;
      } else {
        if (idVoices[0]) utterance.voice = idVoices[0];
        utterance.pitch = 0.68;
      }
      window.speechSynthesis.speak(utterance);
    } catch (_) {}
  }

  // --- Transparent Enhanced Alkhairaat Watermark (Mirrors LogoWatermarkHelper.kt) ---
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
      applyWatermarkStyles();
    };
    img.src = '../assets/logo_alkhairaat.jpg';
  }

  function applyWatermarkStyles() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isPortrait = vh >= vw;
    const sizePx = isPortrait
      ? Math.min(vw * 0.78, vh * 0.50)
      : Math.min(vh * 0.68, vw * 0.45);

    logoCanvas.style.width = `${Math.round(sizePx)}px`;
    logoCanvas.style.height = `${Math.round(sizePx)}px`;
    logoCanvas.style.opacity = String(watermarkPrefs.logoOpacity);

    const trimmedName = watermarkPrefs.studentName.trim();
    if (trimmedName) {
      nameWatermarkLayer.classList.remove('hidden');
      nameWatermarkText.textContent = `${trimmedName}  •  CBT MTs Alkhairaat Bunyu`;
      nameWatermarkText.style.color = `rgba(22, 101, 52, ${watermarkPrefs.nameOpacity})`;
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

  qrFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        if (typeof window.jsQR !== 'function') {
          qrResultMsg.textContent = 'Modul pembaca QR belum termuat.';
          return;
        }
        qrCaptureCanvas.width = img.width;
        qrCaptureCanvas.height = img.height;
        const ctx = qrCaptureCanvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, img.width, img.height);
        const code = window.jsQR(imgData.data, img.width, img.height);
        if (code && code.data) {
          closeModal(modalQr);
          urlInput.value = code.data.trim();
          launchExam(code.data.trim());
        } else {
          qrResultMsg.textContent = 'QR Code tidak terbaca pada gambar tersebut. Coba gambar yang lebih jelas.';
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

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

  // --- Exam Exit Flow ---
  async function openExitExamModal() {
    const sec = await api.getSecurityConfig();
    if (!sec.exitPasswordEnabled) {
      const res = await api.verifyAndExitExam('');
      if (res.ok) returnToDashboard();
      return;
    }

    exitPasswordInput.value = '';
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
    speakMaleWarning(
      `Peringatan ujian ke ${count}. Anda terdeteksi ${reason}. Harap tetap berada di layar ujian.`
    );
  });

  api.onRequestExitDialog(() => {
    openExitExamModal();
  });

  document.getElementById('btn-ack-violation').addEventListener('click', () => {
    closeModal(modalViolation);
  });
})();
