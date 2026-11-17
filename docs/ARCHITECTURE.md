# Arsitektur target

## Alur runtime
`www/` adalah web root yang dimuat Capacitor WebView. Capacitor menyediakan jembatan ke fitur native Android.

## Sumber kebenaran & build (P01–P04)
`src/` adalah sumber kebenaran. `www/index.html`, `www/assets/css/app.css`, dan `www/assets/js/app.js` adalah **generated** — jangan diedit manual.

- `src/app/main.js` — rakitan deterministik dari `src/app/parts/*.js` (24 file; urutan asli ada di `scripts/build-main.mjs`, bukan alphabet) (`npm run build:main`). Potongan disatikan persis urutan asli untuk menjaga scope bersama classic script; 262 fungsi diekspor ke `window` via `src/app/globals.js`.
- `src/css/parts/*.css` → `www/assets/css/app.css` (`npm run build:css`). Urutan wajib sama karena override dark-mode/specificity bergantung posisi.
- `src/html/parts/*.html` → `www/index.html` (`npm run build:html`). Script tema di `<head>`, 14 screen, modal, dan 8 tag script dengan urutan tetap.
- `scripts/prepare-web.mjs` — bundle esbuild (`app.js` + plugin native), Tailwind, Font Awesome, dan `sample-data.js`.
- `npm run web:build` — `build:main` → `build:css` → `build:html` → `check:globals` → `prepare-web.mjs`.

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
