import { readdir, readFile, writeFile } from 'node:fs/promises';

// P04: src/html/parts/*.html adalah sumber kebenaran. index.html dirakit persis
// urutan asli: 2 script tema di head, 14 screen, modal, lalu 8 tag script di
// urutan yang sama. Byte terakhir sengaja tanpa newline seperti file asli.
const PARTS_DIR = 'src/html/parts';
const OUT = 'www/index.html';

const names = (await readdir(PARTS_DIR)).filter((name) => /^\d{2}-.*\.html$/.test(name)).sort();
if (!names.length) {
  console.error('build-html: tidak ada file parts/NN-*.html');
  process.exit(1);
}
for (let i = 0; i < names.length; i++) {
  const prefix = Number(names[i].slice(0, 2));
  if (prefix !== i) {
    console.error(`build-html: urutan parts putus di ${names[i]} (harus ${String(i).padStart(2, '0')}-…)`);
    process.exit(1);
  }
}

const chunks = await Promise.all(
  names.map((name) => readFile(`${PARTS_DIR}/${name}`, 'utf8'))
);
const last = chunks.length - 1;
for (let i = 0; i < last; i++) {
  if (!chunks[i].endsWith('\n')) {
    console.error(`build-html: ${names[i]} tidak diakhiri newline`);
    process.exit(1);
  }
}
if (chunks[last].endsWith('\n')) {
  console.error(`build-html: ${names[last]} tidak boleh diakhiri newline (byte asli)`);
  process.exit(1);
}

const assembled = chunks.join('');
await writeFile(OUT, assembled);
console.log(`build-html: ${names.length} parts -> ${OUT} (${assembled.split('\n').length} baris)`);
