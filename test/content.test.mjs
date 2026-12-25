// Kiểm thử content script (bong bóng icon) trong jsdom với API trình duyệt giả.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const coreSrc = await readFile(new URL('../src/lib/search-core.js', import.meta.url), 'utf8');
const contentSrc = await readFile(new URL('../src/content/search.js', import.meta.url), 'utf8');
globalThis.eval?.call(null, ''); // đảm bảo eval toàn cục có sẵn
await import('../src/lib/search-core.js');
const C = globalThis.DHL_SEARCH;

const wait = (ms = 25) => new Promise((r) => setTimeout(r, ms));

async function setup({ settings = {}, engines = null, url = 'https://page.example/', icons = {} } = {}) {
  const dom = new JSDOM('<!doctype html><body><p id="p">Hello world</p><input id="inp" value="typed text here"><textarea id="ta"></textarea></body>',
    { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const store = { search: { settings: { ...C.defaultSettings(), ...settings }, engines: engines ?? C.defaultEngines(), updatedAt: 1 } };
  const sent = [];
  const iconRequests = [];
  const listeners = { message: [], changed: [] };
  const state = { throwOnSend: null, icons: {} };
  state.icons = icons;
  w.browser = {
    runtime: {
      id: 'ext',
      sendMessage: (msg) => {
        if (state.throwOnSend) throw new Error(state.throwOnSend);
        if (msg.type === 'dhl:icons:get') { iconRequests.push(msg.urls); return Promise.resolve({ icons: state.icons }); }
        sent.push(msg);
        return Promise.resolve({ opened: 1 });
      },
      onMessage: { addListener: (f) => listeners.message.push(f) },
    },
    storage: {
      local: { get: async (k) => ({ [k]: structuredClone(store[k]) }) },
      onChanged: { addListener: (f) => listeners.changed.push(f) },
    },
  };
  w.Range.prototype.getBoundingClientRect = () => ({ left: 10, right: 100, top: 10, bottom: 30, width: 90, height: 20 });
  w.eval(coreSrc);
  w.eval(contentSrc);
  await wait();
  const doc = w.document;
  const select = (id = 'p') => {
    const range = doc.createRange();
    range.selectNodeContents(doc.getElementById(id).firstChild);
    const sel = w.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  };
  const mouse = (type, target = doc.getElementById('p'), init = {}) =>
    target.dispatchEvent(new w.MouseEvent(type, { bubbles: true, composed: true, cancelable: true, button: 0, clientX: 50, clientY: 20, ...init }));
  const key = (k, target = doc.body, init = {}) =>
    target.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...init }));
  const host = () => doc.querySelector('dhltab-search-bubble');
  const items = () => [...host().shadowRoot.querySelectorAll('.item')];
  const reconfigure = async (patch) => { Object.assign(store.search.settings, patch); for (const f of listeners.changed) f({ search: {} }, 'local'); await wait(); };
  return { w, doc, sent, iconRequests, listeners, store, state, select, mouse, key, host, items, reconfigure };
}

test('bôi đen chữ rồi nhả chuột thì hiện bong bóng với đúng các công cụ bật trong popup', async () => {
  const t = await setup();
  t.select();
  t.mouse('mouseup');
  await wait();
  assert.ok(t.host(), 'phải có bong bóng');
  const expected = C.defaultEngines().filter((e) => e.type !== 'separator' && e.enabledInPopup).length;
  assert.equal(t.items().length, expected);
  assert.equal(t.host().shadowRoot.querySelector('.field').value, 'Hello world');
  assert.equal(t.host().shadowRoot.querySelectorAll('.sep').length, 1);
});

test('không hiện khi không chọn gì, hoặc chọn quá ngắn/quá dài', async () => {
  const t = await setup({ settings: { minSelectedCharacters: 20 } });
  t.mouse('mouseup');
  await wait();
  assert.equal(t.host(), null, 'không có vùng chọn');
  t.select();
  t.mouse('mouseup');
  await wait();
  assert.equal(t.host(), null, 'ngắn hơn mức tối thiểu');
  await t.reconfigure({ minSelectedCharacters: 0, maxSelectedCharacters: 5 });
  t.mouse('mouseup');
  await wait();
  assert.equal(t.host(), null, 'dài hơn mức tối đa');
});

test('bấm chuột trái, giữa, phải vào công cụ gửi đúng hành vi cấu hình', async () => {
  const t = await setup({ settings: { mouseLeftButtonBehaviour: 'new-tab', mouseMiddleButtonBehaviour: 'new-window', mouseRightButtonBehaviour: 'this-tab' } });
  t.select();
  t.mouse('mouseup');
  await wait();
  const google = t.items().find((b) => b.dataset.id === 'default-google');
  t.mouse('mouseup', google, { button: 0 });
  t.mouse('mouseup', google, { button: 1 });
  t.mouse('mouseup', google, { button: 2 });
  assert.deepEqual(t.sent.map((m) => [m.type, m.itemId, m.text, m.behaviour]), [
    ['dhl:search:run', 'default-google', 'Hello world', 'new-tab'],
    ['dhl:search:run', 'default-google', 'Hello world', 'new-window'],
    ['dhl:search:run', 'default-google', 'Hello world', 'this-tab'],
  ]);
  assert.equal(t.sent[0].page.url, 'https://page.example/');
});

