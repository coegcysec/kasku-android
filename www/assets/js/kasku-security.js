(function () {
  const SESSION_KEY = 'kasku.security.v1';
  const PROFILE_KEY = 'kasku.profile.v1';
  const ATTEMPTS_KEY = 'kasku.pin-attempts.v1';
  const PBKDF2_ITERATIONS = 600000;
  const encoder = new TextEncoder();

  function toHex(bytes) {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function fromBase64(value) {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4;
    const binary = atob(pad === 0 ? normalized : normalized + '='.repeat(4 - pad));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  }

  function toBase64(bytes) {
    let binary = '';
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function randomSalt() {
    return toBase64(crypto.getRandomValues(new Uint8Array(16)));
  }

  async function deriveHash(pin, saltBase64, iterations = PBKDF2_ITERATIONS) {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(String(pin)),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: fromBase64(saltBase64),
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    return toHex(new Uint8Array(derivedBits));
  }

  function safeCompare(left, right) {
    if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) {
      return false;
    }
    let diff = 0;
    for (let index = 0; index < left.length; index += 1) {
      diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
    }
    return diff === 0;
  }

  const KasKuSecurity = {
    PROFILE_KEY,
    SESSION_KEY,
    async hasStoredPin() {
      return (await window.KasKuStore.getSetting(SESSION_KEY)) !== null;
    },
    async loadProfile() {
      return window.KasKuStore.getSetting(PROFILE_KEY);
    },
    async saveProfile(profile) {
      await window.KasKuStore.setSetting(PROFILE_KEY, profile);
    },
    async clearProfile() {
      await Promise.all([
        window.KasKuStore.removeSetting(PROFILE_KEY),
        window.KasKuStore.removeSetting(SESSION_KEY),
        window.KasKuStore.removeSetting(ATTEMPTS_KEY),
      ]);
    },
    async savePin(pin) {
      const salt = randomSalt();
      const hash = await deriveHash(pin, salt);
      const record = {
        salt,
        hash,
        iterations: PBKDF2_ITERATIONS,
        createdAt: new Date().toISOString(),
      };
      await window.KasKuStore.setSetting(SESSION_KEY, record);
      return record;
    },
    async verifyPin(candidatePin) {
      const attempts = await window.KasKuStore.getSetting(ATTEMPTS_KEY) || { count: 0, lockedUntil: 0 };
      if (attempts.lockedUntil > Date.now()) {
        const remaining = Math.ceil((attempts.lockedUntil - Date.now()) / 1000);
        throw new Error(`Terlalu banyak percobaan. Coba lagi dalam ${remaining} detik.`);
      }

      const stored = await window.KasKuStore.getSetting(SESSION_KEY);
      if (!stored) return false;
      const iterations = Number(stored.iterations);
      if (!Number.isInteger(iterations) || iterations < 150000 || iterations > 2000000) {
        throw new Error('Data PIN tidak valid.');
      }
      const expectedHash = await deriveHash(candidatePin, stored.salt, iterations);
      if (safeCompare(expectedHash, stored.hash)) {
        await window.KasKuStore.removeSetting(ATTEMPTS_KEY);
        return true;
      }

      const count = (Number(attempts.count) || 0) + 1;
      if (count >= 5) {
        await window.KasKuStore.setSetting(ATTEMPTS_KEY, {
          count: 0,
          lockedUntil: Date.now() + 60000,
        });
      } else {
        await window.KasKuStore.setSetting(ATTEMPTS_KEY, { count, lockedUntil: 0 });
      }
      return false;
    },
  };

  window.KasKuSecurity = KasKuSecurity;
})();
