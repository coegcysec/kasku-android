# KasKu Android - Rencana Perbaikan (Fix Plan)

**Berdasarkan**: QA_REPORT.md tanggal 13 November 2026
**Prioritas**: Risk-first (dampak > frekuensi)
**Target**: Siap rilis (signed release APK) + CI/CD otomatis

---

## Daftar Perbaikan (Prioritas Urutan)

### P1 - HIGH: Environment Setup Otomatis (Blokir Fresh Clone)
**Bug**: [S1] Fresh clone butuh 3 intervensi manual
**Root Cause**: 
- `capacitor.config.ts` tidak kompatibel Node.js >=24 + TS 7.x
- Gradle wrapper 8.13 tidak support Java 27
- `local.properties` hardcode path Windows
**Fix**:
1. Ganti `capacitor.config.ts` -> `capacitor.config.cjs` (CommonJS) di repo
2. Upgrade Gradle wrapper ke 8.14.3+ (support Java 21+) ATAU pin Java 21 di CI
3. Hapus `local.properties` dari git (sudah di .gitignore) + dokumen setup di README
4. Tambah `.tool-versions` atau `mise.toml` untuk pin Java 21 + Node.js 22 LTS
**Effort**: 2 jam
**Owner**: DevOps

---

### P2 - HIGH: CI/CD Pipeline (GitHub Actions / GitLab CI)
**Bug**: Tidak ada otomasi build & test
**Root Cause**: Manual build only, tidak ada regression gate
**Fix**:
1. Buat workflow `.github/workflows/android.yml`:
   - Setup Java 21 (actions/setup-java)
   - Setup Node.js 22 (actions/setup-node)
   - Cache Gradle + npm
   - Run `npm ci && npm run web:build && npm run android:sync`
   - Run `./gradlew assembleDebug` + `./gradlew test`
   - Upload APK artifact
   - (Optional) Run emulator test via `android-emulator-runner`
2. Tambah `npm run test:web` (vitest/playwright) untuk unit + e2e web
3. Gate: Build pass + test pass = merge allowed
**Effort**: 4 jam
**Owner**: DevOps

---

### P3 - MEDIUM: Gradle Wrapper & Java Version Pinning
**Bug**: [S2] Gradle 8.13 + Java 27 = build fail
**Fix**:
1. Upgrade `gradle-wrapper.properties` ke `gradle-8.14.3-all.zip` (latest 8.x LTS)
2. Atau pin Java 21 di `gradle.properties`: `org.gradle.java.home=/path/to/java21`
3. Dokumentasikan di `CONTRIBUTING.md`: "Gunakan Java 21 LTS"
**Effort**: 30 menit
**Owner**: DevOps

---

### P4 - MEDIUM: Capacitor Config Future-Proof
**Bug**: [S3] `.ts` config deprecated di Capacitor CLI terbaru
**Fix**:
1. Commit `capacitor.config.cjs` (sudah dibuat saat QA)
2. Hapus `capacitor.config.ts` dari repo (backup di `.bak`)
3. Update `package.json` scripts: `android:sync` -> `npx cap sync android` (sudah pakai config.cjs)
**Effort**: 15 menit
**Owner**: Dev

---

### P5 - MEDIUM: Physical Device Test Checklist (Release Gate)
**Risiko**: APK belum diverifikasi di device fisik
**Test Cases** (dari TEST_CHECKLIST.md + FEATURE_CHECKLIST.md):
- [ ] Install APK di Android 14+ (API 34) dan Android 10 (API 29)
- [ ] Onboarding: nama -> PIN -> konfirmasi -> unlock biometric
- [ ] CRUD transaksi: tambah/edit/hapus, filter, search, date range
- [ ] Transfer: akun A -> B, cek saldo & report tidak inflate
- [ ] Budget: set budget kategori, cek progress merah/hijau
- [ ] Laporan: kategori/akun/merchant breakdown, donut chart, export PDF
- [ ] Export CSV: cek folder Download, file terbuka di spreadsheet
- [ ] Dark mode: toggle persist, system follow
- [ ] Auto-lock: 0/1/5/15 menit + "tidak pernah", test resume
- [ ] Biometric: fingerprint/face unlock, fallback PIN
- [ ] Scan struk: camera + gallery, OCR akurat, review -> simpan
- [ ] Clear data: ketik "HAPUS" -> reload -> onboarding lagi
- [ ] Permissions: camera/storage hanya diminta saat perlu
**Effort**: 2 jam (manual)
**Owner**: QA + Dev

---

