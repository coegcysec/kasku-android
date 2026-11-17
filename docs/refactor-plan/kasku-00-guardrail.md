# KASKU-P00 — Guardrail (baseline terkunci)

**Tujuan:** kunci baseline + kontrak perilaku supaya tiap fase berikutnya bisa diukur dan di-rollback.
**Dependency:** tidak ada. **Out of scope:** perubahan kode apa pun. **Status:** SELESAI (baseline terkunci; smoke device lolos).
**Baca juga:** `docs/refactor-plan/kasku-refactor-app-css-html.md` (pemetaan lengkap).

## Konteks singkat
Repo `/mnt/d/data/Project/kasku-android`. Baseline commit `194d284`, versi `1.9.0`/versionCode `36`.
Target refactor: 3 file tulis-tangan — `www/assets/js/app.js` (5.895 baris/262 fungsi top-level + 8 variabel shared), `www/assets/css/app.css` (1.668), `www/index.html` (1.316/85 handler HTML dari 200 atribut inline).
File 35k `report-export.js` = bundle generate, JANGAN diedit.

## Langkah
1. `cd /mnt/d/data/Project/kasku-android && git status --short` → harus bersih; `git rev-parse --short HEAD` → `194d284`.
2. `npm run version:check` → "Versi konsisten: 1.9.0 (versionCode 36)."
3. Kontrak final: 262 fungsi diekspor, 85 handler HTML tercakup, 8 variabel shared dijembatani — diverifikasi `scripts/check-globals.mjs` (P01).
4. Siapkan smoke CDP: pakai `/tmp/opencode/cdp.mjs` (evaluator sudah ada). Jika tidak ada, buat ulang minimal: konek ke `adb -P 5037 -s 721479f7 forward tcp:9222 localabstract:webview_devtools_remote_<PID>`, lalu `Runtime.evaluate` lewat WebSocket.
5. Jalankan smoke baseline dan simpan output ke `/tmp/opencode/smoke-baseline.txt` (dilaksanakan setelah P05; hasil di `/tmp/opencode/smoke-device-final.txt`):
   - `currentScreen`, jumlah `accounts`, jumlah `sampleTx`
   - `startImportPreview(csv)` dengan CSV 2 akun + nominal `0`/kosong/`abc`; cek `amount` = [0,0] dan `skipped` berisi `abc`
   - geometri header: `headerTop: 0`, `backTop: 46`, `stripH: "34px"` dari `getComputedStyle(#screen-import,'::before')`
   - `importFormatAmount(0) === "0"`
   - tombol keypad `0` pada field kosong → `moneyKeypadAppend(input,'0')` menghasilkan `"0"`

## Verifikasi
- `git status --short` bersih, `version:check` lolos, smoke baseline terekam.

## Done criteria
Smoke device `721479f7` lolos: 85/85 handler resolve, `importFormatAmount(0)="0"`, strip 34px/-34px/flex-shrink 0, CSV 0/kosong → amount [0,0] & `abc` diskip, header 0 / back 46 / footer 777.2 / commit 814.5, keypad `0`→"0"→`5`→"5", outline & box-shadow none. Rekaman: `/tmp/opencode/smoke-device-final.txt`. Belum ada file project yang berubah.

**Lanjut:** `kasku-01-js-pipeline.md`
