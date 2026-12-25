// Đọc, ghi dữ liệu search (công cụ + cài đặt) trong bộ nhớ của extension.
// Mọi thao tác phá dữ liệu (nhập, đặt lại, kéo từ Gist) cất bản cũ vào một ô dự phòng để hoàn tác.
import { api } from './adapter.js';
import './search-core.js';

const C = globalThis.DHL_SEARCH;
export const SEARCH_KEY = 'search';
export const STASH_KEY = 'searchStash';

export async function loadSearch() {
  const stored = (await api.storage.local.get(SEARCH_KEY))[SEARCH_KEY];
  return C.normalizeSearchData(stored ?? C.defaultSearchData()).data;
}

/** Lưu dữ liệu search. `touch` đánh dấu thời điểm sửa (dùng để so sánh khi đồng bộ). */
export async function saveSearch(data, { touch = true, now = Date.now() } = {}) {
  const { data: clean } = C.normalizeSearchData(data);
  if (touch) clean.updatedAt = now;
  await api.storage.local.set({ [SEARCH_KEY]: clean });
  return clean;
}

export async function updateSettings(patch, opts) {
  const data = await loadSearch();
  data.settings = C.normalizeSettings({ ...data.settings, ...patch });
  return saveSearch(data, opts);
}

/** Cất bản hiện tại để có thể hoàn tác lần thay đổi lớn kế tiếp. */
export async function stashSearch(reason, now = Date.now()) {
  const data = await loadSearch();
  await api.storage.local.set({ [STASH_KEY]: { at: now, reason, data } });
}

export async function getStash() {
  return (await api.storage.local.get(STASH_KEY))[STASH_KEY] ?? null;
}

export async function undoLastChange() {
  const stash = await getStash();
  if (!stash) throw new Error('Không có thay đổi nào để hoàn tác.');
  const current = await loadSearch();
  await api.storage.local.set({
    [SEARCH_KEY]: stash.data,
    [STASH_KEY]: { at: Date.now(), reason: 'Hoàn tác', data: current },
  });
  return stash;
}

export async function resetEngines() {
  await stashSearch('Đặt lại công cụ về mặc định');
  const data = await loadSearch();
  data.engines = C.defaultEngines();
  return saveSearch(data);
}

/** Thay toàn bộ dữ liệu (nhập file, kéo từ Gist), cất bản cũ trước. */
export async function replaceSearch(newData, reason, opts) {
  await stashSearch(reason);
  return saveSearch(newData, opts);
}
