// Đồng bộ dữ liệu search qua một GitHub Gist riêng tư của chính bạn.
// Token (quyền "gist") chỉ lưu trên máy này, không nằm trong mã nguồn và không đi vào file sao lưu.
import { api } from './adapter.js';
import './search-core.js';
import { loadSearch, saveSearch, stashSearch } from './search-store.js';

const C = globalThis.DHL_SEARCH;
export const SYNC_KEY = 'sync';
export const GIST_FILE = 'dhltab-search.json';
const GIST_DESC = 'DHLtab sync';
const API = 'https://api.github.com';

export async function getSyncConfig() {
  const stored = (await api.storage.local.get(SYNC_KEY))[SYNC_KEY];
  return { token: '', gistId: '', auto: false, lastSyncAt: 0, lastError: '', ...(stored ?? {}) };
}

export async function setSyncConfig(patch) {
  const cur = await getSyncConfig();
  const next = { ...cur, ...patch };
  await api.storage.local.set({ [SYNC_KEY]: next });
  return next;
}

export function makeClient(token, fetchImpl = globalThis.fetch) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
  async function call(method, path, body) {
    const res = await fetchImpl(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 401) throw new Error('GitHub từ chối token (401). Kiểm tra token và quyền “gist”.');
    if (res.status === 403) throw new Error('GitHub từ chối yêu cầu (403): token thiếu quyền “gist” hoặc đã hết lượt gọi.');
    if (res.status === 404) throw new Error('Không tìm thấy Gist (404).');
    if (!res.ok) throw new Error(`GitHub báo lỗi ${res.status}.`);
    return res.json();
  }
  return {
    async findGist() {
      const list = await call('GET', '/gists?per_page=100');
      return list.find((g) => g.description === GIST_DESC && g.files && g.files[GIST_FILE]) ?? null;
    },
    async createGist(content) {
      return call('POST', '/gists', { description: GIST_DESC, public: false, files: { [GIST_FILE]: { content } } });
    },
    async getGist(id) {
      const gist = await call('GET', `/gists/${encodeURIComponent(id)}`);
      const file = gist.files?.[GIST_FILE];
      if (!file) return null;
      if (file.truncated && file.raw_url) {
        const raw = await fetchImpl(file.raw_url, { headers: { Authorization: `Bearer ${token}` } });
        return raw.text();
      }
      return file.content;
    },
    async updateGist(id, content) {
      return call('PATCH', `/gists/${encodeURIComponent(id)}`, { files: { [GIST_FILE]: { content } } });
    },
  };
}

export function packPayload(data) {
  return JSON.stringify({ format: 'dhltab-search', formatVersion: 1, updatedAt: data.updatedAt, data: { settings: data.settings, engines: data.engines } });
}

export function unpackPayload(text) {
  let obj;
  try { obj = JSON.parse(text); } catch (e) { throw new Error('Dữ liệu trên Gist không phải JSON hợp lệ.'); }
  if (obj?.format !== 'dhltab-search') throw new Error('File trên Gist không phải dữ liệu của DHLtab.');
  if (obj.formatVersion > 1) throw new Error('Dữ liệu trên Gist được tạo bởi phiên bản DHLtab mới hơn. Hãy cập nhật extension.');
  const { data } = C.normalizeSearchData({ updatedAt: obj.updatedAt, ...obj.data });
  return data;
}

/**
 * Đồng bộ một lần.
 *  mode "auto": bên nào mới hơn (updatedAt) thắng, bên cũ được cất để hoàn tác.
 *  mode "push": ghi đè Gist bằng dữ liệu máy này. mode "pull": ghi đè máy này bằng dữ liệu Gist.
 */
export async function syncOnce(mode = 'auto', { fetchImpl, now = Date.now() } = {}) {
  const cfg = await getSyncConfig();
  if (!cfg.token) throw new Error('Chưa nhập token GitHub.');
  const client = makeClient(cfg.token, fetchImpl);
  const local = await loadSearch();

  let gistId = cfg.gistId;
  if (!gistId) {
    const found = await client.findGist();
    if (found) gistId = found.id;
  }
  if (!gistId) {
    const created = await client.createGist(packPayload(local));
    await setSyncConfig({ gistId: created.id, lastSyncAt: now, lastError: '' });
    return { action: 'created', gistId: created.id };
  }

  const remoteText = await client.getGist(gistId);
  const remote = remoteText ? unpackPayload(remoteText) : null;
  let action;
  if (!remote) action = 'push';
  else if (mode === 'push') action = 'push';
  else if (mode === 'pull') action = 'pull';
  else if (remote.updatedAt > local.updatedAt) action = 'pull';
  else if (remote.updatedAt < local.updatedAt) action = 'push';
  else action = 'noop';

  if (action === 'push') {
    await client.updateGist(gistId, packPayload(local));
  } else if (action === 'pull') {
    await stashSearch('Kéo dữ liệu từ Gist');
    await saveSearch({ ...remote }, { touch: false });
  }
  await setSyncConfig({ gistId, lastSyncAt: now, lastError: '' });
  return { action: action === 'noop' ? 'noop' : action === 'push' ? 'pushed' : 'pulled', gistId };
}
