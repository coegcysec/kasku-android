  // ==================== KEYPAD NOMINAL (KOMPONEN BERSAMA) ====================
  const moneyKeypadState = {
    root: null,
    input: null,
    holdTimer: null,
    longFired: false,
    ready: false,
    // Model nilai per input: digit terbaru langsung ditulis di sini pada setiap
    // ketukan keypad, tidak menunggu blur atau tombol "Selesai".
    values: new WeakMap(),
    // Waktu tap yang membuka keypad. Dipakai untuk mengenali click "bayangan"
    // dari tap yang sama setelah bottom sheet bergeser karena keypad muncul.
    tapOpenedAt: 0
  };

  const MONEY_MAX_DIGITS = 13;

  function moneyKeypadRoot() {
    if (!moneyKeypadState.root) moneyKeypadState.root = document.getElementById('moneyKeypad');
    return moneyKeypadState.root;
  }

  function moneyKeypadDigits(input) {
    return String((input && input.value) || '').replace(/\D/g, '');
  }

  function moneyKeypadMaxDigits(input) {
    const custom = Number(input && input.dataset.moneyMax);
    return Number.isInteger(custom) && custom > 0 ? custom : MONEY_MAX_DIGITS;
  }

  function moneyKeypadHaptic(pattern = 10) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (error) {
      logAppError('KasKu keypad haptic failed', error);
    }
  }

  // Tulis digit mentah lalu biarkan formatter input yang sudah ada merapikan
  // tampilan (Rp + ribuan), sehingga logika penyimpanan tidak berubah.
  function moneyKeypadSetDigits(input, digits) {
    if (!input) return;
    const max = moneyKeypadMaxDigits(input);
    let next = String(digits || '').replace(/\D/g, '');
    if (next.length > max) next = next.slice(0, max);
    const negative = String(input.value || '').trimStart().startsWith('-');
    moneyKeypadState.values.set(input, next);
    input.value = (negative ? '-' : '') + next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // Digit terbaru dari model/DOM (model diutamakan selama masih sinkron).
  function moneyInputDigits(input) {
    if (!(input instanceof HTMLInputElement)) return '';
    const domDigits = moneyKeypadDigits(input);
    const staged = moneyKeypadState.values.get(input);
    // Nilai DOM bisa diubah di luar keypad (mis. form direset): DOM menang.
    const digits = staged !== undefined && staged === domDigits ? staged : domDigits;
    const normalized = digits.slice(0, moneyKeypadMaxDigits(input));
    moneyKeypadState.values.set(input, normalized);
    return normalized;
  }

  // Commit sinkron: pastikan model & tampilan memakai digit terbaru sebelum
  // handler Simpan membaca nominal. Aman dipanggil kapan pun (termasuk saat
  // keypad masih terbuka).
  function moneyInputCommit(input) {
    const digits = moneyInputDigits(input);
    if (!(input instanceof HTMLInputElement)) return digits;
    if (moneyKeypadDigits(input) !== digits) {
      const negative = String(input.value || '').trimStart().startsWith('-');
      input.value = (negative ? '-' : '') + digits;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return digits;
  }

  function moneyInputSetDigits(input, digits) {
    if (!(input instanceof HTMLInputElement)) return;
    const normalized = String(digits ?? '').replace(/\D/g, '').slice(0, moneyKeypadMaxDigits(input));
    moneyKeypadState.values.set(input, normalized);
    input.value = normalized;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // API bersama untuk handler Simpan (budget total, kategori, sub kategori).
  window.KasKuMoneyInput = {
    commit: input => moneyInputCommit(input),
    amount: input => Number(moneyInputCommit(input)) || 0,
    setAmount: (input, amount) => moneyInputSetDigits(
      input,
      String(Math.round(Number(amount) || 0) || '')
    ),
    clear: input => moneyInputSetDigits(input, '')
  };

  function moneyKeypadAppend(input, addition) {
    if (!input) return;
    let digits = moneyKeypadDigits(input);
    if (!digits || digits === '0') digits = '';
    // Angka 0 harus bisa diketik langsung. Sebelumnya menekan "0" pada kolom
    // kosong/0 diabaikan, sehingga saldo negatif yang dikosongkan saat keypad
    // dibuka tidak bisa dijadikan 0 dan nilainya "lompat" kembali ke default.
    // "000" pada kolom kosong cukup ditulis sebagai satu "0".
    if (!digits && addition === '000') addition = '0';
    const candidate = digits + addition;
    if (candidate.length > moneyKeypadMaxDigits(input)) {
      moneyKeypadHaptic(25);
      return;
    }
    moneyKeypadSetDigits(input, candidate);
    moneyKeypadHaptic();
  }

  function moneyKeypadBackspace(input) {
    if (!input) return;
    const digits = moneyKeypadDigits(input);
    if (!digits) {
      moneyKeypadHaptic();
      return;
    }
    moneyKeypadSetDigits(input, digits.slice(0, -1));
    moneyKeypadHaptic();
  }

  function moneyKeypadSyncOffset() {
    const root = moneyKeypadRoot();
    const app = document.getElementById('app');
    if (!root || !app) return;
    const height = root.hidden ? 0 : Math.ceil(root.getBoundingClientRect().height);
    app.style.setProperty('--kasku-keypad-offset', `${height}px`);
  }

  // Garis kursor berkedip di ujung nominal aktif (P2.1), seperti kolom teks biasa.
  const nominalCaretState = { el: null, input: null, canvas: null, frame: null };

  function nominalCaretSync() {
    const input = nominalCaretState.input;
    const el = nominalCaretState.el;
    if (!input || !el || !input.isConnected || !el.parentElement) return;
    const style = getComputedStyle(input);
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    const contentWidth = Math.max(0, input.offsetWidth - paddingLeft - paddingRight);
    if (!nominalCaretState.canvas) nominalCaretState.canvas = document.createElement('canvas');
    const context = nominalCaretState.canvas.getContext('2d');
    let textWidth = 0;
    if (context) {
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      textWidth = Math.min(contentWidth, context.measureText(String(input.value || '')).width);
    }
    // Ikuti perataan teks yang berlaku agar kursor menempel di belakang digit
    // terakhir (bukan di tepi kanan field). Perataan angka sendiri tidak diubah.
    const align = style.textAlign;
    let textStart = paddingLeft;
    if (align === 'right' || align === 'end') {
      textStart = paddingLeft + contentWidth - textWidth;
    } else if (align === 'center') {
      textStart = paddingLeft + Math.max(0, (contentWidth - textWidth) / 2);
    }
    const fontSize = parseFloat(style.fontSize) || 20;
    const height = Math.max(20, Math.min(input.offsetHeight - 14, fontSize * 1.1));
    el.style.left = `${input.offsetLeft + textStart + textWidth + 2}px`;
    el.style.top = `${input.offsetTop + (input.offsetHeight - height) / 2}px`;
    el.style.height = `${height}px`;
  }

  function scheduleNominalCaretSync() {
    nominalCaretSync();
    if (nominalCaretState.frame !== null) cancelAnimationFrame(nominalCaretState.frame);
    nominalCaretState.frame = requestAnimationFrame(() => {
      nominalCaretState.frame = null;
      nominalCaretSync();
    });
  }

  function hideNominalCaret() {
    const input = nominalCaretState.input;
    if (input) input.removeEventListener('input', scheduleNominalCaretSync);
    nominalCaretState.input = null;
    if (nominalCaretState.frame !== null) {
      cancelAnimationFrame(nominalCaretState.frame);
      nominalCaretState.frame = null;
    }
    const el = nominalCaretState.el;
    if (el && el.parentElement) el.parentElement.removeChild(el);
  }

  function showNominalCaret(input) {
    hideNominalCaret();
    const parent = input.parentElement;
    if (!parent) return;
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    if (!nominalCaretState.el) {
      const el = document.createElement('span');
      el.className = 'nominal-caret';
      el.setAttribute('aria-hidden', 'true');
      nominalCaretState.el = el;
    }
    parent.appendChild(nominalCaretState.el);
    nominalCaretState.input = input;
    input.addEventListener('input', scheduleNominalCaretSync);
    scheduleNominalCaretSync();
  }

  function openMoneyKeypad(input) {
    const root = moneyKeypadRoot();
    if (!root || !input) return;
    // Nilai default negatif (mis. akun baru dengan riwayat CSV negatif) tidak bisa
    // diketik dengan keypad angka positif: kosongkan agar user mengetik dari awal.
    // Nilai kosong tetap berarti nilai default, jadi data tidak berubah.
    if (input instanceof HTMLInputElement && input.matches('.import-amount-input') &&
      String(input.value || '').trim().startsWith('-')) {
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    moneyKeypadState.values.set(input, moneyKeypadDigits(input));
    moneyKeypadState.input = input;
    input.classList.add('kasku-nominal-aktif');
    showNominalCaret(input);
    root.hidden = false;
    document.getElementById('app')?.classList.add('keypad-open');
    moneyKeypadSyncOffset();
    requestAnimationFrame(() => {
      moneyKeypadSyncOffset();
      // Geser daftar HANYA bila field tertutup keypad / di luar layar.
      // Selalu memanggil scrollIntoView({block:'center'}) membuat daftar panjang
      // "loncat" setiap kali field disentuh walaupun field sudah terlihat.
      const root = moneyKeypadRoot();
      const keypadTop = root && !root.hidden
        ? root.getBoundingClientRect().top : window.innerHeight;
      const rect = input.getBoundingClientRect();
      if (rect.top >= 0 && rect.bottom <= keypadTop - 8) return;
      try {
        input.scrollIntoView({ block: 'center', inline: 'nearest' });
      } catch (error) {
        /* scrollIntoView tidak didukung -> biarkan posisi layar tetap. */
      }
    });
  }

  function closeMoneyKeypad() {
    const root = moneyKeypadRoot();
    if (!root) return;
    if (moneyKeypadState.holdTimer) {
      clearTimeout(moneyKeypadState.holdTimer);
      moneyKeypadState.holdTimer = null;
    }
    // Lepas fokus agar tombol Back yang menutup keypad tidak membuat input
    // tetap difokus; tanpa ini tap berikutnya pada input yang sama tidak
    // memicu focusin dan keypad tidak muncul kembali.
    moneyKeypadState.input?.blur();
    moneyKeypadState.input?.classList.remove('kasku-nominal-aktif');
    hideNominalCaret();
    root.hidden = true;
    moneyKeypadState.input = null;
    moneyKeypadState.longFired = false;
    const app = document.getElementById('app');
    app?.classList.remove('keypad-open');
    app?.style.removeProperty('--kasku-keypad-offset');
  }

  function isMoneyKeypadOpen() {
    const root = moneyKeypadRoot();
    return Boolean(root && !root.hidden);
  }

  function moneyKeypadDone() {
    const input = moneyKeypadState.input;
    const digits = moneyInputCommit(input);
    closeMoneyKeypad();
    if (!input) return;
    input.blur();
  }

  function moneyKeypadHandleKey(key) {
    const input = moneyKeypadState.input;
    if (!input) return;
    if (key === 'del') {
      moneyKeypadBackspace(input);
      return;
    }
    if (key === 'done') {
      moneyKeypadDone();
      return;
    }
    moneyKeypadAppend(input, key);
  }

  function initMoneyKeypad() {
    const root = moneyKeypadRoot();
    if (!root || moneyKeypadState.ready) return;
    moneyKeypadState.ready = true;

    // Mencegah tombol keypad merebut fokus dari input nominal.
    root.addEventListener('mousedown', event => event.preventDefault());
    root.addEventListener('contextmenu', event => event.preventDefault());

    root.addEventListener('click', event => {
      const button = event.target.closest('.money-key');
      if (!button || !root.contains(button)) return;
      const key = button.dataset.key;
      if (!key) return;
      if (key === 'del' && moneyKeypadState.longFired) {
        moneyKeypadState.longFired = false;
        return;
      }
      moneyKeypadHandleKey(key);
    });

    const deleteButton = root.querySelector('.money-key[data-key="del"]');
    if (deleteButton) {
      deleteButton.addEventListener('pointerdown', () => {
        moneyKeypadState.longFired = false;
        if (moneyKeypadState.holdTimer) clearTimeout(moneyKeypadState.holdTimer);
        moneyKeypadState.holdTimer = setTimeout(() => {
          moneyKeypadState.holdTimer = null;
          moneyKeypadState.longFired = true;
          moneyKeypadSetDigits(moneyKeypadState.input, '');
          moneyKeypadHaptic(20);
        }, 600);
      });
      const release = () => {
        if (moneyKeypadState.holdTimer) {
          clearTimeout(moneyKeypadState.holdTimer);
          moneyKeypadState.holdTimer = null;
        }
      };
      deleteButton.addEventListener('pointerup', release);
      deleteButton.addEventListener('pointercancel', release);
      deleteButton.addEventListener('pointerleave', release);
    }
  }

  function handleMoneyFocus(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.closest('#moneyKeypad')) {
      // Fokus masuk ke keypad: kembalikan fokus ke input nominal.
      if (moneyKeypadState.input && document.activeElement !== moneyKeypadState.input) {
        moneyKeypadState.input.focus();
      }
      return;
    }
    if (target instanceof HTMLInputElement && target.hasAttribute('data-money-input')) {
      initMoneyKeypad();
      openMoneyKeypad(target);
      return;
    }
    // Jangan tutup keypad saat fokus pindah ke tombol/chip (bukan kolom teks).
    // Di Android, focusin terjadi sebelum click: menutup keypad di sini menghapus
    // padding keypad, tombol Simpan bergeser, lalu click mendarat di backdrop
    // sehingga nilai tidak tersimpan. Keypad ditutup setelah click (lihat listener
    // 'click' di bawah) agar aksi tombol/chip tetap tereksekusi.
    const isTextField = target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target.isContentEditable === true;
    if (isTextField && isMoneyKeypadOpen()) closeMoneyKeypad();
  }

  // Tap pada kolom nominal: catat waktunya. Saat keypad muncul, bottom sheet
  // ikut bergeser sehingga click dari tap yang sama bisa mendarat di backdrop.
  // Click itu bukan tap luar dan tidak boleh menutup keypad/modal.
  document.addEventListener('pointerdown', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest('[data-money-input]') && !isMoneyKeypadOpen()) {
      moneyKeypadState.tapOpenedAt = Date.now();
    }
  }, true);

  // Tutup keypad setelah click selesai, bukan saat focusin. Capture dipakai agar
  // keypad tetap tertutup walau handler tombol memanggil stopPropagation, tanpa
  // membatalkan click yang sudah ditujukan ke tombol tersebut.
  document.addEventListener('click', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    // Click bayangan dari tap pembuka keypad (lihat listener pointerdown).
    // Hanya dalam jeda singkat setelah keypad dibuka, dan hanya bila click tidak
    // mendarat di kolom nominal itu sendiri.
    if (moneyKeypadState.tapOpenedAt && Date.now() - moneyKeypadState.tapOpenedAt < 1000) {
      moneyKeypadState.tapOpenedAt = 0;
      if (!target.closest('[data-money-input]')) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    if (!isMoneyKeypadOpen()) return;
    if (target.closest('#moneyKeypad')) return;
    if (target.closest('[data-money-input]')) return;
    // Tap pada label input nominal akan memfokuskan input (keypad dibuka);
    // jangan langsung ditutup lagi.
    const label = target.closest('label[for]');
    if (label) {
      const control = document.getElementById(label.getAttribute('for'));
      if (control && control.hasAttribute('data-money-input')) return;
    }
    closeMoneyKeypad();
  }, true);

