// Cek konsistensi versi antar sumber (aturan docs/VERSIONING.md).
// Dipakai sebagai gate di CI: gagal bila package.json, build.gradle, dan
// fallback #appVersionLabel di www/index.html tidak sama.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

const errors = [];

const pkg = JSON.parse(read('package.json'));
const version = pkg.version;
if (!version) errors.push('package.json tidak punya field "version".');

const gradle = read('android/app/build.gradle');
const gradleVersion = gradle.match(/versionName\s*=\s*"([^"]+)"/)?.[1];
const gradleCode = gradle.match(/versionCode\s*=\s*(\d+)/)?.[1];
if (!gradleVersion) errors.push('versionName tidak ditemukan di android/app/build.gradle.');
if (!gradleCode) errors.push('versionCode tidak ditemukan di android/app/build.gradle.');

const html = read('www/index.html');
const htmlVersion = html.match(/id="appVersionLabel">([^<]+)</)?.[1];
if (!htmlVersion) errors.push('#appVersionLabel tidak ditemukan di www/index.html.');

if (version && gradleVersion && version !== gradleVersion) {
  errors.push(`package.json (${version}) != build.gradle versionName (${gradleVersion}).`);
}
if (version && htmlVersion && version !== htmlVersion) {
  errors.push(`package.json (${version}) != www/index.html #appVersionLabel (${htmlVersion}).`);
}

if (errors.length) {
  console.error('Versi tidak konsisten:');
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}

console.log(`Versi konsisten: ${version} (versionCode ${gradleCode}).`);
