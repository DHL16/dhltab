// Menu chuột phải "Search for ...". Xếp chồng trong một menu chính "DHLtab ▸" (có thể tắt).
import { api } from './adapter.js';
import './search-core.js';
import { loadSearch } from './search-store.js';
import { runSearch } from './search-actions.js';

const C = globalThis.DHL_SEARCH;
const menus = () => api.contextMenus ?? api.menus;
const ITEM_PREFIX = 'dhl-item:';
const escapeAmp = (s) => s.replace(/&/g, '&&'); // "&" trong tiêu đề menu là phím truy cập nhanh

export async function rebuildMenus() {
  const m = menus();
  await m.removeAll();
  const { settings, engines } = await loadSearch();
  if (!settings.enableEnginesInContextMenu) return;

  let list = engines.filter((e) => e.type === 'separator' || (e.enabledInContextMenu && (e.type === 'engine' || e.type === 'group')));
  // Bỏ dòng phân cách thừa ở đầu, cuối hoặc liền nhau.
  list = list.filter((e, i, arr) => e.type !== 'separator' || (i > 0 && i < arr.length - 1 && arr[i - 1].type !== 'separator'));
  while (list.length && list[list.length - 1].type === 'separator') list.pop();
  if (list.length === 0) return;

  let parentId;
  if (settings.contextMenuNested) {
    m.create({ id: 'dhl-root', title: 'DHLtab', contexts: ['selection'] });
    parentId = 'dhl-root';
  }
  m.create({ id: 'dhl-search', parentId, title: settings.contextMenuString, contexts: ['selection'] });
  for (const e of list) {
    if (e.type === 'separator') m.create({ id: `dhl-sep:${e.id}`, parentId: 'dhl-search', type: 'separator', contexts: ['selection'] });
    else m.create({ id: ITEM_PREFIX + e.id, parentId: 'dhl-search', title: escapeAmp(e.name), contexts: ['selection'] });
  }
}

export async function onMenuClicked(info, tab) {
  const id = String(info.menuItemId);
  if (!id.startsWith(ITEM_PREFIX)) return;
  const { settings } = await loadSearch();
  // `info.button` (0 trái, 1 giữa, 2 phải) chỉ có trên Firefox; Edge luôn dùng hành vi bấm trái.
  const behaviour = info.button === 1 ? settings.contextMenuItemMiddleButtonBehaviour
    : info.button === 2 ? settings.contextMenuItemRightButtonBehaviour
      : settings.contextMenuItemBehaviour;
  await runSearch({
    itemId: id.slice(ITEM_PREFIX.length),
    text: info.selectionText,
    behaviour,
    page: { url: tab?.url ?? info.pageUrl ?? '', title: tab?.title ?? '' },
    tab,
  });
}
