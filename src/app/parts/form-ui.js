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

