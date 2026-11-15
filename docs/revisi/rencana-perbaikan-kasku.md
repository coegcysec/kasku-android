# Rencana Perbaikan dan Fitur KasKu

Kode item (P1.1, P2.3, dst.) dipakai supaya mudah dirujuk ke OpenCode. Urutan berdasarkan dampak: data salah dan fitur inti rusak dulu, tampilan belakangan, fitur baru terakhir.

> Catatan: OpenCode tidak bisa melihat gambar, jadi setiap masalah visual harus ditulis sebagai deskripsi teks di prompt.

---

## Phase 1: Bug kritis (data dan interaksi inti)

Dikerjakan pertama karena menyangkut kebenaran data dan kepercayaan user.

- [x] **P1.1** Pop up "data tidak tersimpan" muncul padahal transaksi tercatat. Cari akar masalah (kemungkinan error palsu dari proses simpan/storage atau penanganan promise yang salah), log error aslinya, dan pastikan pop up hanya muncul saat benar-benar gagal. — **Selesai** (`6721bee`): `persistAndRender` snapshot/rollback state saat SQLite gagal; error simpan dipisah dari error render.
- [x] **P1.2** Biaya admin transfer masuk ke riwayat transfer. Seharusnya dicatat sebagai **pengeluaran** (kategori biaya admin) yang dipotong dari **akun pengirim**, terpisah dari transaksi transfer. Saldo akun pengirim berkurang sebesar nominal transfer ditambah biaya admin. — **Selesai** (`6721bee` + `3bfcb1a`): transaksi pengeluaran terpisah via `transferGroupId` + flag `transferFee`; bersihkan catatan fee saat transfer dihapus.
- [x] **P1.3** Tombol kadang harus diklik 2x atau lebih. Audit semua tombol: overlay yang menutup, area sentuh terlalu kecil, fokus keyboard yang "memakan" tap pertama (`keyboardShouldPersistTaps` atau setara), state loading yang memblokir, debounce yang salah. — **Selesai** (`e731423`): `closeMoneyKeypad` sekarang `blur()` input saat ditutup, sehingga tap berikutnya memicu `focusin` dan keypad muncul kembali.
- [x] **P1.4** Keypad nominal tidak muncul lagi setelah ditutup dengan Back, harus klik tempat lain dulu. Sinkronkan state fokus dengan visibilitas keypad (reset fokus saat keypad ditutup lewat Back). — **Selesai** (`e731423`): `moneyKeypadState.input?.blur()` ditambahkan di `closeMoneyKeypad`.
- [x] **P1.5** Tambah sub kategori membuat kategori hilang, terutama kategori baru. Periksa state/penyimpanan yang menimpa daftar kategori saat sub kategori ditambah. — **Selesai** (`e731423`): `isBuiltIn` guard mencegah kategori bawaan masuk `customCategories`; `renderCustomCategories` hanya `isCustom === true`; bawaan tidak bisa dihapus.
- [x] **P1.6** Kategori "Lainnya" selalu paling akhir, meski ada penambahan atau penghapusan kategori (urutkan saat render dan saat simpan). — **Selesai** (`e731423`): `.sort()` di `renderCategoryGrid` dan `splice` sebelum "Lainnya" di `loadCustomCategories`/`saveCustomCategory`.
- [x] **P1.7** Tanggal gajian: input lebih dari 31 ditolak (validasi 1-31, tampilkan pesan singkat). — **Selesai** (sudah ada): `savePayday` di `app.js:458-476` validasi 1-31.

**Selesai bila:** simpan transaksi tanpa pop up palsu, biaya admin masuk pengeluaran dari akun pengirim, semua tombol responsif dengan 1x tap, dan kategori tidak hilang.

---

## Phase 2: Form, input, dan kategori

Memperbaiki alur input harian.

