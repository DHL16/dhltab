import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeFakeApi } from './helpers/fake-api.mjs';

const fake = makeFakeApi();
globalThis.browser = fake.api;
beforeEach(() => fake.reset());

await import('../src/lib/search-core.js');
const C = globalThis.DHL_SEARCH;
const store = await import('../src/lib/search-store.js');
const tabSearch = await import('../src/lib/tab-search.js');
const shortcuts = await import('../src/lib/shortcuts.js');
await import('../src/background.js');

// ---------- phần lõi: vị trí neo ----------
test('vị trí neo: đổi qua lại giữa tọa độ và góc+độ lệch cho kết quả giống nhau ở mọi góc', () => {
  const size = { w: 40, h: 30 };
  for (const p of [{ x: 10, y: 10 }, { x: 900, y: 20 }, { x: 15, y: 700 }, { x: 950, y: 720 }]) {
    const a = C.pointToAnchor(p, size, 1000, 760);
    assert.deepEqual(C.anchorToPoint(a, size, 1000, 760), p);
  }
  assert.equal(C.pointToAnchor({ x: 5, y: 5 }, size, 1000, 760).corner, 'tl');
  assert.equal(C.pointToAnchor({ x: 950, y: 720 }, size, 1000, 760).corner, 'br');
});

test('vị trí neo: giữ nguyên khoảng cách tới góc khi đổi kích thước cửa sổ, và luôn nằm trong màn hình', () => {
  const size = { w: 36, h: 36 };
  const a = { corner: 'br', dx: 20, dy: 80 };
  assert.deepEqual(C.anchorToPoint(a, size, 1000, 800), { x: 944, y: 684 });
  assert.deepEqual(C.anchorToPoint(a, size, 500, 400), { x: 444, y: 284 });
  const tiny = C.anchorToPoint({ corner: 'br', dx: 900, dy: 900 }, size, 200, 100);
  assert.ok(tiny.x >= 0 && tiny.y >= 0);
  assert.deepEqual(C.anchorToPoint(null, size, 1000, 800), { x: 944, y: 684 }, 'không có dữ liệu thì dùng mặc định');
});

test('vị trí neo: hít vào cạnh khi thả gần cạnh', () => {
  const a = C.pointToAnchor({ x: 12, y: 300 }, { w: 36, h: 36 }, 1000, 800, { snap: true });
  assert.equal(a.dx, 8);
  const b = C.pointToAnchor({ x: 120, y: 300 }, { w: 36, h: 36 }, 1000, 800, { snap: true });
  assert.equal(b.dx, 120);
});

test('isFloatButtonAllowed: tắt hẳn, danh sách ẩn, danh sách chỉ hiện', () => {
  const s = (o) => C.normalizeSettings(o);
  assert.equal(C.isFloatButtonAllowed('https://a.example/', s({ floatButtonEnabled: false })), false);
  assert.equal(C.isFloatButtonAllowed('https://a.example/', s({})), true);
  assert.equal(C.isFloatButtonAllowed('https://a.example/x', s({ floatButtonSiteList: 'a.example/*' })), false);
  assert.equal(C.isFloatButtonAllowed('https://b.example/x', s({ floatButtonSiteList: 'a.example/*' })), true);
  assert.equal(C.isFloatButtonAllowed('https://a.example/x', s({ floatButtonSiteList: 'a.example/*', floatButtonSiteMode: 'only' })), true);
  assert.equal(C.isFloatButtonAllowed('https://b.example/x', s({ floatButtonSiteList: 'a.example/*', floatButtonSiteMode: 'only' })), false);
});

// ---------- tìm tab ----------
const T = (id, win, idx, title, url, last, extra = {}) => ({ id, windowId: win, index: idx, title, url, lastAccessed: last, active: false, ...extra });

