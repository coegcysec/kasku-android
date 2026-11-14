# Implementation Plan

## Status saat ini
- Proyek web prototype sudah dibungkus untuk Android dengan Capacitor.
- Android platform native telah dibuat dan sinkronisasi web asset sudah berjalan.
- Build debug native memerlukan JDK dan Android SDK yang tersedia di mesin pengembang.
- PIN keamanan sudah dilindungi dengan hash PBKDF2 di browser WebView, bukan disimpan sebagai teks biasa.

## Fokus pengerjaan saat ini
1. Menyelesaikan environment build Android (JDK + Android SDK).
2. Menyimpan state profil/pengguna dengan keamanan dasar.
3. Memperkuat data sementara agar tidak menyimpan PIN mentah atau secret plain text.
4. Menjaga kompatibilitas UI prototype dengan WebView Android.
5. Meningkatkan struktur kode agar lebih mudah dikelola di masa depan.

## Risk dan catatan
- Data transaksi prototype masih dibuat di browser storage untuk iterasi cepat; ini harus migrasi ke SQLite lokal yang aman sebelum rilisan produksi.
- Pengguna perlu melengkapi SDK Android agar build debug dan testing Android bisa dijalankan.
- GitHub repo ini tetap merupakan starter project, bukan build final yang siap produksi.

## Langkah berikutnya
- Instal dan validasi Android SDK.
- Jalankan Gradle debug build.
- Uji alur onboarding, PIN, transaksi, dan dashboard pada emulator/perangkat.
- Siapkan migrasi database terstruktur dan pencegahan data loss sebelum penambahan fitur lebih lanjut.
