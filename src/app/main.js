import { installGlobals, bridgeGlobals } from './globals.js';

  // Loading/busy state untuk tombol async (indikasi delay, mis. simpan di Android).
  function setButtonBusy(button, busy) {
    if (!button || !(button instanceof HTMLElement)) return;
    if (busy) {
      if (button.dataset.busyCount) {
        button.dataset.busyCount = String(Number(button.dataset.busyCount) + 1);
        return;
      }
      button.dataset.busyCount = '1';
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.classList.add('btn-busy');
      if (!button.querySelector('.btn-spinner, .tx-action-spinner')) {
        const sp = document.createElement('i');
        sp.className = 'fas fa-spinner fa-spin btn-spinner';
        sp.setAttribute('aria-hidden', 'true');
        sp.style.display = 'inline-block';
        button.appendChild(sp);
      }
    } else {
      const count = Number(button.dataset.busyCount || '0');
      if (count > 1) {
        button.dataset.busyCount = String(count - 1);
        return;
      }
      delete button.dataset.busyCount;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.classList.remove('btn-busy');
      const sp = button.querySelector('.btn-spinner');
      if (sp) sp.remove();
    }
  }
  function getActionButton(explicit) {
    if (explicit && explicit instanceof HTMLElement) return explicit.closest('button') || explicit;
    const ae = document.activeElement;
    return (ae && ae instanceof HTMLElement) ? (ae.closest('button') || null) : null;
  }
  window.setButtonBusy = setButtonBusy;
  window.getActionButton = getActionButton;


  let userName = '';
  let pin = '';
  let tempPin = '';
  let confirmPin = '';
  let historyStack = [];
  let currentScreen = 'onboard-name';
  let payday = 25;
  let paydayMode = 'monthly';
  let balanceVisible = true;
  // Budget total periode (diinput user). 0 berarti belum diatur; saat itu nilai
  // total diturunkan dari jumlah budget kategori agar perilaku lama tetap jalan.
  let totalBudget = 0;
  let editingId = null;
  // Form transaksi dipakai bersama oleh mode "add" dan "edit". Pada mode edit
  // tipe transaksi terkunci dan tombol aksi hanya "Hapus" + "Simpan".
  let transactionFormMode = 'add';
  let editOriginScreen = 'transactions';
  let editFormSnapshot = '';
  let appReady = false;
  const THEME_KEY = 'kasku.theme.v1';
  const PAYDAY_KEY = 'kasku.payday.v1';
  const PAYDAY_MODE_KEY = 'kasku.payday.mode.v1';
  const BALANCE_VISIBLE_KEY = 'kasku.balance-visible.v1';
  const TOTAL_BUDGET_KEY = 'kasku.total-budget.v1';
  const AUTO_LOCK_KEY = 'kasku.auto-lock.v1';
  const CUSTOM_CATEGORIES_KEY = 'kasku.custom-categories.v1';
  const LAST_USED_ACCOUNTS_KEY = 'kasku.last-used-accounts.v1';
  const BIOMETRIC_KEY = 'kasku.biometric.v1';
  let lastUsedAccounts = { transaction: '', transferFrom: '', transferTo: '' };
  let homeAccountFilter = 'all';
  let themeMode = 'system';
  let autoLockMinutes = 0;
  let customCategories = [];
  let backgroundedAt = 0;
  let biometricEnabled = false;
  let biometricAvailable = false;
  let biometricPromptShown = false;
  let receiptDraft = null;
  let receiptScanToken = 0;
  let currentReportExportData = null;
  let appDialogQueue = Promise.resolve();
  let appDialogResolver = null;
  let appDialogEscapeHandler = null;
  let datePickerInputId = '';
  let datePickerMonth = new Date();
  let datePickerEscapeHandler = null;
  let transferAccountPickerTarget = 'from';

  function hideNativeDevelopmentControls() {
    if (window.Capacitor?.isNativePlatform?.() === true) {
      document.getElementById('sampleImportButton')?.remove();
    }
  }
  hideNativeDevelopmentControls();

  function logAppError(context, error) {
    const details = error && typeof error === 'object'
      ? {
        name: error.name,
        message: error.message || String(error),
        stack: error.stack,
        cause: error.cause
      }
      : { message: String(error) };
    console.error(context, details);
  }

  function setBootMessage(message) {
    const label = document.getElementById('appBootMessage');
    if (label) label.textContent = message;
  }

  function hideBootOverlay() {
    const overlay = document.getElementById('appBootOverlay');
    if (overlay) overlay.hidden = true;
    hideNativeSplash();
  }

  // Splash native ditahan sampai tema & data awal siap, lalu disembunyikan.
  function hideNativeSplash() {
    const splash = window.Capacitor?.Plugins?.SplashScreen;
    if (!splash || typeof splash.hide !== 'function') return;
    try {
      Promise.resolve(splash.hide()).catch(() => {});
    } catch (error) {
      logAppError('KasKu splash hide failed', error);
    }
  }

  window.getLastUsedAccounts = () => ({ ...lastUsedAccounts });
  window.rememberUsedAccounts = async updates => {
    const next = { ...lastUsedAccounts };
    for (const key of ['transaction', 'transferFrom', 'transferTo']) {
      if (typeof updates[key] === 'string') next[key] = updates[key];
    }
    await window.KasKuStore.setSetting(LAST_USED_ACCOUNTS_KEY, next);
    lastUsedAccounts = next;
  };

  function enqueueAppDialog(message, options) {
    const result = appDialogQueue.then(() => new Promise(resolve => {
      const overlay = document.getElementById('appDialogOverlay');
      const confirmButton = document.getElementById('appDialogConfirm');
      const cancelButton = document.getElementById('appDialogCancel');
      const icon = document.getElementById('appDialogIcon');
      const confirmMode = options.confirm === true;

      document.getElementById('appDialogTitle').textContent = options.title;
      document.getElementById('appDialogMessage').textContent = message;
      confirmButton.textContent = options.confirmText;
      confirmButton.classList.toggle('destructive', options.destructive === true);
      cancelButton.textContent = options.cancelText;
      cancelButton.hidden = !confirmMode;
      cancelButton.classList.toggle('hidden', !confirmMode);
      icon.classList.toggle('destructive', options.destructive === true);
      icon.innerHTML = options.destructive
        ? '<i class="fas fa-trash-can"></i>'
        : '<i class="fas fa-circle-info"></i>';

      appDialogResolver = resolve;
      overlay.hidden = false;
      overlay.classList.add('show');
      appDialogEscapeHandler = event => {
        if (event.key === 'Escape') closeAppDialog(!confirmMode);
      };
      document.addEventListener('keydown', appDialogEscapeHandler);
      confirmButton.focus();
    }));
    appDialogQueue = result.then(() => undefined);
    return result;
  }

  function showAppAlert(message, title = 'KasKu') {
    return enqueueAppDialog(String(message), {
      title,
      confirm: false,
      confirmText: 'Mengerti',
      cancelText: 'Batal',
      destructive: false
    });
  }

  function showAppConfirm(message, {
    title = 'Konfirmasi',
    confirmText = 'Lanjutkan',
    cancelText = 'Batal',
    destructive = false
  } = {}) {
    return enqueueAppDialog(String(message), {
      title,
      confirm: true,
      confirmText,
      cancelText,
      destructive
    });
  }

  function closeAppDialog(result) {
    if (!appDialogResolver) return;
    const resolve = appDialogResolver;
    appDialogResolver = null;
    document.getElementById('appDialogOverlay').classList.remove('show');
    document.getElementById('appDialogOverlay').hidden = true;
    if (appDialogEscapeHandler) {
      document.removeEventListener('keydown', appDialogEscapeHandler);
      appDialogEscapeHandler = null;
    }
    resolve(result);
  }

  function handleAppDialogBackdrop(event) {
    if (event.target.id === 'appDialogOverlay') {
      closeAppDialog(document.getElementById('appDialogCancel').hidden);
    }
  }

  window.alert = message => showAppAlert(message);
  window.showAppConfirm = showAppConfirm;
  window.hideNativeSplash = hideNativeSplash;

  // Pemulihan penyimpanan: tampilkan penyebab + kode error, lalu tawarkan
  // "Coba lagi" atau "Mulai dari awal" (dengan konfirmasi dua langkah).
  // Data lama tidak pernah dihapus diam-diam: file dicadangkan lebih dulu
  // sebagai `*.corrupt-<timestamp>` oleh plugin StorageRecovery.
  const STORAGE_RECOVERY_MESSAGES = {
    'STORAGE-KEY-LOST': 'Data lama masih ada di perangkat, tetapi kunci enkripsinya tidak ditemukan. Kunci itu terhapus saat aplikasi di-uninstall atau saat data dipulihkan dari backup tanpa pasangannya, sehingga data lama tidak bisa dibuka.',
    'STORAGE-SECRET-UNREADABLE': 'Secret enkripsi tidak dapat dibaca. Penyimpanan mungkin rusak atau dipulihkan tanpa kunci pasangannya.',
    'STORAGE-DB-UNENCRYPTED': 'Database ditemukan tanpa enkripsi. Penyimpanan akan disiapkan ulang.',
    'STORAGE-DB-MISSING': 'File database tidak ditemukan. Penyimpanan baru akan dibuat.',
    'STORAGE-NO-PLUGIN': 'Diagnosis penyimpanan tidak tersedia di platform ini.',
    'STORAGE-DIAGNOSE-FAILED': 'Diagnosis penyimpanan gagal dijalankan.',
    'STORAGE-UNKNOWN': 'Penyimpanan lokal aman tidak dapat dibuka.'
  };

  function showStorageRecovery(failure) {
    const code = failure?.code || 'STORAGE-UNKNOWN';
    const explanation = STORAGE_RECOVERY_MESSAGES[code] || STORAGE_RECOVERY_MESSAGES['STORAGE-UNKNOWN'];
    const overlay = document.getElementById('storageRecoveryOverlay');
    if (!overlay) {
      alert(`${explanation}\n\nKode: ${code}`);
      return;
    }
    const detail = failure?.message ? `\n\nDetail: ${failure.message}` : '';
    document.getElementById('storageRecoveryTitle').textContent = 'Penyimpanan aman tidak dapat dibuka';
    document.getElementById('storageRecoveryMessage').textContent =
      `${explanation}${detail}\n\nData lama tidak dihapus diam-diam: file akan dicadangkan lebih dulu sebelum storage baru dibuat.`;
    document.getElementById('storageRecoveryCode').textContent = `Kode: ${code}`;
    document.getElementById('storageRecoveryDetail').textContent = failure?.name ? failure.name : '';
    hideBootOverlay();
    overlay.hidden = false;
    overlay.classList.add('show');
  }

  function closeStorageRecovery() {
    const overlay = document.getElementById('storageRecoveryOverlay');
    if (!overlay) return;
    overlay.hidden = true;
    overlay.classList.remove('show');
  }

  function retryStorageInit() {
    closeStorageRecovery();
    window.location.reload();
  }

  async function startStorageReset() {
    const first = await window.showAppConfirm(
      'Mulai dari awal akan menyiapkan penyimpanan baru. Data lama yang tidak bisa dibuka tetap dicadangkan (tidak dihapus permanen) di folder data aplikasi.',
      { title: 'Mulai dari awal?', confirmText: 'Lanjutkan', cancelText: 'Batal', destructive: true }
    );
    if (!first) return;
    const second = await window.showAppConfirm(
      'Pastikan Anda sudah menyimpan cadangan CSV. Setelah storage baru dibuat, aplikasi mulai dari nol dan Anda perlu mengimpor cadangan CSV kembali lewat menu Impor CSV.',
      { title: 'Konfirmasi terakhir', confirmText: 'Mulai dari awal', cancelText: 'Batal', destructive: true }
    );
    if (!second) return;
    const message = document.getElementById('storageRecoveryMessage');
    if (message) message.textContent = 'Mencadangkan data lama dan menyiapkan penyimpanan baru...';
    try {
      await window.KasKuStorage.reset();
      window.location.reload();
    } catch (error) {
      logAppError('KasKu storage recovery failed', error);
      await window.showAppAlert('Gagal menyiapkan penyimpanan baru. Data lama tetap utuh. Silakan coba lagi.');
    }
  }

  window.showStorageRecovery = showStorageRecovery;
  window.closeStorageRecovery = closeStorageRecovery;
  window.retryStorageInit = retryStorageInit;
  window.startStorageReset = startStorageReset;

  function applyTheme(mode) {
    themeMode = mode;
    const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
    const isDark = mode === 'dark' || (mode === 'system' && systemDark);
    const app = document.getElementById('app');
    app.classList.toggle('dark-mode', isDark);
    const root = document.documentElement;
    if (root) {
      root.classList.toggle('theme-dark', isDark);
      root.classList.toggle('theme-light', !isDark);
      root.style.backgroundColor = isDark ? '#0f172a' : '#eef3fa';
    }
    persistThemePreference(mode);
    syncNativeTheme(isDark);
    const toggle = document.getElementById('darkModeToggle');
    const thumb = document.getElementById('darkModeThumb');
    if (toggle && thumb) {
      toggle.setAttribute('aria-checked', String(isDark));
      toggle.setAttribute('aria-label', isDark ? 'Aktifkan tema terang' : 'Aktifkan tema gelap');
      toggle.classList.toggle('bg-primary-600', isDark);
      toggle.classList.toggle('bg-slate-300', !isDark);
      thumb.classList.toggle('translate-x-5', isDark);
    }
    const status = document.getElementById('themeStatus');
    if (status) status.textContent = mode === 'system' ? `Ikuti sistem (${isDark ? 'gelap' : 'terang'})` : `Tema ${isDark ? 'gelap' : 'terang'}`;
  }

  // Mirror preferensi tema ke penyimpanan ringan (sinkron) supaya frame pertama
  // sudah memakai tema yang benar. Sumber kebenaran tetap database aplikasi.
  function persistThemePreference(mode) {
    try {
      localStorage.setItem(THEME_KEY, JSON.stringify(mode));
    } catch (error) {
      // localStorage penuh/terblokir: tema tetap berjalan di memori.
    }
    const preferences = window.Capacitor?.Plugins?.Preferences;
    if (preferences && typeof preferences.set === 'function') {
      try {
        // Dipakai native untuk warna window/splash/status bar sebelum WebView tampil.
        Promise.resolve(preferences.set({ key: 'kasku.theme.native.v1', value: mode })).catch(() => {});
      } catch (error) {
        // Gagal menulis mirror native tidak boleh menggagalkan aplikasi.
      }
    }
  }

  function syncNativeTheme(isDark) {
    const statusBar = window.Capacitor?.Plugins?.StatusBar;
    if (!statusBar) return;
    try {
      if (typeof statusBar.setStyle === 'function') {
        // DARK = ikon terang (bar gelap), LIGHT = ikon gelap (bar terang).
        Promise.resolve(statusBar.setStyle({ style: isDark ? 'DARK' : 'LIGHT' })).catch(() => {});
      }
      if (typeof statusBar.setBackgroundColor === 'function') {
        Promise.resolve(statusBar.setBackgroundColor({ color: isDark ? '#0f172a' : '#eef3fa' })).catch(() => {});
      }
    } catch (error) {
      logAppError('KasKu native status bar sync failed', error);
    }
  }

  async function toggleDarkMode() {
    const previousMode = themeMode;
    const nextMode = document.getElementById('app').classList.contains('dark-mode') ? 'light' : 'dark';
    applyTheme(nextMode);
    try {
      await window.KasKuStore.setSetting(THEME_KEY, nextMode);
    } catch (error) {
      console.error('KasKu theme preference could not be saved', error);
      applyTheme(previousMode);
      alert('Preferensi tema gagal disimpan.');
    }
  }

  async function updateAppVersionLabel() {
    const label = document.getElementById('appVersionLabel');
    if (!label) return;
    try {
      const app = window.Capacitor?.Plugins?.App;
      if (app && typeof app.getInfo === 'function') {
        const info = await app.getInfo();
        if (info && info.version) label.textContent = info.version;
      }
    } catch (error) {
      logAppError('KasKu app version lookup failed', error);
    }
  }

  async function initializeApp() {
    try {
      registerBackButtonHandler();
      updateAppVersionLabel();
      // Terapkan tema awal (mirror ringan) sebelum storage berat dibuka,
      // supaya tidak ada flash light pada cold start.
      const earlyTheme = window.__kaskuThemeMode;
      if (earlyTheme === 'light' || earlyTheme === 'dark' || earlyTheme === 'system') {
        applyTheme(earlyTheme);
      }
      await window.KasKuStore.ready;
      const savedTheme = await window.KasKuStore.getSetting(THEME_KEY);
      applyTheme(['light', 'dark', 'system'].includes(savedTheme) ? savedTheme : 'system');
      const savedPayday = Number(await window.KasKuStore.getSetting(PAYDAY_KEY));
      payday = Number.isInteger(savedPayday) && savedPayday >= 1 && savedPayday <= 31 ? savedPayday : 25;
      const savedPaydayMode = await window.KasKuStore.getSetting(PAYDAY_MODE_KEY);
      paydayMode = savedPaydayMode === 'weekly' ? 'weekly' : 'monthly';
      const savedBalanceVisible = await window.KasKuStore.getSetting(BALANCE_VISIBLE_KEY);
      balanceVisible = savedBalanceVisible !== 'hidden';
      updatePaydayStatus();
      const savedTotalBudget = Number(await window.KasKuStore.getSetting(TOTAL_BUDGET_KEY));
      totalBudget = Number.isFinite(savedTotalBudget) && savedTotalBudget > 0 ? Math.floor(savedTotalBudget) : 0;
      const savedAutoLock = Number(await window.KasKuStore.getSetting(AUTO_LOCK_KEY));
      autoLockMinutes = [-1, 0, 1, 5, 15].includes(savedAutoLock) ? savedAutoLock : 0;
      renderAutoLockOptions();
      await initBiometric();
      updateSecurityAvailability();
      const savedCategories = await window.KasKuStore.getSetting(CUSTOM_CATEGORIES_KEY);
      loadCustomCategories(savedCategories);
      await loadLastImportSnapshot();
      const savedLastUsedAccounts = await window.KasKuStore.getSetting(LAST_USED_ACCOUNTS_KEY);
      if (savedLastUsedAccounts && typeof savedLastUsedAccounts === 'object' &&
        !Array.isArray(savedLastUsedAccounts)) {
        lastUsedAccounts = {
          transaction: typeof savedLastUsedAccounts.transaction === 'string'
            ? savedLastUsedAccounts.transaction
            : '',
          transferFrom: typeof savedLastUsedAccounts.transferFrom === 'string'
            ? savedLastUsedAccounts.transferFrom
            : '',
          transferTo: typeof savedLastUsedAccounts.transferTo === 'string'
            ? savedLastUsedAccounts.transferTo
            : ''
        };
      }
      const initialAccount = getLastUsedTransactionAccount();
      if (initialAccount) showSelectedTransactionAccount(initialAccount);
      const profile = await window.KasKuSecurity.loadProfile();
      if (profile && profile.name) {
        userName = profile.name;
        document.getElementById('userNameDisplay').textContent = userName;
        document.getElementById('settingsName').textContent = userName;
        document.getElementById('inputName').value = userName;
        appReady = true;
        if (await window.KasKuSecurity.hasStoredPin()) {
          await requestAppUnlock();
        }
        hideBootOverlay();
        historyStack = [];
        navigate('dashboard', false);
        return;
      }
      appReady = true;
      hideBootOverlay();
      historyStack = [];
      navigate('onboard-name', false);
    } catch (error) {
      logAppError('KasKu initialization failed', error);
      setBootMessage('Penyimpanan lokal tidak dapat dibuka.');
      hideNativeSplash();
      alert('KasKu gagal membuka penyimpanan aman. Silakan tutup dan buka kembali aplikasi.');
    }
  }

  const sampleTx = [];
  const budgets = [];

  const accountLogoMap = {
    'krom': { bg:'#ffffff', src:'assets/logos/krom.svg' },
    'jago': { bg:'#ffffff', src:'assets/logos/jago.svg' },
    'seabank': { bg:'#ffffff', src:'assets/logos/seabank.svg' },
    'jenius': { bg:'#ffffff', src:'assets/logos/jenius.svg' },
    'superbank': { bg:'#ffffff', src:'assets/logos/superbank.svg' },
    'neobank': { bg:'#ffffff', src:'assets/logos/neobank.svg' },
    'neo': { bg:'#ffffff', src:'assets/logos/neobank.svg' },
    'allobank': { bg:'#ffffff', src:'assets/logos/allo.svg' },
    'blu': { bg:'#ffffff', src:'assets/logos/blu-bca.svg' },
    'bcadigital': { bg:'#ffffff', src:'assets/logos/bca-digital.svg' },
    'shopeepay': { bg:'#ffffff', src:'assets/logos/shopee-pay.svg' },
    'gopay': { bg:'#ffffff', src:'assets/logos/gopay.svg' },
    'ovo': { bg:'#ffffff', src:'assets/logos/ovo.svg' },
    'linkaja': { bg:'#ffffff', src:'assets/logos/linkaja.svg' },
    'danamon': { bg:'#ffffff', src:'assets/logos/danamon.svg' },
    'dana': { bg:'#ffffff', src:'assets/logos/dana.svg' },
    'jaklingko': { bg:'#ffffff', src:'assets/logos/jaklingko.svg' },
    'flazz': { bg:'#ffffff', src:'assets/logos/bca-flazz.svg' },
    'tapcash': { bg:'#ffffff', src:'assets/logos/bni-tapcash.svg' },
    'brizzi': { bg:'#ffffff', src:'assets/logos/bri-brizzi.svg' },
    'mandiriecash': { bg:'#ffffff', src:'assets/logos/mandiri-e-cash.svg' },
    'mandiriemoney': { bg:'#ffffff', src:'assets/logos/mandiri-e-money.svg' },
    'mandiri': { bg:'#ffffff', src:'assets/logos/mandiri.svg' },
    'cimb': { bg:'#ffffff', src:'assets/logos/cimb-niaga.svg' },
    'permata': { bg:'#ffffff', src:'assets/logos/permata.svg' },
    'maybank': { bg:'#ffffff', src:'assets/logos/maybank.svg' },
    'hsbc': { bg:'#ffffff', src:'assets/logos/hsbc.svg' },
    'bri': { bg:'#ffffff', src:'assets/logos/bri.svg' },
    'bca': { bg:'#ffffff', src:'assets/logos/bca.svg' },
    'bni': { bg:'#ffffff', src:'assets/logos/bni.svg' },
    'bibit': { bg:'#ffffff', src:'assets/logos/bibit.png' },
    'stockbit': { bg:'#ffffff', src:'assets/logos/stockbit.png' },
    'ajaib': { bg:'#ffffff', src:'assets/logos/ajaib.png' },
    'pluang': { bg:'#ffffff', src:'assets/logos/pluang.png' }
  };

  const accountTypeIcons = {
    'Cash': 'fa-money-bill-wave',
    'Bank': 'fa-building-columns',
    'Bank Digital': 'fa-mobile-screen-button',
    'E-Wallet': 'fa-wallet',
    'E-Money': 'fa-money-check-dollar',
    'Investasi': 'fa-chart-line'
  };

  // Ikon yang bisa dipilih saat membuat kategori baru. Semua tersedia di bundle
  // Font Awesome yang dipakai aplikasi (www/assets/css/fontawesome.css).
  const CATEGORY_ICON_CHOICES = [
    'fa-tag', 'fa-utensils', 'fa-shopping-bag', 'fa-car', 'fa-bus',
    'fa-home', 'fa-heart', 'fa-gift', 'fa-plane', 'fa-book',
    'fa-gamepad', 'fa-paw', 'fa-coins', 'fa-wallet', 'fa-briefcase',
    'fa-stethoscope', 'fa-dumbbell', 'fa-mug-hot', 'fa-laptop', 'fa-receipt'
  ];
  const DEFAULT_CATEGORY_ICON = 'fa-tag';

  const transactionCategories = {
    expense: [
      { name: 'Makanan & minuman', icon: 'fa-utensils', color: 'bg-orange-500', sub: ['Makan pagi', 'Makan siang', 'Makan malam', 'Jajan', 'Minuman'] },
      { name: 'Transportasi', icon: 'fa-bus', color: 'bg-blue-500', sub: ['Transportasi online', 'Bensin', 'Parkir', 'Tol'] },
      { name: 'Shopping', icon: 'fa-shopping-bag', color: 'bg-purple-500', sub: ['Belanja bulanan', 'Belanja online', 'Pakaian'] },
      { name: 'Tagihan & utilitas', icon: 'fa-bolt', color: 'bg-slate-500', sub: ['Listrik', 'Air', 'Telepon, HP & internet', 'Sewa'] },
      { name: 'Kesehatan', icon: 'fa-heart', color: 'bg-pink-500', sub: ['Obat', 'Dokter', 'Rumah sakit'] },
      { name: 'Keluarga', icon: 'fa-users', color: 'bg-rose-500', sub: ['Pasangan', 'Orang tua', 'Anak'] },
      { name: 'Kebutuhan rumah', icon: 'fa-home', color: 'bg-blue-500', sub: ['Laundry', 'Perlengkapan rumah'] },
      { name: 'Hiburan', icon: 'fa-gamepad', color: 'bg-indigo-500', sub: ['Film', 'Game', 'Hobi'] },
      { name: 'Donasi & hadiah', icon: 'fa-gift', color: 'bg-amber-500', sub: ['Donasi', 'Hadiah'] },
      { name: 'Pinjaman', icon: 'fa-hand-holding-dollar', color: 'bg-cyan-600', sub: ['Utang', 'Cicilan'] },
      { name: 'Pengeluaran Keuangan Lainnya', icon: 'fa-building-columns', color: 'bg-blue-600', sub: ['Biaya admin', 'Top up', 'Pajak'] },
      { name: 'Lainnya', icon: 'fa-ellipsis-h', color: 'bg-blue-500', sub: [] }
    ],
    income: [
      { name: 'Pemasukan', icon: 'fa-wallet', color: 'bg-blue-500', sub: ['Gaji', 'Bonus', 'Lembur', 'Refund', 'Hadiah'] },
      { name: 'Investasi', icon: 'fa-chart-line', color: 'bg-blue-500', sub: ['Dividen', 'Bunga', 'Penjualan aset'] },
      { name: 'Lainnya', icon: 'fa-ellipsis-h', color: 'bg-blue-500', sub: [] }
    ]
  };

  // Kunci stabil untuk kategori bawaan. Dipakai supaya override tetap cocok
  // walaupun nama kategorinya diubah pengguna (rename).
  function builtInCategoryKey(type, name) {
    return `builtin:${type}:${String(name).trim().toLowerCase()}`;
  }

  for (const type of ['expense', 'income']) {
    for (const category of transactionCategories[type]) {
      category.key = builtInCategoryKey(type, category.name);
    }
  }

  function loadCustomCategories(saved) {
    customCategories = [];
    if (!Array.isArray(saved)) return;
    for (const item of saved) {
      if (!item || !['expense', 'income'].includes(item.type) || typeof item.name !== 'string') continue;
      const name = item.name.trim();
      if (!name) continue;
      const type = item.type;
      const categories = transactionCategories[type];
      const sub = Array.isArray(item.sub)
        ? [...new Set(item.sub.filter(value => typeof value === 'string').map(value => value.trim()).filter(Boolean))]
        : [];
      const icon = CATEGORY_ICON_CHOICES.includes(item.icon) ? item.icon : DEFAULT_CATEGORY_ICON;
      // Data lama (sebelum ada key) tidak punya builtIn; isCustom lama dipakai
      // sebagai penentu. Ikon lama sengaja tidak dipakai untuk kategori bawaan
      // agar ikon bawaan tidak berubah menjadi fa-tag.
      const legacy = typeof item.key !== 'string' || !item.key;
      const builtIn = legacy ? item.isCustom !== true : item.builtIn === true;
      const key = legacy
        ? (builtIn ? builtInCategoryKey(type, name) : `custom:${name.toLowerCase()}`)
        : item.key;
      if (customCategories.some(category => category.key === key)) continue;
      const record = { key, type, name, sub, icon, builtIn, color: item.color || 'bg-slate-500' };
      customCategories.push(record);

      if (builtIn) {
        const target = categories.find(category => category.key === key) ||
          categories.find(category => category.name.toLowerCase() === name.toLowerCase());
        if (target) {
          target.name = name;
          target.sub = sub;
          if (!legacy) target.icon = icon;
          record.color = target.color || record.color;
          record.icon = target.icon;
        }
      } else {
        const target = categories.find(category => category.key === key);
        if (target) {
          target.name = name;
          target.sub = sub;
          target.icon = icon;
        } else {
          const entry = { name, icon, color: record.color, sub, key };
          const lainnyaIndex = categories.findIndex(category => category.name === 'Lainnya');
          if (lainnyaIndex >= 0) categories.splice(lainnyaIndex, 0, entry);
          else categories.push(entry);
        }
      }
    }
  }

  let paydayEditorMode = 'monthly';

  function updatePaydayStatus() {
    const status = document.getElementById('paydayStatus');
    if (!status) return;
    status.textContent = paydayMode === 'weekly'
      ? `Saat ini: mingguan · acuan tanggal ${payday}`
      : `Saat ini: tanggal ${payday}`;
  }

  function updatePaydayEditorMode() {
    const monthlyBtn = document.getElementById('paydayModeMonthly');
    const weeklyBtn = document.getElementById('paydayModeWeekly');
    const label = document.getElementById('paydayInputLabel');
    const hint = document.getElementById('paydayHint');
    if (monthlyBtn) monthlyBtn.classList.toggle('active', paydayEditorMode === 'monthly');
    if (weeklyBtn) weeklyBtn.classList.toggle('active', paydayEditorMode === 'weekly');
    if (label) label.textContent = paydayEditorMode === 'weekly'
      ? 'Tanggal acuan setiap bulan' : 'Tanggal setiap bulan';
    if (hint) hint.textContent = paydayEditorMode === 'weekly'
      ? 'Periode 7 hari dihitung mundur dari tanggal acuan. Data mingguan terpisah dari data bulanan.'
      : 'Jika bulan lebih pendek, tanggal otomatis menyesuaikan ke hari terakhir.';
  }

  function setPaydayMode(mode) {
    if (mode !== 'monthly' && mode !== 'weekly') return;
    paydayEditorMode = mode;
    updatePaydayEditorMode();
  }

  function closeSettingsModal(event, id) {
    if (!event || event.target.id === id) document.getElementById(id).classList.remove('show');
  }

  function openProfileEditor() {
    document.getElementById('profileNameInput').value = userName;
    document.getElementById('profileEditorModal').classList.add('show');
  }

  async function saveProfileChanges() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const name = document.getElementById('profileNameInput').value.trim();
      if (!name) {
        alert('Nama profil tidak boleh kosong.');
        return;
      }
      try {
        await window.KasKuSecurity.saveProfile({ name });
        userName = name;
        document.getElementById('settingsName').textContent = name;
        document.getElementById('userNameDisplay').textContent = name;
        closeSettingsModal(null, 'profileEditorModal');
      } catch (error) {
        console.error('KasKu profile could not be saved', error);
        alert('Profil gagal disimpan. Coba lagi.');
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  function openPaydayEditor() {
    document.getElementById('paydayInput').value = String(payday);
    paydayEditorMode = paydayMode;
    updatePaydayEditorMode();
    document.getElementById('paydayEditorModal').classList.add('show');
  }

  async function savePayday() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const nextPayday = Number(document.getElementById('paydayInput').value);
      if (!Number.isInteger(nextPayday) || nextPayday < 1 || nextPayday > 31) {
        alert('Tanggal gajian harus antara 1 dan 31.');
        return;
      }
      const previousPayday = payday;
      const previousMode = paydayMode;
      payday = nextPayday;
      paydayMode = paydayEditorMode;
      try {
        await window.KasKuStore.setSetting(PAYDAY_KEY, payday);
        await window.KasKuStore.setSetting(PAYDAY_MODE_KEY, paydayMode);
        updatePaydayStatus();
        if (window.renderAllViewsSafe) window.renderAllViewsSafe(); else renderDashboard();
        closeSettingsModal(null, 'paydayEditorModal');
      } catch (error) {
        payday = previousPayday;
        paydayMode = previousMode;
        console.error('KasKu payday could not be saved', error);
        alert('Tanggal gajian gagal disimpan.');
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  function openOptionPicker(title, options, selectedValue, onSelect) {
    document.getElementById('optionPickerTitle').textContent = title;
    const list = document.getElementById('optionPickerList');
    list.replaceChildren();
    for (const option of options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'option-picker-item';
      button.setAttribute('role', 'option');
      const isSelected = option.value === selectedValue;
      button.setAttribute('aria-selected', String(isSelected));
      if (isSelected) button.classList.add('selected');
      const label = document.createElement('span');
      label.className = 'text-sm font-medium';
      label.textContent = option.label;
      button.append(label);
      if (isSelected) {
        const check = document.createElement('i');
        check.className = 'fas fa-check text-xs';
        check.setAttribute('aria-hidden', 'true');
        button.append(check);
      }
      button.addEventListener('click', () => {
        closeOptionPicker();
        onSelect(option.value);
      });
      list.append(button);
    }
    document.getElementById('optionPickerModal').classList.add('show');
  }

  function closeOptionPicker(event) {
    if (event && event.target !== event.currentTarget) return;
    document.getElementById('optionPickerModal').classList.remove('show');
  }

  function openCategoryManager() {
    setCategoryManagerType('expense');
    renderCustomCategories();
    document.getElementById('categoryManagerModal').classList.add('show');
  }

  function renderCategoryIconPicker() {
    const input = document.getElementById('customCategoryIcon');
    const preview = document.getElementById('customCategoryIconPreview');
    const container = document.getElementById('customCategoryIconOptions');
    const button = document.getElementById('customCategoryIconButton');
    if (!input || !preview || !container || !button) return;
    const selected = CATEGORY_ICON_CHOICES.includes(input.value) ? input.value : DEFAULT_CATEGORY_ICON;
    input.value = selected;
    preview.className = `fas ${selected}`;
    container.replaceChildren();
    for (const icon of CATEGORY_ICON_CHOICES) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = `date-chip${icon === selected ? ' active' : ''}`;
      option.dataset.icon = icon;
      option.setAttribute('aria-label', icon.replace('fa-', ''));
      option.setAttribute('aria-pressed', String(icon === selected));
      const glyph = document.createElement('i');
      glyph.className = `fas ${icon}`;
      option.append(glyph);
      option.addEventListener('click', () => selectCategoryIcon(icon));
      container.append(option);
    }
    container.style.display = 'none';
    button.setAttribute('aria-expanded', 'false');
    button.onclick = () => {
      const open = container.style.display === 'none';
      container.style.display = open ? 'flex' : 'none';
      button.setAttribute('aria-expanded', String(open));
    };
  }

  function selectCategoryIcon(icon) {
    if (!CATEGORY_ICON_CHOICES.includes(icon)) return;
    document.getElementById('customCategoryIcon').value = icon;
    document.getElementById('customCategoryIconPreview').className = `fas ${icon}`;
    document.querySelectorAll('#customCategoryIconOptions .date-chip').forEach(option => {
      const active = option.dataset.icon === icon;
      option.classList.toggle('active', active);
      option.setAttribute('aria-pressed', String(active));
    });
    document.getElementById('customCategoryIconOptions').style.display = 'none';
    document.getElementById('customCategoryIconButton').setAttribute('aria-expanded', 'false');
  }

  function isBuiltInCategory(category) {
    return String(category?.key || '').startsWith('builtin:');
  }

  function matchesCategoryName(left, right) {
    return budgetCategoryKey(left) === budgetCategoryKey(right);
  }

  function setCategoryManagerType(type) {
    if (!['expense', 'income'].includes(type)) return;
    document.getElementById('customCategoryType').value = type;
    document.querySelectorAll('.category-type-btn').forEach(button => {
      const active = button.dataset.type === type;
      button.className = active
        ? `category-type-btn flex-1 py-2.5 rounded-lg text-sm font-semibold bg-white shadow ${type === 'income' ? 'text-emerald-600' : 'text-red-500'}`
        : 'category-type-btn flex-1 py-2.5 rounded-lg text-sm font-medium text-slate-500';
    });
    resetCategoryForm();
  }

  function renderCategoryManagerOptions() {
    const type = document.getElementById('customCategoryType').value;
    const container = document.getElementById('existingCategoryChips');
    const categories = transactionCategories[type] || [];
    const input = document.getElementById('existingCategoryInput');
    if (input.value && !categories.some(category => category.name === input.value)) input.value = '';
    container.replaceChildren();
    for (const category of categories) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'date-chip';
      chip.dataset.category = category.name;
      chip.dataset.key = category.key || '';
      chip.textContent = category.name;
      chip.addEventListener('click', () => selectCategoryManagerCategory(category.name));
      container.append(chip);
    }
    syncCategoryManagerChips();
  }

  function syncCategoryManagerChips() {
    const selected = document.getElementById('existingCategoryInput').value;
    document.querySelectorAll('#existingCategoryChips .date-chip').forEach(chip => {
      const active = chip.dataset.category === selected;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
  }

  function selectCategoryManagerCategory(name) {
    document.activeElement?.blur?.();
    const type = document.getElementById('customCategoryType').value;
    const category = (transactionCategories[type] || []).find(item => item.name === name);
    if (!category) return;
    document.getElementById('existingCategoryInput').value = category.name;
    document.getElementById('categoryEditKey').value = category.key || '';
    document.getElementById('customCategoryName').value = category.name;
    const icon = CATEGORY_ICON_CHOICES.includes(category.icon) ? category.icon : DEFAULT_CATEGORY_ICON;
    document.getElementById('customCategoryIcon').value = icon;
    document.getElementById('newCategorySubInput').value = '';
    const banner = document.getElementById('categoryEditBanner');
    if (banner) {
      document.getElementById('categoryEditBannerText').textContent = `Mengubah kategori "${category.name}"`;
      banner.style.display = 'flex';
    }
    const label = document.getElementById('customCategoryNameLabel');
    if (label) label.textContent = 'Nama kategori';
    const saveButton = document.getElementById('saveCategoryButton');
    if (saveButton) saveButton.textContent = 'Simpan Perubahan';
    syncCategoryManagerChips();
    renderCategoryIconPicker();
    renderCategorySubEditor(category.sub || []);
    updateSelectedCategorySubcategories();
  }

  function resetCategoryForm() {
    document.getElementById('existingCategoryInput').value = '';
    document.getElementById('categoryEditKey').value = '';
    document.getElementById('customCategoryName').value = '';
    document.getElementById('customCategoryIcon').value = DEFAULT_CATEGORY_ICON;
    document.getElementById('newCategorySubInput').value = '';
    const banner = document.getElementById('categoryEditBanner');
    if (banner) banner.style.display = 'none';
    const label = document.getElementById('customCategoryNameLabel');
    if (label) label.textContent = 'Nama kategori baru';
    const saveButton = document.getElementById('saveCategoryButton');
    if (saveButton) saveButton.textContent = 'Simpan Kategori';
    renderCategoryManagerOptions();
    renderCategoryIconPicker();
    renderCategorySubEditor([]);
    updateSelectedCategorySubcategories();
  }

  function updateSelectedCategorySubcategories() {
    const type = document.getElementById('customCategoryType').value;
    const name = document.getElementById('existingCategoryInput').value;
    const category = transactionCategories[type]?.find(item => item.name === name);
    document.getElementById('existingCategorySubcategories').textContent = category?.sub.length
      ? `Sub kategori tersedia: ${category.sub.join(', ')}`
      : 'Belum ada sub kategori.';
  }

  function appendCategorySubRow(value) {
    const container = document.getElementById('categorySubEditor');
    if (!container) return;
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2 sub-editor-row';
    row.dataset.original = value;
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 40;
    input.value = value;
    input.placeholder = 'Nama sub kategori';
    input.className = 'sub-editor-input flex-1 min-w-0 rounded-xl border border-slate-200 px-4 py-2.5';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-red-600 px-2 py-1 text-sm font-semibold';
    remove.textContent = 'Hapus';
    remove.addEventListener('click', () => row.remove());
    row.append(input, remove);
    container.append(row);
  }

  function renderCategorySubEditor(subs) {
    const container = document.getElementById('categorySubEditor');
    if (!container) return;
    container.replaceChildren();
    for (const sub of (Array.isArray(subs) ? subs : [])) appendCategorySubRow(sub);
  }

  function addEditorSubcategory() {
    document.activeElement?.blur?.();
    const input = document.getElementById('newCategorySubInput');
    const value = input.value.trim();
    if (!value) return;
    appendCategorySubRow(value);
    input.value = '';
  }

  function collectEditorSubs() {
    const rows = document.querySelectorAll('#categorySubEditor .sub-editor-row');
    const subs = [];
    const renames = {};
    rows.forEach(row => {
      const field = row.querySelector('.sub-editor-input');
      const value = (field?.value || '').trim();
      if (!value) return;
      subs.push(value);
      const original = row.dataset.original || '';
      if (original && original !== value) renames[original] = value;
    });
    const extra = document.getElementById('newCategorySubInput')?.value.trim() || '';
    if (extra) subs.push(extra);
    return { subs: [...new Set(subs)], renames };
  }

  function renderCustomCategories() {
    const list = document.getElementById('customCategoryList');
    list.replaceChildren();
    const userCategories = customCategories.filter(category => category.builtIn === false);
    if (!userCategories.length) {
      const empty = document.createElement('p');
      empty.className = 'text-sm text-slate-500';
      empty.textContent = 'Belum ada kategori buatan.';
      list.append(empty);
      return;
    }
    for (const category of userCategories) {
      const row = document.createElement('div');
      row.className = 'card p-3 flex items-center gap-3';
      const glyph = document.createElement('i');
      glyph.className = `fas ${category.icon || DEFAULT_CATEGORY_ICON} text-slate-500 shrink-0`;
      const details = document.createElement('div');
      details.className = 'flex-1 min-w-0';
      const title = document.createElement('p');
      title.className = 'font-medium text-slate-800 text-sm';
      title.textContent = category.name;
      const description = document.createElement('p');
      description.className = 'text-xs text-slate-500';
      description.textContent = `${category.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}${category.sub.length ? ` · ${category.sub.join(', ')}` : ''}`;
      details.append(title, description);
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'text-primary-700 px-2 py-1 text-sm font-semibold';
      edit.textContent = 'Ubah';
      edit.addEventListener('click', () => {
        if (document.getElementById('customCategoryType').value !== category.type) {
          setCategoryManagerType(category.type);
        }
        selectCategoryManagerCategory(category.name);
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'text-red-600 px-2 py-1 text-sm font-semibold';
      remove.textContent = 'Hapus';
      remove.addEventListener('click', () => removeCustomCategory(category));
      row.append(glyph, details, edit, remove);
      list.append(row);
    }
  }

  async function saveCustomCategory() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const type = document.getElementById('customCategoryType').value;
      if (!['expense', 'income'].includes(type)) {
        alert('Pilih jenis transaksi.');
        return;
      }
      const chosenIcon = document.getElementById('customCategoryIcon').value;
      const icon = CATEGORY_ICON_CHOICES.includes(chosenIcon) ? chosenIcon : DEFAULT_CATEGORY_ICON;
      const name = document.getElementById('customCategoryName').value.trim();
      const editKey = document.getElementById('categoryEditKey').value.trim();
      const { subs, renames } = collectEditorSubs();
      if (!name) {
        alert('Nama kategori wajib diisi.');
        return;
      }
      const categories = transactionCategories[type];
      const editing = editKey ? categories.find(category => category.key === editKey) : null;
      const clash = categories.find(category => category !== editing && matchesCategoryName(category.name, name));
      if (clash) {
        alert(editing
          ? 'Nama kategori sudah dipakai kategori lain.'
          : 'Kategori tersebut sudah ada. Pilih kategori itu untuk mengubahnya.');
        return;
      }
      if (editing) await applyCategoryEdit(type, editing, name, subs, renames, icon);
      else await addNewCategory(type, name, subs, icon);
      resetCategoryForm();
      renderCustomCategories();
    } catch (error) {
      console.error('KasKu category could not be saved', error);
      alert(error.message || 'Kategori gagal disimpan.');
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  async function addNewCategory(type, name, subs, icon) {
    const key = `custom:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}`;
    const record = { key, type, name, sub: subs, icon, builtIn: false, color: 'bg-slate-500' };
    const nextOverrides = [...customCategories, record];
    await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, nextOverrides);
    customCategories = nextOverrides;
    const categories = transactionCategories[type];
    const entry = { name, icon, color: record.color, sub: subs, key };
    const lainnyaIndex = categories.findIndex(category => category.name === 'Lainnya');
    if (lainnyaIndex >= 0) categories.splice(lainnyaIndex, 0, entry);
    else categories.push(entry);
  }

  async function applyCategoryEdit(type, category, newName, newSubs, renames, icon) {
    const oldName = category.name;
    const oldSub = [...(category.sub || [])];
    const oldIcon = category.icon;
    const oldKey = category.key;
    const builtIn = isBuiltInCategory(category);
    const previousOverrides = customCategories.slice();
    const renamedSub = value => Object.prototype.hasOwnProperty.call(
      renames, String(value || '').trim()
    );
    const affectedTx = sampleTx.map((tx, index) => ({ index, category: tx.category, sub: tx.sub }))
      .filter(item => matchesCategoryName(item.category, oldName) || renamedSub(item.sub));
    const affectedBudgets = budgets.map((budget, index) => ({ index, category: budget.category, sub: budget.sub }))
      .filter(item => matchesCategoryName(item.category, oldName) || renamedSub(item.sub));
    const record = {
      key: oldKey, type, name: newName, sub: newSubs, icon,
      builtIn, color: category.color || 'bg-slate-500'
    };
    const nextOverrides = [
      ...customCategories.filter(item => item.key !== oldKey && !(!item.key && matchesCategoryName(item.name, oldName))),
      record
    ];
    try {
      await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, nextOverrides);
      customCategories = nextOverrides;
      for (const tx of sampleTx) {
        if (matchesCategoryName(tx.category, oldName)) tx.category = newName;
        const sub = String(tx.sub || '').trim();
        if (renamedSub(sub)) tx.sub = renames[sub];
      }
      for (const budget of budgets) {
        if (matchesCategoryName(budget.category, oldName)) budget.category = newName;
        const sub = String(budget.sub || '').trim();
        if (renamedSub(sub)) budget.sub = renames[sub];
      }
      category.name = newName;
      category.sub = newSubs;
      category.icon = icon;
      if (!await window.persistAndRender()) throw new Error('Data gagal disimpan.');
    } catch (error) {
      for (const item of affectedTx) {
        sampleTx[item.index].category = item.category;
        sampleTx[item.index].sub = item.sub;
      }
      for (const item of affectedBudgets) {
        budgets[item.index].category = item.category;
        budgets[item.index].sub = item.sub;
      }
      category.name = oldName;
      category.sub = oldSub;
      category.icon = oldIcon;
      customCategories = previousOverrides;
      try {
        await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, previousOverrides);
      } catch (restoreError) {
        console.error('KasKu category rollback could not be persisted', restoreError);
      }
      throw error;
    }
  }

  async function removeCustomCategory(category) {
    const inUse = sampleTx.some(tx => matchesCategoryName(tx.category, category.name)) ||
      budgets.some(budget => matchesCategoryName(budget.category, category.name));
    if (inUse) {
      alert('Kategori ini masih dipakai transaksi atau budget dan tidak dapat dihapus.');
      return;
    }
    if (!await showAppConfirm(`Hapus kategori "${category.name}"?`, {
      title: 'Hapus kategori',
      confirmText: 'Hapus',
      destructive: true
    })) return;
    const nextCategories = customCategories.filter(item => item.key !== category.key);
    try {
      await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, nextCategories);
      customCategories = nextCategories;
      transactionCategories[category.type] = transactionCategories[category.type]
        .filter(item => item.key !== category.key);
      renderCustomCategories();
    } catch (error) {
      console.error('KasKu custom category could not be removed', error);
      alert('Kategori gagal dihapus.');
    }
  }

  function openChangePinModal() {
    if (!isAndroidApp()) {
      alert('Ubah PIN hanya bisa digunakan di aplikasi Android.');
      return;
    }
    ['currentPinInput', 'newPinInput', 'confirmNewPinInput'].forEach(id => {
      document.getElementById(id).value = '';
    });
    document.getElementById('changePinModal').classList.add('show');
  }

  async function saveChangedPin() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const currentPin = document.getElementById('currentPinInput').value;
      const newPin = document.getElementById('newPinInput').value;
      const confirmation = document.getElementById('confirmNewPinInput').value;
      if (!/^\d{4}$/.test(currentPin) || !/^\d{4}$/.test(newPin)) {
        alert('PIN saat ini dan PIN baru harus terdiri dari 4 angka.');
        return;
      }
      if (newPin !== confirmation) {
        alert('Konfirmasi PIN baru tidak sama.');
        return;
      }
      try {
        if (!await window.KasKuSecurity.verifyPin(currentPin)) {
          alert('PIN saat ini salah.');
          return;
        }
        await window.KasKuSecurity.savePin(newPin);
        closeSettingsModal(null, 'changePinModal');
        alert('PIN berhasil diubah.');
      } catch (error) {
        console.error('KasKu PIN could not be changed', error);
        alert(error.message || 'PIN gagal diubah.');
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  async function saveAutoLock(button) {
    const __busyBtn = window.getActionButton ? window.getActionButton(button) : (button || null);
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const nextValue = Number(button?.dataset?.autolock);
      if (![-1, 0, 1, 5, 15].includes(nextValue)) {
        alert('Pilihan auto-lock tidak valid.');
        return;
      }
      const previousValue = autoLockMinutes;
      autoLockMinutes = nextValue;
      renderAutoLockOptions();
      try {
        await window.KasKuStore.setSetting(AUTO_LOCK_KEY, autoLockMinutes);
      } catch (error) {
        autoLockMinutes = previousValue;
        renderAutoLockOptions();
        console.error('KasKu auto-lock preference could not be saved', error);
        alert('Pengaturan auto-lock gagal disimpan.');
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  function renderAutoLockOptions() {
    document.querySelectorAll('#autoLockOptions .autolock-option').forEach(option => {
      const active = Number(option.dataset.autolock) === autoLockMinutes;
      option.classList.toggle('selected', active);
      option.setAttribute('aria-checked', String(active));
    });
  }

  async function initBiometric() {
    try {
      const adapter = window.KasKuBiometric;
      const saved = await window.KasKuStore.getSetting(BIOMETRIC_KEY);
      biometricEnabled = saved === true;
      if (!adapter) {
        biometricAvailable = false;
        biometricEnabled = false;
      } else {
        const status = await adapter.check();
        biometricAvailable = Boolean(status.isAvailable);
        if (biometricEnabled && !biometricAvailable) {
          biometricEnabled = false;
          await window.KasKuStore.setSetting(BIOMETRIC_KEY, false);
        }
      }
    } catch (error) {
      logAppError('KasKu biometric initialization failed', error);
      biometricAvailable = false;
    }
    refreshBiometricState();
  }

  function refreshBiometricState() {
    const unlockButton = document.getElementById('appLockBiometric');
    if (unlockButton) {
      const unlockAvailable = biometricEnabled && biometricAvailable;
      unlockButton.hidden = false;
      unlockButton.disabled = !unlockAvailable;
      unlockButton.setAttribute('aria-hidden', unlockAvailable ? 'false' : 'true');
      unlockButton.classList.toggle('app-lock-key-biometric-off', !unlockAvailable);
    }
    const toggle = document.getElementById('biometricToggle');
    const thumb = document.getElementById('biometricThumb');
    const status = document.getElementById('biometricAvailability');
    if (toggle) {
      toggle.setAttribute('aria-checked', biometricEnabled ? 'true' : 'false');
      toggle.classList.toggle('bg-primary-600', biometricEnabled);
      toggle.classList.toggle('bg-slate-300', !biometricEnabled);
      toggle.disabled = !biometricAvailable && !biometricEnabled;
      toggle.setAttribute('aria-disabled', toggle.disabled ? 'true' : 'false');
    }
    if (thumb) thumb.classList.toggle('translate-x-5', biometricEnabled);
    if (status) {
      if (!biometricAvailable) {
        status.textContent = isAndroidApp()
          ? 'Tidak tersedia di perangkat ini'
          : 'Tidak tersedia di browser ini';
      } else {
        status.textContent = biometricEnabled
          ? 'Aktif — buka dengan sidik jari / wajah'
          : 'Nonaktif — tap untuk mengaktifkan';
      }
    }
  }

  async function toggleBiometricUnlock() {
    const adapter = window.KasKuBiometric;
    if (!adapter) return;
    if (!biometricEnabled) {
      if (!await window.KasKuSecurity.hasStoredPin()) {
        alert('Aktifkan PIN terlebih dahulu sebelum mengaktifkan biometrik.');
        return;
      }
      if (!biometricAvailable) {
        const status = await adapter.check();
        biometricAvailable = Boolean(status.isAvailable);
        if (!biometricAvailable) {
          alert('Biometrik belum tersedia atau belum terdaftar di perangkat ini.');
          refreshBiometricState();
          return;
        }
      }
      const result = await adapter.authenticate({
        reason: 'Aktifkan buka KasKu dengan biometrik',
        cancelTitle: 'Batal',
        allowDeviceCredential: false
      });
      if (!result.ok) {
        if (!['userCancel', 'appCancel', 'systemCancel'].includes(result.code)) {
          alert('Biometrik gagal diverifikasi. Coba lagi.');
        }
        return;
      }
      biometricEnabled = true;
    } else {
      biometricEnabled = false;
    }
    try {
      await window.KasKuStore.setSetting(BIOMETRIC_KEY, biometricEnabled);
    } catch (error) {
      biometricEnabled = !biometricEnabled;
      logAppError('KasKu biometric preference could not be saved', error);
      alert('Pengaturan biometrik gagal disimpan.');
    }
    refreshBiometricState();
  }

  async function promptBiometricUnlock() {
    if (!isAppLocked() || appLockBusy) return;
    const adapter = window.KasKuBiometric;
    if (!adapter || !biometricEnabled || !biometricAvailable) return;
    const errorLabel = document.getElementById('appLockError');
    appLockBusy = true;
    try {
      const result = await adapter.authenticate({
        reason: 'Buka KasKu',
        cancelTitle: 'Gunakan PIN',
        allowDeviceCredential: false,
        androidTitle: 'Buka KasKu',
        androidSubtitle: 'Verifikasi sidik jari atau wajah Anda'
      });
      if (result.ok) {
        completeAppUnlock();
        return;
      }
      if (!['userCancel', 'appCancel', 'systemCancel', 'userFallback'].includes(result.code)) {
        errorLabel.textContent = 'Verifikasi biometrik gagal. Masukkan PIN.';
      }
    } catch (error) {
      logAppError('KasKu biometric unlock failed', error);
    } finally {
      appLockBusy = false;
    }
  }

  function scheduleBiometricAutoPrompt() {
    if (biometricPromptShown || !biometricEnabled || !biometricAvailable || !window.KasKuBiometric) return;
    biometricPromptShown = true;
    window.setTimeout(() => { promptBiometricUnlock(); }, 250);
  }

  function isAndroidApp() {
    return window.Capacitor?.getPlatform?.() === 'android';
  }

  function updateSecurityAvailability() {
    const pinStatus = document.getElementById('pinAvailability');
    if (pinStatus) pinStatus.textContent = isAndroidApp() ? 'PIN 4 digit aktif' : 'Ubah PIN hanya di aplikasi Android';
    refreshBiometricState();
  }

  let appLockPromise = null;
  let appLockResolver = null;
  let appLockBusy = false;

  function isAppLocked() {
    const overlay = document.getElementById('appLockOverlay');
    return Boolean(overlay) && overlay.hidden === false;
  }

  function updateAppLockDots() {
    const input = document.getElementById('appLockPinInput');
    const value = input ? input.value.replace(/\D/g, '').slice(0, 4) : '';
    document.querySelectorAll('#appLockDots .app-lock-dot').forEach((dot, index) => {
      dot.classList.toggle('filled', index < value.length);
    });
  }

  function focusAppLockInput() {
    document.getElementById('appLockPinInput')?.focus({ preventScroll: true });
  }

  function pressLockKey(key) {
    if (!isAppLocked() || appLockBusy) return;
    const input = document.getElementById('appLockPinInput');
    if (!input) return;
    const value = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = key === 'back' ? value.slice(0, -1) : `${value}${key}`.slice(0, 4);
    document.getElementById('appLockError').textContent = '';
    updateAppLockDots();
    if (input.value.length === 4) unlockApplication();
  }

  function requestAppUnlock() {
    hideBootOverlay();
    if (!appLockPromise) {
      appLockPromise = new Promise(resolve => { appLockResolver = resolve; });
    }
    if (!isAppLocked()) {
      const input = document.getElementById('appLockPinInput');
      input.value = '';
      document.getElementById('appLockError').textContent = '';
      updateAppLockDots();
      document.getElementById('app').classList.add('app-locked');
      document.getElementById('appLockOverlay').hidden = false;
      refreshBiometricState();
      scheduleBiometricAutoPrompt();
    }
    return appLockPromise;
  }

  function completeAppUnlock() {
    const resolver = appLockResolver;
    appLockResolver = null;
    appLockPromise = null;
    document.getElementById('appLockOverlay').hidden = true;
    document.getElementById('app').classList.remove('app-locked');
    document.getElementById('appLockPinInput').value = '';
    document.getElementById('appLockError').textContent = '';
    updateAppLockDots();
    biometricPromptShown = false;
    backgroundedAt = 0;
    if (resolver) resolver(true);
  }

  async function unlockApplication(event) {
    if (event?.preventDefault) event.preventDefault();
    if (appLockBusy || !isAppLocked()) return;
    const input = document.getElementById('appLockPinInput');
    const errorLabel = document.getElementById('appLockError');
    const candidate = input.value.replace(/\D/g, '').slice(0, 4);
    if (!/^\d{4}$/.test(candidate)) {
      input.value = candidate;
      updateAppLockDots();
      errorLabel.textContent = 'Masukkan PIN 4 digit.';
      return;
    }
    appLockBusy = true;
    try {
      if (!await window.KasKuSecurity.verifyPin(candidate)) {
        input.value = '';
        updateAppLockDots();
        errorLabel.textContent = 'PIN salah. Coba lagi.';
        return;
      }
      completeAppUnlock();
    } catch (error) {
      logAppError('KasKu PIN verification failed', error);
      input.value = '';
      updateAppLockDots();
      errorLabel.textContent = error.message || 'PIN tidak dapat diverifikasi.';
    } finally {
      appLockBusy = false;
    }
  }

  async function lockApplication() {
    if (!appReady || document.hidden || isAppLocked()) return;
    try {
      if (!await window.KasKuSecurity.hasStoredPin()) return;
      requestAppUnlock();
    } catch (error) {
      logAppError('KasKu could not lock the app', error);
      alert('KasKu gagal mengaktifkan kunci aplikasi.');
    }
  }

  document.getElementById('appLockPinInput')?.addEventListener('input', event => {
    const input = event.target;
    const digits = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = digits;
    document.getElementById('appLockError').textContent = '';
    updateAppLockDots();
    if (digits.length === 4) unlockApplication();
  });

  document.getElementById('appLockPinInput')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      unlockApplication(event);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      backgroundedAt = Date.now();
      return;
    }
    if (!backgroundedAt || autoLockMinutes === -1) return;
    const elapsed = Date.now() - backgroundedAt;
    backgroundedAt = 0;
    if (autoLockMinutes === 0 || elapsed >= autoLockMinutes * 60000) lockApplication();
  });

  function inferAccountType(name) {
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (/bibit|stockbit|ajaib|pluang|invest|rdn/.test(key)) return 'Investasi';
    if (/flazz|brizzi|tapcash|jaklingko|emoney|ecash|etoll/.test(key)) return 'E-Money';
    if (/gopay|ovo|dana(?!mon)|shopeepay|linkaja|ewallet|dompetdigital/.test(key)) return 'E-Wallet';
    if (/krom|jago|seabank|jenius|blu|bca.?digital|neo|allobank|allo|superbank|bankdigital/.test(key)) return 'Bank Digital';
    if (/bca|bri|bni|mandiri|cimb|permata|danamon|maybank|hsbc|bank/.test(key)) return 'Bank';
    if (/cash|tunai/.test(key)) return 'Cash';
    return null;
  }

  function detectLogo(name, type) {
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const k in accountLogoMap) {
      if (k === 'dana' && key.includes('danamon')) continue;
      if (k === 'bca' && key.includes('bcadigital')) continue;
      if (key.includes(k)) return accountLogoMap[k];
    }
    const accountType = type || inferAccountType(name) || 'Bank';
    const backgrounds = {
      Cash: '#3b82f6',
      Bank: '#64748b',
      'Bank Digital': '#1d4ed8',
      'E-Wallet': '#2563eb',
      'E-Money': '#d97706',
      Investasi: '#7c3aed'
    };
    return {
      bg: backgrounds[accountType] || '#64748b',
      icon: accountTypeIcons[accountType] || 'fa-wallet'
    };
  }

  function renderAccountIcon(element, name, type) {
    if (!element) return;
    const logo = detectLogo(name, type);
    element.style.background = logo.bg;
    element.replaceChildren();
    if (logo.src) {
      const image = document.createElement('img');
      image.src = logo.src;
      image.alt = '';
      image.className = 'account-logo-image';
      element.append(image);
    } else {
      const icon = document.createElement('i');
      icon.className = `fas ${logo.icon}`;
      element.append(icon);
    }
  }

  function categoryDefinition(type, category) {
    const categories = transactionCategories[type] || [];
    return categories.find(item => item.name.toLowerCase() === String(category || '').toLowerCase());
  }

  // Ikon kategori yang sama dengan yang dipakai form transaksi dan Budget.
  // Kategori tanpa definisi memakai ikon default, bukan ikon berdasarkan urutan.
  function categoryIconName(category, type = 'expense') {
    return categoryDefinition(type, category)?.icon || 'fa-tag';
  }

  function updateSubcategoryOptions(category, selected = '', inputId = 'txSubCat') {
    const categoryDefinition = Object.values(transactionCategories)
      .flat()
      .find(item => item.name.toLowerCase() === String(category || '').toLowerCase());
    const input = document.getElementById(inputId);
    const container = document.getElementById(`${inputId}Chips`);
    if (!input || !container) return;
    const options = categoryDefinition ? categoryDefinition.sub : [];
    const chosen = options.includes(selected) ? selected : '';
    input.value = chosen;
    if (!options.length) {
      container.innerHTML = '<p class="text-xs text-slate-400">Tidak ada sub kategori untuk kategori ini.</p>';
      return;
    }
    container.innerHTML = options.map(value => `
      <button type="button" class="date-chip${value === chosen ? ' active' : ''}" data-sub="${escapeHTML(value)}"
        aria-pressed="${value === chosen}" onclick="selectSubcatChip(this, '${inputId}')">${escapeHTML(value)}</button>`).join('');
  }

  function selectSubcatChip(chip, inputId = 'txSubCat') {
    const input = document.getElementById(inputId);
    const container = document.getElementById(`${inputId}Chips`);
    if (!input || !container) return;
    const wasActive = chip.classList.contains('active');
    container.querySelectorAll('.date-chip').forEach(item => {
      item.classList.remove('active');
      item.setAttribute('aria-pressed', 'false');
    });
    if (wasActive) {
      input.value = '';
      return;
    }
    chip.classList.add('active');
    chip.setAttribute('aria-pressed', 'true');
    input.value = chip.dataset.sub || '';
  }

  function renderCategoryGrid(type, selected) {
    const categories = [...(transactionCategories[type] || transactionCategories.expense)];
    // "Lainnya" selalu posisi akhir, walaupun kategori custom ditambahkan di tengah.
    categories.sort((a, b) => (a.name === 'Lainnya' ? 1 : 0) - (b.name === 'Lainnya' ? 1 : 0));
    const selectedCategory = categories.some(item => item.name === selected) ? selected : categories[0].name;
    document.getElementById('categoryGrid').innerHTML = categories.map(category => `
      <button type="button" class="cat-btn${category.name === selectedCategory ? ' selected' : ''}"
        data-cat="${escapeHTML(category.name)}" onclick="selectCat(this)">
        <span class="cat-icon ${category.color}"><i class="fas ${category.icon}"></i></span>
        <span>${escapeHTML(category.name)}</span>
      </button>`).join('');
    updateSubcategoryOptions(selectedCategory);
  }

  const accounts = [];

  function renderScreenContent(screen) {
    if (screen === 'dashboard') renderDashboard();
    else if (screen === 'transactions') renderTransactions();
    else if (screen === 'budget') renderBudgets();
    else if (screen === 'reports') renderReports();
    else if (screen === 'report-detail') renderReportDetail();
    else if (screen === 'accounts') renderAccounts();
    else if (screen === 'import') renderImportPreview();
    else if (screen === 'add') {
      if (transactionFormMode === 'edit') renderEditForm();
      else {
        // Form Catat selalu dibuka dari posisi atas.
        const form = document.getElementById('screen-add');
        if (form) form.scrollTop = 0;
        resetAddForm();
      }
    }
  }

  function setActiveNav(screen) {
    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.toggle('active', item.dataset.screen === screen);
    });
  }

  function navigate(screen, pushHistory = true, animate = true, skipRender = false) {
    // Hasil scan tidak boleh menempel saat pengguna keluar dari fitur Scan Struk.
    if (currentScreen === 'scan' && screen !== 'scan') resetReceiptScan();
    // Sesi pratinjau impor dibuang saat pengguna keluar dari layar impor.
    if (currentScreen === 'import' && screen !== 'import') resetImportPreview();
    // Keypad nominal ditutup saat berpindah halaman.
    if (isMoneyKeypadOpen()) closeMoneyKeypad();
    // Mode edit hanya berlaku selama form transaksi terbuka; setelah keluar, form
    // kembali ke mode tambah untuk form tambah berikutnya.
    if (currentScreen === 'add' && screen !== 'add' && transactionFormMode === 'edit') {
      transactionFormMode = 'add';
      editFormSnapshot = '';
    }
    if (pagerSettle) {
      clearTimeout(pagerSettle.timer);
      if (pagerSettle.raf) cancelAnimationFrame(pagerSettle.raf);
      pagerSettle = null;
      clearPagerTransforms();
    }
    const pagerTabFrom = animate && pushHistory && screen !== currentScreen &&
      pagerScreens.includes(screen) && pagerScreens.includes(currentScreen)
      ? pagerElement(currentScreen) : null;
    if (pushHistory && currentScreen !== screen) {
      if (historyStack[historyStack.length - 1] !== currentScreen) historyStack.push(currentScreen);
      if (historyStack.length > 25) historyStack.shift();
    }
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active', 'screen-enter'));
    const el = document.getElementById('screen-' + screen);
    if (pagerTabFrom && el) {
      startPagerTabTransition(pagerTabFrom, el, pagerScreens.indexOf(currentScreen), pagerScreens.indexOf(screen));
    } else if (el) {
      el.classList.add('active');
      if (animate) el.classList.add('screen-enter');
    }
    currentScreen = screen;

    const isMain = ['dashboard','transactions','budget','reports','settings','security','accounts'].includes(screen);
    for (const id of ['bottomNav', 'mainFab']) {
      const element = document.getElementById(id);
      element.hidden = !isMain;
      element.classList.toggle('hidden', !isMain);
    }

    setActiveNav(screen);
    // Selalu render layar data agar saldo/daftar transaksi segar setelah mutasi.
    const dataScreen = ['dashboard','transactions','budget','reports','accounts','import','add','report-detail'].includes(screen);
    if (!skipRender || dataScreen) renderScreenContent(screen);
    if (['dashboard', 'transactions', 'budget', 'reports'].includes(screen)) {
      schedulePagerNeighborRender();
    }
  }

  const pagerScreens = ['dashboard', 'transactions', 'budget', 'reports'];
  let pagerState = null;
  let pagerSettle = null;
  const renderedScreens = new Set(['dashboard']);

  function schedulePagerNeighborRender() {
    const renderNeighbors = () => {
      if (!pagerScreens.includes(currentScreen)) return;
      const index = pagerScreens.indexOf(currentScreen);
      [index - 1, index + 1].forEach(neighborIndex => {
        const name = pagerScreens[neighborIndex];
        if (name && !renderedScreens.has(name)) {
          renderScreenContent(name);
          renderedScreens.add(name);
        }
      });
    };
    if (window.requestIdleCallback) window.requestIdleCallback(renderNeighbors, { timeout: 600 });
    else setTimeout(renderNeighbors, 120);
  }

  function pagerElement(name) {
    return document.getElementById('screen-' + name);
  }

  const pagerMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function pagerReduceMotion() {
    return Boolean(pagerMotionQuery && pagerMotionQuery.matches);
  }

  function pagerEffect(index, position) {
    const distance = Math.min(1, Math.abs(index - position));
    if (pagerReduceMotion()) return { opacity: '1', scale: '' };
    return {
      opacity: (1 - distance).toFixed(3),
      scale: ` scale(${(1 - 0.05 * distance).toFixed(4)})`
    };
  }

  function setPagerVisual(el, x, position, index) {
    if (!el) return;
    const effect = pagerEffect(index, position);
    el.style.transform = `translate3d(${x}px, 0, 0)${effect.scale}`;
    el.style.opacity = effect.opacity;
  }

  function clearPagerVisual(el) {
    if (!el) return;
    el.style.transform = '';
    el.style.opacity = '';
  }

  // Tulis langsung di handler sentuh (seperti sebelum efek ditambahkan):
  // menunda ke rAF menambah latency satu frame yang terasa saat menggeser.
  function updatePagerVisual(state) {
    if (pagerState !== state) return;
    if (state.bounds || !state.toEl) {
      setPagerVisual(state.fromEl, (state.dx * 0.3).toFixed(1), state.fromIndex, state.fromIndex);
      return;
    }
    const position = state.fromIndex - state.dx / state.width;
    setPagerVisual(state.fromEl, state.dx.toFixed(1), position, state.fromIndex);
    setPagerVisual(state.toEl, (state.dx + state.direction * state.width).toFixed(1), position, state.toIndex);
  }

  function clearPagerTransforms() {
    pagerScreens.forEach(name => {
      const el = pagerElement(name);
      if (!el) return;
      el.classList.remove('pager-dragging', 'pager-settling', 'screen-enter');
      clearPagerVisual(el);
    });
  }

  function finishPagerSettle() {
    if (!pagerSettle) return;
    clearTimeout(pagerSettle.timer);
    if (pagerSettle.raf) cancelAnimationFrame(pagerSettle.raf);
    const finalize = pagerSettle.finalize;
    pagerSettle = null;
    finalize();
  }

  function settlePager(state, advance, skipHistory = false) {
    const width = state.width;
    const direction = state.direction || (state.dx < 0 ? 1 : -1);
    const from = state.fromEl;
    const to = state.toEl;
    const targetIndex = advance && state.toIndex !== null ? state.toIndex : state.fromIndex;
    from.classList.remove('pager-dragging');
    from.classList.add('pager-settling');
    if (to) {
      to.classList.remove('pager-dragging');
      to.classList.add('pager-settling');
    }
    setActiveNav(pagerScreens[targetIndex]);
    requestAnimationFrame(() => {
      setPagerVisual(from, advance ? -direction * width : 0, targetIndex, state.fromIndex);
      if (to) setPagerVisual(to, advance ? 0 : direction * width, targetIndex, state.toIndex);
    });
    const finalize = () => {
      from.classList.remove('pager-settling');
      clearPagerVisual(from);
      if (to) {
        to.classList.remove('pager-settling');
        clearPagerVisual(to);
      }
      navigate(pagerScreens[targetIndex], advance && !skipHistory, false, true);
    };
    const timer = setTimeout(() => {
      pagerSettle = null;
      finalize();
    }, 280);
    pagerSettle = { timer, finalize };
  }

  function startPagerTabTransition(fromEl, toEl, fromIndex, toIndex) {
    const direction = toIndex > fromIndex ? 1 : -1;
    const width = window.innerWidth || 360;
    fromEl.classList.add('active', 'pager-dragging');
    toEl.classList.add('active', 'pager-dragging');
    setPagerVisual(fromEl, 0, fromIndex, fromIndex);
    setPagerVisual(toEl, direction * width, fromIndex, toIndex);
    const state = {
      width, direction, fromIndex, toIndex,
      fromEl, toEl, dx: -direction * width, navIndex: toIndex
    };
    const raf = requestAnimationFrame(() => {
      if (!pagerSettle || pagerSettle.raf !== raf) return;
      pagerSettle.raf = 0;
      settlePager(state, true, true);
    });
    pagerSettle = {
      timer: 0,
      raf,
      finalize: () => {
        clearPagerVisual(fromEl);
        clearPagerVisual(toEl);
        fromEl.classList.remove('active', 'pager-dragging', 'pager-settling');
        toEl.classList.remove('pager-dragging', 'pager-settling');
      }
    };
  }

  document.addEventListener('touchstart', event => {
    finishPagerSettle();
    pagerState = null;
    if (event.touches.length !== 1 || !pagerScreens.includes(currentScreen) || isAppLocked()) return;
    const target = event.target instanceof Element ? event.target : null;
    const swipeIgnore = target.closest('input, textarea, select, option, a, button, [contenteditable="true"], .carousel, .home-account-tabs, .modal-overlay.show, #mainFab, .bottom-nav, [data-swipe-ignore]');
    // home-account-row tombol tetap boleh memulai swipe pager (kartu saldo akun).
    if (!target || !target.closest('.screen.active') || (swipeIgnore && !target.closest('.home-account-row'))) {
      return;
    }
    const index = pagerScreens.indexOf(currentScreen);
    const fromEl = pagerElement(pagerScreens[index]);
    if (!fromEl) return;
    pagerState = {
      startX: event.touches[0].clientX,
      startY: event.touches[0].clientY,
      fromIndex: index,
      toIndex: null,
      fromEl,
      toEl: null,
      dx: 0,
      direction: 1,
      axis: null,
      width: window.innerWidth || 360,
      lastX: event.touches[0].clientX,
      lastAt: event.timeStamp,
      velocity: 0,
      navIndex: index,
      bounds: false
    };
  }, { passive: true });

  document.addEventListener('touchmove', event => {
    const state = pagerState;
    if (!state || !event.touches.length) return;
    const touch = event.touches[0];
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    if (state.axis === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.2) {
        pagerState = null;
        return;
      }
      state.axis = 'x';
      state.width = window.innerWidth || state.width;
      state.fromEl.classList.add('pager-dragging');
      state.fromEl.classList.remove('screen-enter');
    }
    if (event.cancelable) event.preventDefault();
    const elapsed = Math.max(1, event.timeStamp - state.lastAt);
    state.velocity = (touch.clientX - state.lastX) / elapsed;
    state.lastX = touch.clientX;
    state.lastAt = event.timeStamp;
    state.dx = dx;
    const direction = dx < 0 ? 1 : -1;
    state.direction = direction;
    state.bounds = false;
    const nextIndex = state.fromIndex + direction;
    if (nextIndex < 0 || nextIndex >= pagerScreens.length) {
      if (state.toEl) {
        state.toEl.classList.remove('active', 'pager-dragging');
        clearPagerVisual(state.toEl);
        state.toEl = null;
        state.toIndex = null;
      }
      state.bounds = true;
      updatePagerVisual(state);
      return;
    }
    if (state.toIndex !== nextIndex) {
      if (state.toEl) {
        state.toEl.classList.remove('active', 'pager-dragging');
        clearPagerVisual(state.toEl);
      }
      const neighbor = pagerElement(pagerScreens[nextIndex]);
      if (!neighbor) {
            state.fromEl.classList.remove('pager-dragging');
        clearPagerVisual(state.fromEl);
        pagerState = null;
        return;
      }
      renderScreenContent(pagerScreens[nextIndex]);
      renderedScreens.add(pagerScreens[nextIndex]);
      neighbor.classList.add('active', 'pager-dragging');
      setPagerVisual(neighbor, (direction * state.width).toFixed(1), state.fromIndex, nextIndex);
      state.toEl = neighbor;
      state.toIndex = nextIndex;
    }
    updatePagerVisual(state);
    const navIndex = Math.abs(dx) > state.width / 2 ? nextIndex : state.fromIndex;
    if (state.navIndex !== navIndex) {
      state.navIndex = navIndex;
      setActiveNav(pagerScreens[navIndex]);
    }
  }, { passive: false });

  document.addEventListener('touchend', event => {
    const state = pagerState;
    pagerState = null;
    if (!state) return;
    if (state.axis !== 'x') {
        state.fromEl.classList.remove('pager-dragging');
      clearPagerVisual(state.fromEl);
      return;
    }
    const flick = Math.abs(state.velocity) > 0.45 && Math.sign(state.velocity) === Math.sign(state.dx);
    const advance = state.toIndex !== null && (Math.abs(state.dx) > state.width * 0.3 || flick);
    settlePager(state, advance);
  }, { passive: true });

  document.addEventListener('touchcancel', () => {
    const state = pagerState;
    pagerState = null;
    if (!state) return;
    state.fromEl.classList.remove('pager-dragging');
    clearPagerVisual(state.fromEl);
    if (state.toEl) {
      state.toEl.classList.remove('active', 'pager-dragging');
      clearPagerVisual(state.toEl);
    }
    setActiveNav(currentScreen);
  }, { passive: true });

  function goBack(skipEditConfirm = false) {
    // Keluar dari form edit dengan perubahan yang belum disimpan perlu konfirmasi.
    if (!skipEditConfirm && transactionFormMode === 'edit' && currentScreen === 'add' &&
      editFormHasChanges()) {
      confirmExitEditForm();
      return;
    }
    // Di detail laporan: dari level 2 (transaksi sub kategori) kembali ke level 1
    // (daftar sub kategori); dari level 1 kembali ke layar Pengeluaran.
    if (currentScreen === 'report-detail' && reportDetail) {
      if (reportDetail.level === 2) {
        reportDetail.level = 1;
        reportDetail.subKey = null;
        reportDetail.subTotal = null;
        reportDetail.name = reportDetail.key;
        renderReportDetail();
        return;
      }
      reportDetail = null;
      navigate('reports', false);
      return;
    }
    // Dari Transaksi/Budget/Laporan, back selalu kembali ke Beranda.
    if (currentScreen === 'transactions' || currentScreen === 'budget' || currentScreen === 'reports') {
      historyStack = [];
      navigate('dashboard', false);
      return;
    }
    if (historyStack.length > 0) {
      const prev = historyStack.pop();
      navigate(prev, false);
    } else {
      navigate('dashboard', false);
    }
  }

  async function confirmExitEditForm() {
    const discard = await window.showAppConfirm(
      'Perubahan transaksi belum disimpan. Keluar tanpa menyimpan?',
      { title: 'Keluar dari edit?', confirmText: 'Keluar', cancelText: 'Lanjut edit' }
    );
    if (!discard) return;
    editFormSnapshot = '';
    goBack(true);
  }

  let lastBackPressAt = 0;
  let appToastTimer = 0;
  let backHandlerRegistered = false;

  function showAppToast(message, duration = 1800) {
    const toast = document.getElementById('appToast');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(appToastTimer);
    appToastTimer = setTimeout(() => { toast.hidden = true; }, duration);
  }

  function exitApplication() {
    const app = window.Capacitor?.Plugins?.App;
    if (app && typeof app.exitApp === 'function') app.exitApp();
  }

  const backOverlays = [
    ['appDialogOverlay', () => closeAppDialog(false), () => Boolean(appDialogResolver)],
    ['datePickerModal', () => closeDatePicker()],
    ['exportPeriodModal', () => window.closeExportPeriodSheet()],
    ['optionPickerModal', () => closeOptionPicker()],
    ['changePinModal', () => closeSettingsModal(null, 'changePinModal')],
    ['categoryManagerModal', () => closeSettingsModal(null, 'categoryManagerModal')],
    ['paydayEditorModal', () => closeSettingsModal(null, 'paydayEditorModal')],
    ['profileEditorModal', () => closeSettingsModal(null, 'profileEditorModal')],
    ['budgetEditorModal', () => closeBudgetEditor()],
    ['totalBudgetModal', () => closeTotalBudgetModal()],
    ['clearDataModal', () => closeClearDataModal()],
    ['accountEditModal', () => closeEditAccountModal()],
    ['accountModal', () => closeAccountModal()],
    ['accountPickerModal', () => closeAccountPicker()],
    ['transferAccountPickerModal', () => window.closeTransferAccountPicker()],
    ['addModal', () => closeAddSheet()]
  ];

  function closeTopBackOverlay() {
    for (const [id, close, guard] of backOverlays) {
      const element = document.getElementById(id);
      if (!element) continue;
      const visible = element.classList.contains('show') ||
        (id === 'appDialogOverlay' && element.hidden === false);
      if (!visible) continue;
      if (guard && !guard()) continue;
      close();
      return true;
    }
    return false;
  }

  function handleBackButton() {
    if (isAppLocked()) return;
    if (currentScreen === 'report-detail' && reportDetail) {
      if (reportDetail.level === 2) {
        reportDetail.level = 1;
        reportDetail.subKey = null;
        reportDetail.subTotal = null;
        reportDetail.name = reportDetail.key;
        renderReportDetail();
        return;
      }
      reportDetail = null;
      navigate('reports', false);
      return;
    }
    if (isMoneyKeypadOpen()) {
      closeMoneyKeypad();
      return;
    }
    if (closeTopBackOverlay()) return;
    if (!pagerScreens.includes(currentScreen)) {
      goBack();
      return;
    }
    // Dari Transaksi/Budget/Laporan, back selalu kembali ke Beranda.
    if (currentScreen === 'transactions' || currentScreen === 'budget' || currentScreen === 'reports') {
      historyStack = [];
      navigate('dashboard', false);
      return;
    }
    if (historyStack.length > 0) {
      navigate(historyStack.pop(), false);
      return;
    }
    if (currentScreen === 'dashboard') {
      const now = Date.now();
      if (now - lastBackPressAt < 2000) {
        exitApplication();
        return;
      }
      lastBackPressAt = now;
      showAppToast('Tekan sekali lagi untuk keluar');
      return;
    }
    navigate('dashboard', false);
  }
  window.handleBackButton = handleBackButton;

  function registerBackButtonHandler() {
    if (backHandlerRegistered) return;
    const app = window.Capacitor?.Plugins?.App;
    if (!app || typeof app.addListener !== 'function') return;
    app.addListener('backButton', () => { window.handleBackButton(); });
    backHandlerRegistered = true;
  }
  registerBackButtonHandler();

  async function goToCreatePin() {
    const name = document.getElementById('inputName').value.trim();
    if (!name) { alert('Masukkan nama dulu ya'); return; }
    userName = name;
    try {
      await window.KasKuSecurity.saveProfile({ name: userName });
    } catch (error) {
      console.error('KasKu profile could not be saved', error);
      alert('Profil gagal disimpan. Coba lagi.');
      return;
    }
    tempPin = '';
    updatePinDots('pinDots', '');
    navigate('onboard-pin');
  }

  function pressPin(num) {
    if (tempPin.length >= 4) return;
    tempPin += num;
    updatePinDots('pinDots', tempPin);
    if (tempPin.length === 4) {
      setTimeout(() => {
        pin = tempPin;
        confirmPin = '';
        updatePinDots('pinDotsConfirm', '');
        navigate('onboard-confirm');
      }, 250);
    }
  }
  function deletePin() {
    tempPin = tempPin.slice(0, -1);
    updatePinDots('pinDots', tempPin);
  }

  async function pressConfirm(num) {
    if (confirmPin.length >= 4) return;
    confirmPin += num;
    updatePinDots('pinDotsConfirm', confirmPin);
    if (confirmPin.length === 4) {
      setTimeout(async () => {
        if (confirmPin === pin) {
          try {
            await window.KasKuSecurity.savePin(pin);
          } catch (error) {
            console.error('PIN secure storage failed', error);
            alert('Penyimpanan PIN aman gagal. Aplikasi tidak dapat melanjutkan.');
            return;
          }
          document.getElementById('userNameDisplay').textContent = userName;
          document.getElementById('settingsName').textContent = userName;
          historyStack = [];
          navigate('dashboard', false);
        } else {
          alert('PIN tidak sama. Coba lagi.');
          confirmPin = '';
          updatePinDots('pinDotsConfirm', '');
        }
      }, 250);
    }
  }
  function deleteConfirm() {
    confirmPin = confirmPin.slice(0, -1);
    updatePinDots('pinDotsConfirm', confirmPin);
  }

  function updatePinDots(containerId, value) {
    document.querySelectorAll('#' + containerId + ' .pin-dot').forEach((d, i) => {
      d.classList.toggle('filled', i < value.length);
    });
  }

  // Transaksi lama tanpa penanda dianggap bulanan agar data existing tidak hilang.
  function getTxPeriodMode(tx) {
    return tx && tx.periodMode === 'weekly' ? 'weekly' : 'monthly';
  }

  function isTxInActivePeriod(tx) {
    return getTxPeriodMode(tx) === paydayMode;
  }

  function getPeriodInfo(refDate) {
    const now = refDate || new Date();
    const makePayday = (year, month) => {
      const lastDay = new Date(year, month + 1, 0).getDate();
      return new Date(year, month, Math.min(payday, lastDay));
    };
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let anchor = makePayday(today.getFullYear(), today.getMonth());
    if (today < anchor) anchor = makePayday(today.getFullYear(), today.getMonth() - 1);
    if (paydayMode === 'weekly') {
      const daysSinceAnchor = Math.floor((today.getTime() - anchor.getTime()) / 86400000);
      const weekJump = Math.ceil(daysSinceAnchor / 7) * 7;
      anchor = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + weekJump);
    }
    const start = paydayMode === 'weekly'
      ? new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - 6)
      : anchor;
    const end = paydayMode === 'weekly'
      ? anchor
      : (() => {
          const nextStart = makePayday(start.getFullYear(), start.getMonth() + 1);
          return new Date(nextStart.getFullYear(), nextStart.getMonth(), nextStart.getDate() - 1);
        })();
    const sisaHari = Math.max(1, Math.floor((end.getTime() - today.getTime()) / 86400000) + 1);
    const startKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    const endKey = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    const sisaSaldo = accounts.reduce((sum, account) => sum + Number(account.balance || 0), 0);
    const periodTransactions = sampleTx.filter(tx => isTxInActivePeriod(tx) && tx.date >= startKey && tx.date <= endKey);
    const income = periodTransactions.filter(tx =>
      tx.type === 'income' && !tx.transferGroupId && !isOpeningBalanceTx(tx)
    ).reduce((sum, tx) => sum + tx.amount, 0);
    const expense = periodTransactions.filter(tx =>
      tx.type === 'expense' && !isOpeningBalanceTx(tx)
    ).reduce((sum, tx) => sum + tx.amount, 0);
    // Jatah per hari memakai saldo periode berjalan (bukan total saldo semua akun).
    const saldoPeriode = income - expense;
    const jatah = saldoPeriode > 0 ? Math.floor(saldoPeriode / sisaHari) : 0;
    return {
      start, end, startKey, endKey, sisaHari, jatah, sisaSaldo, saldoPeriode, income, expense,
      label: `${formatDate(start)} - ${formatDate(end)}`
    };
  }

  function formatDate(d) {
    const months = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
    return d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatRp(n) {
    const value = Math.round(Number(n) || 0);
    return `${value < 0 ? '-' : ''}Rp ${Math.abs(value).toLocaleString('id-ID')}`;
  }

  function formatCurrencyInput(input) {
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      input.value = 'Rp ';
      if (document.activeElement === input) input.setSelectionRange(3, 3);
      return;
    }

    const amount = Number(digits);
    const formatted = Number.isSafeInteger(amount) ? formatRp(amount) : `Rp ${digits}`;
    input.value = formatted;
    if (document.activeElement === input) {
      let position = 3;
      let seenDigits = 0;
      for (let index = 3; index < formatted.length; index += 1) {
        if (/\d/.test(formatted[index])) {
          seenDigits += 1;
          position = index + 1;
          if (digitsBeforeCaret > 0 && seenDigits >= digitsBeforeCaret) break;
        }
      }
      input.setSelectionRange(position, position);
    }
  }

  function formatBudgetAmountInput(input) {
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      input.value = '';
      if (document.activeElement === input) input.setSelectionRange(0, 0);
      return;
    }

    const amount = Number(digits);
    const formatted = Number.isSafeInteger(amount) ? amount.toLocaleString('id-ID') : digits;
    input.value = formatted;
    if (document.activeElement === input) {
      let position = 0;
      let seenDigits = 0;
      for (let index = 0; index < formatted.length; index += 1) {
        if (/\d/.test(formatted[index])) {
          seenDigits += 1;
          position = index + 1;
          if (digitsBeforeCaret > 0 && seenDigits >= digitsBeforeCaret) break;
        }
      }
      input.setSelectionRange(position, position);
    }
  }

  // Input nominal selain .amount-input: awalan "Rp" + format ribuan.
  function formatMoneyInput(input) {
    const digits = String(input.value || '').replace(/\D/g, '');
    if (!digits) {
      input.value = 'Rp ';
      return;
    }
    const amount = Number(digits);
    input.value = `Rp ${Number.isSafeInteger(amount) ? amount.toLocaleString('id-ID') : digits}`;
  }

  function formatBalanceInput(input) {
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;
    const digits = raw.replace(/\D/g, '');
    const negative = raw.trimStart().startsWith('-');
    const prefixLength = negative ? 4 : 3;
    if (!digits) {
      input.value = negative ? '-Rp ' : 'Rp ';
      if (document.activeElement === input) input.setSelectionRange(prefixLength, prefixLength);
      return;
    }

    const amount = Number(digits);
    const formattedAmount = Number.isSafeInteger(amount) ? amount.toLocaleString('id-ID') : digits;
    const formatted = `${negative ? '-' : ''}Rp ${formattedAmount}`;
    input.value = formatted;
    if (document.activeElement === input) {
      let position = prefixLength;
      let seenDigits = 0;
      for (let index = prefixLength; index < formatted.length; index += 1) {
        if (/\d/.test(formatted[index])) {
          seenDigits += 1;
          position = index + 1;
          if (seenDigits >= digitsBeforeCaret) break;
        }
      }
      input.setSelectionRange(position, position);
    }
  }

  document.addEventListener('input', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.matches('#editAccountCurrentBalance')) {
      formatBalanceInput(input);
      return;
    }
    if (input.matches('.amount-input, #transferAmount')) {
      formatCurrencyInput(input);
      return;
    }
    if (input.matches('#budgetAmountInput, #totalBudgetInput, #accountBalanceInput, #customAdminFee')) {
      formatMoneyInput(input);
      return;
    }
    if (input.matches('.import-amount-input')) {
      formatBudgetAmountInput(input);
      onImportAmountInput(input);
      return;
    }
    if (input.inputMode === 'numeric') {
      const digits = input.value.replace(/\D/g, '');
      if (input.value !== digits) input.value = digits;
    }
  });
  document.addEventListener('focusin', handleMoneyFocus);
  document.addEventListener('keydown', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || event.key !== 'Enter') return;
    if (!input.matches('.amount-input, #transferAmount, #customAdminFee, #budgetAmountInput, #totalBudgetInput, #editAccountCurrentBalance, #accountBalanceInput, #paydayInput, .import-amount-input')) return;
    event.preventDefault();
    input.blur();
    closeMoneyKeypad();
  });
  document.addEventListener('blur', event => {
    const input = event.target;
    if (input instanceof HTMLInputElement &&
      input.matches('#editAccountCurrentBalance') &&
      !input.value.replace(/\D/g, '')) {
      input.value = 'Rp 0';
      return;
    }
    if (input instanceof HTMLInputElement &&
      input.matches('.amount-input, #transferAmount') &&
      !input.value.replace(/\D/g, '')) {
      input.value = 'Rp 0';
    }
  }, true);

  function formatTransactionAmount(tx) {
    // Transfer tampilkan -amount saja; biaya admin sudah tercatat sebagai
    // transaksi pengeluaran terpisah (transferFee), jangan double-count di sini.
    if (tx.type === 'transfer') return formatRp(-tx.amount);
    return `${tx.type === 'income' ? '+' : '-'}${formatRp(Math.abs(Number(tx.amount) || 0))}`;
  }

  function transactionIconInfo(tx) {
    if (tx.type === 'transfer') return { icon: 'fa-exchange-alt', color: 'bg-indigo-100 text-indigo-600' };
    const definition = categoryDefinition(tx.type, tx.category);
    if (definition) return { icon: definition.icon, color: `${definition.color} text-white` };
    return tx.type === 'income'
      ? { icon: 'fa-wallet', color: 'bg-blue-500 text-white' }
      : { icon: 'fa-receipt', color: 'bg-slate-500 text-white' };
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function budgetProgressColor(percent) {
    const value = Number(percent) || 0;
    if (value > 100) return '#ef4444';
    if (value >= 80) return '#f97316';
    return '#3b82f6';
  }

  function budgetCategoryKey(category) {
    const key = String(category || '').trim().toLowerCase();
    return key === 'makan' ? 'makanan & minuman' : key;
  }

  function budgetMatchesCategory(budgetCategory, transactionCategory) {
    return budgetCategoryKey(budgetCategory) === budgetCategoryKey(transactionCategory);
  }

  // Sub kategori budget: '' berarti budget untuk kategori utama (perilaku lama).
  function budgetSub(budget) {
    return String(budget?.sub || '').trim();
  }

  // Kunci unik budget = kategori + sub kategori. Budget berlaku berulang pada
  // setiap periode gajian (periode tidak disimpan per baris), jadi periode tidak
  // ikut menjadi bagian kunci.
  function budgetKey(category, sub) {
    return `${budgetCategoryKey(category)}\u0000${String(sub || '').trim().toLowerCase()}`;
  }

  function budgetLabel(budget) {
    const sub = budgetSub(budget);
    return sub ? `${budget.category} › ${sub}` : String(budget.category || '');
  }

  // Budget kategori utama menghitung semua transaksi kategorinya (termasuk semua
  // sub kategori dan transaksi tanpa sub); budget sub kategori hanya transaksi
  // dengan sub kategori tersebut.
  function budgetMatchesTransaction(budget, transaction) {
    if (!budgetMatchesCategory(budget.category, transaction.category)) return false;
    const sub = budgetSub(budget);
    if (!sub) return true;
    return String(transaction.sub || '').trim().toLowerCase() === sub.toLowerCase();
  }

  // Ringkasan budget untuk satu periode gajian (P5.1 & P5.3).
  // - Budget total = nilai yang diinput user. Bila belum diatur, total diturunkan
  //   dari jumlah budget kategori (perilaku lama) supaya tidak kosong.
  // - Terpakai: bila budget total diatur, seluruh pengeluaran periode dihitung;
  //   bila tidak, hanya pengeluaran kategori yang punya budget.
  function getBudgetTotals(startKey, endKey) {
    const periodExpenses = sampleTx.filter(tx =>
      isTxInActivePeriod(tx) && tx.type === 'expense' && !isOpeningBalanceTx(tx) &&
      tx.date >= startKey && tx.date <= endKey
    );
    // Asumsi total budget: budget sub kategori adalah pembagian dari budget
    // kategori utamanya. Bila kategori punya budget utama, total hanya
    // menjumlahkan budget utama (sub kategori tidak dihitung dua kali); bila
    // kategori hanya punya budget sub kategori, jumlah sub itulah yang dipakai.
    const mainCategoryKeys = new Set(
      budgets.filter(budget => !budgetSub(budget)).map(budget => budgetCategoryKey(budget.category))
    );
    const categoryTotal = budgets.reduce((sum, budget) => {
      if (budgetSub(budget) && mainCategoryKeys.has(budgetCategoryKey(budget.category))) return sum;
      return sum + Number(budget.amount || 0);
    }, 0);
    // Pemakaian dihitung dari transaksi unik: satu transaksi tidak dihitung dua
    // kali walau cocok dengan budget kategori utama dan budget sub kategori.
    const categorySpent = periodExpenses
      .filter(tx => budgets.some(budget => budgetMatchesTransaction(budget, tx)))
      .reduce((sum, tx) => sum + tx.amount, 0);
    const hasTotal = totalBudget > 0;
    const total = hasTotal ? totalBudget : categoryTotal;
    const spent = hasTotal
      ? periodExpenses.reduce((sum, tx) => sum + tx.amount, 0)
      : categorySpent;
    return {
      total,
      spent,
      hasTotal,
      categoryTotal,
      categorySpent,
      remaining: Math.max(0, total - spent),
      over: total > 0 && spent > total,
      percent: total ? Math.round(spent / total * 100) : 0
    };
  }

  function setBudgetCategory(value) {
    const input = document.getElementById('budgetCategoryInput');
    const button = document.getElementById('budgetCategoryPickerButton');
    const menu = document.getElementById('budgetCategoryOptions');
    const previousCategory = input.value;
    input.value = value;
    button.querySelector('[data-budget-category-label]').textContent = value || 'Pilih kategori';
    button.setAttribute('aria-expanded', 'false');
    menu.classList.add('hidden');
    menu.querySelectorAll('[role="option"]').forEach(option => {
      option.setAttribute('aria-selected', String(option.dataset.category === value));
    });
    // Hanya reset pilihan sub kategori bila kategori benar-benar berubah.
    if (previousCategory !== value) {
      renderBudgetSubcategoryOptions(value);
    }
  }

  function budgetSubcategoryOptions(category) {
    const definition = categoryDefinition('expense', category);
    return definition && Array.isArray(definition.sub)
      ? definition.sub.filter(sub => String(sub || '').trim())
      : [];
  }

  function setBudgetSubcategory(value) {
    const input = document.getElementById('budgetSubcategoryInput');
    const container = document.getElementById('budgetSubcategoryChips');
    if (!input || !container) return;
    const options = [...container.querySelectorAll('[data-sub]')].map(chip => chip.dataset.sub || '');
    const chosen = options.includes(value) ? value : '';
    input.value = chosen;
    container.querySelectorAll('[data-sub]').forEach(chip => {
      const active = (chip.dataset.sub || '') === chosen;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
  }

  function selectBudgetSubcategory(chip) {
    const container = document.getElementById('budgetSubcategoryChips');
    if (!container || !chip) return;
    container.querySelectorAll('.date-chip').forEach(item => {
      item.classList.remove('active');
      item.setAttribute('aria-pressed', 'false');
    });
    chip.classList.add('active');
    chip.setAttribute('aria-pressed', 'true');
    document.getElementById('budgetSubcategoryInput').value = chip.dataset.sub || '';
  }

  function renderBudgetSubcategoryOptions(category, selected = '') {
    const section = document.getElementById('budgetSubcategorySection');
    const container = document.getElementById('budgetSubcategoryChips');
    const input = document.getElementById('budgetSubcategoryInput');
    if (!section || !container || !input) return;
    const options = budgetSubcategoryOptions(category);
    container.replaceChildren();
    if (!options.length) {
      section.classList.add('hidden');
      input.value = '';
      return;
    }
    section.classList.remove('hidden');
    const chosen = options.includes(selected) ? selected : '';
    ['', ...options].forEach(value => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `date-chip${value === chosen ? ' active' : ''}`;
      chip.dataset.sub = value;
      chip.setAttribute('aria-pressed', String(value === chosen));
      chip.textContent = value || 'Semua sub kategori';
      chip.addEventListener('click', () => selectBudgetSubcategory(chip));
      container.append(chip);
    });
    input.value = chosen;
  }

  function renderBudgetCategoryOptions(selected = '') {
    const menu = document.getElementById('budgetCategoryOptions');
    const categories = new Map();
    const addCategory = value => {
      const name = String(value || '').trim();
      const key = name.toLowerCase();
      if (name && !categories.has(key)) categories.set(key, name);
    };
    (transactionCategories.expense || []).forEach(category => addCategory(category.name));
    sampleTx.filter(tx => tx.type === 'expense').forEach(tx => addCategory(tx.category));
    budgets.forEach(budget => addCategory(budget.category));
    menu.replaceChildren();
    [...categories.values()].forEach(category => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'budget-category-option';
      option.setAttribute('role', 'option');
      option.dataset.category = category;
      option.textContent = category;
      option.addEventListener('click', () => setBudgetCategory(category));
      menu.append(option);
    });
    const value = [...categories.values()].find(category =>
      category.toLowerCase() === String(selected).toLowerCase()
    ) || '';
    setBudgetCategory(value);
  }

  function toggleBudgetCategoryOptions() {
    const button = document.getElementById('budgetCategoryPickerButton');
    const menu = document.getElementById('budgetCategoryOptions');
    const isOpen = menu.classList.toggle('hidden') === false;
    button.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) {
      menu.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }
  }

  window.renderBudgetCategoryOptions = renderBudgetCategoryOptions;
  window.toggleBudgetCategoryOptions = toggleBudgetCategoryOptions;
  window.renderBudgetSubcategoryOptions = renderBudgetSubcategoryOptions;
  window.setBudgetSubcategory = setBudgetSubcategory;
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (target && !target.closest('#budgetCategoryPicker')) {
      document.getElementById('budgetCategoryOptions')?.classList.add('hidden');
      document.getElementById('budgetCategoryPickerButton')?.setAttribute('aria-expanded', 'false');
    }
  });

  function formatDashboardRp(value) {
    return balanceVisible ? formatRp(value) : 'Rp ••••••';
  }

  function updateBalanceVisibilityIcon() {
    const button = document.getElementById('toggleBalanceVisibility');
    if (!button) return;
    const icon = button.querySelector('i');
    if (icon) icon.className = balanceVisible ? 'fas fa-eye text-sky-200 text-xs' : 'fas fa-eye-slash text-sky-200 text-xs';
    button.setAttribute('aria-label', balanceVisible ? 'Sembunyikan saldo' : 'Tampilkan saldo');
  }

  function toggleBalanceVisibility() {
    balanceVisible = !balanceVisible;
    window.KasKuStore.setSetting(BALANCE_VISIBLE_KEY, balanceVisible ? 'visible' : 'hidden')
      .catch(error => console.error('KasKu balance visibility could not be saved', error));
    updateBalanceVisibilityIcon();
    renderDashboard();
  }

  function fitDashboardAmounts() {
    document.querySelectorAll('.dashboard-amount').forEach(element => {
      element.style.removeProperty('font-size');
      const minFontSize = Number(element.dataset.minFontSize) || 10;
      let fontSize = parseFloat(getComputedStyle(element).fontSize);
      if (!element.clientWidth || !Number.isFinite(fontSize)) return;
      while (element.scrollWidth > element.clientWidth + 1 && fontSize > minFontSize) {
        fontSize = Math.max(minFontSize, fontSize - 0.5);
        element.style.fontSize = `${fontSize}px`;
      }
    });
  }
  window.addEventListener('resize', fitDashboardAmounts);

  function renderDashboard() {
    const p = getPeriodInfo();
    const net = p.income - p.expense;
    let percent = p.income ? Math.min(100, Math.round(p.expense / p.income * 100)) : 0;
    let ringColor;
    let subText;
    if (p.income === 0) {
      // P4.2: pemasukan nol, hindari pembagian nol; donut penuh merah bila ada pengeluaran.
      if (p.expense > 0) {
        ringColor = '#f43f5e';
        percent = 100;
        subText = 'Pengeluaran tanpa pemasukan';
      } else {
        ringColor = '#4ade80';
        subText = 'Belum ada pemasukan';
      }
    } else {
      // P4.1: warna donut per tingkat pemakaian.
      if (percent <= 50) ringColor = '#4ade80';
      else if (percent <= 75) ringColor = '#fde047';
      else if (percent <= 90) ringColor = '#fdba74';
      else ringColor = '#f43f5e';
      subText = `Terpakai ${percent}% dari pemasukan`;
    }
    document.getElementById('sisaHariCard').textContent = p.sisaHari + ' hari';
    document.getElementById('jatahPerHariCard').textContent = p.saldoPeriode > 0 ? formatDashboardRp(p.jatah) : '-';
    document.getElementById('saldoPeriodeLabel').textContent = `Periode gajian · ${p.label}`;
    document.getElementById('saldoPeriodeCard').textContent = formatDashboardRp(net);
    document.getElementById('saldoPeriodeSub').textContent = subText;
    document.getElementById('saldoPeriodePercent').textContent = `${percent}%`;
    document.querySelector('.ring-progress').style.background =
      `conic-gradient(${ringColor} 0% ${percent}%, rgba(255,255,255,0.15) ${percent}% 100%)`;
    document.getElementById('pemasukanBulanCard').textContent = formatDashboardRp(p.income);
    document.getElementById('pengeluaranBulanCard').textContent = formatDashboardRp(p.expense);
    document.getElementById('totalSaldoCard').textContent = formatDashboardRp(p.sisaSaldo);
    document.getElementById('sisaSaldoTerakhirCard').textContent = formatDashboardRp(p.sisaSaldo);
    document.getElementById('saldoBulanIniCard').textContent = formatDashboardRp(net);
    fitDashboardAmounts();
    updateBalanceVisibilityIcon();
    renderHomeAccountSummary();

    const budgetSummary = getBudgetTotals(p.startKey, p.endKey);
    document.getElementById('quickBudgetTotals').textContent = budgetSummary.total
      ? `${formatDashboardRp(budgetSummary.spent)} / ${formatDashboardRp(budgetSummary.total)}`
      : 'Belum ada budget';
    const quickBudgetProgress = document.getElementById('quickBudgetProgress');
    quickBudgetProgress.style.width = `${Math.min(100, budgetSummary.percent)}%`;
    quickBudgetProgress.style.backgroundColor = budgetProgressColor(budgetSummary.percent);
    document.getElementById('quickBudgetRemaining').textContent = formatDashboardRp(budgetSummary.remaining);

    const recent = sampleTx
      .filter(t => isTxInActivePeriod(t) && t.type !== 'transfer')
      .sort((a, b) => b.date.localeCompare(a.date) ||
        String(b.time || '').localeCompare(String(a.time || '')) || Number(b.id) - Number(a.id))
      .slice(0, 3);
    document.getElementById('recentList').innerHTML = recent.map(tx => `
      <div class="card p-3 flex items-center gap-3 tx-item" onclick="openEdit(${Number(tx.id)})">
        <div class="w-10 h-10 rounded-xl ${transactionIconInfo(tx).color} flex items-center justify-center">
          <i class="fas ${transactionIconInfo(tx).icon}"></i>
        </div>
        <div class="flex-1">
          <p class="font-medium text-slate-800 text-sm">${escapeHTML(tx.merchant || tx.category)}</p>
          <p class="text-xs text-slate-500">${escapeHTML(tx.date)} • ${escapeHTML(tx.account)}</p>
        </div>
        <p class="font-semibold text-sm ${tx.type === 'transfer' ? 'text-indigo-500' : tx.type === 'income' ? 'text-emerald-600' : 'text-red-500'}">
          ${formatTransactionAmount(tx)}
        </p>
      </div>
    `).join('');
  }

  function renderHomeAccountSummary() {
    const typeOrder = ['Cash', 'Bank', 'Bank Digital', 'E-Wallet', 'E-Money', 'Investasi'];
    const typeLabels = { Cash: 'Tunai' };
    const groups = new Map();
    accounts.forEach(account => {
      const type = inferAccountType(account.name) || account.type;
      if (!groups.has(type)) groups.set(type, []);
      groups.get(type).push(account);
    });
    const types = [
      ...typeOrder.filter(type => groups.has(type)),
      ...Array.from(groups.keys()).filter(type => !typeOrder.includes(type))
    ];
    if (homeAccountFilter !== 'all' && !groups.has(homeAccountFilter)) {
      homeAccountFilter = 'all';
    }

    const filters = ['all', ...types];
    document.getElementById('homeAccountTabs').innerHTML = filters.map(type => {
      const label = type === 'all' ? 'Semua' : typeLabels[type] || type;
      return `<button type="button" class="home-account-tab${homeAccountFilter === type ? ' active' : ''}" role="tab" aria-selected="${homeAccountFilter === type}" data-home-account-filter="${escapeHTML(type)}">${escapeHTML(label)}</button>`;
    }).join('');

    const visibleAccounts = homeAccountFilter === 'all'
      ? accounts
      : groups.get(homeAccountFilter) || [];
    const total = visibleAccounts.reduce((sum, account) => sum + (Number(account.balance) || 0), 0);
    const selectedLabel = homeAccountFilter === 'all'
      ? 'semua akun'
      : typeLabels[homeAccountFilter] || homeAccountFilter;
    document.getElementById('homeAccountSummaryLabel').textContent =
      `Total ${selectedLabel} · ${visibleAccounts.length} akun`;
    document.getElementById('homeAccountTotal').textContent = formatDashboardRp(total);

    if (homeAccountFilter === 'all') {
      document.getElementById('homeAccountRows').innerHTML = types.map(type => {
        const typeAccounts = groups.get(type);
        const balance = typeAccounts.reduce((sum, account) => sum + (Number(account.balance) || 0), 0);
        const logo = detectLogo(type, type);
        const logoContent = logo.src
          ? `<img src="${logo.src}" alt="" class="account-logo-image">`
          : `<i class="fas ${logo.icon || 'fa-wallet'}"></i>`;
        return `
          <button type="button" class="home-account-row" data-home-account-filter="${escapeHTML(type)}">
            <span class="home-account-icon" style="background:${logo.bg}">${logoContent}</span>
            <span class="home-account-row-info">
              <span class="home-account-row-title">${escapeHTML(typeLabels[type] || type)}</span>
              <span class="home-account-row-meta">${typeAccounts.length} akun</span>
            </span>
            <span class="home-account-row-balance">${formatDashboardRp(balance)}</span>
            <i class="fas fa-chevron-right home-account-chevron" aria-hidden="true"></i>
          </button>`;
      }).join('') || '<p class="home-account-empty">Belum ada akun.</p>';
      return;
    }

    document.getElementById('homeAccountRows').innerHTML = visibleAccounts.map(account => {
      const type = inferAccountType(account.name) || account.type;
      const logo = detectLogo(account.name, type);
      const logoContent = logo.src
        ? `<img src="${logo.src}" alt="" class="account-logo-image">`
        : `<i class="fas ${logo.icon || 'fa-wallet'}"></i>`;
      return `
        <button type="button" class="home-account-row" data-home-account-name="${escapeHTML(account.name)}">
          <span class="home-account-icon" style="background:${logo.bg}">${logoContent}</span>
          <span class="home-account-row-info">
            <span class="home-account-row-title">${escapeHTML(account.name)}</span>
            <span class="home-account-row-meta">${escapeHTML(typeLabels[type] || type)}</span>
          </span>
          <span class="home-account-row-balance">${formatDashboardRp(account.balance)}</span>
          <i class="fas fa-chevron-right home-account-chevron" aria-hidden="true"></i>
        </button>`;
    }).join('') || '<p class="home-account-empty">Belum ada akun.</p>';
  }

  function setHomeAccountFilter(type) {
    homeAccountFilter = type;
    renderHomeAccountSummary();
    document.querySelector('#homeAccountTabs [aria-selected="true"]')
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }

  document.getElementById('homeAccountTabs').addEventListener('click', event => {
    const button = event.target.closest('[data-home-account-filter]');
    if (button) setHomeAccountFilter(button.dataset.homeAccountFilter);
  });
  document.getElementById('homeAccountRows').addEventListener('click', event => {
    const accountButton = event.target.closest('[data-home-account-name]');
    if (accountButton) {
      window.editAccount(accountButton.dataset.homeAccountName);
      return;
    }
    const typeButton = event.target.closest('[data-home-account-filter]');
    if (typeButton) setHomeAccountFilter(typeButton.dataset.homeAccountFilter);
  });

  function formatRangeDisplayDate(dateKey) {
    if (!dateKey) return '';
    return new Date(`${dateKey}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function getEffectiveRangeDate(inputId, hiddenValue) {
    if (hiddenValue) return hiddenValue;
    if (inputId === 'filterTxStartDate' || inputId === 'repStartDate') return getPeriodInfo().startKey;
    if (inputId === 'filterTxEndDate' || inputId === 'repEndDate') return getPeriodInfo().endKey;
    return '';
  }

  function syncDateRangeFields() {
    document.querySelectorAll('.tx-range-field').forEach(field => {
      const hidden = field.querySelector('input[type="hidden"][id]');
      const btn = field.querySelector('.tx-range-display[data-date-input]');
      const textEl = field.querySelector('.tx-range-display-text');
      // Fallback: field lama (single-date app-date-input) jika masih ada
      if (!hidden || !btn) {
        const input = field.querySelector('input');
        field.classList.toggle('has-value', Boolean(input && input.value));
        return;
      }
      const id = hidden.id;
      const explicit = hidden.value || '';
      const effective = getEffectiveRangeDate(id, explicit);
      field.classList.toggle('has-value', Boolean(effective));
      if (textEl) textEl.textContent = effective ? formatRangeDisplayDate(effective) : 'Pilih tanggal';
      field.classList.toggle('is-active', datePickerInputId === id && document.getElementById('datePickerModal')?.classList.contains('show'));
    });
  }


  // Total nominal per tanggal (transaksi yang sedang tampil/terfilter pada grup hari itu).
  function sumDayTotal(transactions, type) {
    const total = (transactions || []).reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    if (!total) return '';
    if (type === 'income') return `+ ${formatRp(total)}`;
    if (type === 'transfer') return formatRp(total);
    return `- ${formatRp(total)}`;
  }

  function renderTransactions(filter = '') {
    const q = filter.toLowerCase();
    const startInput = document.getElementById('filterTxStartDate');
    const endInput = document.getElementById('filterTxEndDate');
    const defaultPeriod = getPeriodInfo();
    const startDate = startInput?.value || defaultPeriod.startKey;
    const endDate = endInput?.value || defaultPeriod.endKey;
    syncDateRangeFields();
    const rangeError = document.getElementById('txDateRangeError');
    const rangeSummary = document.getElementById('txDateRangeSummary');
    const formatDate = value => new Date(`${value}T12:00:00`)
      .toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    rangeSummary.textContent = `${formatDate(startDate)} – ${formatDate(endDate)}`;
    if (startDate > endDate) {
      rangeError.textContent = 'Tanggal mulai harus sama atau lebih awal dari tanggal akhir.';
      rangeError.hidden = false;
      rangeError.classList.remove('hidden');
      document.getElementById('txList').innerHTML =
        '<p class="text-center text-slate-400 py-8">Periksa kembali rentang tanggal.</p>';
      return;
    }
    rangeError.hidden = true;
    rangeError.classList.add('hidden');
    const filtered = sampleTx.filter(tx =>
      isTxInActivePeriod(tx) && tx.type === txFilterType &&
      tx.date >= startDate &&
      tx.date <= endDate &&
      (!q ||
        String(tx.merchant || '').toLowerCase().includes(q) ||
        String(tx.category || '').toLowerCase().includes(q) ||
        String(tx.sub || '').toLowerCase().includes(q) ||
        String(tx.account || '').toLowerCase().includes(q))
    ).sort((a, b) =>
      b.date.localeCompare(a.date) ||
      String(b.time || '').localeCompare(String(a.time || '')) ||
      Number(b.id) - Number(a.id)
    );

    const months = new Map();
    filtered.forEach(tx => {
      const month = tx.date.slice(0, 7);
      if (!months.has(month)) months.set(month, new Map());
      const days = months.get(month);
      if (!days.has(tx.date)) days.set(tx.date, []);
      days.get(tx.date).push(tx);
    });

    const html = [...months.entries()].map(([month, days]) => {
      const monthLabel = new Date(`${month}-01T12:00:00`)
        .toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
      const dayGroups = [...days.entries()].map(([date, transactions]) => {
        const dayLabel = new Date(`${date}T12:00:00`)
          .toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
        const dayTotalText = sumDayTotal(transactions, txFilterType);
        const dayTotalClass = txFilterType === 'income' ? 'tx-day-total income' : (txFilterType === 'transfer' ? 'tx-day-total transfer' : 'tx-day-total expense');
        const cards = transactions.map(tx => {
          const icon = transactionIconInfo(tx);
          const isTransfer = tx.type === 'transfer';
          const amountColor = isTransfer ? 'text-indigo-500' :
            (tx.type === 'income' ? 'text-emerald-600' : 'text-red-500');
          return `
            <div class="card p-3 flex items-center gap-3 tx-item" onclick="openEdit(${Number(tx.id)})">
              <div class="w-10 h-10 rounded-xl ${icon.color} flex items-center justify-center">
                <i class="fas ${icon.icon}"></i>
              </div>
              <div class="flex-1 min-w-0">
                <p class="font-medium text-slate-800 text-sm truncate">${escapeHTML(tx.merchant || tx.category)}</p>
                <p class="text-xs text-slate-500 truncate">${escapeHTML(tx.category)}${tx.sub ? ' › ' + escapeHTML(tx.sub) : ''} • ${escapeHTML(tx.account)}</p>
                ${tx.note ? `<p class="text-xs text-slate-400 truncate">${escapeHTML(tx.note)}</p>` : ''}
              </div>
              <p class="font-semibold text-sm whitespace-nowrap ${amountColor}">
                ${formatTransactionAmount(tx)}
              </p>
            </div>`;
        }).join('');
        return `<div class="mb-3">
          <div class="tx-day-header mb-2">
            <h3 class="text-xs font-semibold text-slate-500 capitalize tx-day-label">${escapeHTML(dayLabel)}</h3>
            ${dayTotalText ? `<span class="${dayTotalClass}">${escapeHTML(dayTotalText)}</span>` : ''}
          </div>
          <div class="space-y-2">${cards}</div>
        </div>`;
      }).join('');
      return `<section class="mb-5">
        <h2 class="text-sm font-bold text-slate-800 mb-3 capitalize">${escapeHTML(monthLabel)}</h2>
        ${dayGroups}
      </section>`;
    }).join('');
    document.getElementById('txList').innerHTML = html ||
      '<p class="text-center text-slate-400 py-8">Tidak ada transaksi</p>';
  }

  function parseReceiptText(text) {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const dateLine = lines.find(line => /\b(?:\d{1,2}[/-]\d{1,2}[/-]20\d{2}|20\d{2}[/-]\d{1,2}[/-]\d{1,2})\b/.test(line));
    const dateMatch = dateLine?.match(/\b(20\d{2})[/-](\d{1,2})[/-](\d{1,2})\b|\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
    let date = '';
    if (dateMatch) {
      const year = Number(dateMatch[1] || dateMatch[6]);
      const month = Number(dateMatch[2] || dateMatch[5]);
      const day = Number(dateMatch[3] || dateMatch[4]);
      const parsed = new Date(year, month - 1, day);
      if (parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day) {
        date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }

    // Baris yang memuat identitas pajak, kontak, atau kode bukan sumber nominal.
    const ignoreLine = /\b(?:npwp|npup|nop|nib|siup|telp|tel|telepon|phone|kasir|cashier|barcode|member|kode)\b/i;
    // Baris tanggal/jam (mis. "11-11-2026 22:37") bukan sumber nominal.
    const dateTimeLine = /\b\d{1,4}[-/]\d{1,2}[-/]\d{1,4}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b/;

    const amountFromLine = line => {
      // Nomor telepon (mis. 081294664857) dan deret angka panjang tanpa pemisah ribuan
      // bukan nominal, jadi harus dibuang agar tidak terbaca sebagai total.
      const cleaned = line.replace(/\b0\d{8,}\b/g, ' ');
      let best = 0;
      for (const match of cleaned.matchAll(/(?:rp\.?\s*)?(\d[\d.,]{2,})/gi)) {
        const raw = match[1];
        const digits = raw.replace(/\D/g, '');
        if (digits.length > 9) continue;
        if (!/[.,]/.test(raw) && digits.length > 6) continue;
        const amount = Number(digits);
        if (Number.isSafeInteger(amount) && amount > best) best = amount;
      }
      return best;
    };

    const amountLines = lines.filter(line =>
      !ignoreLine.test(line) && !dateTimeLine.test(line) && !/\b0\d{8,}\b/.test(line));
    const totalLines = amountLines.filter(line => /\b(grand\s*total|total|jumlah|tagihan|amount)\b/i.test(line));
    const totalAmount = [...totalLines].reverse().map(amountFromLine).find(amount => amount > 0) || 0;
    const largestAmount = amountLines.map(amountFromLine).filter(amount => amount > 0)
      .sort((a, b) => b - a)[0] || 0;
    const merchantLine = lines.find(line => {
      if (ignoreLine.test(line) || dateTimeLine.test(line)) return false;
      if (/\b(grand\s*total|total|jumlah|tagihan|amount|receipt|struk)\b/i.test(line)) return false;
      return line.replace(/[^a-zA-Z]/g, '').length >= 4;
    });
    const merchant = (merchantLine || '')
      .replace(/\b0\d{8,}\b/g, ' ')
      .replace(/[^A-Za-z0-9&.\-' ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    return { amount: totalAmount || largestAmount, date, merchant };
  }

  function resetReceiptScan() {
    receiptScanToken += 1;
    receiptDraft = null;
    const status = document.getElementById('receiptScanStatus');
    if (status) status.textContent = 'Struk tidak dikirim ke layanan luar.';
    const preview = document.getElementById('receiptPreview');
    if (preview) {
      preview.removeAttribute('src');
      preview.hidden = true;
      preview.classList.add('hidden');
    }
    const placeholder = document.getElementById('receiptPlaceholder');
    if (placeholder) placeholder.hidden = false;
    const recognizedText = document.getElementById('receiptOcrText');
    if (recognizedText) {
      recognizedText.textContent = '';
      recognizedText.hidden = true;
      recognizedText.classList.add('hidden');
    }
    const useButton = document.getElementById('useReceiptScanButton');
    if (useButton) {
      useButton.hidden = true;
      useButton.classList.add('hidden');
    }
  }

  async function captureReceipt(source) {
    const token = ++receiptScanToken;
    const status = document.getElementById('receiptScanStatus');
    status.textContent = 'Membuka kamera atau galeri...';
    try {
      const result = await window.KasKuReceiptScanner.scan(source);
      if (token !== receiptScanToken) return;
      if (!result) {
        status.textContent = 'Tidak ada foto yang dipilih.';
        return;
      }
      receiptDraft = { ...result, ...parseReceiptText(result.text || '') };

      const preview = document.getElementById('receiptPreview');
      preview.src = result.webPath;
      preview.classList.remove('hidden');
      preview.hidden = false;
      document.getElementById('receiptPlaceholder').hidden = true;

      const recognizedText = document.getElementById('receiptOcrText');
      recognizedText.textContent = result.text || 'Tidak ada teks yang terbaca pada foto ini.';
      recognizedText.classList.remove('hidden');
      recognizedText.hidden = false;
      document.getElementById('useReceiptScanButton').classList.remove('hidden');
      document.getElementById('useReceiptScanButton').hidden = false;

      if (result.text) {
        status.textContent = receiptDraft.amount
          ? 'Teks terbaca. Periksa kembali nominal, tanggal, dan merchant sebelum menyimpan.'
          : 'Teks terbaca, tetapi nominal belum ditemukan. Silakan periksa dan isi manual.';
      } else {
        status.textContent = 'Foto siap. OCR tersedia di Android; lanjutkan dengan input manual di perangkat ini.';
      }
    } catch (error) {
      if (token !== receiptScanToken) return;
      const message = String(error?.message || error);
      if (/cancel/i.test(message)) {
        status.textContent = 'Pemilihan foto dibatalkan.';
        return;
      }
      console.error('KasKu receipt scan failed', error);
      status.textContent = `Gagal memindai struk: ${message}`;
    }
  }

  function useReceiptScan() {
    const draft = receiptDraft;
    if (!draft) {
      alert('Ambil foto atau pilih gambar struk terlebih dahulu.');
      return;
    }
    navigate('add');
    document.getElementById('amountInput').value = draft.amount
      ? formatRp(draft.amount)
      : 'Rp 0';
    document.getElementById('txDate').value = draft.date || document.getElementById('txDate').value;
    document.getElementById('txMerchant').value = draft.merchant;
  }

  function renderBudgets() {
    const period = getPeriodInfo();
    const periodExpenses = sampleTx.filter(tx =>
      isTxInActivePeriod(tx) && tx.type === 'expense' && !isOpeningBalanceTx(tx) &&
      tx.date >= period.startKey && tx.date <= period.endKey
    );
    const summary = getBudgetTotals(period.startKey, period.endKey);

    const periodLabel = document.getElementById('budgetPeriodLabel');
    if (periodLabel) periodLabel.textContent = `Periode gajian · ${period.label}`;
    const totalButton = document.getElementById('setTotalBudgetButton');
    if (totalButton) totalButton.textContent = summary.hasTotal ? 'Ubah Total' : 'Atur Total';

    // Card 1: budget total (P5.1).
    document.getElementById('totalBudgetDisplay').textContent =
      summary.total ? formatRp(summary.total) : 'Belum diatur';
    document.getElementById('budgetPercent').textContent =
      summary.total ? `${summary.percent}% terpakai` : 'Belum ada budget';
    const budgetProgress = document.getElementById('budgetProgress');
    budgetProgress.style.width = `${Math.min(100, Math.max(0, summary.percent))}%`;
    budgetProgress.style.backgroundColor = budgetProgressColor(summary.percent);
    document.getElementById('budgetSpent').textContent = `Terpakai ${formatRp(summary.spent)}`;
    document.getElementById('budgetRemaining').textContent = summary.over
      ? `Lebih ${formatRp(summary.spent - summary.total)}`
      : `Sisa ${formatRp(summary.remaining)}`;

    // P5.3: peringatan (bukan blokir) bila total budget kategori melebihi budget total.
    const warning = document.getElementById('budgetOverAllocWarning');
    if (warning) {
      const overAllocated = summary.hasTotal && summary.categoryTotal > summary.total;
      warning.classList.toggle('hidden', !overAllocated);
      if (overAllocated) {
        document.getElementById('budgetOverAllocText').textContent =
          `Total budget kategori (${formatRp(summary.categoryTotal)}) melebihi budget total (${formatRp(summary.total)}).`;
      }
    }

    // Card 2: budget per kategori (P5.2).
    const colors = [
      { icon: 'bg-orange-100 text-orange-500' },
      { icon: 'bg-blue-100 text-blue-500' },
      { icon: 'bg-purple-100 text-purple-500' },
      { icon: 'bg-rose-100 text-rose-500' },
      { icon: 'bg-blue-100 text-blue-500' },
      { icon: 'bg-amber-100 text-amber-500' }
    ];
    // Urutkan: budget kategori utama dulu, lalu budget sub kategorinya.
    const groupOrder = [];
    const grouped = new Map();
    budgets.forEach(budget => {
      const key = budgetCategoryKey(budget.category);
      if (!grouped.has(key)) {
        grouped.set(key, []);
        groupOrder.push(key);
      }
      grouped.get(key).push(budget);
    });
    const orderedBudgets = [];
    groupOrder.forEach(key => {
      const group = grouped.get(key);
      const main = group.find(budget => !budgetSub(budget));
      if (main) orderedBudgets.push(main);
      group.filter(budget => budgetSub(budget)).forEach(budget => orderedBudgets.push(budget));
    });

    const html = orderedBudgets.map(budget => {
      const amount = Number(budget.amount || 0);
      const used = periodExpenses.filter(tx => budgetMatchesTransaction(budget, tx))
        .reduce((sum, tx) => sum + tx.amount, 0);
      const ratio = amount ? Math.round(used / amount * 100) : 0;
      const over = amount > 0 && used > amount;
      const remaining = Math.max(0, amount - used);
      const sub = budgetSub(budget);
      // Budget kategori dan sub kategori memakai ikon/warna kategorinya.
      const definition = categoryDefinition('expense', budget.category);
      const color = colors[budgets.indexOf(budget) % colors.length];
      const iconClass = definition ? `${definition.color} text-white` : color.icon;
      const icon = definition ? definition.icon : 'fa-tag';
      const categoryArg = escapeHTML(JSON.stringify(budget.category));
      const subArg = escapeHTML(JSON.stringify(sub));
      const statusText = over
        ? `<span class="font-medium text-red-500">Lebih ${formatRp(used - amount)}</span>`
        : `Sisa: <span class="font-medium">${formatRp(remaining)}</span>`;
      // Peringatan lunak (bukan blokir): total budget sub kategori melebihi
      // budget kategori utamanya.
      const subTotal = sub ? 0 : budgets
        .filter(item => budgetSub(item) && budgetMatchesCategory(item.category, budget.category))
        .reduce((sum, item) => sum + Number(item.amount || 0), 0);
      const subWarning = !sub && amount > 0 && subTotal > amount
        ? `<p class="text-xs text-amber-600 mt-1.5">Total budget sub kategori (${formatRp(subTotal)}) melebihi budget kategori (${formatRp(amount)}).</p>`
        : '';
      return `<div class="card p-4">
        <div class="flex items-center gap-3 mb-2">
          <div class="w-10 h-10 rounded-xl ${iconClass} flex items-center justify-center"><i class="fas ${icon}"></i></div>
          <div class="flex-1 min-w-0">
            <p class="font-medium text-slate-800 truncate">${escapeHTML(budgetLabel(budget))}</p>
            <p class="text-xs text-slate-500">${formatRp(used)} / ${formatRp(amount)}</p>
          </div>
          <button onclick="editBudget(${categoryArg}, ${subArg})" class="text-primary-600 text-xs">Ubah</button>
          <button onclick="deleteBudget(${categoryArg}, ${subArg})" class="text-red-500 text-xs" aria-label="Hapus budget ${escapeHTML(budgetLabel(budget))}"><i class="fas fa-trash"></i></button>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${Math.min(100, ratio)}%; background-color:${budgetProgressColor(ratio)}"></div></div>
        <p class="text-xs text-slate-500 mt-1.5">${statusText}</p>
        ${subWarning}
      </div>`;
    }).join('');
    document.getElementById('budgetList').innerHTML = html ||
      '<p class="text-center text-slate-400 py-8">Belum ada budget. Tekan + Tambah untuk membuat budget kategori.</p>';
  }

  function renderReports() {
    const now = new Date();
    const toISODate = date =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const startInput = document.getElementById('repStartDate');
    const endInput = document.getElementById('repEndDate');
    syncDateRangeFields();
    const defaultPeriod = getPeriodInfo();
    const startDate = startInput.value || defaultPeriod.startKey;
    const endDate = endInput.value || defaultPeriod.endKey;
    const rangeError = document.getElementById('repDateRangeError');
    const rangeSummary = document.getElementById('repDateRangeSummary');
    const formatDate = value => new Date(`${value}T12:00:00`)
      .toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    rangeSummary.textContent = `${formatDate(startDate)} – ${formatDate(endDate)}`;

    if (startDate > endDate) {
      rangeError.textContent = 'Tanggal mulai harus sama atau lebih awal dari tanggal akhir.';
      rangeError.hidden = false;
      rangeError.classList.remove('hidden');
      currentReportExportData = null;
      ['repAverageIncome', 'repAverageExpense', 'repDonutTotal'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = formatRp(0);
      });
      document.getElementById('repTrend').textContent = '-';
      document.getElementById('repTrendContext').textContent = '';
      document.getElementById('repTrendLegend').replaceChildren();
      const donutSvgEl = document.getElementById('repDonutSvg');
      if (donutSvgEl) donutSvgEl.innerHTML = '<svg viewBox="0 0 280 190" role="img"></svg>';
      document.getElementById('repDonutChart').setAttribute('aria-label', 'Rentang tanggal tidak valid');
      document.getElementById('repBreakdown').innerHTML =
        '<p class="text-slate-500">Periksa rentang tanggal laporan.</p>';
      document.getElementById('repTrendGraph').replaceChildren();
      return;
    }

    rangeError.hidden = true;
    rangeError.classList.add('hidden');
    const rows = sampleTx.filter(tx =>
      isTxInActivePeriod(tx) && tx.type !== 'transfer' && !(tx.type === 'income' && tx.transferGroupId) && !isOpeningBalanceTx(tx) &&
      tx.date >= startDate && tx.date <= endDate
    );
    const income = rows.filter(tx => tx.type === 'income').reduce((sum, tx) => sum + tx.amount, 0);
    const expense = rows.filter(tx => tx.type === 'expense').reduce((sum, tx) => sum + tx.amount, 0);
    const [startYear, startMonth] = startDate.split('-').map(Number);
    const [endYear, endMonth] = endDate.split('-').map(Number);
    const monthCount = (endYear - startYear) * 12 + (endMonth - startMonth) + 1;
    document.getElementById('repAverageIncome').textContent = formatRp(income / monthCount);
    document.getElementById('repAverageExpense').textContent = formatRp(expense / monthCount);

    const start = new Date(`${startDate}T12:00:00`);
    const end = new Date(`${endDate}T12:00:00`);
    const periodDays = Math.round((end - start) / 86400000) + 1;
    const previousEnd = new Date(start);
    previousEnd.setDate(previousEnd.getDate() - 1);
    const previousStart = new Date(previousEnd);
    previousStart.setDate(previousStart.getDate() - periodDays + 1);
    const previousExpense = sampleTx.filter(tx => isTxInActivePeriod(tx) && tx.type === 'expense' && !isOpeningBalanceTx(tx) &&
      tx.date >= toISODate(previousStart) && tx.date <= toISODate(previousEnd)
    ).reduce((sum, tx) => sum + tx.amount, 0);
    const change = previousExpense ? Math.round((expense - previousExpense) / previousExpense * 100) : null;
    const trendLabel = change === null ? 'Belum ada data' :
      `${change > 0 ? '+' : ''}${change}% vs periode sebelumnya`;
    document.getElementById('repTrend').textContent = trendLabel;
    const categoryBreakdown = buildExpenseSummary(rows, 'category', expense);
    const accountBreakdown = buildExpenseSummary(rows, 'account', expense);
    const reportTransactions = [...rows]
      .sort((left, right) => right.date.localeCompare(left.date) ||
        String(right.time || '').localeCompare(String(left.time || '')))
      .map(tx => ({
        date: tx.date,
        time: tx.time || '',
        type: tx.type,
        amount: tx.amount,
        merchant: tx.merchant || tx.category,
        category: tx.category,
        account: tx.account,
        note: tx.note || ''
      }));

    const dimension = reportGrouping;
    const label = { category: 'Kategori', account: 'Akun', merchant: 'Merchant' }[dimension];
    document.getElementById('repBreakdownTitle').textContent = `Pengeluaran per ${label}`;
    const grouped = new Map();
    rows.filter(tx => tx.type === 'expense').forEach(tx => {
      const key = String(tx[dimension] || 'Lainnya');
      grouped.set(key, (grouped.get(key) || 0) + tx.amount);
    });
    const rankedBreakdown = [...grouped.entries()].sort((a, b) => b[1] - a[1]);
    const otherCategoryKeys = rankedBreakdown.length > 6 ? rankedBreakdown.slice(5).map(([k]) => k) : null;
    const breakdown = otherCategoryKeys
      ? [
          ...rankedBreakdown.slice(0, 5),
          ['Kategori lain', rankedBreakdown.slice(5).reduce((sum, [, amount]) => sum + amount, 0)]
        ]
      : rankedBreakdown;
    currentReportExportData = {
      startDate,
      endDate,
      grouping: label,
      income,
      expense,
      net: income - expense,
      averageIncome: income / monthCount,
      averageExpense: expense / monthCount,
      trend: trendLabel,
      categoryBreakdown,
      accountBreakdown,
      transactions: reportTransactions,
      breakdown: breakdown.map(([name, amount]) => ({
        name,
        amount,
        percent: expense ? Math.round(amount / expense * 100) : 0
      }))
    };
    reportOtherCategoryKeys = otherCategoryKeys;
    const donut = document.getElementById('repDonutChart');
    const donutSvgEl = document.getElementById('repDonutSvg');
    const donutHole = donut ? donut.querySelector('.donut-chart-hole') : null;
    const chartColors = ['#2563eb', '#f97316', '#3b82f6', '#a855f7', '#e11d48', '#f59e0b'];
    // Donut chart: agregasi 5 teratas + "Lainnya" hanya untuk grafik (daftar kartu & data/export tetap).
    if (donutSvgEl) {
      renderReportDonut({
        svgContainer: donutSvgEl,
        centerContainer: donutHole,
        items: rankedBreakdown.map(([name, amount]) => ({ name, amount })),
        total: expense,
        colors: chartColors,
        ariaLabel: expense ? `Komposisi pengeluaran ${formatRp(expense)}` : 'Belum ada pengeluaran',
        centerTotalText: formatRp(expense),
        resetKey: `report|${reportGrouping}|${startDate}|${endDate}|${expense}|${rankedBreakdown.length}`,
        onSelect: (idx, chartItems) => {
          const rows = document.querySelectorAll('#repBreakdown .nt-row');
          rows.forEach((row) => row.classList.remove('is-selected', 'is-dimmed'));
          if (idx < 0 || !rows.length) return;
          const isOther = chartItems[idx] && chartItems[idx].name === 'Lainnya';
          if (isOther) {
            // irisan "Lainnya" (gabungan sisa): sorot kartu yang merepresentasikan sisanya
            rows.forEach((row, i) => {
              const sel = (rows.length > 5 && i >= 5); // kartu agregat "Kategori lain"/sisa di daftar
              row.classList.toggle(sel ? 'is-selected' : 'is-dimmed', true);
            });
          } else {
            rows.forEach((row, i) => {
              row.classList.toggle(i === idx ? 'is-selected' : 'is-dimmed', true);
            });
          }
        }
      });
    }
    if (donut) donut.setAttribute('aria-label', expense ? `Komposisi pengeluaran ${formatRp(expense)}` : 'Belum ada pengeluaran');
    const cardPalette = ['#2563eb', '#f97316', '#3b82f6', '#a855f7', '#e11d48', '#f59e0b', '#6366f1', '#60a5fa'];
    if (breakdown.length) {
      document.getElementById('repBreakdown').innerHTML = breakdown.map(([key, amount], index) => {
        const color = cardPalette[index % cardPalette.length];
        // Kategori pakai ikon kategori; akun pakai ikon jenis akun; merchant pakai ikon toko.
        const icon = dimension === 'category'
          ? categoryIconName(key)
          : dimension === 'account'
            ? (accountTypeIcons[inferAccountType(key)] || 'fa-wallet')
            : 'fa-store';
        const pct = expense ? Math.round(amount / expense * 100) : 0;
        const safeName = escapeHTML(key);
        const argName = escapeHTML(key);
        const clickDim = (key === 'Kategori lain' && dimension === 'category') ? 'category' : dimension;
        return `<div class="nt-row" style="--c:${color}" onclick="openReportDetail('${clickDim}', '${argName}', ${amount})" role="button" aria-label="Lihat ${safeName}">
          <span class="nt-ico"><i class="fas ${icon}" style="font-size:20px;color:${color}"></i></span>
          <div class="nt-rt"><b>${safeName}</b><span>${pct}% · - ${formatRp(amount)}</span></div>
          <button class="nt-go" aria-hidden="true"><svg class="nt-i" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
        </div>`;
      }).join('');
    } else {
      document.getElementById('repBreakdown').innerHTML = '<p class="text-slate-500 text-center py-6">Belum ada pengeluaran pada periode ini.</p>';
    };

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const reportMonthCount = (end.getFullYear() - start.getFullYear()) * 12 +
      end.getMonth() - start.getMonth() + 1;
    const displayMonthCount = Math.max(6, reportMonthCount);
    const firstChartMonth = new Date(
      end.getFullYear(),
      end.getMonth() - displayMonthCount + 1,
      1
    );
    const months = [];
    for (let month = firstChartMonth;
      month <= new Date(end.getFullYear(), end.getMonth(), 1);
      month = new Date(month.getFullYear(), month.getMonth() + 1, 1)) {
      months.push(month);
    }
    const monthlyTotals = months.map(month => {
      const prefix = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
      const monthStart = `${prefix}-01`;
      const monthEnd = toISODate(new Date(month.getFullYear(), month.getMonth() + 1, 0));
      const fromDate = prefix === startDate.slice(0, 7) ? startDate : monthStart;
      const toDate = prefix === endDate.slice(0, 7) ? endDate : monthEnd;
      const items = sampleTx.filter(tx =>
        isTxInActivePeriod(tx) && tx.type !== 'transfer' && !(tx.type === 'income' && tx.transferGroupId) && !isOpeningBalanceTx(tx) &&
        tx.date >= fromDate && tx.date <= toDate
      );
      const monthExpenses = items.filter(tx => tx.type === 'expense');
      return {
        month,
        income: items.filter(tx => tx.type === 'income').reduce((sum, tx) => sum + tx.amount, 0),
        expense: monthExpenses.reduce((sum, tx) => sum + tx.amount, 0)
      };
    });
    const trendSeries = [
      { name: 'Masuk', key: 'income', color: '#3b82f6' },
      { name: 'Keluar', key: 'expense', color: '#e11d48' }
    ];
    const hasTrendData = monthlyTotals.some(item => item.income > 0 || item.expense > 0);
    document.getElementById('repTrendContext').textContent =
      `Menampilkan ${months.length} bulan hingga ${monthNames[end.getMonth()]} ${end.getFullYear()} · masuk & keluar`;
    const trendLegend = document.getElementById('repTrendLegend');
    if (trendLegend) {
      trendLegend.innerHTML = hasTrendData
        ? trendSeries.map(series =>
          `<span class="flex items-center gap-1 min-w-0"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${series.color}"></span><span class="truncate">${series.name}</span></span>`
        ).join('')
        : '<span class="text-slate-400">Belum ada data</span>';
    }
    const chartW = 320;
    const chartH = 132;
    const padX = 10;
    const padTop = 12;
    const padBottom = 20;
    const plotW = chartW - padX * 2;
    const plotH = chartH - padTop - padBottom;
    const maxMonthly = Math.max(
      ...monthlyTotals.flatMap(item => [item.income, item.expense]),
      1
    );
    const stepX = months.length > 1 ? plotW / (months.length - 1) : 0;
    const xAt = index => padX + stepX * index;
    const yAt = value => padTop + plotH - (value / maxMonthly) * plotH;
    const gridLines = [0, 0.5, 1].map(ratio => {
      const y = padTop + plotH * ratio;
      return `<line x1="${padX}" y1="${y.toFixed(1)}" x2="${(chartW - padX).toFixed(1)}" y2="${y.toFixed(1)}" class="report-line-grid" />`;
    }).join('');
    const seriesLines = trendSeries.map(series => {
      const points = monthlyTotals.map((item, i) =>
        `${xAt(i).toFixed(1)},${yAt(item[series.key]).toFixed(1)}`
      ).join(' ');
      const dots = monthlyTotals.map((item, i) =>
        `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(item[series.key]).toFixed(1)}" r="2.4" fill="${series.color}" />`
      ).join('');
      return `<polyline points="${points}" fill="none" stroke="${series.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />${dots}`;
    }).join('');
    const monthLabels = monthlyTotals.map((item, i) =>
      `<text x="${xAt(i).toFixed(1)}" y="${(chartH - 6).toFixed(1)}" text-anchor="middle" class="report-line-label">${monthNames[item.month.getMonth()]}</text>`
    ).join('');
    document.getElementById('repTrendGraph').innerHTML = hasTrendData
      ? `<svg class="report-line-chart" viewBox="0 0 ${chartW} ${chartH}" role="img" aria-label="Tren bulanan pemasukan dan pengeluaran">${gridLines}${seriesLines}${monthLabels}</svg>`
      : '<p class="text-slate-400 text-xs py-6 text-center">Belum ada data pemasukan atau pengeluaran untuk grafik.</p>';
  }


  function buildExpenseSummary(rows, dimension, totalExpense) {
    const grouped = new Map();
    rows.filter(tx => tx.type === 'expense').forEach(tx => {
      const name = String(tx[dimension] || 'Lainnya');
      const current = grouped.get(name) || { name, amount: 0, count: 0 };
      current.amount += tx.amount;
      current.count += 1;
      grouped.set(name, current);
    });
    return [...grouped.values()]
      .sort((left, right) => right.amount - left.amount)
      .map(item => ({
        ...item,
        percent: totalExpense ? Math.round(item.amount / totalExpense * 100) : 0
      }));
  }

  let exportPeriodState = { year: null, periods: [] };

  // Daftar periode memakai getPeriodInfo() yang sama dengan Budget/Laporan, hanya
  // tanggal acuannya yang diganti ke tanggal transaksi. Tahun diambil dari tanggal
  // akhir periode (periode lintas tahun mengikuti tahunnya yang akhir).
  function buildExportPeriods() {
    const currentEnd = getPeriodInfo().endKey;
    const byKey = new Map();
    sampleTx.forEach(tx => {
      if (!isTxInActivePeriod(tx)) return;
      const date = String(tx?.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const ref = new Date(`${date}T12:00:00`);
      if (Number.isNaN(ref.getTime())) return;
      const period = getPeriodInfo(ref);
      if (period.startKey > currentEnd) return;
      if (!byKey.has(period.startKey)) {
        byKey.set(period.startKey, {
          startKey: period.startKey,
          endKey: period.endKey,
          label: period.label,
          year: Number(period.endKey.slice(0, 4)),
          count: 0
        });
      }
      byKey.get(period.startKey).count += 1;
    });
    return [...byKey.values()].sort((a, b) => b.startKey.localeCompare(a.startKey));
  }

  function openExportPeriodSheet() {
    const periods = buildExportPeriods();
    const currentYear = Number(getPeriodInfo().endKey.slice(0, 4));
    const years = [...new Set(periods.map(p => p.year))].sort((a, b) => b - a);
    exportPeriodState = {
      year: years.includes(currentYear) ? currentYear : (years[0] || null),
      periods
    };
    const errorEl = document.getElementById('exportCustomError');
    if (errorEl) { errorEl.textContent = ''; errorEl.classList.add('hidden'); }
    renderExportPeriodSheet();
    document.getElementById('exportPeriodModal')?.classList.add('show');
  }

  function closeExportPeriodSheet() {
    document.getElementById('exportPeriodModal')?.classList.remove('show');
  }

  function setExportPeriodYear(year) {
    exportPeriodState.year = Number(year);
    renderExportPeriodSheet();
  }

  function renderExportPeriodSheet() {
    const yearsEl = document.getElementById('exportPeriodYears');
    const listEl = document.getElementById('exportPeriodList');
    if (!yearsEl || !listEl) return;
    const { year, periods } = exportPeriodState;
    yearsEl.innerHTML = [...new Set(periods.map(p => p.year))].sort((a, b) => b - a)
      .map(y => `<button type="button" class="date-chip${y === year ? ' active' : ''}" onclick="setExportPeriodYear(${y})">${y}</button>`)
      .join('');
    const items = periods.filter(p => p.year === year).map(p =>
      `<button type="button" class="export-period-item" onclick="exportTransactionsInRange('${p.startKey}', '${p.endKey}')">
        <span class="export-period-info"><b>${escapeHTML(p.label)}</b><span>${p.count} transaksi</span></span>
        <i class="fas fa-chevron-right export-period-arrow" aria-hidden="true"></i>
      </button>`
    ).join('');
    listEl.innerHTML =
      `<button type="button" class="export-period-item export-period-all" onclick="exportTransactionsInRange('', '')">
        <span class="export-period-info"><b>Semua data</b><span>${sampleTx.filter(isTxInActivePeriod).length} transaksi</span></span>
        <i class="fas fa-chevron-right export-period-arrow" aria-hidden="true"></i>
      </button>` + items;
  }

  async function exportTransactionsInRange(startKey, endKey) {
    const inMode = sampleTx.filter(isTxInActivePeriod);
    const filtered = startKey && endKey
      ? inMode.filter(tx => String(tx.date || '').slice(0, 10) >= startKey && String(tx.date || '').slice(0, 10) <= endKey)
      : inMode.slice();
    if (!filtered.length) {
      await window.alert('Tidak ada transaksi di periode ini');
      return;
    }
    closeExportPeriodSheet();
    const filename = (startKey && endKey) ? `kasku-transaksi-${startKey}_${endKey}.csv` : undefined;
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      if (!window.KasKuReportExport?.exportCsv) {
        await window.alert('Ekspor CSV tidak tersedia pada versi ini.');
        return;
      }
      try {
        const result = await window.KasKuReportExport.exportCsv(filtered, filename);
        await window.alert(result.location === 'download'
          ? `File CSV berhasil disimpan di folder Download perangkat.\nLokasi: ${result.displayPath}`
          : `File CSV diunduh: ${result.filename}`);
      } catch (error) {
        console.error('KasKu CSV export failed', error);
        await window.alert('Ekspor CSV gagal. Silakan coba lagi.');
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  async function exportTransactionsCustom() {
    const startKey = document.getElementById('exportCustomStart')?.value || '';
    const endKey = document.getElementById('exportCustomEnd')?.value || '';
    const errorEl = document.getElementById('exportCustomError');
    const showError = message => {
      if (!errorEl) return;
      errorEl.textContent = message;
      errorEl.classList.remove('hidden');
    };
    if (!startKey || !endKey) {
      showError('Pilih tanggal mulai dan akhir.');
      return;
    }
    if (startKey > endKey) {
      showError('Tanggal mulai harus sama atau lebih awal dari tanggal akhir.');
      return;
    }
    if (errorEl) { errorEl.textContent = ''; errorEl.classList.add('hidden'); }
    await exportTransactionsInRange(startKey, endKey);
  }

  async function exportTransactions() {
    openExportPeriodSheet();
  }

  async function exportReportPdf() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      if (!currentReportExportData) {
        await window.alert('Pilih rentang tanggal laporan yang valid terlebih dahulu.');
        return;
      }
      try {
        const result = await window.KasKuReportExport.export(currentReportExportData);
        await window.alert(result.location === 'download'
          ? `PDF berhasil disimpan di folder Download perangkat.\nLokasi: ${result.displayPath}`
          : `PDF berhasil dibuat dan diunduh.\nLokasi: folder Download browser.\n${result.filename}`);
      } catch (error) {
        console.error('KasKu PDF export failed', error);
        await window.alert(`PDF gagal dibuat: ${error.message || 'Terjadi kesalahan.'}`);
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  function parseDelimitedCsv(text) {
    const source = text.replace(/^\uFEFF/, '');
    const firstLine = source.split(/\r?\n/, 1)[0];
    const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;

    for (let index = 0; index < source.length; index += 1) {
      const character = source[index];
      if (character === '"') {
        if (quoted && source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = !quoted;
        }
      } else if (character === delimiter && !quoted) {
        row.push(field);
        field = '';
      } else if ((character === '\n' || character === '\r') && !quoted) {
        if (character === '\r' && source[index + 1] === '\n') index += 1;
        row.push(field);
        if (row.some(value => value.trim())) rows.push(row);
        row = [];
        field = '';
      } else {
        field += character;
      }
    }
    if (quoted) throw new Error('CSV memiliki tanda kutip yang tidak berpasangan.');
    row.push(field);
    if (row.some(value => value.trim())) rows.push(row);
    return rows;
  }

  // ==================== KEYPAD NOMINAL (KOMPONEN BERSAMA) ====================
  const moneyKeypadState = {
    root: null,
    input: null,
    holdTimer: null,
    longFired: false,
    ready: false,
    // Model nilai per input: digit terbaru langsung ditulis di sini pada setiap
    // ketukan keypad, tidak menunggu blur atau tombol "Selesai".
    values: new WeakMap(),
    // Waktu tap yang membuka keypad. Dipakai untuk mengenali click "bayangan"
    // dari tap yang sama setelah bottom sheet bergeser karena keypad muncul.
    tapOpenedAt: 0
  };

  const MONEY_MAX_DIGITS = 13;

  function moneyKeypadRoot() {
    if (!moneyKeypadState.root) moneyKeypadState.root = document.getElementById('moneyKeypad');
    return moneyKeypadState.root;
  }

  function moneyKeypadDigits(input) {
    return String((input && input.value) || '').replace(/\D/g, '');
  }

  function moneyKeypadMaxDigits(input) {
    const custom = Number(input && input.dataset.moneyMax);
    return Number.isInteger(custom) && custom > 0 ? custom : MONEY_MAX_DIGITS;
  }

  function moneyKeypadHaptic(pattern = 10) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (error) {
      logAppError('KasKu keypad haptic failed', error);
    }
  }

  // Tulis digit mentah lalu biarkan formatter input yang sudah ada merapikan
  // tampilan (Rp + ribuan), sehingga logika penyimpanan tidak berubah.
  function moneyKeypadSetDigits(input, digits) {
    if (!input) return;
    const max = moneyKeypadMaxDigits(input);
    let next = String(digits || '').replace(/\D/g, '');
    if (next.length > max) next = next.slice(0, max);
    const negative = String(input.value || '').trimStart().startsWith('-');
    moneyKeypadState.values.set(input, next);
    input.value = (negative ? '-' : '') + next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // Digit terbaru dari model/DOM (model diutamakan selama masih sinkron).
  function moneyInputDigits(input) {
    if (!(input instanceof HTMLInputElement)) return '';
    const domDigits = moneyKeypadDigits(input);
    const staged = moneyKeypadState.values.get(input);
    // Nilai DOM bisa diubah di luar keypad (mis. form direset): DOM menang.
    const digits = staged !== undefined && staged === domDigits ? staged : domDigits;
    const normalized = digits.slice(0, moneyKeypadMaxDigits(input));
    moneyKeypadState.values.set(input, normalized);
    return normalized;
  }

  // Commit sinkron: pastikan model & tampilan memakai digit terbaru sebelum
  // handler Simpan membaca nominal. Aman dipanggil kapan pun (termasuk saat
  // keypad masih terbuka).
  function moneyInputCommit(input) {
    const digits = moneyInputDigits(input);
    if (!(input instanceof HTMLInputElement)) return digits;
    if (moneyKeypadDigits(input) !== digits) {
      const negative = String(input.value || '').trimStart().startsWith('-');
      input.value = (negative ? '-' : '') + digits;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return digits;
  }

  function moneyInputSetDigits(input, digits) {
    if (!(input instanceof HTMLInputElement)) return;
    const normalized = String(digits ?? '').replace(/\D/g, '').slice(0, moneyKeypadMaxDigits(input));
    moneyKeypadState.values.set(input, normalized);
    input.value = normalized;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // API bersama untuk handler Simpan (budget total, kategori, sub kategori).
  window.KasKuMoneyInput = {
    commit: input => moneyInputCommit(input),
    amount: input => Number(moneyInputCommit(input)) || 0,
    setAmount: (input, amount) => moneyInputSetDigits(
      input,
      String(Math.round(Number(amount) || 0) || '')
    ),
    clear: input => moneyInputSetDigits(input, '')
  };

  function moneyKeypadAppend(input, addition) {
    if (!input) return;
    let digits = moneyKeypadDigits(input);
    if (!digits || digits === '0') digits = '';
    // Angka 0 harus bisa diketik langsung. Sebelumnya menekan "0" pada kolom
    // kosong/0 diabaikan, sehingga saldo negatif yang dikosongkan saat keypad
    // dibuka tidak bisa dijadikan 0 dan nilainya "lompat" kembali ke default.
    // "000" pada kolom kosong cukup ditulis sebagai satu "0".
    if (!digits && addition === '000') addition = '0';
    const candidate = digits + addition;
    if (candidate.length > moneyKeypadMaxDigits(input)) {
      moneyKeypadHaptic(25);
      return;
    }
    moneyKeypadSetDigits(input, candidate);
    moneyKeypadHaptic();
  }

  function moneyKeypadBackspace(input) {
    if (!input) return;
    const digits = moneyKeypadDigits(input);
    if (!digits) {
      moneyKeypadHaptic();
      return;
    }
    moneyKeypadSetDigits(input, digits.slice(0, -1));
    moneyKeypadHaptic();
  }

  function moneyKeypadSyncOffset() {
    const root = moneyKeypadRoot();
    const app = document.getElementById('app');
    if (!root || !app) return;
    const height = root.hidden ? 0 : Math.ceil(root.getBoundingClientRect().height);
    app.style.setProperty('--kasku-keypad-offset', `${height}px`);
  }

  // Garis kursor berkedip di ujung nominal aktif (P2.1), seperti kolom teks biasa.
  const nominalCaretState = { el: null, input: null, canvas: null, frame: null };

  function nominalCaretSync() {
    const input = nominalCaretState.input;
    const el = nominalCaretState.el;
    if (!input || !el || !input.isConnected || !el.parentElement) return;
    const style = getComputedStyle(input);
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    const contentWidth = Math.max(0, input.offsetWidth - paddingLeft - paddingRight);
    if (!nominalCaretState.canvas) nominalCaretState.canvas = document.createElement('canvas');
    const context = nominalCaretState.canvas.getContext('2d');
    let textWidth = 0;
    if (context) {
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      textWidth = Math.min(contentWidth, context.measureText(String(input.value || '')).width);
    }
    // Ikuti perataan teks yang berlaku agar kursor menempel di belakang digit
    // terakhir (bukan di tepi kanan field). Perataan angka sendiri tidak diubah.
    const align = style.textAlign;
    let textStart = paddingLeft;
    if (align === 'right' || align === 'end') {
      textStart = paddingLeft + contentWidth - textWidth;
    } else if (align === 'center') {
      textStart = paddingLeft + Math.max(0, (contentWidth - textWidth) / 2);
    }
    const fontSize = parseFloat(style.fontSize) || 20;
    const height = Math.max(20, Math.min(input.offsetHeight - 14, fontSize * 1.1));
    el.style.left = `${input.offsetLeft + textStart + textWidth + 2}px`;
    el.style.top = `${input.offsetTop + (input.offsetHeight - height) / 2}px`;
    el.style.height = `${height}px`;
  }

  function scheduleNominalCaretSync() {
    nominalCaretSync();
    if (nominalCaretState.frame !== null) cancelAnimationFrame(nominalCaretState.frame);
    nominalCaretState.frame = requestAnimationFrame(() => {
      nominalCaretState.frame = null;
      nominalCaretSync();
    });
  }

  function hideNominalCaret() {
    const input = nominalCaretState.input;
    if (input) input.removeEventListener('input', scheduleNominalCaretSync);
    nominalCaretState.input = null;
    if (nominalCaretState.frame !== null) {
      cancelAnimationFrame(nominalCaretState.frame);
      nominalCaretState.frame = null;
    }
    const el = nominalCaretState.el;
    if (el && el.parentElement) el.parentElement.removeChild(el);
  }

  function showNominalCaret(input) {
    hideNominalCaret();
    const parent = input.parentElement;
    if (!parent) return;
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    if (!nominalCaretState.el) {
      const el = document.createElement('span');
      el.className = 'nominal-caret';
      el.setAttribute('aria-hidden', 'true');
      nominalCaretState.el = el;
    }
    parent.appendChild(nominalCaretState.el);
    nominalCaretState.input = input;
    input.addEventListener('input', scheduleNominalCaretSync);
    scheduleNominalCaretSync();
  }

  function openMoneyKeypad(input) {
    const root = moneyKeypadRoot();
    if (!root || !input) return;
    // Nilai default negatif (mis. akun baru dengan riwayat CSV negatif) tidak bisa
    // diketik dengan keypad angka positif: kosongkan agar user mengetik dari awal.
    // Nilai kosong tetap berarti nilai default, jadi data tidak berubah.
    if (input instanceof HTMLInputElement && input.matches('.import-amount-input') &&
      String(input.value || '').trim().startsWith('-')) {
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    moneyKeypadState.values.set(input, moneyKeypadDigits(input));
    moneyKeypadState.input = input;
    input.classList.add('kasku-nominal-aktif');
    showNominalCaret(input);
    root.hidden = false;
    document.getElementById('app')?.classList.add('keypad-open');
    moneyKeypadSyncOffset();
    requestAnimationFrame(() => {
      moneyKeypadSyncOffset();
      // Geser daftar HANYA bila field tertutup keypad / di luar layar.
      // Selalu memanggil scrollIntoView({block:'center'}) membuat daftar panjang
      // "loncat" setiap kali field disentuh walaupun field sudah terlihat.
      const root = moneyKeypadRoot();
      const keypadTop = root && !root.hidden
        ? root.getBoundingClientRect().top : window.innerHeight;
      const rect = input.getBoundingClientRect();
      if (rect.top >= 0 && rect.bottom <= keypadTop - 8) return;
      try {
        input.scrollIntoView({ block: 'center', inline: 'nearest' });
      } catch (error) {
        /* scrollIntoView tidak didukung -> biarkan posisi layar tetap. */
      }
    });
  }

  function closeMoneyKeypad() {
    const root = moneyKeypadRoot();
    if (!root) return;
    if (moneyKeypadState.holdTimer) {
      clearTimeout(moneyKeypadState.holdTimer);
      moneyKeypadState.holdTimer = null;
    }
    // Lepas fokus agar tombol Back yang menutup keypad tidak membuat input
    // tetap difokus; tanpa ini tap berikutnya pada input yang sama tidak
    // memicu focusin dan keypad tidak muncul kembali.
    moneyKeypadState.input?.blur();
    moneyKeypadState.input?.classList.remove('kasku-nominal-aktif');
    hideNominalCaret();
    root.hidden = true;
    moneyKeypadState.input = null;
    moneyKeypadState.longFired = false;
    const app = document.getElementById('app');
    app?.classList.remove('keypad-open');
    app?.style.removeProperty('--kasku-keypad-offset');
  }

  function isMoneyKeypadOpen() {
    const root = moneyKeypadRoot();
    return Boolean(root && !root.hidden);
  }

  function moneyKeypadDone() {
    const input = moneyKeypadState.input;
    const digits = moneyInputCommit(input);
    closeMoneyKeypad();
    if (!input) return;
    input.blur();
  }

  function moneyKeypadHandleKey(key) {
    const input = moneyKeypadState.input;
    if (!input) return;
    if (key === 'del') {
      moneyKeypadBackspace(input);
      return;
    }
    if (key === 'done') {
      moneyKeypadDone();
      return;
    }
    moneyKeypadAppend(input, key);
  }

  function initMoneyKeypad() {
    const root = moneyKeypadRoot();
    if (!root || moneyKeypadState.ready) return;
    moneyKeypadState.ready = true;

    // Mencegah tombol keypad merebut fokus dari input nominal.
    root.addEventListener('mousedown', event => event.preventDefault());
    root.addEventListener('contextmenu', event => event.preventDefault());

    root.addEventListener('click', event => {
      const button = event.target.closest('.money-key');
      if (!button || !root.contains(button)) return;
      const key = button.dataset.key;
      if (!key) return;
      if (key === 'del' && moneyKeypadState.longFired) {
        moneyKeypadState.longFired = false;
        return;
      }
      moneyKeypadHandleKey(key);
    });

    const deleteButton = root.querySelector('.money-key[data-key="del"]');
    if (deleteButton) {
      deleteButton.addEventListener('pointerdown', () => {
        moneyKeypadState.longFired = false;
        if (moneyKeypadState.holdTimer) clearTimeout(moneyKeypadState.holdTimer);
        moneyKeypadState.holdTimer = setTimeout(() => {
          moneyKeypadState.holdTimer = null;
          moneyKeypadState.longFired = true;
          moneyKeypadSetDigits(moneyKeypadState.input, '');
          moneyKeypadHaptic(20);
        }, 600);
      });
      const release = () => {
        if (moneyKeypadState.holdTimer) {
          clearTimeout(moneyKeypadState.holdTimer);
          moneyKeypadState.holdTimer = null;
        }
      };
      deleteButton.addEventListener('pointerup', release);
      deleteButton.addEventListener('pointercancel', release);
      deleteButton.addEventListener('pointerleave', release);
    }
  }

  function handleMoneyFocus(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.closest('#moneyKeypad')) {
      // Fokus masuk ke keypad: kembalikan fokus ke input nominal.
      if (moneyKeypadState.input && document.activeElement !== moneyKeypadState.input) {
        moneyKeypadState.input.focus();
      }
      return;
    }
    if (target instanceof HTMLInputElement && target.hasAttribute('data-money-input')) {
      initMoneyKeypad();
      openMoneyKeypad(target);
      return;
    }
    // Jangan tutup keypad saat fokus pindah ke tombol/chip (bukan kolom teks).
    // Di Android, focusin terjadi sebelum click: menutup keypad di sini menghapus
    // padding keypad, tombol Simpan bergeser, lalu click mendarat di backdrop
    // sehingga nilai tidak tersimpan. Keypad ditutup setelah click (lihat listener
    // 'click' di bawah) agar aksi tombol/chip tetap tereksekusi.
    const isTextField = target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target.isContentEditable === true;
    if (isTextField && isMoneyKeypadOpen()) closeMoneyKeypad();
  }

  // Tap pada kolom nominal: catat waktunya. Saat keypad muncul, bottom sheet
  // ikut bergeser sehingga click dari tap yang sama bisa mendarat di backdrop.
  // Click itu bukan tap luar dan tidak boleh menutup keypad/modal.
  document.addEventListener('pointerdown', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest('[data-money-input]') && !isMoneyKeypadOpen()) {
      moneyKeypadState.tapOpenedAt = Date.now();
    }
  }, true);

  // Tutup keypad setelah click selesai, bukan saat focusin. Capture dipakai agar
  // keypad tetap tertutup walau handler tombol memanggil stopPropagation, tanpa
  // membatalkan click yang sudah ditujukan ke tombol tersebut.
  document.addEventListener('click', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    // Click bayangan dari tap pembuka keypad (lihat listener pointerdown).
    // Hanya dalam jeda singkat setelah keypad dibuka, dan hanya bila click tidak
    // mendarat di kolom nominal itu sendiri.
    if (moneyKeypadState.tapOpenedAt && Date.now() - moneyKeypadState.tapOpenedAt < 1000) {
      moneyKeypadState.tapOpenedAt = 0;
      if (!target.closest('[data-money-input]')) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    if (!isMoneyKeypadOpen()) return;
    if (target.closest('#moneyKeypad')) return;
    if (target.closest('[data-money-input]')) return;
    // Tap pada label input nominal akan memfokuskan input (keypad dibuka);
    // jangan langsung ditutup lagi.
    const label = target.closest('label[for]');
    if (label) {
      const control = document.getElementById(label.getAttribute('for'));
      if (control && control.hasAttribute('data-money-input')) return;
    }
    closeMoneyKeypad();
  }, true);

  function importedDate(value) {
    const input = value.trim();
    const iso = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const us = input.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const parts = iso
      ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
      : us ? [Number(us[3]), Number(us[1]), Number(us[2])] : null;
    if (!parts) throw new Error(`Tanggal "${input}" tidak dikenali.`);
    const [year, month, day] = parts;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      throw new Error(`Tanggal "${input}" tidak valid.`);
    }
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const LAST_IMPORT_KEY = 'kasku.last-import.v1';
  let importSession = null;
  let lastImportSnapshot = null;
  let importAggCache = null;

  // Transaksi "Saldo awal" tidak boleh dihitung sebagai pemasukan/pengeluaran di laporan.
  function isOpeningBalanceTx(transaction) {
    return Boolean(transaction) &&
      (transaction.openingBalance === true ||
        transaction.category === 'Saldo awal' ||
        transaction.category === 'Penyesuaian saldo');
  }

  function todayISODate() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  function addDaysISO(iso, days) {
    const [year, month, day] = String(iso).split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + days));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }

  function formatImportSignedRp(value) {
    const amount = Math.round(Number(value) || 0);
    return `${amount > 0 ? '+' : amount < 0 ? '-' : ''}Rp ${Math.abs(amount).toLocaleString('id-ID')}`;
  }

  function importFormatAmount(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '';
    // Nol harus tampil sebagai "0", bukan kosong. Field kosong dibaca sebagai
    // "pakai nilai default" oleh onImportAmountInput, sehingga saldo 0 yang
    // ditimpa saat fokus berpindah akan kembali ke saldo semula.
    return Math.round(amount).toLocaleString('id-ID');
  }

  function parseImportAmount(value) {
    const digits = String(value ?? '').replace(/\D/g, '');
    if (!digits) return 0;
    const amount = Number(digits);
    return Number.isSafeInteger(amount) ? amount : 0;
  }

  function normalizeAccountKey(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function levenshteinDistance(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let row = 1; row <= a.length; row += 1) {
      const current = [row];
      for (let column = 1; column <= b.length; column += 1) {
        const cost = a[row - 1] === b[column - 1] ? 0 : 1;
        current[column] = Math.min(
          previous[column] + 1,
          current[column - 1] + 1,
          previous[column - 1] + cost
        );
      }
      previous = current;
    }
    return previous[b.length];
  }

  function accountNameSimilarity(left, right) {
    const a = normalizeAccountKey(left);
    const b = normalizeAccountKey(right);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.includes(b) || b.includes(a)) return 0.85;
    return 1 - levenshteinDistance(a, b) / Math.max(a.length, b.length);
  }

  function suggestImportDestination(name) {
    let best = null;
    for (const account of accounts) {
      const score = accountNameSimilarity(name, account.name);
      if (!best || score > best.score) best = { name: account.name, score };
    }
    if (best && best.score >= 0.6) return { destKey: `existing:${best.name}`, destName: best.name };
    return { destKey: `new:${name}`, destName: name };
  }

  const importBrandNames = {
    seabank: 'SeaBank', bca: 'BCA', bcadigital: 'BCA Digital', bni: 'BNI', bri: 'BRI',
    mandiri: 'Mandiri', cimb: 'CIMB Niaga', permata: 'Permata', danamon: 'Danamon',
    maybank: 'Maybank', hsbc: 'HSBC', jago: 'Bank Jago', krom: 'Krom Bank', jenius: 'Jenius',
    blu: 'blu', neobank: 'Neo Bank', neo: 'Neo Bank', allobank: 'Allo Bank', superbank: 'Superbank',
    shopeepay: 'ShopeePay', gopay: 'GoPay', ovo: 'OVO', dana: 'DANA', linkaja: 'LinkAja',
    jaklingko: 'JakLingko', flazz: 'Flazz', tapcash: 'TapCash', brizzi: 'Brizzi',
    mandiriecash: 'Mandiri e-Cash', mandiriemoney: 'Mandiri e-Money',
    bibit: 'Bibit', stockbit: 'Stockbit', ajaib: 'Ajaib', pluang: 'Pluang'
  };

  function detectBrandLabel(name) {
    const key = normalizeAccountKey(name);
    for (const brand of Object.keys(importBrandNames)) {
      if (brand === 'dana' && key.includes('danamon')) continue;
      if (brand === 'bca' && key.includes('bcadigital')) continue;
      if (key.includes(brand)) return importBrandNames[brand];
    }
    return null;
  }

  // Parser tidak melempar error; baris bermasalah dikumpulkan agar bisa ditampilkan.
  function parseImportedCsv(text) {
    const result = { transactions: [], skipped: [], totalRows: 0, error: null };
    let rows;
    try {
      rows = parseDelimitedCsv(text);
    } catch (error) {
      result.error = error.message;
      return result;
    }
    if (rows.length < 2) {
      result.error = 'CSV tidak memiliki baris transaksi.';
      return result;
    }
    result.totalRows = rows.length - 1;
    const headers = rows[0].map(value => value.trim().replace(/^\uFEFF/, '').toLowerCase());
    const findColumn = (...names) => headers.findIndex(header => names.includes(header));
    const columns = {
      date: findColumn('date', 'tanggal'),
      flow: findColumn('flow', 'type', 'jenis'),
      merchant: findColumn('vendor', 'merchant'),
      note: findColumn('description', 'catatan', 'note'),
      account: findColumn('financial account', 'account', 'akun'),
      amount: findColumn('amount', 'nominal'),
      category: findColumn('category', 'kategori'),
      sub: findColumn('sub-category', 'subcategory', 'sub kategori', 'sub category', 'sub_category'),
      fromAccount: findColumn('from account', 'from_account', 'source account', 'akun asal'),
      toAccount: findColumn('to account', 'to_account', 'destination account', 'akun tujuan'),
      fee: findColumn('fee', 'biaya', 'biaya transfer')
    };
    const missing = ['date', 'flow', 'amount'].filter(name => columns[name] < 0);
    if (missing.length) {
      result.error = `CSV tidak memiliki kolom yang diperlukan: ${missing.join(', ')}.`;
      return result;
    }
    rows.slice(1).forEach((cells, index) => {
      const line = index + 2;
      const value = column => column < 0 ? '' : (cells[column] || '').trim();
      try {
        const flow = value(columns.flow).toLowerCase();
        const type = ['cr', 'credit', 'income', 'pemasukan'].includes(flow)
          ? 'income'
          : ['db', 'debit', 'expense', 'pengeluaran'].includes(flow) ? 'expense'
            : ['tf', 'tr', 'transfer', 'transferencia'].includes(flow) ? 'transfer' : null;
        if (!type) throw new Error(`jenis aliran "${value(columns.flow) || 'kosong'}" tidak dikenali`);
        const amountRaw = value(columns.amount);
        const amountDigits = amountRaw.replace(/[^\d]/g, '');
        const amount = Number(amountDigits || 0);
        // Nominal kosong atau "0" diterima (dibaca 0); teks tanpa angka tetap ditolak.
        if ((amountRaw && !amountDigits) || !Number.isSafeInteger(amount)) {
          throw new Error(`nominal "${amountRaw || 'kosong'}" tidak valid`);
        }
        const date = importedDate(value(columns.date));
        const account = value(columns.account);
        const route = account.match(/^(.+?)\s*(?:→|->|=>)\s*(.+)$/);
        const fromAccount = value(columns.fromAccount) || route?.[1]?.trim() || (type === 'transfer' ? account : '');
        const toAccount = value(columns.toAccount) || route?.[2]?.trim() || '';
        const feeDigits = value(columns.fee).replace(/[^\d]/g, '');
        const fee = feeDigits ? Number(feeDigits) : 0;
        const category = value(columns.category) || (type === 'transfer' ? 'Transfer' : '');
        if (type === 'transfer') {
          if (!fromAccount || !toAccount) throw new Error('akun asal/tujuan transfer tidak lengkap');
          if (fromAccount.toLowerCase() === toAccount.toLowerCase()) throw new Error('akun asal dan tujuan transfer sama');
          if (!Number.isSafeInteger(fee)) throw new Error('biaya transfer tidak valid');
        } else {
          if (!account) throw new Error('nama akun kosong');
          if (!category) throw new Error('kategori kosong');
        }
        result.transactions.push({
          type,
          amount,
          date,
          merchant: value(columns.merchant) === '-' ? '' : value(columns.merchant),
          category,
          sub: value(columns.sub),
          account: type === 'transfer' ? `${fromAccount} → ${toAccount}` : account,
          ...(type === 'transfer' ? { fromAccount, toAccount, fee } : {}),
          note: value(columns.note),
          time: '00:00'
        });
      } catch (error) {
        result.skipped.push({ line, reason: error.message });
      }
    });
    return result;
  }

  function importedTransactionKey(transaction) {
    if (transaction.type === 'transfer') {
      return [
        transaction.date, transaction.type, transaction.amount, transaction.fee || 0,
        (transaction.fromAccount || '').toLowerCase(), (transaction.toAccount || '').toLowerCase(),
        (transaction.note || '').toLowerCase()
      ].join('|');
    }
    return [
      transaction.date, transaction.type, transaction.amount,
      transaction.category.toLowerCase(), transaction.account.toLowerCase(),
      (transaction.merchant || '').toLowerCase(), (transaction.note || '').toLowerCase(),
      (transaction.sub || '').toLowerCase()
    ].join('|');
  }

  function importedTransactionContributions(transaction) {
    if (transaction.type === 'transfer') {
      return [
        { name: transaction.fromAccount, delta: -(transaction.amount + (transaction.fee || 0)) },
        { name: transaction.toAccount, delta: transaction.amount }
      ];
    }
    return [{
      name: transaction.account,
      delta: transaction.type === 'income' ? transaction.amount : -transaction.amount
    }];
  }

  function buildImportSession(parsed, fileName) {
    const session = {
      fileName: fileName || 'CSV',
      totalRows: parsed.totalRows,
      transactions: parsed.transactions,
      skipped: parsed.skipped,
      accounts: new Map(),
      accountOrder: [],
      mapping: new Map(),
      groups: new Map(),
      groupOrder: [],
      saldoEdited: false
    };
    for (const transaction of parsed.transactions) {
      for (const contribution of importedTransactionContributions(transaction)) {
        let entry = session.accounts.get(contribution.name);
        if (!entry) {
          entry = { name: contribution.name, count: 0, income: 0, expense: 0, net: 0 };
          session.accounts.set(contribution.name, entry);
          session.accountOrder.push(contribution.name);
        }
        entry.count += 1;
        if (contribution.delta >= 0) entry.income += contribution.delta;
        else entry.expense += -contribution.delta;
        entry.net = entry.income - entry.expense;
      }
    }
    const newKeyByLower = new Map();
    for (const csvName of session.accountOrder) {
      const suggestion = suggestImportDestination(csvName);
      let destKey = suggestion.destKey;
      if (destKey.startsWith('new:')) {
        const lower = destKey.slice('new:'.length).toLowerCase();
        if (newKeyByLower.has(lower)) destKey = newKeyByLower.get(lower);
        else newKeyByLower.set(lower, destKey);
      }
      const destName = destKey.startsWith('existing:')
        ? destKey.slice('existing:'.length)
        : destKey.slice('new:'.length);
      const type = inferAccountType(csvName) || 'Bank';
      session.mapping.set(csvName, { destKey, destName, type });
      if (!session.groups.has(destKey)) {
        session.groups.set(destKey, { opening: 0, actual: 0, mode: 'opening', type });
      }
    }
    rebuildImportGroupOrder(session);
    return session;
  }

  // Sesi impor bisa sudah dibuang (mis. pengguna keluar dari layar impor).
  // Semua akses ke importSession wajib aman terhadap kondisi tersebut.
  function getImportSession() {
    return importSession || null;
  }

  function rebuildImportGroupOrder(session) {
    if (!session || !session.mapping) return;
    const order = [];
    const seen = new Set();
    for (const mapping of session.mapping.values()) {
      if (seen.has(mapping.destKey)) continue;
      seen.add(mapping.destKey);
      order.push(mapping.destKey);
    }
    session.groupOrder = order;
  }

  function importGroupDestName(destKey) {
    if (destKey.startsWith('existing:')) return destKey.slice('existing:'.length);
    if (destKey.startsWith('new:')) return destKey.slice('new:'.length);
    return destKey;
  }

  function importGroupCsvNames(destKey) {
    const names = [];
    const session = getImportSession();
    if (!session) return names;
    for (const [csvName, mapping] of session.mapping) {
      if (mapping.destKey === destKey) names.push(csvName);
    }
    return names;
  }

  // Jumlah transaksi CSV pada satu grup tujuan (sebelum deduplikat).
  function importGroupCsvCount(destKey) {
    const session = getImportSession();
    if (!session) return 0;
    return importGroupCsvNames(destKey).reduce((sum, csvName) => {
      const entry = session.accounts.get(csvName);
      return sum + (entry ? entry.count : 0);
    }, 0);
  }

  function importRemapName(name) {
    const session = getImportSession();
    const mapping = session ? session.mapping.get(name) : null;
    return mapping ? mapping.destName : name;
  }

  function importRecordAccountNames(record) {
    return record.type === 'transfer' ? [record.fromAccount, record.toAccount] : [record.account];
  }

  // Kunci transaksi tanpa sub kategori. Dipakai untuk mengenali baris lama yang
  // belum punya sub kategori (mis. hasil ekspor versi lama) saat CSV yang sama
  // diimpor ulang.
  function importedTransactionBaseKey(transaction) {
    if (transaction.type === 'transfer') return importedTransactionKey(transaction);
    return [
      transaction.date, transaction.type, transaction.amount,
      transaction.category.toLowerCase(), transaction.account.toLowerCase(),
      // Vendor kosong dan vendor yang diisi nama kategori dianggap sama, karena
      // ekspor CSV KasKu menulis merchant = kategori saat vendor aslinya kosong.
      ((transaction.merchant || transaction.category || '')).toLowerCase(),
      (transaction.note || '').toLowerCase()
    ].join('|');
  }

  function importBuildRecords() {
    const records = [];
    const duplicates = [];
    const repairs = [];
    const session = getImportSession();
    if (!session) return { records, duplicates, repairs };
    const seen = new Set(sampleTx.map(importedTransactionKey));
    // Transaksi lama yang cocok (tanpa melihat sub kategori). Jika CSV membawa
    // sub kategori sedangkan baris lama kosong, isi sub kategori baris lama
    // (repair) alih-alih menambah transaksi duplikat.
    const existingByBase = new Map();
    for (const tx of sampleTx) {
      if (tx.type === 'transfer') continue;
      const baseKey = importedTransactionBaseKey(tx);
      if (!existingByBase.has(baseKey)) existingByBase.set(baseKey, []);
      existingByBase.get(baseKey).push({ tx, used: false });
    }
    for (const transaction of session.transactions) {
      let mapped;
      if (transaction.type === 'transfer') {
        const fromAccount = importRemapName(transaction.fromAccount);
        const toAccount = importRemapName(transaction.toAccount);
        if (fromAccount.toLowerCase() === toAccount.toLowerCase()) continue;
        mapped = { ...transaction, account: `${fromAccount} → ${toAccount}`, fromAccount, toAccount };
      } else {
        mapped = { ...transaction, account: importRemapName(transaction.account) };
      }
      const key = importedTransactionKey(mapped);
      if (seen.has(key)) {
        duplicates.push(mapped);
        continue;
      }
      const candidates = mapped.type === 'transfer'
        ? null
        : existingByBase.get(importedTransactionBaseKey(mapped));
      const match = candidates && candidates.find(item => !item.used);
      if (match) {
        match.used = true;
        const incomingSub = String(mapped.sub || '').trim();
        const storedSub = String(match.tx.sub || '').trim();
        if (incomingSub && !storedSub) {
          repairs.push({ id: match.tx.id, sub: incomingSub, previousSub: storedSub });
        }
        duplicates.push(mapped);
        continue;
      }
      seen.add(key);
      records.push(mapped);
    }
    return { records, duplicates, repairs };
  }

  function importEffectiveAggregates() {
    const built = importBuildRecords();
    const keyByName = new Map();
    const session = getImportSession();
    if (!session) return { built, byGroup: new Map() };
    for (const mapping of session.mapping.values()) keyByName.set(mapping.destName, mapping.destKey);
    const byGroup = new Map();
    for (const record of built.records) {
      for (const contribution of importedTransactionContributions(record)) {
        const destKey = keyByName.get(contribution.name);
        if (!destKey) continue;
        if (!byGroup.has(destKey)) byGroup.set(destKey, { count: 0, income: 0, expense: 0, net: 0 });
        const aggregate = byGroup.get(destKey);
        aggregate.count += 1;
        if (contribution.delta >= 0) aggregate.income += contribution.delta;
        else aggregate.expense += -contribution.delta;
        aggregate.net = aggregate.income - aggregate.expense;
      }
    }
    return { built, byGroup };
  }

  function computeImportAggregates() {
    if (!importSession) {
      importAggCache = { built: { records: [], duplicates: [], repairs: [] }, byGroup: new Map() };
      return importAggCache;
    }
    importAggCache = importEffectiveAggregates();
    return importAggCache;
  }

  function importGroupAggregate(destKey) {
    const cache = importAggCache || computeImportAggregates();
    const aggregate = cache.byGroup.get(destKey) || { count: 0, income: 0, expense: 0, net: 0 };
    const safe = value => (Number.isFinite(Number(value)) ? Number(value) : 0);
    return {
      count: safe(aggregate.count),
      income: safe(aggregate.income),
      expense: safe(aggregate.expense),
      net: safe(aggregate.net)
    };
  }

  function importGroupBase(destKey) {
    if (!importSession || !destKey.startsWith('existing:')) return 0;
    const name = destKey.slice('existing:'.length);
    const account = accounts.find(item => item.name === name);
    return account ? Math.round(Number(account.balance) || 0) : 0;
  }

  // Saldo awal hasil hitung dari saldo yang diketik:
  //   saldo_awal = saldo_diketik - perubahan_csv
  // Untuk akun lama, selisih terhadap saldo di aplikasi disimpan sebagai
  // penyesuaian saldo, sehingga nilai yang ditampilkan = saldo aplikasi + selisih.
  function importGroupOpening(destKey) {
    const session = getImportSession();
    if (!session) return 0;
    const group = session.groups.get(destKey);
    const raw = Number(group && group.opening);
    const delta = Number.isFinite(raw) ? Math.round(raw) : 0;
    return importGroupBase(destKey) + delta;
  }

  // Nilai field "Saldo akun saat ini".
  // Default: perubahan CSV (akun baru) atau saldo di aplikasi + perubahan CSV (akun lama).
  function importGroupCurrent(destKey) {
    const session = getImportSession();
    if (!session) return 0;
    return importGroupOpening(destKey) + importGroupAggregate(destKey).net;
  }

  function importDestinationIssues() {
    const issues = [];
    const newNames = new Map();
    const session = getImportSession();
    if (!session) return issues;
    for (const [csvName, mapping] of session.mapping) {
      if (mapping.destKey.startsWith('new:')) {
        const name = mapping.destName.trim();
        if (!name) {
          issues.push(`"${csvName}": nama akun baru belum diisi.`);
          continue;
        }
        if (accounts.some(account => account.name.toLowerCase() === name.toLowerCase())) {
          issues.push(`"${csvName}": akun "${name}" sudah ada di aplikasi.`);
          continue;
        }
        const key = name.toLowerCase();
        if (newNames.has(key) && newNames.get(key) !== mapping.destKey) {
          issues.push(`Nama akun baru "${name}" dipakai untuk dua tujuan berbeda.`);
        }
        newNames.set(key, mapping.destKey);
      } else {
        const name = mapping.destKey.slice('existing:'.length);
        if (!accounts.some(account => account.name === name)) {
          issues.push(`"${csvName}": akun tujuan "${name}" tidak ditemukan.`);
        }
      }
    }
    return [...new Set(issues)];
  }

  function importGroupWarnings(destKey) {
    const warnings = [];
    const session = getImportSession();
    if (!session) return warnings;
    if (importGroupOpening(destKey) < 0) {
      warnings.push('Saldo awal terhitung negatif, periksa kembali saldo yang diisi. Import tetap bisa dilanjutkan.');
    }
    return warnings;
  }

  function importFileTotals() {
    let income = 0;
    let expense = 0;
    let transfers = 0;
    const session = getImportSession();
    if (!session) return { income, expense, transfers };
    for (const transaction of session.transactions) {
      if (transaction.type === 'income') income += transaction.amount;
      else if (transaction.type === 'expense') expense += transaction.amount;
      else transfers += 1;
    }
    return { income, expense, transfers };
  }

  async function startImportPreview(text, fileName) {
    let parsed;
    try {
      parsed = parseImportedCsv(text);
    } catch (error) {
      await showAppAlert(`Impor gagal: ${error.message}`, 'Impor CSV');
      return;
    }
    if (parsed.error) {
      await showAppAlert(`Impor gagal: ${parsed.error}`, 'Impor CSV');
      return;
    }
    if (!parsed.transactions.length) {
      const detail = parsed.skipped.length
        ? ` ${parsed.skipped.length} baris bermasalah: ${parsed.skipped.slice(0, 3).map(item => `baris ${item.line} (${item.reason})`).join('; ')}.`
        : '';
      await showAppAlert(`Tidak ada transaksi valid untuk diimpor.${detail}`, 'Impor CSV');
      return;
    }
    importSession = buildImportSession(parsed, fileName);
    importAggCache = null;
    navigate('import', true);
  }

  function renderImportPreview() {
    if (!importSession) {
      navigate('settings', false);
      return;
    }
    document.getElementById('importFileName').textContent = importSession.fileName;
    computeImportAggregates();
    renderImportFileSummary();
    renderImportSkipped();
    renderImportCards();
    updateImportDerived();
    const body = document.getElementById('importBody');
    if (body) body.scrollTop = 0;
  }

  function renderImportFileSummary() {
    const container = document.getElementById('importFileSummary');
    const totals = importFileTotals();
    const accountCount = importSession.accounts.size;
    const skipped = importSession.skipped.length;
    container.innerHTML = `
      <p class="import-summary-title">${escapeHTML(importSession.fileName)}</p>
      <div class="import-summary-grid">
        <div class="import-summary-cell"><p class="k">Baris terbaca</p><p class="v">${importSession.totalRows}</p></div>
        <div class="import-summary-cell"><p class="k">Baris bermasalah</p><p class="v${skipped ? ' warn' : ''}">${skipped}</p></div>
        <div class="import-summary-cell"><p class="k">Total pemasukan</p><p class="v pos">${formatRp(totals.income)}</p></div>
        <div class="import-summary-cell"><p class="k">Total pengeluaran</p><p class="v neg">${formatRp(totals.expense)}</p></div>
      </div>
      <p class="import-summary-note">${accountCount} akun terdeteksi · ${importSession.transactions.length} transaksi siap diimpor${totals.transfers ? ` · ${totals.transfers} transfer` : ''}</p>`;
  }

  function renderImportSkipped() {
    const container = document.getElementById('importSkipped');
    const skipped = importSession.skipped;
    if (!skipped.length) {
      container.innerHTML = '<p class="import-skipped-ok"><i class="fas fa-circle-check"></i> Semua baris terbaca dengan baik.</p>';
      return;
    }
    container.innerHTML = `
      <details class="card import-skipped">
        <summary>
          <span><i class="fas fa-triangle-exclamation"></i> ${skipped.length} baris dilewati</span>
          <i class="fas fa-chevron-down import-skipped-caret"></i>
        </summary>
        <div class="import-skipped-list">
          ${skipped.map(item => `<p class="import-skipped-item"><span>Baris ${item.line}</span> — ${escapeHTML(item.reason)}</p>`).join('')}
        </div>
      </details>`;
  }

  function renderImportCards() {
    const container = document.getElementById('importAccountCards');
    if (!container) return;
    if (!importSession) {
      container.innerHTML = '';
      renderImportFooter();
      return;
    }
    // Error boundary per kartu: satu kartu gagal tidak boleh menghapus seluruh daftar.
    const cards = [];
    importSession.groupOrder.forEach((destKey, index) => {
      try {
        cards.push(importAccountCardHTML(destKey, index));
      } catch (error) {
        logAppError('KasKu import card render failed', error);
        let name = destKey;
        try {
          name = importGroupDestName(destKey);
        } catch (nameError) {
          name = destKey;
        }
        cards.push(`
          <div class="card import-account-card import-account-card-error">
            <p class="import-card-name">${escapeHTML(name)}</p>
            <p class="import-warning">Kartu akun ini gagal ditampilkan. Periksa data CSV untuk akun tersebut.</p>
          </div>`);
      }
    });
    container.innerHTML = cards.join('') || '<p class="text-center text-slate-400 py-6">Tidak ada akun yang bisa dipetakan.</p>';
    container.querySelectorAll('.import-logo[data-name]').forEach(element => {
      renderAccountIcon(element, element.dataset.name, element.dataset.type || '');
    });
    const state = importCardsState();
    if (state.blocked) {
      container.insertAdjacentHTML('beforeend',
        `<p class="import-warning import-cards-error">${escapeHTML(state.message)}</p>`);
    }
    renderImportFooter();
  }

  // Status daftar akun: bila ada transaksi terbaca tetapi tidak ada kartu yang
  // bisa ditampilkan, impor harus diblokir (tidak boleh impor tanpa pemetaan).
  function importCardsState() {
    const container = document.getElementById('importAccountCards');
    const session = importSession;
    if (!container || !session) return { blocked: false, message: '' };
    const rendered = container.querySelectorAll('.import-account-card:not(.import-account-card-error)').length;
    const expected = session.groupOrder.length;
    const hasTransactions = session.transactions.length > 0;
    if (!hasTransactions) return { blocked: false, message: '' };
    if (expected === 0) {
      return { blocked: true, message: 'Tidak ada akun yang bisa dipetakan dari file ini. Impor dibatalkan.' };
    }
    if (rendered === 0) {
      return { blocked: true, message: 'Daftar akun gagal ditampilkan. Impor dibatalkan agar tidak ada saldo yang terlewat.' };
    }
    return { blocked: false, message: '' };
  }

  function importAccountCardHTML(destKey, index) {
    if (!importSession) return '';
    const group = importSession.groups.get(destKey) || { opening: 0, actual: 0, mode: 'opening', type: 'Bank' };
    const isNew = destKey.startsWith('new:');
    const destName = importGroupDestName(destKey);
    const destType = isNew ? (group.type || 'Bank') : (inferAccountType(destName) || 'Bank');
    const csvRows = importGroupCsvNames(destKey).map(csvName => {
      const entry = importSession.accounts.get(csvName);
      const mapping = importSession.mapping.get(csvName);
      const accountIndex = importSession.accountOrder.indexOf(csvName);
      const csvType = inferAccountType(csvName) || 'Bank';
      const brand = detectBrandLabel(csvName);
      const tag = mapping.destKey.startsWith('existing:')
        ? 'Memakai akun lama'
        : brand ? `Merek ${brand}` : 'Akun baru';
      return `
        <button type="button" class="import-csv-row" onclick="openImportDestinationPicker(${accountIndex})">
          <span class="account-logo account-logo-sm import-logo" data-name="${escapeHTML(csvName)}" data-type="${escapeHTML(csvType)}"></span>
          <span class="import-csv-row-main">
            <span class="import-csv-row-name">${escapeHTML(csvName)}</span>
            <span class="import-csv-row-sub">${entry.count} transaksi · ${escapeHTML(tag)}</span>
          </span>
          <span class="import-csv-row-action">Tujuan <i class="fas fa-chevron-right"></i></span>
        </button>`;
    }).join('');
    // Both "Saldo awal" and "Saldo akhir setelah impor" are now editable inputs with two-way sync.
    // The toggle button "Saya tahu saldo akhir sebenarnya" is removed.
    const base = importGroupBase(destKey); // saldo akun existing (0 untuk akun baru)
    return `
      <div class="card import-account-card" data-group="${index}">
        <div class="import-card-top">
          <div class="account-logo import-logo" data-name="${escapeHTML(destName)}" data-type="${escapeHTML(destType)}"></div>
          <div class="min-w-0 flex-1">
            <p class="import-card-name">${escapeHTML(destName)}</p>
            <p class="import-card-sub">${importGroupCsvCount(destKey)} transaksi · ${isNew ? 'akun baru' : 'akun lama'}</p>
          </div>
        </div>
        <div class="import-csv-list">${csvRows}</div>
        ${isNew ? `
        <div class="import-field">
          <p class="import-field-label">Jenis akun</p>
          <button type="button" class="import-select" onclick="openImportTypePicker(${index})">
            <span class="import-select-value">${escapeHTML(group.type || 'Bank')}</span>
            <i class="fas fa-chevron-down import-select-icon"></i>
          </button>
        </div>` : ''}
        <div class="import-field">
          <p class="import-field-label">Saldo akun saat ini</p>
          <div class="import-amount import-amount-after">
            <span class="import-amount-prefix">Rp</span>
            <input type="text" inputmode="numeric" autocomplete="off" class="import-amount-input"
              data-group="${index}" data-field="current" value="${importFormatAmount(importGroupCurrent(destKey))}"
              data-money-input readonly placeholder="0" aria-label="Saldo akun saat ini ${escapeHTML(destName)}" />
          </div>
          <p class="import-field-hint">Isi sesuai saldo sebenarnya. Aplikasi menyesuaikan saldo awal dari riwayat transaksi CSV.</p>
          <p class="import-field-hint import-info-line" data-info="${index}"></p>
          <p class="import-field-hint import-adjust-hint" data-adjust="${index}"${isNew ? ' hidden' : ''}></p>
          <p class="import-warning" data-warning="${index}" hidden></p>
        </div>
      </div>`;
  }

  function updateImportDerived() {
    if (!importSession) return;
    for (let index = 0; index < importSession.groupOrder.length; index += 1) {
      const destKey = importSession.groupOrder[index];
      const group = importSession.groups.get(destKey);
      if (!group) continue;
      const current = importGroupCurrent(destKey);
      const warningEl = document.querySelector(`.import-warning[data-warning="${index}"]`);
      if (warningEl) {
        const warnings = importGroupWarnings(destKey);
        warningEl.hidden = !warnings.length;
        warningEl.textContent = warnings.join(' ');
      }
      const currentInput = document.querySelector(`.import-amount-input[data-group="${index}"][data-field="current"]`);
      if (currentInput && document.activeElement !== currentInput) {
        currentInput.value = importFormatAmount(current);
      }
      const infoEl = document.querySelector(`.import-info-line[data-info="${index}"]`);
      if (infoEl) {
        const net = importGroupAggregate(destKey).net;
        const opening = importGroupOpening(destKey);
        infoEl.textContent = `Riwayat CSV: ${formatImportSignedRp(net)} · Saldo awal dihitung: ${formatRp(opening)}`;
      }
      const adjustEl = document.querySelector(`.import-adjust-hint[data-adjust="${index}"]`);
      if (adjustEl) {
        const delta = Math.round(Number(group.opening) || 0);
        if (destKey.startsWith('existing:') && delta !== 0) {
          adjustEl.hidden = false;
          adjustEl.textContent = `Penyesuaian saldo: ${delta > 0 ? '+' : '-'}Rp ${Math.abs(delta).toLocaleString('id-ID')}`;
          adjustEl.classList.toggle('negative', delta < 0);
        } else {
          adjustEl.hidden = true;
          adjustEl.textContent = '';
        }
      }
    }
    renderImportFooter();
    renderImportFinalSummary();
  }

  function renderImportFooter() {
    const summary = document.getElementById('importFooterSummary');
    const button = document.getElementById('importCommitButton');
    if (!summary || !button) return;
    if (!importSession) {
      summary.textContent = '';
      button.disabled = true;
      return;
    }
    const issues = importDestinationIssues();
    const built = importBuildRecords();
    const cardsState = importCardsState();
    const hasOpening = importSession.groupOrder.some(destKey => {
      const opening = Number(importSession.groups.get(destKey) && importSession.groups.get(destKey).opening);
      return Number.isFinite(opening) && Math.round(opening) !== 0;
    });
    const repairCount = built.repairs.length;
    // Saldo yang sengaja diedit user (mis. diset 0 semua) tetap merupakan
    // perubahan yang ingin diimpor, walaupun transaksinya duplikat dan saldo
    // akhir hitungannya nol — jangan nonaktifkan tombol pada kasus ini.
    button.disabled = issues.length > 0 || cardsState.blocked ||
      (!built.records.length && !repairCount && !hasOpening && !importSession.saldoEdited);
    summary.classList.toggle('error', issues.length > 0 || cardsState.blocked);
    if (cardsState.blocked) {
      summary.textContent = cardsState.message;
      return;
    }
    if (issues.length) {
      summary.textContent = issues[0];
      return;
    }
    const newCount = importSession.groupOrder.filter(destKey => destKey.startsWith('new:')).length;
    summary.textContent = `${built.records.length} transaksi${newCount ? ` · ${newCount} akun baru` : ''}${built.repairs.length ? ` · ${built.repairs.length} sub kategori dilengkapi` : ''}${built.duplicates.length ? ` · ${built.duplicates.length} duplikat dilewati` : ''}`;
  }

  function renderImportFinalSummary() {
    const container = document.getElementById('importFinalSummary');
    if (!container) return;
    if (!importSession) {
      container.hidden = true;
      return;
    }
    const built = importBuildRecords();
    const issues = importDestinationIssues();
    const newNames = importSession.groupOrder.filter(destKey => destKey.startsWith('new:')).map(importGroupDestName);
    const rows = importSession.groupOrder.map(destKey => `
      <div class="import-final-row">
        <span class="import-final-name">${escapeHTML(importGroupDestName(destKey))}</span>
        <span class="import-final-after">${formatRp(importGroupCurrent(destKey))}</span>
      </div>`).join('');
    container.hidden = false;
    container.innerHTML = `
      <p class="import-final-title">Ringkasan sebelum impor</p>
      <div class="import-final-list">${rows}</div>
      <p class="import-final-note">${built.records.length} transaksi akan diimpor${built.repairs.length ? `, ${built.repairs.length} sub kategori dilengkapi` : ''}${newNames.length ? `, ${newNames.length} akun baru (${escapeHTML(newNames.join(', '))})` : ''}${built.duplicates.length ? `, ${built.duplicates.length} duplikat dilewati` : ''}.</p>
      ${issues.length ? `<p class="import-warning">${escapeHTML(issues.join(' '))}</p>` : ''}`;
  }

  function openImportDestinationPicker(accountIndex) {
    if (!importSession) return;
    const csvName = importSession.accountOrder[accountIndex];
    const mapping = importSession.mapping.get(csvName);
    if (!csvName || !mapping) return;
    const options = accounts.map(account => ({ value: `existing:${account.name}`, label: account.name }));
    options.push({ value: `new:${csvName}`, label: `Buat akun baru: ${csvName}` });
    openOptionPicker(`Akun tujuan "${csvName}"`, options, mapping.destKey, value => {
      importSetDestination(csvName, value);
    });
  }

  function importSetDestination(csvName, destKey) {
    if (!importSession) return;
    const mapping = importSession.mapping.get(csvName);
    if (!mapping || mapping.destKey === destKey) return;
    const previousKey = mapping.destKey;
    mapping.destKey = destKey;
    mapping.destName = destKey.startsWith('existing:')
      ? destKey.slice('existing:'.length)
      : destKey.slice('new:'.length);
    if (!importSession.groups.has(destKey)) {
      importSession.groups.set(destKey, {
        opening: 0,
        actual: 0,
        mode: 'opening',
        type: mapping.type
      });
    }
    const stillUsed = [...importSession.mapping.values()].some(item => item.destKey === previousKey);
    if (!stillUsed) importSession.groups.delete(previousKey);
    rebuildImportGroupOrder(importSession);
    computeImportAggregates();
    renderImportCards();
    updateImportDerived();
  }

  function openImportTypePicker(groupIndex) {
    if (!importSession) return;
    const destKey = importSession.groupOrder[groupIndex];
    const group = importSession.groups.get(destKey);
    if (!group) return;
    const types = ['Cash', 'Bank', 'Bank Digital', 'E-Wallet', 'E-Money', 'Investasi'];
    openOptionPicker('Jenis akun', types.map(type => ({ value: type, label: type })), group.type, value => {
      group.type = value;
      renderImportCards();
      updateImportDerived();
    });
  }

  function onImportAmountInput(input) {
    if (!importSession) return;
    const groupIndex = Number(input.dataset.group);
    const destKey = importSession.groupOrder[groupIndex];
    const group = importSession.groups.get(destKey);
    if (!group) return;
    const base = importGroupBase(destKey);
    const net = importGroupAggregate(destKey).net;
    const digits = String(input.value ?? '').replace(/\D/g, '');
    if (input.dataset.field !== 'current') {
      updateImportDerived();
      return;
    }
    // User sengaja mengubah kolom "Saldo akun saat ini" (termasuk mengetik 0
    // atau mengosongkannya). Tandai supaya tombol Impor tetap aktif walaupun
    // transaksi hasil hitung dan saldo akhirnya nol semua.
    importSession.saldoEdited = true;
    if (!digits) {
      // Nilai kosong diperlakukan sebagai nilai default (perubahan CSV / saldo aplikasi + perubahan CSV).
      group.opening = 0;
    } else {
      const value = parseImportAmount(input.value);
      // Saldo awal = saldo yang diketik - perubahan CSV.
      const opening = value - net;
      // Akun lama: simpan selisih terhadap saldo di aplikasi sebagai penyesuaian saldo.
      group.opening = destKey.startsWith('existing:') ? opening - base : opening;
    }
    updateImportDerived();
  }

  function resetImportPreview() {
    importSession = null;
    importAggCache = null;
  }

  function cancelImportPreview() {
    resetImportPreview();
    goBack();
  }

  function showImportProgress(show) {
    const overlay = document.getElementById('importProgress');
    if (!overlay) return;
    overlay.hidden = !show;
    overlay.classList.toggle('show', show);
    if (show) setImportProgress(0);
  }

  function setImportProgress(ratio) {
    const fill = document.getElementById('importProgressFill');
    const text = document.getElementById('importProgressText');
    const percent = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    if (fill) fill.style.width = `${percent}%`;
    if (text) text.textContent = `${percent}%`;
  }

  function hideImportProgress() {
    showImportProgress(false);
  }

  async function importProgressStep(index, total) {
    setImportProgress(total ? index / total : 0);
    await new Promise(resolve => setTimeout(resolve, 0));
  }

  async function commitImport() {
    if (!importSession) return;
    const cardsState = importCardsState();
    if (cardsState.blocked) {
      await showAppAlert(cardsState.message, 'Impor CSV');
      return;
    }
    computeImportAggregates();
    const issues = importDestinationIssues();
    if (issues.length) {
      await showAppAlert(issues.join('\n'), 'Impor CSV');
      return;
    }
    const built = importBuildRecords();
    const openingEntries = [];
    for (const destKey of importSession.groupOrder) {
      const group = importSession.groups.get(destKey);
      const opening = Math.round(Number(group && group.opening) || 0);
      if (!opening) continue;
      const destName = importGroupDestName(destKey);
      const dates = built.records
        .filter(record => importRecordAccountNames(record).includes(destName))
        .map(record => record.date);
      const earliest = dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : todayISODate();
      // Akun lama -> selisih terhadap saldo sekarang = transaksi penyesuaian saldo.
      // Akun baru -> saldo awal akun.
      const isExisting = destKey.startsWith('existing:');
      openingEntries.push({
        destName,
        opening,
        date: isExisting ? todayISODate() : addDaysISO(earliest, -1),
        kind: isExisting ? 'adjustment' : 'opening'
      });
    }
    if (!built.records.length && !built.repairs.length && !openingEntries.length) {
      await showAppAlert('Tidak ada transaksi baru untuk diimpor; semua data sudah ada.', 'Impor CSV');
      return;
    }
    const newAccountNames = importSession.groupOrder
      .filter(destKey => destKey.startsWith('new:'))
      .map(importGroupDestName);
    const parts = [`${built.records.length} transaksi`];
    const adjustmentCount = openingEntries.filter(entry => entry.kind === 'adjustment').length;
    const openingCount = openingEntries.filter(entry => entry.kind === 'opening').length;
    if (openingCount) parts.push(`${openingCount} saldo awal`);
    if (adjustmentCount) parts.push(`${adjustmentCount} penyesuaian saldo`);
    if (newAccountNames.length) parts.push(`${newAccountNames.length} akun baru`);
    if (built.repairs.length) parts.push(`${built.repairs.length} sub kategori dilengkapi`);
    if (built.duplicates.length) parts.push(`${built.duplicates.length} duplikat dilewati`);
    const confirmed = await showAppConfirm(
      `Impor ${parts.join(' · ')} dari ${importSession.fileName}?\n\nData lama tetap disimpan.`,
      { title: 'Konfirmasi impor', confirmText: 'Impor' }
    );
    if (!confirmed) return;

    const accountSnapshot = accounts.map(account => ({ ...account }));
    const records = [];
    const createdAccounts = [];
    // Simpan sub kategori lama agar bisa dikembalikan bila penyimpanan gagal.
    const repairSnapshot = built.repairs.map(repair => ({ ...repair }));
    let nextId = Date.now() * 1000;
    let sampleTxPushed = false;
    try {
      showImportProgress(true);
      for (const destKey of importSession.groupOrder) {
        if (!destKey.startsWith('new:')) continue;
        const name = importGroupDestName(destKey);
        if (accounts.some(account => account.name.toLowerCase() === name.toLowerCase())) continue;
        const type = (importSession.groups.get(destKey) || {}).type || 'Bank';
        const account = { name, type, balance: 0 };
        accounts.push(account);
        createdAccounts.push(account);
      }
      for (let index = 0; index < built.records.length; index += 1) {
        const record = built.records[index];
        if (record.type === 'transfer') {
          const transferId = nextId++;
          records.push({
            ...record,
            id: transferId,
            transferGroupId: transferId,
            merchant: record.merchant || 'Transfer',
            category: 'Transfer'
          });
          records.push({
            id: nextId++,
            transferGroupId: transferId,
            type: 'income',
            amount: record.amount,
            merchant: `Transfer dari ${record.fromAccount}`,
            category: 'Transfer',
            sub: '',
            account: record.toAccount,
            fromAccount: record.fromAccount,
            toAccount: record.toAccount,
            fee: 0,
            date: record.date,
            time: record.time || '00:00',
            note: record.note || ''
          });
        } else {
          records.push({ ...record, id: nextId++ });
        }
        if (index % 40 === 0) await importProgressStep(index, built.records.length);
      }
      for (const entry of openingEntries) {
        const isAdjustment = entry.kind === 'adjustment';
        records.push({
          id: nextId++,
          type: entry.opening > 0 ? 'income' : 'expense',
          amount: Math.abs(entry.opening),
          merchant: isAdjustment
            ? `Penyesuaian saldo - ${entry.destName}`
            : `Saldo awal - ${entry.destName}`,
          category: isAdjustment ? 'Penyesuaian saldo' : 'Saldo awal',
          sub: '',
          account: entry.destName,
          date: entry.date,
          time: '00:00',
          note: isAdjustment ? 'Penyesuaian saldo hasil impor CSV' : '',
          openingBalance: true
        });
      }
      for (const record of records) window.adjustAccountBalance(record, 1);
      records.forEach(record => {
        record.periodMode = paydayMode === 'weekly' ? 'weekly' : 'monthly';
      });
      sampleTx.unshift(...records);
      sampleTxPushed = true;
      // Lengkapi sub kategori transaksi lama yang cocok dengan CSV.
      for (const repair of repairSnapshot) {
        const target = sampleTx.find(transaction => transaction.id === repair.id);
        if (target) target.sub = repair.sub;
      }
      setImportProgress(1);
      const saved = await window.persistAndRender();
      if (!saved) throw new Error('Data gagal disimpan di perangkat');
      lastImportSnapshot = {
        ids: records.map(record => record.id),
        accountNames: createdAccounts.map(account => account.name),
        repairs: repairSnapshot.map(repair => ({
          id: repair.id, sub: repair.sub, previousSub: repair.previousSub
        }))
      };
      await window.KasKuStore.setSetting(LAST_IMPORT_KEY, lastImportSnapshot);
      hideImportProgress();
      importSession = null;
      importAggCache = null;
      refreshImportUndoButton();
      await showAppAlert(
        `Impor selesai: ${built.records.length} transaksi${openingEntries.length ? ` + ${openingEntries.length} saldo awal` : ''}${built.repairs.length ? `, ${built.repairs.length} sub kategori dilengkapi` : ''}${built.duplicates.length ? `, ${built.duplicates.length} duplikat dilewati` : ''}.`,
        'Impor CSV'
      );
      navigate('transactions', false);
      historyStack = [];
    } catch (error) {
      accounts.splice(0, accounts.length, ...accountSnapshot);
      if (sampleTxPushed) sampleTx.splice(0, records.length);
      for (const repair of repairSnapshot) {
        const target = sampleTx.find(transaction => transaction.id === repair.id);
        if (target) target.sub = repair.previousSub || '';
      }
      hideImportProgress();
      logAppError('KasKu CSV import failed', error);
      await showAppAlert(`Impor gagal: ${error.message}. Tidak ada data yang diubah.`, 'Impor CSV');
    }
  }

  async function undoLastImport() {
    const hasIds = Array.isArray(lastImportSnapshot?.ids) && lastImportSnapshot.ids.length > 0;
    const hasRepairs = Array.isArray(lastImportSnapshot?.repairs) && lastImportSnapshot.repairs.length > 0;
    if (!lastImportSnapshot || (!hasIds && !hasRepairs)) {
      await showAppAlert('Tidak ada impor terakhir yang bisa dibatalkan.', 'Batalkan impor');
      return;
    }
    const confirmed = await showAppConfirm(
      'Batalkan impor terakhir? Transaksi hasil impor akan dihapus.',
      { title: 'Batalkan impor', confirmText: 'Batalkan', destructive: true }
    );
    if (!confirmed) return;
    const ids = new Set(lastImportSnapshot.ids || []);
    const removed = sampleTx.filter(transaction => ids.has(transaction.id));
    removed.forEach(transaction => window.adjustAccountBalance(transaction, -1));
    for (let index = sampleTx.length - 1; index >= 0; index -= 1) {
      if (ids.has(sampleTx[index].id)) sampleTx.splice(index, 1);
    }
    for (const name of lastImportSnapshot.accountNames || []) {
      const used = sampleTx.some(transaction =>
        transaction.account === name || transaction.fromAccount === name || transaction.toAccount === name);
      if (used) continue;
      const accountIndex = accounts.findIndex(account => account.name === name);
      if (accountIndex >= 0) accounts.splice(accountIndex, 1);
    }
    // Kembalikan sub kategori yang dilengkapi saat impor.
    for (const repair of lastImportSnapshot.repairs || []) {
      const target = sampleTx.find(transaction => transaction.id === repair.id);
      if (target) target.sub = repair.previousSub || '';
    }
    const repairedCount = (lastImportSnapshot.repairs || []).length;
    lastImportSnapshot = null;
    try {
      await window.KasKuStore.removeSetting(LAST_IMPORT_KEY);
    } catch (error) {
      logAppError('KasKu undo import setting cleanup failed', error);
    }
    if (!await window.persistAndRender()) return;
    refreshImportUndoButton();
    await showAppAlert(`Impor terakhir dibatalkan. ${removed.length} transaksi dihapus${repairedCount ? `, ${repairedCount} sub kategori dikembalikan` : ''}.`, 'Batalkan impor');
  }

  function refreshImportUndoButton() {
    const button = document.getElementById('undoImportButton');
    if (!button) return;
    const has = Boolean(lastImportSnapshot &&
      ((Array.isArray(lastImportSnapshot.ids) && lastImportSnapshot.ids.length) ||
        (Array.isArray(lastImportSnapshot.repairs) && lastImportSnapshot.repairs.length)));
    button.hidden = !has;
    button.classList.toggle('hidden', !has);
  }

  async function loadLastImportSnapshot() {
    try {
      const saved = await window.KasKuStore.getSetting(LAST_IMPORT_KEY);
      lastImportSnapshot = saved && Array.isArray(saved.ids) && saved.ids.length ? saved : null;
    } catch (error) {
      lastImportSnapshot = null;
    }
    refreshImportUndoButton();
  }

  function importTransactions() {
    document.getElementById('importCsvFile').click();
  }

  async function handleImportFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      await startImportPreview(await file.text(), file.name);
    } catch (error) {
      logAppError('KasKu CSV import failed', error);
      await showAppAlert(`Impor gagal: ${error.message}`, 'Impor CSV');
    } finally {
      event.target.value = '';
    }
  }

  async function importSampleTransactions() {
    if (typeof window.KasKuSampleCsv !== 'string') {
      await showAppAlert('Data sample belum tersedia. Jalankan build web untuk menyiapkannya.', 'Impor CSV');
      return;
    }
    await startImportPreview(window.KasKuSampleCsv, 'Sample Data');
  }

  function filterTransactions() {
    const startDate = document.getElementById('filterTxStartDate').value;
    const endDate = document.getElementById('filterTxEndDate').value;
    document.getElementById('filterTxEndDate').min = startDate;
    document.getElementById('filterTxStartDate').max = endDate;
    renderTransactions(document.getElementById('searchTx').value);
  }

  function clearTransactionDateFilter() {
    document.getElementById('filterTxStartDate').value = '';
    document.getElementById('filterTxEndDate').value = '';
    document.getElementById('filterTxStartDate').removeAttribute('max');
    document.getElementById('filterTxEndDate').removeAttribute('min');
    filterTransactions();
  }

  function openEdit(id) {
    let tx = sampleTx.find(t => t.id === id);
    if (!tx) return;
    // Biaya admin adalah bagian dari transfer: edit diarahkan ke transfer induknya.
    if (tx.transferFee && tx.transferGroupId) {
      const parent = sampleTx.find(item =>
        item.transferGroupId === tx.transferGroupId && item.type === 'transfer');
      if (parent) tx = parent;
    }
    editingId = tx.id;
    transactionFormMode = 'edit';
    editOriginScreen = currentScreen === 'add' ? 'transactions' : currentScreen;
    navigate('add');
  }

  // Mode edit: isi form transaksi bersama dengan nilai transaksi yang diedit.
  function renderEditForm() {
    const tx = sampleTx.find(item => item.id === editingId);
    if (!tx) {
      transactionFormMode = 'add';
      resetAddForm();
      return;
    }
    const isTransfer = tx.type === 'transfer' || Boolean(tx.transferGroupId);
    const type = isTransfer ? 'transfer' : (tx.type === 'income' ? 'income' : 'expense');
    applyTypeSegment(type);
    setAddFormMode(type);

    if (isTransfer) {
      renderEditTransferForm(tx);
    } else {
      renderEditEntryForm(tx, type);
    }
    editFormSnapshot = captureEditFormState();
  }

  function renderEditEntryForm(tx, type) {
    document.getElementById('amountInput').value = formatRp(tx.amount);
    scheduleNominalCaretSync();
    document.getElementById('txMerchant').value = tx.merchant || '';
    document.getElementById('txNote').value = tx.note || '';
    syncDateChip('dateChips', 'txDate', tx.date);
    renderCategoryGrid(type, tx.category);
    const selected = document.querySelector('#categoryGrid .cat-btn.selected')?.dataset.cat || tx.category;
    updateSubcategoryOptions(selected, tx.sub);
    const account = accounts.find(item => item.name === tx.account);
    if (account) {
      showSelectedTransactionAccount(account);
    } else {
      document.getElementById('selectedAccName').textContent = tx.account || 'Pilih akun';
    }
  }

  function renderEditTransferForm(tx) {
    // Satu grup transfer = transaksi transfer + transaksi masuk + biaya admin.
    const groupId = tx.transferGroupId || tx.id;
    const group = sampleTx.filter(item => {
      const itemGroupId = item.transferGroupId ||
        (item.type === 'transfer' ? item.id : null);
      return itemGroupId === groupId;
    });
    const feeTx = group.find(item => item.transferFee);
    document.getElementById('transferAmount').value = formatRp(tx.amount);
    scheduleNominalCaretSync();
    document.getElementById('transferNote').value = tx.note || '';
    syncDateChip('transferDateChips', 'transferDate', tx.date);
    const from = accounts.find(item => item.name === tx.fromAccount);
    const to = accounts.find(item => item.name === tx.toAccount);
    if (from) {
      document.getElementById('transferFrom').value = from.name;
      renderTransferAccountButton('from', from);
    }
    if (to) {
      document.getElementById('transferTo').value = to.name;
      renderTransferAccountButton('to', to);
    }
    applyAdminFee(feeTx ? Number(feeTx.amount || 0) : 0);
  }

  // Chip tanggal terpilih mengikuti tanggal transaksi: hari ini / kemarin / tanggal lain.
  function syncDateChip(chipsId, inputId, dateKey) {
    const now = new Date();
    const today = toDatePickerKey(now);
    const yesterday = toDatePickerKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    const mode = dateKey === today ? 'today' : (dateKey === yesterday ? 'yesterday' : 'custom');
    applyDateChip(chipsId, inputId, mode, { openPicker: false });
    const dateInput = document.getElementById(inputId);
    dateInput.value = dateKey;
    if (mode === 'custom') dateInput.classList.add('date-custom-visible');
  }

  // Chip biaya admin: pakai nominal yang sudah ada; bila tidak sama dengan chip
  // yang tersedia, tampilkan sebagai "Atur sendiri" (tanpa membuat transaksi baru).
  function applyAdminFee(fee) {
    const chips = Array.from(document.querySelectorAll('#adminFeeChips .date-chip'));
    const custom = document.getElementById('customAdminFee');
    let matched = false;
    chips.forEach(chip => {
      const value = chip.dataset.fee;
      const active = value !== 'custom' && Number(value) === Number(fee || 0);
      chip.classList.toggle('active', active);
      if (active) matched = true;
    });
    if (matched) {
      custom.value = '';
      custom.hidden = true;
      custom.classList.add('hidden');
      return;
    }
    const customChip = chips.find(chip => chip.dataset.fee === 'custom');
    if (customChip) customChip.classList.add('active');
    custom.value = fee > 0 ? formatRp(fee) : '';
    custom.hidden = fee <= 0;
    custom.classList.toggle('hidden', fee <= 0);
  }

  // Ringkasan nilai form edit untuk mendeteksi perubahan yang belum disimpan.
  function captureEditFormState() {
    return JSON.stringify({
      amount: document.getElementById('amountInput').value,
      transferAmount: document.getElementById('transferAmount').value,
      merchant: document.getElementById('txMerchant').value,
      note: document.getElementById('txNote').value,
      transferNote: document.getElementById('transferNote').value,
      date: document.getElementById('txDate').value,
      transferDate: document.getElementById('transferDate').value,
      category: document.querySelector('#categoryGrid .cat-btn.selected')?.dataset.cat || '',
      sub: document.getElementById('txSubCat').value,
      account: document.getElementById('selectedAccName')?.textContent?.trim() || '',
      from: document.getElementById('transferFrom').value,
      to: document.getElementById('transferTo').value,
      fee: document.getElementById('customAdminFee').value,
      feeActive: document.querySelector('#adminFeeChips .date-chip.active')?.dataset.fee || ''
    });
  }

  function editFormHasChanges() {
    return Boolean(editFormSnapshot) && captureEditFormState() !== editFormSnapshot;
  }

  function renderAccounts() {
    const groups = {};
    accounts.forEach(a => {
      const type = inferAccountType(a.name) || a.type;
      if (!groups[type]) groups[type] = [];
      groups[type].push(a);
    });
    const order = ['Cash','Bank','Bank Digital','E-Wallet','E-Money','Investasi'];
    let html = '';
    [...order, ...Object.keys(groups).filter(type => !order.includes(type))].forEach(type => {
      if (!groups[type]) return;
      html += `<div><p class="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">${escapeHTML(type)}</p><div class="space-y-2">`;
      groups[type].forEach(a => {
        const logo = detectLogo(a.name, type);
        const logoContent = logo.src
          ? `<img src="${logo.src}" alt="" class="account-logo-image">`
          : logo.icon
          ? `<i class="fas ${logo.icon}"></i>`
          : '';
        const accountArg = escapeHTML(JSON.stringify(a.name));
        html += `
            <button type="button" class="card p-3 w-full flex items-center gap-3 text-left" onclick="editAccount(${accountArg})"
              aria-label="Ubah akun ${escapeHTML(a.name)}">
            <div class="account-logo" style="background:${logo.bg}">${logoContent}</div>
            <div class="flex-1">
              <p class="font-medium text-slate-800 text-sm">${escapeHTML(a.name)}</p>
            </div>
              <div class="flex items-center gap-2">
                <p class="font-semibold text-sm text-slate-800">${formatRp(a.balance)}</p>
                <i class="fas fa-pen text-xs text-slate-400" aria-hidden="true"></i>
              </div>
            </button>`;
      });
      html += '</div></div>';
    });
    document.getElementById('accountGroups').innerHTML = html || '<p class="text-center text-slate-400 py-8">Belum ada akun.</p>';
  }

  function setType(type) {
    // Pada mode edit tipe transaksi terkunci: tab tipe disembunyikan dan
    // hanya satu segmen (tidak bisa diketuk) yang ditampilkan.
    if (transactionFormMode === 'edit') return;
    applyTypeButtons(type);
    setAddFormMode(type);
    if (type !== 'transfer') {
      const selected = document.querySelector('#categoryGrid .cat-btn.selected')?.dataset.cat;
      renderCategoryGrid(type, selected);
    }
  }

  function applyTypeButtons(type) {
    ['expense','income','transfer'].forEach(t => {
      const btn = document.getElementById('type-' + t);
      if (btn) btn.className = 'flex-1 py-2.5 rounded-lg text-sm font-medium text-slate-500';
    });
    const active = document.getElementById('type-' + type);
    if (type === 'expense') active.className = 'flex-1 py-2.5 rounded-lg text-sm font-semibold bg-white shadow text-red-500';
    if (type === 'income') active.className = 'flex-1 py-2.5 rounded-lg text-sm font-semibold bg-white shadow text-emerald-600';
    if (type === 'transfer') active.className = 'flex-1 py-2.5 rounded-lg text-sm font-semibold bg-white shadow text-indigo-500';
  }

  // Segmen tipe terkunci (mode edit) occupy posisi yang sama dengan tab tipe.
  function applyTypeSegment(type) {
    const isEdit = transactionFormMode === 'edit';
    const tabs = document.getElementById('txTypeTabs');
    const locked = document.getElementById('txTypeLocked');
    const label = document.getElementById('txTypeLockedLabel');
    if (tabs) {
      tabs.hidden = isEdit;
      tabs.classList.toggle('hidden', isEdit);
    }
    if (locked) {
      locked.hidden = !isEdit;
      locked.classList.toggle('hidden', !isEdit);
    }
    if (isEdit && label) {
      const text = type === 'transfer' ? 'Transfer' : (type === 'income' ? 'Pemasukan' : 'Pengeluaran');
      const tone = type === 'transfer' ? 'text-indigo-500' : (type === 'income' ? 'text-emerald-600' : 'text-red-500');
      label.textContent = text;
      label.className = `flex-1 py-2.5 rounded-lg text-sm font-semibold bg-white shadow text-center ${tone}`;
    }
    const title = document.getElementById('addTitle');
    if (title) title.textContent = isEdit ? 'Ubah Transaksi' : 'Catat Transaksi';
  }

  // Catat Manual menampilkan field sesuai jenis: Pengeluaran/Pemasukan atau Transfer.
  // Mode edit memakai komponen yang sama; hanya tombol aksi yang berbeda.
  function setAddFormMode(type) {
    const isTransfer = type === 'transfer';
    const isEdit = transactionFormMode === 'edit';
    const toggle = (id, visible) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.hidden = !visible;
      el.classList.toggle('hidden', !visible);
    };
    applyTypeSegment(type);
    toggle('txEntryFields', !isTransfer);
    toggle('txSaveButtons', !isTransfer && !isEdit);
    toggle('transferFields', isTransfer);
    toggle('transferSaveButton', isTransfer && !isEdit);
    toggle('txEditButtons', isEdit);
    if (isTransfer && !isEdit) prepareTransferForm();
  }

  // ===== Date chips =====
  // Dipakai form transaksi (#dateChips/#txDate) dan form transfer (#transferDateChips/#transferDate).
  function applyDateChip(chipsId, inputId, mode, options = {}) {
    const { openPicker = true } = options;
    document.querySelectorAll(`#${chipsId} .date-chip`).forEach(c => c.classList.toggle('active', c.dataset.d === mode));
    const dateInput = document.getElementById(inputId);
    const now = new Date();
    if (mode === 'custom') {
      if (openPicker) {
        dateInput.classList.remove('date-custom-visible');
        if (!dateInput.value) {
          const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          dateInput.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        }
        openDatePicker(inputId);
      } else {
        dateInput.classList.add('date-custom-visible');
      }
      return;
    }
    dateInput.classList.remove('date-custom-visible');
    const selected = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (mode === 'yesterday' ? 1 : 0));
    dateInput.value = `${selected.getFullYear()}-${String(selected.getMonth() + 1).padStart(2, '0')}-${String(selected.getDate()).padStart(2, '0')}`;
  }

  function setDateChip(mode) {
    applyDateChip('dateChips', 'txDate', mode);
  }

  function setTransferDateChip(mode) {
    applyDateChip('transferDateChips', 'transferDate', mode);
  }

  function onCustomDate() {
    // keep selected
  }

  function toDatePickerKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function openDatePicker(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isRangeDisplay = !!(document.querySelector(`.tx-range-display[data-date-input="${inputId}"]`) || document.querySelector(`.tx-range-field[data-date-field="${inputId}"]`));
    if (input.type !== 'date' && input.type !== 'hidden') return;
    if (input.type === 'hidden' && !isRangeDisplay) return;
    datePickerInputId = inputId;
    let initialValue = input.value || '';
    if (!initialValue && isRangeDisplay) initialValue = getEffectiveRangeDate(inputId, '');
    initialValue = initialValue || input.min || input.max || toDatePickerKey(new Date());
    const initialDate = new Date(`${initialValue}T12:00:00`);
    datePickerMonth = new Date(initialDate.getFullYear(), initialDate.getMonth(), 1);
    document.getElementById('datePickerClear').hidden = !(isRangeDisplay || inputId.startsWith('filterTx') || inputId.startsWith('repStart') || inputId.startsWith('repEnd') || inputId.startsWith('exportCustom'));
    renderDatePicker();
    const modal = document.getElementById('datePickerModal');
    modal.classList.add('show');
    syncDateRangeFields();
    const fieldBtn = document.querySelector(`.tx-range-display[data-date-input="${inputId}"]`);
    if (fieldBtn) {
      try { fieldBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) {}
    }
    if (datePickerEscapeHandler) document.removeEventListener('keydown', datePickerEscapeHandler);
    datePickerEscapeHandler = event => {
      if (event.key === 'Escape') closeDatePicker();
    };
    document.addEventListener('keydown', datePickerEscapeHandler);
  }

  function getDatePickerPairRange(inputId) {
    if (inputId === 'filterTxStartDate' || inputId === 'filterTxEndDate') {
      const s = document.getElementById('filterTxStartDate')?.value || '';
      const e = document.getElementById('filterTxEndDate')?.value || '';
      return { start: getEffectiveRangeDate('filterTxStartDate', s), end: getEffectiveRangeDate('filterTxEndDate', e) };
    }
    if (inputId === 'repStartDate' || inputId === 'repEndDate') {
      const s = document.getElementById('repStartDate')?.value || '';
      const e = document.getElementById('repEndDate')?.value || '';
      return { start: getEffectiveRangeDate('repStartDate', s), end: getEffectiveRangeDate('repEndDate', e) };
    }
    if (inputId === 'exportCustomStart' || inputId === 'exportCustomEnd') {
      const s = document.getElementById('exportCustomStart')?.value || '';
      const e = document.getElementById('exportCustomEnd')?.value || '';
      return { start: s, end: e };
    }
    return null;
  }

  function renderDatePicker() {
    const input = document.getElementById(datePickerInputId);
    if (!input) return;
    const year = datePickerMonth.getFullYear();
    const month = datePickerMonth.getMonth();
    const todayKey = toDatePickerKey(new Date());
    document.getElementById('datePickerMonth').textContent =
      datePickerMonth.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

    const previousMonthEnd = toDatePickerKey(new Date(year, month, 0));
    const nextMonthStart = toDatePickerKey(new Date(year, month + 1, 1));
    document.querySelector('#datePickerModal .date-picker-nav:first-child').disabled =
      Boolean(input.min && previousMonthEnd < input.min);
    document.querySelector('#datePickerModal .date-picker-nav:last-child').disabled =
      Boolean(input.max && nextMonthStart > input.max);

    const pair = getDatePickerPairRange(datePickerInputId);
    const selectedKey = input.value || (pair ? ((datePickerInputId.endsWith('StartDate') || datePickerInputId === 'exportCustomStart') ? pair.start : pair.end) : '');

    const firstDay = new Date(year, month, 1);
    const gridStart = new Date(year, month, 1 - firstDay.getDay());
    const dayButtons = Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index);
      const dateKey = toDatePickerKey(date);
      const isOutside = date.getMonth() !== month;
      const isDisabled = Boolean((input.min && dateKey < input.min) || (input.max && dateKey > input.max));
      const inRange = pair && pair.start && pair.end && dateKey > pair.start && dateKey < pair.end;
      const classes = [
        'calendar-day',
        isOutside ? 'outside' : '',
        inRange ? 'in-range' : '',
        dateKey === selectedKey ? 'selected' : '',
        dateKey === todayKey ? 'today' : ''
      ].filter(Boolean).join(' ');
      const accessibleDate = date.toLocaleDateString('id-ID', {
        day: 'numeric', month: 'long', year: 'numeric'
      });
      return `<button type="button" class="${classes}" data-date="${dateKey}" aria-label="${accessibleDate}" aria-pressed="${dateKey === selectedKey}" ${isDisabled ? 'disabled' : ''} onclick="selectDatePickerDate('${dateKey}')">${date.getDate()}</button>`;
    });
    document.getElementById('datePickerDays').innerHTML = dayButtons.join('');
    const todayButton = document.getElementById('datePickerToday');
    todayButton.disabled = Boolean((input.min && todayKey < input.min) || (input.max && todayKey > input.max));
  }

  function moveDatePickerMonth(amount) {
    datePickerMonth = new Date(datePickerMonth.getFullYear(), datePickerMonth.getMonth() + amount, 1);
    renderDatePicker();
  }

  function selectDatePickerDate(dateKey) {
    const input = document.getElementById(datePickerInputId);
    if (!input) return;
    input.value = dateKey;

    if (datePickerInputId === 'filterTxStartDate') {
      const end = document.getElementById('filterTxEndDate');
      const effEnd = getEffectiveRangeDate('filterTxEndDate', end ? end.value : '');
      if (end && effEnd && dateKey > effEnd) { end.value = dateKey; }
    } else if (datePickerInputId === 'filterTxEndDate') {
      const start = document.getElementById('filterTxStartDate');
      const effStart = getEffectiveRangeDate('filterTxStartDate', start ? start.value : '');
      if (start && effStart && dateKey < effStart) { start.value = dateKey; }
    } else if (datePickerInputId === 'repStartDate') {
      const end = document.getElementById('repEndDate');
      const effEnd = getEffectiveRangeDate('repEndDate', end ? end.value : '');
      if (end && effEnd && dateKey > effEnd) { end.value = dateKey; }
    } else if (datePickerInputId === 'repEndDate') {
      const start = document.getElementById('repStartDate');
      const effStart = getEffectiveRangeDate('repStartDate', start ? start.value : '');
      if (start && effStart && dateKey < effStart) { start.value = dateKey; }
    } else if (datePickerInputId === 'exportCustomStart' || datePickerInputId === 'exportCustomEnd') {
      const isStart = datePickerInputId === 'exportCustomStart';
      const other = document.getElementById(isStart ? 'exportCustomEnd' : 'exportCustomStart');
      if (other && other.value && (isStart ? dateKey > other.value : dateKey < other.value)) other.value = dateKey;
      const errorEl = document.getElementById('exportCustomError');
      if (errorEl) { errorEl.textContent = ''; errorEl.classList.add('hidden'); }
    }

    if (datePickerInputId === 'txDate' || datePickerInputId === 'transferDate') {
      input.classList.add('date-custom-visible');
      const chipsId = datePickerInputId === 'txDate' ? 'dateChips' : 'transferDateChips';
      document.querySelectorAll(`#${chipsId} .date-chip`).forEach(c => c.classList.toggle('active', c.dataset.d === 'custom'));
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (datePickerInputId.startsWith('filterTx')) filterTransactions();
    else if (datePickerInputId.startsWith('repStart') || datePickerInputId.startsWith('repEnd')) filterReports();
    else syncDateRangeFields();
    closeDatePicker();
  }

  function selectTodayInDatePicker() {
    selectDatePickerDate(toDatePickerKey(new Date()));
  }

  function clearDatePickerValue() {
    const input = document.getElementById(datePickerInputId);
    if (!input) return;
    const isRange = datePickerInputId.startsWith('filterTx') || datePickerInputId.startsWith('repStart') || datePickerInputId.startsWith('repEnd') || datePickerInputId.startsWith('exportCustom');
    if (!isRange) return;
    input.value = '';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (datePickerInputId.startsWith('filterTx')) filterTransactions();
    else if (!datePickerInputId.startsWith('exportCustom')) filterReports();
    closeDatePicker();
  }

  function closeDatePicker(event) {
    const overlay = document.getElementById('datePickerModal');
    if (event && event.target !== overlay) return;
    overlay.classList.remove('show');
    if (datePickerEscapeHandler) {
      document.removeEventListener('keydown', datePickerEscapeHandler);
      datePickerEscapeHandler = null;
    }
    syncDateRangeFields();
  }

  // Reset penuh: dipakai saat form tambah dibuka dari awal (navigasi ke layar add).
  function resetAddForm() {
    document.getElementById('amountInput').value = 'Rp 0';
    document.getElementById('txMerchant').value = '';
    document.getElementById('txNote').value = '';
    document.getElementById('txSubCat').value = '';
    const account = getLastUsedTransactionAccount();
    if (account) showSelectedTransactionAccount(account);
    setDateChip('today');
    (window.setType || setType)('expense'); // wrapper native-bridge (activeType)
  }

  // Reset ringan untuk "Simpan & Tambah Lagi": pertahankan jenis transaksi,
  // tanggal terpilih (chip Hari ini/Kemarin/Atur tanggal), dan kategori agar
  // input beruntun tidak perlu diulang; hanya field isian yang dikosongkan.
  function clearAddFormForNextEntry() {
    document.getElementById('amountInput').value = 'Rp 0';
    scheduleNominalCaretSync();
    document.getElementById('txMerchant').value = '';
    document.getElementById('txNote').value = '';
    const selectedCategory = document.querySelector('#categoryGrid .cat-btn.selected')?.dataset.cat || '';
    updateSubcategoryOptions(selectedCategory, '');
  }

  // Dipanggil HANYA setelah transaksi BERHASIL disimpan di form Catat (semua tipe).
  // Menutup keypad nominal dan mengembalikan form ke posisi paling atas.
  function finalizeAddSave() {
    closeMoneyKeypad();
    const form = document.getElementById('screen-add');
    if (form) form.scrollTop = 0;
    // Tutup keypad mengubah tinggi konten; kunci posisi atas setelah layout selesai.
    requestAnimationFrame(() => { if (form) form.scrollTop = 0; });
  }

  function getLastUsedTransactionAccount() {
    return accounts.find(account => account.name === lastUsedAccounts.transaction) ||
      accounts[0] ||
      null;
  }

  function showSelectedTransactionAccount(account) {
    document.getElementById('selectedAccName').textContent = account.name;
    renderAccountIcon(
      document.getElementById('selectedAccLogo'),
      account.name,
      inferAccountType(account.name) || account.type
    );
  }

  // ===== Carousel dashboard =====
  const carouselState = new WeakMap();
  let carouselSettleTimer = 0;
  const carouselMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function updateCarouselVisual(c) {
    let state = carouselState.get(c);
    if (!state) {
      state = { slides: Array.from(c.querySelectorAll('.carousel-slide')), step: 0 };
      carouselState.set(c, state);
    }
    const slides = state.slides;
    if (!slides.length) return;
    // Semua pembacaan layout sebelum penulisan style: hindari forced reflow per frame.
    if (!state.step) {
      state.step = (slides.length > 1 ? slides[1].offsetLeft - slides[0].offsetLeft : 0) || c.clientWidth || 1;
    }
    const pos = c.scrollLeft / state.step;
    const reduce = Boolean(carouselMotionQuery && carouselMotionQuery.matches);
    const effects = slides.map((slide, i) => {
      const p = Math.min(1, Math.abs(i - pos));
      return {
        slide,
        opacity: reduce ? '1' : (1 - p).toFixed(3),
        transform: reduce ? '' : `scale(${(1 - 0.05 * p).toFixed(4)})`
      };
    });
    effects.forEach(effect => {
      effect.slide.style.opacity = effect.opacity;
      effect.slide.style.transform = effect.transform;
    });
  }

  // Penulisan langsung di event scroll: rAF menambah latency satu frame.
  function applyCarouselVisual(c) {
    if (!c) return;
    c.classList.add('carousel-swiping');
    updateCarouselVisual(c);
    clearTimeout(carouselSettleTimer);
    carouselSettleTimer = setTimeout(() => {
      carouselSettleTimer = 0;
      c.classList.remove('carousel-swiping');
      const state = carouselState.get(c);
      (state ? state.slides : c.querySelectorAll('.carousel-slide')).forEach(slide => {
        slide.style.transform = '';
        slide.style.opacity = '';
      });
      // Cache step dibuang saat diam supaya perubahan ukuran layar terbaca di gesture berikutnya.
      carouselState.delete(c);
    }, 300);
  }

  // Promosi layer dilakukan sejak touchstart, bukan saat scroll pertama,
  // supaya tidak ada jeda kompositor di frame awal geseran.
  document.addEventListener('touchstart', event => {
    const c = event.target instanceof Element ? event.target.closest('#cardCarousel') : null;
    if (c) applyCarouselVisual(c);
  }, { passive: true });

  function updateCarouselDots() {
    const c = document.getElementById('cardCarousel');
    if (!c) return;
    applyCarouselVisual(c);
    const idx = Math.round(c.scrollLeft / c.clientWidth);
    document.querySelectorAll('#carouselDots .dot').forEach((d, i) => d.classList.toggle('active', i === idx));
  }

  // ===== Filter transaksi =====
  let txFilterType = 'expense';
  function setTxFilter(f) {
    txFilterType = f;
    document.querySelectorAll('#txTabs .tx-tab').forEach(b => {
      const active = b.dataset.f === f;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active);
    });
    filterTransactions();
  }

  // ===== Filter laporan =====

