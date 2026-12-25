// Kiểm thử trang cài đặt công cụ search trong jsdom với API trình duyệt giả.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { makeFakeApi } from './helpers/fake-api.mjs';

const html = await readFile(new URL('../src/options.html', import.meta.url), 'utf8');
const sample = await readFile(new URL('./fixtures/sss-sample.json', import.meta.url), 'utf8');
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const fake = makeFakeApi();
fake.setCommands([{ name: 'open-popup', description: 'Mở popup', shortcut: 'Ctrl+Shift+Space' }, { name: '_execute_action', shortcut: '' }]);
globalThis.browser = fake.api;

const dom = new JSDOM(html, { url: 'moz-extension://abc/options.html', pretendToBeVisual: true });
const w = dom.window;
globalThis.window = w;
globalThis.document = w.document;
w.confirm = () => true;
globalThis.confirm = w.confirm;
// jsdom chưa có showModal: giả lập, nhận kết quả do test đặt trước.
let dialogAnswer = 'ok';
w.HTMLDialogElement.prototype.showModal = function showModal() {
  this.returnValue = dialogAnswer;
  setTimeout(() => this.dispatchEvent(new w.Event('close')), 0);
};

await import('../src/options.js');
await wait(80);
await import('../src/options-fields.js');
const { SECTIONS } = await import('../src/options-fields.js');
const C = globalThis.DHL_SEARCH;
const doc = w.document;
const $ = (id) => doc.getElementById(id);
const rows = () => [...doc.querySelectorAll('#engine-table .engine-row')];
const stored = () => fake.store.search;
const flush = () => wait(520); // lớn hơn thời gian chờ lưu (400 ms)

test('khởi tạo: hiện đủ công cụ mặc định, đủ ô cài đặt, danh sách phím tắt', () => {
  assert.equal(rows().length, C.defaultEngines().length);
  const totalFields = SECTIONS.reduce((n, s) => n + Object.keys(s.fields).length, 0);
  assert.equal(doc.querySelectorAll('#settings-sections .field').length, totalFields);
  assert.equal(doc.querySelectorAll('#settings-sections details').length, SECTIONS.length);
  assert.ok($('shortcut-body').textContent.includes('Ctrl+Shift+Space'));
  assert.equal($('shortcut-body').textContent.includes('_execute_action'), false);
  assert.equal($('undo-bar').hidden, true);
});

test('mọi khóa cài đặt trong form đều có trong SETTINGS_SPEC (không sót, không thừa)', () => {
  const inForm = new Set(SECTIONS.flatMap((s) => Object.keys(s.fields)));
  const spec = new Set(Object.keys(C.SETTINGS_SPEC));
  // Các khóa chủ ý không có ô riêng trên form
  const intentionally = new Set(['autoPopupDisabled']);
  for (const k of inForm) assert.ok(spec.has(k), `form có khóa lạ: ${k}`);
  for (const k of spec) assert.ok(inForm.has(k) || intentionally.has(k), `thiếu ô cài đặt cho: ${k}`);
});

test('đổi một cài đặt thì được lưu sau một lúc, kèm thời điểm sửa', async () => {
  const input = $('f-popupDelay');
  input.value = '321';
  input.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.match($('save-status').textContent, /Đang lưu/);
  await flush();
  assert.equal(stored().settings.popupDelay, 321);
  assert.ok(stored().updatedAt > 0);
  assert.match($('save-status').textContent, /Đã lưu/);
});

test('giá trị ngoài giới hạn được ép lại khi lưu', async () => {
  const input = $('f-nPopupIconsPerRow');
  input.value = '5000';
  input.dispatchEvent(new w.Event('input', { bubbles: true }));
  await flush();
  assert.equal(stored().settings.nPopupIconsPerRow, 100);
});

