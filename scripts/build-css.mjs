import { readdir, readFile, writeFile } from 'node:fs/promises';

// P03: src/css/parts/*.css adalah sumber kebenaran. app.css dirakit ulang dari
// daftar NAMES di bawah (urutan asli, BUKAN alphabet) persis seperti urutan
// asli — override dark-mode & specificity bergantung pada urutan.
const PARTS_DIR = 'src/css/parts';
const OUT = 'www/assets/css/app.css';
const NAMES = [
  'base.css',
  'transactions-filters.css',
  'shared-overrides.css',
  'import.css',
  'focus-tokens-actions.css',
  'keypad.css',
  'reports.css',
];

const actual = (await readdir(PARTS_DIR))
  .filter((name) => name.endsWith('.css') && !name.startsWith('.'))
  .sort();
if (new Set(NAMES).size !== NAMES.length) {
  console.error('build-css: daftar NAMES mengandung duplikat');
  process.exit(1);
}
const missing = NAMES.filter((name) => !actual.includes(name));
const extra = actual.filter((name) => !NAMES.includes(name));
if (missing.length || extra.length) {
  if (missing.length) console.error(`build-css: part hilang: ${missing.join(', ')}`);
  if (extra.length) console.error(`build-css: part tidak dikenal: ${extra.join(', ')}`);
  process.exit(1);
}

const chunks = await Promise.all(
  NAMES.map((name) => readFile(`${PARTS_DIR}/${name}`, 'utf8'))
);
for (let i = 0; i < chunks.length; i++) {
  if (!chunks[i].endsWith('\n')) {
    console.error(`build-css: ${NAMES[i]} tidak diakhiri newline`);
    process.exit(1);
  }
}

const assembled = chunks.join('');
await writeFile(OUT, assembled);
console.log(`build-css: ${NAMES.length} parts -> ${OUT} (${assembled.split('\n').length - 1} baris)`);
