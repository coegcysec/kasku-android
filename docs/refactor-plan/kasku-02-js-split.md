# KASKU-P02 — Pecah isi app.js jadi parts

**Tujuan:** `src/app/main.js` (6.172 baris) dipecah jadi 24 file `src/app/parts/*.js` bernama deskriptif tanpa angka (≤~404 baris). Urutan rakitan ada di `scripts/build-main.mjs`. `www/assets/js/app.js` tetap hasil bundle.
**Dependency:** P01 (bundle + 262 ekspor jalan). **Out of scope:** CSS, HTML, dependency, logika bisnis. **Status:** SELESAI (commit lokal).

## Keputusan desain
P02 memakai **penggabungan teks deterministik**, bukan ES modul. `app.js` adalah classic script dengan 262 fungsi top-level + 8 variabel shared yang saling memanggil lewat nama bare. Memecah jadi modul akan mengubah scope dan urutan eksekusi, jadi parts disatikan persis urutan asli menjadi `main.js`, lalu dibundle esbuild seperti P01.

## Sumber kebenaran & build
- `src/app/parts/*.js` = sumber kebenaran (potongan persis; wajib diakhiri newline; urutan persis ada di `scripts/build-main.mjs`).
- `scripts/build-main.mjs` = merakit parts terurut, menolak part hilang/tidak dikenal/duplikat -> `src/app/main.js`.
- `npm run web:build` = `build:main` -> `check:globals` -> `prepare-web.mjs`.
- `src/app/main.js` = generated, tetap di-commit; P02 wajib byte-identik dengan baseline P01 (`sha256 30b38b2c…`).

## Daftar parts (rentang baris baseline P01)
import 1-2 · bootstrap-storage 3-292 · theme-settings 293-655 · categories 656-927 · security-lock 928-1202 · accounts-icons 1203-1342 · navigation-pager 1343-1712 · pin-format-utils 1713-1993 · budget-helpers 1994-2206 · dashboard 2207-2428 · transactions-receipt 2429-2661 · budget-render 2662-2771 · reports 2772-3126 · keypad 3127-3530 · import-parse 3531-3742 · import-session 3743-4067 · import-preview 4068-4337 · import-commit 4338-4727 · edit-accounts 4728-4921 · form-ui 4922-5231 · carousel-donut 5232-5507 · report-detail 5508-5699 · add-sheet-transfer 5700-5897 · globals-export 5898-6172.

Blok `installGlobals({...})` + `bridgeGlobals({...})` ada di `globals-export.js`; `check-globals.mjs` memvalidasinya lewat `main.js`.

## Perilaku yang TIDAK BOLEH berubah (regresi guard)
- `saldoEdited` → tombol Impor aktif walaupun semua saldo 0 & transaksi duplikat
- `importFormatAmount(0) === "0"` (bukan `''`)
- nominal CSV kosong/`0`/spasi → `amount: 0`; teks (`abc`) tetap masuk `skipped`
- keypad: field kosong + tombol `0` → `"0"`; `000` → `"0"`; `0` lalu `5` → `"5"`
- scroll: field sudah terlihat → tidak digeser; field tertutup keypad → tetap `scrollIntoView`
- header: `headerTop: 0`, `backTop: 46`, `#screen-import::before { flex-shrink: 0 }`, strip `34px`
- kotak hijau: `input.kasku-nominal-aktif` → `outline: none; box-shadow: none`
- footer: `top: 777.2`, tombol `top: 814.5`
- `native-bridge` meng-override `setType`: panggilan internal tetap `(window.setType || setType)` di `add-sheet-transfer.js`

## Cara aman mengubah parts
- Edit persis di part yang sesuai, jangan refactor/format ulang, jangan pindah baris lintas part tanpa alasan.
- Setelah edit: `npm run web:build && node --check www/assets/js/app.js`; bandingkan bundle dengan baseline via `git diff HEAD -- www/assets/js/app.js`.
- `tailwind.css` akan berubah setiap build (class `.flex-shrink`); restore dengan `git checkout -- www/assets/css/tailwind.css` setelah build.

## Verifikasi
`npm run check:globals` → 262/262 · `npm run web:build` → OK · `node --check www/assets/js/app.js` → OK · `git diff HEAD -- www/assets/js/app.js` → kosong · `npm run android:build:debug` → BUILD SUCCESSFUL · `wc -l src/app/parts/*.js` → semua ≤ ~404.

## Done criteria
24 parts, `main.js` byte-identik, 262 kontrak lolos, bundle identik, smoke identik.

**Lanjut:** `kasku-03-css-split.md`
