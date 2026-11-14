# Arsitektur target

## Alur runtime
`www/` adalah web root yang dimuat Capacitor WebView. Capacitor menyediakan jembatan ke fitur native Android. `src/` dapat diperkenalkan oleh OpenCode saat refactor modular; hasil build tetap ditempatkan di `www/`.

## Lapisan yang disarankan
- Presentation: halaman dan komponen UI.
- Application: use cases dan state.
- Domain: model dan aturan hitung keuangan murni.
- Data: SQLite, repository, migrasi, import/export.
- Platform: kamera, OCR, filesystem, secure storage, status bar.

## Prinsip data
- Simpan nominal sebagai integer rupiah (bukan floating point).
- Simpan tanggal transaksi sebagai ISO date lokal dan waktu secara konsisten.
- Transfer adalah perpindahan antar-akun, bukan income/expense.
- Semua ringkasan dihitung dari sumber data transaksi dan saldo awal.
- Database lokal adalah sumber kebenaran; UI tidak menyimpan salinan angka agregat sebagai data utama.
