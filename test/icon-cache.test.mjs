import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeFakeApi } from './helpers/fake-api.mjs';

const fake = makeFakeApi();
globalThis.browser = fake.api;
beforeEach(() => fake.reset());
const { getIcons, arrayBufferToBase64, ICON_CACHE_KEY } = await import('../src/lib/icon-cache.js');

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
function fetchStub(routes) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const r = routes[url];
    if (r === 'throw') throw new Error('mạng lỗi');
    if (!r) return { ok: false, status: 404, headers: new Map(), arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, headers: new Map([['content-type', r.type]]), arrayBuffer: async () => r.body.buffer.slice(r.body.byteOffset, r.body.byteOffset + r.body.byteLength) };
  };
  return { impl, calls };
}

test('base64 đúng với dữ liệu nhị phân và dữ liệu lớn hơn một khối', () => {
  assert.equal(arrayBufferToBase64(png.buffer), Buffer.from(png).toString('base64'));
  const big = new Uint8Array(100000).map((_, i) => i % 251);
  assert.equal(arrayBufferToBase64(big.buffer), Buffer.from(big).toString('base64'));
});

test('tải icon thành data URI, lưu cache, lần sau không tải lại', async () => {
  const f = fetchStub({ 'https://a.example/i.png': { type: 'image/png', body: png } });
  const first = await getIcons(['https://a.example/i.png', 'https://a.example/i.png'], { fetchImpl: f.impl, now: 1000 });
  assert.equal(first['https://a.example/i.png'], `data:image/png;base64,${Buffer.from(png).toString('base64')}`);
  assert.equal(f.calls.length, 1, 'URL trùng chỉ tải một lần');
  const second = await getIcons(['https://a.example/i.png'], { fetchImpl: f.impl, now: 2000 });
  assert.equal(f.calls.length, 1, 'đã có trong cache');
  assert.deepEqual(second, first);
  assert.ok(fake.store[ICON_CACHE_KEY]['https://a.example/i.png'].at === 1000);
});

test('bỏ qua icon sai loại, quá lớn, lỗi mạng, URL không phải http(s); không làm hỏng các icon còn lại', async () => {
  const f = fetchStub({
    'https://ok.example/i.png': { type: 'image/png', body: png },
    'https://html.example/i.png': { type: 'text/html', body: png },
    'https://big.example/i.png': { type: 'image/png', body: new Uint8Array(70 * 1024) },
    'https://ico.example/favicon.ico': { type: 'application/octet-stream', body: png },
    'https://err.example/i.png': 'throw',
  });
  const out = await getIcons(['https://ok.example/i.png', 'https://html.example/i.png', 'https://big.example/i.png', 'https://err.example/i.png', 'https://ico.example/favicon.ico', 'https://404.example/i.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 42], { fetchImpl: f.impl });
  assert.deepEqual(Object.keys(out).sort(), ['https://ico.example/favicon.ico', 'https://ok.example/i.png']);
  assert.ok(out['https://ico.example/favicon.ico'].startsWith('data:image/x-icon;base64,'));
  assert.equal(f.calls.includes('javascript:alert(1)'), false);
});

test('cache cũ quá 30 ngày thì tải lại; nếu tải lỗi thì vẫn dùng bản cũ', async () => {
  const day = 24 * 3600 * 1000;
  const f1 = fetchStub({ 'https://a.example/i.png': { type: 'image/png', body: png } });
  await getIcons(['https://a.example/i.png'], { fetchImpl: f1.impl, now: 0 });
  const f2 = fetchStub({ 'https://a.example/i.png': 'throw' });
  const out = await getIcons(['https://a.example/i.png'], { fetchImpl: f2.impl, now: 40 * day });
  assert.equal(f2.calls.length, 1, 'đã quá hạn nên thử tải lại');
  assert.ok(out['https://a.example/i.png'], 'lỗi mạng thì dùng bản cũ');
});

test('cache giới hạn số mục, xóa mục cũ nhất trước', async () => {
  const routes = {};
  const batchUrls = (b) => Array.from({ length: 200 }, (_, i) => `https://b${b}-h${i}.example/i.png`);
  for (let b = 0; b < 4; b++) for (const u of batchUrls(b)) routes[u] = { type: 'image/png', body: png };
  const f = fetchStub(routes);
  for (let b = 0; b < 4; b++) await getIcons(batchUrls(b), { fetchImpl: f.impl, now: b * 1000 });
  const keys = Object.keys(fake.store[ICON_CACHE_KEY]);
  assert.equal(keys.length, 600);
  assert.equal(keys.some((k) => k.startsWith('https://b0-')), false, 'lô cũ nhất bị loại trước');
  assert.ok(keys.some((k) => k.startsWith('https://b3-')));
});
