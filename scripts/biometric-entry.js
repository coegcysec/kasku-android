import { Capacitor } from '@capacitor/core';
import { BiometricAuth, BiometryErrorType, BiometryType } from '@aparajita/capacitor-biometric-auth';

window.KasKuBiometric = {
  isNativePlatform: () => Capacitor.isNativePlatform(),
  BiometryType,
  BiometryErrorType,
  async check() {
    const result = await BiometricAuth.checkBiometry();
    return {
      isAvailable: Boolean(result && result.isAvailable),
      strongBiometryIsAvailable: Boolean(result && result.strongBiometryIsAvailable),
      biometryType: result ? result.biometryType : BiometryType.none,
      deviceIsSecure: Boolean(result && result.deviceIsSecure),
      code: (result && result.code) || '',
      reason: (result && result.reason) || ''
    };
  },
  async authenticate(options) {
    try {
      await BiometricAuth.authenticate(options);
      return { ok: true, code: '' };
    } catch (error) {
      return {
        ok: false,
        code: (error && error.code) || '',
        message: (error && error.message) || 'Verifikasi biometrik gagal.'
      };
    }
  },
  // Web-only helpers so biometrik bisa disimulasikan saat pengujian.
  async simulate(type, enrolled, deviceSecure) {
    if (typeof BiometricAuth.setBiometryType !== 'function') return;
    await BiometricAuth.setBiometryType(type);
    await BiometricAuth.setBiometryIsEnrolled(Boolean(enrolled));
    await BiometricAuth.setDeviceIsSecure(Boolean(deviceSecure));
  }
};
