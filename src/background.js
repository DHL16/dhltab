// Nền của DHLtab (giai đoạn 0): bấm nút trên toolbar thì mở hoặc đưa lên trang quản lý.
import { api, extensionUrl, focusTab } from './lib/adapter.js';
import { recordInstall, recordStartup } from './lib/meta.js';

const MANAGER_PAGE = 'manager.html';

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

api.action.onClicked.addListener(() => {
  openManager().catch((err) => console.error('DHLtab: không mở được trang quản lý', err));
});

api.runtime.onInstalled.addListener((details) => {
  recordInstall(details).catch((err) => console.error('DHLtab: lỗi ghi lịch sử cài đặt', err));
});

api.runtime.onStartup.addListener(() => {
  recordStartup().catch((err) => console.error('DHLtab: lỗi ghi lượt khởi động', err));
});
