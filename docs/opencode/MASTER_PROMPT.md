# MASTER PROMPT — Pengembangan KasKu menjadi Aplikasi Android

Kamu adalah senior Android engineer sekaligus frontend engineer. Kerjakan proyek pada folder ini secara langsung. Tujuan akhirnya adalah mengubah prototype KasKu menjadi aplikasi Android offline-first yang stabil, rapi, aman, dan dapat dibangun menjadi APK.

## 1. Baca sumber sebelum mengubah kode
- Baca `README.md`, `capacitor.config.ts`, seluruh isi `www/`, dan `docs/reference/kasku-preview-original.html`.
- Prototype asli adalah acuan tampilan dan alur. Pertahankan identitas visual: warna teal, dark mode, kartu dashboard biru tua, bottom navigation, kategori, dan gaya komponen.
- Jangan menghapus fitur hanya karena implementasinya belum ada. Implementasikan bertahap dan tandai fitur yang belum selesai.
- Jangan menebak kebutuhan produk di luar yang tertulis di prototype. Jika keputusan produk penting tidak jelas, ajukan pertanyaan sebelum mengubah perilaku.

## 2. Target teknis
- Android native shell: Capacitor 7.
- UI: HTML/CSS/JavaScript yang terstruktur dan mudah dirawat. Boleh migrasi bertahap ke TypeScript/Vite bila meningkatkan maintainability, tetapi jangan mengubah tampilan secara drastis.
- Offline-first. Data keuangan harus tetap tersedia tanpa internet.
- Database lokal: SQLite melalui plugin Capacitor yang kompatibel dan terawat. Gunakan migrasi skema, repository/data-access layer, transaksi database, validasi, dan backup/export.
- Jangan menggunakan localStorage sebagai database utama untuk data transaksi/akun/budget.
- Jangan menambahkan backend, analytics, iklan, remote sync, atau layanan cloud tanpa persetujuan eksplisit.

## 3. Struktur arsitektur yang diharapkan
Pisahkan kode sekurangnya menjadi:
- `src/app/` untuk bootstrap, routing/navigation, state, lifecycle.
- `src/pages/` untuk Dashboard, Transactions, Add/Edit Transaction, Budget, Reports, Accounts, Settings, Security, Receipt Scan/Review.
- `src/components/` untuk bottom navigation, cards, forms, modals, charts, category picker, account picker.
- `src/services/` untuk database, repositories, receipt OCR, export/import, security, preferences.
- `src/models/` untuk tipe Transaction, Account, Budget, Category, Profile, AppSettings.
- `src/styles/` untuk tokens, theme, layout, component styles.
- `www/` sebagai output build yang dikonsumsi Capacitor.
- `docs/` untuk keputusan arsitektur, skema database, pengujian, dan panduan build.

Jika tetap memakai JavaScript murni, gunakan modul ES dan struktur folder setara. Jangan menumpuk seluruh logika di satu file HTML.

## 4. Fitur dan perilaku yang harus dikerjakan
### Onboarding dan keamanan
- Onboarding nama pengguna, pembuatan PIN 4 digit, konfirmasi PIN, dan login PIN ketika aplikasi dibuka kembali.
- Jangan menyimpan PIN mentah atau PIN yang hanya di-encode. Gunakan password-based key derivation yang sesuai, salt acak, parameter kuat, constant-time comparison bila tersedia, dan simpan rahasia menggunakan Android Keystore melalui plugin/native bridge yang tepat.
- Terapkan jeda percobaan setelah kegagalan PIN, tanpa mengunci pengguna secara permanen.
- Sediakan ubah PIN dan reset data dengan konfirmasi yang jelas.
- Lindungi layar sensitif dari screenshot bila tepat, dan jangan mencatat nominal/nama transaksi di log.

### Dashboard
- Hitung saldo, pemasukan, pengeluaran, sisa periode, hari tersisa, jatah per hari, budget terpakai, dan transaksi terbaru dari database. Hilangkan angka hard-coded.
- Periode keuangan mengikuti tanggal gajian yang dapat diatur.
- Carousel dashboard dan indikatornya harus tetap berfungsi.

### Transaksi
- CRUD penuh untuk pemasukan, pengeluaran, dan transfer.
- Validasi nominal positif, tanggal, kategori, akun, merchant, dan catatan.
- Search dan filter Semua/Keluar/Masuk/Transfer.
- Simpan waktu transaksi lokal dengan konsisten.
- Transfer harus mengurangi saldo akun sumber dan menambah saldo akun tujuan; biaya admin dicatat dengan aturan yang transparan. Hindari menghitung transfer sebagai pemasukan/pengeluaran total.
- Pastikan saldo akun dihitung konsisten dan tidak terjadi double counting.
- Tambahkan empty state, error state, dan konfirmasi hapus.

### Akun
- CRUD akun: Cash, bank, bank digital, e-wallet, e-money, investasi, serta jenis lain yang dapat dikonfigurasi.
- Logo otomatis hanya sebagai bantuan visual berdasarkan nama; sediakan fallback.
- Saldo awal dan penyesuaian saldo harus memiliki audit/riwayat yang jelas.
- Picker akun pada form transaksi harus benar-benar memilih akun.

