// Kiểm tra tĩnh: mọi import tương đối đều trỏ tới file có thật; trang HTML trỏ đúng script và CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../src');

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

test('mọi import trong src đều tồn tại', async () => {
  const files = (await walk(SRC)).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 0);
  for (const f of files) {
    const text = await readFile(f, 'utf8');
    for (const m of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      assert.ok(existsSync(resolve(dirname(f), m[1])), `${f} import thiếu ${m[1]}`);
    }
  }
});

test('manager.html trỏ tới các file có thật và không dùng script nội tuyến', async () => {
  const html = await readFile(join(SRC, 'manager.html'), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    assert.ok(existsSync(join(SRC, m[1])), `manager.html trỏ tới ${m[1]} nhưng không có`);
  }
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(html), 'Manifest V3 cấm script nội tuyến');
});

test('mọi id mà manager.js lấy bằng $("...") đều có trong manager.html', async () => {
  const html = await readFile(join(SRC, 'manager.html'), 'utf8');
  const js = await readFile(join(SRC, 'manager.js'), 'utf8');
  for (const m of js.matchAll(/\$\('([^']+)'\)/g)) {
    assert.ok(html.includes(`id="${m[1]}"`), `manager.js dùng #${m[1]} nhưng HTML không có`);
  }
});
