  async function goToCreatePin() {
    const name = document.getElementById('inputName').value.trim();
    if (!name) { alert('Masukkan nama dulu ya'); return; }
    userName = name;
    try {
      await window.KasKuSecurity.saveProfile({ name: userName });
    } catch (error) {
      console.error('KasKu profile could not be saved', error);
      alert('Profil gagal disimpan. Coba lagi.');
      return;
    }
    tempPin = '';
    updatePinDots('pinDots', '');
    navigate('onboard-pin');
  }

  function pressPin(num) {
    if (tempPin.length >= 4) return;
    tempPin += num;
    updatePinDots('pinDots', tempPin);
    if (tempPin.length === 4) {
      setTimeout(() => {
        pin = tempPin;
        confirmPin = '';
        updatePinDots('pinDotsConfirm', '');
        navigate('onboard-confirm');
      }, 250);
    }
  }
  function deletePin() {
    tempPin = tempPin.slice(0, -1);
    updatePinDots('pinDots', tempPin);
  }

  async function pressConfirm(num) {
    if (confirmPin.length >= 4) return;
    confirmPin += num;
    updatePinDots('pinDotsConfirm', confirmPin);
    if (confirmPin.length === 4) {
      setTimeout(async () => {
        if (confirmPin === pin) {
          try {
            await window.KasKuSecurity.savePin(pin);
          } catch (error) {
            console.error('PIN secure storage failed', error);
            alert('Penyimpanan PIN aman gagal. Aplikasi tidak dapat melanjutkan.');
            return;
          }
          document.getElementById('userNameDisplay').textContent = userName;
          document.getElementById('settingsName').textContent = userName;
          historyStack = [];
          navigate('dashboard', false);
        } else {
          alert('PIN tidak sama. Coba lagi.');
          confirmPin = '';
          updatePinDots('pinDotsConfirm', '');
        }
      }, 250);
    }
  }
  function deleteConfirm() {
    confirmPin = confirmPin.slice(0, -1);
    updatePinDots('pinDotsConfirm', confirmPin);
  }

  function updatePinDots(containerId, value) {
    document.querySelectorAll('#' + containerId + ' .pin-dot').forEach((d, i) => {
      d.classList.toggle('filled', i < value.length);
    });
  }

  // Transaksi lama tanpa penanda dianggap bulanan agar data existing tidak hilang.
  function getTxPeriodMode(tx) {
    return tx && tx.periodMode === 'weekly' ? 'weekly' : 'monthly';
  }

  function isTxInActivePeriod(tx) {
    return getTxPeriodMode(tx) === paydayMode;
  }

  function getPeriodInfo(refDate) {
    const now = refDate || new Date();
    const makePayday = (year, month) => {
      const lastDay = new Date(year, month + 1, 0).getDate();
      return new Date(year, month, Math.min(payday, lastDay));
    };
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let anchor = makePayday(today.getFullYear(), today.getMonth());
    if (today < anchor) anchor = makePayday(today.getFullYear(), today.getMonth() - 1);
    if (paydayMode === 'weekly') {
      const daysSinceAnchor = Math.floor((today.getTime() - anchor.getTime()) / 86400000);
      const weekJump = Math.ceil(daysSinceAnchor / 7) * 7;
      anchor = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + weekJump);
    }
    const start = paydayMode === 'weekly'
      ? new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - 6)
      : anchor;
    const end = paydayMode === 'weekly'
      ? anchor
      : (() => {
          const nextStart = makePayday(start.getFullYear(), start.getMonth() + 1);
          return new Date(nextStart.getFullYear(), nextStart.getMonth(), nextStart.getDate() - 1);
        })();
    const sisaHari = Math.max(1, Math.floor((end.getTime() - today.getTime()) / 86400000) + 1);
    const startKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    const endKey = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    const sisaSaldo = accounts.reduce((sum, account) => sum + Number(account.balance || 0), 0);
    const periodTransactions = sampleTx.filter(tx => isTxInActivePeriod(tx) && tx.date >= startKey && tx.date <= endKey);
    const income = periodTransactions.filter(tx =>
      tx.type === 'income' && !tx.transferGroupId && !isOpeningBalanceTx(tx)
    ).reduce((sum, tx) => sum + tx.amount, 0);
    const expense = periodTransactions.filter(tx =>
      tx.type === 'expense' && !isOpeningBalanceTx(tx)
    ).reduce((sum, tx) => sum + tx.amount, 0);
    // Jatah per hari memakai saldo periode berjalan (bukan total saldo semua akun).
    const saldoPeriode = income - expense;
    const jatah = saldoPeriode > 0 ? Math.floor(saldoPeriode / sisaHari) : 0;
    return {
      start, end, startKey, endKey, sisaHari, jatah, sisaSaldo, saldoPeriode, income, expense,
      label: `${formatDate(start)} - ${formatDate(end)}`
    };
  }

  function formatDate(d) {
    const months = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
    return d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatRp(n) {
    const value = Math.round(Number(n) || 0);
    return `${value < 0 ? '-' : ''}Rp ${Math.abs(value).toLocaleString('id-ID')}`;
  }

  function formatCurrencyInput(input) {
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      input.value = 'Rp ';
      if (document.activeElement === input) input.setSelectionRange(3, 3);
      return;
    }

    const amount = Number(digits);
    const formatted = Number.isSafeInteger(amount) ? formatRp(amount) : `Rp ${digits}`;
    input.value = formatted;
    if (document.activeElement === input) {
      let position = 3;
      let seenDigits = 0;
      for (let index = 3; index < formatted.length; index += 1) {
        if (/\d/.test(formatted[index])) {
          seenDigits += 1;
          position = index + 1;
          if (digitsBeforeCaret > 0 && seenDigits >= digitsBeforeCaret) break;
        }
      }
      input.setSelectionRange(position, position);
    }
  }

  function formatBudgetAmountInput(input) {
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      input.value = '';
      if (document.activeElement === input) input.setSelectionRange(0, 0);
      return;
    }

    const amount = Number(digits);
    const formatted = Number.isSafeInteger(amount) ? amount.toLocaleString('id-ID') : digits;
    input.value = formatted;
    if (document.activeElement === input) {
      let position = 0;
      let seenDigits = 0;
      for (let index = 0; index < formatted.length; index += 1) {
        if (/\d/.test(formatted[index])) {
          seenDigits += 1;
          position = index + 1;
          if (digitsBeforeCaret > 0 && seenDigits >= digitsBeforeCaret) break;
        }
      }
      input.setSelectionRange(position, position);
    }
  }

  // Input nominal selain .amount-input: awalan "Rp" + format ribuan.
  function formatMoneyInput(input) {
    const digits = String(input.value || '').replace(/\D/g, '');
    if (!digits) {
      input.value = 'Rp ';
      return;
    }
    const amount = Number(digits);
    input.value = `Rp ${Number.isSafeInteger(amount) ? amount.toLocaleString('id-ID') : digits}`;
  }

  function formatBalanceInput(input) {
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;
    const digits = raw.replace(/\D/g, '');
    const negative = raw.trimStart().startsWith('-');
    const prefixLength = negative ? 4 : 3;
    if (!digits) {
      input.value = negative ? '-Rp ' : 'Rp ';
      if (document.activeElement === input) input.setSelectionRange(prefixLength, prefixLength);
      return;
    }

    const amount = Number(digits);
    const formattedAmount = Number.isSafeInteger(amount) ? amount.toLocaleString('id-ID') : digits;
    const formatted = `${negative ? '-' : ''}Rp ${formattedAmount}`;
    input.value = formatted;
    if (document.activeElement === input) {
      let position = prefixLength;
      let seenDigits = 0;
      for (let index = prefixLength; index < formatted.length; index += 1) {
        if (/\d/.test(formatted[index])) {
          seenDigits += 1;
          position = index + 1;
          if (seenDigits >= digitsBeforeCaret) break;
        }
      }
      input.setSelectionRange(position, position);
    }
  }

  document.addEventListener('input', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.matches('#editAccountCurrentBalance')) {
      formatBalanceInput(input);
      return;
    }
    if (input.matches('.amount-input, #transferAmount')) {
      formatCurrencyInput(input);
      return;
    }
    if (input.matches('#budgetAmountInput, #totalBudgetInput, #accountBalanceInput, #customAdminFee')) {
      formatMoneyInput(input);
      return;
    }
    if (input.matches('.import-amount-input')) {
      formatBudgetAmountInput(input);
      onImportAmountInput(input);
      return;
    }
    if (input.inputMode === 'numeric') {
      const digits = input.value.replace(/\D/g, '');
      if (input.value !== digits) input.value = digits;
    }
  });
  document.addEventListener('focusin', handleMoneyFocus);
  document.addEventListener('keydown', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || event.key !== 'Enter') return;
    if (!input.matches('.amount-input, #transferAmount, #customAdminFee, #budgetAmountInput, #totalBudgetInput, #editAccountCurrentBalance, #accountBalanceInput, #paydayInput, .import-amount-input')) return;
    event.preventDefault();
    input.blur();
    closeMoneyKeypad();
  });
  document.addEventListener('blur', event => {
    const input = event.target;
    if (input instanceof HTMLInputElement &&
      input.matches('#editAccountCurrentBalance') &&
      !input.value.replace(/\D/g, '')) {
      input.value = 'Rp 0';
      return;
    }
    if (input instanceof HTMLInputElement &&
      input.matches('.amount-input, #transferAmount') &&
      !input.value.replace(/\D/g, '')) {
      input.value = 'Rp 0';
    }
  }, true);

  function formatTransactionAmount(tx) {
    // Transfer tampilkan -amount saja; biaya admin sudah tercatat sebagai
    // transaksi pengeluaran terpisah (transferFee), jangan double-count di sini.
    if (tx.type === 'transfer') return formatRp(-tx.amount);
    return `${tx.type === 'income' ? '+' : '-'}${formatRp(Math.abs(Number(tx.amount) || 0))}`;
  }

  function transactionIconInfo(tx) {
    if (tx.type === 'transfer') return { icon: 'fa-exchange-alt', color: 'bg-indigo-100 text-indigo-600' };
    const definition = categoryDefinition(tx.type, tx.category);
    if (definition) return { icon: definition.icon, color: `${definition.color} text-white` };
    return tx.type === 'income'
      ? { icon: 'fa-wallet', color: 'bg-blue-500 text-white' }
      : { icon: 'fa-receipt', color: 'bg-slate-500 text-white' };
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

