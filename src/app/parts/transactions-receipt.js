  function renderTransactions(filter = '') {
    const q = filter.toLowerCase();
    const startInput = document.getElementById('filterTxStartDate');
    const endInput = document.getElementById('filterTxEndDate');
    const defaultPeriod = getPeriodInfo();
    const startDate = startInput?.value || defaultPeriod.startKey;
    const endDate = endInput?.value || defaultPeriod.endKey;
    syncDateRangeFields();
    const rangeError = document.getElementById('txDateRangeError');
    const rangeSummary = document.getElementById('txDateRangeSummary');
    const formatDate = value => new Date(`${value}T12:00:00`)
      .toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    rangeSummary.textContent = `${formatDate(startDate)} – ${formatDate(endDate)}`;
    if (startDate > endDate) {
      rangeError.textContent = 'Tanggal mulai harus sama atau lebih awal dari tanggal akhir.';
      rangeError.hidden = false;
      rangeError.classList.remove('hidden');
      document.getElementById('txList').innerHTML =
        '<p class="text-center text-slate-400 py-8">Periksa kembali rentang tanggal.</p>';
      return;
    }
    rangeError.hidden = true;
    rangeError.classList.add('hidden');
    const filtered = sampleTx.filter(tx =>
      isTxInActivePeriod(tx) && tx.type === txFilterType &&
      tx.date >= startDate &&
      tx.date <= endDate &&
      (!q ||
        String(tx.merchant || '').toLowerCase().includes(q) ||
        String(tx.category || '').toLowerCase().includes(q) ||
        String(tx.sub || '').toLowerCase().includes(q) ||
        String(tx.account || '').toLowerCase().includes(q))
    ).sort((a, b) =>
      b.date.localeCompare(a.date) ||
      String(b.time || '').localeCompare(String(a.time || '')) ||
      Number(b.id) - Number(a.id)
    );

    const months = new Map();
    filtered.forEach(tx => {
      const month = tx.date.slice(0, 7);
      if (!months.has(month)) months.set(month, new Map());
      const days = months.get(month);
      if (!days.has(tx.date)) days.set(tx.date, []);
      days.get(tx.date).push(tx);
    });

    const html = [...months.entries()].map(([month, days]) => {
      const monthLabel = new Date(`${month}-01T12:00:00`)
        .toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
      const dayGroups = [...days.entries()].map(([date, transactions]) => {
        const dayLabel = new Date(`${date}T12:00:00`)
          .toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
        const dayTotalText = sumDayTotal(transactions, txFilterType);
        const dayTotalClass = txFilterType === 'income' ? 'tx-day-total income' : (txFilterType === 'transfer' ? 'tx-day-total transfer' : 'tx-day-total expense');
        const cards = transactions.map(tx => {
          const icon = transactionIconInfo(tx);
          const isTransfer = tx.type === 'transfer';
          const amountColor = isTransfer ? 'text-indigo-500' :
            (tx.type === 'income' ? 'text-emerald-600' : 'text-red-500');
          return `
            <div class="card p-3 flex items-center gap-3 tx-item" onclick="openEdit(${Number(tx.id)})">
              <div class="w-10 h-10 rounded-xl ${icon.color} flex items-center justify-center">
                <i class="fas ${icon.icon}"></i>
              </div>
              <div class="flex-1 min-w-0">
                <p class="font-medium text-slate-800 text-sm truncate">${escapeHTML(tx.merchant || tx.category)}</p>
                <p class="text-xs text-slate-500 truncate">${escapeHTML(tx.category)}${tx.sub ? ' › ' + escapeHTML(tx.sub) : ''} • ${escapeHTML(tx.account)}</p>
                ${tx.note ? `<p class="text-xs text-slate-400 truncate">${escapeHTML(tx.note)}</p>` : ''}
              </div>
              <p class="font-semibold text-sm whitespace-nowrap ${amountColor}">
                ${formatTransactionAmount(tx)}
              </p>
            </div>`;
        }).join('');
        return `<div class="mb-3">
          <div class="tx-day-header mb-2">
            <h3 class="text-xs font-semibold text-slate-500 capitalize tx-day-label">${escapeHTML(dayLabel)}</h3>
            ${dayTotalText ? `<span class="${dayTotalClass}">${escapeHTML(dayTotalText)}</span>` : ''}
          </div>
          <div class="space-y-2">${cards}</div>
        </div>`;
      }).join('');
      return `<section class="mb-5">
        <h2 class="text-sm font-bold text-slate-800 mb-3 capitalize">${escapeHTML(monthLabel)}</h2>
        ${dayGroups}
      </section>`;
    }).join('');
    document.getElementById('txList').innerHTML = html ||
      '<p class="text-center text-slate-400 py-8">Tidak ada transaksi</p>';
  }

  function parseReceiptText(text) {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const dateLine = lines.find(line => /\b(?:\d{1,2}[/-]\d{1,2}[/-]20\d{2}|20\d{2}[/-]\d{1,2}[/-]\d{1,2})\b/.test(line));
    const dateMatch = dateLine?.match(/\b(20\d{2})[/-](\d{1,2})[/-](\d{1,2})\b|\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
    let date = '';
    if (dateMatch) {
      const year = Number(dateMatch[1] || dateMatch[6]);
      const month = Number(dateMatch[2] || dateMatch[5]);
      const day = Number(dateMatch[3] || dateMatch[4]);
      const parsed = new Date(year, month - 1, day);
      if (parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day) {
        date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }

    // Baris yang memuat identitas pajak, kontak, atau kode bukan sumber nominal.
    const ignoreLine = /\b(?:npwp|npup|nop|nib|siup|telp|tel|telepon|phone|kasir|cashier|barcode|member|kode)\b/i;
    // Baris tanggal/jam (mis. "11-11-2026 22:37") bukan sumber nominal.
    const dateTimeLine = /\b\d{1,4}[-/]\d{1,2}[-/]\d{1,4}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b/;

    const amountFromLine = line => {
      // Nomor telepon (mis. 081294664857) dan deret angka panjang tanpa pemisah ribuan
      // bukan nominal, jadi harus dibuang agar tidak terbaca sebagai total.
      const cleaned = line.replace(/\b0\d{8,}\b/g, ' ');
      let best = 0;
      for (const match of cleaned.matchAll(/(?:rp\.?\s*)?(\d[\d.,]{2,})/gi)) {
        const raw = match[1];
        const digits = raw.replace(/\D/g, '');
        if (digits.length > 9) continue;
        if (!/[.,]/.test(raw) && digits.length > 6) continue;
        const amount = Number(digits);
        if (Number.isSafeInteger(amount) && amount > best) best = amount;
      }
      return best;
    };

    const amountLines = lines.filter(line =>
      !ignoreLine.test(line) && !dateTimeLine.test(line) && !/\b0\d{8,}\b/.test(line));
    const totalLines = amountLines.filter(line => /\b(grand\s*total|total|jumlah|tagihan|amount)\b/i.test(line));
    const totalAmount = [...totalLines].reverse().map(amountFromLine).find(amount => amount > 0) || 0;
    const largestAmount = amountLines.map(amountFromLine).filter(amount => amount > 0)
      .sort((a, b) => b - a)[0] || 0;
    const merchantLine = lines.find(line => {
      if (ignoreLine.test(line) || dateTimeLine.test(line)) return false;
      if (/\b(grand\s*total|total|jumlah|tagihan|amount|receipt|struk)\b/i.test(line)) return false;
      return line.replace(/[^a-zA-Z]/g, '').length >= 4;
    });
    const merchant = (merchantLine || '')
      .replace(/\b0\d{8,}\b/g, ' ')
      .replace(/[^A-Za-z0-9&.\-' ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    return { amount: totalAmount || largestAmount, date, merchant };
  }

  function resetReceiptScan() {
    receiptScanToken += 1;
    receiptDraft = null;
    const status = document.getElementById('receiptScanStatus');
    if (status) status.textContent = 'Struk tidak dikirim ke layanan luar.';
    const preview = document.getElementById('receiptPreview');
    if (preview) {
      preview.removeAttribute('src');
      preview.hidden = true;
      preview.classList.add('hidden');
    }
    const placeholder = document.getElementById('receiptPlaceholder');
    if (placeholder) placeholder.hidden = false;
    const recognizedText = document.getElementById('receiptOcrText');
    if (recognizedText) {
      recognizedText.textContent = '';
      recognizedText.hidden = true;
      recognizedText.classList.add('hidden');
    }
    const useButton = document.getElementById('useReceiptScanButton');
    if (useButton) {
      useButton.hidden = true;
      useButton.classList.add('hidden');
    }
  }

  async function captureReceipt(source) {
    const token = ++receiptScanToken;
    const status = document.getElementById('receiptScanStatus');
    status.textContent = 'Membuka kamera atau galeri...';
    try {
      const result = await window.KasKuReceiptScanner.scan(source);
      if (token !== receiptScanToken) return;
      if (!result) {
        status.textContent = 'Tidak ada foto yang dipilih.';
        return;
      }
      receiptDraft = { ...result, ...parseReceiptText(result.text || '') };

      const preview = document.getElementById('receiptPreview');
      preview.src = result.webPath;
      preview.classList.remove('hidden');
      preview.hidden = false;
      document.getElementById('receiptPlaceholder').hidden = true;

      const recognizedText = document.getElementById('receiptOcrText');
      recognizedText.textContent = result.text || 'Tidak ada teks yang terbaca pada foto ini.';
      recognizedText.classList.remove('hidden');
      recognizedText.hidden = false;
      document.getElementById('useReceiptScanButton').classList.remove('hidden');
      document.getElementById('useReceiptScanButton').hidden = false;

      if (result.text) {
        status.textContent = receiptDraft.amount
          ? 'Teks terbaca. Periksa kembali nominal, tanggal, dan merchant sebelum menyimpan.'
          : 'Teks terbaca, tetapi nominal belum ditemukan. Silakan periksa dan isi manual.';
      } else {
        status.textContent = 'Foto siap. OCR tersedia di Android; lanjutkan dengan input manual di perangkat ini.';
      }
    } catch (error) {
      if (token !== receiptScanToken) return;
      const message = String(error?.message || error);
      if (/cancel/i.test(message)) {
        status.textContent = 'Pemilihan foto dibatalkan.';
        return;
      }
      console.error('KasKu receipt scan failed', error);
      status.textContent = `Gagal memindai struk: ${message}`;
    }
  }

  function useReceiptScan() {
    const draft = receiptDraft;
    if (!draft) {
      alert('Ambil foto atau pilih gambar struk terlebih dahulu.');
      return;
    }
    navigate('add');
    document.getElementById('amountInput').value = draft.amount
      ? formatRp(draft.amount)
      : 'Rp 0';
    document.getElementById('txDate').value = draft.date || document.getElementById('txDate').value;
    document.getElementById('txMerchant').value = draft.merchant;
  }

