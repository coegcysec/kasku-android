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

