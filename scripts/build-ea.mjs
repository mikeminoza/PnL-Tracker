// Builds the EA everyone downloads: fills this project's Supabase address and publishable key into
// the MQL5 source (src/lib/mt5-ea.ts), compiles it with MetaEditor, and copies LotlingSync.ex5 to
// public/, where the website serves it.
//
//   npm run ea:build
//
// Run it on a Windows computer with MetaTrader 5. MetaEditor is looked for at the METAEDITOR
// variable, else at C:\Program Files\MetaTrader 5\MetaEditor64.exe. Run it again, and commit
// public/LotlingSync.ex5, whenever src/lib/mt5-ea.ts changes.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Node 24 runs the TypeScript file directly (it only strips the types).
const { buildEaSource, EA_FILE_NAME, EA_BINARY_NAME } = await import(pathToFileURL(join(root, 'src', 'lib', 'mt5-ea.ts')).href);

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

try {
  process.loadEnvFile(join(root, '.env.local'));
} catch {
  // No .env.local: the values may already be set in the environment.
}
const projectUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!projectUrl || !publishableKey) {
  fail('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local first.');
}

// 1. The source, with no sync key: the downloaded EA connects with a code.
const buildDir = join(root, 'ea', 'build');
mkdirSync(buildDir, { recursive: true });
const source = join(buildDir, EA_FILE_NAME);
const binary = join(buildDir, EA_BINARY_NAME);
const log = join(buildDir, 'compile.log');
writeFileSync(source, buildEaSource({ projectUrl, publishableKey }));
console.log(`Wrote ${source}`);

// 2. Compile.
const metaEditor = process.env.METAEDITOR || 'C:\\Program Files\\MetaTrader 5\\MetaEditor64.exe';
if (!existsSync(metaEditor)) {
  fail(
    `MetaEditor not found at ${metaEditor}.\n` +
      'Install MetaTrader 5, or point METAEDITOR at MetaEditor64.exe (it sits next to terminal64.exe), for example:\n' +
      '  $env:METAEDITOR = "D:\\MT5\\MetaEditor64.exe"; npm run ea:build',
  );
}
rmSync(binary, { force: true });
rmSync(log, { force: true });
// Through cmd.exe so the quoted paths reach MetaEditor exactly as written (it reads /compile:"<path>").
spawnSync(`"${metaEditor}" /compile:"${source}" /log:"${log}"`, { shell: true, stdio: 'inherit' });

// 3. Check MetaEditor's log (UTF-16 with a byte-order mark): its last line reads like
//    "Result: 0 errors, 0 warnings, 312 msec elapsed".
if (!existsSync(log)) fail(`MetaEditor wrote no log. Open ${source} in MetaEditor and press F7 to see why.`);
const raw = readFileSync(log);
const text = raw[0] === 0xff && raw[1] === 0xfe ? raw.subarray(2).toString('utf16le') : raw.toString('utf8');
const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
const result = [...lines].reverse().find((line) => /result/i.test(line)) ?? '';
const errors = Number(result.match(/(\d+)\s*error/i)?.[1] ?? Number.NaN);
const problems = lines.filter((line) => /\b(error|warning)\b/i.test(line) && line !== result);
if (problems.length > 0) console.log(problems.join('\n'));
if (errors !== 0 || !existsSync(binary)) {
  fail(`MetaEditor couldn't compile the EA. ${result.trim() || 'See the lines above.'}\nFull log: ${log}`);
}

// 4. Publish it with the website.
const publicDir = join(root, 'public');
mkdirSync(publicDir, { recursive: true });
copyFileSync(binary, join(publicDir, EA_BINARY_NAME));
console.log(
  `Compiled ${EA_BINARY_NAME} (${statSync(binary).size} bytes). ${result.trim()}\n` +
    `Copied to public/${EA_BINARY_NAME}. Commit it so the website serves this version.`,
);
