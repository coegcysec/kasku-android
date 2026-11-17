  function openCategoryManager() {
    document.getElementById('customCategoryName').value = '';
    document.getElementById('customSubcategories').value = '';
    document.getElementById('existingCategoryInput').value = '';
    setCategoryManagerType('expense');
    renderCustomCategories();
    document.getElementById('categoryManagerModal').classList.add('show');
  }

  function setCategoryManagerType(type) {
    if (!['expense', 'income'].includes(type)) return;
    document.getElementById('customCategoryType').value = type;
    document.querySelectorAll('.category-type-btn').forEach(button => {
      const active = button.dataset.type === type;
      button.className = active
        ? `category-type-btn flex-1 py-2.5 rounded-lg text-sm font-semibold bg-white shadow ${type === 'income' ? 'text-emerald-500' : 'text-red-500'}`
        : 'category-type-btn flex-1 py-2.5 rounded-lg text-sm font-medium text-slate-500';
    });
    renderCategoryManagerOptions();
  }

  function renderCategoryManagerOptions() {
    const type = document.getElementById('customCategoryType').value;
    const container = document.getElementById('existingCategoryChips');
    const categories = transactionCategories[type] || [];
    const input = document.getElementById('existingCategoryInput');
    if (!categories.some(category => category.name === input.value)) {
      input.value = categories.length ? categories[0].name : '';
    }
    container.replaceChildren();
    for (const category of categories) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'date-chip';
      chip.dataset.category = category.name;
      chip.textContent = category.name;
      chip.addEventListener('click', () => selectCategoryManagerCategory(category.name));
      container.append(chip);
    }
    syncCategoryManagerChips();
    updateSelectedCategorySubcategories();
  }

  function syncCategoryManagerChips() {
    const selected = document.getElementById('existingCategoryInput').value;
    document.querySelectorAll('#existingCategoryChips .date-chip').forEach(chip => {
      const active = chip.dataset.category === selected;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
  }

  function selectCategoryManagerCategory(name) {
    document.getElementById('existingCategoryInput').value = name;
    syncCategoryManagerChips();
    updateSelectedCategorySubcategories();
  }

  function updateSelectedCategorySubcategories() {
    const type = document.getElementById('customCategoryType').value;
    const name = document.getElementById('existingCategoryInput').value;
    const category = transactionCategories[type]?.find(item => item.name === name);
    document.getElementById('existingCategorySubcategories').textContent = category?.sub.length
      ? `Sub kategori tersedia: ${category.sub.join(', ')}`
      : 'Belum ada sub kategori.';
  }

  function renderCustomCategories() {
    const list = document.getElementById('customCategoryList');
    list.replaceChildren();
    const userCategories = customCategories.filter(category => category.isCustom === true);
    if (!userCategories.length) {
      const empty = document.createElement('p');
      empty.className = 'text-sm text-slate-500';
      empty.textContent = 'Belum ada kategori buatan.';
      list.append(empty);
      return;
    }
    for (const category of userCategories) {
      const row = document.createElement('div');
      row.className = 'card p-3 flex items-center gap-3';
      const details = document.createElement('div');
      details.className = 'flex-1 min-w-0';
      const title = document.createElement('p');
      title.className = 'font-medium text-slate-800 text-sm';
      title.textContent = category.name;
      const description = document.createElement('p');
      description.className = 'text-xs text-slate-500';
      description.textContent = `${category.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}${category.sub.length ? ` · ${category.sub.join(', ')}` : ''}`;
      details.append(title, description);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'text-red-600 px-2 py-1 text-sm font-semibold';
      remove.textContent = 'Hapus';
      remove.addEventListener('click', () => removeCustomCategory(category));
      row.append(details, remove);
      list.append(row);
    }
  }

  async function saveCustomCategory() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const type = document.getElementById('customCategoryType').value;
      const newName = document.getElementById('customCategoryName').value.trim();
      const selectedName = document.getElementById('existingCategoryInput').value;
      const addedSubcategories = [...new Set(document.getElementById('customSubcategories').value
        .split(',')
        .map(value => value.trim())
        .filter(Boolean))];
      if (!['expense', 'income'].includes(type)) {
        alert('Pilih jenis transaksi.');
        return;
      }
      const categories = transactionCategories[type];
      if (!newName && !addedSubcategories.length) {
        alert('Pilih kategori yang sudah ada dan tambahkan sub kategori, atau masukkan nama kategori baru.');
        return;
      }
      const categoryName = newName || selectedName;
      const existing = categories.find(category => category.name.toLowerCase() === categoryName.toLowerCase());
      if (newName && existing) {
        alert('Kategori tersebut sudah ada. Pilih kategori itu dari daftar untuk menambahkan sub kategori.');
        return;
      }
      if (!newName && !existing) {
        alert('Pilih kategori yang sudah ada.');
        return;
      }

      const sub = newName
        ? addedSubcategories
        : [...new Set([...existing.sub, ...addedSubcategories])];
      const category = { name: newName || existing.name, type, sub, isCustom: Boolean(newName) };
      const isBuiltIn = !newName && existing;
      // Kategori bawaan tidak dimasukkan ke customCategories, sehingga tidak
      // muncul dalam daftar kategori custom dan tidak dapat dihapus lewat sana.
      const nextCategories = isBuiltIn
        ? customCategories
        : [
            ...customCategories.filter(item =>
              item.type !== type || item.name.toLowerCase() !== category.name.toLowerCase()
            ),
            category
          ];
      try {
        await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, nextCategories);
        customCategories = nextCategories;
        if (existing) {
          existing.sub = sub;
        } else if (!isBuiltIn) {
          const targetCategories = transactionCategories[type];
          const lainnyaIndex = targetCategories.findIndex(item => item.name === 'Lainnya');
          const entry = { name: category.name, icon: 'fa-tag', color: 'bg-slate-500', sub };
          if (lainnyaIndex >= 0) targetCategories.splice(lainnyaIndex, 0, entry);
          else targetCategories.push(entry);
        }
        document.getElementById('customCategoryName').value = '';
        document.getElementById('customSubcategories').value = '';
        renderCategoryManagerOptions();
        renderCustomCategories();
      } catch (error) {
        console.error('KasKu custom category could not be saved', error);
        alert('Kategori gagal disimpan.');
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  async function removeCustomCategory(category) {
    const inUse = sampleTx.some(tx => tx.category.toLowerCase() === category.name.toLowerCase()) ||
      budgets.some(budget => budget.category.toLowerCase() === category.name.toLowerCase());
    if (inUse) {
      alert('Kategori ini masih dipakai transaksi atau budget dan tidak dapat dihapus.');
      return;
    }
    if (!await showAppConfirm(`Hapus kategori "${category.name}"?`, {
      title: 'Hapus kategori',
      confirmText: 'Hapus',
      destructive: true
    })) return;
    const nextCategories = customCategories.filter(item => item !== category);
    try {
      await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, nextCategories);
      customCategories = nextCategories;
      transactionCategories[category.type] = transactionCategories[category.type]
        .filter(item => item.name.toLowerCase() !== category.name.toLowerCase());
      renderCustomCategories();
    } catch (error) {
      console.error('KasKu custom category could not be removed', error);
      alert('Kategori gagal dihapus.');
    }
  }

  function openChangePinModal() {
    if (!isAndroidApp()) {
      alert('Ubah PIN hanya bisa digunakan di aplikasi Android.');
      return;
    }
    ['currentPinInput', 'newPinInput', 'confirmNewPinInput'].forEach(id => {
      document.getElementById(id).value = '';
    });
    document.getElementById('changePinModal').classList.add('show');
  }

  async function saveChangedPin() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const currentPin = document.getElementById('currentPinInput').value;
      const newPin = document.getElementById('newPinInput').value;
      const confirmation = document.getElementById('confirmNewPinInput').value;
      if (!/^\d{4}$/.test(currentPin) || !/^\d{4}$/.test(newPin)) {
        alert('PIN saat ini dan PIN baru harus terdiri dari 4 angka.');
        return;
      }
      if (newPin !== confirmation) {
        alert('Konfirmasi PIN baru tidak sama.');
        return;
      }
      try {
        if (!await window.KasKuSecurity.verifyPin(currentPin)) {
          alert('PIN saat ini salah.');
          return;
        }
        await window.KasKuSecurity.savePin(newPin);
        closeSettingsModal(null, 'changePinModal');
        alert('PIN berhasil diubah.');
      } catch (error) {
        console.error('KasKu PIN could not be changed', error);
        alert(error.message || 'PIN gagal diubah.');
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  async function saveAutoLock(button) {
    const __busyBtn = window.getActionButton ? window.getActionButton(button) : (button || null);
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const nextValue = Number(button?.dataset?.autolock);
      if (![-1, 0, 1, 5, 15].includes(nextValue)) {
        alert('Pilihan auto-lock tidak valid.');
        return;
      }
      const previousValue = autoLockMinutes;
      autoLockMinutes = nextValue;
      renderAutoLockOptions();
      try {
        await window.KasKuStore.setSetting(AUTO_LOCK_KEY, autoLockMinutes);
      } catch (error) {
        autoLockMinutes = previousValue;
        renderAutoLockOptions();
        console.error('KasKu auto-lock preference could not be saved', error);
        alert('Pengaturan auto-lock gagal disimpan.');
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  function renderAutoLockOptions() {
    document.querySelectorAll('#autoLockOptions .autolock-option').forEach(option => {
      const active = Number(option.dataset.autolock) === autoLockMinutes;
      option.classList.toggle('selected', active);
      option.setAttribute('aria-checked', String(active));
    });
  }

