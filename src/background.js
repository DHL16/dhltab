// Nền của DHLtab: nút toolbar, công cụ search (menu chuột phải, phím tắt, nhận lệnh từ bong bóng), đồng bộ.
import { api, extensionUrl, focusTab } from './lib/adapter.js';
import { recordInstall, recordStartup } from './lib/meta.js';
import { loadSearch, updateSettings } from './lib/search-store.js';
import { runSearch } from './lib/search-actions.js';
import { onMenuClicked, rebuildMenus } from './lib/search-menu.js';
import { runAutoSync, watchForSyncs } from './lib/search-sync-bg.js';
import { getIcons } from './lib/icon-cache.js';
import { findTabs, focusTabById } from './lib/tab-search.js';

const MANAGER_PAGE = 'manager.html';
const log = (what) => (err) => console.error(`DHLtab: ${what}`, err);

export async function openManager() {
  const url = extensionUrl(MANAGER_PAGE);
  const tabs = await api.tabs.query({});
  const existing = tabs.find((t) => t.url && t.url.startsWith(url));
  if (existing) {
    await focusTab(existing);
  } else {
    await api.tabs.create({ url });
  }
}

async function showAutoPopupBadge() {
  const { settings } = await loadSearch();
  await api.action.setBadgeText({ text: settings.autoPopupDisabled ? 'OFF' : '' });
}

// ---- Các listener phải đăng ký ngay khi nền khởi động (yêu cầu của event page / service worker) ----
api.action.onClicked.addListener(() => { openManager().catch(log('không mở được trang quản lý')); });

api.runtime.onInstalled.addListener((details) => {
  recordInstall(details).catch(log('lỗi ghi lịch sử cài đặt'));
  rebuildMenus().catch(log('lỗi dựng menu'));
  showAutoPopupBadge().catch(log('lỗi huy hiệu'));
});

api.runtime.onStartup.addListener(() => {
  recordStartup().catch(log('lỗi ghi lượt khởi động'));
  rebuildMenus().catch(log('lỗi dựng menu'));
  showAutoPopupBadge().catch(log('lỗi huy hiệu'));
  runAutoSync().catch(log('lỗi đồng bộ khi khởi động'));
});

api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.search) {
    rebuildMenus().catch(log('lỗi dựng menu'));
    showAutoPopupBadge().catch(log('lỗi huy hiệu'));
  }
});
watchForSyncs();

(api.contextMenus ?? api.menus).onClicked.addListener((info, tab) => {
  onMenuClicked(info, tab).catch(log('lỗi xử lý menu chuột phải'));
});

api.commands.onCommand.addListener(async (command) => {
  try {
    if (command === 'open-popup' || command === 'open-popout') {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.id != null) await api.tabs.sendMessage(tab.id, { type: command === 'open-popup' ? 'dhl:cmd:open-popup' : 'dhl:cmd:open-popout' });
    } else if (command === 'toggle-float-button') {
      const { settings } = await loadSearch();
      await updateSettings({ floatButtonEnabled: !settings.floatButtonEnabled });
    } else if (command === 'toggle-auto-popup') {
      const { settings } = await loadSearch();
      await updateSettings({ autoPopupDisabled: !settings.autoPopupDisabled });
    }
  } catch (err) {
    log(`lỗi lệnh ${command}`)(err);
  }
});

// Yêu cầu từ content script. Dùng sendResponse + return true để chạy được cả trên Firefox lẫn Edge.
api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return false;
  if (msg.type === 'dhl:search:run') {
    runSearch({ ...msg, tab: sender.tab })
      .then((r) => sendResponse(r))
      .catch((err) => { log('lỗi chạy search')(err); sendResponse({ opened: 0, error: String(err.message ?? err) }); });
    return true;
  }
  if (msg.type === 'dhl:find') {
    findTabs(msg.query, { limit: msg.limit, excludeTabId: msg.excludeSelf ? sender.tab?.id : undefined })
      .then((results) => sendResponse({ results }))
      .catch((err) => { log('lỗi tìm tab')(err); sendResponse({ results: [] }); });
    return true;
  }
  if (msg.type === 'dhl:tab:focus') {
    focusTabById(msg.tabId, msg.windowId)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => { log('lỗi chuyển tab')(err); sendResponse({ ok: false }); });
    return true;
  }
  if (msg.type === 'dhl:popout:forward') {
    // Chữ bôi đen trong iframe: chuyển cho khung chính của tab để mở popout ở đó.
    if (sender.tab?.id != null) {
      api.tabs.sendMessage(sender.tab.id, { type: 'dhl:popout:open', text: msg.text, fromSelection: true }, { frameId: 0 })
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }
    return false;
  }
  if (msg.type === 'dhl:options:open') {
    api.runtime.openOptionsPage().then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'dhl:icons:get') {
    getIcons(Array.isArray(msg.urls) ? msg.urls : [])
      .then((icons) => sendResponse({ icons }))
      .catch((err) => { log('lỗi tải icon')(err); sendResponse({ icons: {} }); });
    return true;
  }
  return false;
});