test('thêm công cụ: địa chỉ sai thì đánh dấu lỗi và không lưu, sửa đúng thì lưu', async () => {
  const before = stored().engines.length;
  $('btn-add-engine').click();
  await flush();
  assert.equal(stored().engines.length, before + 1);
  const row = rows().at(-1);
  const url = row.querySelector('input.url');
  url.value = 'javascript:alert(1)';
  url.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.ok(row.classList.contains('invalid'));
  await flush();
  assert.equal(stored().engines.length, before, 'công cụ chưa hợp lệ không được ghi vào bộ nhớ');
  assert.equal(rows().length, before + 1, 'nhưng dòng vẫn còn trên màn hình để bạn sửa');
  url.value = 'https://new.example/?q={searchTerms}';
  url.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(row.classList.contains('invalid'), false);
  await flush();
  assert.equal(stored().engines.length, before + 1);
});

test('đặt phím tắt chỉ giữ một ký tự viết hoa', async () => {
  const key = rows().at(-1).querySelector('input.key');
  key.value = 'z9';
  key.dispatchEvent(new w.Event('input', { bubbles: true }));
  await flush();
  assert.equal(stored().engines.at(-1).shortcut, 'Z');
});

test('xóa công cụ có nút Hoàn tác đưa về đúng chỗ cũ', async () => {
  const count = rows().length;
  const name = stored().engines[1].name;
  rows()[1].querySelector('button.del').click();
  assert.equal(rows().length, count - 1);
  const undo = [...$('notice').querySelectorAll('button')].find((b) => b.textContent === 'Hoàn tác');
  assert.ok(undo);
  undo.click();
  assert.equal(rows().length, count);
  await flush();
  assert.equal(stored().engines[1].name, name);
});

test('kéo thả đổi thứ tự công cụ', async () => {
  const order = () => stored().engines.map((e) => e.id);
  const before = order();
  const fire = (target, type) => {
    const ev = new w.Event(type, { bubbles: true, cancelable: true });
    ev.dataTransfer = { setData() {}, effectAllowed: '' };
    target.dispatchEvent(ev);
  };
  const first = rows()[0];
  first.querySelector('.grip').dispatchEvent(new w.Event('mousedown', { bubbles: true }));
  fire(first, 'dragstart');
  fire(rows()[3], 'dragover');
  fire(rows()[3], 'drop');
  await flush();
  const after = order();
  assert.equal(after.length, before.length);
  assert.notDeepEqual(after, before);
  assert.equal(after[2], before[0], 'mục đầu được chèn vào ngay trước vị trí thả');
});

test('nhóm công cụ: chọn thành viên rồi lưu', async () => {
  $('btn-add-group').click();
  await wait();
  const groupRow = rows().at(-1);
  groupRow.querySelector('.members-btn').click();
  const boxes = [...doc.querySelectorAll('.members-panel input[type="checkbox"]')];
  assert.ok(boxes.length >= 2);
  boxes[0].checked = true; boxes[0].dispatchEvent(new w.Event('change', { bubbles: true }));
  await flush();
  const g = stored().engines.at(-1);
  assert.equal(g.type, 'group');
  assert.equal(g.members.length, 1);
});

