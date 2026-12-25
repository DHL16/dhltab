import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeFakeApi } from './helpers/fake-api.mjs';

const fake = makeFakeApi();
globalThis.browser = fake.api;
beforeEach(() => fake.reset());

const { parseSssBackup, isSssBackup, toSssFormat } = await import('../src/lib/sss-import.js');
const store = await import('../src/lib/search-store.js');
const gist = await import('../src/lib/gist-sync.js');
const backup = await import('../src/lib/backup.js');
const C = globalThis.DHL_SEARCH;

const sample = JSON.parse(await readFile(new URL('./fixtures/sss-sample.json', import.meta.url), 'utf8'));

// ---------- nhập SSS ----------
test('SSS: nhận diện đúng file xuất SSS và từ chối file khác', () => {
  assert.ok(isSssBackup(sample));
  assert.equal(isSssBackup({ format: 'dhltab-search-export', searchEngines: [] }), false);
  assert.equal(isSssBackup({ hello: 1 }), false);
  assert.equal(isSssBackup(null), false);
  assert.throws(() => parseSssBackup({ hello: 1 }), /không phải file xuất/);
});

test('SSS: chuyển công cụ, nhóm, mục đặc biệt; bỏ mục hỏng kèm báo cáo', () => {
  const { engines, report } = parseSssBackup(sample);
  const byId = Object.fromEntries(engines.map((e) => [e.id, e]));
  assert.equal(byId['id-alpha'].urlTemplate, 'https://alpha.example/search?q={searchTerms}');
  assert.equal(byId['id-alpha'].shortcut, 'A');
  assert.equal(byId['id-beta'].enabledInContextMenu, false);
  assert.equal(byId['id-beta'].iconUrl, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(byId['id-gamma'], undefined, 'URL javascript: phải bị loại');
  assert.deepEqual(byId['id-group'].members, ['id-alpha', 'id-beta'], 'thành viên hỏng/thiếu bị bỏ');
  assert.equal(byId['id-group'].color, '#247558');
  assert.equal(byId['id-copy'].specialId, 'copyToClipboard');
  assert.equal(byId['id-open'].specialId, 'openAsLink');
  assert.equal(byId['id-sep'].type, 'separator');
  assert.equal(byId['id-future'], undefined);
  assert.equal(report.engines, 2);
  assert.equal(report.groups, 1);
  assert.equal(report.specials, 2);
  assert.equal(report.separators, 1);
  assert.ok(report.skipped.some((s) => /someFutureSpecial/.test(s)));
  assert.ok(report.skipped.some((s) => /Gamma/.test(s)));
  assert.ok(report.warnings.some((w) => /thành viên nhóm/.test(w)));
});

test('SSS: ánh xạ cài đặt, đổi giá trị, cảnh báo giá trị lạ, bỏ khóa trạng thái giao diện', () => {
  const { settings, report } = parseSssBackup(sample);
  assert.equal(settings.popupLocation, 'selection-bottom-right');
  assert.equal(settings.mouseLeftButtonBehaviour, 'new-bg-tab-next');
  assert.equal(settings.mouseMiddleButtonBehaviour, 'new-window');
  assert.equal(settings.mouseRightButtonBehaviour, 'new-bg-tab', 'giá trị lạ -> mặc định');
  assert.equal(settings.nPopupIconsPerRow, 100, 'ngoài giới hạn -> ép về giới hạn');
  assert.equal(settings.minSelectedCharacters, 2);
  assert.equal(settings.websiteBlocklist, 'mail.example.com/*');
  assert.equal(settings.hidePopupOnPageScroll, true);
  assert.ok(report.warnings.some((w) => /mouseRightButtonBehaviour/.test(w)));
  assert.ok(report.warnings.some((w) => /nPopupIconsPerRow/.test(w)));
  assert.ok(report.warnings.some((w) => /someFutureSetting/.test(w)));
  assert.ok(report.ignored.some((w) => /sectionsExpansionState/.test(w)));
  assert.ok(report.ignored.some((w) => /popupOpenCommand/.test(w)));
  assert.ok(report.settingsMapped > 30);
});

test('SSS: nhập xong dữ liệu qua normalize vẫn hợp lệ hoàn toàn', () => {
  const { settings, engines } = parseSssBackup(sample);
  const { data, problems } = C.normalizeSearchData({ settings, engines });
  assert.deepEqual(problems, []);
  assert.equal(data.engines.length, engines.length);
});

test('SSS: xuất ngược rồi nhập lại giữ nguyên công cụ và cài đặt chính', () => {
  const first = parseSssBackup(sample);
  const out = toSssFormat({ settings: first.settings, engines: first.engines });
  assert.equal(out.popupLocation, 'selection');
  assert.equal(out.mouseMiddleButtonBehaviour, 'new-window');
  assert.equal(out.searchEngines.find((e) => e.uniqueId === 'id-alpha').searchUrl, 'https://alpha.example/search?q={searchTerms}');
  assert.equal(out.searchEngines.find((e) => e.uniqueId === 'id-sep').id, 'separator');
  const again = parseSssBackup(out);
  assert.deepEqual(again.engines, first.engines);
  assert.deepEqual(again.settings, first.settings);
  assert.deepEqual(again.report.warnings, []);
});

// ---------- lưu trữ ----------
test('store: lần đầu trả về mặc định, lưu thì đánh dấu thời điểm sửa', async () => {
  const d = await store.loadSearch();
  assert.equal(d.updatedAt, 0);
  assert.equal(d.engines.length, C.defaultEngines().length);
  const saved = await store.saveSearch({ ...d, settings: { ...d.settings, popupDelay: 250 } }, { now: 5000 });
  assert.equal(saved.updatedAt, 5000);
  assert.equal((await store.loadSearch()).settings.popupDelay, 250);
  const same = await store.saveSearch(saved, { touch: false });
  assert.equal(same.updatedAt, 5000);
});

test('store: dữ liệu hỏng trong bộ nhớ vẫn nạp được, tự sửa về hợp lệ', async () => {
  fake.store.search = { settings: { popupItemSize: 'x' }, engines: [{ type: 'engine', name: 'A', urlTemplate: 'javascript:1' }, { type: 'engine', name: 'B', urlTemplate: 'https://b.example/{searchTerms}' }] };
  const d = await store.loadSearch();
  assert.equal(d.settings.popupItemSize, 24);
  assert.deepEqual(d.engines.map((e) => e.name), ['B']);
});

test('store: đặt lại, nhập đè đều cất bản cũ và hoàn tác được', async () => {
  const d = await store.loadSearch();
  const custom = await store.saveSearch({ ...d, engines: d.engines.slice(0, 2) });
  assert.equal(custom.engines.length, 2);
  await store.resetEngines();
  assert.equal((await store.loadSearch()).engines.length, C.defaultEngines().length);
  const stash = await store.getStash();
  assert.match(stash.reason, /Đặt lại/);
  await store.undoLastChange();
  assert.equal((await store.loadSearch()).engines.length, 2);
  // hoàn tác lần nữa thì quay lại bản đã đặt lại (có thể "làm lại")
  await store.undoLastChange();
  assert.equal((await store.loadSearch()).engines.length, C.defaultEngines().length);
});

test('store: hoàn tác khi chưa có gì để hoàn tác thì báo lỗi rõ ràng', async () => {
  await assert.rejects(() => store.undoLastChange(), /Không có thay đổi/);
});

// ---------- sao lưu không chứa token ----------
test('sao lưu tổng: không bao giờ chứa token Gist, nhập xong vẫn giữ token của máy này', async () => {
  fake.store.sync = { token: 'ghp_SECRET', gistId: 'g1', auto: true };
  fake.store.search = (await store.loadSearch());
  fake.store.searchStash = { at: 1, reason: 'x', data: {} };
  const exported = await backup.exportAll(0);
  assert.equal(JSON.stringify(exported).includes('ghp_SECRET'), false);
  assert.equal('sync' in exported.data, false);
  assert.equal('searchStash' in exported.data, false);

  fake.store.sync = { token: 'ghp_MAY_NAY', gistId: 'g2', auto: false };
  await backup.importAll({ format: 'dhltab-backup', formatVersion: 1, data: { search: fake.store.search, sync: { token: 'KE_XAU' } } });
  assert.equal(fake.store.sync.token, 'ghp_MAY_NAY');
});

// ---------- Gist ----------
function fakeGithub() {
  const gists = new Map();
  const log = [];
  const fetchImpl = async (url, opts = {}) => {
    const method = opts.method ?? 'GET';
    const path = url.replace('https://api.github.com', '');
    log.push({ method, path, auth: opts.headers?.Authorization, body: opts.body ? JSON.parse(opts.body) : null });
    const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body, text: async () => JSON.stringify(body) });
    if (opts.headers?.Authorization !== 'Bearer tok') return reply(401, {});
    if (method === 'GET' && path.startsWith('/gists?')) return reply(200, [...gists.values()]);
    if (method === 'POST' && path === '/gists') {
      const b = JSON.parse(opts.body);
      const g = { id: 'gist1', description: b.description, public: b.public, files: Object.fromEntries(Object.entries(b.files).map(([n, f]) => [n, { content: f.content }])) };
      gists.set(g.id, g);
      return reply(201, g);
    }
    const m = /^\/gists\/([^/]+)$/.exec(path);
    if (m && gists.has(m[1])) {
      const g = gists.get(m[1]);
      if (method === 'GET') return reply(200, g);
      if (method === 'PATCH') {
        for (const [n, f] of Object.entries(JSON.parse(opts.body).files)) g.files[n] = { content: f.content };
        return reply(200, g);
      }
    }
    return reply(404, {});
  };
  return { fetchImpl, gists, log };
}

