# KASKU-P01 — Pipeline JS (app.js jadi generated)

**Tujuan:** `www/assets/js/app.js` dihasilkan esbuild dari `src/app/main.js`, perilaku 100% identik. Belum memecah isi.
**Dependency:** P00 selesai. **Out of scope:** memindahkan fungsi antar modul; ubah CSS/HTML.

## Konteks singkat
`prepare-web.mjs` sekarang sudah pakai esbuild untuk 4 bundle (native, biometric, receipt-scanner, report-export) dengan pola: `entryPoints`, `bundle: true`, `format: 'iife'`, `platform: 'browser'`, `target: 'es2020'`, `outfile`. Tinggal tambah satu entry lagi.
**Masalah kritis:** `index.html` punya 200 `onclick` yang memanggil 86 fungsi global. Jadi `src/app/globals.js` WAJIB mengekspos semuanya ke `window`, kalau tidak handler rusak.

## 86 fungsi kontrak (harus diekspos ke window)
cancelImportPreview, captureReceipt, clearAppData, clearDatePickerValue, clearTransactionDateFilter, closeAccountModal, closeAccountPicker, closeAddSheet, closeAppDialog, closeBudgetEditor, closeClearDataModal, closeDatePicker, closeEditAccountModal, closeOptionPicker, closeSettingsModal, closeStorageRecovery, closeTotalBudgetModal, commitImport, confirmClearAppData, deleteAccount, deleteConfirm, deletePin, deleteTransaction, exportReportPdf, exportTransactions, filterTransactions, focusAppLockInput, goBack, goToCreatePin, handleAppDialogBackdrop, handleImportFile, importSampleTransactions, importTransactions, moveDatePickerMonth, navigate, onCustomDate, openAccountPicker, openAccountTypePicker, openAddAccount, openAddBudgetCat, openAddSheet, openCategoryManager, openChangePinModal, openDatePicker, openPaydayEditor, openProfileEditor, openResetBalanceConfirm, openSetTotalBudget, pressConfirm, pressLockKey, pressPin, previewAccount, promptBiometricUnlock, resetReportDateRange, retryStorageInit, saveAutoLock, saveBudget, saveChangedPin, saveCustomCategory, saveEdit, saveEditedAccount, saveNewAccount, savePayday, saveProfileChanges, saveTotalBudget, saveTransaction, saveTransfer, selectCat, selectTodayInDatePicker, setAdminFee, setCategoryManagerType, setDateChip, setRepFilter, setTransferDateChip, setTxFilter, setType, startStorageReset, toggleBiometricUnlock, toggleBudgetCategoryOptions, toggleDarkMode, toggleEditAccountBalanceSign, undoLastImport, useReceiptScan, validateClearConfirmation.
(Cara dapat otomatis: `grep -oE 'on(click|change|input|submit)="[A-Za-z_][A-Za-z0-9_]*' www/index.html | sed -E 's/.*="//' | sort -u`)

## Perubahan
1. Buat `src/app/main.js`: sementara isinya **copy utuh** `www/assets/js/app.js` apa adanya (238 fungsi), bukan dipecah dulu.
2. Buat `src/app/globals.js`: `Object.assign(window, { <86 nama> });` — semua nama di atas.
3. `scripts/prepare-web.mjs`: tambah satu `build({ entryPoints:['src/app/main.js'], ..., outfile:'www/assets/js/app.js' })`.
4. Buat `scripts/check-globals.mjs`: bandingkan daftar nama dari `index.html` dengan daftar di `globals.js`; gagal (`exit 1`) kalau ada yang hilang. Tambah ke `package.json` sebagai `"check:globals": "node scripts/check-globals.mjs"` dan panggil di awal `web:build`.

## Verifikasi (wajib, tampilkan output)
- `npm run check:globals` → 86/86 cocok.
- `npm run web:build` → sukses; `node --check www/assets/js/app.js` → OK.
- `npm run android:build:debug` → BUILD SUCCESSFUL, APK `output/KasKu-1.9.0-debug.apk`.
- Install ke `721479f7`, pasang forward CDP, jalankan smoke P00 →hasil **sama** dengan `smoke-baseline.txt`.

## Done criteria
`app.js` sudah di-generate, 86 kontrak lolos, smoke identik, commit dibuat (minta izin dulu sebelum commit).

**Lanjut:** `kasku-02-js-split.md`
