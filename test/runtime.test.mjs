// Kiểm thử logic chạy trong extension bằng một bản giả lập API trình duyệt (không cần mở trình duyệt thật).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

function makeFakeApi() {
  const store = {};
  const listeners = { clicked: [], installed: [], startup: [] };
  const calls = { created: [], updated: [], windowsUpdated: [] };
  let tabs = [];
  const api = {
    runtime: {
      getManifest: () => ({ version: '0.0.1' }),
      getURL: (p) => `moz-extension://abc/${p}`,
      onInstalled: { addListener: (f) => listeners.installed.push(f) },
      onStartup: { addListener: (f) => listeners.startup.push(f) },
    },
    action: { onClicked: { addListener: (f) => listeners.clicked.push(f) } },
    storage: {
      local: {
        async get(keys) {
          if (keys === null) return structuredClone(store);
          const list = typeof keys === 'string' ? [keys] : keys;
          return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
        },
        async set(obj) { Object.assign(store, structuredClone(obj)); },
        async remove(k) { delete store[k]; },
        async clear() { for (const k of Object.keys(store)) delete store[k]; },
      },
    },
    tabs: {
      async query() { return tabs; },
      async create(o) { calls.created.push(o); },
      async update(id, o) { calls.updated.push([id, o]); },
    },
    windows: { async update(id, o) { calls.windowsUpdated.push([id, o]); } },
  };
  return { api, store, listeners, calls, setTabs: (t) => { tabs = t; } };
}

// Module adapter đọc globalThis.browser đúng một lần lúc nạp, nên dùng MỘT bản giả lập duy nhất
// cho cả file test và chỉ làm sạch dữ liệu giữa các bài (giữ nguyên các listener đã đăng ký).
const fake = makeFakeApi();
globalThis.browser = fake.api;

beforeEach(() => {
  for (const k of Object.keys(fake.store)) delete fake.store[k];
  fake.calls.created.length = 0;
  fake.calls.updated.length = 0;
  fake.calls.windowsUpdated.length = 0;
  fake.setTabs([]);
});

const load = (path) => import(path);

test('meta: ghi nhận cài mới rồi cập nhật, lưu cả phiên bản trước', async () => {
  const meta = await load('../src/lib/meta.js');
  await meta.recordInstall({ reason: 'install' }, '0.0.1', 1000);
  await meta.recordInstall({ reason: 'update', previousVersion: '0.0.1' }, '0.0.2', 2000);
  const m = await meta.getMeta();
  assert.equal(m.installedAt, 1000);
  assert.equal(m.history.length, 2);
  assert.deepEqual(m.history[1], { version: '0.0.2', reason: 'update', previousVersion: '0.0.1', at: 2000 });
});

test('meta: lịch sử bị cắt ở 50 mục, đếm lượt mở và khởi động', async () => {
  const meta = await load('../src/lib/meta.js');
  for (let i = 0; i < 60; i++) await meta.recordInstall({ reason: 'update' }, `0.0.${i}`, i);
  await meta.bumpOpens(); await meta.bumpOpens(); await meta.recordStartup();
  const m = await meta.getMeta();
  assert.equal(m.history.length, 50);
  assert.equal(m.opens, 2);
  assert.equal(m.startups, 1);
});

test('sao lưu: xuất rồi nhập lại cho đúng dữ liệu, và hoàn tác được', async () => {
  const backup = await load('../src/lib/backup.js');
  fake.store.a = { x: 1 };
  fake.store.b = 'hai';
  const exported = await backup.exportAll(0);
  assert.equal(exported.format, 'dhltab-backup');
  assert.deepEqual(exported.data, { a: { x: 1 }, b: 'hai' });

  fake.store.a = { x: 999 };
  fake.store.c = 'mới';
  await backup.importAll(exported);
  assert.deepEqual(fake.store.a, { x: 1 });
  assert.equal(fake.store.c, undefined);

  await backup.undoImport();
  assert.deepEqual(fake.store.a, { x: 999 });
  assert.equal(fake.store.c, 'mới');
  assert.equal(await backup.hasStash(), null);
});

test('sao lưu: từ chối file sai định dạng hoặc từ phiên bản mới hơn, không đụng dữ liệu cũ', async () => {
  const backup = await load('../src/lib/backup.js');
  fake.store.keep = 1;
  await assert.rejects(() => backup.importAll({ hello: 'world' }), /không phải bản sao lưu/);
  await assert.rejects(() => backup.importAll({ format: 'dhltab-backup', formatVersion: 99, data: {} }), /mới hơn/);
  await assert.rejects(() => backup.importAll(null), /JSON hợp lệ/);
  assert.equal(fake.store.keep, 1);
});

test('nền: bấm nút toolbar mở trang quản lý; nếu đã mở thì chỉ đưa lên trước', async () => {
  await load('../src/background.js');
  assert.equal(fake.listeners.clicked.length, 1);

  fake.setTabs([{ id: 1, windowId: 1, url: 'https://example.com/' }]);
  await fake.listeners.clicked[0]();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(fake.calls.created, [{ url: 'moz-extension://abc/manager.html' }]);

  fake.setTabs([{ id: 7, windowId: 3, url: 'moz-extension://abc/manager.html' }]);
  await fake.listeners.clicked[0]();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fake.calls.created.length, 1);
  assert.deepEqual(fake.calls.updated, [[7, { active: true }]]);
  assert.deepEqual(fake.calls.windowsUpdated, [[3, { focused: true }]]);
});

test('nền: sự kiện cài đặt được ghi vào lịch sử', async () => {
  await load('../src/background.js');
  await fake.listeners.installed[0]({ reason: 'install' });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fake.store.meta.history[0].reason, 'install');
});
