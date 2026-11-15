# KasKu — Android starter project

Proyek ini mengemas prototype `kasku-preview.html` menjadi fondasi aplikasi Android menggunakan **Capacitor**. UI prototype dipertahankan dan disesuaikan agar mengisi layar perangkat Android.

## Struktur folder

```text
kasku-android/
├── android/                     # Dibuat otomatis oleh Capacitor CLI
├── docs/
│   ├── opencode/                # Prompt utama dan prompt lanjutan OpenCode
│   └── reference/               # Prototype HTML asli sebagai acuan
├── scripts/                     # Skrip persiapan web
├── www/
│   ├── index.html               # Aplikasi UI yang dijalankan WebView
│   └── assets/
│       ├── css/native.css       # Penyesuaian tampilan Android
│       └── js/native-bridge.js  # Persistensi transaksi/akun lokal sementara
├── capacitor.config.ts
├── package.json
└── README.md
```

## Persyaratan pengembangan

- Node.js 22 LTS atau lebih baru (lihat `.nvmrc`) dan npm.
- Android Studio versi stabil, Android SDK (compileSdk 36), dan Android SDK Platform Tools.
- JDK 21 LTS (pastikan `JAVA_HOME` menunjuk ke JDK 21).
- Perangkat Android dengan USB debugging atau emulator.

## Menyiapkan proyek Android

Jalankan dari folder root proyek:

```bash
npm install
npm run android:init
npm run android:sync
npm run android:open
```

`android:init` menghasilkan proyek native Android resmi dari Capacitor. Setelah Android Studio terbuka, tunggu Gradle Sync selesai, pilih emulator/perangkat, lalu tekan **Run**.

Untuk membuat APK debug melalui terminal Windows:

```bash
npm run android:build:debug
```

Hasil umumnya berada di `android/app/build/outputs/apk/debug/app-debug.apk`.

Untuk Linux/macOS, setelah sinkronisasi:

```bash
cd android
./gradlew assembleDebug
```

## CI/CD

- `.github/workflows/android.yml` — berjalan saat push ke `main`/`fix/**` dan PR ke `main`: `npm ci`, cek konsistensi versi (`npm run version:check`), `npm run android:sync`, lalu `./gradlew assembleDebug test`. APK debug dan laporan unit test diunggah sebagai artifact.
- `.github/workflows/android-release.yml` — berjalan manual (Actions → Android Release → Run workflow) atau saat push tag `v*`: membangun APK/AAB rilis yang ditandatangani, lalu memverifikasi tanda tangan dengan `apksigner`.

Signing rilis di CI memakai repository secrets: `KASKU_KEYSTORE_BASE64` (file `.jks` yang di-base64), `KASKU_KEYSTORE_PASSWORD`, `KASKU_KEY_ALIAS`, `KASKU_KEY_PASSWORD`. Untuk build lokal, salin `android/keystore.properties.example` menjadi `android/keystore.properties` (tidak di-commit) atau set environment variable `KASKU_KEYSTORE_FILE`/`KASKU_KEYSTORE_PASSWORD`/`KASKU_KEY_ALIAS`/`KASKU_KEY_PASSWORD`. Bila tidak tersedia, build release tetap berjalan tetapi tidak ditandatangani.

## Status implementasi saat ini

**Sudah tersedia**
- UI dari prototype: onboarding, PIN flow, dashboard, transaksi, budget, laporan, pengaturan, akun, dan halaman scan struk.
- Tampilan menyesuaikan layar penuh Android.
- Penyimpanan lokal sementara untuk data transaksi dan penambahan akun melalui localStorage.
- Konfigurasi awal Capacitor dan daftar plugin perangkat yang dapat dipakai pada tahap berikutnya.

**Belum boleh dianggap siap produksi**
- PIN dan profil belum memakai autentikasi/penyimpanan aman yang benar.
- Sebagian layar/aksi masih simulasi atau data contoh (misalnya OCR, transfer, budget, export, beberapa pengaturan).
- Data contoh transaksi/akun bawaan prototype masih dipakai pada instalasi baru.
- Data transaksi sementara memakai localStorage; belum dimigrasikan ke SQLite terenkripsi/penyimpanan database terstruktur.
- Tailwind CSS dan Font Awesome masih dimuat dari CDN pada prototype. Aplikasi memerlukan internet untuk memuat aset tersebut sampai OpenCode memindahkannya ke aset lokal.
- Belum ada pengujian perangkat, backup/restore, migrasi database, atau rilis signed APK/AAB.

## Keamanan dan implementasi saat ini

- PIN tidak disimpan dalam bentuk teks biasa. Hash PBKDF2 dibuat dengan Web Crypto API dan disimpan sebagai salt + hash yang aman.
- Profil pengguna disimpan secara minimal dan dibatasi pada data yang diperlukan.
- Aplikasi masih memakai storage lokal untuk prototype/demo; transisi ke SQLite aman dan migrasi data perlu dilakukan sebelum rilis produksi.
- Semua perubahan arsitektur utama dicatat di `docs/IMPLEMENTATION_PLAN.md`.

## Aturan penting

- Aplikasi dirancang offline-first; jangan menambahkan backend/cloud/login pihak ketiga tanpa persetujuan.
- Jangan menyimpan PIN dalam teks biasa. Gunakan derivasi hash yang aman dan Android Keystore untuk material rahasia.
- Jangan mengklaim OCR sudah berjalan sebelum integrasi on-device diuji.
- Jangan menghapus atau mengubah fitur UI prototype tanpa alasan dan tanpa mencatatnya.
- Gunakan data dummy hanya sebagai seed/demo dan sediakan cara menghapusnya.
- Baca `docs/opencode/MASTER_PROMPT.md` sebelum meminta OpenCode mengubah proyek.
