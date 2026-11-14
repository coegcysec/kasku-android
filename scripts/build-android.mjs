import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';

const execFileAsync = promisify(execFile);
const root = resolve(import.meta.dirname, '..');
const androidDir = resolve(root, 'android');
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));

async function run(command, args, cwd) {
  const { stdout, stderr } = await execFileAsync(command, args, {
    cwd,
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true,
  });
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
}

if (process.platform === 'win32') {
  await run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm run android:sync'], root);
  await run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'gradlew.bat assembleDebug'], androidDir);
} else {
  await run('npm', ['run', 'android:sync'], root);
  await run('./gradlew', ['assembleDebug'], androidDir);
}

const apk = resolve(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
await stat(apk);
const outputDir = resolve(root, 'output');
await mkdir(outputDir, { recursive: true });
const destination = resolve(outputDir, `KasKu-${packageJson.version}-debug.apk`);
await copyFile(apk, destination);
console.log(`APK saved to ${destination}`);