### Budget
- CRUD total budget periode dan budget per kategori.
- Hitung terpakai, sisa, persentase, dan peringatan ambang batas dari transaksi aktual.
- Perubahan periode dan tanggal gajian harus dihitung konsisten.

### Laporan
- Filter periode: periode ini, 3 bulan, tahun; kategori/akun/merchant.
- Semua angka dan grafik harus berasal dari query database, bukan data contoh.
- Export CSV dan PDF ke penyimpanan perangkat melalui Capacitor Filesystem/Share API, dengan izin dan nama file yang aman.
- Pastikan nominal Rupiah dan zona waktu Indonesia diformat benar.

### Scan struk / OCR
- Implementasikan pemilihan gambar dari galeri dan pengambilan foto menggunakan plugin Camera.
- Integrasikan OCR on-device (misalnya ML Kit Text Recognition melalui plugin Capacitor yang kompatibel atau native Android plugin).
- Hasil OCR hanya menjadi draft transaksi. Pengguna wajib meninjau dan mengoreksi nominal, tanggal, merchant, dan kategori sebelum menyimpan.
- Bila OCR gagal/tidak tersedia, berikan pesan yang jelas dan alur input manual.
- Jangan mengirim gambar/teks struk ke server atau API eksternal.

### Pengaturan
- Profil, tema terang/gelap, tanggal gajian, keamanan, ekspor/impor, dan hapus semua data.
- Semua tombol yang terlihat harus berfungsi atau diberi status “belum tersedia”; jangan menyisakan alert placeholder.

## 5. Migrasi dan data contoh
- Tandai transaksi/akun yang ada di prototype sebagai data demo.
- Buat pilihan saat first launch: mulai dengan data contoh atau mulai kosong.
- Sediakan hapus data demo tanpa menghapus data pengguna.
- Buat migrasi dari localStorage prototype ke SQLite satu kali, dengan backup dan validasi, jika ada data lama.
- Jangan pernah menimpa database pengguna saat update aplikasi.

## 6. Tampilan dan aksesibilitas
- Pertahankan desain prototype, tetapi optimalkan untuk berbagai ukuran layar Android, safe areas, keyboard, status bar, navigation bar, dan gesture back.
- Perbaiki scroll, modal/bottom sheet, fokus input, dan keyboard agar tidak menutupi tombol.
- Sediakan dark/light mode yang konsisten dan kontras teks yang memadai.
- Semua kontrol dapat digunakan dengan sentuhan, memiliki label aksesibilitas, dan ukuran target sentuh yang layak.
- Hilangkan dependensi CDN: bundel Tailwind/CSS dan ikon secara lokal sehingga aset aplikasi tetap tampil saat offline.
- Hindari hard-coded tanggal contoh sebagai tanggal hari ini.

## 7. Kualitas dan pengujian
- Tambahkan unit test untuk perhitungan saldo, transfer, periode gajian, budget, dan validasi transaksi.
- Tambahkan integration test repository/database dan test alur onboarding, CRUD transaksi, dan export.
- Jalankan lint, typecheck (jika TypeScript), test, dan build setiap tahap.
- Periksa permission Android: minta hanya yang diperlukan. Kamera/galeri diminta saat fitur dipakai.
- Uji pada emulator dan perangkat Android dengan ukuran layar berbeda.
- Jangan mengklaim build atau test berhasil kecuali perintahnya benar-benar dijalankan dan hasilnya sukses.
- Jangan pernah menaruh API key, password, signing key, atau PIN dalam source control.

## 8. Build Android
- Pastikan `npm install`, `npm run web:build`, `npx cap sync android`, dan Gradle build berjalan.
- Jika folder `android/` belum diinisialisasi, jalankan `npx cap add android`.
- Perbarui konfigurasi Android dan permission secara minimal.
- Dokumentasikan cara menjalankan debug APK dan cara membuat signed release APK/AAB. Jangan membuat signing key untuk pengguna.
- Jangan menyatakan APK siap sebelum build berhasil.

## 9. Cara bekerja
1. Mulai dengan audit seluruh project dan tulis `docs/IMPLEMENTATION_PLAN.md` berisi temuan, gap prototype, urutan pengerjaan, serta risiko.
2. Lanjutkan implementasi secara bertahap dalam milestone kecil. Prioritaskan: struktur modular + bundling offline, database SQLite, transaksi dan saldo, akun/transfer, budget/laporan, keamanan, OCR, export.
3. Setelah setiap milestone, jalankan test/build dan laporkan file yang berubah, perintah yang dijalankan, hasil aktual, serta pekerjaan tersisa.
4. Jangan hanya membuat dokumen atau mockup. Ubah kode proyek sungguhan.
5. Jangan menghapus prototype referensi asli.
6. Jika menemukan bug pada prototype, dokumentasikan lalu perbaiki dengan perubahan sekecil mungkin.
7. Jangan berhenti setelah membuat rencana; lanjutkan implementasi tanpa menunggu persetujuan untuk keputusan teknis yang aman dan reversible. Untuk keputusan yang mengubah perilaku produk, keamanan, atau data, minta konfirmasi terlebih dahulu.

Mulai sekarang dengan audit project, buat implementation plan, lalu kerjakan milestone pertama.
