// Tìm trong các tab đang mở (dùng cho popout 🔎) và chuyển tới một tab.
import { api } from './adapter.js';

const MAX_LIMIT = 200;

/** Tìm tab theo từ khóa (mọi từ đều phải xuất hiện trong tiêu đề hoặc URL). Để trống thì trả các tab dùng gần nhất. */
export async function findTabs(query, { limit = 50, excludeTabId } = {}) {
  const tokens = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const cap = Math.max(1, Math.min(Number(limit) || 50, MAX_LIMIT));
  const tabs = await api.tabs.query({});
  const hits = tabs.filter((t) => {
    if (excludeTabId != null && t.id === excludeTabId) return false;
    if (tokens.length === 0) return true;
    const hay = `${t.title ?? ''} ${t.url ?? ''}`.toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  });
  hits.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0) || (a.windowId - b.windowId) || (a.index - b.index));
  return hits.slice(0, cap).map((t) => ({
    tabId: t.id,
    windowId: t.windowId,
    title: t.title ?? '',
    url: t.url ?? '',
    favIconUrl: t.favIconUrl ?? '',
    active: !!t.active,
    discarded: !!t.discarded,
    pinned: !!t.pinned,
  }));
}

export async function focusTabById(tabId, windowId) {
  await api.tabs.update(tabId, { active: true });
  if (windowId != null) await api.windows.update(windowId, { focused: true });
}
