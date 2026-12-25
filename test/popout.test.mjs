// Kiểm thử nút 🔎 nổi, popout hai phần, bốn chế độ khi bôi đen và bong bóng ghim (jsdom).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, wait } from './helpers/content-env.mjs';

const tabs = [
  { tabId: 11, windowId: 1, title: 'Công thức nấu phở bò', url: 'https://food.example/pho', favIconUrl: '', active: false, discarded: false, pinned: false },
  { tabId: 12, windowId: 2, title: 'Pho mát tươi', url: 'https://cheese.example/', favIconUrl: '', active: false, discarded: true, pinned: false },
];
const ptr = (w, target, type, x, y) => target.dispatchEvent(new w.MouseEvent(type, { bubbles: true, composed: true, button: 0, clientX: x, clientY: y }));
// jsdom không có bố cục nên getBoundingClientRect luôn bằng 0; cho phần tử một hình chữ nhật lấy từ style inline.
const withRect = (node, size) => {
  node.getBoundingClientRect = () => {
    const l = parseFloat(node.style.left) || 0;
    const tp = parseFloat(node.style.top) || 0;
    const w = size?.w ?? (parseFloat(node.style.width) || 0);
    const h = size?.h ?? (parseFloat(node.style.height) || 0);
    return { left: l, top: tp, right: l + w, bottom: tp + h, width: w, height: h };
  };
  return node;
};
const click = (t, node) => { ptr(t.w, node, 'pointerdown', 5, 5); ptr(t.w, node, 'pointerup', 5, 5); };

// ---------- nút nổi ----------
test('nút 🔎 hiện mặc định; ẩn khi tắt, khi popout tắt, khi trang nằm trong danh sách ẩn, khi toàn màn hình', async () => {
  const t = await setup();
  assert.ok(t.popHost());
  const visible = () => t.pop('.fab').style.display !== 'none';
  assert.equal(visible(), true);
  await t.reconfigure({ floatButtonEnabled: false });
  assert.equal(visible(), false);
  await t.reconfigure({ floatButtonEnabled: true, floatButtonSiteList: 'page.example/*' });
  assert.equal(visible(), false, 'trang nằm trong danh sách ẩn');
  await t.reconfigure({ floatButtonSiteMode: 'only' });
  assert.equal(visible(), true, 'chế độ chỉ hiện trên các trang trong danh sách');
  await t.reconfigure({ floatButtonSiteList: 'khac.example/*' });
  assert.equal(visible(), false);
  await t.reconfigure({ floatButtonSiteMode: 'hide', floatButtonSiteList: '' });
  assert.equal(visible(), true);
  await t.reconfigure({ popoutEnabled: false });
  assert.equal(visible(), false);
  await t.reconfigure({ popoutEnabled: true });
  Object.defineProperty(t.doc, 'fullscreenElement', { value: t.doc.body, configurable: true });
  t.doc.dispatchEvent(new t.w.Event('fullscreenchange'));
  assert.equal(visible(), false, 'toàn màn hình thì ẩn');
  await t.reconfigure({ floatButtonHideInFullscreen: false });
  t.doc.dispatchEvent(new t.w.Event('fullscreenchange'));
  assert.equal(visible(), true);
});

test('nút 🔎 áp dụng kích thước và độ đậm đã chọn, mặc định neo góc dưới phải', async () => {
  const t = await setup({ settings: { floatButtonSize: 50, floatButtonOpacity: 40 } });
  const fab = t.pop('.fab');
  assert.equal(fab.style.width, '50px');
  assert.equal(fab.style.opacity, '0.4');
  assert.equal(parseInt(fab.style.left, 10), 1024 - 20 - 50);
  assert.equal(parseInt(fab.style.top, 10), 768 - 80 - 50);
});

test('kéo nút thì đổi vị trí và nhớ theo góc gần nhất; không kéo (chỉ bấm) thì mở popout', async () => {
  const t = await setup();
  const fab = withRect(t.pop('.fab'));
  ptr(t.w, fab, 'pointerdown', 980, 700);
  ptr(t.w, fab, 'pointermove', 400, 100);
  ptr(t.w, fab, 'pointerup', 400, 100);
  assert.equal(t.pop('.panel').classList.contains('open'), false, 'kéo không được mở popout');
  const saved = t.state.uiWrites.filter(([k]) => k === 'ui:float').at(-1)[1];
  assert.equal(saved.global.corner, 'tl');
  assert.ok(saved.global.dx > 300 && saved.global.dy < 150, JSON.stringify(saved));
  assert.deepEqual(saved.sites, {});

  click(t, fab);
  assert.equal(t.pop('.panel').classList.contains('open'), true, 'bấm không kéo thì mở');
  click(t, fab);
  assert.equal(t.pop('.panel').classList.contains('open'), false, 'bấm lần nữa thì đóng');
});

