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

test('mọi id mà options.js lấy bằng $("...") đều có trong options.html, và options.html trỏ đúng file', async () => {
  const html = await readFile(join(SRC, 'options.html'), 'utf8');
  const js = await readFile(join(SRC, 'options.js'), 'utf8');
  for (const m of js.matchAll(/\$\('([^']+)'\)/g)) {
    assert.ok(html.includes(`id="${m[1]}"`), `options.js dùng #${m[1]} nhưng HTML không có`);
  }
  for (const m of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
    assert.ok(existsSync(join(SRC, m[1])), `options.html trỏ tới ${m[1]} nhưng không có`);
  }
});

test('content script và manifest: file được khai báo đều tồn tại, content script không dùng import/export', async () => {
  const { makeManifest } = await import('../scripts/lib/manifest.mjs');
  const cfg = JSON.parse(await readFile(new URL('../config/release.json', import.meta.url), 'utf8'));
  for (const target of ['firefox', 'edge']) {
    const m = makeManifest(target, { version: '1.0.0', cfg });
    for (const cs of m.content_scripts) for (const f of cs.js) assert.ok(existsSync(join(SRC, f)), `${target}: thiếu ${f}`);
    assert.ok(existsSync(join(SRC, m.options_ui.page)));
    assert.ok(existsSync(join(SRC, 'background.js')));
    assert.ok(m.permissions.includes('contextMenus') && m.permissions.includes('clipboardWrite'));
    assert.deepEqual(m.host_permissions, ['<all_urls>']);
    assert.ok(m.commands['open-popup'] && m.commands['toggle-auto-popup']);
    for (const c of Object.values(m.commands)) assert.ok(c.description, 'mỗi lệnh cần mô tả');
    assert.ok(m.commands['open-popup'].suggested_key.default && m.commands['toggle-auto-popup'].suggested_key.default);
    assert.ok(m.commands['open-popout'] && m.commands['toggle-float-button']);
  }
  for (const f of ['content/common.js', 'content/search.js', 'content/popout.js', 'lib/search-core.js']) {
    const text = await readFile(join(SRC, f), 'utf8');
    assert.ok(!/^\s*(import|export)\s/m.test(text), `${f} là script thường, không được dùng import/export`);
  }
});

test('background.js không dùng API chỉ có ở một trình duyệt mà không qua adapter', async () => {
  for (const f of await walk(SRC)) {
    if (!f.endsWith('.js')) continue;
    const text = await readFile(f, 'utf8');
    assert.ok(!/\bbrowser\.(tabs|storage|runtime|windows|menus|contextMenus|commands)\b/.test(text.replace(/\/\/.*$/gm, '')) || f.endsWith('adapter.js') || f.includes('content'),
      `${f} gọi thẳng browser.*, hãy dùng api từ lib/adapter.js`);
  }
});
