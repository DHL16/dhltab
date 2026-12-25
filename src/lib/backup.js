// Sao lưu và khôi phục toàn bộ dữ liệu của extension thành một file JSON.
// Nguyên tắc đường lui: trước khi nhập, dữ liệu hiện tại được cất vào một ô dự phòng.
import { api } from './adapter.js';

export const BACKUP_FORMAT = 'dhltab-backup';
export const BACKUP_VERSION = 1;
export const STASH_KEY = '__before_import';
// Không bao giờ đưa vào file sao lưu: token GitHub nằm trong khóa này. Khi nhập, khóa này của máy hiện tại được giữ nguyên.
const PRIVATE_KEYS = ['sync'];

export async function exportAll(now = Date.now()) {
  const data = await api.storage.local.get(null);
  delete data[STASH_KEY];
  for (const k of PRIVATE_KEYS) delete data[k];
  delete data.searchStash; // bản cất để hoàn tác của phần search, chỉ có ý nghĩa trên máy này
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    extensionVersion: api.runtime.getManifest().version,
    data,
  };
}

export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') throw new Error('File không phải JSON hợp lệ.');
  if (obj.format !== BACKUP_FORMAT) throw new Error('File này không phải bản sao lưu của DHLtab.');
  if (typeof obj.formatVersion !== 'number' || obj.formatVersion > BACKUP_VERSION) {
    throw new Error('Bản sao lưu được tạo bởi phiên bản DHLtab mới hơn. Hãy cập nhật extension trước.');
  }
  if (!obj.data || typeof obj.data !== 'object') throw new Error('Bản sao lưu không có dữ liệu.');
  return obj;
}

/** Nhập bản sao lưu. Dữ liệu cũ được cất vào STASH_KEY để có thể hoàn tác. */
export async function importAll(obj, now = Date.now()) {
  validateBackup(obj);
  const current = await api.storage.local.get(null);
  delete current[STASH_KEY];
  const keep = {};
  for (const k of PRIVATE_KEYS) if (k in current) keep[k] = current[k];
  const incoming = { ...obj.data };
  for (const k of PRIVATE_KEYS) delete incoming[k];
  await api.storage.local.clear();
  await api.storage.local.set({
    ...incoming,
    ...keep,
    [STASH_KEY]: { at: new Date(now).toISOString(), data: current },
  });
  return Object.keys(incoming).length;
}

export async function hasStash() {
  const r = await api.storage.local.get(STASH_KEY);
  return r[STASH_KEY] ?? null;
}

/** Hoàn tác lần nhập gần nhất. */
export async function undoImport() {
  const stash = await hasStash();
  if (!stash) throw new Error('Không có lần nhập nào để hoàn tác.');
  await api.storage.local.clear();
  await api.storage.local.set(stash.data);
  return Object.keys(stash.data).length;
}
