import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kasku.app',
  appName: 'KasKu',
  webDir: 'www',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https'
  },
  plugins: {
    CapacitorSQLite: {
      androidIsEncryption: true
    },
    SplashScreen: {
      launchShowDuration: 1500,
      // Splash native ditahan sampai tema & data awal siap (disembunyikan dari JS).
      launchAutoHide: false,
      showSpinner: false
    },
    StatusBar: {
      // Warna & gaya status bar disinkronkan ke tema aplikasi saat runtime.
      style: 'DEFAULT',
      backgroundColor: '#edf1f0'
    }
  }
};

export default config;
