  async function initBiometric() {
    try {
      const adapter = window.KasKuBiometric;
      const saved = await window.KasKuStore.getSetting(BIOMETRIC_KEY);
      biometricEnabled = saved === true;
      if (!adapter) {
        biometricAvailable = false;
        biometricEnabled = false;
      } else {
        const status = await adapter.check();
        biometricAvailable = Boolean(status.isAvailable);
        if (biometricEnabled && !biometricAvailable) {
          biometricEnabled = false;
          await window.KasKuStore.setSetting(BIOMETRIC_KEY, false);
        }
      }
    } catch (error) {
      logAppError('KasKu biometric initialization failed', error);
      biometricAvailable = false;
    }
    refreshBiometricState();
  }

  function refreshBiometricState() {
    const unlockButton = document.getElementById('appLockBiometric');
    if (unlockButton) {
      const unlockAvailable = biometricEnabled && biometricAvailable;
      unlockButton.hidden = false;
      unlockButton.disabled = !unlockAvailable;
      unlockButton.setAttribute('aria-hidden', unlockAvailable ? 'false' : 'true');
      unlockButton.classList.toggle('app-lock-key-biometric-off', !unlockAvailable);
    }
    const toggle = document.getElementById('biometricToggle');
    const thumb = document.getElementById('biometricThumb');
    const status = document.getElementById('biometricAvailability');
    if (toggle) {
      toggle.setAttribute('aria-checked', biometricEnabled ? 'true' : 'false');
      toggle.classList.toggle('bg-primary-600', biometricEnabled);
      toggle.classList.toggle('bg-slate-300', !biometricEnabled);
      toggle.disabled = !biometricAvailable && !biometricEnabled;
      toggle.setAttribute('aria-disabled', toggle.disabled ? 'true' : 'false');
    }
    if (thumb) thumb.classList.toggle('translate-x-5', biometricEnabled);
    if (status) {
      if (!biometricAvailable) {
        status.textContent = isAndroidApp()
          ? 'Tidak tersedia di perangkat ini'
          : 'Tidak tersedia di browser ini';
      } else {
        status.textContent = biometricEnabled
          ? 'Aktif — buka dengan sidik jari / wajah'
          : 'Nonaktif — tap untuk mengaktifkan';
      }
    }
  }

  async function toggleBiometricUnlock() {
    const adapter = window.KasKuBiometric;
    if (!adapter) return;
    if (!biometricEnabled) {
      if (!await window.KasKuSecurity.hasStoredPin()) {
        alert('Aktifkan PIN terlebih dahulu sebelum mengaktifkan biometrik.');
        return;
      }
      if (!biometricAvailable) {
        const status = await adapter.check();
        biometricAvailable = Boolean(status.isAvailable);
        if (!biometricAvailable) {
          alert('Biometrik belum tersedia atau belum terdaftar di perangkat ini.');
          refreshBiometricState();
          return;
        }
      }
      const result = await adapter.authenticate({
        reason: 'Aktifkan buka KasKu dengan biometrik',
        cancelTitle: 'Batal',
        allowDeviceCredential: false
      });
      if (!result.ok) {
        if (!['userCancel', 'appCancel', 'systemCancel'].includes(result.code)) {
          alert('Biometrik gagal diverifikasi. Coba lagi.');
        }
        return;
      }
      biometricEnabled = true;
    } else {
      biometricEnabled = false;
    }
    try {
      await window.KasKuStore.setSetting(BIOMETRIC_KEY, biometricEnabled);
    } catch (error) {
      biometricEnabled = !biometricEnabled;
      logAppError('KasKu biometric preference could not be saved', error);
      alert('Pengaturan biometrik gagal disimpan.');
    }
    refreshBiometricState();
  }

  async function promptBiometricUnlock() {
    if (!isAppLocked() || appLockBusy) return;
    const adapter = window.KasKuBiometric;
    if (!adapter || !biometricEnabled || !biometricAvailable) return;
    const errorLabel = document.getElementById('appLockError');
    appLockBusy = true;
    try {
      const result = await adapter.authenticate({
        reason: 'Buka KasKu',
        cancelTitle: 'Gunakan PIN',
        allowDeviceCredential: false,
        androidTitle: 'Buka KasKu',
        androidSubtitle: 'Verifikasi sidik jari atau wajah Anda'
      });
      if (result.ok) {
        completeAppUnlock();
        return;
      }
      if (!['userCancel', 'appCancel', 'systemCancel', 'userFallback'].includes(result.code)) {
        errorLabel.textContent = 'Verifikasi biometrik gagal. Masukkan PIN.';
      }
    } catch (error) {
      logAppError('KasKu biometric unlock failed', error);
    } finally {
      appLockBusy = false;
    }
  }

  function scheduleBiometricAutoPrompt() {
    if (biometricPromptShown || !biometricEnabled || !biometricAvailable || !window.KasKuBiometric) return;
    biometricPromptShown = true;
    window.setTimeout(() => { promptBiometricUnlock(); }, 250);
  }

  function isAndroidApp() {
    return window.Capacitor?.getPlatform?.() === 'android';
  }

  function updateSecurityAvailability() {
    const pinStatus = document.getElementById('pinAvailability');
    if (pinStatus) pinStatus.textContent = isAndroidApp() ? 'PIN 4 digit aktif' : 'Ubah PIN hanya di aplikasi Android';
    refreshBiometricState();
  }

  let appLockPromise = null;
  let appLockResolver = null;
  let appLockBusy = false;

  function isAppLocked() {
    const overlay = document.getElementById('appLockOverlay');
    return Boolean(overlay) && overlay.hidden === false;
  }

  function updateAppLockDots() {
    const input = document.getElementById('appLockPinInput');
    const value = input ? input.value.replace(/\D/g, '').slice(0, 4) : '';
    document.querySelectorAll('#appLockDots .app-lock-dot').forEach((dot, index) => {
      dot.classList.toggle('filled', index < value.length);
    });
  }

  function focusAppLockInput() {
    document.getElementById('appLockPinInput')?.focus({ preventScroll: true });
  }

  function pressLockKey(key) {
    if (!isAppLocked() || appLockBusy) return;
    const input = document.getElementById('appLockPinInput');
    if (!input) return;
    const value = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = key === 'back' ? value.slice(0, -1) : `${value}${key}`.slice(0, 4);
    document.getElementById('appLockError').textContent = '';
    updateAppLockDots();
    if (input.value.length === 4) unlockApplication();
  }

  function requestAppUnlock() {
    hideBootOverlay();
    if (!appLockPromise) {
      appLockPromise = new Promise(resolve => { appLockResolver = resolve; });
    }
    if (!isAppLocked()) {
      const input = document.getElementById('appLockPinInput');
      input.value = '';
      document.getElementById('appLockError').textContent = '';
      updateAppLockDots();
      document.getElementById('app').classList.add('app-locked');
      document.getElementById('appLockOverlay').hidden = false;
      refreshBiometricState();
      scheduleBiometricAutoPrompt();
    }
    return appLockPromise;
  }

  function completeAppUnlock() {
    const resolver = appLockResolver;
    appLockResolver = null;
    appLockPromise = null;
    document.getElementById('appLockOverlay').hidden = true;
    document.getElementById('app').classList.remove('app-locked');
    document.getElementById('appLockPinInput').value = '';
    document.getElementById('appLockError').textContent = '';
    updateAppLockDots();
    biometricPromptShown = false;
    backgroundedAt = 0;
    if (resolver) resolver(true);
  }

  async function unlockApplication(event) {
    if (event?.preventDefault) event.preventDefault();
    if (appLockBusy || !isAppLocked()) return;
    const input = document.getElementById('appLockPinInput');
    const errorLabel = document.getElementById('appLockError');
    const candidate = input.value.replace(/\D/g, '').slice(0, 4);
    if (!/^\d{4}$/.test(candidate)) {
      input.value = candidate;
      updateAppLockDots();
      errorLabel.textContent = 'Masukkan PIN 4 digit.';
      return;
    }
    appLockBusy = true;
    try {
      if (!await window.KasKuSecurity.verifyPin(candidate)) {
        input.value = '';
        updateAppLockDots();
        errorLabel.textContent = 'PIN salah. Coba lagi.';
        return;
      }
      completeAppUnlock();
    } catch (error) {
      logAppError('KasKu PIN verification failed', error);
      input.value = '';
      updateAppLockDots();
      errorLabel.textContent = error.message || 'PIN tidak dapat diverifikasi.';
    } finally {
      appLockBusy = false;
    }
  }

  async function lockApplication() {
    if (!appReady || document.hidden || isAppLocked()) return;
    try {
      if (!await window.KasKuSecurity.hasStoredPin()) return;
      requestAppUnlock();
    } catch (error) {
      logAppError('KasKu could not lock the app', error);
      alert('KasKu gagal mengaktifkan kunci aplikasi.');
    }
  }

  document.getElementById('appLockPinInput')?.addEventListener('input', event => {
    const input = event.target;
    const digits = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = digits;
    document.getElementById('appLockError').textContent = '';
    updateAppLockDots();
    if (digits.length === 4) unlockApplication();
  });

  document.getElementById('appLockPinInput')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      unlockApplication(event);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      backgroundedAt = Date.now();
      return;
    }
    if (!backgroundedAt || autoLockMinutes === -1) return;
    const elapsed = Date.now() - backgroundedAt;
    backgroundedAt = 0;
    if (autoLockMinutes === 0 || elapsed >= autoLockMinutes * 60000) lockApplication();
  });

