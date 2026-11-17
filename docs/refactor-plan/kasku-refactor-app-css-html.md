# Rencana Perapian KasKu: app.js, app.css, index.html

Status: **RENCANA SAJA — belum dieksekusi. Tidak ada kode project yang diubah.**

Dibuat: 2026-11-17
Baseline: commit `194d284` (versi `1.9.0`, versionCode `36`), working tree bersih.
Repo: `/mnt/d/data/Project/kasku-android`

## 1. Temuan pemetaan (hasil baca kode, bukan tebakan)

| File | Baris | Sifat |
|---|---:|---|
| `www/assets/js/report-export.js` | 34.938 | **Hasil bundle esbuild** dari `scripts/report-export-entry.js` (332 baris). Sama untuk `capacitor-sqlite.js`, `biometric.js`, `receipt-scanner.js`, `sample-data.js`. Jangan diedit manual. |
| `www/assets/js/app.js` | 5.895 | File tulis-tangan utama. **238 fungsi top-level**, semuanya global (classic script, bukan modul). Inilah "file 3000an baris" yang dimaksud. |
| `www/assets/css/app.css` | 1.668 | 6 section header besar, sisanya belum terstruktur; banyak blok duplikat. |
| `www/index.html` | 1.316 | 14 blok screen, **200 inline handler** (`onclick`), memanggil **86 fungsi global** dari `app.js`. |

Kendala utama: 86 fungsi dipanggil langsung dari `onclick="..."` di HTML. Memecah `app.js` jadi ES module tanpa mengeksposnya kembali ke `window` akan merusak semua handler itu.

Prinsip: `src/` = sumber kebenaran, `www/` = hasil build (tetap di-commit, mengikuti pola bundle yang sudah ada). Sesuai `docs/ARCHITECTURE.md`. File bundle 35k tidak disentuh.

## 2. Struktur target

```
src/
  html/
    head.html                 # meta + 2 inline script tema (baris 7 & 39, jangan dipindah)
    screens/
      onboarding.html  dashboard.html  transactions.html
      add-transaction.html  scan.html  import.html
      budget.html  reports.html  report-detail.html
      settings.html  security.html  accounts.html
    modals.html
    scripts.html              # 8 tag <script>, urutan HARUS sama persis
  css/
    tokens.css  base.css  components.css
    screens/{dashboard,transactions,import,budget,reports,settings}.css
  app/
    core/{state,utils,dialogs,theme,storage}.js
    platform/{back-button,native}.js
    ui/{navigation,accounts,categories,keypad,import,transactions,
        dashboard,budget,reports,receipt,security}.js
    globals.js                # 86 fungsi -> window (kontrak inline handler)
    main.js
scripts/prepare-web.mjs       # + assemble HTML, bundle CSS, bundle JS
www/index.html                # GENERATED
www/assets/css/app.css        # GENERATED
www/assets/js/app.js          # GENERATED
```

Target: setiap file sumber <= ~400 baris.

Peta screen `index.html` (anchor baris saat ini): onboarding-name 62, onboarding-pin 84, onboarding-confirm 116, dashboard 148, transactions 266, add 330, scan 520, import 554, budget 584, reports 625, report-detail 725, settings 750, security 852, accounts 900.

Peta section `app.css` (anchor baris saat ini): IMPORT CSV 900, FOCUS/AUTOFILL 1114, DESIGN TOKEN 1150, AKSI FORM EDIT 1207, KEYPAD NOMINAL 1228, MINI APP BAR DRILL-DOWN 1308.

Peta blok fungsi `app.js` (anchor baris saat ini): dialog/boot 3-291, tema 292-521, kategori & pengaturan 522-1201, akun/kategori UI 1202-1341, navigasi & pager 1342-1782, format/budget 1783-2219, dashboard 2220-2427, transaksi & receipt 2428-2660, budget 2661-2770, laporan 2771-3088, CSV parse 3089-3125, keypad 3126-3529, impor 3530-4726, edit/akun/form 4727-5231, donut & laporan lanjutan 5232-5698, add sheet & transfer 5699-5844, initAddTxTabSwipe 5845-5895.

Daftar 86 fungsi global yang dipanggil inline (kontrak, harus tetap diekspos):
cancelImportPreview, captureReceipt, clearAppData, clearDatePickerValue, clearTransactionDateFilter, closeAccountModal, closeAccountPicker, closeAddSheet, closeAppDialog, closeBudgetEditor, closeClearDataModal, closeDatePicker, closeEditAccountModal, closeOptionPicker, closeSettingsModal, closeStorageRecovery, closeTotalBudgetModal, commitImport, confirmClearAppData, deleteAccount, deleteConfirm, deletePin, deleteTransaction, exportReportPdf, exportTransactions, filterTransactions, focusAppLockInput, goBack, goToCreatePin, handleAppDialogBackdrop, handleImportFile, importSampleTransactions, importTransactions, moveDatePickerMonth, navigate, onCustomDate, openAccountPicker, openAccountTypePicker, openAddAccount, openAddBudgetCat, openAddSheet, openCategoryManager, openChangePinModal, openDatePicker, openPaydayEditor, openProfileEditor, openResetBalanceConfirm, openSetTotalBudget, pressConfirm, pressLockKey, pressPin, previewAccount, promptBiometricUnlock, resetReportDateRange, retryStorageInit, saveAutoLock, saveBudget, saveChangedPin, saveCustomCategory, saveEdit, saveEditedAccount, saveNewAccount, savePayday, saveProfileChanges, saveTotalBudget, saveTransaction, saveTransfer, selectCat, selectTodayInDatePicker, setAdminFee, setCategoryManagerType, setDateChip, setRepFilter, setTransferDateChip, setTxFilter, setType, startStorageReset, toggleBiometricUnlock, toggleBudgetCategoryOptions, toggleDarkMode, toggleEditAccountBalanceSign, undoLastImport, useReceiptScan, validateClearConfirmation.

