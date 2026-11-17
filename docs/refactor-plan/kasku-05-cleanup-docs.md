# KASKU-P05 — Rapikan duplikat & dokumentasi

**Tujuan:** bersihkan duplikat CSS yang sudah terpetakan, lalu update dokumentasi arsitektur.
**Dependency:** P04. **Out of scope:** perubahan perilaku, dependency, versi, APK rilis.

## Konteks singkat
Semua fase sebelumnya sudah selesai dan terverifikasi. Fase ini murni kebersihan + dokumen. Risiko paling rendah tapi tetap butuh verifikasi computed style.

## Perubahan
1. CSS duplikat yang sudah terpetakan:
   - 4x selector `.import-amount-input`, `:hover`, `:focus`, `:active` identik → satukan.
   - aturan nominal yang tersebar di baris asli 116, 991, 1017, 1439, 1445 → konsolidasi ke `src/css/components.css` atau `screens/import.css`, **urutan override tetap dipertahankan**.
   - pastikan `input.kasku-nominal-aktif` tetap `outline: none; box-shadow: none` dan caret buatan tetap ada.
2. `docs/ARCHITECTURE.md`: ganti bagian "src/ dapat diperkenalkan" dengan peta modul aktual (`src/app/core|platform|ui`, `src/css`, `src/html`) + alur build `src → prepare-web.mjs → www`.
3. `README.md`: tambah singkat soal `npm run check:globals` dan bahwa `www/index.html`, `www/assets/{css/app.css,js/app.js}` adalah generated (jangan diedit manual).

## Verifikasi (wajib)
- `npm run check:globals` lolos.
- `npm run version:check` → 1.9.0 / 36.
- `npm run web:build && node --check www/assets/js/app.js` → OK.
- `npm run android:build:debug` → BUILD SUCCESSFUL.
- smoke CDP penuh: dashboard, transaksi, laporan, impor (semua 8 poin regresi di P02) → identik dengan baseline.
- `git status --short` lalu commit + push **hanya setelah izin eksplisit**.

## Done criteria
Dokumen sesuai kode, duplikat CSS berkurang, smoke penuh lolos, versi tidak berubah.

**Selesai.** Arsip rencana utama: `docs/refactor-plan/kasku-refactor-app-css-html.md`
