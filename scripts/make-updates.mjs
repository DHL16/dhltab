// Đưa file .xpi đã ký vào docs/ (GitHub Pages) và cập nhật docs/updates.json.
//   node scripts/make-updates.mjs [đường-dẫn-xpi]   (mặc định dist/signed/dhltab-<phiên bản>.xpi)
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertReleaseConfig, pagesBase } from './lib/manifest.mjs';
import { mergeUpdates, sha256 } from './lib/updates.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
const cfg = JSON.parse(await readFile(join(ROOT, 'config/release.json'), 'utf8'));
assertReleaseConfig(cfg);

const xpiPath = resolve(process.argv[2] ?? join(ROOT, `dist/signed/dhltab-${pkg.version}.xpi`));
const xpi = await readFile(xpiPath);

const downloadDir = join(ROOT, 'docs/download');
await mkdir(downloadDir, { recursive: true });
await copyFile(xpiPath, join(downloadDir, `dhltab-${pkg.version}.xpi`));
await copyFile(xpiPath, join(downloadDir, 'dhltab.xpi')); // liên kết cài đặt cố định: .../download/dhltab.xpi

const updatesFile = join(ROOT, 'docs/updates.json');
let existing = null;
try { existing = JSON.parse(await readFile(updatesFile, 'utf8')); } catch { /* chưa có thì tạo mới */ }

const doc = mergeUpdates(existing, {
  id: cfg.geckoId,
  version: pkg.version,
  updateLink: `${pagesBase(cfg)}/download/dhltab-${pkg.version}.xpi`,
  updateHash: sha256(xpi),
});
await writeFile(updatesFile, JSON.stringify(doc, null, 2) + '\n');
console.log(`Đã cập nhật docs/updates.json với phiên bản ${pkg.version}`);
