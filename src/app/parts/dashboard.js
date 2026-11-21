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

