import { readFile } from 'node:fs/promises';

const [html, mainSrc, nativeSrc] = await Promise.all([
  readFile('www/index.html', 'utf8'),
  readFile('src/app/main.js', 'utf8'),
  readFile('www/assets/js/native-bridge.js', 'utf8'),
]);

const NON_FUNCTION = new Set([
  'event', 'if', 'window', 'return', 'this', 'typeof', 'else', 'new', 'void', 'for', 'while',
]);

const htmlNames = new Set(
  [...html.matchAll(/ on(?:click|input|keydown|change|scroll)="([A-Za-z_][A-Za-z0-9_]*)/g)]
    .map((m) => m[1])
    .filter((name) => !NON_FUNCTION.has(name))
);

// 4 fungsi ini bersarang di blok donut, bukan global di classic script asli.
const NESTED_FUNCTIONS = new Set(['setCenterDefault', 'setCenterSelected', 'wrapDonutLabel', 'render']);
const declared = new Set(
  [...mainSrc.matchAll(/^ {0,2}(?:async )?function ([A-Za-z_$][\w$]*)/gm)]
    .map((m) => m[1])
    .filter((name) => !NESTED_FUNCTIONS.has(name))
);

const exportBlock = mainSrc.match(/installGlobals\(\{([\s\S]*?)\n\}\);/);
if (!exportBlock) {
  console.error('check-globals: blok installGlobals({...}) tidak ditemukan di src/app/main.js');
  process.exit(1);
}
const exposed = new Set(
  [...exportBlock[1].matchAll(/^\s+([A-Za-z_$][\w$]*),\s*$/gm)].map((m) => m[1])
);

const nativeGlobals = new Set(
  [...nativeSrc.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)].map((m) => m[1])
);

const appVars = new Set(
  [...mainSrc.matchAll(/^ {0,2}(?:const|let|var) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1])
);
const bridgeBlock = mainSrc.match(/bridgeGlobals\(\{([\s\S]*?)\n\}\);/);
if (!bridgeBlock) {
  console.error('check-globals: blok bridgeGlobals({...}) tidak ditemukan di src/app/main.js');
  process.exit(1);
}
const bridged = new Set(
  [...bridgeBlock[1].matchAll(/^  ([A-Za-z_$][\w$]*):/gm)].map((m) => m[1])
);
const nativeBare = new Set(
  [...nativeSrc.matchAll(/(?<![\w.])([A-Za-z_$][\w$]*)/g)].map((m) => m[1])
);
const sharedVars = [...appVars].filter((name) => nativeBare.has(name));

// native-bridge mengganti window.setType; panggilan internal di IIFE harus lewat window
// supaya wrapper (sinkron activeType) tetap dipakai seperti di classic script.
const problems = [];
if (!mainSrc.includes('(window.setType || setType)')) {
  problems.push('panggilan internal setType tidak melalui window.setType (wrapper native-bridge)');
}
const unbridged = sharedVars.filter((name) => !bridged.has(name));
if (unbridged.length) {
  problems.push(
    `variabel app.js dipakai native-bridge tapi belum dijembatani (${unbridged.length}): ${unbridged.join(', ')}`
  );
}
const notExported = [...declared].filter((name) => !exposed.has(name));
if (notExported.length) {
  problems.push(`fungsi main.js belum diekspor (${notExported.length}): ${notExported.join(', ')}`);
}
const staleExports = [...exposed].filter((name) => !declared.has(name));
if (staleExports.length) {
  problems.push(`ekspor tidak punya deklarasi (${staleExports.length}): ${staleExports.join(', ')}`);
}
const missingHandlers = [...htmlNames].filter(
  (name) => !exposed.has(name) && !nativeGlobals.has(name)
);
if (missingHandlers.length) {
  problems.push(
    `handler index.html tidak tersedia (${missingHandlers.length}): ${missingHandlers.join(', ')}`
  );
}

if (problems.length) {
  for (const problem of problems) console.error(`check-globals: ${problem}`);
  process.exit(1);
}

console.log(
  `check-globals: OK — ${exposed.size}/${declared.size} fungsi app.js diekspor, ` +
    `${htmlNames.size} handler HTML tercakup ` +
    `(${[...htmlNames].filter((n) => exposed.has(n)).length} dari app.js, ` +
    `${[...htmlNames].filter((n) => !exposed.has(n) && nativeGlobals.has(n)).length} dari native-bridge),` +
    ` ${bridged.size} variabel shared dijembatani.`
);
