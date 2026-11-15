// Konfigurasi Capacitor aktif. Memakai .cjs karena CLI gagal memuat
// capacitor.config.ts pada Node 24 + TypeScript 7.
const config = {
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
      // Latar splash teal gelap, sama dengan ikon (hindari kilatan putih).
      backgroundColor: '#0B5F58',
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

module.exports = config;
