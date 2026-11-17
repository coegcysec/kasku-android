# KASKU-P02 — Pecah isi app.js per domain

**Tujuan:** `src/app/main.js` yang 5.895 baris dipecah jadi modul <= ~400 baris. `www/assets/js/app.js` tetap hasil bundle.
**Dependency:** P01 (bundle + 86 ekspor jalan). **Out of scope:** CSS, HTML, dependency, logika bisnis.

## Konteks singkat
Satu modul = satu commit + satu smoke test. Urutan sengaja menaruh `ui/import.js` duluan karena fitur itu baru saja diperbaiki dan paling mudah regresi.

## Peta blok `app.js` (anchor baris asli)
dialog/boot 3-291 · tema 292-521 · kategori & pengaturan 522-1201 · akun/kategori UI 1202-1341 · navigasi & pager 1342-1782 · format/budget 1783-2219 · dashboard 2220-2427 · transaksi & receipt 2428-2660 · budget 2661-2770 · laporan 2771-3088 · CSV parse 3089-3125 · keypad 3126-3529 · impor 3530-4726 · edit/akun/form 4727-5231 · donut & laporan lanjutan 5232-5698 · add sheet & transfer 5699-5844 · swipe 5845-5895.

## Urutan sub-langkah (tiap item = commit + verifikasi)
1. `core/state.js` + `core/utils.js` + `core/dialogs.js` + `core/theme.js` + `core/storage.js`
2. `ui/import.js` (blok 3530-4726) ← **paling sensitif**
3. `ui/keypad.js` (3126-3529)
4. `ui/reports.js` (2771-3088 + 5232-5698)
5. `ui/transactions.js` (2428-2660 + 4727-5231 + 5845-5895)
6. `ui/dashboard.js` (2220-2427), `ui/budget.js` (1993-2219 + 2661-2770)
7. `ui/accounts.js`, `ui/categories.js`, `ui/receipt.js`, `ui/security.js`, `ui/navigation.js`, `platform/*`
8. `main.js` tinggal bootstrap + wiring; `globals.js` tetap jadi satu-satunya tempat ekspor window

## Perilaku yang TIDAK BOLEH berubah (regresi guard)
- `saldoEdited` → tombol Impor aktif walaupun semua saldo 0 & transaksi duplikat
- `importFormatAmount(0) === "0"` (bukan `''`)
- nominal CSV kosong/`0`/spasi → `amount: 0`; teks (`abc`) tetap masuk `skipped`
- keypad: field kosong + tombol `0` → `"0"`; `000` → `"0"`; `0` lalu `5` → `"5"`
- scroll: field sudah terlihat → tidak digeser; field tertutup keypad → tetap `scrollIntoView`
- header: `headerTop: 0`, `backTop: 46`, `#screen-import::before { flex-shrink: 0 }`, strip `34px`
- kotak hijau: `input.kasku-nominal-aktif` → `outline: none; box-shadow: none`
- footer: `top: 777.2`, tombol `top: 814.5`

## Cara aman mindah fungsi
- Pindahkan persis apa adanya (termasuk komentar), jangan refactor/format ulang.
- State yang dibaca lintas modul ditaruh di `core/state.js` dan di-impor, jangan duplikat.
- Kalau ada fungsi yang dipanggil dari modul lain, ekspor via `export` dan impor eksplisit — jangan mengandalkan `window`.
- Setelah tiap sub-langkah: `npm run check:globals && npm run web:build && node --check www/assets/js/app.js`, lalu smoke CDP bandingkan dengan baseline.

## Verifikasi tiap sub-langkah
`npm run check:globals` → lolos · `node --check` → OK · smoke CDP → identik · `wc -l src/app/**/*.js` → tiap file <= ~400.

## Done criteria
Tidak ada file di `src/app/` > ~400 baris; 86 kontrak masih lolos; smoke identik.

**Lanjut:** `kasku-03-css-split.md`
