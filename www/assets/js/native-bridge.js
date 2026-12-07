(() => {
  const TX_KEY = 'kasku.transactions.v1';
  const ACCOUNT_KEY = 'kasku.accounts.v1';
  const BUDGET_KEY = 'kasku.budgets.v1';
  const DATABASE = 'kasku';
  const nativePlatform = window.Capacitor?.isNativePlatform?.() === true;
  const sqlite = nativePlatform
    ? new window.CapacitorSQLiteConnection(window.CapacitorSQLite)
    : null;
  let database = null;
  let activeType = 'expense';
  let editingAccountName = null;
  // State terakhir yang sukses disimpan; dipakai sebagai target rollback saat
  // penyimpanan gagal, supaya perubahan yang gagal disimpan tidak tertinggal di memori.
  let lastPersistedState = null;
  // Kunci budget yang sedang diedit = kategori + sub kategori (lihat budgetKey).
  let editingBudgetKey = null;

  function parseStoredList(key, fallback) {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error(`Data ${key} tidak valid.`);
    return parsed;
  }

  function updateArray(target, next) {
    target.splice(0, target.length, ...next);
  }

  function makeSecret() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function logStorageError(context, error) {
    const details = error && typeof error === 'object'
      ? {
        name: error.name,
        message: error.message || String(error),
        stack: error.stack,
        cause: error.cause
      }
      : { message: String(error) };
    console.error(context, details);
    try {
      window.__kaskuLastStorageError = {
        context,
        ...details,
        at: new Date().toISOString()
      };
    } catch (_) {
      // Diagnostics must never break storage initialization.
    }
  }

  // Log tahapan inisialisasi storage: nama tahap, error asli, dan stack trace
  // lengkap. Tag "[StorageInit]" dipakai agar mudah dicari di logcat.
  const STORAGE_INIT_TAG = '[StorageInit]';
  let storageInitStage = 'startup';

  function describeStorageError(error) {
    if (!error) return { name: '', message: '', stack: '' };
    if (typeof error === 'string') return { name: 'Error', message: error, stack: '' };
    return {
      name: error.name || error.constructor?.name || 'Error',
      message: error.message || String(error),
      stack: error.stack || '',
      cause: error.cause ? describeStorageError(error.cause) : null
    };
  }

  function logStorageInit(stage, detail) {
    storageInitStage = stage;
    if (detail === undefined) {
      console.error(`${STORAGE_INIT_TAG} ${stage}`);
      return;
    }
    console.error(`${STORAGE_INIT_TAG} ${stage}`, detail);
  }

  async function run(statement, values = [], transaction = true) {
    return database.run(statement, values, transaction);
  }

  async function query(statement, values = []) {
    const result = await database.query(statement, values);
    return result.values || [];
  }

  async function saveState() {
    if (!database) {
      localStorage.setItem(TX_KEY, JSON.stringify(sampleTx));
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(accounts));
      localStorage.setItem(BUDGET_KEY, JSON.stringify(budgets));
      lastPersistedState = snapshotState();
      return;
    }

    // Satu panggilan bridge untuk semua baris. Sebelumnya setiap transaksi
    // dikirim lewat run() terpisah (ratusan round-trip ke native), sehingga
    // tombol Simpan terasa lambat. executeSet mengirim seluruh set sekaligus
    // dalam satu transaksi.
    const set = [{ statement: 'DELETE FROM transactions;', values: [] }];
    for (const tx of sampleTx) {
      set.push({
        statement: `INSERT INTO transactions
            (id, type, amount, merchant, category, subcategory, account, date, time, note, from_account, to_account, fee, transfer_group_id, transfer_fee, period_mode)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        values: [
          tx.id, tx.type, tx.amount, tx.merchant, tx.category, tx.sub || '',
          tx.account, tx.date, tx.time || '', tx.note || '',
          tx.fromAccount || null, tx.toAccount || null, tx.fee || 0,
          tx.transferGroupId || null, tx.transferFee ? 1 : 0,
          tx.periodMode === 'weekly' ? 'weekly' : 'monthly'
        ]
      });
    }
    set.push({ statement: 'DELETE FROM accounts;', values: [] });
    for (const account of accounts) {
      set.push({
        statement: 'INSERT INTO accounts (name, type, balance) VALUES (?, ?, ?)',
        values: [account.name, account.type, account.balance]
      });
    }
    set.push({ statement: 'DELETE FROM budgets;', values: [] });
    for (const budget of budgets) {
      set.push({
        statement: 'INSERT INTO budgets (category, subcategory, amount) VALUES (?, ?, ?)',
        values: [budget.category, budget.sub || '', budget.amount]
      });
    }
    // transaction=true: plugin membungkus BEGIN/COMMIT dan rollback saat gagal.
    await database.executeSet(set, true);
    lastPersistedState = snapshotState();
  }

  async function migrateLegacyData() {
    const migrated = await query(
      "SELECT value FROM app_meta WHERE key = 'legacy_migrated'"
    );
    if (migrated.length) return;

    const oldTransactions = parseStoredList(TX_KEY, []);
    const oldAccounts = parseStoredList(ACCOUNT_KEY, [{ name: 'Cash', type: 'Cash', balance: 0 }]);
    const oldBudgets = parseStoredList(BUDGET_KEY, []);
    updateArray(sampleTx, oldTransactions);
    updateArray(accounts, oldAccounts);
    updateArray(budgets, oldBudgets);

    for (const key of ['kasku.profile.v1', 'kasku.security.v1']) {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        await run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, JSON.stringify(JSON.parse(raw))]);
      }
    }
    await saveState();
    await run("INSERT INTO app_meta (key, value) VALUES ('legacy_migrated', '1')");

    localStorage.removeItem(TX_KEY);
    localStorage.removeItem(ACCOUNT_KEY);
    localStorage.removeItem(BUDGET_KEY);
    localStorage.removeItem('kasku.profile.v1');
    localStorage.removeItem('kasku.security.v1');
  }

  async function createNativeConnection(mode) {
    try {
      return await sqlite.createConnection(DATABASE, true, mode, 1, false);
    } catch (error) {
      if (!/already exists/i.test(String(error?.message || error))) throw error;
      logStorageError('KasKu: koneksi SQLite lama masih terbuka, menutup lalu mencoba ulang', error);
      await sqlite.closeConnection(DATABASE, false);
      return sqlite.createConnection(DATABASE, true, mode, 1, false);
    }
  }

  async function initializeNativeDatabase() {
    try {
      logStorageInit('cek-secret');
      const secretState = await sqlite.isSecretStored();
      const secretStored = secretState?.result === true;
      logStorageInit('cek-secret', { secretStored });
      if (!secretStored) {
        logStorageInit('buat-secret', 'secret enkripsi belum tersimpan, membuat secret baru');
        await sqlite.setEncryptionSecret(makeSecret());
        logStorageInit('buat-secret', 'secret enkripsi baru dibuat');
      }

      let mode = 'secret';
      try {
        logStorageInit('cek-status-db');
        const exists = (await sqlite.isDatabase(DATABASE))?.result === true;
        if (exists) {
          const encrypted = (await sqlite.isDatabaseEncrypted(DATABASE))?.result;
          logStorageInit('cek-status-db', { databaseExists: exists, encrypted });
          if (encrypted === false) {
            console.warn('KasKu: database lama belum terenkripsi, menjalankan migrasi enkripsi.');
            mode = 'encryption';
          }
        }
      } catch (error) {
        logStorageInit('cek-status-db-gagal', describeStorageError(error));
        logStorageError('KasKu: status enkripsi database tidak dapat diperiksa', error);
      }

      logStorageInit('buka-db', { mode });
      database = await createNativeConnection(mode);
      await database.open();
      logStorageInit('buka-db', `database ${DATABASE} terbuka (mode=${mode})`);
    } catch (error) {
      const details = describeStorageError(error);
      logStorageInit('buka-db-gagal', { stage: storageInitStage, ...details });
      logStorageError('KasKu: database tidak dapat dibuka', error);
      throw error;
    }
  }

  async function initializePersistence() {
    if (!nativePlatform) {
      updateArray(sampleTx, parseStoredList(TX_KEY, sampleTx));
      updateArray(accounts, parseStoredList(ACCOUNT_KEY, [{ name: 'Cash', type: 'Cash', balance: 0 }]));
      updateArray(budgets, parseStoredList(BUDGET_KEY, []));
      if (addIncomingEntriesForExistingTransfers()) await saveState();
      lastPersistedState = snapshotState();
      return;
    }

    await initializeNativeDatabase();
    logStorageInit('siapkan-skema');
    await database.execute(`
      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY,
        type TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer')),
        amount INTEGER NOT NULL CHECK (amount > 0),
        merchant TEXT NOT NULL,
        category TEXT NOT NULL,
        subcategory TEXT NOT NULL DEFAULT '',
        account TEXT NOT NULL,
        date TEXT NOT NULL,
        time TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        from_account TEXT,
        to_account TEXT,
        fee INTEGER NOT NULL DEFAULT 0,
        transfer_group_id INTEGER,
        transfer_fee INTEGER NOT NULL DEFAULT 0,
        period_mode TEXT NOT NULL DEFAULT 'monthly'
      );
      CREATE TABLE IF NOT EXISTS accounts (
        name TEXT PRIMARY KEY COLLATE NOCASE,
        type TEXT NOT NULL,
        balance INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS budgets (
        category TEXT NOT NULL COLLATE NOCASE,
        subcategory TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
        amount INTEGER NOT NULL CHECK (amount > 0),
        PRIMARY KEY (category, subcategory)
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    logStorageInit('cek-skema', 'memeriksa kolom & migrasi');
    const transactionColumns = await query('PRAGMA table_info(transactions)');
    if (!transactionColumns.some(column => column.name === 'transfer_group_id')) {
      await run('ALTER TABLE transactions ADD COLUMN transfer_group_id INTEGER');
    }
    if (!transactionColumns.some(column => column.name === 'transfer_fee')) {
      await run('ALTER TABLE transactions ADD COLUMN transfer_fee INTEGER NOT NULL DEFAULT 0');
      // Backfill catatan biaya admin transfer yang dibuat sebelum kolom ini ada,
      // supaya tetap dikenali sebagai pengeluaran fee (tidak ikut dihitung dua kali ke saldo).
      await run(
        "UPDATE transactions SET transfer_fee = 1 WHERE transfer_group_id IS NOT NULL AND merchant = 'Biaya admin transfer'"
      );
    }
    if (!transactionColumns.some(column => column.name === 'period_mode')) {
      await run("ALTER TABLE transactions ADD COLUMN period_mode TEXT NOT NULL DEFAULT 'monthly'");
    }
    // Migrasi budget: tambah sub kategori. Budget lama tetap valid dan menjadi
    // budget kategori utama (sub kategori kosong = kategori utama).
    const budgetColumns = await query('PRAGMA table_info(budgets)');
    if (budgetColumns.length && !budgetColumns.some(column => column.name === 'subcategory')) {
      logStorageInit('migrasi-budget', 'menambah kolom sub kategori');
      await database.beginTransaction();
      try {
        await run('ALTER TABLE budgets RENAME TO budgets_legacy', [], false);
        await run(`CREATE TABLE budgets (
          category TEXT NOT NULL COLLATE NOCASE,
          subcategory TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
          amount INTEGER NOT NULL CHECK (amount > 0),
          PRIMARY KEY (category, subcategory)
        )`, [], false);
        await run("INSERT INTO budgets (category, subcategory, amount) SELECT category, '', amount FROM budgets_legacy", [], false);
        await run('DROP TABLE budgets_legacy', [], false);
        await database.commitTransaction();
      } catch (error) {
        await database.rollbackTransaction();
        throw error;
      }
    }
    logStorageInit('migrasi-selesai');
    await migrateLegacyData();

    logStorageInit('muat-data');
    const [savedTransactions, savedAccounts, savedBudgets] = await Promise.all([
      query('SELECT id, type, amount, merchant, category, subcategory AS sub, account, date, time, note, from_account AS fromAccount, to_account AS toAccount, fee, transfer_group_id AS transferGroupId, transfer_fee AS transferFee, period_mode AS periodMode FROM transactions ORDER BY date DESC, time DESC, id DESC'),
      query('SELECT name, type, balance FROM accounts ORDER BY name COLLATE NOCASE'),
      query('SELECT category, subcategory AS sub, amount FROM budgets ORDER BY category COLLATE NOCASE, subcategory COLLATE NOCASE')
    ]);
    updateArray(sampleTx, savedTransactions);
    updateArray(accounts, savedAccounts);
    updateArray(budgets, savedBudgets);
    if (addIncomingEntriesForExistingTransfers()) await saveState();
    lastPersistedState = snapshotState();
    logStorageInit('siap', { transactions: sampleTx.length, accounts: accounts.length });
  }

  // Inisialisasi storage hanya boleh berjalan sekali; promise ini dipakai
  // bersama oleh seluruh layar sehingga tidak ada init ganda/race.
  const ready = initializePersistence();
  window.KasKuStorage = {
    ready,
    async diagnose() {
      try {
        const plugin = window.Capacitor?.Plugins?.StorageRecovery;
        if (!plugin?.diagnose) return { code: 'STORAGE-NO-PLUGIN' };
        return await plugin.diagnose();
      } catch (error) {
        logStorageInit('diagnosa-gagal', describeStorageError(error));
        return {
          code: 'STORAGE-DIAGNOSE-FAILED',
          errorName: describeStorageError(error).name,
          errorMessage: describeStorageError(error).message,
          errorStack: describeStorageError(error).stack
        };
      }
    },
    async reset() {
      const plugin = window.Capacitor?.Plugins?.StorageRecovery;
      if (!plugin?.resetStorage) throw new Error('Plugin StorageRecovery tidak tersedia.');
      const result = await plugin.resetStorage();
      logStorageInit('reset-storage', result);
      return result;
    }
  };
  window.KasKuStore = {
    ready,
    saveState,
    async getSetting(key) {
      await ready;
      if (!database) {
        const raw = localStorage.getItem(key);
        return raw === null ? null : JSON.parse(raw);
      }
      try {
        const rows = await query('SELECT value FROM settings WHERE key = ?', [key]);
        return rows.length ? JSON.parse(rows[0].value) : null;
      } catch (error) {
        console.warn('KasKu getSetting SQLite gagal, fallback ke localStorage', { key, error });
        const raw = localStorage.getItem(key);
        return raw === null ? null : JSON.parse(raw);
      }
    },
    async setSetting(key, value) {
      await ready;
      const raw = JSON.stringify(value);
      if (!database) {
        localStorage.setItem(key, raw);
        return;
      }
      try {
        await run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, raw]);
      } catch (error) {
        console.warn('KasKu setSetting SQLite gagal, fallback ke localStorage', { key, error });
        localStorage.setItem(key, raw);
      }
    },
    async removeSetting(key) {
      await ready;
      if (!database) {
        localStorage.removeItem(key);
        return;
      }
      try {
        await run('DELETE FROM settings WHERE key = ?', [key]);
      } catch (error) {
        console.warn('KasKu removeSetting SQLite gagal, fallback ke localStorage', { key, error });
        localStorage.removeItem(key);
      }
    },
    async clearAll() {
      await ready;
      if (database) {
        await database.beginTransaction();
        try {
          await database.execute('DELETE FROM transactions;', false);
          await database.execute('DELETE FROM accounts;', false);
          await database.execute('DELETE FROM budgets;', false);
          await database.execute('DELETE FROM settings;', false);
          await database.execute('DELETE FROM app_meta;', false);
          await database.commitTransaction();
        } catch (error) {
          await database.rollbackTransaction();
          throw error;
        }
        try {
          await sqlite.closeConnection(DATABASE, false);
        } catch (error) {
          logStorageError('KasKu: koneksi database gagal ditutup setelah menghapus data', error);
        }
      } else {
        for (const key of [
          TX_KEY, ACCOUNT_KEY, BUDGET_KEY,
          'kasku.profile.v1', 'kasku.security.v1', 'kasku.pin-attempts.v1',
          'kasku.theme.v1', 'kasku.payday.v1', 'kasku.auto-lock.v1',
          'kasku.total-budget.v1',
          'kasku.custom-categories.v1'
        ]) {
          localStorage.removeItem(key);
        }
      }
      updateArray(sampleTx, []);
      updateArray(accounts, []);
      updateArray(budgets, []);
    }
  };

  const parseAmount = value => {
    const amount = Number(String(value || '').replace(/[^\d]/g, ''));
    return Number.isSafeInteger(amount) && amount >= 0 ? amount : 0;
  };
  function nextTransactionId(reserved = []) {
    let id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    while (reserved.includes(id) ||
      sampleTx.some(transaction => Number(transaction.id) === id)) id += 1;
    return id;
  }
  function addIncomingEntriesForExistingTransfers() {
    let changed = false;
    for (const transaction of [...sampleTx]) {
      if (transaction.type !== 'transfer' || transaction.transferGroupId) continue;
      const [legacyFrom, legacyTo] = String(transaction.account || '').split(' → ');
      transaction.fromAccount ||= legacyFrom;
      transaction.toAccount ||= legacyTo;
      if (!transaction.fromAccount || !transaction.toAccount) continue;

      transaction.transferGroupId = transaction.id;
      sampleTx.unshift({
        id: nextTransactionId(),
        transferGroupId: transaction.transferGroupId,
        type: 'income',
        amount: transaction.amount,
        merchant: `Transfer dari ${transaction.fromAccount}`,
        category: 'Transfer',
        sub: '',
        account: transaction.toAccount,
        fromAccount: transaction.fromAccount,
        toAccount: transaction.toAccount,
        fee: 0,
        date: transaction.date,
        time: transaction.time || '',
        note: transaction.note || '',
        periodMode: transaction.periodMode || 'monthly'
      });
      changed = true;
    }
    return changed;
  }
  const todayISO = () => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };

  function adjustBalance(transaction, direction) {
    if (transaction.transferFee) return;
    if (transaction.type === 'transfer') {
      const from = accounts.find(account => account.name === transaction.fromAccount);
      if (from) from.balance -= direction * (transaction.amount + (transaction.fee || 0));
      return;
    }
    const account = accounts.find(item => item.name === transaction.account);
    if (!account) return;
    account.balance += direction * (transaction.type === 'income' ? transaction.amount : -transaction.amount);
  }

  window.adjustAccountBalance = adjustBalance;

  function snapshotState() {
    return {
      tx: sampleTx.map((tx) => ({ ...tx })),
      accounts: accounts.map((account) => ({ ...account })),
      budgets: budgets.map((budget) => ({ ...budget })),
    };
  }

  function restoreState(snap) {
    sampleTx.splice(0, sampleTx.length, ...snap.tx);
    accounts.splice(0, accounts.length, ...snap.accounts.map((account) => ({ ...account })));
    budgets.splice(0, budgets.length, ...snap.budgets.map((budget) => ({ ...budget })));
  }

  async function persistStateOnly() {
    // Snapshot diambil saat penyimpanan sukses terakhir, bukan setelah mutasi state,
    // supaya rollback mengembalikan state yang benar-benar tersimpan di database.
    const rollbackState = lastPersistedState || snapshotState();
    try {
      await window.KasKuStore.saveState();
      return true;
    } catch (saveError) {
      restoreState(rollbackState);
      logStorageError('KasKu: penyimpanan gagal', saveError);
      await window.alert('Data gagal disimpan. Perubahan belum tersimpan.');
      return false;
    }
  }

  function renderAllViewsSafe() {
    try {
      renderDashboard();
      renderTransactions();
      renderAccounts();
      renderBudgets();
      renderReports();
    } catch (renderError) {
      // Simpan sudah berhasil; jangan tampilkan "data gagal disimpan" yang menyesatkan.
      logStorageError('KasKu: render gagal setelah simpan', renderError);
    }
  }

  async function persistAndRender() {
    if (!await persistStateOnly()) return false;
    renderAllViewsSafe();
    return true;
  }

  window.persistAndRender = persistAndRender;
  window.renderAllViewsSafe = renderAllViewsSafe;

  async function rememberAccountUsage(updates) {
    try {
      await window.rememberUsedAccounts(updates);
    } catch (error) {
      console.error('KasKu last-used account setting could not be saved', error);
      await window.alert('Transaksi tersimpan, tetapi akun terakhir digunakan tidak dapat disimpan.');
    }
  }

  const originalSetType = window.setType;
  window.setType = function(type) {
    activeType = type;
    return originalSetType(type);
  };

  let transactionSavePending = false;
  window.saveTransaction = async function(keepOpen) {
    // Cegah simpan ganda saat tombol ditekan beruntun sebelum form direset.
    if (transactionSavePending) return;
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const amount = parseAmount(document.getElementById('amountInput').value);
      const merchant = document.getElementById('txMerchant').value.trim();
      const categoryEl = document.querySelector('.cat-btn.selected');
      const category = categoryEl?.dataset.cat || (activeType === 'income' ? 'Pemasukan' : 'Lainnya');
      const account = document.getElementById('selectedAccName')?.textContent?.trim() || 'Cash';
      const date = document.getElementById('txDate').value || todayISO();
      if (!amount) {
        alert('Masukkan nominal transaksi yang valid.');
        return;
      }
      if (!accounts.some(item => item.name === account)) {
        alert('Pilih akun yang masih tersedia.');
        return;
      }
      const tx = {
        id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
        type: activeType,
        amount,
        merchant: merchant || category,
        category,
        sub: document.getElementById('txSubCat').value,
        account,
        date,
        time: new Date().toTimeString().slice(0, 5),
        note: document.getElementById('txNote').value.trim(),
        periodMode: paydayMode === 'weekly' ? 'weekly' : 'monthly'
      };
      transactionSavePending = true;
      try {
        sampleTx.unshift(tx);
        adjustBalance(tx, 1);
        if (!await persistStateOnly()) return;
        if (keepOpen) {
          clearAddFormForNextEntry();
          finalizeAddSave();
          showAppToast('Transaksi tersimpan');
          // Render berat (laporan/donut, dsb.) ditunda agar klik tidak terasa delay di Android.
          setTimeout(() => {
            renderAllViewsSafe();
            rememberAccountUsage({ transaction: account }).catch((error) => {
              console.error('KasKu last-used account setting could not be saved', error);
            });
          }, 0);
        } else {
          // Setelah simpan sukses: buka Transaksi dengan tab sesuai tipe transaksi.
          setTxFilter(['expense', 'income', 'transfer'].includes(activeType) ? activeType : 'expense');
          navigate('transactions', false);
          historyStack = [];
          showAppToast('Transaksi tersimpan');
          setTimeout(() => {
            try { renderTransactions(); renderAccounts(); renderBudgets(); renderReports(); } catch (e) {}
            rememberAccountUsage({ transaction: account }).catch((error) => {
              console.error('KasKu last-used account setting could not be saved', error);
            });
          }, 0);
        }
      } finally {
        transactionSavePending = false;
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  };

  // ===== Edit transaksi (form bersama dengan mode tambah) =====
  let editSavePending = false;
  let editDeletePending = false;

  function setEditActionBusy(buttonId, busy) {
    const button = document.getElementById(buttonId);
    if (!button) return;
    button.disabled = busy;
    button.classList.toggle('tx-action-busy', busy);
    const spinner = button.querySelector('.tx-action-spinner');
    if (spinner) spinner.hidden = !busy;
  }

  // Nominal biaya admin aktif: chip tetap (0/2500/6500) atau input "Atur sendiri".
  function readAdminFee() {
    const activeFee = document.querySelector('#adminFeeChips .date-chip.active');
    if (activeFee?.dataset.fee === 'custom') {
      return parseAmount(document.getElementById('customAdminFee')?.value);
    }
    return Number(activeFee?.dataset.fee || 0);
  }

  // Satu grup transfer = transaksi transfer + transaksi masuk + biaya admin.
  function transferGroupOf(transaction) {
    const groupId = transaction.transferGroupId || transaction.id;
    return sampleTx.filter(item => {
      const itemGroupId = item.transferGroupId ||
        (item.type === 'transfer' ? item.id : null);
      return itemGroupId === groupId;
    });
  }

  window.saveEdit = async function() {
    // Cegah simpan ganda saat tombol ditekan beruntun.
    if (editSavePending) return;
    let tx = sampleTx.find(item => item.id === editingId);
    if (!tx) {
      await window.alert('Transaksi tidak ditemukan.');
      return;
    }
    // Biaya admin selalu ikut diedit lewat transaksi transfer induknya.
    if (tx.transferFee && tx.transferGroupId) {
      const parent = sampleTx.find(item =>
        item.transferGroupId === tx.transferGroupId && item.type === 'transfer');
      if (parent) tx = parent;
    }
    const isTransfer = tx.type === 'transfer' || Boolean(tx.transferGroupId);

    // Validasi sama seperti mode tambah.
    let amount = 0;
    let category = '';
    let sub = '';
    let accountName = '';
    let merchant = '';
    let date = '';
    let note = '';
    let fromAccount = '';
    let toAccount = '';
    let fee = 0;

    if (isTransfer) {
      fromAccount = document.getElementById('transferFrom').value;
      toAccount = document.getElementById('transferTo').value;
      amount = parseAmount(document.getElementById('transferAmount').value);
      fee = readAdminFee();
      date = document.getElementById('transferDate').value || todayISO();
      note = document.getElementById('transferNote').value.trim();
      if (!fromAccount || !toAccount || fromAccount === toAccount) {
        await window.alert('Pilih dua akun yang berbeda.');
        return;
      }
      if (!accounts.some(item => item.name === fromAccount) ||
        !accounts.some(item => item.name === toAccount)) {
        await window.alert('Pilih akun yang masih tersedia.');
        return;
      }
      if (!amount) {
        await window.alert('Masukkan nominal transfer yang valid.');
        return;
      }
    } else {
      amount = parseAmount(document.getElementById('amountInput').value);
      category = document.querySelector('#categoryGrid .cat-btn.selected')?.dataset.cat || '';
      sub = document.getElementById('txSubCat').value;
      accountName = document.getElementById('selectedAccName')?.textContent?.trim() || '';
      merchant = document.getElementById('txMerchant').value.trim();
      date = document.getElementById('txDate').value || todayISO();
      note = document.getElementById('txNote').value.trim();
      if (!amount) {
        await window.alert('Masukkan nominal transaksi yang valid.');
        return;
      }
      if (!category) {
        await window.alert('Pilih kategori transaksi.');
        return;
      }
      if (!accounts.some(item => item.name === accountName)) {
        await window.alert('Pilih akun yang masih tersedia.');
        return;
      }
    }

    editSavePending = true;
    setEditActionBusy('txEditSaveButton', true);
    try {
      if (isTransfer) {
        const group = transferGroupOf(tx);
        const transfer = group.find(item => item.type === 'transfer') || tx;
        const incoming = group.find(item => item.type === 'income' && !item.transferFee);
        const feeTx = group.find(item => item.transferFee);

        // Kembalikan efek saldo lama (transfer sudah termasuk biaya admin lama).
        adjustBalance(transfer, -1);
        if (incoming) adjustBalance(incoming, -1);

        transfer.amount = amount;
        transfer.fromAccount = fromAccount;
        transfer.toAccount = toAccount;
        transfer.account = `${fromAccount} → ${toAccount}`;
        transfer.fee = fee;
        transfer.date = date;
        transfer.note = note;
        if (incoming) {
          incoming.amount = amount;
          incoming.account = toAccount;
          incoming.fromAccount = fromAccount;
          incoming.toAccount = toAccount;
          incoming.merchant = `Transfer dari ${fromAccount}`;
          incoming.date = date;
          incoming.note = note;
        }
        // Biaya admin terikat: perbarui transaksi yang sudah ada, buat satu kali
        // bila belum ada, atau hapus saat biaya diubah menjadi nol.
        if (fee > 0) {
          if (feeTx) {
            feeTx.amount = fee;
            feeTx.account = fromAccount;
            feeTx.fromAccount = fromAccount;
            feeTx.toAccount = toAccount;
            feeTx.date = date;
            feeTx.note = note;
          } else {
            sampleTx.unshift({
              id: nextTransactionId(),
              transferGroupId: transfer.transferGroupId || transfer.id,
              transferFee: true,
              type: 'expense',
              amount: fee,
              merchant: 'Biaya admin transfer',
              category: 'Pengeluaran Keuangan Lainnya',
              sub: 'Biaya admin',
              account: fromAccount,
              fromAccount,
              toAccount,
              fee: 0,
              date,
              time: transfer.time || '',
              note,
              periodMode: transfer.periodMode || 'monthly'
            });
          }
        } else if (feeTx) {
          const feeIndex = sampleTx.findIndex(item => item.id === feeTx.id);
          if (feeIndex >= 0) sampleTx.splice(feeIndex, 1);
        }

        adjustBalance(transfer, 1);
        if (incoming) adjustBalance(incoming, 1);
      } else {
        // Kembalikan efek saldo lama, terapkan efek baru, ID transaksi tetap.
        adjustBalance(tx, -1);
        tx.amount = amount;
        tx.category = category;
        tx.sub = sub;
        tx.account = accountName;
        tx.merchant = merchant || category;
        tx.date = date;
        tx.note = note;
        adjustBalance(tx, 1);
      }

      if (!await persistAndRender()) return;
      if (isTransfer) {
        await rememberAccountUsage({ transferFrom: fromAccount, transferTo: toAccount });
      } else {
        await rememberAccountUsage({ transaction: accountName });
      }
      showAppToast('Transaksi tersimpan');
      navigate(editOriginScreen || 'transactions', false);
      historyStack = [];
    } finally {
      editSavePending = false;
      setEditActionBusy('txEditSaveButton', false);
    }
  };

  window.deleteTransaction = async function() {
    // Cegah hapus ganda saat tombol ditekan beruntun.
    if (editDeletePending) return;
    const tx = sampleTx.find(item => item.id === editingId);
    if (!tx) {
      await window.alert('Transaksi tidak ditemukan.');
      return;
    }
    const confirmed = await window.showAppConfirm(
      'Transaksi dan pengaruhnya pada saldo akun akan dibatalkan.',
      {
        title: 'Hapus transaksi?',
        confirmText: 'Hapus',
        cancelText: 'Batal',
        destructive: true
      }
    );
    if (!confirmed) return;

    editDeletePending = true;
    setEditActionBusy('txEditDeleteButton', true);
    try {
      const isTransfer = tx.type === 'transfer' || Boolean(tx.transferGroupId);
      // Transfer: hapus transaksi transfer, transaksi masuk, dan biaya admin
      // terikat sekaligus agar tidak meninggalkan transaksi yatim.
      const group = isTransfer ? transferGroupOf(tx) : [tx];
      group.forEach(item => adjustBalance(item, -1));
      const removeIds = new Set(group.map(item => item.id));
      for (let index = sampleTx.length - 1; index >= 0; index -= 1) {
        if (removeIds.has(sampleTx[index].id)) sampleTx.splice(index, 1);
      }

      if (!await persistAndRender()) return;
      showAppToast('Transaksi dihapus');
      navigate(editOriginScreen || 'transactions', false);
      historyStack = [];
    } finally {
      editDeletePending = false;
      setEditActionBusy('txEditDeleteButton', false);
    }
  };

  window.openAddAccount = async function() {
    document.getElementById('accountNameInput').value = '';
    document.getElementById('accountTypeInput').value = 'Bank';
    window.syncAccountType('accountTypeInput');
    document.getElementById('accountBalanceInput').value = 'Rp 0';
    document.getElementById('accountInitialNote').value = '';
    window.previewAccount();
    document.getElementById('accountModal').classList.add('show');
    document.getElementById('accountNameInput').focus();
  };

  window.previewAccount = function(inferType = true) {
    const name = document.getElementById('accountNameInput').value.trim();
    const inferredType = inferAccountType(name);
    const typeInput = document.getElementById('accountTypeInput');
    if (inferType && inferredType) typeInput.value = inferredType;
    const type = typeInput.value;
    window.syncAccountType('accountTypeInput');
    document.getElementById('accountPreviewName').textContent = name || 'Akun baru';
    document.getElementById('accountPreviewType').textContent = type;
    renderAccountIcon(document.getElementById('accountLogoPreview'), name, type);
  };

  window.closeAccountModal = function(event) {
    if (!event || event.target.id === 'accountModal') {
      document.getElementById('accountModal').classList.remove('show');
    }
  };

  window.saveNewAccount = async function() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const name = document.getElementById('accountNameInput').value.trim();
      const type = document.getElementById('accountTypeInput').value;
      const balanceInput = document.getElementById('accountBalanceInput').value;
      const balanceDigits = balanceInput.replace(/\D/g, '');
      const balance = Number(balanceDigits || 0);
      if (!name) {
        alert('Masukkan nama akun.');
        return;
      }
      if (accounts.some(account => account.name.toLowerCase() === name.toLowerCase())) {
        alert('Akun dengan nama tersebut sudah ada.');
        return;
      }
      if (!['Cash', 'Bank', 'Bank Digital', 'E-Wallet', 'E-Money', 'Investasi'].includes(type)) {
        alert('Pilih jenis akun yang tersedia.');
        return;
      }
      if (!Number.isSafeInteger(balance) || balance < 0) {
        alert('Saldo awal tidak valid.');
        return;
      }
      accounts.push({ name, type, balance: 0 });
      if (balance > 0) {
        const openingBalance = {
          id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
          type: 'income',
          amount: balance,
          merchant: `Saldo awal - ${name}`,
          category: 'Saldo awal',
          sub: '',
          account: name,
          date: todayISO(),
          time: new Date().toTimeString().slice(0, 5),
          note: document.getElementById('accountInitialNote').value.trim()
        };
        sampleTx.unshift(openingBalance);
        adjustBalance(openingBalance, 1);
      }
      if (!await persistAndRender()) return;
      if (balance > 0) await rememberAccountUsage({ transaction: name });
      window.closeAccountModal();
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  };

  window.editAccount = function(name) {
    const account = accounts.find(item => item.name === name);
    if (!account) {
      alert('Akun tidak ditemukan.');
      return;
    }
    editingAccountName = name;
    document.getElementById('editAccountNameInput').value = account.name;
    document.getElementById('editAccountTypeInput').value =
      inferAccountType(account.name) || account.type;
    window.syncAccountType('editAccountTypeInput');
    const currentBalance = Math.round(Number(account.balance) || 0);
    document.getElementById('editAccountCurrentBalance').value =
      `${currentBalance < 0 ? '-' : ''}Rp ${Math.abs(currentBalance).toLocaleString('id-ID')}`;
    document.getElementById('editAccountNote').value = '';
    document.getElementById('accountEditModal').classList.add('show');
  };

  // Keypad hanya mengetik angka; tombol ini menjaga kemampuan mengoreksi saldo negatif.
  window.toggleEditAccountBalanceSign = function() {
    const input = document.getElementById('editAccountCurrentBalance');
    if (!input) return;
    const negative = input.value.trimStart().startsWith('-');
    const digits = input.value.replace(/\D/g, '');
    input.value = `${negative ? '' : '-'}Rp ${digits ? Number(digits).toLocaleString('id-ID') : ''}`;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  window.closeEditAccountModal = function(event) {
    if (!event || event.target.id === 'accountEditModal') {
      document.getElementById('accountEditModal').classList.remove('show');
      editingAccountName = null;
    }
  };

  window.saveEditedAccount = async function() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const account = accounts.find(item => item.name === editingAccountName);
      if (!account) {
        alert('Akun tidak ditemukan.');
        return;
      }
      const previousName = account.name;
      const name = document.getElementById('editAccountNameInput').value.trim();
      const type = document.getElementById('editAccountTypeInput').value;
      const balanceInput = document.getElementById('editAccountCurrentBalance').value;
      const balanceDigits = balanceInput.replace(/\D/g, '');
      const balanceMagnitude = Number(balanceDigits || 0);
      const currentBalance = Math.round(Number(account.balance) || 0);
      const targetBalance = balanceInput.trimStart().startsWith('-')
        ? -balanceMagnitude
        : balanceMagnitude;
      const balanceDifference = targetBalance - currentBalance;
      if (!name) {
        alert('Nama akun tidak boleh kosong.');
        return;
      }
      if (accounts.some(item =>
        item !== account && item.name.toLowerCase() === name.toLowerCase()
      )) {
        alert('Akun dengan nama tersebut sudah ada.');
        return;
      }
      if (!['Cash', 'Bank', 'Bank Digital', 'E-Wallet', 'E-Money', 'Investasi'].includes(type)) {
        alert('Pilih jenis akun yang tersedia.');
        return;
      }
      if (!Number.isSafeInteger(balanceMagnitude) || !Number.isSafeInteger(targetBalance) ||
        !Number.isSafeInteger(balanceDifference)) {
        alert('Masukkan saldo akun yang valid.');
        return;
      }

      account.name = name;
      account.type = type;
      if (name !== previousName) {
        sampleTx.forEach(transaction => {
          if (transaction.type === 'transfer' || transaction.transferGroupId) {
            if (transaction.fromAccount === previousName) transaction.fromAccount = name;
            if (transaction.toAccount === previousName) transaction.toAccount = name;
            if (transaction.fromAccount && transaction.toAccount) {
              transaction.account = transaction.type === 'transfer'
                ? `${transaction.fromAccount} → ${transaction.toAccount}`
                : transaction.toAccount;
            }
          } else if (transaction.account === previousName) {
            transaction.account = name;
          }
        });
      }

      if (balanceDifference !== 0) {
        const increase = balanceDifference > 0;
        const transaction = {
          id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
          type: increase ? 'income' : 'expense',
          amount: Math.abs(balanceDifference),
          merchant: `Penyesuaian saldo - ${name}`,
          category: increase ? 'Penambahan saldo' : 'Pengurangan saldo',
          sub: '',
          account: name,
          date: todayISO(),
          time: new Date().toTimeString().slice(0, 5),
          note: document.getElementById('editAccountNote').value.trim()
        };
        sampleTx.unshift(transaction);
        adjustBalance(transaction, 1);
      }

      if (!await persistAndRender()) return;
      if (name !== previousName) {
        const lastUsed = window.getLastUsedAccounts();
        const usageUpdates = {};
        for (const key of ['transaction', 'transferFrom', 'transferTo']) {
          if (lastUsed[key] === previousName) usageUpdates[key] = name;
        }
        if (Object.keys(usageUpdates).length) await window.rememberUsedAccounts(usageUpdates);
      }
      window.closeEditAccountModal();
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  };

  window.deleteAccount = async function() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    try {
      const account = accounts.find(item => item.name === editingAccountName);
      if (!account) {
        alert('Akun tidak ditemukan.');
        return;
      }
      if (accounts.length <= 1) {
        alert('Minimal harus ada satu akun. Tambahkan akun lain sebelum menghapus akun ini.');
        return;
      }
      const balanceText = Math.abs(Number(account.balance) || 0).toLocaleString('id-ID');
      const confirmed = await window.showAppConfirm(
        `Hapus akun "${account.name}" dengan saldo Rp ${balanceText}? Riwayat transaksi tetap disimpan, tetapi saldo akun ini akan dihapus.`,
        { title: 'Hapus akun', confirmText: 'Hapus akun', destructive: true }
      );
      if (!confirmed) return;
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);

      const removedName = account.name;
      accounts.splice(accounts.indexOf(account), 1);
      const selectedAccount = document.getElementById('selectedAccName');
      if (selectedAccount?.textContent.trim() === removedName) {
        selectedAccount.textContent = accounts[0].name;
        renderAccountIcon(
          document.getElementById('selectedAccLogo'),
          accounts[0].name,
          accounts[0].type
        );
      }
      if (!await persistAndRender()) return;
      window.closeEditAccountModal();
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  };

  window.syncAccountType = function(inputId) {
    const input = document.getElementById(inputId);
    const label = document.getElementById(`${inputId.replace(/Input$/, '')}Value`);
    if (input && label) label.textContent = input.value;
  };

  window.openAccountTypePicker = function(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const options = ['Cash', 'Bank', 'Bank Digital', 'E-Wallet', 'E-Money', 'Investasi']
      .map(type => ({ value: type, label: type }));
    window.openOptionPicker('Jenis akun', options, input.value, value => {
      input.value = value;
      window.syncAccountType(inputId);
      if (inputId === 'accountTypeInput' && typeof window.previewAccount === 'function') {
        window.previewAccount(false);
      }
    });
  };

  window.openAccountPicker = function() {
    if (!accounts.length) {
      alert('Tambahkan akun terlebih dahulu.');
      return;
    }
    const list = document.getElementById('accountPickerList');
    list.replaceChildren();
    const accountTypes = ['Cash', 'Bank', 'Bank Digital', 'E-Wallet', 'E-Money', 'Investasi'];
    for (const type of accountTypes) {
      const groupedAccounts = accounts.filter(account => (inferAccountType(account.name) || account.type) === type);
      if (!groupedAccounts.length) continue;

      const group = document.createElement('section');
      group.className = 'space-y-2';
      const heading = document.createElement('h3');
      heading.className = 'px-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500';
      heading.textContent = type;
      group.append(heading);

      for (const account of groupedAccounts) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'card p-3 w-full flex items-center gap-3 text-left';
        const logo = document.createElement('div');
        logo.className = 'account-logo';
        renderAccountIcon(logo, account.name, type);
        const details = document.createElement('span');
        details.className = 'flex-1';
        details.innerHTML = `<span class="block font-medium text-slate-800">${escapeHTML(account.name)}</span><span class="block text-xs text-slate-500">${escapeHTML(type)}</span>`;
        const balance = document.createElement('span');
        balance.className = 'text-sm font-semibold text-slate-700';
        balance.textContent = `Rp${Math.round(account.balance || 0).toLocaleString('id-ID')}`;
        button.append(logo, details, balance);
        button.addEventListener('click', () => window.selectAccount(account.name));
        group.append(button);
      }
      list.append(group);
    }
    document.getElementById('accountPickerModal').classList.add('show');
  };

  window.closeAccountPicker = function() {
    document.getElementById('accountPickerModal').classList.remove('show');
  };

  window.selectAccount = function(name) {
    const account = accounts.find(item => item.name === name);
    if (!account) {
      alert('Akun tidak ditemukan.');
      return;
    }
    document.getElementById('selectedAccName').textContent = account.name;
    renderAccountIcon(document.getElementById('selectedAccLogo'), account.name, inferAccountType(account.name) || account.type);
    window.closeAccountPicker();
  };

  let transferSavePending = false;
  window.saveTransfer = async function(keepOpen) {
    // Cegah simpan ganda saat tombol ditekan beruntun sebelum form direset.
    if (transferSavePending) return;
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      const fromAccount = document.getElementById('transferFrom').value;
      const toAccount = document.getElementById('transferTo').value;
      const amount = parseAmount(document.getElementById('transferAmount').value);
      const feeInput = document.getElementById('customAdminFee');
      const activeFee = document.querySelector('#adminFeeChips .date-chip.active');
      const fee = activeFee?.dataset.fee === 'custom'
        ? parseAmount(feeInput.value)
        : Number(activeFee?.dataset.fee || 0);
      if (!fromAccount || !toAccount || fromAccount === toAccount) {
        alert('Pilih dua akun yang berbeda.');
        return;
      }
      if (!amount) {
        alert('Masukkan nominal transfer yang valid.');
        return;
      }
      const transferId = nextTransactionId();
      const transferDateInput = document.getElementById('transferDate');
      const date = (transferDateInput && transferDateInput.value) || todayISO();
      const time = new Date().toTimeString().slice(0, 5);
      const note = document.getElementById('transferNote').value.trim();
      const transaction = {
        id: transferId,
        transferGroupId: transferId,
        type: 'transfer',
        amount,
        merchant: 'Transfer',
        category: 'Transfer',
        sub: '',
        account: `${fromAccount} → ${toAccount}`,
        fromAccount,
        toAccount,
        fee,
        date,
        time,
        note,
        periodMode: paydayMode === 'weekly' ? 'weekly' : 'monthly'
      };
      const incomingTransaction = {
        periodMode: paydayMode === 'weekly' ? 'weekly' : 'monthly',
        id: nextTransactionId([transferId]),
        transferGroupId: transferId,
        type: 'income',
        amount,
        merchant: `Transfer dari ${fromAccount}`,
        category: 'Transfer',
        sub: '',
        account: toAccount,
        fromAccount,
        toAccount,
        fee: 0,
        date,
        time,
        note
      };
      transferSavePending = true;
      try {
        sampleTx.unshift(incomingTransaction, transaction);
        adjustBalance(transaction, 1);
        adjustBalance(incomingTransaction, 1);
        if (fee > 0) {
          const feeTransaction = {
            id: nextTransactionId([transferId]),
            transferGroupId: transferId,
            transferFee: true,
            type: 'expense',
            amount: fee,
            merchant: 'Biaya admin transfer',
            category: 'Pengeluaran Keuangan Lainnya',
            sub: 'Biaya admin',
            account: fromAccount,
            fromAccount,
            toAccount: null,
            fee: 0,
            date,
            time,
            note: `Biaya admin transfer ${fromAccount} → ${toAccount}`,
            periodMode: paydayMode === 'weekly' ? 'weekly' : 'monthly'
          };
          sampleTx.unshift(feeTransaction);
          // Saldo pengirim sudah dikurangi biaya admin via adjustBalance transfer (amount + fee);
          // catatan biaya admin ini hanya untuk laporan pengeluaran, tidak menambah beban saldo lagi.
        }
        if (!await persistStateOnly()) return;
        if (keepOpen) {
          clearTransferFormForNextEntry();
          finalizeAddSave();
          showAppToast('Transfer tersimpan');
          setTimeout(() => {
            renderAllViewsSafe();
            rememberAccountUsage({ transferFrom: fromAccount, transferTo: toAccount }).catch((error) => {
              console.error('KasKu last-used account setting could not be saved', error);
            });
          }, 0);
        } else {
          // Setelah simpan sukses: buka Transaksi dengan tab Transfer.
          setTxFilter('transfer');
          navigate('transactions', false);
          historyStack = [];
          showAppToast('Transfer tersimpan');
          setTimeout(() => {
            try { renderTransactions(); renderAccounts(); renderBudgets(); renderReports(); } catch (e) {}
            rememberAccountUsage({ transferFrom: fromAccount, transferTo: toAccount }).catch((error) => {
              console.error('KasKu last-used account setting could not be saved', error);
            });
          }, 0);
        }
      } finally {
        transferSavePending = false;
      }
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  };

  // Commit nominal dari komponen input bersama sebelum validasi/simpan. Nilai
  // sudah masuk model pada setiap ketukan keypad, jadi Simpan tidak perlu
  // menunggu tombol "Selesai"/blur dan aman walau keypad masih terbuka.
  function commitMoneyInput(id) {
    const input = document.getElementById(id);
    return window.KasKuMoneyInput ? window.KasKuMoneyInput.amount(input) : parseAmount(input?.value);
  }

  window.openAddBudgetCat = function() {
    editingBudgetKey = null;
    document.getElementById('budgetEditorTitle').textContent = 'Tambah Budget';
    window.renderBudgetCategoryOptions('');
    document.getElementById('budgetCategoryInput').disabled = false;
    if (window.KasKuMoneyInput) window.KasKuMoneyInput.clear(document.getElementById('budgetAmountInput'));
    document.getElementById('budgetEditorModal').classList.add('show');
  };

  window.editBudget = function(category, sub = '') {
    const key = budgetKey(category, sub);
    const budget = budgets.find(item => budgetKey(item.category, budgetSub(item)) === key);
    if (!budget) return;
    const selectedSub = budgetSub(budget);
    editingBudgetKey = key;
    document.getElementById('budgetEditorTitle').textContent = 'Edit Budget';
    window.renderBudgetCategoryOptions(budget.category);
    document.getElementById('budgetCategoryInput').disabled = false;
    window.renderBudgetSubcategoryOptions(budget.category, selectedSub);
    if (window.KasKuMoneyInput) {
      window.KasKuMoneyInput.setAmount(document.getElementById('budgetAmountInput'), budget.amount);
    } else {
      document.getElementById('budgetAmountInput').value = `Rp ${Number(budget.amount).toLocaleString('id-ID')}`;
    }
    document.getElementById('budgetEditorModal').classList.add('show');
  };

  window.closeBudgetEditor = function(event) {
    if (!event || event.target.id === 'budgetEditorModal') {
      document.getElementById('budgetEditorModal').classList.remove('show');
      closeMoneyKeypad();
    }
  };

  window.saveBudget = async function() {
    // Commit dulu (sinkron) supaya nominal terbaru yang sedang diketik sudah
    // terbaca sebelum validasi/penyimpanan, termasuk saat keypad masih tampil.
    const amount = commitMoneyInput('budgetAmountInput');
    const category = document.getElementById('budgetCategoryInput').value.trim();
    const sub = String(document.getElementById('budgetSubcategoryInput')?.value || '').trim();
    if (!category) {
      alert('Masukkan nama kategori budget.');
      return;
    }
    if (!amount) {
      alert('Masukkan batas budget yang valid.');
      return;
    }
    // Kunci unik budget = kategori + sub kategori (periode tidak disimpan per
    // baris karena budget berlaku berulang tiap periode gajian).
    const key = budgetKey(category, sub);
    const target = editingBudgetKey
      ? budgets.find(item => budgetKey(item.category, budgetSub(item)) === editingBudgetKey)
      : null;
    if (editingBudgetKey && !target) {
      alert('Budget tidak ditemukan.');
      return;
    }
    if (budgets.some(item => item !== target && budgetKey(item.category, budgetSub(item)) === key)) {
      alert(`Budget ${budgetLabel({ category, sub })} sudah ada.`);
      return;
    }
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      if (target) {
        target.category = category;
        target.sub = sub;
        target.amount = amount;
      } else {
        budgets.push({ category, sub, amount });
      }
      if (await persistAndRender()) window.closeBudgetEditor();
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  };

  window.deleteBudget = async function(category, sub = '') {
    const key = budgetKey(category, sub);
    const budget = budgets.find(item => budgetKey(item.category, budgetSub(item)) === key);
    if (!budget) return;
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    try {
      if (!await window.showAppConfirm(`Hapus budget ${budgetLabel(budget)}?`, {
        title: 'Hapus budget',
        confirmText: 'Hapus',
        destructive: true
      })) return;
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
      // Hanya baris ini yang dihapus; budget sub kategori tidak ikut terhapus.
      const index = budgets.indexOf(budget);
      if (index >= 0) budgets.splice(index, 1);
      await persistAndRender();
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  };

  // Budget total periode (P5.1). Disimpan sebagai setting terpisah dari budget kategori.
  window.openSetTotalBudget = function() {
    document.getElementById('totalBudgetEditorTitle').textContent =
      totalBudget > 0 ? 'Ubah Total Budget' : 'Atur Total Budget';
    if (window.KasKuMoneyInput) {
      window.KasKuMoneyInput.setAmount(document.getElementById('totalBudgetInput'), totalBudget);
    } else {
      document.getElementById('totalBudgetInput').value =
        totalBudget > 0 ? `Rp ${Number(totalBudget).toLocaleString('id-ID')}` : 'Rp ';
    }
    document.getElementById('totalBudgetModal').classList.add('show');
  };

  window.closeTotalBudgetModal = function(event) {
    if (!event || event.target.id === 'totalBudgetModal') {
      document.getElementById('totalBudgetModal').classList.remove('show');
      closeMoneyKeypad();
    }
  };

  window.saveTotalBudget = async function() {
    const __busyBtn = window.getActionButton ? window.getActionButton() : null;
    if (window.setButtonBusy) window.setButtonBusy(__busyBtn, true);
    try {
      // Commit sinkron supaya nominal terbaru terbaca walau keypad masih terbuka.
      const amount = commitMoneyInput('totalBudgetInput');
      if (!amount) {
        alert('Masukkan total budget yang valid.');
        return;
      }
      const previous = totalBudget;
      totalBudget = amount;
      try {
        await window.KasKuStore.setSetting(TOTAL_BUDGET_KEY, totalBudget);
      } catch (error) {
        totalBudget = previous;
        console.error('KasKu total budget could not be saved', error);
        alert('Total budget gagal disimpan.');
        return;
      }
      window.closeTotalBudgetModal();
      renderBudgets();
      renderDashboard();
    } finally {
      if (window.setButtonBusy) window.setButtonBusy(__busyBtn, false);
    }
  };

  window.clearAppData = async function() {
    document.getElementById('clearConfirmInput').value = '';
    document.getElementById('confirmClearButton').disabled = true;
    document.getElementById('clearDataModal').classList.add('show');
  };

  window.closeClearDataModal = function(event) {
    if (!event || event.target.id === 'clearDataModal') {
      document.getElementById('clearDataModal').classList.remove('show');
    }
  };

  window.validateClearConfirmation = function() {
    document.getElementById('confirmClearButton').disabled =
      document.getElementById('clearConfirmInput').value !== 'HAPUS';
  };

  window.confirmClearAppData = async function() {
    if (document.getElementById('clearConfirmInput').value !== 'HAPUS') return;
    try {
      await window.KasKuStore.clearAll();
      document.getElementById('clearDataModal').classList.remove('show');
      await window.alert('Semua data KasKu telah dihapus.');
      window.location.reload();
    } catch (error) {
      console.error('KasKu data could not be cleared', error);
      alert('Data gagal dihapus. Silakan coba lagi.');
    }
  };

  window.openResetBalanceConfirm = async function() {
    const confirmed = await window.showAppConfirm(
      'Hapus semua saldo dan transaksi akun? Akun, budget, dan kategori tetap disimpan.',
      { title: 'Hapus saldo akun', confirmText: 'Hapus saldo' }
    );
    if (!confirmed) return;
    await window.confirmResetAccountBalances();
  };

  window.confirmResetAccountBalances = async function() {
    try {
      // Reset semua saldo akun ke nol, akun itself tetap tersimpan.
      accounts.forEach(account => { account.balance = 0; });
      // Hapus semua transaksi, tapi jangan hapus akun.
      sampleTx.splice(0, sampleTx.length);
      if (await persistAndRender()) {
        document.getElementById('clearDataModal')?.classList.remove('show');
        await window.alert('Saldo dan transaksi akun telah direset.');
      }
    } catch (error) {
      console.error('KasKu reset account balance failed', error);
      alert('Gagal mereset saldo akun. Silakan coba lagi.');
    }
  };

  ready.then(async () => {
    await initializeApp();
    renderTransactions();
    renderAccounts();
    renderBudgets();
    renderReports();
  }).catch(async error => {
    const details = describeStorageError(error);
    logStorageInit('kegagalan-final', { stage: storageInitStage, ...details });
    logStorageError('KasKu: database tidak dapat dibuka', error);
    const diagnosis = await window.KasKuStorage.diagnose();
    const failure = {
      code: diagnosis?.code || 'STORAGE-UNKNOWN',
      stage: storageInitStage,
      name: diagnosis?.errorName || details.name,
      message: diagnosis?.errorMessage || details.message,
      stack: diagnosis?.errorStack || details.stack,
      details: diagnosis || null
    };
    window.__kaskuStorageFailure = failure;
    logStorageInit('diagnosa', failure);
    try { hideNativeSplash(); } catch (_) { /* splash native opsional */ }
    if (typeof window.showStorageRecovery === 'function') {
      window.showStorageRecovery(failure);
    } else {
      alert('Penyimpanan lokal aman gagal dibuka. Data tidak dapat digunakan.');
    }
  });
})();
