// Dùng trong GitHub Actions: tag phải khớp phiên bản trong package.json (ví dụ tag v0.0.2 <-> "0.0.2").
import { readFile } from 'node:fs/promises';
const tag = process.argv[2] ?? '';
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
if (tag.replace(/^v/, '') !== pkg.version) {
  console.error(`Tag "${tag}" không khớp phiên bản trong package.json ("${pkg.version}").`);
  process.exit(1);
}
console.log(`Tag ${tag} khớp phiên bản ${pkg.version}.`);