test('vị trí đã lưu được dùng lại; vị trí riêng của trang thắng vị trí chung', async () => {
  const t = await setup({ ui: { 'ui:float': { global: { corner: 'tl', dx: 100, dy: 50 }, sites: { 'page.example': { corner: 'tr', dx: 10, dy: 10 } } } } });
  const fab = t.pop('.fab');
  assert.equal(parseInt(fab.style.top, 10), 10);
  assert.equal(parseInt(fab.style.left, 10), 1024 - 10 - 36);
});

test('menu chuột phải của nút: ẩn trên trang này, ẩn mọi trang, vị trí riêng cho trang', async () => {
  const t = await setup();
  const fab = t.pop('.fab');
  fab.dispatchEvent(new t.w.MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 900, clientY: 600 }));
  const labels = t.popAll('.menu button').map((b) => b.textContent);
  assert.deepEqual(labels, ['Ẩn nút trên trang này', 'Ẩn nút trên mọi trang', 'Dùng vị trí riêng cho trang này', 'Mở cài đặt…']);
  t.popAll('.menu button')[0].click();
  await wait();
  assert.equal(t.store.search.settings.floatButtonSiteList, 'page.example/*');
  assert.ok(t.store.search.updatedAt > 1, 'phải đánh dấu thời điểm sửa để đồng bộ');
  await t.reconfigure({});
  assert.equal(t.pop('.fab').style.display, 'none');

  const t2 = await setup();
  t2.pop('.fab').dispatchEvent(new t2.w.MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
  t2.popAll('.menu button')[1].click();
  await wait();
  assert.equal(t2.store.search.settings.floatButtonEnabled, false);

  const t3 = await setup();
  t3.pop('.fab').dispatchEvent(new t3.w.MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
  t3.popAll('.menu button')[2].click();
  const f = t3.state.uiWrites.filter(([k]) => k === 'ui:float').at(-1)[1];
  assert.ok(f.sites['page.example']);
});

// ---------- popout ----------
test('mở popout: hiện ô nhập đã focus, hàng công cụ, tìm ngay các tab dùng gần đây', async () => {
  const t = await setup({ findResults: tabs });
  click(t, t.pop('.fab'));
  await wait();
  assert.ok(t.pop('.panel').classList.contains('open'));
  assert.equal(t.pop('.field'), t.pop('.field').getRootNode().activeElement, 'ô nhập phải đang giữ focus');
  assert.equal(t.findRequests.at(-1).query, '');
  assert.equal(t.popAll('.results .row').length, 2);
  assert.equal(t.popAll('.grid .item').length, t.store.search.engines.filter((e) => e.type !== 'separator' && e.enabledInPopup).length);
  assert.equal(t.pop('.count').textContent, '2 kết quả');
  assert.equal(t.popAll('.chip').filter((c) => c.disabled).length, 2, 'Web đã lưu và Bookmark chưa có ở giai đoạn này');
});

test('gõ từ khóa thì tìm lại (có độ trễ ngắn) và tô sáng phần khớp', async () => {
  const t = await setup({ findResults: tabs });
  click(t, t.pop('.fab'));
  const input = t.pop('.field');
  input.value = 'pho';
  input.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  await wait(220);
  assert.equal(t.findRequests.at(-1).query, 'pho');
  assert.equal(t.findRequests.at(-1).limit, 50);
  const marks = t.popAll('.results mark').map((m) => m.textContent.toLowerCase());
  assert.ok(marks.includes('pho'));
  assert.equal(t.popAll('.row')[0].classList.contains('active'), true, 'kết quả đầu được chọn sẵn khi có từ khóa');
});

