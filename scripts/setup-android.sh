#!/usr/bin/env bash
set -euo pipefail
node --version
npm --version
npm install
if [[ ! -f android/settings.gradle && ! -f android/settings.gradle.kts ]]; then
  npx cap add android
fi
npm run web:build
npx cap sync android
echo "Selesai. Jalankan: npx cap open android"
