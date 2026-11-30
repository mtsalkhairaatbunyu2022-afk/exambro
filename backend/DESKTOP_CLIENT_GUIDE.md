# Exambro CBT Desktop (Windows / PC)

Aplikasi ini dirancang untuk mendampingi versi Android agar siswa yang menggunakan laptop/komputer sekolah dapat menjalankan ujian dengan aman dan terkunci (Kiosk Mode).

## Panduan Penggunaan untuk Admin / Proktor Sekolah:

1. **Unduh & Install Node.js** di laptop proktor atau komputer klien jika ingin membungkus web menjadi aplikasi `.exe`.
2. Gunakan pembungkus open-source ringan seperti **Electron** atau **NW.js**, atau arahkan browser Chrome/Edge siswa ke mode Kiosk:
   ```bash
   chrome.exe --kiosk "https://exambro-9cn.pages.dev" --disable-pinch --overscroll-history-navigation=0
   ```
3. Alternatif paling praktis untuk komputer Windows di ruang ujian sekolah adalah menggunakan **Safe Exam Browser (SEB)** atau membuat pintasan Chrome Kiosk agar siswa tidak bisa membuka tab lain atau keluar dari halaman ujian sebelum menekan tombol keluar yang diawasi pengawas.

Pengaturan ini berjalan berdampingan dengan sistem Android yang sudah ada tanpa merusak sedikit pun konfigurasi APK Android yang sedang berjalan.
