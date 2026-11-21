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

