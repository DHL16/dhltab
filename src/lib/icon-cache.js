// Tải icon công cụ ở phần nền và lưu dạng dữ liệu nhúng (data:). Lý do: bong bóng nằm trong trang web,
// nên chịu chính sách bảo mật (CSP) của trang; nhiều trang (GitHub, ngân hàng...) chặn ảnh tải từ tên miền khác.
import { api } from './adapter.js';

export const ICON_CACHE_KEY = 'iconCache';
const MAX_BYTES = 60 * 1024;
const MAX_ENTRIES = 600;
const STALE_MS = 30 * 24 * 3600 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function fetchAsDataUri(url, fetchImpl) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    // Một số website trả icon với kiểu chung; chấp nhận khi đuôi là .ico.
    const okType = type.startsWith('image/') || (type === 'application/octet-stream' && /\.ico(\?|$)/i.test(url));
    if (!okType) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) return null;
    const mime = type.startsWith('image/') ? type : 'image/x-icon';
    return `data:${mime};base64,${arrayBufferToBase64(buf)}`;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Trả về { [url]: dataUri } cho những URL lấy được (URL data: giữ nguyên, URL lỗi thì bỏ qua). */
export async function getIcons(urls, { fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const cache = (await api.storage.local.get(ICON_CACHE_KEY))[ICON_CACHE_KEY] ?? {};
  const out = {};
  let dirty = false;
  const wanted = [...new Set(urls)].filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 200);
  await Promise.all(wanted.map(async (url) => {
    const hit = cache[url];
    if (hit && now - hit.at < STALE_MS) { out[url] = hit.data; return; }
    const data = await fetchAsDataUri(url, fetchImpl);
    if (data) { cache[url] = { data, at: now }; out[url] = data; dirty = true; }
    else if (hit) out[url] = hit.data; // lỗi mạng: dùng bản cũ còn hơn không có
  }));
  if (dirty) {
    const keys = Object.keys(cache);
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => cache[a].at - cache[b].at).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete cache[k]);
    }
    await api.storage.local.set({ [ICON_CACHE_KEY]: cache });
  }
  return out;
}