test('Gist: lần đầu tạo Gist riêng tư và đẩy dữ liệu lên', async () => {
  const gh = fakeGithub();
  await store.saveSearch(await store.loadSearch(), { now: 1000 });
  await gist.setSyncConfig({ token: 'tok' });
  const r = await gist.syncOnce('auto', { fetchImpl: gh.fetchImpl, now: 2000 });
  assert.equal(r.action, 'created');
  const created = gh.log.find((l) => l.method === 'POST');
  assert.equal(created.body.public, false);
  assert.ok(created.body.files['dhltab-search.json']);
  assert.equal((await gist.getSyncConfig()).gistId, 'gist1');
  assert.equal(JSON.stringify(gh.log).includes('"token"'), false);
});

test('Gist: bên nào mới hơn thắng; kéo về thì cất bản cũ để hoàn tác', async () => {
  const gh = fakeGithub();
  const d = await store.loadSearch();
  await store.saveSearch({ ...d, settings: { ...d.settings, popupDelay: 111 } }, { now: 1000 });
  await gist.setSyncConfig({ token: 'tok' });
  await gist.syncOnce('auto', { fetchImpl: gh.fetchImpl, now: 1500 });

  // Máy khác sửa trên Gist (mới hơn)
  const remote = JSON.parse(gh.gists.get('gist1').files['dhltab-search.json'].content);
  remote.updatedAt = 9000;
  remote.data.settings.popupDelay = 777;
  gh.gists.get('gist1').files['dhltab-search.json'].content = JSON.stringify(remote);
  const pulled = await gist.syncOnce('auto', { fetchImpl: gh.fetchImpl, now: 9500 });
  assert.equal(pulled.action, 'pulled');
  assert.equal((await store.loadSearch()).settings.popupDelay, 777);
  assert.equal((await store.loadSearch()).updatedAt, 9000);
  await store.undoLastChange();
  assert.equal((await store.loadSearch()).settings.popupDelay, 111);

  // Máy này sửa sau cùng -> đẩy lên
  const cur = await store.loadSearch();
  await store.saveSearch({ ...cur, settings: { ...cur.settings, popupDelay: 5 } }, { now: 20000 });
  const pushed = await gist.syncOnce('auto', { fetchImpl: gh.fetchImpl, now: 21000 });
  assert.equal(pushed.action, 'pushed');
  assert.equal(JSON.parse(gh.gists.get('gist1').files['dhltab-search.json'].content).data.settings.popupDelay, 5);
  const again = await gist.syncOnce('auto', { fetchImpl: gh.fetchImpl, now: 22000 });
  assert.equal(again.action, 'noop');
});

