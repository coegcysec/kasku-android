# KasKu Feature Checklist

Status checklist for implemented features and remaining release work.

## Implemented

- [x] Onboarding with profile name and PIN setup.
- [x] Local transaction, account, and budget storage; Android storage uses encrypted SQLite.
- [x] Add, edit, and delete transactions; transfer between accounts.
- [x] Dashboard, transaction history, budgets, and filtered reports.
- [x] Expense/income categories switch with transaction type; subcategories update with the selected category.
- [x] Accounts grouped by Cash, Bank, Bank Digital, E-Wallet, E-Money, and Investasi.
- [x] Account icons use bundled provider logos for supported bank, digital bank, e-wallet, e-money, and investment providers; unknown names show a distinct offline icon for their account type.
- [x] Account form previews a provider icon and detects common providers and account types while typing; Krom Bank is grouped as Bank Digital.
- [x] Accounts can be edited and deleted; editing the current balance records the difference as a transaction with an optional note.
- [x] Dashboard card amounts shrink to fit their available width, and account-balance figures use lighter text weight.
- [x] Transfer entries record an outgoing transfer and a linked income entry on the receiving account without inflating income/expense reports.
- [x] Transfer account choices list every account with its provider/type icon and do not display balances.
- [x] Numeric fields accept digits only, and transaction/transfer amounts are formatted as Rupiah while typing.
- [x] Budget categories are selected from expense categories, budget amounts use Indonesian thousands separators, and progress indicators shift from green to red as the limit is used.
- [x] Budget screen shows two cards: a user-set total budget for the payday period (progress bar, remaining, percent used, color shifting near the limit) and per-category budgets with remaining or over-limit ("Lebih") indicators. The category total above the total budget shows a non-blocking warning, and new transactions reduce the remaining budget in both cards.
- [x] Horizontal swipes navigate only between Beranda, Transaksi, Budget, and Laporan; the add button is not a swipe destination.
- [x] Transaction account picker is grouped by account type.
- [x] Transaction history is sorted newest-first and grouped by month and date, with category-specific icons.
- [x] Transaction history can be filtered by an inclusive date range using the KasKu-themed calendar picker.
- [x] Reports show expense category/account/merchant breakdowns with a donut chart, readable dark-mode labels, and an inclusive date-range filter with the KasKu-themed calendar picker.
- [x] CSV import, including the bundled file from `sample data`; existing transactions are preserved, duplicates are skipped, and explicit TF rows require source and destination accounts.
- [x] CSV import opens a full preview screen: file summary (rows read, income/expense totals, skipped rows with reasons), per-CSV-account mapping with brand logos and destination picker (existing account or new account, with name-similarity suggestions and merging multiple CSV accounts into one destination), opening-balance adjustment (opening balance field or "I know the real ending balance" helper, live ending-balance preview with warnings), a final pre-import summary, sticky **Impor** button disabled while destinations are invalid, atomic import with progress overlay, duplicate detection by date/amount/account/note, and undo of the last import.
- [x] The sample-data import control is available for web development but removed from native Android settings.
- [x] CSV export from settings.
- [x] PDF reports are generated locally, downloaded in the browser, or saved to the device Download folder on Android, and the confirmation dialog shows the saved location.
- [x] Alerts and confirmations use KasKu-styled in-app dialogs.
- [x] Persistent light/dark theme switch; light surfaces use a softer neutral palette.
- [x] Clear all application data with an explicit typed confirmation.
- [x] Settings can edit the profile, payday period, and custom transaction categories/subcategories.
- [x] Settings can change the PIN on Android and configure persistent auto-lock options.
- [x] Platform-only PIN actions explain that they are Android-only when opened on web.
- [x] Transaction/report date-range inputs show an `hh/bb/yyyy` placeholder until the user picks a date.
- [x] Subcategory selection uses KasKu-styled chips instead of the native Android select dropdown.
- [x] Every remaining native Android control is replaced by a KasKu-styled control: a shared bottom-sheet option picker for transaction category and account type, a segmented control for transaction type in Kelola Kategori, chips for the existing-category list, `role="radio"` rows for auto-lock, and `inputmode="numeric"` text fields instead of `type="number"`.
- [x] CSV export writes a real file to the device Download folder on Android through the native `FileDownload` plugin (`text/csv`), and still downloads in the browser on web.
- [x] Screen navigation uses a short slide/fade transition (respects reduced-motion).
- [x] Report date range opens empty with a centered `hh/bb/yyyy` placeholder, and the Reset button clears the fields back to empty.
- [x] Daily allowance shows `-` instead of a number when the total balance is zero or negative.
- [x] All page headers share one `.screen-header` component that applies the top safe-area inset once plus a small consistent gap.
- [x] Import/Export buttons fill the full row width (Sample stays web-only).
- [x] Settings shows the app version dynamically from the native app info.
- [x] Editing a transaction saves correctly (multi-statement DELETE fix in the storage bridge).
- [x] Dashboard account tabs fit their container width.
- [x] Android Back closes the top modal first, then follows tab history, and never bypasses the PIN lock screen.
- [x] Horizontal swipe navigates Beranda/Transaksi/Budget/Laporan with a rubber band on the first/last tab.
- [x] Monthly trend chart follows the active report tab (Category/Account/Merchant) as a stacked bar per month.
- [x] Monthly trend chart plots two lines per month: total income (Masuk) and total expense (Keluar); per-Category/Account/Merchant detail stays in the donut and breakdown list.
- [x] Pressing Enter on a nominal/numeric input dismisses the on-screen keyboard.
- [x] CSS and application JavaScript are loaded from separate files.
- [x] Receipt scanning uses the Android camera/gallery and on-device Latin-script OCR; results are reviewed before entering a transaction.
- [x] The Transaksi screen uses three tabs — Pengeluaran, Pemasukan, and Transfer — with no combined "Semua" tab; transfers between accounts are recorded manually and the default tab is Pengeluaran.
- [x] Transfers between accounts are recorded from the "Catat Manual" form: its type selector has Pengeluaran / Pemasukan / Transfer, and choosing Transfer shows the from-account, to-account, amount, admin fee, and note fields (the separate "Transfer Antar Akun" entry was removed from the "+" menu).
- [x] The three date buttons (Hari ini / Kemarin / Atur tanggal) share the row equally and stay aligned with the rest of the form.
- [x] "Simpan & Tambah Lagi" keeps the selected transaction type, the selected date (Hari ini / Kemarin / custom) and its active chip, and the selected category, while clearing the amount, merchant, note, and subcategory fields; opening the form fresh still defaults to Pengeluaran and Hari Ini.
- [x] The nominal input on the add screen is a rounded, soft card with a clear `Rp` prefix, automatic thousands separators, and a subtle teal focus state in light and dark mode.
- [x] In the transfer form the nominal field sits above the from/to account pickers and uses the same rounded nominal style, with 24px spacing above the Transfer button.
- [x] A single shared custom money keypad (`#moneyKeypad`) is used by every nominal input (add/edit transaction, transfer, custom admin fee, new account balance, current account balance, budget, CSV-import opening and actual balance): 4-column x 4-row grid (1-9, empty bottom-left cell, `0`, `000`, icon-only backspace, one tall `Selesai` button spanning rows 2-4), minimum 48px key height, even column widths, and the system keyboard never opens on nominal fields (inputs are `readonly`).
- [x] The money keypad takes every color from theme tokens (`--kasku-*`, derived from the existing app palette) instead of hardcoded hex values, and switches automatically between light and dark mode.
- [x] Money keypad behaviour: digits append, `000` appends three zeros (no-op when empty/zero), `0` on an empty field never creates a leading zero, backspace removes one digit and a long press (600ms) clears the whole value, `Selesai` closes the keypad, and a required-but-empty amount shows a gentle toast/haptic instead of crashing.
- [x] Nominal values are formatted with thousands separators and an `Rp` prefix while typing, are capped at 13 digits, and are still stored as raw numbers (`parseAmount` strips non-digits).
- [x] The money keypad stays attached to the bottom of the screen with safe-area padding (no empty gap), the form above it keeps scrolling, Back closes the keypad before navigating away, and it hides when focus moves to a text field (the system keyboard then appears).
- [x] The nominal input on the edit screen matches the expense form input (same radius, padding, font, and focus treatment in light and dark mode).

