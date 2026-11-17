# Rencana Perapian KasKu: app.js, app.css, index.html

Status: **SELESAI (P01–P05)** — 6 commit lokal di atas baseline `194d284`, **belum di-push**.
Baseline: `194d284`, versi `1.9.0` / versionCode `36`. Dibuat: 2026-11-17.

## Temuan aktual (terukur, bukan perkiraan awal)
| File | Perkiraan awal | Realita terukur |
|---|---:|---|
| `www/assets/js/app.js` | 5.895 baris, file tulis-tangan | classic script; **262 fungsi top-level** + 8 variabel shared; 4 fungsi donut bersarang bukan global |
| `www/assets/css/app.css` | 1.668 baris | 6 section header besar, banyak override dark-mode di belakang |
| `www/index.html` | 1.316 baris | **85 handler HTML** (59 dari app.js + 26 dari native-bridge); 200 atribut inline total |

`native-bridge.js` di-load setelah `app.js`, meng-override `window.setType`/`showStorageRecovery`, memanggil fungsi app.js secara bare, dan memakai 8 variabel shared. Ini yang mendikte desain ekspor.

## Arsitektur hasil
```
src/app/main.js        <- rakitan src/app/parts/*.js (24 file, 6172 baris; urutan di build-main.mjs)
src/app/globals.js     <- installGlobals (262 fungsi) + bridgeGlobals (8 var)
src/css/parts/*.css    <- 7 file, 1668 baris
src/html/parts/*.html  <- 18 file, 1317 baris
scripts/build-{main,css,html}.mjs  <- rakitan deterministik terurut
scripts/check-globals.mjs          <- kontrak: 262/262, 85 handler, 8 var
scripts/prepare-web.mjs            <- esbuild + Tailwind + Font Awesome + sample-data
www/{index.html,assets/css/app.css,assets/js/app.js}  <- GENERATED (byte-identik baseline)
```
File bundle 35k (`report-export.js`, dll.) tidak disentuh. Setiap file sumber ≤ ~404 baris.

## Fase & commit
| Fase | Commit | Isi |
|---|---|---|
| P00 | — | Guardrail & baseline (`194d284`) |
| P01 | `86e886b` | Pipeline esbuild + ekspor global aman |
| P02 | `a58b317` | 24 parts JS + rakitan deterministik |
| P03 | `9a78e13` | 7 parts CSS + rakitan deterministik |
| P04 | `f636eda` | 18 parts HTML + rakitan deterministik |
| P05 | `1116e9a` | Dokumentasi arsitektur & README |

Rencana per fase: `kasku-00-guardrail.md` … `kasku-05-cleanup-docs.md`.

## Keputusan desain penting
- Potongan teks disatikan **persis urutan asli**, bukan ES modul. Alasan: scope bersama classic script + urutan deklarasi/eksekusi harus dijaga; reorder = risiko regresi.
- `window.setType` dipanggil internal lewat `(window.setType || setType)` agar wrapper native-bridge tetap dipakai.
- Dedup CSS sengaja ditunda (risiko kaskade) — tujuan utama adalah tanpa perubahan perilaku.

## Verifikasi akhir
`npm run web:build` → build-main 6172 + build-css 1668 + build-html 1317 + check-globals OK · `npm run version:check` → 1.9.0/36 · `node --check www/assets/js/app.js` → OK · `git diff HEAD -- www/{index.html,assets/css/app.css,assets/js/app.js}` → kosong · `npm run android:build:debug` → BUILD SUCCESSFUL.

## Smoke perangkat (SELESAI)
Smoke perangkat `721479f7` **lolos** (Android 13 / WebView 157, CDP); rekaman `/tmp/opencode/smoke-device-final.txt`. Semua 8 guard regresi P02 lolos: 85/85 handler, `importFormatAmount(0)="0"`, CSV 0/kosong → amount [0,0] + `abc` diskip + tombol Impor aktif, strip 34px/-34px/flex-shrink 0, header 0 / back 46 / footer 777.2 / commit 814.5, keypad `0`→"0"→`5`→"5", kotak hijau tidak muncul.

## Catatan build
- `tailwind.css` berubah tiap build (class `.flex-shrink`); di-restore setelah build.
- Error console yang muncul adalah `[StorageInit]` dari `native-bridge.js` dan 404 `favicon.ico` — keduanya bawaan, bukan regresi refactor.