test('sửa chữ trong ô của bong bóng thì tìm bằng chữ đã sửa', async () => {
  const t = await setup();
  t.select();
  t.mouse('mouseup');
  await wait();
  const field = t.host().shadowRoot.querySelector('.field');
  field.value = 'chữ đã sửa';
  field.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  t.mouse('mouseup', t.items()[0], { button: 0 });
  assert.equal(t.sent[0].text, 'chữ đã sửa');
});

test('danh sách chặn website và chế độ chỉ cho phép', async () => {
  const t = await setup({ settings: { websiteBlocklist: 'page.example/*' } });
  t.select();
  t.mouse('mouseup');
  await wait();
  assert.equal(t.host(), null, 'bị chặn');
  await t.reconfigure({ blocklistMode: 'allow' });
  t.mouse('mouseup');
  await wait();
  assert.ok(t.host(), 'trong danh sách cho phép thì hiện');
});

test('phím tắt công cụ khi không có popup: chỉ chạy khi có chữ đang chọn, không chạy khi đang gõ chữ', async () => {
  const t = await setup({ settings: { shortcutBehaviour: 'new-bg-tab' } });
  t.key('g');
  assert.equal(t.sent.length, 0, 'chưa chọn gì thì bỏ qua');
  t.select();
  t.key('g');
  assert.equal(t.sent.length, 1);
  assert.equal(t.sent[0].itemId, 'default-google');
  assert.equal(t.sent[0].behaviour, 'new-bg-tab');
  t.key('g', t.doc.body, { ctrlKey: true });
  assert.equal(t.sent.length, 1, 'có phím bổ trợ thì không tính');
  t.key('q');
  assert.equal(t.sent.length, 1, 'phím không gán cho công cụ nào');

  const inp = t.doc.getElementById('inp');
  inp.focus();
  inp.setSelectionRange(0, 5);
  t.key('g', inp);
  assert.equal(t.sent.length, 1, 'đang ở trong ô nhập thì không cướp phím');

  await t.reconfigure({ useEngineShortcutWithoutPopup: false });
  t.doc.getElementById('inp').blur();
  t.select();
  t.key('g');
  assert.equal(t.sent.length, 1, 'đã tắt tùy chọn');
});

test('popup ở ô nhập văn bản: tôn trọng tùy chọn cho phép', async () => {
  const t = await setup({ settings: { allowPopupOnEditableFields: false } });
  const inp = t.doc.getElementById('inp');
  inp.focus();
  inp.setSelectionRange(0, 5);
  t.mouse('mouseup', inp);
  await wait();
  assert.equal(t.host(), null);
  await t.reconfigure({ allowPopupOnEditableFields: true });
  inp.focus();
  inp.setSelectionRange(0, 5);
  t.mouse('mouseup', inp);
  await wait();
  assert.ok(t.host());
  assert.equal(t.host().shadowRoot.querySelector('.field').value, 'typed');
});

test('Esc ẩn bong bóng, bấm ra ngoài ẩn, cuộn ẩn khi bật tùy chọn', async () => {
  const t = await setup({ settings: { hidePopupOnPageScroll: true } });
  t.select(); t.mouse('mouseup'); await wait();
  assert.ok(t.host());
  t.key('Escape');
  assert.equal(t.host(), null);

  t.select(); t.mouse('mouseup'); await wait();
  t.mouse('mousedown', t.doc.body);
  assert.equal(t.host(), null);

  t.select(); t.mouse('mouseup'); await wait();
  t.doc.dispatchEvent(new t.w.Event('scroll'));
  assert.equal(t.host(), null);
});

test('chế độ giữ phím bổ trợ và chế độ chỉ phím tắt', async () => {
  const t = await setup({ settings: { popupOpenBehaviour: 'auto-with-key', popupOpenKey: 'ctrl' } });
  t.select();
  t.mouse('mouseup');
  await wait();
  assert.equal(t.host(), null, 'không giữ phím thì không hiện');
  t.mouse('mouseup', t.doc.getElementById('p'), { ctrlKey: true });
  await wait();
  assert.ok(t.host());

  const s = await setup({ settings: { popupOpenBehaviour: 'shortcut-only' } });
  s.select(); s.mouse('mouseup'); await wait();
  assert.equal(s.host(), null);
  for (const f of s.listeners.message) f({ type: 'dhl:cmd:open-popup' });
  assert.ok(s.host(), 'lệnh phím tắt luôn mở được');
});

test('phím tắt "mở popup" bỏ qua danh sách chặn và cả tùy chọn tự động đã tắt', async () => {
  const t = await setup({ settings: { websiteBlocklist: 'page.example/*', autoPopupDisabled: true } });
  t.select();
  t.mouse('mouseup');
  await wait();
  assert.equal(t.host(), null);
  for (const f of t.listeners.message) f({ type: 'dhl:cmd:open-popup' });
  assert.ok(t.host());
});

