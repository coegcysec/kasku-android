# KasKu — Aplikasi Pencatat Keuangan Pribadi (Android)

KasKu adalah aplikasi pencatat keuangan pribadi berbasis **Capacitor** (WebView + plugin native Android). Aplikasi berjalan **offline-first** di perangkat, ditujukan untuk penggunaan personal tanpa backend/cloud wajib.

- **Versi aplikasi:** `1.9.0` (`versionCode` 36, Android)
- **Package:** `com.kasku.app`
- **Platform target:** Android (Capacitor 8, compileSdk 36, minSdk/targetSdk sesuai `android/variables.gradle`)

> Status: **siap dipakai untuk kebutuhan personal/offline**, namun beberapa fitur (terutama OCR struk dan beberapa alur lanjutan) masih bersifat best-effort/pratinjau dan **perlu verifikasi di perangkat fisik**. Bukan rilis produksi tersertifikasi.

## Fitur utama

- **Onboarding & keamanan lokal:** profil nama, PIN aplikasi (hash PBKDF2 via Web Crypto, bukan plaintext), kunci aplikasi saat cold start/resume, opsi buka dengan biometrik (sidik jari/wajah) bila perangkat mendukung.
- **Beranda:** ringkasan saldo/periode gajian, jatah per hari, kartu akun, ringkasan budget, carousel ringkasan, daftar transaksi terbaru.
- **Transaksi:** catat Pengeluaran/Pemasukan/Transfer (termasuk biaya admin transfer), kategori/sub-kategori, akun, merchant/catatan/tanggal (Hari ini/Kemarin/Atur tanggal), pencarian & filter rentang tanggal, edit/hapus, tampilan daftar per jenis.
- **Budget:** budget total periode & budget per kategori, progres terpakai/sisa/lebih, peringatan bila total kategori melebihi budget total (periode mengikuti tanggal gajian).
- **Laporan (Pengeluaran):** ringkasan periode (mengikuti periode gajian), breakdown Kategori/Akun/Merchant (ikon kartu mengikuti kategori, jenis akun, atau toko untuk merchant), donut & tren, drill-down ke sub-kategori/merchant/akun hingga daftar transaksi, filter rentang tanggal, ekspor (PDF; CSV sesuai kemampuan yang tersedia).
- **Akun & pengaturan:** kelola akun & saldo/penyesuaian, tema (terang/gelap/sistem), kelola kategori & sub-kategori (tambah/ubah nama, sub, dan ikon dari pilihan yang tersedia; kategori bawaan & buatan sendiri; transaksi/budget lama ikut termigrasi saat nama diubah), tanggal gajian, impor/ekspor data, undo impor, hapus data (dengan konfirmasi).
- **Impor CSV:** pratinjau impor (ringkasan, pemetaan akun/tujuan, penyesuaian saldo/saldo awal, deteksi duplikat, konfirmasi atomik) — termasuk format contoh di `sample data/`.
- **Scan Struk (OCR on-device):** alur ambil/pilih foto & baca teks via ML Kit (best-effort parsing nominal/merchant/tanggal) untuk membantu isi form transaksi — **perlu verifikasi akurasi di perangkat**.
- **Penyimpanan:** SQLite native (plugin Capacitor, enkripsi didukung di Android) dengan fallback/mekanisme recovery penyimpanan; aset web lokal (Tailwind CSS & Font Awesome dibundel lokal).

## Struktur proyek (ringkas)

```text
kasku-android/
├── android/                 # Proyek native Android (Capacitor)
├── docs/                    # Dokumen (versioning, checklist, dsb.)
├── output/                  # Artefak build (APK/AAB); APK terbaru untuk rilis repo
├── resources/
│   └── icon/                # Sumber ikon/splash aplikasi
├── sample data/             # Contoh CSV impor (dipakai build/skrip)
├── scripts/                 # Skrip build web, entry bundling, build Android, cek versi
├── src/                     # Sumber kebenaran (generated -> www/)
│   ├── app/parts/           # Potongan main.js (24 file, dirakit urut)
│   ├── css/parts/           # Potongan app.css (7 file, dirakit urut)
│   └── html/parts/          # Potongan index.html (18 file, dirakit urut)
├── www/                     # Web root untuk WebView (generated; jangan diedit manual)
│   ├── index.html
│   └── assets/{css,js,webfonts}/
├── capacitor.config.cjs     # Konfigurasi Capacitor
├── package.json
└── README.md
```

