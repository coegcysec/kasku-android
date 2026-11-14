$ErrorActionPreference = "Stop"
Write-Host "== KasKu Android setup =="
node --version
npm --version
npm install
if (-not (Test-Path "android/settings.gradle")) {
  npx cap add android
}
npm run web:build
npx cap sync android
Write-Host "Selesai. Jalankan: npx cap open android"