test('Sao chép vào clipboard được xử lý ngay trong trang, không gửi lên nền', async () => {
  const t = await setup();
  const copied = [];
  Object.defineProperty(t.w.navigator, 'clipboard', { value: { writeText: async (x) => { copied.push(x); } }, configurable: true });
  t.select();
  t.mouse('mouseup');
  await wait();
  const copy = t.items().find((b) => b.dataset.id === 'default-copy');
  t.mouse('mouseup', copy, { button: 0 });
  assert.deepEqual(copied, ['Hello world']);
  assert.equal(t.sent.length, 0);
});

test('tự sao chép khi popup hiện, theo tùy chọn', async () => {
  const t = await setup({ settings: { autoCopyToClipboard: 'on-popup' } });
  const copied = [];
  Object.defineProperty(t.w.navigator, 'clipboard', { value: { writeText: async (x) => { copied.push(x); } }, configurable: true });
  t.select();
  t.mouse('mouseup');
  await wait();
  assert.deepEqual(copied, ['Hello world']);
});

test('Tab chọn icon rồi Enter mở bằng hành vi phím tắt', async () => {
  const t = await setup({ settings: { shortcutBehaviour: 'new-bg-tab-next' } });
  t.select(); t.mouse('mouseup'); await wait();
  t.key('Tab');
  t.key('Tab');
  t.key('Enter');
  assert.equal(t.sent.length, 1);
  assert.equal(t.sent[0].itemId, C.defaultEngines().filter((e) => e.type !== 'separator')[1].id);
  assert.equal(t.sent[0].behaviour, 'new-bg-tab-next');
});

test('đổi cài đặt (storage thay đổi) thì bong bóng dựng lại theo cấu hình mới', async () => {
  const t = await setup({ settings: { itemDisplay: 'icons' } });
  t.select(); t.mouse('mouseup'); await wait();
  assert.equal(t.host().shadowRoot.querySelectorAll('.name').length, 0);
  await t.reconfigure({ itemDisplay: 'icons-names' });
  assert.equal(t.host(), null, 'bong bóng cũ bị đóng khi đổi cấu hình');
  t.select(); t.mouse('mouseup'); await wait();
  assert.ok(t.host().shadowRoot.querySelectorAll('.name').length > 0);
});

test('extension bị cập nhật/gỡ giữa chừng: nội dung trang không lỗi, bong bóng tự dọn', async () => {
  const t = await setup();
  t.select(); t.mouse('mouseup'); await wait();
  t.state.throwOnSend = 'Extension context invalidated.';
  t.mouse('mouseup', t.items()[0], { button: 0 });
  assert.equal(t.host(), null);
  t.select(); t.mouse('mouseup'); await wait();
  assert.equal(t.host(), null, 'sau khi ngắt kết nối thì không hiện nữa');
});

test('CSS tùy chỉnh chỉ được thêm khi bật, và vị trí được giữ trong màn hình', async () => {
  const t = await setup({ settings: { useCustomPopupCSS: true, customPopupCSS: '.item{outline:1px solid red}', popupOffsetX: 5000 } });
  t.select(); t.mouse('mouseup'); await wait();
  const css = t.host().shadowRoot.querySelector('style').textContent;
  assert.ok(css.includes('outline:1px solid red'));
  const left = parseInt(t.host().shadowRoot.querySelector('.popup').style.left, 10);
  assert.ok(left >= 4 && left <= 1024, `left=${left} phải nằm trong màn hình`);
  const off = await setup({ settings: { useCustomPopupCSS: false, customPopupCSS: '.item{outline:1px solid red}' } });
  off.select(); off.mouse('mouseup'); await wait();
  assert.equal(off.host().shadowRoot.querySelector('style').textContent.includes('outline:1px solid red'), false);
});

test('icon: dùng bản data: do phần nền tải sẵn thay vì tải trực tiếp từ website (tránh bị CSP của trang chặn)', async () => {
  const remote = 'https://www.google.com/s2/favicons?domain=www.google.com&sz=64';
  const t = await setup({ icons: { [remote]: 'data:image/png;base64,AAAA' } });
  assert.ok(t.iconRequests.length >= 1, 'content script phải xin phần nền tải icon');
  assert.ok(t.iconRequests[0].every((u) => /^https?:\/\//.test(u)));
  assert.ok(t.iconRequests[0].includes(remote));
  t.select(); t.mouse('mouseup'); await wait();
  const google = t.items().find((b) => b.dataset.id === 'default-google');
  assert.equal(google.querySelector('img').src, 'data:image/png;base64,AAAA');
  const bing = t.items().find((b) => b.dataset.id === 'default-bing');
  assert.ok(bing.querySelector('img').src.startsWith('https://www.google.com/s2/favicons'), 'chưa có bản nhúng thì dùng URL gốc');
});