- [x] **P2.1** Garis kursor berkedip pada semua kolom nominal saat aktif (seperti saat mengetik), agar user tahu kolom sedang aktif. — **Selesai** (`abc4d38`, dilengkapi `22c2007`): class `kasku-nominal-aktif` + garis kursor berkedip (`.nominal-caret`) di ujung angka, aktif di semua kolom nominal (tambah, transfer, edit).
- [x] **P2.2** Kolom terakhir di form: tekan Enter/Done menutup keyboard (termasuk input sub kategori). — **Selesai** (`0baf6fc`): handler Enter panggil `closeMoneyKeypad()`.
- [x] **P2.3** Dark mode: tombol di kategori/sub kategori menyatu dengan background, hanya teks yang terlihat. Beri warna latar/border dari token tema. — **Selesai** (`3181863`): dark-mode `.cat-btn` dapat bg + border. Dilanjutkan `7a277db`: chip kategori/sub kategori/tanggal/fee sekarang memakai satu komponen chip bersama (`--kasku-chip-*`) dan terlihat jelas di sheet "Kategori & Sub Kategori".
- [x] **P2.4** Transfer: pilihan akun dikelompokkan per jenis akun (Bank, E-Wallet, Tunai, dst.), sama seperti di pemasukan/pengeluaran. Pakai komponen pemilih akun yang sama. — **Selesai** (`ae6b54d`): `openTransferAccountPicker` grouped by account type with header.
- [x] **P2.5** Hapus Data Aplikasi: tambah satu tombol baru "Hapus saldo akun" yang me-reset saldo dan transaksi akun tanpa menghapus akun-akunnya. Beri konfirmasi dua langkah. — **Selesai** (`da60346`): tombol + `confirmResetAccountBalances()`.

**Selesai bila:** semua kolom nominal punya kursor aktif, keyboard menutup di kolom terakhir, tombol terlihat di dark dan light mode, dan reset saldo tidak menghapus akun.

---

## Phase 3: Gesture dan animasi

Satu paket karena semuanya soal swipe, dikerjakan dalam satu sesi.

- [x] **P3.1** Setelah berpindah tab lewat swipe, masih terasa patah. Cek render ulang berat saat tab aktif berubah, animasi snap, dan pekerjaan berat di JS thread. Gunakan animasi di UI thread dan render ulang halaman hanya jika perlu. — **Selesai** (`96f25a8`): `renderedScreens` mencegah re-render berat tiap pindah neighbor saat drag.
- [x] **P3.2** Swipe kurang responsif di area tertentu (mis. card saldo akun): kadang berhasil, kadang tidak. Biasanya konflik gesture antara scroll horizontal card dan pager. Atur prioritas gesture, ambang jarak/kecepatan, dan batas tepi. — **Selesai** (`3bda148`): pager prioritas di `.home-account-row`, `data-swipe-ignore` pada `homeAccountTabs`.
- [x] **P3.3** Card di Beranda saat di-swipe terlihat seperti kotak di dalam kotak. Hilangkan lapisan background/shadow/border ganda dan samakan clipping dan radius saat card bergeser. — **Selesai** (`5e408ca`): Card 2 Total Saldo hapus nested sub-card, radius/clipping konsisten.

**Selesai bila:** swipe antar tab mulus tanpa patah, swipe di card saldo akun konsisten, dan tidak ada "kotak dalam kotak" saat card digeser.

---

## Phase 4: Beranda dan Laporan

### Beranda

- [x] **P4.1** Donut persen berwarna per tingkat: hijau/teal di awal, kuning, oranye, lalu makin merah mendekati 100%. Tentukan ambang (mis. 0-50, 50-75, 75-90, 90-100) dan ambil warna dari token tema. — **Selesai** (`6f5bdcc`): ring-progress warna bertingkat 0-50 hijau, 50-75 kuning, 75-90 oranye, 90-100 merah.
- [x] **P4.2** Jika pengeluaran melebihi pemasukan, donut penuh berwarna merah dan teks menampilkan persen lebihnya (mis. "+23% melebihi pemasukan"). Tangani pemasukan 0 agar tidak error (pembagian nol). — **Selesai** (`6f5bdcc`): pemasukan 0 → donut merah 100% + teks "Pengeluaran tanpa pemasukan".

### Laporan

