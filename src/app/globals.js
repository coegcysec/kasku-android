/**
 * Jembatan global untuk bundle app.js (IIFE).
 *
 * Sebelum dibundle, app.js adalah classic script sehingga:
 *  - fungsi top-level otomatis menjadi properti window
 *  - const/let top-level menjadi binding global yang bisa diakses script lain
 *
 * Setelah jadi IIFE semua itu masuk closure. Dua helper di bawah memulihkan
 * perilaku tersebut agar index.html (handler inline) dan native-bridge.js
 * (panggilan bare + mutasi state) tetap bekerja tanpa mengubah file keduanya.
 *
 * scripts/check-globals.mjs memverifikasi cakupan ini. Jangan edit daftar
 * di main.js manual — regenerate dari sumber app.js.
 */
export function installGlobals(functions) {
  Object.assign(window, functions);
}

export function bridgeGlobals(variables) {
  for (const [name, descriptor] of Object.entries(variables)) {
    Object.defineProperty(window, name, {
      configurable: true,
      enumerable: true,
      get: descriptor.get,
      set: descriptor.set,
    });
  }
}
