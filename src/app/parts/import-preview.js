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

