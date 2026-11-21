  let reportGrouping = 'category';
  let reportDetail = null;
  let reportOtherCategoryKeys = null;
  function filterReports() {
    const startDate = document.getElementById('repStartDate').value;
    const endDate = document.getElementById('repEndDate').value;
    document.getElementById('repEndDate').min = startDate;
    document.getElementById('repStartDate').max = endDate;
    renderReports();
  }

  // Buka layar terpisah riwayat transaksi untuk kategori yang diklik.
  // Level 1: tampil daftar sub kategori. Level 2: tampil transaksi sub kategori.
  // Kirim dimensi, key (nama kategori, sinkron dengan data transaksi), dan nominal total kartu.
  function openReportDetail(dimension, key, amount) {
    const isOther = key === 'Kategori lain' && Array.isArray(reportOtherCategoryKeys) && reportOtherCategoryKeys.length;
    reportDetail = {
      dimension: dimension,
      key: key,
      name: key,
      total: Number(amount) || 0,
      startDate: (document.getElementById('repStartDate') && document.getElementById('repStartDate').value) || getPeriodInfo().startKey,
      endDate: (document.getElementById('repEndDate') && document.getElementById('repEndDate').value) || getPeriodInfo().endKey,
      level: 1,
      subKey: null,
      subTotal: null,
      otherKeys: isOther ? reportOtherCategoryKeys.slice() : null,
    };
    navigate('report-detail');
  }

  // Klik sub kategori di level 1: lanjut ke riwayat transaksi sub kategori tersebut.
  // Jika sub kategori '(tanpa sub kategori)', tetap tampil nama kategori asli di header.
  function openReportSub(subKey, subAmount) {
    reportDetail.level = 2;
    reportDetail.subKey = subKey;
    reportDetail.subTotal = Number(subAmount) || 0;
    reportDetail.name = subKey === '(tanpa sub kategori)' ? (reportDetail.key || subKey) : subKey;
    renderReportDetail();
  }

  function renderReportDetail() {
    if (!reportDetail) return;
    const { dimension, key, name, startDate, endDate, level, subKey, otherKeys } = reportDetail;
    const formatDate = value => new Date(value + 'T12:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    const titleEl = document.getElementById('repDetailTitle');
    const periodEl = document.getElementById('repDetailPeriod');
    const listEl = document.getElementById('repDetailList');
    if (titleEl) titleEl.textContent = name;
    if (periodEl && startDate && endDate) periodEl.textContent = formatDate(startDate) + ' – ' + formatDate(endDate);

    const start = startDate || '';
    const end = endDate || '';
    const base = sampleTx.filter(tx => {
      if (!isTxInActivePeriod(tx)) return false;
      if (tx.type !== 'expense' || isOpeningBalanceTx(tx)) return false;
      if (start && tx.date < start) return false;
      if (end && tx.date > end) return false;
      const val = String(tx[dimension] || 'Lainnya');
      if (Array.isArray(otherKeys) && otherKeys.length) return otherKeys.includes(val);
      return val === key;
    });

    // Level 1: tampil daftar sub kategori terlebih dahulu.
    if (level === 1 && dimension === 'category') {
      const subMap = new Map();
      base.forEach(tx => {
        const sub = tx.sub || '(tanpa sub kategori)';
        subMap.set(sub, (subMap.get(sub) || 0) + tx.amount);
      });
      const ranked = [...subMap.entries()].sort((a, b) => b[1] - a[1]);
      const cardPalette = ['#2563eb', '#f97316', '#3b82f6', '#a855f7', '#e11d48', '#f59e0b', '#6366f1', '#60a5fa'];
      // Sub kategori memakai ikon kategori induknya (sama seperti Budget).
      const categoryIcon = categoryIconName(key);
      if (!ranked.length) {
        listEl.innerHTML = '<p class="text-slate-500 text-center py-10">Tidak ada sub kategori pada periode ini.</p>';
        return;
      }
      // Donut chart breakdown per sub kategori (level 1, komponen bersama). Daftar kartu di bawah tidak diubah.
      const donutWrap = document.getElementById('repDetailDonutWrap');
      const donutEl = document.getElementById('repDetailDonut');
      const donutLabel = document.getElementById('repDetailDonutLabel');
      const donutTotal = document.getElementById('repDetailDonutTotal');
      const donutCenter = document.getElementById('repDetailDonutCenter');
      const donutLegend = document.getElementById('repDetailDonutLegend');
      if (donutWrap && donutEl && donutLabel) {
        const rTotal = ranked.reduce((sum, [, amount]) => sum + amount, 0);
        const palette = ['#2563eb', '#f97316', '#3b82f6', '#a855f7', '#e11d48', '#f59e0b', '#6366f1', '#60a5fa'];
        donutWrap.classList.remove('hidden');
        donutLabel.textContent = 'Per Sub Kategori';
        if (donutTotal) donutTotal.textContent = formatRp(rTotal);
        renderReportDonut({
          svgContainer: donutEl,
          centerContainer: donutCenter || donutTotal,
          items: ranked.map(([sub, amount]) => ({ name: sub === '(tanpa sub kategori)' ? 'Tanpa sub kategori' : sub, amount })),
          total: rTotal,
          colors: palette,
          ariaLabel: 'Diagram per sub kategori',
          centerTotalText: formatRp(rTotal),
          resetKey: `detail|${key}|${startDate}|${endDate}|${rTotal}|${ranked.length}`,
          onSelect: (idx, chartItems) => {
            const rows = listEl.querySelectorAll('.nt-row');
            rows.forEach((row) => row.classList.remove('is-selected', 'is-dimmed'));
            if (idx < 0 || !rows.length) return;
            const isOther = chartItems[idx] && chartItems[idx].name === 'Lainnya';
            if (isOther) {
              rows.forEach((row, i) => {
                const sel = (rows.length > 5 && i >= 5);
                row.classList.toggle(sel ? 'is-selected' : 'is-dimmed', true);
              });
            } else {
              rows.forEach((row, i) => {
                row.classList.toggle(i === idx ? 'is-selected' : 'is-dimmed', true);
              });
            }
          }
        });
        // Daftar kartu sub kategori di bawah tetap ditampilkan (tidak diganti legenda chart).
        if (donutLegend) donutLegend.innerHTML = '';
      } else if (donutWrap) {
        donutWrap.classList.add('hidden');
      }
      const html = ranked.map(([sub, amount], i) => {
        const color = cardPalette[i % cardPalette.length];
        const icon = categoryIcon;
        const isNoSub = sub === '(tanpa sub kategori)';
        const displayName = isNoSub ? 'Tanpa sub kategori' : sub;
        const safe = escapeHTML(displayName);
        const arg = escapeHTML(sub);
        return `<div class="nt-row" style="--c:${color}" onclick="openReportSub('${arg}', ${amount})" role="button" aria-label="Lihat ${safe}">
          <span class="nt-ico"><i class="fas ${icon}" style="font-size:20px;color:${color}"></i></span>
          <div class="nt-rt"><b>${safe}</b><span class="font-semibold text-sm text-red-500 whitespace-nowrap">- ${formatRp(amount)}</span></div>
          <button class="nt-go" aria-hidden="true"><svg class="nt-i" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
        </div>`;
      }).join('');
      listEl.innerHTML = html;
      return;
    }

    // Level 1 untuk kartu agregat Akun/Merchant: tampil daftar akun/merchant dulu.
    if (level === 1 && Array.isArray(otherKeys) && otherKeys.length && dimension !== 'category') {
      const cardPalette = ['#2563eb', '#f97316', '#3b82f6', '#a855f7', '#e11d48', '#f59e0b', '#6366f1', '#60a5fa'];
      const grouped = new Map(otherKeys.map(name => [name, 0]));
      base.forEach(tx => {
        const value = String(tx[dimension] || 'Lainnya');
        if (grouped.has(value)) grouped.set(value, grouped.get(value) + tx.amount);
      });
      document.getElementById('repDetailDonutWrap')?.classList.add('hidden');
      listEl.innerHTML = [...grouped.entries()]
        .sort((left, right) => right[1] - left[1])
        .map(([name, amount], i) => {
          const color = cardPalette[i % cardPalette.length];
          const icon = dimension === 'account'
            ? (accountTypeIcons[inferAccountType(name)] || 'fa-wallet')
            : 'fa-store';
          const safe = escapeHTML(name);
          const arg = escapeHTML(name);
          return `<div class="nt-row" style="--c:${color}" onclick="openReportDetail('${dimension}', '${arg}', ${amount})" role="button" aria-label="Lihat ${safe}">
            <span class="nt-ico"><i class="fas ${icon}" style="font-size:20px;color:${color}"></i></span>
            <div class="nt-rt"><b>${safe}</b><span class="font-semibold text-sm text-red-500 whitespace-nowrap">- ${formatRp(amount)}</span></div>
            <button class="nt-go" aria-hidden="true"><svg class="nt-i" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
          </div>`;
        }).join('');
      return;
    }

    // Level 2: riwayat transaksi sub kategori (atau langsung untuk akun/merchant).
    document.getElementById('repDetailDonutWrap')?.classList.add('hidden');
    const filtered = base.filter(tx => subKey ? String(tx.sub || '(tanpa sub kategori)') === subKey : true)
      .sort((a, b) =>
        b.date.localeCompare(a.date) ||
        String(b.time || '').localeCompare(String(a.time || '')) ||
        Number(b.id) - Number(a.id)
      );

    if (!filtered.length) {
      listEl.innerHTML = '<p class="text-slate-500 text-center py-10">Tidak ada transaksi pada periode ini.</p>';
      return;
    }
    const capFirst = str => str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
    const days = new Map();
    filtered.forEach(tx => { if (!days.has(tx.date)) days.set(tx.date, []); days.get(tx.date).push(tx); });
    const html = [...days.entries()].map(([date, transactions]) => {
      const dayLabel = capFirst(new Date(date + 'T12:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
      const dayTotalText = sumDayTotal(transactions, 'expense');
      const cards = transactions.map(tx => {
        const icon = transactionIconInfo(tx);
        const amtClass = tx.type === 'income' ? ' text-emerald-600' : ' text-red-600';
        const sign = tx.type === 'income' ? '+' : '- ';
        const itemTitle = (level === 2) ? (tx.sub || tx.category || tx.merchant || 'Transaksi') : (tx.category || tx.merchant || 'Transaksi');
        const account = tx.account || '-';
        const note = String(tx.note || '').trim();
        const subLine = note ? `${account} - ${note}` : account;
        return `<div class="nt-tcard" onclick="openEdit(${Number(tx.id)})">
          <span class="nt-ic"><span class="w-11 h-11 rounded-xl ${icon.color} flex items-center justify-center" style="font-size:18px"><i class="fas ${icon.icon}"></i></span></span>
          <div class="nt-mid"><b>${escapeHTML(itemTitle)}</b><span>${escapeHTML(subLine)}</span></div>
          <span class="nt-amt${amtClass}">${sign}${formatRp(Number(tx.amount)||0)}</span>
        </div>`;
      }).join('');
      return `<div class="nt-grp"><span>${escapeHTML(dayLabel)}</span>${dayTotalText ? `<b class="tx-day-total expense">${escapeHTML(dayTotalText)}</b>` : ''}</div><div class="nt-tx-list">${cards}</div>`;
    }).join('');
    listEl.innerHTML = html;
  }

  function resetReportDateRange() {
    document.getElementById('repStartDate').value = '';
    document.getElementById('repEndDate').value = '';
    document.getElementById('repStartDate').removeAttribute('max');
    document.getElementById('repEndDate').removeAttribute('min');
    renderReports();
  }
  function setRepFilter(f) {
    document.querySelectorAll('#repFilter .filter-btn').forEach(b => {
      const active = b.dataset.f === f;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    reportGrouping = f;
    renderReports();
  }

