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

