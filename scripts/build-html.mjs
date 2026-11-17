import { readdir, readFile, writeFile } from 'node:fs/promises';

// P04: src/html/parts/*.html adalah sumber kebenaran. index.html dirakit persis
// urutan NAMES di bawah (BUKAN alphabet): 2 script tema di head, 14 screen,
// modal, lalu 8 tag script di urutan yang sama. Byte terakhir sengaja tanpa
// newline seperti file asli.
const PARTS_DIR = 'src/html/parts';
const OUT = 'www/index.html';
const NAMES = [
  'head.html',
  'body-prelude.html',
  'screen-onboard-name.html',
  'screen-onboard-pin.html',
  'screen-onboard-confirm.html',
  'screen-dashboard.html',
  'screen-transactions.html',
  'screen-add.html',
  'screen-scan.html',
  'screen-import.html',
  'screen-budget.html',
  'screen-reports.html',
  'screen-report-detail.html',
  'screen-settings.html',
  'screen-security.html',
  'screen-accounts.html',
  'modals.html',
  'scripts.html',
];

const actual = (await readdir(PARTS_DIR))
  .filter((name) => name.endsWith('.html') && !name.startsWith('.'))
  .sort();
if (new Set(NAMES).size !== NAMES.length) {
  console.error('build-html: daftar NAMES mengandung duplikat');
  process.exit(1);
}
const missing = NAMES.filter((name) => !actual.includes(name));
const extra = actual.filter((name) => !NAMES.includes(name));
if (missing.length || extra.length) {
  if (missing.length) console.error(`build-html: part hilang: ${missing.join(', ')}`);
  if (extra.length) console.error(`build-html: part tidak dikenal: ${extra.join(', ')}`);
  process.exit(1);
}

const chunks = await Promise.all(
  NAMES.map((name) => readFile(`${PARTS_DIR}/${name}`, 'utf8'))
);
const last = chunks.length - 1;
for (let i = 0; i < last; i++) {
  if (!chunks[i].endsWith('\n')) {
    console.error(`build-html: ${NAMES[i]} tidak diakhiri newline`);
    process.exit(1);
  }
}
if (chunks[last].endsWith('\n')) {
  console.error(`build-html: ${NAMES[last]} tidak boleh diakhiri newline (byte asli)`);
  process.exit(1);
}

const assembled = chunks.join('');
await writeFile(OUT, assembled);
console.log(`build-html: ${NAMES.length} parts -> ${OUT} (${assembled.split('\n').length} baris)`);
