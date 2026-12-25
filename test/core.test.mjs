import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/lib/search-core.js';

const C = globalThis.DHL_SEARCH;

test('buildUrl: mã hóa từ khóa, giữ nguyên với searchTermsRaw, điền các biến trang', () => {
  assert.equal(C.buildUrl('https://g.example/?q={searchTerms}', { searchTerms: 'xin chào & tạm biệt' }), 'https://g.example/?q=xin%20ch%C3%A0o%20%26%20t%E1%BA%A1m%20bi%E1%BB%87t');
  assert.equal(C.buildUrl('https://g.example/{searchTermsRaw}', { searchTerms: 'a/b' }), 'https://g.example/a/b');
  assert.equal(C.buildUrl('https://x.example/?u={pageUrl}&t={pageTitle}', { pageUrl: 'https://a.b/c?d=1', pageTitle: 'T & U' }), 'https://x.example/?u=https%3A%2F%2Fa.b%2Fc%3Fd%3D1&t=T%20%26%20U');
  assert.equal(C.buildUrl('https://x.example/?q={searchTerms}', {}), 'https://x.example/?q=');
});

test('chỉ http và https được coi là an toàn', () => {
  assert.ok(C.isSafeWebUrl('https://a.example/x'));
  assert.ok(C.isSafeWebUrl('http://a.example'));
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'about:blank', 'chrome://settings', 'moz-extension://x/y', 'khong-phai-url']) {
    assert.equal(C.isSafeWebUrl(bad), false, bad);
  }
  assert.ok(C.isValidUrlTemplate('https://a.example/?q={searchTerms}'));
  assert.equal(C.isValidUrlTemplate('javascript:alert({searchTerms})'), false);
  assert.equal(C.isValidUrlTemplate(''), false);
});

test('looksLikeUrl: nhận ra địa chỉ, thêm https khi thiếu, từ chối chữ thường và scheme nguy hiểm', () => {
  assert.equal(C.looksLikeUrl('https://a.example/x?y=1'), 'https://a.example/x?y=1');
  assert.equal(C.looksLikeUrl('  example.com/path '), 'https://example.com/path');
  assert.equal(C.looksLikeUrl('sub.example.co.uk'), 'https://sub.example.co.uk');
  assert.equal(C.looksLikeUrl('xin chào'), null);
  assert.equal(C.looksLikeUrl('javascript:alert(1)'), null);
  assert.equal(C.looksLikeUrl('ftp://a.example'), null);
  assert.equal(C.looksLikeUrl('file.txt'), null);
  assert.equal(C.looksLikeUrl(''), null);
});

test('danh sách chặn: ký tự đại diện, regex, ghi chú, chế độ chỉ cho phép', () => {
  const list = ['# ghi chú', 'mail.example.com/*', '*.bank.example/login', '/^https:\\/\\/docs\\.example\\.com\\/secret/', ''].join('\n');
  assert.ok(C.matchesBlocklist('https://mail.example.com/inbox', list));
  assert.ok(C.matchesBlocklist('https://www.bank.example/login', list));
  assert.ok(C.matchesBlocklist('https://docs.example.com/secret/1', list));
  assert.equal(C.matchesBlocklist('https://docs.example.com/public', list), false);
  assert.equal(C.matchesBlocklist('https://other.example/', list), false);
  assert.equal(C.matchesBlocklist('https://anything/', ''), false);
  assert.equal(C.matchesBlocklist('https://anything/', 'khong-hop-le-[\n/(/'), false); // luật hỏng không làm sập

  const block = C.normalizeSettings({ websiteBlocklist: list, blocklistMode: 'block' });
  const allow = C.normalizeSettings({ websiteBlocklist: list, blocklistMode: 'allow' });
  assert.equal(C.isPageAllowed('https://mail.example.com/x', block), false);
  assert.equal(C.isPageAllowed('https://other.example/', block), true);
  assert.equal(C.isPageAllowed('https://mail.example.com/x', allow), true);
  assert.equal(C.isPageAllowed('https://other.example/', allow), false);
});

test('normalizeSettings: điền mặc định, ép về giới hạn, loại giá trị sai kiểu', () => {
  const s = C.normalizeSettings({ nPopupIconsPerRow: 9999, popupItemSize: 'abc', mouseRightButtonBehaviour: 'weird', popupBackgroundColor: 'red', showSelectionTextField: 'yes', websiteBlocklist: 5 });
  assert.equal(s.nPopupIconsPerRow, 100);
  assert.equal(s.popupItemSize, 24);
  assert.equal(s.mouseRightButtonBehaviour, 'new-bg-tab');
  assert.equal(s.popupBackgroundColor, '#FFFFFF');
  assert.equal(s.showSelectionTextField, true);
  assert.equal(s.websiteBlocklist, '');
  assert.equal(Object.keys(s).length, Object.keys(C.SETTINGS_SPEC).length);
  assert.deepEqual(C.normalizeSettings(null), C.defaultSettings());
});