## Remaining / Not Yet Verified

- [ ] Scan E-Money (NFC) — infrastruktur scan + pratinjau/pilih/konfirmasi impor saldo & riwayat (best-effort) untuk Mandiri e-money, BCA Flazz, BNI TapCash, BRI Brizzi; saldo/riwayat bergantung spesifikasi penerbit & butuh verifikasi di perangkat Android fisik ber-NFC dengan kartu asli (parser merek masih stub tanpa spes).
- [x] Build and verify the Android debug APK in `output` (`1.2.3`, `versionCode` 6).
- [x] Build and verify the Android debug APK in `output` (`1.4.1`, `versionCode` 9) on a physical Android device.
- [x] Build and verify the Android debug APK in `output` (`1.4.2`, `versionCode` 10) on a physical Android device.
- [x] Build and verify the Android debug APK in `output` (`1.4.9`, `versionCode` 17) on a physical Android device.
- [x] Build and verify the Android debug APK in `output` (`1.4.10`, `versionCode` 18) on a physical Android device.
- [ ] Build and verify the Android debug APK in `output` (`1.4.11`, `versionCode` 19) on a physical Android device.
- [ ] Build and verify the Android debug APK in `output` (`1.4.12`, `versionCode` 20) on a physical Android device, including the shared money keypad in every nominal field.
- [x] Receipt scanning works from the gallery: the picked image is copied into the app cache and OCR runs on a `file://` path (`toFileUri`), fixing `image could not be loaded.`
- [x] Leaving the receipt scan screen clears the previous scan result (preview, OCR text, status, and the "Periksa & Isi Transaksi" button).
- [x] Receipt amount parsing ignores phone numbers, tax-ID/contact/code lines, and date-time lines, so the detected total matches the printed total (`Rp 17.200` on the test receipt).
- [x] Bottom navigation height is tightened to 58dp plus the system inset, with the label 9dp above the bar edge and the bottom inset applied only once.
- [ ] Re-test onboarding/profile saving and clear-data flow on a physical Android device.
- [x] Reproduce and inspect the startup storage failure on an Android 36 emulator; confirm native plugin error using logcat.
- [x] Verify a fresh install initializes encrypted storage, saves the profile and PIN, and unlocks with the saved profile after relaunch on the Android 36 emulator.
- [x] Verify on the Android 36 emulator that the custom KasKu PIN screen gates cold start and resume, that settings changes persist, and that a WebView reload recovers from a stale SQLite connection without showing a storage error dialog.
- [x] Verify the exported PDF (Download folder + location message) on a physical Android device.
- [ ] Verify the exported CSV (Download folder + location message) and every replaced control on a physical Android device.
- [x] Biometric unlock on Android (fingerprint/face) with PIN fallback, a fingerprint key beside `0` on the PIN pad, and a settings toggle (`1.3.0`).
- [ ] Prepare and verify a signed release APK.

Provider logo SVGs are bundled locally from [idn-finance-logo](https://github.com/wynhnzz/idn-finance-logo) under the MIT license; see `www/assets/logos/LICENSE`. Bibit, Stockbit, Ajaib, and Pluang app icons are bundled from their official websites and remain their respective trademarks.
