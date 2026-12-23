// Ký bản Firefox ở chế độ "unlisted" (tự phân phối) qua addons.mozilla.org.
// Cần biến môi trường WEB_EXT_API_KEY và WEB_EXT_API_SECRET (lấy ở trang API keys của Mozilla).
import { copyFile, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));

for (const v of ['WEB_EXT_API_KEY', 'WEB_EXT_API_SECRET']) {
  if (!process.env[v]) {
    console.error(`Thiếu biến môi trường ${v}. Xem README.md, phần "Khóa ký của Mozilla".`);
    process.exit(1);
  }
}

const manifest = JSON.parse(await readFile(join(ROOT, 'dist/firefox/manifest.json'), 'utf8'));
if (manifest.version !== pkg.version) {
  console.error('dist/firefox chưa khớp phiên bản. Chạy: npm run build:release');
  process.exit(1);
}
if (!manifest.browser_specific_settings?.gecko?.update_url) {
  console.error('Bản build chưa có update_url. Hãy dùng: npm run build:release (sau khi điền config/release.json).');
  process.exit(1);
}

const work = join(ROOT, 'dist/signing');
await rm(work, { recursive: true, force: true });
await mkdir(work, { recursive: true });

const webExt = join(ROOT, 'node_modules/web-ext/bin/web-ext.js');
execFileSync(process.execPath, [webExt, 'sign', '--channel', 'unlisted',
  '--source-dir', join(ROOT, 'dist/firefox'), '--artifacts-dir', work,
  '--api-key', process.env.WEB_EXT_API_KEY, '--api-secret', process.env.WEB_EXT_API_SECRET,
  '--approval-timeout', '900000'], { cwd: ROOT, stdio: 'inherit' });

const xpi = (await readdir(work)).find((f) => f.endsWith('.xpi'));
if (!xpi) {
  console.error('Không thấy file .xpi sau khi ký.');
  process.exit(1);
}
const signedDir = join(ROOT, 'dist/signed');
await mkdir(signedDir, { recursive: true });
const target = join(signedDir, `dhltab-${pkg.version}.xpi`);
await copyFile(join(work, xpi), target);
console.log(`Đã ký: ${target}`);
