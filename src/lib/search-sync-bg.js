// Tự đồng bộ dữ liệu search qua Gist khi bật "Tự đồng bộ".
import { api } from './adapter.js';
import { getSyncConfig, setSyncConfig, syncOnce } from './gist-sync.js';

let timer = null;

export async function runAutoSync(mode = 'auto') {
  const cfg = await getSyncConfig();
  if (!cfg.auto || !cfg.token) return null;
  try {
    return await syncOnce(mode);
  } catch (err) {
    await setSyncConfig({ lastError: String(err.message ?? err) });
    return null;
  }
}

/** Đồng bộ sau khi bạn ngừng sửa vài giây. */
export function scheduleAutoSync(delayMs = 4000) {
  clearTimeout(timer);
  timer = setTimeout(() => { runAutoSync('auto'); }, delayMs);
}

export function watchForSyncs() {
  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.search) scheduleAutoSync();
  });
}
