# Menjalankan KasKu di HP Virtual (Android Emulator)

Tutorial ini menjelaskan cara menjalankan aplikasi KasKu di emulator Android
(HP virtual) pada mesin pengembangan ini: **WSL2 Linux + Android SDK di
`/home/coeg/Android/Sdk`**.

Ringkasnya:

```bash
export ANDROID_HOME=$HOME/Android/Sdk
export PATH=$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator

emulator -list-avds          # AVD yang tersedia: kasku_test
emulator -avd kasku_test &   # jalankan HP virtual

adb wait-for-device          # tunggu sampai emulator terdeteksi
npm run android:build:debug  # build + sync web -> APK
adb install -r output/KasKu-1.9.0-debug.apk
adb shell am start -n com.kasku.app/.MainActivity
```

---

## 0. Prasyarat

| Kebutuhan | Versi / Lokasi di mesin ini |
| --- | --- |
| Node.js | v24.x (lihat `.nvmrc`, minimal Node 22) |
| JDK | 21 (Temurin) |
| Android SDK | `/home/coeg/Android/Sdk` |
| `adb` | `$ANDROID_HOME/platform-tools/adb` |
| `emulator` | `$ANDROID_HOME/emulator/emulator` |
| AVD | `kasku_test` (Pixel 6, x86_64, `android-34-ext12`, Google APIs Play Store) |
| `local.properties` | sudah berisi `sdk.dir=/home/coeg/Android/Sdk` |

Cek cepat:

```bash
export ANDROID_HOME=$HOME/Android/Sdk
export PATH=$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator

adb version
emulator -list-avds
java -version
```

Kalau `adb: command not found`, berarti `PATH` belum di-export seperti di atas.

---

## 1. Aktifkan akselerasi KVM (penting)

Emulator x86_64 butuh **KVM** agar boot cepat (± 30-60 detik). Tanpa KVM,
emulator jatuh ke mode TCG (emulasi perangkat lunak) dan boot bisa memakan
**20-40 menit**.

Cek status akselerasi:

```bash
$ANDROID_HOME/emulator/emulator -accel-check
```

- `KVM ... is installed and usable` → lanjut ke langkah 2.
- `This user doesn't have permissions to use KVM` → jalankan salah satu:

**Opsi permanen (disarankan, sekali saja):**

```bash
sudo usermod -aG kvm "$USER"
```

Lalu tutup semua sesi WSL agar grup baru terbaca:

```powershell
# dari PowerShell Windows
wsl --shutdown
```

Buka WSL lagi, lalu cek dengan `id | grep kvm` dan `emulator -accel-check`.

**Opsi sementara (langsung berlaku, kembali setelah reboot):**

```bash
sudo chmod 666 /dev/kvm
```

> Catatan WSL2: `/dev/kvm` hanya tersedia jika virtualisasi bersarang aktif.
> Pastikan Windows memiliki **Virtual Machine Platform** aktif dan
> `.wslconfig` tidak mematikan nested virtualization. Jika `/dev/kvm` tidak
> ada sama sekali, emulator tetap bisa jalan dengan `-accel off` (lambat).

---

## 2. Siapkan AVD (hanya sekali)

Di mesin ini AVD `kasku_test` sudah ada. Untuk membuat ulang dari nol:

```bash
export ANDROID_HOME=$HOME/Android/Sdk
export PATH=$PATH:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator

# unduh image (lewati jika sudah ada)
sdkmanager "system-images;android-34-ext12;google_apis_playstore;x86_64"

# buat AVD Pixel 6
avdmanager create avd \
  -n kasku_test \
  -k "system-images;android-34-ext12;google_apis_playstore;x86_64" \
  -d pixel_6

emulator -list-avds
```

File AVD berada di `~/.android/avd/kasku_test.avd` dan
`~/.android/avd/kasku_test.ini`.

---

## 3. Jalankan HP virtual

**Dengan jendela emulator** (butuh GUI/X11/WSLg):

```bash
emulator -avd kasku_test &
```

**Headless** (tanpa jendela, cocok untuk WSL/SSH; lihat layar lewat
screenshot):

```bash
nohup emulator -avd kasku_test \
  -no-window -gpu swiftshader_indirect \
  -no-audio -no-boot-anim \
  > /tmp/opencode/emulator.log 2>&1 &
```