## Prasyarat pengembangan

- **Node.js** 22 LTS atau lebih baru (lihat `.nvmrc`) & npm.
- **JDK** 21 LTS (`JAVA_HOME` mengarah ke JDK 21).
- **Android Studio** (stabil), **Android SDK** (compileSdk 36) & Platform Tools.
- Perangkat Android (USB debugging) atau emulator untuk menjalankan/menguji.

## Menjalankan & build

```bash
# instal dependensi
npm install

# siapkan/bundle aset web (Tailwind, Font Awesome, JS bundle)
npm run web:build

# validasi kontrak global (274 fungsi, 87 handler HTML, 8 variabel shared)
npm run check:globals

# sinkronkan ke proyek Android
npm run android:sync

# buka di Android Studio
npm run android:open
```

Build APK debug (Windows/terminal, akan sync + `assembleDebug` dan menyalin ke `output/`):

```bash
npm run android:build:debug
```

> `www/index.html`, `www/assets/css/app.css`, dan `www/assets/js/app.js` dihasilkan dari `src/` oleh `npm run web:build` — jangan mengeditnya langsung. Jalankan `npm run check:globals` bila mengubah handler HTML atau ekspor fungsi.

Alternatif manual (setelah sync):

```bash
cd android
# Windows: gradlew.bat assembleDebug
./gradlew assembleDebug
```

Output debug umumnya: `android/app/build/outputs/apk/debug/app-debug.apk` dan salinan di `output/KasKu-<version>-debug.apk`.

### Rilis (signed)

Signing rilis dibaca dari `android/keystore.properties` (tidak di-commit, lihat `android/keystore.properties.example`) atau environment variable `KASKU_KEYSTORE_FILE`, `KASKU_KEYSTORE_PASSWORD`, `KASKU_KEY_ALIAS`, `KASKU_KEY_PASSWORD`. Tanpa itu, build release dapat berjalan namun **tidak ditandatangani**. Jangan commit keystore/secret.

## Artefak APK

- APK build terbaru yang disertakan di repo: lihat folder [`output/`](output/) (`KasKu-1.9.0-debug.apk` untuk versi saat ini).

## CI/CD

- `.github/workflows/android.yml` — push ke `main`/`fix/**` & PR ke `main`: `npm ci`, cek konsistensi versi, `npm run android:sync`, `assembleDebug` + `test`, unggah artifact.
- `.github/workflows/android-release.yml` — manual/tag `v*`: build APK/AAB rilis bertanda tangan & verifikasi (`apksigner`) menggunakan repository secrets.

## Catatan penting & batasan

- **Offline-first:** jangan menambah backend/cloud/login pihak ketiga tanpa persetujuan.
- **Keamanan:** PIN tidak disimpan plaintext (hash PBKDF2). Penyimpanan bersifat lokal; evaluasi kebutuhan keamanan Anda sebelum menyimpan data sensitif. Keystore/secret tidak boleh di-commit.
- **Scan struk (OCR):** fitur OCR struk adalah best-effort; hasil bergantung kualitas foto — verifikasi sebelum diandalkan.
- **Data & migrasi:** lakukan backup/ekspor berkala. Perubahan skema/data mengikuti evolusi aplikasi (lihat `docs/VERSIONING.md`).
- **Verifikasi:** perubahan `1.9.0` (edit kategori & sub-kategori, pemilih ikon, ikon kartu laporan) sudah diuji di perangkat fisik; status tiap fitur tetap tercatat di `docs/VERSIONING.md`.

## Dokumentasi terkait

- [`docs/VERSIONING.md`](docs/VERSIONING.md) — aturan versi & riwayat perubahan.
- [`docs/FEATURE_CHECKLIST.md`](docs/FEATURE_CHECKLIST.md) — checklist fitur (jika relevan).

## Lisensi

Lihat ketentuan lisensi di repositori ini (jika ada). Jika belum ditentukan, anggap penggunaan sesuai hak pemilik repositori.