### P6 - MEDIUM: Android 36 Emulator Fresh Install Verification
**Risiko**: PROJECT_STATUS.md #67 - startup storage failure
**Test Cases**:
- [ ] Buat emulator API 36 (Android 14) baru
- [ ] Install APK debug
- [ ] Verify: encrypted storage init tanpa error
- [ ] Onboarding -> PIN -> profile tersimpan
- [ ] Close app -> reopen -> unlock PIN -> data intact
- [ ] WebView reload (swipe down) -> tidak ada storage error dialog
- [ ] Settings changes persist (theme, payday, auto-lock)
**Effort**: 1 jam
**Owner**: QA

---

### P7 - LOW: Signed Release APK Preparation
**Risiko**: Belum ada keystore & release build
**Fix**:
1. Generate keystore: `keytool -genkey -v -keystore kasku-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias kasku`
2. Simpan keystore aman (bukan di repo), simpan password di secret manager
3. Tambah `signingConfigs.release` di `app/build.gradle` (reference env var)
4. Build release: `./gradlew assembleRelease`
5. Test release APK di device (signature verification)
6. Verify Play Console requirements: targetSdk 36, versionCode increment, App Bundle (aab)
**Effort**: 1 jam
**Owner**: DevOps

---

### P8 - LOW: Legacy Migration Path Test
**Risiko**: Upgrade dari v1.2.x ke v1.4.7 untested
**Fix**:
1. Build APK v1.2.3 (ada di output folder)
2. Install v1.2.3 -> add transaksi/akun/budget -> close
3. Install v1.4.7 di atas (upgrade, bukan fresh install)
4. Verify: data migrasi ke SQLite encrypted, PIN/profile intact
5. Document known issues di CHANGELOG.md
**Effort**: 1 jam
**Owner**: QA

---

### P9 - LOW: Automated Regression Test Suite
**Risiko**: Manual testing tidak scalable
**Fix**:
1. Unit test (Vitest) untuk:
   - `kasku-security.js`: PBKDF2, rate limit, constant-time compare
   - `native-bridge.js`: adjustBalance, transfer logic, parseAmount
   - `app.js`: category/subcategory logic, date formatting
2. E2E test (Playwright) untuk:
   - Onboarding flow
   - CRUD transaksi + filter
   - Budget CRUD + progress
   - Export PDF/CSV (mock FileDownload)
3. Integrate ke CI pipeline (P2)
**Effort**: 8 jam
**Owner**: QA + Dev

---

### P10 - LOW: Dependency Audit & Updates
**Risiko**: 9 Capacitor plugins, beberapa mungkin outdated
**Fix**:
1. Run `npm audit` + `npx cap doctor`
2. Update plugins ke latest compatible:
   - `@capacitor/*` -> 8.x latest
   - `@capacitor-community/sqlite` -> 8.x latest
   - `@aparajita/capacitor-biometric-auth` -> 10.x latest
   - `@capacitor-mlkit/text-recognition` -> 8.x latest
3. Test breaking changes (migration guide)
4. Pin versions di `package.json` (caret/tilde strategy)
**Effort**: 2 jam
**Owner**: Dev

---

## Timeline & Milestones

| Minggu | Milestone | Deliverable |
|--------|-----------|-------------|
| 1 | Environment & CI Fixed | Fresh clone -> `npm run android:build:debug` one-shot pass |
| 1 | Device Test Pass | Physical device + emulator API 36 all checklist green |
| 2 | Release Ready | Signed release APK + AAB, Play Console compliant |
| 2 | Regression Suite | Unit + E2E test di CI, coverage >= 70% critical paths |
| 3 | Production Release | v1.5.0 signed release di Play Store (internal testing) |

---

## Definition of Done (Release Gate)

Sesuai `release-gate` skill checklist:
- [ ] Smoke test: install -> onboarding -> unlock -> dashboard load < 3s
- [ ] Regresi suite: unit + e2e all pass di CI
- [ ] Migrasi/rollback: upgrade v1.2->v1.4.7 verified, clear data works
- [ ] Config: `local.properties` not in repo, secrets in CI only
- [ ] Dependency: `npm audit` 0 high/critical, plugins latest compatible
- [ ] Performa: APK size < 70MB, cold start < 3s, no ANR
- [ ] Keamanan: PIN PBKDF2 600k, rate limit, biometric gated, SQLite encrypted
- [ ] Known issues: documented di CHANGELOG.md dengan workaround

---

## Catatan untuk Developer

1. **Jangan commit `local.properties`** - sudah di .gitignore, tapi verify
2. **Gunakan `capacitor.config.cjs`** - bukan `.ts`, Capacitor CLI v8+ butuh CommonJS/ESM native
3. **Java 21 LTS only** - dokumen di README.md & CONTRIBUTING.md
4. **Version bump**: `package.json` version + `android/app/build.gradle` versionCode harus sinkron
5. **Keystore**: simpan di 1Password/Bitwarden, jangan di repo atau CI logs
6. **Test di device fisik** - emulator tidak catch semua (biometric, camera, storage permission UX)
