// Lớp tương thích Firefox / Edge (Chromium). Mọi chỗ khác chỉ gọi qua đây,
// để khác biệt giữa hai trình duyệt nằm gọn trong một file.
import { TARGET } from './target.js';

export { TARGET };
export const isFirefox = TARGET === 'firefox';

// Firefox có `browser` (trả Promise). Chromium (Edge) có `chrome`; ở Manifest V3
// các API dùng ở đây cũng trả Promise.
export const api = globalThis.browser ?? globalThis.chrome;

export function browserLabel() {
  return isFirefox ? 'Firefox' : 'Edge (Chromium)';
}

export function extensionUrl(path) {
  return api.runtime.getURL(path);
}

/** Đưa một tab (và window chứa nó) lên trước. */
export async function focusTab(tab) {
  await api.tabs.update(tab.id, { active: true });
  await api.windows.update(tab.windowId, { focused: true });
}
