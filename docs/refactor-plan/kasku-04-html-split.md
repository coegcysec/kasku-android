# KASKU-P04 — Pecah index.html

**Tujuan:** `www/index.html` jadi hasil assemble dari `src/html/parts/`.
**Dependency:** P03. **Out of scope:** ubah markup perilaku, handler, urutan script. **Status:** SELESAI (commit lokal).

## Keputusan desain
Sama seperti P02/P03: potongan HTML disatikan persis urutan asli (concat teks). Tidak boleh ada reorder — 2 script tema di `<head>` harus sebelum CSS, 14 screen urut, dan 8 tag script di belakang dengan urutan tetap. Byte-identik adalah syarat.

## Sumber kebenaran & build
- `src/html/parts/*.html` = sumber kebenaran (potongan persis; urutan persis ada di `scripts/build-html.mjs`; semua part diakhiri newline **kecuali** part terakhir, sesuai file asli).
- `scripts/build-html.mjs` = merakit parts terurut -> `www/index.html` (menolak part hilang/tidak dikenal/duplikat & newline pada part terakhir).
- `npm run web:build` = `build:main` -> `build:css` -> `build:html` -> `check:globals` -> `prepare-web.mjs`.
- `scripts/prepare-web.mjs`: `await access('www/index.html')` dihapus karena index.html sekarang di-generate.
- Baseline P04: 1.317 baris, sha256 `e4b4f5c4…`.

## Daftar parts
head (1-35, 2 script tema) · body-prelude 36-60 (script tema #2) · onboard-name · onboard-pin · onboard-confirm · dashboard · transactions · add · scan · import · budget · reports · report-detail · settings · security · accounts (termasuk nav & appToast) · modals 935-1307 · scripts 1308-1317.

Urutan 8 script di `scripts.html`: capacitor-sqlite → kasku-security → sample-data → biometric → receipt-scanner → report-export → app → native-bridge.

## Verifikasi
`npm run web:build` → OK · `cmp www/index.html /tmp/opencode/index-baseline.html` → identik · `git diff HEAD -- www/index.html www/assets/css/app.css www/assets/js/app.js` → kosong · `npm run check:globals` → 262/262 fungsi, 85 handler HTML, 8 var shared · `node --check www/assets/js/app.js` → OK · `npm run version:check` → 1.9.0/36 · `npm run android:build:debug` → BUILD SUCCESSFUL.

Catatan: `tailwind.css` berubah tiap build; restore via `git checkout -- www/assets/css/tailwind.css`.

## Done criteria
18 parts, `index.html` byte-identik, 85 handler utuh, tidak ada error console baru. Smoke device `721479f7` lolos: 85/85 handler resolve, 0 error console baru (hanya `[StorageInit]` dari native-bridge & 404 favicon).

**Lanjut:** `kasku-05-cleanup-docs.md`
