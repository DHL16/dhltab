import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeFakeApi } from './helpers/fake-api.mjs';

const fake = makeFakeApi();
globalThis.browser = fake.api;
beforeEach(() => fake.reset());

const store = await import('../src/lib/search-store.js');
const actions = await import('../src/lib/search-actions.js');
const menu = await import('../src/lib/search-menu.js');
await import('../src/background.js');
const C = globalThis.DHL_SEARCH;
const tab = { id: 5, index: 3, windowId: 2, url: 'https://page.example/', title: 'Trang' };

async function seed(engines, settings = {}) {
  const d = await store.loadSearch();
  await store.saveSearch({ settings: { ...d.settings, ...settings }, engines });
}
const eng = (id, name, host, extra = {}) => ({ id, type: 'engine', name, urlTemplate: `https://${host}/?q={searchTerms}`, ...extra });

test('runSearch: mở tab mới ở nền cạnh tab hiện tại, đúng URL đã mã hóa, có openerTabId', async () => {
  await seed([eng('a', 'A', 'a.example')]);
  const r = await actions.runSearch({ itemId: 'a', text: ' xin chào ', behaviour: 'new-bg-tab-next', tab });
  assert.equal(r.opened, 1);
  assert.deepEqual(fake.calls.tabsCreate, [{ windowId: 2, url: 'https://a.example/?q=xin%20ch%C3%A0o', active: false, index: 4, openerTabId: 5 }]);
});

test('runSearch: từng kiểu mở', async () => {
  await seed([eng('a', 'A', 'a.example')]);
  await actions.runSearch({ itemId: 'a', text: 'x', behaviour: 'new-tab', tab });
  assert.equal(fake.calls.tabsCreate[0].active, true);
  assert.equal(fake.calls.tabsCreate[0].index, 4);
  fake.clearCalls();
  await actions.runSearch({ itemId: 'a', text: 'x', behaviour: 'new-bg-tab', tab });
  assert.equal(fake.calls.tabsCreate[0].active, false);
  assert.equal(fake.calls.tabsCreate[0].index, undefined);
  fake.clearCalls();
  await actions.runSearch({ itemId: 'a', text: 'x', behaviour: 'this-tab', tab });
  assert.deepEqual(fake.calls.tabsUpdate, [[5, { url: 'https://a.example/?q=x' }]]);
  assert.equal(fake.calls.tabsCreate.length, 0);
  fake.clearCalls();
  await actions.runSearch({ itemId: 'a', text: 'x', behaviour: 'new-window', tab });
  assert.deepEqual(fake.calls.windowsCreate, [{ url: ['https://a.example/?q=x'] }]);
});

test('runSearch: nhóm mở nhiều tab theo thứ tự cạnh nhau, tab đầu được chuyển tới', async () => {
  await seed([eng('a', 'A', 'a.example'), eng('b', 'B', 'b.example'), { id: 'g', type: 'group', name: 'G', members: ['a', 'b'] }]);
  await actions.runSearch({ itemId: 'g', text: 'q', behaviour: 'new-tab', tab });
  assert.deepEqual(fake.calls.tabsCreate.map((c) => [c.url, c.active, c.index]), [['https://a.example/?q=q', true, 4], ['https://b.example/?q=q', false, 5]]);
});

test('runSearch: biến {pageUrl}, {pageTitle} được điền; mục không tồn tại và từ khóa rỗng được xử lý an toàn', async () => {
  await seed([{ id: 'p', type: 'engine', name: 'P', urlTemplate: 'https://p.example/?u={pageUrl}&t={pageTitle}&q={searchTerms}' }]);
  await actions.runSearch({ itemId: 'p', text: 'k', behaviour: 'new-bg-tab', page: { url: 'https://x.y/z', title: 'T' }, tab });
  assert.equal(fake.calls.tabsCreate[0].url, 'https://p.example/?u=https%3A%2F%2Fx.y%2Fz&t=T&q=k');
  const none = await actions.runSearch({ itemId: 'khong-co', text: 'k', behaviour: 'new-tab', tab });
  assert.equal(none.opened, 0);
});

test('runSearch: Open as link chỉ mở khi chữ là địa chỉ web hợp lệ', async () => {
  await seed(C.defaultEngines());
  assert.equal((await actions.runSearch({ itemId: 'default-openlink', text: 'example.com/a', behaviour: 'new-tab', tab })).opened, 1);
  assert.equal(fake.calls.tabsCreate[0].url, 'https://example.com/a');
  fake.clearCalls();
  assert.equal((await actions.runSearch({ itemId: 'default-openlink', text: 'javascript:alert(1)', behaviour: 'new-tab', tab })).opened, 0);
  assert.equal((await actions.runSearch({ itemId: 'default-openlink', text: 'xin chào', behaviour: 'new-tab', tab })).opened, 0);
  assert.equal(fake.calls.tabsCreate.length, 0);
});

