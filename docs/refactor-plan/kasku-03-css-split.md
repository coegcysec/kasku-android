# KASKU-P03 — Pecah app.css

**Tujuan:** `www/assets/css/app.css` jadi hasil build dari `src/css/parts/`.
**Dependency:** P02. **Out of scope:** perubahan visual, Tailwind config, bundle vendor. **Status:** SELESAI (commit lokal).

## Keputusan desain
Sama seperti P02: potongan disatikan persis urutan asli (concat teks), bukan `@import` yang bisa mengubah urutan/specificity. Override dark-mode & seleksi bergantung pada posisi, jadi **byte-identik** adalah syarat.

## Sumber kebenaran & build
- `src/css/parts/*.css` = sumber kebenaran (potongan persis, newline di akhir wajib; urutan persis ada di `scripts/build-css.mjs`).
- `scripts/build-css.mjs` = merakit parts terurut -> `www/assets/css/app.css` (menolak part hilang/tidak dikenal/duplikat).
- `npm run web:build` = `build:main` -> `build:css` -> `check:globals` -> `prepare-web.mjs`.
- Baseline P03: `app.css` 1.668 baris, sha256 `03a9da9f…`.

## Daftar parts (rentang baris baseline)
base 1-310 · transactions-filters 311-588 · shared-overrides 589-899 · import 900-1113 · focus-tokens-actions 1114-1227 · keypad 1228-1307 · reports 1308-1668.

Aturan penting yang ikut terjaga: `#screen-import::before { flex-shrink: 0 }` + strip 34px di `import.css`; `input.kasku-nominal-aktif` → `outline: none; box-shadow: none` di `keypad.css`; override dark-mode tetap di blok asalnya; `DESIGN TOKEN KAS KU` tetap di posisi aslinya (sebelum aksi form).

## Verifikasi
`npm run web:build` → OK · `cmp www/assets/css/app.css /tmp/opencode/app-css-baseline.css` → identik · `git diff HEAD -- www/assets/css/app.css www/assets/js/app.js` → kosong · `node --check www/assets/js/app.js` → OK · `npm run version:check` → 1.9.0/36 · `npm run android:build:debug` → BUILD SUCCESSFUL.

Catatan: `tailwind.css` berubah tiap build (class `.flex-shrink`); restore via `git checkout -- www/assets/css/tailwind.css` setelah build.

## Done criteria
7 parts, `app.css` byte-identik, computed style tidak berubah, bundle JS tidak berubah.

**Lanjut:** `kasku-04-html-split.md`