- [x] **P4.3** Hapus card Pemasukan, Pengeluaran, Arus, dan Periode. — **Selesai** (`f326d11`, crash sisa referensi diperbaiki `22c2007`): card Pemasukan, Pengeluaran, dan Arus Kas Periode dihapus dari laporan.
- [x] **P4.4** Di bawah donut, ganti dengan riwayat transaksi sesuai tab aktif, dengan drill-down 3 tingkat:
  - [x] Tingkat 1: daftar kategori (sesuai tab)
  - [x] Tingkat 2: tap kategori, tampil sub kategorinya
  - [x] Tingkat 3: tap sub kategori, tampil seluruh transaksinya
  - [x] Back/breadcrumb untuk naik satu tingkat, total tiap tingkat konsisten dengan donut
  - **Selesai** (`f326d11`, diperbaiki `22c2007`): container + JS `repDrillDown`/`repDrillUp`/`renderRepDrilldown`, tab Kategori/Akun/Merchant jadi level 1.
  - Catatan audit `22c2007`: `renderReports` masih menulis ke id card yang sudah dihapus P4.3 (crash `TypeError`) — sudah dibuang; drill-down dibatasi ke pengeluaran (konsisten donut), ikut rentang tanggal laporan, level 3 juga untuk transaksi tanpa sub kategori, state drill reset saat tab/tanggal berubah, dan `onclick` memakai `JSON.stringify` + `escapeHTML`.

**Selesai bila:** warna donut berubah sesuai persen, kelebihan tampil, dan drill-down Laporan bisa dilalui sampai transaksi.

---

## Phase 5: Fitur baru

Urutan: Budget dulu, e-money kemudian.

### 5A. Budget (dua card)

- [x] **P5.1** Card 1, "Budget total": user input budget di awal, dengan indikator sisa budget (progress bar, sisa nominal, persen terpakai, warna berubah mendekati habis). — **Selesai** (`1.7.0`): total budget diinput lewat tombol "Atur Total" (setting `kasku.total-budget.v1`), indikator progress/sisa/persen + warna bertingkat; bila belum diatur, total diturunkan dari jumlah budget kategori.
- [x] **P5.2** Card 2, "Budget per kategori": daftar budget tiap kategori yang diinput user, dengan sisa budget tiap kategori sehingga terlihat kategori mana yang masih ada sisa atau sudah lewat. — **Selesai** (`1.7.0`): tiap baris menampilkan sisa per kategori; yang lewat ditandai merah "Lebih Rp…".
- [x] **P5.3** Validasi: total budget kategori tidak melebihi budget total (peringatan, bukan blokir), dan budget ikut periode (tanggal gajian). — **Selesai** (`1.7.0`): banner peringatan (bukan blokir) bila total kategori > budget total; perhitungan memakai periode gajian (`getPeriodInfo`).
- [x] **P5.4** Tes: transaksi baru mengurangi sisa budget di kedua card secara real-time. — **Selesai** (`1.7.0`): `persistAndRender` merender ulang Beranda & Budget; ringkasan dipakai bersama lewat helper `getBudgetTotals`.

### 5B. E-money

Spike kelayakan dulu sebelum membangun, karena sebagian besar tergantung perangkat dan jenis kartu.

- [ ] **P5.5** Riset kelayakan: kartu fisik NFC (Flazz, e-Money, Brizzi, TapCash) atau dompet digital (GoPay, OVO, DANA)? Kartu NFC kadang bisa dibaca saldonya, tapi riwayat terbatas dan bergantung jenis kartu. Dompet digital tidak bisa dibaca langsung tanpa API resmi. Putuskan lingkup berdasarkan hasil riset.
- [ ] **P5.6** Baca saldo kartu via NFC (bila layak) dan tampilkan di akun e-money.
- [ ] **P5.7** Track riwayat e-money sebatas yang bisa dibaca, atau pencatatan manual bila kartu tidak menyediakan riwayat.
- [ ] **P5.8** Saat transaksi keluar/masuk e-money disimpan, saldo akun langsung ikut disesuaikan, plus opsi "Sesuaikan dengan saldo kartu" untuk mencocokkan saldo aplikasi dengan saldo kartu sebenarnya (disimpan sebagai transaksi penyesuaian, bukan pemasukan/pengeluaran di laporan).

**Selesai bila:** budget dua card berfungsi, dan e-money berjalan sesuai lingkup hasil riset.

---

## Phase 6: Perbaikan UX lanjutan (November 2026)

Phase 5B (e-money/NFC) masih ditunda sesuai keputusan; 5A (Budget dua card) dikerjakan pada versi 1.7.0. Phase ini berisi perbaikan UX tambahan dari hasil uji di HP asli.

