# KASKU-P04 — Pecah index.html

**Tujuan:** `www/index.html` jadi hasil assemble dari `src/html/`.
**Dependency:** P03. **Out of scope:** ubah markup perilaku, handler, urutan script.

## Konteks singkat
1.316 baris, 14 screen, 200 inline `onclick`, 86 fungsi global (kontrak di P01). `prepare-web.mjs` sekarang masih `await access('www/index.html')` — harus diubah jadi **generate** index.html, bukan baca hasil lama.

## Anchor screen (baris asli)
onboarding-name 62 · onboarding-pin 84 · onboarding-confirm 116 · dashboard 148 · transactions 266 · add 330 · scan 520 · import 554 · budget 584 · reports 625 · report-detail 725 · settings 750 · security 852 · accounts 900.
Inline script tema di baris **7** dan **39**. Tag script di **1308-1315**.

## Perubahan
1. `src/html/head.html`: meta + **2 inline script tema tetap di `<head>` sebelum CSS**. Kalau dipindah → FOUC/splash berubah.
2. `src/html/screens/*.html`: 14 file sesuai anchor di atas. Potong persis, jangan ubah atribut/indeks/urutan elemen.
3. `src/html/modals.html`: semua modal/sheet di luar screen (option picker, dialog, storage recovery, date picker, keypad, progress overlay dll).
4. `src/html/scripts.html`: 8 tag script **urutan sama persis**: capacitor-sqlite, kasku-security, sample-data, biometric, receipt-scanner, report-export, app, native-bridge.
5. `scripts/prepare-web.mjs`: ganti `access('www/index.html')` dengan fungsi assemble `head + screens + modals + scripts` → tulis `www/index.html`. Pindahkan pembuatan `sample-data.js` sebelum assemble (urutan sudah benar sekarang).

## Verifikasi (wajib)
- Normalisasi whitespace, `diff` index.html sebelum/sesudah → urutan elemen & atribut identik.
- `npm run check:globals` → 86/86 (ini yang paling penting: kalau partial menghilangkan satu handler, langsung gagal).
- CDP: semua `onclick` masih resolve; klik alur dashboard → impor → laporan tidak error. Cek `browser_console_messages` level `error` → 0 error baru.
- `npm run android:build:debug`, install `721479f7`, smoke identik dengan baseline.

## Done criteria
`www/index.html` generated, 200 handler utuh, 86 kontrak lolos, tidak ada error console baru.

**Lanjut:** `kasku-05-cleanup-docs.md`