## 3. Fase eksekusi (1 fase = 1 commit + build + smoke test HP)

### Fase 0 — Guardrail (belum ubah kode)
- Simpan baseline `194d284`; simpan daftar 86 kontrak global (di atas).
- Siapkan smoke test CDP: dashboard -> transaksi -> laporan -> pratinjau impor.
- Verifikasi `npm run version:check` -> konsisten 1.9.0 / 36.

### Fase 1 — Pipeline JS dulu (belum pecah isi)
- Tambah langkah esbuild di `scripts/prepare-web.mjs`: `src/app/main.js` -> `www/assets/js/app.js` (`format: 'iife'`, `platform: 'browser'`, `target: 'es2020'`), mengikuti pola 4 bundle yang sudah ada.
- `src/app/globals.js`: ekspos eksplisit 86 fungsi ke `window`.
- Verifikasi: `npm run web:build`, `node --check`, `npm run android:build:debug`, smoke CDP. Perilaku harus identik. Mulai titik ini `app.js` tidak diedit manual lagi.

### Fase 2 — Pecah isi `app.js` per domain
- Urutan: `core/*` -> `ui/import.js` -> `ui/keypad.js` -> `ui/reports.js` -> `ui/transactions.js` -> `ui/dashboard.js` -> `ui/{budget,accounts,categories,receipt,security,navigation}.js` -> `platform/*` -> `main.js`.
- Import sengaja duluan karena paling sensitif. Yang wajib tidak berubah: `saldoEdited` (tombol Impor aktif saat semua saldo 0), `importFormatAmount(0)` -> `"0"`, nominal CSV kosong/0 diterima, tombol keypad `0` bisa diketik, scroll hanya saat field tertutup keypad, header tidak tertimpa status bar (`#screen-import::before { flex-shrink: 0 }`), kotak hijau tidak muncul.
- Satu modul per commit + smoke test.

### Fase 3 — Pecah `app.css`
- Ikuti 6 section yang sudah ada; urutan partial WAJIB sama dengan file asli: `tokens -> base -> components -> screens`.
- Alasan: override dark-mode & seleksi ada di belakang; reorder mengubah specificity hasil akhir.
- Bundle CSS lewat esbuild/`@import` -> `www/assets/css/app.css`.

### Fase 4 — Pecah `index.html`
- 14 screen + modals + head + scripts jadi partial; `prepare-web.mjs` merakit sesuai urutan sekarang.
- Dua inline script tema (baris 7 & 39) tetap di `<head>` sebelum CSS. Jika tidak: theme FOUC / splash berubah.
- `scripts.html` jadi satu partial, jangan diacak urutannya (capacitor-sqlite, kasku-security, sample-data, biometric, receipt-scanner, report-export, app, native-bridge).
- Verifikasi: 200 inline handler tetap jalan, smoke CDP.

### Fase 5 — Rapikan & dokumentasi
- Hapus duplikat CSS (mis. 4x selector `.import-amount-input:hover/:focus/:active` identik; rule nominal yang tersebar di 116, 991, 1017, 1439, 1445).
- Update `docs/ARCHITECTURE.md` dengan peta modul yang sebenarnya.

## 4. Risiko & mitigasi

| Risiko | Mitigasi |
|---|---|
| 86 fungsi global hilang saat jadi modul | `globals.js` + pengecek otomatis: daftar nama di `index.html` vs daftar ekspor `window` harus sama |
| Urutan `<script>` berubah | `scripts.html` sebagai satu partial utuh |
| Tema berkedip saat load | inline script tetap paling atas di `head.html` |
| Regresi impor (fitur baru saja diperbaiki) | smoke test impor wajib tiap fase |
| CSS specificity berubah | urutan partial identik dengan file asli, tidak reorder override dark-mode |
| `prepare-web.mjs` sekarang `access('www/index.html')` | diubah menjadi generate index.html dari partial (Fase 4), bukan membaca hasil lama |

## 5. Catatan penting

- Dilarang commit/push/deploy tanpa izin eksplisit.
- Tidak ada upgrade dependency saat refactor.
- File bundle hasil generate tidak diedit manual.
- APK debug setelah build: `output/KasKu-1.9.0-debug.apk`; perangkat uji `721479f7`.
- Eksekusi hanya setelah user menyetujui fase tertentu; dokumen ini sendiri tidak mengubah kode.