// === Donut chart laporan (komponen bersama: Laporan & drill-down sub kategori) ===
const __donutStates = new WeakMap();
function renderReportDonut(config) {
  const {
    svgContainer,
    centerContainer,
    items,
    total,
    colors,
    ariaLabel,
    centerTotalText,
    resetKey,
    onSelect
  } = config || {};

  const W = 360, H = 300, cx = 180, cy = 150;
  const R_OUT = 72, RING = 24, R = R_OUT - RING / 2; // 60 (lubang tengah tetap 48)
  const C = 2 * Math.PI * R;
  // Konfigurasi label luar donut — ubah di sini bila perlu.
  const LABEL_MIN_PCT = 0;   // 0 = semua segmen diberi label luar (ubah bila perlu)
  const LABEL_MIN_GAP = 30;  // jarak vertikal minimal antar label di sisi yang sama
  const LABEL_MAX_W = 86;    // lebar maksimal teks nama (unit viewBox)
  const LABEL_FONT = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const MIN_ANGLE = 2 * Math.PI / 180;   // ~2deg
  const GAP_ANGLE = 1.5 * Math.PI / 180; // ~1.5deg antar irisan
  const OTHER_COLOR = '#94a3b8';
  const t = Number(total) > 0 ? Number(total) : 0;

  let chartItems = (items || []).filter(it => (Number(it.amount) || 0) > 0).map(it => ({
    name: String(it.name || ''),
    amount: Number(it.amount) || 0,
    _color: it.color || null
  }));
  if (chartItems.length > 6) {
    const top = chartItems.slice(0, 5);
    const rest = chartItems.slice(5).reduce((sum, it) => sum + it.amount, 0);
    chartItems = [...top, { name: 'Lainnya', amount: rest, _color: OTHER_COLOR }];
  }
  chartItems = chartItems.map((it, i) => ({
    name: it.name,
    amount: it.amount,
    color: it._color || (colors && colors[i % colors.length]) || OTHER_COLOR
  }));

  let st = __donutStates.get(svgContainer);
  if (!st || st.resetKey !== resetKey) {
    st = { resetKey, selected: -1 };
    __donutStates.set(svgContainer, st);
  }
  if (st.selected >= chartItems.length) st.selected = -1;

  const defaultCenter = centerTotalText || (typeof formatRp === 'function' ? formatRp(t) : String(t));
  function setCenterDefault() {
    if (!centerContainer) return;
    centerContainer.classList.remove('is-selected');
    centerContainer.innerHTML = `<span class="donut-center-label">Total</span><strong class="donut-center-value">${escapeHTML(defaultCenter)}</strong>`;
  }
  function setCenterSelected(idx) {
    if (!centerContainer) return;
    const it = chartItems[idx];
    if (!it) { setCenterDefault(); return; }
    const pct1 = t ? ((it.amount / t) * 100) : 0;
    const shortName = it.name.length > 18 ? it.name.slice(0, 17) + '…' : it.name;
    centerContainer.classList.add('is-selected');
    centerContainer.innerHTML = `<span class="donut-center-name">${escapeHTML(shortName)}</span><strong class="donut-center-value">${escapeHTML(formatRp(it.amount))}</strong><span class="donut-center-pct" style="color:${it.color}">${pct1.toFixed(1).replace('.', ',')}%</span>`;
  }

  // Bungkus nama label jadi beberapa baris agar muat penuh (tidak pernah dipotong).
  const labelMeasureCtx = (typeof document !== 'undefined')
    ? document.createElement('canvas').getContext('2d')
    : null;
  function wrapDonutLabel(text, maxWidth) {
    if (labelMeasureCtx) labelMeasureCtx.font = LABEL_FONT;
    const textWidth = s => labelMeasureCtx ? labelMeasureCtx.measureText(s).width : s.length * 5.4;
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    words.forEach(word => {
      const test = cur ? `${cur} ${word}` : word;
      if (textWidth(test) <= maxWidth || !cur) cur = test;
      else { lines.push(cur); cur = word; }
    });
    if (cur) lines.push(cur);
    const out = [];
    lines.forEach(line => {
      if (textWidth(line) <= maxWidth || line.length <= 1) { out.push(line); return; }
      // Kata tunggal yang lebih lebar dari kolom: pecah per karakter.
      let part = '';
      for (const ch of line) {
        if (part && textWidth(part + ch) > maxWidth) { out.push(part); part = ch; }
        else part += ch;
      }
      if (part) out.push(part);
    });
    return out.length ? out : [''];
  }

  function render() {
    let svg = `<svg viewBox="0 0 ${W} ${H}" class="donut-svg-interactive" role="img" aria-label="${escapeHTML(ariaLabel || 'Komposisi pengeluaran')}">`;
    if (!chartItems.length || t <= 0) {
      svg += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="var(--kasku-outline, #475569)" stroke-width="${RING}"/>`;
      svg += `<circle class="donut-bg" cx="${cx}" cy="${cy}" r="${R - RING/2 - 1}" fill="transparent"/>`;
      svg += `</svg>`;
      svgContainer.innerHTML = svg;
      setCenterDefault();
      return;
    }

    const n = chartItems.length;
    const raw = chartItems.map(it => (it.amount / t) * 2 * Math.PI);
    let angles = raw.slice();
    const mins = chartItems.map(it => ((it.amount / t) < 0.01 ? MIN_ANGLE : 0));
    const need = mins.map((m, i) => Math.max(0, m - angles[i]));
    const needSum = need.reduce((a,b)=>a+b,0);
    const reducible = angles.reduce((sum,a,i)=>sum+Math.max(0,a-mins[i]),0) || 1;
    angles = angles.map((a,i)=>Math.max(a, mins[i]) - needSum * Math.max(0,a-mins[i]) / reducible);
    const gapTotal = n > 1 ? GAP_ANGLE * n : 0;
    const gap = n > 1 ? GAP_ANGLE : 0;
    const sumA = angles.reduce((a,b)=>a+b,0) || 1;
    if (gapTotal > 0) {
      const scale = (2 * Math.PI - gapTotal) / sumA;
      angles = angles.map(a => a * scale);
    }

    let acc = -Math.PI / 2;
    const segs = chartItems.map((it, i) => {
      const a0 = acc + gap / 2;
      const a1 = acc + angles[i] - gap / 2;
      const mid = (a0 + a1) / 2;
      acc += angles[i];
      const segLen = Math.max(0, (a1 - a0) * R);
      const sel = st.selected === i;
      const dim = st.selected !== -1 && !sel;
      const bump = sel ? 5 : 0;
      return { ...it, i, a0, a1, mid, segLen, sel, dim, ox: Math.cos(mid)*bump, oy: Math.sin(mid)*bump, pct: (it.amount / t) * 100 };
    });

    segs.forEach(s => {
      const off = -(s.a0 + Math.PI / 2) * R;
      const op = s.dim ? 0.3 : 1;
      const aria = `${s.name}, ${s.pct.toFixed(1)}%, ${formatRp(s.amount)}`;
      svg += `<g class="donut-seg" data-i="${s.i}" role="button" tabindex="0" aria-label="${escapeHTML(aria)}" style="cursor:pointer">`;
      svg += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="transparent" stroke-width="${RING + 18}" stroke-dasharray="${s.segLen.toFixed(2)} ${(C - s.segLen).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="translate(${s.ox.toFixed(2)} ${s.oy.toFixed(2)})" pointer-events="stroke"/>`;
      svg += `<circle cx="${(cx + s.ox).toFixed(2)}" cy="${(cy + s.oy).toFixed(2)}" r="${R}" fill="none" stroke="${s.color}" stroke-width="${RING}" stroke-dasharray="${s.segLen.toFixed(2)} ${(C - s.segLen).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="rotate(-90 ${(cx + s.ox).toFixed(2)} ${(cy + s.oy).toFixed(2)})" opacity="${op}" pointer-events="none"/>`;
      svg += `</g>`;
    });

    // Label luar hanya untuk segmen yang cukup besar (selain itu tanpa label).
    const labelData = segs
      .filter(s => s.pct >= LABEL_MIN_PCT)
      .map(s => {
        const x0 = cx + Math.cos(s.mid) * R_OUT;          // tepi luar irisan
        const y0 = cy + Math.sin(s.mid) * R_OUT;
        const x1 = cx + Math.cos(s.mid) * (R_OUT + 8);    // keluar radial ~8px
        const y1 = cy + Math.sin(s.mid) * (R_OUT + 8);
        const side = Math.cos(s.mid) >= 0 ? 'right' : 'left';
        const lines = wrapDonutLabel(s.name, LABEL_MAX_W); // nama LENGKAP, boleh >1 baris
        const h = lines.length * 12 + 14;                  // tinggi blok: baris nama + persen
        const lineX = side === 'right' ? (cx + R_OUT + 12) : (cx - R_OUT - 12);
        return { ...s, x0, y0, x1, y1, anchorY: y1, ly: y1, side, lines, h, lineX };
      });

    // Atur posisi vertikal label per sisi: tetap urut atas-bawah, jaga jarak minimal.
    function relax(side) {
      const list = labelData.filter(l => l.side === side).sort((a, b) => a.anchorY - b.anchorY);
      const top = 16, bot = H - 16;
      if (!list.length) return;
      // Mulai sedekat mungkin dengan jangkar segmen (garis tetap pendek).
      list.forEach(l => { l.ly = Math.min(bot, Math.max(top, l.anchorY)); });
      for (let pass = 0; pass < 8; pass++) {
        for (let i = 1; i < list.length; i++) {
          const need = Math.max(LABEL_MIN_GAP, (list[i - 1].h + list[i].h) / 2 + 4);
          if (list[i].ly - list[i - 1].ly < need) list[i].ly = list[i - 1].ly + need;
        }
        if (list[list.length - 1].ly > bot) list[list.length - 1].ly = bot;
        for (let i = list.length - 2; i >= 0; i--) {
          const need = Math.max(LABEL_MIN_GAP, (list[i].h + list[i + 1].h) / 2 + 4);
          if (list[i + 1].ly - list[i].ly < need) list[i].ly = list[i + 1].ly - need;
        }
        if (list[0].ly < top) list[0].ly = top;
      }
    }
    relax('left'); relax('right');

    // Rute garis label tanpa persilangan: batang vertikal bertingkat.
    // Sisi kiri: makin ke bawah batang makin dekat donat (kanan: kebalikannya),
    // jadi garis tidak saling memotong walau baris label bergeser dari jangkarnya.
    ['left', 'right'].forEach(side => {
      const list = labelData.filter(l => l.side === side).sort((a, b) => a.ly - b.ly);
      const n = list.length;
      if (!n) return;
      const edge = side === 'left' ? (cx - R_OUT - 12) : (cx + R_OUT + 12);
      // Batang tidak boleh masuk cincin donat (x <= cx-R_OUT / x >= cx+R_OUT)
      // maupun melewati titik radial label lain.
      const limit = side === 'left'
        ? Math.min(Math.min(...list.map(l => l.x1)) - 2, cx - R_OUT - 2)
        : Math.max(Math.max(...list.map(l => l.x1)) + 2, cx + R_OUT + 2);
      const room = Math.max(0, Math.abs(limit - edge));
      const step = n > 1 ? room / (n - 1) : 0;
      list.forEach((l, i) => {
        l.trunkX = edge + (side === 'left' ? 1 : -1) * step * i;
      });
    });

    const ordered = [
      ...labelData.filter(l => l.side === 'left').sort((a, b) => a.ly - b.ly),
      ...labelData.filter(l => l.side === 'right').sort((a, b) => a.ly - b.ly)
    ];
    ordered.forEach(l => {
      const isRight = l.side === 'right';
      const textX = l.lineX + (isRight ? 5 : -5);
      const op = (st.selected !== -1 && st.selected !== l.i) ? 0.3 : 1;
      const aria = `${l.name}, ${l.pct.toFixed(1)}%, ${formatRp(l.amount)}`;
      svg += `<g class="donut-label" data-i="${l.i}" role="button" tabindex="0" aria-label="${escapeHTML(aria)}" style="cursor:pointer" opacity="${op}">`;
      // tepi irisan -> radial keluar -> siku ke batang -> turun/naik ke baris label -> teks
      svg += `<polyline points="${l.x0.toFixed(1)},${l.y0.toFixed(1)} ${l.x1.toFixed(1)},${l.y1.toFixed(1)} ${l.trunkX.toFixed(1)},${l.y1.toFixed(1)} ${l.trunkX.toFixed(1)},${l.ly.toFixed(1)} ${textX.toFixed(1)},${l.ly.toFixed(1)}" fill="none" stroke="${l.color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
      const blockTop = l.ly - l.h / 2;
      l.lines.forEach((line, k) => {
        svg += `<text x="${textX.toFixed(1)}" y="${(blockTop + 10 + k * 12).toFixed(1)}" text-anchor="${isRight ? 'start' : 'end'}" font-size="10" font-weight="400" fill="var(--nt-sub, #64748b)">${escapeHTML(line)}</text>`;
      });
      const pctY = blockTop + 10 + l.lines.length * 12 + 2;
      svg += `<text x="${textX.toFixed(1)}" y="${pctY.toFixed(1)}" text-anchor="${isRight ? 'start' : 'end'}" font-size="10" font-weight="700" fill="${l.color}">${Math.round(l.pct)}%</text>`;
      svg += `<rect x="${(isRight ? l.lineX : 0).toFixed(1)}" y="${(blockTop - 2).toFixed(1)}" width="${(isRight ? (W - l.lineX) : l.lineX).toFixed(1)}" height="${(l.h + 4).toFixed(1)}" rx="4" fill="transparent"/>`;
      svg += `</g>`;
    });

    svg += `<circle class="donut-bg" cx="${cx}" cy="${cy}" r="${R - RING/2 - 2}" fill="transparent"/>`;
    svg += `</svg>`;
    svgContainer.innerHTML = svg;

    svgContainer.onclick = (e) => {
      const seg = e.target.closest('[data-i]');
      if (seg) {
        const idx = parseInt(seg.getAttribute('data-i'), 10);
        st.selected = (st.selected === idx) ? -1 : idx;
      } else {
        st.selected = -1;
      }
      render();
      if (st.selected >= 0) setCenterSelected(st.selected); else setCenterDefault();
      if (typeof onSelect === 'function') onSelect(st.selected, chartItems);
    };
    svgContainer.onkeydown = (e) => {
      const seg = e.target.closest('[data-i]');
      if (!seg) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seg.click(); }
    };

    if (st.selected >= 0) setCenterSelected(st.selected); else setCenterDefault();
    if (typeof onSelect === 'function') onSelect(st.selected, chartItems);
  }

  render();
}

  let reportGrouping = 'category';
  let reportDetail = null;
  let reportOtherCategoryKeys = null;
  function filterReports() {
    const startDate = document.getElementById('repStartDate').value;
    const endDate = document.getElementById('repEndDate').value;
    document.getElementById('repEndDate').min = startDate;
    document.getElementById('repStartDate').max = endDate;
    renderReports();
  }

  // Buka layar terpisah riwayat transaksi untuk kategori yang diklik.
  // Level 1: tampil daftar sub kategori. Level 2: tampil transaksi sub kategori.
  // Kirim dimensi, key (nama kategori, sinkron dengan data transaksi), dan nominal total kartu.
  function openReportDetail(dimension, key, amount) {
    const isOther = key === 'Kategori lain' && Array.isArray(reportOtherCategoryKeys) && reportOtherCategoryKeys.length;
    reportDetail = {
      dimension: dimension,
      key: key,
      name: key,
      total: Number(amount) || 0,
      startDate: (document.getElementById('repStartDate') && document.getElementById('repStartDate').value) || getPeriodInfo().startKey,
      endDate: (document.getElementById('repEndDate') && document.getElementById('repEndDate').value) || getPeriodInfo().endKey,
      level: 1,
      subKey: null,
      subTotal: null,
      otherKeys: isOther ? reportOtherCategoryKeys.slice() : null,
    };
    navigate('report-detail');
  }

  // Klik sub kategori di level 1: lanjut ke riwayat transaksi sub kategori tersebut.
  // Jika sub kategori '(tanpa sub kategori)', tetap tampil nama kategori asli di header.
  function openReportSub(subKey, subAmount) {
    reportDetail.level = 2;
    reportDetail.subKey = subKey;
    reportDetail.subTotal = Number(subAmount) || 0;
    reportDetail.name = subKey === '(tanpa sub kategori)' ? (reportDetail.key || subKey) : subKey;
    renderReportDetail();
  }

  function renderReportDetail() {
    if (!reportDetail) return;
    const { dimension, key, name, startDate, endDate, level, subKey, otherKeys } = reportDetail;
    const formatDate = value => new Date(value + 'T12:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    const titleEl = document.getElementById('repDetailTitle');
    const periodEl = document.getElementById('repDetailPeriod');
    const listEl = document.getElementById('repDetailList');
    if (titleEl) titleEl.textContent = name;
    if (periodEl && startDate && endDate) periodEl.textContent = formatDate(startDate) + ' – ' + formatDate(endDate);

    const start = startDate || '';
    const end = endDate || '';
    const base = sampleTx.filter(tx => {
      if (!isTxInActivePeriod(tx)) return false;
      if (tx.type !== 'expense' || isOpeningBalanceTx(tx)) return false;
      if (start && tx.date < start) return false;
      if (end && tx.date > end) return false;
      const val = String(tx[dimension] || 'Lainnya');
      if (Array.isArray(otherKeys) && otherKeys.length) return otherKeys.includes(val);
      return val === key;
    });

    // Level 1: tampil daftar sub kategori terlebih dahulu.
    if (level === 1 && dimension === 'category') {
      const subMap = new Map();
      base.forEach(tx => {
        const sub = tx.sub || '(tanpa sub kategori)';
        subMap.set(sub, (subMap.get(sub) || 0) + tx.amount);
      });
      const ranked = [...subMap.entries()].sort((a, b) => b[1] - a[1]);
      const cardPalette = ['#2563eb', '#f97316', '#3b82f6', '#a855f7', '#e11d48', '#f59e0b', '#6366f1', '#60a5fa'];
      // Sub kategori memakai ikon kategori induknya (sama seperti Budget).
      const categoryIcon = categoryIconName(key);
      if (!ranked.length) {
        listEl.innerHTML = '<p class="text-slate-500 text-center py-10">Tidak ada sub kategori pada periode ini.</p>';
        return;
      }
      // Donut chart breakdown per sub kategori (level 1, komponen bersama). Daftar kartu di bawah tidak diubah.
      const donutWrap = document.getElementById('repDetailDonutWrap');
      const donutEl = document.getElementById('repDetailDonut');
      const donutLabel = document.getElementById('repDetailDonutLabel');
      const donutTotal = document.getElementById('repDetailDonutTotal');
      const donutCenter = document.getElementById('repDetailDonutCenter');
      const donutLegend = document.getElementById('repDetailDonutLegend');
      if (donutWrap && donutEl && donutLabel) {
        const rTotal = ranked.reduce((sum, [, amount]) => sum + amount, 0);
        const palette = ['#2563eb', '#f97316', '#3b82f6', '#a855f7', '#e11d48', '#f59e0b', '#6366f1', '#60a5fa'];
        donutWrap.classList.remove('hidden');
        donutLabel.textContent = 'Per Sub Kategori';
        if (donutTotal) donutTotal.textContent = formatRp(rTotal);
        renderReportDonut({
          svgContainer: donutEl,
          centerContainer: donutCenter || donutTotal,
          items: ranked.map(([sub, amount]) => ({ name: sub === '(tanpa sub kategori)' ? 'Tanpa sub kategori' : sub, amount })),
          total: rTotal,
          colors: palette,
          ariaLabel: 'Diagram per sub kategori',
          centerTotalText: formatRp(rTotal),
          resetKey: `detail|${key}|${startDate}|${endDate}|${rTotal}|${ranked.length}`,
          onSelect: (idx, chartItems) => {
            const rows = listEl.querySelectorAll('.nt-row');
            rows.forEach((row) => row.classList.remove('is-selected', 'is-dimmed'));
            if (idx < 0 || !rows.length) return;
            const isOther = chartItems[idx] && chartItems[idx].name === 'Lainnya';
            if (isOther) {
              rows.forEach((row, i) => {
                const sel = (rows.length > 5 && i >= 5);
                row.classList.toggle(sel ? 'is-selected' : 'is-dimmed', true);
              });
            } else {
              rows.forEach((row, i) => {
                row.classList.toggle(i === idx ? 'is-selected' : 'is-dimmed', true);
              });
            }
          }
        });
        // Daftar kartu sub kategori di bawah tetap ditampilkan (tidak diganti legenda chart).
        if (donutLegend) donutLegend.innerHTML = '';
      } else if (donutWrap) {
        donutWrap.classList.add('hidden');
      }
      const html = ranked.map(([sub, amount], i) => {
        const color = cardPalette[i % cardPalette.length];
        const icon = categoryIcon;
        const isNoSub = sub === '(tanpa sub kategori)';
        const displayName = isNoSub ? 'Tanpa sub kategori' : sub;
        const safe = escapeHTML(displayName);
        const arg = escapeHTML(sub);
        return `<div class="nt-row" style="--c:${color}" onclick="openReportSub('${arg}', ${amount})" role="button" aria-label="Lihat ${safe}">
          <span class="nt-ico"><i class="fas ${icon}" style="font-size:20px;color:${color}"></i></span>
          <div class="nt-rt"><b>${safe}</b><span class="font-semibold text-sm text-red-500 whitespace-nowrap">- ${formatRp(amount)}</span></div>
          <button class="nt-go" aria-hidden="true"><svg class="nt-i" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
        </div>`;
      }).join('');
      listEl.innerHTML = html;
      return;
    }

    // Level 1 untuk kartu agregat Akun/Merchant: tampil daftar akun/merchant dulu.
    if (level === 1 && Array.isArray(otherKeys) && otherKeys.length && dimension !== 'category') {
      const cardPalette = ['#2563eb', '#f97316', '#3b82f6', '#a855f7', '#e11d48', '#f59e0b', '#6366f1', '#60a5fa'];
      const grouped = new Map(otherKeys.map(name => [name, 0]));
      base.forEach(tx => {
        const value = String(tx[dimension] || 'Lainnya');
        if (grouped.has(value)) grouped.set(value, grouped.get(value) + tx.amount);
      });
      document.getElementById('repDetailDonutWrap')?.classList.add('hidden');
      listEl.innerHTML = [...grouped.entries()]
        .sort((left, right) => right[1] - left[1])
        .map(([name, amount], i) => {
          const color = cardPalette[i % cardPalette.length];
          const icon = dimension === 'account'
            ? (accountTypeIcons[inferAccountType(name)] || 'fa-wallet')
            : 'fa-store';
          const safe = escapeHTML(name);
          const arg = escapeHTML(name);
          return `<div class="nt-row" style="--c:${color}" onclick="openReportDetail('${dimension}', '${arg}', ${amount})" role="button" aria-label="Lihat ${safe}">
            <span class="nt-ico"><i class="fas ${icon}" style="font-size:20px;color:${color}"></i></span>
            <div class="nt-rt"><b>${safe}</b><span class="font-semibold text-sm text-red-500 whitespace-nowrap">- ${formatRp(amount)}</span></div>
            <button class="nt-go" aria-hidden="true"><svg class="nt-i" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
          </div>`;
        }).join('');
      return;
    }

    // Level 2: riwayat transaksi sub kategori (atau langsung untuk akun/merchant).
    document.getElementById('repDetailDonutWrap')?.classList.add('hidden');
    const filtered = base.filter(tx => subKey ? String(tx.sub || '(tanpa sub kategori)') === subKey : true)
      .sort((a, b) =>
        b.date.localeCompare(a.date) ||
        String(b.time || '').localeCompare(String(a.time || '')) ||
        Number(b.id) - Number(a.id)
      );

    if (!filtered.length) {
      listEl.innerHTML = '<p class="text-slate-500 text-center py-10">Tidak ada transaksi pada periode ini.</p>';
      return;
    }
    const capFirst = str => str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
    const days = new Map();
    filtered.forEach(tx => { if (!days.has(tx.date)) days.set(tx.date, []); days.get(tx.date).push(tx); });
    const html = [...days.entries()].map(([date, transactions]) => {
      const dayLabel = capFirst(new Date(date + 'T12:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
      const dayTotalText = sumDayTotal(transactions, 'expense');
      const cards = transactions.map(tx => {
        const icon = transactionIconInfo(tx);
        const amtClass = tx.type === 'income' ? ' text-emerald-600' : ' text-red-600';
        const sign = tx.type === 'income' ? '+' : '- ';
        const itemTitle = (level === 2) ? (tx.sub || tx.category || tx.merchant || 'Transaksi') : (tx.category || tx.merchant || 'Transaksi');
        const account = tx.account || '-';
        const note = String(tx.note || '').trim();
        const subLine = note ? `${account} - ${note}` : account;
        return `<div class="nt-tcard" onclick="openEdit(${Number(tx.id)})">
          <span class="nt-ic"><span class="w-11 h-11 rounded-xl ${icon.color} flex items-center justify-center" style="font-size:18px"><i class="fas ${icon.icon}"></i></span></span>
          <div class="nt-mid"><b>${escapeHTML(itemTitle)}</b><span>${escapeHTML(subLine)}</span></div>
          <span class="nt-amt${amtClass}">${sign}${formatRp(Number(tx.amount)||0)}</span>
        </div>`;
      }).join('');
      return `<div class="nt-grp"><span>${escapeHTML(dayLabel)}</span>${dayTotalText ? `<b class="tx-day-total expense">${escapeHTML(dayTotalText)}</b>` : ''}</div><div class="nt-tx-list">${cards}</div>`;
    }).join('');
    listEl.innerHTML = html;
  }

  function resetReportDateRange() {
    document.getElementById('repStartDate').value = '';
    document.getElementById('repEndDate').value = '';
    document.getElementById('repStartDate').removeAttribute('max');
    document.getElementById('repEndDate').removeAttribute('min');
    renderReports();
  }
  function setRepFilter(f) {
    document.querySelectorAll('#repFilter .filter-btn').forEach(b => {
      const active = b.dataset.f === f;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    reportGrouping = f;
    renderReports();
  }

  function selectCat(el) {
    document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('selected'));
    el.classList.add('selected');
    updateSubcategoryOptions(el.dataset.cat);
  }

  function openAddSheet() { document.getElementById('addModal').classList.add('show'); }
  function closeAddSheet(e) {
    if (!e || e.target.id === 'addModal') document.getElementById('addModal').classList.remove('show');
  }

  function prepareTransferForm() {
    if (accounts.length < 2) {
      alert('Tambahkan minimal dua akun untuk melakukan transfer.');
      (window.setType || setType)('expense'); // wrapper native-bridge (activeType)
      return;
    }
    const fromSelect = document.getElementById('transferFrom');
    const toSelect = document.getElementById('transferTo');
    const lastUsed = window.getLastUsedAccounts();
    const fromAccount = accounts.find(account => account.name === lastUsed.transferFrom)
      || accounts.find(account => account.name === lastUsed.transaction)
      || accounts[0];
    const toAccount = accounts.find(account =>
      account.name === lastUsed.transferTo && account.name !== fromAccount.name
    ) || accounts.find(account => account.name !== fromAccount.name) || accounts[0];
    // Jika akun terakhir tersimpan sudah dihapus, kosongkan pilihan (user pilih ulang).
    const fromMissing = lastUsed.transferFrom && !accounts.some(a => a.name === lastUsed.transferFrom);
    const toMissing = lastUsed.transferTo && !accounts.some(a => a.name === lastUsed.transferTo);
    const resolvedFrom = fromMissing ? null : fromAccount;
    const resolvedTo = (toMissing || (resolvedFrom && toAccount.name === resolvedFrom.name && accounts.length < 2)) ? null : toAccount;
    fromSelect.value = resolvedFrom ? resolvedFrom.name : '';
    toSelect.value = resolvedTo ? resolvedTo.name : '';
    if (resolvedFrom) renderTransferAccountButton('from', resolvedFrom);
    else {
      const l = document.getElementById('transferFromLabel'); if (l) l.textContent = 'Pilih akun';
    }
    if (resolvedTo) renderTransferAccountButton('to', resolvedTo);
    else {
      const l = document.getElementById('transferToLabel'); if (l) l.textContent = 'Pilih akun';
    }
    document.getElementById('transferAmount').value = 'Rp 0';
    scheduleNominalCaretSync();
    document.getElementById('transferNote').value = '';
    setTransferDateChip('today');
    document.querySelectorAll('#adminFeeChips .date-chip').forEach((chip, index) => {
      chip.classList.toggle('active', index === 0);
    });
    const custom = document.getElementById('customAdminFee');
    if (custom) {
      custom.value = '';
      custom.hidden = true;
      custom.classList.add('hidden');
    }
  }

  // Reset ringan untuk "Simpan & Tambah Lagi" pada transfer: pertahankan tanggal
  // (termasuk custom), akun Dari/Ke, dan biaya admin; hanya nominal + catatan.
  function clearTransferFormForNextEntry() {
    document.getElementById('transferAmount').value = 'Rp 0';
    scheduleNominalCaretSync();
    const note = document.getElementById('transferNote');
    if (note) note.value = '';
  }
  function renderTransferAccountButton(direction, account) {
    const type = inferAccountType(account.name) || account.type;
    renderAccountIcon(
      document.getElementById(direction === 'from' ? 'transferFromIcon' : 'transferToIcon'),
      account.name,
      type
    );
    document.getElementById(direction === 'from' ? 'transferFromLabel' : 'transferToLabel').textContent =
      account.name;
  }
  window.openTransferAccountPicker = function(direction) {
    if (direction !== 'from' && direction !== 'to') {
      alert('Pilihan akun tidak valid.');
      return;
    }
    transferAccountPickerTarget = direction;
    document.getElementById('transferAccountPickerTitle').textContent =
      direction === 'from' ? 'Pilih akun sumber' : 'Pilih akun tujuan';
    document.getElementById('transferAccountPickerCount').textContent =
      `${accounts.length} akun tersedia`;
    const select = document.getElementById(direction === 'from' ? 'transferFrom' : 'transferTo');
    const list = document.getElementById('transferAccountOptions');
    list.replaceChildren();
    const typeOrder = ['Cash', 'Bank', 'Bank Digital', 'E-Wallet', 'E-Money', 'Investasi'];
    const byType = {};
    accounts.forEach(account => {
      const type = inferAccountType(account.name) || account.type;
      if (!byType[type]) byType[type] = [];
      byType[type].push(account);
    });
    const orderedTypes = [
      ...typeOrder.filter(t => byType[t]),
      ...Object.keys(byType).filter(t => !typeOrder.includes(t))
    ];
    orderedTypes.forEach(type => {
      const header = document.createElement('div');
      header.className = 'transfer-account-type-header';
      header.textContent = type === 'Cash' ? 'Tunai' : type;
      list.append(header);
      byType[type].forEach(account => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'transfer-account-option';
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(select.value === account.name));
        option.addEventListener('click', () => window.selectTransferAccount(account.name));

        const icon = document.createElement('span');
        icon.className = 'home-account-icon';
      renderAccountIcon(icon, account.name, type);
      option.append(icon);

      const info = document.createElement('span');
      info.className = 'transfer-account-option-info';
      const name = document.createElement('span');
      name.className = 'transfer-account-option-name';
      name.textContent = account.name;
      const typeLabel = document.createElement('span');
      typeLabel.className = 'transfer-account-option-type';
      typeLabel.textContent = type === 'Cash' ? 'Tunai' : type;
      info.append(name, typeLabel);
      option.append(info);

      list.append(option);
      });
    });
    document.getElementById('transferAccountPickerModal').classList.add('show');
  };
  window.closeTransferAccountPicker = function() {
    document.getElementById('transferAccountPickerModal').classList.remove('show');
  };
  window.selectTransferAccount = function(name) {
    const account = accounts.find(item => item.name === name);
    if (!account) {
      alert('Akun tidak ditemukan.');
      return;
    }
    const select = document.getElementById(
      transferAccountPickerTarget === 'from' ? 'transferFrom' : 'transferTo'
    );
    select.value = account.name;
    renderTransferAccountButton(transferAccountPickerTarget, account);
    window.closeTransferAccountPicker();
  }
  function setAdminFee(el) {
    document.querySelectorAll('#adminFeeChips .date-chip').forEach(c => c.classList.remove('active'));
    el.classList.add('active');
    const custom = document.getElementById('customAdminFee');
    if (el.dataset.fee === 'custom') {
      custom.hidden = false;
      custom.classList.remove('hidden');
      custom.focus();
    } else {
      custom.hidden = true;
      custom.classList.add('hidden');
      custom.value = '';
    }
  }



  // Swipe kiri/kanan pada layar Catat Transaksi untuk pindah tab Pengeluaran/Pemasukan/Transfer.
  (function initAddTxTabSwipe() {
    const screen = document.getElementById('screen-add');
    if (!screen) return;
    const types = ['expense', 'income', 'transfer'];
    function currentTxType() {
      const tf = document.getElementById('transferFields');
      if (tf && !tf.hidden && !tf.classList.contains('hidden')) return 'transfer';
      const inc = document.getElementById('type-income');
      if (inc && /emerald|shadow/.test(inc.className) && inc.className.includes('bg-white')) return 'income';
      return 'expense';
    }
    let startX = 0, startY = 0, tracking = false, locked = null;
    screen.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length !== 1) { tracking = false; return; }
      if (currentScreen !== 'add') { tracking = false; return; }
      // Mode edit: tipe terkunci, swipe tidak pindah tab.
      if (typeof transactionFormMode !== 'undefined' && transactionFormMode === 'edit') { tracking = false; return; }
      const t = e.target;
      if (t && t.closest && t.closest('input, textarea, select, [data-money-input], .money-keypad, .category-grid, #txTypeTabs, #dateChips, #transferDateChips, #adminFeeChips, #txSubCatChips, button, a')) {
        tracking = false; return;
      }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
      locked = null;
    }, { passive: true });
    screen.addEventListener('touchmove', (e) => {
      if (!tracking || !e.touches || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (locked === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        locked = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      }
      if (locked === 'v') { tracking = false; }
    }, { passive: true });
    screen.addEventListener('touchend', (e) => {
      if (!tracking || locked !== 'h') { tracking = false; locked = null; return; }
      const touch = e.changedTouches && e.changedTouches[0];
      if (!touch) { tracking = false; locked = null; return; }
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      tracking = false; locked = null;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      const cur = currentTxType();
      const idx = types.indexOf(cur);
      if (idx < 0) return;
      const next = dx < 0 ? idx + 1 : idx - 1;
      if (next < 0 || next >= types.length) return;
      const fn = window.setType || setType; if (typeof fn === 'function') fn(types[next]);
    }, { passive: true });
  })();

// Diekspor otomatis oleh generator P01; diverifikasi scripts/check-globals.mjs.
installGlobals({
  renderReportDonut,
  setButtonBusy,
  getActionButton,
  hideNativeDevelopmentControls,
  logAppError,
  setBootMessage,
  hideBootOverlay,
  hideNativeSplash,
  enqueueAppDialog,
  showAppAlert,
  showAppConfirm,
  closeAppDialog,
  handleAppDialogBackdrop,
  showStorageRecovery,
  closeStorageRecovery,
  retryStorageInit,
  startStorageReset,
  applyTheme,
  persistThemePreference,
  syncNativeTheme,
  toggleDarkMode,
  updateAppVersionLabel,
  initializeApp,
  loadCustomCategories,
  updatePaydayStatus,
  updatePaydayEditorMode,
  setPaydayMode,
  closeSettingsModal,
  openProfileEditor,
  saveProfileChanges,
  openPaydayEditor,
  savePayday,
  openOptionPicker,
  closeOptionPicker,
  openCategoryManager,
  setCategoryManagerType,
  renderCategoryManagerOptions,
  syncCategoryManagerChips,
  selectCategoryManagerCategory,
  updateSelectedCategorySubcategories,
  renderCustomCategories,
  saveCustomCategory,
  removeCustomCategory,
  openChangePinModal,
  saveChangedPin,
  saveAutoLock,
  renderAutoLockOptions,
  initBiometric,
  refreshBiometricState,
  toggleBiometricUnlock,
  promptBiometricUnlock,
  scheduleBiometricAutoPrompt,
  isAndroidApp,
  updateSecurityAvailability,
  isAppLocked,
  updateAppLockDots,
  focusAppLockInput,
  pressLockKey,
  requestAppUnlock,
  completeAppUnlock,
  unlockApplication,
  lockApplication,
  inferAccountType,
  detectLogo,
  renderAccountIcon,
  categoryDefinition,
  categoryIconName,
  updateSubcategoryOptions,
  selectSubcatChip,
  renderCategoryGrid,
  renderCategoryIconPicker,
  selectCategoryIcon,
  builtInCategoryKey,
  isBuiltInCategory,
  matchesCategoryName,
  resetCategoryForm,
  renderCategorySubEditor,
  appendCategorySubRow,
  addEditorSubcategory,
  collectEditorSubs,
  addNewCategory,
  applyCategoryEdit,
  renderScreenContent,
  setActiveNav,
  navigate,
  schedulePagerNeighborRender,
  pagerElement,
  clearPagerTransforms,
  finishPagerSettle,
  settlePager,
  pagerReduceMotion,
  pagerEffect,
  setPagerVisual,
  clearPagerVisual,
  updatePagerVisual,
  startPagerTabTransition,
  goBack,
  confirmExitEditForm,
  showAppToast,
  exitApplication,
  closeTopBackOverlay,
  handleBackButton,
  registerBackButtonHandler,
  goToCreatePin,
  pressPin,
  deletePin,
  pressConfirm,
  deleteConfirm,
  updatePinDots,
  getTxPeriodMode,
  isTxInActivePeriod,
  getPeriodInfo,
  formatDate,
  formatRp,
  formatDashboardRp,
  toggleBalanceVisibility,
  updateBalanceVisibilityIcon,
  formatCurrencyInput,
  formatBudgetAmountInput,
  formatMoneyInput,
  formatBalanceInput,
  formatTransactionAmount,
  transactionIconInfo,
  escapeHTML,
  budgetProgressColor,
  budgetCategoryKey,
  budgetMatchesCategory,
  budgetSub,
  budgetKey,
  budgetLabel,
  budgetMatchesTransaction,
  getBudgetTotals,
  setBudgetCategory,
  budgetSubcategoryOptions,
  setBudgetSubcategory,
  selectBudgetSubcategory,
  renderBudgetSubcategoryOptions,
  renderBudgetCategoryOptions,
  toggleBudgetCategoryOptions,
  fitDashboardAmounts,
  renderDashboard,
  renderHomeAccountSummary,
  setHomeAccountFilter,
  formatRangeDisplayDate,
  getEffectiveRangeDate,
  syncDateRangeFields,
  sumDayTotal,
  renderTransactions,
  parseReceiptText,
  resetReceiptScan,
  captureReceipt,
  useReceiptScan,
  renderBudgets,
  renderReports,
  buildExpenseSummary,
  exportTransactions,
  openExportPeriodSheet,
  buildExportPeriods,
  renderExportPeriodSheet,
  closeExportPeriodSheet,
  setExportPeriodYear,
  exportTransactionsInRange,
  exportTransactionsCustom,
  exportReportPdf,
  parseDelimitedCsv,
  moneyKeypadRoot,
  moneyKeypadDigits,
  moneyKeypadMaxDigits,
  moneyKeypadHaptic,
  moneyKeypadSetDigits,
  moneyInputDigits,
  moneyInputCommit,
  moneyInputSetDigits,
  moneyKeypadAppend,
  moneyKeypadBackspace,
  moneyKeypadSyncOffset,
  nominalCaretSync,
  scheduleNominalCaretSync,
  hideNominalCaret,
  showNominalCaret,
  openMoneyKeypad,
  closeMoneyKeypad,
  isMoneyKeypadOpen,
  moneyKeypadDone,
  moneyKeypadHandleKey,
  initMoneyKeypad,
  handleMoneyFocus,
  importedDate,
  isOpeningBalanceTx,
  todayISODate,
  addDaysISO,
  formatImportSignedRp,
  importFormatAmount,
  parseImportAmount,
  normalizeAccountKey,
  levenshteinDistance,
  accountNameSimilarity,
  suggestImportDestination,
  detectBrandLabel,
  parseImportedCsv,
  importedTransactionKey,
  importedTransactionContributions,
  buildImportSession,
  getImportSession,
  rebuildImportGroupOrder,
  importGroupDestName,
  importGroupCsvNames,
  importGroupCsvCount,
  importRemapName,
  importRecordAccountNames,
  importedTransactionBaseKey,
  importBuildRecords,
  importEffectiveAggregates,
  computeImportAggregates,
  importGroupAggregate,
  importGroupBase,
  importGroupOpening,
  importGroupCurrent,
  importDestinationIssues,
  importGroupWarnings,
  importFileTotals,
  startImportPreview,
  renderImportPreview,
  renderImportFileSummary,
  renderImportSkipped,
  renderImportCards,
  importCardsState,
  importAccountCardHTML,
  updateImportDerived,
  renderImportFooter,
  renderImportFinalSummary,
  openImportDestinationPicker,
  importSetDestination,
  openImportTypePicker,
  onImportAmountInput,
  resetImportPreview,
  cancelImportPreview,
  showImportProgress,
  setImportProgress,
  hideImportProgress,
  importProgressStep,
  commitImport,
  undoLastImport,
  refreshImportUndoButton,
  loadLastImportSnapshot,
  importTransactions,
  handleImportFile,
  importSampleTransactions,
  filterTransactions,
  clearTransactionDateFilter,
  openEdit,
  renderEditForm,
  renderEditEntryForm,
  renderEditTransferForm,
  syncDateChip,
  applyAdminFee,
  captureEditFormState,
  editFormHasChanges,
  renderAccounts,
  setType,
  applyTypeButtons,
  applyTypeSegment,
  setAddFormMode,
  applyDateChip,
  setDateChip,
  setTransferDateChip,
  onCustomDate,
  toDatePickerKey,
  openDatePicker,
  getDatePickerPairRange,
  renderDatePicker,
  moveDatePickerMonth,
  selectDatePickerDate,
  selectTodayInDatePicker,
  clearDatePickerValue,
  closeDatePicker,
  resetAddForm,
  clearAddFormForNextEntry,
  finalizeAddSave,
  getLastUsedTransactionAccount,
  showSelectedTransactionAccount,
  updateCarouselDots,
  updateCarouselVisual,
  applyCarouselVisual,
  setTxFilter,
  filterReports,
  openReportDetail,
  openReportSub,
  renderReportDetail,
  resetReportDateRange,
  setRepFilter,
  selectCat,
  openAddSheet,
  closeAddSheet,
  prepareTransferForm,
  clearTransferFormForNextEntry,
  renderTransferAccountButton,
  setAdminFee,
});
bridgeGlobals({
  TOTAL_BUDGET_KEY: { get: () => TOTAL_BUDGET_KEY },
  accounts: { get: () => accounts },
  budgets: { get: () => budgets },
  editOriginScreen: { get: () => editOriginScreen, set: (value) => { editOriginScreen = value; } },
  editingId: { get: () => editingId, set: (value) => { editingId = value; } },
  paydayMode: { get: () => paydayMode, set: (value) => { paydayMode = value; } },
  historyStack: { get: () => historyStack, set: (value) => { historyStack = value; } },
  sampleTx: { get: () => sampleTx },
  totalBudget: { get: () => totalBudget, set: (value) => { totalBudget = value; } },
});