**Jika KVM belum bisa dipakai** (sangat lambat, gunakan hanya sebagai upaya
terakhir):

```bash
nohup emulator -avd kasku_test \
  -no-window -gpu swiftshader_indirect \
  -no-audio -no-boot-anim -accel off \
  > /tmp/opencode/emulator.log 2>&1 &
```

Cek proses dan log:

```bash
ps aux | grep qemu-system | grep -v grep
tail -f /tmp/opencode/emulator.log
```

Hentikan emulator:

```bash
adb -s emulator-5554 emu kill
```

---

## 4. Tunggu boot selesai

```bash
adb wait-for-device

# tunggu properti boot_completed = 1
until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do
  echo "menunggu boot..."; sleep 5
done
echo "emulator siap"
adb devices -l
```

Status yang diharapkan:

```
List of devices attached
emulator-5554   device product:sdk_gphone64_x86_64 model:sdk_gphone64_x86_64 ...
```

Jika masih `offline`, boot belum selesai — tunggu, jangan install APK dulu.

---

## 5. Build & install aplikasi

```bash
cd /mnt/d/data/Project/kasku-android

# build web (www/) + cap sync + assembleDebug + salin APK ke output/
npm run android:build:debug
```

Hasil:

```
output/KasKu-<versi>-debug.apk
```

Install ke emulator:

```bash
adb -s emulator-5554 install -r output/KasKu-1.9.0-debug.apk
```

Alternatif sekali jalan (build + sync + pilih target):

```bash
npx cap run android --target emulator-5554
```

> `cap run` melakukan `web:build` + `cap sync` sendiri, tetapi **tidak**
> menyalin APK ke folder `output/`.

---

## 6. Jalankan & verifikasi aplikasi

```bash
# buka aplikasi
adb -s emulator-5554 shell am start -n com.kasku.app/.MainActivity

# ambil screenshot untuk bukti tampilan
adb -s emulator-5554 exec-out screencap -p > /tmp/opencode/kasku-emulator.png

# lihat log aplikasi & WebView
adb -s emulator-5554 logcat -s Capacitor:V Capacitor/Console:V AndroidRuntime:E
```

Cek paket terpasang & versi:

```bash
adb -s emulator-5554 shell dumpsys package com.kasku.app | grep -E "versionName|versionCode"
```

Smoke test minimal:

- [ ] Splash screen tampil, lalu masuk ke Beranda.
- [ ] Tambah transaksi, tutup aplikasi, buka lagi → data tetap ada (SQLite).
- [ ] Tombol Back Android mengikuti navigasi aplikasi.
- [ ] Scan struk meminta izin kamera; perilaku saat izin ditolak wajar.
- [ ] Rotasi layar dan keyboard tidak menutupi tombol simpan.
- [ ] Mode gelap/terang konsisten.

---

## 7. Alur kerja harian

Setelah mengubah kode web (`www/`):

```bash
npm run android:sync    # rebuild web + cap sync (tanpa build APK)
npx cap run android --target emulator-5554
```

Setelah mengubah kode native / menambah plugin / manifest:

```bash
npm run android:build:debug
adb -s emulator-5554 install -r output/KasKu-1.9.0-debug.apk
```

Reset data aplikasi (mis. ingin uji first-run):

```bash
adb -s emulator-5554 shell pm clear com.kasku.app
```

Uninstall:

```bash
adb -s emulator-5554 uninstall com.kasku.app
```

---

## 8. Troubleshooting