- [x] **P6.1** Transfer: tombol "Simpan & Tambah Lagi" (form direset untuk entri berikutnya, tanpa pindah ke Beranda) berdampingan dengan tombol "Transfer". — **Selesai** (`0eacb07`): `saveTransfer(keepOpen)` + guard `transferSavePending` supaya tidak double-simpan.
- [x] **P6.2** Transfer: bisa memilih tanggal transaksi (chip Hari ini / Kemarin / Atur tanggal + date picker), sama seperti form transaksi. — **Selesai** (`0eacb07`): `#transferDateChips` + `#transferDate`, helper bersama `applyDateChip()`, reset ke "today" setelah simpan.
- [x] **P6.3** Laporan: daftar drill-down (Kategori/Sub kategori/Transaksi) memakai kolom tetap sehingga nominal & persen sejajar rata kanan, nama panjang ter-ellipsis, tabular-nums, tinggi baris seragam, separator dari token tema (light & dark). Data, urutan, donut, legenda, dan perilaku tap tidak berubah. — **Selesai** (`b2781ec`, disempurnakan `78024cc`): `renderRepDrilldown` + `.rep-drill-row`/`.rep-drill-name`/`.rep-drill-amount`/`.rep-drill-percent`/`.rep-drill-arrow`.
- [x] **P6.4** Dark mode: chip kategori/sub kategori/tanggal/fee admin di sheet "Kategori & Sub Kategori" menyatu dengan panel. Pakai satu komponen chip bersama dengan varian dipilih/tidak dipilih, isi lebih terang dari panel + border outline, feedback tekan, tinggi sentuh 40dp, padding 8/14, radius pil, wrap rapi, dan token tema (tanpa hex per komponen). Kontrol Pengeluaran/Pemasukan dan grid kategori ikut memakai token yang sama; light mode isi & teks chip tetap (hanya garis tipis outline). — **Selesai** (`7a277db`): token `--kasku-chip-*` + `.date-chip`/`.cat-btn`/`.category-type-btn`.
- [x] **P6.5** Naikkan versi aplikasi agar update in-place terpasang di HP asli. — **Selesai** (`38374c7` untuk 1.4.13; `9f56d48` naik ke 1.5.0 / versionCode 22 karena ada fitur baru, sekaligus sinkronkan `package-lock.json` + `docs/VERSIONING.md`): `versionName`, `versionCode`, `package.json`, `package-lock.json`, fallback `#appVersionLabel`, dan `docs/VERSIONING.md` disamakan.
- [x] **P6.8** Ikon aplikasi: ganti ke desain baru (teal + logo dompet) memakai adaptive icon dua lapisan (background & foreground terpisah) + monochrome untuk themed icon Android 13+, ikon legacy untuk Android < 26, dan samakan latar splash dengan teal gelap ikon (`#0B5F58`) agar tidak ada kilatan warna saat app dibuka. Nama ikon aplikasi tetap "KasKu"; desain ikon tidak diubah. — **Selesai**: sumber di `resources/icon/`, resource di `android/app/src/main/res/mipmap-*` + `mipmap-anydpi-v26` & `mipmap-anydpi-v33`, warna splash di `values/colors.xml` + `values/styles.xml` + `capacitor.config.cjs`.
- [x] **P6.7** Bug data (temuan review): rollback saat penyimpanan gagal tidak mengembalikan state pra-transaksi — `persistAndRender()` mengambil snapshot setelah transaksi & saldo dimutasi, sehingga saat SQLite gagal state yang dikembalikan sudah memuat transfer tersebut dan retry membuat transfer kedua. — **Selesai** (`66f4232`): snapshot rollback memakai state tersimpan terakhir (`lastPersistedState`, diperbarui setiap simpan berhasil) + `snapshotState()` menyalin objek transaksi; `rememberAccountUsage` sudah menoleransi gagal (error ditangkap, alur tetap mereset form). Diuji dengan penyimpanan yang dipaksa gagal: transaksi/transfer tidak tertinggal di memori, saldo utuh, retry menghasilkan tepat 1 transaksi / 1 grup transfer.
- [x] **P6.6** Bug data (temuan saat verifikasi): flag `transferFee` tidak disimpan ke SQLite (tidak ada kolom `transfer_fee`), sehingga catatan "Biaya admin transfer" kehilangan penanda setelah app restart. Akibatnya saat transfer diedit/dihapus, catatan fee ikut terhitung dan saldo pengirim meleset (edit Rp 100.000 → Rp 200.000 dengan fee Rp 6.500: saldo Rp 600.000, seharusnya Rp 793.500) serta nominal fee tertimpa di laporan. — **Selesai** (`3e89efb`): kolom `transfer_fee` (CREATE + ALTER TABLE) ikut di INSERT/SELECT + backfill catatan fee lama; fee tetap satu pengeluaran terpisah dan saldo tidak dihitung dua kali.

