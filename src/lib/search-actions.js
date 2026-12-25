// Thực hiện một lần search: dựng URL từ công cụ rồi mở tab/window theo cách bạn chọn.
import { api } from './adapter.js';
import './search-core.js';
import { loadSearch } from './search-store.js';

const C = globalThis.DHL_SEARCH;

/** Mở danh sách URL theo kiểu `behaviour`. `tab` là tab nơi bạn bấm (để mở cạnh nó). */
export async function openUrls(urls, behaviour, tab) {
  const safeUrls = urls.filter(C.isSafeWebUrl);
  if (safeUrls.length === 0) return { opened: 0 };
  const base = tab && typeof tab.index === 'number' ? tab.index : undefined;
  const common = {};
  if (tab && tab.windowId != null) common.windowId = tab.windowId;

  switch (behaviour) {
    case 'new-window':
      await api.windows.create({ url: safeUrls });
      break;
    case 'this-tab':
      if (tab && tab.id != null) {
        await api.tabs.update(tab.id, { url: safeUrls[0] });
        for (const url of safeUrls.slice(1)) await api.tabs.create({ ...common, url, active: false });
      } else {
        for (const url of safeUrls) await api.tabs.create({ url });
      }
      break;
    case 'new-bg-tab':
      for (const url of safeUrls) await api.tabs.create({ ...common, url, active: false });
      break;
    case 'new-bg-tab-next':
      for (const [i, url] of safeUrls.entries()) {
        await api.tabs.create({ ...common, url, active: false, ...(base !== undefined ? { index: base + 1 + i } : {}), ...(tab && tab.id != null ? { openerTabId: tab.id } : {}) });
      }
      break;
    default: // new-tab: tab mới (tab đầu tiên được chuyển tới), nằm cạnh tab hiện tại
      for (const [i, url] of safeUrls.entries()) {
        await api.tabs.create({ ...common, url, active: i === 0, ...(base !== undefined ? { index: base + 1 + i } : {}), ...(tab && tab.id != null ? { openerTabId: tab.id } : {}) });
      }
  }
  return { opened: safeUrls.length };
}

/** Xử lý yêu cầu từ bong bóng hoặc menu chuột phải. */
export async function runSearch({ itemId, text, behaviour, page, tab, vars = {} }) {
  const { engines } = await loadSearch();
  const item = engines.find((e) => e.id === itemId);
  if (!item) return { opened: 0, reason: 'unknown-item' };
  const query = String(text ?? '').trim();

  if (item.type === 'special') {
    if (item.specialId === 'openAsLink') {
      const url = C.looksLikeUrl(query);
      return url ? openUrls([url], behaviour, tab) : { opened: 0, reason: 'not-a-url' };
    }
    return { opened: 0, reason: 'handled-in-page' }; // copyToClipboard chạy trong trang
  }

  const targets = C.resolveTargets(item, engines);
  const full = { searchTerms: query, pageUrl: page?.url ?? '', pageTitle: page?.title ?? '', linkUrl: '', imageUrl: '', ...vars };
  const urls = targets.map((t) => C.buildUrl(t.urlTemplate, full));
  return openUrls(urls, behaviour, tab);
}
