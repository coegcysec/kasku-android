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

