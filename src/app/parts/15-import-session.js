  function importedTransactionKey(transaction) {
    if (transaction.type === 'transfer') {
      return [
        transaction.date, transaction.type, transaction.amount, transaction.fee || 0,
        (transaction.fromAccount || '').toLowerCase(), (transaction.toAccount || '').toLowerCase(),
        (transaction.note || '').toLowerCase()
      ].join('|');
    }
    return [
      transaction.date, transaction.type, transaction.amount,
      transaction.category.toLowerCase(), transaction.account.toLowerCase(),
      (transaction.merchant || '').toLowerCase(), (transaction.note || '').toLowerCase(),
      (transaction.sub || '').toLowerCase()
    ].join('|');
  }

  function importedTransactionContributions(transaction) {
    if (transaction.type === 'transfer') {
      return [
        { name: transaction.fromAccount, delta: -(transaction.amount + (transaction.fee || 0)) },
        { name: transaction.toAccount, delta: transaction.amount }
      ];
    }
    return [{
      name: transaction.account,
      delta: transaction.type === 'income' ? transaction.amount : -transaction.amount
    }];
  }

  function buildImportSession(parsed, fileName) {
    const session = {
      fileName: fileName || 'CSV',
      totalRows: parsed.totalRows,
      transactions: parsed.transactions,
      skipped: parsed.skipped,
      accounts: new Map(),
      accountOrder: [],
      mapping: new Map(),
      groups: new Map(),
      groupOrder: [],
      saldoEdited: false
    };
    for (const transaction of parsed.transactions) {
      for (const contribution of importedTransactionContributions(transaction)) {
        let entry = session.accounts.get(contribution.name);
        if (!entry) {
          entry = { name: contribution.name, count: 0, income: 0, expense: 0, net: 0 };
          session.accounts.set(contribution.name, entry);
          session.accountOrder.push(contribution.name);
        }
        entry.count += 1;
        if (contribution.delta >= 0) entry.income += contribution.delta;
        else entry.expense += -contribution.delta;
        entry.net = entry.income - entry.expense;
      }
    }
    const newKeyByLower = new Map();
    for (const csvName of session.accountOrder) {
      const suggestion = suggestImportDestination(csvName);
      let destKey = suggestion.destKey;
      if (destKey.startsWith('new:')) {
        const lower = destKey.slice('new:'.length).toLowerCase();
        if (newKeyByLower.has(lower)) destKey = newKeyByLower.get(lower);
        else newKeyByLower.set(lower, destKey);
      }
      const destName = destKey.startsWith('existing:')
        ? destKey.slice('existing:'.length)
        : destKey.slice('new:'.length);
      const type = inferAccountType(csvName) || 'Bank';
      session.mapping.set(csvName, { destKey, destName, type });
      if (!session.groups.has(destKey)) {
        session.groups.set(destKey, { opening: 0, actual: 0, mode: 'opening', type });
      }
    }
    rebuildImportGroupOrder(session);
    return session;
  }

  // Sesi impor bisa sudah dibuang (mis. pengguna keluar dari layar impor).
  // Semua akses ke importSession wajib aman terhadap kondisi tersebut.
  function getImportSession() {
    return importSession || null;
  }

  function rebuildImportGroupOrder(session) {
    if (!session || !session.mapping) return;
    const order = [];
    const seen = new Set();
    for (const mapping of session.mapping.values()) {
      if (seen.has(mapping.destKey)) continue;
      seen.add(mapping.destKey);
      order.push(mapping.destKey);
    }
    session.groupOrder = order;
  }

  function importGroupDestName(destKey) {
    if (destKey.startsWith('existing:')) return destKey.slice('existing:'.length);
    if (destKey.startsWith('new:')) return destKey.slice('new:'.length);
    return destKey;
  }

  function importGroupCsvNames(destKey) {
    const names = [];
    const session = getImportSession();
    if (!session) return names;
    for (const [csvName, mapping] of session.mapping) {
      if (mapping.destKey === destKey) names.push(csvName);
    }
    return names;
  }

  // Jumlah transaksi CSV pada satu grup tujuan (sebelum deduplikat).
  function importGroupCsvCount(destKey) {
    const session = getImportSession();
    if (!session) return 0;
    return importGroupCsvNames(destKey).reduce((sum, csvName) => {
      const entry = session.accounts.get(csvName);
      return sum + (entry ? entry.count : 0);
    }, 0);
  }

  function importRemapName(name) {
    const session = getImportSession();
    const mapping = session ? session.mapping.get(name) : null;
    return mapping ? mapping.destName : name;
  }

  function importRecordAccountNames(record) {
    return record.type === 'transfer' ? [record.fromAccount, record.toAccount] : [record.account];
  }

  // Kunci transaksi tanpa sub kategori. Dipakai untuk mengenali baris lama yang
  // belum punya sub kategori (mis. hasil ekspor versi lama) saat CSV yang sama
  // diimpor ulang.
  function importedTransactionBaseKey(transaction) {
    if (transaction.type === 'transfer') return importedTransactionKey(transaction);
    return [
      transaction.date, transaction.type, transaction.amount,
      transaction.category.toLowerCase(), transaction.account.toLowerCase(),
      // Vendor kosong dan vendor yang diisi nama kategori dianggap sama, karena
      // ekspor CSV KasKu menulis merchant = kategori saat vendor aslinya kosong.
      ((transaction.merchant || transaction.category || '')).toLowerCase(),
      (transaction.note || '').toLowerCase()
    ].join('|');
  }

  function importBuildRecords() {
    const records = [];
    const duplicates = [];
    const repairs = [];
    const session = getImportSession();
    if (!session) return { records, duplicates, repairs };
    const seen = new Set(sampleTx.map(importedTransactionKey));
    // Transaksi lama yang cocok (tanpa melihat sub kategori). Jika CSV membawa
    // sub kategori sedangkan baris lama kosong, isi sub kategori baris lama
    // (repair) alih-alih menambah transaksi duplikat.
    const existingByBase = new Map();
    for (const tx of sampleTx) {
      if (tx.type === 'transfer') continue;
      const baseKey = importedTransactionBaseKey(tx);
      if (!existingByBase.has(baseKey)) existingByBase.set(baseKey, []);
      existingByBase.get(baseKey).push({ tx, used: false });
    }
    for (const transaction of session.transactions) {
      let mapped;
      if (transaction.type === 'transfer') {
        const fromAccount = importRemapName(transaction.fromAccount);
        const toAccount = importRemapName(transaction.toAccount);
        if (fromAccount.toLowerCase() === toAccount.toLowerCase()) continue;
        mapped = { ...transaction, account: `${fromAccount} → ${toAccount}`, fromAccount, toAccount };
      } else {
        mapped = { ...transaction, account: importRemapName(transaction.account) };
      }
      const key = importedTransactionKey(mapped);
      if (seen.has(key)) {
        duplicates.push(mapped);
        continue;
      }
      const candidates = mapped.type === 'transfer'
        ? null
        : existingByBase.get(importedTransactionBaseKey(mapped));
      const match = candidates && candidates.find(item => !item.used);
      if (match) {
        match.used = true;
        const incomingSub = String(mapped.sub || '').trim();
        const storedSub = String(match.tx.sub || '').trim();
        if (incomingSub && !storedSub) {
          repairs.push({ id: match.tx.id, sub: incomingSub, previousSub: storedSub });
        }
        duplicates.push(mapped);
        continue;
      }
      seen.add(key);
      records.push(mapped);
    }
    return { records, duplicates, repairs };
  }

  function importEffectiveAggregates() {
    const built = importBuildRecords();
    const keyByName = new Map();
    const session = getImportSession();
    if (!session) return { built, byGroup: new Map() };
    for (const mapping of session.mapping.values()) keyByName.set(mapping.destName, mapping.destKey);
    const byGroup = new Map();
    for (const record of built.records) {
      for (const contribution of importedTransactionContributions(record)) {
        const destKey = keyByName.get(contribution.name);
        if (!destKey) continue;
        if (!byGroup.has(destKey)) byGroup.set(destKey, { count: 0, income: 0, expense: 0, net: 0 });
        const aggregate = byGroup.get(destKey);
        aggregate.count += 1;
        if (contribution.delta >= 0) aggregate.income += contribution.delta;
        else aggregate.expense += -contribution.delta;
        aggregate.net = aggregate.income - aggregate.expense;
      }
    }
    return { built, byGroup };
  }

  function computeImportAggregates() {
    if (!importSession) {
      importAggCache = { built: { records: [], duplicates: [], repairs: [] }, byGroup: new Map() };
      return importAggCache;
    }
    importAggCache = importEffectiveAggregates();
    return importAggCache;
  }

  function importGroupAggregate(destKey) {
    const cache = importAggCache || computeImportAggregates();
    const aggregate = cache.byGroup.get(destKey) || { count: 0, income: 0, expense: 0, net: 0 };
    const safe = value => (Number.isFinite(Number(value)) ? Number(value) : 0);
    return {
      count: safe(aggregate.count),
      income: safe(aggregate.income),
      expense: safe(aggregate.expense),
      net: safe(aggregate.net)
    };
  }

  function importGroupBase(destKey) {
    if (!importSession || !destKey.startsWith('existing:')) return 0;
    const name = destKey.slice('existing:'.length);
    const account = accounts.find(item => item.name === name);
    return account ? Math.round(Number(account.balance) || 0) : 0;
  }

  // Saldo awal hasil hitung dari saldo yang diketik:
  //   saldo_awal = saldo_diketik - perubahan_csv
  // Untuk akun lama, selisih terhadap saldo di aplikasi disimpan sebagai
  // penyesuaian saldo, sehingga nilai yang ditampilkan = saldo aplikasi + selisih.
  function importGroupOpening(destKey) {
    const session = getImportSession();
    if (!session) return 0;
    const group = session.groups.get(destKey);
    const raw = Number(group && group.opening);
    const delta = Number.isFinite(raw) ? Math.round(raw) : 0;
    return importGroupBase(destKey) + delta;
  }

  // Nilai field "Saldo akun saat ini".
  // Default: perubahan CSV (akun baru) atau saldo di aplikasi + perubahan CSV (akun lama).
  function importGroupCurrent(destKey) {
    const session = getImportSession();
    if (!session) return 0;
    return importGroupOpening(destKey) + importGroupAggregate(destKey).net;
  }

  function importDestinationIssues() {
    const issues = [];
    const newNames = new Map();
    const session = getImportSession();
    if (!session) return issues;
    for (const [csvName, mapping] of session.mapping) {
      if (mapping.destKey.startsWith('new:')) {
        const name = mapping.destName.trim();
        if (!name) {
          issues.push(`"${csvName}": nama akun baru belum diisi.`);
          continue;
        }
        if (accounts.some(account => account.name.toLowerCase() === name.toLowerCase())) {
          issues.push(`"${csvName}": akun "${name}" sudah ada di aplikasi.`);
          continue;
        }
        const key = name.toLowerCase();
        if (newNames.has(key) && newNames.get(key) !== mapping.destKey) {
          issues.push(`Nama akun baru "${name}" dipakai untuk dua tujuan berbeda.`);
        }
        newNames.set(key, mapping.destKey);
      } else {
        const name = mapping.destKey.slice('existing:'.length);
        if (!accounts.some(account => account.name === name)) {
          issues.push(`"${csvName}": akun tujuan "${name}" tidak ditemukan.`);
        }
      }
    }
    return [...new Set(issues)];
  }

  function importGroupWarnings(destKey) {
    const warnings = [];
    const session = getImportSession();
    if (!session) return warnings;
    if (importGroupOpening(destKey) < 0) {
      warnings.push('Saldo awal terhitung negatif, periksa kembali saldo yang diisi. Import tetap bisa dilanjutkan.');
    }
    return warnings;
  }

  function importFileTotals() {
    let income = 0;
    let expense = 0;
    let transfers = 0;
    const session = getImportSession();
    if (!session) return { income, expense, transfers };
    for (const transaction of session.transactions) {
      if (transaction.type === 'income') income += transaction.amount;
      else if (transaction.type === 'expense') expense += transaction.amount;
      else transfers += 1;
    }
    return { income, expense, transfers };
  }

