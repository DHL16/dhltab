import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { makeFakeApi } from './helpers/fake-api.mjs';

const fake = makeFakeApi();
fake.setCommands([
  { name: 'open-popup', description: 'Mở popup search', shortcut: 'Ctrl+Shift+Space' },
  { name: 'open-popout', description: 'Mở popout', shortcut: '' },
  { name: '_execute_action', shortcut: '' },
]);
globalThis.browser = fake.api;

const dom = new JSDOM('<!doctype html><body><button id="b">ShortcutKey</button></body>', { url: 'moz-extension://abc/manager.html', pretendToBeVisual: true });
const w = dom.window;
globalThis.window = w;
globalThis.document = w.document;
w.HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
w.HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };

await import('../src/lib/search-core.js');
const C = globalThis.DHL_SEARCH;
const { setupShortcutDialog } = await import('../src/shortcuts-ui.js');
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const doc = w.document;
setupShortcutDialog(doc.getElementById('b'), { getEngines: () => C.defaultEngines(), getSettings: () => C.defaultSettings() });
const dlg = () => doc.querySelector('dialog.shortcut-dialog');
const rows = () => [...dlg().querySelectorAll('tr')];

test('bấm nút ShortcutKey mở hộp thoại liệt kê mọi nhóm phím tắt', async () => {
  doc.getElementById('b').click();
  await wait();
  assert.ok(dlg().hasAttribute('open'));
  const titles = [...dlg().querySelectorAll('h3')].map((h) => h.textContent);
  assert.deepEqual(titles, ['Phím tắt toàn trình duyệt', 'Bong bóng icon (khi có chữ đang chọn)', 'Popout tìm kiếm', 'Phím tắt từng công cụ']);
  assert.ok(rows().some((r) => r.textContent.includes('Ctrl+Shift+Space')));
  assert.ok(rows().some((r) => r.textContent.includes('(chưa gán)')));
  assert.equal(dlg().textContent.includes('_execute_action'), false);
});

test('ô tìm lọc theo tên hoặc phím', async () => {
  const filter = dlg().querySelector('.sk-filter');
  filter.value = 'google';
  filter.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal([...dlg().querySelectorAll('h3')].length, 1);
  assert.ok(rows()[0].textContent.includes('Google'));
  filter.value = 'zzzkhongco';
  filter.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.match(dlg().textContent, /Không có phím tắt nào khớp/);
  filter.value = '';
  filter.dispatchEvent(new w.Event('input', { bubbles: true }));
});

test('Firefox: sửa phím tắt toàn trình duyệt, báo lỗi khi sai, đặt lại về mặc định', async () => {
  const editBtns = () => [...dlg().querySelectorAll('button')].filter((b) => b.textContent === 'Sửa');
  assert.equal(editBtns().length, 2);
  editBtns()[1].click();
  const input = dlg().querySelector('input[type="text"]');
  input.value = 'Y';
  [...dlg().querySelectorAll('button')].find((b) => b.textContent === 'Lưu').click();
  await wait();
  assert.match(dlg().querySelector('[role="status"]').textContent, /Cần Ctrl hoặc Alt/);
  assert.equal(fake.calls.commandUpdates.length, 0, 'phím sai thì không được gửi cho trình duyệt');

  input.value = 'Alt+Shift+P';
  [...dlg().querySelectorAll('button')].find((b) => b.textContent === 'Lưu').click();
  await wait();
  assert.deepEqual(JSON.parse(JSON.stringify(fake.calls.commandUpdates)), [{ name: 'open-popout', shortcut: 'Alt+Shift+P' }]);
  assert.ok(rows().some((r) => r.textContent.includes('Alt+Shift+P')));

  editBtns()[1].click();
  [...dlg().querySelectorAll('button')].find((b) => b.textContent === 'Mặc định').click();
  await wait();
  assert.deepEqual(fake.calls.commandResets, ['open-popout']);
});

test('Edge (không có commands.update): không có nút Sửa, ghi chú hướng dẫn đổi ở trang phím tắt của Edge', async () => {
  delete fake.api.commands.update;
  document.body.insertAdjacentHTML('beforeend', '<button id="b2">SK</button>');
  setupShortcutDialog(doc.getElementById('b2'), { getEngines: () => C.defaultEngines(), getSettings: () => C.defaultSettings() });
  doc.getElementById('b2').click();
  await wait();
  const d = doc.querySelectorAll('dialog.shortcut-dialog')[doc.querySelectorAll('dialog.shortcut-dialog').length - 1];
  assert.equal([...d.querySelectorAll('button')].filter((b) => b.textContent === 'Sửa').length, 0);
  assert.match(d.textContent, /edge:\/\/extensions\/shortcuts/);
});