test('mũi tên đổi kết quả đang chọn, Enter chuyển tới tab đó rồi đóng popout', async () => {
  const t = await setup({ findResults: tabs });
  click(t, t.pop('.fab'));
  const input = t.pop('.field');
  input.value = 'pho';
  input.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  await wait(220);
  const press = (k, init = {}) => input.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...init }));
  press('ArrowDown');
  assert.equal(t.popAll('.row')[1].classList.contains('active'), true);
  press('ArrowDown');
  assert.equal(t.popAll('.row')[0].classList.contains('active'), true, 'vòng lại đầu danh sách');
  press('ArrowUp');
  press('Enter');
  assert.deepEqual(JSON.parse(JSON.stringify(t.sent.at(-1))), { type: 'dhl:tab:focus', tabId: 12, windowId: 2 });
  assert.equal(t.pop('.panel').classList.contains('open'), false);
});

test('bấm công cụ trong popout: dùng hành vi riêng của popout, popout vẫn mở và giữ focus', async () => {
  const t = await setup({ settings: { popoutBehaviour: 'new-bg-tab' }, findResults: tabs });
  click(t, t.pop('.fab'));
  const input = t.pop('.field');
  input.value = 'xin chào';
  const google = t.popAll('.grid .item').find((b) => b.dataset.id === 'default-google');
  google.dispatchEvent(new t.w.MouseEvent('mouseup', { bubbles: true, composed: true, button: 0 }));
  assert.deepEqual(JSON.parse(JSON.stringify(t.sent.at(-1))), { type: 'dhl:search:run', itemId: 'default-google', text: 'xin chào', behaviour: 'new-bg-tab', page: { url: 'https://page.example/', title: '' } });
  assert.equal(t.pop('.panel').classList.contains('open'), true);
  assert.equal(t.pop('.field').getRootNode().activeElement, t.pop('.field'));
  google.dispatchEvent(new t.w.MouseEvent('mouseup', { bubbles: true, composed: true, button: 1 }));
  assert.equal(t.sent.at(-1).behaviour, 'new-bg-tab-next', 'chuột giữa dùng cài đặt chuột giữa chung');
});

test('từ khóa rỗng thì công cụ không làm gì; Copy to clipboard sao chép chữ đang nhập', async () => {
  const t = await setup({ findResults: tabs });
  const copied = [];
  Object.defineProperty(t.w.navigator, 'clipboard', { value: { writeText: async (x) => { copied.push(x); } }, configurable: true });
  click(t, t.pop('.fab'));
  const google = t.popAll('.grid .item').find((b) => b.dataset.id === 'default-google');
  google.dispatchEvent(new t.w.MouseEvent('mouseup', { bubbles: true, composed: true, button: 0 }));
  assert.equal(t.sent.filter((m) => m.type === 'dhl:search:run').length, 0);
  t.pop('.field').value = 'chép tôi';
  t.popAll('.grid .item').find((b) => b.dataset.id === 'default-copy').dispatchEvent(new t.w.MouseEvent('mouseup', { bubbles: true, composed: true, button: 0 }));
  assert.deepEqual(copied, ['chép tôi']);
});

test('phím tắt công cụ trong popout: Alt+chữ (đổi được phím bổ trợ), Ctrl+Enter chạy công cụ đầu tiên', async () => {
  const t = await setup({ findResults: tabs });
  click(t, t.pop('.fab'));
  const input = t.pop('.field');
  input.value = 'abc';
  const press = (init) => input.dispatchEvent(new t.w.KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init }));
  press({ key: 'g', code: 'KeyG', altKey: true });
  assert.equal(t.sent.at(-1).itemId, 'default-google');
  const n = t.sent.length;
  press({ key: 'g', code: 'KeyG' });
  press({ key: 'g', code: 'KeyG', ctrlKey: true });
  press({ key: 'g', code: 'KeyG', altKey: true, shiftKey: true });
  assert.equal(t.sent.length, n, 'sai phím bổ trợ thì không chạy');
  press({ key: 'Enter', ctrlKey: true });
  assert.equal(t.sent.at(-1).itemId, 'default-google');
  assert.equal(t.sent.at(-1).behaviour, 'new-bg-tab-next');

  await t.reconfigure({ popoutShortcutModifier: 'ctrl' });
  click(t, t.pop('.fab'));
  click(t, t.pop('.fab'));
  t.pop('.field').value = 'abc';
  const before = t.sent.length;
  t.pop('.field').dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'y', code: 'KeyY', ctrlKey: true, bubbles: true, composed: true, cancelable: true }));
  assert.equal(t.sent.length, before + 1);
  assert.equal(t.sent.at(-1).itemId, 'default-youtube');
});