| Gejala | Penyebab | Solusi |
| --- | --- | --- |
| `adb: command not found` | `PATH` belum di-export | `export PATH=$PATH:$ANDROID_HOME/platform-tools` |
| `emulator: command not found` | `PATH` belum di-export | `export PATH=$PATH:$ANDROID_HOME/emulator` |
| `emulator-5554 offline` lama | Boot lambat / tanpa KVM | Cek `emulator -accel-check`; aktifkan KVM; tunggu `sys.boot_completed` |
| `This user doesn't have permissions to use KVM` | User belum di grup `kvm` | `sudo usermod -aG kvm $USER` + `wsl --shutdown`, atau `sudo chmod 666 /dev/kvm` |
| `Permission denied` saat akses `/dev/kvm` | Sama seperti di atas | Sama seperti di atas |
| `SDK location not found` | `android/local.properties` hilang | Buat berisi `sdk.dir=/home/coeg/Android/Sdk` |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | APK lama beda tanda tangan | `adb uninstall com.kasku.app` lalu install ulang |
| `INSTALL_FAILED_USER_RESTRICTED` | MIUI memblokir instalasi via USB | Aktifkan "Instal melalui USB", atau `adb push` + `pm install -r -t` (lihat bagian 9) |
| `could not install *smartsocket* listener: Address already in use` | Port 5037 dipakai server adb Windows | Pakai `adb -P 5037 ...`, atau `ANDROID_ADB_SERVER_PORT=5038` untuk server WSL sendiri |
| Aplikasi putih/blank | Aset web belum di-sync | `npm run android:sync`, lalu jalankan ulang |
| `versionCode` bentrok saat update | Lupa menaikkan versi | Ikuti `docs/VERSIONING.md` |
| Emulator tidak muncul di `adb devices` | Server adb macet | `adb kill-server && adb start-server` |
| Layar tidak bisa dilihat | Mode headless | Pakai `adb exec-out screencap -p > file.png` |

Log yang berguna saat bug native:

```bash
adb -s emulator-5554 logcat -d > /tmp/opencode/logcat.txt
grep -i -E "kasku|capacitor|fatal" /tmp/opencode/logcat.txt
```

---

## 9. Alternatif: HP fisik lewat adb Windows (WSL2)

Di WSL2, perangkat USB Android tidak diteruskan otomatis. Jika HP fisik
terhubung ke Windows dan **adb Windows** aktif, server adb Windows dapat
dipakai langsung dari WSL pada port `5037`:

```bash
# server adb WSL sendiri bisa gagal start karena port 5037 sudah dipakai
# server adb Windows. Arahkan client ke server Windows:
export PATH=$PATH:$HOME/Android/Sdk/platform-tools

adb -P 5037 devices -l
# contoh:
# 721479f7   device product:sweet_id model:M2101K6G ...

adb -P 5037 -s 721479f7 install -r output/KasKu-1.9.0-debug.apk
adb -P 5037 -s 721479f7 shell am start -n com.kasku.app/.MainActivity
```

Jika `install` gagal dengan `INSTALL_FAILED_USER_RESTRICTED` (umum di MIUI):

1. Aktifkan **Pengaturan → Opsi pengembang → Instal melalui USB**
   (dan izinkan saat diminta). Pada sebagian ROM MIUI perlu login Mi Account.
2. Alternatif yang tidak butuh streamed install:

   ```bash
   adb -P 5037 -s 721479f7 push output/KasKu-1.9.0-debug.apk /data/local/tmp/kasku.apk
   adb -P 5037 -s 721479f7 shell pm install -r -t /data/local/tmp/kasku.apk
   ```

3. Verifikasi:

   ```bash
   adb -P 5037 -s 721479f7 shell dumpsys package com.kasku.app | grep -E "versionName|versionCode"
   adb -P 5037 -s 721479f7 exec-out screencap -p > /tmp/opencode/kasku-hp.png
   adb -P 5037 -s 721479f7 shell uiautomator dump /sdcard/ui.xml
   adb -P 5037 -s 721479f7 shell cat /sdcard/ui.xml
   ```

> Jika server adb Windows belum aktif, jalankan `adb start-server` dari
> Windows (platform-tools), atau gunakan `ANDROID_ADB_SERVER_PORT=5038`
> di WSL untuk menjalankan server adb WSL sendiri (hanya melihat emulator
> yang dijalankan dari WSL, bukan USB Windows).

---

## 10. Catatan khusus mesin ini

- AVD: `kasku_test`, target `android-34-ext12`, ABI `x86_64`, device `pixel_6`.
- Emulator dijalankan **headless** (`-no-window`) karena sesi berjalan di WSL
  tanpa GUI; verifikasi tampilan memakai screenshot `adb`.
- Saat dokumen ini dibuat, user `coeg` belum masuk grup `kvm`
  (`/dev/kvm` = `root:kvm 660`), sehingga emulator berjalan dengan
  `-accel off` dan boot sangat lambat. Jalankan langkah 1 untuk mempercepat.
- Ada perangkat fisik yang terhubung (`721479f7`, Redmi M2101K6G). Selalu
  pakai `-s emulator-5554` agar perintah `adb` tidak salah sasaran.