test('normalizeEngine: chặn URL nguy hiểm, giới hạn icon, làm sạch phím tắt', () => {
  const ok = C.normalizeEngine({ type: 'engine', name: ' Alpha ', urlTemplate: 'https://a.example/?q={searchTerms}', shortcut: 'ab', iconUrl: 'https://a.example/i.png' });
  assert.equal(ok.engine.name, 'Alpha');
  assert.equal(ok.engine.shortcut, 'A');
  const bad = C.normalizeEngine({ type: 'engine', name: 'X', urlTemplate: 'javascript:alert(1)' });
  assert.equal(bad.engine, null);
  const badIcon = C.normalizeEngine({ type: 'engine', name: 'Y', urlTemplate: 'https://y.example/{searchTerms}', iconUrl: 'javascript:alert(1)' });
  assert.equal(badIcon.engine.iconUrl, '');
  assert.ok(badIcon.problems.length > 0);
  const hugeIcon = C.normalizeEngine({ type: 'engine', name: 'Z', urlTemplate: 'https://z.example/{searchTerms}', iconUrl: 'data:image/png;base64,' + 'A'.repeat(200000) });
  assert.equal(hugeIcon.engine.iconUrl, '');
  assert.equal(C.normalizeEngine({ type: 'special', specialId: 'bom', name: 'x' }).engine, null);
  assert.equal(C.normalizeEngine('rác').engine, null);
  assert.equal(C.cleanShortcut('!'), '');
});

test('normalizeEngines: bỏ mục hỏng, sửa ID trùng, bỏ thành viên nhóm không tồn tại', () => {
  const { engines, problems } = C.normalizeEngines([
    { id: 'a', type: 'engine', name: 'A', urlTemplate: 'https://a.example/{searchTerms}' },
    { id: 'a', type: 'engine', name: 'A2', urlTemplate: 'https://a2.example/{searchTerms}' },
    { id: 'bad', type: 'engine', name: 'B', urlTemplate: 'file:///x' },
    { id: 'g', type: 'group', name: 'G', members: ['a', 'bad', 'g', 'nope'] },
  ]);
  assert.equal(engines.length, 3);
  assert.equal(new Set(engines.map((e) => e.id)).size, 3);
  assert.deepEqual(engines.find((e) => e.type === 'group').members, ['a']);
  assert.ok(problems.length >= 1);
});

test('công cụ mặc định hợp lệ hoàn toàn và phím tắt không trùng nhau', () => {
  const { engines, problems } = C.normalizeEngines(C.defaultEngines());
  assert.equal(engines.length, C.defaultEngines().length);
  assert.deepEqual(problems, []);
  const keys = engines.map((e) => e.shortcut).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length);
});

test('findByShortcut và resolveTargets', () => {
  const { engines } = C.normalizeEngines([
    { id: 'a', type: 'engine', name: 'A', urlTemplate: 'https://a.example/{searchTerms}', shortcut: 'a' },
    { id: 'b', type: 'engine', name: 'B', urlTemplate: 'https://b.example/{searchTerms}', shortcut: 'b', enabledInPopup: false },
    { id: 'g', type: 'group', name: 'G', members: ['a', 'b'], shortcut: '1' },
  ]);
  assert.equal(C.findByShortcut(engines, 'A').id, 'a');
  assert.equal(C.findByShortcut(engines, 'b'), null); // không bật trong popup
  assert.equal(C.findByShortcut(engines, '1').id, 'g');
  assert.equal(C.findByShortcut(engines, ''), null);
  assert.deepEqual(C.resolveTargets(engines[2], engines).map((e) => e.id), ['a', 'b']);
  assert.deepEqual(C.resolveTargets(engines[0], engines).map((e) => e.id), ['a']);
});

test('nhóm tối đa MAX_GROUP_TABS tab để không mở tràn lan', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ id: `e${i}`, type: 'engine', name: `E${i}`, urlTemplate: 'https://x.example/{searchTerms}' }));
  const { engines } = C.normalizeEngines([...many, { id: 'g', type: 'group', name: 'G', members: many.map((m) => m.id) }]);
  assert.equal(C.resolveTargets(engines.find((e) => e.type === 'group'), engines).length, C.MAX_GROUP_TABS);
});

test('iconUrlFor: ưu tiên icon tự nhập, rồi theo nguồn đã chọn', () => {
  const e = { urlTemplate: 'https://www.site.example/s?q={searchTerms}', iconUrl: '' };
  assert.match(C.iconUrlFor(e, 'google'), /^https:\/\/www\.google\.com\/s2\/favicons\?domain=www\.site\.example/);
  assert.equal(C.iconUrlFor(e, 'direct'), 'https://www.site.example/favicon.ico');
  assert.equal(C.iconUrlFor(e, 'none'), '');
  assert.equal(C.iconUrlFor({ ...e, iconUrl: 'https://i.example/x.png' }, 'google'), 'https://i.example/x.png');
});
