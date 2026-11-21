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