test('findTabs: mọi từ phải khớp (không phân biệt hoa thường, tìm cả tiêu đề lẫn URL), mới dùng gần nhất lên đầu', async () => {
  fake.setTabs([
    T(1, 1, 0, 'Công thức Phở', 'https://food.example/pho', 100),
    T(2, 1, 1, 'Giá vàng hôm nay', 'https://news.example/gold', 300),
    T(3, 2, 0, 'Phở gà ngon', 'https://food.example/gà', 200, { discarded: true, pinned: true, favIconUrl: 'https://f/x.png' }),
  ]);
  const r = await tabSearch.findTabs('PHỞ food');
  assert.deepEqual(r.map((x) => x.tabId), [3, 1]);
  assert.equal(r[0].discarded, true);
  assert.equal(r[0].pinned, true);
  assert.equal(r[0].favIconUrl, 'https://f/x.png');
  assert.deepEqual((await tabSearch.findTabs('gold')).map((x) => x.tabId), [2]);
  assert.deepEqual((await tabSearch.findTabs('khong-co')).map((x) => x.tabId), []);
  assert.deepEqual((await tabSearch.findTabs('')).map((x) => x.tabId), [2, 3, 1], 'để trống: các tab dùng gần nhất');
});

test('findTabs: giới hạn số kết quả, bỏ tab của chính trang tìm, không tin giá trị limit bất thường', async () => {
  fake.setTabs(Array.from({ length: 300 }, (_, i) => T(i + 1, 1, i, `Tab ${i}`, `https://x.example/${i}`, i)));
  assert.equal((await tabSearch.findTabs('', { limit: 5 })).length, 5);
  assert.equal((await tabSearch.findTabs('', { limit: 99999 })).length, 200);
  assert.equal((await tabSearch.findTabs('', { limit: 'abc' })).length, 50);
  assert.equal((await tabSearch.findTabs('tab', { limit: 500, excludeTabId: 300 })).some((x) => x.tabId === 300), false);
});

test('focusTabById: chuyển tab rồi đưa window lên trước', async () => {
  await tabSearch.focusTabById(7, 3);
  assert.deepEqual(fake.calls.tabsUpdate, [[7, { active: true }]]);
  assert.deepEqual(fake.calls.windowsUpdate, [[3, { focused: true }]]);
});

// ---------- phần nền: các thông điệp và lệnh mới ----------
const ask = (msg, sender = { tab: { id: 5, windowId: 2 } }) => new Promise((resolve) => {
  const keep = fake.listeners.message[0](msg, sender, resolve);
  assert.equal(keep, true);
});

test('nền: dhl:find trả kết quả tìm tab; dhl:tab:focus chuyển tab', async () => {
  fake.setTabs([T(1, 1, 0, 'Alpha', 'https://a.example/', 1), T(5, 2, 0, 'Beta', 'https://b.example/', 2)]);
  const r = await ask({ type: 'dhl:find', query: 'a', limit: 10 });
  assert.deepEqual(r.results.map((x) => x.tabId).sort(), [1, 5]);
  const only = await ask({ type: 'dhl:find', query: '', limit: 10, excludeSelf: true });
  assert.deepEqual(only.results.map((x) => x.tabId), [1]);
  const f = await ask({ type: 'dhl:tab:focus', tabId: 1, windowId: 1 });
  assert.equal(f.ok, true);
  assert.deepEqual(fake.calls.tabsUpdate, [[1, { active: true }]]);
});

test('nền: chữ bôi đen trong iframe được chuyển cho khung chính (frameId 0) của đúng tab', async () => {
  const r = await ask({ type: 'dhl:popout:forward', text: 'từ iframe' }, { tab: { id: 42 } });
  assert.equal(r.ok, true);
  assert.deepEqual(fake.calls.sentToTabs, [[42, { type: 'dhl:popout:open', text: 'từ iframe', fromSelection: true }, { frameId: 0 }]]);
  assert.equal(fake.listeners.message[0]({ type: 'dhl:popout:forward', text: 'x' }, {}, () => {}), false, 'không có tab thì bỏ qua');
});

test('nền: dhl:options:open mở trang cài đặt', async () => {
  const r = await ask({ type: 'dhl:options:open' });
  assert.equal(r.ok, true);
  assert.ok(fake.calls.tabsCreate.some((c) => c.options));
});

