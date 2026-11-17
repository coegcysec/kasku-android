import { readdir, readFile, writeFile } from 'node:fs/promises';

// P02: src/app/parts/* adalah sumber kebenaran. main.js dirakit ulang secara
// deterministik dari daftar NAMES di bawah, lalu dibundle oleh prepare-web.mjs.
// Urutan ini adalah urutan asli — BUKAN urutan alphabetik nama file.
// Menyatukan teks (bukan ES modul) menjaga scope bersama & urutan eksekusi
// classic script sehingga perilaku tidak berubah.
const PARTS_DIR = 'src/app/parts';
const OUT = 'src/app/main.js';
const NAMES = [
  'import.js',
  'bootstrap-storage.js',
  'theme-settings.js',
  'categories.js',
  'security-lock.js',
  'accounts-icons.js',
  'navigation-pager.js',
  'pin-format-utils.js',
  'budget-helpers.js',
  'dashboard.js',
  'transactions-receipt.js',
  'budget-render.js',
  'reports.js',
  'keypad.js',
  'import-parse.js',
  'import-session.js',
  'import-preview.js',
  'import-commit.js',
  'edit-accounts.js',
  'form-ui.js',
  'carousel-donut.js',
  'report-detail.js',
  'add-sheet-transfer.js',
  'globals-export.js',
];

const actual = (await readdir(PARTS_DIR))
  .filter((name) => name.endsWith('.js') && !name.startsWith('.'))
  .sort();
if (new Set(NAMES).size !== NAMES.length) {
  console.error('build-main: daftar NAMES mengandung duplikat');
  process.exit(1);
}
const missing = NAMES.filter((name) => !actual.includes(name));
const extra = actual.filter((name) => !NAMES.includes(name));
if (missing.length || extra.length) {
  if (missing.length) console.error(`build-main: part hilang: ${missing.join(', ')}`);
  if (extra.length) console.error(`build-main: part tidak dikenal: ${extra.join(', ')}`);
  process.exit(1);
}

const chunks = await Promise.all(
  NAMES.map((name) => readFile(`${PARTS_DIR}/${name}`, 'utf8'))
);
for (let i = 0; i < chunks.length; i++) {
  if (!chunks[i].endsWith('\n')) {
    console.error(`build-main: ${NAMES[i]} tidak diakhiri newline`);
    process.exit(1);
  }
}

const assembled = chunks.join('');
await writeFile(OUT, assembled);
console.log(
  `build-main: ${NAMES.length} parts -> ${OUT} (${assembled.split('\n').length - 1} baris)`
);
