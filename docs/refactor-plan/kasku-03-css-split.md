# KASKU-P03 — Pecah app.css

**Tujuan:** `www/assets/css/app.css` jadi hasil build dari `src/css/`.
**Dependency:** P02. **Out of scope:** perubahan visual, Tailwind config, bundle vendor.

## Konteks singkat
`app.css` 1.668 baris, 6 section header. Urutan partial **WAJIB** sama seperti file asli karena override dark-mode & seleksi berada di belakang; reorder = perubahan specificity.

## Peta section (anchor baris asli)
- 1-899: base/root, safe-area, nav bar, nominal form (116), tab transaksi (311), rentang tanggal (331), drill-down laporan (501), segmen jenis (554), tombol tanggal (568), legenda (589), option picker (869), auto-lock rows (880)
- 900-1113: `IMPORT CSV PREVIEW` (termasuk `#screen-import::before { flex-shrink: 0 }` di 908, `.import-amount-input` 985, kotak hijau 1284 nanti ikut keypad)
- 1114-1149: `FOCUS / AUTOFILL NORMALIZATION`
- 1150-1206: `DESIGN TOKEN KAS KU`
- 1207-1227: `AKSI FORM EDIT TRANSAKSI`
- 1228-1307: `KEYPAD NOMINAL` (termasuk `input.kasku-nominal-aktif` di 1284 → outline/box-shadow none)
- 1308-1668: `MINI APP BAR DRILL-DOWN LAPORAN` + turunannya

## Perubahan
1. Buat `src/css/{tokens,base,components}.css` dan `src/css/screens/{dashboard,transactions,import,budget,reports,settings}.css`.
2. Potong persis per blok, **jangan ubah deklarasi**. Catatan khusus:
   - `tokens.css` harus paling awal di urutan efektif setelah base root (token dipakai komponen belakang).
   - `screens/import.css` membawa `flex-shrink: 0` dan aturan kotak hijau (jangan hilang).
   - override dark-mode tetap di belakangmasing-masing bloknya.
3. `prepare-web.mjs`: bundle `src/css/index.css` (berisi `@import` berurutan) → `www/assets/css/app.css` via esbuild loader css, atau concat berurutan. Pastikan hasil tidak di-minify jika itu mengubah eval smoke.
4. Jalankan `npm run web:build`.

## Verifikasi (wajib)
- `diff` kalkulator: normalisasi whitespace lalu bandingkan `www/assets/css/app.css` sebelum/sesudah → semua deklarasi sama (boleh beda urutan komentar saja).
- CDP computed style pada skenario impor:
  - `getComputedStyle(#screen-import,'::before')` → `height: 34px`, `marginBottom: -34px`
  - `.import-header` `getBoundingClientRect().top === 0`, back button `top === 46`
  - `input.kasku-nominal-aktif` setelah blur → `outline-style: none`, `boxShadow: none`
  - footer `top: 777.2`
- Build APK + smoke CDP identik dengan baseline.

## Done criteria
Semua deklarasi CSS kebagian file `src/css/`, urutan efektif sama, computed style identik.

**Lanjut:** `kasku-04-html-split.md`
