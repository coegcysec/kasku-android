  function budgetProgressColor(percent) {
    const value = Number(percent) || 0;
    if (value > 100) return '#ef4444';
    if (value >= 80) return '#f97316';
    return '#3b82f6';
  }

  function budgetCategoryKey(category) {
    const key = String(category || '').trim().toLowerCase();
    return key === 'makan' ? 'makanan & minuman' : key;
  }

  function budgetMatchesCategory(budgetCategory, transactionCategory) {
    return budgetCategoryKey(budgetCategory) === budgetCategoryKey(transactionCategory);
  }

  // Sub kategori budget: '' berarti budget untuk kategori utama (perilaku lama).
  function budgetSub(budget) {
    return String(budget?.sub || '').trim();
  }

  // Kunci unik budget = kategori + sub kategori. Budget berlaku berulang pada
  // setiap periode gajian (periode tidak disimpan per baris), jadi periode tidak
  // ikut menjadi bagian kunci.
  function budgetKey(category, sub) {
    return `${budgetCategoryKey(category)}\u0000${String(sub || '').trim().toLowerCase()}`;
  }

  function budgetLabel(budget) {
    const sub = budgetSub(budget);
    return sub ? `${budget.category} › ${sub}` : String(budget.category || '');
  }

  // Budget kategori utama menghitung semua transaksi kategorinya (termasuk semua
  // sub kategori dan transaksi tanpa sub); budget sub kategori hanya transaksi
  // dengan sub kategori tersebut.
  function budgetMatchesTransaction(budget, transaction) {
    if (!budgetMatchesCategory(budget.category, transaction.category)) return false;
    const sub = budgetSub(budget);
    if (!sub) return true;
    return String(transaction.sub || '').trim().toLowerCase() === sub.toLowerCase();
  }

  // Ringkasan budget untuk satu periode gajian (P5.1 & P5.3).
  // - Budget total = nilai yang diinput user. Bila belum diatur, total diturunkan
  //   dari jumlah budget kategori (perilaku lama) supaya tidak kosong.
  // - Terpakai: bila budget total diatur, seluruh pengeluaran periode dihitung;
  //   bila tidak, hanya pengeluaran kategori yang punya budget.
  function getBudgetTotals(startKey, endKey) {
    const periodExpenses = sampleTx.filter(tx =>
      isTxInActivePeriod(tx) && tx.type === 'expense' && !isOpeningBalanceTx(tx) &&
      tx.date >= startKey && tx.date <= endKey
    );
    // Asumsi total budget: budget sub kategori adalah pembagian dari budget
    // kategori utamanya. Bila kategori punya budget utama, total hanya
    // menjumlahkan budget utama (sub kategori tidak dihitung dua kali); bila
    // kategori hanya punya budget sub kategori, jumlah sub itulah yang dipakai.
    const mainCategoryKeys = new Set(
      budgets.filter(budget => !budgetSub(budget)).map(budget => budgetCategoryKey(budget.category))
    );
    const categoryTotal = budgets.reduce((sum, budget) => {
      if (budgetSub(budget) && mainCategoryKeys.has(budgetCategoryKey(budget.category))) return sum;
      return sum + Number(budget.amount || 0);
    }, 0);
    // Pemakaian dihitung dari transaksi unik: satu transaksi tidak dihitung dua
    // kali walau cocok dengan budget kategori utama dan budget sub kategori.
    const categorySpent = periodExpenses
      .filter(tx => budgets.some(budget => budgetMatchesTransaction(budget, tx)))
      .reduce((sum, tx) => sum + tx.amount, 0);
    const hasTotal = totalBudget > 0;
    const total = hasTotal ? totalBudget : categoryTotal;
    const spent = hasTotal
      ? periodExpenses.reduce((sum, tx) => sum + tx.amount, 0)
      : categorySpent;
    return {
      total,
      spent,
      hasTotal,
      categoryTotal,
      categorySpent,
      remaining: Math.max(0, total - spent),
      over: total > 0 && spent > total,
      percent: total ? Math.round(spent / total * 100) : 0
    };
  }

  function setBudgetCategory(value) {
    const input = document.getElementById('budgetCategoryInput');
    const button = document.getElementById('budgetCategoryPickerButton');
    const menu = document.getElementById('budgetCategoryOptions');
    const previousCategory = input.value;
    input.value = value;
    button.querySelector('[data-budget-category-label]').textContent = value || 'Pilih kategori';
    button.setAttribute('aria-expanded', 'false');
    menu.classList.add('hidden');
    menu.querySelectorAll('[role="option"]').forEach(option => {
      option.setAttribute('aria-selected', String(option.dataset.category === value));
    });
    // Hanya reset pilihan sub kategori bila kategori benar-benar berubah.
    if (previousCategory !== value) {
      renderBudgetSubcategoryOptions(value);
    }
  }

  function budgetSubcategoryOptions(category) {
    const definition = categoryDefinition('expense', category);
    return definition && Array.isArray(definition.sub)
      ? definition.sub.filter(sub => String(sub || '').trim())
      : [];
  }

  function setBudgetSubcategory(value) {
    const input = document.getElementById('budgetSubcategoryInput');
    const container = document.getElementById('budgetSubcategoryChips');
    if (!input || !container) return;
    const options = [...container.querySelectorAll('[data-sub]')].map(chip => chip.dataset.sub || '');
    const chosen = options.includes(value) ? value : '';
    input.value = chosen;
    container.querySelectorAll('[data-sub]').forEach(chip => {
      const active = (chip.dataset.sub || '') === chosen;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
  }

  function selectBudgetSubcategory(chip) {
    const container = document.getElementById('budgetSubcategoryChips');
    if (!container || !chip) return;
    container.querySelectorAll('.date-chip').forEach(item => {
      item.classList.remove('active');
      item.setAttribute('aria-pressed', 'false');
    });
    chip.classList.add('active');
    chip.setAttribute('aria-pressed', 'true');
    document.getElementById('budgetSubcategoryInput').value = chip.dataset.sub || '';
  }

  function renderBudgetSubcategoryOptions(category, selected = '') {
    const section = document.getElementById('budgetSubcategorySection');
    const container = document.getElementById('budgetSubcategoryChips');
    const input = document.getElementById('budgetSubcategoryInput');
    if (!section || !container || !input) return;
    const options = budgetSubcategoryOptions(category);
    container.replaceChildren();
    if (!options.length) {
      section.classList.add('hidden');
      input.value = '';
      return;
    }
    section.classList.remove('hidden');
    const chosen = options.includes(selected) ? selected : '';
    ['', ...options].forEach(value => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `date-chip${value === chosen ? ' active' : ''}`;
      chip.dataset.sub = value;
      chip.setAttribute('aria-pressed', String(value === chosen));
      chip.textContent = value || 'Semua sub kategori';
      chip.addEventListener('click', () => selectBudgetSubcategory(chip));
      container.append(chip);
    });
    input.value = chosen;
  }

  function renderBudgetCategoryOptions(selected = '') {
    const menu = document.getElementById('budgetCategoryOptions');
    const categories = new Map();
    const addCategory = value => {
      const name = String(value || '').trim();
      const key = name.toLowerCase();
      if (name && !categories.has(key)) categories.set(key, name);
    };
    (transactionCategories.expense || []).forEach(category => addCategory(category.name));
    sampleTx.filter(tx => tx.type === 'expense').forEach(tx => addCategory(tx.category));
    budgets.forEach(budget => addCategory(budget.category));
    menu.replaceChildren();
    [...categories.values()].forEach(category => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'budget-category-option';
      option.setAttribute('role', 'option');
      option.dataset.category = category;
      option.textContent = category;
      option.addEventListener('click', () => setBudgetCategory(category));
      menu.append(option);
    });
    const value = [...categories.values()].find(category =>
      category.toLowerCase() === String(selected).toLowerCase()
    ) || '';
    setBudgetCategory(value);
  }

  function toggleBudgetCategoryOptions() {
    const button = document.getElementById('budgetCategoryPickerButton');
    const menu = document.getElementById('budgetCategoryOptions');
    const isOpen = menu.classList.toggle('hidden') === false;
    button.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) {
      menu.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }
  }

  window.renderBudgetCategoryOptions = renderBudgetCategoryOptions;
  window.toggleBudgetCategoryOptions = toggleBudgetCategoryOptions;
  window.renderBudgetSubcategoryOptions = renderBudgetSubcategoryOptions;
  window.setBudgetSubcategory = setBudgetSubcategory;
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (target && !target.closest('#budgetCategoryPicker')) {
      document.getElementById('budgetCategoryOptions')?.classList.add('hidden');
      document.getElementById('budgetCategoryPickerButton')?.setAttribute('aria-expanded', 'false');
    }
  });