**Selesai bila:** transfer bisa beruntun dan berpenanggal, daftar laporan rata kanan di semua tingkat, chip terlihat jelas di dark & light, dan APK 1.4.13 terpasang tanpa kehilangan data.

---

## Lingkungan pengerjaan: HP virtual (emulator) dulu

Semua phase dikerjakan dan dites di HP virtual lebih dulu. HP asli dipakai untuk pengecekan akhir saja.

### Persiapan emulator
1. Buka Android Studio, lalu **Device Manager > Create Device**.
2. Pilih perangkat (mis. Pixel 6), image **Android 13 atau 14 (API 33/34)**, lalu jalankan.
3. Aktifkan akselerasi hardware di Windows (Hyper-V atau Windows Hypervisor Platform) supaya emulator tidak lambat.
4. Jalankan app di emulator:
   - Expo: `npx expo start`, lalu tekan `a`
   - React Native CLI: `npx react-native run-android`
   - Flutter: `flutter emulators --launch <id>`, lalu `flutter run`
5. Log error: `adb logcat` (sama seperti di HP asli), tempel ke OpenCode bila perlu.

### Tips emulator
- **Dark/light mode:** ubah lewat Pengaturan > Tampilan di emulator, untuk tes tema dan flash saat startup.
- **Ukuran layar:** buat satu emulator layar kecil dan satu layar besar untuk tes layout (PIN, keypad, kartu).
- **Navigasi:** ganti antara gesture navigation dan 3-button di Pengaturan > Sistem > Gestur.
- **Tes Impor CSV:** seret file CSV ke jendela emulator, atau `adb push file.csv /sdcard/Download/`.
- **Cold boot:** bila emulator aneh, pakai Cold Boot Now atau Wipe Data di Device Manager.

### Dites di emulator dulu
- Phase 1, 2, 4, dan 5A (budget): logika data, form, keypad, kategori, donut, laporan, budget.
- Alur PIN, tema, back stack, dan impor CSV.

### WAJIB dicek di HP asli sebelum dianggap selesai
- **Phase 3 (gesture dan animasi):** performa dan kehalusan swipe di emulator tidak akurat. Penilaian akhir hanya valid di HP asli.
- **P1.3 (tombol harus diklik 2x):** sentuhan asli bisa berbeda dari klik mouse di emulator.
- **Phase 5B (e-money NFC):** emulator tidak bisa membaca kartu fisik. Riset dan tes harus di HP asli yang punya NFC.
- Perilaku khusus Xiaomi/HyperOS (status bar, gesture, keyboard), haptic, dan safe area di perangkat nyata.

### Alur kerja per phase
1. OpenCode mengerjakan phase.
2. Jalankan di emulator, tes semua poin ceklis phase itu.
3. Centang item yang lolos. Perbaiki yang gagal sebelum lanjut.
4. Pindah ke HP asli untuk cek akhir (wajib di akhir Phase 3 dan Phase 5B, disarankan di setiap akhir phase).
5. Baru lanjut ke phase berikutnya.

> HP asli tetap bisa dipantau di laptop dengan `scrcpy` (sudah terpasang). Kalau kontrol ditolak, pakai `scrcpy --keyboard=uhid --mouse=uhid` atau `--no-control`.

---

## Cara pakai dengan OpenCode

1. Satu phase per sesi, jangan digabung, supaya perubahan mudah dites dan di-rollback.
2. Setelah tiap phase, tes di HP virtual (emulator) lalu centang daftar di atas. Cek akhir di HP asli sesuai bagian di atas.
3. P1.1 dan P1.2 saling terkait dengan alur simpan transaksi, kerjakan berurutan dalam satu sesi.
4. Phase 3 dikerjakan setelah Phase 1 dan 2, karena gesture bisa terpengaruh perubahan struktur form dan keypad.
5. Setiap masalah visual ditulis sebagai deskripsi teks, bukan gambar.