test('Gist: token sai, thiếu token, dữ liệu lạ đều báo lỗi rõ ràng, không đụng dữ liệu', async () => {
  const gh = fakeGithub();
  await assert.rejects(() => gist.syncOnce('auto', { fetchImpl: gh.fetchImpl }), /Chưa nhập token/);
  await gist.setSyncConfig({ token: 'sai' });
  await assert.rejects(() => gist.syncOnce('auto', { fetchImpl: gh.fetchImpl }), /401/);

  await gist.setSyncConfig({ token: 'tok', gistId: 'gist1' });
  gh.gists.set('gist1', { id: 'gist1', description: 'DHLtab sync', files: { 'dhltab-search.json': { content: '{"format":"khac"}' } } });
  const before = JSON.stringify(await store.loadSearch());
  await assert.rejects(() => gist.syncOnce('auto', { fetchImpl: gh.fetchImpl }), /không phải dữ liệu của DHLtab/);
  assert.equal(JSON.stringify(await store.loadSearch()), before);
  gh.gists.get('gist1').files['dhltab-search.json'].content = JSON.stringify({ format: 'dhltab-search', formatVersion: 7, data: {} });
  await assert.rejects(() => gist.syncOnce('auto', { fetchImpl: gh.fetchImpl }), /mới hơn/);
});