test('phím gõ trong popout không lọt ra trang (không kích hoạt phím tắt của trang hay phím tắt công cụ)', async () => {
  const t = await setup({ findResults: tabs });
  const pageSaw = [];
  t.doc.addEventListener('keydown', (e) => pageSaw.push(e.key));
  t.select();
  click(t, t.pop('.fab'));
  const input = t.pop('.field');
  input.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'g', bubbles: true, composed: true, cancelable: true }));
  assert.deepEqual(pageSaw, []);
  assert.equal(t.sent.filter((m) => m.type === 'dhl:search:run').length, 0, 'gõ chữ g không được tính là phím tắt công cụ');
});

test('đóng popout: nút ✕, Esc, bấm ra ngoài; mỗi cách có thể tắt trong cài đặt', async () => {
  const t = await setup({ findResults: tabs });
  const isOpen = () => t.pop('.panel').classList.contains('open');
  const esc = () => t.pop('.field').dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));

  click(t, t.pop('.fab'));
  t.pop('.close').click();
  assert.equal(isOpen(), false, 'nút ✕');

  click(t, t.pop('.fab'));
  esc();
  assert.equal(isOpen(), false, 'Esc');

  click(t, t.pop('.fab'));
  t.mouse('mousedown', t.doc.body);
  assert.equal(isOpen(), false, 'bấm ra ngoài');

  await t.reconfigure({ popoutCloseOnEsc: false, popoutCloseOnOutsideClick: false });
  click(t, t.pop('.fab'));
  esc();
  t.mouse('mousedown', t.doc.body);
  assert.equal(isOpen(), true, 'đã tắt hai cách đóng này thì chỉ còn nút ✕');
  t.pop('.close').click();
  assert.equal(isOpen(), false);
});

test('vị trí mở theo vị trí nút: nút ở góc dưới phải mở lên trên sang trái, nút ở góc trên trái mở xuống dưới sang phải', async () => {
  const t = await setup({ findResults: tabs });
  t.mouse('mousemove', t.doc.body, { clientX: 980, clientY: 700 });
  click(t, t.pop('.fab'));
  assert.equal(t.pop('.panel').dataset.dir, 'up-left');
  assert.equal(t.pop('.panel').classList.contains('up'), true);
  assert.equal(t.pop('.resize').className, 'resize tl', 'tay nắm đổi kích thước nằm ở góc xa nút');
  t.pop('.close').click();

  const t2 = await setup({ findResults: tabs });
  t2.mouse('mousemove', t2.doc.body, { clientX: 30, clientY: 30 });
  click(t2, t2.pop('.fab'));
  assert.equal(t2.pop('.panel').dataset.dir, 'down-right');
  assert.equal(t2.pop('.panel').classList.contains('down'), true);
  assert.equal(t2.pop('.resize').className, 'resize br');
});

test('đổi kích thước bằng kéo góc: có giới hạn nhỏ nhất, lưu lại, lần sau mở đúng cỡ đó', async () => {
  const t = await setup({ findResults: tabs });
  t.mouse('mousemove', t.doc.body, { clientX: 980, clientY: 700 });
  click(t, t.pop('.fab'));
  const handle = t.pop('.resize');
  const panel = withRect(t.pop('.panel'));
  const w0 = parseInt(panel.style.width, 10);
  ptr(t.w, handle, 'pointerdown', 10, 10);
  ptr(t.w, handle, 'pointermove', 10, 10);
  ptr(t.w, handle, 'pointerup', 10, 10);
  assert.ok(parseInt(panel.style.width, 10) >= 300, 'không nhỏ hơn mức tối thiểu');
  assert.ok(parseInt(panel.style.height, 10) >= 190);
  assert.notEqual(parseInt(panel.style.width, 10), w0);
  const saved = t.state.uiWrites.filter(([k]) => k === 'ui:popout').at(-1)[1];
  assert.equal(saved.w, parseInt(panel.style.width, 10));
});

test('kích thước đã lưu được dùng lại, kéo đường ngăn lưu chiều cao phần gần nút', async () => {
  const t = await setup({ findResults: tabs, ui: { 'ui:popout': { w: 600, h: 500, nearHeight: 150 } } });
  click(t, t.pop('.fab'));
  assert.equal(t.pop('.panel').style.width, '600px');
  assert.equal(t.pop('.panel').style.height, '500px');
  assert.equal(t.pop('.near').style.height, '150px');
  withRect(t.pop('.panel'));
  const divider = t.pop('.divider');
  ptr(t.w, divider, 'pointerdown', 0, 0);
  ptr(t.w, divider, 'pointermove', 0, 0);
  ptr(t.w, divider, 'pointerup', 0, 0);
  const saved = t.state.uiWrites.filter(([k]) => k === 'ui:popout').at(-1)[1];
  assert.ok(saved.nearHeight >= 70);
});

