// Đóng gói DHLtab cho Firefox và Edge.
//   node scripts/build.mjs                    -> cả hai, bản thử
//   node scripts/build.mjs --target firefox   -> chỉ Firefox
//   node scripts/build.mjs --release          -> bản phát hành (cần cấu hình GitHub trong config/release.json)
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TARGETS, makeManifest } from './lib/manifest.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const release = args.includes('--release');
const onlyIdx = args.indexOf('--target');
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;
const targets = only ? [only] : TARGETS;

const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
const cfg = JSON.parse(await readFile(join(ROOT, 'config/release.json'), 'utf8'));

function gitCommit() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().trim();
  } catch {
    return 'khong-co-git';
  }
}

const builtAt = new Date().toISOString();
const commit = gitCommit();
const results = [];

for (const target of targets) {
  const out = join(ROOT, 'dist', target);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(join(ROOT, 'src'), out, { recursive: true });

  await writeFile(join(out, 'lib/target.js'),
    `// Tạo tự động bởi scripts/build.mjs, đừng sửa tay.\nexport const TARGET = '${target}';\n`);
  await writeFile(join(out, 'lib/buildinfo.js'),
    `// Tạo tự động bởi scripts/build.mjs, đừng sửa tay.\nexport const BUILD = ${JSON.stringify({ time: builtAt, commit, release })};\n`);

  const manifest = makeManifest(target, { version: pkg.version, cfg, release });
  await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  // File zip để nộp lên cửa hàng (Edge) hoặc để ký (Firefox).
  const zipName = `dhltab-${target}-${pkg.version}.zip`;
  const webExt = join(ROOT, 'node_modules/web-ext/bin/web-ext.js');
  execFileSync(process.execPath, [webExt, 'build', '--source-dir', out, '--artifacts-dir', join(ROOT, 'dist'),
    '--filename', zipName, '--overwrite-dest'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  results.push(`${target}: dist/${target}/  và  dist/${zipName}`);
}

console.log(`DHLtab ${pkg.version} (${release ? 'bản phát hành' : 'bản thử'}, commit ${commit})`);
for (const line of results) console.log('  ' + line);
