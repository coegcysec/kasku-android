import { readdir, readFile, writeFile } from 'node:fs/promises';

// P02: src/app/parts/* adalah sumber kebenaran. main.js dirakit ulang secara
// deterministik dari potongan yang diurutkan, lalu dibundle oleh prepare-web.mjs.
// Menyatukan teks (bukan ES modul) menjaga scope bersama & urutan eksekusi
// classic script sehingga perilaku tidak berubah.
const PARTS_DIR = 'src/app/parts';
const OUT = 'src/app/main.js';

const names = (await readdir(PARTS_DIR)).filter((name) => /^\d{2}-.*\.js$/.test(name)).sort();
if (!names.length) {
  console.error('build-main: tidak ada file parts/NN-*.js');
  process.exit(1);
}
for (let i = 0; i < names.length; i++) {
  const prefix = Number(names[i].slice(0, 2));
  if (prefix !== i) {
    console.error(`build-main: urutan parts putus di ${names[i]} (harus ${String(i).padStart(2, '0')}-…)`);
    process.exit(1);
  }
}

const chunks = await Promise.all(
  names.map((name) => readFile(`${PARTS_DIR}/${name}`, 'utf8'))
);
for (let i = 0; i < chunks.length; i++) {
  if (!chunks[i].endsWith('\n')) {
    console.error(`build-main: ${names[i]} tidak diakhiri newline`);
    process.exit(1);
  }
}

const assembled = chunks.join('');
await writeFile(OUT, assembled);
console.log(
  `build-main: ${names.length} parts -> ${OUT} (${assembled.split('\n').length - 1} baris)`
);
