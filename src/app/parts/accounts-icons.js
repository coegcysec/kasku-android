  function inferAccountType(name) {
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (/bibit|stockbit|ajaib|pluang|invest|rdn/.test(key)) return 'Investasi';
    if (/flazz|brizzi|tapcash|jaklingko|emoney|ecash|etoll/.test(key)) return 'E-Money';
    if (/gopay|ovo|dana(?!mon)|shopeepay|linkaja|ewallet|dompetdigital/.test(key)) return 'E-Wallet';
    if (/krom|jago|seabank|jenius|blu|bca.?digital|neo|allobank|allo|superbank|bankdigital/.test(key)) return 'Bank Digital';
    if (/bca|bri|bni|mandiri|cimb|permata|danamon|maybank|hsbc|bank/.test(key)) return 'Bank';
    if (/cash|tunai/.test(key)) return 'Cash';
    return null;
  }

  function detectLogo(name, type) {
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const k in accountLogoMap) {
      if (k === 'dana' && key.includes('danamon')) continue;
      if (k === 'bca' && key.includes('bcadigital')) continue;
      if (key.includes(k)) return accountLogoMap[k];
    }
    const accountType = type || inferAccountType(name) || 'Bank';
    const backgrounds = {
      Cash: '#10b981',
      Bank: '#64748b',
      'Bank Digital': '#0d9488',
      'E-Wallet': '#2563eb',
      'E-Money': '#d97706',
      Investasi: '#7c3aed'
    };
    return {
      bg: backgrounds[accountType] || '#64748b',
      icon: accountTypeIcons[accountType] || 'fa-wallet'
    };
  }

  function renderAccountIcon(element, name, type) {
    if (!element) return;
    const logo = detectLogo(name, type);
    element.style.background = logo.bg;
    element.replaceChildren();
    if (logo.src) {
      const image = document.createElement('img');
      image.src = logo.src;
      image.alt = '';
      image.className = 'account-logo-image';
      element.append(image);
    } else {
      const icon = document.createElement('i');
      icon.className = `fas ${logo.icon}`;
      element.append(icon);
    }
  }

  function categoryDefinition(type, category) {
    const categories = transactionCategories[type] || [];
    return categories.find(item => item.name.toLowerCase() === String(category || '').toLowerCase());
  }

  // Ikon kategori yang sama dengan yang dipakai form transaksi dan Budget.
  // Kategori tanpa definisi memakai ikon default, bukan ikon berdasarkan urutan.
  function categoryIconName(category, type = 'expense') {
    return categoryDefinition(type, category)?.icon || 'fa-tag';
  }

  function updateSubcategoryOptions(category, selected = '', inputId = 'txSubCat') {
    const categoryDefinition = Object.values(transactionCategories)
      .flat()
      .find(item => item.name.toLowerCase() === String(category || '').toLowerCase());
    const input = document.getElementById(inputId);
    const container = document.getElementById(`${inputId}Chips`);
    if (!input || !container) return;
    const options = categoryDefinition ? categoryDefinition.sub : [];
    const chosen = options.includes(selected) ? selected : '';
    input.value = chosen;
    if (!options.length) {
      container.innerHTML = '<p class="text-xs text-slate-400">Tidak ada sub kategori untuk kategori ini.</p>';
      return;
    }
    container.innerHTML = options.map(value => `
      <button type="button" class="date-chip${value === chosen ? ' active' : ''}" data-sub="${escapeHTML(value)}"
        aria-pressed="${value === chosen}" onclick="selectSubcatChip(this, '${inputId}')">${escapeHTML(value)}</button>`).join('');
  }

  function selectSubcatChip(chip, inputId = 'txSubCat') {
    const input = document.getElementById(inputId);
    const container = document.getElementById(`${inputId}Chips`);
    if (!input || !container) return;
    const wasActive = chip.classList.contains('active');
    container.querySelectorAll('.date-chip').forEach(item => {
      item.classList.remove('active');
      item.setAttribute('aria-pressed', 'false');
    });
    if (wasActive) {
      input.value = '';
      return;
    }
    chip.classList.add('active');
    chip.setAttribute('aria-pressed', 'true');
    input.value = chip.dataset.sub || '';
  }

  function renderCategoryGrid(type, selected) {
    const categories = [...(transactionCategories[type] || transactionCategories.expense)];
    // "Lainnya" selalu posisi akhir, walaupun kategori custom ditambahkan di tengah.
    categories.sort((a, b) => (a.name === 'Lainnya' ? 1 : 0) - (b.name === 'Lainnya' ? 1 : 0));
    const selectedCategory = categories.some(item => item.name === selected) ? selected : categories[0].name;
    document.getElementById('categoryGrid').innerHTML = categories.map(category => `
      <button type="button" class="cat-btn${category.name === selectedCategory ? ' selected' : ''}"
        data-cat="${escapeHTML(category.name)}" onclick="selectCat(this)">
        <span class="cat-icon ${category.color}"><i class="fas ${category.icon}"></i></span>
        <span>${escapeHTML(category.name)}</span>
      </button>`).join('');
    updateSubcategoryOptions(selectedCategory);
  }

  const accounts = [];

  function renderScreenContent(screen) {
    if (screen === 'dashboard') renderDashboard();
    else if (screen === 'transactions') renderTransactions();
    else if (screen === 'budget') renderBudgets();
    else if (screen === 'reports') renderReports();
    else if (screen === 'report-detail') renderReportDetail();
    else if (screen === 'accounts') renderAccounts();
    else if (screen === 'import') renderImportPreview();
    else if (screen === 'add') {
      if (transactionFormMode === 'edit') renderEditForm();
      else {
        // Form Catat selalu dibuka dari posisi atas.
        const form = document.getElementById('screen-add');
        if (form) form.scrollTop = 0;
        resetAddForm();
      }
    }
  }

  function setActiveNav(screen) {
    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.toggle('active', item.dataset.screen === screen);
    });
  }

