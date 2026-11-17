# KASKU-P01 — Pipeline JS (app.js jadi generated)

**Tujuan:** `www/assets/js/app.js` dihasilkan esbuild dari `src/app/main.js`, perilaku 100% identik. Belum memecah isi.
**Dependency:** P00 selesai. **Out of scope:** memindahkan fungsi antar modul; ubah CSS/HTML. **Status:** SELESAI (commit `86e886b`).

## Konteks singkat
`prepare-web.mjs` sekarang sudah pakai esbuild untuk 4 bundle (native, biometric, receipt-scanner, report-export) dengan pola: `entryPoints`, `bundle: true`, `format: 'iife'`, `platform: 'browser'`, `target: 'es2020'`, `outfile`. Tinggal tambah satu entry lagi.
**Masalah kritis (terkoreksi):** `index.html` punya 85 handler HTML (dari 200 atribut inline): 59 berasal dari app.js, 26 dari native-bridge. `src/app/globals.js` mengekspor **262 fungsi** app.js ke `window` plus menjembatani 8 variabel shared.

## Kontrak final (diverifikasi `scripts/check-globals.mjs`)
cancelImportPreview, captureReceipt, clearAppData, clearDatePickerValue, clearTransactionDateFilter, closeAccountModal, closeAccountPicker, closeAddSheet, closeAppDialog, closeBudgetEditor, closeClearDataModal, closeDatePicker, closeEditAccountModal, closeOptionPicker, closeSettingsModal, closeStorageRecovery, closeTotalBudgetModal, commitImport, confirmClearAppData, deleteAccount, deleteConfirm, deletePin, deleteTransaction, exportReportPdf, exportTransactions, filterTransactions, focusAppLockInput, goBack, goToCreatePin, handleAppDialogBackdrop, handleImportFile, importSampleTransactions, importTransactions, moveDatePickerMonth, navigate, onCustomDate, openAccountPicker, openAccountTypePicker, openAddAccount, openAddBudgetCat, openAddSheet, openCategoryManager, openChangePinModal, openDatePicker, openPaydayEditor, openProfileEditor, openResetBalanceConfirm, openSetTotalBudget, pressConfirm, pressLockKey, pressPin, previewAccount, promptBiometricUnlock, resetReportDateRange, retryStorageInit, saveAutoLock, saveBudget, saveChangedPin, saveCustomCategory, saveEdit, saveEditedAccount, saveNewAccount, savePayday, saveProfileChanges, saveTotalBudget, saveTransaction, saveTransfer, selectCat, selectTodayInDatePicker, setAdminFee, setCategoryManagerType, setDateChip, setRepFilter, setTransferDateChip, setTxFilter, setType, startStorageReset, toggleBiometricUnlock, toggleBudgetCategoryOptions, toggleDarkMode, toggleEditAccountBalanceSign, undoLastImport, useReceiptScan, validateClearConfirmation.
Daftar lengkap 262 nama tidak ditaruh di doc; sumber kebenaran adalah blok `installGlobals({...})` di `src/app/parts/23-globals-export.js`, diperiksa otomatis oleh `npm run check:globals`.

## Perubahan
1. Buat `src/app/main.js`: sementara isinya **copy utuh** `www/assets/js/app.js` apa adanya (262 fungsi), bukan dipecah dulu.
2. Buat `src/app/globals.js`: `installGlobals({...})` untuk 262 fungsi + `bridgeGlobals({...})` untuk 8 variabel shared.
3. `scripts/prepare-web.mjs`: tambah satu `build({ entryPoints:['src/app/main.js'], ..., outfile:'www/assets/js/app.js' })`.
4. Buat `scripts/check-globals.mjs`: bandingkan daftar nama dari `index.html` dengan daftar di `globals.js`; gagal (`exit 1`) kalau ada yang hilang. Tambah ke `package.json` sebagai `"check:globals": "node scripts/check-globals.mjs"` dan panggil di awal `web:build`.

## Verifikasi (wajib, tampilkan output)
- `npm run check:globals` → 262/262 fungsi, 85 handler HTML, 8 var shared.
- `npm run web:build` → sukses; `node --check www/assets/js/app.js` → OK.
- `npm run android:build:debug` → BUILD SUCCESSFUL, APK `output/KasKu-1.9.0-debug.apk`.
- Install ke `721479f7`, pasang forward CDP, jalankan smoke P00 → hasil **sama** dengan baseline (lolos di `721479f7`; rekaman `/tmp/opencode/smoke-device-final.txt`).

## Done criteria
`app.js` sudah di-generate, 262 kontrak lolos, commit lokal `86e886b` dibuat; smoke device lolos di `721479f7`.

**Lanjut:** `kasku-02-js-split.md`