test('nhập file SSS: xem trước, nhập, báo "Hoàn tác" ở đầu trang và hoàn tác được', async () => {
  const beforeEngines = stored().engines.map((e) => e.name);
  const input = $('file-import');
  Object.defineProperty(input, 'files', { value: [{ text: async () => sample }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(120);
  const summary = $('import-summary').textContent;
  assert.match(summary, /Swift Selection Search/);
  assert.match(summary, /2 công cụ, 1 nhóm/);
  assert.match(summary, /chưa hỗ trợ/);
  assert.deepEqual(stored().engines.map((e) => e.name).slice(0, 2), ['Alpha', 'Beta']);
  assert.equal(stored().settings.minSelectedCharacters, 2);
  assert.equal($('undo-bar').hidden, false);

  $('btn-undo').click();
  await wait(80);
  assert.deepEqual(stored().engines.map((e) => e.name), beforeEngines);
  assert.equal(rows().length, beforeEngines.length);
});

test('nhập file nhưng bấm Hủy thì không đổi gì; file sai định dạng báo lỗi rõ ràng', async () => {
  const snapshot = JSON.stringify(stored());
  dialogAnswer = 'cancel';
  const input = $('file-import');
  Object.defineProperty(input, 'files', { value: [{ text: async () => sample }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(120);
  assert.equal(JSON.stringify(stored()), snapshot);
  dialogAnswer = 'ok';

  Object.defineProperty(input, 'files', { value: [{ text: async () => '{"hello":1}' }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(60);
  assert.match($('save-status').textContent, /không phải file xuất/);
  assert.equal(JSON.stringify(stored()), snapshot);
});

test('chỉ nhập công cụ, không nhập cài đặt, khi bỏ tích ô cài đặt', async () => {
  const delayBefore = stored().settings.minSelectedCharacters;
  $('imp-settings').checked = false;
  const input = $('file-import');
  Object.defineProperty(input, 'files', { value: [{ text: async () => sample }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(120);
  assert.equal(stored().engines[0].name, 'Alpha');
  assert.equal(stored().settings.minSelectedCharacters, delayBefore);
  $('imp-settings').checked = true;
});

test('đặt lại công cụ về mặc định có thể hoàn tác', async () => {
  $('btn-reset-engines').click();
  await wait(80);
  assert.equal(stored().engines.length, C.defaultEngines().length);
  $('btn-undo').click();
  await wait(80);
  assert.equal(stored().engines[0].name, 'Alpha');
});

test('lưu token đồng bộ: token đi vào khóa riêng, ô nhập được xóa sạch, không hiện lại token', async () => {
  $('sync-token').value = '  ghp_ABC123  ';
  $('sync-auto').checked = true;
  $('btn-sync-save').click();
  await wait(60);
  assert.equal(fake.store.sync.token, 'ghp_ABC123');
  assert.equal(fake.store.sync.auto, true);
  assert.equal($('sync-token').value, '');
  assert.equal($('sync-token').placeholder.includes('ghp_'), false);
  assert.match($('sync-token').placeholder, /đã lưu/);
  assert.equal(JSON.stringify(stored()).includes('ghp_ABC123'), false);
});

test('dữ liệu đổi từ nơi khác (ví dụ kéo từ Gist) thì trang tự nạp lại', async () => {
  const next = structuredClone(stored());
  next.updatedAt += 1000;
  next.engines = next.engines.slice(0, 3);
  await fake.api.storage.local.set({ search: next });
  await wait(80);
  assert.equal(rows().length, 3);
});

test('các nút đặt lại xóa đúng khóa vị trí/kích thước đã nhớ trên máy này', async () => {
  fake.store['ui:float'] = { global: { corner: 'tl', dx: 1, dy: 1 }, sites: {} };
  fake.store['ui:bubblePin'] = { corner: 'tl', dx: 1, dy: 1 };
  fake.store['ui:popout'] = { w: 500, h: 500 };
  $('btn-reset-float').click();
  $('btn-reset-pin').click();
  $('btn-reset-popout').click();
  await wait(40);
  assert.equal('ui:float' in fake.store, false);
  assert.equal('ui:bubblePin' in fake.store, false);
  assert.equal('ui:popout' in fake.store, false);
  assert.match($('reset-status').textContent, /kích thước popout/);
});

test('trang cài đặt có đủ nhóm cài đặt mới của S2 và nút ShortcutKey', async () => {
  for (const id of ['sec-components', 'sec-popout', 'sec-float']) assert.ok($(id), `thiếu khối ${id}`);
  assert.ok($('f-selectionMode'));
  assert.deepEqual([...$('f-selectionMode').options].map((o) => o.value), ['bubble', 'popout', 'both', 'none']);
  assert.ok([...$('f-popupLocation').options].some((o) => o.value === 'fixed'));
  assert.ok($('btn-shortcuts'));
  w.HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };
  $('btn-shortcuts').click();
  await wait(60);
  assert.ok(doc.querySelector('dialog.shortcut-dialog').textContent.includes('Phím tắt toàn trình duyệt'));
});
