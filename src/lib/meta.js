// Ghi nhận lịch sử cài đặt/cập nhật và vài số liệu nhỏ để kiểm tra
// "dữ liệu còn nguyên sau khi tắt mở trình duyệt" và "cập nhật tự động chạy".
import { api } from './adapter.js';

const KEY = 'meta';
const MAX_HISTORY = 50;

const empty = () => ({ installedAt: null, history: [], opens: 0, startups: 0 });

export async function getMeta() {
  const stored = await api.storage.local.get(KEY);
  return { ...empty(), ...(stored[KEY] ?? {}) };
}

async function saveMeta(meta) {
  await api.storage.local.set({ [KEY]: meta });
  return meta;
}

export async function recordInstall(details, version = api.runtime.getManifest().version, now = Date.now()) {
  const meta = await getMeta();
  meta.installedAt ??= now;
  meta.history = [
    ...meta.history,
    { version, reason: details.reason, previousVersion: details.previousVersion ?? null, at: now },
  ].slice(-MAX_HISTORY);
  return saveMeta(meta);
}

export async function recordStartup() {
  const meta = await getMeta();
  meta.startups += 1;
  return saveMeta(meta);
}

export async function bumpOpens() {
  const meta = await getMeta();
  meta.opens += 1;
  return saveMeta(meta);
}