// ---------- bốn chế độ khi bôi đen ----------
async function selectAndReact(t) {
  t.select();
  t.mouse('mouseup');
  await wait();
}

test('chế độ "chỉ bong bóng": có bong bóng, không có popout', async () => {
  const t = await setup({ settings: { selectionMode: 'bubble', floatButtonEnabled: false }, findResults: tabs });
  await selectAndReact(t);
  assert.ok(t.host());
  assert.equal(t.popHost()?.shadowRoot.querySelector('.panel.open') ?? null, null);
});

test('chế độ "chỉ popout": popout mở với chữ đã bôi đen, không có bong bóng', async () => {
  const t = await setup({ settings: { selectionMode: 'popout' }, findResults: tabs });
  await selectAndReact(t);
  assert.equal(t.host(), null);
  assert.ok(t.pop('.panel').classList.contains('open'));
  assert.equal(t.pop('.field').value, 'Hello world');
  assert.equal(t.findRequests.at(-1).query, 'Hello world');
});

test('chế độ "cả hai": bong bóng và popout cùng hiện', async () => {
  const t = await setup({ settings: { selectionMode: 'both' }, findResults: tabs });
  await selectAndReact(t);
  assert.ok(t.host());
  assert.ok(t.pop('.panel').classList.contains('open'));
});

test('chế độ "không tự hiện": bôi đen không hiện gì, nhưng phím tắt mở popup vẫn mở được', async () => {
  const t = await setup({ settings: { selectionMode: 'none' }, findResults: tabs });
  await selectAndReact(t);
  assert.equal(t.host(), null);
  assert.equal(t.pop('.panel').classList.contains('open'), false);
  t.send({ type: 'dhl:cmd:open-popup' });
  assert.ok(t.host(), 'phím tắt ép mở bong bóng');
});

test('tắt riêng từng thành phần thì chế độ "cả hai" chỉ còn thành phần còn bật', async () => {
  const a = await setup({ settings: { selectionMode: 'both', bubbleEnabled: false }, findResults: tabs });
  await selectAndReact(a);
  assert.equal(a.host(), null);
  assert.ok(a.pop('.panel').classList.contains('open'));
  const b = await setup({ settings: { selectionMode: 'both', popoutEnabled: false } });
  await selectAndReact(b);
  assert.ok(b.host());
  assert.equal(b.popHost()?.shadowRoot.querySelector('.panel.open') ?? null, null);
});

test('popout từ vùng chọn ở dạng thu gọn: chỉ có ô nhập, bấm mũi tên mới mở rộng; nút/lệnh luôn mở đầy đủ', async () => {
  const t = await setup({ settings: { selectionMode: 'popout', popoutOnSelection: 'compact' }, findResults: tabs });
  await selectAndReact(t);
  assert.ok(t.pop('.panel').classList.contains('compact'));
  t.pop('.compactbtn').click();
  assert.equal(t.pop('.panel').classList.contains('compact'), false);
  t.pop('.close').click();
  t.send({ type: 'dhl:cmd:open-popout' });
  assert.equal(t.pop('.panel').classList.contains('compact'), false);
});

test('tôn trọng danh sách chặn website và tùy chọn tạm tắt popup khi bôi đen', async () => {
  const t = await setup({ settings: { selectionMode: 'both', websiteBlocklist: 'page.example/*' }, findResults: tabs });
  await selectAndReact(t);
  assert.equal(t.host(), null);
  assert.equal(t.pop('.panel').classList.contains('open'), false);
  t.send({ type: 'dhl:cmd:open-popout' });
  assert.ok(t.pop('.panel').classList.contains('open'), 'lệnh phím tắt luôn mở được');
});

test('phím tắt mở popout điền sẵn chữ đang bôi đen (nếu bật tùy chọn)', async () => {
  const t = await setup({ findResults: tabs });
  t.select();
  t.send({ type: 'dhl:cmd:open-popout' });
  assert.equal(t.pop('.field').value, 'Hello world');
  t.pop('.close').click();
  await t.reconfigure({ popoutPrefillSelection: false });
  t.send({ type: 'dhl:cmd:open-popout' });
  assert.equal(t.pop('.field').value, '');
});

