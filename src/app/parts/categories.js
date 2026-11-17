  function openCategoryManager() {
    setCategoryManagerType('expense');
    renderCustomCategories();
    document.getElementById('categoryManagerModal').classList.add('show');
  }

  function renderCategoryIconPicker() {
    const input = document.getElementById('customCategoryIcon');
    const preview = document.getElementById('customCategoryIconPreview');
    const container = document.getElementById('customCategoryIconOptions');
    const button = document.getElementById('customCategoryIconButton');
    if (!input || !preview || !container || !button) return;
    const selected = CATEGORY_ICON_CHOICES.includes(input.value) ? input.value : DEFAULT_CATEGORY_ICON;
    input.value = selected;
    preview.className = `fas ${selected}`;
    container.replaceChildren();
    for (const icon of CATEGORY_ICON_CHOICES) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = `date-chip${icon === selected ? ' active' : ''}`;
      option.dataset.icon = icon;
      option.setAttribute('aria-label', icon.replace('fa-', ''));
      option.setAttribute('aria-pressed', String(icon === selected));
      const glyph = document.createElement('i');
      glyph.className = `fas ${icon}`;
      option.append(glyph);
      option.addEventListener('click', () => selectCategoryIcon(icon));
      container.append(option);
    }
    container.style.display = 'none';
    button.setAttribute('aria-expanded', 'false');
    button.onclick = () => {
      const open = container.style.display === 'none';
      container.style.display = open ? 'flex' : 'none';
      button.setAttribute('aria-expanded', String(open));
    };
  }

  function selectCategoryIcon(icon) {
    if (!CATEGORY_ICON_CHOICES.includes(icon)) return;
    document.getElementById('customCategoryIcon').value = icon;
    document.getElementById('customCategoryIconPreview').className = `fas ${icon}`;
    document.querySelectorAll('#customCategoryIconOptions .date-chip').forEach(option => {
      const active = option.dataset.icon === icon;
      option.classList.toggle('active', active);
      option.setAttribute('aria-pressed', String(active));
    });
    document.getElementById('customCategoryIconOptions').style.display = 'none';
    document.getElementById('customCategoryIconButton').setAttribute('aria-expanded', 'false');
  }

  function isBuiltInCategory(category) {
    return String(category?.key || '').startsWith('builtin:');
  }

  function matchesCategoryName(left, right) {
    return budgetCategoryKey(left) === budgetCategoryKey(right);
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
    resetCategoryForm();
  }

  function renderCategoryManagerOptions() {
    const type = document.getElementById('customCategoryType').value;
    const container = document.getElementById('existingCategoryChips');
    const categories = transactionCategories[type] || [];
    const input = document.getElementById('existingCategoryInput');
    if (input.value && !categories.some(category => category.name === input.value)) input.value = '';
    container.replaceChildren();
    for (const category of categories) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'date-chip';
      chip.dataset.category = category.name;
      chip.dataset.key = category.key || '';
      chip.textContent = category.name;
      chip.addEventListener('click', () => selectCategoryManagerCategory(category.name));
      container.append(chip);
    }
    syncCategoryManagerChips();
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
    document.activeElement?.blur?.();
    const type = document.getElementById('customCategoryType').value;
    const category = (transactionCategories[type] || []).find(item => item.name === name);
    if (!category) return;
    document.getElementById('existingCategoryInput').value = category.name;
    document.getElementById('categoryEditKey').value = category.key || '';
    document.getElementById('customCategoryName').value = category.name;
    const icon = CATEGORY_ICON_CHOICES.includes(category.icon) ? category.icon : DEFAULT_CATEGORY_ICON;
    document.getElementById('customCategoryIcon').value = icon;
    document.getElementById('newCategorySubInput').value = '';
    const banner = document.getElementById('categoryEditBanner');
    if (banner) {
      document.getElementById('categoryEditBannerText').textContent = `Mengubah kategori "${category.name}"`;
      banner.style.display = 'flex';
    }
    const label = document.getElementById('customCategoryNameLabel');
    if (label) label.textContent = 'Nama kategori';
    const saveButton = document.getElementById('saveCategoryButton');
    if (saveButton) saveButton.textContent = 'Simpan Perubahan';
    syncCategoryManagerChips();
    renderCategoryIconPicker();
    renderCategorySubEditor(category.sub || []);
    updateSelectedCategorySubcategories();
  }

  function resetCategoryForm() {
    document.getElementById('existingCategoryInput').value = '';
    document.getElementById('categoryEditKey').value = '';
    document.getElementById('customCategoryName').value = '';
    document.getElementById('customCategoryIcon').value = DEFAULT_CATEGORY_ICON;
    document.getElementById('newCategorySubInput').value = '';
    const banner = document.getElementById('categoryEditBanner');
    if (banner) banner.style.display = 'none';
    const label = document.getElementById('customCategoryNameLabel');
    if (label) label.textContent = 'Nama kategori baru';
    const saveButton = document.getElementById('saveCategoryButton');
    if (saveButton) saveButton.textContent = 'Simpan Kategori';
    renderCategoryManagerOptions();
    renderCategoryIconPicker();
    renderCategorySubEditor([]);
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

  function appendCategorySubRow(value) {
    const container = document.getElementById('categorySubEditor');
    if (!container) return;
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2 sub-editor-row';
    row.dataset.original = value;
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 40;
    input.value = value;
    input.placeholder = 'Nama sub kategori';
    input.className = 'sub-editor-input flex-1 min-w-0 rounded-xl border border-slate-200 px-4 py-2.5';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-red-600 px-2 py-1 text-sm font-semibold';
    remove.textContent = 'Hapus';
    remove.addEventListener('click', () => row.remove());
    row.append(input, remove);
    container.append(row);
  }

  function renderCategorySubEditor(subs) {
    const container = document.getElementById('categorySubEditor');
    if (!container) return;
    container.replaceChildren();
    for (const sub of (Array.isArray(subs) ? subs : [])) appendCategorySubRow(sub);
  }

  function addEditorSubcategory() {
    document.activeElement?.blur?.();
    const input = document.getElementById('newCategorySubInput');
    const value = input.value.trim();
    if (!value) return;
    appendCategorySubRow(value);
    input.value = '';
  }

  function collectEditorSubs() {
    const rows = document.querySelectorAll('#categorySubEditor .sub-editor-row');
    const subs = [];
    const renames = {};
    rows.forEach(row => {
      const field = row.querySelector('.sub-editor-input');
      const value = (field?.value || '').trim();
      if (!value) return;
      subs.push(value);
      const original = row.dataset.original || '';
      if (original && original !== value) renames[original] = value;
    });
    const extra = document.getElementById('newCategorySubInput')?.value.trim() || '';
    if (extra) subs.push(extra);
    return { subs: [...new Set(subs)], renames };
  }

  function renderCustomCategories() {
    const list = document.getElementById('customCategoryList');
    list.replaceChildren();
    const userCategories = customCategories.filter(category => category.builtIn === false);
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
      const glyph = document.createElement('i');
      glyph.className = `fas ${category.icon || DEFAULT_CATEGORY_ICON} text-slate-500 shrink-0`;
      const details = document.createElement('div');
      details.className = 'flex-1 min-w-0';
      const title = document.createElement('p');
      title.className = 'font-medium text-slate-800 text-sm';
      title.textContent = category.name;
      const description = document.createElement('p');
      description.className = 'text-xs text-slate-500';
      description.textContent = `${category.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}${category.sub.length ? ` · ${category.sub.join(', ')}` : ''}`;
      details.append(title, description);
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'text-primary-700 px-2 py-1 text-sm font-semibold';
      edit.textContent = 'Ubah';
      edit.addEventListener('click', () => {
        if (document.getElementById('customCategoryType').value !== category.type) {
          setCategoryManagerType(category.type);
        }
        selectCategoryManagerCategory(category.name);
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'text-red-600 px-2 py-1 text-sm font-semibold';
      remove.textContent = 'Hapus';
      remove.addEventListener('click', () => removeCustomCategory(category));
      row.append(glyph, details, edit, remove);
      list.append(row);
    }
  }

  async function saveCustomCategory() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const type = document.getElementById('customCategoryType').value;
      if (!['expense', 'income'].includes(type)) {
        alert('Pilih jenis transaksi.');
        return;
      }
      const chosenIcon = document.getElementById('customCategoryIcon').value;
      const icon = CATEGORY_ICON_CHOICES.includes(chosenIcon) ? chosenIcon : DEFAULT_CATEGORY_ICON;
      const name = document.getElementById('customCategoryName').value.trim();
      const editKey = document.getElementById('categoryEditKey').value.trim();
      const { subs, renames } = collectEditorSubs();
      if (!name) {
        alert('Nama kategori wajib diisi.');
        return;
      }
      const categories = transactionCategories[type];
      const editing = editKey ? categories.find(category => category.key === editKey) : null;
      const clash = categories.find(category => category !== editing && matchesCategoryName(category.name, name));
      if (clash) {
        alert(editing
          ? 'Nama kategori sudah dipakai kategori lain.'
          : 'Kategori tersebut sudah ada. Pilih kategori itu untuk mengubahnya.');
        return;
      }
      if (editing) await applyCategoryEdit(type, editing, name, subs, renames, icon);
      else await addNewCategory(type, name, subs, icon);
      resetCategoryForm();
      renderCustomCategories();
    } catch (error) {
      console.error('KasKu category could not be saved', error);
      alert(error.message || 'Kategori gagal disimpan.');
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  }

  async function addNewCategory(type, name, subs, icon) {
    const key = `custom:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}`;
    const record = { key, type, name, sub: subs, icon, builtIn: false, color: 'bg-slate-500' };
    const nextOverrides = [...customCategories, record];
    await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, nextOverrides);
    customCategories = nextOverrides;
    const categories = transactionCategories[type];
    const entry = { name, icon, color: record.color, sub: subs, key };
    const lainnyaIndex = categories.findIndex(category => category.name === 'Lainnya');
    if (lainnyaIndex >= 0) categories.splice(lainnyaIndex, 0, entry);
    else categories.push(entry);
  }

  async function applyCategoryEdit(type, category, newName, newSubs, renames, icon) {
    const oldName = category.name;
    const oldSub = [...(category.sub || [])];
    const oldIcon = category.icon;
    const oldKey = category.key;
    const builtIn = isBuiltInCategory(category);
    const previousOverrides = customCategories.slice();
    const renamedSub = value => Object.prototype.hasOwnProperty.call(
      renames, String(value || '').trim()
    );
    const affectedTx = sampleTx.map((tx, index) => ({ index, category: tx.category, sub: tx.sub }))
      .filter(item => matchesCategoryName(item.category, oldName) || renamedSub(item.sub));
    const affectedBudgets = budgets.map((budget, index) => ({ index, category: budget.category, sub: budget.sub }))
      .filter(item => matchesCategoryName(item.category, oldName) || renamedSub(item.sub));
    const record = {
      key: oldKey, type, name: newName, sub: newSubs, icon,
      builtIn, color: category.color || 'bg-slate-500'
    };
    const nextOverrides = [
      ...customCategories.filter(item => item.key !== oldKey && !(!item.key && matchesCategoryName(item.name, oldName))),
      record
    ];
    try {
      await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, nextOverrides);
      customCategories = nextOverrides;
      for (const tx of sampleTx) {
        if (matchesCategoryName(tx.category, oldName)) tx.category = newName;
        const sub = String(tx.sub || '').trim();
        if (renamedSub(sub)) tx.sub = renames[sub];
      }
      for (const budget of budgets) {
        if (matchesCategoryName(budget.category, oldName)) budget.category = newName;
        const sub = String(budget.sub || '').trim();
        if (renamedSub(sub)) budget.sub = renames[sub];
      }
      category.name = newName;
      category.sub = newSubs;
      category.icon = icon;
      if (!await window.persistAndRender()) throw new Error('Data gagal disimpan.');
    } catch (error) {
      for (const item of affectedTx) {
        sampleTx[item.index].category = item.category;
        sampleTx[item.index].sub = item.sub;
      }
      for (const item of affectedBudgets) {
        budgets[item.index].category = item.category;
        budgets[item.index].sub = item.sub;
      }
      category.name = oldName;
      category.sub = oldSub;
      category.icon = oldIcon;
      customCategories = previousOverrides;
      try {
        await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, previousOverrides);
      } catch (restoreError) {
        console.error('KasKu category rollback could not be persisted', restoreError);
      }
      throw error;
    }
  }

  async function removeCustomCategory(category) {
    const inUse = sampleTx.some(tx => matchesCategoryName(tx.category, category.name)) ||
      budgets.some(budget => matchesCategoryName(budget.category, category.name));
    if (inUse) {
      alert('Kategori ini masih dipakai transaksi atau budget dan tidak dapat dihapus.');
      return;
    }
    if (!await showAppConfirm(`Hapus kategori "${category.name}"?`, {
      title: 'Hapus kategori',
      confirmText: 'Hapus',
      destructive: true
    })) return;
    const nextCategories = customCategories.filter(item => item.key !== category.key);
    try {
      await window.KasKuStore.setSetting(CUSTOM_CATEGORIES_KEY, nextCategories);
      customCategories = nextCategories;
      transactionCategories[category.type] = transactionCategories[category.type]
        .filter(item => item.key !== category.key);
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

