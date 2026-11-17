# KASKU-P05 — Rapikan dokumentasi

**Tujuan:** dokumentasi arsitektur sesuai kode hasil P01–P04.
**Dependency:** P04. **Out of scope:** perubahan perilaku, dependency, versi, APK rilis. **Status:** SELESAI (commit lokal).

## Keputusan
- **CSS dedup tidak dilakukan.** Menyatukan selector duplikat memindahkan aturan lintas part dan berisiko mengubah kaskade/specificity. Karena tujuan utama refactor adalah *tanpa perubahan perilaku* dan `app.css` sudah byte-identik, dedup ditunda sebagai pekerjaan terpisah yang butuh verifikasi computed-style menyeluruh.
- `docs/ARCHITECTURE.md`: bagian "`src/` dapat diperkenalkan" diganti peta modul aktual (`src/app/parts`, `src/css/parts`, `src/html/parts`) + alur `web:build`.
- `README.md`: struktur proyek menampilkan `src/`, dan catatan bahwa 3 file `www/` adalah generated + peran `check:globals`.

## Verifikasi
`npm run check:globals` → 262/262, 85 handler, 8 var · `npm run version:check` → 1.9.0/36 · `npm run web:build` → OK · `node --check www/assets/js/app.js` → OK · `npm run android:build:debug` → BUILD SUCCESSFUL · `git diff HEAD -- www/index.html www/assets/css/app.css www/assets/js/app.js` → kosong.

Smoke device `721479f7` lolos — rekaman `/tmp/opencode/smoke-device-final.txt`.

**Selesai.** Arsip rencana utama: `docs/refactor-plan/kasku-refactor-app-css-html.md`
