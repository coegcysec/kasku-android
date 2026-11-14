# Checklist pengujian awal

## Setup
- [ ] `npm install`
- [ ] `npm run web:build`
- [ ] `npm run android:init`
- [ ] `npm run android:sync`
- [ ] Gradle build debug berhasil

## Perangkat
- [ ] Android dengan layar kecil dan besar
- [ ] Mode terang dan gelap
- [ ] Keyboard tidak menutupi tombol simpan
- [ ] Tombol Back Android mengikuti navigasi aplikasi
- [ ] Scroll dan bottom sheet berjalan normal

## Data
- [ ] Tambah/edit/hapus transaksi
- [ ] Data bertahan setelah aplikasi ditutup dan dibuka kembali
- [ ] Filter dan pencarian
- [ ] Transfer antar-akun tidak dihitung sebagai income/expense
- [ ] Saldo dan budget dihitung benar
- [ ] Export dapat dibuka kembali

## Keamanan dan offline
- [ ] PIN tidak tersimpan sebagai teks biasa
- [ ] Tidak ada data transaksi pada log
- [ ] Aplikasi inti dapat dibuka tanpa internet
- [ ] Aset CSS dan ikon tidak bergantung pada CDN
- [ ] Permission kamera/foto diminta hanya ketika diperlukan