test('trong iframe: không có nút và popout, chữ bôi đen được chuyển cho khung chính qua phần nền', async () => {
  const t = await setup({ settings: { selectionMode: 'popout' }, top: false });
  assert.equal(t.popHost(), null);
  await selectAndReact(t);
  assert.deepEqual(JSON.parse(JSON.stringify(t.sent.filter((m) => m.type === 'dhl:popout:forward'))), [{ type: 'dhl:popout:forward', text: 'Hello world' }]);
  const top = await setup({ findResults: tabs });
  top.send({ type: 'dhl:popout:open', text: 'từ iframe', fromSelection: true });
  assert.equal(top.pop('.field').value, 'từ iframe');
});

// ---------- bong bóng ghim ----------
test('vị trí "Cố định": bong bóng có tay nắm, hiện đúng vị trí đã ghim', async () => {
  const t = await setup({ settings: { popupLocation: 'fixed' }, ui: { 'ui:bubblePin': { corner: 'tl', dx: 200, dy: 120 } } });
  await selectAndReact(t);
  const el = t.host().shadowRoot.querySelector('.popup');
  assert.ok(t.host().shadowRoot.querySelector('.grip'));
  assert.equal(el.style.left, '200px');
  assert.equal(el.style.top, '120px');
});

test('kéo tay nắm của bong bóng ghim thì nhớ vị trí mới theo góc gần nhất', async () => {
  const t = await setup({ settings: { popupLocation: 'fixed' } });
  await selectAndReact(t);
  const grip = t.host().shadowRoot.querySelector('.grip');
  ptr(t.w, grip, 'pointerdown', 10, 10);
  ptr(t.w, grip, 'pointermove', 300, 250);
  ptr(t.w, grip, 'pointerup', 300, 250);
  const saved = t.state.uiWrites.filter(([k]) => k === 'ui:bubblePin').at(-1)[1];
  assert.equal(saved.corner, 'tl');
  assert.ok(saved.dx > 200 && saved.dy > 150, JSON.stringify(saved));
});

test('bong bóng ghim "luôn hiện": có sẵn, có ô nhập, không biến mất khi bấm ra ngoài/Esc, nhận chữ bôi đen', async () => {
  const t = await setup({ settings: { popupLocation: 'fixed', bubbleAlwaysVisible: true, showSelectionTextField: false, hidePopupOnEsc: true } });
  assert.ok(t.host(), 'hiện sẵn khi tải trang');
  assert.ok(t.host().shadowRoot.querySelector('.field'), 'luôn có ô nhập để gõ từ khóa');
  t.mouse('mousedown', t.doc.body);
  t.key('Escape');
  assert.ok(t.host());
  t.select();
  t.mouse('mouseup');
  await wait();
  assert.equal(t.host().shadowRoot.querySelector('.field').value, 'Hello world');
  t.mouse('mouseup', t.items()[0], { button: 0 });
  assert.equal(t.sent.at(-1).text, 'Hello world');
  assert.ok(t.host(), 'vẫn còn sau khi tìm');
  await t.reconfigure({ bubbleAlwaysVisible: false });
  assert.equal(t.host(), null);
});

test('bong bóng ghim luôn hiện: tôn trọng danh sách chặn website; tắt bong bóng thì biến mất', async () => {
  const blocked = await setup({ settings: { popupLocation: 'fixed', bubbleAlwaysVisible: true, websiteBlocklist: 'page.example/*' } });
  assert.equal(blocked.host(), null);
  const off = await setup({ settings: { popupLocation: 'fixed', bubbleAlwaysVisible: true } });
  assert.ok(off.host());
  await off.reconfigure({ bubbleEnabled: false });
  assert.equal(off.host(), null);
});

test('trang xóa mất nút khỏi <html> thì nút được gắn lại; tắt nút thì không gắn lại', async () => {
  const t = await setup({ findResults: tabs });
  assert.ok(t.popHost());
  t.popHost().remove();
  await wait(30);
  assert.ok(t.popHost(), 'phải được gắn lại');
  await t.reconfigure({ floatButtonEnabled: false });
  t.popHost().remove();
  await wait(30);
  assert.equal(t.popHost(), null, 'nút đã tắt thì không tự xuất hiện lại');
});
