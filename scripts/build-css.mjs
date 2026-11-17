import { readdir, readFile, writeFile } from 'node:fs/promises';

// P03: src/css/parts/*.css adalah sumber kebenaran. app.css dirakit ulang dari
// potongan terurut, persis seperti urutan asli (override dark-mode & specificity
// bergantung pada urutan), lalu di-commit ke www/assets/css/app.css.
const PARTS_DIR = 'src/css/parts';
const OUT = 'www/assets/css/app.css';

const names = (await readdir(PARTS_DIR)).filter((name) => /^\d{2}-.*\.css$/.test(name)).sort();
if (!names.length) {
  console.error('build-css: tidak ada file parts/NN-*.css');
  process.exit(1);
}
for (let i = 0; i < names.length; i++) {
  const prefix = Number(names[i].slice(0, 2));
  if (prefix !== i) {
    console.error(`build-css: urutan parts putus di ${names[i]} (harus ${String(i).padStart(2, '0')}-…)`);
    process.exit(1);
  }
}

const chunks = await Promise.all(
  names.map((name) => readFile(`${PARTS_DIR}/${name}`, 'utf8'))
);
for (let i = 0; i < chunks.length; i++) {
  if (!chunks[i].endsWith('\n')) {
    console.error(`build-css: ${names[i]} tidak diakhiri newline`);
    process.exit(1);
  }
}

const assembled = chunks.join('');
await writeFile(OUT, assembled);
console.log(`build-css: ${names.length} parts -> ${OUT} (${assembled.split('\n').length - 1} baris)`);
