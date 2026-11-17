import { access, copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { build } from 'esbuild';

const execFileAsync = promisify(execFile);

await mkdir('www/assets/css', { recursive: true });
await mkdir('www/assets/js', { recursive: true });
await access('www/index.html');
let sampleCsv = '';
try {
  sampleCsv = await readFile('sample data/Laporan-Keuangan-2026-10 (1).csv', 'utf8');
} catch {
  sampleCsv = '';
}
await writeFile(
  'www/assets/js/sample-data.js',
  `window.KasKuSampleCsv = ${JSON.stringify(sampleCsv)};\n`
);
await build({
  entryPoints: ['scripts/native-entry.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  outfile: 'www/assets/js/capacitor-sqlite.js',
});
await build({
  entryPoints: ['scripts/biometric-entry.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  outfile: 'www/assets/js/biometric.js',
});
await build({
  entryPoints: ['scripts/receipt-scanner-entry.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  outfile: 'www/assets/js/receipt-scanner.js',
});
await build({
  entryPoints: ['scripts/report-export-entry.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  outfile: 'www/assets/js/report-export.js',
});
await build({
  entryPoints: ['src/app/main.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  outfile: 'www/assets/js/app.js',
});
const tailwindCli = 'node_modules/@tailwindcss/cli/dist/index.mjs';
const { stdout, stderr } = await execFileAsync(process.execPath, [
  tailwindCli,
  '--input',
  'www/assets/css/tailwind.input.css',
  '--output',
  'www/assets/css/tailwind.css',
  '--minify',
]);
if (stdout) process.stdout.write(stdout);
if (stderr) process.stderr.write(stderr);
await copyFile(
  'node_modules/@fortawesome/fontawesome-free/css/all.min.css',
  'www/assets/css/fontawesome.css'
);
await cp(
  'node_modules/@fortawesome/fontawesome-free/webfonts',
  'www/assets/webfonts',
  { recursive: true }
);
console.log('KasKu web assets are ready in ./www');
