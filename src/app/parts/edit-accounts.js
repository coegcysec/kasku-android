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
              aria-label="Edit akun ${escapeHTML(a.name)}">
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

