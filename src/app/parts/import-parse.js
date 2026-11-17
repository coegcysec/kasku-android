  function importedDate(value) {
    const input = value.trim();
    const iso = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const us = input.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const parts = iso
      ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
      : us ? [Number(us[3]), Number(us[1]), Number(us[2])] : null;
    if (!parts) throw new Error(`Tanggal "${input}" tidak dikenali.`);
    const [year, month, day] = parts;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      throw new Error(`Tanggal "${input}" tidak valid.`);
    }
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const LAST_IMPORT_KEY = 'kasku.last-import.v1';
  let importSession = null;
  let lastImportSnapshot = null;
  let importAggCache = null;

  // Transaksi "Saldo awal" tidak boleh dihitung sebagai pemasukan/pengeluaran di laporan.
  function isOpeningBalanceTx(transaction) {
    return Boolean(transaction) &&
      (transaction.openingBalance === true ||
        transaction.category === 'Saldo awal' ||
        transaction.category === 'Penyesuaian saldo');
  }

  function todayISODate() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  function addDaysISO(iso, days) {
    const [year, month, day] = String(iso).split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + days));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }

  function formatImportSignedRp(value) {
    const amount = Math.round(Number(value) || 0);
    return `${amount > 0 ? '+' : amount < 0 ? '-' : ''}Rp ${Math.abs(amount).toLocaleString('id-ID')}`;
  }

  function importFormatAmount(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '';
    // Nol harus tampil sebagai "0", bukan kosong. Field kosong dibaca sebagai
    // "pakai nilai default" oleh onImportAmountInput, sehingga saldo 0 yang
    // ditimpa saat fokus berpindah akan kembali ke saldo semula.
    return Math.round(amount).toLocaleString('id-ID');
  }

  function parseImportAmount(value) {
    const digits = String(value ?? '').replace(/\D/g, '');
    if (!digits) return 0;
    const amount = Number(digits);
    return Number.isSafeInteger(amount) ? amount : 0;
  }

  function normalizeAccountKey(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function levenshteinDistance(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let row = 1; row <= a.length; row += 1) {
      const current = [row];
      for (let column = 1; column <= b.length; column += 1) {
        const cost = a[row - 1] === b[column - 1] ? 0 : 1;
        current[column] = Math.min(
          previous[column] + 1,
          current[column - 1] + 1,
          previous[column - 1] + cost
        );
      }
      previous = current;
    }
    return previous[b.length];
  }

  function accountNameSimilarity(left, right) {
    const a = normalizeAccountKey(left);
    const b = normalizeAccountKey(right);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.includes(b) || b.includes(a)) return 0.85;
    return 1 - levenshteinDistance(a, b) / Math.max(a.length, b.length);
  }

  function suggestImportDestination(name) {
    let best = null;
    for (const account of accounts) {
      const score = accountNameSimilarity(name, account.name);
      if (!best || score > best.score) best = { name: account.name, score };
    }
    if (best && best.score >= 0.6) return { destKey: `existing:${best.name}`, destName: best.name };
    return { destKey: `new:${name}`, destName: name };
  }

  const importBrandNames = {
    seabank: 'SeaBank', bca: 'BCA', bcadigital: 'BCA Digital', bni: 'BNI', bri: 'BRI',
    mandiri: 'Mandiri', cimb: 'CIMB Niaga', permata: 'Permata', danamon: 'Danamon',
    maybank: 'Maybank', hsbc: 'HSBC', jago: 'Bank Jago', krom: 'Krom Bank', jenius: 'Jenius',
    blu: 'blu', neobank: 'Neo Bank', neo: 'Neo Bank', allobank: 'Allo Bank', superbank: 'Superbank',
    shopeepay: 'ShopeePay', gopay: 'GoPay', ovo: 'OVO', dana: 'DANA', linkaja: 'LinkAja',
    jaklingko: 'JakLingko', flazz: 'Flazz', tapcash: 'TapCash', brizzi: 'Brizzi',
    mandiriecash: 'Mandiri e-Cash', mandiriemoney: 'Mandiri e-Money',
    bibit: 'Bibit', stockbit: 'Stockbit', ajaib: 'Ajaib', pluang: 'Pluang'
  };

  function detectBrandLabel(name) {
    const key = normalizeAccountKey(name);
    for (const brand of Object.keys(importBrandNames)) {
      if (brand === 'dana' && key.includes('danamon')) continue;
      if (brand === 'bca' && key.includes('bcadigital')) continue;
      if (key.includes(brand)) return importBrandNames[brand];
    }
    return null;
  }

  // Parser tidak melempar error; baris bermasalah dikumpulkan agar bisa ditampilkan.
  function parseImportedCsv(text) {
    const result = { transactions: [], skipped: [], totalRows: 0, error: null };
    let rows;
    try {
      rows = parseDelimitedCsv(text);
    } catch (error) {
      result.error = error.message;
      return result;
    }
    if (rows.length < 2) {
      result.error = 'CSV tidak memiliki baris transaksi.';
      return result;
    }
    result.totalRows = rows.length - 1;
    const headers = rows[0].map(value => value.trim().replace(/^\uFEFF/, '').toLowerCase());
    const findColumn = (...names) => headers.findIndex(header => names.includes(header));
    const columns = {
      date: findColumn('date', 'tanggal'),
      flow: findColumn('flow', 'type', 'jenis'),
      merchant: findColumn('vendor', 'merchant'),
      note: findColumn('description', 'catatan', 'note'),
      account: findColumn('financial account', 'account', 'akun'),
      amount: findColumn('amount', 'nominal'),
      category: findColumn('category', 'kategori'),
      sub: findColumn('sub-category', 'subcategory', 'sub kategori', 'sub category', 'sub_category'),
      fromAccount: findColumn('from account', 'from_account', 'source account', 'akun asal'),
      toAccount: findColumn('to account', 'to_account', 'destination account', 'akun tujuan'),
      fee: findColumn('fee', 'biaya', 'biaya transfer')
    };
    const missing = ['date', 'flow', 'amount'].filter(name => columns[name] < 0);
    if (missing.length) {
      result.error = `CSV tidak memiliki kolom yang diperlukan: ${missing.join(', ')}.`;
      return result;
    }
    rows.slice(1).forEach((cells, index) => {
      const line = index + 2;
      const value = column => column < 0 ? '' : (cells[column] || '').trim();
      try {
        const flow = value(columns.flow).toLowerCase();
        const type = ['cr', 'credit', 'income', 'pemasukan'].includes(flow)
          ? 'income'
          : ['db', 'debit', 'expense', 'pengeluaran'].includes(flow) ? 'expense'
            : ['tf', 'tr', 'transfer', 'transferencia'].includes(flow) ? 'transfer' : null;
        if (!type) throw new Error(`jenis aliran "${value(columns.flow) || 'kosong'}" tidak dikenali`);
        const amountRaw = value(columns.amount);
        const amountDigits = amountRaw.replace(/[^\d]/g, '');
        const amount = Number(amountDigits || 0);
        // Nominal kosong atau "0" diterima (dibaca 0); teks tanpa angka tetap ditolak.
        if ((amountRaw && !amountDigits) || !Number.isSafeInteger(amount)) {
          throw new Error(`nominal "${amountRaw || 'kosong'}" tidak valid`);
        }
        const date = importedDate(value(columns.date));
        const account = value(columns.account);
        const route = account.match(/^(.+?)\s*(?:→|->|=>)\s*(.+)$/);
        const fromAccount = value(columns.fromAccount) || route?.[1]?.trim() || (type === 'transfer' ? account : '');
        const toAccount = value(columns.toAccount) || route?.[2]?.trim() || '';
        const feeDigits = value(columns.fee).replace(/[^\d]/g, '');
        const fee = feeDigits ? Number(feeDigits) : 0;
        const category = value(columns.category) || (type === 'transfer' ? 'Transfer' : '');
        if (type === 'transfer') {
          if (!fromAccount || !toAccount) throw new Error('akun asal/tujuan transfer tidak lengkap');
          if (fromAccount.toLowerCase() === toAccount.toLowerCase()) throw new Error('akun asal dan tujuan transfer sama');
          if (!Number.isSafeInteger(fee)) throw new Error('biaya transfer tidak valid');
        } else {
          if (!account) throw new Error('nama akun kosong');
          if (!category) throw new Error('kategori kosong');
        }
        result.transactions.push({
          type,
          amount,
          date,
          merchant: value(columns.merchant) === '-' ? '' : value(columns.merchant),
          category,
          sub: value(columns.sub),
          account: type === 'transfer' ? `${fromAccount} → ${toAccount}` : account,
          ...(type === 'transfer' ? { fromAccount, toAccount, fee } : {}),
          note: value(columns.note),
          time: '00:00'
        });
      } catch (error) {
        result.skipped.push({ line, reason: error.message });
      }
    });
    return result;
  }

