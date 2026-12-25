// Ghi nhớ trạng thái Collapse/Expand của các khối <details> giữa các lần mở trang.
import { api } from './adapter.js';

export async function wireCollapsible(root, namespace) {
  const key = `ui:${namespace}`;
  const saved = (await api.storage.local.get(key))[key] ?? {};
  for (const d of root.querySelectorAll('details[id]')) {
    if (d.id in saved) d.open = saved[d.id];
    d.addEventListener('toggle', async () => {
      const cur = (await api.storage.local.get(key))[key] ?? {};
      cur[d.id] = d.open;
      await api.storage.local.set({ [key]: cur });
    });
  }
}
