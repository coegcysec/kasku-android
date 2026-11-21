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
      pagerSettle = null;
      clearPagerTransforms();
    }
    if (pushHistory && currentScreen !== screen) {
      if (historyStack[historyStack.length - 1] !== currentScreen) historyStack.push(currentScreen);
      if (historyStack.length > 25) historyStack.shift();
    }
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active', 'screen-enter'));
    const el = document.getElementById('screen-' + screen);
    if (el) {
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
    if (!skipRender) renderScreenContent(screen);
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

  function clearPagerTransforms() {
    pagerScreens.forEach(name => {
      const el = pagerElement(name);
      if (!el) return;
      el.classList.remove('pager-dragging', 'pager-settling', 'screen-enter');
      el.style.transform = '';
    });
  }

  function finishPagerSettle() {
    if (!pagerSettle) return;
    clearTimeout(pagerSettle.timer);
    const finalize = pagerSettle.finalize;
    pagerSettle = null;
    finalize();
  }

  function settlePager(state, advance) {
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
      from.style.transform = `translate3d(${advance ? -direction * width : 0}px, 0, 0)`;
      if (to) to.style.transform = `translate3d(${advance ? 0 : direction * width}px, 0, 0)`;
    });
    const finalize = () => {
      from.classList.remove('pager-settling');
      from.style.transform = '';
      if (to) {
        to.classList.remove('pager-settling');
        to.style.transform = '';
      }
      navigate(pagerScreens[targetIndex], advance, false, true);
    };
    const timer = setTimeout(() => {
      pagerSettle = null;
      finalize();
    }, 280);
    pagerSettle = { timer, finalize };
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
      navIndex: index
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
    const nextIndex = state.fromIndex + direction;
    if (nextIndex < 0 || nextIndex >= pagerScreens.length) {
      if (state.toEl) {
        state.toEl.classList.remove('active', 'pager-dragging');
        state.toEl.style.transform = '';
        state.toEl = null;
        state.toIndex = null;
      }
      state.fromEl.style.transform = `translate3d(${(dx * 0.3).toFixed(1)}px, 0, 0)`;
      return;
    }
    if (state.toIndex !== nextIndex) {
      if (state.toEl) {
        state.toEl.classList.remove('active', 'pager-dragging');
        state.toEl.style.transform = '';
      }
      const neighbor = pagerElement(pagerScreens[nextIndex]);
      if (!neighbor) {
        pagerState = null;
        return;
      }
      if (!renderedScreens.has(pagerScreens[nextIndex])) {
        renderScreenContent(pagerScreens[nextIndex]);
        renderedScreens.add(pagerScreens[nextIndex]);
      }
      neighbor.classList.add('active', 'pager-dragging');
      neighbor.style.transform = `translate3d(${(direction * state.width).toFixed(1)}px, 0, 0)`;
      state.toEl = neighbor;
      state.toIndex = nextIndex;
    }
    state.fromEl.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
    state.toEl.style.transform = `translate3d(${(dx + direction * state.width).toFixed(1)}px, 0, 0)`;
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
      state.fromEl.style.transform = '';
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
    state.fromEl.style.transform = '';
    if (state.toEl) {
      state.toEl.classList.remove('active', 'pager-dragging');
      state.toEl.style.transform = '';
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