test('nền: lệnh open-popout gửi cho tab đang xem; toggle-float-button đảo cài đặt', async () => {
  fake.setTabs([{ id: 9, active: true }]);
  await fake.listeners.command[0]('open-popout');
  assert.deepEqual(fake.calls.sentToTabs, [[9, { type: 'dhl:cmd:open-popout' }]]);
  assert.equal((await store.loadSearch()).settings.floatButtonEnabled, true);
  await fake.listeners.command[0]('toggle-float-button');
  assert.equal((await store.loadSearch()).settings.floatButtonEnabled, false);
  await fake.listeners.command[0]('toggle-float-button');
  assert.equal((await store.loadSearch()).settings.floatButtonEnabled, true);
});

// ---------- ShortcutKey ----------
test('validateShortcut: nhận phím hợp lệ, từ chối phím sai kèm lý do', () => {
  for (const ok of ['Ctrl+Shift+Y', 'Alt+K', 'Ctrl+Alt+Z', 'Alt+Shift+F5', 'Ctrl+Comma', 'Command+Shift+Space', 'F8', 'MacCtrl+Up']) assert.equal(shortcuts.validateShortcut(ok), null, ok);
  assert.match(shortcuts.validateShortcut(''), /Chưa nhập/);
  assert.match(shortcuts.validateShortcut('Y'), /Cần Ctrl hoặc Alt/);
  assert.match(shortcuts.validateShortcut('Shift+Y'), /Cần Ctrl hoặc Alt/);
  assert.match(shortcuts.validateShortcut('Ctrl+Shift+Alt+Y'), /Tối đa hai/);
  assert.match(shortcuts.validateShortcut('Ctrl+Ctrl+Y'), /lặp/);
  assert.match(shortcuts.validateShortcut('Win+Y'), /bổ trợ chỉ gồm/);
  assert.match(shortcuts.validateShortcut('Ctrl+y'), /không hợp lệ/);
  assert.match(shortcuts.validateShortcut('Ctrl+F13'), /không hợp lệ/);
});

test('buildShortcutGroups: đủ các nhóm, phím tắt công cụ lấy từ danh sách công cụ, phím bổ trợ popout theo cài đặt', () => {
  const settings = C.normalizeSettings({ popoutShortcutModifier: 'ctrl' });
  const groups = shortcuts.buildShortcutGroups({
    commands: [{ name: 'open-popup', description: 'Mở popup', shortcut: 'Ctrl+Shift+Space' }, { name: 'open-popout', description: 'Mở popout', shortcut: '' }, { name: '_execute_action', shortcut: '' }],
    engines: C.defaultEngines(),
    settings,
  });
  assert.deepEqual(groups.map((g) => g.id), ['commands', 'bubble', 'popout', 'engines']);
  assert.deepEqual(groups[0].rows.map((r) => r.command), ['open-popup', 'open-popout'], 'bỏ lệnh nội bộ _execute_action');
  assert.equal(groups[0].rows[1].keys, '');
  assert.ok(groups[2].rows.some((r) => r.keys === 'Ctrl+chữ cái'));
  const g = groups[3].rows.find((r) => r.name === 'Google');
  assert.equal(g.keys, 'G');
  assert.equal(groups[3].rows.some((r) => r.name === 'Separator'), false);
});

test('filterGroups: lọc theo tên hoặc phím, bỏ nhóm rỗng', () => {
  const groups = shortcuts.buildShortcutGroups({ commands: [], engines: C.defaultEngines(), settings: C.defaultSettings() });
  const byKey = shortcuts.filterGroups(groups, 'esc');
  assert.ok(byKey.length >= 2);
  assert.ok(byKey.every((g) => g.rows.length > 0));
  assert.equal(shortcuts.filterGroups(groups, '').length, groups.length);
  assert.deepEqual(shortcuts.filterGroups(groups, 'zzzkhongco'), []);
  const google = shortcuts.filterGroups(groups, 'google');
  assert.ok(google.some((g) => g.id === 'engines'));
});