test('openUrls: không bao giờ mở URL không phải http(s)', async () => {
  const r = await actions.openUrls(['javascript:alert(1)', 'file:///x', 'https://ok.example/'], 'new-bg-tab', tab);
  assert.equal(r.opened, 1);
  assert.equal(fake.calls.tabsCreate.length, 1);
});

test('menu chuột phải: xếp trong DHLtab, bỏ công cụ tắt, dọn dòng phân cách thừa, escape dấu &', async () => {
  await seed([
    { id: 's0', type: 'separator', name: 'S' },
    eng('a', 'Tom & Jerry', 'a.example'),
    { id: 's1', type: 'separator', name: 'S' },
    { id: 's2', type: 'separator', name: 'S' },
    eng('b', 'B', 'b.example', { enabledInContextMenu: false }),
    eng('c', 'C', 'c.example'),
    { id: 's3', type: 'separator', name: 'S' },
  ]);
  await menu.rebuildMenus();
  const ids = fake.calls.menus.map((m) => m.id);
  assert.deepEqual(ids, ['dhl-root', 'dhl-search', 'dhl-item:a', 'dhl-sep:s1', 'dhl-item:c']);
  assert.equal(fake.calls.menus[0].title, 'DHLtab');
  assert.equal(fake.calls.menus[1].parentId, 'dhl-root');
  assert.equal(fake.calls.menus[2].title, 'Tom && Jerry');
  assert.equal(fake.calls.menus[2].parentId, 'dhl-search');
});

test('menu chuột phải: tắt xếp chồng thì nằm ngoài; tắt hẳn thì không tạo gì', async () => {
  await seed([eng('a', 'A', 'a.example')], { contextMenuNested: false });
  await menu.rebuildMenus();
  assert.deepEqual(fake.calls.menus.map((m) => m.id), ['dhl-search', 'dhl-item:a']);
  assert.equal(fake.calls.menus[0].parentId, undefined);
  await seed([eng('a', 'A', 'a.example')], { enableEnginesInContextMenu: false });
  await menu.rebuildMenus();
  assert.equal(fake.calls.menus.length, 0);
});

test('menu chuột phải: chọn hành vi theo nút chuột (Firefox) và dùng nút trái khi không có thông tin nút (Edge)', async () => {
  await seed([eng('a', 'A', 'a.example')], { contextMenuItemBehaviour: 'new-tab', contextMenuItemMiddleButtonBehaviour: 'new-bg-tab', contextMenuItemRightButtonBehaviour: 'new-window' });
  await menu.onMenuClicked({ menuItemId: 'dhl-item:a', selectionText: 'hi', button: 1 }, tab);
  assert.equal(fake.calls.tabsCreate[0].active, false);
  fake.clearCalls();
  await menu.onMenuClicked({ menuItemId: 'dhl-item:a', selectionText: 'hi', button: 2 }, tab);
  assert.equal(fake.calls.windowsCreate.length, 1);
  fake.clearCalls();
  await menu.onMenuClicked({ menuItemId: 'dhl-item:a', selectionText: 'hi' }, tab);
  assert.equal(fake.calls.tabsCreate[0].active, true);
  fake.clearCalls();
  await menu.onMenuClicked({ menuItemId: 'khac:a', selectionText: 'hi' }, tab);
  assert.equal(fake.calls.tabsCreate.length, 0);
});

test('nền: nhận lệnh search từ content script, trả kết quả qua sendResponse', async () => {
  await seed([eng('a', 'A', 'a.example')]);
  const handler = fake.listeners.message[0];
  const result = await new Promise((resolve) => {
    const keep = handler({ type: 'dhl:search:run', itemId: 'a', text: 'q', behaviour: 'new-bg-tab', page: { url: 'u', title: 't' } }, { tab }, resolve);
    assert.equal(keep, true, 'phải trả true để giữ kênh trả lời');
  });
  assert.equal(result.opened, 1);
  assert.equal(handler({ type: 'khac' }, { tab }, () => {}), false);
});

test('nền: phím tắt open-popup gửi lệnh cho tab đang xem; toggle-auto-popup đảo cài đặt và cập nhật huy hiệu', async () => {
  fake.setTabs([{ id: 9, active: true }]);
  await fake.listeners.command[0]('open-popup');
  assert.deepEqual(fake.calls.sentToTabs, [[9, { type: 'dhl:cmd:open-popup' }]]);

  await fake.listeners.command[0]('toggle-auto-popup');
  assert.equal((await store.loadSearch()).settings.autoPopupDisabled, true);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(fake.calls.badge.at(-1).text, 'OFF');
  await fake.listeners.command[0]('toggle-auto-popup');
  assert.equal((await store.loadSearch()).settings.autoPopupDisabled, false);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(fake.calls.badge.at(-1).text, '');
});

test('nền: đổi công cụ thì menu tự dựng lại', async () => {
  await seed([eng('a', 'A', 'a.example')]);
  await new Promise((r) => setTimeout(r, 30));
  fake.calls.menus.length = 0;
  await seed([eng('a', 'A', 'a.example'), eng('z', 'Zed', 'z.example')]);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(fake.calls.menus.some((m) => m.id === 'dhl-item:z'));
});
