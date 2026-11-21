  function renderBudgets() {
    const period = getPeriodInfo();
    const periodExpenses = sampleTx.filter(tx =>
      isTxInActivePeriod(tx) && tx.type === 'expense' && !isOpeningBalanceTx(tx) &&
      tx.date >= period.startKey && tx.date <= period.endKey
    );
    const summary = getBudgetTotals(period.startKey, period.endKey);

    const periodLabel = document.getElementById('budgetPeriodLabel');
    if (periodLabel) periodLabel.textContent = `Periode gajian · ${period.label}`;
    const totalButton = document.getElementById('setTotalBudgetButton');
    if (totalButton) totalButton.textContent = summary.hasTotal ? 'Ubah Total' : 'Atur Total';

    // Card 1: budget total (P5.1).
    document.getElementById('totalBudgetDisplay').textContent =
      summary.total ? formatRp(summary.total) : 'Belum diatur';
    document.getElementById('budgetPercent').textContent =
      summary.total ? `${summary.percent}% terpakai` : 'Belum ada budget';
    const budgetProgress = document.getElementById('budgetProgress');
    budgetProgress.style.width = `${Math.min(100, Math.max(0, summary.percent))}%`;
    budgetProgress.style.backgroundColor = budgetProgressColor(summary.percent);
    document.getElementById('budgetSpent').textContent = `Terpakai ${formatRp(summary.spent)}`;
    document.getElementById('budgetRemaining').textContent = summary.over
      ? `Lebih ${formatRp(summary.spent - summary.total)}`
      : `Sisa ${formatRp(summary.remaining)}`;

    // P5.3: peringatan (bukan blokir) bila total budget kategori melebihi budget total.
    const warning = document.getElementById('budgetOverAllocWarning');
    if (warning) {
      const overAllocated = summary.hasTotal && summary.categoryTotal > summary.total;
      warning.classList.toggle('hidden', !overAllocated);
      if (overAllocated) {
        document.getElementById('budgetOverAllocText').textContent =
          `Total budget kategori (${formatRp(summary.categoryTotal)}) melebihi budget total (${formatRp(summary.total)}).`;
      }
    }

    // Card 2: budget per kategori (P5.2).
    const colors = [
      { icon: 'bg-orange-100 text-orange-500' },
      { icon: 'bg-blue-100 text-blue-500' },
      { icon: 'bg-purple-100 text-purple-500' },
      { icon: 'bg-rose-100 text-rose-500' },
      { icon: 'bg-blue-100 text-blue-500' },
      { icon: 'bg-amber-100 text-amber-500' }
    ];
    // Urutkan: budget kategori utama dulu, lalu budget sub kategorinya.
    const groupOrder = [];
    const grouped = new Map();
    budgets.forEach(budget => {
      const key = budgetCategoryKey(budget.category);
      if (!grouped.has(key)) {
        grouped.set(key, []);
        groupOrder.push(key);
      }
      grouped.get(key).push(budget);
    });
    const orderedBudgets = [];
    groupOrder.forEach(key => {
      const group = grouped.get(key);
      const main = group.find(budget => !budgetSub(budget));
      if (main) orderedBudgets.push(main);
      group.filter(budget => budgetSub(budget)).forEach(budget => orderedBudgets.push(budget));
    });

    const html = orderedBudgets.map(budget => {
      const amount = Number(budget.amount || 0);
      const used = periodExpenses.filter(tx => budgetMatchesTransaction(budget, tx))
        .reduce((sum, tx) => sum + tx.amount, 0);
      const ratio = amount ? Math.round(used / amount * 100) : 0;
      const over = amount > 0 && used > amount;
      const remaining = Math.max(0, amount - used);
      const sub = budgetSub(budget);
      // Budget kategori dan sub kategori memakai ikon/warna kategorinya.
      const definition = categoryDefinition('expense', budget.category);
      const color = colors[budgets.indexOf(budget) % colors.length];
      const iconClass = definition ? `${definition.color} text-white` : color.icon;
      const icon = definition ? definition.icon : 'fa-tag';
      const categoryArg = escapeHTML(JSON.stringify(budget.category));
      const subArg = escapeHTML(JSON.stringify(sub));
      const statusText = over
        ? `<span class="font-medium text-red-500">Lebih ${formatRp(used - amount)}</span>`
        : `Sisa: <span class="font-medium">${formatRp(remaining)}</span>`;
      // Peringatan lunak (bukan blokir): total budget sub kategori melebihi
      // budget kategori utamanya.
      const subTotal = sub ? 0 : budgets
        .filter(item => budgetSub(item) && budgetMatchesCategory(item.category, budget.category))
        .reduce((sum, item) => sum + Number(item.amount || 0), 0);
      const subWarning = !sub && amount > 0 && subTotal > amount
        ? `<p class="text-xs text-amber-600 mt-1.5">Total budget sub kategori (${formatRp(subTotal)}) melebihi budget kategori (${formatRp(amount)}).</p>`
        : '';
      return `<div class="card p-4">
        <div class="flex items-center gap-3 mb-2">
          <div class="w-10 h-10 rounded-xl ${iconClass} flex items-center justify-center"><i class="fas ${icon}"></i></div>
          <div class="flex-1 min-w-0">
            <p class="font-medium text-slate-800 truncate">${escapeHTML(budgetLabel(budget))}</p>
            <p class="text-xs text-slate-500">${formatRp(used)} / ${formatRp(amount)}</p>
          </div>
          <button onclick="editBudget(${categoryArg}, ${subArg})" class="text-primary-600 text-xs">Ubah</button>
          <button onclick="deleteBudget(${categoryArg}, ${subArg})" class="text-red-500 text-xs" aria-label="Hapus budget ${escapeHTML(budgetLabel(budget))}"><i class="fas fa-trash"></i></button>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${Math.min(100, ratio)}%; background-color:${budgetProgressColor(ratio)}"></div></div>
        <p class="text-xs text-slate-500 mt-1.5">${statusText}</p>
        ${subWarning}
      </div>`;
    }).join('');
    document.getElementById('budgetList').innerHTML = html ||
      '<p class="text-center text-slate-400 py-8">Belum ada budget. Tekan + Tambah untuk membuat budget kategori.</p>';
  }

